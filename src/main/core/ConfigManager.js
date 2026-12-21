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
  TRACKER_SOURCE_OPTIONS,
  RETIRED_TRACKER_SOURCES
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
        'task-priorities': {},
        // GitHub 镜像：下载任务 URL 由引擎改写镜像并自动回退原始地址
        'use-github-mirror': true,
        'github-mirror-urls': ['gh-proxy.com', 'ghfast.top'],
        // 任务优先性引擎：高优先度任务优先启动并获得更多连接数/带宽
        'task-priority-enabled': true,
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
        'hide-app-menu': false,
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
        // 更新渠道：stable（正式版）/ beta（最新预发布版）/ all（全部）
        'update-channel': 'stable',
        'window-state': {},
        'extension-intercept-all-downloads': false,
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
    // Remove aria2c unrecognized options
    const { others } = separateConfig(this.systemConfig.store)
    if (others && Object.keys(others).length > 0) {
      Object.keys(others).forEach(key => {
        this.systemConfig.delete(key)
      })
    }

    // 旧版本默认把 'pause': true 持久化进了 system store，启动时会变成
    // --pause=true 全局参数：引擎经 --input-file 恢复会话时，该全局值会
    // 污染所有未显式标注 pause 的任务条目，导致引擎任何一次重启（崩溃后
    // 自动重启、应用重启）都把原本下载中的任务全部强制暂停。会话文件由
    // save-session-interval 周期落盘、退出前也会整体暂停并保存，任务该不
    // 该恢复由条目自身的 pause 标记决定，全局开关必须清除。
    if (this.systemConfig.has('pause')) {
      this.systemConfig.delete('pause')
    }

    const proxy = this.getUserConfig('proxy', { mode: PROXY_MODE.SYSTEM })
    // 兼容旧版配置（enable 字段）
    let proxyMode = proxy.mode
    if (!proxyMode && proxy.enable !== undefined) {
      proxyMode = proxy.enable ? PROXY_MODE.CUSTOM : PROXY_MODE.NONE
    }
    const { server, bypass, scope = [] } = proxy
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

    const lpdEnabled = this.systemConfig.get('bt-enable-lpd')
    if (lpdEnabled === undefined || lpdEnabled === null) {
      this.setSystemConfig('bt-enable-lpd', true)
    }

    // Deduplicate tracker URLs then enforce length limit.
    // This runs at every startup so the engine never receives duplicate
    // trackers from the global bt-tracker config.
    let tracker = deduplicateTrackerString(this.systemConfig.get('bt-tracker'))
    tracker = reduceTrackerString(tracker)
    this.setSystemConfig('bt-tracker', tracker)

    // 同步用户设置的 User-Agent 到系统配置
    const userAgent = this.getUserConfig('userAgent')
    if (userAgent) {
      this.setSystemConfig('user-agent', userAgent)
    }

    // === 下载速度优化迁移 ===
    // min-split-size 过小（1M）会导致高带宽下每个分片的 HTTP Range
    // 请求往返开销占比过高，连接利用率下降，表现为"几秒后速度下降"。
    // 4M 是分片数与请求开销之间的平衡点（分片过大会使中小文件分片数
    // 不足、连接用不满）。低于 1M 的过小值同样拉低利用率，统一提升到 4M。
    const currentMinSplitSize = this.systemConfig.get('min-split-size')
    if (!currentMinSplitSize || currentMinSplitSize === '1M' || currentMinSplitSize === '1m') {
      this.setSystemConfig('min-split-size', '4M')
    }

    // disk-cache 提供多连接并发写入的缓冲，默认未设置（aria2 默认 16M）。
    // 16M 缓冲在高速下载时会被写满，aria2 必须等待落盘才能继续接收，
    // 造成周期性速度抖动。缺失时设置 128M（与内置 aria2.conf 模板一致）；
    // 用户显式配置的值保持尊重。
    const currentDiskCache = this.systemConfig.get('disk-cache')
    if (currentDiskCache === undefined) {
      this.setSystemConfig('disk-cache', '128M')
    }

    // 将 stream-piece-selector 从 geom 迁移到 default，
    // geom 会导致后期片段越来越大，并行度降低，速度逐渐下降
    const currentSelector = this.systemConfig.get('stream-piece-selector')
    if (!currentSelector || currentSelector === 'geom') {
      this.setSystemConfig('stream-piece-selector', 'default')
    }

    // bt-stop-timeout 未在设置界面暴露，但旧版本曾把默认值 300 持久化进
    // system.json（electron-store 的 defaults 不会覆盖已持久化的值，仅改
    // 默认值无效）。非 0 值会让引擎在 BT 下载连续零速度一段时间后强制
    // 停止任务并报错，无节点挂机场景必然触发，统一迁移为 0（禁用）。
    const currentBtStopTimeout = this.systemConfig.get('bt-stop-timeout')
    if (currentBtStopTimeout === undefined || Number(currentBtStopTimeout) > 0) {
      this.setSystemConfig('bt-stop-timeout', 0)
    }

    // 将 retry-wait 迁移到 5，给 CDN 限流场景更多恢复时间
    const currentRetryWait = this.systemConfig.get('retry-wait')
    if (currentRetryWait === undefined || Number(currentRetryWait) < 5) {
      this.setSystemConfig('retry-wait', 5)
    }

    // 将 timeout 迁移到 60，避免大文件传输时连接被过早断开
    const currentTimeout = this.systemConfig.get('timeout')
    if (currentTimeout === undefined || Number(currentTimeout) < 60) {
      this.setSystemConfig('timeout', 60)
    }

    // 将 connect-timeout 迁移到 20，给慢速 DNS 解析更多时间
    const currentConnectTimeout = this.systemConfig.get('connect-timeout')
    if (currentConnectTimeout === undefined || Number(currentConnectTimeout) < 20) {
      this.setSystemConfig('connect-timeout', 20)
    }

    // 将 lowest-speed-limit 迁移到 1K，容忍慢速 CDN 连接（如 dl.hdslb.com）
    const currentLowestSpeed = this.systemConfig.get('lowest-speed-limit')
    if (currentLowestSpeed === undefined || currentLowestSpeed === '10K' || currentLowestSpeed === '10k') {
      this.setSystemConfig('lowest-speed-limit', '1K')
    }

    // 将 bt-tracker 超时从旧默认 30s 迁移到 10s（与内置 aria2.conf 一致），
    // 失效 tracker 更快放弃，加快 announce 周期和节点发现
    const currentBtTrackerConnTimeout = this.systemConfig.get('bt-tracker-connect-timeout')
    if (currentBtTrackerConnTimeout === undefined || Number(currentBtTrackerConnTimeout) === 30) {
      this.setSystemConfig('bt-tracker-connect-timeout', 10)
    }
    const currentBtTrackerTimeout = this.systemConfig.get('bt-tracker-timeout')
    if (currentBtTrackerTimeout === undefined || Number(currentBtTrackerTimeout) === 30) {
      this.setSystemConfig('bt-tracker-timeout', 10)
    }

    // 将 bt-max-peers 从旧默认 0（无限制）迁移到 128（与内置 aria2.conf 一致）。
    // 无限制会并发连接过多 peer，每个 peer 占用一个 socket 与命令对象，
    // 在大种子场景下反而拖慢下载并占用资源。
    const currentBtMaxPeers = this.systemConfig.get('bt-max-peers')
    if (currentBtMaxPeers === 0) {
      this.setSystemConfig('bt-max-peers', 128)
    }

    // bt-request-timeout 缺失时默认 30s（aria2 默认 60s）。
    // 卡死 peer 的请求槽位更快超时释放并重发，提升 BT 下载容错速度。
    const currentBtRequestTimeout = this.systemConfig.get('bt-request-timeout')
    if (currentBtRequestTimeout === undefined) {
      this.setSystemConfig('bt-request-timeout', 30)
    }

    // 删除 enable-http-pipelining，该选项会导致部分 HTTPS 服务器 TLS 握手失败
    if (this.systemConfig.get('enable-http-pipelining') !== undefined) {
      this.systemConfig.delete('enable-http-pipelining')
    }

    // 确保 check-certificate 为 false，避免因证书验证导致 HTTPS 下载失败
    if (this.systemConfig.get('check-certificate') !== false) {
      this.setSystemConfig('check-certificate', false)
    }
  }

  fixUserConfig () {
    // Fix the value of open-at-login when the user delete
    // the app self-starting item through startup management.
    const openAtLogin = app.getLoginItemSettings(LOGIN_SETTING_OPTIONS).openAtLogin
    if (this.getUserConfig('open-at-login') !== openAtLogin) {
      this.setUserConfig('open-at-login', openAtLogin)
    }

    const uiScopeAll = [
      'date-filter',
      'task-category-select',
      'task-item',
      'preference-card',
      'aside',
      'subnav'
    ]
    const shouldResetUiScope = (value) => {
      if (!Array.isArray(value) || value.length === 0) return true
      return value.some(s => ['floating-bar', 'task-plan', 'speedometer'].includes(`${s}`.trim()))
    }
    const uiOpacityScope = this.getUserConfig('background-ui-opacity-scope')
    if (shouldResetUiScope(uiOpacityScope)) {
      this.setUserConfig('background-ui-opacity-scope', uiScopeAll)
    }
    const uiFrostedBlurScope = this.getUserConfig('background-ui-frosted-blur-scope')
    if (shouldResetUiScope(uiFrostedBlurScope)) {
      this.setUserConfig('background-ui-frosted-blur-scope', uiScopeAll)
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
    } else {
      // 1) 剔除已下线的源（ngosang 归档后 all / all_ip 不再更新，已从选项里移除）
      let next = trackerSource.filter(source => !RETIRED_TRACKER_SOURCES.includes(source))

      // 2) 旧版内置 CDN 源用的是 cdn.jsdelivr.net —— 这个域名对 ngosang 仓库
      //    实测不可达（对 XIU2 也只是勉强可用），就地换成 fastly 节点。
      const upgraded = next.map(source => (typeof source === 'string'
        ? source.replace(/^https:\/\/cdn\.jsdelivr\.net\/gh\//i, 'https://fastly.jsdelivr.net/gh/')
        : source))
      if (upgraded.some((source, i) => source !== next[i])) {
        next = upgraded
      }
      if (next.length === 0) {
        next = getDefaultTrackerSources()
      }

      // 3) 旧版默认会把全部内置源都选上（含 all 级与 CDN 镜像），总量超过
      //    bt-tracker 上限，按顺序合并时 XIU2 整段被截掉。只在「用户没动过、
      //    仍是内置全选」时换成新的 best 级默认。
      const builtinValues = new Set()
      let builtinCount = 0
      ;(TRACKER_SOURCE_OPTIONS || []).forEach(group => {
        ;(group.options || []).forEach(opt => {
          if (!opt.value) return
          builtinCount += 1
          builtinValues.add(opt.value)
          builtinValues.add(opt.value.replace(
            'https://fastly.jsdelivr.net/',
            'https://cdn.jsdelivr.net/'
          ))
        })
      })
      const isLegacyBuiltinAll = next.length === builtinCount &&
        next.every(source => builtinValues.has(source))
      if (isLegacyBuiltinAll) {
        next = getDefaultTrackerSources()
      }

      if (JSON.stringify(next) !== JSON.stringify(trackerSource)) {
        this.setUserConfig('tracker-source', next)
      }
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
