
import { isEmpty } from '@shared/utils/object'

import {
  ADD_TASK_TYPE,
  NONE_SELECTED_FILES,
  SELECTED_ALL_FILES,
  TASK_STATUS
} from '@shared/constants'
import { splitTaskLinks, normalizeCookie } from '@shared/utils'
import { buildOuts } from '@shared/utils/rename'
import { inferRefererFromUrl } from '@shared/utils/referer-rules'

import {
  buildUrisFromCurl,
  buildHeadersFromCurl,
  buildDefaultOptionsFromCurl
} from '@shared/utils/curl'

/**
 * 一条链接是不是 HLS（M3U8）清单地址。
 *
 * 判据与引擎一致（扩展名 `.m3u8`，查询串/锚点不影响）。三处共用：
 * ① 新建任务对话框「已解析」表格只在 M3U8 行给出清晰度/落盘方式两列；
 * ② `buildUriPayload` 只对这类链接下发逐链接的 `hls-variant` / `hls-write-mode`；
 * ③ `store/task.js` 不为这类地址预填 `out`（清单不是产物，末段又常是通用名）。
 */
export const isHlsManifestUri = (uri) => /\.m3u8(?:[?#]|$)/i.test(`${uri || ''}`)

const buildHeaderForUri = (form, uri, explicit = {}) => {
  const { userAgent, referer, cookie, authorization, fromBrowserExtension } = form || {}
  const result = []

  const ua = !isEmpty(userAgent) ? userAgent : (explicit.userAgent || '')
  if (!isEmpty(ua)) {
    result.push(`User-Agent: ${ua}`)
  }

  const ref = !isEmpty(referer)
    ? referer
    : (explicit.referer || inferRefererFromUrl(uri) || '')
  if (!isEmpty(ref)) {
    result.push(`Referer: ${ref}`)
  }

  if (!isEmpty(cookie)) {
    result.push(`Cookie: ${cookie}`)
  }
  if (!isEmpty(authorization)) {
    result.push(`Authorization: ${authorization}`)
  }
  if (fromBrowserExtension) {
    result.push('X-Lerxu-Source: BrowserExtension')
  }

  return result
}

export const initTaskForm = state => {
  const { addTaskUrl, addTaskOptions } = state.app
  const {
    allProxy,
    dir,
    engineMaxConnectionPerServer,
    followMetalink,
    followTorrent,
    maxConnectionPerServer,
    newTaskJumpTarget,
    split,
    // HLS：新建任务的默认值沿用偏好设置 → 传输设置里的全局选项
    hlsVariant,
    hlsWriteMode
  } = state.preference.config

  let initialSplit = Number(maxConnectionPerServer)
  if (!Number.isFinite(initialSplit) || initialSplit <= 0) {
    initialSplit = Number(split)
  }
  if (!Number.isFinite(initialSplit) || initialSplit <= 0) {
    initialSplit = Number(engineMaxConnectionPerServer)
  }
  if (!Number.isFinite(initialSplit) || initialSplit <= 0) {
    initialSplit = 1
  }

  const result = {
    allProxy,
    cookie: '',
    dir,
    engineMaxConnectionPerServer,
    followMetalink,
    followTorrent,
    maxConnectionPerServer,
    newTaskJumpTarget: newTaskJumpTarget || 'downloading',
    out: addTaskOptions.suggestedFilename || '',
    customOuts: [],
    // 逐链接的 HLS 选项（按链接顺序、与 customOuts 同一套下标）：
    // 空串 = 不下发该选项（由高级区的全局设置或引擎默认接管）。
    // 只有 M3U8 清单地址会在表格里给出这两列，普通地址一律留空。
    customHlsVariants: [],
    customHlsWriteModes: [],
    referer: '',
    selectFile: NONE_SELECTED_FILES,
    split: initialSplit,
    torrent: '',
    // 种子任务专属高级选项：单任务限速（留空/0 = 跟随全局真实限速）与做种目标（0/留空 = 不限）
    torrentMaxDownloadLimit: '',
    torrentMaxDownloadLimitUnit: 'K',
    torrentMaxUploadLimit: '',
    torrentMaxUploadLimitUnit: 'K',
    torrentSeedRatio: '',
    torrentSeedTime: '',
    uris: addTaskUrl,
    userAgent: '',
    authorization: '',
    // HLS（m3u8）清晰度：'' = 最高码率（默认），'worst' = 最低码率。
    // 只在地址是播放列表清单时对引擎有意义（引擎选项 hls-variant）。
    // 默认取偏好设置里的全局值，用户在弹窗里改了只影响本次任务。
    hlsVariant: hlsVariant === 'worst' ? 'worst' : '',
    // HLS 落盘方式：'' = 乱序（默认，各段先落段文件再按序拼接，进度与速度同步、
    // 内存占用极低）/ 'ordered' = 顺序（边下边按清单顺序写产物，下载中途的
    // 产物就是一个能播的完整前缀）。引擎选项 hls-write-mode。
    hlsWriteMode: hlsWriteMode === 'ordered' ? 'ordered' : '',
    ...addTaskOptions
  }
  // addTaskOptions（如引擎 getOption 返回值）可能携带字符串形式的 split，
  // 归一化为正整数，避免 ElInputNumber 的 Number 类型校验告警/异常
  if (result.split !== undefined) {
    const splitNum = Number(result.split)
    result.split = Number.isFinite(splitNum) && splitNum > 0 ? splitNum : initialSplit
  }
  return result
}

export const buildHeader = (form, uris = []) => {
  const { userAgent, referer, cookie, authorization, fromBrowserExtension } = form
  const result = []

  // 用户设置的请求头始终优先，自动推断的请求头不会覆盖用户设置
  if (!isEmpty(userAgent)) {
    result.push(`User-Agent: ${userAgent}`)
  }

  // Referer 处理：用户设置优先，仅在用户未设置时才自动推断
  if (!isEmpty(referer)) {
    // 用户手动设置的 Referer，优先级最高
    result.push(`Referer: ${referer}`)
  } else if (uris.length > 0) {
    // 自动推断 Referer（仅在用户未设置时）
    const inferredReferer = inferRefererFromUrl(uris[0])
    if (inferredReferer) {
      result.push(`Referer: ${inferredReferer}`)
    }
  }

  if (!isEmpty(cookie)) {
    result.push(`Cookie: ${cookie}`)
  }
  if (!isEmpty(authorization)) {
    result.push(`Authorization: ${authorization}`)
  }

  if (fromBrowserExtension) {
    result.push('X-Lerxu-Source: BrowserExtension')
  }

  return result
}

/**
 * 种子任务单任务限速值（输入框数值 + 单位）→ 引擎选项字符串。
 *
 * 引擎 `parse_size_bytes` 只接受整数（`"500K"` / `"2M"` / 纯字节数），
 * 小数会被判为非法；这里统一换算成整数 KB（整 MB 时保留 M 单位）。
 * 留空 / 非正数返回空串（不下发该选项 = 跟随全局）。
 */
export const formatTorrentLimit = (value, unit) => {
  const n = Number(String(value ?? '').trim())
  if (!Number.isFinite(n) || n <= 0) {
    return ''
  }
  if (`${unit || ''}`.trim().toUpperCase() === 'M') {
    const kb = Math.max(1, Math.round(n * 1024))
    return kb % 1024 === 0 ? `${kb / 1024}M` : `${kb}K`
  }
  return `${Math.max(1, Math.round(n))}K`
}

export const buildOption = (type, form, uris = [], includeHeader = true) => {
  const {
    allProxy,
    dir,
    hlsVariant,
    hlsWriteMode,
    out,
    selectFile,
    split
  } = form
  const result = {}

  if (!isEmpty(allProxy)) {
    result.allProxy = allProxy
  }

  if (!isEmpty(dir)) {
    result.dir = dir
  }

  if (!isEmpty(out)) {
    result.out = out
  }

  if (split > 0) {
    result.split = split
  }

  // HLS 选流偏好：只在用户显式选了「最低码率」时才下发，
  // 留空即引擎默认（取最高码率变体）
  if (!isEmpty(hlsVariant)) {
    result.hlsVariant = hlsVariant
  }

  // HLS 落盘方式：只在用户显式选了「顺序」时才下发，留空即默认（乱序）
  if (!isEmpty(hlsWriteMode)) {
    result.hlsWriteMode = hlsWriteMode
  }

  // 片段下载（秒）：两端都有效、且 end > start 才下发。
  // 引擎按清单 #EXTINF 的累计时间裁分片（粒度是整个分片，见 xfer-http playlist）。
  const clipStart = Number(form.clipStart)
  const clipEnd = Number(form.clipEnd)
  if (
    Number.isFinite(clipStart) && Number.isFinite(clipEnd) &&
    clipStart >= 0 && clipEnd > clipStart
  ) {
    result.clipStart = Math.round(clipStart * 1000) / 1000
    result.clipEnd = Math.round(clipEnd * 1000) / 1000
  }

  if (type === ADD_TASK_TYPE.TORRENT) {
    if (
      selectFile !== SELECTED_ALL_FILES &&
      selectFile !== NONE_SELECTED_FILES
    ) {
      result.selectFile = selectFile
    }
    // 单任务限速：引擎按任务级覆盖全局（仅作用于该种子，不影响其他任务）
    const maxDownloadLimit = formatTorrentLimit(form.torrentMaxDownloadLimit, form.torrentMaxDownloadLimitUnit)
    if (maxDownloadLimit) {
      result.maxDownloadLimit = maxDownloadLimit
    }
    const maxUploadLimit = formatTorrentLimit(form.torrentMaxUploadLimit, form.torrentMaxUploadLimitUnit)
    if (maxUploadLimit) {
      result.maxUploadLimit = maxUploadLimit
    }
  }

  if (includeHeader) {
    const header = buildHeader(form, uris)
    if (!isEmpty(header)) {
      result.header = header
    }
  }

  return result
}

export const buildUriPayload = async (form) => {
  let { uris, out } = form
  if (isEmpty(uris)) {
    throw new Error('task.new-task-uris-required')
  }

  uris = splitTaskLinks(uris)
  const curlHeaders = buildHeadersFromCurl(uris)
  uris = buildUrisFromCurl(uris)
  form = buildDefaultOptionsFromCurl(form, curlHeaders)

  const normalizedCookie = form && form.cookie ? normalizeCookie(form.cookie) : ''
  if (normalizedCookie) {
    form.cookie = normalizedCookie
  }

  const nextUris = []
  const optionsList = []

  for (const u of uris) {
    nextUris.push(u)

    const customReferers = Array.isArray(form.customReferers) ? form.customReferers : []
    const customUserAgents = Array.isArray(form.customUserAgents) ? form.customUserAgents : []
    const customHlsVariants = Array.isArray(form.customHlsVariants) ? form.customHlsVariants : []
    const customHlsWriteModes = Array.isArray(form.customHlsWriteModes) ? form.customHlsWriteModes : []
    const uriIndex = nextUris.length - 1

    const header = buildHeaderForUri(form, u, {
      referer: customReferers[uriIndex] || null,
      userAgent: customUserAgents[uriIndex] || null
    })
    // 逐链接 HLS 选项（新增任务对话框「已解析」表格里的两列）：
    // 空 = 不下发，交给高级区的全局设置 / 引擎默认。
    // 只认 M3U8 清单地址 —— 普通地址选了也没有意义。
    const perUri = {}
    if (!isEmpty(header)) {
      perUri.header = header
    }
    if (isHlsManifestUri(u)) {
      if (!isEmpty(customHlsVariants[uriIndex])) {
        perUri.hlsVariant = customHlsVariants[uriIndex]
      }
      if (!isEmpty(customHlsWriteModes[uriIndex])) {
        perUri.hlsWriteMode = customHlsWriteModes[uriIndex]
      }
    }
    optionsList.push(!isEmpty(perUri) ? perUri : null)
  }

  uris = nextUris
  let outs = buildOuts(uris, out)
  if (Array.isArray(form.customOuts) && form.customOuts.length === uris.length) {
    outs = [...form.customOuts]
  }

  // 自动分类由引擎在下载完成收尾时执行（全局选项 auto-categorize-files /
  // file-categories），前端不再预建分类目录或改写每个任务的 dir，统一落到
  // 下载目录，完成后再由引擎移入分类文件夹。
  const options = buildOption(ADD_TASK_TYPE.URI, form, uris, false)
  const result = {
    uris,
    outs,
    options,
    optionsList,
    dirs: null,
    priorities: Array.isArray(form.priorities) ? [...form.priorities] : null
  }
  // 扩展发来的一对音视频（画面流 + 声音流）带同一个 pairId 与各自角色，
  // 原样带到任务创建处，由那里记进任务历史 —— 下载完成时靠它配对合并
  if (!isEmpty(form.pairId)) {
    result.pairId = form.pairId
    result.pairRole = form.pairRole || ''
  }
  // 浏览器扩展里逐条选的「合并产出格式」也是**任务元数据**（不是引擎选项），
  // 与 pairId 同理必须原样带到建任务处 —— 少了这一步，用户在扩展里选了 MKV，
  // 应用仍按全局设置合出 MP4（用户点名）
  if (!isEmpty(form.mergeFormat)) {
    result.mergeFormat = `${form.mergeFormat}`.trim().toLowerCase()
  }
  // 片段区间（秒）同样要带到建任务处：HLS 由下载引擎按分片裁，**单文件**则要等
  // 下载完成后由宿主用媒体引擎按帧裁一次 —— 后者只能从任务历史里拿到区间
  const clipStart = Number(form.clipStart)
  const clipEnd = Number(form.clipEnd)
  if (Number.isFinite(clipStart) && Number.isFinite(clipEnd) && clipStart >= 0 && clipEnd > clipStart) {
    result.clipStart = Math.round(clipStart * 1000) / 1000
    result.clipEnd = Math.round(clipEnd * 1000) / 1000
  }
  return result
}

const SFTP_DEFAULT_PORT = 22

/**
 * 规范化常用服务器配置：只保留主机 / 端口 / 用户名（密码不落盘，绝不保存）。
 * 端口留空按默认 22 处理；校验口径与 [`buildSftpUri`] 保持一致。
 */
export const normalizeSftpServer = (input = {}) => {
  const host = `${input.host || ''}`.trim().replace(/^\[|\]$/g, '')
  const user = `${input.user || ''}`.trim()
  const portText = `${input.port === undefined || input.port === null ? '' : input.port}`.trim()
  if (!host) throw new Error('task.sftp-host-required')
  if (portText && (!/^\d+$/.test(portText) || Number(portText) < 1 || Number(portText) > 65535)) {
    throw new Error('task.sftp-port-invalid')
  }
  return {
    host,
    user,
    port: portText ? `${Number(portText)}` : `${SFTP_DEFAULT_PORT}`
  }
}

export const tryNormalizeSftpServer = (input = {}) => {
  try {
    return normalizeSftpServer(input)
  } catch (_) {
    return null
  }
}

/** 常用服务器去重键：同一主机 + 端口 + 用户名视为同一台服务器 */
export const getSftpServerKey = (server = {}) => {
  const normalized = tryNormalizeSftpServer(server)
  if (!normalized) return ''
  return `${normalized.user}\u0000${normalized.host}\u0000${normalized.port}`
}

/** 常用服务器默认显示名：`user@host[:port]`（默认 22 端口省略） */
export const getSftpServerDisplay = (server = {}) => {
  const host = `${server.host || ''}`.trim().replace(/^\[|\]$/g, '')
  const user = `${server.user || ''}`.trim()
  const port = `${server.port === undefined || server.port === null ? '' : server.port}`.trim()
  const hostPart = host.includes(':') ? `[${host}]` : host
  const auth = user ? `${user}@` : ''
  const portPart = port && Number(port) !== SFTP_DEFAULT_PORT ? `:${Number(port)}` : ''
  return `${auth}${hostPart}${portPart}`
}

/**
 * 远程路径规范化：补前导 `/`、去掉结尾 `/`（引擎只支持单文件，目录会直接报错），
 * 再逐段做百分号编码。已编码过的段（含 `%xx`）原样保留，避免把用户粘贴的
 * `%20` 二次编码成 `%2520`；`~` 不编码（引擎按服务器 home 展开）。
 */
const normalizeSftpPath = (raw) => {
  let path = `${raw || ''}`.trim()
  if (!path) return ''
  if (!path.startsWith('/')) path = `/${path}`
  path = path.replace(/\/+$/, '')
  return path
    .split('/')
    .map((segment) => {
      if (segment === '~' || /%[0-9a-fA-F]{2}/.test(segment)) return segment
      return encodeURIComponent(segment)
    })
    .join('/')
}

/**
 * 由表单字段拼出 SFTP 地址：`sftp://[user@]host[:port]/path`。
 *
 * **密码绝不进 URL**：URL 会出现在任务详情、`session.json` 与历史记录里，
 * 明文密码不该跟着一起落盘。密码走 [`buildSftpPayload`] 的逐任务选项。
 */
export const buildSftpUri = (form = {}) => {
  const host = `${form.sftpHost || ''}`.trim().replace(/^\[|\]$/g, '')
  const user = `${form.sftpUser || ''}`.trim()
  const portText = `${form.sftpPort === undefined || form.sftpPort === null ? '' : form.sftpPort}`.trim()
  const path = normalizeSftpPath(form.sftpPath)

  if (!host) throw new Error('task.sftp-host-required')
  if (portText) {
    const port = Number(portText)
    if (!/^\d+$/.test(portText) || port < 1 || port > 65535) {
      throw new Error('task.sftp-port-invalid')
    }
  }
  if (!path) throw new Error('task.sftp-path-required')

  // 主机名里带冒号只可能是 IPv6，URL 里必须加方括号
  const hostPart = host.includes(':') ? `[${host}]` : host
  const auth = user ? `${encodeURIComponent(user)}@` : ''
  const portPart = portText && Number(portText) !== SFTP_DEFAULT_PORT ? `:${Number(portText)}` : ''
  return `sftp://${auth}${hostPart}${portPart}${path}`
}

/**
 * SFTP 任务的提交载荷：地址 + 保存目录/并发/文件名 + 逐任务的 `sftp-password`。
 *
 * 密码只在这一处下发（`optionsList[0]`）：引擎把它当任务选项，界面与历史里
 * 拿到的只有不含密码的地址。
 */
export const buildSftpPayload = (form = {}) => {
  const uri = buildSftpUri(form)
  const options = {}
  if (!isEmpty(form.dir)) {
    options.dir = form.dir
  }
  if (Number(form.split) > 0) {
    options.split = form.split
  }
  const out = `${form.out || ''}`.trim()
  if (out) {
    options.out = out
  }
  const password = `${form.sftpPassword || ''}`
  return {
    uris: [uri],
    options,
    optionsList: [password ? { sftpPassword: password } : null]
  }
}

export const buildTorrentPayload = (form) => {
  const { torrent } = form
  if (isEmpty(torrent)) {
    throw new Error('task.new-task-torrent-required')
  }

  // 种子专属高级选项校验：留空或 0 表示不设置（限速跟随全局 / 做种目标不限），
  // 非空且非数字或负数则提示用户修正，避免静默忽略。
  const assertPositiveOrEmpty = (raw, errorKey) => {
    const text = `${raw ?? ''}`.trim()
    if (!text) return
    const n = Number(text)
    if (!Number.isFinite(n) || n < 0) {
      throw new Error(errorKey)
    }
  }
  assertPositiveOrEmpty(form.torrentMaxDownloadLimit, 'task.torrent-limit-invalid')
  assertPositiveOrEmpty(form.torrentMaxUploadLimit, 'task.torrent-limit-invalid')
  assertPositiveOrEmpty(form.torrentSeedRatio, 'task.torrent-seed-target-invalid')
  assertPositiveOrEmpty(form.torrentSeedTime, 'task.torrent-seed-target-invalid')

  const options = buildOption(ADD_TASK_TYPE.TORRENT, form)
  const result = {
    torrent,
    options
  }

  // 做种目标（分享率 / 做种时长分钟）：引擎不支持任务级做种参数，
  // 由主进程 BtSeedTargetManager 监控该任务并在达标后仅对其调用 stopSeed。
  // 不作为引擎选项下发，仅作为独立元数据随载荷传给主窗口注册。
  const ratio = Number(String(form.torrentSeedRatio ?? '').trim())
  const timeMinutes = Number(String(form.torrentSeedTime ?? '').trim())
  const seedTarget = {}
  if (Number.isFinite(ratio) && ratio > 0) {
    seedTarget.ratio = Math.round(ratio * 1000) / 1000
  }
  if (Number.isFinite(timeMinutes) && timeMinutes > 0) {
    seedTarget.timeMinutes = Math.round(timeMinutes * 100) / 100
  }
  if (seedTarget.ratio || seedTarget.timeMinutes) {
    result.seedTarget = seedTarget
  }

  return result
}

// 磁力任务 follow 出的 BT 任务 gid 每次重启都会变，infoHash 才是稳定标识。
// 取值优先级：任务上的 infoHash，退化为 bittorrent.info.hash，
// 最后兜底从磁力链接里解析 btih（兼容 40 位十六进制与 32 位 base32）。
const BASE32_ALPHABET = 'abcdefghijklmnopqrstuvwxyz234567'

const decodeBase32ToHex = (input) => {
  const s = `${input || ''}`.toLowerCase()
  let acc = 0n
  for (let i = 0; i < s.length; i++) {
    const idx = BASE32_ALPHABET.indexOf(s[i])
    if (idx === -1) {
      return ''
    }
    acc = (acc << 5n) | BigInt(idx)
  }
  return acc.toString(16).padStart(40, '0')
}

const extractBtihFromUri = (uri) => {
  const m = `${uri || ''}`.match(/xt=urn:btih:([0-9a-fA-F]{40}|[a-zA-Z2-7]{32})(?:&|$)/i)
  if (!m) {
    return ''
  }
  const raw = m[1]
  if (raw.length === 40) {
    return raw.toLowerCase()
  }
  return decodeBase32ToHex(raw)
}

export const getTaskInfoHash = (task) => {
  if (!task) {
    return ''
  }
  const bt = task.bittorrent
  const direct = `${task.infoHash || (bt && bt.info && bt.info.hash) || ''}`.trim().toLowerCase()
  if (direct) {
    return direct
  }
  const uris = []
  if (task.uri) {
    uris.push(task.uri)
  }
  if (task.taskUri) {
    uris.push(task.taskUri)
  }
  const files = Array.isArray(task.files) ? task.files : []
  files.forEach(file => {
    const list = file && Array.isArray(file.uris) ? file.uris : []
    list.forEach(u => {
      if (u && u.uri) {
        uris.push(u.uri)
      }
    })
  })
  for (let i = 0; i < uris.length; i++) {
    const hash = extractBtihFromUri(uris[i])
    if (hash) {
      return hash
    }
  }
  return ''
}

// 判断任务是否已被用户确认过文件选择。
// confirmedMap: confirmedFileSelection（gid -> infoHash | true）
// 兼容两种匹配：gid 精确匹配（同任务恢复）与 infoHash 匹配
// （磁力任务 follow 生成新 gid / 引擎重启后 gid 漂移）。
export const isTaskFileSelectionConfirmed = (confirmedMap, task) => {
  if (!confirmedMap || !task) {
    return false
  }
  const gid = String(task.gid || '')
  if (gid && confirmedMap[gid]) {
    return true
  }
  const hash = getTaskInfoHash(task)
  if (!hash) {
    return false
  }
  return Object.values(confirmedMap).some(v =>
    typeof v === 'string' && v.trim().toLowerCase() === hash)
}

// 引擎侧"等待文件选择"标志（task.tell 的 awaitingSelection 字段，
// 原生协议返回布尔，兼容层可能返回字符串）。磁力/种子任务元数据
// 就绪后引擎自动暂停并置位，等用户勾选要下载的文件。
export const isTaskAwaitingSelectionFlag = (task) => {
  if (!task) return false
  return task.awaitingSelection === true || task.awaitingSelection === 'true'
}

// 判定任务是否处于"待选择文件"形态（应用重启后用于补标记）。
// 判定依据只有任务自身的客观状态：
//   - paused（被引擎/前端暂停等待用户操作）
//   - 引擎 awaitingSelection 置位（首选，磁力/种子勾选流程的权威标志），
//     或退化为启发式：BT 元数据已解析（bittorrent.info 存在）+ 多文件
//     + 尚无下载进度（completedLength == 0）
// 注意：不能把 files[].selected 部分选择 / 历史 confirmed 记录当作"已确认"
// 的否定证据——磁力任务重启后这些选项会从旧会话继承（select-file/同
// infoHash 的旧确认可能属于早已结束的实例），导致用户本次尚未选择文件
// 的任务在重启后标不上待选择、退回普通暂停。
export const isTaskPendingSelectionCandidate = (task) => {
  if (!task) {
    return false
  }
  if (`${task.status || ''}` !== TASK_STATUS.PAUSED) {
    return false
  }
  if (isTaskAwaitingSelectionFlag(task)) {
    return true
  }
  const bt = task.bittorrent
  if (!bt || !bt.info) {
    return false
  }
  const files = Array.isArray(task.files) ? task.files : []
  if (files.length <= 1) {
    return false
  }
  return Number(task.completedLength || 0) <= 0
}

// 判断任务能否作为"待选择文件"记录按 infoHash 重挂的目标。
// 引擎 awaitingSelection 置位时直接命中；元数据已解析时沿用候选判定
// （暂停/多文件/无进度）；元数据尚未解析的暂停磁力任务（重启后引擎
// 只恢复磁力本体且暂停态不会拉元数据）只要没有下载进度就允许挂上
// ——否则重启后标记找不到落点，任务会退回普通"暂停"显示。
export const isTaskPendingSelectionTarget = (task) => {
  if (!task) {
    return false
  }
  if (`${task.status || ''}` !== TASK_STATUS.PAUSED) {
    return false
  }
  if (Number(task.completedLength || 0) > 0) {
    return false
  }
  if (isTaskAwaitingSelectionFlag(task)) {
    return true
  }
  const bt = task.bittorrent
  if (!bt || !bt.info) {
    return true
  }
  return isTaskPendingSelectionCandidate(task)
}
