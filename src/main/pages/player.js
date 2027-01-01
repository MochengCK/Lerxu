/**
 * Lerxu 独立播放器窗口。
 *
 * 它只做"呈现与控制"：数据由主进程的媒体引擎（`MediaEngineService` 的 API 流）经本地
 * 流服务（MediaStreamServer 的 `/engine/<token>`）送来 —— 容器解析、边等边读、
 * 寻址、**解码**都在引擎里，这一页只负责
 *
 *   · 画面：引擎出 NV12 帧 → `frames-renderer.js` 用 WebGL 上屏（不看 `<video>`）；
 *   · 声音：引擎出 PCM → Web Audio 排出去（时钟也长在它上面）；
 *   · 控制：播放/暂停/倍速/音量/进度条，以及把进度报给宿主（优先下载与健康度）。
 *
 * 所以**正在下载的 BT 文件也能边下边播**（引擎读到还没下到的那段会等数据到达）。
 * 引擎解不了的编码由引擎明确报错，这一页把它的原话显示出来 —— 这里**没有**第二
 * 个内核（不存在"退回浏览器直接播"的路，见 `@shared/playback-plan`）。
 *
 * 上下文（该播哪个文件、标题/艺术家/封面）由主进程通过 `player:load` 事件推来，
 * 页面加载完也会主动拉一次（避免错过首次事件）。
 */
(function () {
  const { ipcRenderer } = require('electron')
  // PLAYBACK API 的频道名来自与主进程**同一份** JSON（见 @shared/playback-api）。
  // 播放器只认这套契约：它不知道数据是本地文件还是正在下载的 BT 文件。
  const CH = require('./playback-channels.json')

  const $ = (id) => document.getElementById(id)
  const media = $('media')
  const stage = $('stage')
  const controls = $('controls')
  const loading = $('loading')
  const toast = $('toast')
  const danmakuCanvas = $('danmakuCanvas')

  // 底部控制栏图标按应用自有图标系统重绘：24 视框、2px 圆头圆角描边、几何简洁，
  // 与主窗口侧栏/工具栏图标保持同一套语言；全部内联 SVG，不依赖系统字体或浏览器控件图标。
  const ICONS = {
    play: '<svg viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7.6 4.8 20.2 12 7.6 19.2V4.8z"/></g></svg>',
    pause: '<svg viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="6.5" y="4.5" width="4" height="15" rx="1.4"/><rect x="13.5" y="4.5" width="4" height="15" rx="1.4"/></g></svg>',
    vol: '<svg viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4.7a.7.7 0 0 0-1.2-.5L6.4 7.6A1.4 1.4 0 0 1 5.4 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.4a1.4 1.4 0 0 1 1 .4l3.4 3.4a.7.7 0 0 0 1.2-.5z"/><path d="M16 9a5 5 0 0 1 0 6"/><path d="M19.4 18.4a9 9 0 0 0 0-12.8"/></g></svg>',
    mute: '<svg viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4.7a.7.7 0 0 0-1.2-.5L6.4 7.6A1.4 1.4 0 0 1 5.4 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.4a1.4 1.4 0 0 1 1 .4l3.4 3.4a.7.7 0 0 0 1.2-.5z"/><path d="M16.5 9.5l5 5"/><path d="M21.5 9.5l-5 5"/></g></svg>',
    // 字幕（关闭态）：画面框 + 底部两行错落的字幕条。框线略细、字幕条略粗，主次分明，
    // 与「加载本地字幕」是同一套语言（同一个画面框，右上角多一个加号）
    subtitle: '<svg viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4.8" width="18" height="14.4" rx="3.3" stroke-width="1.8"/><path d="M7.3 12.2h4.3" stroke-width="2.2"/><path d="M14.4 12.2h2.3" stroke-width="2.2"/><path d="M7.3 15.5h2.2" stroke-width="2.2"/><path d="M12.3 15.5h4.4" stroke-width="2.2"/></g></svg>',
    // 字幕（开启态）：同一个外形的实心块，字幕条镂空（遮罩挖洞）—— 线框 = 关，实心 = 开。
    // 图标始终满透明度，不用变淡、也不用斜杠划掉来表示状态
    subtitleOn: '<svg viewBox="0 0 24 24"><defs><mask id="sub-on-cut"><rect width="24" height="24" fill="#fff"/><g stroke="#000" stroke-width="2.4" stroke-linecap="round"><path d="M7.3 11.9h4.3"/><path d="M14.4 11.9h2.3"/><path d="M7.3 15.4h2.2"/><path d="M12.3 15.4h4.4"/></g></mask></defs><rect x="3" y="4.8" width="18" height="14.4" rx="3.3" fill="currentColor" stroke="currentColor" stroke-width="1.8" mask="url(#sub-on-cut)"/></svg>',
    // 加载本地字幕：同一个画面框在右上角开口，接一个加号 —— 「给这部片子加一条字幕」，
    // 不再用文件夹 + 向下箭头（那个语义是「下载」）
    localSub: '<svg viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5.4H6.4A2.8 2.8 0 0 0 3.6 8.2v7a2.8 2.8 0 0 0 2.8 2.8h11.2a2.8 2.8 0 0 0 2.8-2.8v-3.6"/><path d="M18.4 2.6v5.4"/><path d="M15.7 5.3h5.4"/><path d="M7.6 12.3h5" stroke-width="2.1"/><path d="M7.6 15.3h2.6" stroke-width="2.1"/><path d="M12.6 15.3h3.8" stroke-width="2.1"/></g></svg>',
    // 空状态：叠层字幕气泡 + 放大镜（镜内减号表示未找到），中间用遮罩留出干净间距
    subtitleEmpty: '<svg viewBox="0 0 64 64"><defs><mask id="sub-empty-cut"><rect width="64" height="64" fill="#fff"/><circle cx="45.2" cy="44.4" r="13.4" fill="#000"/><path d="M53 52.2 59.4 58.6" stroke="#000" stroke-width="7" stroke-linecap="round"/></mask></defs><g mask="url(#sub-empty-cut)" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><rect x="15.5" y="8.5" width="35" height="25" rx="7" stroke-width="1.7" opacity=".28"/><path d="M7.5 21.2A8 8 0 0 1 15.5 13.2h25.8a8 8 0 0 1 8 8v7.2a8 8 0 0 1-8 8H20.4v5.5a1.5 1.5 0 0 1-2.5 1.1l-6.5-6.2a8 8 0 0 1-3.9-6.9z" stroke-width="2.2"/><path d="M15.2 21.4h10.2" stroke-width="2.6"/><path d="M29.3 21.4h6.3" stroke-width="2.6" opacity=".55"/><path d="M15.2 28.3h4.9" stroke-width="2.6" opacity=".55"/><path d="M24 28.3h7.6" stroke-width="2.6"/></g><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><circle cx="45.2" cy="44.4" r="8.4" stroke-width="2.4"/><path d="M51.4 50.6 57.4 56.6" stroke-width="2.8"/><path d="M41.6 44.4h7.2" stroke-width="2.2"/></g></svg>',
    full: '<svg viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 9V6A1.5 1.5 0 0 1 6 4.5h3"/><path d="M15 4.5h3A1.5 1.5 0 0 1 19.5 6v3"/><path d="M19.5 15v3a1.5 1.5 0 0 1-1.5 1.5h-3"/><path d="M9 19.5H6A1.5 1.5 0 0 1 4.5 18v-3"/></g></svg>',
    exitFull: '<svg viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 4.5v3A1.5 1.5 0 0 1 7.5 9h-3"/><path d="M15 4.5v3A1.5 1.5 0 0 0 16.5 9h3"/><path d="M19.5 15h-3a1.5 1.5 0 0 0-1.5 1.5v3"/><path d="M4.5 15h3A1.5 1.5 0 0 1 9 16.5v3"/></g></svg>',
    speed: '<svg viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3.34 19a10 10 0 1 1 17.32 0"/><path d="m12 14 4-4"/><circle cx="12" cy="14" r="1.1" fill="currentColor" stroke="none"/></g></svg>',
    settings: '<svg viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/></g></svg>',
    tick: '<svg viewBox="0 0 24 24"><path d="M5.2 12.6l4.3 4.2L18.9 7.3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    music: '<svg viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9.5 17V6.2l9-1.8v10.4"/><circle cx="7.2" cy="17" r="2.3"/><circle cx="16.2" cy="15.2" r="2.3"/></g></svg>',
    // 与主窗口统一标题栏同一套窗口图标（12×12 视框、线宽 1.25/1、圆角端点）
    winMin: '<svg viewBox="0 0 12 12"><line x1="2" y1="6" x2="10" y2="6" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linecap="round"/></svg>',
    winMax: '<svg viewBox="0 0 12 12"><rect x="2" y="2" width="8" height="8" rx="1.6" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    winRestore: '<svg viewBox="0 0 12 12"><rect x="1.75" y="4.25" width="6" height="6" rx="1.35" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round"/><path d="M4.25 4.25V3.1A1.35 1.35 0 0 1 5.6 1.75H8.9A1.35 1.35 0 0 1 10.25 3.1V6.4A1.35 1.35 0 0 1 8.9 7.75H8.25" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    winClose: '<svg viewBox="0 0 12 12"><line x1="1.5" y1="1.5" x2="10.5" y2="10.5" fill="none" stroke="currentColor" stroke-width="1" stroke-linecap="round" stroke-linejoin="round"/><line x1="10.5" y1="1.5" x2="1.5" y2="10.5" fill="none" stroke="currentColor" stroke-width="1" stroke-linecap="round" stroke-linejoin="round"/></svg>'
  }

  const SPEEDS = [0.5, 1, 1.25, 1.5, 2, 3, 4]
  /** 帧流模式起播前要攒够的帧数（加载进度按这个目标算实际加载到哪） */
  const FRAME_PREBUFFER = 12
  const speedLabel = (s) => `${s.toFixed(2).replace(/0$/, '')}x`
  const POPUP_GLASS_KEY = 'lerxu.player.popup-glass'
  const COLOR_ENHANCE_KEY = 'lerxu.player.color-enhance'
  function loadPopupGlass () {
    try {
      const saved = localStorage.getItem(POPUP_GLASS_KEY)
      return saved === null ? true : saved !== '0'
    } catch (_) {
      return true
    }
  }
  /** 色彩增强默认关闭，开启后记住偏好（跨文件/跨播放器窗口生效）。 */
  function loadColorEnhance () {
    try {
      return localStorage.getItem(COLOR_ENHANCE_KEY) === '1'
    } catch (_) {
      return false
    }
  }
  function saveColorEnhance () {
    try {
      localStorage.setItem(COLOR_ENHANCE_KEY, state.colorEnhance ? '1' : '0')
    } catch (_) {}
  }
  function savePopupGlass () {
    try {
      localStorage.setItem(POPUP_GLASS_KEY, state.glassPopups ? '1' : '0')
    } catch (_) {}
  }
  function applyPopupGlass () {
    document.body.classList.toggle('glass-popups', !!state.glassPopups)
  }
  /**
   * 把色彩增强开关同步到当前画面输出。
   * 引擎出帧：WebGL 片元着色器里做色彩增强；MSE/直链兜底：用等价的 CSS 滤镜。
   */
  function applyColorEnhance () {
    const on = !!state.colorEnhance
    if (frames && frames.renderer && typeof frames.renderer.setEnhance === 'function') {
      frames.renderer.setEnhance(on)
    }
    // 引擎出帧路径下 <video> 被画布遮住，不再给它叠滤镜（避免无谓的合成开销）
    const usingFrames = !!(state.ctx && state.ctx.frames && frames && frames.hasVideo)
    if (media) {
      media.style.filter = (!usingFrames && on) ? 'saturate(1.26) contrast(1.08)' : ''
    }
  }
  const state = {
    /** 当前播放的文件上下文 */
    ctx: null,
    speed: 1,
    volume: 1,
    muted: false,
    /** 拖动进度条时的预览时间（秒），null = 没在拖 */
    scrubbing: null,
    /** 已加载的字幕轨（本地 + 已选过的在线字幕）：`{ id, name, lang, source, cues }` */
    subtitleTracks: [],
    /** 当前显示的字幕轨 id，空字符串 = 关闭字幕 */
    activeSubtitleId: '',
    /** 最近选中的字幕轨 id：关闭字幕后仍保留，顶部名称与再次开启时使用 */
    subtitleLastId: '',
    /** 在线字幕搜索结果：`{ status, results, message, sessionId, loadingId }` */
    onlineSubtitles: { status: 'idle', results: [], message: '', sessionId: '', loadingId: '' },
    /** 当前视频的弹幕（`{ resX, resY, events }`），没有为 null */
    danmaku: null,
    /** 弹幕层开关（每个文件默认开启，可在设置弹窗里关掉） */
    danmakuEnabled: true,
    /** 播放时是否自动隐藏控制栏（设置弹窗可关掉，关掉后始终显示） */
    autoHideControls: true,
    /** 播放器弹窗与菜单是否使用磨砂玻璃质感（默认开启，设置弹窗可关掉） */
    glassPopups: loadPopupGlass(),
    /** 色彩增强：开启后由 WebGL 着色器提升色彩鲜艳度与画面质感（默认关闭，偏好持久化） */
    colorEnhance: loadColorEnhance(),
    hideTimer: null,
    toastTimer: null,
    /** 宿主推来的最新状态（缓冲比例 / 健康度 / 预警）—— 播放器只显示，不推导 */
    dataState: null,
    /** 控制栏当前是否隐身（决定要不要让 macOS 把原生红绿灯也收起来） */
    controlsHidden: false,
    /** 上次上报播放进度的时刻（秒） */
    lastReportAt: 0,
    /** 播放键当前画的是哪个图标（`ICONS.play` / `ICONS.pause`）—— 见 [syncPlayIcon]。 */
    lastPlayIcon: '',
    /**
     * 上一次播放/暂停切换的 `event.timeStamp`（见播放键的 click）。
     * 初值取一个足够小的负数：页面刚加载时 `timeStamp` 本身就只有几十毫秒，
     * 若初值为 0，那第一次点击会被"同一次点击"的保护误吞。
     */
    lastToggleAt: -1e9,
    /**
     * 这个文件的媒体时间轴**从哪一刻开始**（秒）。
     *
     * 真实文件不一定从 0 开始（实测 HLS 分片从 10 秒起），而界面上的进度条
     * 必须是 0..时长 —— 所以要把"文件起点"记住，seek 时加上它换成绝对时间
     * 交给引擎，显示时再减掉。
     */
    fileOrigin: null
  }

  // ── 加载文字（纯文字，不加背景/边框/进度条） ────────────────────

  function showLoading (text) {
    loading.textContent = text
    loading.classList.remove('is-hidden')
  }

  function hideLoading () {
    loading.classList.add('is-hidden')
  }

  // ── 工具 ────────────────────────────────────────────────────────

  function fmt (sec) {
    if (!Number.isFinite(sec) || sec < 0) {
      sec = 0
    }
    const total = Math.floor(sec)
    const h = Math.floor(total / 3600)
    const m = Math.floor((total % 3600) / 60)
    const s = total % 60
    const pad = (n) => String(n).padStart(2, '0')
    return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`
  }

  /** 一闪而过的读数（音量/倍速/快进几秒）停留时长。 */
  const TOAST_SHORT_MS = 620
  /** 需要看清的说明（只有画面、格式限制…）停留时长：够读完，但**绝不常驻**。 */
  const TOAST_NOTICE_MS = 6000

  /**
   * 播放键"同一次物理点击只切换一次"的窗口（毫秒）。
   *
   * 为什么需要它（2026-10-06 用户点名"点暂停**有时候**没反应、有时候点了自己又开始放"）：
   * 播放/暂停是**切换**语义 —— 同一次点击如果把 click 派发了两遍，就会切两次、
   * 视觉上回到原状（读起来就是"点了没反应"）；反过来双指/双击误触又会变成
   * "暂停后马上自己开始"。220ms 比人手最快的两次**独立**点击还短，不会挡住故意连点。
   */
  const TOGGLE_LOCK_MS = 220

  /**
   * 屏幕中间的提示。
   *
   * `holdMs` 是停留时长——**没有"永久"这一档**（早先有个 `sticky` 参数，结果一条
   * 说明会一直挂在画面中间，用户点名"不该一直显示"）。需要用户看清的说明就传
   * [TOAST_NOTICE_MS]，其余用默认值。
   */
  /** 显示 toast 并重排自动收起定时器（文字与图标两种内容共用）。 */
  function revealToast (holdMs) {
    toast.classList.add('is-visible')
    if (state.toastTimer) {
      clearTimeout(state.toastTimer)
      state.toastTimer = null
    }
    state.toastTimer = setTimeout(() => toast.classList.remove('is-visible'), holdMs)
  }

  function showToast (text, holdMs = TOAST_SHORT_MS) {
    if (!text) {
      return
    }
    toast.classList.remove('is-icon')
    toast.textContent = text
    revealToast(holdMs)
  }

  /**
   * 播放/暂停的中央提示：只画图标（`ICONS.play` / `ICONS.pause`），
   * 不带文字、不带背景（样式见 player.html 的 `#toast.is-icon`）。
   */
  function showPlayPauseToast (iconHtml, holdMs = TOAST_SHORT_MS) {
    if (!iconHtml) {
      return
    }
    toast.classList.add('is-icon')
    toast.innerHTML = iconHtml
    revealToast(holdMs)
  }

  /**
   * 引擎 `note` 里"用户真的需要知道"的那一句，**其余一律不显示**。
   *
   * 引擎的 `note` 是**给诊断看的散文**（典型形态：`画面由引擎解码（NV12 帧流）；…`），
   * 里面既有我们内部的措辞（"引擎解码"/"NV12 帧流"），也有"文件本来就没有音轨"这种
   * 完全正常的情况 —— 原样显示出来就是"画面中间一直挂着一句内部提示"（用户点名）。
   *
   * 只保留一种情形：**文件有音频、但引擎解不了** ⇒ 用户确实需要知道"为什么没声音"。
   * 纯静音视频（没有音频轨）不提示——画面本身已经说明了一切。
   */
  function audioNoteText (note) {
    const s = `${note || ''}`
    if (!s) {
      return ''
    }
    if (s.includes('没有音频轨道')) {
      return ''
    }
    if (s.includes('还不能自研解码')) {
      return '这条视频只有画面：音频编码引擎还不支持'
    }
    return ''
  }

  function hideToast () {
    if (state.toastTimer) {
      clearTimeout(state.toastTimer)
      state.toastTimer = null
    }
    toast.classList.remove('is-visible')
  }

  // ── 控制栏自动隐藏 ──────────────────────────────────────────────

  /**
   * 统一开关"控制栏隐身"。
   *
   * macOS 的红绿灯是**原生控件**，网页里的 CSS 碰不到它 —— 必须让主进程调
   * `setWindowButtonVisibility()` 才能让它跟着一起隐掉。所以除了切 class，
   * 还要通知宿主；只在**状态真的变化**时发（鼠标一动就发会太频）。
   */
  function applyControlsHidden (hidden) {
    if (state.controlsHidden === hidden) {
      return
    }
    state.controlsHidden = hidden
    document.body.classList.toggle('controls-hidden', hidden)
    try {
      ipcRenderer.send('player:window-control', hidden ? 'traffic-lights-hide' : 'traffic-lights-show')
    } catch (_) {}
  }

  function wakeControls () {
    applyControlsHidden(false)
    if (state.hideTimer) {
      clearTimeout(state.hideTimer)
      state.hideTimer = null
    }
    // 暂停时不隐藏（用户正在找按钮）；播放中 2.5 秒无操作才收
    if (!state.autoHideControls || T.paused || state.scrubbing !== null || !state.ctx) {
      return
    }
    state.hideTimer = setTimeout(async () => {
      state.hideTimer = null
      if (document.querySelector('.hover-pop-wrap:hover') || document.querySelector('.menu.is-open') || barHover) {
        wakeControls()
        return
      }
      // 鼠标还停在控制栏/标题栏里（不一定悬停在某个按钮上）就不收，重新开始计时
      const overChrome = await pointerOverChrome()
      // await 期间鼠标又动过、已经重新起了计时器：交给新的那次判断，别在这里把它收掉
      if (state.hideTimer !== null) return
      if (overChrome) {
        wakeControls()
        return
      }
      if (!T.paused && state.scrubbing === null) {
        applyControlsHidden(true)
      }
    }, 2500)
  }

  /** 点 (x, y) 是否落在某个可见控件的矩形里（已滑出画面、处于收起态的不算） */
  function pointInChrome (x, y, el) {
    if (!el || x < 0 || y < 0) return false
    const r = el.getBoundingClientRect()
    if (r.width <= 0 || r.height <= 0) return false
    if (r.bottom <= 0 || r.top >= window.innerHeight) return false
    return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom
  }

  /**
   * 鼠标是不是停在底部控制栏或顶部标题栏这片"控制区"里 —— 落在这一整块内的任意位置
   * 都算（空白处、按钮上、标题栏上），不是只有悬停到某个具体按钮才算。
   *
   * 标题栏整条是窗口拖拽区（-webkit-app-region: drag）：Electron 在 Windows 上不把
   * 拖拽区里的鼠标事件派发给页面，页面记录的指针位置会停在刚进标题栏之前。所以页面
   * 坐标判断没命中时，再向主进程要一次真实光标位置（窗口内容区坐标）兜底。
   */
  async function pointerOverChrome () {
    if (pointInChrome(lastPointerX, lastPointerY, controls) || pointInChrome(lastPointerX, lastPointerY, $('titlebar'))) {
      return true
    }
    try {
      const pt = await ipcRenderer.invoke('native:cursor-point')
      if (!pt || !pt.inside) return false
      return pointInChrome(pt.x, pt.y, controls) || pointInChrome(pt.x, pt.y, $('titlebar'))
    } catch (_) {
      return false
    }
  }

  // ── 进度与音量 ──────────────────────────────────────────────────

  /**
   * 播放键的图标：**只在真的变化时才写 DOM**。
   *
   * 为什么不能放在 `render()` 里每次重写（2026-10-06 用户点名"点暂停有时候没反应"）：
   * 引擎出帧那条路上 `render()` **每一帧**都会被调用（30fps），而 `innerHTML = …`
   * 会把按钮里的 `<svg>` 整个换成新节点 —— 鼠标按下到松开之间只要跨过一次替换，
   * 这一次点击就有概率落空（按下的那个 `<svg>` 已经不在 DOM 里了）。
   * 图标本来就只在"播放 ↔ 暂停"时变，没必要每 33ms 重建一次。
   */
  function syncPlayIcon () {
    const want = (T.paused || !state.ctx) ? ICONS.play : ICONS.pause
    if (want === state.lastPlayIcon) {
      return
    }
    state.lastPlayIcon = want
    $('playBtn').innerHTML = want
  }

  let lastProgressRenderAt = 0
  let lastTimeText = ''
  let barPlayedPct = 0
  let barBufferedPct = 0
  let barHover = false
  let barHoverPct = 0
  // 页面最近一次看到的指针位置（进入标题栏拖拽区后收不到事件，停在进入前的位置）
  let lastPointerX = -1
  let lastPointerY = -1
  let lastBarKey = ''
  /** 上次画到字幕层上的文字，避免每帧重建 DOM */
  let lastSubtitleText = null

  function render () {
    const dur = T.duration
    const cur = state.scrubbing !== null ? state.scrubbing : T.currentTime
    barPlayedPct = dur > 0 ? Math.min(100, Math.max(0, (cur / dur) * 100)) : 0

    // 已缓冲到哪：浏览器视角（它实际读到的）与数据侧视角（宿主告诉我们的
    // "已有数据的比例"）取较大者 —— 对正在下载的文件，后者更准，
    // 因为浏览器还没读到的部分不代表没有数据。
    // 引擎出帧模式没有 `<video>` 可问，缓冲条由宿主的状态兜着（见 applyState）。
    let bufferedEnd = 0
    if (!frames.active) {
      try {
        for (let i = 0; i < media.buffered.length; i++) {
          bufferedEnd = Math.max(bufferedEnd, media.buffered.end(i))
        }
      } catch (_) {}
    } else {
      bufferedEnd = T.currentTime
    }
    if (state.dataState && Number.isFinite(state.dataState.bufferedEnd)) {
      bufferedEnd = Math.max(bufferedEnd, state.dataState.bufferedEnd)
    }
    barBufferedPct = dur > 0 ? Math.min(100, Math.max(0, (bufferedEnd / dur) * 100)) : 0
    const barKey = `${barPlayedPct.toFixed(3)}|${barBufferedPct.toFixed(3)}`
    if (barKey !== lastBarKey) {
      lastBarKey = barKey
      drawProgressBar()
    }

    // 当前 / 总时长：放在播放按钮右侧，保持“当前 / 总时长”单行格式，字号略放大
    const timeText = `${fmt(cur)} / ${dur > 0 ? fmt(dur) : '--:--'}`
    if (timeText !== lastTimeText) {
      lastTimeText = timeText
      $('timeText').textContent = timeText
    }

    syncPlayIcon()
    renderSubtitleOverlay(cur)
  }

  /**
   * 进度条：完全用 canvas 自绘。
   * 轨道 / 缓冲段 / 已播段 / 圆球手柄都由这里画，不依赖浏览器原生控件。
   * 配色取应用暗色主题的进度槽、缓冲与主蓝色；悬停或拖动时轨道变粗、圆球平滑放大并带蓝色光晕。
   */
  const BAR_THUMB_IDLE = 12
  const BAR_THUMB_ACTIVE = 16
  const BAR_TRACK_IDLE = 6
  const BAR_TRACK_ACTIVE = 8
  let barThumbD = BAR_THUMB_IDLE
  let barTrackCur = BAR_TRACK_IDLE
  let barActiveTarget = false
  let barAnimRaf = 0
  let barAnimLast = 0

  function stepBarAnim (now) {
    const dt = Math.min(64, Math.max(0, now - barAnimLast))
    barAnimLast = now
    const k = 1 - Math.exp(-dt / 45)
    const td = barActiveTarget ? BAR_THUMB_ACTIVE : BAR_THUMB_IDLE
    const th = barActiveTarget ? BAR_TRACK_ACTIVE : BAR_TRACK_IDLE
    barThumbD += (td - barThumbD) * k
    barTrackCur += (th - barTrackCur) * k
    if (Math.abs(td - barThumbD) < 0.04 && Math.abs(th - barTrackCur) < 0.04) {
      barThumbD = td
      barTrackCur = th
      barAnimRaf = 0
    } else {
      barAnimRaf = requestAnimationFrame(stepBarAnim)
    }
    drawProgressBar()
  }

  function drawProgressBar () {
    const track = $('barTrack')
    const canvas = $('barCanvas')
    if (!track || !canvas) return
    const w = track.clientWidth
    const h = track.clientHeight
    if (!(w > 0) || !(h > 0)) return
    const dpr = window.devicePixelRatio || 1
    const bw = Math.max(1, Math.round(w * dpr))
    const bh = Math.max(1, Math.round(h * dpr))
    if (canvas.width !== bw || canvas.height !== bh) {
      canvas.width = bw
      canvas.height = bh
    }
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, w, h)
    const round = (x, y, cw, ch, r) => {
      const rad = Math.max(0, Math.min(r, cw / 2, ch / 2))
      ctx.beginPath()
      ctx.moveTo(x + rad, y)
      ctx.arcTo(x + cw, y, x + cw, y + ch, rad)
      ctx.arcTo(x + cw, y + ch, x, y + ch, rad)
      ctx.arcTo(x, y + ch, x, y, rad)
      ctx.arcTo(x, y, x + cw, y, rad)
      ctx.closePath()
    }
    const active = barHover || state.scrubbing !== null
    if (active !== barActiveTarget) {
      barActiveTarget = active
      if (!barAnimRaf) {
        barAnimLast = performance.now()
        barAnimRaf = requestAnimationFrame(stepBarAnim)
      }
    }
    const trackH = barTrackCur
    const radius = trackH / 2
    const ty = (h - trackH) / 2

    // 轨道（应用暗色主题的进度槽色，无描边）
    round(0, ty, w, trackH, radius)
    ctx.fillStyle = '#363b44'
    ctx.fill()

    // 缓冲与已播：裁剪在胶囊轨道内
    ctx.save()
    round(0, ty, w, trackH, radius)
    ctx.clip()
    const bufX = (Math.max(0, Math.min(100, barBufferedPct)) / 100) * w
    if (bufX > 0) {
      ctx.fillStyle = '#46505d'
      ctx.fillRect(0, ty, bufX, trackH)
    }
    const playX = (Math.max(0, Math.min(100, barPlayedPct)) / 100) * w
    if (playX > 0) {
      const g = ctx.createLinearGradient(0, 0, w, 0)
      g.addColorStop(0, '#2f7fe0')
      g.addColorStop(1, '#4a9eff')
      ctx.fillStyle = g
      ctx.fillRect(0, ty, Math.max(playX, trackH), trackH)
      ctx.fillStyle = 'rgba(255, 255, 255, 0.16)'
      ctx.fillRect(0, ty, playX, 1)
    }
    ctx.restore()

    // 自绘圆球手柄：白色圆点；悬停/拖动时平滑放大，不加外发光
    const thumbD = barThumbD
    const thumbR = thumbD / 2
    const cx = Math.max(thumbR + 1, Math.min(w - thumbR - 1, playX))
    const cy = h / 2
    ctx.save()
    ctx.beginPath()
    ctx.arc(cx, cy, thumbR, 0, Math.PI * 2)
    ctx.fillStyle = '#ffffff'
    ctx.fill()
    ctx.restore()

    // 悬停预览位置：仅在悬停（未按下拖动）且离圆球有一段距离时画竖向细胶囊；
    // 拖动时只保留圆球，松手瞬间标记与圆球重合也不画，避免圆球视觉上跳高
    if (active && state.scrubbing === null && T.duration > 0) {
      const hx = Math.max(2, Math.min(w - 2, (Math.max(0, Math.min(100, barHoverPct)) / 100) * w))
      if (Math.abs(hx - cx) > thumbR + 2) {
        const hw = 2
        const hh = 20
        ctx.save()
        round(hx - hw / 2, cy - hh / 2, hw, hh, hw / 2)
        ctx.fillStyle = 'rgba(255, 255, 255, 0.9)'
        ctx.fill()
        ctx.restore()
      }
    }
  }

  let barTipRatio = 0

  // ── 进度条悬停缩略图 ────────────────────────────────────────────
  //
  // 悬停时用常驻的单帧预览流出关键帧缩略图（第二个 Worker 实例，不影响正在播放的主帧流）：
  // `zuvrust stream --video=frames --seek=<时间>` 出的第一条关键帧就是缩略图，
  // 不需要追到目标时间（追几秒的 GOP 要 1~3 秒，交互等不起）。
  // Worker 内直接把 NV12 转成小尺寸 RGBA 回传，主线程只做 putImageData。
  // 悬停移动按 2 秒区间去重并缓存，BT 未下载区域由 Worker 超时收掉，不阻塞播放。
  const BAR_PREVIEW_BUCKET_SEC = 2
  const BAR_PREVIEW_SETTLE_MS = 25
  const BAR_PREVIEW_CACHE_MAX = 80
  const barPreview = {
    worker: null,
    token: 0,
    timer: 0,
    pendingBucket: null,
    pendingTarget: 0,
    wantBucket: null,
    wantTarget: 0,
    inFlightBucket: null,
    shownBucket: null,
    cache: new Map(),
    failedAt: new Map(),
    warmTimer: 0,
    warmed: false,
    lastWakeAt: 0,
    prefetchSeq: 0,
    prefetchQueue: [],
    prefetchMap: new Map(),
    prefetchActiveId: 0,
    prefetchTimer: 0
  }

  function previewSpec () {
    const ctx = state.ctx
    const d = ctx && ctx.direct
    if (!ctx || ctx.kind !== 'video' || !ctx.frames || !d || !d.bin) return null
    const src = Array.isArray(d.args) ? d.args : []
    if (!src.includes('--video=frames')) return null
    const args = []
    for (const a of src) {
      if (a === '--audio=pcm' || a === '--json') continue
      if (a.startsWith('--fragment-ms=') || a.startsWith('--seek=') || a.startsWith('--wait-timeout=')) continue
      args.push(a)
    }
    args.push('--wait-timeout=2000', '--json')
    return { bin: d.bin, args, env: Object.assign({}, d.env || {}) }
  }

  function positionBarTip (ratio) {
    const tip = $('barTip')
    const track = $('barTrack')
    if (!tip || !track) return
    const w = track.clientWidth
    if (!(w > 0)) return
    const r = Math.max(0, Math.min(1, ratio))
    const tw = tip.offsetWidth || 42
    const cx = w <= tw + 4
      ? w / 2
      : Math.max(tw / 2 + 2, Math.min(w - tw / 2 - 2, r * w))
    tip.style.left = `${cx}px`
  }

  function clearBarTipThumb () {
    const tip = $('barTip')
    if (tip) tip.classList.remove('has-thumb')
    barPreview.shownBucket = null
  }

  function showBarTipThumb (entry, bucket) {
    const tip = $('barTip')
    const host = $('barTipThumb')
    const canvas = $('barTipCanvas')
    if (!tip || !host || !canvas) return
    host.style.width = `${entry.width}px`
    host.style.height = `${entry.height}px`
    if (canvas.width !== entry.width || canvas.height !== entry.height) {
      canvas.width = entry.width
      canvas.height = entry.height
    }
    const c2d = canvas.getContext('2d')
    if (c2d) c2d.putImageData(entry.imageData, 0, 0)
    tip.classList.add('has-thumb')
    barPreview.shownBucket = bucket
    positionBarTip(barTipRatio)
  }

  function rememberBarPreview (bucket, entry) {
    barPreview.cache.set(bucket, entry)
    if (barPreview.cache.size > BAR_PREVIEW_CACHE_MAX) {
      const oldest = barPreview.cache.keys().next().value
      barPreview.cache.delete(oldest)
    }
    barPreview.failedAt.delete(bucket)
  }

  function clearBarPrefetch () {
    if (barPreview.prefetchTimer) {
      clearTimeout(barPreview.prefetchTimer)
      barPreview.prefetchTimer = 0
    }
    barPreview.prefetchQueue.length = 0
    barPreview.prefetchMap.clear()
    barPreview.prefetchActiveId = 0
  }

  function cancelBarPreviewRequest () {
    if (barPreview.timer) {
      clearTimeout(barPreview.timer)
      barPreview.timer = 0
    }
    clearBarPrefetch()
    barPreview.pendingBucket = null
    barPreview.pendingTarget = 0
    barPreview.inFlightBucket = null
    barPreview.token += 1
    if (barPreview.worker) {
      try { barPreview.worker.postMessage({ type: 'cancel' }) } catch (_) {}
    }
  }

  function resetBarPreview () {
    if (barPreview.warmTimer) {
      clearTimeout(barPreview.warmTimer)
      barPreview.warmTimer = 0
    }
    barPreview.warmed = false
    cancelBarPreviewRequest()
    barPreview.wantBucket = null
    barPreview.wantTarget = 0
    barPreview.cache.clear()
    barPreview.failedAt.clear()
    barPreview.lastWakeAt = 0
    barPreview.prefetchSeq = 0
    if (barPreview.worker) {
      try { barPreview.worker.postMessage({ type: 'close' }) } catch (_) {}
      barPreview.worker = null
    }
    clearBarTipThumb()
    const tip = $('barTip')
    if (tip) tip.classList.remove('is-visible')
  }

  function handleBarPreviewFrame (m) {
    const bucket = barPreview.inFlightBucket
    if (bucket === null) return
    const w = Number(m.width) || 0
    const h = Number(m.height) || 0
    if (!(w > 0) || !(h > 0) || !m.data || m.data.byteLength < w * h * 4) {
      barPreview.failedAt.set(bucket, performance.now())
      barPreview.inFlightBucket = null
      if (barPreview.wantBucket === bucket) clearBarTipThumb()
      return
    }
    try {
      const imageData = new ImageData(new Uint8ClampedArray(m.data), w, h)
      const entry = { imageData, width: w, height: h }
      rememberBarPreview(bucket, entry)
      barPreview.inFlightBucket = null
      if (barPreview.wantBucket === bucket) {
        if (barPreview.timer) {
          clearTimeout(barPreview.timer)
          barPreview.timer = 0
        }
        barPreview.pendingBucket = null
        barPreview.pendingTarget = 0
        showBarTipThumb(entry, bucket)
      } else if (barPreview.wantBucket === null) {
        clearBarTipThumb()
      }
      scheduleBarPrefetchAround(bucket)
    } catch (e) {
      console.warn('[Lerxu] 生成进度条缩略图失败:', e && e.message ? e.message : e)
      barPreview.inFlightBucket = null
      barPreview.failedAt.set(bucket, performance.now())
      if (barPreview.wantBucket === bucket) clearBarTipThumb()
    }
  }

  function advanceBarPrefetch () {
    if (!barHover || state.scrubbing !== null || !barPreview.prefetchQueue.length) return
    if (barPreview.prefetchTimer) return
    barPreview.prefetchTimer = setTimeout(() => {
      barPreview.prefetchTimer = 0
      runNextBarPrefetch()
    }, 30)
  }

  function runNextBarPrefetch () {
    if (!barHover || state.scrubbing !== null) {
      clearBarPrefetch()
      return
    }
    if (barPreview.inFlightBucket !== null || barPreview.prefetchActiveId) return
    if (barPreview.wantBucket === null) return
    let bucket = null
    while (barPreview.prefetchQueue.length) {
      const b = barPreview.prefetchQueue.shift()
      if (b < 0 || barPreview.cache.has(b)) continue
      const failedAt = barPreview.failedAt.get(b) || 0
      if (failedAt && performance.now() - failedAt < 6000) continue
      bucket = b
      break
    }
    if (bucket === null) return
    const spec = previewSpec()
    if (!spec) {
      clearBarPrefetch()
      return
    }
    const maxSec = T.duration > 0 ? T.duration : 0
    const sec = Math.max(0, Math.min(maxSec, (bucket + 0.5) * BAR_PREVIEW_BUCKET_SEC))
    const id = -1000 - (++barPreview.prefetchSeq)
    barPreview.prefetchMap.set(id, bucket)
    barPreview.prefetchActiveId = id
    try {
      ensureBarPreviewWorker().postMessage({
        type: 'preview',
        id,
        spec,
        seek: Math.max(0, sec + (Number(state.fileOrigin) || 0))
      })
    } catch (_) {
      barPreview.prefetchMap.delete(id)
      barPreview.prefetchActiveId = 0
    }
  }

  /** 当前缩略图出图后，在后台依次预取左右相邻区间，指针小幅移动时可直接命中缓存。 */
  function scheduleBarPrefetchAround (bucket) {
    if (!barHover || state.scrubbing !== null) return
    const maxBucket = T.duration > 0 ? Math.floor(T.duration / BAR_PREVIEW_BUCKET_SEC) : bucket
    const q = barPreview.prefetchQueue
    for (const delta of [1, -1, 2, -2]) {
      const b = bucket + delta
      if (b < 0 || b > maxBucket || b === bucket) continue
      if (barPreview.cache.has(b) || q.includes(b)) continue
      const failedAt = barPreview.failedAt.get(b) || 0
      if (failedAt && performance.now() - failedAt < 6000) continue
      q.push(b)
    }
    if (!q.length || barPreview.prefetchTimer || barPreview.prefetchActiveId) return
    advanceBarPrefetch()
  }

  function handleBarPrefetchMessage (m) {
    if (m.type === 'thumb') {
      const w = Number(m.width) || 0
      const h = Number(m.height) || 0
      const bucket = barPreview.prefetchMap.get(m.id)
      barPreview.prefetchMap.delete(m.id)
      if (barPreview.prefetchActiveId === m.id) barPreview.prefetchActiveId = 0
      if (bucket !== undefined && w > 0 && h > 0 && m.data && m.data.byteLength >= w * h * 4) {
        try {
          const entry = {
            imageData: new ImageData(new Uint8ClampedArray(m.data), w, h),
            width: w,
            height: h
          }
          if (!barPreview.cache.has(bucket)) rememberBarPreview(bucket, entry)
          if (barHover && state.scrubbing === null && barPreview.wantBucket === bucket &&
            barPreview.inFlightBucket === null) {
            if (barPreview.timer) {
              clearTimeout(barPreview.timer)
              barPreview.timer = 0
            }
            barPreview.pendingBucket = null
            barPreview.pendingTarget = 0
            showBarTipThumb(entry, bucket)
          }
        } catch (_) {}
      } else if (bucket !== undefined) {
        barPreview.failedAt.set(bucket, performance.now())
      }
      advanceBarPrefetch()
      return
    }
    if (m.type === 'error' || m.type === 'end') {
      const bucket = barPreview.prefetchMap.get(m.id)
      barPreview.prefetchMap.delete(m.id)
      if (barPreview.prefetchActiveId === m.id) barPreview.prefetchActiveId = 0
      if (bucket !== undefined) barPreview.failedAt.set(bucket, performance.now())
      advanceBarPrefetch()
    }
  }

  function onBarPreviewMessage (ev) {
    const m = ev && ev.data ? ev.data : {}
    if (typeof m.id === 'number' && m.id <= -1000) {
      handleBarPrefetchMessage(m)
      return
    }
    if (m.type === 'thumb') {
      if (m.id !== barPreview.token) return
      handleBarPreviewFrame(m)
      return
    }
    if (m.type === 'error' || m.type === 'end') {
      if (m.id !== barPreview.token) return
      const bucket = barPreview.inFlightBucket
      barPreview.inFlightBucket = null
      if (bucket === null) return
      barPreview.failedAt.set(bucket, performance.now())
      if (barPreview.wantBucket === bucket) {
        if (barPreview.timer) {
          clearTimeout(barPreview.timer)
          barPreview.timer = 0
        }
        barPreview.pendingBucket = null
        barPreview.pendingTarget = 0
        clearBarTipThumb()
        positionBarTip(barTipRatio)
      }
    }
  }

  function ensureBarPreviewWorker () {
    if (barPreview.worker) return barPreview.worker
    barPreview.worker = new Worker('./preview-worker.js')
    barPreview.worker.onmessage = onBarPreviewMessage
    barPreview.worker.onerror = () => {
      const bucket = barPreview.inFlightBucket
      barPreview.inFlightBucket = null
      if (bucket !== null) barPreview.failedAt.set(bucket, performance.now())
      if (barPreview.wantBucket !== null) {
        clearBarTipThumb()
        positionBarTip(barTipRatio)
      }
    }
    return barPreview.worker
  }

  /** 用户主动请求会覆盖 Worker 的 activeId，本地预取队列直接丢弃，等结果回来再重新安排。 */
  function dropBarPrefetchForUserRequest () {
    if (barPreview.prefetchTimer) {
      clearTimeout(barPreview.prefetchTimer)
      barPreview.prefetchTimer = 0
    }
    barPreview.prefetchQueue.length = 0
    barPreview.prefetchMap.clear()
    barPreview.prefetchActiveId = 0
  }

  function startBarPreviewRequest (bucket, sec) {
    if (state.scrubbing !== null || !barHover) return
    const spec = previewSpec()
    if (!spec) return
    const id = ++barPreview.token
    dropBarPrefetchForUserRequest()
    barPreview.inFlightBucket = bucket
    barPreview.pendingBucket = null
    barPreview.pendingTarget = 0
    try {
      ensureBarPreviewWorker().postMessage({
        type: 'preview',
        id,
        spec,
        seek: Math.max(0, sec + (Number(state.fileOrigin) || 0))
      })
    } catch (e) {
      barPreview.inFlightBucket = null
      barPreview.failedAt.set(bucket, performance.now())
      if (barPreview.wantBucket === bucket) clearBarTipThumb()
    }
  }

  function scheduleBarPreview (timeSec) {
    if (!(T.duration > 0) || state.scrubbing !== null) return
    const sec = Math.max(0, Math.min(T.duration, timeSec))
    const bucket = Math.floor(sec / BAR_PREVIEW_BUCKET_SEC)
    barPreview.wantBucket = bucket
    barPreview.wantTarget = sec
    const cached = barPreview.cache.get(bucket)
    if (cached) {
      if (barPreview.timer) {
        clearTimeout(barPreview.timer)
        barPreview.timer = 0
      }
      barPreview.pendingBucket = null
      barPreview.pendingTarget = 0
      if (barPreview.inFlightBucket !== null) {
        // 仅取消用户自己的在飞请求；若后台预取正在跑，保留它继续填充相邻区间
        clearBarPrefetch()
        barPreview.inFlightBucket = null
        barPreview.token += 1
        if (barPreview.worker) {
          try { barPreview.worker.postMessage({ type: 'cancel' }) } catch (_) {}
        }
      }
      if (barHover && state.scrubbing === null) showBarTipThumb(cached, bucket)
      return
    }
    const failedAt = barPreview.failedAt.get(bucket) || 0
    if (failedAt && performance.now() - failedAt < 6000) {
      cancelBarPreviewRequest()
      clearBarTipThumb()
      return
    }
    if (barPreview.inFlightBucket === bucket) {
      // 同一区间的预览流已经在跑了，等它出帧即可
      return
    }
    if (barPreview.inFlightBucket === null) {
      // 首次进入/空闲时立刻拉起预览流，不再等防抖（缩略图要尽快出现）
      if (barPreview.timer) {
        clearTimeout(barPreview.timer)
        barPreview.timer = 0
      }
      barPreview.pendingBucket = null
      startBarPreviewRequest(bucket, sec)
      return
    }
    // 已有别的预览流在跑：等指针在目标区间停稳再换流，避免快速划过时频繁 seek；
    // 最终落点只多等这 25ms，比原来 45ms 更快出图。
    // 首次进入/空闲时立刻发起请求，不再等防抖（缩略图要尽快出现）。
    barPreview.pendingBucket = bucket
    barPreview.pendingTarget = sec
    if (barPreview.timer) clearTimeout(barPreview.timer)
    barPreview.timer = setTimeout(() => {
      barPreview.timer = 0
      const b = barPreview.pendingBucket
      const t = barPreview.pendingTarget
      barPreview.pendingBucket = null
      barPreview.pendingTarget = 0
      if (b === null || b !== barPreview.wantBucket) return
      if (state.scrubbing !== null || !barHover) return
      startBarPreviewRequest(b, t)
    }, BAR_PREVIEW_SETTLE_MS)
  }

  /** 首次播放稳定后预热缩略图：提前拉起常驻预览流，首次悬停不用再等子进程启动。 */
  function warmBarPreview () {
    if (barPreview.warmed || barPreview.warmTimer) return
    if (!previewSpec()) return
    barPreview.warmed = true
    barPreview.warmTimer = setTimeout(() => {
      barPreview.warmTimer = 0
      if (!barHover || barPreview.wantBucket === null) {
        startWarmBarPreview()
      }
    }, 350)
  }

  function startWarmBarPreview () {
    if (state.scrubbing !== null || barPreview.wantBucket !== null) return
    if (barPreview.inFlightBucket !== null) return
    const spec = previewSpec()
    if (!spec) return
    const sec = Math.max(0, Math.min(T.duration > 0 ? T.duration : 0, Number(T.currentTime) || 0))
    const bucket = Math.floor(sec / BAR_PREVIEW_BUCKET_SEC)
    if (barPreview.cache.has(bucket)) return
    const id = ++barPreview.token
    barPreview.inFlightBucket = bucket
    try {
      ensureBarPreviewWorker().postMessage({
        type: 'preview',
        id,
        spec,
        seek: Math.max(0, sec + (Number(state.fileOrigin) || 0))
      })
    } catch (_) {
      barPreview.inFlightBucket = null
    }
  }

  /** 空闲回收后只要鼠标在播放器里动一下，就提前把预览流拉起来，回到进度条时已热好。 */
  function kickBarPreviewWarm () {
    if (state.scrubbing !== null || barPreview.wantBucket !== null || barPreview.inFlightBucket !== null) return
    const now = performance.now()
    if (now - barPreview.lastWakeAt < 1500) return
    const spec = previewSpec()
    if (!spec) return
    barPreview.lastWakeAt = now
    const sec = Math.max(0, Math.min(T.duration > 0 ? T.duration : 0, Number(T.currentTime) || 0))
    try {
      ensureBarPreviewWorker().postMessage({
        type: 'warm',
        spec,
        seek: Math.max(0, sec + (Number(state.fileOrigin) || 0))
      })
    } catch (_) {}
  }

  function hideBarTip () {
    const tip = $('barTip')
    if (tip) tip.classList.remove('is-visible')
    cancelBarPreviewRequest()
    clearBarTipThumb()
    barPreview.wantBucket = null
  }

  /** 更新进度条上方的时间/缩略图预览：按鼠标对应的比例显示目标时间，并贴边收进轨道范围。 */
  function updateBarTip (ratio, show) {
    const tip = $('barTip')
    const text = $('barTipText')
    const track = $('barTrack')
    if (!tip || !text || !track) return
    const r = Math.max(0, Math.min(1, ratio))
    barHoverPct = r * 100
    barTipRatio = r
    if (!(T.duration > 0)) {
      tip.classList.remove('is-visible')
      cancelBarPreviewRequest()
      clearBarTipThumb()
      return
    }
    const sec = r * T.duration
    text.textContent = fmt(sec)
    positionBarTip(r)
    if (show) tip.classList.add('is-visible')
    if (show && barHover && state.scrubbing === null) {
      scheduleBarPreview(sec)
    } else if (!show) {
      hideBarTip()
    }
  }

  /**
   * 应用宿主推来的状态。
   *
   * 播放器**不做任何判断**：健康度与预警文案都是宿主算好的（判据见
   * `@shared/playback-api` 的 evaluateHealth —— 平均播放消耗 vs 当前下载速度）。
   */
  function applyState (dataState) {
    state.dataState = dataState || null
    render()
    const notice = $('notice')
    const warning = dataState && dataState.warning ? `${dataState.warning}` : ''
    if (warning) {
      notice.textContent = warning
      notice.className = `is-visible is-${dataState.health || 'slow'}`
    } else if (notice) {
      notice.className = ''
      notice.textContent = ''
    }
  }

  /** 上报播放进度（节流 1 秒）：宿主据此优先下载这一带、并算健康度。 */
  function reportProgress (force) {
    const now = Date.now()
    if (!force && now - state.lastReportAt < 1000) {
      return
    }
    state.lastReportAt = now
    // 已缓冲到哪一秒：MSE 与直接播放都从 `media.buffered` 取，
    // **比宿主按码率猜准**（尤其 fMP4 分片式产物）
    let bufferedEnd = frames.active ? T.currentTime : 0
    if (!frames.active) {
      try {
        for (let i = 0; i < media.buffered.length; i++) {
          bufferedEnd = Math.max(bufferedEnd, media.buffered.end(i))
        }
      } catch (_) {}
    }
    try {
      ipcRenderer.send(CH.PROGRESS, {
        position: T.currentTime || 0,
        duration: T.duration,
        bufferedEnd,
        paused: !!T.paused
      })
    } catch (_) {}
  }

  function renderVolume () {
    const v = state.muted ? 0 : state.volume
    const pct = Math.round(v * 100)
    $('volumeFill').style.height = `${pct}%`
    $('volumeThumb').style.bottom = `${pct}%`
    const label = $('volumeLabel')
    if (label) label.textContent = `${pct}%`
    $('muteBtn').innerHTML = (state.muted || state.volume === 0) ? ICONS.mute : ICONS.vol
    $('muteBtn').classList.toggle('is-off', state.muted || state.volume === 0)
    media.volume = state.volume
    media.muted = state.muted
    // 引擎解码（PCM）那条路上没有 `<video>` 可设：音量/静音作用在音频输出的增益上
    frames.audio?.setVolume?.(state.volume, state.muted)
  }

  /**
   * 跳到某个位置。
   *
   * 引擎那两条路（默认的引擎解码 / 诊断用的 MSE）的 seek 是同一个动作：
   * 让主进程把引擎**重启到新位置**，然后重新取一条流 —— 引擎最擅长的就是
   * "从某一点起顺序读"，两边都简单（MSE 的 seek 本来就是丢掉旧缓冲重来）。
   * 只有 `<video>` 直接播放那条路才设 `currentTime`（现在只是兜底分支）。
   */
  function seekTo (sec, opts = {}) {
    const dur = T.duration
    const want = Math.max(0, dur > 0 ? Math.min(dur, sec) : sec)
    const quiet = !!(opts && opts.quiet)
    if (frames.active) {
      // 帧流模式：让宿主把引擎重启到新位置，再重取一条流（与 MSE 同一套语义）
      const abs = want + (state.fileOrigin || 0)
      return Promise.resolve()
        .then(() => ipcRenderer.invoke(CH.SEEK, { position: abs, relative: want, duration: dur }))
        .then(() => {
          // 不把 startFrames 的整条流 Promise 挂出去：拖动预览需要在这条流
          // 启动后就能发起下一次 seek（启动新流已经会取消旧流）
          const p = startFrames(want, { quiet })
          if (p && typeof p.catch === 'function') {
            p.catch((e) => playbackFailed(`跳转失败：${e && e.message ? e.message : e}`))
          }
        })
        .catch((e) => playbackFailed(`跳转失败：${e && e.message ? e.message : e}`))
    }
    if (mse.active) {
      // 先本地记住要跳到哪：拖动时不给反馈会让人以为没生效
      mse.targetSec = want
      // 引擎要的是**绝对媒体时间**（文件不一定从 0 开始）
      const abs = want + (state.fileOrigin || 0)
      return Promise.resolve()
        .then(() => ipcRenderer.invoke(CH.SEEK, { position: abs, relative: want, duration: dur }))
        .then(() => startEngine(abs))
        .catch((e) => playbackFailed(`跳转失败：${e && e.message ? e.message : e}`))
    }
    if (!Number.isFinite(media.duration) && dur === 0) {
      return Promise.resolve()
    }
    media.currentTime = want
    return Promise.resolve()
  }

  // ── 菜单 ────────────────────────────────────────────────────────

  let menuCloseTimer = 0
  function cancelMenuClose () {
    if (menuCloseTimer) {
      clearTimeout(menuCloseTimer)
      menuCloseTimer = 0
    }
  }

  function closeMenus () {
    cancelMenuClose()
    $('speedMenu').classList.remove('is-open')
    $('subtitleMenu').classList.remove('is-open')
  }

  /** 悬停菜单关闭留一点缓冲，方便鼠标从按钮往上移进菜单时不断开。 */
  function scheduleMenuClose (menu, btn) {
    cancelMenuClose()
    menuCloseTimer = setTimeout(() => {
      menuCloseTimer = 0
      if (!menu.classList.contains('is-open')) return
      if (menu.matches(':hover') || btn.matches(':hover')) return
      menu.classList.remove('is-open')
    }, 350)
  }

  /**
   * 倍速：三条路各设一次 —— `<video>`（诊断用的 MSE 路）、帧时钟（无音频时
   * 视频跟着它走）、音频输出（有音频时音频是主时钟，视频再跟着音频）。
   */
  function applySpeed (s) {
    state.speed = s
    media.playbackRate = s
    frames.rate = s
    frames.audio?.setRate?.(s)
  }

  function renderSpeedBtn (s) {
    const label = speedLabel(s)
    $('speedBtn').innerHTML = `${ICONS.speed}<span>${label}</span>`
  }

  /**
   * 弹窗向上最多能长到哪（视口坐标，顶边）。
   * 自己画标题栏时停在窗口控制按钮下方一点（"快碰到按钮再停住"）；
   * 原生标题栏 / 全屏没有这条标题栏，离窗口上沿留 8px。
   */
  function menuTopBound () {
    const tb = $('titlebar')
    if (!tb) return 8
    const cs = getComputedStyle(tb)
    const r = tb.getBoundingClientRect()
    if (cs.display === 'none' || cs.visibility === 'hidden' || !(r.height > 0)) return 8
    let bottom = r.bottom
    if (document.body.classList.contains('own-window-controls')) {
      // 按钮 32px 高、在 40px 标题栏里垂直居中 → 按钮下沿比标题栏底边还高 4px
      const actions = $('titleActions')
      const ar = actions && actions.getBoundingClientRect()
      if (ar && ar.height > 0) bottom = ar.bottom
    }
    return bottom + 6
  }

  /** 弹窗在按钮正上方居中（按按钮中心与菜单实际宽度计算，避免贴左/贴右）。 */
  function positionMenu (menu, btn) {
    const controls = $('controls')
    const cr = controls.getBoundingClientRect()
    const br = btn.getBoundingClientRect()
    if (!(cr.width > 0) || !(br.width > 0)) return
    const mw = menu.offsetWidth || 140
    const center = br.left + br.width / 2 - cr.left
    const pad = 8
    const left = Math.max(pad, Math.min(cr.width - mw - pad, center - mw / 2))
    menu.style.left = `${left}px`
    menu.style.right = 'auto'
    // 与音量/设置弹窗统一：底边停在进度条上方 4px，不压在进度条上
    let bottomPx = 88
    const bar = $('barHit')
    if (bar) {
      const br2 = bar.getBoundingClientRect()
      if (br2.height > 0) {
        bottomPx = Math.max(0, cr.bottom - (br2.top - 4))
      }
    }
    menu.style.bottom = `${bottomPx}px`
    // 向上可扩展的范围：下沿固定，上沿一直长到窗口控制按钮下方为止（不再用固定的 440px / 55vh 封顶）
    const maxH = Math.round(cr.bottom - bottomPx - menuTopBound())
    menu.style.maxHeight = `${Math.max(120, maxH)}px`
  }

  /** 悬停弹窗（设置）以按钮中心为基准居中；靠窗口右缘时收进视口，避免被裁切。 */
  function positionHoverPop (pop, wrap) {
    if (!pop || !wrap) return
    const wr = wrap.getBoundingClientRect()
    if (!(wr.width > 0)) return
    const pw = pop.offsetWidth || 188
    const pad = 8
    const desired = wr.left + wr.width / 2 - pw / 2
    const left = Math.max(pad, Math.min(window.innerWidth - pad - pw, desired))
    pop.style.left = `${left - wr.left}px`
    pop.style.right = 'auto'
  }

  function buildSpeedMenu () {
    const menu = $('speedMenu')
    menu.innerHTML = ''
    for (const s of SPEEDS) {
      const item = document.createElement('div')
      item.className = 'menu-item' + (Math.abs(state.speed - s) < 0.001 ? ' is-active' : '')
      item.innerHTML = `<span>${speedLabel(s)}</span><span class="tick">${ICONS.tick}</span>`
      item.addEventListener('click', (e) => {
        e.stopPropagation()
        applySpeed(s)
        renderSpeedBtn(s)
        buildSpeedMenu()
        closeMenus()
      })
      menu.appendChild(item)
    }
  }

  let subtitleBtnOn = null
  function renderSubtitleButton (hasSub) {
    const btn = $('subtitleBtn')
    const on = !!hasSub
    // 状态不靠"整颗图标变淡"或"斜杠划掉"表达：始终满透明度；
    // 开启 = 实心块 + 镂空字幕条，关闭 = 线框 + 字幕条（切换开/关不再弹提示）
    if (subtitleBtnOn === on) return
    subtitleBtnOn = on
    btn.classList.remove('is-off')
    btn.innerHTML = on ? ICONS.subtitleOn : ICONS.subtitle
  }

  function hasActiveSubtitle () {
    return !!state.activeSubtitleId && state.subtitleTracks.some((t) => t.id === state.activeSubtitleId)
  }

  function currentPreviewTime () {
    return state.scrubbing !== null ? state.scrubbing : T.currentTime
  }

  function refreshActiveSubtitle () {
    renderSubtitleButton(!!state.danmaku || hasActiveSubtitle())
    lastSubtitleText = null
    renderSubtitleOverlay(currentPreviewTime())
  }

  function addSubtitleTrack (track, activate) {
    const existing = state.subtitleTracks.find((t) => t.id === track.id)
    if (existing) Object.assign(existing, track)
    else state.subtitleTracks.push(track)
    if (activate) {
      state.activeSubtitleId = track.id
      state.subtitleLastId = track.id
      refreshActiveSubtitle()
      refreshSubtitleMenu()
    }
  }

  function canToggleSubtitle () {
    return hasActiveSubtitle() || state.subtitleTracks.length > 0 || state.onlineSubtitles.results.length > 0
  }

  /** 顶部按钮 / 滑块共用：开启或关闭字幕；还没加载字幕时先选当前第一条结果。 */
  function toggleSubtitleEnabled () {
    const active = state.subtitleTracks.find((t) => t.id === state.activeSubtitleId)
    if (active) {
      state.subtitleLastId = active.id
      state.activeSubtitleId = ''
      refreshActiveSubtitle()
      refreshSubtitleMenu()
      return
    }
    const next = state.subtitleTracks.find((t) => t.id === state.subtitleLastId) ||
      state.subtitleTracks[0] ||
      null
    if (next) {
      state.activeSubtitleId = next.id
      state.subtitleLastId = next.id
      refreshActiveSubtitle()
      refreshSubtitleMenu()
      return
    }
    const first = state.onlineSubtitles.results[0]
    if (first) pickOnlineSubtitle(first)
  }

  function activateSubtitleTrack (track) {
    if (!track) return
    state.activeSubtitleId = track.id
    state.subtitleLastId = track.id
    refreshActiveSubtitle()
    refreshSubtitleMenu()
  }

  function decodeCueEntities (text) {
    return `${text || ''}`
      .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
        try { return String.fromCodePoint(parseInt(hex, 16)) } catch (_) { return '' }
      })
      .replace(/&#(\d+);/g, (_, num) => {
        try { return String.fromCodePoint(Number(num)) } catch (_) { return '' }
      })
      .replace(/&nbsp;/gi, ' ')
      .replace(/&lrm;|&rlm;/gi, '')
      .replace(/&quot;/gi, '"')
      .replace(/&#39;|&apos;/gi, "'")
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&amp;/gi, '&')
  }

  function cleanCueText (raw) {
    let s = `${raw || ''}`.replace(/\{[^}]*\}/g, '')
    s = s.replace(/<br\s*\/?>/gi, '\n')
    s = s.replace(/<[^>]*>/g, '')
    s = decodeCueEntities(s)
    return s
      .replace(/\u00a0/g, ' ')
      .split('\n')
      .map((line) => line.replace(/[ \t]+$/g, '').trim())
      .join('\n')
      .trim()
  }

  function parseVttTime (raw) {
    const m = `${raw || ''}`.trim().match(/^(?:(\d{1,3}):)?(\d{1,2}):(\d{2})[.,](\d{1,3})$/)
    if (!m) return NaN
    const h = Number(m[1] || 0)
    const min = Number(m[2] || 0)
    const sec = Number(m[3] || 0)
    return h * 3600 + min * 60 + sec + Number(`${m[4] || '0'}`.padEnd(3, '0').slice(0, 3)) / 1000
  }

  /** 解析 WebVTT（主进程已统一转成 WebVTT）为按开始时间排序的 cue 列表。 */
  function parseVttCues (text) {
    const blocks = `${text || ''}`.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split(/\n{2,}/)
    const cues = []
    const timeRe = /^\s*((?:\d{1,3}:)?\d{1,2}:\d{2}[.,]\d{1,3})\s*-->\s*((?:\d{1,3}:)?\d{1,2}:\d{2}[.,]\d{1,3})/
    for (const block of blocks) {
      if (!block || /^\s*(?:WEBVTT|NOTE|STYLE|REGION)\b/i.test(block)) continue
      const lines = block.split('\n')
      const idx = lines.findIndex((line) => line.includes('-->'))
      if (idx < 0) continue
      const m = lines[idx].match(timeRe)
      if (!m) continue
      const start = parseVttTime(m[1])
      const end = parseVttTime(m[2])
      const body = cleanCueText(lines.slice(idx + 1).join('\n'))
      if (Number.isFinite(start) && Number.isFinite(end) && end > start && body) {
        cues.push({ start, end, text: body })
      }
    }
    cues.sort((a, b) => a.start - b.start)
    return cues
  }

  /** 字幕层按当前播放时间（含拖动预览时间）实时更新；只有文字变化才改 DOM。 */
  function renderSubtitleOverlay (time) {
    const layer = $('subtitleLayer')
    if (!layer) return
    let text = ''
    if (state.activeSubtitleId) {
      const track = state.subtitleTracks.find((t) => t.id === state.activeSubtitleId)
      if (track && track.cues && track.cues.length) {
        const t = Math.max(0, Number(time) || 0)
        const active = []
        for (const cue of track.cues) {
          if (cue.start > t + 0.001) break
          if (cue.end > t) active.push(cue.text)
        }
        text = active.join('\n')
      }
    }
    if (text === lastSubtitleText) return
    lastSubtitleText = text
    if (!text) {
      layer.innerHTML = ''
      layer.classList.remove('is-visible')
      return
    }
    layer.innerHTML = ''
    const lines = text.split('\n').map((line) => line.trim()).filter(Boolean)
    for (const line of lines) {
      const el = document.createElement('div')
      el.className = 'subtitle-line'
      el.textContent = line
      layer.appendChild(el)
    }
    layer.classList.toggle('is-visible', lines.length > 0)
  }

  function refreshSubtitleMenu () {
    const menu = $('subtitleMenu')
    if (!menu || !menu.classList.contains('is-open')) return
    const list = menu.querySelector('.sub-list')
    const top = list ? list.scrollTop : 0
    buildSubtitleMenu()
    const nextList = menu.querySelector('.sub-list')
    if (nextList) nextList.scrollTop = top
    positionMenu(menu, $('subtitleBtn'))
  }

  function buildSubtitleMenu () {
    const menu = $('subtitleMenu')
    menu.innerHTML = ''

    const active = hasActiveSubtitle()
    const canToggle = canToggleSubtitle()

    const header = document.createElement('div')
    header.className = 'sub-header'

    const toggleBtn = document.createElement('button')
    toggleBtn.type = 'button'
    toggleBtn.className = 'sub-toggle-btn' + (active ? ' is-on' : '')
    toggleBtn.title = active ? '关闭字幕' : '开启字幕'
    toggleBtn.setAttribute('aria-label', toggleBtn.title)
    toggleBtn.setAttribute('aria-pressed', active ? 'true' : 'false')
    toggleBtn.disabled = !canToggle
    const toggleLabel = document.createElement('span')
    toggleLabel.className = 'sub-toggle-label'
    toggleLabel.textContent = '字幕'
    const switchEl = document.createElement('span')
    switchEl.className = 'sub-switch' + (active ? ' is-on' : '')
    switchEl.setAttribute('aria-hidden', 'true')
    const dot = document.createElement('span')
    dot.className = 'sub-switch-dot'
    switchEl.appendChild(dot)
    toggleBtn.append(toggleLabel, switchEl)
    toggleBtn.addEventListener('click', (e) => {
      e.stopPropagation()
      toggleSubtitleEnabled()
    })

    const localBtn = document.createElement('button')
    localBtn.type = 'button'
    localBtn.className = 'sub-local-btn'
    localBtn.innerHTML = ICONS.localSub
    localBtn.dataset.tooltip = '加载本地字幕'
    localBtn.setAttribute('aria-label', '加载本地字幕')
    localBtn.addEventListener('click', (e) => {
      e.stopPropagation()
      closeMenus()
      pickSubtitle()
    })

    header.append(toggleBtn, localBtn)
    menu.appendChild(header)

    const list = document.createElement('div')
    list.className = 'sub-list'
    menu.appendChild(list)

    const online = state.onlineSubtitles
    const locals = state.subtitleTracks.filter((t) => t.source === 'local')

    locals.forEach((track, index) => {
      const isActive = state.activeSubtitleId === track.id
      const item = document.createElement('div')
      item.className = 'menu-item menu-item--sub' + (isActive ? ' is-active' : '')
      const top = document.createElement('div')
      top.className = 'sub-item-top'
      const name = document.createElement('span')
      name.className = 'sub-item-name'
      name.textContent = track.name || `本地字幕 ${index + 1}`
      name.title = name.textContent
      const tick = document.createElement('span')
      tick.className = 'tick'
      tick.innerHTML = ICONS.tick
      top.append(name, tick)
      const meta = document.createElement('div')
      meta.className = 'sub-item-meta'
      const metaText = document.createElement('span')
      metaText.className = 'sub-item-meta-text'
      metaText.textContent = '本地字幕'
      meta.appendChild(metaText)
      item.append(top, meta)
      item.addEventListener('click', (e) => {
        e.stopPropagation()
        activateSubtitleTrack(track)
      })
      list.appendChild(item)
    })

    for (const result of online.results) {
      const trackId = `online:${result.id}`
      const isActive = state.activeSubtitleId === trackId
      const loading = online.loadingId === result.id
      const item = document.createElement('div')
      item.className = 'menu-item menu-item--sub' + (isActive ? ' is-active' : '') + (loading ? ' is-loading' : '')
      const top = document.createElement('div')
      top.className = 'sub-item-top'
      const name = document.createElement('span')
      name.className = 'sub-item-name'
      name.textContent = result.title || '在线字幕'
      name.title = result.title || ''
      const tick = document.createElement('span')
      tick.className = 'tick'
      tick.innerHTML = ICONS.tick
      top.append(name, tick)
      const meta = document.createElement('div')
      meta.className = 'sub-item-meta'
      if (loading) {
        meta.textContent = '正在加载字幕…'
      } else {
        const metaText = document.createElement('span')
        metaText.className = 'sub-item-meta-text'
        metaText.textContent = [result.langLabel, result.providerLabel, result.format].filter(Boolean).join(' · ')
        meta.appendChild(metaText)
        if (result.badge) {
          const badge = document.createElement('span')
          badge.className = 'sub-badge'
          badge.textContent = result.badge
          meta.appendChild(badge)
        }
      }
      item.append(top, meta)
      item.addEventListener('click', (e) => {
        e.stopPropagation()
        if (loading) return
        pickOnlineSubtitle(result)
      })
      list.appendChild(item)
    }

    const hasItems = locals.length > 0 || online.results.length > 0
    if (!hasItems) {
      if (online.status === 'searching' || online.status === 'idle') {
        const loading = document.createElement('div')
        loading.className = 'sub-empty'
        const spinner = document.createElement('span')
        spinner.className = 'sub-empty-spinner'
        spinner.setAttribute('aria-hidden', 'true')
        const text = document.createElement('span')
        text.textContent = '正在查找字幕…'
        loading.append(spinner, text)
        list.appendChild(loading)
      } else {
        const isError = online.status === 'error'
        const empty = document.createElement('div')
        empty.className = 'sub-empty' + (isError ? ' sub-empty--action' : '')
        const icon = document.createElement('span')
        icon.className = 'sub-empty-icon'
        icon.setAttribute('aria-hidden', 'true')
        icon.innerHTML = ICONS.subtitleEmpty
        const text = document.createElement('span')
        text.textContent = isError
          ? `${online.message || '字幕搜索失败'}，点击重试`
          : '未找到字幕'
        empty.append(icon, text)
        if (isError) {
          empty.setAttribute('role', 'button')
          empty.tabIndex = 0
          empty.addEventListener('click', (e) => {
            e.stopPropagation()
            startOnlineSubtitleSearch(true)
          })
        }
        list.appendChild(empty)
      }
    } else if (online.status === 'searching') {
      const status = document.createElement('div')
      status.className = 'sub-search-status'
      status.textContent = '正在查找更多字幕…'
      list.appendChild(status)
    } else if (online.status === 'error') {
      const retry = document.createElement('div')
      retry.className = 'sub-search-status sub-search-status--action'
      retry.textContent = '在线字幕搜索失败，点击重试'
      retry.addEventListener('click', (e) => {
        e.stopPropagation()
        startOnlineSubtitleSearch(true)
      })
      list.appendChild(retry)
    }
  }

  /** 设置弹窗：当前文件有弹幕时可开关弹幕；可切换"自动隐藏控制栏"与"磨砂弹窗"。 */
  function buildSettingsPop () {
    const box = $('settingsRows')
    if (!box) return
    const hasDanmaku = !!(state.danmaku && Array.isArray(state.danmaku.events) && state.danmaku.events.length > 0)
    const rows = [
      {
        label: '弹幕',
        desc: hasDanmaku ? (state.danmakuEnabled ? '当前文件已开启' : '当前文件已关闭') : '当前文件没有弹幕',
        checked: hasDanmaku && state.danmakuEnabled,
        disabled: !hasDanmaku,
        onClick: () => {
          toggleDanmaku()
          buildSettingsPop()
        }
      },
      {
        label: '自动隐藏控制栏',
        desc: state.autoHideControls ? '播放 2.5 秒无操作后收起' : '控制栏保持常显',
        checked: state.autoHideControls,
        disabled: false,
        onClick: () => {
          state.autoHideControls = !state.autoHideControls
          if (!state.autoHideControls && state.hideTimer) {
            clearTimeout(state.hideTimer)
            state.hideTimer = null
          }
          buildSettingsPop()
          if (state.autoHideControls) wakeControls()
        }
      },
      {
        label: '磨砂弹窗',
        desc: '弹窗与菜单使用磨砂效果',
        checked: state.glassPopups,
        disabled: false,
        onClick: () => {
          state.glassPopups = !state.glassPopups
          applyPopupGlass()
          savePopupGlass()
          buildSettingsPop()
        }
      },
      {
        label: '色彩增强',
        desc: '增强色彩鲜艳度与质感',
        checked: state.colorEnhance,
        disabled: false,
        onClick: () => {
          state.colorEnhance = !state.colorEnhance
          applyColorEnhance()
          saveColorEnhance()
          buildSettingsPop()
        }
      }
    ]
    box.innerHTML = ''
    for (const r of rows) {
      const el = document.createElement('div')
      el.className = 'settings-row' + (r.disabled ? ' is-disabled' : '')
      el.setAttribute('role', 'switch')
      el.setAttribute('aria-checked', r.checked ? 'true' : 'false')
      el.innerHTML = `<span class="settings-text"><span class="settings-label">${r.label}</span><span class="settings-desc">${r.desc}</span></span><span class="switch"><span class="switch-dot"></span></span>`
      el.addEventListener('click', (e) => {
        e.stopPropagation()
        if (r.disabled) return
        r.onClick()
        wakeControls()
      })
      box.appendChild(el)
    }
  }

  let localSubtitleSeq = 0
  async function pickSubtitle () {
    try {
      const r = await ipcRenderer.invoke(CH.PICK_SUBTITLE)
      if (!r || !r.content) {
        return
      }
      const cues = parseVttCues(toVtt(r.content))
      if (!cues.length) {
        showToast('字幕文件为空或格式无法解析')
        return
      }
      addSubtitleTrack({
        id: `local:${++localSubtitleSeq}`,
        name: r.name || '外部字幕',
        lang: 'zh',
        source: 'local',
        cues
      }, true)
      refreshSubtitleMenu()
    } catch (e) {
      showToast('字幕加载失败')
    }
  }

  async function pickOnlineSubtitle (result) {
    const ctx = state.ctx
    if (!ctx || !result || !result.id) return
    if (state.onlineSubtitles.loadingId) return
    state.onlineSubtitles.loadingId = result.id
    refreshSubtitleMenu()
    showToast('正在加载字幕…')
    try {
      const r = await ipcRenderer.invoke(CH.LOAD_ONLINE_SUBTITLE, { sessionId: ctx.id, id: result.id })
      if (!state.ctx || state.ctx.id !== ctx.id) return
      if (!r || !r.ok || !r.subtitle || !r.subtitle.content) {
        showToast((r && r.error) || '字幕加载失败')
        return
      }
      const cues = parseVttCues(r.subtitle.content)
      if (!cues.length) {
        showToast('字幕内容为空或无法解析')
        return
      }
      addSubtitleTrack({
        id: `online:${result.id}`,
        name: r.subtitle.name || result.title || '在线字幕',
        lang: r.subtitle.lang || result.langLabel || '',
        source: 'online',
        cues
      }, true)
    } catch (e) {
      if (state.ctx && state.ctx.id === ctx.id) showToast('字幕加载失败')
    } finally {
      if (state.ctx && state.ctx.id === ctx.id) {
        state.onlineSubtitles.loadingId = ''
        refreshSubtitleMenu()
      }
    }
  }

  function startOnlineSubtitleSearch (refresh = false) {
    const ctx = state.ctx
    if (!ctx || !ctx.id || ctx.kind === 'audio') return
    state.onlineSubtitles = {
      status: 'searching',
      results: [],
      message: '',
      sessionId: ctx.id,
      loadingId: ''
    }
    refreshSubtitleMenu()
    try {
      ipcRenderer.invoke(CH.SEARCH_SUBTITLES, { sessionId: ctx.id, refresh: !!refresh }).then((res) => {
        if (!state.ctx || state.ctx.id !== ctx.id) return
        if (res && res.ok === false && res.error !== 'stale-session') {
          if (state.onlineSubtitles.status === 'searching' && state.onlineSubtitles.results.length === 0) {
            state.onlineSubtitles.status = 'error'
            state.onlineSubtitles.message = res.error === 'audio' ? '' : '在线字幕搜索失败，请重试'
            refreshSubtitleMenu()
          }
        }
      }).catch(() => {
        if (!state.ctx || state.ctx.id !== ctx.id) return
        if (state.onlineSubtitles.status === 'searching' && state.onlineSubtitles.results.length === 0) {
          state.onlineSubtitles.status = 'error'
          state.onlineSubtitles.message = '在线字幕搜索失败，请重试'
          refreshSubtitleMenu()
        }
      })
    } catch (_) {}
  }

  function applyOnlineSubtitleUpdate (payload) {
    if (!payload || !state.ctx || payload.sessionId !== state.ctx.id) return
    const prevLoading = state.onlineSubtitles.sessionId === payload.sessionId ? state.onlineSubtitles.loadingId : ''
    state.onlineSubtitles = {
      status: payload.status === 'error' ? 'error' : (payload.status === 'done' ? 'done' : 'searching'),
      results: Array.isArray(payload.results) ? payload.results : [],
      message: payload.message || '',
      sessionId: payload.sessionId,
      loadingId: prevLoading
    }
    refreshSubtitleMenu()
  }

  /** SRT → VTT（Chromium 只认 WebVTT；字幕层也按 VTT 解析）。已是 VTT 就原样返回。 */
  function toVtt (text) {
    let s = `${text || ''}`.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
    if (/^\s*WEBVTT/i.test(s)) {
      return s
    }
    // SRT 的 `00:00:01,000 --> 00:00:04,000` → VTT 用点号
    s = s.replace(/(\d{1,3}:\d{2}:\d{2}),(\d{1,3})/g, '$1.$2')
    return `WEBVTT\n\n${s}`
  }

  // ── 弹幕排版（与主进程 BiliDanmaku.layoutDanmaku 同一套规则） ──
  //
  // 主进程把弹幕排好写进 ASS 缓存，但缓存可能是旧版排版（字号小、速度快、
  // 轨道随手轮转）。播放器这里按事件的**时间**重新排一次：720p 设计稿（默认字号
  // 25 与 B 站一致）、恒定 200px/s 滚动、滚动/顶部/底部各自避让轨道 —— 旧缓存
  // 也能得到与 B 站播放器一致的观感。
  const DANMAKU_RES_X = 1280
  const DANMAKU_RES_Y = 720
  const DANMAKU_FONT = 25
  const DANMAKU_SPEED = 200
  const DANMAKU_GAP = 40
  const DANMAKU_FIXED = 4.5
  const DANMAKU_MARGIN = 8
  const DANMAKU_LANE = 32
  const DANMAKU_LANES = Math.floor((DANMAKU_RES_Y - DANMAKU_MARGIN * 2) / DANMAKU_LANE)

  function danmakuCharAdvance (codePoint, fontSize) {
    if (codePoint === 32) return fontSize * 0.32
    if (codePoint >= 0x1100 && (
      codePoint <= 0x115f ||
      (codePoint >= 0x2e80 && codePoint <= 0xa4cf) ||
      (codePoint >= 0xac00 && codePoint <= 0xd7a3) ||
      (codePoint >= 0xf900 && codePoint <= 0xfaff) ||
      (codePoint >= 0xfe30 && codePoint <= 0xfe6f) ||
      (codePoint >= 0xff00 && codePoint <= 0xff60) ||
      (codePoint >= 0xffe0 && codePoint <= 0xffe6)
    )) {
      return fontSize
    }
    return fontSize * 0.56
  }

  function danmakuTextWidth (text, fontSize) {
    let width = 0
    for (const ch of `${text || ''}`) {
      width += danmakuCharAdvance(ch.codePointAt(0) || 0, fontSize)
    }
    return Math.max(fontSize, Math.round(width))
  }

  function layoutDanmakuEvents (rawEvents) {
    const list = Array.isArray(rawEvents) ? rawEvents : []
    const scrollFree = new Array(DANMAKU_LANES).fill(-Infinity)
    const topFree = new Array(DANMAKU_LANES).fill(-Infinity)
    const bottomFree = new Array(DANMAKU_LANES).fill(-Infinity)
    const alloc = (free, start) => {
      for (let i = 0; i < free.length; i++) {
        if (free[i] <= start) return i
      }
      let lane = 0
      for (let i = 1; i < free.length; i++) {
        if (free[i] < free[lane]) lane = i
      }
      return lane
    }
    const out = []
    for (const ev of list) {
      if (!ev || !ev.text) continue
      const start = Number(ev.start) || 0
      const size = Math.max(12, Math.min(64, Number(ev.size) || DANMAKU_FONT))
      const moving = Number(ev.x1) !== Number(ev.x2)
      if (!moving) {
        const an = Number(ev.an) || 8
        const bottom = an === 1 || an === 2 || an === 3
        const rawDur = (Number(ev.end) || 0) - start
        const dur = Number.isFinite(rawDur) && rawDur > 1 ? Math.min(8, rawDur) : DANMAKU_FIXED
        if (bottom) {
          const lane = alloc(bottomFree, start)
          bottomFree[lane] = start + dur + 0.1
          const y = DANMAKU_RES_Y - DANMAKU_MARGIN - lane * DANMAKU_LANE
          out.push({ start, end: start + dur, text: ev.text, color: ev.color, size, an: 2, x1: DANMAKU_RES_X / 2, y1: y, x2: DANMAKU_RES_X / 2, y2: y })
        } else {
          const lane = alloc(topFree, start)
          topFree[lane] = start + dur + 0.1
          const y = DANMAKU_MARGIN + lane * DANMAKU_LANE
          out.push({ start, end: start + dur, text: ev.text, color: ev.color, size, an: 8, x1: DANMAKU_RES_X / 2, y1: y, x2: DANMAKU_RES_X / 2, y2: y })
        }
        continue
      }
      const reverse = Number(ev.x2) > Number(ev.x1)
      const width = danmakuTextWidth(ev.text, size)
      const duration = Math.max(2.5, (DANMAKU_RES_X + width) / DANMAKU_SPEED)
      const lane = alloc(scrollFree, start)
      scrollFree[lane] = start + (width + DANMAKU_GAP) / DANMAKU_SPEED + 0.05
      const y = DANMAKU_MARGIN + lane * DANMAKU_LANE
      out.push({
        start,
        end: start + duration,
        text: ev.text,
        color: ev.color,
        size,
        an: 7,
        x1: reverse ? -width : DANMAKU_RES_X,
        y1: y,
        x2: reverse ? DANMAKU_RES_X : -width,
        y2: y
      })
    }
    out.sort((a, b) => a.start - b.start)
    return { resX: DANMAKU_RES_X, resY: DANMAKU_RES_Y, events: out }
  }

  // ── 弹幕层（B 站式滚动 / 顶部 / 底部弹幕） ──────────────────────
  //
  // 事件由主进程解析（ASS 或弹幕 XML）后随会话送来：
  //   { resX, resY, events: [{ start, end, text, color, size, x1, y1, x2, y2, an }] }
  // 坐标是 resX×resY 设计稿，渲染时映射到视频画面实际显示区域；位置只由当前
  // 播放时间算出（不累积状态），暂停 / 拖动 / 倍速天然同步。
  const danmakuLayer = {
    ctx: null,
    lastTime: -1,
    lastKey: '',
    dirty: true,
    raf: 0
  }

  function danmakuActive () {
    return !!(state.ctx && state.ctx.kind !== 'audio' && state.danmakuEnabled &&
      state.danmaku && Array.isArray(state.danmaku.events) && state.danmaku.events.length > 0)
  }

  function syncDanmakuVisibility () {
    const on = danmakuActive()
    danmakuCanvas.classList.toggle('is-active', on)
    if (!on && danmakuLayer.ctx) {
      try {
        danmakuLayer.ctx.setTransform(1, 0, 0, 1, 0, 0)
        danmakuLayer.ctx.clearRect(0, 0, danmakuCanvas.width, danmakuCanvas.height)
      } catch (_) {}
    }
    danmakuLayer.lastTime = -1
    danmakuLayer.dirty = true
  }

  /** 视频画面在 #stage 内实际显示的矩形（相对 stage 左上角）。 */
  function videoContentRect () {
    const stageRect = stage.getBoundingClientRect()
    let left = 0
    let top = 0
    let width = stageRect.width
    let height = stageRect.height
    if (frames.active) {
      const c = frames.canvas
      if (c && !c.classList.contains('is-hidden')) {
        const r = c.getBoundingClientRect()
        if (r.width > 1 && r.height > 1) {
          left = r.left - stageRect.left
          top = r.top - stageRect.top
          width = r.width
          height = r.height
        }
      }
    } else {
      // MSE / 直接播放：<video> 铺满 stage（object-fit: contain），按视频比例求内接矩形
      const r = media.getBoundingClientRect()
      const vw = media.videoWidth || 0
      const vh = media.videoHeight || 0
      if (vw > 0 && vh > 0 && r.width > 1 && r.height > 1) {
        const scale = Math.min(r.width / vw, r.height / vh)
        width = vw * scale
        height = vh * scale
        left = (r.left - stageRect.left) + (r.width - width) / 2
        top = (r.top - stageRect.top) + (r.height - height) / 2
      }
    }
    return { left, top, width, height }
  }

  /** ASS `\an`（小键盘 1~9）→ 文本左上角相对锚点的偏移。 */
  function textAnchor (an, textWidth, fontSize) {
    const h = (an - 1) % 3
    const v = Math.floor((an - 1) / 3)
    return {
      dx: h === 1 ? -textWidth / 2 : (h === 2 ? -textWidth : 0),
      dy: v === 0 ? -fontSize : (v === 1 ? -fontSize / 2 : 0)
    }
  }

  function drawDanmaku (t) {
    if (!danmakuActive()) return
    const stageRect = stage.getBoundingClientRect()
    if (stageRect.width < 1 || stageRect.height < 1) return
    const dpr = Math.min(window.devicePixelRatio || 1, 3)
    const wantW = Math.round(stageRect.width * dpr)
    const wantH = Math.round(stageRect.height * dpr)
    if (danmakuCanvas.width !== wantW || danmakuCanvas.height !== wantH) {
      danmakuCanvas.width = wantW
      danmakuCanvas.height = wantH
    }
    if (!danmakuLayer.ctx) {
      danmakuLayer.ctx = danmakuCanvas.getContext('2d')
    }
    const c = danmakuLayer.ctx
    if (!c) return
    c.setTransform(dpr, 0, 0, dpr, 0, 0)
    c.clearRect(0, 0, stageRect.width, stageRect.height)
    const rect = videoContentRect()
    if (rect.width < 2 || rect.height < 2) return
    const danmaku = state.danmaku || {}
    const resX = Number(danmaku.resX) || DANMAKU_RES_X
    const resY = Number(danmaku.resY) || DANMAKU_RES_Y
    const sx = rect.width / resX
    const sy = rect.height / resY
    const events = danmaku.events || []
    let lo = 0
    let hi = events.length
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (events[mid].start <= t) lo = mid + 1
      else hi = mid
    }
    const endIdx = lo
    c.save()
    c.beginPath()
    c.rect(rect.left, rect.top, rect.width, rect.height)
    c.clip()
    c.textBaseline = 'top'
    c.lineJoin = 'round'
    for (let i = endIdx - 1; i >= 0; i--) {
      const ev = events[i]
      if (ev.start < t - 30) break
      if (ev.end <= t) continue
      const span = Math.max(0.001, ev.end - ev.start)
      const k = Math.max(0, Math.min(1, (t - ev.start) / span))
      const px = ev.x1 + (ev.x2 - ev.x1) * k
      const py = ev.y1 + (ev.y2 - ev.y1) * k
      const x = rect.left + px * sx
      const y = rect.top + py * sy
      const fontPx = Math.max(10, (Number(ev.size) || DANMAKU_FONT) * sy)
      c.font = `600 ${fontPx}px "PingFang SC", "Microsoft YaHei", "Noto Sans SC", "Hiragino Sans GB", sans-serif`
      const textW = c.measureText(ev.text).width
      const { dx, dy } = textAnchor(Number(ev.an) || 7, textW, fontPx)
      const tx = x + dx
      const ty = y + dy
      if (tx > rect.left + rect.width + 4 || tx + textW < rect.left - 4) continue
      if (ty > rect.top + rect.height + 4 || ty + fontPx < rect.top - 4) continue
      c.lineWidth = Math.max(1.2, fontPx / 22)
      c.strokeStyle = 'rgba(0, 0, 0, 0.72)'
      c.strokeText(ev.text, tx, ty)
      c.fillStyle = ev.color || '#FFFFFF'
      c.fillText(ev.text, tx, ty)
    }
    c.restore()
  }

  // <video> 的 currentTime 是**量化更新**的（Chromium 约 4Hz 才变一次），直接拿它当
  // 弹幕时钟，画面每帧算出的位置会一顿一顿地往前跳（用户说的"一抽一抽"）。这里用
  // performance.now() 在两次更新之间做匀速外推，只在 seek / 卡顿导致大偏差时重新对齐。
  const danmakuMediaClock = { valid: false, base: 0, at: 0, lastRaw: -1, rate: 1, paused: true }
  function smoothMediaClock (raw, playing, rate) {
    const now = performance.now()
    const r = Number.isFinite(rate) && rate > 0 ? rate : 1
    const rawTime = Number.isFinite(raw) ? raw : 0
    const c = danmakuMediaClock
    if (!playing) {
      c.valid = true
      c.paused = true
      c.base = rawTime
      c.at = now
      c.lastRaw = rawTime
      c.rate = r
      return rawTime
    }
    if (!c.valid || c.paused || c.rate !== r) {
      c.valid = true
      c.paused = false
      c.rate = r
      c.base = rawTime
      c.at = now
      c.lastRaw = rawTime
      return rawTime
    }
    const predicted = c.base + ((now - c.at) / 1000) * r
    if (rawTime !== c.lastRaw) {
      c.lastRaw = rawTime
      const drift = rawTime - predicted
      if (Math.abs(drift) > 0.4) {
        // 拖动 / 缓冲停顿后的大偏差：对齐真实媒体时钟
        c.base = rawTime
        c.at = now
        return rawTime
      }
    }
    return c.base + ((now - c.at) / 1000) * r
  }

  /** 弹幕时钟：优先用帧/音频时钟（比"已完成帧的位置"更顺滑），暂停时用当前位置。 */
  function danmakuClockTime () {
    if (frames.active && !frames.paused) {
      const audioUs = frames.audio && frames.audio.isActive() ? frames.audio.clockUs() : null
      const us = audioUs != null
        ? audioUs
        : frames.clockPtsUs + (performance.now() - frames.clockAt) * frames.rate * 1000
      if (Number.isFinite(us)) {
        return Math.max(0, us / 1e6 - (state.fileOrigin || 0))
      }
    }
    // MSE / 直接播放：<video> 的 currentTime 粒度太粗，做平滑外推
    const playing = !T.paused && !media.seeking && media.readyState >= 3
    return smoothMediaClock(T.currentTime || 0, playing, media.playbackRate || 1)
  }

  function danmakuTick () {
    danmakuLayer.raf = requestAnimationFrame(danmakuTick)
    if (!danmakuActive()) return
    const t = danmakuClockTime()
    const key = `${state.ctx ? state.ctx.id : ''}|${state.danmakuEnabled ? '1' : '0'}`
    if (!T.paused || danmakuLayer.dirty || key !== danmakuLayer.lastKey || t !== danmakuLayer.lastTime) {
      danmakuLayer.dirty = false
      danmakuLayer.lastKey = key
      danmakuLayer.lastTime = t
      drawDanmaku(t)
    }
  }

  function toggleDanmaku () {
    state.danmakuEnabled = !state.danmakuEnabled
    syncDanmakuVisibility()
    buildSettingsPop()
    showToast(state.danmakuEnabled ? '已开启弹幕' : '已关闭弹幕')
  }

  // ── MSE（引擎供流） ─────────────────────────────────────────────
  //
  // 引擎把容器解析 / 边等边读 / 寻址 / 转封装全做完，产出**分片 fMP4**；
  // 这里只做一件事：把字节 append 给 SourceBuffer —— 解码交给浏览器。
  //
  // 为什么不能像以前那样把文件地址直接给 `<video>`：TS、fMP4 分片、
  // 还没下完的文件浏览器都解不了（那是"浏览器当内核"的必然结果，见主进程
  // `EnginePlayer` 的说明）。现在容器层在引擎里，浏览器只做它擅长的解码。

  const mse = {
    active: false,
    source: null,
    buffer: null,
    blobUrl: '',
    controller: null,
    /** 每次（重）开始流都 +1：用来忽略上一代的迟到回调 */
    generation: 0,
    /** **当前这条流**的起点（秒，绝对媒体时间；由引擎的元信息给出） */
    streamStart: 0,
    /** 这条流要让 currentTime 落到哪（秒，**相对文件开头**） */
    targetSec: 0,
    meta: null
  }

  function mseSupported () {
    return typeof window.MediaSource === 'function' &&
      typeof window.SourceBuffer === 'function'
  }

  /** 从响应头里取引擎给的元信息（base64 的 JSON，避免头部编码问题）。 */
  function metaFromResponse (res) {
    let b64 = ''
    try {
      b64 = res.headers.get('X-Lerxu-Meta') || ''
    } catch (_) {
      return null
    }
    if (!b64) {
      return null
    }
    try {
      const bin = atob(b64)
      const bytes = new Uint8Array(bin.length)
      for (let i = 0; i < bin.length; i++) {
        bytes[i] = bin.charCodeAt(i)
      }
      const line = JSON.parse(new TextDecoder('utf-8').decode(bytes))
      // 响应头里是引擎的**整行** NDJSON（`{ok, type, data}`），
      // 真正要的东西在 `data` 里。这一步漏掉的话 mime 会是 undefined，
      // 表现就是"一直黑屏"（源码里踩过）。
      if (line && line.data) {
        return line.data
      }
      return line
    } catch (_) {
      return null
    }
  }

  /** 收掉 MSE：中止取流、断开 MediaSource、回收 blob URL。 */
  function stopEngine () {
    mse.generation += 1
    mse.active = false
    if (mse.controller) {
      try { mse.controller.abort() } catch (_) {}
      mse.controller = null
    }
    mse.buffer = null
    const ms = mse.source
    mse.source = null
    if (ms && ms.readyState === 'open') {
      try { ms.endOfStream() } catch (_) {}
    }
    if (mse.blobUrl) {
      try { URL.revokeObjectURL(mse.blobUrl) } catch (_) {}
      mse.blobUrl = ''
    }
  }

  /**
   * 用引擎开播：`startAt` 之后的第一个关键帧开始。
   *
   * seek 也走这里 —— MSE 的 seek 本来就是"丢掉旧缓冲重来"，
   * 而引擎最擅长的正是"从某一点起顺序读写"，两边都简单。
   */
  async function startEngine (startAt) {
    const ctx = state.ctx
    if (!ctx) {
      return
    }
    stopEngine()
    const gen = mse.generation
    mse.active = true
    // `startAt` 是**绝对媒体时间**（文件起点 + 相对位置）；0 = 从头开始
    mse.startAt = Math.max(0, Number(startAt) || 0)
    if (mse.startAt <= 0) {
      mse.targetSec = 0
    }

    const ms = new MediaSource()
    mse.source = ms
    mse.blobUrl = URL.createObjectURL(ms)
    media.src = mse.blobUrl
    media.load()

    await new Promise((resolve) => {
      if (ms.readyState === 'open') {
        resolve()
        return
      }
      ms.addEventListener('sourceopen', resolve, { once: true })
    })
    if (gen !== mse.generation || !mse.active) {
      return
    }
    await pump(ctx, gen)
  }

  /** 取引擎的字节流并按需 append（顺序 await，天然形成背压）。 */
  async function pump (ctx, gen) {
    const controller = new AbortController()
    mse.controller = controller
    let res = null
    try {
      res = await fetch(ctx.src, { signal: controller.signal, cache: 'no-store' })
    } catch (e) {
      if (gen === mse.generation) {
        playbackFailed(`取不到引擎的流：${e && e.message ? e.message : e}`)
      }
      return
    }
    if (gen !== mse.generation) {
      return
    }
    if (!res.ok) {
      let why = ''
      try {
        why = (await res.text()).trim()
      } catch (_) {}
      playbackFailed(why || `引擎拒绝了这次播放（HTTP ${res.status}）`)
      return
    }
    const meta = metaFromResponse(res)
    if (!meta || !meta.mime) {
      // 没有元信息就没法建 SourceBuffer；如实说清楚，不要装作在加载
      playbackFailed('引擎没有给出编解码信息，无法建立解码缓冲')
      return
    }
    mse.meta = meta
    mse.streamStart = (Number(meta.timelineOffsetUs) || 0) / 1e6
    // 文件起点只在第一条流上确定（之后的流从 seek 落点开始，不是文件开头）
    if (state.fileOrigin === null) {
      state.fileOrigin = mse.streamStart
    }
    const fileOrigin = state.fileOrigin || 0

    let sb = null
    try {
      sb = mse.source.addSourceBuffer(meta.mime)
    } catch (e) {
      // 编解码器不被这台机器支持（codecs 字符串是浏览器的契约）
      playbackFailed(`这台设备解不了这条流的编码（${meta.mime}）`)
      return
    }
    mse.buffer = sb
    // 时间轴对齐：引擎的流**统一从 0 开始**，而它对应的真实媒体位置是
    // `streamStart`。相对文件开头的偏移就是两者的差 —— 这样界面上的
    // `currentTime` 与进度条都是 0..时长，与用户的直觉一致。
    try {
      sb.timestampOffset = mse.streamStart - fileOrigin
    } catch (_) {}
    if (Number(meta.durationSecs) > 0) {
      try { mse.source.duration = Number(meta.durationSecs) } catch (_) {}
    }
    // 把时长/画面尺寸报给宿主（它比"打开时猜的"准，窗口按它裁黑边）
    try {
      ipcRenderer.send(CH.METADATA, {
        duration: Number(meta.durationSecs) || 0,
        // 文件媒体时间轴的起点：宿主用它做日志/诊断（播放器自己已经换算好了）
        timelineOffset: mse.streamStart,
        width: (meta.tracks || []).find((t) => t.kind === 0)?.width || 0,
        height: (meta.tracks || []).find((t) => t.kind === 0)?.height || 0
      })
    } catch (_) {}
    if (meta.note) {
      // 这条路上 note 讲的是"素材本身只有这些轨"（直播快照 / DASH 视频音频分开），
      // 对用户有用；**但要会自己消失**（早先是常驻在画面中间）。
      showToast(meta.note, TOAST_NOTICE_MS)
    }
    if (meta.droppedAudio) {
      // 声音装不进 fMP4 时如实提示：用户不会以为是自己的设备坏了
      showToast(`这条流只有画面（${meta.droppedAudio} 暂不支持），已在后台提示`, TOAST_NOTICE_MS)
      try {
        ipcRenderer.send(CH.ERROR, { code: 0, message: `音频编码 ${meta.droppedAudio} 无法随画面一起播放` })
      } catch (_) {}
    }

    const reader = res.body.getReader()
    let first = true
    try {
      for (;;) {
        const { done, value } = await reader.read()
        if (done || gen !== mse.generation) {
          break
        }
        if (!value || !value.length) {
          continue
        }
        await appendChunk(sb, value)
        if (first) {
          first = false
          hideLoading()
          // 数据到位后再定位：seek 之后要落到用户要的那一刻（引擎给的是它前面
          // 最近的关键帧，所以从 timelineOffset 起播、再精确跳到 target）
          applyTargetTime()
          media.play().catch(() => {})
        }
      }
    } catch (e) {
      if (gen === mse.generation && e && e.name !== 'AbortError') {
        playbackFailed(`播放中断：${e.message}`)
        return
      }
    }
    if (gen === mse.generation) {
      // 流正常结束：告诉 MediaSource 没有更多数据了，否则 <video> 会以为还会来
      try {
        if (mse.source && mse.source.readyState === 'open') {
          mse.source.endOfStream()
        }
      } catch (_) {}
    }
  }

  /** append 一块数据；等 SourceBuffer 空闲再返回（这就是背压）。 */
  function appendChunk (sb, bytes) {
    return new Promise((resolve, reject) => {
      const done = () => {
        sb.removeEventListener('updateend', onEnd)
        sb.removeEventListener('error', onErr)
        resolve()
      }
      const onEnd = () => done()
      const onErr = () => {
        sb.removeEventListener('updateend', onEnd)
        sb.removeEventListener('error', onErr)
        reject(new Error('SourceBuffer 拒绝了这段数据'))
      }
      sb.addEventListener('updateend', onEnd)
      sb.addEventListener('error', onErr)
      try {
        sb.appendBuffer(bytes)
      } catch (e) {
        // QuotaExceededError：缓冲满了（浏览器会自己淘汰旧数据，这里退一步等一会儿）
        sb.removeEventListener('updateend', onEnd)
        sb.removeEventListener('error', onErr)
        setTimeout(resolve, 200)
      }
    })
  }

  /** seek 之后把播放位置落到用户要的那一刻。 */
  function applyTargetTime () {
    const target = mse.targetSec
    if (!(target > 0)) {
      return
    }
    // `target` 是**相对文件开头**的秒数，与 `media.duration`（时长）同一坐标系，
    // 所以直接夹取即可 —— 不要再叠上流起点（那会让 seek 越跑越远）
    const dur = Number.isFinite(media.duration) ? media.duration : target
    const want = Math.max(0, Math.min(dur, target))
    try {
      media.currentTime = want
    } catch (_) {}
  }

  /** 统一的失败上报（把原因显示出来 + 告诉宿主留痕）。 */
  function playbackFailed (message) {
    showLoading(message)
    render()
    try {
      ipcRenderer.send(CH.ERROR, { code: 0, message })
    } catch (_) {}
  }

  // ── 引擎解码（视频与音频都不经浏览器解码）─────────────────────
  //
  // 数据是引擎解好的包流（NV12 帧 + PCM；格式见 `frames-renderer.js` 抬头），
  // 这里只做三件事：取流、**按帧自己的 pts 选帧**、画到 canvas 上；音频排进
  // Web Audio。时钟因此长在帧时间戳/音频播放位置上 —— 不依赖 `<video>`。
  // **有音频时以音频为主时钟**（人对声音延迟更敏感，视频跟着它走）。
  //
  // 纯音频文件（没有视频轨）也走这条：不上屏，进度直接跟音频时钟。
  // 与 MSE 路径（诊断开关）的关系：两条路互斥，`ctx.frames` 决定走哪条，
  // 切换发生在 `load()`。
  const frames = {
    active: false,
    /** 总时长（秒；来自引擎给的元信息） */
    duration: 0,
    /** 已画到哪一帧（秒，**相对文件开头**，与进度条同一坐标系） */
    position: 0,
    paused: true,
    rate: 1,
    canvas: null,
    renderer: null,
    controller: null,
    /** 每次换流 +1：忽略上一代的迟到回调 */
    generation: 0,
    /** 待画帧队列（按 pts 升序）与时钟原点 */
    queue: [],
    clockAt: 0,
    clockPtsUs: 0,
    raf: 0,
    /** 实测 rAF 周期（显示刷新间隔），用于把选帧相位对准最近的 vsync */
    vsyncMs: 1000 / 60,
    lastRafTs: 0,
    /** 上次真正画出帧的挂钟时刻（ms）；用于给空拍后的下一帧放宽选帧提前量。 */
    lastDrawAt: 0,
    /** 音画错位追赶中：暂停音频时钟，等视频追上并重新攒出缓冲后再恢复 */
    resyncHold: false,
    resyncUs: 0,
    resyncSince: 0,
    /** 帧队列空了多久（毫秒时间戳；0 = 没在等数据）—— 用来延迟显示"正在缓冲…" */
    waitingSince: 0,
    /** 静默 seek 后数据迟迟不到的等待定时器（自动恢复播放时才显示缓冲遮罩） */
    waitingTimer: 0,
    /** 音频输出（引擎解好的 PCM 排进 Web Audio；它同时是主时钟） */
    audio: null,
    /** 收到的音频样本数（诊断） */
    audioSamples: 0,
    /** 收到的音频包数（与"排进去了多少"无关：纯音频的起播判据用它） */
    audioPackets: 0,
    /** 这条流里有视频轨吗（纯音频没有：不上屏，进度跟音频时钟） */
    hasVideo: false,
    /** 引擎那边的字节发完了（用来判"播到片尾"） */
    eof: false,
    /** 是否已起播（有视频=第一帧到手；纯音频=第一个音频包到手） */
    started: false,
    /**
     * 新取到一条流之后**要不要自动开始播**。
     *
     * 它记的是**用户的意图**，由 [T.play] / [T.pause] 维护，换流时继承（拖进度条、
     * 播到片尾归零、暂停后换文件）。早先这里是无条件 `T.play()`：于是"暂停着拖一下
     * 进度条"就自己开始放 —— 读起来正是"暂停按钮没反应 / 暂停后自己又开始"
     * （用户 2026-10-06 点名）。
     */
    autoPlay: true
  }

  /** 数据源无关的"播放头"访问器：MSE/直接播放读 `<video>`，引擎出帧读帧时钟。 */
  const T = {
    get paused () {
      return frames.active ? frames.paused : media.paused
    },
    get duration () {
      if (frames.active) {
        return frames.duration
      }
      return Number.isFinite(media.duration) ? media.duration : 0
    },
    get currentTime () {
      return frames.active ? frames.position : media.currentTime
    },
    play () {
      // **先记下"用户想播"**：这一路之后若还要换流（播到片尾归零、拖进度条 seek），
      // 新取到的流要继承这个意图，而不是一律自动开播（见 [frames.autoPlay]）。
      frames.autoPlay = true
      if (!frames.active) {
        media.play().catch(() => {})
        return
      }
      if (!frames.paused) {
        return
      }
      // 播到片尾之后再按播放：从头来（不然按下去什么都不会发生 —— 与 `<video>`
      // 在 ended 状态下 play() 的行为一致）
      if (frames.eof && frames.duration > 0 && frames.position >= frames.duration - 0.05) {
        seekTo(0)
        return
      }
      frames.paused = false
      frames.paceInit = false
      frames.resyncHold = false
      frames.lastDrawAt = 0
      frames.clockAt = performance.now()
      frames.clockPtsUs = frames.position * 1e6 + (state.fileOrigin || 0) * 1e6
      if (frames.audio) {
        frames.audio.resume()
      }
      if (!frames.raf) {
        frames.raf = requestAnimationFrame(tickFrames)
      }
      render()
      wakeControls()
      reportProgress(true)
    },
    pause () {
      // 同上：记住"用户要停"，之后换流时别替他开播
      frames.autoPlay = false
      if (!frames.active) {
        media.pause()
        return
      }
      if (frames.paused) {
        return
      }
      frames.paused = true
      frames.paceInit = false
      frames.resyncHold = false
      if (frames.raf) {
        cancelAnimationFrame(frames.raf)
        frames.raf = 0
      }
      if (frames.audio) {
        frames.audio.pause()
      }
      render()
      applyControlsHidden(false)
      reportProgress(true)
    }
  }

  // 帧 payload 缓冲池：1080p NV12 一帧 3.1 MB，30fps 下每秒要分配/丢弃 93 MB，
// 会让渲染页频繁触发 V8 GC 并产生上百毫秒的掉帧停顿。队列里同时最多十几帧，
// 把画过的缓冲按尺寸回收复用即可把稳态分配降为零。
  const nv12Pool = new Map()
  /** 直连帧流的 Worker（懒创建，整个播放器窗口复用；seek 时重开流不重建 Worker）。 */
  let directWorker = null
  function acquireNv12 (n) {
    const list = nv12Pool.get(n)
    if (list && list.length) return list.pop()
    return new Uint8Array(n)
  }
  function releaseFrame (f) {
    if (f && f.direct) {
      // 直连帧流的缓冲是 Worker transfer 过来的 ArrayBuffer：归还给 Worker 复用，
      // 同时确认一帧已消费（流控窗口随之滑动）。只 transfer 一次，防止已分离缓冲。
      const buf = f.nv12
      const ab = buf && buf.buffer
      const recycle = ab && ab.byteLength > 0 && ab.byteLength === buf.byteLength ? ab : null
      try {
        directWorker?.postMessage(
          { type: 'ack', id: f.direct, count: 1, recycle },
          recycle ? [recycle] : []
        )
      } catch (_) {}
      return
    }
    const buf = f && f.nv12
    if (!buf || buf.byteLength < 65536) return
    let list = nv12Pool.get(buf.byteLength)
    if (!list) {
      list = []
      nv12Pool.set(buf.byteLength, list)
    }
    if (list.length < 16) list.push(buf)
  }
  function clearFrameQueue () {
    for (const f of frames.queue) releaseFrame(f)
    frames.queue.length = 0
  }

  /** 帧队列按 pts 升序插入（B 帧会让到达顺序 ≠ 显示顺序）。 */
  function pushFrame (f) {
    const q = frames.queue
    let lo = 0
    let hi = q.length
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (q[mid].ptsUs <= f.ptsUs) {
        lo = mid + 1
      } else {
        hi = mid
      }
    }
    q.splice(lo, 0, f)
    // 队列上限：引擎解得快时不该无限攒（一帧 1080p 就是 3 MB）
    if (q.length > 240) {
      const dropped = q.splice(0, q.length - 240)
      for (const old of dropped) releaseFrame(old)
    }
  }

  let lastFramesUiAt = 0
  /** 引擎帧流模式：进度条/时间文本最多 10Hz 刷 UI 层，别让每帧一次 DOM 写入带着合成器空转。 */
  function renderFramesUi () {
    const now = performance.now()
    if (now - lastFramesUiAt < 100) {
      return
    }
    lastFramesUiAt = now
    render()
  }

  /** 每帧一次：时钟到哪就画哪一帧（画过的丢掉）。纯音频没有画面，只推进度。 */
  function tickFrames (ts) {
    if (!frames.active || frames.paused) {
      frames.raf = 0
      return
    }
    // 实测显示刷新间隔：只采正常的相邻 rAF（4~25ms 覆盖 40~240Hz），
    // 掉拍/切后台的长间隔不参与，避免把 30fps 的显示节奏算进去。
    const nowTs = Number(ts)
    if (Number.isFinite(nowTs) && frames.lastRafTs > 0) {
      const dt = nowTs - frames.lastRafTs
      if (dt >= 4 && dt <= 25) {
        frames.vsyncMs += (dt - frames.vsyncMs) * 0.1
      }
    }
    if (Number.isFinite(nowTs)) {
      frames.lastRafTs = nowTs
    }
    // **音频在放就跟音频**（人对声音的延迟更敏感，所以同步基准放在音频上），
    // 没有音频时用自己那套"起点 + 挂钟"的时钟。
    // AudioContext.currentTime 在 Windows 上按音频回调块更新（约 10ms 一跳），
    // 直接拿它选帧会让 33ms 的帧间隔在 1/3 个 vsync 之间来回跳；这里用挂钟
    // 外推、再用音频时钟缓慢校正，既跟音频同步又保持选帧节拍平滑。
    let target
    if (frames.audio && frames.audio.isActive()) {
      if (frames.resyncHold) {
        // 追赶阶段：音频已挂起，时钟钉在按下暂停那一刻，视频按自己的来帧速度追上它
        target = frames.resyncUs
      } else {
        const nowMs = performance.now()
        const raw = frames.audio.clockUs()
        if (!frames.paceInit) {
          frames.paceInit = true
          frames.paceUs = raw
          frames.paceAt = nowMs
        } else {
          frames.paceUs += (nowMs - frames.paceAt) * frames.rate * 1000
          frames.paceAt = nowMs
          const err = raw - frames.paceUs
          if (Math.abs(err) > 80000) {
            frames.paceUs = raw
          } else {
            frames.paceUs += err * 0.08
          }
        }
        target = frames.paceUs
      }
    } else {
      target = frames.clockPtsUs + (performance.now() - frames.clockAt) * frames.rate * 1000
    }
    // 帧的显示时刻要对准**最近的 vsync**，而不是"时钟一越过 pts 就画"：
    // 30fps/60Hz 时 pts 正好落在 vsync 边界上，时钟与 vsync 的微小相位差会让
    // 选帧在 1 个 vsync 与 3 个 vsync 之间来回跳（17ms/50ms 交替 = 肉眼可见
    // 的顿挫）。允许最多提前半个 vsync 取帧，帧就稳定落在每 2 个 vsync 上，
    // 最大误差从一整拍（16.7ms 晚）降到半拍以内。
    // 实测发现只给半拍还不够：音频时钟平滑后的微小相位漂移会让某些帧刚好差
    // 零点几毫秒错过半个 vsync 的阈值，于是等下一拍才画（33ms→50ms），后面
    // 再补出一个 17ms 的短间隔，形成成对的顿挫。空过至少一拍（上次绘制已过去
    // ≥1.5 个 vsync）后，把提前量放宽到一整拍，让这次绘制稳稳落回原本的二拍
    // 节奏；连续 rAF（相隔 1 个 vsync）仍只提前半拍，避免 60fps 被误判成早画。
    const halfVsyncUs = Math.max(2000, Math.min(10000, frames.vsyncMs * 500))
    const sinceDrawUs = frames.lastDrawAt > 0 ? performance.now() - frames.lastDrawAt : 0
    const graceUs = sinceDrawUs >= frames.vsyncMs * 1.5 ? halfVsyncUs : 0
    const lookaheadUs = halfVsyncUs + graceUs
    let idx = window.LerxuFrames.pickFrameIndex(frames.queue, target + lookaheadUs)
    // 音画大幅错位（窗口被遮挡/最小化、系统卡顿、偶发解码停顿会让视频落到音频后面）
    // 且积压帧已经补不回来时：先挂起音频，让时钟停在当前音频位置，视频按引擎
    // 实际来帧速度追上并重新攒出缓冲，再从中断处继续发声 —— 不重开取流（seek
    // 只能落到前一个关键帧，会倒跳几秒），也不会永久停在"来一帧刷一帧"的顿挫里。
    if (
      idx >= 0 && !frames.resyncHold &&
      frames.audio && frames.audio.isActive() && !frames.eof &&
      idx === frames.queue.length - 1 &&
      target - frames.queue[idx].ptsUs > 200000
    ) {
      frames.resyncHold = true
      frames.resyncUs = frames.audio.clockUs()
      frames.resyncSince = performance.now()
      frames.paceInit = false
      frames.audio.pause()
      target = frames.resyncUs
      idx = window.LerxuFrames.pickFrameIndex(frames.queue, target + lookaheadUs)
    }
    if (idx >= 0) {
      const f = frames.queue[idx]
      // 追帧/追平音画时被跳过的帧同样要归还缓冲区并确认消费，
      // 否则 Worker 的未消费窗口会一直被它们占着，后续再也不能预缓冲。
      for (let i = 0; i < idx; i++) {
        releaseFrame(frames.queue[i])
      }
      frames.queue.splice(0, idx + 1)
      const drawn = frames.renderer && frames.renderer.draw(f)
      releaseFrame(f)
      if (drawn !== false) {
        frames.lastDrawAt = performance.now()
        if (frames.duration <= 0 && pendingEndPts > 0) {
          frames.duration = pendingEndPts
        }
        frames.position = Math.max(0, f.ptsUs / 1e6 - (state.fileOrigin || 0))
        if (!loading.classList.contains('is-hidden')) {
          hideLoading()
        }
        frames.waitingSince = 0
        renderFramesUi()
        reportProgress()
      }
    } else if (!frames.hasVideo && frames.audio && frames.audio.isActive()) {
      // 纯音频：没有帧可画，进度直接跟音频时钟（它同时也是播放位置）
      frames.position = Math.max(0, target / 1e6 - (state.fileOrigin || 0))
      renderFramesUi()
      reportProgress()
    } else if (frames.started && !frames.eof && frames.autoPlay) {
      // 队列空了（BT 边下边播时新片还没到）：短暂停顿不闪遮罩，超过阈值再提示缓冲。
      const nowWait = performance.now()
      if (!frames.waitingSince) {
        frames.waitingSince = nowWait
      } else if (nowWait - frames.waitingSince >= 350) {
        showLoading('正在缓冲…')
      }
    }
    // 追赶阶段：视频已经追平音频暂停点、后面又攒够一段帧（或等太久兜底恢复），
    // 从音频停下的位置继续播；此时时钟/缓冲都重新对齐。
    if (frames.resyncHold) {
      const held = performance.now() - frames.resyncSince
      if (frames.queue.length >= 8 || held > 2000) {
        frames.resyncHold = false
        frames.paceInit = false
        if (frames.audio) {
          frames.audio.resume()
        }
      }
    }
    // 播到片尾（引擎发完了、也没东西可画了）：停住 —— 与 `<video>` 的 ended 同语义。
    // 判据用"没视频帧可画"（含纯音频），否则最后一批帧会被时钟推着追
    if (
      frames.eof &&
      frames.queue.length === 0 &&
      frames.duration > 0 &&
      frames.position >= frames.duration - 0.05
    ) {
      frames.position = frames.duration
      T.pause()
      return
    }
    frames.raf = requestAnimationFrame(tickFrames)
  }

  /** 元信息里没给时长时，用最后一帧的 pts 兜底（帧流本身不知道总长）。 */
  let pendingEndPts = 0

  // ── 读入侧的预算 ────────────────────────────────────────────────
  //
  // 引擎解码**比播放快得多**（实测 320×180 时 5 倍速以上，硬解更快），所以
  // "拿多少放多少"会把整部片子攒在内存里，而且帧队列一满就只能丢老帧（那是
  // "跳着播"，不是缓冲）。这里给消费端留预算：到顶就**先不读** —— 不读 → HTTP
  // 那头不消费 → 背压一路传回引擎的 stdout，它自己慢下来（引擎就是为这条设计的）。
  const MAX_QUEUED_FRAMES = 60
  const MAX_QUEUED_BYTES = 48 * 1024 * 1024
  const MAX_AUDIO_AHEAD_SEC = 4

  /** 队列里还没画的帧共多少字节（1080p 一帧就 3 MB，只按帧数封顶会吃几百 MB）。 */
  function queuedFrameBytes () {
    let n = 0
    for (const f of frames.queue) {
      n += f.nv12.length
    }
    return n
  }

  /** 还能再读一块吗（暂停时也会停在"攒了一点点"的状态，而不是无限攒）。 */
  function canReadMore (gen) {
    if (!frames.active || gen !== frames.generation) {
      return false
    }
    if (frames.queue.length >= MAX_QUEUED_FRAMES || queuedFrameBytes() >= MAX_QUEUED_BYTES) {
      return false
    }
    const ahead = frames.audio && frames.audio.aheadSec ? frames.audio.aheadSec() : 0
    return ahead < MAX_AUDIO_AHEAD_SEC
  }

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

  // ── 直连帧流（Worker 直接拉起引擎，不经主进程 HTTP 中转）───────────
  //
  // 主进程把引擎路径与启动参数随会话送来（`ctx.direct`）；Worker 起 `zuvrust
  // stream` 并切包，把整帧 ArrayBuffer transfer 给这里直接上屏。画完的缓冲
  // transfer 回 Worker 复用，背压通过未消费帧窗口（16 帧）传给引擎 stdout。
  // 不支持/没有直连信息时仍走下面的 HTTP 帧流。

  function ensureDirectWorker () {
    if (directWorker) return directWorker
    directWorker = new Worker('./stream-worker.js')
    directWorker.onmessage = onDirectMessage
    directWorker.onerror = (e) => {
      if (frames.active) {
        failFrames(`帧流工作线程失败：${e && e.message ? e.message : '未知错误'}`)
      }
    }
    return directWorker
  }

  function recycleDirectBuffer (id, ab) {
    if (!ab) return
    try {
      directWorker?.postMessage({ type: 'ack', id, count: 0, recycle: ab }, [ab])
    } catch (_) {}
  }

  /** 本次加载是否已经尝试过从「引擎出帧」降级到 MSE（只降一次，避免死循环）。 */
  let frameFallbackUsed = false

  /**
   * 引擎出帧失败时的收口。
   *
   * 引擎自研软解还没覆盖所有 H.264 特性（例如 gaps_in_frame_num_allowed_flag、
   * MMCO 自适应参考帧标记），这类文件走 `--video=frames` 会直接报 unsupported；
   * 但同一份文件引擎的转封装流 + 浏览器 MSE 解码器可以正常播放（`ctx.mse`）。
   * 因此这里先降级到 MSE 续播，不再把「引擎没有返回流元信息」这种无信息量的
   * 通用错误甩给用户；只有在 MSE 也不可用/也失败时才把真实原因显示出来。
   */
  function failFrames (message) {
    const canFallback = state.ctx && state.ctx.mse && mseSupported() && !frameFallbackUsed
    if (canFallback) {
      frameFallbackUsed = true
      console.warn('[Lerxu] 引擎解码播放失败，改用浏览器解码（MSE）继续:', message)
      const resumeAt = Math.max(0, Number(frames.position) || 0)
      stopFrames()
      // 降级到 MSE 后画面由 <video> 呈现，补上兜底滤镜
      applyColorEnhance()
      if (resumeAt > 0) {
        mse.targetSec = resumeAt
      }
      const abs = resumeAt + (Number(state.fileOrigin) || 0)
      startEngine(abs).catch((e) => {
        playbackFailed(`启动失败：${e && e.message ? e.message : e}`)
      })
      return
    }
    playbackFailed(message)
  }

  function onDirectMessage (ev) {
    const m = ev && ev.data ? ev.data : {}
    if (m.type === 'playhead') {
      try { ipcRenderer.send(CH.ENGINE_PLAYHEAD, m.data) } catch (_) {}
      return
    }
    if (m.type === 'meta') {
      if (!frames.active || m.id !== frames.generation) return
      if (!applyFramesMeta(m.meta)) {
        try { directWorker?.postMessage({ type: 'stop' }) } catch (_) {}
      }
      return
    }
    if (m.type === 'packet') {
      if (!frames.active || m.id !== frames.generation) {
        if (m.kind === window.LerxuFrames.KIND_VIDEO) recycleDirectBuffer(m.id, m.data)
        else recycleDirectBuffer(m.id, m.data)
        return
      }
      const payload = new Uint8Array(m.data)
      if (m.kind === window.LerxuFrames.KIND_AUDIO) {
        frames.audioPackets += 1
        if (frames.audio) {
          try {
            if (frames.audio.push(payload, m.a, m.b, m.ptsUs)) {
              frames.audioSamples += (payload.byteLength >> 1) / Math.max(1, m.b)
            }
          } catch (e) {
            console.warn('[Lerxu] 音频排进输出失败:', e && e.message ? e.message : e)
            frames.audio = null
          }
        }
        recycleDirectBuffer(m.id, m.data)
      } else {
        pushFrame({ width: m.a, height: m.b, ptsUs: m.ptsUs, nv12: payload, direct: m.id })
      }
      if (!frames.started) maybeStartPlayback()
      return
    }
    if (m.type === 'end') {
      if (frames.active && m.id === frames.generation) {
        frames.eof = true
        if (!frames.started) maybeStartPlayback()
      }
      return
    }
    if (m.type === 'error') {
      if (frames.active && m.id === frames.generation) {
        failFrames(`帧流中断：${m.message || '引擎错误'}`)
      }
    }
  }

  function startDirectFrames (gen, startAt) {
    const spec = state.ctx && state.ctx.direct
    if (!spec || !spec.bin) return false
    const worker = ensureDirectWorker()
    let seek = 0
    if (Number(startAt) > 0) {
      seek = Math.max(0, (Number(startAt) || 0) + (Number(state.fileOrigin) || 0))
    }
    worker.postMessage({ type: 'open', id: gen, spec, seek })
    return true
  }

  /** 首批视频帧到位后的起播收尾（HTTP 与直连两条取流路共用）。 */
  function maybeStartPlayback () {
    if (frames.started) return
    // 正常起播等 12 帧预缓冲；暂停状态（含拖动进度条预览）第一帧到手就先画出来停住，
    // 这样拖动时画面能实时跟着指针变化，不用等松开
    if (frames.hasVideo && (frames.queue.length >= FRAME_PREBUFFER || (frames.eof && frames.queue.length > 0) || (frames.queue.length > 0 && !frames.autoPlay))) {
      frames.started = true
      // 第一帧到位就先画出来再开播：比"黑屏等时钟"舒服
      const f = frames.queue[0]
      frames.queue.splice(0, 1)
      frames.renderer.draw(f)
      releaseFrame(f)
      frames.position = Math.max(0, f.ptsUs / 1e6 - (state.fileOrigin || 0))
      frames.waitingSince = 0
      hideLoading()
      warmBarPreview()
      try {
        // 画面尺寸用**实测**的第一帧报给宿主（窗口据此裁黑边）
        ipcRenderer.send(CH.METADATA, {
          duration: frames.duration,
          timelineOffset: state.fileOrigin || 0,
          width: f.width,
          height: f.height
        })
      } catch (_) {}
      render()
      // 只在**用户本来就想播**时才自动开播（见 [frames.autoPlay]）：暂停状态下
      // 拖了进度条 / 换了流，就该把这一帧画出来停住，而不是替他按播放键。
      if (frames.autoPlay) {
        T.play()
      } else {
        applyControlsHidden(false)
      }
    } else if (!frames.hasVideo && frames.audioPackets > 0) {
      if (!frames.audio) {
        playbackFailed('这台设备没有可用的音频输出，放不了这个文件')
        return
      }
      frames.started = true
      frames.waitingSince = 0
      hideLoading()
      try {
        // 纯音频没有画面尺寸可报（宿主那边宽高为 0 即不动窗口）
        ipcRenderer.send(CH.METADATA, {
          duration: frames.duration,
          timelineOffset: state.fileOrigin || 0,
          width: 0,
          height: 0
        })
      } catch (_) {}
      render()
      // 与视频那一支同一个门控（见 [frames.autoPlay]）
      if (frames.autoPlay) {
        T.play()
      } else {
        applyControlsHidden(false)
      }
    }
  }

  /**
   * 开一条帧流：`startAt` 是**相对文件开头**的秒数。
   *
   * seek 也走这里（与 MSE 一样：引擎那边重启一条流最干净）。
   */
  async function startFrames (startAt, opts = {}) {
    const ctx = state.ctx
    if (!ctx || !window.LerxuFrames) {
      return
    }
    const quiet = !!(opts && opts.quiet)
    stopFrames(quiet)
    const gen = ++frames.generation
    frames.active = true
    frames.paused = true
    frames.paceInit = false
    frames.resyncHold = false
    frames.queue = []
    frames.position = Math.max(0, Number(startAt) || 0)
    frames.clockPtsUs = (frames.position + (state.fileOrigin || 0)) * 1e6
    frames.clockAt = performance.now()
    frames.canvas = $('framesCanvas')
    // 画布与非画布都等**元信息**到了再定：纯音频流没有视频轨，不该建 WebGL、
    // 也不该把画布露出来（那是黑屏；音频模式的封面面板要占着那块地方）。
    frames.hasVideo = false
    frames.eof = false
    frames.started = false
    frames.audioPackets = 0
    frames.waitingSince = 0
    if (frames.waitingTimer) {
      clearTimeout(frames.waitingTimer)
      frames.waitingTimer = 0
    }
    if (!quiet) {
      showLoading('正在打开…')
    } else if (frames.autoPlay) {
      // 静默 seek（拖完进度条）不立刻闪遮罩；若新位置数据迟迟不到，
      // 等一小会儿再显示"正在缓冲…"（BT 边下边播时会带上下载进度）。
      const waitGen = gen
      frames.waitingTimer = setTimeout(() => {
        frames.waitingTimer = 0
        if (waitGen === frames.generation && frames.active && frames.autoPlay && !frames.started) {
          showLoading('正在缓冲…')
        }
      }, 350)
    }

    // 音频输出（引擎解好的 PCM 由这里放出来；它同时是主时钟）
    try {
      frames.audio = frames.audio || window.LerxuFrames.createAudioOutput()
      frames.audio.reset()
      // 音量/静音是用户当前的设定：新流要按它来（增益节点上生效）
      frames.audio.setVolume(state.volume, state.muted)
      frames.audio.setRate(state.speed)
      frames.audioSamples = 0
    } catch (e) {
      frames.audio = null
      console.warn('[Lerxu] 音频输出起不来（只出画面）:', e && e.message ? e.message : e)
    }

    // 直连帧流（Worker 起引擎）：有启动规格就不走 HTTP / 主进程 / NetworkService
    if (startDirectFrames(gen, startAt)) {
      return
    }

    const controller = new AbortController()
    frames.controller = controller
    let res = null
    try {
      res = await fetch(ctx.src, { signal: controller.signal, cache: 'no-store' })
    } catch (e) {
      if (gen === frames.generation) {
        failFrames(`取不到引擎的帧流：${e && e.message ? e.message : e}`)
      }
      return
    }
    if (gen !== frames.generation) {
      return
    }
    if (!res.ok) {
      let why = ''
      try {
        why = (await res.text()).trim()
      } catch (_) {}
      failFrames(why || `引擎拒绝了这次播放（HTTP ${res.status}）`)
      return
    }

    // 元信息在**响应头**里（`EnginePlayer` 把 API 返回的 meta 放进了
    // `X-Lerxu-Meta`），body 从第一个字节起就是包流 —— 和 MSE 那条路同一个读法。
    // 别去 body 里找"元信息行"：它不在那儿（踩过：那样第一行会拿包流的魔数当 JSON 解）。
    const meta = metaFromResponse(res)
    if (!meta || !meta.mime) {
      failFrames('引擎没有给出帧流元信息，无法开始播放')
      return
    }
    if (!applyFramesMeta(meta)) {
      return
    }

    const reader = res.body.getReader()
    const HEADER = window.LerxuFrames.HEADER_BYTES
    const MAGIC = window.LerxuFrames.MAGIC
    // 按块排队解析包流：一帧 NV12 是 3.1 MB，HTTP 每块只有 256 KB 左右，
    // 之前每来一块就把"已累积的整帧 + 新块"重新拷成一个大 Uint8Array（一帧
    // 反复拷贝十几次，O(n²)），解析循环能把渲染线程吃掉三成 CPU。现在只在
    // 凑够一个完整包时拼接一次 payload。
    const parts = []
    let partsLen = 0
    const peekHeader = () => {
      const out = new Uint8Array(HEADER)
      let off = 0
      for (let i = 0; i < parts.length && off < HEADER; i++) {
        const part = parts[i]
        const take = Math.min(part.length, HEADER - off)
        out.set(part.subarray(0, take), off)
        off += take
      }
      return out
    }
    const dropHead = (n) => {
      let left = n
      while (left > 0) {
        const first = parts[0]
        if (first.length <= left) {
          parts.shift()
          partsLen -= first.length
          left -= first.length
        } else {
          parts[0] = first.subarray(left)
          partsLen -= left
          left = 0
        }
      }
    }
    const takeBytes = (n) => {
      if (n === 0) return new Uint8Array(0)
      const first = parts[0]
      if (first && first.length >= n) {
        let out
        if (first.length === n) {
          parts.shift()
          out = first
        } else {
          parts[0] = first.subarray(n)
          out = first.subarray(0, n)
        }
        partsLen -= n
        return out
      }
      const out = n >= 65536 ? acquireNv12(n) : new Uint8Array(n)
      let off = 0
      while (off < n) {
        const part = parts[0]
        const take = Math.min(part.length, n - off)
        out.set(part.subarray(0, take), off)
        off += take
        if (take === part.length) parts.shift()
        else parts[0] = part.subarray(take)
      }
      partsLen -= n
      return out
    }
    try {
      for (;;) {
        // 消费端还有余量才继续读（见上面"读入侧的预算"）
        while (!canReadMore(gen)) {
          if (gen !== frames.generation) {
            break
          }
          await sleep(30)
        }
        if (gen !== frames.generation) {
          break
        }
        const { done, value } = await reader.read()
        if (done || gen !== frames.generation) {
          break
        }
        if (!value || !value.length) {
          continue
        }
        parts.push(value)
        partsLen += value.length
        while (partsLen >= HEADER) {
          const head = peekHeader()
          const hv = new DataView(head.buffer, head.byteOffset, HEADER)
          if (hv.getUint32(0, false) !== MAGIC) {
            failFrames('引擎的输出流错位了（不是帧/音频包流）')
            return
          }
          const kind = hv.getUint32(4, true)
          const a = hv.getUint32(8, true)
          const b = hv.getUint32(12, true)
          const ptsUs = Number(hv.getBigInt64(16, true))
          const len = hv.getUint32(24, true)
          if (partsLen < HEADER + len) {
            break // 半个包：等下一块
          }
          dropHead(HEADER)
          const payload = takeBytes(len)
          if (kind === window.LerxuFrames.KIND_AUDIO) {
            frames.audioPackets += 1
            if (frames.audio) {
              try {
                if (frames.audio.push(payload, a, b, ptsUs)) {
                  frames.audioSamples += (payload.byteLength >> 1) / Math.max(1, b)
                }
              } catch (e) {
                // 音频失败不该带走画面：记一笔，继续放画面
                console.warn('[Lerxu] 音频排进输出失败:', e && e.message ? e.message : e)
                frames.audio = null
              }
            }
            continue
          }
          pushFrame({ width: a, height: b, ptsUs, nv12: payload })
        }
        // 起播：有视频等第一帧，纯音频等第一个音频包 —— 两种流各等各的，
        // 不能都等视频帧（纯音频永远等不到，那就是"一直黑屏/不出声"）
        maybeStartPlayback()
      }
      // 引擎把这条流发完了：片尾判据（见 tickFrames）要用它
      if (gen === frames.generation) {
        frames.eof = true
      }
    } catch (e) {
      if (gen === frames.generation && e && e.name !== 'AbortError') {
        failFrames(`帧流中断：${e.message}`)
      }
    }
  }

  /**
   * 应用引擎给的帧流元信息（时长 / 有没有视频轨 / 时间轴原点 / 声音缺失的说明）。
   *
   * @returns {boolean} 能不能继续播（画不了帧 = false，调用方要收手）
   */
  function applyFramesMeta (meta) {
    const start = (Number(meta.timelineOffsetUs) || 0) / 1e6
    if (state.fileOrigin === null) {
      state.fileOrigin = start
    }
    if (Number(meta.durationSecs) > 0) {
      frames.duration = Number(meta.durationSecs)
    }
    pendingEndPts = 0
    frames.hasVideo = (meta.tracks || []).some((t) => t && t.kind === window.LerxuFrames.KIND_VIDEO)
    if (frames.hasVideo) {
      frames.canvas.classList.remove('is-hidden')
      try {
        frames.renderer = frames.renderer || window.LerxuFrames.createRenderer(frames.canvas)
        applyColorEnhance()
      } catch (e) {
        playbackFailed(`这台设备画不了引擎出的帧：${e && e.message ? e.message : e}`)
        return false
      }
    }
    // 有画面却没有声音：**只在"文件有音频、但引擎解不了"时说一句**（悄悄没声音是最难
    // 排查的那种失败）。文件本来就没有音轨的不提示 —— 静音视频是正常的；引擎那句
    // "画面由引擎解码（NV12 帧流）…"是内部措辞，也不显示（见 [audioNoteText]）。
    // 提示会自己消失：早先它常驻在画面中间，用户点名"不该一直显示"。
    if (frames.hasVideo && !meta.audio) {
      if (meta.note) {
        console.warn(`[Lerxu] 这条流没有音频（引擎说明）：${meta.note}`)
      }
      showToast(audioNoteText(meta.note), TOAST_NOTICE_MS)
    }
    render()
    return true
  }

  /** 收掉帧流：中止取流、停时钟、隐藏画布（keepCanvas=true 时保留上一帧，拖动预览用）。 */
  function stopFrames (keepCanvas = false) {
    frames.generation += 1
    frames.active = false
    frames.paused = true
    if (frames.raf) {
      cancelAnimationFrame(frames.raf)
      frames.raf = 0
    }
    if (frames.controller) {
      try {
        frames.controller.abort()
      } catch (_) {}
      frames.controller = null
    }
    clearFrameQueue()
    frames.hasVideo = false
    frames.eof = false
    frames.started = false
    frames.audioPackets = 0
    frames.waitingSince = 0
    if (frames.waitingTimer) {
      clearTimeout(frames.waitingTimer)
      frames.waitingTimer = 0
    }
    if (frames.audio) {
      frames.audio.reset()
    }
    if (frames.canvas && !keepCanvas) {
      frames.canvas.classList.add('is-hidden')
    }
    // 直连帧流：让 Worker 收掉当前引擎子进程（seek / 换文件 / 关页都要）。
    if (directWorker) {
      try { directWorker.postMessage({ type: 'stop' }) } catch (_) {}
    }
  }

  window.addEventListener('beforeunload', () => {
    try { directWorker?.postMessage({ type: 'stop' }) } catch (_) {}
    try { barPreview.worker?.postMessage({ type: 'close' }) } catch (_) {}
  })

  /** 首次交互时唤醒音频上下文（浏览器的自动播放策略要求手势）。 */
  function wakeAudio () {
    // 暂停中（含正在拖动进度条）不能因为一次 pointerdown 就把音频恢复出来
    if (frames.active && frames.audio && !frames.paused && state.scrubbing === null) {
      frames.audio.resume()
    }
  }
  document.addEventListener('pointerdown', wakeAudio)
  document.addEventListener('keydown', wakeAudio)

  // ── 加载一个文件 ────────────────────────────────────────────────

  function load (ctx) {
    state.ctx = ctx || null
    closeMenus()
    hideToast()
    resetBarPreview()
    state.dataState = null
    applyState(null)
    // 换文件时把上一份字幕、在线搜索结果和拖动状态清干净
    state.scrubbing = null
    document.body.classList.remove('is-scrubbing')
    state.subtitleTracks = []
    state.activeSubtitleId = ''
    state.subtitleLastId = ''
    state.onlineSubtitles = { status: 'idle', results: [], message: '', sessionId: '', loadingId: '' }
    lastSubtitleText = null
    const subtitleLayer = $('subtitleLayer')
    if (subtitleLayer) {
      subtitleLayer.innerHTML = ''
      subtitleLayer.classList.remove('is-visible')
    }
    if (!ctx || !ctx.src) {
      state.danmaku = null
      syncDanmakuVisibility()
      buildSettingsPop()
      renderSubtitleButton(false)
      showLoading('没有可播放的文件')
      return
    }
    // 弹幕：会话携带的弹幕事件（主进程从缓存/弹幕文件解析好），换文件时重置开关；
    // 按事件时间重新排版（忽略缓存里可能过时的字号/速度/轨道）
    state.danmaku = ctx.danmaku && Array.isArray(ctx.danmaku.events) && ctx.danmaku.events.length > 0
      ? layoutDanmakuEvents(ctx.danmaku.events)
      : null
    state.danmakuEnabled = true
    buildSettingsPop()

    const isAudio = ctx.kind === 'audio'
    document.body.classList.toggle('is-audio', isAudio)
    document.title = ctx.name || 'Lerxu 播放器'
    $('playerTitle').textContent = ctx.name || '播放器'
    $('audioTitle').textContent = (ctx.meta && ctx.meta.title) || ctx.name || '未知标题'
    $('audioArtist').textContent = (ctx.meta && ctx.meta.artist) || ''
    $('audioAlbum').textContent = (ctx.meta && ctx.meta.album) || ''
    if (ctx.meta && ctx.meta.cover) {
      $('cover').src = ctx.meta.cover
      $('cover').style.display = 'block'
      $('coverFallback').style.display = 'none'
    } else {
      $('cover').removeAttribute('src')
      $('cover').style.display = 'none'
      $('coverFallback').style.display = 'block'
    }

    $('subtitleBtn').style.display = isAudio ? 'none' : ''
    applySpeed(1)
    renderSpeedBtn(1)

    showLoading('正在打开…')
    renderVolume()
    render()
    renderSubtitleButton(!!state.danmaku)
    syncDanmakuVisibility()
    buildSpeedMenu()
    // 换文件：先把上一条流收掉（MSE 与出帧两条都收），免得两路数据同时在喂
    stopEngine()
    stopFrames()
    // 换文件后同步一次色彩增强：引擎帧路径走 WebGL，兜底路径走 <video> 滤镜
    applyColorEnhance()
    frameFallbackUsed = false
    // 换文件 = **新的**一条流，用户点开它就是想看 ⇒ 自动开播。
    // （与"暂停中拖进度条"相反：那条走 [frames.autoPlay] 继承暂停意图，见自动起播处）
    frames.autoPlay = true
    if (ctx.frames && window.LerxuFrames) {
      // 引擎出帧：视频由引擎解码，这里只负责把帧画到 canvas 上
      startFrames(0).catch((e) => {
        playbackFailed(`启动失败：${e && e.message ? e.message : e}`)
      })
    } else if (ctx.mse && mseSupported()) {
      // 引擎供流：容器解析 / 边等边读 / 转封装在引擎里，这里用 MSE 喂解码器
      startEngine(0).catch((e) => {
        playbackFailed(`启动失败：${e && e.message ? e.message : e}`)
      })
    } else {
      media.src = ctx.src
      media.load()
    }
    reportProgress(true)
    wakeControls()
    if (!isAudio) startOnlineSubtitleSearch(false)
  }

  // ── 事件绑定 ────────────────────────────────────────────────────

  $('playBtn').addEventListener('click', (e) => {
    // 阻止继续冒泡到舞台的"单击画面播放/暂停"：播放键自己切完状态后，
    // 舞台若再收到同一次点击就会在 220ms 后把状态切回去。
    e.stopPropagation()
    if (!state.ctx) return
    // 同一次物理点击只切换一次（见 TOGGLE_LOCK_MS）：切换语义下，派发两遍 = 切两次 =
    // 回到原状，用户看到的就是"点了没反应"。
    if (e.timeStamp - state.lastToggleAt < TOGGLE_LOCK_MS) {
      wakeControls()
      return
    }
    state.lastToggleAt = e.timeStamp
    if (T.paused) {
      T.play()
      showPlayPauseToast(ICONS.play)
    } else {
      T.pause()
      showPlayPauseToast(ICONS.pause)
    }
    wakeControls()
  })

  $('muteBtn').addEventListener('click', (e) => {
    e.stopPropagation()
    state.muted = !state.muted
    renderVolume()
    showToast(state.muted ? '已静音' : '取消静音')
    wakeControls()
  })

  const speedBtnEl = $('speedBtn')
  const subtitleBtnEl = $('subtitleBtn')
  const speedMenuEl = $('speedMenu')
  const subtitleMenuEl = $('subtitleMenu')

  function openSpeedMenu () {
    cancelMenuClose()
    subtitleMenuEl.classList.remove('is-open')
    buildSpeedMenu()
    speedMenuEl.classList.add('is-open')
    positionMenu(speedMenuEl, speedBtnEl)
  }

  function openSubtitleMenu () {
    cancelMenuClose()
    speedMenuEl.classList.remove('is-open')
    buildSubtitleMenu()
    subtitleMenuEl.classList.add('is-open')
    positionMenu(subtitleMenuEl, subtitleBtnEl)
  }

  // 倍速 / 字幕弹窗：悬停按钮或弹窗即打开，移开后延迟收起；点击不再切换开合
  speedBtnEl.addEventListener('pointerenter', () => {
    openSpeedMenu()
    wakeControls()
  })
  speedBtnEl.addEventListener('pointerleave', (e) => {
    const to = e.relatedTarget
    if (to && to.closest && to.closest('.btn, .hover-pop-wrap')) {
      cancelMenuClose()
      speedMenuEl.classList.remove('is-open')
    } else {
      scheduleMenuClose(speedMenuEl, speedBtnEl)
    }
  })
  speedBtnEl.addEventListener('click', (e) => {
    e.stopPropagation()
    if (!speedMenuEl.classList.contains('is-open')) openSpeedMenu()
    wakeControls()
  })
  speedMenuEl.addEventListener('pointerenter', () => {
    cancelMenuClose()
    wakeControls()
  })
  speedMenuEl.addEventListener('pointerleave', () => {
    cancelMenuClose()
    if (!speedBtnEl.matches(':hover')) speedMenuEl.classList.remove('is-open')
  })

  subtitleBtnEl.addEventListener('pointerenter', () => {
    openSubtitleMenu()
    wakeControls()
  })
  subtitleBtnEl.addEventListener('pointerleave', (e) => {
    const to = e.relatedTarget
    if (to && to.closest && to.closest('.btn, .hover-pop-wrap')) {
      cancelMenuClose()
      subtitleMenuEl.classList.remove('is-open')
    } else {
      scheduleMenuClose(subtitleMenuEl, subtitleBtnEl)
    }
  })
  subtitleBtnEl.addEventListener('click', (e) => {
    e.stopPropagation()
    if (!subtitleMenuEl.classList.contains('is-open')) openSubtitleMenu()
    wakeControls()
  })
  subtitleMenuEl.addEventListener('pointerenter', () => {
    cancelMenuClose()
    wakeControls()
  })
  subtitleMenuEl.addEventListener('pointerleave', () => {
    cancelMenuClose()
    if (!subtitleBtnEl.matches(':hover')) subtitleMenuEl.classList.remove('is-open')
  })

  // 移到其它控件上时立即收起已展开的倍速/字幕弹窗，不拖到延迟计时器。
  // 注意：不能把 #barHit 算进来——菜单在按钮上方，鼠标向上移向菜单时会先经过
  // 进度条热区，立即 closeMenus 会把菜单关掉，导致永远悬停不上去。
  for (const el of [$('playBtn'), $('fullBtn')]) {
    if (el) el.addEventListener('pointerenter', closeMenus)
  }

  $('settingsBtn').addEventListener('click', (e) => {
    e.stopPropagation()
    positionHoverPop($('settingsPop'), $('settingsWrap'))
    wakeControls()
  })
  $('settingsBtn').addEventListener('focus', () => {
    positionHoverPop($('settingsPop'), $('settingsWrap'))
  })

  for (const id of ['audioWrap', 'settingsWrap']) {
    const wrap = $(id)
    if (!wrap) continue
    wrap.addEventListener('pointerenter', () => {
      if (id === 'settingsWrap') positionHoverPop($('settingsPop'), wrap)
      closeMenus()
      wakeControls()
    })
  }

  $('fullBtn').addEventListener('click', (e) => {
    e.stopPropagation()
    toggleFullscreen()
    wakeControls()
  })

  // ── 顶部窗口控制（无边框窗口，自己画；与底部控制栏同一条生命周期）──

  $('tbMinBtn').addEventListener('click', () => {
    sendWindowControl('minimize')
  })
  $('tbMaxBtn').addEventListener('click', () => {
    sendWindowControl('toggle-maximize')
  })
  $('tbCloseBtn').addEventListener('click', () => {
    sendWindowControl('close')
  })
  $('titleDrag').addEventListener('dblclick', () => {
    sendWindowControl('toggle-maximize')
  })

  /**
   * 窗口控制走主进程统一的窗口管理通道（`native:window-action`），并订阅
   * `native:window-state` 同步最大化/还原图标；macOS 原生红绿灯显隐仍走播放器的
   * `player:window-control`（见 applyControlsHidden）。
   */
  function sendWindowControl (action) {
    try {
      ipcRenderer.invoke('native:window-action', action).catch(() => {})
    } catch (_) {}
  }

  /** 让最大化/还原图标与窗口真实状态同步（主窗口同一套信号）。 */
  function applyWindowState (state) {
    const maximized = !!(state && state.maximized)
    const btn = $('tbMaxBtn')
    if (!btn) return
    btn.innerHTML = maximized ? ICONS.winRestore : ICONS.winMax
    const label = maximized ? '还原' : '最大化'
    btn.title = label
    btn.setAttribute('aria-label', label)
  }

  ipcRenderer.on('native:window-state', (_e, state) => applyWindowState(state))
  ipcRenderer.invoke('native:window-state').then(applyWindowState).catch(() => {})

  // 点击画面/空白处收起弹窗；但点在弹窗自己身上（空白处、滚动条、标题栏留白等）不算"点外面"，
  // 不能把弹窗关掉 —— 只有带动作的条目（选中字幕、点倍速项等）才在自己的处理里主动收起
  document.addEventListener('click', (e) => {
    const t = e.target
    if (t && t.closest && t.closest('.menu')) return
    closeMenus()
  })

  function toggleFullscreen () {
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {})
    } else {
      document.documentElement.requestFullscreen().catch(() => {})
    }
  }

  document.addEventListener('fullscreenchange', () => {
    const full = !!document.fullscreenElement
    $('fullBtn').innerHTML = full ? ICONS.exitFull : ICONS.full
    if (state.ctx) {
      showToast(full ? '全屏' : '退出全屏')
    }
  })

  // 单击画面：播放/暂停；双击：全屏（用一个短延时分流）
  let clickTimer = null
  stage.addEventListener('click', (e) => {
    // 控制栏内任何点击都不该落到"点画面播放/暂停"：既按 target 判断，
    // 也按事件原始传播路径判断（控件若在 click 中重绘、target 被移出 DOM，
    // 单看 target.closest 会误判成点在画面上，于是 220ms 后又把播放状态切回去）。
    const path = typeof e.composedPath === 'function' ? e.composedPath() : []
    if (controls.contains(e.target) || path.includes(controls) || (e.target.closest && e.target.closest('#controls'))) {
      return
    }
    if (e.target.closest('#audioPane') && !document.body.classList.contains('is-audio')) {
      return
    }
    if (clickTimer) {
      clearTimeout(clickTimer)
      clickTimer = null
      toggleFullscreen()
      return
    }
    clickTimer = setTimeout(() => {
      clickTimer = null
      if (!state.ctx) return
      // 走 T（播放头访问器）而不是直接读 `<video>`：引擎解码那条路上没有 `<video>`
      if (T.paused) {
        T.play()
        showPlayPauseToast(ICONS.play)
      } else {
        T.pause()
        showPlayPauseToast(ICONS.pause)
      }
      wakeControls()
    }, 220)
  })

  // ── 进度条拖动 ──────────────────────────────────────────────────

  function ratioFromEvent (e, el) {
    const rect = el.getBoundingClientRect()
    const x = Math.max(0, Math.min(rect.width, e.clientX - rect.left))
    return rect.width > 0 ? x / rect.width : 0
  }

  // 拖动进度条：拖动期间暂停音频，并按节流把画面实时 seek 到指针位置
  const SCRUB_PREVIEW_MS = 140
  let scrubPreviewTimer = 0
  let scrubPreviewBusy = false
  let scrubPreviewLastAt = 0
  let scrubPreviewLastTarget = -1
  let scrubResumeAfter = false

  function cancelScrubPreviewTimer () {
    if (scrubPreviewTimer) {
      clearTimeout(scrubPreviewTimer)
      scrubPreviewTimer = 0
    }
  }

  function requestScrubPreview (force) {
    if (!frames.active || !state.ctx || state.scrubbing === null || !(T.duration > 0)) return
    const now = performance.now()
    const wait = force ? 0 : Math.max(0, SCRUB_PREVIEW_MS - (now - scrubPreviewLastAt))
    if (scrubPreviewBusy || wait > 0) {
      if (!scrubPreviewTimer) {
        scrubPreviewTimer = setTimeout(() => {
          scrubPreviewTimer = 0
          requestScrubPreview(true)
        }, scrubPreviewBusy ? 20 : wait)
      }
      return
    }
    cancelScrubPreviewTimer()
    const target = state.scrubbing
    scrubPreviewBusy = true
    scrubPreviewLastAt = now
    scrubPreviewLastTarget = target
    Promise.resolve(seekTo(target, { quiet: true }))
      .catch(() => {})
      .then(() => {
        scrubPreviewBusy = false
        if (state.scrubbing !== null && Math.abs(state.scrubbing - scrubPreviewLastTarget) > 0.05) {
          requestScrubPreview(false)
        }
      })
  }

  function finishScrubSeek (target, resume) {
    if (scrubPreviewBusy) {
      // 等当前预览 seek 发起完成后再做最终 seek，避免旧的预览结果覆盖落点
      setTimeout(() => finishScrubSeek(target, resume), 20)
      return
    }
    frames.autoPlay = !!resume
    // 拖动结束的落点同样静默切换流，不闪“正在打开”遮罩
    seekTo(target, { quiet: true })
    if (resume && !frames.active) {
      try { media.play().catch(() => {}) } catch (_) {}
    }
  }

  const barHit = $('barHit')
  barHit.addEventListener('pointerenter', (e) => {
    barHover = true
    updateBarTip(ratioFromEvent(e, $('barTrack')), true)
    drawProgressBar()
    wakeControls()
  })
  barHit.addEventListener('pointerleave', () => {
    barHover = false
    if (state.scrubbing === null) hideBarTip()
    drawProgressBar()
  })
  barHit.addEventListener('pointerdown', (e) => {
    // 时长从 T 取：引擎解码那条路上 `<video>` 没有 duration（它没加载任何 src）
    if (!state.ctx || !(T.duration > 0)) return
    barHit.setPointerCapture(e.pointerId)
    // 记住拖动前是否正在播放；拖动期间先暂停，松手后再按原状态恢复
    scrubResumeAfter = !T.paused
    T.pause()
    scrubPreviewLastAt = 0
    scrubPreviewLastTarget = -1
    cancelScrubPreviewTimer()
    state.scrubbing = 0
    document.body.classList.add('is-scrubbing')
    // 拖动时主画面会实时跳到目标帧（精确预览），不必再叠一张可能滞后的缩略图
    cancelBarPreviewRequest()
    clearBarTipThumb()
    onScrubMove(e)
    e.preventDefault()
  })
  barHit.addEventListener('pointermove', (e) => {
    if (state.scrubbing === null) {
      updateBarTip(ratioFromEvent(e, $('barTrack')), true)
      drawProgressBar()
      return
    }
    onScrubMove(e)
  })
  barHit.addEventListener('pointerup', (e) => {
    if (state.scrubbing === null) return
    const target = state.scrubbing
    const resume = scrubResumeAfter
    scrubResumeAfter = false
    cancelScrubPreviewTimer()
    state.scrubbing = null
    document.body.classList.remove('is-scrubbing')
    if (barHover) {
      updateBarTip(ratioFromEvent(e, $('barTrack')), true)
    } else {
      hideBarTip()
    }
    drawProgressBar()
    finishScrubSeek(target, resume)
    wakeControls()
  })
  barHit.addEventListener('pointercancel', () => {
    const resume = scrubResumeAfter
    scrubResumeAfter = false
    cancelScrubPreviewTimer()
    state.scrubbing = null
    document.body.classList.remove('is-scrubbing')
    if (barHover) {
      updateBarTip(barHoverPct / 100, true)
    } else {
      hideBarTip()
    }
    drawProgressBar()
    if (resume) {
      frames.autoPlay = true
      if (frames.active) T.play()
      else { try { media.play().catch(() => {}) } catch (_) {} }
    }
  })

  window.addEventListener('pointermove', (e) => {
    lastPointerX = e.clientX
    lastPointerY = e.clientY
    if (!barHover) kickBarPreviewWarm()
  }, { passive: true })

  function onScrubMove (e) {
    const r = ratioFromEvent(e, $('barTrack'))
    const dur = T.duration
    state.scrubbing = r * dur
    updateBarTip(r, true)
    render()
    requestScrubPreview(false)
  }

  if (typeof ResizeObserver === 'function') {
    const barObserver = new ResizeObserver(() => drawProgressBar())
    barObserver.observe($('barTrack'))
  }

  // ── 音量拖动（竖向弹窗：自下而上映射） ────────────────────────────

  let volDragging = false
  const volumeHit = $('volumeHit')
  function applyVolumeFromEvent (e) {
    const rect = volTrack.getBoundingClientRect()
    const y = Math.max(0, Math.min(rect.height, rect.bottom - e.clientY))
    const r = rect.height > 0 ? y / rect.height : 0
    state.volume = Math.max(0, Math.min(1, r))
    if (state.volume > 0) {
      state.muted = false
    }
    renderVolume()
  }
  const volTrack = $('volumeTrack')
  volumeHit.addEventListener('pointerdown', (e) => {
    volDragging = true
    volumeHit.setPointerCapture(e.pointerId)
    document.body.classList.add('is-vol-dragging')
    applyVolumeFromEvent(e)
    e.preventDefault()
  })
  volumeHit.addEventListener('pointermove', (e) => {
    if (volDragging) applyVolumeFromEvent(e)
  })
  volumeHit.addEventListener('pointerup', () => {
    volDragging = false
    document.body.classList.remove('is-vol-dragging')
  })
  volumeHit.addEventListener('pointercancel', () => {
    volDragging = false
    document.body.classList.remove('is-vol-dragging')
  })

  // 鼠标悬停在音量弹窗上时，上下滚动滚轮调整音量（滚轮上=增大）
  $('audioPop').addEventListener('wheel', (e) => {
    let dy = e.deltaY
    if (e.deltaMode === 1) dy *= 32
    else if (e.deltaMode === 2) dy *= 400
    if (!dy) return
    e.preventDefault()
    e.stopPropagation()
    const delta = Math.max(-0.1, Math.min(0.1, -dy / 2000))
    const next = Math.max(0, Math.min(1, Math.round((state.volume + delta) * 100) / 100))
    if (next === state.volume && !state.muted) return
    state.volume = next
    if (next > 0) state.muted = false
    renderVolume()
    wakeControls()
  }, { passive: false })

  // ── 媒体事件 ────────────────────────────────────────────────────

  media.addEventListener('loadedmetadata', () => {
    hideLoading()
    render()
    wakeControls()
    // 把播放器**实测**到的时长与画面尺寸报给宿主：
    // 它比"打开时猜的"准，也是窗口能否做到无黑边的关键（任何能播的格式都覆盖，
    // 不依赖宿主去解析各种容器的元数据）。
    try {
      ipcRenderer.send(CH.METADATA, {
        duration: Number.isFinite(media.duration) ? media.duration : 0,
        width: media.videoWidth || 0,
        height: media.videoHeight || 0
      })
    } catch (_) {}
  })
  media.addEventListener('timeupdate', () => {
    render()
    reportProgress()
  })
  media.addEventListener('progress', render)
  media.addEventListener('play', () => {
    render()
    wakeControls()
    reportProgress(true)
  })
  media.addEventListener('pause', () => {
    render()
    applyControlsHidden(false)
    if (state.hideTimer) {
      clearTimeout(state.hideTimer)
    }
    reportProgress(true)
  })
  media.addEventListener('seeked', () => reportProgress(true))
  media.addEventListener('ratechange', render)
  media.addEventListener('volumechange', renderVolume)
  // 边下边播的关键反馈：数据还没到（服务端在等下载）时告诉用户是在缓冲
  media.addEventListener('waiting', () => {
    showLoading('正在缓冲…')
  })
  media.addEventListener('playing', () => {
    hideLoading()
  })
  media.addEventListener('canplay', () => {
    hideLoading()
  })
  media.addEventListener('ended', () => {
    render()
    applyControlsHidden(false)
  })
  media.addEventListener('error', () => {
    const code = media.error ? media.error.code : 0
    // 4 = MEDIA_ERR_SRC_NOT_SUPPORTED。两种内核的成因不同，分开说：
    //   · 引擎供流（MSE）：多半是数据还没到 / 缓冲被清空，可以等一等；
    //   · 直接播放：容器或编码不在浏览器的支持面里（这正是改用引擎要解决的问题）
    const message = mse.active
      ? '这条引擎流中断了，正在等数据…（如果一直这样，请看后台日志）'
      : (code === 4
          ? '这个文件浏览器无法直接播放（编码不受支持，或还没下载到可播放的数据）'
          : '播放失败')
    showLoading(message)
    render()
    try {
      ipcRenderer.send(CH.ERROR, { code, message })
    } catch (_) {}
  })

  // ── 鼠标活动 / 键盘 ─────────────────────────────────────────────

  stage.addEventListener('mousemove', wakeControls)
  controls.addEventListener('mousemove', wakeControls)
  window.addEventListener('blur', () => {
    if (state.hideTimer) clearTimeout(state.hideTimer)
  })

  document.addEventListener('keydown', (e) => {
    if (e.target && /INPUT|TEXTAREA/.test(e.target.tagName)) return
    switch (e.key) {
      case ' ':
      case 'k':
      case 'K':
        e.preventDefault()
        $('playBtn').click()
        break
      case 'ArrowLeft':
        e.preventDefault()
        seekTo(T.currentTime - (e.altKey ? 1 : 5))
        showToast(e.altKey ? '-1s' : '-5s')
        wakeControls()
        break
      case 'ArrowRight':
        e.preventDefault()
        seekTo(T.currentTime + (e.altKey ? 1 : 5))
        showToast(e.altKey ? '+1s' : '+5s')
        wakeControls()
        break
      case 'ArrowUp':
        e.preventDefault()
        state.volume = Math.min(1, state.volume + 0.05)
        state.muted = false
        renderVolume()
        showToast(`音量 ${Math.round(state.volume * 100)}%`)
        wakeControls()
        break
      case 'ArrowDown':
        e.preventDefault()
        state.volume = Math.max(0, state.volume - 0.05)
        renderVolume()
        showToast(`音量 ${Math.round(state.volume * 100)}%`)
        wakeControls()
        break
      case 'm':
      case 'M':
        $('muteBtn').click()
        break
      case 'f':
      case 'F':
        toggleFullscreen()
        break
      default:
        break
    }
  })

  // ── 启动：拿上下文 ──────────────────────────────────────────────

  $('fullBtn').innerHTML = ICONS.full
  $('playBtn').innerHTML = ICONS.play
  $('muteBtn').innerHTML = ICONS.vol
  $('subtitleBtn').innerHTML = ICONS.subtitle
  $('settingsBtn').innerHTML = ICONS.settings
  renderSpeedBtn(1)
  $('coverFallback').innerHTML = ICONS.music
  $('tbMinBtn').innerHTML = ICONS.winMin
  $('tbMaxBtn').innerHTML = ICONS.winMax
  $('tbCloseBtn').innerHTML = ICONS.winClose
  applyPopupGlass()
  buildSpeedMenu()
  buildSettingsPop()
  renderVolume()
  render()
  requestAnimationFrame(() => {
    drawProgressBar()
    positionHoverPop($('settingsPop'), $('settingsWrap'))
  })

  ipcRenderer.on(CH.OPEN, (_e, session) => load(session))
  ipcRenderer.on(CH.STATE, (_e, dataState) => applyState(dataState))
  ipcRenderer.on(CH.ONLINE_SUBTITLES, (_e, payload) => applyOnlineSubtitleUpdate(payload))
  ipcRenderer.on(CH.CLOSE, () => {
    try { media.pause() } catch (_) {}
    // 关窗要**收掉引擎流**：不然引擎还在读文件、还往这条连接上吐数据
    stopEngine()
  })
  // 弹幕层独立绘制循环（暂停/无弹幕时几乎零开销）
  window.addEventListener('resize', () => {
    danmakuLayer.dirty = true
    drawProgressBar()
    positionHoverPop($('settingsPop'), $('settingsWrap'))
    if ($('speedMenu').classList.contains('is-open')) positionMenu($('speedMenu'), $('speedBtn'))
    if ($('subtitleMenu').classList.contains('is-open')) positionMenu($('subtitleMenu'), $('subtitleBtn'))
  })
  danmakuLayer.raf = requestAnimationFrame(danmakuTick)

  // 系统给了哪些窗口装饰？按主进程回报的**实际形态**决定自己画什么（不猜平台）：
  //   · 有红绿灯（macOS hiddenInset）→ 不画按钮，但保留顶部拖拽条；
  //   · 有原生标题栏（Windows/Linux 默认）→ 顶部那条整个不需要；
  //   · 两者都没有（无边框窗口）→ 拖拽条 + 窗口按钮都自己画。
  ipcRenderer.invoke('app:frame-mode')
    .then((info) => {
      const i = info || {}
      const ownControls = !i.trafficLights && !i.nativeTitleBar
      document.body.classList.toggle('own-window-controls', ownControls)
      document.body.classList.toggle('native-titlebar', !!i.nativeTitleBar)
    })
    .catch(() => {})

  ipcRenderer.invoke(CH.READY)
    .then((session) => {
      if (session) {
        load(session)
      } else {
        showLoading('没有待播放的文件')
      }
    })
    .catch(() => {
      showLoading('没有待播放的文件')
    })
})()
