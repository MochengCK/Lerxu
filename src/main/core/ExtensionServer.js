import { createHash, randomBytes } from 'node:crypto'
import { createServer } from 'node:http'
import { app as electronApp } from 'electron'
import WS from 'ws'
import { ADD_TASK_TYPE, APP_HTTP_PORT, APP_THEME } from '@shared/constants'
import { getTaskUriForComparison, removeExtensionDot, sanitizeLink } from '@shared/utils'
import { inferRefererFromUrl } from '@shared/utils/referer-rules'
import logger from './LogManager'

/**
 * 浏览器扩展接入：本地 HTTP 接口与 WebSocket 通道（认证、任务添加、活动任务、
 * B 站番剧播放地址协商）。从 Application 迁出，应用实例通过参数注入。
 */

export function _verifyExtensionAuthorize (app, payload) {
    const { challenge, signature, extensionId, timestamp } = payload

    const challengeData = app.challenges.get(challenge)
    if (!challengeData) {
      return { ok: false, error: 'Invalid challenge' }
    }

    if (Date.now() > challengeData.expiresAt) {
      app.challenges.delete(challenge)
      return { ok: false, error: 'Challenge expired' }
    }

    if (!extensionId || typeof extensionId !== 'string' || extensionId.length < 10) {
      console.log('[Security] Invalid extension ID:', extensionId)
      return { ok: false, error: 'Invalid extension ID' }
    }

    if (!signature || typeof signature !== 'string') {
      return { ok: false, error: 'Invalid signature' }
    }

    if (!timestamp || typeof timestamp !== 'number') {
      return { ok: false, error: 'Invalid timestamp' }
    }

    if (Math.abs(Date.now() - timestamp) > 60000) {
      return { ok: false, error: 'Timestamp expired' }
    }

    const signatureString = `${challenge}${extensionId}${timestamp}`
    const expectedSignature = createHash('sha256').update(signatureString).digest('hex')

    if (signature !== expectedSignature) {
      console.log('[Security] Signature mismatch:', {
        expected: expectedSignature,
        received: signature
      })
      return { ok: false, error: 'Signature mismatch' }
    }

    return { ok: true }
}

/** 当前生效主题（auto 时取系统主题），独立资源窗轮询它保持实时一致。 */
export function _getEffectiveTheme (app) {
    const configured = app.configManager.getUserConfig('theme', APP_THEME.AUTO)
    const systemTheme = app.themeManager ? app.themeManager.getSystemTheme() : null
    return configured === APP_THEME.AUTO ? (systemTheme || APP_THEME.LIGHT) : configured
}

// 读取扩展配置(与 /lerxu/ext-config GET 一致)
export function _getExtensionConfig (app) {
    const interceptAllDownloads = !!app.configManager.getUserConfig('extension-intercept-all-downloads', false)
    const fallbackSaveDialog = !!app.configManager.getUserConfig('extension-fallback-save-dialog', false)
    const silentDownload = !!app.configManager.getUserConfig('extension-silent-download', false)
    const shiftToggleEnabled = !!app.configManager.getUserConfig('extension-shift-toggle-enabled', false)
    const minFileSize = Number(app.configManager.getUserConfig('extension-min-file-size', 0)) || 0
    const skipRaw = app.configManager.getUserConfig('extension-skip-file-extensions', '')
    let skipFileExtensions = []
    if (typeof skipRaw === 'string') {
      const normalizeSkipExt = (x) => removeExtensionDot(`${x}`.trim().toLowerCase())
      skipFileExtensions = skipRaw.split(/[,;\n]/).map(normalizeSkipExt).filter(Boolean)
    } else if (Array.isArray(skipRaw)) {
      const normalizeSkipExt = (x) => removeExtensionDot(`${x}`.trim().toLowerCase())
      skipFileExtensions = skipRaw.map(normalizeSkipExt).filter(Boolean)
    }

    const excludeDomainsRaw = app.configManager.getUserConfig('extension-exclude-domains', '')
    let excludeDomains = []
    if (typeof excludeDomainsRaw === 'string') {
      excludeDomains = excludeDomainsRaw.split(/[,;\n]/).map(x => `${x}`.trim()).filter(Boolean)
    } else if (Array.isArray(excludeDomainsRaw)) {
      excludeDomains = excludeDomainsRaw.map(x => `${x}`.trim()).filter(Boolean)
    }

    const theme = app.configManager.getUserConfig('theme', APP_THEME.AUTO)
    const systemTheme = app.themeManager ? app.themeManager.getSystemTheme() : null
    const effectiveTheme = theme === APP_THEME.AUTO ? (systemTheme || APP_THEME.LIGHT) : theme

    return {
      interceptAllDownloads,
      fallbackSaveDialog,
      silentDownload,
      shiftToggleEnabled,
      minFileSize,
      skipFileExtensions,
      excludeDomains,
      videoSnifferEnabled: app._videoSnifferConfig.enabled,
      videoSnifferFormats: app._videoSnifferConfig.formats,
      videoSnifferAutoCombine: app._videoSnifferConfig.autoCombine,
      theme,
      effectiveTheme
    }
}

// 更新扩展配置(与 /lerxu/ext-config POST 一致)
export function _setExtensionConfig (app, payload) {
    if (payload.excludeDomains !== undefined) {
      // 直接使用完整列表替换现有配置,支持添加和移除操作
      const newDomains = Array.isArray(payload.excludeDomains)
        ? payload.excludeDomains
        : (payload.excludeDomains || '').split(/[,;\n]/).map(x => `${x}`.trim()).filter(Boolean)

      app.configManager.setUserConfig('extension-exclude-domains', newDomains.join(','))
      app.sendCommandToAll('preference:update-from-extension')
    }

    if (payload.skipFileExtensions !== undefined) {
      // 文件扩展名使用合并逻辑(添加新的,保留现有的)
      const current = app.configManager.getUserConfig('extension-skip-file-extensions', '')
      const newExts = Array.isArray(payload.skipFileExtensions)
        ? payload.skipFileExtensions
        : (payload.skipFileExtensions || '').split(/[,;\n]/).map(x => `${x}`.trim()).filter(Boolean)

      const existingExts = current
        ? current.split(/[,;\n]/).map(x => `${x}`.trim()).filter(Boolean)
        : []

      const normalizeDot = (x) => {
        let s = `${x}`.trim()
        while (s.startsWith('.')) {
          s = s.substring(1)
        }
        return s.toLowerCase()
      }

      const allExts = new Set([...existingExts.map(normalizeDot), ...newExts.map(normalizeDot)])
      app.configManager.setUserConfig('extension-skip-file-extensions', Array.from(allExts).join(','))
      app.sendCommandToAll('preference:update-from-extension')
    }
}

// 添加下载任务(与 /lerxu/add POST 一致),返回 { ok, dialog } 或 { ok: false, error }
export async function _handleExtensionAdd (app, payload) {
    const { url, referer, headers, suggestedFilename, pairId, pairRole, mergeFormat } = payload
    const downloadUrl = `${url || ''}`.trim()
    if (!downloadUrl || !/^https?:/i.test(downloadUrl)) {
      return { ok: false, error: 'invalid url' }
    }

    const historyTasks = []
    const allTasks = []
    // 活动 / 等待中的任务（不含 stopped 历史）：既用于下面的命名冲突判断，
    // 也用于「同一地址重复提交」的判定
    const liveTasks = []

    try {
      // 仅检查活动 / 等待中的任务,避免历史已完成任务(文件可能已删除或已合并)
      // 阻塞新任务的命名,导致 suggestedFilename 被错误地追加 (1)。
      // stopped 历史不参与命名冲突判断,由 aria2 在文件系统层处理实际重名。
      const [active, waiting] = await Promise.all([
        app.engineClient.call('tellActive'),
        app.engineClient.call('tellWaiting', 0, 1000)
      ])
      liveTasks.push(...(active || []), ...(waiting || []))
    } catch (error) {
      console.error('[Duplicate Check] Error fetching tasks:', error)
    }

    allTasks.push(...liveTasks)

    allTasks.push(...historyTasks)

    // 同一地址已经在下载 / 排队 → 判定为重复提交，直接忽略，不再建任务。
    //
    // 为什么必须有这一层：扩展把同一份资源发两次是可能的 —— 合集下载会在很短
    // 时间内连发几十条 add（每个视频的视频流 + 音频流各一条），排在队尾的
    // WebSocket 请求超过扩展的 5s 超时会被判失败，扩展随即回退 HTTP 再发一遍，
    // 应用侧于是收到两次；add 非幂等，就建出了两个任务，同一个视频被下载两份
    // （用户点名）。扩展侧的去重只能覆盖"同一会话、同一窗口期"内的重复，
    // 跨通道（WS + HTTP）的重复只有这里能兜住。
    // 只比对活动 / 等待中的任务：已完成或已停止的不算重复 —— 用户删掉任务后
    // 重新下载同一个地址是正常操作，不能被拦。
    try {
      const target = sanitizeLink(downloadUrl)
      const duplicated = liveTasks.some(task => {
        const uri = getTaskUriForComparison(task)
        return !!uri && sanitizeLink(uri) === target
      })
      if (duplicated) {
        console.log('[Lerxu] Duplicate extension add ignored (already active/waiting):', downloadUrl)
        return { ok: true, duplicate: true }
      }
    } catch (_) {}

    const existingNames = new Set()
    allTasks.forEach(task => {
      const taskName = task.bittorrent?.info?.name ||
                       (task.files?.[0]?.path ? task.files[0].path.split(/[\\/]/).pop() : '')
      if (taskName) {
        existingNames.add(taskName)
      }
    })

    let finalOut = suggestedFilename
    if (finalOut && existingNames.has(finalOut)) {
      const lastDotIndex = finalOut.lastIndexOf('.')
      let nameWithoutExt = finalOut
      let ext = ''

      if (lastDotIndex > 0) {
        nameWithoutExt = finalOut.substring(0, lastDotIndex)
        ext = finalOut.substring(lastDotIndex)
      }

      let counter = 1
      while (existingNames.has(finalOut)) {
        finalOut = `${nameWithoutExt} (${counter})${ext}`
        counter++
      }
      existingNames.add(finalOut)
    }

    const headerList = []
    if (Array.isArray(headers)) {
      headers.forEach((h) => {
        if (!h) return
        if (typeof h === 'string') {
          headerList.push(h)
        } else if (h && typeof h === 'object') {
          const name = h.name || h.key || h.header
          const value = h.value
          if (name && typeof value !== 'undefined') {
            headerList.push(`${name}: ${value}`)
          }
        }
      })
    } else if (headers && typeof headers === 'object') {
      Object.keys(headers).forEach((k) => {
        const v = headers[k]
        if (typeof v !== 'undefined') {
          headerList.push(`${k}: ${v}`)
        }
      })
    } else if (typeof headers === 'string' && headers.trim()) {
      headerList.push(headers)
    }

    let finalHeaders = headerList
    // 最后防线：剔除 Origin 头。浏览器对跨域 GET 请求不发送 Origin，
    // 伪造 Origin（与目标 Host 不同源）会被 CDN/WAF 判定为伪造请求，
    // 导致目标服务器返回 403（旧版扩展曾附带该头）。
    finalHeaders = finalHeaders.filter(h => !(typeof h === 'string' && /^origin\s*:/i.test(h.trim())))
    if (!finalHeaders.length) {
      finalHeaders = ['X-Lerxu-Source: BrowserExtension']
    } else if (!finalHeaders.some(h => typeof h === 'string' && /^x-lerxu-source\s*:/i.test(h.trim()))) {
      finalHeaders = [...finalHeaders, 'X-Lerxu-Source: BrowserExtension']
    }

    const options = { header: finalHeaders }

    const hasRefererInHeaders = finalHeaders.some(h =>
      typeof h === 'string' && /^referer\s*:/i.test(h.trim())
    )

    if (referer) {
      options.referer = referer
    } else if (!hasRefererInHeaders) {
      const inferredReferer = inferRefererFromUrl(downloadUrl)
      if (inferredReferer) {
        options.referer = inferredReferer
      }
    }

    const silentDownload = !!app.configManager.getUserConfig('extension-silent-download', false)

    const headerMap = {}
    finalHeaders.forEach((h) => {
      if (typeof h !== 'string') {
        return
      }
      const idx = h.indexOf(':')
      if (idx <= 0) {
        return
      }
      const name = h.slice(0, idx).trim().toLowerCase()
      const value = h.slice(idx + 1).trim()
      if (!name) {
        return
      }
      if (!headerMap[name]) {
        headerMap[name] = value
      }
    })

    const userAgent = headerMap['user-agent']
    const cookie = headerMap.cookie
    const authorization = headerMap.authorization
    const taskPayload = {
      type: ADD_TASK_TYPE.URI,
      uri: downloadUrl,
      fromBrowserExtension: true
    }
    if (finalOut) {
      taskPayload.suggestedFilename = finalOut
    }
    if (options.referer) {
      taskPayload.referer = options.referer
    }
    if (userAgent) {
      taskPayload.userAgent = userAgent
    }
    if (cookie) {
      taskPayload.cookie = cookie
    }
    if (authorization) {
      taskPayload.authorization = authorization
    }
    // 一对音视频（扩展把同一视频的画面流与声音流拆成两个任务发过来）带同一个
    // pairId 与各自角色。渲染进程把它记进任务历史，下载完成时据此配对合并 ——
    // 不再靠"文件名长得像不像"去猜（用户点名：靠猜会把不相干的视频误配成一对，
    // 也会因为两个文件不同时下载完就跳过合并）
    if (pairId) {
      taskPayload.pairId = `${pairId}`
      taskPayload.pairRole = pairRole ? `${pairRole}` : ''
    }
    // 浏览器扩展里逐条选的「合并产出格式」。只有应用真支持的容器才往下传：
    // 这个值最终会决定合并/换封装的扩展名，不能让任意字符串进到文件名里。
    const requestedMergeFormat = `${mergeFormat || ''}`.trim().toLowerCase()
    if (['mp4', 'mkv', 'webm', 'flv', 'ts'].includes(requestedMergeFormat)) {
      taskPayload.mergeFormat = requestedMergeFormat
    }
    // 片段下载（秒）：扩展里拖出来的时间区间，原样带到任务选项
    // （引擎选项 clip-start / clip-end，只对 HLS 清单有效）
    const clipStart = Number(payload.clipStart)
    const clipEnd = Number(payload.clipEnd)
    if (Number.isFinite(clipStart) && Number.isFinite(clipEnd) && clipStart >= 0 && clipEnd > clipStart) {
      taskPayload.clipStart = Math.round(clipStart * 1000) / 1000
      taskPayload.clipEnd = Math.round(clipEnd * 1000) / 1000
    }

    if (!silentDownload) {
      // 新建任务已改为独立窗口：只广播命令打开窗口，
      // 不再把主窗口带到前台（主窗口隐藏时渲染层仍能接收命令并弹窗）
      global.application.sendCommandToAll('application:new-task', taskPayload)
      return { ok: true, dialog: true }
    }

    taskPayload.silent = true
    global.application.sendCommandToAll('application:new-task', taskPayload)
    return { ok: true, dialog: false }
}

// 活动任务列表(与 /lerxu/tasks GET 一致)
export async function _getExtensionTasks (app) {
    const keys = ['gid', 'status', 'totalLength', 'completedLength', 'downloadSpeed', 'uploadSpeed', 'files']
    const data = await app.engineClient.call('tellActive', keys) || []
    let downloadSpeed = 0
    let uploadSpeed = 0
    const tasks = data.map(it => {
      const tl = Number(it.totalLength || 0)
      const cl = Number(it.completedLength || 0)
      const ds = Number(it.downloadSpeed || 0)
      const us = Number(it.uploadSpeed || 0)
      const percent = tl > 0 ? Math.floor((cl / tl) * 100) : 0
      const name = it.files && it.files[0] && it.files[0].path ? it.files[0].path.split('/').pop() : ''
      downloadSpeed += ds
      uploadSpeed += us
      return { gid: it.gid, status: it.status, total: tl, completed: cl, speed: ds, percent, name }
    })
    return { downloadSpeed, uploadSpeed, totalSpeed: downloadSpeed, tasks }
}

export function initAppHttpServer (app) {
    try {
      // 保存所有活跃的连接，方便关闭时强制断开
      app.httpConnections = new Set()

      const server = createServer((req, res) => {
        const url = req.url || ''

        res.setHeader('Access-Control-Allow-Origin', '*')
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Accept, Authorization, X-Token-Version, X-Signature, X-Extension-Id, X-Timestamp, X-Session-Token')
        res.setHeader('Access-Control-Allow-Credentials', 'true')
        res.setHeader('Access-Control-Max-Age', '86400')

        if (req.method === 'OPTIONS') {
          res.writeHead(204)
          res.end()
          return
        }

        if (url.startsWith('/lerxu/handshake')) {
          const challenge = randomBytes(16).toString('hex')
          const expiresAt = Date.now() + 30000 // 30秒过期，给网络慢的情况留足够时间
          app.challenges.set(challenge, {
            expiresAt,
            createdAt: Date.now()
          })
          const version = electronApp.getVersion()
          res.writeHead(200, { 'Content-Type': 'application/json' })
          res.end(JSON.stringify({
            challenge,
            expires: 30000,
            version
          }))
          return
        }

        if (url.startsWith('/lerxu/authorize')) {
          if (req.method !== 'POST') {
            res.writeHead(405, { 'Content-Type': 'application/json' })
            res.end(JSON.stringify({ error: 'Method not allowed' }))
            return
          }

          let body = ''
          req.on('data', (chunk) => {
            body += chunk
          })
          req.on('end', async () => {
            try {
              const payload = JSON.parse(body)
              const verifyResult = app._verifyExtensionAuthorize(payload)
              if (!verifyResult.ok) {
                res.writeHead(401, { 'Content-Type': 'application/json' })
                res.end(JSON.stringify({ error: verifyResult.error }))
                return
              }

              const { challenge, extensionId } = payload

              // 生成 session token
              const sessionToken = randomBytes(32).toString('hex')

              app.sessionTokens.set(sessionToken, {
                challenge,
                extensionId,
                createdAt: Date.now(),
                tokenVersion: app.tokenVersion
              })

              // 删除已使用的 challenge
              app.challenges.delete(challenge)

              const responseData = {
                token: sessionToken,
                tokenVersion: app.tokenVersion
              }
              console.log('[Security] Authorization successful, returning:', {
                token: sessionToken.substring(0, 20) + '...',
                tokenVersion: app.tokenVersion
              })

              res.writeHead(200, { 'Content-Type': 'application/json' })
              res.end(JSON.stringify(responseData))
            } catch (err) {
              res.writeHead(400, { 'Content-Type': 'application/json' })
              res.end(JSON.stringify({ error: 'Invalid request' }))
            }
          })
          return
        }

        if (url.startsWith('/lerxu/ext-config')) {
          if (req.method === 'GET') {
            try {
              const data = app._getExtensionConfig()
              res.writeHead(200, { 'Content-Type': 'application/json' })
              res.end(JSON.stringify(data))
            } catch (err) {
              res.writeHead(500, { 'Content-Type': 'application/json' })
              res.end(JSON.stringify({
                interceptAllDownloads: false,
                fallbackSaveDialog: false,
                silentDownload: false,
                shiftToggleEnabled: false,
                minFileSize: 0,
                skipFileExtensions: [],
                excludeDomains: [],
                videoSnifferEnabled: false,
                videoSnifferFormats: ['m4s', 'mp4', 'flv', 'm3u8', 'm3u', 'ts', 'm2ts', 'mts', 'cmfv', 'cmfa', 'mp2t', 'webm', 'mkv', 'mov', 'avi', 'wmv', 'mpd', 'ism', 'ismc', 'ogv', '3gp', 'm4v', 'mpeg', 'mp3', 'm4a', 'aac', 'ogg', 'wav', 'flac', 'opus'],
                videoSnifferAutoCombine: true,
                theme: APP_THEME.AUTO,
                effectiveTheme: APP_THEME.LIGHT
              }))
            }
          } else if (req.method === 'POST') {
            let body = ''
            req.on('data', (chunk) => {
              body += chunk
            })
            req.on('end', async () => {
              try {
                const payload = body ? JSON.parse(body) : {}
                app._setExtensionConfig(payload)
                res.writeHead(200, { 'Content-Type': 'application/json' })
                res.end(JSON.stringify({ ok: true }))
              } catch (err) {
                console.error('[Lerxu] Failed to update ext config:', err)
                res.writeHead(500, { 'Content-Type': 'application/json' })
                res.end(JSON.stringify({ ok: false }))
              }
            })
          }
          return
        }

        if (url.startsWith('/lerxu/locale')) {
          const locale = app.configManager.getLocale()
          res.writeHead(200, { 'Content-Type': 'application/json' })
          res.end(JSON.stringify({ locale }))
          return
        }

        const validateToken = () => {
          const authHeader = req.headers.authorization || req.headers['x-session-token']
          if (!authHeader) {
            console.log('[Security] Token validation failed: no auth header', {
              url: url,
              method: req.method,
              headers: Object.keys(req.headers)
            })
            return false
          }
          const token = authHeader.startsWith('Bearer ') ? authHeader.substring(7) : authHeader

          const sessionData = app.sessionTokens.get(token)
          if (!sessionData) {
            console.log('[Security] Token validation failed: token not found', {
              token: token.substring(0, 20) + '...',
              url: url
            })
            return false
          }

          return true
        }

        // 存活探针：**故意放在鉴权之前**。
        // 扩展用它判断"应用在不在"，据此决定下载是交给应用还是留给浏览器。
        // 放在鉴权之后会让它失去意义：token 失效（应用刚重启）时探针返回 401，
        // 扩展就误判应用离线，把下载放行给浏览器 —— 用户看到的是
        // "应用明明开着、接管也开着，怎么还是浏览器下载"（用户点名）。
        // 只回 {ok:true}，不含任何信息。
        if (url.startsWith('/lerxu/health')) {
          res.writeHead(200, { 'Content-Type': 'application/json' })
          res.end(JSON.stringify({ ok: true }))
          return
        }

        if (!validateToken()) {
          const clientIp = req.socket.remoteAddress || 'unknown'
          const requestPath = url
          const requestMethod = req.method || 'GET'

          console.log('[Security] Unauthorized request detected:', {
            ip: clientIp,
            path: requestPath,
            method: requestMethod,
            timestamp: new Date().toISOString()
          })

          res.writeHead(401, { 'Content-Type': 'application/json' })
          res.end(JSON.stringify({ error: 'Unauthorized' }))
          return
        }

        const validateTokenVersion = () => {
          const authHeader = req.headers.authorization || req.headers['x-session-token']
          if (!authHeader) {
            console.log('[Security] Token version validation failed: no auth header')
            return false
          }
          const token = authHeader.startsWith('Bearer ') ? authHeader.substring(7) : authHeader

          const sessionData = app.sessionTokens.get(token)
          if (!sessionData) {
            console.log('[Security] Token version validation failed: token not found')
            return false
          }

          const isValid = sessionData.tokenVersion === app.tokenVersion
          if (!isValid) {
            console.log('[Security] Token version mismatch:', {
              sessionTokenVersion: sessionData.tokenVersion,
              currentTokenVersion: app.tokenVersion,
              token: token.substring(0, 20) + '...'
            })
          }
          return isValid
        }

        if (!validateTokenVersion()) {
          res.writeHead(401, { 'Content-Type': 'application/json' })
          res.end(JSON.stringify({ error: 'Token version mismatch' }))
          return
        }

        if (url.startsWith('/lerxu/version')) {
          const version = electronApp.getVersion()
          res.writeHead(200, { 'Content-Type': 'application/json' })
          res.end(JSON.stringify({ version }))
          return
        }

        if (url.startsWith('/lerxu/tasks')) {
          (async () => {
            try {
              const data = await app._getExtensionTasks()
              res.writeHead(200, { 'Content-Type': 'application/json' })
              res.end(JSON.stringify(data))
            } catch (err) {
              res.writeHead(500, { 'Content-Type': 'application/json' })
              res.end(JSON.stringify({ downloadSpeed: 0, uploadSpeed: 0, totalSpeed: 0, tasks: [] }))
            }
          })()
          return
        }

        if (url.startsWith('/lerxu/add')) {
          let body = ''
          req.on('data', (chunk) => {
            body += chunk
          })
          req.on('end', async () => {
            try {
              const payload = body ? JSON.parse(body) : {}
              const result = await app._handleExtensionAdd(payload)
              if (result.ok) {
                res.writeHead(200, { 'Content-Type': 'application/json' })
                res.end(JSON.stringify({ ok: true, dialog: result.dialog }))
              } else {
                res.writeHead(400, { 'Content-Type': 'application/json' })
                res.end(JSON.stringify(result))
              }
            } catch (err) {
              res.writeHead(500, { 'Content-Type': 'application/json' })
              res.end(JSON.stringify({ ok: false }))
            }
          })
          return
        }

        res.writeHead(404, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ error: 'Not Found' }))
      })

      // 跟踪所有连接
      server.on('connection', (conn) => {
        app.httpConnections.add(conn)
        conn.on('close', () => {
          app.httpConnections.delete(conn)
        })
      })

      // 端口被占用（EADDRINUSE）时必须重试：更新重启时旧进程可能尚未
      // 完全退出、仍持有 16900 端口，直接放弃会让浏览器扩展通道在
      // 新实例里永久失效（用户只能手动重启应用恢复）。持续重试直到
      // 拿到端口——旧进程退出后监听立即恢复。
      let listenAttempt = 0
      let retryTimer = null
      const tryListen = () => {
        retryTimer = null
        listenAttempt += 1
        server.listen(APP_HTTP_PORT, '127.0.0.1', () => {
          listenAttempt = 0
          logger.info(`[Lerxu] App HTTP server listening at http://127.0.0.1:${APP_HTTP_PORT}/`)
        })
      }
      server.on('error', (err) => {
        logger.error('[Lerxu] App HTTP server error:', err && err.message ? err.message : err)
        if (err.code === 'EADDRINUSE') {
          logger.error(`[Lerxu] Port ${APP_HTTP_PORT} is already in use, will retry (browser extension channel waits for it).`)
        }
        if (retryTimer) {
          return
        }
        // 前几次快速重试（更新窗口通常几秒内释放端口），之后放慢
        const delay = listenAttempt < 5 ? 2000 : 10000
        retryTimer = setTimeout(tryListen, delay)
      })

      tryListen()
      app.httpServer = server

      // WebSocket 通道(浏览器扩展主通道),挂在同一 HTTP server 上
      app._initExtensionWebSocket(server)
    } catch (e) {
      logger.warn('[Lerxu] Failed to start app HTTP server:', e && e.message ? e.message : e)
    }
}

// ===== 浏览器扩展 WebSocket 通道 =====
// 相比 HTTP + token 通道:
//   - 长连接复用,无重复 HTTP 握手与每次请求的 token 认证开销(接管更快)
//   - 认证在连接层完成(challenge + 签名),消息不再携带 token,暴露面更小
//   - Origin 校验(chrome-extension://)拒绝本机其他进程/网页伪造请求
//   - MV3 中活动 WebSocket 使扩展 Service Worker 保持存活,接管链路不被回收
export function _initExtensionWebSocket (app, server) {
    try {
      const { WebSocketServer } = WS
      const wss = new WebSocketServer({ server, path: '/ws' })
      app.wsServer = wss

      wss.on('connection', (ws, req) => {
        // 来源校验:只允许浏览器扩展连接(Chrome: chrome-extension://, Firefox: moz-extension://)
        const origin = req.headers.origin || ''
        if (!origin.startsWith('chrome-extension://') && !origin.startsWith('moz-extension://')) {
          logger.warn('[Lerxu] WebSocket rejected, forbidden origin:', origin || '(none)')
          ws.close(1008, 'Forbidden origin')
          return
        }

        ws.isAuthenticated = false

        // 连接建立即发送挑战码,客户端签名后回传完成连接级认证
        const challenge = randomBytes(16).toString('hex')
        const expiresAt = Date.now() + 30000
        app.challenges.set(challenge, { expiresAt, createdAt: Date.now() })
        ws.send(JSON.stringify({ type: 'challenge', challenge, expires: 30000 }))

        // 30s 未认证关闭连接,防止未授权连接长期占用
        ws.authTimer = setTimeout(() => {
          if (!ws.isAuthenticated) {
            ws.close(1008, 'Auth timeout')
          }
        }, 30000)

        ws.on('message', async (raw) => {
          let msg
          try {
            msg = JSON.parse(raw.toString())
          } catch (e) {
            return
          }

          // 连接级认证
          if (!ws.isAuthenticated) {
            if (msg.type === 'authorize') {
              const verifyResult = app._verifyExtensionAuthorize(msg)
              if (!verifyResult.ok) {
                logger.warn('[Lerxu] WebSocket authorization failed:', verifyResult.error)
                ws.close(1008, verifyResult.error)
                return
              }
              app.challenges.delete(msg.challenge)
              ws.isAuthenticated = true
              clearTimeout(ws.authTimer)
              console.log('[Lerxu] WebSocket extension authorized')
              ws.send(JSON.stringify({ type: 'authorized' }))
            }
            return
          }

          // 认证后的请求处理
          try {
            // 扩展对反向请求的响应（id 由本端生成，形如 bili-1）
            if (msg && msg.id !== undefined && app._extensionWsPending.has(msg.id)) {
              const pending = app._extensionWsPending.get(msg.id)
              app._extensionWsPending.delete(msg.id)
              clearTimeout(pending.timer)
              if (msg.error) {
                pending.reject(new Error(msg.error))
              } else {
                pending.resolve(msg.result)
              }
              return
            }
            const result = await app._handleWsRequest(msg, ws)
            if (result !== undefined) {
              ws.send(JSON.stringify({ id: msg.id, result }))
            }
          } catch (err) {
            ws.send(JSON.stringify({ id: msg.id, error: err && err.message ? err.message : 'internal error' }))
          }
        })

        ws.on('close', () => {
          clearTimeout(ws.authTimer)
          // 这条连接上还没回包的反向请求（番剧按集取流）立即失败，
          // 资源窗会给出"回网页重试"，而不是干等到 60s 超时。
          for (const [id, pending] of app._extensionWsPending) {
            if (pending && pending.ws === ws) {
              app._extensionWsPending.delete(id)
              clearTimeout(pending.timer)
              pending.reject(new Error('浏览器扩展连接已断开，请回到网页重新点击下载'))
            }
          }
        })
      })

      wss.on('error', (err) => {
        logger.error('[Lerxu] WebSocket server error:', err && err.message ? err.message : err)
      })

      logger.info(`[Lerxu] WebSocket server ready at ws://127.0.0.1:${APP_HTTP_PORT}/ws`)
    } catch (e) {
      logger.warn('[Lerxu] Failed to start WebSocket server:', e && e.message ? e.message : e)
    }
}

// WebSocket 请求分发(仅认证后的连接会到达这里)
export async function _handleWsRequest (app, msg, ws) {
    const { type, params } = msg
    switch (type) {
    case 'add': {
      const result = await app._handleExtensionAdd(params || {})
      return { ok: result.ok, dialog: result.dialog, error: result.error }
    }
    case 'ext-config-get':
      return app._getExtensionConfig()
    case 'ext-config-set':
      app._setExtensionConfig(params || {})
      return { ok: true }
    case 'locale':
      return { locale: app.configManager.getLocale() }
    case 'version':
      return { version: electronApp.getVersion() }
    case 'tasks':
      return app._getExtensionTasks()
    case 'bili-resource': {
      // 网页视频的流清单：B 站来自 playurl 接口，其它站点来自扩展嗅探。
      // 浏览器内不再弹资源列表：这里直接开一个**独立的资源窗口**，
      // 不唤醒/置顶主窗口，也不依赖主窗口渲染层的命令注册。
      const payload = params || {}
      if (!Array.isArray(payload.videos) || payload.videos.length === 0) {
        return { ok: false, error: 'invalid payload' }
      }

      const token = randomBytes(16).toString('hex')
      const now = Date.now()
      const ttl = 10 * 60 * 1000
      for (const [key, value] of app._biliResourceSessions) {
        if (!value || now - value.createdAt > ttl) {
          app._biliResourceSessions.delete(key)
        }
      }

      const theme = app._getEffectiveTheme()
      const preferredFormat = `${app.configManager.getUserConfig('merge-format', 'mp4') || 'mp4'}`.trim().toLowerCase()
      app._biliResourceSessions.set(token, {
        payload,
        mergeFormat: ['mp4', 'mkv', 'webm', 'flv', 'ts'].includes(preferredFormat) ? preferredFormat : 'mp4',
        // 番剧资源窗：窗口选完集数后，主进程要回到**发起它的那条扩展连接**
        // 和**那个标签页**取每一集的播放地址（页面上下文才带 Cookie / Referer）。
        ws: ws || null,
        tabId: Number(payload.tabId) || 0,
        createdAt: now
      })

      try {
        const win = app.windowManager.openBiliResourceWindow({
          token,
          theme,
          locale: app.configManager.getLocale()
        })
        if (!win) {
          throw new Error('cannot open window')
        }
        win.on('closed', () => {
          app._biliResourceSessions.delete(token)
        })
        return { ok: true }
      } catch (err) {
        app._biliResourceSessions.delete(token)
        logger.warn('[Lerxu] Failed to open bili resource window:', err && err.message ? err.message : err)
        return { ok: false, error: err && err.message ? err.message : 'open failed' }
      }
    }
    case 'health':
      return { ok: true }
    case 'ping':
      return { pong: true }
    default:
      return undefined
    }
}

/**
 * 应用 → 扩展：按集取播放地址（番剧资源窗提交时调用）。
 *
 * 走扩展已经建立并认证过的那条 WebSocket，id 用 `bili-` 前缀与扩展自己
 * 的请求 id 区分。扩展后台再转发给发起资源窗的标签页，由内容脚本带着
 * 页面 Cookie / Referer 打 pgc/player/web/playurl。
 */
export function _requestExtensionPlayUrls (app, session, episodes) {
    return new Promise((resolve, reject) => {
      const ws = session && session.ws
      if (!ws || ws.readyState !== 1 || ws.isAuthenticated !== true) {
        reject(new Error('浏览器扩展连接已断开，请回到网页重新点击下载'))
        return
      }
      const id = `bili-${++app._extensionWsSeq}`
      const timer = setTimeout(() => {
        app._extensionWsPending.delete(id)
        reject(new Error('读取播放地址超时，请重试'))
      }, 120000)
      app._extensionWsPending.set(id, { resolve, reject, timer, ws })
      try {
        ws.send(JSON.stringify({
          id,
          type: 'bili-playurl',
          params: {
            tabId: session.tabId,
            episodes: episodes.map(ep => ({
              epId: `${ep.epId}`,
              cid: `${ep.cid}`,
              bvid: `${ep.bvid || ''}`,
              aid: `${ep.aid || ''}`,
              title: `${ep.title || ''}`,
              longTitle: `${ep.longTitle || ''}`
            }))
          }
        }))
      } catch (err) {
        clearTimeout(timer)
        app._extensionWsPending.delete(id)
        reject(err instanceof Error ? err : new Error('读取播放地址失败'))
      }
    })
}

/** 从某一集的流清单里按用户在资源窗选的画质 / 编码挑一条；缺档时退回可用的第一条。 */
export function _pickBiliStream (app, list, preferId, preferCodecid) {
    const streams = (Array.isArray(list) ? list : []).filter(item => item && item.url)
    if (streams.length === 0) {
      return null
    }
    const byId = streams.filter(item => Number(item.id) === Number(preferId))
    // 这一集没有用户选的档位（老集数通常更低）→ 退回它自己可用的**最高**档，
    // 而不是数组里的第一条（接口顺序并不保证从高到低）。
    const pool = byId.length > 0
      ? byId
      : streams.slice().sort((a, b) => (Number(b.id) || 0) - (Number(a.id) || 0))
    return pool.find(item => Number(item.codecid) === Number(preferCodecid)) || pool[0]
}

/**
 * 番剧：把「用户选的集数 + 全局画质/编码偏好」展开成一条条建任务参数。
 *
 * 每一集用同一套偏好去它自己的流清单里找对应档位；某一集没有这个清晰度
 * （老集数通常更低）就退回它自己可用的最高档，不让整批因为一集失败。
 */
export function _buildBiliBangumiSelections (app, session, fetched, chosen, preference) {
    const payload = session.payload || {}
    const headers = Array.isArray(payload.headers) ? payload.headers : []
    const selections = []
    for (const ep of chosen) {
      const streams = (fetched && Array.isArray(fetched.episodes) ? fetched.episodes : [])
        .find(item => `${item.epId}` === `${ep.epId}`)
      if (!streams) {
        continue
      }
      const video = app._pickBiliStream(streams.videos, preference.videoQualityId, preference.videoCodecid)
      if (!video) {
        continue
      }
      const audio = app._pickBiliStream(streams.audios, preference.audioId, preference.audioCodecid)
      const episodeName = [ep.title, ep.longTitle].filter(Boolean).join(' ')
      selections.push({
        // 带上 epId：提交后要按它算"哪几集没拿到流"（失败的那几集不建任务，
        // 但必须告诉用户，不能像以前那样静默少下载）
        epId: `${ep.epId}`,
        // 弹幕按 cid 取：番剧集数自带 cid，合集由扩展在取流时解析出 cid 回传
        cid: `${streams.cid || ep.cid || ''}`,
        aid: `${streams.aid || ep.aid || ''}`,
        bvid: `${streams.bvid || ep.bvid || ''}`,
        ...(preference.danmaku ? { danmaku: preference.danmaku } : {}),
        title: `${payload.title || ''}${episodeName ? ` - ${episodeName}` : ''}`,
        partTitle: '',
        page: 0,
        referer: `${payload.referer || ''}`,
        headers,
        video: {
          url: `${video.url}`,
          codecs: `${video.codecs || ''}`,
          codecid: Number(video.codecid) || 0
        },
        audio: audio
          ? {
            url: `${audio.url}`,
            codecs: `${audio.codecs || ''}`,
            codecid: Number(audio.codecid) || 0
          }
          : null,
        mergeFormat: preference.mergeFormat
      })
    }
    return selections
}
