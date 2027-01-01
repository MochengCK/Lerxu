// === 浏览器兼容层加载（必须是后台脚本的第一步）===
// Chromium：MV3 后台是单文件 Service Worker（manifest 的 service_worker 只
//   接受一个路径），故在此用 importScripts 引入兼容层；
// Firefox：manifest.firefox.json 用 background.scripts 数组按序加载
//   （firefox-compat.js 已在数组首位），event page 中没有 importScripts，
//   因此这里做存在性判断。
// 兼容层职责：统一 chrome.* 命名空间（仅有 browser.* 的环境下用 Proxy 兜底
// 包装为回调风格）、暴露 globalThis.LERXU_ENV（Firefox 标识 + Chromium 专有
// 能力探测，如 downloads.setUiOptions / onDeterminingFilename）。
if (typeof importScripts === 'function') {
  try {
    importScripts('firefox-compat.js')
  } catch (e) {
    console.warn('[Background] firefox-compat.js 加载失败:', e)
  }
}

const defaults = {
  host: '127.0.0.1',
  port: 16800,
  secret: ''
}

const extConfigDefaults = {
  interceptAllDownloads: false,
  fallbackSaveDialog: false,
  silentDownload: false,
  skipFileExtensions: [],
  minFileSize: 0,
  shiftToggleEnabled: false,
  videoSnifferEnabled: true,
  videoSnifferFormats: ['m4s', 'mp4', 'flv', 'm3u8', 'm3u', 'ts', 'm2ts', 'mts', 'cmfv', 'cmfa', 'mp2t', 'webm', 'mkv', 'mov', 'avi', 'wmv', 'mpd', 'ism', 'ismc', 'ogv', '3gp', 'm4v', 'mpeg', 'mp3', 'm4a', 'aac', 'ogg', 'wav', 'flac', 'opus'],
  videoSnifferAutoCombine: true
}

const EXT_CONFIG_STORAGE_KEY = 'extConfig'

// 从 chrome.storage 恢复上次持久化的 extConfig，防止 Service Worker 重启后配置丢失
//
// 冷启动竞态修复:
// 模块级 extConfig 默认值 interceptAllDownloads=false，而 storage 恢复是异步的。
// SW 休眠后被下载事件唤醒时，downloads.onCreated 可能先于恢复完成触发，
// 导致接管被跳过、下载漏进浏览器自己的下载列表。
// 所有接管决策统一 await extConfigReady，确保拿到真实配置后再判断。
let resolveExtConfigReady = null
const extConfigReady = new Promise((resolve) => { resolveExtConfigReady = resolve })
const markExtConfigReady = () => {
  if (resolveExtConfigReady) {
    resolveExtConfigReady()
    resolveExtConfigReady = null
  }
}

let extConfig = { ...extConfigDefaults }
try {
  chrome.storage.local.get([EXT_CONFIG_STORAGE_KEY], (res) => {
    const stored = res && res[EXT_CONFIG_STORAGE_KEY]
    if (stored && typeof stored === 'object') {
      extConfig = {
        ...extConfigDefaults,
        ...stored
      }
      console.log('[Background] Restored extConfig from storage:', extConfig.interceptAllDownloads ? 'intercept ON' : 'intercept OFF')
    }
    markExtConfigReady()
    applyDownloadUiSetting()
  })
} catch (e) {
  markExtConfigReady()
}

let extConfigTimer = null
let extConfigSyncedOnce = false
const AUTO_HIJACK_OVERRIDE_KEY = 'autoHijackTemporarilyDisabled'
const SESSION_TOKEN_KEY = 'lerxuSessionToken'
const TOKEN_VERSION_KEY = 'lerxuTokenVersion'
// chrome.storage.session 只在当前浏览器会话内有效，用它区分
// “浏览器重启后的首次 SW 启动”和“同一次浏览器会话内 SW 休眠重启”。
const EXT_BROWSER_SESSION_KEY = 'lerxuBrowserSessionStarted'
// 由本扩展自己发起的下载 id（跨 Service Worker 休眠保留）。
// 这些下载绝不能再次进入接管/保存窗口决策：后台休眠后被下载事件唤醒时，
// 若把自己的"另存为"下载取消重发，会留下可被浏览器重启恢复的待保存记录，
// 表现为"下载完成→重启→又弹另存为"。
const EXT_OWN_DOWNLOAD_IDS_KEY = 'lerxuOwnDownloadIds'
const ownDownloadIds = new Set()
function markOwnDownload(id) {
  if (typeof id !== 'number') return
  ownDownloadIds.add(id)
  if (ownDownloadIds.size > 100) {
    ownDownloadIds.delete(ownDownloadIds.values().next().value)
  }
  try {
    chrome.storage.session?.set({ [EXT_OWN_DOWNLOAD_IDS_KEY]: [...ownDownloadIds] })
  } catch (e) {}
}
function isOwnDownload(item) {
  return !!item && (item.byExtensionId === chrome.runtime.id || ownDownloadIds.has(item.id))
}
const ownIdsReady = new Promise((resolve) => {
  try {
    chrome.storage.session?.get([EXT_OWN_DOWNLOAD_IDS_KEY], (res) => {
      void chrome.runtime.lastError
      const ids = res && res[EXT_OWN_DOWNLOAD_IDS_KEY]
      if (Array.isArray(ids)) ids.forEach((i) => ownDownloadIds.add(i))
      resolve()
    })
  } catch (e) { resolve() }
})
// 本次浏览器会话的起始时间（chrome.storage.session：同会话跨 SW 休眠保留，重启后清空）。
// Chrome 启动时会把历史下载（包括已完成的）恢复进 DownloadManager，并对每条触发
// downloads.onCreated：state 可能是 'complete'，且 byExtensionId 会丢失。
// 这些是上一会话的旧记录，不是用户刚发起的新下载——绝不能重新接管/再次弹保存窗口，
// 否则会把已下载好的文件删掉并重新弹“另存为”（下载完成→重启→又弹窗）。
const EXT_SESSION_STARTED_AT_KEY = 'lerxuBrowserSessionStartedAt'
let browserSessionStartedAt = 0
const sessionStartedReady = new Promise((resolve) => {
  try {
    const sessionStorage = chrome.storage && chrome.storage.session
    if (!sessionStorage || typeof sessionStorage.get !== 'function') {
      browserSessionStartedAt = Date.now()
      resolve()
      return
    }
    sessionStorage.get([EXT_SESSION_STARTED_AT_KEY], (res) => {
      void chrome.runtime.lastError
      const known = res && typeof res[EXT_SESSION_STARTED_AT_KEY] === 'number' ? res[EXT_SESSION_STARTED_AT_KEY] : 0
      if (known > 0) {
        browserSessionStartedAt = known
      } else {
        browserSessionStartedAt = Date.now()
        try {
          sessionStorage.set({ [EXT_SESSION_STARTED_AT_KEY]: browserSessionStartedAt }, () => { void chrome.runtime.lastError })
        } catch (e) {}
      }
      resolve()
    })
  } catch (e) {
    browserSessionStartedAt = Date.now()
    resolve()
  }
})
// 会话起始时间本身是 SW 在浏览器启动后首次运行的时间，略晚于浏览器真正启动的时刻，
// 所以留 5 秒宽限：startTime 早于“会话开始 - 5s”的下载项一律视为恢复的历史记录。
const RESTORED_DOWNLOAD_GRACE_MS = 5000
function isRestoredHistoricalDownload(item) {
  if (!item || !item.startTime || !browserSessionStartedAt) return false
  const startedMs = Date.parse(item.startTime)
  if (!Number.isFinite(startedMs)) return false
  return startedMs < browserSessionStartedAt - RESTORED_DOWNLOAD_GRACE_MS
}
// 回退到浏览器下载的 URL 集合，防止接管循环（取消→重新下载→取消→...）
// 使用 Map 记录时间戳，定期清理过期条目
// 注意:命中后不再立即 delete——回退窗口期内(10s)所有匹配下载项一律放行,
// 因为一次回退可能并行产生多个下载项(download-interceptor 的 fallbackLink.click()
// 与 background 的 downloadViaBrowser 同时触发),若一次性消费,其余下载项仍会被
// 接管→再次发送→再次失败→再次回退,形成发送循环。由下方定时器统一清理。
const fallbackBrowserUrls = new Map()
// 最近**接管发送失败**的 URL 集合（15s 窗口）。
// 只记失败：失败后浏览器下载被 resume，同一地址若马上又被点击/触发，
// 短时间内不再重复尝试，避免"接管→发送→失败"紧凑重试。
// 接管**成功**时不记 —— 那时浏览器下载项已被 erase，再记只会让用户
// 15s 内重下同一地址时被莫名放行给浏览器（用户点名）。
// 真正的循环（回退下载产生新下载项）由 fallbackBrowserUrls 覆盖。
const recentTakeoverUrls = new Map()
// 缓存 autoHijackOverride 状态，避免 onCreated 中的异步 storage 读取延迟
// 同步读取是让 cancel 在下载项出现前立即执行的关键
let cachedAutoHijackDisabled = false
try {
  chrome.storage.local.get([AUTO_HIJACK_OVERRIDE_KEY], (res) => {
    cachedAutoHijackDisabled = !!(res && res[AUTO_HIJACK_OVERRIDE_KEY])
  })
} catch (e) {}
// 监听 storage 变化，保持缓存同步
try {
  chrome.storage.onChanged.addListener((changes) => {
    if (changes[AUTO_HIJACK_OVERRIDE_KEY]) {
      cachedAutoHijackDisabled = !!changes[AUTO_HIJACK_OVERRIDE_KEY].newValue
      // 通知所有 content script 更新缓存
      chrome.tabs.query({}, (tabs) => {
        tabs.forEach(tab => {
          chrome.tabs.sendMessage(tab.id, {
            type: 'autoHijackToggled',
            disabled: cachedAutoHijackDisabled
          }).catch(() => {})
        })
      })
    }
  })
} catch (e) {}
// webRequest.onHeadersReceived 预检测到的下载 URL 集合
// 当服务器响应 Content-Disposition: attachment 时，URL 被记录在此
// onCreated 可据此做更快决策（已知是下载，直接 cancel）
const pendingDownloadUrls = new Map()
setInterval(() => {
  const now = Date.now()
  for (const [url, ts] of pendingDownloadUrls) {
    if (now - ts > 15000) {
      pendingDownloadUrls.delete(url)
    }
  }
}, 10000)
setInterval(() => {
  const now = Date.now()
  for (const [url, ts] of fallbackBrowserUrls) {
    if (now - ts > 10000) {
      fallbackBrowserUrls.delete(url)
    }
  }
}, 10000)
setInterval(() => {
  const now = Date.now()
  for (const [url, ts] of recentTakeoverUrls) {
    if (now - ts > 15000) {
      recentTakeoverUrls.delete(url)
    }
  }
}, 10000)
let sessionToken = null
let tokenVersion = null
let lastKnownTheme = null
let isAuthenticating = false
let authPromise = null
let isInitialized = false

const saveSessionToStorage = () => {
  try {
    chrome.storage.local.set({
      [SESSION_TOKEN_KEY]: sessionToken,
      [TOKEN_VERSION_KEY]: tokenVersion
    }, () => {})
  } catch (e) {}
}

const clearSessionToken = () => {
  sessionToken = null
  tokenVersion = null
  try {
    chrome.storage.local.remove([SESSION_TOKEN_KEY, TOKEN_VERSION_KEY], () => {})
  } catch (e) {}
}

const restoreSessionFromStorage = () => {
  return new Promise((resolve) => {
    try {
      chrome.storage.local.get([SESSION_TOKEN_KEY, TOKEN_VERSION_KEY, 'uiTheme', CLIENT_OFFLINE_KEY, WS_AUTH_TIME_KEY], (res) => {
        if (res) {
          if (res[SESSION_TOKEN_KEY]) {
            sessionToken = res[SESSION_TOKEN_KEY]
          }
          if (res[TOKEN_VERSION_KEY] !== null && res[TOKEN_VERSION_KEY] !== undefined) {
            tokenVersion = res[TOKEN_VERSION_KEY]
          }
          const t = res.uiTheme ? `${res.uiTheme}`.toLowerCase() : ''
          if (t === 'dark' || t === 'light') {
            lastKnownTheme = t
          }
          // 恢复"程序离线开始时间戳":SW 冷启动后仍能判断下载项是否在离线期间创建。
          // 仅在本次会话尚未确认程序在线时恢复:WS 认证/HTTP 探测成功会清除该值并
          // 删除 storage 键,若恢复回调晚于清除回调执行(异步竞态),不能把已清除的
          // 陈旧值再写回内存,否则接管决策会把"离线期间创建"误判到之后的所有下载,
          // 导致程序明明在线却始终放行浏览器下载。
          if (res[CLIENT_OFFLINE_KEY] && typeof res[CLIENT_OFFLINE_KEY] === 'number' && lastOnlineAt === 0) {
            clientOfflineSince = res[CLIENT_OFFLINE_KEY]
          }
          // 恢复"程序最近一次启动时间"(WS 认证成功时间)
          if (res[WS_AUTH_TIME_KEY] && typeof res[WS_AUTH_TIME_KEY] === 'number') {
            wsAuthTime = res[WS_AUTH_TIME_KEY]
          }
        }
        console.log('[Background] Session restored from storage:', sessionToken ? 'token exists' : 'no token')
        resolve()
      })
    } catch (e) {
      resolve()
    }
  })
}

const fetchHandshake = async () => {
  try {
    const hosts = ['127.0.0.1', 'localhost']
    // 并行探测两个 host,任一成功即返回,避免串行等待放大接管延迟
    const results = await Promise.allSettled(hosts.map(h => {
      const url = `http://${h}:${CHANNEL_PORT}/lerxu/handshake`
      return fetchWithTimeout(url, { method: 'GET' }, 1500)
    }))
    for (const r of results) {
      if (r.status === 'fulfilled' && r.value && r.value.ok) {
        const data = await r.value.json().catch(() => null)
        if (data && data.challenge) {
          console.log('[Background] Challenge acquired:', data.challenge)
          return data
        }
      }
    }
  } catch (e) {
    console.log('[Background] Failed to fetch handshake:', e)
  }
  return null
}

const authorizeWithChallenge = async (challenge) => {
  try {
    const extensionId = chrome.runtime.id
    const timestamp = Date.now()

    // 生成签名
    const signatureString = `${challenge}${extensionId}${timestamp}`

    // 使用简单的哈希作为签名
    const encoder = new TextEncoder()
    const encodedData = encoder.encode(signatureString)
    const hashBuffer = await crypto.subtle.digest('SHA-256', encodedData)
    const hashArray = Array.from(new Uint8Array(hashBuffer))
    const signature = hashArray.map(byte => byte.toString(16).padStart(2, '0')).join('')

    console.log('[Background] Authorizing with challenge:', challenge.substring(0, 8) + '...')

    // 直接使用 fetchWithTimeout，避免 tryChannel 的循环
    const hosts = ['127.0.0.1', 'localhost']
    // 并行提交签名:两个 host 同时探测,任一成功即返回。
    // 应用侧 challenge 一次性使用,竞态失败方会收到 401,由 allSettled 忽略
    const results = await Promise.allSettled(hosts.map(h => {
      const url = `http://${h}:${CHANNEL_PORT}/lerxu/authorize`
      return fetchWithTimeout(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          challenge,
          signature,
          extensionId,
          timestamp
        })
      }, 1500)
    }))
    for (const r of results) {
      if (r.status === 'fulfilled' && r.value && r.value.ok) {
        const data = await r.value.json().catch(() => null)
        if (data && data.token) {
          sessionToken = data.token
          tokenVersion = data.tokenVersion
          saveSessionToStorage()
          console.log('[Background] Session token acquired:', sessionToken.substring(0, 20) + '...', 'version:', tokenVersion)
          return data
        }
      }
    }

    console.log('[Background] Authorization failed for all hosts')
    return null
  } catch (e) {
    console.log('[Background] Failed to authorize:', e)
    return null
  }
}

const getConfig = () => {
  return new Promise((resolve) => {
    chrome.storage.local.get(defaults, (cfg) => resolve(cfg || defaults))
  })
}

const setConfig = (data) => {
  return new Promise((resolve) => {
    chrome.storage.local.set(data, () => resolve(true))
  })
}

const tryRpc = async (host, port) => {
  try {
    const rpc = `http://${host}:${port}/jsonrpc`
    const body = { jsonrpc: '2.0', id: Date.now(), method: 'aria2.getVersion', params: [''] }
    const res = await fetch(rpc, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    if (res.ok) return { host, port }
  } catch (e) {}
  return null
}

const probeRpc = async () => {
  const candidates = [
    ['127.0.0.1', 16800],
    ['localhost', 16800],
    ['127.0.0.1', 6800],
    ['localhost', 6800]
  ]
  for (const [h, p] of candidates) {
    const ok = await tryRpc(h, p)
    if (ok) {
      await setConfig({ ...(await getConfig()), host: ok.host, port: ok.port })
      return ok
    }
  }
  return { host: defaults.host, port: defaults.port }
}

let lastConnectedAt = 0
let isHealthy = false // 添加健康状态标记

const fetchWithTimeout = (url, options = {}, timeout = 2000) => {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), timeout)
    fetch(url, options).then((res) => {
      clearTimeout(timer)
      resolve(res)
    }).catch((err) => {
      clearTimeout(timer)
      reject(err)
    })
  })
}

// === 直播流识别 ===
// 内容脚本嗅探到直播形态的资源后询问"这是不是直播"：由 SW 代抓
// （host_permissions 不受页面 CORS 限制）。两类形态、两套判定：
//   - HLS 清单（m3u8）：判定口径与下载引擎一致 —— 没有 `#EXT-X-ENDLIST`
//     且不是 `#EXT-X-PLAYLIST-TYPE:VOD` 就是直播/滚动窗口；主清单自身没有
//     ENDLIST（那是媒体清单层级的标签），往下跟一层变体；
//   - FLV（HTTP-FLV）：判定口径同样与下载引擎一致 —— **没有 Content-Length
//     的 chunked 长连接才是直播**（服务器永远不收尾，按点播下载会得到一条
//     永不完成的任务）；带总长的是点播文件。正文再用 FLV 文件头魔数确认。
const liveProbeCache = new Map() // url → { at, result }
const LIVE_PROBE_TTL = 60 * 1000
const LIVE_PROBE_MAX_BYTES = 256 * 1024
const FLV_HEAD_BYTES = 8

/**
 * 纯函数：分析清单文本是不是直播（供测试与 probeStreamLive 复用）。
 * 返回 { manifest, master, live?, variantUri? }。
 */
const analyzeManifestTextForLive = (text) => {
  if (!text || !text.includes('#EXTM3U')) return { manifest: false }
  if (text.includes('#EXT-X-STREAM-INF')) {
    // 主清单：取第一个变体地址（相对地址由调用方用清单地址解析）
    const lines = text.split(/\r?\n/)
    for (let i = 0; i < lines.length; i++) {
      if (!lines[i].trim().startsWith('#EXT-X-STREAM-INF')) continue
      for (let j = i + 1; j < lines.length; j++) {
        const u = lines[j].trim()
        if (!u || u.startsWith('#')) continue
        return { manifest: true, master: true, variantUri: u }
      }
    }
    return { manifest: true, master: true, variantUri: '' }
  }
  const endlist = text.includes('#EXT-X-ENDLIST')
  const vod = /#EXT-X-PLAYLIST-TYPE\s*:\s*VOD/i.test(text)
  return { manifest: true, master: false, live: !endlist && !vod }
}

/**
 * 纯函数：FLV 响应头 + 正文首块 → 是不是直播（供测试与 probeStreamLive 复用）。
 *
 * - `contentLength`：响应头的原始字符串（缺失为 null）；
 * - `head`：正文开头若干字节（只有"没有总长"时才会去读）。
 *
 * 返回 `{ flv, live }`：`flv: false` = 这条不是 FLV（判不了，不显示徽章）。
 * 判定与下载引擎同一口径：像 FLV（MIME / 地址 / 魔数）且**服务器没给总长**
 * → 直播；有总长 → 点播文件（不是直播任务）。
 */
const analyzeFlvHead = ({ url, contentType, contentLength, head }) => {
  const ct = `${contentType || ''}`.toLowerCase()
  const urlSaysFlv = /\.flv(?:[?#]|$)/i.test(`${url || ''}`)
  const magic = !!(
    head && head.length >= 3 &&
    head[0] === 0x46 && head[1] === 0x4c && head[2] === 0x56
  )
  if (!ct.includes('flv') && !urlSaysFlv && !magic) return { flv: false, live: false }
  const raw = contentLength === null || contentLength === undefined || contentLength === ''
    ? null
    : Number(contentLength)
  const hasLength = Number.isFinite(raw) && raw > 0
  return { flv: true, live: !hasLength }
}

const readManifestHead = async (url, timeout, referer) => {
  const options = { method: 'GET', credentials: 'include', cache: 'no-store' }
  if (referer) {
    // 部分 CDN 会校验 Referer；fetch 的 referrer 选项比手写请求头可靠
    options.referrer = referer
    options.referrerPolicy = 'no-referrer-when-downgrade'
  }
  const resp = await fetchWithTimeout(url, options, timeout)
  if (!resp || !resp.ok) return ''
  let text = ''
  try {
    text = await resp.text()
  } catch (e) {
    return ''
  }
  if (typeof text !== 'string') return ''
  return text.length > LIVE_PROBE_MAX_BYTES ? text.slice(0, LIVE_PROBE_MAX_BYTES) : text
}

// === HLS 主清单解析（给资源窗列清晰度用） ===
// 嗅探到的常常是主清单（master.m3u8）本身：里面每一路变体都是一档清晰度。
// 内容脚本点击「下载视频」时把清单地址发过来，这里代抓并解析出
//   - variants: 各档位（含 RESOLUTION / CODECS / AUDIO 组）；
//   - nonVideoUrls: 独立音轨 / 字幕 / I 帧清单（不是视频选项）。
// 只读清单文件（256KB 上限），不碰媒体分片。
const parseHlsAttributeList = (text) => {
  const out = {}
  const source = `${text || ''}`
  let i = 0
  while (i < source.length) {
    while (i < source.length && (source[i] === ',' || /\s/.test(source[i]))) i++
    const eq = source.indexOf('=', i)
    if (eq < 0) break
    const key = source.slice(i, eq).trim().toUpperCase()
    if (!key) break
    let j = eq + 1
    let value = ''
    if (source[j] === '"') {
      j++
      const start = j
      while (j < source.length && source[j] !== '"') j++
      value = source.slice(start, j)
      j++
    } else {
      const start = j
      while (j < source.length && source[j] !== ',') j++
      value = source.slice(start, j).trim()
    }
    out[key] = value
    const comma = source.indexOf(',', j)
    if (comma < 0) break
    i = comma + 1
  }
  return out
}

const resolveHlsUrl = (baseUrl, uri) => {
  try {
    const url = new URL(`${uri || ''}`.trim(), baseUrl)
    return /^https?:$/i.test(url.protocol) ? url.href : ''
  } catch (e) {
    return ''
  }
}

const hlsQualityFromHeight = (height) => {
  const h = Number(height) || 0
  if (h >= 2000) return '4K'
  if (h >= 1400) return '1440P'
  if (h >= 1000) return '1080P'
  if (h >= 700) return '720P'
  if (h >= 460) return '480P'
  if (h >= 340) return '360P'
  if (h >= 220) return '240P'
  return ''
}

const hlsCodecName = (codecs) => {
  const text = `${codecs || ''}`.toLowerCase()
  if (text.includes('av01')) return 'AV1'
  if (text.includes('hev1') || text.includes('hvc1') || text.includes('h265')) return 'HEVC (H.265)'
  if (text.includes('avc1') || text.includes('avc') || text.includes('h264')) return 'AVC (H.264)'
  return 'HLS'
}

const parseHlsMasterInfo = (text, baseUrl) => {
  if (!text || !text.includes('#EXTM3U')) return null
  const lines = text.split(/\r?\n/)
  const variants = []
  const nonVideoUrls = []
  let pending = null

  for (const rawLine of lines) {
    const line = rawLine.trim()
    if (!line) continue

    if (line.startsWith('#EXT-X-MEDIA:')) {
      const attrs = parseHlsAttributeList(line.slice('#EXT-X-MEDIA:'.length))
      const url = attrs.URI ? resolveHlsUrl(baseUrl, attrs.URI) : ''
      if (url) nonVideoUrls.push(url)
      continue
    }
    if (line.startsWith('#EXT-X-I-FRAME-STREAM-INF:')) {
      const attrs = parseHlsAttributeList(line.slice('#EXT-X-I-FRAME-STREAM-INF:'.length))
      const url = attrs.URI ? resolveHlsUrl(baseUrl, attrs.URI) : ''
      if (url) nonVideoUrls.push(url)
      continue
    }
    if (line.startsWith('#EXT-X-STREAM-INF:')) {
      pending = parseHlsAttributeList(line.slice('#EXT-X-STREAM-INF:'.length))
      continue
    }
    if (line.startsWith('#')) continue

    if (pending) {
      const attrs = pending
      pending = null
      const url = resolveHlsUrl(baseUrl, line)
      if (!url) continue
      const resolution = `${attrs.RESOLUTION || ''}`
      const matched = resolution.match(/(\d{2,4})x(\d{2,4})/i)
      const width = matched ? Number(matched[1]) : 0
      const height = matched ? Number(matched[2]) : 0
      const bandwidth = Number(attrs.BANDWIDTH || attrs['AVERAGE-BANDWIDTH']) || 0
      const name = `${attrs.NAME || ''}`.trim()
      let quality = hlsQualityFromHeight(height)
      if (!quality && name) quality = name
      if (!quality && bandwidth > 0) quality = `${Math.round(bandwidth / 1000)} kbps`
      variants.push({
        url,
        bandwidth,
        width,
        height,
        frameRate: `${attrs['FRAME-RATE'] || ''}`,
        name,
        codecs: `${attrs.CODECS || ''}`,
        audioGroup: `${attrs.AUDIO || ''}`.trim(),
        quality: quality || '原始画质',
        codecName: hlsCodecName(attrs.CODECS)
      })
    }
  }

  return {
    master: variants.length > 0 || /#EXT-X-STREAM-INF/i.test(text),
    variants,
    nonVideoUrls
  }
}

const resolveHlsManifestInfo = async (url, referer) => {
  try {
    if (!/^https?:/i.test(`${url || ''}`)) return null
    const text = await readManifestHead(url, 5000, referer)
    if (!text) return null
    return parseHlsMasterInfo(text, url)
  } catch (e) {
    return null
  }
}

/**
 * 抓 FLV 响应的判定素材：响应头 + （仅当没有总长时）正文首块。
 *
 * 有 `Content-Length` = 点播文件：读完响应头立刻掐断，正文一个字节都不下；
 * 没有总长才读一点正文验 FLV 魔数（直播流是不会结束的，读完首块马上取消）。
 */
const readFlvHead = async (url, timeout, referer) => {
  const ac = new AbortController()
  const timer = setTimeout(() => ac.abort(), timeout)
  const options = {
    method: 'GET',
    credentials: 'include',
    cache: 'no-store',
    signal: ac.signal
  }
  if (referer) {
    options.referrer = referer
    options.referrerPolicy = 'no-referrer-when-downgrade'
  }
  try {
    const resp = await fetch(url, options)
    if (!resp || !resp.ok) return null
    const contentType = resp.headers.get('content-type') || ''
    const contentLength = resp.headers.get('content-length')
    let head = null
    if (!contentLength && resp.body && typeof resp.body.getReader === 'function') {
      const reader = resp.body.getReader()
      try {
        const first = await reader.read()
        head = first && first.value ? first.value.slice(0, FLV_HEAD_BYTES) : null
      } catch (e) {
        head = null
      }
      try { reader.cancel() } catch (e) {}
    }
    return { contentType, contentLength, head }
  } catch (e) {
    return null
  } finally {
    clearTimeout(timer)
    try { ac.abort() } catch (e) {}
  }
}

/**
 * 抓取并判定直播。返回 `{ live: boolean }`；无法判定（网络失败 /
 * 不是清单也不是 FLV / 主清单没有变体）返回 null —— 调用方按"未知"
 * 处理（不显示徽章）。
 *
 * `kind`：内容脚本给的形态提示（`'hls'` / `'flv'`），省一次白抓；
 * 缺失时先按清单判、判不出来再按 FLV 判（老内容脚本也能工作）。
 */
const probeStreamLive = async (url, kind, referer) => {
  if (!url || !/^https?:/i.test(url)) return null
  const now = Date.now()
  const hit = liveProbeCache.get(url)
  if (hit && now - hit.at < LIVE_PROBE_TTL) return hit.result
  let result = null
  const probeFlv = async () => {
    const head = await readFlvHead(url, 8000, referer)
    if (!head) return
    const a = analyzeFlvHead({ url, ...head })
    if (a.flv) result = { live: !!a.live }
  }
  try {
    if (kind === 'flv') {
      await probeFlv()
    } else {
      const text = await readManifestHead(url, 8000, referer)
      const a = analyzeManifestTextForLive(text)
      if (a.manifest && !a.master) {
        result = { live: !!a.live }
      } else if (a.manifest && a.master && a.variantUri) {
        let variantUrl = a.variantUri
        try {
          variantUrl = new URL(a.variantUri, url).toString()
        } catch (e) {}
        const vtext = await readManifestHead(variantUrl, 8000, referer)
        const va = analyzeManifestTextForLive(vtext)
        if (va.manifest && !va.master) {
          result = { live: !!va.live }
        }
      }
      if (!result) await probeFlv()
    }
  } catch (e) {
    result = null
  }
  if (result) {
    liveProbeCache.set(url, { at: now, result })
    // 简单限容：超了删最早的一条（Map 保持插入序）
    while (liveProbeCache.size > 200) {
      const oldest = liveProbeCache.keys().next().value
      liveProbeCache.delete(oldest)
    }
  }
  return result
}

const CHANNEL_PORT = 16900

// === WebSocket 通道(主通道) ===
// 相比 HTTP + token 通道:
//   - 长连接复用,无重复 HTTP 握手与每次请求的 token 认证开销(接管更快)
//   - 认证在连接层完成(challenge + 签名),消息不再携带 token,暴露面更小
//   - 服务器校验 Origin 仅允许扩展来源,本机其他进程/网页无法伪造请求
//   - MV3 中活动 WebSocket 使 Service Worker 保持存活,接管链路不被回收
const WS_PATH = '/ws'
let wsSocket = null
let wsAuthenticated = false
let wsConnecting = false
let wsReconnectDelay = 1000
let wsReconnectTimer = null
let wsConnectStartedAt = 0
let wsSeq = 0
const wsPending = new Map()

// 通过 WebSocket 发送请求并等待响应(id 关联)
const wsRequest = (type, params, timeout = 5000) => {
  return new Promise((resolve, reject) => {
    if (!wsSocket || wsSocket.readyState !== WebSocket.OPEN || !wsAuthenticated) {
      reject(new Error('ws not ready'))
      return
    }
    const id = ++wsSeq
    const timer = setTimeout(() => {
      wsPending.delete(id)
      reject(new Error('ws timeout'))
    }, timeout)
    wsPending.set(id, { resolve, reject, timer })
    try {
      wsSocket.send(JSON.stringify({ id, type, params }))
    } catch (e) {
      clearTimeout(timer)
      wsPending.delete(id)
      reject(e)
    }
  })
}

// 应用 → 扩展的反向请求：资源窗选完集数后逐集取播放地址。
// 转发给发起该资源窗的标签页里的内容脚本 —— 只有页面上下文带得上
// 用户的 Cookie 与正确的 Referer（付费 / 会员集数尤其依赖这两样）。
const handleBiliPlayUrlReverseRequest = (msg) => {
  const reply = (payload) => {
    try {
      if (wsSocket && wsSocket.readyState === WebSocket.OPEN) {
        wsSocket.send(JSON.stringify({ id: msg.id, ...payload }))
      }
    } catch (e) {}
  }
  const params = msg.params || {}
  const tabId = Number(params.tabId)
  const episodes = Array.isArray(params.episodes) ? params.episodes : []
  if (!tabId || episodes.length === 0) {
    reply({ error: 'invalid playurl request' })
    return
  }
  try {
    // frameId: 0 —— 内容脚本是 all_frames 注入的，不指定会连广告/内嵌 iframe
    // 一起收到；它们不是 B 站页面，会先回一个 "not bilibili" 把主页面顶掉。
    chrome.tabs.sendMessage(
      tabId,
      { type: 'lerxu-fetch-bili-playurl', episodes },
      { frameId: 0 },
      (resp) => {
        const lastError = chrome.runtime.lastError
        if (lastError) {
          reply({ error: lastError.message || '无法连接网页，请刷新页面后重试' })
          return
        }
        if (!resp) {
          reply({ error: '网页无响应，请刷新页面后重试' })
          return
        }
        if (resp.error) {
          reply({ error: resp.error })
          return
        }
        reply({ result: resp.result })
      }
    )
  } catch (e) {
    reply({ error: e && e.message ? e.message : '无法连接网页' })
  }
}

// 连接层认证:对服务器下发的 challenge 签名后回传
const handleWsChallenge = async (challenge) => {
  try {
    const extensionId = chrome.runtime.id
    const timestamp = Date.now()
    const signatureString = `${challenge}${extensionId}${timestamp}`
    const hashBuffer = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(signatureString))
    const hashArray = Array.from(new Uint8Array(hashBuffer))
    const signature = hashArray.map(byte => byte.toString(16).padStart(2, '0')).join('')
    if (wsSocket && wsSocket.readyState === WebSocket.OPEN) {
      wsSocket.send(JSON.stringify({ type: 'authorize', challenge, signature, extensionId, timestamp }))
    }
  } catch (e) {
    try { wsSocket.close() } catch (_) {}
  }
}

const handleWsDisconnect = () => {
  wsConnecting = false
  wsAuthenticated = false
  wsSocket = null
  // 拒绝所有在途请求,调用方会回退 HTTP 或浏览器下载
  for (const [, p] of wsPending) {
    clearTimeout(p.timer)
    p.reject(new Error('ws closed'))
  }
  wsPending.clear()
  if (lastConnectionCheck.connected) {
    notifyConnectionChange(false)
  }
  lastConnectionCheck.connected = false
  lastConnectionCheck.lastCheckTime = Date.now()
  // 指数退避重连
  if (wsReconnectTimer) {
    clearTimeout(wsReconnectTimer)
  }
  wsReconnectTimer = setTimeout(() => {
    // 定时器已兑现，立即置空：看门狗用 !wsReconnectTimer 判断"没有排定的
    // 重连"，残留的过期 id 会让看门狗永远认为重连已在路上而不再介入
    wsReconnectTimer = null
    wsConnect()
    wsReconnectDelay = Math.min(wsReconnectDelay * 2, 8000)
  }, wsReconnectDelay)
}

const wsConnect = () => {
  if (wsConnecting || (wsSocket && (wsSocket.readyState === WebSocket.OPEN || wsSocket.readyState === WebSocket.CONNECTING))) {
    return
  }
  wsConnecting = true
  wsConnectStartedAt = Date.now()
  try {
    const ws = new WebSocket(`ws://127.0.0.1:${CHANNEL_PORT}${WS_PATH}`)
    wsSocket = ws
    wsAuthenticated = false

    // 连接挂起保护：握手黑洞时 onclose 永不触发，退避重连链就此中断；
    // 服务端异常时也可能连上却不发 challenge/authorized。
    // 10 秒内未握手成功或未完成认证就主动 close，触发 onclose 回到重连链。
    setTimeout(() => {
      if (ws.readyState === WebSocket.CONNECTING ||
          (ws.readyState === WebSocket.OPEN && !wsAuthenticated && wsSocket === ws)) {
        try { ws.close() } catch (_) {}
      }
    }, 10000)

    ws.onmessage = (ev) => {
      let msg
      try {
        msg = JSON.parse(ev.data)
      } catch (e) {
        return
      }
      if (msg.type === 'challenge') {
        handleWsChallenge(msg.challenge)
      } else if (msg.type === 'authorized') {
        wsAuthenticated = true
        wsConnecting = false
        wsReconnectDelay = 1000
        // 记录程序本次启动时间(WS 认证成功 = 程序必然已启动并监听端口)
        // 持久化到 storage:SW 冷启动后仍可判断下载项是否创建于程序启动前
        wsAuthTime = Date.now()
        try {
          chrome.storage.local.set({ [WS_AUTH_TIME_KEY]: wsAuthTime }, () => {})
        } catch (e) {}
        if (!lastConnectionCheck.connected) {
          notifyConnectionChange(true)
        }
        lastConnectionCheck.connected = true
        lastConnectionCheck.lastCheckTime = Date.now()
        console.log('[Background] WebSocket channel authenticated')
        // 连接就绪后立即同步一次配置
        syncExtConfigFromClient().catch(() => {})
      } else if (msg.type === 'error') {
        console.log('[Background] WebSocket server error:', msg.error)
      } else if (msg.type === 'bili-playurl' && msg.id !== undefined) {
        // 应用反向请求：按集取播放地址（见 handleBiliPlayUrlReverseRequest）
        handleBiliPlayUrlReverseRequest(msg)
      } else if (msg.id !== undefined) {
        const pending = wsPending.get(msg.id)
        if (pending) {
          clearTimeout(pending.timer)
          wsPending.delete(msg.id)
          if (msg.error) {
            pending.reject(new Error(msg.error))
          } else {
            pending.resolve(msg.result)
          }
        }
      }
    }

    ws.onclose = () => {
      // 仅处理"当前"socket 的断开：看门狗强关旧连接并重连后，
      // 旧 socket 的 close 回调可能迟到，误清掉新连接的状态
      if (wsSocket === ws) {
        handleWsDisconnect()
      }
    }

    ws.onerror = () => {
      // onclose 会随之触发,统一在 handleWsDisconnect 处理
    }
  } catch (e) {
    wsConnecting = false
  }
}

// === MV3 重连看门狗（chrome.alarms，系统级唤醒） ===
// 应用更新期间程序会停机数分钟，Service Worker 里基于 setTimeout 的
// 退避重连链可能被 Chrome 回收（MV3 SW 生命周期），导致程序恢复后
// 扩展永远不再尝试连接——这正是"更新程序后扩展失效"的兜底修复点：
// 每分钟由 alarm 唤醒检查，通道断开且没有排定的重连时主动重启重连。
try {
  const WS_WATCHDOG_ALARM = 'lerxu-ws-watchdog'
  chrome.alarms.create(WS_WATCHDOG_ALARM, { periodInMinutes: 1 })
  chrome.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name !== WS_WATCHDOG_ALARM) {
      return
    }
    // CONNECTING 超过 15 秒视为挂起：握手黑洞时 onclose 不触发、
    // wsConnecting 卡为 true，会同时挡住退避链与看门狗自身，
    // 这里强制关闭并复位，让后续判断立刻发起重连
    const rawState = wsSocket ? wsSocket.readyState : null
    if (rawState === WebSocket.CONNECTING && wsConnectStartedAt > 0 &&
        Date.now() - wsConnectStartedAt > 15000) {
      try { wsSocket.close() } catch (_) {}
      wsConnecting = false
    }
    const state = wsSocket ? wsSocket.readyState : null
    const isDown = !wsSocket || state === WebSocket.CLOSED || state === WebSocket.CLOSING
    if (isDown && !wsConnecting && !wsReconnectTimer) {
      wsReconnectDelay = 1000
      wsConnect()
    }
  })
} catch (e) {
  console.warn('[Background] WS watchdog unavailable:', e)
}

// HTTP 兜底通道:按 type 映射回原 /lerxu/* 端点
const httpChannelRequest = async (type, params, timeout) => {
  try {
    switch (type) {
      case 'add': {
        const reqOptions = {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(params)
        }
        // add 是非幂等操作(创建任务):不做"失败后 150ms 盲重发"——
        // 服务器可能已处理任务但响应慢/丢包,盲重发会产生重复任务。
        // 改为延长单次超时 + singleHost(只试一个 host),宁缺毋滥,
        // 失败由调用方(addUriFromContent/executeTakeover)走回退流程。
        const ok = await tryChannel('/lerxu/add', { ...reqOptions, singleHost: true }, Math.max(timeout, 3000))
        if (!ok) return { ok: false }
        const data = await ok.resp.json().catch(() => ({}))
        return { ok: !!(data && data.ok), data }
      }
      case 'ext-config-get': {
        const ok = await tryChannel('/lerxu/ext-config', { method: 'GET' }, timeout)
        if (!ok || !ok.resp || !ok.resp.ok) return { ok: false }
        const data = await ok.resp.json().catch(() => null)
        return { ok: !!data, data }
      }
      case 'ext-config-set': {
        const ok = await tryChannel('/lerxu/ext-config', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(params || {})
        }, timeout)
        return { ok: !!(ok && ok.resp && ok.resp.ok) }
      }
      case 'locale': {
        const ok = await tryChannel('/lerxu/locale', { method: 'GET' }, timeout)
        if (!ok || !ok.resp || !ok.resp.ok) return { ok: false }
        const data = await ok.resp.json().catch(() => null)
        return { ok: !!data, data }
      }
      case 'tasks': {
        const ok = await tryChannel('/lerxu/tasks', { method: 'GET' }, timeout)
        if (!ok || !ok.resp || !ok.resp.ok) return { ok: false, data: { tasks: [] } }
        const data = await ok.resp.json().catch(() => null)
        return { ok: !!data, data: data || { tasks: [] } }
      }
      case 'version': {
        const ok = await tryChannel('/lerxu/version', { method: 'GET' }, timeout)
        if (!ok || !ok.resp || !ok.resp.ok) return { ok: false }
        const data = await ok.resp.json().catch(() => null)
        return { ok: !!data, data }
      }
      case 'health': {
        const ok = await tryChannel('/lerxu/health', { method: 'GET' }, timeout)
        return { ok: !!(ok && ok.resp && ok.resp.ok) }
      }
      default:
        return { ok: false }
    }
  } catch (e) {
    return { ok: false }
  }
}

// 统一通道入口:优先 WebSocket 长连接(认证已在连接层完成),
// 失败时回退 HTTP(兼容旧版应用/WS 异常场景)。
// 返回 { ok: 业务是否成功, data } —— 与 httpChannelRequest 保持统一语义
const channelRequest = async (type, params, httpTimeout = 1500) => {
  if (wsSocket && wsSocket.readyState === WebSocket.OPEN && wsAuthenticated) {
    try {
      const data = await wsRequest(type, params)
      // add / bili-resource 的业务结果在 data.ok 中(invalid url / 载荷不合法
      // 等失败场景),提取为统一 ok —— 失败时内容脚本要回退到直发流程
      if (type === 'add' || type === 'bili-resource') {
        return { ok: !!(data && data.ok), data }
      }
      return { ok: true, data }
    } catch (e) {
      // WS 请求失败,回退 HTTP
    }
  }
  return httpChannelRequest(type, params, httpTimeout)
}

// 语言代码映射:客户端语言 -> 浏览器语言
const localeMap = {
  'zh-CN': 'zh_CN',
  'zh-TW': 'zh_TW',
  'en-US': 'en',
  'ja': 'ja',
  'ko': 'ko',
  'es': 'es',
  'fr': 'fr',
  'de': 'de',
  'ru': 'ru'
}

// 将浏览器 UI 语言映射为扩展内部语言代码
const getBrowserFallbackLocale = () => {
  const lang = chrome.i18n.getUILanguage()
  if (lang.startsWith('zh-CN') || lang.startsWith('zh_CN')) return 'zh_CN'
  if (lang.startsWith('zh-TW') || lang.startsWith('zh_TW')) return 'zh_TW'
  if (lang.startsWith('ja')) return 'ja'
  if (lang.startsWith('ko')) return 'ko'
  if (lang.startsWith('es')) return 'es'
  if (lang.startsWith('fr')) return 'fr'
  if (lang.startsWith('de')) return 'de'
  if (lang.startsWith('ru')) return 'ru'
  return 'en'
}

// 连接状态管理 - 简化版,实时检测
let lastConnectionCheck = {
  connected: false,
  lastCheckTime: 0
}

// 通知 popup 连接状态变化
// clientOfflineSince:程序最近一次"变为离线"的时间戳(ms),0 表示从未离线
// (或从未观察到离线)。持久化到 storage,SW 冷启动后仍可据此判断某个下载项
// 是否创建于程序离线期间 → 该下载项由浏览器完成,接管会丢失进度,必须放行。
// 之所以用"离线开始时间"而非"在线时间":程序一直在线时 SW 可能冷启动重启,
// 内存中的在线时间戳会丢失,而"离线开始时间"在冷启动后仍能从 storage 恢复,
// 避免误判"程序在线期间创建的下载项"为离线期间创建。
let clientOfflineSince = 0
let wsAuthTime = 0 // 最近一次 WS 认证成功的时间戳(ms):程序本次启动的可靠代理
let lastOnlineAt = 0 // 本 SW 会话内最近一次确认程序在线的时间戳(ms),0 = 尚未确认过
const CLIENT_OFFLINE_KEY = 'clientOfflineSince'
const WS_AUTH_TIME_KEY = 'wsAuthTime'
const notifyConnectionChange = (connected) => {
  console.log('[Background] Connection state changed:', connected ? 'connected' : 'disconnected')
  if (!connected) {
    if (!clientOfflineSince) {
      clientOfflineSince = Date.now()
      try {
        chrome.storage.local.set({ [CLIENT_OFFLINE_KEY]: clientOfflineSince }, () => {})
      } catch (e) {}
    }
  } else {
    lastOnlineAt = Date.now()
    if (clientOfflineSince) {
      clientOfflineSince = 0
      try {
        chrome.storage.local.remove([CLIENT_OFFLINE_KEY], () => {})
      } catch (e) {}
    }
  }
  chrome.runtime.sendMessage({
    type: 'connectionChanged',
    connected: connected
  }).catch(() => {
    // 忽略错误(可能没有打开的popup)
  })
}

// 缓存上次成功的 host，避免每次都遍历两个
let cachedHost = null

const tryChannel = async (path, options = {}, timeout = 1000, allowRetry = true) => {
  // 对于需要认证的请求，先确保 token 有效
  if (!path.startsWith('/lerxu/handshake') && !path.startsWith('/lerxu/authorize')) {
    const tokenValid = await ensureSessionToken()
    if (!tokenValid) {
      console.log('[Background] Failed to ensure session token')
      return null
    }
  }

  // 优先使用缓存的 host，失败后再尝试全部
  // singleHost 模式(add 等非幂等操作专用):只试一个 host,避免同一请求
  // 先后发往 127.0.0.1 与 localhost 造成重复提交;两个地址本就指向本机同一进程,
  // 第一个不通时第二个几乎必然不通,单 host 的容错损失可忽略
  const allHosts = ['127.0.0.1', 'localhost']
  const hosts = options.singleHost
    ? [cachedHost || '127.0.0.1']
    : (cachedHost ? [cachedHost, ...allHosts.filter(h => h !== cachedHost)] : allHosts)

  for (const h of hosts) {
    try {
      const url = `http://${h}:${CHANNEL_PORT}${path}`
      const headers = { ...options.headers }

      // 只在非认证相关的请求中添加 Authorization header
      if (sessionToken && !path.startsWith('/lerxu/handshake') && !path.startsWith('/lerxu/authorize')) {
        headers['Authorization'] = `Bearer ${sessionToken}`
        if (tokenVersion !== null) {
          headers['X-Token-Version'] = tokenVersion.toString()
        }
      }

      const resp = await fetchWithTimeout(url, { ...options, headers }, timeout)

      if (resp && resp.status === 401 && allowRetry) {
        console.log('[Background] Token invalid (401), clearing and refreshing...')
        clearSessionToken()
        
        // 重新认证
        const authSuccess = await performAuthentication()
        if (authSuccess) {
          console.log('[Background] Re-authorization successful, retrying request...')
          // 重试请求，但不允许再次重试以避免无限循环
          return tryChannel(path, options, timeout, false)
        } else {
          console.log('[Background] Re-authorization failed')
        }
      }

      if (resp && resp.ok) {
        // 缓存成功的 host
        cachedHost = h
        // 记录程序启动时间:WS 不可用但 HTTP 可用时,以 HTTP 认证成功为准
        if (!wsAuthTime) {
          wsAuthTime = Date.now()
          try {
            chrome.storage.local.set({ [WS_AUTH_TIME_KEY]: wsAuthTime }, () => {})
          } catch (e) {}
        }
        // 检测连接状态变化
        if (!lastConnectionCheck.connected) {
          notifyConnectionChange(true)
        }
        lastConnectionCheck.connected = true
        lastConnectionCheck.lastCheckTime = Date.now()
        return { host: h, resp }
      }
    } catch (e) {
      // 静默处理连接失败,不打印日志
    }
  }

  // 所有主机都失败 - 检测连接状态变化
  if (lastConnectionCheck.connected) {
    notifyConnectionChange(false)
  }
  lastConnectionCheck.connected = false
  lastConnectionCheck.lastCheckTime = Date.now()
  // 清除 host 缓存，下次重新探测
  cachedHost = null
  return null
}

const performAuthentication = async () => {
  console.log('[Background] Performing authentication...')
  const handshakeResult = await fetchHandshake()
  if (handshakeResult && handshakeResult.challenge) {
    const authResult = await authorizeWithChallenge(handshakeResult.challenge)
    if (authResult && authResult.token) {
      console.log('[Background] Session token acquired successfully')
      return true
    } else {
      console.log('[Background] Failed to authorize')
      return false
    }
  } else {
    console.log('[Background] Failed to get challenge')
    return false
  }
}

const validateTokenWithHealthCheck = async () => {
  if (!sessionToken) return false
  try {
    const hosts = ['127.0.0.1', 'localhost']
    for (const h of hosts) {
      try {
        const url = `http://${h}:${CHANNEL_PORT}/lerxu/health`
        const resp = await fetchWithTimeout(url, {
          method: 'GET',
          headers: {
            'Authorization': `Bearer ${sessionToken}`,
            'X-Token-Version': tokenVersion !== null ? tokenVersion.toString() : ''
          }
        }, 1500)
        if (resp && resp.ok) {
          return true
        }
        if (resp && resp.status === 401) {
          console.log('[Background] Token validation failed: 401')
          return false
        }
      } catch (e) {
        // 继续尝试下一个host
      }
    }
  } catch (e) {
    console.log('[Background] Token health check error:', e)
  }
  return false
}

const ensureSessionToken = async () => {
  if (isAuthenticating) {
    console.log('[Background] Authentication already in progress, waiting...')
    if (authPromise) {
      return authPromise
    }
    return false
  }

  if (sessionToken) {
    return true
  }

  console.log('[Background] No session token, acquiring...')
  isAuthenticating = true
  authPromise = (async () => {
    try {
      const result = await performAuthentication()
      return result
    } finally {
      isAuthenticating = false
      authPromise = null
    }
  })()

  return authPromise
}

const syncExtConfigFromClient = async () => {
  try {
    const result = await channelRequest('ext-config-get')
    if (!result || !result.ok || !result.data) {
      return
    }
    const data = result.data
    const interceptAllDownloads = !!data.interceptAllDownloads
    const fallbackSaveDialog = !!data.fallbackSaveDialog
    const silentDownload = !!data.silentDownload
    const shiftToggleEnabled = !!data.shiftToggleEnabled
    const minFileSize = Number(data.minFileSize) || 0
    const rawList = Array.isArray(data.skipFileExtensions) ? data.skipFileExtensions : []
    const skipFileExtensions = rawList.map(x => `${x}`.trim().toLowerCase()).filter(Boolean)
    const rawDomainList = Array.isArray(data.excludeDomains) ? data.excludeDomains : []
    const excludeDomains = rawDomainList.map(x => `${x}`.trim()).filter(Boolean)
    
    // 视频嗅探器配置
    const videoSnifferEnabled = data.videoSnifferEnabled !== undefined ? !!data.videoSnifferEnabled : true
    const videoSnifferFormats = Array.isArray(data.videoSnifferFormats) ? data.videoSnifferFormats : ['m4s', 'mp4', 'flv', 'm3u8', 'm3u', 'ts', 'm2ts', 'mts', 'cmfv', 'cmfa', 'mp2t', 'webm', 'mkv', 'mov', 'avi', 'wmv', 'mpd', 'ism', 'ismc', 'ogv', '3gp', 'm4v', 'mpeg', 'mp3', 'm4a', 'aac', 'ogg', 'wav', 'flac', 'opus']
    const videoSnifferAutoCombine = data.videoSnifferAutoCombine !== undefined ? !!data.videoSnifferAutoCombine : true

    const normalizeTheme = (v) => {
      const s = v === undefined || v === null ? '' : `${v}`.toLowerCase()
      if (s === 'dark' || s === 'light') return s
      return null
    }

    const nextTheme = normalizeTheme(data.effectiveTheme) || normalizeTheme(data.theme)
    const themeChanged = nextTheme && nextTheme !== lastKnownTheme
    if (nextTheme) {
      lastKnownTheme = nextTheme
    }
    
    const nextConfig = {
      interceptAllDownloads,
      fallbackSaveDialog,
      silentDownload,
      skipFileExtensions,
      excludeDomains,
      minFileSize,
      shiftToggleEnabled,
      videoSnifferEnabled,
      videoSnifferFormats,
      videoSnifferAutoCombine
    }
    extConfig = nextConfig
    markExtConfigReady()
    applyDownloadUiSetting()
    
    // 持久化完整 extConfig 到 chrome.storage，防止 Service Worker 重启后配置丢失
    chrome.storage.local.set({
      [EXT_CONFIG_STORAGE_KEY]: nextConfig,
      videoSnifferEnabled,
      videoSnifferFormats,
      videoSnifferAutoCombine,
      ...(lastKnownTheme ? { uiTheme: lastKnownTheme } : {})
    }, () => {
      console.log('[Background] extConfig saved to storage')
    })

    // 通知所有 content script 配置已更新
    chrome.tabs.query({}, (tabs) => {
      tabs.forEach(tab => {
        chrome.tabs.sendMessage(tab.id, { type: 'extConfigUpdated' }).catch(() => {})
      })
    })

    if (themeChanged) {
      chrome.runtime.sendMessage({ type: 'themeChanged', theme: lastKnownTheme }).catch(() => {})
    }
  } catch (e) {
  }
}

const startExtConfigPolling = () => {
  if (extConfigTimer) {
    clearInterval(extConfigTimer)
    extConfigTimer = null
  }
  syncExtConfigFromClient()
  extConfigTimer = setInterval(syncExtConfigFromClient, 3000)
}

const sanitizeDownloadFilename = (input) => {
  if (!input) return ''
  const raw = `${input}`.trim()
  if (!raw) return ''
  const base = raw.split(/[\\/]/).pop() || ''
  if (!base) return ''
  return base.replace(/[<>:"/\\|?*\u0000-\u001F]/g, '_').slice(0, 180)
}

// 清理扩展自己发起、但系统保存窗口被取消后残留在 Chrome 下载历史里的记录。
// 这类记录 state=interrupted、reason=USER_CANCELED、filename 为空；下次浏览器
// 启动时 Chromium 可能把它当成未完成的保存窗口恢复，导致再次弹出保存文件弹窗。
const eraseCanceledExtensionDownloads = (url) => {
  try {
    chrome.downloads.search({ state: 'interrupted' }, (items) => {
      if (chrome.runtime.lastError || !Array.isArray(items)) return
      for (const it of items) {
        if (!it || it.byExtensionId !== chrome.runtime.id) continue
        if (url && it.url !== url && it.finalUrl !== url) continue
        const noTarget = !it.filename
        const canceled = it.error === 'USER_CANCELED' || it.error === 'USER_SHUTDOWN'
        if (noTarget || canceled) {
          chrome.downloads.erase({ id: it.id }, () => { void chrome.runtime.lastError })
        }
      }
    })
  } catch (e) {}
}

const downloadViaBrowser = async (url, suggestedFilename, callOptions = {}) => {
  try {
    const sanitizedFilename = sanitizeDownloadFilename(suggestedFilename)
    const useSaveDialog = typeof callOptions.saveAs === 'boolean'
      ? callOptions.saveAs
      : !!extConfig.fallbackSaveDialog
    const downloadOptions = {
      url,
      conflictAction: 'uniquify',
      // 应用未启动等场景下回退到浏览器下载时，默认直接下载到浏览器默认下载目录，
      // 不弹出系统保存窗口；需要保存窗口的用户可在应用设置中开启。
      saveAs: useSaveDialog
    }
    if (sanitizedFilename) {
      downloadOptions.filename = sanitizedFilename
    }
    return await new Promise((resolve) => {
      chrome.downloads.download(downloadOptions, (downloadId) => {
        if (chrome.runtime.lastError) {
          const message = chrome.runtime.lastError.message || 'download failed'
          if (useSaveDialog) eraseCanceledExtensionDownloads(url)
          resolve({ ok: false, error: message })
          return
        }
        markOwnDownload(downloadId)
        resolve({ ok: typeof downloadId === 'number', id: downloadId })
      })
    })
  } catch (e) {
    return { ok: false, error: e && e.message ? e.message : 'download failed' }
  }
}

const isClientAvailable = async () => {
  // 快路径:WS 已认证连接即视为程序在线(连接层已完成 challenge 认证,零网络开销)
  if (wsSocket && wsSocket.readyState === WebSocket.OPEN && wsAuthenticated) {
    // WS 已确认程序在线:若内存中仍残留离线标记(异步恢复竞态/瞬断未清除),
    // 立即清除,否则陈旧的 clientOfflineSince 会让接管决策永久放行浏览器下载
    if (!lastConnectionCheck.connected || clientOfflineSince > 0) {
      notifyConnectionChange(true)
    }
    lastConnectionCheck.connected = true
    lastConnectionCheck.lastCheckTime = Date.now()
    lastOnlineAt = Date.now()
    return true
  }
  const now = Date.now()
  if (now - lastConnectionCheck.lastCheckTime < 1000) {
    return !!lastConnectionCheck.connected
  }
  try {
    const result = await channelRequest('health', undefined, 800)
    return !!(result && result.ok)
  } catch (e) {
    return false
  }
}

const sanitizeHeaderLine = (line) => {
  try {
    const raw = `${line || ''}`.replace(/[\r\n]+/g, ' ').trim()
    if (!raw) return ''
    const idx = raw.indexOf(':')
    if (idx <= 0) return ''
    const k = raw.slice(0, idx).trim()
    const v = raw.slice(idx + 1).trim()
    if (!k || !v) return ''
    // 禁止透传 Origin：浏览器对跨域 GET 不发送 Origin，伪造 Origin
    // （与目标 Host 不同源）是 CDN/WAF 判定伪造请求的特征，导致 403。
    if (/^origin$/i.test(k)) return ''
    return `${k}: ${v}`
  } catch (e) {
    return ''
  }
}

const mergeHeaderLines = (baseLines, extraLines) => {
  try {
    const base = (Array.isArray(baseLines) ? baseLines : []).map(sanitizeHeaderLine).filter(Boolean)
    const extra = (Array.isArray(extraLines) ? extraLines : []).map(sanitizeHeaderLine).filter(Boolean)
    const map = new Map()
    const order = []

    const put = (line, allowOverride) => {
      const idx = line.indexOf(':')
      if (idx <= 0) return
      const key = line.slice(0, idx).trim()
      const value = line.slice(idx + 1).trim()
      if (!key || !value) return
      const lower = key.toLowerCase()
      if (!map.has(lower)) {
        order.push(lower)
        map.set(lower, { key, value })
        return
      }
      if (allowOverride) {
        map.set(lower, { key, value })
      }
    }

    base.forEach(line => put(line, false))
    extra.forEach(line => {
      const idx = line.indexOf(':')
      const k = idx > 0 ? line.slice(0, idx).trim().toLowerCase() : ''
      if (k === 'cookie') {
        put(line, false)
        return
      }
      put(line, true)
    })

    return order.map(lower => {
      const kv = map.get(lower)
      if (!kv) return ''
      return `${kv.key}: ${kv.value}`
    }).filter(Boolean)
  } catch (e) {
    return (Array.isArray(baseLines) ? baseLines : []).map(sanitizeHeaderLine).filter(Boolean)
  }
}

// add 请求在途去重:同一 URL+referer 的请求并发时只发一次,复用同一 Promise。
// 防止以下场景的重复提交:
//   - WS 发送成功但响应超时(5s)回退 HTTP,服务器两侧都收到
//   - 多触发源并发(onCreated/onDeterminingFilename、content script 与接管逻辑)
// add 是非幂等操作,重复提交会创建重复任务,"宁缺毋滥"——请求结束后立即移除,
// 顺序重发由 recentTakeoverUrls 的窗口放行兜底。
const inflightAdds = new Map()

const addUri = async (url, referer, suggestedFilename, extraHeaders, pair, mergeFormat, clip) => {
  try {
    // 快速失败:程序不在线(无 WS 且最近 health 探测失败)时不走 HTTP 认证
    // 兜底(ensureSessionToken→performAuthentication→2 host×1.5s 超时,可达 5~6s),
    // 立即返回 false,调用方直接回退浏览器下载,避免用户空等。
    // 注意:isClientAvailable 内部有 1s 缓存,不会给每次调用增加网络开销。
    if (!(await isClientAvailable())) {
      console.log('[Background] addUri skipped: client offline, url:', url)
      return false
    }
    const key = `${url}\n${referer || ''}`
    if (inflightAdds.has(key)) {
      return inflightAdds.get(key)
    }
    const task = (async () => {
      const baseHeaders = await getHeadersForUrl(url, referer)
      const headers = mergeHeaderLines(baseHeaders, extraHeaders)
      const payload = { url, referer, headers }
      // 配对信息透传给应用（应用端靠它把音视频配到一起合并）
      if (pair && pair.id) {
        payload.pairId = pair.id
        payload.pairRole = pair.role || ''
      }
      // 如果有建议的文件名，添加到请求中
      if (suggestedFilename) {
        payload.suggestedFilename = suggestedFilename
      }
      // 这条资源自己选的合并产出格式（应用按任务落地，缺省走应用设置）
      if (mergeFormat) {
        payload.mergeFormat = `${mergeFormat}`
      }
      // 片段区间（秒）：应用转成引擎选项 clip-start / clip-end
      if (clip && Number.isFinite(clip.start) && Number.isFinite(clip.end) && clip.end > clip.start) {
        payload.clipStart = clip.start
        payload.clipEnd = clip.end
      }
      // WS 主通道认证在连接层完成,无需 token 校验;HTTP 兜底由 tryChannel 内部处理
      const result = await channelRequest('add', payload)
      return !!(result && result.ok)
    })()
    inflightAdds.set(key, task)
    try {
      return await task
    } finally {
      inflightAdds.delete(key)
    }
  } catch (e) {
    return false
  }
}
const getHeadersForUrl = async (url, referer) => {
  const hs = ['X-Lerxu-Source: BrowserExtension']
  try {
    const ua = (typeof navigator !== 'undefined' && navigator.userAgent) ? navigator.userAgent : ''
    if (ua) hs.push(`User-Agent: ${ua}`)
  } catch (_) {}
  if (referer) {
    hs.push(`Referer: ${referer}`)
  }
  try {
    const list = await new Promise((resolve) => {
      chrome.cookies.getAll({ url }, (cookies) => resolve(cookies || []))
    })
    if (Array.isArray(list) && list.length > 0) {
      const cookieStr = list.map(c => `${c.name}=${c.value}`).join('; ')
      if (cookieStr) hs.push(`Cookie: ${cookieStr}`)
    }
  } catch (_) {}
  return hs
}

/**
 * 资源窗载荷的逐流 Cookie。
 *
 * 下载窗口把流地址交给应用时，应用没有浏览器会话；抖音 / B 站直播等
 * 地址需要页面 Cookie（SESSDATA / ttwid 等）才会返回媒体而不是 403/空。
 * 这里按**每条流自己的地址**取 Cookie，应用提交时只带上选中流的那些。
 */
const collectStreamCookies = async (payload) => {
  const urls = new Set()
  ;(payload && Array.isArray(payload.videos) ? payload.videos : []).forEach((stream) => {
    if (stream && stream.url) urls.add(`${stream.url}`)
  })
  ;(payload && Array.isArray(payload.audios) ? payload.audios : []).forEach((stream) => {
    if (stream && stream.url) urls.add(`${stream.url}`)
  })
  if (urls.size === 0) return null
  const out = {}
  await Promise.all(Array.from(urls).map(async (url) => {
    if (!/^https?:/i.test(url)) return
    try {
      const list = await new Promise((resolve) => {
        chrome.cookies.getAll({ url }, (cookies) => resolve(cookies || []))
      })
      if (Array.isArray(list) && list.length > 0) {
        const cookieStr = list.map(c => `${c.name}=${c.value}`).join('; ')
        if (cookieStr) out[url] = cookieStr
      }
    } catch (_) {}
  }))
  return Object.keys(out).length > 0 ? out : null
}

const initializeBackground = async () => {
  if (isInitialized) {
    console.log('[Background] Already initialized, skipping')
    return
  }
  isInitialized = true
  
  console.log('[Background] Initializing background script...')
  
  // 先从 storage 恢复 session
  await restoreSessionFromStorage()
  
  try {
    chrome.storage.local.set({ [AUTO_HIJACK_OVERRIDE_KEY]: false }, () => {})
  } catch (e) {}
  
  // 预探测一次,提升首用体验
  probeRpc()
  
  // 建立 WebSocket 长连接(连接层认证,重连由 wsConnect 内部退避处理)
  wsConnect()
  
  // 同步客户端语言
  syncLocaleFromClient()
  // 启动语言监听
  startLocalePolling()
  // 同步客户端扩展配置
  startExtConfigPolling()

  // SW 重启后恢复放行下载的气泡跟踪(等配置就绪再判断)
  extConfigReady.then(() => recoverActiveBrowserDownloads())

  // 清理上次浏览器会话遗留的取消保存窗口记录，避免 Chrome 重启后再次恢复弹窗
  cleanupStaleExtensionDownloads()

  console.log('[Background] Background script initialized')
}

chrome.runtime.onInstalled.addListener(async () => {
  chrome.contextMenus.create({
    id: 'lerxu-download',
    title: chrome.i18n.getMessage('contextMenuDownload'),
    contexts: ['link', 'page', 'selection', 'image', 'video', 'audio']
  })
  initializeBackground()
})

// 启动时也要启动语言监听
chrome.runtime.onStartup.addListener(() => {
  initializeBackground()
})

// 处理 Service Worker 重启（onActivate 事件在 SW 启动时触发）
if (chrome.runtime.onActivate) {
  chrome.runtime.onActivate.addListener(() => {
    initializeBackground()
  })
}

const getAutoHijackOverride = () => {
  // 返回缓存值，避免异步延迟
  return Promise.resolve(cachedAutoHijackDisabled)
}

const toggleAutoHijackOverride = async () => {
  const current = cachedAutoHijackDisabled
  const next = !current
  cachedAutoHijackDisabled = next // 立即更新缓存
  await new Promise((resolve) => {
    chrome.storage.local.set({ [AUTO_HIJACK_OVERRIDE_KEY]: next }, () => resolve(true))
  })
  return next
}

if (chrome.commands && chrome.commands.onCommand) {
  chrome.commands.onCommand.addListener((command) => {
    if (command === 'toggle-bypass-downloads') {
      toggleAutoHijackOverride()
    }
  })
}

// Service Worker 启动时立即恢复 session（同步操作）
restoreSessionFromStorage().catch(() => {})

// 当前已知的语言,用于检测变化
let lastKnownLocale = null

// 从客户端同步语言设置
const syncLocaleFromClient = async (notifyPopup = false) => {
  try {
    console.log('[Background] Syncing locale from client...')
    const result = await channelRequest('locale', undefined, 2000)
    if (result && result.ok && result.data) {
      const data = result.data
      console.log('[Background] Received locale data:', data)
      if (data && data.locale) {
        const browserLocale = data.locale === 'auto'
          ? getBrowserFallbackLocale()
          : (localeMap[data.locale] || localeMap['en-US'])
        
        // 检测语言是否变化
        const localeChanged = lastKnownLocale && lastKnownLocale !== data.locale
        
        if (localeChanged) {
          console.log(`[Background] Locale changed: ${lastKnownLocale} -> ${data.locale}`)
        }
        
        lastKnownLocale = data.locale
        
        // 将语言信息存储到 storage,供 popup使用
        await setConfig({ clientLocale: data.locale, browserLocale })
        console.log(`[Background] Locale synced: ${data.locale} -> ${browserLocale}`)
        
        // 更新右键菜单文本
        updateContextMenu(browserLocale)
        
        // 如果语言变化了,通知所有打开的 popup
        if (localeChanged || notifyPopup) {
          notifyLocaleChange(browserLocale)
        }
        
        return { success: true, locale: data.locale, browserLocale }
      } else {
        console.log('[Background] Invalid locale data:', data)
      }
    } else {
      console.log('[Background] Failed to connect to client or invalid response')
    }
  } catch (e) {
    console.log('[Background] Failed to sync locale from client:', e)
  }
  return { success: false }
}

// 通知所有打开的 popup 语言已变化
const notifyLocaleChange = (browserLocale) => {
  console.log('[Background] Notifying popups about locale change:', browserLocale)
  // 向所有扩展页面广播语言变化消息
  chrome.runtime.sendMessage({
    type: 'localeChanged',
    locale: browserLocale
  }).catch(() => {
    // 忽略错误(可能没有打开的popup)
  })
  
  // 通知所有标签页的 content scripts
  chrome.tabs.query({}, (tabs) => {
    tabs.forEach(tab => {
      chrome.tabs.sendMessage(tab.id, {
        type: 'localeChanged',
        locale: browserLocale
      }).catch(() => {
        // 忽略错误(标签页可能没有 content script)
      })
    })
  })
}

// 定期轮询客户端语言
let localePollingTimer = null
const startLocalePolling = () => {
  syncLocaleFromClient(false)
  
  // 每30秒检查一次语言变化
  localePollingTimer = setInterval(() => {
    syncLocaleFromClient(false)
  }, 30000)
}

const stopLocalePolling = () => {
  if (localePollingTimer) {
    clearInterval(localePollingTimer)
    localePollingTimer = null
    console.log('[Background] Stopped locale polling')
  }
}

// 更新右键菜单
const updateContextMenu = (locale) => {
  const menuTexts = {
    en: 'Download with Lerxu',
    zh_CN: '使用 Lerxu 下载',
    zh_TW: '使用 Lerxu 下載',
    ja: 'Lerxu でダウンロード',
    ko: 'Lerxu로 다운로드',
    es: 'Descargar con Lerxu',
    fr: 'Télécharger avec Lerxu',
    de: 'Mit Lerxu herunterladen',
    ru: 'Скачать с Lerxu'
  }
  
  const title = menuTexts[locale] || menuTexts.en
  
  chrome.contextMenus.update('lerxu-download', {
    title: title
  }, () => {
    if (chrome.runtime.lastError) {
      console.log('Context menu update error:', chrome.runtime.lastError)
    }
  })
}

// === YouTube 取流（后台直连 InnerTube player 接口） ===
//
// 浏览器扩展没有解密签名（signatureCipher）的能力，只能依赖**直接给出可用 url**
// 的客户端。这里同时问两个客户端（并行，失败互不影响）：
// - IOS_PRODUCER（客户端号 92）：H.264 + AAC、最高 1080p，地址不带 n 限速参数，
//   实测无需登录 Cookie / PO Token，是稳定可用的主来源（也最容易合并成 MP4）；
// - ANDROID_VR（客户端号 28）：能拿到 VP9 / AV1 / Opus 的高码率档位（最高 4K+），
//   但受 IP 信誉影响（部分网络会返回“请登录以确认不是机器人”），拿得到就并入列表，
//   拿不到就只用主来源。
// 不发送浏览器 Cookie（credentials: 'omit'）：取流不依赖登录态，也避免把账号
// 会话发给第三方接口之外的请求。
const YOUTUBE_INNERTUBE_URL = 'https://www.youtube.com/youtubei/v1/player?prettyPrint=false'
const YOUTUBE_PLAYER_CLIENTS = [
  {
    key: 'ios_producer',
    headerName: '92',
    headerVersion: '0.147.945',
    client: {
      clientName: 'IOS_PRODUCER',
      clientVersion: '0.147.945',
      deviceMake: 'Apple',
      deviceModel: 'iPhone16,2',
      osName: 'iPhone',
      osVersion: '18.3.2.22D82',
      userAgent: 'com.google.ios.youtubeproducer/0.147.945 (iPhone16,2; U; CPU iOS 18_3_2 like Mac OS X;)'
    }
  },
  {
    key: 'android_vr',
    headerName: '28',
    headerVersion: '1.60.19',
    client: {
      clientName: 'ANDROID_VR',
      clientVersion: '1.60.19',
      deviceMake: 'Oculus',
      deviceModel: 'Quest 3',
      androidSdkVersion: 32,
      osName: 'Android',
      osVersion: '12',
      userAgent: 'com.google.android.apps.youtube.vr.oculus/1.60.19 (Linux; U; Android 12; en_US; Quest 3; Build/SQ3A.220605.009.A1) gzip'
    }
  }
]

const youTubePlayabilityError = (status, reason) => {
  const text = `${reason || ''}`
  if (status === 'LOGIN_REQUIRED' || /sign in|not a bot|login required/i.test(text)) {
    return 'YouTube 要求登录或人机验证，暂时无法获取视频流'
  }
  if (/age/i.test(text)) {
    return '该视频有年龄限制，无法获取视频流'
  }
  if (/unavailable|not available|removed|private/i.test(text)) {
    return '该视频不可用（可能已删除、私有或受地区限制）'
  }
  return text || `视频不可用（${status || 'UNKNOWN'}）`
}

/** 提炼 InnerTube 返回的流清单（只留带可用 url 的视频 / 音频自适应流）。 */
const normalizeYouTubeFormats = (streamingData) => {
  const sd = streamingData && typeof streamingData === 'object' ? streamingData : {}
  const list = Array.isArray(sd.adaptiveFormats) ? sd.adaptiveFormats : []
  const formats = []
  list.forEach((f) => {
    if (!f || typeof f.url !== 'string' || !/^https?:\/\//i.test(f.url)) return
    const mimeType = `${f.mimeType || ''}`
    const mime = mimeType.toLowerCase()
    if (!mime.startsWith('video/') && !mime.startsWith('audio/')) return
    const codecMatch = mimeType.match(/codecs="([^"]+)"/i)
    formats.push({
      itag: Number(f.itag) || 0,
      mimeType,
      codecs: codecMatch ? codecMatch[1] : '',
      width: Number(f.width) || 0,
      height: Number(f.height) || 0,
      fps: Number(f.fps) || 0,
      bitrate: Number(f.bitrate) || 0,
      averageBitrate: Number(f.averageBitrate) || 0,
      contentLength: Number(f.contentLength) || 0,
      qualityLabel: `${f.qualityLabel || ''}`,
      audioQuality: `${f.audioQuality || ''}`,
      audioSampleRate: Number(f.audioSampleRate) || 0,
      audioChannels: Number(f.audioChannels) || 0,
      url: f.url
    })
  })
  return formats
}

/** 问一个客户端要 player 响应；任何失败都折成 { ok:false, error }，不抛出。 */
async function fetchYouTubePlayerForClient (videoId, cfg, lang) {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null
  const timer = controller ? setTimeout(() => { try { controller.abort() } catch (_) {} }, 12000) : null
  try {
    const client = Object.assign({}, cfg.client, { hl: lang || 'en', gl: 'US' })
    const resp = await fetch(YOUTUBE_INNERTUBE_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-YouTube-Client-Name': cfg.headerName,
        'X-YouTube-Client-Version': cfg.headerVersion
      },
      body: JSON.stringify({
        context: { client },
        videoId,
        contentCheckOk: true,
        racyCheckOk: true
      }),
      credentials: 'omit',
      cache: 'no-store',
      signal: controller ? controller.signal : undefined
    })
    if (!resp || !resp.ok) {
      return { ok: false, error: `请求失败（HTTP ${resp ? resp.status : '?'}）` }
    }
    let data = null
    try {
      data = await resp.json()
    } catch (e) {
      return { ok: false, error: '响应解析失败' }
    }
    const play = data && data.playabilityStatus ? data.playabilityStatus : null
    const status = play && play.status ? `${play.status}` : ''
    if (status && status !== 'OK') {
      return { ok: false, error: youTubePlayabilityError(status, play && play.reason) }
    }
    const details = (data && data.videoDetails) || {}
    const thumbs = details.thumbnail && Array.isArray(details.thumbnail.thumbnails)
      ? details.thumbnail.thumbnails
      : []
    const cover = thumbs.length > 0 ? `${thumbs[thumbs.length - 1].url || ''}` : ''
    const formats = normalizeYouTubeFormats(data && data.streamingData)
    if (formats.length === 0) {
      return { ok: false, error: '没有可用的视频流' }
    }
    return {
      ok: true,
      client: cfg.key,
      title: `${details.title || ''}`,
      author: `${details.author || ''}`,
      duration: Number(details.lengthSeconds) || 0,
      cover,
      live: !!details.isLiveContent,
      formats
    }
  } catch (e) {
    const msg = e && e.name === 'AbortError' ? '请求超时' : (e && e.message ? e.message : '网络错误')
    return { ok: false, error: msg }
  } finally {
    if (timer) clearTimeout(timer)
  }
}

/** 汇总多个客户端的取流结果：主来源（IOS_PRODUCER）定标题/封面，其余只补独有格式。 */
async function fetchYouTubePlayerInfo (videoId) {
  const id = `${videoId || ''}`
  if (!/^[0-9A-Za-z_-]{11}$/.test(id)) {
    return { ok: false, error: '无效的 YouTube 视频 ID' }
  }
  let lang = ''
  try {
    lang = `${chrome.i18n.getUILanguage() || ''}`.replace('_', '-')
  } catch (_) {}
  const results = await Promise.all(
    YOUTUBE_PLAYER_CLIENTS.map((cfg) => fetchYouTubePlayerForClient(id, cfg, lang))
  )
  const okList = results.filter((r) => r && r.ok && Array.isArray(r.formats) && r.formats.length > 0)
  if (okList.length === 0) {
    const firstErr = results.find((r) => r && !r.ok)
    return { ok: false, error: (firstErr && firstErr.error) || '无法获取视频信息' }
  }
  const primary = okList[0]
  if (okList.some((r) => r.live) || primary.live) {
    return { ok: false, error: '暂不支持下载正在直播的 YouTube 视频' }
  }
  const seen = new Set()
  const formats = []
  okList.forEach((res) => {
    res.formats.forEach((f) => {
      const key = `${f.itag}|${f.mimeType}`
      if (seen.has(key)) return
      seen.add(key)
      formats.push(f)
    })
  })
  return {
    ok: true,
    videoId: id,
    title: primary.title,
    author: primary.author,
    duration: primary.duration,
    cover: primary.cover,
    formats
  }
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg && msg.type === 'probe') {
    probeRpc().then(ok => sendResponse(ok))
    return true
  }

  // YouTube 视频取流：内容脚本只报视频 ID，后台直连 InnerTube 拿流清单。
  if (msg && msg.type === 'youtubePlayerInfo' && msg.videoId) {
    fetchYouTubePlayerInfo(msg.videoId).then((info) => {
      sendResponse(info || { ok: false, error: '获取视频信息失败' })
    }).catch((e) => {
      sendResponse({ ok: false, error: e && e.message ? e.message : '获取视频信息失败' })
    })
    return true
  }

  // 直播流识别（内容脚本嗅探到 m3u8 / FLV 形态后询问）：SW 代抓并判定
  // （清单判 ENDLIST；FLV 判"无总长 + 像 FLV"）。`msg.kind` 是形态提示
  // （'hls' / 'flv'）；`ok=false` = 无法判定（网络失败/不是这类内容），
  // 调用方按"未知"处理。
  if (msg && msg.type === 'probeLiveStream' && msg.url) {
    probeStreamLive(msg.url, msg.kind, msg.referer).then((result) => {
      sendResponse({ ok: !!result, live: !!(result && result.live) })
    }).catch(() => {
      sendResponse({ ok: false, live: false })
    })
    return true
  }

  // HLS 主清单解析：资源窗点击前由内容脚本发来清单地址，代抓后返回各档位。
  // 独立音轨 / 字幕 / I 帧清单放在 nonVideoUrls，内容脚本据此把它们从
  // 视频选项里剔除（否则音轨会被误显示成一个「视频」）。
  if (msg && msg.type === 'resolveHlsManifest' && msg.url) {
    resolveHlsManifestInfo(msg.url, msg.referer).then((info) => {
      sendResponse({ ok: !!info, data: info })
    }).catch(() => {
      sendResponse({ ok: false })
    })
    return true
  }
  
  if (msg && msg.type === 'syncLocale') {
    syncLocaleFromClient(true).then((result) => {
      sendResponse({ ok: result.success, ...result })
    })
    return true
  }
  
  if (msg && msg.type === 'tasks') {
    channelRequest('tasks')
      .then((result) => {
        if (!result || !result.ok || !result.data) {
          sendResponse({ connected: false, downloadSpeed: 0, uploadSpeed: 0, totalSpeed: 0, tasks: [] })
        } else {
          const data = result.data
          sendResponse({
            connected: true,
            downloadSpeed: data.downloadSpeed || 0,
            uploadSpeed: data.uploadSpeed || 0,
            totalSpeed: data.totalSpeed || 0,
            tasks: data.tasks || []
          })
        }
      })
      .catch(() => {
        sendResponse({ connected: false, downloadSpeed: 0, uploadSpeed: 0, totalSpeed: 0, tasks: [] })
      })
    return true
  }
  
  if (msg && msg.type === 'connection') {
    channelRequest('health')
      .then(result => {
        sendResponse({ connected: !!(result && result.ok) })
      })
      .catch(() => {
        sendResponse({ connected: false })
      })
    return true
  }
  
  if (msg && msg.type === 'version') {
    channelRequest('version')
      .then((result) => {
        if (result && result.ok && result.data) {
          const version = result.data.version || ''
          sendResponse({ connected: true, version })
        } else {
          sendResponse({ connected: false, version: '' })
        }
      })
      .catch(() => {
        sendResponse({ connected: false, version: '' })
      })
    return true
  }

  if (msg && msg.type === 'getExtConfig') {
    const handleGetExtConfig = async () => {
      await syncExtConfigFromClient()
      const interceptAllDownloads = !!extConfig.interceptAllDownloads
      const fallbackSaveDialog = !!extConfig.fallbackSaveDialog
      const silentDownload = !!extConfig.silentDownload
      const skipFileExtensions = Array.isArray(extConfig.skipFileExtensions) ? extConfig.skipFileExtensions : []
      const shiftToggleEnabled = !!extConfig.shiftToggleEnabled
      sendResponse({
        interceptAllDownloads,
        fallbackSaveDialog,
        silentDownload,
        skipFileExtensions,
        shiftToggleEnabled
      })
    }
    handleGetExtConfig()
    return true
  }

  if (msg && msg.type === 'toggleAutoHijackOverride') {
    toggleAutoHijackOverride().then((disabled) => {
      sendResponse({ disabled })
    })
    return true
  }

  if (msg && msg.type === 'shiftHotkeyTriggered') {
    const handleShiftHotkey = async () => {
      await syncExtConfigFromClient()
      if (extConfig && extConfig.shiftToggleEnabled) {
        const disabled = await toggleAutoHijackOverride()
        sendResponse({ disabled })
      } else {
        sendResponse({ disabled: null })
      }
    }
    handleShiftHotkey()
    return true
  }

  if (msg && msg.type === 'addUriFromContent' && msg.url) {
    const handleAddFromContent = async () => {
      const url = msg.url || ''
      if (!url || !/^https?:/i.test(url)) {
        sendResponse({ ok: false })
        return
      }
      const referer = msg.referer || ''
      const suggestedFilename = msg.suggestedFilename || ''
      const extraHeaders = Array.isArray(msg.headers) ? msg.headers : []
      const pair = msg.pairId ? { id: msg.pairId, role: msg.pairRole || '' } : null
      const mergeFormat = msg.mergeFormat ? `${msg.mergeFormat}` : ''
      const clipStart = Number(msg.clipStart)
      const clipEnd = Number(msg.clipEnd)
      const clip = (Number.isFinite(clipStart) && Number.isFinite(clipEnd) && clipEnd > clipStart)
        ? { start: clipStart, end: clipEnd }
        : null
      // addUri 内部已有程序在线预检查(快路径,零网络开销),离线时立即返回
      // false 走浏览器下载,不会卡在 HTTP 认证兜底上
      const ok = await addUri(url, referer, suggestedFilename, extraHeaders, pair, mergeFormat, clip)
      if (ok) {
        sendResponse({ ok: true, via: 'client' })
      } else {
        // 发送失败，回退到浏览器下载
        // 必须先标记 fallbackBrowserUrls，否则 onCreated 会把回退下载再次取消
        fallbackBrowserUrls.set(url, Date.now())
        const fallback = await downloadViaBrowser(url, suggestedFilename)
        sendResponse({ ok: !!fallback.ok, via: 'browser' })
      }
    }
    handleAddFromContent()
    return true
  }

  // 网页视频的流清单：内容脚本把可直接下载的流（B 站走 playurl 接口，
  // 其它站点用嗅探结果）发过来，由应用弹出独立的资源弹窗选择视频/音频/
  // 合并格式/片段。
  if (msg && msg.type === 'openBiliResourceDialog' && msg.payload) {
    const handleOpenBiliResource = async () => {
      // 带上来源标签页：资源窗选完集数后应用会反向请求这个页面的内容脚本
      // 逐集取播放地址（只有页面上下文带得上 Cookie 与 Referer）。
      const payload = {
        ...msg.payload,
        tabId: sender && sender.tab && sender.tab.id ? sender.tab.id : 0
      }
      // 逐流 Cookie：应用侧下载时没有浏览器会话，抖音 / B 站直播等
      // 必须带上页面 Cookie 才拿得到媒体（否则常见 403 / 0KB）。
      try {
        const streamCookies = await collectStreamCookies(payload)
        if (streamCookies) payload.streamCookies = streamCookies
      } catch (e) {}
      const result = await channelRequest('bili-resource', payload, 5000)
      sendResponse({ ok: !!(result && result.ok) })
    }
    handleOpenBiliResource()
    return true
  }

  if (msg && msg.type === 'addExcludeDomain' && msg.domain) {
    const handleAddExcludeDomain = async () => {
      try {
        console.log('[Background] Received addExcludeDomain request for:', msg.domain)
        
        // 先获取当前配置
        const currentConfig = await channelRequest('ext-config-get', undefined, 3000)
        
        let excludeDomains = []
        if (currentConfig && currentConfig.ok && currentConfig.data && Array.isArray(currentConfig.data.excludeDomains)) {
          excludeDomains = currentConfig.data.excludeDomains
        }
        
        console.log('[Background] Current excludeDomains:', excludeDomains)
        
        const domain = msg.domain.toLowerCase().trim()
        const existingIndex = excludeDomains.findIndex(d => d.toLowerCase().trim() === domain)
        
        console.log('[Background] Domain to toggle:', domain)
        console.log('[Background] Existing index:', existingIndex)
        
        if (existingIndex !== -1) {
          // 域名已存在，移除它
          console.log('[Background] Removing domain from list')
          excludeDomains.splice(existingIndex, 1)
          const result = await channelRequest('ext-config-set', { excludeDomains }, 3000)
          
          if (result && result.ok) {
            console.log('[Background] Domain removed successfully')
            sendResponse({ ok: true, removed: true })
          } else {
            console.error('[Background] Failed to remove domain')
            sendResponse({ ok: false })
          }
        } else {
          // 域名不存在，添加它
          console.log('[Background] Adding domain to list')
          excludeDomains.push(domain)
          const result = await channelRequest('ext-config-set', { excludeDomains }, 3000)
          
          if (result && result.ok) {
            console.log('[Background] Domain added successfully')
            sendResponse({ ok: true, added: true })
          } else {
            console.error('[Background] Failed to add domain')
            sendResponse({ ok: false })
          }
        }
      } catch (e) {
        console.error('[Background] Failed to add/remove exclude domain:', e)
        sendResponse({ ok: false })
      }
    }
    handleAddExcludeDomain()
    return true
  }

  if (msg && msg.type === 'getExcludeDomains') {
    const handleGetExcludeDomains = async () => {
      try {
        const result = await channelRequest('ext-config-get', undefined, 3000)
        
        if (result && result.ok && result.data) {
          sendResponse({ excludeDomains: result.data.excludeDomains || [] })
        } else {
          sendResponse({ excludeDomains: [] })
        }
      } catch (e) {
        console.error('[Background] Failed to get exclude domains:', e)
        sendResponse({ excludeDomains: [] })
      }
    }
    handleGetExcludeDomains()
    return true
  }

  if (msg && msg.type === 'addSkipFileType' && msg.fileType) {
    const handleAddSkipFileType = async () => {
      try {
        const result = await channelRequest('ext-config-set', { skipFileExtensions: [msg.fileType] }, 3000)
        
        if (result && result.ok) {
          sendResponse({ ok: true })
        } else {
          sendResponse({ ok: false })
        }
      } catch (e) {
        console.error('[Background] Failed to add skip file type:', e)
        sendResponse({ ok: false })
      }
    }
    handleAddSkipFileType()
    return true
  }

  if (msg && msg.type === 'addSkipFileTypes' && Array.isArray(msg.fileTypes)) {
    const handleAddSkipFileTypes = async () => {
      let response = { ok: false, error: 'unknown' }
      try {
        console.log('[Background] Adding skip file types:', msg.fileTypes)
        
        // 先获取当前配置
        const currentConfig = await channelRequest('ext-config-get', undefined, 3000)
        
        let skipFileExtensions = []
        if (currentConfig && currentConfig.ok && currentConfig.data) {
          console.log('[Background] Current config data:', currentConfig.data)
          if (Array.isArray(currentConfig.data.skipFileExtensions)) {
            skipFileExtensions = currentConfig.data.skipFileExtensions
          }
        }
        
        // 合并并去重（与程序逻辑一致）
        const allExtensions = [...skipFileExtensions, ...msg.fileTypes]
        const uniqueExtensions = Array.from(new Set(allExtensions))
        
        console.log('[Background] Sending skipFileExtensions:', uniqueExtensions)
        
        const result = await channelRequest('ext-config-set', { skipFileExtensions: uniqueExtensions }, 3000)
        
        console.log('[Background] POST result:', result)
        
        if (result && result.ok) {
          response = { ok: true, added: msg.fileTypes.length }
        } else {
          console.error('[Background] POST failed, result:', result)
          response = { ok: false, error: 'POST failed' }
        }
      } catch (e) {
        console.error('[Background] Failed to add skip file types:', e)
        response = { ok: false, error: e.message }
      }
      
      // 确保总是发送响应
      try {
        sendResponse(response)
      } catch (e) {
        console.error('[Background] Failed to send response:', e)
      }
    }
    handleAddSkipFileTypes()
    return true
  }
})
chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  let url = info.linkUrl || info.srcUrl || info.pageUrl
  const referer = tab && tab.url ? tab.url : ''
  if (url) {
    // addUri 内部已有程序在线预检查(快路径),离线时立即返回 false 走浏览器下载
    const ok = await addUri(url, referer)
    if (ok) return
    // 回退浏览器下载前先标记，防止被接管逻辑再次取消
    fallbackBrowserUrls.set(url, Date.now())
    await downloadViaBrowser(url, '')
  }
})

// === 下载接管核心:统一决策 + 幂等执行 ===
// Chromium 扩展 API 的上限说明:
//   没有任何扩展 API 能在"下载项创建之前"介入(MV3 webRequest 不可阻塞、
//   declarativeNetRequest 无法按响应头拦截)。IDM/FDM/ABDM 在 Chrome 上
//   全都是 cancel + erase 路线。能把体验做干净的关键是:
//   1. 决策前必须等配置就绪(修复 SW 冷启动漏接管)
//   2. cancel 必须 await 成功后再 erase,否则"已取消"条目残留下载列表
//   3. onDeterminingFilename 在写盘/另存为弹窗之前介入,不留 .crdownload
//   4. downloads.ui 按决策动态显隐:接管隐藏气泡,放行显示气泡(见 applyUiForDecision)

// 已成功接管(或正在接管)的下载 id,防止 onCreated/onDeterminingFilename 重复执行
const handledDownloadIds = new Set()
// downloadId -> Promise<'intercept'|'skip'>,让两个事件共享同一份决策
const takeoverDecisions = new Map()

setInterval(() => {
  if (handledDownloadIds.size > 500) {
    const keep = Array.from(handledDownloadIds).slice(-200)
    handledDownloadIds.clear()
    keep.forEach(id => handledDownloadIds.add(id))
  }
}, 60000)

// 浏览器下载气泡按接管结果动态显隐:
//   - 下载被接管 → 隐藏气泡(浏览器侧不留痕迹)
//   - 下载被放行(临时禁用/命中排除规则/回退浏览器下载) → 显示气泡,
//     浏览器真正在下载,用户需要正常的下载反馈;该下载结束后恢复隐藏
//   - 接管功能关闭 → 始终显示气泡(基线)
// 注意 setUiOptions 是 profile 级全局开关,无法按单个下载设置,
// 所以放行中的下载与新接管下载并发时,气泡以后到的决策为准
const setDownloadUiEnabled = (enabled) => {
  try {
    if (chrome.downloads && typeof chrome.downloads.setUiOptions === 'function') {
      chrome.downloads.setUiOptions({ enabled }, () => {
        if (chrome.runtime.lastError) {
          // 不支持 downloads.ui 的平台(如 Firefox),忽略
        }
      })
    }
  } catch (e) {}
}

// 基线:接管开启时默认隐藏,关闭时显示
const applyDownloadUiSetting = () => {
  setDownloadUiEnabled(!extConfig.interceptAllDownloads)
}

// 决策为"放行"的进行中下载 id —— 这些由浏览器处理,期间气泡保持显示
const activeBrowserDownloads = new Set()

// 决策副作用(幂等,onCreated/onDeterminingFilename 都会调用):
// 接管 → 尽早隐藏气泡;放行 → 显示气泡并跟踪,终态时统一恢复基线
const applyUiForDecision = (item, decision) => {
  if (decision === 'intercept') {
    applyDownloadUiSetting()
    return
  }
  // 弹出保存窗口：原下载项会被取消并由新下载项替代，不把它记入 activeBrowserDownloads
  if (decision === 'prompt-save') {
    return
  }
  // 已经完成的下载不再纳入气泡跟踪（冷启动时事件到达可能已 complete，
  // 之后不会再有 onChanged 终态事件，加进去会让下载气泡一直不恢复）
  if (extConfig.interceptAllDownloads && item && typeof item.id === 'number' && item.state !== 'complete') {
    activeBrowserDownloads.add(item.id)
    setDownloadUiEnabled(true)
  }
}

// SW 重启恢复:仍在进行中的下载说明之前被放行(接管的已被取消),
// 重新纳入跟踪并显示气泡,避免长下载期间 SW 休眠唤醒后气泡消失
const recoverActiveBrowserDownloads = () => {
  try {
    chrome.downloads.search({ state: 'in_progress' }, (items) => {
      if (chrome.runtime.lastError || !Array.isArray(items)) {
        return
      }
      if (!extConfig.interceptAllDownloads) {
        return
      }
      for (const it of items) {
        if (it && typeof it.id === 'number') {
          activeBrowserDownloads.add(it.id)
        }
      }
      if (activeBrowserDownloads.size > 0) {
        setDownloadUiEnabled(true)
      }
    })
  } catch (e) {}
}

// 清理扩展自己发起、且目标文件尚未确定就被取消的“保存窗口”下载项：
//   - state=interrupted 且无 filename / USER_CANCELED / USER_SHUTDOWN：直接 erase，
//     否则 Chrome 会在下次启动时恢复保存文件弹窗；
//   - 浏览器新会话首次启动时，上一次会话遗留的、仍在等待保存路径的
//     extension-issued 下载项（in_progress + filename 为空）也会被 Chrome 自动恢复，
//     需要取消并 erase；同会话 SW 重启时不能这样做，用户可能正打开着保存窗口。
const cleanupStaleExtensionDownloads = () => {
  try {
    eraseCanceledExtensionDownloads()
    const sessionStorage = chrome.storage && chrome.storage.session
    if (!sessionStorage || typeof sessionStorage.get !== 'function') {
      return
    }
    sessionStorage.get([EXT_BROWSER_SESSION_KEY], (res) => {
      if (chrome.runtime.lastError) return
      const isNewBrowserSession = !(res && res[EXT_BROWSER_SESSION_KEY])
      try {
        sessionStorage.set({ [EXT_BROWSER_SESSION_KEY]: 1 }, () => { void chrome.runtime.lastError })
      } catch (e) {}
      if (!isNewBrowserSession) return
      try {
        chrome.downloads.search({ state: 'in_progress' }, (items) => {
          if (chrome.runtime.lastError || !Array.isArray(items)) return
          for (const it of items) {
            if (!it || typeof it.id !== 'number') continue
            if (it.byExtensionId !== chrome.runtime.id || it.filename) continue
            chrome.downloads.cancel(it.id, () => {
              chrome.downloads.erase({ id: it.id }, () => { void chrome.runtime.lastError })
              void chrome.runtime.lastError
            })
          }
        })
      } catch (e) {}
    })
  } catch (e) {}
}

// 同步快速决策(由 decideTakeover 的缓存共享保证副作用只执行一次):
// 命中这些场景时无需等待异步配置即可确定接管/放行,把决策延迟从
// "storage 恢复 + 规则遍历"压缩到同步判读,是接管"快"的关键:
//   - 主动回退给浏览器的下载 → 放行(防止 取消→重下→取消 循环)
//   - 临时禁用接管(快捷键) → 放行
//   - webRequest 预检测已知的 attachment 下载 → 立即接管
//     这是最常见的下载形态(服务器 Content-Disposition 触发),
//     onHeadersReceived 已在响应头到达时记录 URL,这里直接命中,
//     不必等待 extConfigReady,浏览器下载项一创建就立刻取消
const quickTakeoverDecision = (item) => {
  if (!item || typeof item.id !== 'number') return 'skip'
  const url = item.url || ''
  if (!url || !/^https?:/i.test(url)) return 'skip'
  // 扩展自己通过 downloadViaBrowser 发起的下载（如浏览器的保存窗口回退、
  // prompt-save 重发）绝不能再被接管/再次 prompt-save，否则长保存窗口会
  // 触发“取消→重发→再取消”循环，并留下可被 Chrome 重启恢复的记录。
  if (isOwnDownload(item)) {
    return 'skip'
  }
  if (fallbackBrowserUrls.has(url) || recentTakeoverUrls.has(url)) {
    // fallbackBrowserUrls: 主动回退窗口内(10s)的下载项一律放行,不一次性消费,
    // 覆盖并行创建的多个回退下载项,防止"回退下载再次被接管"的循环
    // recentTakeoverUrls: 最近被扩展接管/发送过的 URL 放行,切断发送循环
    return 'skip'
  }
  if (cachedAutoHijackDisabled) return 'skip'
  if (pendingDownloadUrls.has(url)) {
    pendingDownloadUrls.delete(url)
    return 'intercept'
  }
  return null
}

// 判断一个下载项是否应该被接管(所有排除规则集中在此,onCreated 与
// onDeterminingFilename 通过 takeoverDecisions 共享同一份决策,不会重复判断)
const decideTakeover = (item) => {
  if (!item || typeof item.id !== 'number') {
    return Promise.resolve('skip')
  }
  const existing = takeoverDecisions.get(item.id)
  if (existing) {
    return existing
  }

  // 同步快速路径:可立即确定的场景不进入异步决策
  const quick = quickTakeoverDecision(item)
  if (quick) {
    const quickDecision = Promise.resolve(quick)
    takeoverDecisions.set(item.id, quickDecision)
    quickDecision.finally(() => {
      setTimeout(() => takeoverDecisions.delete(item.id), 30000)
    })
    return quickDecision
  }

  const decision = (async () => {
    // 等待配置从 storage 恢复/从客户端同步,修复 SW 冷启动竞态导致的漏接管
    await Promise.all([extConfigReady, ownIdsReady, sessionStartedReady])

    // 自身发起的下载（跨 SW 休眠后 byExtensionId 可能尚未带上）一律放行
    if (isOwnDownload(item)) return 'skip'

    // 浏览器启动时恢复的上一会话的历史下载（完成/中断的旧记录）一律放行：
    // 它们不是用户刚发起的新下载，不能重新弹保存窗口或接管。
    if (isRestoredHistoricalDownload(item)) return 'skip'

    const url = item.url || ''

    // 未开启「拦截浏览器的所有下载」时，下载由浏览器自己处理。
    // 但若开启了「浏览器下载时弹出保存窗口」，即使应用正在运行，
    // 浏览器下载也要弹出系统保存窗口（否则按浏览器默认方式直接下载）。
    if (!extConfig.interceptAllDownloads) {
      if (!extConfig.fallbackSaveDialog) {
        return 'skip'
      }
      if (!url || !/^https?:/i.test(url)) {
        return 'skip'
      }
      if (fallbackBrowserUrls.has(url) || recentTakeoverUrls.has(url)) {
        return 'skip'
      }
      if (cachedAutoHijackDisabled) {
        return 'skip'
      }
      return 'prompt-save'
    }

    if (!url || !/^https?:/i.test(url)) {
      return 'skip'
    }

    // 我们主动回退给浏览器的下载,跳过接管(防止 取消→重下→取消 循环)
    // 窗口期内(10s)持续保护,不一次性消费,覆盖并行创建的多个回退下载项
    if (fallbackBrowserUrls.has(url)) {
      return 'skip'
    }

    // 最近被扩展接管/发送过的 URL:放行,切断"接管→发送失败→回退→再接管"循环
    if (recentTakeoverUrls.has(url)) {
      return 'skip'
    }

    // 临时禁用接管(缓存值,同步判断)
    if (cachedAutoHijackDisabled) {
      return 'skip'
    }

    // 程序必须在线才接管。程序未启动时,浏览器下载在正常进行,不能取消
    // (取消 → 任务丢失/进度清零,用户不可接受)。此处直接放行,让浏览器
    // 完成下载,避免 cancel→resume 的动作颠簸。
    if (!(await isClientAvailable())) {
      if (extConfig.fallbackSaveDialog) {
        console.log('[Background] Client offline, prompting save for browser download, id:', item.id, 'url:', url)
        return 'prompt-save'
      }
      console.log('[Background] Takeover skipped (client offline) in decideTakeover, keeping browser download, id:', item.id, 'url:', url)
      return 'skip'
    }
    keepSwAlive()

    // 进度保护:若下载项创建于程序离线期间(即程序未启动/离线时浏览器已开始
    // 下载),接管会取消浏览器下载导致已下载进度丢失。此类下载一律放行让浏览器
    // 完成,不再抢回应用。
    // 两个依据,互补覆盖两种场景:
    //   a) wsAuthTime:程序本次启动时间(WS 认证成功时间)。下载项创建早于它
    //      → 创建于程序启动前,接管必丢进度 → 放行。覆盖"程序从未在线"场景
    //      (此时 clientOfflineSince 为 0,无离线记录)。
    //   b) 离线窗口 [clientOfflineSince, lastOnlineAt):下载项创建于程序离线
    //      期间(程序已确认在线之前)→ 浏览器正在下载,接管丢进度 → 放行。
    //      注意:必须同时要求 createdAt < lastOnlineAt —— clientOfflineSince
    //      可能因异步恢复竞态残留为陈旧值,若只判断 createdAt >= clientOfflineSince,
    //      程序在线后创建的所有下载都会被误判为"离线期间创建"而永久放行。
    // 注意:item.startTime 是 ISO 字符串,部分浏览器可能缺失,缺失时跳过该判断
    if (item.startTime) {
      try {
        const createdAt = new Date(item.startTime).getTime()
        if (!Number.isNaN(createdAt)) {
          const startedWhileClientOffline =
            clientOfflineSince > 0 && lastOnlineAt > 0 &&
            createdAt >= clientOfflineSince && createdAt < lastOnlineAt
          if ((wsAuthTime > 0 && createdAt < wsAuthTime) || startedWhileClientOffline) {
            console.log('[Background] Takeover skipped (download started before/while client was offline), keeping browser download, id:', item.id, 'url:', url)
            return 'skip'
          }
        }
      } catch (e) {}
    }

    // 域名排除(下载域名或来源域名命中即放行)
    try {
      const downloadDomain = new URL(url).hostname.toLowerCase()
      let refererDomain = ''
      if (item.referrer) {
        try {
          refererDomain = new URL(item.referrer).hostname.toLowerCase()
        } catch (e) {}
      }
      const excludeDomains = Array.isArray(extConfig.excludeDomains) ? extConfig.excludeDomains : []
      const isDomainExcluded = excludeDomains.some(domain => {
        const normalized = `${domain}`.toLowerCase().trim()
        return normalized && (downloadDomain.includes(normalized) || (refererDomain && refererDomain.includes(normalized)))
      })
      if (isDomainExcluded) {
        return 'skip'
      }
    } catch (e) {}

    // 文件扩展名排除 + 文件大小排除
    try {
      let name = item.filename || ''
      if (!name) {
        try {
          name = new URL(url).pathname.split('/').pop() || ''
        } catch (e) {}
      }
      const ext = name && name.indexOf('.') !== -1 ? name.split('.').pop().toLowerCase() : ''
      if (ext && Array.isArray(extConfig.skipFileExtensions) && extConfig.skipFileExtensions.includes(ext)) {
        return 'skip'
      }
      const minFileSizeMB = Number(extConfig.minFileSize) || 0
      if (minFileSizeMB > 0) {
        const totalBytes = item.totalBytes || 0
        // 注意:onCreated 阶段 totalBytes 常为 0(响应头未就绪),此过滤为尽力而为
        if (totalBytes > 0 && totalBytes / (1024 * 1024) < minFileSizeMB) {
          return 'skip'
        }
      }
    } catch (e) {}

    return 'intercept'
  })()

  takeoverDecisions.set(item.id, decision)
  decision.finally(() => {
    setTimeout(() => takeoverDecisions.delete(item.id), 30000)
  })
  return decision
}

// 保活:MV3 Service Worker 空闲 30s 即被终止,接管链路跨多个异步回调
// (cancel/erase/addUri 的 fetch),期间 SW 若被回收则 addUri 永远无法送达,
// 任务既不在浏览器也不在应用,表现为"接管后任务消失"。每次 await 后调用
// chrome.runtime API 可重置 SW 空闲计时器,保证整条链路执行完成。
const keepSwAlive = () => {
  try { chrome.runtime.getPlatformInfo() } catch (e) {}
}

// 浏览器下载弹出系统保存窗口：
// 浏览器自己发起的下载无法通过 downloads API 打开“另存为”弹窗，只能取消后由扩展用
// chrome.downloads.download({ saveAs: true }) 重新发起。
// 应用未启动时扩展 Service Worker 可能是冷的，下载可能在决策期间就已写完默认目录
// （小文件/高速网络）：此时删掉刚写出的文件和记录，再以保存窗口重新下载，
// 保证“勾选了弹出保存窗口”时不会因为冷启动竞态退化成直接下载。
const performPromptSave = async (item) => {
  if (!item || typeof item.id !== 'number') return
  const url = item.url || ''
  if (!url || !/^https?:/i.test(url)) return
  const eraseItem = () => new Promise((resolve) => {
    chrome.downloads.erase({ id: item.id }, () => {
      void chrome.runtime.lastError
      resolve()
    })
  })
  const issueWithDialog = async (suggestedName) => {
    // 保护由我们重新发起的下载项，避免 onCreated/onDeterminingFilename 再次进入决策
    fallbackBrowserUrls.set(url, Date.now())
    const res = await downloadViaBrowser(url, suggestedName || '')
    keepSwAlive()
    return !!(res && res.ok)
  }
  const moveCompletedToDialog = async (latest) => {
    const removed = await new Promise((resolve) => {
      chrome.downloads.removeFile(item.id, () => {
        resolve(!chrome.runtime.lastError)
      })
    })
    keepSwAlive()
    if (!removed) {
      console.log('[Background] Prompt-save skipped: completed download could not be removed, id:', item.id, 'url:', url)
      return
    }
    await eraseItem()
    keepSwAlive()
    const ok = await issueWithDialog(item.filename || (latest && latest.filename) || '')
    if (ok) {
      console.log('[Background] Completed browser download moved to save dialog, id:', item.id, 'url:', url)
    } else {
      fallbackBrowserUrls.delete(url)
      console.log('[Background] Prompt-save re-issue failed after removing completed download, id:', item.id, 'url:', url)
    }
  }
  try {
    keepSwAlive()
    let latest = null
    try {
      const current = await chrome.downloads.search({ id: item.id })
      latest = current && current[0]
    } catch (e) {}
    if (latest && latest.state === 'interrupted') {
      return
    }
    if (latest && latest.state === 'complete') {
      await moveCompletedToDialog(latest)
      return
    }
    const cancelOk = await new Promise((resolve) => {
      chrome.downloads.cancel(item.id, () => {
        resolve(!chrome.runtime.lastError)
      })
    })
    keepSwAlive()
    if (!cancelOk) {
      // 取消时刚好下完：同样按已完成处理，避免直接落进默认下载目录
      let done = null
      try {
        const current = await chrome.downloads.search({ id: item.id })
        done = current && current[0]
      } catch (e) {}
      if (done && done.state === 'complete') {
        await moveCompletedToDialog(done)
      } else {
        console.log('[Background] Prompt-save skipped: cancel failed, id:', item.id, 'url:', url)
      }
      return
    }
    // 先清掉已取消的原下载记录，再去发起保存窗口重发；
    // 否则用户在保存窗口出现后直接关闭浏览器时，原记录会残留成
    // interrupted（USER_CANCELED），下次启动可能被 Chrome 恢复。
    await eraseItem()
    keepSwAlive()
    const ok = await issueWithDialog(item.filename || (latest && latest.filename) || '')
    if (ok) {
      console.log('[Background] Browser download re-issued with save dialog, id:', item.id, 'url:', url)
    } else {
      // 保存窗口重发失败（例如用户取消了保存窗口）：原下载已取消且记录已erase，
      // 不能再 resume；改为不弹保存窗口重新发起浏览器下载，至少保证文件仍能下载。
      fallbackBrowserUrls.delete(url)
      fallbackBrowserUrls.set(url, Date.now())
      const plain = await downloadViaBrowser(
        url,
        item.filename || (latest && latest.filename) || '',
        { saveAs: false }
      )
      keepSwAlive()
      if (plain && plain.ok) {
        console.log('[Background] Prompt-save re-issue failed, restarted browser download without dialog, id:', item.id, 'url:', url)
      } else {
        fallbackBrowserUrls.delete(url)
        console.log('[Background] Prompt-save re-issue failed and plain browser download failed, id:', item.id, 'url:', url)
      }
    }
  } catch (e) {
    fallbackBrowserUrls.delete(url)
    try {
      await new Promise((resolve) => {
        chrome.downloads.resume(item.id, () => {
          void chrome.runtime.lastError
          resolve()
        })
      })
      keepSwAlive()
    } catch (e2) {}
  }
}

const executePromptSave = async (item) => {
  if (!item || typeof item.id !== 'number') return
  if (handledDownloadIds.has(item.id)) return
  handledDownloadIds.add(item.id)
  await performPromptSave(item)
}

// 执行接管:先确认程序在线(不在线绝不 cancel,保留浏览器下载进度),取消成功才转交应用。
// 接管优先级(从高到低):
//   1. 程序在线 + cancel 成功 + addUri 成功 → erase 清理浏览器记录,应用下载
//   2. 程序在线 + cancel 成功 + addUri 失败 → 恢复原浏览器下载项(不重下,进度保留)
//   3. 程序不在线 → 不 cancel,浏览器下载继续,进度保留
// 关键点:addUri 失败路径永远不 erase 原下载项,也不重新触发下载,避免
// "抢过来→发送失败→重下→再抢" 的循环与进度清零。fallbackBrowserUrls 仅用于
// 保护"我们主动 downloadViaBrowser"的下载项,此处已不再需要。
const executeTakeover = async (item) => {
  if (handledDownloadIds.has(item.id)) {
    return
  }
  handledDownloadIds.add(item.id)

  const url = item.url || ''
  try {
    keepSwAlive()
    // 前置检查:程序必须在线才接管。程序未启动/引擎未就绪时,浏览器下载
    // 正在正常进行(用户已看到进度),绝不能取消,否则进度直接丢失。
    if (!(await isClientAvailable())) {
      if (extConfig.fallbackSaveDialog) {
        console.log('[Background] Client offline, prompting save for browser download, id:', item.id, 'url:', url)
        await performPromptSave(item)
        return
      }
      console.log('[Background] Takeover skipped: client offline, keeping browser download, id:', item.id, 'url:', url)
      if (extConfig.interceptAllDownloads && typeof item.id === 'number' && item.state !== 'complete') {
        activeBrowserDownloads.add(item.id)
        setDownloadUiEnabled(true)
      }
      return
    }
    keepSwAlive()
    // 复查进度:cancel 前下载可能已接近完成(决策期间的网络消耗),此时
    // 取消再交给应用 = 进度清零。已下载超过一半就放行,让浏览器完成它。
    try {
      const current = await chrome.downloads.search({ id: item.id })
      const latest = current && current[0]
      if (latest && latest.state === 'complete') {
        console.log('[Background] Takeover skipped: download already complete, id:', item.id, 'url:', url)
        if (extConfig.interceptAllDownloads && typeof item.id === 'number' && item.state !== 'complete') {
          activeBrowserDownloads.add(item.id)
          setDownloadUiEnabled(true)
        }
        return
      }
      if (latest && latest.state === 'in_progress' && latest.totalBytes > 0) {
        const ratio = (latest.bytesReceived || 0) / latest.totalBytes
        if (ratio > 0.5) {
          console.log(`[Background] Takeover skipped: ${(ratio * 100).toFixed(0)}% already downloaded by browser, id:`, item.id, 'url:', url)
          if (extConfig.interceptAllDownloads && typeof item.id === 'number') {
            activeBrowserDownloads.add(item.id)
            setDownloadUiEnabled(true)
          }
          return
        }
      }
    } catch (e) {}
    keepSwAlive()
    // 取消浏览器下载,确认取消成功才继续接管
    const cancelOk = await new Promise((resolve) => {
      chrome.downloads.cancel(item.id, () => {
        resolve(!chrome.runtime.lastError)
      })
    })
    keepSwAlive()
    if (!cancelOk) {
      // 取消失败:下载可能已完成(小文件/高速网络),浏览器已持有文件。
      // 放弃接管避免应用重复下载;恢复气泡让用户看到浏览器侧的真实进度
      console.log('[Background] Takeover skipped: download already finished, id:', item.id, 'url:', url)
      if (extConfig.interceptAllDownloads && typeof item.id === 'number') {
        activeBrowserDownloads.add(item.id)
        setDownloadUiEnabled(true)
      }
      return
    }
    console.log('[Background] Takeover canceled browser download, id:', item.id, 'url:', url)

    const addResult = await addUri(url, item.referrer, item.filename)
    keepSwAlive()
    if (addResult) {
      // 接管成功：浏览器下载项已被 cancel + erase，**不记 recentTakeoverUrls**。
      // 以前无论成败都记，于是同一地址在 15s 内再点一次会被一律放行给浏览器，
      // 表现为"刚才还能交给应用，现在怎么又交给浏览器了"（用户点名）。
      // 循环风险由 fallbackBrowserUrls 覆盖：真正的回退下载（downloadViaBrowser /
      // 右键菜单）才会产生新的下载项，那两处都会写 fallbackBrowserUrls。
      console.log('[Background] Takeover success, task sent to client:', url)
      // 接管成功:取消完成后彻底移除浏览器下载记录
      await new Promise((resolve) => {
        chrome.downloads.erase({ id: item.id }, () => {
          // 下载可能已被自动清除,读取 lastError 防止 Unchecked 警告
          void chrome.runtime.lastError
          resolve()
        })
      })
      keepSwAlive()
    } else {
      // 发送失败：短时间内不再反复尝试同一地址（避免"接管→发送→失败"紧凑重试），
      // 随后恢复原下载项，保留已下载进度，而不是重新下载清零进度。
      // 浏览器已持有部分文件,resume 会从断点继续,等于回滚到"未接管"状态。
      recentTakeoverUrls.set(url, Date.now())
      console.log('[Background] Takeover addUri failed, resuming original browser download:', url)
      await new Promise((resolve) => {
        chrome.downloads.resume(item.id, () => {
          void chrome.runtime.lastError
          resolve()
        })
      })
      keepSwAlive()
      if (extConfig.interceptAllDownloads && typeof item.id === 'number') {
        activeBrowserDownloads.add(item.id)
        setDownloadUiEnabled(true)
      }
    }
  } catch (e) {
    // 任何异常:恢复原下载项,进度保留,绝不重新触发下载
    console.log('[Background] Takeover failed, restoring browser download:', url, e)
    try {
      await new Promise((resolve) => {
        chrome.downloads.resume(item.id, () => {
          void chrome.runtime.lastError
          resolve()
        })
      })
    } catch (e2) {}
    keepSwAlive()
    if (extConfig.interceptAllDownloads && typeof item.id === 'number') {
      activeBrowserDownloads.add(item.id)
      setDownloadUiEnabled(true)
    }
  }
}

chrome.downloads.onCreated.addListener((item) => {
  // 只处理新建的下载。注意：应用未启动时 Service Worker 处于休眠状态，
  // 被下载事件冷启动后可能下载已经完成（小文件/高速网络），此时事件里的
  // state 可能已是 complete。不能据此直接丢弃——勾选了「浏览器下载时弹出
  // 保存窗口」时仍需把已落盘的文件转成保存窗口重新下载（见 performPromptSave）。
  if (!item || (item.state !== 'in_progress' && item.state !== 'complete')) {
    return
  }
  if (isOwnDownload(item)) return
  // 等会话起始时间就绪后再判定（浏览器启动时历史下载的 onCreated 可能先于 storage 回调到达）
  sessionStartedReady.then(() => {
    if (isRestoredHistoricalDownload(item)) return
    decideTakeover(item).then((decision) => {
      applyUiForDecision(item, decision)
      if (decision === 'intercept') {
        executeTakeover(item)
      } else if (decision === 'prompt-save') {
        executePromptSave(item)
      }
    }).catch(() => {})
  }).catch(() => {})
})

// onDeterminingFilename 在浏览器确定文件名/写入磁盘/弹出"另存为"之前触发。
// 在这里取消可以:
//   - 不留 .crdownload 残留文件
//   - 避免用户开启"下载前询问保存位置"时弹窗一闪而过
// 规则:决定接管 → 取消(不可再调 suggest);决定放行 → 必须调 suggest() 走默认文件名
// 注意:listener 返回 true 后浏览器会等待 suggest() 被调用,因此无论接管还是
// 放行都必须最终调用 suggest(),否则下载流程会挂起等待。
// 接管分支的下载已被 cancel,suggest 会报 Download must be in progress,
// try/catch 捕获不了 API 层的 runtime.lastError,必须显式读取以清除标记
// (否则控制台打印 Unchecked runtime.lastError 噪音)
// onDeterminingFilename 是 Chromium 专有 API（Firefox 不提供），
// 缺失时接管流程完全由 downloads.onCreated 路径承担（见下方 onCreated 注册），
// 功能等价：只是接管发生在下载项创建之后，浏览器下载列表可能短暂出现条目。
if (chrome.downloads && chrome.downloads.onDeterminingFilename) {
  try {
    chrome.downloads.onDeterminingFilename.addListener((item, suggest) => {
      // 本扩展自己发起的下载（含"另存为"回退）不认领文件名 determination，
      // 交还浏览器原生处理，避免异步 suggest 与保存窗口相互等待留下可恢复的待保存状态。
      if (isOwnDownload(item)) return false
      const finishSuggest = () => {
        try {
          suggest()
        } catch (e) {}
        // 读取 lastError 清除错误标记,结果无害
        void chrome.runtime.lastError
      }
      decideTakeover(item).then((decision) => {
        applyUiForDecision(item, decision)
        if (decision === 'intercept') {
          executeTakeover(item)
        } else if (decision === 'prompt-save') {
          executePromptSave(item)
        }
        // 接管/重发分支的下载已被 cancel,suggest 无效但无害;
        // 不放行时缺省调用会导致浏览器等待文件名,下载挂起
        finishSuggest()
      }).catch(() => {
        finishSuggest()
      })
      return true
    })
  } catch (e) {
    console.log('[Background] onDeterminingFilename setup failed:', e)
  }
}

// 放行的浏览器下载到达终态后,若没有其他进行中的放行下载,恢复气泡基线(隐藏)
try {
  chrome.downloads.onChanged.addListener((delta) => {
    if (!delta || typeof delta.id !== 'number') {
      return
    }
    const state = delta.state && delta.state.current
    // 扩展自己发起的下载被取消（典型：用户按掉系统保存窗口）时立刻 erase，
    // 不给 Chrome 留下下次启动可恢复的“保存文件”记录。
    if (state === 'interrupted' && chrome.downloads && typeof chrome.downloads.search === 'function') {
      try {
        chrome.downloads.search({ id: delta.id }, (items) => {
          if (chrome.runtime.lastError || !Array.isArray(items)) return
          const it = items[0]
          if (!it || it.byExtensionId !== chrome.runtime.id) return
          const canceled = it.error === 'USER_CANCELED' || it.error === 'USER_SHUTDOWN'
          if (!it.filename || canceled) {
            chrome.downloads.erase({ id: delta.id }, () => { void chrome.runtime.lastError })
          }
        })
      } catch (e) {}
    }
    if (!activeBrowserDownloads.has(delta.id)) {
      return
    }
    if (state === 'complete' || state === 'interrupted') {
      activeBrowserDownloads.delete(delta.id)
      if (activeBrowserDownloads.size === 0) {
        applyDownloadUiSetting()
      }
    }
  })
} catch (e) {
  console.log('[Background] onChanged setup failed:', e)
}

// === webRequest.onHeadersReceived: 预检测下载响应 ===
// 在浏览器创建下载项之前检测 Content-Disposition: attachment
// 记录 URL 到 pendingDownloadUrls，让 onCreated 处理器做更快决策
try {
  chrome.webRequest.onHeadersReceived.addListener(
    (details) => {
      // 只处理主框架的响应
      if (details.type !== 'main_frame' && details.type !== 'sub_frame') {
        return
      }

      // 检查拦截功能是否开启（同步检查）
      if (!extConfig.interceptAllDownloads) {
        return
      }

      // 检查响应头是否有 Content-Disposition: attachment
      const headers = details.responseHeaders || []
      let isAttachment = false
      for (const header of headers) {
        const name = (header.name || '').toLowerCase()
        const value = (header.value || '')
        if (name === 'content-disposition' && /attachment/i.test(value)) {
          isAttachment = true
          break
        }
        // Content-Type 不是 HTML/JSON/XML 的也可能触发下载
        // 但只靠 Content-Disposition 判断更精确
      }

      if (isAttachment) {
        const url = details.url || ''
        if (url && /^https?:/i.test(url)) {
          pendingDownloadUrls.set(url, Date.now())
        }
      }
    },
    { urls: ['<all_urls>'] },
    ['responseHeaders']
  )
} catch (e) {
  console.log('[Background] webRequest.onHeadersReceived setup failed:', e)
}

// Service Worker 每次加载时执行初始化
// 使用 setTimeout 确保所有 const 函数声明都已完成
setTimeout(() => {
  initializeBackground().catch((e) => {
    console.log('[Background] Initialize failed:', e)
  })
}, 0)
