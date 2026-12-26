import { app } from 'electron'
import is from '@shared/platform'
import Store from './ConfigStore'

import {
  getConfigBasePath,
  getDhtPath,
  getMaxConnectionPerServer,
  getUserDownloadsPath
} from '../utils/index'
import { engineBinMap } from '../configs/engine'
import {
  APP_RUN_MODE,
  APP_THEME,
  EMPTY_STRING,
  ENGINE_RPC_PORT,
  ENGINE_MCP_PORT,
  IP_VERSION,
  LOGIN_SETTING_OPTIONS,
  PROXY_MODE,
  PROXY_SCOPES,
  PROXY_SCOPE_OPTIONS,
  TRACKER_SOURCE_OPTIONS
} from '@shared/constants'
import { LERXU_BT_UA, LERXU_PEER_ID_PREFIX, CHROME_UA } from '@shared/ua'
import { separateConfig, getEngineConnectionPolicy } from '@shared/utils'
import { deduplicateTrackerString, reduceTrackerString } from '@shared/utils/tracker'

/**
 * 默认订阅的源：只取 best 级（`isDefault`）。
 *
 * `bt-trackers` 有总长上限（`MAX_BT_TRACKER_LENGTH` = 6144 字符，约 130 条），
 * 而「all 级 + CDN 镜像」全量订阅超过 16 KB —— 按顺序合并时排在后面的源会
 * 被整段截掉（XIU2 曾因此一条都没进过默认列表）。all 级与 CDN 镜像保留在
 * 选项里，需要更多节点时由用户手动勾选。
 */
const getDefaultTrackerSources = () => {
  const sources = []
  ;(TRACKER_SOURCE_OPTIONS || []).forEach(group => {
    ;(group.options || []).forEach(opt => {
      if (opt.isDefault && opt.value && !sources.includes(opt.value)) {
        sources.push(opt.value)
      }
    })
  })
  return sources
}

export const DEFAULT_FILE_CATEGORIES = {
  images: { name: 'image-files', extensions: ['jpg', 'jpeg', 'png', 'gif', 'bmp', 'webp', 'svg'] },
  documents: { name: 'document-files', extensions: ['pdf', 'doc', 'docx', 'txt', 'rtf', 'xls', 'xlsx', 'ppt', 'pptx'] },
  audio: { name: 'audio-files', extensions: ['mp3', 'wav', 'flac', 'aac', 'ogg', 'wma'] },
  video: { name: 'video-files', extensions: ['mp4', 'avi', 'mkv', 'mov', 'wmv', 'flv', 'webm'] },
  archives: { name: 'archive-files', extensions: ['zip', 'rar', '7z', 'tar', 'gz'] },
  programs: { name: 'program-files', extensions: ['exe', 'msi', 'dmg', 'pkg', 'deb', 'rpm'] },
  others: { name: 'other-files', extensions: [] }
}

export default class ConfigManager {
  constructor () {
    this.systemConfig = {}
    this.userConfig = {}

    this.init()
  }

  init () {
    this.initUserConfig()
    this.initSystemConfig()
  }

  /**
   * Aria2 Configuration Priority
   * system.json > built-in aria2.conf
   * https://aria2.github.io/manual/en/html/aria2c.html
   *
   */
  initSystemConfig () {
    const defaultEngineBinary = engineBinMap[process.platform] || 'xferrust'
    const enginePolicy = getEngineConnectionPolicy(defaultEngineBinary)
    const defaultConn = Number(enginePolicy && enginePolicy.defaultMax) || getMaxConnectionPerServer()
    this.systemConfig = new Store({
      name: 'system',
      cwd: getConfigBasePath(),
      defaults: {
        'all-proxy': EMPTY_STRING,
        'allow-overwrite': false,
        'auto-file-renaming': true,
        'bt-exclude-tracker': EMPTY_STRING,
        'bt-encryption-mode': 'adaptive',
        'bt-force-encryption': false,
        'bt-load-saved-metadata': true,
        'bt-max-peers': 128,
        'bt-request-timeout': 30,
        'bt-min-crypto-level': 'arc4',
        'bt-require-crypto': false,
        'bt-save-metadata': true,
        'bt-tracker': EMPTY_STRING,
        'bt-tracker-connect-timeout': 10,
        'bt-tracker-timeout': 10,
        'bt-enable-lpd': true,
        'enable-peer-exchange': true,
        // 0 = 禁用"零速度自动停止"：BT 任务常因暂无节点长时间零速度，
        // 非 0 值会让任务被引擎强制停止并报错，不符合挂机预期
        'bt-stop-timeout': 0,
        'bt-max-open-files': 200,
        'bt-metadata-only': false,
        'reuse-uri': true,
        'min-split-size': '4M',
        'disk-cache': '128M',
        'continue': true,
        'check-certificate': false,
        'enable-http-keep-alive': true,
        'http-accept-gzip': true,
        'connect-timeout': 20,
        'timeout': 60,
        'lowest-speed-limit': '1K',
        'stream-piece-selector': 'default',
        'max-tries': 0,
        'retry-wait': 5,
        'max-file-not-found': 10,
        'uri-selector': 'adaptive',
        'dht-file-path': getDhtPath(IP_VERSION.V4),
        'dht-file-path6': getDhtPath(IP_VERSION.V6),
        'dht-listen-port': 26701,
        'dir': getUserDownloadsPath(),
        'enable-dht': true,
        // DHT over IPv6 默认关：没有全局 IPv6 的网络里双栈 DHT 会拖死 IPv4 发现
        'enable-dht6': false,
        'follow-metalink': true,
        'follow-torrent': true,
        // HLS（M3U8）：空串 = 自动/默认（清晰度取最高码率变体、乱序落盘、
        // 分片并发按用户显式设置过的 split / 每服务器连接数推导）
        'hls-concurrency': EMPTY_STRING,
        'hls-probe-size': true,
        'hls-segment-retries': 3,
        'hls-variant': EMPTY_STRING,
        'hls-write-mode': EMPTY_STRING,
        'listen-port': 21301,
        'max-concurrent-downloads': 10,
        'max-connection-per-server': defaultConn,
        'max-download-limit': 0,
        'max-overall-download-limit': 0,
        'max-overall-upload-limit': 0,
        // MCP（Model Context Protocol）：给本机 AI Agent 调用的接口，
        // 默认关闭；端口只在启用时由引擎监听（与 RPC 分开）。
        'mcp-enabled': false,
        'mcp-listen-port': ENGINE_MCP_PORT,
        'no-proxy': EMPTY_STRING,
        'pause-metadata': false,
        'rpc-listen-port': ENGINE_RPC_PORT,
        'rpc-secret': EMPTY_STRING,
        'remote-time': true,
        'seed-ratio': 2,
        'seed-time': 2880,
        // SFTP：认证与信任库。默认走"密码写在任务里 / 私钥未配置"，
        // 首次连接未知主机按 TOFU 记到引擎自己的 known_hosts。
        // 密码不落配置文件：只允许逐任务选项或 URL 内嵌。
        'sftp-connections': 0, // 0 = 跟随 split（上限 8）
        'sftp-known-hosts': EMPTY_STRING,
        'sftp-private-key': EMPTY_STRING,
        'sftp-private-key-passphrase': EMPTY_STRING,
        'sftp-strict-host-key': false,
        'sftp-timeout': 30,
        'split': defaultConn,
        'user-agent': CHROME_UA,
        'peer-id-prefix': LERXU_PEER_ID_PREFIX,
        'bt-user-agent': LERXU_BT_UA
      }
    })
    this.fixSystemConfig()
  }

  initUserConfig () {
    const defaultEngineBinary = engineBinMap[process.platform] || 'xferrust'
    const enginePolicy = getEngineConnectionPolicy(defaultEngineBinary)
    this.userConfig = new Store({
      name: 'user',
      cwd: getConfigBasePath(),
      // Schema need electron-store upgrade to 3.x.x,
      // but it will cause the application build to fail.
      // schema: {
      //   theme: {
      //     type: 'string',
      //     enum: ['auto', 'light', 'dark']
      //   }
      // },
      defaults: {
        'auto-check-update': is.macOS(),
        'auto-hide-window': false,
        'auto-purge-record': false,
        'auto-sync-tracker': true,
        'auto-sync-tracker-interval': 12,
        'auto-sync-tracker-time': '00:00',
        'downloading-file-suffix': '',
        'set-file-mtime-on-complete': false,
        // 自动分类规则：由引擎在下载完成时消费（file-categories JSON 下发）
        'auto-categorize-files': false,
        'file-categories': DEFAULT_FILE_CATEGORIES,
        'advanced-option-presets': [],
        // 单任务做种目标：{ [infoHash 或 gid]: { gid, infoHash, ratio, timeMinutes, seedElapsedMs } }
        'bt-task-seed-targets': {},
        'task-priorities': {},
        // GitHub 镜像：下载任务 URL 由引擎改写镜像并自动回退原始地址
        'use-github-mirror': true,
        'github-mirror-urls': ['gh-proxy.com', 'ghfast.top'],
        'task-multi-select-modifier': 'ctrl',
        'enable-upnp': true,
        // uTP (BEP 29) transport for BT peer connections (engine-side).
        // Passed to the engine via getStartArgs; requires engine restart.
        'enable-utp': true,
        // BT 连接协议策略：both = uTP 优先、失败回退 TCP；utp = 仅 uTP；
        // tcp = 仅 TCP。引擎支持热更新（出站/入站实时读取）。
        'bt-connect-protocol': 'both',
        'engine-binary': defaultEngineBinary,
        'engine-max-connection-per-server': Number(enginePolicy && enginePolicy.max) || getMaxConnectionPerServer(),
        'favorite-directories': [],
        // SFTP 常用服务器：只存主机/端口/用户名（密码逐任务填写，绝不落盘）
        'sftp-servers': [],
        // Windows/Linux 默认（并固定）使用自定义标题栏；macOS 仅保留兼容配置位
        'hide-app-menu': is.windows() || is.linux(),
        'history-directories': [],
        // BT 下载完成后进入做种（映射引擎全局选项 bt-seed-mode/bt-seed-ratio，
        // 见 Engine.getStartArgs 与 Application.savePreference）。
        // 默认开启：BT 客户端下载完成后应当做种，而不是直接转完成。
        'keep-seeding': true,
        'stop-seeding-action': 'pause',
        'keep-window-state': false,
        'last-check-update-time': 0,
        'last-sync-tracker-time': 0,
        'locale': 'auto',
        'log-level': 'warn',
        'new-task-show-downloading': true,
        'new-task-jump-target': 'downloading',
        'no-confirm-before-delete-task': false,
        'open-at-login': false,
        'protocols': { 'magnet': true, 'thunder': false, 'ed2k': true },
        'proxy': {
          'mode': PROXY_MODE.SYSTEM,
          'server': EMPTY_STRING,
          'bypass': EMPTY_STRING,
          'scope': PROXY_SCOPE_OPTIONS
        },
        'resume-all-when-app-launched': false,
        // RPC 密钥仅在首次启动时生成一次（随后置为 true），
        // 后续启动不再重新生成，用户手动修改（包括清空）的值始终保留
        'rpc-secret-generated': false,
        'run-mode': APP_RUN_MODE.STANDARD,
        'show-progress-bar': true,
        // 侧边栏限速滑块的两档预设（应用层：切换时把值写进引擎的
        // max-overall-download-limit / max-overall-upload-limit；0 = 不限速）
        'speed-limit-normal-download': 0,
        'speed-limit-normal-upload': 0,
        'speed-limit-low-download': '512K',
        'speed-limit-low-upload': '64K',
        'task-notification': true,
        'task-complete-notify-click-action': 'open-folder',
        'theme': APP_THEME.AUTO,
        // 「视频」分类：合并产物与解码偏好（媒体引擎的可设置项）
        'merge-format': 'mp4',
        'merge-fragment-ms': 0,
        'decode-threads': 0,
        'decode-mode': 'auto',
        'background-type': 'color',
        'background-image': EMPTY_STRING,
        'background-image-opacity': 0.4,
        'background-image-frosted-blur': 0,
        'background-ui-opacity': 0.7,
        'background-ui-opacity-scope': [
          'date-filter',
          'task-category-select',
          'task-item',
          'preference-card',
          'aside',
          'subnav'
        ],
        'background-ui-frosted-blur': 6,
        'background-ui-frosted-blur-scope': [
          'date-filter',
          'task-category-select',
          'task-item',
          'preference-card',
          'aside',
          'subnav'
        ],
        // macOS 原生透明背景（vibrancy 毛玻璃效果），仅 macOS 生效
        'mac-native-transparent': false,
        'task-detail-frosted-blur': 4,
        'tracker-source': getDefaultTrackerSources(),
        'tray-theme': APP_THEME.AUTO,
        'tray-speedometer': is.macOS(),
        // 资源治理：窗口全部隐藏/最小化后挂起渲染层轮询、回收内存并清理工作集，
        // 空闲一段时间后深度休眠主窗口渲染进程（见 core/ResourceGovernor.js）
        'resource-saver': true,
        // 更新渠道：stable（正式版）/ beta（最新预发布版）/ all（全部）
        'update-channel': 'stable',
        'window-state': {},
        'extension-intercept-all-downloads': false,
        'extension-fallback-save-dialog': false,
        'extension-silent-download': false,
        'extension-skip-file-extensions': '',
        'extension-exclude-domains': '',
        'extension-min-file-size': 0,
        'extension-shift-toggle-enabled': false,
        'task-plan-type': 'complete',
        'task-plan-time': '',
        'task-plan-action': 'none',
        'clipboard-auto-paste': true,
        'clipboard-auto-open-add-task': false,
        'enable-security-scan': false,
        'security-scan-tool': 'system',
        'custom-security-scan-path': '',
        'task-view-mode': 'list',
        'show-task-type-badge': false,
        'ed2k-enabled': true,
        'ed2k-listen-port': 4662,
        'ed2k-max-connections': 200,
        'ed2k-connection-timeout': 30,
        'ed2k-max-sources-per-file': 100,
        'ed2k-default-servers': '',
        'ed2k-server-source-enabled': true,
        'ed2k-source-exchange-enabled': true,
        'ed2k-source-exchange-interval': 300,
        'ed2k-kad-enabled': false,
        'ed2k-kad-bootstrap-nodes': '',
        'ed2k-server-source': [],
        'ed2k-auto-sync-server': false,
        'ed2k-auto-sync-server-interval': 24,
        'ed2k-auto-sync-server-time': '00:00',
        'ed2k-last-sync-server-time': 0
      }
    })
    this.fixUserConfig()
  }

  fixSystemConfig () {
    // Remove unrecognized options
    const { others } = separateConfig(this.systemConfig.store)
    if (others && Object.keys(others).length > 0) {
      Object.keys(others).forEach(key => {
        this.systemConfig.delete(key)
      })
    }

    const proxy = this.getUserConfig('proxy', { mode: PROXY_MODE.SYSTEM })
    const { server, bypass, scope = [] } = proxy
    const proxyMode = proxy.mode
    if (proxyMode === PROXY_MODE.CUSTOM && server && scope.includes(PROXY_SCOPES.DOWNLOAD)) {
      this.setSystemConfig('all-proxy', server)
      this.setSystemConfig('no-proxy', bypass)
    } else if (proxyMode === PROXY_MODE.SYSTEM && scope.includes(PROXY_SCOPES.DOWNLOAD)) {
      // 系统代理模式：在启动时获取系统代理并设置
      // 注意：这里是同步代码，但 getSystemHttpProxy 是异步的
      // 所以我们先设置为空，稍后在 Application.js 中异步获取并更新
      this.setSystemConfig('all-proxy', EMPTY_STRING)
      this.setSystemConfig('no-proxy', bypass)
    } else {
      this.setSystemConfig('all-proxy', EMPTY_STRING)
      this.setSystemConfig('no-proxy', EMPTY_STRING)
    }

    // Deduplicate tracker URLs then enforce length limit.
    // This runs at every startup so the engine never receives duplicate
    // trackers from the global bt-tracker config.
    let tracker = deduplicateTrackerString(this.systemConfig.get('bt-tracker'))
    tracker = reduceTrackerString(tracker)
    this.setSystemConfig('bt-tracker', tracker)
  }

  fixUserConfig () {
    // Fix the value of open-at-login when the user delete
    // the app self-starting item through startup management.
    const openAtLogin = app.getLoginItemSettings(LOGIN_SETTING_OPTIONS).openAtLogin
    if (this.getUserConfig('open-at-login') !== openAtLogin) {
      this.setUserConfig('open-at-login', openAtLogin)
    }

    const clampFrostedBlur = (value, min, max) => {
      const n = Number(value)
      if (!Number.isFinite(n)) return null
      return Math.min(Math.max(n, min), max)
    }
    const frostedBlurKeys = [
      'background-image-frosted-blur',
      'background-ui-frosted-blur',
      'task-detail-frosted-blur'
    ]
    frostedBlurKeys.forEach((key) => {
      const raw = this.getUserConfig(key)
      const clamped = clampFrostedBlur(raw, 0, 10)
      if (clamped === null) return
      if (clamped !== raw) {
        this.setUserConfig(key, clamped)
      }
    })

    const clampOpacity = (value, min, max) => {
      const n = Number(value)
      if (!Number.isFinite(n)) return null
      return Math.min(Math.max(n, min), max)
    }
    const opacityRules = [
      { key: 'background-image-opacity', min: 0.3, max: 1 },
      { key: 'background-ui-opacity', min: 0.4, max: 1 }
    ]
    opacityRules.forEach(({ key, min, max }) => {
      const raw = this.getUserConfig(key)
      const clamped = clampOpacity(raw, min, max)
      if (clamped === null) return
      if (clamped !== raw) {
        this.setUserConfig(key, clamped)
      }
    })

    // 配置损坏或旧版本格式（非数组）时回退到默认 tracker 源，防止启动即抛 TypeError
    const trackerSource = this.getUserConfig('tracker-source')
    if (!Array.isArray(trackerSource) || trackerSource.length === 0) {
      this.setUserConfig('tracker-source', getDefaultTrackerSources())
    }
  }

  getSystemConfig (key, defaultValue) {
    if (typeof key === 'undefined' &&
      typeof defaultValue === 'undefined') {
      return this.systemConfig.store
    }

    return this.systemConfig.get(key, defaultValue)
  }

  getUserConfig (key, defaultValue) {
    if (typeof key === 'undefined' &&
      typeof defaultValue === 'undefined') {
      return this.userConfig.store
    }

    return this.userConfig.get(key, defaultValue)
  }

  getLocale () {
    return this.getUserConfig('locale') || app.getLocale()
  }

  setSystemConfig (...args) {
    if (args.length === 1 && typeof args[0] === 'object') {
      // 处理对象参数，支持删除属性
      const config = args[0]
      Object.keys(config).forEach(key => {
        const value = config[key]
        if (value === undefined) {
          // 如果值为undefined，删除该属性
          this.systemConfig.delete(key)
        } else {
          // 否则设置属性值
          this.systemConfig.set(key, value)
        }
      })
    } else {
      // 处理键值对参数
      this.systemConfig.set(...args)
    }
  }

  setUserConfig (...args) {
    if (args.length === 1 && typeof args[0] === 'object') {
      // 处理对象参数，支持删除属性
      const config = args[0]
      Object.keys(config).forEach(key => {
        const value = config[key]
        if (value === undefined) {
          // 如果值为undefined，删除该属性
          this.userConfig.delete(key)
        } else {
          // 否则设置属性值
          this.userConfig.set(key, value)
        }
      })
    } else {
      // 处理键值对参数
      this.userConfig.set(...args)
    }
  }

  reset () {
    this.systemConfig.clear()
    this.userConfig.clear()
  }
}
