// 设置页表单的默认值与归一化规则（schema 层，无 Vue/组件依赖）。
// 从 Preference/Basic.vue 抽出，供表单初始化与保存前回读复用；
// 后续按设置域拆分子组件时，各域只引用这里的字段定义。
import { convertCommaToLine } from '@shared/utils'
import { ENGINE_MCP_PORT } from '@shared/constants'
import { cloneDeep } from '@shared/utils/object'

export const normalizeTaskMultiSelectModifier = (value) => {
  const raw = `${value || ''}`.trim().toLowerCase()
  if (!raw) return 'ctrl'

  const tokens = raw
    .split(/[-+]/g)
    .map(s => `${s || ''}`.trim())
    .filter(Boolean)
    .map(t => {
      if (t === 'control') return 'ctrl'
      if (t === 'command') return 'cmd'
      if (t === 'meta') return 'cmd'
      if (t === 'commandorcontrol' || t === 'cmdorctrl') return 'cmdctrl'
      return t
    })

  const modifiers = []
  let key = ''
  tokens.forEach(t => {
    if (t === 'cmdctrl' || t === 'ctrl' || t === 'cmd' || t === 'shift' || t === 'alt') {
      if (!modifiers.includes(t)) modifiers.push(t)
    } else {
      key = t
    }
  })

  const normalized = [...modifiers, key].filter(Boolean).join('-')
  return normalized || 'ctrl'
}

export const normalizeBtIpBanList = (value) => {
  const list = Array.isArray(value)
    ? value
    : `${value || ''}`.split(/[\n,;，；\s]+/g)
  const result = []
  const seen = new Set()
  list.forEach(item => {
    const text = `${item || ''}`.trim()
    if (!text || seen.has(text)) return
    seen.add(text)
    result.push(text)
  })
  return result
}

export const normalizeBtEncryptionMode = (mode, legacyForceEncryption) => {
  if (mode === 'none' || mode === 'adaptive' || mode === 'force') {
    return mode
  }
  if (legacyForceEncryption === true || legacyForceEncryption === 'true') {
    return 'force'
  }
  return 'adaptive'
}

// 连接协议：优先读 bt-connect-protocol；旧配置无此键时按 enable-utp
// 推导（true → both，false → tcp），保证升级后不回退默认值。
export const normalizeBtConnectProtocol = (protocol, legacyEnableUtp) => {
  if (protocol === 'both' || protocol === 'utp' || protocol === 'tcp') {
    return protocol
  }
  return legacyEnableUtp === false ? 'tcp' : 'both'
}

export const BACKGROUND_UI_FROSTED_BLUR_SCOPE_OPTIONS = [
  'date-filter',
  'task-category-select',
  'task-item',
  'preference-card',
  'aside',
  'subnav'
]

export const BACKGROUND_UI_OPACITY_SCOPE_OPTIONS = [
  'date-filter',
  'task-category-select',
  'task-item',
  'preference-card',
  'aside',
  'subnav'
]

export const initForm = (config) => {
  const {
    autoHideWindow,
    btMaxPeers,
    dhtListenPort,
    btEnableLpd,
    enableDht,
    enableDht6,
    enablePeerExchange,
    enableUpnp,
    enableUtp,
    btConnectProtocol,
    listenPort,
    btSaveMetadata,
    diskCache,
    autoPurgeRecord,
    btEncryptionMode,
    btIpBanList,
    dir,
    downloadingFileSuffix,
    engineMaxConnectionPerServer,
    followMetalink,
    followTorrent,
    hideAppMenu,
    keepSeeding,
    stopSeedingAction,
    keepWindowState,
    locale,
    maxConcurrentDownloads,
    maxConnectionPerServer,
    maxOverallDownloadLimit,
    maxOverallUploadLimit,
    speedLimitNormalDownload,
    speedLimitNormalUpload,
    speedLimitLowDownload,
    speedLimitLowUpload,
    newTaskShowDownloading,
    newTaskJumpTarget,
    noConfirmBeforeDeleteTask,
    openAtLogin,
    pauseMetadata,
    resumeAllWhenAppLaunched,
    extensionInterceptAllDownloads,
    extensionSilentDownload,
    extensionSkipFileExtensions,
    extensionExcludeDomains,
    extensionMinFileSize,
    extensionShiftToggleEnabled,
    runMode,
    seedRatio,
    seedTime,
    showProgressBar,
    dateFilterFrosted,
    dateFilterFrostedBlur,
    taskNotification,
    taskCompleteNotifyClickAction,
    showTaskCompletedWindow,
    theme,
    traySpeedometer,
    backgroundType,
    backgroundImage,
    backgroundImageOpacity,
    backgroundImageFrostedBlur,
    backgroundUiOpacity,
    backgroundUiOpacityScope,
    backgroundUiFrostedBlur,
    backgroundUiFrostedBlurScope,
    macNativeTransparent,
    taskDetailDefaultTransparent,
    taskDetailFrostedBlur,
    autoCategorizeFiles,
    fileCategories,
    setFileMtimeOnComplete,
    customKeymap,
    taskMultiSelectModifier,
    autoHideAside,
    autoHideTaskPlan,
    autoOpenTaskProgressWindow,
    taskProgressWindowMode,
    clipboardAutoPaste,
    clipboardAutoOpenAddTask,
    enableSecurityScan,
    securityScanTool,
    customSecurityScanPath,
    showTaskTypeBadge,
    autoSyncTracker,
    autoSyncTrackerInterval,
    autoSyncTrackerTime,
    lastSyncTrackerTime,
    trackerSource,
    trackerSourceDiscovered,
    trackerSourceOrigins,
    trackerSourceMap,
    btTracker,
    // HLS（M3U8）：清晰度 / 落盘方式 / 分片并发 / 分片大小探测 / 分片重试次数
    hlsVariant,
    hlsWriteMode,
    hlsConcurrency,
    hlsProbeSize,
    hlsSegmentRetries
  } = config

  let normalizedEngineMax = engineMaxConnectionPerServer
  if (typeof normalizedEngineMax !== 'number' || !Number.isFinite(normalizedEngineMax) || normalizedEngineMax < 0) {
    normalizedEngineMax = 0
  }
  let normalizedMaxPerServer = maxConnectionPerServer
  if (typeof normalizedMaxPerServer !== 'number' || !Number.isFinite(normalizedMaxPerServer) || normalizedMaxPerServer < 0) {
    normalizedMaxPerServer = 0
  }
  if (normalizedEngineMax > 0 && normalizedMaxPerServer > normalizedEngineMax) {
    normalizedMaxPerServer = normalizedEngineMax
  }

  const result = {
    autoHideWindow,
    autoPurgeRecord: autoPurgeRecord || false,
    btEncryptionMode: normalizeBtEncryptionMode(btEncryptionMode, config.btForceEncryption),
    btConnectProtocol: normalizeBtConnectProtocol(btConnectProtocol, enableUtp),
    btMaxPeers: btMaxPeers !== undefined ? btMaxPeers : '300',
    dhtListenPort,
    btEnableLpd: btEnableLpd === true,
    enableDht: enableDht === undefined ? true : enableDht === true,
    enableDht6: enableDht6 === undefined ? true : enableDht6 === true,
    enablePeerExchange: enablePeerExchange === undefined ? true : enablePeerExchange === true,
    enableUpnp: enableUpnp === true,
    enableUtp: enableUtp === true,
    listenPort,
    btSaveMetadata: btSaveMetadata === true,
    diskCache: diskCache !== undefined ? diskCache : '128M',
    btIpBanList: normalizeBtIpBanList(btIpBanList),
    continue: config.continue,
    dir,
    downloadingFileSuffix,
    engineMaxConnectionPerServer: normalizedEngineMax,
    followMetalink,
    followTorrent,
    hideAppMenu,
    keepSeeding,
    stopSeedingAction: stopSeedingAction === 'complete' ? 'complete' : 'pause',
    keepWindowState,
    locale,
    maxConcurrentDownloads,
    maxConnectionPerServer: normalizedMaxPerServer,
    maxOverallDownloadLimit,
    maxOverallUploadLimit,
    speedLimitNormalDownload: speedLimitNormalDownload === undefined ? 0 : speedLimitNormalDownload,
    speedLimitNormalUpload: speedLimitNormalUpload === undefined ? 0 : speedLimitNormalUpload,
    speedLimitLowDownload: speedLimitLowDownload === undefined ? '512K' : speedLimitLowDownload,
    speedLimitLowUpload: speedLimitLowUpload === undefined ? '64K' : speedLimitLowUpload,
    newTaskShowDownloading,
    newTaskJumpTarget: newTaskJumpTarget || 'downloading',
    noConfirmBeforeDeleteTask,
    openAtLogin,
    pauseMetadata,
    resumeAllWhenAppLaunched,
    extensionInterceptAllDownloads: extensionInterceptAllDownloads || false,
    extensionSilentDownload: extensionSilentDownload || false,
    extensionSkipFileExtensions: convertCommaToLine(extensionSkipFileExtensions || ''),
    extensionExcludeDomains: convertCommaToLine(extensionExcludeDomains || ''),
    extensionMinFileSize: typeof extensionMinFileSize === 'number' ? extensionMinFileSize : 0,
    extensionShiftToggleEnabled: extensionShiftToggleEnabled || false,
    // HLS（M3U8）：'auto' = 自动/默认（清晰度最高码率、乱序落盘、并发按 split 推导）。
    // 分片并发刻意不做成数字输入 —— 引擎把 "0" 夹到 1（等于"只开一路"），
    // 想表达"自动"只能**不下发这个键**，所以这里是「自动 + 若干档位」的下拉。
    // 表单内统一 'auto'（'' 会被选择框显示成占位文案），提交时还原为 ''。
    hlsVariant: hlsVariant === 'worst' ? 'worst' : 'auto',
    hlsWriteMode: hlsWriteMode === 'ordered' ? 'ordered' : 'auto',
    hlsConcurrency: ['8', '16', '32', '48', '64'].includes(`${hlsConcurrency}`) ? `${hlsConcurrency}` : 'auto',
    hlsProbeSize: hlsProbeSize === undefined ? true : hlsProbeSize === true,
    hlsSegmentRetries: (typeof hlsSegmentRetries === 'number' && Number.isFinite(hlsSegmentRetries) && hlsSegmentRetries >= 1 && hlsSegmentRetries <= 10)
      ? hlsSegmentRetries
      : 3,
    runMode,
    seedRatio,
    seedTime,
    showProgressBar,
    dateFilterFrosted: dateFilterFrosted === undefined ? false : !!dateFilterFrosted,
    dateFilterFrostedBlur: (typeof dateFilterFrostedBlur === 'number' && Number.isFinite(dateFilterFrostedBlur))
      ? Math.min(Math.max(dateFilterFrostedBlur, 0), 10)
      : 6,
    taskNotification,
    taskCompleteNotifyClickAction: taskCompleteNotifyClickAction || 'open-folder',
    showTaskCompletedWindow: showTaskCompletedWindow === undefined ? true : !!showTaskCompletedWindow,
    theme,
    traySpeedometer,
    backgroundType: backgroundType || 'color',
    backgroundImage: backgroundImage || '',
    backgroundImageOpacity: (typeof backgroundImageOpacity === 'number' && Number.isFinite(backgroundImageOpacity))
      ? Math.min(Math.max(backgroundImageOpacity, 0.3), 1)
      : 0.4,
    backgroundImageFrostedBlur: (typeof backgroundImageFrostedBlur === 'number' && Number.isFinite(backgroundImageFrostedBlur))
      ? Math.min(Math.max(backgroundImageFrostedBlur, 0), 10)
      : 0,
    backgroundUiOpacity: (typeof backgroundUiOpacity === 'number' && Number.isFinite(backgroundUiOpacity))
      ? Math.min(Math.max(backgroundUiOpacity, 0.4), 1)
      : 0.7,
    backgroundUiOpacityScope: Array.isArray(backgroundUiOpacityScope)
      ? backgroundUiOpacityScope
        .map(s => `${s}`.trim())
        .filter(s => BACKGROUND_UI_OPACITY_SCOPE_OPTIONS.includes(s))
      : [...BACKGROUND_UI_OPACITY_SCOPE_OPTIONS],
    backgroundUiFrostedBlur: (typeof backgroundUiFrostedBlur === 'number' && Number.isFinite(backgroundUiFrostedBlur))
      ? Math.min(Math.max(backgroundUiFrostedBlur, 0), 10)
      : 6,
    backgroundUiFrostedBlurScope: Array.isArray(backgroundUiFrostedBlurScope)
      ? backgroundUiFrostedBlurScope
        .map(s => `${s}`.trim())
        .filter(s => BACKGROUND_UI_FROSTED_BLUR_SCOPE_OPTIONS.includes(s))
      : [...BACKGROUND_UI_FROSTED_BLUR_SCOPE_OPTIONS],
    macNativeTransparent: macNativeTransparent === undefined ? false : !!macNativeTransparent,
    taskDetailDefaultTransparent: taskDetailDefaultTransparent === undefined ? false : !!taskDetailDefaultTransparent,
    taskDetailFrostedBlur: (typeof taskDetailFrostedBlur === 'number' && Number.isFinite(taskDetailFrostedBlur))
      ? Math.min(Math.max(taskDetailFrostedBlur, 0), 10)
      : 4,
    autoCategorizeFiles: autoCategorizeFiles || false,
    setFileMtimeOnComplete: setFileMtimeOnComplete || false,
    fileCategories: fileCategories || {
      images: { name: 'image-files', extensions: ['jpg', 'jpeg', 'png', 'gif', 'bmp', 'webp', 'svg'] },
      documents: { name: 'document-files', extensions: ['pdf', 'doc', 'docx', 'txt', 'rtf', 'xls', 'xlsx', 'ppt', 'pptx'] },
      audio: { name: 'audio-files', extensions: ['mp3', 'wav', 'flac', 'aac', 'ogg', 'wma'] },
      video: { name: 'video-files', extensions: ['mp4', 'avi', 'mkv', 'mov', 'wmv', 'flv', 'webm'] },
      archives: { name: 'archive-files', extensions: ['zip', 'rar', '7z', 'tar', 'gz'] },
      programs: { name: 'program-files', extensions: ['exe', 'msi', 'dmg', 'pkg', 'deb', 'rpm'] },
      others: { name: 'other-files', extensions: [] }
    },
    customKeymap: customKeymap || {},
    taskMultiSelectModifier: normalizeTaskMultiSelectModifier(taskMultiSelectModifier),
    autoHideAside: autoHideAside === undefined ? false : !!autoHideAside,
    autoHideTaskPlan: autoHideTaskPlan === undefined ? false : !!autoHideTaskPlan,
    autoOpenTaskProgressWindow: autoOpenTaskProgressWindow === undefined ? true : !!autoOpenTaskProgressWindow,
    taskProgressWindowMode: taskProgressWindowMode || 'first',
    clipboardAutoPaste: clipboardAutoPaste === undefined ? true : !!clipboardAutoPaste,
    clipboardAutoOpenAddTask: clipboardAutoOpenAddTask === undefined ? false : !!clipboardAutoOpenAddTask,
    enableSecurityScan: enableSecurityScan || false,
    securityScanTool: securityScanTool || 'system',
    customSecurityScanPath: customSecurityScanPath || '',
    showTaskTypeBadge: showTaskTypeBadge === undefined ? false : !!showTaskTypeBadge,
    autoSyncTracker,
    autoSyncTrackerInterval: autoSyncTrackerInterval || config['auto-sync-tracker-interval'] || 12,
    autoSyncTrackerTime: autoSyncTrackerTime !== undefined ? autoSyncTrackerTime : (config['auto-sync-tracker-time'] !== undefined ? config['auto-sync-tracker-time'] : '00:00'),
    btTracker: convertCommaToLine(btTracker),
    lastSyncTrackerTime,
    trackerSource,
    trackerSourceDiscovered: Array.isArray(trackerSourceDiscovered) ? [...trackerSourceDiscovered] : (config['tracker-source-discovered'] || []),
    trackerSourceOrigins: Array.isArray(trackerSourceOrigins) ? [...trackerSourceOrigins] : (config['tracker-source-origins'] || []),
    trackerSourceMap: typeof trackerSourceMap === 'object' && trackerSourceMap ? { ...trackerSourceMap } : (config['tracker-source-map'] || {})
  }
  return result
}

// 高级设置：更新通道、代理、RPC/MCP、SFTP、调度与 GitHub 镜像。
// 返回 { form, needsGithubMirrorMigration }，由组件决定是否落盘一次迁移。
// 已停服/已迁址的旧内置镜像（2026-09 实测确认）：
// mirror.ghproxy.com、github.moeyy.xyz 域名已被 DNS 污染且无响应；
// ghproxy.com 已 301 迁往 ghfast.top，带完整路径时只返回站点首页。
export const RETIRED_GITHUB_MIRRORS = ['mirror.ghproxy.com', 'github.moeyy.xyz', 'ghproxy.com']

export function initAdvancedForm (config) {
  const {
    autoCheckUpdate,
    hideAppMenu,
    lastCheckUpdateTime,
    logLevel,
    protocols,
    proxy,
    rpcListenPort,
    rpcSecret,
    mcpEnabled,
    mcpListenPort,
    sftpPrivateKey,
    sftpPrivateKeyPassphrase,
    sftpStrictHostKey,
    sftpKnownHosts,
    sftpConnections,
    sftpTimeout,
    scheduler,
    useProxy,
    userAgent,
    engineBinary,
    githubMirrorUrls,
    taskPriorityEnabled
  } = config
  // 兼容 kebab-case 配置键；历史默认值 'latest' 归一为 'stable'
  // 注意：loadConfig 已将配置全部 camelCase 化，优先读 config.updateChannel
  const rawChannel = config.updateChannel !== undefined
    ? config.updateChannel
    : config['update-channel']
  const updateChannel = rawChannel === 'latest' ? 'stable' : (rawChannel || 'stable')
  // 兼容旧的单个镜像配置
  const githubMirrorUrl = config.githubMirrorUrl !== undefined ? config.githubMirrorUrl : config['github-mirror-url']
  // 兼容 kebab-case 配置键：以键"是否存在"为准，而不是 `||`——
  // `camel || kebab` 里空数组是 truthy，若 camel 残留旧值会掩盖 kebab 新值；
  // preferenceStore.save 现已同步双键，任一非空键都代表最新状态。
  const parsedGithubMirrorUrls = githubMirrorUrls !== undefined && githubMirrorUrls !== null
    ? githubMirrorUrls
    : config['github-mirror-urls']
  // 默认镜像列表（默认选择所有内置镜像）
  // 2026-09 实测可用：mirror.ghproxy.com 与 github.moeyy.xyz 已下线，不再默认选中
  const defaultMirrors = ['gh-proxy.com', 'ghfast.top']
  // 兼容旧的kebab-case配置键
  const parsedEngineBinary = engineBinary || config['engine-binary'] || ''
  // 兼容旧版代理配置（旧版使用 enable 字段，新版使用 mode 字段）
  const clonedProxy = cloneDeep(proxy) || {}
  if (!clonedProxy.mode) {
    // 如果没有 mode 字段，根据旧的 enable 字段设置默认值
    clonedProxy.mode = clonedProxy.enable ? 'custom' : 'none'
  }
  // 调度引擎配置默认值 - 实时模式
  const defaultScheduler = {
    enabled: false,
    minFileSize: 10,
    minFileSizeUnit: 'M',
    maxRebalanceCount: 50,
    activeOptimizationInterval: 5
  }
  const clonedScheduler = { ...defaultScheduler, ...(scheduler || {}) }
  const savedMirrors = Array.isArray(parsedGithubMirrorUrls) ? parsedGithubMirrorUrls : []
  // 是否"显式配置过"镜像：键存在即是显式配置（包括 [] = 用户刻意不用镜像）。
  // 不能把 [] 当"没配置"再回退默认列表——否则用户清空选择后一旦切页/重启，
  // 界面又弹回默认镜像，表现为"选择后变回默认设置"。
  const hasExplicitMirrorConfig = Array.isArray(parsedGithubMirrorUrls)
  // 已保存的旧内置镜像如果全部停服，自动回退到新的默认镜像（并在 onMounted 落盘），
  // 避免配置里留一堆死链；空数组不在此列，属于用户的有意选择，保持原样。
  const aliveSavedMirrors = savedMirrors.filter(host => !RETIRED_GITHUB_MIRRORS.includes(host))
  const needsGithubMirrorMigration = hasExplicitMirrorConfig &&
    savedMirrors.length > 0 && aliveSavedMirrors.length === 0
  const effectiveSavedMirrors = needsGithubMirrorMigration ? defaultMirrors : savedMirrors
  // 任务优先性引擎开关：默认开启（旧配置缺失时按开启处理）
  const rawTaskPriorityEnabled = taskPriorityEnabled !== undefined && taskPriorityEnabled !== null
    ? taskPriorityEnabled
    : config['task-priority-enabled']
  const taskPriorityEnabledFlag = rawTaskPriorityEnabled === undefined || rawTaskPriorityEnabled === null
    ? true
    : !(rawTaskPriorityEnabled === false || rawTaskPriorityEnabled === 'false' || rawTaskPriorityEnabled === '0')
  const result = {
    autoCheckUpdate,
    updateChannel,
    hideAppMenu,
    lastCheckUpdateTime,
    logLevel,
    protocols: { ...protocols },
    proxy: clonedProxy,
    rpcListenPort,
    rpcSecret,
    mcpEnabled: mcpEnabled === true,
    mcpListenPort: mcpListenPort || ENGINE_MCP_PORT,
    // SFTP：认证与信任库（密码不在此处配置 —— 逐任务填写，避免明文落盘）
    sftpPrivateKey: sftpPrivateKey || '',
    sftpPrivateKeyPassphrase: sftpPrivateKeyPassphrase || '',
    sftpStrictHostKey: sftpStrictHostKey === true,
    sftpKnownHosts: sftpKnownHosts || '',
    sftpConnections: Number(sftpConnections) || 0,
    sftpTimeout: Number(sftpTimeout) || 30,
    scheduler: clonedScheduler,
    useProxy,
    userAgent,
    engineBinary: parsedEngineBinary,
    githubMirrorUrls: hasExplicitMirrorConfig
      ? effectiveSavedMirrors
      : (githubMirrorUrl ? [githubMirrorUrl] : defaultMirrors),
    taskPriorityEnabled: taskPriorityEnabledFlag
  }
  return { form: result, needsGithubMirrorMigration }
}
