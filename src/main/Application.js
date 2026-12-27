import { EventEmitter } from 'node:events'
import { isEmpty, isEqual } from '@shared/utils/object'
import { readFile, unlink, existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { extname, basename, join } from 'node:path'
import { randomBytes } from 'node:crypto'
import { app, clipboard, shell, dialog } from 'electron'
import is from '@shared/platform'

import ConfigStore from './core/ConfigStore'

import {
  APP_RUN_MODE,
  AUTO_SYNC_TRACKER_INTERVAL,
  AUTO_SYNC_ED2K_SERVER_INTERVAL,
  BUILTIN_ED2K_SERVERS,
  ONE_HOUR,
  PROXY_SCOPES,
  PROXY_MODE,
  ADD_TASK_TYPE
} from '@shared/constants'
import { checkIsNeedRunAdvanced, detectResource, sanitizeLink } from '@shared/utils'
import {
  deduplicateTrackers,
  fetchBtTrackerFromSource,
  reduceTrackerString
} from '@shared/utils/tracker'
import { fetchEd2kServersFromSource } from '@shared/utils/ed2k'
import { getLanguage } from '@shared/locales'
import { getEngineList, getSystemHttpProxy } from './utils'
import { repairDownloadFilePermission as repairFilePermission } from './utils/filePermissionRepair'
import * as taskPlanService from './services/TaskPlanService'
import { registerCommands } from './commands'
import * as extensionServer from './core/ExtensionServer'
import * as playbackController from './playback/PlaybackController'
import * as updateNotifier from './updater/UpdateNotifier'
import logger from './core/LogManager'
import Context from './core/Context'
import ConfigManager from './core/ConfigManager'
import { setupLocaleManager } from './ui/Locale'
import Engine from './core/Engine'
import EngineClient from './core/EngineClient'
import BtSeedTargetManager from './core/BtSeedTargetManager'
import { mediaEngineService } from './engine/MediaEngineService'
import AutoLaunchManager from './core/AutoLaunchManager'
import UpdateManager from './core/UpdateManager'
import EnergyManager from './core/EnergyManager'
import ResourceGovernor from './core/ResourceGovernor'
import ProtocolManager from './core/ProtocolManager'
import WindowManager from './ui/WindowManager'
import MenuManager from './ui/MenuManager'
import TouchBarManager from './ui/TouchBarManager'
import TrayManager from './ui/TrayManager'
import DockManager from './ui/DockManager'
import ThemeManager from './ui/ThemeManager'
import { registerIpcListeners, registerIpcInvokes } from './ipc'


export default class Application extends EventEmitter {
  constructor () {
    super()
    this.isReady = false
    this._updateStatusInitialized = false
    this._taskPlanTriggered = false
    this._taskPlanHasCompletionSinceEnabled = false
    this._taskPlanKey = ''
    this._taskPlanCheckTimer = null
    this._taskPlanScheduleTimer = null
    this._taskPlanScheduledNotBeforeTime = null
    this._videoSnifferConfig = {
      enabled: true,
      formats: ['m4s', 'mp4', 'flv', 'm3u8', 'm3u', 'ts', 'm2ts', 'mts', 'cmfv', 'cmfa', 'mp2t', 'webm', 'mkv', 'mov', 'avi', 'wmv', 'mpd', 'ism', 'ismc', 'ogv', '3gp', 'm4v', 'mpeg', 'mp3', 'm4a', 'aac', 'ogg', 'wav', 'flac', 'opus'],
      autoCombine: true
    }
    this._clipboardWatchTimer = null
    this._clipboardLastText = ''
    this._clipboardLastTriggerAt = 0
    this._clipboardChecking = false

    // 独立任务进度窗口的平均速度采样 (gid -> [{bytes, durationMs}])
    this._progressSpeedSamples = new Map()

    // 安全机制：挑战-响应认证
    this.startupNonce = randomBytes(8).toString('hex')
    this.challenges = new Map()
    this.sessionTokens = new Map()
    // B 站资源弹窗的流清单（token -> { payload, mergeFormat, createdAt }）。
    // 数据留在主进程内存里，独立窗口按 token 取，不把整份清单塞进 URL。
    this._biliResourceSessions = new Map()
    // 应用 → 扩展的反向请求（目前只有番剧资源窗的「按集取播放地址」）：
    // 复用扩展建立的那条已认证 WebSocket，按 id 关联响应。
    this._extensionWsPending = new Map()
    this._extensionWsSeq = 0
    this.tokenVersion = Date.now()
    this.sessionTokenTTL = 24 * 60 * 60 * 1000 // session token 24小时过期

    // 定期清理过期的 challenge 和 session tokens（保存引用，退出时清除）
    this._tokenCleanupTimer = setInterval(() => {
      this.cleanupExpiredChallenges()
      this.cleanupExpiredSessionTokens()
    }, 60000) // 每分钟清理一次

    // 播放（独立播放器窗口）：数据侧句柄与"边下边播"的状态
    this.playbackSession = null
    this.playbackEngine = null
    this.mediaStream = null
    // 优先下载提示（播放头 → 下载引擎）与"等数据"重试
    this.playbackHint = null
    this._streamRetryTimer = null
    this._streamRetryAttempts = 0
    // 可用性图（下载引擎片位图 → 媒体引擎）与它的定时器
    this._availTimer = null
    this._availPath = ''

    // 早期就绪 Promise：窗口创建只依赖 init 前半段（配置/菜单/窗口管理器/
    // IPC handler），后半段的引擎启动、系统代理解析、RPC 获取等耗时步骤
    // 在后台继续，让主窗口在启动后尽快可见，而不是等整个 init 完成。
    this._earlyInitPromise = new Promise((resolve, reject) => {
      this._earlyInitResolve = resolve
      this._earlyInitReject = reject
    })

    this._initPromise = this.init()
  }

  stopTokenCleanupTimer () {
    if (this._tokenCleanupTimer) {
      clearInterval(this._tokenCleanupTimer)
      this._tokenCleanupTimer = null
    }
  }

  async init () {
    // ===== 早期阶段（窗口创建的充分条件）=====
    // 以下步骤全部同步且轻量：配置/日志/多语言/菜单/窗口管理器/IPC handler。
    // handleIpcInvokes 必须在任何窗口创建前注册：
    // macOS 首次启动会触发 activate，可能在 init 后半段（引擎启动耗时数秒）
    // 就打开窗口，若此时 handler 未注册，渲染进程 bootstrap 调用
    // get-app-config 会直接失败导致前端永远不挂载。
    // 各 handler 内部已对未就绪组件做守卫，提前注册是安全的。
    try {
      // 系统语言必须在 initLocaleManager 之前写进 LERXU_LOCALE：
      // `getLanguage('auto')` 读的就是它（渲染进程也继承同一个值）。
      // 之前只在创建窗口前注入，主进程解析 'auto' 时读到空值 → 恒回退 en-US，
      // 表现为「界面是中文、macOS 顶部菜单却是英文」（2026-10-24 实测）。
      this.injectSystemLocale()

      this.initContext()

      this.initConfigManager()

      this.setupLogger()

      this.initLocaleManager()

      this.setupApplicationMenu()

      this.initWindowManager()

      this.handleIpcInvokes()
    } catch (err) {
      this._earlyInitReject(err)
      throw err
    }
    // 早期初始化完成：此后创建窗口是安全的（渲染进程 bootstrap 所需的
    // get-app-config 只依赖 configManager/context；engine:rpc 带未就绪
    // 守卫，渲染进程轮询对引擎未就绪有静默降级与重连机制）。
    this._earlyInitResolve()

    // ===== 晚期阶段（耗时，后台进行，不阻塞窗口显示）=====

    // 在启动引擎前，如果使用系统代理模式，先获取系统代理地址
    await this.initSystemProxyIfNeeded()

    await this.startEngine()

    this.initEngineClient()

    this.initThemeManager()

    this.initTrayManager()

    this.initTouchBarManager()

    this.initDockManager()

    this.initAutoLaunchManager()

    this.initEnergyManager()

    this.initProtocolManager()

    this.initUpdaterManager()

    this.handleCommands()

    this.handleEvents()

    this.handleIpcMessages()

    this.initAppHttpServer()

    // 应用启动时自动获取引擎信息
    await this.autoFetchEngineInfo()

    // 应用启动时自动获取引擎列表
    await this.autoFetchEngineList()

    this.emit('application:initialized')
  }

  async initSystemProxyIfNeeded () {
    try {
      const proxy = this.configManager.getUserConfig('proxy', { mode: PROXY_MODE.SYSTEM })
      let proxyMode = proxy.mode
      if (!proxyMode && proxy.enable !== undefined) {
        proxyMode = proxy.enable ? PROXY_MODE.CUSTOM : PROXY_MODE.NONE
      }
      const { bypass, scope = [] } = proxy

      if (proxyMode === PROXY_MODE.SYSTEM && scope.includes(PROXY_SCOPES.DOWNLOAD)) {
        logger.info('[Lerxu] System proxy mode enabled, fetching system proxy...')
        const systemProxy = await getSystemHttpProxy()
        if (systemProxy) {
          logger.info('[Lerxu] System proxy detected:', systemProxy)
          this.configManager.setSystemConfig({
            'all-proxy': systemProxy,
            'no-proxy': bypass || ''
          })
        } else {
          logger.warn('[Lerxu] No system proxy detected, downloads will use direct connection')
          this.configManager.setSystemConfig({
            'all-proxy': '',
            'no-proxy': ''
          })
        }
      }
    } catch (error) {
      logger.warn('[Lerxu] Failed to initialize system proxy:', error.message)
    }
  }

  // ===== 浏览器扩展通信:公共处理逻辑(HTTP 与 WebSocket 共用) =====

  // 验证扩展授权签名(挑战码 + extensionId + timestamp → SHA-256)
  // 供 HTTP /lerxu/authorize 与 WebSocket 连接认证共用
  _verifyExtensionAuthorize (...args) { return extensionServer._verifyExtensionAuthorize(this, ...args) }
  _getEffectiveTheme (...args) { return extensionServer._getEffectiveTheme(this, ...args) }
  _getExtensionConfig (...args) { return extensionServer._getExtensionConfig(this, ...args) }
  _setExtensionConfig (...args) { return extensionServer._setExtensionConfig(this, ...args) }
  _handleExtensionAdd (...args) { return extensionServer._handleExtensionAdd(this, ...args) }
  _getExtensionTasks (...args) { return extensionServer._getExtensionTasks(this, ...args) }
  initAppHttpServer (...args) { return extensionServer.initAppHttpServer(this, ...args) }
  _initExtensionWebSocket (...args) { return extensionServer._initExtensionWebSocket(this, ...args) }
  _handleWsRequest (...args) { return extensionServer._handleWsRequest(this, ...args) }
  _requestExtensionPlayUrls (...args) { return extensionServer._requestExtensionPlayUrls(this, ...args) }
  _pickBiliStream (...args) { return extensionServer._pickBiliStream(this, ...args) }
  _buildBiliBangumiSelections (...args) { return extensionServer._buildBiliBangumiSelections(this, ...args) }
  async autoFetchEngineInfo () {
    try {
      logger.info('[Lerxu] Auto fetching engine info on app startup')
      const engineInfo = await this.getEngineVersionInfo()
      logger.info('[Lerxu] Engine info fetched successfully:', engineInfo)

      // 发送引擎信息到所有窗口
      this.sendCommandToAll('engine-version-info', engineInfo)
    } catch (error) {
      logger.warn('[Lerxu] Failed to fetch engine info on startup:', error.message)
      // 发送错误信息到前端
      this.sendCommandToAll('engine-version-info', {
        error: error.message,
        version: 'Unknown',
        architecture: 'Unknown',
        features: [],
        dependencies: [],
        compileInfo: 'Unknown'
      })
    }
  }

  async autoFetchEngineList () {
    try {
      logger.info('[Lerxu] Auto fetching engine list on app startup')
      const { platform, arch } = process
      const engineList = getEngineList(platform, arch)
      logger.info('[Lerxu] Engine list fetched successfully:', engineList)

      // 发送引擎列表到所有窗口
      this.sendCommandToAll('engine-list', {
        engines: engineList,
        platform,
        arch,
        timestamp: Date.now()
      })
    } catch (error) {
      logger.warn('[Lerxu] Failed to fetch engine list on startup:', error.message)
      // 发送错误信息到前端
      this.sendCommandToAll('engine-list', {
        error: error.message,
        engines: [],
        platform: process.platform,
        arch: process.arch,
        timestamp: Date.now()
      })
    }
  }

  /**
   * 把系统语言写进 `LERXU_LOCALE`（主进程与所有渲染进程共用）。
   *
   * ⚠️ 必须在 `initLocaleManager()` 之前调用：`shared/locales` 的
   * `getSystemLocale()` 只认这个环境变量（不再为 `app.getLocale()` 走 IPC），
   * 而 `getLanguage('auto')` 正是用它解析「跟随系统」。
   */
  injectSystemLocale () {
    try {
      process.env.LERXU_LOCALE = app.getLocale()
    } catch (e) {
      logger.warn('[Lerxu] read system locale failed:', e && e.message ? e.message : e)
    }
  }

  initContext () {
    this.context = new Context()
  }

  initConfigManager () {
    this.configListeners = {}
    this.configManager = new ConfigManager()
    this.loadVideoSnifferConfig()
  }

  loadVideoSnifferConfig () {
    try {
      const savedEnabled = this.configManager.getUserConfig('video-sniffer-enabled')
      const savedFormats = this.configManager.getUserConfig('video-sniffer-formats')
      const savedAutoCombine = this.configManager.getUserConfig('video-sniffer-auto-combine')

      if (savedEnabled !== undefined || savedFormats !== undefined || savedAutoCombine !== undefined) {
        this._videoSnifferConfig = {
          enabled: savedEnabled !== undefined ? savedEnabled : true,
          formats: Array.isArray(savedFormats) ? savedFormats : ['m4s', 'mp4', 'flv', 'm3u8', 'm3u', 'ts', 'm2ts', 'mts', 'cmfv', 'cmfa', 'mp2t', 'webm', 'mkv', 'mov', 'avi', 'wmv', 'mpd', 'ism', 'ismc', 'ogv', '3gp', 'm4v', 'mpeg', 'mp3', 'm4a', 'aac', 'ogg', 'wav', 'flac', 'opus'],
          autoCombine: savedAutoCombine !== undefined ? savedAutoCombine : true
        }
        logger.log('[Lerxu] Video sniffer config loaded from disk:', this._videoSnifferConfig)
      }
    } catch (e) {
      logger.warn('[Lerxu] Failed to load video sniffer config from disk:', e)
    }
  }

  offConfigListeners () {
    try {
      Object.keys(this.configListeners).forEach((key) => {
        this.configListeners[key]()
      })
    } catch (e) {
      logger.warn('[Lerxu] offConfigListeners===>', e)
    }
    this.configListeners = {}
  }

  setupLogger () {
    const { userConfig } = this.configManager
    const key = 'log-level'
    const logLevel = userConfig.get(key)
    logger.transports.file.level = logLevel

    this.configListeners[key] = userConfig.onDidChange(key, async (newValue, oldValue) => {
      logger.info(`[Lerxu] detected ${key} value change event:`, newValue, oldValue)
      logger.transports.file.level = newValue
    })

    // 注意：configListeners 的 key 必须唯一，watchCustomKeymapChange 中
    // 也监听了 'custom-keymap'，同名会覆盖导致前一个卸载函数丢失。
    const keymapKey = 'custom-keymap:menu'
    this.configListeners[keymapKey] = userConfig.onDidChange('custom-keymap', async (newValue, oldValue) => {
      try {
        logger.info('[Lerxu] detected custom-keymap change, rebuilding application menu')
        this.menuManager && this.menuManager.setup()
      } catch (e) {
        logger.warn('[Lerxu] rebuild menu failed after custom-keymap change:', e && e.message ? e.message : e)
      }
    })
  }

  initLocaleManager () {
    this.locale = this.configManager.getLocale()
    this.localeManager = setupLocaleManager(this.locale)
    this.i18n = this.localeManager.getI18n()
  }

  setupApplicationMenu () {
    this.menuManager = new MenuManager()
    this.menuManager.setup(this.locale)
  }

  adjustMenu () {
    if (is.mas()) {
      const visibleStates = {
        'app.check-for-updates': false,
        'task.new-bt-task': false
      }
      this.menuManager.updateMenuStates(visibleStates, null, null)
      this.trayManager.updateMenuStates(visibleStates, null, null)
    }
  }

  async startEngine () {
    const self = this

    try {
      // RPC secret 仅在首次启动时生成一次，防止未授权的外部 RPC 访问，
      // 后续启动不再重新生成；用户手动修改（包括清空）的值始终保留。
      // secret 通过 systemConfig 传递给 Engine（命令行参数）和 EngineClient。
      if (!this.configManager.getUserConfig('rpc-secret-generated')) {
        const rpcSecret = randomBytes(16).toString('hex')
        this.configManager.setSystemConfig('rpc-secret', rpcSecret)
        this.configManager.setUserConfig('rpc-secret-generated', true)
      }

      this.engine = new Engine({
        systemConfig: this.configManager.getSystemConfig(),
        userConfig: this.configManager.getUserConfig(),
        configManager: this.configManager // 将configManager传递给Engine
      })
      await this.engine.start()
    } catch (err) {
      const message = err && err.message ? err.message : String(err)
      const detail = err && err.details
        ? String(err.details)
        : (err && err.stack ? String(err.stack) : '')
      dialog.showMessageBox({
        type: 'error',
        title: this.i18n.t('app.system-error-title'),
        message: this.i18n.t('app.system-error-message', { message }),
        detail: detail || undefined
      }).then(_ => {
        setTimeout(() => {
          self.quit()
        }, 100)
      })
    }
  }

  async stopEngine () {
    logger.info('[Lerxu] stopEngine===>')
    try {
      // 引擎已停止（如 will-quit 已调用 engine.stop()）时跳过所有 RPC 调用，
      // 避免 fetch failed 噪声和 undefined is not iterable 崩溃。
      if (!this.engine || !this.engine.instance) {
        logger.info('[Lerxu] Engine already stopped, skipping RPC shutdown')
        return
      }

      const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms))

      await this.pauseTasksBeforeExit('shutdown')

      await Promise.race([
        this.engineClient.call('saveSession'),
        wait(1200)
      ])

      const graceful = await Promise.race([
        this.engineClient.shutdown({ force: false }),
        wait(1500)
      ])
      if (graceful !== 'OK') {
        await Promise.race([
          this.engineClient.shutdown({ force: true }),
          wait(1200)
        ])
      }
      logger.info('[Lerxu] stopEngine.engine.stop===>')
      // 直接 await engine.stop()，确保 app.exit() 前子进程已收到信号。
      // 原实现用 setImmediate 调度，但 quit() 紧接着调用 app.exit() 同步
      // 退出主进程，setImmediate 回调永不执行，导致引擎子进程变孤儿。
      await this.engine.stop()
    } catch (err) {
      logger.warn('[Lerxu] shutdown engine fail: ', err.message)
    } finally {
      // no finally
    }
  }

  initEngineClient () {
    const port = this.configManager.getSystemConfig('rpc-listen-port')
    const secret = this.configManager.getSystemConfig('rpc-secret')
    this.engineClient = new EngineClient({
      port,
      secret
    })
    // 引擎通知事件（onDownloadStart 等）广播到所有渲染窗口
    this.engineClient.setEventForwarder((name, ...args) => {
      this.broadcastEngineEvent(name, ...args)
    })
    // 单任务做种目标监控（种子任务专属高级选项）：恢复持久化目标并按需轮询
    if (this.btSeedTargetManager) {
      this.btSeedTargetManager.stop()
    }
    this.btSeedTargetManager = new BtSeedTargetManager(this)
  }

  /**
   * 等待引擎客户端就绪（有界）。
   *
   * 主窗口的创建早于引擎就绪（见 init 中的早期/晚期阶段划分），渲染进程
   * 启动期的引擎调用因此可能早于 initEngineClient 到达。返回已就绪的
   * 客户端；超时仍未就绪则返回 null，由调用方按 engine not ready 降级。
   */
  async waitForEngineClient (timeout = 5000) {
    if (this.engineClient) {
      return this.engineClient
    }
    const deadline = Date.now() + timeout
    while (Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 100))
      if (this.engineClient) {
        return this.engineClient
      }
    }
    return null
  }

  broadcastEngineEvent (name, ...args) {
    if (!this.windowManager) {
      return
    }
    this.windowManager.getWindowList().forEach((win) => {
      try {
        win.webContents.send('engine:event', { name, args })
      } catch (e) {}
    })
  }

  /**
   * 渲染进程引擎 RPC 的统一转发路径（主进程持有与引擎的 WebSocket 长连接）。
   *
   * `engine:rpc` IPC 走这里，返回统一的
   * `{ ok, result }` / `{ ok: false, error: { code, message } }` 合同：
   * Electron 的 IPC 结构化克隆不会传输 Error 的自定义属性（code），
   * 直接 throw 会导致渲染进程拿不到错误码，因此错误以普通对象返回。
   */
  async callEngineRpc (method, args = []) {
    if (!method) {
      return { ok: false, error: { message: 'engine rpc method is required' } }
    }
    // 主窗口在早期初始化阶段就已创建，而 initEngineClient 在
    // startEngine（二进制探测 + spawn，可能耗时数秒）之后才执行。
    // 渲染进程启动期的轮询会落在这个空窗内，此前直接回
    // 'engine not ready' 会让渲染进程产生未捕获的 Promise rejection。
    // 这里做有界等待：引擎客户端一就绪即放行，超时才按未就绪处理。
    const client = await this.waitForEngineClient()
    if (!client) {
      return { ok: false, error: { message: 'engine not ready' } }
    }
    try {
      const result = method === 'multicall'
        ? await client.multicall(args && args[0] ? args[0] : [])
        : await client.callForRenderer(method, ...(Array.isArray(args) ? args : []))
      return { ok: true, result }
    } catch (err) {
      return {
        ok: false,
        error: {
          code: err && err.code !== undefined ? err.code : undefined,
          message: err && err.message ? err.message : 'engine rpc failed'
        }
      }
    }
  }

  // 缓存 taskHistory store 实例，避免每次添加任务 / 退出时重复创建
  // 并全量解析历史 JSON（历史越大同步阻塞越明显）
  getTaskHistoryStore () {
    if (!this._taskHistoryStore) {
      this._taskHistoryStore = new ConfigStore({
        name: 'taskHistory',
        // 与 quit() 中历史记录 store 的 cwd 保持一致
        cwd: process.env.NODE_ENV === 'development' ? './dev-config' : undefined
      })
    }
    return this._taskHistoryStore
  }

  async generateUniqueTaskName (suggestedFilename) {
    if (!suggestedFilename) {
      return suggestedFilename
    }

    try {
      const existingTasks = []
      const active = await this.engineClient.call('tellActive', ['gid', 'files'])
      if (Array.isArray(active) && active.length > 0) {
        existingTasks.push(...active)
      }
      const waiting = await this.engineClient.call('tellWaiting', 0, 1000, ['gid', 'files'])
      if (Array.isArray(waiting) && waiting.length > 0) {
        existingTasks.push(...waiting)
      }
      const stopped = await this.engineClient.call('tellStopped', 0, 10000, ['gid', 'files'])
      if (Array.isArray(stopped) && stopped.length > 0) {
        existingTasks.push(...stopped)
      }

      const existingNames = new Set()
      for (const task of existingTasks) {
        if (task.files && task.files.length > 0) {
          const path = task.files[0].path || ''
          const name = basename(path)
          if (name) {
            existingNames.add(name)
          }
        }
      }

      const historyTasks = this.getTaskHistoryStore().get('tasks', [])
      const deletedGids = new Set(
        (Array.isArray(this.getTaskHistoryStore().get('deletedGids', [])) ? this.getTaskHistoryStore().get('deletedGids', []) : [])
          .map(gid => `${gid}`)
      )
      if (Array.isArray(historyTasks)) {
        for (const task of historyTasks) {
          if (!task || deletedGids.has(`${task.gid || ''}`)) {
            continue
          }
          let name = null
          if (task.files && task.files.length > 0) {
            const path = task.files[0].path || ''
            name = basename(path)
          }
          if (!name && task.name) {
            name = task.name
          }
          if (name) {
            existingNames.add(name)
          }
        }
      }

      if (!existingNames.has(suggestedFilename)) {
        return suggestedFilename
      }

      const ext = extname(suggestedFilename)
      const baseName = basename(suggestedFilename, ext)

      for (let i = 1; i <= 100; i++) {
        const newName = `${baseName} (${i})${ext}`
        if (!existingNames.has(newName)) {
          return newName
        }
      }

      return suggestedFilename
    } catch (err) {
      logger.warn('[Lerxu] Failed to generate unique task name:', err.message)
      return suggestedFilename
    }
  }

  initAutoLaunchManager () {
    this.autoLaunchManager = new AutoLaunchManager()
  }

  initEnergyManager () {
    this.energyManager = new EnergyManager()
  }

  initTrayManager () {
    this.trayManager = new TrayManager({
      theme: this.configManager.getUserConfig('tray-theme'),
      systemTheme: this.themeManager.getSystemTheme(),
      speedometer: this.configManager.getUserConfig('tray-speedometer'),
      runMode: this.configManager.getUserConfig('run-mode')
    })

    this.watchTraySpeedometerEnabledChange()
    this.watchCustomKeymapChange()

    this.trayManager.on('mouse-down', ({ focused }) => {
      this.sendCommandToAll('application:update-tray-focused', { focused })
    })

    this.trayManager.on('mouse-up', ({ focused }) => {
      this.sendCommandToAll('application:update-tray-focused', { focused })
    })

    this.trayManager.on('drop-files', (files = []) => {
      this.handleFile(files[0])
    })

    this.trayManager.on('drop-text', (text) => {
      this.handleProtocol(text)
    })
  }

  watchTraySpeedometerEnabledChange () {
    const { userConfig } = this.configManager
    const key = 'tray-speedometer'
    this.configListeners[key] = userConfig.onDidChange(key, async (newValue, oldValue) => {
      logger.info(`[Lerxu] detected ${key} value change event:`, newValue, oldValue)
      this.trayManager.handleSpeedometerEnableChange(newValue)
    })
  }

  watchCustomKeymapChange () {
    const { userConfig } = this.configManager
    const key = 'custom-keymap'
    this.configListeners[key] = userConfig.onDidChange(key, async (newValue, oldValue) => {
      logger.info(`[Lerxu] detected ${key} value change event:`, newValue, oldValue)
      if (this.menuManager) {
        this.menuManager.setup(this.locale)
      } else {
        logger.warn('[Lerxu] menuManager not initialized')
      }
    })
  }

  initDockManager () {
    this.dockManager = new DockManager({
      runMode: this.configManager.getUserConfig('run-mode')
    })
  }

  watchOpenAtLoginChange () {
    const { userConfig } = this.configManager
    const key = 'open-at-login'
    this.configListeners[key] = userConfig.onDidChange(key, async (newValue, oldValue) => {
      logger.info(`[Lerxu] detected ${key} value change event:`, newValue, oldValue)
      if (is.linux()) {
        return
      }

      if (newValue) {
        this.autoLaunchManager.enable()
      } else {
        this.autoLaunchManager.disable()
      }
    })
  }

  watchProtocolsChange () {
    const { userConfig } = this.configManager
    const key = 'protocols'
    this.configListeners[key] = userConfig.onDidChange(key, async (newValue, oldValue) => {
      logger.info(`[Lerxu] detected ${key} value change event:`, newValue, oldValue)

      if (!newValue || isEqual(newValue, oldValue)) {
        return
      }

      logger.info('[Lerxu] setup protocols client:', newValue)
      if (this.protocolManager) {
        this.protocolManager.setup(newValue)
      } else {
        logger.warn('[Lerxu] protocolManager not initialized')
      }
    })
  }

  watchRunModeChange () {
    const { userConfig } = this.configManager
    const key = 'run-mode'
    this.configListeners[key] = userConfig.onDidChange(key, async (newValue, oldValue) => {
      logger.info(`[Lerxu] detected ${key} value change event:`, newValue, oldValue)
      this.trayManager.handleRunModeChange(newValue)

      if (newValue !== APP_RUN_MODE.TRAY) {
        this.dockManager.show()
      } else {
        this.dockManager.hide()
        // Hiding the dock icon will trigger the entire app to hide.
        this.show()
      }
    })
  }

  watchProxyChange () {
    const { userConfig } = this.configManager
    const key = 'proxy'
    this.configListeners[key] = userConfig.onDidChange(key, async (newValue, oldValue) => {
      logger.info(`[Lerxu] detected ${key} value change event:`, newValue, oldValue)
      this.updateManager.setupProxy(newValue)

      const { server, bypass, scope = [] } = newValue
      const proxyMode = newValue.mode

      let system = {}
      if (proxyMode === PROXY_MODE.CUSTOM && server && scope.includes(PROXY_SCOPES.DOWNLOAD)) {
        system = {
          'all-proxy': server,
          'no-proxy': bypass
        }
      } else if (proxyMode === PROXY_MODE.SYSTEM && scope.includes(PROXY_SCOPES.DOWNLOAD)) {
        const systemProxy = await getSystemHttpProxy()
        if (systemProxy) {
          system = {
            'all-proxy': systemProxy,
            'no-proxy': bypass
          }
        } else {
          system = {
            'all-proxy': '',
            'no-proxy': ''
          }
        }
      } else {
        system = {
          'all-proxy': '',
          'no-proxy': ''
        }
      }
      this.configManager.setSystemConfig(system)
      this.engineClient.call('changeGlobalOption', system)

      if (scope.includes(PROXY_SCOPES.DOWNLOAD)) {
        // 代理生效需要重建现有连接：先全部暂停，200ms 后全部恢复。
        // unpauseAll 失败会让所有任务永久停在暂停态（表现为"自动暂停"），
        // 因此失败时重试一次；两步都捕获错误，避免未处理的 rejection。
        setTimeout(() => {
          this.engineClient.call('pauseAll').catch((e) => {
            logger.warn('[Lerxu] proxy change pauseAll failed:', e && e.message)
          })
          setTimeout(() => {
            this.engineClient.call('unpauseAll').catch((e) => {
              logger.warn('[Lerxu] proxy change unpauseAll failed, will retry:', e && e.message)
              setTimeout(() => {
                this.engineClient.call('unpauseAll').catch((e2) => {
                  logger.error('[Lerxu] proxy change unpauseAll retry failed:', e2 && e2.message)
                })
              }, 1000)
            })
          }, 200)
        }, 0)
      }
    })
  }

  watchLocaleChange () {
    const { userConfig } = this.configManager
    const key = 'locale'
    this.configListeners[key] = userConfig.onDidChange(key, async (newValue, oldValue) => {
      logger.info(`[Lerxu] detected ${key} value change event:`, newValue, oldValue)
      this.localeManager.changeLanguageByLocale(newValue)
        .then(() => {
          this.menuManager.handleLocaleChange(newValue)
          this.trayManager.handleLocaleChange(newValue)
        })
        .catch((err) => {
          logger.warn('[Lerxu] failed to apply locale change:', err)
        })
      const resolvedLocale = getLanguage(newValue)
      this.sendCommandToAll('application:update-locale', { locale: resolvedLocale })
    })
  }

  watchThemeChange () {
    const { userConfig } = this.configManager
    const key = 'theme'
    this.configListeners[key] = userConfig.onDidChange(key, async (newValue, oldValue) => {
      logger.info(`[Lerxu] detected ${key} value change event:`, newValue, oldValue)
      this.themeManager.updateSystemTheme(newValue)
      this.sendCommandToAll('application:update-theme', { theme: newValue })
    })
  }

  watchMacNativeTransparentChange () {
    const { userConfig } = this.configManager
    const key = 'mac-native-transparent'
    this.configListeners[key] = userConfig.onDidChange(key, (newValue, oldValue) => {
      logger.info(`[Lerxu] detected ${key} value change event:`, newValue, oldValue)
      if (this.windowManager && typeof this.windowManager.applyNativeTransparent === 'function') {
        this.windowManager.applyNativeTransparent(!!newValue)
      }
    })
  }

  watchAutoCheckUpdateChange () {
    const { userConfig } = this.configManager
    const key = 'auto-check-update'
    this.configListeners[key] = userConfig.onDidChange(key, async (newValue, oldValue) => {
      logger.info(`[Lerxu] detected ${key} value change event:`, newValue, oldValue)
      if (this.updateManager && typeof this.updateManager.setAutoCheckEnabled === 'function') {
        this.updateManager.setAutoCheckEnabled(!!newValue)
      }
    })
  }

  watchShowProgressBarChange () {
    const { userConfig } = this.configManager
    const key = 'show-progress-bar'
    this.configListeners[key] = userConfig.onDidChange(key, async (newValue, oldValue) => {
      logger.info(`[Lerxu] detected ${key} value change event:`, newValue, oldValue)

      if (newValue) {
        this.bindProgressChange()
      } else {
        this.unbindProgressChange()
      }
    })
  }

  // 端口映射全部交给引擎：XferRust 的 xfer-discovery/upnp.rs 同时实现
  // UPnP IGD 与 NAT-PMP，并在绑定后按**实际** BT 监听端口做 TCP+UDP 双映射、
  // 2 小时租约自动续期、停机撤销。应用侧原先只补映射
  // DHT 的 UDP 端口，但：
  //   1) DHT announce 用的是 BT 端口（implied_port=false），DHT 端口只影响
  //      「别的节点能否向我们查询」，对自身的下载/做种没有收益；
  //   2) 引擎的 DHT 节点是**每任务**一个，只有第一个任务能拿到配置的
  //      dht-listen-port，其余回退随机端口，应用映射的那个端口大概率没人用；
  //   3) 旧 NAT 库默认未启用 NAT-PMP，应用从未真正走过 NAT-PMP，
  //      却按「UPnP / NAT-PMP」两个协议做宣传，且一个 UDP 端口还多映射了 TCP。
  // 因此删除该依赖，只保留引擎侧的映射（开关 enable-upnp 仍照旧生效）。

  syncTrackers (source, proxy) {
    if (isEmpty(source)) {
      return
    }

    setTimeout(() => {
      fetchBtTrackerFromSource(source, proxy).then((data) => {
        logger.warn('[Lerxu] auto sync tracker data:', data)
        if (!data || data.length === 0) {
          return
        }

        // Split raw text responses into individual tracker URLs and
        // deduplicate — different sources often return overlapping trackers.
        const uniqueTrackers = deduplicateTrackers(data)
        let tracker = uniqueTrackers.join(',')
        tracker = reduceTrackerString(tracker)
        this.savePreference({
          system: {
            'bt-tracker': tracker
          },
          user: {
            'last-sync-tracker-time': Date.now()
          }
        })
      }).catch((err) => {
        logger.warn('[Lerxu] auto sync tracker failed:', err.message)
      })
    }, 500)
  }

  autoSyncTrackers () {
    const enable = this.configManager.getUserConfig('auto-sync-tracker')
    const lastTime = this.configManager.getUserConfig('last-sync-tracker-time')

    // 获取用户自定义的更新间隔和具体时间
    const customInterval = this.configManager.getUserConfig('auto-sync-tracker-interval')
    const customTime = this.configManager.getUserConfig('auto-sync-tracker-time')

    // 使用默认间隔或用户自定义间隔
    const interval = customInterval ? customInterval * ONE_HOUR : AUTO_SYNC_TRACKER_INTERVAL

    // 使用新的高级检查函数
    const result = checkIsNeedRunAdvanced(enable, lastTime, interval, customTime)
    logger.info('[Lerxu] auto sync tracker checkIsNeedRunAdvanced:', result, 'interval:', interval, 'customTime:', customTime)
    if (!result) {
      return
    }

    const source = this.configManager.getUserConfig('tracker-source')
    const proxy = this.configManager.getUserConfig('proxy', { enable: false })

    this.syncTrackers(source, proxy)
  }

  syncEd2kServers (source, proxy) {
    if (isEmpty(source)) {
      return
    }

    setTimeout(() => {
      fetchEd2kServersFromSource(source, proxy).then((servers) => {
        logger.warn('[Lerxu] auto sync ed2k servers:', servers.length)
        if (!servers || servers.length === 0) {
          return
        }

        // Merge with builtin servers and dedupe
        const merged = [...new Set([...servers, ...BUILTIN_ED2K_SERVERS])]
        const serversStr = merged.join(',')

        this.savePreference({
          user: {
            'ed2k-default-servers': serversStr,
            'ed2k-last-sync-server-time': Date.now()
          }
        })
      }).catch((err) => {
        logger.warn('[Lerxu] auto sync ed2k servers failed:', err.message)
      })
    }, 500)
  }

  autoSyncEd2kServers () {
    const enable = this.configManager.getUserConfig('ed2k-auto-sync-server')
    const lastTime = this.configManager.getUserConfig('ed2k-last-sync-server-time')

    const customInterval = this.configManager.getUserConfig('ed2k-auto-sync-server-interval')
    const customTime = this.configManager.getUserConfig('ed2k-auto-sync-server-time')

    const interval = customInterval ? customInterval * ONE_HOUR : AUTO_SYNC_ED2K_SERVER_INTERVAL

    const result = checkIsNeedRunAdvanced(enable, lastTime, interval, customTime)
    logger.info('[Lerxu] auto sync ed2k servers checkIsNeedRunAdvanced:', result, 'interval:', interval, 'customTime:', customTime)
    if (!result) {
      return
    }

    const source = this.configManager.getUserConfig('ed2k-server-source')
    const proxy = this.configManager.getUserConfig('proxy', { enable: false })

    this.syncEd2kServers(source, proxy)
  }

  async autoResumeTask () {
    const enabled = this.configManager.getUserConfig('resume-all-when-app-launched')
    if (!enabled) {
      return
    }

    // 获取所有暂停的任务
    try {
      const waitingTasks = await this.engineClient.call('tellWaiting', 0, 1000)
      if (!waitingTasks || waitingTasks.length === 0) {
        return
      }

      // 筛选出可以恢复的任务
      const tasksToResume = []
      for (const task of waitingTasks) {
        const { status, bittorrent, files } = task
        // 只处理暂停状态的任务
        if (status !== 'paused') {
          continue
        }

        // 允许自动恢复磁力任务以继续获取元数据，避免重启后长期停在 0 速度

        // 额外检查：如果是BT任务但没有文件信息，也跳过
        // 这种情况可能是元数据正在获取中
        if (bittorrent && (!files || files.length === 0)) {
          logger.info(`[Lerxu] Skipping BT task ${task.gid} - no files info yet`)
          continue
        }

        // 检查是否是元数据任务（名称以[METADATA]开头）
        const taskName = files && files.length > 0 && files[0].path ? files[0].path : ''
        if (taskName.includes('[METADATA]')) {
          logger.info(`[Lerxu] Skipping metadata task ${task.gid}`)
          continue
        }

        tasksToResume.push(task.gid)
      }

      // 逐个恢复任务
      for (const gid of tasksToResume) {
        try {
          await this.engineClient.call('unpause', gid)
          logger.info(`[Lerxu] Resumed task: ${gid}`)
        } catch (err) {
          logger.warn(`[Lerxu] Failed to resume task ${gid}:`, err.message)
        }
      }
    } catch (error) {
      logger.warn('[Lerxu] Failed to auto resume tasks:', error.message)
      // 如果出错，不要回退到 unpauseAll，因为这可能会恢复不应该恢复的任务
    }
  }

  initWindowManager () {
    this.windowManager = new WindowManager({
      // userConfig 仅作为兜底快照；WindowManager 通过 getUserConfig
      // 每次实时读取最新配置（electron-store 的 store getter 每次
      // 返回新对象，保存旧引用会导致窗口重建后读到过期配置，
      // 例如 mac-native-transparent 开关丢失 → vibrancy 失效）
      userConfig: this.configManager.getUserConfig(),
      getUserConfig: () => this.configManager.getUserConfig()
    })

    this.windowManager.on('window-resized', (data) => {
      this.storeWindowState(data)
    })

    this.windowManager.on('window-moved', (data) => {
      this.storeWindowState(data)
    })

    this.windowManager.on('window-closed', (data) => {
      this.storeWindowState(data)
    })

    this.windowManager.on('enter-full-screen', (window) => {
      this.dockManager.show()
    })

    this.windowManager.on('leave-full-screen', (window) => {
      const mode = this.configManager.getUserConfig('run-mode')
      if (mode === APP_RUN_MODE.TRAY) {
        this.dockManager.hide()
      }
    })

    // 后台资源回收（渲染层挂起 / 内存压力回收 / 工作集清理 / 深度休眠）
    this.initResourceGovernor()
  }

  initResourceGovernor () {
    try {
      this.resourceGovernor = new ResourceGovernor({
        windowManager: this.windowManager,
        getUserConfig: () => this.configManager.getUserConfig(),
        // 用于进入后台/深度休眠前核验是否真有活跃任务（渲染层轮询可能滞后）
        getEngineStat: () => this.callEngineRpc('getGlobalStat').then((res) => {
          if (!res || res.ok === false) return null
          return res.result || null
        })
      })
    } catch (err) {
      logger.warn('[Lerxu] Failed to initialize ResourceGovernor:', err && err.message ? err.message : err)
    }
  }

  storeWindowState (data = {}) {
    const enabled = this.configManager.getUserConfig('keep-window-state')
    if (!enabled) {
      return
    }

    const state = this.configManager.getUserConfig('window-state', {})
    const { page, bounds } = data
    const newState = {
      ...state,
      [page]: bounds
    }
    this.configManager.setUserConfig('window-state', newState)
  }

  async start (page, options = {}) {
    // 只等早期初始化：引擎启动、系统代理解析等耗时步骤在后台继续，
    // 主窗口先行创建并显示，渲染进程对引擎未就绪有降级与重连机制。
    try {
      await this._earlyInitPromise
    } catch (err) {
      logger.error('[Lerxu] Application init failed, cannot start:', err)
      return
    }

    const win = this.showPage(page, options)
    if (!win) {
      logger.error('[Lerxu] showPage returned null, cannot start')
      return
    }

    win.once('ready-to-show', () => {
      this.isReady = true
      this.emit('ready')
    })

    if (is.macOS() && this.touchBarManager) {
      this.touchBarManager.setup(page, win)
    }
  }

  /**
   * 当 activate 事件触发但 windowManager 未初始化时（init 失败的级联场景），
   * 重新尝试 init 并显示窗口。仅在 init 已 settle 后调用。
   */
  async retryStart (page = 'index') {
    try {
      await this._initPromise
    } catch (err) {
      logger.info('[Lerxu] Retrying init after previous failure:', err.message)
      // 早期 Promise 已 settle（reject），重试前重建，保持与构造函数一致的状态机
      this._earlyInitPromise = new Promise((resolve, reject) => {
        this._earlyInitResolve = resolve
        this._earlyInitReject = reject
      })
      this._initPromise = this.init()
      try {
        await this._initPromise
      } catch (retryErr) {
        logger.error('[Lerxu] Retry init failed:', retryErr.message)
        return
      }
    }

    if (!this.windowManager) {
      logger.error('[Lerxu] windowManager still not initialized after retry')
      return
    }

    const win = this.showPage(page)
    if (win && !this.isReady) {
      win.once('ready-to-show', () => {
        this.isReady = true
        this.emit('ready')
      })
    }
  }

  /**
   * macOS activate 统一入口。
   *
   * 注意：首次启动时 activate 也会触发，且可能早于 init() 完成（引擎启动
   * 耗时数秒）。若此时直接 showPage 创建窗口，渲染进程会在
   * handleIpcInvokes() 注册前调用 get-app-config，导致前端 bootstrap 失败。
   * 因此这里先等待 init settle：
   *  - init 进行中 → 等待，窗口由 start() 统一创建
   *  - init 失败   → 走 retryStart 补救
   *  - init 成功   → 正常 showPage（bring to front）
   */
  async handleActivate () {
    if (!this.windowManager) {
      await this.retryStart('index')
      return
    }

    try {
      await this._initPromise
    } catch (err) {
      await this.retryStart('index')
      return
    }

    this.showPage('index')
  }

  /**
   * 引擎是否仍在运行（用于退出流程判断是否需要 RPC 调用）
   */
  isEngineRunning () {
    return this.engine && this.engine.instance !== null
  }

  showPage (page, options = {}) {
    if (!this.windowManager) {
      logger.error('[Lerxu] windowManager is not initialized, cannot show page:', page)
      return null
    }
    const { openedAtLogin, hidden } = options
    const autoHideWindow = this.configManager ? this.configManager.getUserConfig('auto-hide-window') : false
    return this.windowManager.openWindow(page, {
      hidden: hidden === true || openedAtLogin || autoHideWindow
    })
  }

  show (page = 'index') {
    if (!this.windowManager) {
      logger.error('[Lerxu] windowManager is not initialized, cannot show:', page)
      return
    }
    this.windowManager.showWindow(page)
  }

  /**
   * 打开偏好设置（内嵌弹窗模式）。
   * 偏好设置使用内嵌弹窗显示：将主窗口带到前台，并让渲染层
   * 打开偏好设置弹窗（指定 category 时定位到对应分类）。
   */
  openPreference (payload = {}) {
    if (!this.windowManager) {
      logger.error('[Lerxu] windowManager is not initialized, cannot open preference')
      return
    }
    const { category } = payload || {}
    this.windowManager.bringToFront('index')
    const win = this.windowManager.getWindow('index')
    if (!win || (typeof win.isDestroyed === 'function' && win.isDestroyed())) {
      return
    }
    const sendNavigateCommand = () => {
      if (win.isDestroyed()) {
        return
      }
      if (category) {
        this.windowManager.sendCommandTo(win, 'application:open-preference-category', { category })
      } else {
        this.windowManager.sendCommandTo(win, 'application:preferences')
      }
    }
    if (win.webContents.isLoading()) {
      win.webContents.once('did-finish-load', sendNavigateCommand)
    } else {
      sendNavigateCommand()
    }
  }

  startClipboardAutoOpenWatch () {
    if (this._clipboardWatchTimer) {
      return
    }
    // 未开启自动弹出添加任务时不启动常驻剪贴板轮询，避免
    // 无意义的 800ms 系统级 clipboard.readText() 持续占用 CPU
    try {
      const raw = this.configManager.getUserConfig('clipboard-auto-open-add-task')
      if (raw !== undefined && !raw) {
        return
      }
    } catch (e) {}
    // Electron 44 起 clipboard 读写为异步 API（返回 Promise），
    // 直接拼接会把 Promise 字符串化，这里改为异步取初值
    Promise.resolve()
      .then(() => clipboard.readText())
      .then((text) => {
        this._clipboardLastText = `${text || ''}`
      })
      .catch(() => {
        this._clipboardLastText = ''
      })
    this._clipboardWatchTimer = setInterval(() => {
      this.checkClipboardAndAutoOpenAddTask()
    }, 800)
  }

  stopClipboardAutoOpenWatch () {
    if (this._clipboardWatchTimer) {
      clearInterval(this._clipboardWatchTimer)
      this._clipboardWatchTimer = null
    }
  }

  // 运行期开关剪贴板监听：用户在偏好设置里开启/关闭时即时生效，无需重启
  watchClipboardAutoOpenChange () {
    const { userConfig } = this.configManager
    const key = 'clipboard-auto-open-add-task'
    this.configListeners[key] = userConfig.onDidChange(key, (newValue) => {
      logger.info(`[Lerxu] detected ${key} value change event:`, newValue)
      if (newValue) {
        this.startClipboardAutoOpenWatch()
      } else {
        this.stopClipboardAutoOpenWatch()
      }
    })
  }

  isDownloadLinkLine (line = '') {
    const s = `${line}`.trim()
    if (!s) return false
    const lower = s.toLowerCase()
    if (lower.startsWith('magnet:') || lower.startsWith('thunder://') || lower.startsWith('ftp://') || lower.startsWith('sftp://')) {
      return true
    }
    if (!lower.startsWith('http://') && !lower.startsWith('https://')) {
      return false
    }

    let url
    try {
      url = new URL(s)
    } catch (_) {
      return false
    }

    const pathname = `${url.pathname || ''}`.toLowerCase()

    const lastSegment = pathname.split('/').filter(Boolean).slice(-1)[0] || ''
    const dotIndex = lastSegment.lastIndexOf('.')
    if (dotIndex > 0 && dotIndex < lastSegment.length - 1) {
      const ext = lastSegment.slice(dotIndex + 1)
      if (ext.length >= 2 && ext.length <= 8 && /[a-z]/i.test(ext)) {
        return true
      }
    }

    const search = `${url.search || ''}`.toLowerCase()
    if (search.includes('response-content-disposition=') || search.includes('filename=') || search.includes('download=') || search.includes('attachment=1')) {
      return true
    }

    if (pathname.includes('/download') || pathname.includes('/downloads') || pathname.includes('/dl/')) {
      return true
    }

    return false
  }

  async getDownloadUriFromClipboardHtml (plainText = '') {
    // Electron 44 起 clipboard.readHTML() 已移除，改为经 ClipboardItem 的
    // MIME 接口读取 text/html（getType 返回 Blob，取其文本内容）
    let html = ''
    try {
      const items = await clipboard.read()
      for (const item of (items || [])) {
        const types = Array.isArray(item.types) ? item.types : []
        const htmlType = types.find(type => `${type}`.toLowerCase() === 'text/html')
        if (!htmlType) continue
        const payload = await item.getType(htmlType)
        if (payload && typeof payload.text === 'function') {
          html = `${await payload.text() || ''}`
        } else if (typeof payload === 'string') {
          html = payload
        }
        if (html) break
      }
    } catch (e) {
      return ''
    }
    html = html.trim()
    if (!html) return ''

    let baseOrigin = ''
    const baseMatch = /https?:\/\/[^\s"'<>]+/i.exec(html)
    if (baseMatch && baseMatch[0]) {
      try {
        baseOrigin = new URL(baseMatch[0]).origin
      } catch (_) {}
    }

    const hrefs = []
    const hrefRe = /href\s*=\s*["']([^"']+)["']/ig
    let match
    while ((match = hrefRe.exec(html))) {
      const raw = `${match[1] || ''}`.trim()
      if (!raw) continue
      hrefs.push(raw)
    }
    if (hrefs.length <= 0) return ''

    const name = `${plainText || ''}`.trim()
    const nameLower = name.toLowerCase()
    const looksLikeFileName = /\.[a-z0-9]{1,8}$/i.test(name) && /[a-z]/i.test(name)

    const normalizeHref = (h) => {
      let v = `${h || ''}`.trim()
      if (!v) return ''
      v = v.replace(/&amp;/g, '&')
      if (v.startsWith('//')) {
        v = `https:${v}`
      } else if (v.startsWith('/') && baseOrigin) {
        v = `${baseOrigin}${v}`
      }
      return sanitizeLink(v)
    }

    const safeDecode = (v) => {
      try {
        return decodeURIComponent(v)
      } catch (_) {
        return v
      }
    }

    const candidates = hrefs.map(normalizeHref).filter(Boolean)

    if (looksLikeFileName && nameLower) {
      for (const c of candidates) {
        const rawLower = `${c}`.toLowerCase()
        const decodedLower = `${safeDecode(c)}`.toLowerCase()
        if (rawLower.includes(nameLower) || decodedLower.includes(nameLower)) {
          if (this.isDownloadLinkLine(c)) return c
        }
      }
    }

    for (const c of candidates) {
      if (this.isDownloadLinkLine(c)) return c
    }

    return ''
  }

  async checkClipboardAndAutoOpenAddTask () {
    // Electron 44 起剪贴板读取为异步 API，800ms 轮询可能在读取完成前重入，
    // 用标志位避免并发读取与重复触发
    if (this._clipboardChecking) return
    this._clipboardChecking = true
    try {
      let enabled = true
      try {
        const raw = this.configManager.getUserConfig('clipboard-auto-paste')
        enabled = raw === undefined ? true : !!raw
      } catch (e) {}
      if (!enabled) return

      let autoOpenEnabled = false
      try {
        const raw = this.configManager.getUserConfig('clipboard-auto-open-add-task')
        autoOpenEnabled = raw === undefined ? false : !!raw
      } catch (e) {}
      if (!autoOpenEnabled) return

      let text = ''
      try {
        text = `${await clipboard.readText() || ''}`.trim()
      } catch (e) {
        return
      }
      if (!text) return
      if (text === this._clipboardLastText) return
      this._clipboardLastText = text

      let uri = ''
      if (detectResource(text)) {
        const lines = text.split(/\r?\n/).map(v => sanitizeLink(`${v}`.trim())).filter(Boolean)
        uri = lines.find(l => this.isDownloadLinkLine(l)) || ''
      }
      if (!uri) {
        uri = await this.getDownloadUriFromClipboardHtml(text)
      }
      if (!uri) return

      const now = Date.now()
      if (now - (this._clipboardLastTriggerAt || 0) < 1200) return
      this._clipboardLastTriggerAt = now

      try {
        // 新建任务已改为独立窗口：只广播命令打开窗口，不再前置主窗口
        this.sendCommandToAll('application:new-task', { type: ADD_TASK_TYPE.URI, uri })
      } catch (e) {}
    } catch (e) {
      logger.warn('[Lerxu] clipboard auto-open check failed:', e.message)
    } finally {
      this._clipboardChecking = false
    }
  }

  hide (page) {
    if (!this.windowManager) return
    if (page) {
      this.windowManager.hideWindow(page)
    } else {
      this.windowManager.hideAllWindow()
    }
  }

  toggle (page = 'index') {
    if (!this.windowManager) return
    this.windowManager.toggleWindow(page)
  }

  closePage (page) {
    if (!this.windowManager) return
    this.windowManager.destroyWindow(page)
  }

  stop () {
    try {
      // 停止单任务做种目标监控（落盘累计做种时长）
      if (this.btSeedTargetManager) {
        this.btSeedTargetManager.stop()
      }
      // 主动关闭引擎 WebSocket 客户端，停止自动重连定时器
      if (this.engineClient) {
        this.engineClient.close()
      }

      const promises = [
        this.stopEngine(),
        mediaEngineService.close(),
        this.energyManager.stopPowerSaveBlocker(),
        this.trayManager.destroy()
      ]

      // 关闭HTTP服务器
      if (this.httpServer) {
        promises.push(new Promise((resolve) => {
          // 先强制销毁所有活跃连接
          if (this.httpConnections) {
            logger.info(`[Lerxu] Destroying ${this.httpConnections.size} active HTTP connections`)
            this.httpConnections.forEach(conn => {
              conn.destroy()
            })
            this.httpConnections.clear()
          }

          // 设置超时，如果1秒内没有关闭就强制resolve
          const timeout = setTimeout(() => {
            logger.warn('[Lerxu] HTTP server close timeout, forcing shutdown')
            resolve()
          }, 1000)

          // 关闭服务器
          this.httpServer.close(() => {
            clearTimeout(timeout)
            logger.info('[Lerxu] App HTTP server closed gracefully')
            resolve()
          })
        }))
      }

      return promises
    } catch (err) {
      logger.warn('[Lerxu] stop error: ', err.message)
      // 必须返回数组，否则 Promise.allSettled(undefined) 会抛错导致 quit 失败
      return []
    }
  }

  async stopAllSettled () {
    await Promise.allSettled(this.stop() || [])
  }

  async pauseTasksBeforeExit (reason) {
    const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms))
    try {
      logger.info(`[Lerxu] Pausing tasks before ${reason}`)
      const [activeTasks, waitingTasks] = await Promise.all([
        this.engineClient.call('tellActive'),
        this.engineClient.call('tellWaiting', 0, 1000)
      ])
      const tasks = [
        ...(Array.isArray(activeTasks) ? activeTasks : []),
        ...(Array.isArray(waitingTasks) ? waitingTasks : [])
      ]
      if (tasks.length === 0) {
        logger.info('[Lerxu] No active or waiting tasks found')
        return
      }
      logger.info(`[Lerxu] Found ${tasks.length} active/waiting tasks, pausing them...`)
      const pausePromises = tasks.map(task => {
        const gid = task && task.gid
        if (!gid) {
          return Promise.resolve()
        }
        const method = task && task.bittorrent ? 'forcePause' : 'pause'
        return this.engineClient.call(method, gid)
      })
      await Promise.allSettled(pausePromises)
      logger.info('[Lerxu] All active/waiting tasks paused')
      await wait(500)
    } catch (error) {
      logger.warn('[Lerxu] Failed to pause tasks:', error.message)
    }
  }

  async quit () {
    // 退出前停止剪贴板轮询与其它常驻定时器，避免退出路径残留
    this.stopClipboardAutoOpenWatch()
    this.stopTokenCleanupTimer()

    // 清理任务计划 / 更新状态轮询 / 会话重置定时器
    if (this._taskPlanCheckTimer) {
      clearTimeout(this._taskPlanCheckTimer)
      this._taskPlanCheckTimer = null
    }
    if (this._taskPlanScheduleTimer) {
      clearTimeout(this._taskPlanScheduleTimer)
      this._taskPlanScheduleTimer = null
    }
    if (this._updateStatusWatchTimer) {
      clearTimeout(this._updateStatusWatchTimer)
      this._updateStatusWatchTimer = null
    }
    if (this._resetSessionTimer) {
      clearTimeout(this._resetSessionTimer)
      this._resetSessionTimer = null
    }

    // 引擎未运行时跳过 RPC 调用，避免大量 fetch failed 警告
    const engineRunning = this.isEngineRunning()

    if (engineRunning) {
      await this.pauseTasksBeforeExit('quit')
    }

    // Check if auto-purge-record is enabled and purge records before quitting
    const autoPurgeRecord = this.configManager.getUserConfig('auto-purge-record', false)
    if (autoPurgeRecord) {
      try {
        logger.info('[Lerxu] Auto-purging download records before quit')
        // 清除 aria2 引擎中的下载记录
        if (engineRunning) {
          await this.engineClient.call('purgeDownloadResult')
        }

        // 清除本地存储的历史记录
        this.getTaskHistoryStore().set('tasks', [])
        this.getTaskHistoryStore().set('deletedGids', [])
        logger.info('[Lerxu] Download records purged successfully')
      } catch (error) {
        logger.warn('[Lerxu] Failed to purge download records:', error.message)
      }
    } else {
      // 如果未启用自动清除，则在退出前保存所有任务到历史记录
      if (engineRunning) {
        try {
          logger.info('[Lerxu] Saving all tasks to history before quit')
          // 获取所有任务（包括活跃、等待和已停止的任务），三路并行拉取
          const allTasks = await Promise.all([
            this.engineClient.call('tellActive'),
            this.engineClient.call('tellWaiting', 0, 1000),
            this.engineClient.call('tellStopped', 0, 10000)
          ])
            .then(([activeTasks, waitingTasks, stoppedTasks]) => {
              return [
                ...(Array.isArray(activeTasks) ? activeTasks : []),
                ...(Array.isArray(waitingTasks) ? waitingTasks : []),
                ...(Array.isArray(stoppedTasks) ? stoppedTasks : [])
              ]
            })
            .catch(error => {
              logger.warn('[Lerxu] Failed to fetch all tasks before quit:', error.message)
              return []
            })

          if (allTasks.length > 0) {
            // 保存任务到历史记录
            const taskHistoryStore = this.getTaskHistoryStore()

            const currentHistoryRaw = taskHistoryStore.get('tasks', [])
            const currentHistory = Array.isArray(currentHistoryRaw) ? currentHistoryRaw : []

            // 已删除任务的 gid 黑名单：本次运行中删除的任务不再写回历史，防止退出后复活
            const deletedGids = new Set(
              (Array.isArray(taskHistoryStore.get('deletedGids', [])) ? taskHistoryStore.get('deletedGids', []) : [])
                .map(gid => `${gid}`)
            )

            // 过滤需要保存的任务（仅保存已停止状态的任务，排除元数据解析任务和已删除任务）
            const tasksToSave = allTasks.filter(task => {
              const { status } = task
              // 检查是否为种子解析任务 - 这些是临时任务，不应该保存到历史记录
              const isMetadataTask = task.name && task.name.startsWith('[METADATA]')
              if (isMetadataTask) {
                return false
              }
              if (deletedGids.has(`${task.gid || ''}`)) {
                return false
              }
              // 仅保存已停止状态的任务
              return ['complete', 'error', 'removed'].includes(status)
            })

            // 历史记录中残留的已删除任务一并移除
            let updatedHistory = [...currentHistory]
            if (deletedGids.size > 0) {
              updatedHistory = updatedHistory.filter(t => !t || !t.gid || !deletedGids.has(`${t.gid}`))
            }
            tasksToSave.forEach(task => {
              if (!task || !task.gid) {
                return
              }
              const idx = updatedHistory.findIndex(t => t && t.gid === task.gid)
              if (idx === -1) {
                updatedHistory.push({
                  ...task,
                  savedAt: Date.now()
                })
                return
              }
              const prev = updatedHistory[idx] || {}
              if (prev.deletedAt) {
                return
              }
              const savedAt = prev.savedAt != null ? prev.savedAt : Date.now()
              updatedHistory[idx] = {
                ...prev,
                ...task,
                savedAt
              }
            })

            // 限制历史总量，防止 taskHistory.json 无限膨胀导致每次
            // 读取/写入都全量序列化大数组（同步阻塞主进程、增大内存）
            const MAX_HISTORY_SIZE = 5000
            if (updatedHistory.length > MAX_HISTORY_SIZE) {
              updatedHistory = updatedHistory.slice(-MAX_HISTORY_SIZE)
            }

            taskHistoryStore.set('tasks', updatedHistory)
            logger.info(`[Lerxu] Saved ${tasksToSave.length} tasks to history before quit`)
          }
        } catch (error) {
          logger.warn('[Lerxu] Failed to save tasks to history before quit:', error.message)
        }
      }
    }

    await this.stopAllSettled()
    app.exit()
  }

  sendCommand (command, ...args) {
    if (!this.emit(command, ...args)) {
      const window = this.windowManager.getFocusedWindow()
      if (window) {
        this.windowManager.sendCommandTo(window, command, ...args)
      }
    }
  }

  _buildAddTaskPayload (payload = {}) {
    const data = payload && typeof payload === 'object' ? payload : {}
    const type = data.type || ADD_TASK_TYPE.URI
    const options = { ...data }
    delete options.type
    delete options.uri
    delete options.silent
    return {
      type,
      url: type === ADD_TASK_TYPE.URI ? (data.uri || '') : '',
      options
    }
  }

  /**
   * 外部唤起新建任务（浏览器扩展/协议/剪贴板/菜单/托盘）：
   * 非静默直接由主进程开新建任务窗口，不依赖主窗口渲染层存活
   * （深度休眠会销毁主窗口渲染进程）；静默下载仍交给主窗口任务，
   * 主窗口不存在时按需重建隐藏主窗口并在渲染层就绪后补发命令。
   */
  handleNewTaskCommand (payload = {}) {
    const data = payload && typeof payload === 'object' ? payload : {}
    if (data.silent) {
      this.deliverCommandToIndex('application:new-task', [data], { createIfMissing: true })
      return
    }
    if (!this.windowManager) {
      logger.warn('[Lerxu] windowManager is not initialized, cannot open add-task window')
      return
    }
    this.windowManager.openAddTaskWindow(this._buildAddTaskPayload(data))
  }

  deliverCommandToIndex (command, args = [], { createIfMissing = false } = {}) {
    if (!this.windowManager) {
      return false
    }
    let window = this.windowManager.getWindow('index')
    if (!window || (typeof window.isDestroyed === 'function' && window.isDestroyed())) {
      if (!createIfMissing) {
        return false
      }
      window = this.showPage('index', { hidden: true })
      if (!window) {
        return false
      }
    }
    return this.windowManager.sendCommandToIndex(window, command, ...args)
  }

  async ensureIndexWindowReady (timeoutMs = 8000) {
    if (!this.windowManager) {
      return null
    }
    let window = this.windowManager.getWindow('index')
    if (!window || (typeof window.isDestroyed === 'function' && window.isDestroyed())) {
      window = this.showPage('index', { hidden: true })
    }
    if (!window || (typeof window.isDestroyed === 'function' && window.isDestroyed())) {
      return null
    }
    if (!window.__lerxuIndexRendererReady) {
      const ready = await this.windowManager.waitForIndexRendererReady(window, timeoutMs)
      if (!ready || window.isDestroyed()) {
        return null
      }
    }
    return window
  }

  sendCommandToAll (command, ...args) {
    if (command === 'application:new-task') {
      this.handleNewTaskCommand(args[0])
      return
    }
    if (command === 'application:new-bt-task') {
      if (this.windowManager) {
        this.windowManager.openAddTaskWindow({ type: ADD_TASK_TYPE.TORRENT })
      }
      return
    }
    if (command === 'application:new-bt-task-with-file') {
      const payload = args[0] && typeof args[0] === 'object' ? args[0] : {}
      const { name, dataURL = '' } = payload
      if (!dataURL) {
        return
      }
      if (this.windowManager) {
        this.windowManager.openAddTaskWindow({
          type: ADD_TASK_TYPE.TORRENT,
          torrents: [{ name, dataURL }]
        })
      }
      return
    }
    if (!this.emit(command, ...args)) {
      this.windowManager.getWindowList().forEach(window => {
        this.windowManager.sendCommandTo(window, command, ...args)
      })
    }
  }

  sendMessageToAll (channel, ...args) {
    this.windowManager.getWindowList().forEach(window => {
      this.windowManager.sendMessageTo(window, channel, ...args)
    })
  }

  initThemeManager () {
    this.themeManager = new ThemeManager()
    const theme = this.configManager.getUserConfig('theme')
    if (theme) {
      this.themeManager.updateSystemTheme(theme)
    }
    this.themeManager.on('system-theme-change', (theme) => {
      this.trayManager.handleSystemThemeChange(theme)
      this.sendCommandToAll('application:update-system-theme', { theme })
      this.sendMessageToAll('application:update-system-theme', { theme })
    })
  }

  initTouchBarManager () {
    if (!is.macOS()) {
      return
    }

    this.touchBarManager = new TouchBarManager()
  }

  initProtocolManager () {
    const protocols = this.configManager.getUserConfig('protocols', {})
    this.protocolManager = new ProtocolManager({
      protocols
    })
  }

  handleProtocol (url) {
    this.show()

    this.protocolManager.handle(url)
  }

  handleFile (filePath) {
    if (!filePath) {
      return
    }

    if (extname(filePath).toLowerCase() !== '.torrent') {
      return
    }

    // 不调用 this.show()：文件关联/托盘拖入种子只应弹新建任务窗，不能把主窗口
    // 一起拉起来。直接由主进程打开新建任务窗（不再绕主窗口渲染层转发命令），
    // 这样主窗口处于隐藏状态时也能正常弹出。
    const name = basename(filePath)
    readFile(filePath, (err, data) => {
      if (err) {
        logger.warn(`[Lerxu] read file error: ${filePath}`, err.message)
        return
      }
      if (!this.windowManager) {
        logger.warn('[Lerxu] windowManager is not initialized, cannot open add-task window')
        return
      }
      const dataURL = Buffer.from(data).toString('base64')
      this.windowManager.openAddTaskWindow({
        type: ADD_TASK_TYPE.TORRENT,
        torrents: [{ name, dataURL }]
      })
    })
  }

  initUpdaterManager () {
    if (is.mas()) {
      return
    }

    const enabled = this.configManager.getUserConfig('auto-check-update', is.macOS())
    const autoCheck = enabled
    this.updateManager = new UpdateManager({
      autoCheck
    })

    // 设置安装前回调：停止引擎、保存会话
    this.updateManager.setBeforeInstallCallback(async () => {
      this._isQuittingForInstall = true
      this.windowManager.setWillQuit(true)
      await this.stopAllSettled()
    })

    this.handleUpdaterEvents()
  }

  handleUpdaterEvents () {
    this.updateManager.on('checking', (event) => {
      this.menuManager.updateMenuItemEnabledState('app.check-for-updates', false)
      this.trayManager.updateMenuItemEnabledState('app.check-for-updates', false)
      this.configManager.setUserConfig('last-check-update-time', Date.now())
    })

    this.updateManager.on('update-available', () => {
      this._updateStatusInitialized = true
      this.menuManager.updateMenuItemEnabledState('app.check-for-updates', true)
      this.trayManager.updateMenuItemEnabledState('app.check-for-updates', true)
      const win = this.windowManager.getWindow('index')
      if (win) {
        win.setProgressBar(-1)
      }
    })

    this.updateManager.on('download-progress', (event) => {
      const win = this.windowManager.getWindow('index')
      if (win && !win.isDestroyed()) {
        win.setProgressBar(event.percent / 100)
      }
    })

    this.updateManager.on('update-not-available', (event) => {
      this._updateStatusInitialized = true
      this.menuManager.updateMenuItemEnabledState('app.check-for-updates', true)
      this.trayManager.updateMenuItemEnabledState('app.check-for-updates', true)
    })

    this.updateManager.on('update-downloaded', (event) => {
      this.menuManager.updateMenuItemEnabledState('app.check-for-updates', true)
      this.trayManager.updateMenuItemEnabledState('app.check-for-updates', true)
      const win = this.windowManager.getWindow('index')
      if (win) win.setProgressBar(1)
    })

    this.updateManager.on('update-cancelled', (event) => {
      this.menuManager.updateMenuItemEnabledState('app.check-for-updates', true)
      this.trayManager.updateMenuItemEnabledState('app.check-for-updates', true)
      const win = this.windowManager.getWindow('index')
      if (win) win.setProgressBar(-1)
    })

    this.updateManager.on('installing-update', () => {
      this.menuManager.updateMenuItemEnabledState('app.check-for-updates', false)
      this.trayManager.updateMenuItemEnabledState('app.check-for-updates', false)
    })

    this.updateManager.on('update-error', (event) => {
      this.menuManager.updateMenuItemEnabledState('app.check-for-updates', true)
      this.trayManager.updateMenuItemEnabledState('app.check-for-updates', true)
    })
  }

  async relaunch () {
    await this.stopAllSettled()
    app.relaunch()
    app.exit()
  }

  async resetSession () {
    await this.stopEngine()

    app.clearRecentDocuments()

    const sessionPath = this.context.get('session-path')
    // 保存句柄以便 quit() 时取消，避免退出竞态下 3 秒后引擎又被拉起
    this._resetSessionTimer = setTimeout(async () => {
      this._resetSessionTimer = null
      unlink(sessionPath, (err) => {
        logger.info('[Lerxu] Removed the download seesion file:', err)
      })

      await this.engine.start()
    }, 3000)
  }

  /**
   * GitHub 镜像偏好 → 引擎全局选项（任务 URL 改写与故障转移由引擎执行）。
   */
  _collectGithubMirrorEngineOptions () {
    const get = (key, fallback) => {
      try {
        const v = this.configManager.getUserConfig(key)
        if (v !== undefined && v !== null) return v
      } catch (_) {}
      return fallback
    }
    let mirrors = get('github-mirror-urls', null)
    if (!Array.isArray(mirrors)) mirrors = get('githubMirrorUrls', [])
    const list = Array.isArray(mirrors)
      ? mirrors.filter(v => typeof v === 'string' && v.trim())
      : []
    let useRaw = get('use-github-mirror', undefined)
    if (useRaw === undefined) useRaw = get('useGithubMirror', undefined)
    const useMirror = useRaw !== undefined && useRaw !== null
      ? (useRaw === true || useRaw === 'true')
      : list.length > 0
    return {
      'use-github-mirror': useMirror ? 'true' : 'false',
      'github-mirror-urls': list
    }
  }

  /** 把当前 GitHub 镜像偏好热推给引擎（新任务立即按镜像展开）。 */
  syncGithubMirrorOptions () {
    if (!this.engineClient) return
    const options = this._collectGithubMirrorEngineOptions()
    this.engineClient.changeGlobalOption(options).catch((e) => {
      logger.warn('[Lerxu] changeGlobalOption (github mirror) failed:', e && e.message)
    })
  }

  /**
   * 文件管理类偏好 → 引擎全局选项（后缀 / 自动分类 / 修改时间 / 安全检测）。
   * 行为已全部移到 XferRust 引擎端执行，应用只负责下发设置。
   */
  _collectFileManagementEngineOptions () {
    const get = (key, fallback) => {
      try {
        const v = this.configManager.getUserConfig(key)
        if (v !== undefined && v !== null) return v
      } catch (_) {}
      return fallback
    }
    const categories = get('file-categories', null)
    let categoriesText = '{}'
    if (categories && typeof categories === 'object') {
      try { categoriesText = JSON.stringify(categories) } catch (_) { categoriesText = '{}' }
    } else if (typeof categories === 'string' && categories.trim()) {
      categoriesText = categories
    }
    return {
      'downloading-file-suffix': `${get('downloading-file-suffix', '') || ''}`,
      'auto-categorize-files': get('auto-categorize-files', false) === true ? 'true' : 'false',
      'file-categories': categoriesText,
      'set-file-mtime-on-complete': get('set-file-mtime-on-complete', false) === true ? 'true' : 'false',
      'enable-security-scan': get('enable-security-scan', false) === true ? 'true' : 'false',
      'security-scan-tool': `${get('security-scan-tool', 'system') || 'system'}`,
      'custom-security-scan-path': `${get('custom-security-scan-path', '') || ''}`
    }
  }

  /** 把当前文件管理偏好热推给引擎（全局选项，下一任务/完成收尾立即生效）。 */
  syncFileManagementOptions () {
    if (!this.engineClient) {
      return
    }
    const options = this._collectFileManagementEngineOptions()
    this.engineClient.changeGlobalOption(options).catch((e) => {
      logger.warn('[Lerxu] changeGlobalOption (file management) failed:', e && e.message)
    })
  }

  savePreference (config = {}) {
    logger.info('[Lerxu] save preference:', config)
    const { system, user } = config
    if (!isEmpty(system)) {
      console.info('[Lerxu] main save system config: ', system)
      this.configManager.setSystemConfig(system)
      // 热更新运行中的引擎。部分键是引擎 startup-only 选项（如
      // enable-dht / dht-listen-port），changeGlobalOption 会返回错误
      // —— 静默忽略即可：持久化配置在下次引擎启动时经 getStartArgs
      // 生效，不应因热更新失败影响保存流程。
      this.engineClient.changeGlobalOption(system).catch((e) => {
        logger.warn('[Lerxu] changeGlobalOption (best-effort) failed:', e && e.message)
      })
    }

    if (!isEmpty(user)) {
      console.info('[Lerxu] main save user config: ', user)
      this.configManager.setUserConfig(user)
      // 做种偏好（keep-seeding/seed-ratio 是应用层键，引擎只认
      // bt-seed-mode/bt-seed-ratio）：保存后立即按当前配置推导并热推送，
      // 语义与 Engine.getStartArgs 保持一致（keep-seeding=true 时分享率
      // 0 = 不限）。失败静默——下次引擎启动经 CLI 参数生效。
      const keepSeeding = this.configManager.getUserConfig('keep-seeding') === true
      const seedRatio = keepSeeding
        ? 0
        : (Number(this.configManager.getSystemConfig('seed-ratio')) || 0)
      this.engineClient.changeGlobalOption({
        'bt-seed-mode': keepSeeding,
        'bt-seed-ratio': seedRatio
      }).catch((e) => {
        logger.warn('[Lerxu] changeGlobalOption (seeding) failed:', e && e.message)
      })
      // NAT/传输类开关（enable-upnp / enable-utp）属于 userKeys（Engine.js
      // 从 userConfig 注入启动参数），引擎侧注册了 changeGlobalOption 支持
      // ——这里单独热更新推送，让开关不必重启引擎（端口映射的建立/续期
      // 由引擎按新开关在下一次任务启动时执行）。
      const natTransportKeys = ['enable-upnp', 'enable-utp', 'bt-connect-protocol']
      const hotNat = {}
      for (const k of natTransportKeys) {
        if (user[k] !== undefined) {
          hotNat[k] = user[k]
        }
      }
      if (!isEmpty(hotNat)) {
        this.engineClient.changeGlobalOption(hotNat).catch((e) => {
          logger.warn('[Lerxu] changeGlobalOption (NAT/transport) failed:', e && e.message)
        })
      }
      // 文件管理设置：引擎端执行，保存后热推送（后缀/分类/修改时间/安全检测）
      const fileManagementKeys = [
        'downloading-file-suffix',
        'auto-categorize-files',
        'file-categories',
        'set-file-mtime-on-complete',
        'enable-security-scan',
        'security-scan-tool',
        'custom-security-scan-path'
      ]
      if (fileManagementKeys.some(k => Object.prototype.hasOwnProperty.call(user, k))) {
        this.syncFileManagementOptions()
      }
      // GitHub 镜像 / 任务优先性：保存后热推引擎（与启动参数同源）
      const githubMirrorKeys = ['use-github-mirror', 'github-mirror-urls']
      if (githubMirrorKeys.some(k => Object.prototype.hasOwnProperty.call(user, k))) {
        this.syncGithubMirrorOptions()
      }
      if (
        Object.prototype.hasOwnProperty.call(user, 'task-plan-action') ||
        Object.prototype.hasOwnProperty.call(user, 'task-plan-type') ||
        Object.prototype.hasOwnProperty.call(user, 'task-plan-time') ||
        Object.prototype.hasOwnProperty.call(user, 'task-plan-gids') ||
        Object.prototype.hasOwnProperty.call(user, 'task-plan-only-when-idle')
      ) {
        this._taskPlanTriggered = false
        this._taskPlanScheduledNotBeforeTime = null
        this.scheduleCheckTaskPlan(0)
      }
    }
  }

  getTaskPlanAction (...args) { return taskPlanService.getTaskPlanAction(this, ...args) }
  getTaskPlanGids (...args) { return taskPlanService.getTaskPlanGids(this, ...args) }
  getTaskPlanOnlyWhenIdle (...args) { return taskPlanService.getTaskPlanOnlyWhenIdle(this, ...args) }
  getTaskPlanType (...args) { return taskPlanService.getTaskPlanType(this, ...args) }
  getTaskPlanTime (...args) { return taskPlanService.getTaskPlanTime(this, ...args) }
  getTaskPlanScheduledDelayMs (...args) { return taskPlanService.getTaskPlanScheduledDelayMs(this, ...args) }
  triggerScheduledTaskPlan (...args) { return taskPlanService.triggerScheduledTaskPlan(this, ...args) }
  isActiveTaskDownloaded (...args) { return taskPlanService.isActiveTaskDownloaded(this, ...args) }
  scheduleCheckTaskPlan (...args) { return taskPlanService.scheduleCheckTaskPlan(this, ...args) }
  checkTaskPlan (...args) { return taskPlanService.checkTaskPlan(this, ...args) }
  checkTaskPlanIdle (...args) { return taskPlanService.checkTaskPlanIdle(this, ...args) }
  spawnDetached (...args) { return taskPlanService.spawnDetached(this, ...args) }
  clearTaskPlanConfig (...args) { return taskPlanService.clearTaskPlanConfig(this, ...args) }
  executeTaskPlanAction (...args) { return taskPlanService.executeTaskPlanAction(this, ...args) }

  handleCommands () {
    registerCommands(this)
  }

  openExternal (url) {
    if (!url) {
      return
    }

    shell.openExternal(url)
  }

  async getEngineVersionInfo () {
    try {
      // 引擎启动早期 WebSocket 可能尚未连上，engineClient.call 会走 HTTP
      // 路径；若引擎端口未就绪，请求可能长时间挂起，超过渲染进程的 5s
      // 等待后前端报 "Timeout fetching engine info"。给 RPC 调用加超时
      // 兜底：超时按 null 处理（版本显示 Unknown），引擎就绪后可手动刷新。
      const withTimeout = (promise, fallback) => {
        return Promise.race([
          Promise.resolve(promise),
          new Promise((resolve) => setTimeout(() => resolve(fallback), 3000))
        ])
      }

      // 获取引擎版本信息：引擎实际能力由 engine.getVersion 的 features 字段上报，
      // 不要再单独探测 aria2 时代的选项，更不要在应用侧臆造能力列表。
      const version = await withTimeout(this.engineClient.call('getVersion'), null)

      // 获取系统架构信息
      const { platform, arch } = process

      // 获取引擎二进制文件路径
      const engineBinPath = this.context.get('aria2-bin-path')

      // 构建版本信息对象
      const versionInfo = {
        version: version || 'Unknown',
        architecture: `${platform}-${arch}`,
        features: this.getEngineFeatures(version),
        dependencies: this.getEngineDependencies(version),
        compileInfo: this.getCompileInfo(),
        binPath: engineBinPath
      }

      logger.info('[Lerxu] Engine version info:', versionInfo)
      return versionInfo
    } catch (error) {
      logger.error('[Lerxu] Failed to get engine version info:', error)
      throw error
    }
  }

  /**
   * 引擎能力列表（用于「进阶设置 → 引擎信息」卡片与日志）。
   *
   * 只透传引擎自报的能力：XferRust 的 engine.getVersion 返回 features 数组。
   * 不要在应用侧写死协议名——引擎只有 HTTP(S) 与 BitTorrent 两条传输路径，
   * 曾经硬编码的 FTP / Metalink / ED2K 会让用户以为这些协议受支持。
   */
  getEngineFeatures (version) {
    if (version && Array.isArray(version.features)) {
      return version.features.slice()
    }
    return []
  }

  /**
   * 引擎运行时依赖。
   *
   * 引擎是纯 Rust 实现，不链接 aria2 时代的 C 库（zlib / c-ares / sqlite3 …），
   * 那些名字属于旧引擎，写在这里只会误导问题排查。引擎自报时可透传，否则留空。
   */
  getEngineDependencies (version) {
    if (version && Array.isArray(version.dependencies)) {
      return version.dependencies.slice()
    }
    return []
  }

  getCompileInfo () {
    // 返回编译信息
    const { platform, arch } = process
    const isDev = process.env.NODE_ENV === 'development'

    return `Compiled for ${platform}-${arch} ${isDev ? '(Development)' : '(Production)'}`
  }

  handleConfigChange (configName) {
    this.sendCommandToAll('application:update-preference-config', { configName })
  }

  handleEvents () {
    this.once('application:initialized', () => {
      this.autoSyncTrackers()

      this.autoSyncEd2kServers()

      this.autoResumeTask()

      this.adjustMenu()
      this.scheduleCheckTaskPlan(2000)

      // 主窗口在 start() 中才创建（init 完成之后），此处可能尚未存在，
      // 需要等窗口出现后再挂载 did-finish-load，否则启动时更新状态推送永不执行
      this.sendUpdateStatusWhenReady()

      this.startClipboardAutoOpenWatch()
      this.watchClipboardAutoOpenChange()
    })

    // 将 onDidAnyChange 的卸载函数保存到 configListeners，
    // 否则 factory-reset 无法卸载、init 重试时监听器会叠加
    this.configListeners.__any_user = this.configManager.userConfig.onDidAnyChange(() => this.handleConfigChange('user'))
    this.configListeners.__any_system = this.configManager.systemConfig.onDidAnyChange(() => this.handleConfigChange('system'))

    this.watchOpenAtLoginChange()
    this.watchProtocolsChange()
    this.watchRunModeChange()
    this.watchShowProgressBarChange()
    this.watchProxyChange()
    this.watchLocaleChange()
    this.watchThemeChange()
    this.watchMacNativeTransparentChange()
    this.watchAutoCheckUpdateChange()

    this.on('download-status-change', (downloading) => {
      this.trayManager.handleDownloadStatusChange(downloading)
      if (downloading) {
        this.energyManager.startPowerSaveBlocker()
        this._taskPlanTriggered = false
      } else {
        this.energyManager.stopPowerSaveBlocker()
        this.scheduleCheckTaskPlan()
      }
    })

    this.on('speed-change', (speed) => {
      this.trayManager.handleSpeedChange(speed)
    })

    this.on('task-download-complete', (task, path) => {
      // 通知最先展示：后续步骤（安全扫描、最近文档等）即使抛错
      // 也不能影响系统通知的发出
      this.showTaskCompleteNativeNotification(task, path)

      try {
        this.dockManager.openDock(path)
      } catch (e) {
        logger.warn('[Lerxu] openDock failed:', e.message)
      }
      this._taskPlanHasCompletionSinceEnabled = true

      // 安全检测已移到引擎端：XferRust 在下载完成收尾时执行，
      // 结果经任务字段 securityScan 上报（应用端不再 spawn 杀毒进程）

      if (!is.linux()) {
        try {
          app.addRecentDocument(path)
        } catch (e) {
          logger.warn('[Lerxu] addRecentDocument failed:', e.message)
        }
      }
      this.scheduleCheckTaskPlan()
    })

    this.on('download-start', (event) => {
    })

    if (this.configManager.userConfig.get('show-progress-bar')) {
      this.bindProgressChange()
    }
  }

  /**
   * 打开独立播放器窗口播放一个本地文件。
   *
   * 这里只做"装配"：把数据来源包成 Provider、开一个播放会话、把会话推给播放器。
   * **播放器完全不知道数据从哪来**（可能是一个还在下载、中间有大片空洞的文件）——
   * 它只认 `@shared/playback-api` 里那套契约。
   */
  openMediaPlayer (...args) { return playbackController.openMediaPlayer(this, ...args) }
  applyVideoAspect (...args) { return playbackController.applyVideoAspect(this, ...args) }
  showPlayerWindow (...args) { return playbackController.showPlayerWindow(this, ...args) }
  pushPlaybackState (...args) { return playbackController.pushPlaybackState(this, ...args) }
  closePlaybackSession (...args) { return playbackController.closePlaybackSession(this, ...args) }
  startAvailabilityPolling (...args) { return playbackController.startAvailabilityPolling(this, ...args) }
  stopAvailabilityPolling (...args) { return playbackController.stopAvailabilityPolling(this, ...args) }
  closePlaybackHint (...args) { return playbackController.closePlaybackHint(this, ...args) }
  waitForStreamData (...args) { return playbackController.waitForStreamData(this, ...args) }
  cancelStreamRetry (...args) { return playbackController.cancelStreamRetry(this, ...args) }
  startPlaybackSpeedPolling (...args) { return playbackController.startPlaybackSpeedPolling(this, ...args) }
  handleProgressChange (...args) { return playbackController.handleProgressChange(this, ...args) }
  redrawDockProgress (...args) { return playbackController.redrawDockProgress(this, ...args) }
  bindProgressChange (...args) { return playbackController.bindProgressChange(this, ...args) }
  unbindProgressChange (...args) { return playbackController.unbindProgressChange(this, ...args) }
  showTaskCompleteNativeNotification (task, path) {
    try {
      if (!this.configManager.getUserConfig('task-notification')) {
        return
      }
      const { Notification } = require('electron')
      if (!Notification || !Notification.isSupported || !Notification.isSupported()) {
        return
      }

      let taskName = ''
      if (path) {
        taskName = basename(path || '')
      }
      if (!taskName && task && task.name) {
        taskName = `${task.name}`
      }
      if (!taskName && task && task.files && task.files[0] && task.files[0].path) {
        taskName = basename(`${task.files[0].path}`)
      }
      if (!taskName) {
        return
      }

      const isBT = !!(task && task.bittorrent)
      const t = this.i18n ? this.i18n.t : null
      const title = isBT
        ? (t ? t('task.bt-download-complete-notify') : taskName)
        : (t ? t('task.download-complete-notify') : taskName)

      const clickAction = this.configManager.getUserConfig('task-complete-notify-click-action') || 'open-folder'
      const notify = new Notification({
        title,
        body: taskName
      })
      notify.on('click', () => {
        try {
          if (clickAction === 'show-app') {
            this.emit('application:show', { page: 'index' })
          } else if (clickAction === 'execute-file') {
            if (path) {
              shell.openPath(path).catch((error) => {
                logger.warn('[Lerxu] Failed to execute file from notification:', error && error.message ? error.message : error)
                shell.showItemInFolder(path)
              })
            }
          } else if (path) {
            shell.showItemInFolder(path)
          }
        } catch (e) {
          logger.warn('[Lerxu] Failed to handle notification click:', e.message)
        }
      })
      notify.show()
      logger.info(`[Lerxu] Task complete notification shown: ${title} / ${taskName}`)
    } catch (e) {
      logger.warn('[Lerxu] Failed to show task complete notification:', e.message)
    }
  }

  handleIpcMessages () {
    // retryStart 等路径可能重复执行初始化，重复注册会导致监听叠加
    if (this._ipcMessagesRegistered) {
      return
    }
    this._ipcMessagesRegistered = true
    registerIpcListeners(this)
  }

  // 汇总系统/用户配置与应用上下文，供同步/异步 get-app-config 共用
  _collectAppConfig () {
    const systemConfig = this.configManager.getSystemConfig()
    const userConfig = this.configManager.getUserConfig()
    const context = this.context.get()
    // 不用 require('../../package.json')：那要靠 dist/electron 的相对路径凑巧命中，
    // 换成 Electron 自己的版本查询（值与 package.json 的 version 一致）
    const appVersion = app.getVersion()

    // 注意：这里不能重建应用菜单（menuManager.setup）。该函数在每个窗口
    // 加载时都会被同步 IPC 调用，菜单重建只应发生在 keymap 变更监听里。
    return {
      ...systemConfig,
      ...userConfig,
      ...context,
      version: appVersion
    }
  }

  /**
   * 系统文件/文件夹图标（data URL）。
   *
   * - 已存在的路径直接取系统图标（macOS/Windows/Linux 均由 Electron 调系统接口）；
   * - 添加任务阶段文件尚未落盘：用同扩展名的临时空文件取“该类型”的系统图标；
   * - 文件夹尚未创建：退化为系统下载目录的文件夹图标。
   * 结果按路径/扩展名缓存，避免表格滚动时反复调系统接口。
   */
  async getFileIconDataUrl (targetPath = '', kind = 'file', ext = '') {
    const cache = this._fileIconCache || (this._fileIconCache = new Map())
    const safeExt = `${ext || ''}`
      .replace(/^\./, '')
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '')
      .slice(0, 12)
    let iconPath = targetPath ? `${targetPath}` : ''
    let cacheKey = iconPath
    let exists = false
    try {
      exists = !!iconPath && existsSync(iconPath)
    } catch (_) {}
    if (!exists) {
      if (kind === 'folder') {
        cacheKey = '__folder__'
        iconPath = app.getPath('downloads') || app.getPath('home')
      } else {
        cacheKey = `ext:${safeExt}`
        try {
          const tempDir = join(app.getPath('temp'), 'lerxu-file-icons')
          mkdirSync(tempDir, { recursive: true })
          iconPath = join(tempDir, safeExt ? `icon.${safeExt}` : 'icon')
          if (!existsSync(iconPath)) {
            writeFileSync(iconPath, '')
          }
        } catch (_) {
          iconPath = ''
        }
      }
    }
    if (cache.has(cacheKey)) {
      return cache.get(cacheKey)
    }
    try {
      if (!iconPath) {
        return null
      }
      const image = await app.getFileIcon(iconPath, { size: 'normal' })
      const url = image && !image.isEmpty() ? image.toDataURL() : null
      if (cache.size >= 500) {
        cache.clear()
      }
      cache.set(cacheKey, url)
      return url
    } catch (_) {
      return null
    }
  }

  handleIpcInvokes () {
    // retryStart 等路径可能重复执行初始化；ipcMain.handle 对同一频道
    // 重复注册会直接抛 "second handler"，这里做幂等保护。
    if (this._ipcInvokesRegistered) {
      return
    }
    this._ipcInvokesRegistered = true
    registerIpcInvokes(this)
  }

  repairDownloadFilePermission (filePath) {
    return repairFilePermission(filePath)
  }

  /**
   * 等待主窗口创建后推送已保存的更新状态。
   * init() 完成时 index 窗口尚未创建（窗口在 start() 中才打开），
   * 因此需轮询等待窗口出现再挂载 did-finish-load。
   */
  sendUpdateStatusWhenReady () { return updateNotifier.sendUpdateStatusWhenReady(this) }
  loadAndSendUpdateStatus () { return updateNotifier.loadAndSendUpdateStatus(this) }

  cleanupExpiredChallenges () {
    const now = Date.now()
    let cleaned = 0
    for (const [challenge, data] of this.challenges.entries()) {
      if (now > data.expiresAt) {
        this.challenges.delete(challenge)
        cleaned++
      }
    }
    if (cleaned > 0) {
      console.log('[Security] Cleaned up expired challenges:', cleaned)
    }
  }

  cleanupExpiredSessionTokens () {
    const now = Date.now()
    let cleaned = 0
    for (const [token, data] of this.sessionTokens.entries()) {
      if (now - data.createdAt > this.sessionTokenTTL) {
        this.sessionTokens.delete(token)
        cleaned++
      }
    }
    if (cleaned > 0) {
      console.log('[Security] Cleaned up expired session tokens:', cleaned)
    }
  }
}

