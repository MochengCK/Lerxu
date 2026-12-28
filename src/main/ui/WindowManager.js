import { join } from 'node:path'
import { debounce } from '@shared/utils/object'
import { EventEmitter } from 'node:events'

import { app, shell, screen, BrowserWindow, nativeTheme } from 'electron'
import is from '@shared/platform'

import pageConfig from '../configs/page'
import logger from '../core/LogManager'
import { APP_THEME } from '@shared/constants'

/**
 * Resolve the effective theme from user config.
 * When set to AUTO, fall back to the OS native theme.
 */
function resolveEffectiveTheme (userConfig) {
  const theme = (userConfig && userConfig.theme) || APP_THEME.AUTO
  if (theme === APP_THEME.AUTO) {
    return nativeTheme.shouldUseDarkColors ? APP_THEME.DARK : APP_THEME.LIGHT
  }
  return theme
}

/**
 * Get the initial window background color that matches the app theme,
 * so the window doesn't flash the wrong color before the UI loads.
 * 颜色与主题 --lc-bg-main 保持一致（浅色 #f0f4f8 / 深色 #1e2228），
 * 否则 UI 未加载时窗口会闪现旧版白/深灰背景。
 */
function getInitialBackgroundColor (userConfig) {
  // On macOS the window is transparent (vibrancy handles the background)
  if (is.macOS()) {
    return '#00000000'
  }
  const effective = resolveEffectiveTheme(userConfig)
  return effective === APP_THEME.DARK ? '#1e2228' : '#f0f4f8'
}

const baseBrowserOptions = {
  titleBarStyle: 'hiddenInset',
  show: false,
  width: 1024,
  height: 768,
  webPreferences: {
    nodeIntegration: true
  }
}

// fix: BrowserWindow rendering bug under linux
// macOS 的 vibrancy 在 openWindow 中按主题动态设置（浅色 ultra-light /
// 深色 ultra-dark），避免 UI 未加载时硬编码深色毛玻璃造成旧背景闪烁
const defaultBrowserOptions = is.macOS()
  ? {
    ...baseBrowserOptions,
    visualEffectState: 'active',
    backgroundColor: '#00000000'
  }
  : {
    ...baseBrowserOptions
  }

/**
 * 主窗口原生透明背景（vibrancy 窗口材质）是否开启。
 * 开启时窗口使用 under-window 材质：整窗背景实时模糊桌面后方内容，
 * 渲染层叠加半透明色调 + backdrop-filter 增强模糊与不透明度，
 * 保证文字对比度。
 */
function resolveNativeTransparent (userConfig) {
  return is.macOS() && !!userConfig['mac-native-transparent']
}

/**
 * macOS vibrancy 材质选择：
 * - 原生透明开启：under-window（系统窗口材质，跟随系统外观）
 * - 未开启：按主题 ultra-light / ultra-dark（仅侧边栏等半透明区域透出）
 */
function resolveVibrancy (userConfig) {
  if (resolveNativeTransparent(userConfig)) {
    return 'under-window'
  }
  return resolveEffectiveTheme(userConfig) === APP_THEME.DARK
    ? 'ultra-dark'
    : 'ultra-light'
}

export default class WindowManager extends EventEmitter {
  /**
   * userConfig 必须按需实时读取（getter），不能在构造时保存快照引用：
   * electron-store(conf) 的 store getter 每次都从磁盘重新读取并返回
   * 全新对象，构造时保存的引用永远停留在启动时的配置。否则用户开启
   * mac-native-transparent 后窗口重建/隐藏再显示时 resolveVibrancy
   * 读到旧快照，under-window 透明材质丢失。同理影响 hide-app-menu /
   * keep-window-state / auto-hide-window。
   */
  constructor (options = {}) {
    super()
    this.getUserConfig = options.getUserConfig || (() => options.userConfig || {})

    this.windows = {}

    this.willQuit = false

    this.windowRecoveryState = new Map()
    this.forceTopmostState = new WeakMap()
    // 主窗口最近一次可见时的位置/大小（含最大化前的还原尺寸）：
    // 深度休眠（ResourceGovernor）销毁主窗口后重建时用来还原现场，
    // 即便用户没开「记住窗口位置」（keep-window-state）。
    this._lastIndexBounds = null
    this._lastIndexMaximized = false

    this.handleBeforeQuit()

    this.handleAllWindowClosed()
  }

  /**
   * 每次访问都取最新用户配置，保证窗口销毁重建/显示时读到实时开关值。
   */
  get userConfig () {
    return this.getUserConfig()
  }

  setWillQuit (flag) {
    this.willQuit = flag
  }

  /**
   * 是否使用自定义标题栏（frameless，由渲染层自绘标题栏与窗口按钮）。
   * Windows / Linux 固定开启（不再提供系统标题栏开关）；
   * macOS 保持原生 hiddenInset 红绿灯，仅沿用历史配置 hide-app-menu=true 时切 frameless。
   */
  useCustomFrame () {
    return is.windows() || is.linux() || !!this.userConfig['hide-app-menu']
  }

  getPageOptions (page) {
    // 浅拷贝共享 pageConfig，避免小屏缩放/隐藏菜单修改污染共享配置，
    // 否则窗口销毁重建后 width/height 会被反复缩放
    const origin = pageConfig[page] || {}
    const result = {
      ...origin,
      attrs: { ...(origin.attrs || {}) }
    }
    if (this.useCustomFrame()) {
      result.attrs.frame = false
    }

    // Optimized for small screen users
    const { width, height } = screen.getPrimaryDisplay().workAreaSize
    const widthScale = width >= 1280 ? 1 : 0.875
    const heightScale = height >= 800 ? 1 : 0.875
    if (typeof result.attrs.width === 'number') {
      result.attrs.width *= widthScale
    }
    if (typeof result.attrs.height === 'number') {
      result.attrs.height *= heightScale
    }

    if (is.linux()) {
      result.attrs.icon = join(__static, './512x512.png')
    }

    // Set window icon for Windows platform
    if (is.windows()) {
      result.attrs.icon = join(__static, './L_ico_256x256.ico')
    }

    return result
  }

  getPageBounds (page) {
    const enabled = this.userConfig['keep-window-state']
    const windowStateMap = this.userConfig['window-state'] || {}
    let result = null
    if (enabled) {
      result = windowStateMap[page]
    }

    return result
  }

  /**
   * 打开一次性模态子窗（不登记到 windows 表里，关闭即释放）。
   *
   * 视频嗅探器的「添加格式」原来是在页面里用 `@electron/remote` 的
   * `new BrowserWindow(...)` 自己造的；改成主进程建窗后，页面只发一次 IPC，
   * 主题/语言仍由主进程在 dom-ready 时同步过去。
   */
  openModalPage (page, options = {}) {
    const pageOptions = this.getPageOptions(page)
    if (!pageOptions.url) {
      return null
    }
    const parent = options.parent || null
    // 注意：**不能**铺 `defaultBrowserOptions` —— 它带 `titleBarStyle: 'hiddenInset'`
    // 与 macOS 的全透明背景，那是主窗口/播放器的形态。这类一次性子窗（添加格式）
    // 默认要原生标题栏（页面只在 hide-app-menu 时画自定义标题条，
    // getPageOptions 那时会把 frame 置 false）。
    const win = new BrowserWindow({
      show: false,
      width: 480,
      height: 320,
      ...pageOptions.attrs,
      ...(parent ? { parent, modal: true } : {}),
      webPreferences: {
        contextIsolation: false,
        backgroundThrottling: false,
        spellcheck: false,
        nodeIntegration: true,
        nodeIntegrationInWorker: true
      }
    })

    win.loadURL(pageOptions.url)
    win.once('ready-to-show', () => {
      if (!win.isDestroyed()) {
        win.show()
      }
    })
    win.webContents.once('dom-ready', () => {
      if (win.isDestroyed()) {
        return
      }
      try {
        win.webContents.send('sync-theme', { theme: options.theme || 'light' })
        win.webContents.send('sync-locale', { locale: options.locale || 'en-US' })
      } catch (_) { }
    })
    win.on('closed', () => {
      if (!parent || parent.isDestroyed()) {
        return
      }
      // 模态子窗关掉后把焦点还给父窗口，避免 macOS 上父窗口失焦
      try {
        parent.focus()
      } catch (_) { }
    })
    return win
  }

  /**
   * B 站资源弹窗：**独立窗口**（不挂父窗口、不阻塞主界面）。
   *
   * 与任务进度窗同一形态：页面加载完主动露面并短暂置顶，随后取消置顶；
   * 主题/语言在 dom-ready 时同步过去。数据由主进程按 token 暂存，
   * 页面通过 `bili-resource:get` 取，避免把整份流清单塞进 URL。
   */
  openBiliResourceWindow (options = {}) {
    const pageOptions = this.getPageOptions('bili-resource')
    if (!pageOptions.url) {
      return null
    }
    const token = `${options.token || ''}`
    const effectiveTheme = resolveEffectiveTheme(this.userConfig || {})
    const bgColor = effectiveTheme === APP_THEME.DARK ? '#1e2228' : '#f0f4f8'
    // 主题直接带进 URL：页面在 <head> 里就能先落主题类，不必等 dom-ready
    // 的 sync-theme —— 否则暗色主题下会先闪一帧浅色。
    const params = new URLSearchParams()
    if (token) {
      params.set('token', token)
    }
    params.set('theme', effectiveTheme)
    const url = `${pageOptions.url}?${params.toString()}`
    const useCustomFrame = this.useCustomFrame()
    const win = new BrowserWindow({
      show: false,
      center: true,
      resizable: false,
      maximizable: false,
      fullscreenable: false,
      useContentSize: true,
      // 窗口表面颜色必须在创建时就给：show:false 期间先露出来的是它，
      // 晚一步 setBackgroundColor 仍可能看到一帧默认白色
      backgroundColor: bgColor,
      ...pageOptions.attrs,
      // Windows/Linux 固定 frameless（页面自绘标题栏）；macOS 默认 hiddenInset
      // 保留红绿灯，仅配置显式开启时 frameless
      frame: !useCustomFrame,
      titleBarStyle: is.macOS() ? 'hiddenInset' : 'default',
      webPreferences: {
        contextIsolation: false,
        backgroundThrottling: false,
        spellcheck: false,
        nodeIntegration: true,
        nodeIntegrationInWorker: true,
        // 隐藏期间也先完成首帧绘制，ready-to-show 拿到的是已上色的画面
        paintWhenInitiallyHidden: true
      }
    })
    try {
      win.setBackgroundColor(bgColor)
    } catch (_) { }

    win.loadURL(url)

    win.once('ready-to-show', () => {
      if (win.isDestroyed()) {
        return
      }
      // 从浏览器切回来时应用可能在后台：先激活应用，再把窗口带到最前
      try { app.focus({ steal: true }) } catch (_) { }
      // 先置顶，保证刚从浏览器点过来时不被立刻盖住；一旦窗口真正拿到焦点，
      // 或用户切到别的窗口（blur），就取消置顶 —— 之后它可以像普通窗口一样
      // 被手动聚焦的其它窗口盖住。
      try {
        win.setAlwaysOnTop(true, 'floating')
      } catch (_) {
        try { win.setAlwaysOnTop(true) } catch (_) { }
      }
      const releaseTopmost = () => {
        try {
          if (!win.isDestroyed()) {
            win.setAlwaysOnTop(false)
          }
        } catch (_) { }
      }
      win.once('focus', releaseTopmost)
      win.once('blur', releaseTopmost)
      win.show()
      win.focus()
    })

    win.webContents.once('dom-ready', () => {
      if (win.isDestroyed()) {
        return
      }
      try {
        win.webContents.send('sync-theme', { theme: effectiveTheme })
        win.webContents.send('sync-locale', { locale: options.locale || 'en-US' })
      } catch (_) { }
    })

    return win
  }

  /**
   * 新建任务独立窗口。
   *
   * 与 B 站资源窗同一形态：不挂父窗口、不阻塞主界面；页面加载完主动露面并
   * 短暂置顶，随后取消置顶。请求载荷暂存在主进程，页面通过 add-task:get-payload
   * 取初值；窗口已打开时再把新载荷推给页面（与旧弹窗「已打开时再点新建任务」
   * 的行为一致）。
   */
  normalizeAddTaskPayload (payload = {}) {
    const data = payload && typeof payload === 'object' ? payload : {}
    const rawType = `${data.type || ''}`
    const type = rawType === 'torrent' || rawType === 'sftp' ? rawType : 'uri'
    const url = typeof data.url === 'string' ? data.url : (data.url == null ? '' : `${data.url}`)
    const options = data.options && typeof data.options === 'object' ? data.options : {}
    const result = { type, url, options }
    if (Array.isArray(data.torrents)) {
      result.torrents = data.torrents
        .map((item) => {
          if (!item) return null
          if (typeof item === 'string') {
            return { name: '', dataURL: item }
          }
          const dataURL = `${item.dataURL || item.dataUrl || ''}`
          if (!dataURL) return null
          return { name: `${item.name || ''}`, dataURL }
        })
        .filter(Boolean)
    }
    return result
  }

  getAddTaskPayload () {
    return this._addTaskPayload || null
  }

  openAddTaskWindow (payload = {}) {
    const normalized = this.normalizeAddTaskPayload(payload)
    this._addTaskPayload = normalized

    let win = this.windows['add-task']
    if (win && typeof win.isDestroyed === 'function' && win.isDestroyed()) {
      this.removeWindow('add-task')
      win = null
    }
    if (win) {
      // 页面尚未挂载并注册载荷监听时先排队，等渲染层就绪后按顺序补发，
      // 避免连续点击多个链接时中间请求的 webContents.send 丢失
      if (!win.__lerxuAddTaskRendererReady) {
        if (!Array.isArray(win.__lerxuAddTaskPayloadQueue)) {
          win.__lerxuAddTaskPayloadQueue = []
        }
        win.__lerxuAddTaskPayloadQueue.push(normalized)
        // 已露面的窗口收到新链接也要抬到最前；尚未露面的等首次就绪后再置顶
        if (win.__lerxuAddTaskRevealed) {
          this.bringAddTaskWindowToFront(win)
        }
        return win
      }
      try {
        if (win.isMinimized()) win.restore()
        this.bringAddTaskWindowToFront(win)
        this.sendMessageTo(win, 'add-task:payload', normalized)
      } catch (_) { }
      return win
    }

    const pageOptions = this.getPageOptions('add-task')
    if (!pageOptions.url) {
      return null
    }
    const useCustomFrame = this.useCustomFrame()
    const effectiveTheme = resolveEffectiveTheme(this.userConfig || {})
    const bgColor = effectiveTheme === APP_THEME.DARK ? '#1e2228' : '#f0f4f8'
    win = new BrowserWindow({
      show: false,
      center: true,
      ...pageOptions.attrs,
      // Windows/Linux 固定 frameless（页面据此绘制自己的标题栏）；
      // macOS 默认原生 hiddenInset 保留红绿灯
      frame: !useCustomFrame,
      titleBarStyle: is.macOS() ? 'hiddenInset' : 'default',
      backgroundColor: bgColor,
      webPreferences: {
        contextIsolation: false,
        backgroundThrottling: false,
        spellcheck: false,
        nodeIntegration: true,
        nodeIntegrationInWorker: true,
        paintWhenInitiallyHidden: true
      }
    })
    try {
      win.setBackgroundColor(bgColor)
    } catch (_) { }

    // 尺寸只由内容自适应逻辑控制：再兜底拦掉任何手动拉伸
    // （will-resize 仅针对用户拖拽，不会拦截 setContentSize 的程序化调整）
    win.on('will-resize', (event) => {
      event.preventDefault()
    })

    win.loadURL(pageOptions.url)

    // 高度不自带固定值：页面挂载后按内容量出自然高度并调用 add-task:resize。
    // 等「首帧就绪 + 首次尺寸已套用」后再露面，避免露出初始占位高度。
    win.__lerxuAddTaskReady = false
    win.__lerxuAddTaskSized = false
    win.__lerxuAddTaskRevealed = false
    win.__lerxuAddTaskRendererReady = false
    win.__lerxuAddTaskPayloadQueue = []
    win.once('ready-to-show', () => {
      if (win.isDestroyed()) {
        return
      }
      win.__lerxuAddTaskReady = true
      // 兜底：页面量高失败时也保证窗口能出现
      setTimeout(() => {
        this.revealAddTaskWindow(win, true)
      }, 500)
      this.revealAddTaskWindow(win)
    })

    win.webContents.once('dom-ready', () => {
      if (win.isDestroyed()) {
        return
      }
      try {
        win.webContents.send('sync-theme', { theme: effectiveTheme })
        win.webContents.send('sync-locale', { locale: this.userConfig.locale || 'en-US' })
      } catch (_) { }
    })

    this.bindAfterClosed('add-task', win)
    win.on('closed', () => {
      this._addTaskPayload = null
    })

    this.addWindow('add-task', win)
    return win
  }

  /**
   * 新建任务窗口渲染层已挂好载荷监听：标记就绪并补发排队中的载荷。
   */
  markAddTaskRendererReady (win) {
    if (!win || (typeof win.isDestroyed === 'function' && win.isDestroyed())) {
      return false
    }
    const current = this.windows['add-task']
    if (!current || current.id !== win.id) {
      return false
    }
    win.__lerxuAddTaskRendererReady = true
    const queue = Array.isArray(win.__lerxuAddTaskPayloadQueue)
      ? win.__lerxuAddTaskPayloadQueue
      : []
    win.__lerxuAddTaskPayloadQueue = []
    queue.forEach((payload) => {
      try {
        this.sendMessageTo(win, 'add-task:payload', payload)
      } catch (_) { }
    })
    return true
  }

  /**
   * 把新建任务窗口抬到最前：先置顶再显示/聚焦，短暂置顶后取消，
   * 保证每次新增链接（扩展/协议/剪贴板等）窗口即使被其他应用遮挡也会自动置顶。
   */
  bringAddTaskWindowToFront (win) {
    if (!win || win.isDestroyed()) {
      return
    }
    let released = false
    const releaseTopmost = () => {
      if (released) {
        return
      }
      released = true
      try {
        if (!win.isDestroyed()) {
          win.setAlwaysOnTop(false)
        }
      } catch (_) { }
    }
    try {
      win.setAlwaysOnTop(true, 'floating')
    } catch (_) {
      try { win.setAlwaysOnTop(true) } catch (_) { }
    }
    try {
      if (win.isMinimized()) win.restore()
    } catch (_) { }
    try { win.show() } catch (_) { }
    try { win.moveTop() } catch (_) { }
    try { win.focus() } catch (_) { }
    win.once('focus', releaseTopmost)
    win.once('blur', releaseTopmost)
    // 兜底：窗口原本已聚焦时不会再触发 focus，短暂置顶后自动恢复
    setTimeout(releaseTopmost, 400)
  }

  /**
   * 新建任务窗口首次露面：必须等页面报告内容高度并完成首次尺寸设置。
   * 露面时短暂置顶，获得焦点或失焦后取消置顶。
   */
  revealAddTaskWindow (win, force = false) {
    if (!win || win.isDestroyed() || !win.__lerxuAddTaskReady) {
      return
    }
    if (win.__lerxuAddTaskRevealed) {
      return
    }
    if (!win.__lerxuAddTaskSized && !force) {
      return
    }
    win.__lerxuAddTaskRevealed = true
    try {
      win.setAlwaysOnTop(true, 'floating')
    } catch (_) {
      try { win.setAlwaysOnTop(true) } catch (_) { }
    }
    const releaseTopmost = () => {
      try {
        if (!win.isDestroyed()) {
          win.setAlwaysOnTop(false)
        }
      } catch (_) { }
    }
    win.once('focus', releaseTopmost)
    win.once('blur', releaseTopmost)
    win.show()
    win.focus()
  }

  /**
   * 按渲染层量出的内容高度调整新建任务窗口：宽度保持设计宽度不变，
   * 高度随内容实时伸缩（最大不超过当前屏幕工作区）。窗口不可手动拉伸。
   */
  resizeAddTaskWindow (win, size = {}) {
    const current = this.windows['add-task']
    // BrowserWindow.fromWebContents 与窗口表里的对象可能不是同一个 JS 包装实例，
    // 用原生 id 校验目标窗口。
    if (!win || win.isDestroyed() || !current || current.id !== win.id) {
      return false
    }
    const pageOptions = this.getPageOptions('add-task')
    const width = Math.max(320, Math.round(Number(pageOptions.attrs.width) || 680))
    const requested = Number(size && size.height)
    if (!Number.isFinite(requested) || requested <= 0) {
      return false
    }
    const display = screen.getDisplayMatching(win.getBounds())
    const workArea = display.workArea
    const minHeight = 160
    // 上下各留一点边距，避免贴着任务栏/菜单栏
    const maxHeight = Math.max(minHeight, workArea.height - 48)
    const height = Math.min(maxHeight, Math.max(minHeight, Math.round(requested)))

    if (!win.__lerxuAddTaskSized) {
      win.__lerxuAddTaskSized = true
      win.setContentSize(width, height)
      try { win.center() } catch (_) { }
      this.revealAddTaskWindow(win)
      return true
    }

    let prev = null
    try { prev = win.getContentBounds() } catch (_) { }
    win.setContentSize(width, height)
    if (prev) {
      // 保持左上角稳定，只做工作区边界收敛：变高时底部超屏就整体上移
      let x = prev.x
      let y = prev.y
      const maxX = workArea.x + workArea.width - width
      const maxY = workArea.y + workArea.height - height
      if (x > maxX) x = maxX
      if (y > maxY) y = maxY
      if (x < workArea.x) x = workArea.x
      if (y < workArea.y) y = workArea.y
      try {
        win.setContentBounds({ x: Math.round(x), y: Math.round(y), width, height })
      } catch (_) { }
    }
    return true
  }

  openWindow (page, options = {}) {
    const pageOptions = this.getPageOptions(page)
    const { hidden } = options
    const autoHideWindow = this.userConfig['auto-hide-window']
    let window = this.windows[page] || null
    if (window && typeof window.isDestroyed === 'function' && window.isDestroyed()) {
      this.removeWindow(page)
      window = null
    }
    if (window) {
      // **复用已有窗口时不再无条件 `show()`**：播放器第二次开播走的就是这条分支，
      // 早先窗口一复用就露面（带着上一个视频的比例，比例还没调好 ⇒ 黑边，
      // 2026-10-06 用户报"还是有黑边"）。`hidden` 的语义是"这次不要主动把它亮出来"，
      // 真要**藏**由调用方自己 `hide()`（播放器就是这么做的，见 Application 开播那段）——
      // 不在这里代劳，因为 `showPage` 的 `hidden`（开机自启 / 自动隐藏）语义不同，
      // 在这里 `hide()` 会把已经可见的窗口弄消失。
      if (!hidden) {
        window.show()
        window.focus()
      }
      return window
    }

    window = new BrowserWindow({
      ...defaultBrowserOptions,
      ...pageOptions.attrs,
      // macOS 毛玻璃跟随主题：浅色主题用 ultra-light、深色用 ultra-dark，
      // 避免 UI 未加载时窗口呈现与主题不符的旧背景色；
      // 原生透明背景开启时使用 under-window 系统窗口材质
      ...(is.macOS()
        ? {
          vibrancy: resolveVibrancy(this.userConfig)
        }
        : {}),
      backgroundColor: getInitialBackgroundColor(this.userConfig),
      webPreferences: {
        contextIsolation: false,
        // 关闭后台节流：渲染层承载引擎状态轮询与托盘速度计画布，
        // 窗口隐藏/后台时若被 Chromium 节流冻结，托盘与 Dock 的
        // 速度显示会过一会儿就停止更新。
        backgroundThrottling: false,
        spellcheck: false,
        nodeIntegration: true,
        nodeIntegrationInWorker: true
      }
    })

    const bounds = this.getPageBounds(page) || (page === 'index' ? this._lastIndexBounds : null)
    if (bounds) {
      window.setBounds(bounds)
      if (page === 'index' && this._lastIndexMaximized) {
        try { window.maximize() } catch (_) {}
      }
    }

    if (is.dev() && pageOptions.openDevTools) {
      window.webContents.openDevTools()
    }

    if (page === 'index') {
      // 主窗口渲染层就绪握手：深度休眠销毁主窗口后按需重建时，
      // 外部命令和 add-task:apply 必须等 commands 与 IPC 监听挂好再发送。
      window.__lerxuIndexRendererReady = false
      window.__lerxuIndexCommandQueue = []
    }

    window.webContents.setWindowOpenHandler(({ url }) => {
      shell.openExternal(url)
      return { action: 'deny' }
    })

    if (pageOptions.url) {
      window.loadURL(pageOptions.url)
    }

    this.bindWindowHealth(page, window, pageOptions)

    window.once('ready-to-show', () => {
      if (!hidden) {
        window.show()
      }
    })

    window.on('enter-full-screen', () => {
      this.emit('enter-full-screen', window)
    })

    window.on('leave-full-screen', () => {
      this.emit('leave-full-screen', window)
    })

    this.handleWindowState(page, window)

    this.handleWindowClose(pageOptions, page, window)

    // macOS：窗口每次显示时重申 vibrancy 材质。部分系统/Electron 版本
    // 在窗口 hide→show、全屏切换后原生材质会被系统重置，重申一次可
    // 保证透明效果在窗口重新显示后依然生效（幂等操作，代价极小）。
    if (is.macOS()) {
      window.on('show', () => {
        this.reapplyVibrancy(window)
      })
    }

    this.bindAfterClosed(page, window)

    this.addWindow(page, window)
    if (autoHideWindow) {
      this.handleWindowBlur()
    }

    return window
  }

  /**
   * 动态切换原生透明背景（macOS）：
   * 开启 → under-window vibrancy 窗口材质 + 全透明窗口背景；
   * 关闭 → 移除 vibrancy 并恢复不透明主题背景色。
   * 渲染层通过 mac-native-transparent 根类同步半透明内容样式。
   */
  applyNativeTransparent (enabled) {
    if (!is.macOS()) {
      return
    }
    const flag = !!enabled
    const pages = ['index']
    const opaqueBg = resolveEffectiveTheme(this.userConfig) === APP_THEME.DARK ? '#1e2228' : '#f0f4f8'
    for (const page of pages) {
      const window = this.getWindow(page)
      if (!window || (typeof window.isDestroyed === 'function' && window.isDestroyed())) {
        continue
      }
      try {
        if (flag) {
          try {
            window.setVibrancy('under-window')
          } catch (e) {
            // 个别 Electron 版本对 under-window 支持异常时退回跟随系统外观的材质
            window.setVibrancy('appearance-based')
          }
          window.setBackgroundColor('#00000000')
          if (typeof window.setVisualEffectState === 'function') {
            window.setVisualEffectState('active')
          }
        } else {
          window.setVibrancy(null)
          window.setBackgroundColor(opaqueBg)
        }
      } catch (err) {
        logger.warn(`[Lerxu] applyNativeTransparent failed (${page}): ${err && err.message ? err.message : err}`)
      }
    }
    logger.info(`[Lerxu] native transparent window material: ${flag ? 'on' : 'off'}`)
  }

  /**
   * 按当前配置重申窗口 vibrancy 材质（仅 macOS）。
   * 窗口 show / 全屏切换后系统可能重置材质，此处统一恢复；
   * 仅在原生透明开启时重申 under-window + 透明背景，未开启时
   * 不动窗口（保持创建时的主题材质 / 关闭开关时的不透明状态），
   * 与 applyNativeTransparent 的语义保持一致。
   */
  reapplyVibrancy (window) {
    if (!window || (typeof window.isDestroyed === 'function' && window.isDestroyed())) {
      return
    }
    const userConfig = this.userConfig
    if (!resolveNativeTransparent(userConfig)) {
      return
    }
    try {
      window.setVibrancy('under-window')
      window.setBackgroundColor('#00000000')
      if (typeof window.setVisualEffectState === 'function') {
        window.setVisualEffectState('active')
      }
    } catch (err) {
      logger.warn(`[Lerxu] reapplyVibrancy failed: ${err && err.message ? err.message : err}`)
    }
  }

  getWindowRecoveryState (page) {
    if (!this.windowRecoveryState.has(page)) {
      this.windowRecoveryState.set(page, {
        reloadTimer: null,
        lastRecoverAt: 0,
        recoverCount: 0,
        lastUnresponsiveAt: 0
      })
    }
    return this.windowRecoveryState.get(page)
  }

  clearWindowReloadTimer (page) {
    const state = this.windowRecoveryState.get(page)
    if (!state || !state.reloadTimer) {
      return
    }
    clearTimeout(state.reloadTimer)
    state.reloadTimer = null
  }

  scheduleWindowReload (page, window, pageOptions, reason) {
    if (this.willQuit) {
      return
    }
    if (!window || (typeof window.isDestroyed === 'function' && window.isDestroyed())) {
      return
    }
    if (!pageOptions || !pageOptions.url) {
      return
    }

    const state = this.getWindowRecoveryState(page)
    if (state.reloadTimer) {
      return
    }

    const now = Date.now()
    if (now - state.lastRecoverAt > 60000) {
      state.recoverCount = 0
    }
    if (state.recoverCount >= 3) {
      logger.error(`[Lerxu] window recovery halted (too frequent): page=${page} reason=${reason}`)
      return
    }

    state.reloadTimer = setTimeout(() => {
      state.reloadTimer = null
      if (this.willQuit) {
        return
      }
      if (!window || (typeof window.isDestroyed === 'function' && window.isDestroyed())) {
        return
      }
      try {
        state.lastRecoverAt = Date.now()
        state.recoverCount += 1
        window.loadURL(pageOptions.url)
      } catch (e) {
        logger.error(`[Lerxu] window reload failed: page=${page} reason=${reason} message=${e && e.message ? e.message : e}`)
      }
    }, 1200)
  }

  bindWindowHealth (page, window, pageOptions) {
    if (!window) {
      return
    }
    const state = this.getWindowRecoveryState(page)

    window.on('unresponsive', () => {
      state.lastUnresponsiveAt = Date.now()
      logger.warn(`[Lerxu] window unresponsive: page=${page}`)
      this.scheduleWindowReload(page, window, pageOptions, 'unresponsive')
    })

    window.on('responsive', () => {
      state.lastUnresponsiveAt = 0
      this.clearWindowReloadTimer(page)
    })

    if (window.webContents && typeof window.webContents.on === 'function') {
      window.webContents.on('render-process-gone', (_event, details) => {
        const reason = details && details.reason ? details.reason : 'unknown'
        const exitCode = details && typeof details.exitCode !== 'undefined' ? details.exitCode : ''
        logger.error(`[Lerxu] render-process-gone: page=${page} reason=${reason} exitCode=${exitCode}`)
        this.scheduleWindowReload(page, window, pageOptions, `render-process-gone:${reason}`)
      })

      window.webContents.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL, isMainFrame) => {
        if (!isMainFrame) {
          return
        }
        logger.warn(`[Lerxu] did-fail-load: page=${page} code=${errorCode} desc=${errorDescription} url=${validatedURL}`)
        this.scheduleWindowReload(page, window, pageOptions, `did-fail-load:${errorCode}`)
      })
    }
  }

  getWindow (page) {
    return this.windows[page]
  }

  getWindows () {
    return this.windows || {}
  }

  getWindowList () {
    return Object.values(this.getWindows())
  }

  addWindow (page, window) {
    this.windows[page] = window
  }

  destroyWindow (page) {
    const win = this.getWindow(page)
    if (!win) {
      return
    }

    this.removeWindow(page)
    // 移除 move/resize 监听，避免窗口销毁后 debounce 回调调用已销毁的窗口。
    // 不能对 'closed' 调用 removeListener（此前代码漏传回调参数会抛
    // ERR_INVALID_ARG_TYPE），closed 回调由 bindAfterClosed 注册并负责清理。
    win.removeAllListeners('move')
    win.removeAllListeners('resize')
    win.destroy()
  }

  removeWindow (page) {
    delete this.windows[page]
  }

  clearWindows () {
    // Clear all windows from the registry
    this.windows = {}
    logger.info('[Lerxu] All windows cleared from registry')
  }

  bindAfterClosed (page, window) {
    window.on('closed', (event) => {
      this.removeWindow(page)
      this.clearWindowReloadTimer(page)
      this.windowRecoveryState.delete(page)
      const forceState = this.forceTopmostState.get(window)
      if (forceState && forceState.timer) {
        clearTimeout(forceState.timer)
      }
      this.forceTopmostState.delete(window)
    })
  }

  rememberIndexBounds (page, window) {
    if (page !== 'index' || !window || window.isDestroyed()) return
    try {
      this._lastIndexMaximized = typeof window.isMaximized === 'function' && window.isMaximized()
      const normal = typeof window.getNormalBounds === 'function' ? window.getNormalBounds() : window.getBounds()
      if (normal && typeof normal.width === 'number') {
        this._lastIndexBounds = normal
      }
    } catch (_) {}
  }

  handleWindowState (page, window) {
    const onResized = debounce(() => {
      if (window.isDestroyed()) {
        return
      }
      this.rememberIndexBounds(page, window)
      const bounds = window.getBounds()
      this.emit('window-resized', { page, bounds })
    }, 500)

    const onMoved = debounce(() => {
      if (window.isDestroyed()) {
        return
      }
      this.rememberIndexBounds(page, window)
      const bounds = window.getBounds()
      this.emit('window-moved', { page, bounds })
    }, 500)

    window.on('resize', onResized)
    window.on('move', onMoved)
    // 隐藏/最小化前补记一次现场（防抖窗口期内就隐藏的情况）
    window.on('hide', () => this.rememberIndexBounds(page, window))
    window.on('minimize', () => this.rememberIndexBounds(page, window))

    // 窗口自然关闭时取消未触发的 debounce，避免在已销毁窗口上回调。
    window.once('closed', () => {
      onResized.cancel()
      onMoved.cancel()
    })
  }

  handleWindowClose (pageOptions, page, window) {
    window.on('close', (event) => {
      if (pageOptions.bindCloseToHide && !this.willQuit) {
        event.preventDefault()

        // @see https://github.com/electron/electron/issues/20263
        if (window.isFullScreen()) {
          window.once('leave-full-screen', () => window.hide())

          window.setFullScreen(false)
        } else {
          window.hide()
        }
      }
      const bounds = window.getBounds()
      this.emit('window-closed', { page, bounds })
    })
  }

  showWindow (page) {
    let window = this.getWindow(page)
    // 深度休眠后主窗口的渲染进程已被回收：按需重建（与首次打开走同一条路径）
    if (!window || (typeof window.isDestroyed === 'function' && window.isDestroyed())) {
      window = this.openWindow(page, { hidden: false })
      if (!window) return
    }
    if (window.isMinimized()) {
      window.restore()
    }
    if (!window.isVisible()) {
      window.show()
    }
    window.focus()
  }

  bringToFront (page) {
    let window = this.getWindow(page)
    if (!window) {
      window = this.openWindow(page, { hidden: false })
    }
    if (!window) {
      return
    }
    if (typeof window.isDestroyed === 'function' && window.isDestroyed()) {
      return
    }

    try {
      if (window.isMinimized && window.isMinimized()) {
        window.restore()
      }
      if (window.show) {
        window.show()
      }
      if (app && typeof app.focus === 'function') {
        try {
          app.focus({ steal: true })
        } catch (e) {
          try { app.focus() } catch (_) {}
        }
      }
      if (window.focus) window.focus()
      if (window.moveTop) window.moveTop()

      if (window.setAlwaysOnTop) {
        let state = this.forceTopmostState.get(window)
        if (state && state.timer) {
          clearTimeout(state.timer)
          state.timer = null
        }
        if (!state) {
          const originalAlwaysOnTop = window.isAlwaysOnTop && window.isAlwaysOnTop()
          state = { originalAlwaysOnTop: !!originalAlwaysOnTop, timer: null }
          this.forceTopmostState.set(window, state)
        }

        try {
          window.setAlwaysOnTop(true)
        } catch (e) {}

        const timer = setTimeout(() => {
          const current = this.forceTopmostState.get(window)
          if (!current || current !== state || current.timer !== timer) {
            return
          }
          this.forceTopmostState.delete(window)
          if (!window || (typeof window.isDestroyed === 'function' && window.isDestroyed())) {
            return
          }
          try {
            window.setAlwaysOnTop(!!state.originalAlwaysOnTop)
          } catch (e) {}
        }, 250)
        state.timer = timer
      }
    } catch (e) {}
  }

  hideWindow (page) {
    const window = this.getWindow(page)
    if (!window || !window.isVisible()) {
      return
    }
    window.hide()
  }

  hideAllWindow () {
    this.getWindowList().forEach((window) => {
      window.hide()
    })
  }

  toggleWindow (page) {
    let window = this.getWindow(page)
    if (!window || (typeof window.isDestroyed === 'function' && window.isDestroyed())) {
      // 深度休眠后托盘单击：重建并显示窗口
      this.openWindow(page, { hidden: false })
      return
    }

    if (!window.isVisible() || window.isFullScreen()) {
      window.show()
    } else {
      window.hide()
    }
  }

  getFocusedWindow () {
    return BrowserWindow.getFocusedWindow()
  }

  handleBeforeQuit () {
    app.on('before-quit', () => {
      this.setWillQuit(true)
    })
  }

  onWindowBlur (event, window) {
    if (window && !window.isDestroyed()) {
      window.hide()
    }
  }

  handleWindowBlur () {
    // 防止 openWindow 被多次调用时重复注册同一个监听器
    if (this._windowBlurBound) {
      return
    }
    this._windowBlurBound = true
    app.on('browser-window-blur', this.onWindowBlur)
  }

  unbindWindowBlur () {
    this._windowBlurBound = false
    app.removeListener('browser-window-blur', this.onWindowBlur)
  }

  handleAllWindowClosed () {
    app.on('window-all-closed', (event) => {
      // 阻止默认的退出行为
      event.preventDefault()

      // 这样可以保持应用在后台运行（系统托盘）
    })
  }

  markIndexRendererReady (window) {
    if (!window || window.isDestroyed()) {
      return false
    }
    if (this.windows.index && this.windows.index !== window) {
      return false
    }
    if (window.__lerxuIndexRendererReady) {
      return true
    }
    window.__lerxuIndexRendererReady = true
    const queue = Array.isArray(window.__lerxuIndexCommandQueue)
      ? window.__lerxuIndexCommandQueue.splice(0)
      : []
    for (const [command, ...args] of queue) {
      this.sendCommandTo(window, command, ...args)
    }
    try {
      window.emit('index-renderer-ready')
    } catch (_) {}
    return true
  }

  sendCommandToIndex (window, command, ...args) {
    if (!window || window.isDestroyed()) {
      return false
    }
    if (window.__lerxuIndexRendererReady) {
      this.sendCommandTo(window, command, ...args)
      return true
    }
    if (!Array.isArray(window.__lerxuIndexCommandQueue)) {
      window.__lerxuIndexCommandQueue = []
    }
    window.__lerxuIndexCommandQueue.push([command, ...args])
    return true
  }

  waitForIndexRendererReady (window, timeoutMs = 8000) {
    if (!window || window.isDestroyed()) {
      return Promise.resolve(false)
    }
    if (window.__lerxuIndexRendererReady) {
      return Promise.resolve(true)
    }
    return new Promise((resolve) => {
      let settled = false
      const finish = (ok) => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        try { window.removeListener('index-renderer-ready', onReady) } catch (_) {}
        try { window.removeListener('closed', onClosed) } catch (_) {}
        resolve(ok)
      }
      const onReady = () => finish(true)
      const onClosed = () => finish(false)
      const timer = setTimeout(() => finish(false), timeoutMs)
      window.once('index-renderer-ready', onReady)
      window.once('closed', onClosed)
    })
  }

  sendCommandTo (window, command, ...args) {
    if (!window || window.isDestroyed()) {
      return
    }
    logger.info('[Lerxu] send command to:', command, ...args)
    window.webContents.send('command', command, ...args)
  }

  sendMessageTo (window, channel, ...args) {
    if (!window || window.isDestroyed()) {
      return
    }
    window.webContents.send(channel, ...args)
  }
}
