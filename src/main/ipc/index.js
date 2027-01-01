import { app as electronApp, BrowserWindow, clipboard, dialog, ipcMain, screen, shell } from 'electron'
import { basename, join } from 'node:path'
import { existsSync, readFile } from 'node:fs'
import { spawn } from 'node:child_process'
import { PLAYBACK } from '@shared/playback-api'
import { MEDIA_PLAYER_ENABLED, TASK_STATUS } from '@shared/constants'
import { mediaKindOf } from '@shared/mediaKinds'
import is from '@shared/platform'
import { bytesToSize, formatResumeSupport, getTaskName, resolveResumeSupport, timeFormat, timeRemaining } from '@shared/utils'
import { combinePieceStatuses, parsePieceStatuses } from '@shared/utils/piece-status'
import { fetchBtTrackerFromSource, fetchTrackerSourceText } from '@shared/utils/tracker'
import { getLanguage } from '@shared/locales'
import { registerNativeBridge } from '../core/NativeBridge'
import { registerMediaEngineIpc } from '../engine/ipc'
import logger from '../core/LogManager'
import { applyBiliDanmaku, finalizeBiliDanmaku, prepareBiliDanmaku, prefetchBiliDanmaku } from '../core/BiliDanmaku'
import { parseEngineControlProgress } from '../utils/engine-control'
import { hasGlobalIpv6, showItemInFolder } from '../utils'
import OnlineSubtitleService from '../playback/OnlineSubtitles'

function ensureOnlineSubtitleService (app) {
  if (!app.onlineSubtitleService) {
    app.onlineSubtitleService = new OnlineSubtitleService({
      getAxiosConfig: () => {
        const um = app.updateManager
        return um && typeof um._getAxiosConfig === 'function' ? um._getAxiosConfig() : {}
      },
      logger
    })
  }
  return app.onlineSubtitleService
}

/**
 * 渲染进程 → 主进程的监听型 IPC（ipcMain.on）。
 * 从 Application.handleIpcMessages 迁出，应用实例通过参数注入。
 */
export function registerIpcListeners (app) {

    // 原生能力桥（dialog / Menu / shell / 窗口操作 / nativeImage）：
    // 取代渲染进程里的 @electron/remote（同步 IPC，已废弃）
    registerNativeBridge({
      getWindowManager: () => app.windowManager
    })

    ipcMain.on('command', (event, command, ...args) => {
      logger.log('[Lerxu] ipc receive command', command, ...args)
      app.emit(command, ...args)
    })

    ipcMain.on('event', (event, eventName, ...args) => {
      logger.log('[Lerxu] ipc receive event', eventName, ...args)
      app.emit(eventName, ...args)
    })

    // Handle minimize-progress-window
    ipcMain.on('minimize-progress-window', (event) => {
      try {
        const win = BrowserWindow.fromWebContents(event.sender)
        if (win && typeof win.minimize === 'function') {
          win.minimize()
        }
      } catch (e) {
        logger.warn('[Lerxu] Failed to minimize progress window:', e.message)
      }
    })

    // Handle close-progress-window
    ipcMain.on('close-progress-window', (event) => {
      try {
        const win = BrowserWindow.fromWebContents(event.sender)
        if (win && typeof win.close === 'function') {
          win.close()
        }
      } catch (e) {
        logger.warn('[Lerxu] Failed to close progress window:', e.message)
      }
    })

    // ── 新建任务独立窗口 ──────────────────────────────────────────
    // 窗口归主进程管理；主窗口/扩展/协议/剪贴板触发的「新建任务」都走这里。
    // 页面通过 add-task:get-payload 取本次载荷；已打开时由主进程推新载荷。
    ipcMain.handle('add-task:open', (_event, payload = {}) => {
      try {
        const existed = !!app.windowManager.getWindow('add-task')
        const win = app.windowManager.openAddTaskWindow(payload)
        return { ok: !!win, created: !!win && !existed }
      } catch (err) {
        logger.warn('[Lerxu] Failed to open add task window:', err && err.message ? err.message : err)
        return { ok: false, error: err && err.message ? err.message : 'open failed' }
      }
    })

    // 仅给拖拽链路清理"为文件拖入预开、但最终是媒体文件"的新建任务窗；
    // 调用方只在 add-task:open 回报 created=true 时才会请求关闭。
    ipcMain.handle('add-task:close', () => {
      try {
        const win = app.windowManager.getWindow('add-task')
        if (win && typeof win.isDestroyed === 'function' && win.isDestroyed()) {
          return { ok: true }
        }
        if (win) {
          win.close()
        }
        return { ok: true }
      } catch (err) {
        logger.warn('[Lerxu] Failed to close add task window:', err && err.message ? err.message : err)
        return { ok: false, error: err && err.message ? err.message : 'close failed' }
      }
    })

    ipcMain.handle('add-task:get-payload', () => {
      return app.windowManager.getAddTaskPayload()
    })

    // 新建任务窗口挂好载荷监听：通知主进程补发窗口加载期间排队的载荷
    ipcMain.handle('add-task:ready', (event) => {
      try {
        const win = BrowserWindow.fromWebContents(event.sender)
        if (!win) {
          return { ok: false }
        }
        return { ok: app.windowManager.markAddTaskRendererReady(win) }
      } catch (err) {
        logger.warn('[Lerxu] Failed to mark add task renderer ready:', err && err.message ? err.message : err)
        return { ok: false }
      }
    })

    // 新建任务窗口按内容高度实时调整尺寸（宽度固定，不可手动拉伸）
    ipcMain.handle('add-task:resize', (event, size = {}) => {
      try {
        const win = BrowserWindow.fromWebContents(event.sender)
        if (!win) {
          return { ok: false }
        }
        const ok = app.windowManager.resizeAddTaskWindow(win, size)
        return { ok }
      } catch (err) {
        logger.warn('[Lerxu] Failed to resize add task window:', err && err.message ? err.message : err)
        return { ok: false }
      }
    })

    // 独立窗口提交后转交主窗口渲染层建任务：任务历史、优先级、配对、自动打开
    // 进度窗等簿记都在主窗口里，独立窗口不重复持有一份状态。
    const pendingAddTaskRequests = new Map()
    let addTaskRequestSeq = 0
    ipcMain.handle('add-task:submit', async (_event, request = {}) => {
      // 深度休眠可能已回收主窗口渲染进程：先按需重建隐藏主窗口并等待其就绪，
      // 再把建任务请求转交给主窗口渲染层。
      const mainWindow = await app.ensureIndexWindowReady()
      if (!mainWindow || mainWindow.isDestroyed()) {
        return { ok: false, error: 'main-window-unavailable' }
      }
      return new Promise((resolve) => {
        const requestId = `add-task-${Date.now()}-${++addTaskRequestSeq}`
        const timer = setTimeout(() => {
          pendingAddTaskRequests.delete(requestId)
          resolve({ ok: false, error: 'add-task-timeout' })
        }, 30000)
        pendingAddTaskRequests.set(requestId, { resolve, timer })
        try {
          app.windowManager.sendMessageTo(mainWindow, 'add-task:apply', {
            requestId,
            kind: `${request.kind || 'uri'}`,
            payload: request.payload || null,
            showDownloading: !!request.showDownloading,
            startPaused: !!request.startPaused,
            jumpTarget: `${request.jumpTarget || 'downloading'}`
          })
        } catch (err) {
          clearTimeout(timer)
          pendingAddTaskRequests.delete(requestId)
          resolve({ ok: false, error: err && err.message ? err.message : 'send failed' })
        }
      })
    })

    ipcMain.on('add-task:result', (_event, result = {}) => {
      const requestId = `${result.requestId || ''}`
      const pending = pendingAddTaskRequests.get(requestId)
      if (!pending) {
        return
      }
      clearTimeout(pending.timer)
      pendingAddTaskRequests.delete(requestId)
      if (result.ok) {
        pending.resolve({ ok: true })
      } else {
        pending.resolve({ ok: false, error: result.error || 'add-task-failed' })
      }
    })

    // ── B 站独立资源窗口 ──────────────────────────────────────────
    // 窗口创建时把流清单按 token 存在主进程；页面加载后用这个 token 取。
    ipcMain.handle('bili-resource:get', (event, token) => {
      const session = app._biliResourceSessions.get(`${token || ''}`)
      if (!session) {
        return null
      }
      return {
        payload: session.payload,
        mergeFormat: session.mergeFormat,
        // 页面据此决定是否绘制自定义标题栏：
        // Windows/Linux 固定 frameless；macOS 默认 hiddenInset 始终要
        isMac: process.platform === 'darwin',
        customFrame: is.windows() || is.linux() || !!app.configManager.getUserConfig('hide-app-menu')
      }
    })

    ipcMain.handle('bili-resource:theme', () => ({ theme: app._getEffectiveTheme() }))

    // 资源窗按内容高度自适应：页面渲染完（画质/集数区块出现、错误态切换）
    // 后反推目标高度传来这里。外层因此永远不需要滚动条，只有集数表自己滚。
    ipcMain.on('bili-resource:resize', (event, height) => {
      const win = BrowserWindow.fromWebContents(event.sender)
      if (!win || win.isDestroyed()) {
        return
      }
      const target = Math.round(Number(height) || 0)
      if (target <= 0) {
        return
      }
      try {
        const [width, currentHeight] = win.getContentSize()
        const display = screen.getDisplayMatching(win.getBounds())
        const maxHeight = Math.max(240, display.workAreaSize.height - 40)
        const nextHeight = Math.min(maxHeight, Math.max(240, target))
        if (Math.abs(nextHeight - currentHeight) < 1) {
          return
        }
        const before = win.getBounds()
        win.setContentSize(width, nextHeight)
        const after = win.getBounds()
        // 以窗口中心为锚点上下展开/收起，而不是只往下长
        const nextX = before.x + Math.round((before.width - after.width) / 2)
        const nextY = before.y + Math.round((before.height - after.height) / 2)
        const area = display.workArea
        win.setPosition(
          Math.min(Math.max(nextX, area.x), area.x + area.width - after.width),
          Math.min(Math.max(nextY, area.y), area.y + area.height - after.height)
        )
      } catch (e) {
        // 以前这里是空 catch：`screen` 在拆分主进程时漏了导入，
        // 抛 ReferenceError 被静默吞掉，窗口就再也没跟着内容长过。
        logger.warn('[Lerxu] Failed to resize bili resource window:', e && e.message ? e.message : e)
      }
    })

    // 用户在资源窗里确认后：校验选择，转交主窗口的渲染层建任务
    // （配对/合并格式/片段都记进任务历史，合并流程才找得到它们）。
    ipcMain.handle('bili-resource:submit', async (event, raw = {}) => {
      const token = `${raw.token || ''}`
      const session = app._biliResourceSessions.get(token)
      if (!session) {
        return { ok: false, error: '资源已失效，请在网页上重新点击下载' }
      }

      const selection = raw.selection && typeof raw.selection === 'object' ? raw.selection : {}
      const mainWindow = app.windowManager.getWindow('index')
      if (!mainWindow || mainWindow.isDestroyed()) {
        return { ok: false, error: '主窗口不可用，请重新打开应用后再试' }
      }
      const closeWindow = () => {
        try {
          const win = BrowserWindow.fromWebContents(event.sender)
          if (win && !win.isDestroyed()) {
            win.close()
          }
        } catch (_) { }
      }

      const isLivePayload = `${(session.payload && session.payload.kind) || ''}` === 'live'
      // 弹幕：资源窗勾选后随任务历史一起带到主进程，视频下载/合并完成后再取弹幕文件。
      // 不再提供"仅下载不合并"的选项：只要下载弹幕就自动合并进视频并删除原始文件。
      const danmakuOption = !isLivePayload && selection.danmaku && selection.danmaku.download
        ? { download: true, merge: true }
        : null
      // 直播是单条流：不套用合并格式（录制产物由引擎按流本身处理）
      let mergeFormat = isLivePayload
        ? ''
        : ['mp4', 'mkv', 'webm', 'flv', 'ts'].includes(`${selection.mergeFormat || ''}`)
          ? `${selection.mergeFormat}`
          : session.mergeFormat
      // 合并弹幕固定走 Matroska：只有 S_TEXT/ASS 能保留 B 站弹幕的滚动轨迹与颜色，
      // MP4 的 tx3g 只是静态纯文本，播放器里看不到滚动弹幕。
      if (danmakuOption && danmakuOption.merge) {
        mergeFormat = 'mkv'
      }

      // ── 番剧：选集数 + 全局画质/编码偏好，按集取流后批量建任务 ──
      if (['bangumi', 'collection'].includes(`${(session.payload && session.payload.kind) || ''}`)) {
        const episodes = Array.isArray(session.payload.episodes) ? session.payload.episodes : []
        const isCollection = `${(session.payload && session.payload.kind) || ''}` === 'collection'
        const unit = isCollection ? '个视频' : '集'
        const wanted = new Set(
          (Array.isArray(selection.episodeIds) ? selection.episodeIds : []).map(id => `${id}`)
        )
        const chosen = episodes.filter(ep => wanted.has(`${ep.epId}`))
        if (chosen.length === 0) {
          return { ok: false, error: `请选择要下载的${isCollection ? '视频' : '集数'}` }
        }
        if (chosen.length > 50) {
          return { ok: false, error: `一次最多选择 50 ${unit}` }
        }

        let fetched = null
        try {
          fetched = await app._requestExtensionPlayUrls(session, chosen)
        } catch (err) {
          return { ok: false, error: err && err.message ? err.message : '读取播放地址失败' }
        }
        const selections = app._buildBiliBangumiSelections(session, fetched, chosen, {
          videoQualityId: Number(selection.videoQualityId) || 0,
          videoCodecid: Number(selection.videoCodecid) || 0,
          audioId: Number(selection.audioId) || 0,
          audioCodecid: Number(selection.audioCodecid) || 0,
          mergeFormat,
          danmaku: danmakuOption
        })
        if (danmakuOption) {
          const missingCid = selections.some(item => !`${item.cid || ''}`.trim())
          if (missingCid) {
            return { ok: false, error: '未获取到弹幕信息，请重新点击下载后再试' }
          }
        }
        if (selections.length === 0) {
          const first = Array.isArray(fetched && fetched.failed) ? fetched.failed[0] : null
          return {
            ok: false,
            error: first && first.reason
              ? `没有可用的视频流：${first.label ? `${first.label} ` : ''}${first.reason}`
              : '没有可用的视频流，请在网页上重新点击下载'
          }
        }

        // 有集数取不到流（付费 / 地区限制 / 已下架）时**照常建其余任务**，
        // 把跳过的集数回报给渲染层提示 —— 一集失败就整批失败，用户会以为
        // "有时候点下载没反应"。
        const selectedIds = new Set(selections.map(item => `${item.epId || ''}`))
        const failedList = Array.isArray(fetched && fetched.failed) ? fetched.failed : []
        const skipped = chosen
          .filter(ep => !selectedIds.has(`${ep.epId}`))
          .map(ep => {
            const failed = failedList.find(item => `${item.epId}` === `${ep.epId}`) || {}
            const name = [ep.title, ep.longTitle].filter(Boolean).join(' ')
            return {
              epId: `${ep.epId}`,
              title: `${session.payload && session.payload.title ? `${session.payload.title} - ` : ''}${name || ep.epId}`,
              reason: `${failed.reason || '没有可用的视频流'}`
            }
          })

        app._biliResourceSessions.delete(token)
        try {
          app.windowManager.sendMessageTo(mainWindow, 'bili-resource:apply', { selections, skipped })
        } catch (err) {
          return { ok: false, error: err && err.message ? err.message : '发送下载任务失败' }
        }
        closeWindow()
        return { ok: true, skipped: skipped.length }
      }

      // ── 普通视频：单条流选择 ──
      const video = selection.video && typeof selection.video === 'object' ? selection.video : {}
      const audio = selection.audio && typeof selection.audio === 'object' ? selection.audio : null
      const isHttpUrl = (value) => /^https?:\/\//i.test(`${value || ''}`)
      if (!isHttpUrl(video.url)) {
        return { ok: false, error: '视频流地址无效' }
      }
      if (audio && !isHttpUrl(audio.url)) {
        return { ok: false, error: '音频流地址无效' }
      }

      // 只把**选中流**的 Cookie 带上：资源窗里的多档/多站点流各有各的
      // Cookie，合并后应用下载时才能拿到媒体（抖音 / 直播尤其依赖它）。
      const baseHeaders = Array.isArray(session.payload.headers) ? session.payload.headers.slice() : []
      const streamCookies = session.payload.streamCookies && typeof session.payload.streamCookies === 'object'
        ? session.payload.streamCookies
        : {}
      const cookiePairs = []
      const cookieNames = new Set()
      const addCookieString = (raw) => {
        `${raw || ''}`.split(';').forEach((pair) => {
          const text = pair.trim()
          const idx = text.indexOf('=')
          if (idx <= 0) return
          const name = text.slice(0, idx).trim()
          if (!name || cookieNames.has(name)) return
          cookieNames.add(name)
          cookiePairs.push(text)
        })
      }
      const headers = []
      baseHeaders.forEach((line) => {
        const text = `${line || ''}`
        const idx = text.indexOf(':')
        if (idx <= 0) return
        if (text.slice(0, idx).trim().toLowerCase() === 'cookie') {
          addCookieString(text.slice(idx + 1))
        } else {
          headers.push(text)
        }
      })
      ;[video.url, audio && audio.url].forEach((url) => {
        if (url && streamCookies[url]) addCookieString(streamCookies[url])
      })
      if (cookiePairs.length > 0) headers.push(`Cookie: ${cookiePairs.join('; ')}`)

      const payloadCid = `${session.payload.cid || ''}`.trim()
      if (danmakuOption && !payloadCid) {
        return { ok: false, error: '未获取到弹幕信息，请重新点击下载后再试' }
      }

      const selectionPayload = {
        title: `${session.payload.title || ''}`,
        cid: payloadCid,
        aid: `${session.payload.aid || ''}`,
        bvid: `${session.payload.bvid || ''}`,
        danmaku: danmakuOption,
        partTitle: `${session.payload.partTitle || ''}`,
        page: Number(session.payload.page) || 1,
        referer: `${session.payload.referer || ''}`,
        headers,
        video: {
          url: `${video.url}`,
          codecs: `${video.codecs || ''}`,
          codecid: Number(video.codecid) || 0,
          // 嗅探流带的容器扩展名：决定了下载产物的后缀（HLS → ts）
          ext: `${video.ext || ''}`
        },
        audio: audio
          ? {
            url: `${audio.url}`,
            codecs: `${audio.codecs || ''}`,
            codecid: Number(audio.codecid) || 0,
            ext: `${audio.ext || ''}`
          }
          : null,
        mergeFormat
      }

      // YouTube：只有 H.264 画面 + AAC 声音才能稳装进 MP4/FLV/TS；VP9 / AV1 / Opus
      // 等组合必须合并为 MKV（资源窗已按编码锁定合并格式，这里再兜一层，防旧扩展
      // 或异常请求把不兼容的组合送进来导致合并一直失败重试）。
      if (`${(session.payload && session.payload.kind) || ''}` === 'youtube') {
        const videoText = `${selectionPayload.video.codecs || ''} ${selectionPayload.video.ext || ''}`.toLowerCase()
        const audioText = selectionPayload.audio
          ? `${selectionPayload.audio.codecs || ''} ${selectionPayload.audio.ext || ''}`.toLowerCase()
          : ''
        const videoH264 = /avc|h\.?264/.test(videoText) && !/vp0?9|av0?1|vp8/.test(videoText)
        const audioAac = !selectionPayload.audio ||
          (/mp4a|aac/.test(audioText) && !/opus|vorbis|flac|webm/.test(audioText))
        if (!(videoH264 && audioAac)) {
          selectionPayload.mergeFormat = 'mkv'
        }
      }

      const clipStart = Number(selection.clipStart)
      const clipEnd = Number(selection.clipEnd)
      if (Number.isFinite(clipStart) && Number.isFinite(clipEnd) && clipStart >= 0 && clipEnd > clipStart) {
        selectionPayload.clipStart = Math.round(clipStart * 1000) / 1000
        selectionPayload.clipEnd = Math.round(clipEnd * 1000) / 1000
      }

      app._biliResourceSessions.delete(token)
      try {
        app.windowManager.sendMessageTo(mainWindow, 'bili-resource:apply', selectionPayload)
      } catch (err) {
        return { ok: false, error: err && err.message ? err.message : '发送下载任务失败' }
      }

      closeWindow()
      return { ok: true }
    })

    // 任务完成（合并/裁剪/换封装之后）：按任务历史里的 danmaku 配置下载弹幕；
    // 勾选合并时交给媒体引擎并入视频并清理所有原始/中间文件，否则保留弹幕 XML。
    // 仅用于「没有音视频合并步骤的单条任务」和「只下载弹幕不合并」两种情况；
    // B 站 DASH 音视频合并的弹幕走 danmaku:prepare/finalize 随同一次 mux 完成。
    // 合并进度仍经 `danmaku:progress` 推回渲染层，并进「合并中」那一份进度。
    ipcMain.handle('danmaku:apply', async (event, payload = {}) => {
      const gid = payload && payload.gid ? `${payload.gid}` : ''
      const filePath = payload && payload.filePath ? `${payload.filePath}` : ''
      const sendProgress = (info = {}) => {
        try {
          if (!event.sender.isDestroyed()) {
            event.sender.send('danmaku:progress', {
              gid,
              filePath,
              phase: `${info.phase || ''}`,
              percent: Number.isFinite(Number(info.percent)) ? Number(info.percent) : 0
            })
          }
        } catch (_) {}
      }
      try {
        let cacheDir = ''
        try {
          cacheDir = join(electronApp.getPath('userData'), 'danmaku-cache')
        } catch (_) {}
        return await applyBiliDanmaku({
          filePath,
          danmaku: (payload && payload.danmaku) || null,
          cacheDir,
          onProgress: sendProgress
        })
      } catch (err) {
        return { ok: false, error: err && err.message ? err.message : '弹幕处理失败' }
      }
    })

    // 弹幕随「音视频合并」一起封装：
    // prepare 在合并前拉取 XML、排版成 ASS 写临时文件，返回 assPath 供合并 mux 的
    // subtitle 参数使用（同一次 mux、同一份合并进度）；
    // finalize 在合并完成后把 ASS 写入应用缓存 / 按需保留 XML，并清理临时文件。
    const getDanmakuCacheDir = () => {
      try {
        return join(electronApp.getPath('userData'), 'danmaku-cache')
      } catch (_) {
        return ''
      }
    }
    // 弹幕预取：任务创建/开始下载时就按 cid 拉 XML 并排好 ASS 缓存，
    // 合并时直接命中 —— 避免合并阶段还要先等网络接口与排版。
    ipcMain.handle('danmaku:prefetch', async (_event, payload = {}) => {
      try {
        return await prefetchBiliDanmaku({
          cid: payload && payload.cid ? `${payload.cid}` : '',
          referer: payload && payload.referer ? `${payload.referer}` : ''
        })
      } catch (err) {
        return { ok: false, error: err && err.message ? err.message : '弹幕预取失败' }
      }
    })
    ipcMain.handle('danmaku:prepare', async (_event, payload = {}) => {
      try {
        return await prepareBiliDanmaku({
          cid: payload && payload.cid ? `${payload.cid}` : '',
          referer: payload && payload.referer ? `${payload.referer}` : '',
          tempDir: getDanmakuCacheDir()
        })
      } catch (err) {
        return { ok: false, error: err && err.message ? err.message : '弹幕准备失败' }
      }
    })
    ipcMain.handle('danmaku:finalize', async (_event, payload = {}) => {
      try {
        return finalizeBiliDanmaku({
          filePath: payload && payload.filePath ? `${payload.filePath}` : '',
          cacheDir: getDanmakuCacheDir(),
          assPath: payload && payload.assPath ? `${payload.assPath}` : '',
          xmlPath: payload && payload.xmlPath ? `${payload.xmlPath}` : '',
          merged: !!(payload && payload.merged),
          keepXml: !!(payload && payload.keepXml)
        })
      } catch (err) {
        return { ok: false, error: err && err.message ? err.message : '弹幕收尾失败' }
      }
    })

    // Handle close-completed-task-window
    ipcMain.on('close-completed-task-window', (event, gid) => {
      try {
        const win = BrowserWindow.fromWebContents(event.sender)
        if (win && typeof win.close === 'function') {
          win.close()
        }
      } catch (e) {
        logger.warn('[Lerxu] Failed to close completed task window:', e.message)
      }
    })

    // Handle open-completed-task-folder
    ipcMain.on('open-completed-task-folder', (event, { gid, filePath }) => {
      try {
        // showItemInFolder 已在文件顶部从 './utils' 静态导入：这里**不能**写
        // require('./utils/index') —— rollup 不会把运行时 require 内联，
        // 打包后按 dist/electron/ 去解析直接 "Cannot find module"（2026-10-23 实际报错）
        if (filePath) {
          showItemInFolder(filePath)
        }
        // Close the window after opening folder
        const win = BrowserWindow.fromWebContents(event.sender)
        if (win && typeof win.close === 'function') {
          win.close()
        }
      } catch (e) {
        logger.warn('[Lerxu] Failed to open completed task folder:', e.message)
      }
    })

    // Handle open-completed-task-file
    ipcMain.on('open-completed-task-file', (event, { gid, filePath }) => {
      try {
        if (filePath) {
          // 媒体文件用内置播放器打开（引擎解码 + 弹幕/字幕），系统默认播放器
          // （Windows 媒体播放器）不支持 MKV 里的 ASS 滚动弹幕，会看不到弹幕。
          if (MEDIA_PLAYER_ENABLED && mediaKindOf(filePath)) {
            app.openMediaPlayer({
              path: `${filePath}`,
              name: basename(`${filePath}`),
              gid: gid ? `${gid}` : ''
            }).catch((err) => {
              logger.warn('[Lerxu] Failed to open media player:', err && err.message ? err.message : err)
            })
          } else {
            shell.openPath(filePath)
          }
        }
        // Close the window after opening file
        const win = BrowserWindow.fromWebContents(event.sender)
        if (win && typeof win.close === 'function') {
          win.close()
        }
      } catch (e) {
        logger.warn('[Lerxu] Failed to open completed task file:', e.message)
      }
    })

    // Handle minimize-completed-task-window
    ipcMain.on('minimize-completed-task-window', (event, gid) => {
      try {
        const win = BrowserWindow.fromWebContents(event.sender)
        if (win && typeof win.minimize === 'function') {
          win.minimize()
        }
      } catch (e) {
        logger.warn('[Lerxu] Failed to minimize completed task window:', e.message)
      }
    })

    // Handle open-video-detection-settings
    ipcMain.on('open-video-detection-settings', () => {
      app.windowManager.openWindow('video-detection-settings', {
        hidden: false
      })
    })

    // Handle open-file-categories-settings
    ipcMain.on('open-file-categories-settings', () => {
      app.windowManager.openWindow('file-categories-settings', {
        hidden: false
      })
    })

    // ── 媒体播放 ────────────────────────────────────────────────────
    //
    // 分两层，别混：
    // · **宿主入口**（主窗口用）：`open-media-player` —— 只回答"播哪个文件"；
    // · **PLAYBACK API**（播放器窗口用）：下面那组 `playback:*` —— 播放器只认它们，
    //   不知道数据来自本地文件还是正在下载的 BT 文件（契约见 @shared/playback-api）。
    ipcMain.handle('open-media-player', async (_event, payload = {}) => {
      return app.openMediaPlayer(payload)
    })

    // 播放器就绪：主动拉当前会话（首次打开时 OPEN 事件可能早于页面就绪）
    ipcMain.handle(PLAYBACK.READY, () => {
      return app.playbackSession ? app.playbackSession.toSession() : null
    })

    // 播放器上报进度：① 优先下载这一带 ② 健康度判据
    ipcMain.on(PLAYBACK.PROGRESS, (_event, payload = {}) => {
      try {
        app.playbackSession?.updateProgress(payload)
      } catch (_) {}
    })

    // 直连帧流（播放器 Worker 直接读引擎 stderr）：播放头由播放器转回来，
    // 仍要送给 BT 优先下载提示，并让会话的 bufferedBytes 能反映引擎读到的位置。
    ipcMain.on(PLAYBACK.ENGINE_PLAYHEAD, (_event, payload = {}) => {
      try {
        if (app.playbackEngine) {
          app.playbackEngine.lastPlayhead = payload
        }
        app.playbackHint?.push(Number(payload && payload.sourceOffset) || 0)
      } catch (_) {}
    })

    // 播放器请求跳转。
    //
    // 引擎供流（MSE）时 seek 不是"设个时间"就完了：MSE 要丢掉旧缓冲、
    // 从新位置重新取流，所以这里让**引擎从新位置重启**，播放器随后重新
    // 请求同一个地址（每次请求 = 一条新流，见 EnginePlayer.openStream）。
    // 直接播放（浏览器自解）时播放器自己设 currentTime，不走这里。
    ipcMain.handle(PLAYBACK.SEEK, async (_event, payload = {}) => {
      const player = app.playbackEngine
      if (!player) {
        return { ok: false, error: 'no-engine-session' }
      }
      try {
        const sec = Math.max(0, Number(payload && payload.position) || 0)
        // 跳到还没下载到的位置时，媒体引擎读不到新位置、不会上报播放头；
        // 这里立刻把新落点发给下载引擎，别等下一次进度上报（否则会一直卡在旧位置顺序下）。
        const rel = Number(payload && payload.relative)
        const targetSec = Number.isFinite(rel) ? Math.max(0, rel) : sec
        const dur = Number(payload && payload.duration)
        if (dur > 0 && app.playbackSession && !(app.playbackSession.duration > 0)) {
          app.playbackSession.duration = dur
        }
        try {
          await app.playbackSession?.prioritizeAt?.(targetSec, { force: true })
        } catch (_) {}
        player.seek(sec)
        logger.info(`[Lerxu] 引擎播放器跳转到 ${sec.toFixed(2)}s`)
        return { ok: true }
      } catch (e) {
        logger.warn('[Lerxu] 引擎跳转失败:', e && e.message ? e.message : e)
        return { ok: false, error: `${e && e.message ? e.message : e}` }
      }
    })

    // 播放器上报它**实测**到的时长与画面尺寸：
    // ① 时长比"打开时猜的"准，健康度判据的分母用它；
    // ② 画面尺寸用来把窗口比例调成与画面一致 —— 这是"没有黑边"的关键，
    //    而且任何能播的格式都覆盖（不依赖宿主解析各种容器）。
    ipcMain.on(PLAYBACK.METADATA, (_event, payload = {}) => {
      try {
        const session = app.playbackSession
        if (!session) {
          return
        }
        const dur = Number(payload.duration) || 0
        if (dur > 0) {
          session.duration = dur
        }
        const w = Number(payload.width) || 0
        const h = Number(payload.height) || 0
        if (w > 0 && h > 0) {
          const win = app.windowManager.getWindow('player')
          if (win && !win.isDestroyed() && app._playerAspect !== w / h) {
            app._playerAspect = w / h
            app.applyVideoAspect(win, { width: w, height: h })
          }
        }
        // **尺寸到了 ⇒ 放行窗口露面**：视频走上面那条（比例已对好）；纯音频报的是
        // 宽高 0（音频面板不涉及黑边），也一并放行。这就是"先藏窗口等尺寸"那一路的出口。
        app.showPlayerWindow()
      } catch (_) {}
    })

    // 播放器上报错误（宿主负责留痕；提示由播放器自己显示）
    ipcMain.on(PLAYBACK.ERROR, (_event, payload = {}) => {
      logger.warn('[Lerxu] 播放错误:', payload && payload.message ? payload.message : payload)
      // 播放器把原因显示在窗口里 —— 所以窗口必须露出来（它可能还在"等画面尺寸"里藏着，
      // 见 showPlayerWindow）。失败时"看不见任何东西"是最糟的观感。
      app.showPlayerWindow()
      const session = app.playbackSession
      // 文件压根不存在：既不是"数据还没到"（BT 的文件在任务开始时就建好了，
      // 没下到的位置读出来是零），也不是引擎的锅 —— 保留引擎那句"文件不存在"
      // （它比任何兜底文案都准），不做任何重试。
      const playingPath = app._playbackPayload && app._playbackPayload.path
      if (playingPath && !existsSync(playingPath)) {
        logger.warn('[Lerxu] 播放失败：文件不存在（路径可能是错的）:', playingPath)
        return
      }
      // 边下边播 + 数据还没到：**等数据**，别急着判失败。
      // 判据是"还在下载的 BT 任务（有优先下载通道）+ 还没播起来"——
      // 文件开头是个空洞时媒体引擎必然报"无法识别的容器"，那正是
      // "刚打开就失败"的真相（见 waitForStreamData 的说明）；
      // 已经播起来之后再失败不能走这条路：重开会从文件开头重新播，
      // 用户的位置就丢了（那是"中断"，该按中断处理）。
      if (
        app.playbackHint &&
        session &&
        session.streaming &&
        session.position <= 0 &&
        app.waitForStreamData()
      ) {
        return
      }
      // 其余失败（引擎解不了这个编码、容器不认、中途断了…）**就这样失败**：
      // 桌面播放器只有引擎一个内核，没有"回退浏览器"这一档 —— 回退会把引擎的
      // 缺口掩盖成"浏览器能播"，用户看到的原因也就不再是真正的原因。
      // 原因已经由播放器窗口显示（引擎原话）+ 上面这行日志留痕。
    })

    // 播放器请求关闭自己
    ipcMain.on(PLAYBACK.REQUEST_CLOSE, () => {
      const win = app.windowManager.getWindow('player')
      if (win && !win.isDestroyed()) {
        win.close()
      }
    })

    // 播放器窗口的**窗口控制**（最小化/最大化）——故意不放进 PLAYBACK API：
    // 那是"窗口管理"的语义，与播放无关。
    ipcMain.on('player:window-control', (_event, action) => {
      const win = app.windowManager.getWindow('player')
      if (!win || win.isDestroyed()) {
        return
      }
      try {
        if (action === 'minimize') {
          win.minimize()
        } else if (action === 'close') {
          win.close()
        } else if (action === 'toggle-maximize') {
          if (win.isMaximized()) {
            win.unmaximize()
          } else {
            win.maximize()
          }
        } else if (action === 'traffic-lights-hide' || action === 'traffic-lights-show') {
          // macOS 的红绿灯是**原生控件**，网页里的 CSS 碰不到它 ——
          // 只能让主进程调这个原生 API 才能让它跟着控制栏一起隐掉。
          if (is.macOS() && typeof win.setWindowButtonVisibility === 'function') {
            win.setWindowButtonVisibility(action === 'traffic-lights-show')
          }
        }
      } catch (e) {
        logger.warn('[Lerxu] 播放器窗口控制失败:', e && e.message ? e.message : e)
      }
    })

    // 主窗口回报"某个任务的当前下载速度"（健康度判据要用；
    // 主窗口本来就每秒同步任务列表，主进程不必再建一条查询通道）
    ipcMain.on('playback:report-speed', (_event, payload = {}) => {
      try {
        const gid = payload && payload.gid ? `${payload.gid}` : ''
        const session = app.playbackSession
        if (session && gid && session.taskGid === gid) {
          session.setDownloadSpeed(Number(payload.speed) || 0)
        }
      } catch (_) {}
    })

    // 播放器要知道"系统给了哪些窗口装饰"，好决定自己要不要画。
    // **按窗口实际形态回答，不让页面猜平台**：
    //   · macOS 默认 hiddenInset —— 系统给红绿灯（左上角）但没有标题栏；
    //   · Windows/Linux 固定 frameless（自定义标题栏）—— 没有系统标题栏与菜单栏，
    //     页面自己画拖拽条与窗口按钮；
    //   · macOS 仅在历史配置 hide-app-menu=true 时切 frameless。
    ipcMain.handle('app:frame-mode', () => {
      const hideAppMenu = !!app.configManager?.getUserConfig?.('hide-app-menu')
      const customFrame = is.windows() || is.linux() || hideAppMenu
      return {
        platform: process.platform,
        trafficLights: is.macOS() && !hideAppMenu,
        nativeTitleBar: !is.macOS() && !customFrame
      }
    })

    // 播放器里"加载本地字幕"
    ipcMain.handle(PLAYBACK.PICK_SUBTITLE, async () => {
      try {
        const win = app.windowManager.getWindow('player')
        const r = await dialog.showOpenDialog(win || undefined, {
          title: '选择字幕文件',
          properties: ['openFile'],
          filters: [
            { name: '字幕文件', extensions: ['srt', 'vtt'] },
            { name: '全部文件', extensions: ['*'] }
          ]
        })
        if (!r || r.canceled || !r.filePaths || !r.filePaths.length) {
          return null
        }
        const filePath = r.filePaths[0]
        const content = await new Promise((resolve, reject) => {
          readFile(filePath, 'utf8', (err, data) => (err ? reject(err) : resolve(data)))
        })
        return { name: basename(filePath), content }
      } catch (e) {
        logger.warn('[Lerxu] 选择字幕失败:', e && e.message ? e.message : e)
        return null
      }
    })

    // 播放器：按当前视频自动搜索在线字幕（多源并发，结果通过 ONLINE_SUBTITLES 增量推送）
    ipcMain.handle(PLAYBACK.SEARCH_SUBTITLES, async (event, payload = {}) => {
      try {
        const session = app.playbackSession
        const sessionId = `${(payload && payload.sessionId) || ''}`
        if (!session || !sessionId || session.id !== sessionId) {
          return { ok: false, error: 'stale-session' }
        }
        if (session.kind === 'audio') return { ok: false, error: 'audio' }
        const filePath = session.filePath || (app._playbackPayload && app._playbackPayload.path) || ''
        if (!filePath) return { ok: false, error: 'no-path' }
        const service = ensureOnlineSubtitleService(app)
        const sender = event.sender
        const send = (update) => {
          try {
            if (!sender.isDestroyed() && app.playbackSession && app.playbackSession.id === sessionId) {
              sender.send(PLAYBACK.ONLINE_SUBTITLES, update)
            }
          } catch (_) {}
        }
        service.startSearch({
          sessionId,
          filePath,
          name: session.name,
          meta: session.meta,
          refresh: !!(payload && payload.refresh)
        }, send).catch((e) => {
          logger.warn('[Lerxu] 在线字幕搜索异常:', e && e.message ? e.message : e)
          send({ sessionId, status: 'error', results: [], message: '在线字幕搜索失败，请重试' })
        })
        return { ok: true, started: true }
      } catch (e) {
        logger.warn('[Lerxu] 启动在线字幕搜索失败:', e && e.message ? e.message : e)
        return { ok: false, error: 'search-failed' }
      }
    })

    // 播放器选中某条在线字幕后：主进程下载 → 解压/转 WebVTT → 回传给播放器实时显示
    ipcMain.handle(PLAYBACK.LOAD_ONLINE_SUBTITLE, async (_event, payload = {}) => {
      try {
        const session = app.playbackSession
        const sessionId = `${(payload && payload.sessionId) || ''}`
        if (!session || !sessionId || session.id !== sessionId) {
          return { ok: false, error: '字幕会话已失效，请重新打开视频' }
        }
        const service = ensureOnlineSubtitleService(app)
        return await service.load(sessionId, payload && payload.id)
      } catch (e) {
        logger.warn('[Lerxu] 加载在线字幕失败:', e && e.message ? e.message : e)
        return { ok: false, error: '字幕加载失败' }
      }
    })

    // Handle video-sniffer-settings-updated
    ipcMain.on('video-sniffer-settings-updated', (event, settings) => {
      logger.log('[Lerxu] Video sniffer settings updated:', settings)

      app._videoSnifferConfig = {
        enabled: settings.enabled,
        formats: settings.formats,
        autoCombine: settings.autoCombine
      }

      logger.log('[Lerxu] Video sniffer config updated in main process:', app._videoSnifferConfig)

      app.configManager.setUserConfig({
        'video-sniffer-enabled': settings.enabled,
        'video-sniffer-formats': settings.formats,
        'video-sniffer-auto-combine': settings.autoCombine
      })
      logger.log('[Lerxu] Video sniffer config saved to disk')
    })

    // Handle file-categories-settings-updated
    ipcMain.on('file-categories-settings-updated', (event, categories) => {
      logger.log('[Lerxu] File categories settings updated:', categories)

      app.configManager.setUserConfig({
        'file-categories': categories
      })
      logger.log('[Lerxu] File categories config saved to disk')
      // 分类规则由引擎在下载完成时执行：保存后热推全局选项
      app.syncFileManagementOptions()
    })
}

/**
 * 渲染进程 → 主进程的请求型 IPC（ipcMain.handle）。
 * 从 Application.handleIpcInvokes 迁出，应用实例通过参数注入。
 */
export function registerIpcInvokes (app) {
    app._ipcInvokesRegistered = true

    // 主窗口渲染层挂好 command 监听和命令注册后握手，
    // 用于深度休眠销毁主窗口后按需重建时补发排队的命令。
    // 必须在早期初始化阶段（registerIpcInvokes）注册，保证主窗口首次加载
    // 时握手不会早于监听注册而丢失。
    ipcMain.on('window:index-ready', (event) => {
      try {
        const win = BrowserWindow.fromWebContents(event.sender)
        if (win && app.windowManager) {
          app.windowManager.markIndexRendererReady(win)
        }
      } catch (err) {
        logger.warn('[Lerxu] Failed to mark index renderer ready:', err && err.message ? err.message : err)
      }
    })

    registerMediaEngineIpc()
    // 渲染进程引擎 RPC 统一转发（主进程持有与引擎的 WebSocket 长连接），
    // 返回 { ok, result/error } 契约见 callEngineRpc。
    ipcMain.handle('engine:rpc', async (event, payload) => {
      const { method, args } = payload || {}
      return app.callEngineRpc(method, args)
    })

    // 系统文件/文件夹真实图标（按路径/扩展名在 getFileIconDataUrl 内缓存）
    ipcMain.handle('file-icon', async (_event, payload = {}) => {
      return app.getFileIconDataUrl(payload.path, payload.kind, payload.ext)
    })

    // 「网络发现」里 DHT over IPv6 是否可用：没有全局 IPv6 时 UI 直接置灰
    ipcMain.handle('system:has-global-ipv6', async () => {
      return hasGlobalIpv6()
    })

    ipcMain.on('get-app-config', (event) => {
      event.returnValue = app._collectAppConfig()
    })

    ipcMain.handle('get-app-config', async () => {
      return app._collectAppConfig()
    })

    ipcMain.handle('get-update-status', async () => {
      try {
        if (app.updateManager && typeof app.updateManager.getStatus === 'function') {
          return app.updateManager.getStatus()
        }
      } catch (e) {
        logger.warn('[Lerxu] get-update-status failed:', e.message)
      }
      return {
        isChecking: false,
        isDownloading: false,
        updateAvailable: false,
        updateDownloaded: false,
        newVersion: '',
        releaseNotes: '',
        downloadProgress: 0,
        downloadTotal: 0,
        downloadTransferred: 0
      }
    })

    // 预览更新：按当前更新渠道获取远端最新版本的发行说明。
    // 与「是否存在可用更新」无关——即便本地已是最新（或版本号更高），
    // 也应能查看上游最新版本写了什么，否则预览只会显示「暂无更新说明」。
    ipcMain.handle('get-release-notes', async () => {
      try {
        if (app.updateManager && typeof app.updateManager.getReleaseNotesForPreview === 'function') {
          return await app.updateManager.getReleaseNotesForPreview()
        }
      } catch (e) {
        logger.warn('[Lerxu] get-release-notes failed:', e.message)
      }
      return {
        version: '',
        tagName: '',
        notes: '',
        source: 'error',
        channel: '',
        prerelease: false,
        cached: false
      }
    })

    ipcMain.handle('get-app-locale', async () => {
      const raw = app.configManager.getUserConfig('locale') || app.configManager.getSystemConfig('locale')
      return getLanguage(raw)
    })

    // Get progress window size
    ipcMain.handle('get-progress-window-size', async (event) => {
      try {
        const win = BrowserWindow.fromWebContents(event.sender)
        if (win) {
          const size = win.getContentSize()
          return { width: size[0], height: size[1] }
        }
      } catch (e) {
        logger.warn('[Lerxu] Failed to get progress window size:', e.message)
      }
      return null
    })

    // Resize progress window（连接面板按面板实际内容高度开合；
    // 同时兼容旧的 isPanelOpen + panelHeight 调用方式）
    ipcMain.handle('resize-progress-window', async (event, payload) => {
      try {
        const { delta, isPanelOpen, panelHeight, initialWidth } = payload || {}
        const win = BrowserWindow.fromWebContents(event.sender)
        if (win) {
          const size = win.getContentSize()
          const currentWidth = initialWidth > 0 ? initialWidth : size[0]
          const fallback = (Number(panelHeight) || 0) * (isPanelOpen ? 1 : -1)
          const deltaY = Number(delta) || fallback
          if (!deltaY) {
            return { success: true }
          }
          // 230 是进度窗口不含连接面板时的基础高度
          const newHeight = Math.max(230, size[1] + deltaY)
          win.setContentSize(currentWidth, newHeight)
          return { success: true }
        }
      } catch (e) {
        logger.warn('[Lerxu] Failed to resize progress window:', e.message)
      }
      return { success: false }
    })

    // Set progress window always on top
    ipcMain.handle('set-progress-window-always-on-top', async (event, isPinned) => {
      try {
        const win = BrowserWindow.fromWebContents(event.sender)
        if (win && typeof win.setAlwaysOnTop === 'function') {
          win.setAlwaysOnTop(isPinned)
          return { success: true }
        }
      } catch (e) {
        logger.warn('[Lerxu] Failed to set progress window always on top:', e.message)
      }
      return { success: false }
    })

    // 剪贴板读写桥：渲染进程直接访问 electron.clipboard 已弃用
    // （Electron 44 起 clipboard 模块不再暴露给渲染进程），统一经主进程代理。
    ipcMain.handle('clipboard:read-text', async () => {
      try {
        return await clipboard.readText()
      } catch (e) {
        logger.warn('[Lerxu] clipboard read failed:', e.message)
        return ''
      }
    })
    ipcMain.handle('clipboard:write-text', async (event, text) => {
      try {
        await clipboard.writeText(`${text || ''}`)
        return true
      } catch (e) {
        logger.warn('[Lerxu] clipboard write failed:', e.message)
        return false
      }
    })

    // 在文件管理器中打开扩展目录本身（仅打开一次）
    // 必须在主进程执行：渲染层没有 shell 的直接访问（remote 已移除，
    // 原生能力统一走 core/NativeBridge.js 与这里的专用通道）。
    // 注意：不要再通过 explorer/Finder/xdg-open 二次"激活"——它们带路径
    // 参数时会新开一个窗口而不是聚焦已有窗口，曾导致出现两个相同的
    // 扩展目录窗口；渲染层已改为先启动浏览器、延迟后再打开本目录，
    // 文件管理器自然位于浏览器窗口之上。
    ipcMain.handle('reveal-extension-dir', async (_event, payload = {}) => {
      const dir = payload && payload.dir ? String(payload.dir) : ''
      if (!dir) return false
      try {
        const result = await shell.openPath(dir)
        if (result) {
          logger.warn(`[Lerxu] openPath(${dir}) failed: ${result}`)
          return false
        }
        return true
      } catch (e) {
        logger.warn('[Lerxu] reveal-extension-dir failed:', e && e.message ? e.message : e)
        return false
      }
    })

    // 打开浏览器扩展管理页面（chrome://extensions、edge://extensions）
    // 仅支持 Chromium 系浏览器；shell.openExternal 无法打开 chrome:// 等浏览器内部协议
    ipcMain.handle('open-browser-extension-page', async (_event, payload = {}) => {
      const browser = payload.browser || 'chrome'
      const platform = process.platform
      const extensionUrl = browser === 'edge' ? 'edge://extensions/' : 'chrome://extensions/'

      // 各平台启动浏览器的命令
      // macOS: open -a "App Name" url
      // Windows: 优先直接调用浏览器可执行文件 + url（见下方 candidates），
      //          回退到 start 协议方式
      // Linux: 尝试多个可能的二进制名称
      const targets = {
        darwin: {
          chrome: ['open', ['-a', 'Google Chrome', 'chrome://extensions/']],
          edge: ['open', ['-a', 'Microsoft Edge', 'edge://extensions/']]
        },
        win32: {
          // Windows 兜底方式：依赖系统协议关联。Windows 默认【不注册】
          // edge:///chrome:// 这两个内部协议（HKCR 下无键），ShellExecute
          // 找不到关联程序时会【静默失败】（浏览器不打开且无报错）。
          // 因此仅在通过 App Paths 注册表与常见路径都找不到浏览器
          // 可执行文件时才走到这里。
          chrome: ['cmd', ['/c', 'start', '', 'chrome://extensions/']],
          edge: ['cmd', ['/c', 'start', '', 'edge://extensions/']]
        },
        linux: {
          chrome: ['sh', ['-c', 'google-chrome chrome://extensions/ 2>/dev/null || google-chrome-stable chrome://extensions/ 2>/dev/null || chromium chrome://extensions/ 2>/dev/null || chromium-browser chrome://extensions/ 2>/dev/null || xdg-open chrome://extensions/ 2>/dev/null']],
          edge: ['sh', ['-c', 'microsoft-edge edge://extensions/ 2>/dev/null || microsoft-edge-stable edge://extensions/ 2>/dev/null || xdg-open edge://extensions/ 2>/dev/null']]
        }
      }
      const platformTargets = targets[platform]
      if (!platformTargets || !platformTargets[browser]) {
        logger.warn(`[Lerxu] Unsupported browser/platform: ${browser}/${platform}`)
        return { ok: false }
      }

      // Windows 处理：
      // - Edge：不做任何拉起/激活。Windows 版 Edge 会丢弃命令行传入的
      //   edge:// URL（实测全新实例与已运行实例一致，纯安全过滤），
      //   拉起浏览器只会多出新标签页/窗口且无法导航，没有意义。
      //   返回 navigated:false，由渲染层复制地址并提示用户手动打开。
      // - Chrome：先探测运行态——已运行时裸启动仅激活已有窗口（不重复
      //   开窗）；未运行时定位可执行文件并携带 URL 启动（chrome:// 全新
      //   启动可直接导航）。
      // 不依赖 edge:///chrome:// 协议注册：Windows 默认不注册这两个内部
      // 协议，"cmd start 协议激活"会在 ShellExecute 阶段静默失败。
      if (platform === 'win32') {
        if (browser === 'edge') {
          return { ok: true, navigated: false }
        }

        // tasklist 探测浏览器是否已有进程在运行（约百毫秒级，2s 超时兜底）
        const isBrowserRunning = (processName) => new Promise((resolve) => {
          let settled = false
          const finish = (value) => {
            if (settled) return
            settled = true
            resolve(value)
          }
          try {
            const child = spawn('tasklist', ['/FI', `IMAGENAME eq ${processName}`, '/FO', 'CSV', '/NH'], { stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true })
            let out = ''
            child.stdout.on('data', (chunk) => { out += chunk.toString() })
            child.on('error', () => finish(false))
            child.on('close', () => finish(out.toLowerCase().indexOf(processName) !== -1))
            setTimeout(() => {
              finish(false)
              try { child.kill() } catch (_) {}
            }, 2000)
          } catch (_) {
            finish(false)
          }
        })

        // 通过 App Paths 注册表（HKLM → HKCU）与常见安装路径定位浏览器
        const locateBrowserExe = (processName) => new Promise((resolve) => {
          let settled = false
          const finish = (value) => {
            if (settled) return
            settled = true
            resolve(value)
          }
          const readAppPaths = (hive) => new Promise((resolveHive) => {
            let out = ''
            let hiveSettled = false
            const finishHive = (value) => {
              if (hiveSettled) return
              hiveSettled = true
              resolveHive(value)
            }
            try {
              const child = spawn('reg', ['query', `${hive}\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths\\${processName}`, '/ve'], { stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true })
              child.stdout.on('data', (chunk) => { out += chunk.toString() })
              child.on('error', () => finishHive(''))
              child.on('close', (code) => {
                if (code !== 0) return finishHive('')
                const m = out.match(/REG_SZ\s+(\S.+\.exe)/i)
                finishHive(m ? m[1].trim() : '')
              })
              setTimeout(() => {
                finishHive('')
                try { child.kill() } catch (_) {}
              }, 2000)
            } catch (_) {
              finishHive('')
            }
          })
          ;(async () => {
            const exeFromRegistry =
              (await readAppPaths('HKEY_LOCAL_MACHINE')) ||
              (await readAppPaths('HKEY_CURRENT_USER'))
            if (exeFromRegistry && existsSync(exeFromRegistry)) return finish(exeFromRegistry)

            const env = process.env || {}
            const exeCandidates = {
              chrome: [
                env['ProgramFiles'] ? join(env['ProgramFiles'], 'Google', 'Chrome', 'Application', 'chrome.exe') : '',
                env['ProgramFiles(x86)'] ? join(env['ProgramFiles(x86)'], 'Google', 'Chrome', 'Application', 'chrome.exe') : '',
                env['LocalAppData'] ? join(env['LocalAppData'], 'Google', 'Chrome', 'Application', 'chrome.exe') : ''
              ],
              edge: [
                env['ProgramFiles(x86)'] ? join(env['ProgramFiles(x86)'], 'Microsoft', 'Edge', 'Application', 'msedge.exe') : '',
                env['ProgramFiles'] ? join(env['ProgramFiles'], 'Microsoft', 'Edge', 'Application', 'msedge.exe') : '',
                env['LocalAppData'] ? join(env['LocalAppData'], 'Microsoft', 'Edge', 'Application', 'msedge.exe') : ''
              ]
            }
            for (const exe of (exeCandidates[browser] || [])) {
              try {
                if (exe && existsSync(exe)) return finish(exe)
              } catch (_) {
                // 单个候选路径探测失败不中断，继续尝试下一个
              }
            }
            finish('')
          })()
        })

        const processName = 'chrome.exe'
        const running = await isBrowserRunning(processName)

        // Chrome 已有进程在运行：不再携带 URL 拉起，避免"重复打开"。
        // 裸启动（无参数）仅激活已有窗口——实测窗口数不变；若只是
        // 后台进程（无窗口），会开出一个新窗口供用户操作。
        if (running) {
          const exeRunning = await locateBrowserExe(processName)
          if (exeRunning) {
            try {
              spawn(exeRunning, [], { detached: true, stdio: 'ignore', windowsHide: true }).unref()
            } catch (e) {
              logger.warn(`[Lerxu] Failed to activate running ${browser}:`, e && e.message ? e.message : e)
            }
          }
          return { ok: true, navigated: false, running: true }
        }

        const exe = await locateBrowserExe(processName)
        if (exe) {
          try {
            spawn(exe, [extensionUrl], { detached: true, stdio: 'ignore', windowsHide: true }).unref()
            // chrome:// 在全新启动下可正常导航（已运行的实例经由
            // ProcessSingleton 转发会丢弃 chrome://，因此运行态走上面分支）
            return { ok: true, navigated: true }
          } catch (e) {
            logger.warn(`[Lerxu] Failed to launch ${browser} via exe:`, e && e.message ? e.message : e)
            return { ok: false }
          }
        } else {
          logger.warn(`[Lerxu] ${browser} executable not found via App Paths or default locations, fallback to protocol start`)
        }
      }

      const [cmd, args] = platformTargets[browser]
      try {
        spawn(cmd, args, { detached: true, stdio: 'ignore', windowsHide: true }).unref()
        // win32 的协议回退依赖 edge:///chrome:// 注册（Windows 默认不注册），
        // 大概率只拉起浏览器不导航；其余平台按可导航处理。
        return { ok: true, navigated: platform !== 'win32' }
      } catch (e) {
        logger.warn(`[Lerxu] Failed to open ${browser} extensions page:`, e && e.message ? e.message : e)
        return { ok: false }
      }
    })

    // 独立进度窗口的「暂停 / 开始」：主进程直接调用引擎。
    //
    // 旧实现把点击事件送回主窗口渲染层（command 总线 -> store -> 引擎），
    // 链路长、任何一环没接上都表现为"按钮点了没反应"；窗口到这里只有一条
    // IPC，返回的 changed 立即用于按钮的乐观反馈。
    //
    // 一对音视频按成员逐个处理；停止/开始对每个成员分别判断是否可操作。
    ipcMain.handle('task-progress:control', async (_event, payload = {}) => {
      const action = payload && payload.action ? `${payload.action}` : ''
      if (action !== 'pause' && action !== 'resume') {
        return { success: false, error: 'invalid-action' }
      }
      const gids = []
      const pushGid = (value) => {
        const gid = `${value || ''}`
        if (gid && !gids.includes(gid)) {
          gids.push(gid)
        }
      }
      if (Array.isArray(payload && payload.gids)) {
        payload.gids.forEach(pushGid)
      }
      pushGid(payload && payload.gid)
      if (gids.length === 0) {
        return { success: false, error: 'invalid-gid' }
      }

      const results = []
      for (const gid of gids) {
        let task = null
        try {
          task = await app.engineClient.call('tellStatus', gid)
        } catch (e) {}
        if (!task || !task.gid) {
          results.push({ gid, status: '', changed: false, reason: 'not-found' })
          continue
        }
        const status = `${task.status || ''}`
        if (action === 'pause') {
          // 排队中也要停（配对记录里第二条流刚建好时就是 waiting）
          if (status !== TASK_STATUS.ACTIVE && status !== TASK_STATUS.WAITING) {
            results.push({ gid, status, changed: false, reason: 'not-pausable' })
            continue
          }
          try {
            // 与任务列表同一策略：BT 用 forcePause 立即生效，HTTP 用普通 pause
            if (task.bittorrent || task.infoHash) {
              await app.engineClient.call('forcePause', gid)
            } else {
              await app.engineClient.call('pause', gid)
            }
            results.push({ gid, status, changed: true })
          } catch (e) {
            results.push({
              gid,
              status,
              changed: false,
              reason: e && e.message ? e.message : 'pause-failed'
            })
          }
          continue
        }
        // 失败任务引擎支持就地重跑（沿用断点）；排队中的任务由引擎自动调度，
        // 不接受 unpause（槽位满时还会被重新排回队列）
        if (status !== TASK_STATUS.PAUSED && status !== TASK_STATUS.ERROR) {
          results.push({
            gid,
            status,
            changed: false,
            reason: status === TASK_STATUS.WAITING ? 'waiting-auto-start' : 'not-resumable'
          })
          continue
        }
        try {
          await app.engineClient.call('unpause', gid)
          results.push({ gid, status, changed: true })
        } catch (e) {
          results.push({
            gid,
            status,
            changed: false,
            reason: e && e.message ? e.message : 'resume-failed'
          })
        }
      }

      logger.log('[Lerxu] task-progress:control', action, results)
      return {
        success: true,
        changed: results.filter(item => item.changed).length,
        total: results.length,
        results
      }
    })

    ipcMain.handle('task-progress:fetch', async (_event, payload = {}) => {
      const gid = payload && payload.gid ? String(payload.gid) : ''
      const includeConnections = !!(payload && payload.includeConnections)
      // 渲染层在合并阶段把记录的 status 标成 merging（合并是渲染层做的事，
      // 引擎侧看到的两条流都已经是 complete）——此时不能判定"完成"，
      // 否则独立进度窗口会在合并还没跑完时自己关掉。
      const merging = !!(payload && payload.merging)
      // 「一对音视频」折叠记录的成员 gid（普通任务不传）：进度窗口自身的
      // 1Hz 轮询也要按同一批成员求和，与主窗口推送的"合计值"同口径。
      const memberGids = Array.isArray(payload && payload.gids)
        ? payload.gids.map(g => `${g}`).filter(Boolean)
        : []
      // 窗口自己声明"这是一对音视频"。**不能靠"引擎里还查得到几条"来判断**：
      // 成员下完被引擎清理后只剩一条（甚至一条都查不到），靠条数判断就会退回
      // 单条流口径 —— 进度/大小/速度只剩一条流（与卡片的合计值每秒交替跳动）、
      // pairGids 回空（窗口永久忘掉配对），并且那条流下完时直接 done=true 让
      // 窗口自己关掉，而卡片还在下载。
      const declaredPair = !!(payload && payload.isPair)
      const titleHint = payload && payload.title ? `${payload.title}` : ''
      if (!gid) {
        return { success: false, error: 'invalid-gid' }
      }

      // 请求的成员集合（记录 gid + 窗口记住的成员），保持窗口给的顺序
      const requested = memberGids.includes(gid)
        ? memberGids.slice()
        : [gid, ...memberGids.filter(g => g !== gid)]
      const isPairRecord = declaredPair || requested.length > 1

      // 各成员状态并发取。查不到的成员（引擎已清理/会话恢复丢失）只跳过，
      // 不当致命错误 —— 但也不能因此就把整条记录当成"已完成"（见下面的 done）。
      const fetched = new Map()
      await Promise.all(requested.map(async (g) => {
        try {
          const t = await app.engineClient.call('tellStatus', g)
          if (t && t.gid) {
            fetched.set(`${t.gid}`, t)
          }
        } catch (e) {}
      }))
      const task = fetched.get(gid) || [...fetched.values()][0]
      if (!task) {
        app._progressSpeedSamples.delete(gid)
        return { success: false, done: true, error: 'task-not-found' }
      }

      const doneStatuses = [TASK_STATUS.COMPLETE, TASK_STATUS.ERROR, TASK_STATUS.REMOVED]

      const members = requested.map(g => fetched.get(g)).filter(Boolean)
      // 成员一个都不能少，才允许判"完成"：成员缺失时宁可让窗口留着（关窗由
      // 持有聚合记录的主窗口负责），也绝不把"一条流下完"当成"这一对完成"。
      const allMembersKnown = members.length === requested.length
      const statusOf = (m) => `${(m && m.status) || ''}`
      const anyActive = members.some(m => statusOf(m) === TASK_STATUS.ACTIVE)
      const anyError = members.some(m => statusOf(m) === TASK_STATUS.ERROR)
      const anyWaiting = members.some(m => statusOf(m) === TASK_STATUS.WAITING)
      const anyPaused = members.some(m => statusOf(m) === TASK_STATUS.PAUSED)
      const allDone = members.every(m => doneStatuses.includes(statusOf(m)))

      // 状态聚合顺序与渲染层 @/utils/taskPair 的 aggregateStatus 一致：
      // active > error > (合并) > complete > waiting > paused
      let status = task.status
      if (isPairRecord) {
        if (anyActive) {
          status = TASK_STATUS.ACTIVE
        } else if (anyError) {
          status = TASK_STATUS.ERROR
        } else if (allDone) {
          status = merging ? TASK_STATUS.MERGING : TASK_STATUS.COMPLETE
        } else if (anyWaiting) {
          status = TASK_STATUS.WAITING
        } else if (anyPaused) {
          status = TASK_STATUS.PAUSED
        }
      } else if (doneStatuses.includes(status) && merging) {
        status = TASK_STATUS.MERGING
      }

      if (allMembersKnown && doneStatuses.includes(status) && !merging) {
        app._progressSpeedSamples.delete(gid)
        return { success: true, done: true }
      }

      // 进度/速度/连接数：一对音视频按成员求和（与任务卡片同口径）
      const sumOf = (key) => members.reduce((acc, m) => acc + (Number(m && m[key]) || 0), 0)
      // 已下载量优先用引擎的字节级连续值（分片级 completedLength 在大片长
      // 种子上几十秒才跳一次），旧引擎回退到精确值；一对音视频按成员求和。
      const liveCompleted = Number(task.liveCompletedLength)
      const liveSum = sumOf('liveCompletedLength')
      const completed = isPairRecord
        ? (liveSum > 0 ? liveSum : sumOf('completedLength'))
        : (Number.isFinite(liveCompleted) && liveCompleted > 0
          ? liveCompleted
          : Number(task.completedLength || 0))
      const total = isPairRecord ? sumOf('totalLength') : Number(task.totalLength || 0)
      const speed = isPairRecord ? sumOf('downloadSpeed') : Number(task.downloadSpeed || 0)
      const connections = isPairRecord ? sumOf('connections') : Number(task.connections || 0)
      const percent = total > 0 ? Math.floor((completed * 100) / total) : 0
      // 名字优先用窗口回带的那一个（推送路径算出的折叠记录产物名）：
      // 它是这条记录在列表/卡片上的显示名。缺省才退回引擎侧任务名 ——
      // 一对音视频的成员任务名是"画面流 / 声音流"的文件名，用它会和卡片
      // 的名字每秒交替，看起来像窗口在两个任务之间跳。
      const title = titleHint || getTaskName(task, {
        defaultName: app.i18n.t('task.get-task-name'),
        hashFallbackLabel: app.i18n.t('task.magnet-pending-name'),
        maxLen: -1
      })
      const completedText = bytesToSize(completed, 2)
      const totalText = total > 0 ? bytesToSize(total, 2) : ''
      // 首片未落盘时按正常进度显示 `0 KB / 总大小`（与渲染层推送路径
      // 同口径，否则窗口每秒会跳）。只在磁力还没有元信息、总量未知时
      // 给一句说明 —— 那时界面上确实没有数字可显示。
      const firstPieceHint = (
        completed === 0 &&
        total <= 0 &&
        status === TASK_STATUS.ACTIVE &&
        task && task.bittorrent && !task.bittorrent.info
      )
        ? app.i18n.t('task.magnet-fetching-metadata')
        : ''
      const sizeBody = firstPieceHint
        ? `${firstPieceHint}${totalText ? ` / ${totalText}` : ''}`
        : (totalText ? `${completedText} / ${totalText}` : completedText)
      const sizeText = `${app.i18n.t('task.task-file-size')}: ${sizeBody}`
      const speedValue = speed > 0 ? `${bytesToSize(speed, 2)}/s` : `${bytesToSize(0, 2)}/s`

      // 平均速度直取引擎 averageSpeed（active 阶段实时累计、随会话
      // 持久化）；引擎未提供该字段时退回主进程本地采样。
      // 一对音视频：成员各自的 averageSpeed 都齐时求和（与进度/速度同口径）。
      const PROGRESS_SPEED_SAMPLE_MAX = 60 // 60 个采样点（约60秒）
      let avgSpeed = 0
      const pairAverageSpeed = isPairRecord && members.every(m => m && m.averageSpeed != null)
        ? sumOf('averageSpeed')
        : null
      if (pairAverageSpeed != null) {
        avgSpeed = Number.isFinite(pairAverageSpeed) && pairAverageSpeed >= 0 ? pairAverageSpeed : 0
        app._progressSpeedSamples.delete(gid)
      } else if (task.averageSpeed != null) {
        const v = Number(task.averageSpeed)
        avgSpeed = Number.isFinite(v) && v >= 0 ? v : 0
        app._progressSpeedSamples.delete(gid)
      } else if (status === TASK_STATUS.ACTIVE) {
        const samples = app._progressSpeedSamples.get(gid) || []
        samples.push({ bytes: speed, durationMs: 1000 })
        while (samples.length > PROGRESS_SPEED_SAMPLE_MAX) {
          samples.shift()
        }
        app._progressSpeedSamples.set(gid, samples)
        const totalBytes = samples.reduce((sum, s) => sum + (Number(s.bytes) || 0), 0)
        const totalDurationMs = samples.reduce((sum, s) => sum + (Number(s.durationMs) || 0), 0)
        avgSpeed = totalDurationMs > 0 ? Math.round((totalBytes * 1000) / totalDurationMs) : 0
      } else {
        app._progressSpeedSamples.delete(gid)
      }
      const avgSpeedValue = avgSpeed > 0 ? `${bytesToSize(avgSpeed, 2)}/s` : `${bytesToSize(0, 2)}/s`

      let remainingText = ''
      if (total > 0 && speed > 0 && completed < total) {
        const remainingSeconds = timeRemaining(total, completed, speed)
        if (remainingSeconds > 0) {
          remainingText = timeFormat(remainingSeconds, {
            prefix: app.i18n.t('task.remaining-prefix'),
            i18n: {
              gt1d: app.i18n.t('app.gt1d'),
              hour: app.i18n.t('app.hour'),
              minute: app.i18n.t('app.minute'),
              second: app.i18n.t('app.second')
            }
          })
        }
      }
      if (!remainingText) {
        remainingText = `${app.i18n.t('task.remaining-prefix')}: --`
      }

      let piecesData = null
      // 与 Main.vue 推送路径共用 @shared/utils/piece-status 的唯一映射实现
      // （按格内已完成片数分级 + partialBitfield + wantedBitfield）。
      // 此前这里用 Math.floor(hex/4) 且忽略 partialBitfield，与推送路径
      // 不一致，导致独立进度窗口分片网格被两条 1Hz 数据流来回刷成不同
      // 颜色（持续闪烁）。
      // 一对音视频：把两条流各自的位图**合成一张**网格（与推送路径同一实现，
      // 否则两条数据流一个给合成网格、一个给"无分片数据"，分片页会每秒闪一次）。
      // 引擎的位图是下载开始之后才有的，零进度时为空 → 两条都没开工时无网格。
      const memberPieceGrids = isPairRecord
        ? members.map(m => parsePieceStatuses(
          m.bitfield,
          m.partialBitfield,
          Number(m.numPieces || 0),
          m.wantedBitfield || ''
        ))
        : null
      const pieces = isPairRecord
        ? combinePieceStatuses(memberPieceGrids)
        : parsePieceStatuses(
          task.bitfield,
          task.partialBitfield,
          Number(task.numPieces || 0),
          task.wantedBitfield || ''
        )
      if (pieces && pieces.length > 0) {
        piecesData = {
          numPieces: isPairRecord ? pieces.length : Number(task.numPieces || 0),
          pieces,
          tabText: app.i18n.t('task.task-pieces-progress')
        }
      }

      const isPaused = status === TASK_STATUS.PAUSED || status === TASK_STATUS.WAITING
      const canPause = status === TASK_STATUS.ACTIVE && completed > 0
      // 与渲染层推送口径一致：失败任务可继续；排队中由引擎自动调度，不提供"继续"
      const canResume = status === TASK_STATUS.PAUSED || status === TASK_STATUS.ERROR
      const canCancel = !doneStatuses.includes(status)

      // 待选择文件标记必须与推送路径（Main.vue，读渲染层 pendingFileSelection）
      // 同口径，否则两条 1Hz 数据流会互相覆盖：推送说橙色、轮询说蓝/灰，
      // 独立进度窗口的进度条就每秒闪烁一次（与此前分片网格的闪烁同因）。
      // 这里按任务自身状态就地判定，与渲染层 isTaskPendingSelectionCandidate 一致。
      const pendingSelection = (() => {
        if (status !== TASK_STATUS.PAUSED) {
          return false
        }
        if (task.awaitingSelection === true || task.awaitingSelection === 'true') {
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
      })()

      let connectionsData = null
      if (includeConnections && (status === TASK_STATUS.ACTIVE || status === TASK_STATUS.WAITING)) {
        // 一对音视频按成员汇总连接列表（与进度/速度同口径）；查不到的成员跳过
        let servers = []
        if (isPairRecord && members.length > 1) {
          const collected = await Promise.all(members.map(async (m) => {
            try {
              const s = await app.engineClient.call('getServers', `${m.gid}`)
              return Array.isArray(s) ? s : []
            } catch (e) {
              return []
            }
          }))
          servers = collected.flat()
        } else {
          try {
            servers = await app.engineClient.call('getServers', gid)
          } catch (e) {
            servers = []
          }
        }
        const serverList = []
        let totalConnections = 0
        let activeConnections = 0
        if (Array.isArray(servers)) {
          servers.forEach(file => {
            const fileServers = file && file.servers ? file.servers : []
            fileServers.forEach(server => {
              totalConnections++
              const spd = Number(server.downloadSpeed) || 0
              const isActive = spd > 0
              if (isActive) activeConnections++
              let host = '-'
              const uri = server.currentUri || server.uri || ''
              if (uri) {
                try {
                  const url = new URL(uri)
                  host = url.hostname
                } catch (e) {
                  const match = uri.match(/:\/\/([^/:]+)/)
                  host = match ? match[1] : uri
                }
              }
              serverList.push({
                host,
                speed: `${bytesToSize(spd, 2)}/s`,
                downloaded: bytesToSize(Number(server.downloadLength) || 0, 2),
                isActive,
                status: isActive ? app.i18n.t('task.connection-status-active') : app.i18n.t('task.connection-status-idle')
              })
            })
          })
        }
        connectionsData = {
          totalLabel: app.i18n.t('task.connections-total'),
          totalValue: String(totalConnections),
          activeLabel: app.i18n.t('task.connections-active'),
          activeValue: String(activeConnections),
          speedLabel: app.i18n.t('task.connections-total-speed'),
          speedValue: `${bytesToSize(speed, 2)}/s`,
          thHost: app.i18n.t('task.connection-host'),
          thDownloaded: app.i18n.t('task.task-peer-downloaded'),
          thSpeed: app.i18n.t('task.connection-speed'),
          thStatus: app.i18n.t('task.connection-status'),
          servers: serverList,
          emptyText: app.i18n.t('task.no-connections')
        }
      }

      return {
        success: true,
        payload: {
          gid,
          title,
          status,
          percent,
          percentText: `${percent}%`,
          // 原始字节数与速度：独立窗口的进度条动画（与任务卡片同一套）要按
          // 速度外推"估计进度"，只给百分比它只能一步步跳
          completedLength: completed,
          totalLength: total,
          downloadSpeed: speed,
          nameText: title,
          // 一对音视频：把**请求的成员 gid**原样回带下去（不是"实际查到的那几条"），
          // 成员被引擎清理时窗口也不会丢掉配对身份
          pairGids: isPairRecord ? requested : [],
          // 合并进度只存在于渲染进程的 mergeProgresses（引擎进度行由渲染进程
          // 解析），主进程拿不到 —— 轮询**不下发**该字段，窗口会保留推送来的
          // 那一帧的合并进度。merged / pairPending 同理只在推送断流兜底时给一个
          // 近似值（配对 + 完成且不在合并中），避免窗口永远停在黄底。
          merged: isPairRecord && !merging && status === TASK_STATUS.COMPLETE,
          pairPending: isPairRecord && !merging && total > 0 && completed >= total * 0.999 &&
            (status === TASK_STATUS.COMPLETE || status === TASK_STATUS.MERGING),
          isPaused,
          pendingSelection,
          // 直播录制（引擎 isLive）：进度窗口的进度条改走"录制动画"（滚动斜纹，
          // 与任务卡片同一套）。推送路径（Main.vue）也带这个字段 —— 两条 1Hz
          // 数据流必须同口径，否则窗口里的条形每秒在"录制态/普通态"之间闪。
          isLive: task.isLive === true,
          tabInfoText: app.i18n.t('task.task-progress-info'),
          tabConnectionsText: app.i18n.t('task.task-connections-detail'),
          tabPiecesText: app.i18n.t('task.task-pieces-progress'),
          piecesEmptyText: app.i18n.t('task.task-no-pieces-data'),
          // tab 按钮文案：信息/分片用完整文案，设置用短文案
          tabInfoShort: app.i18n.t('task.task-progress-info-short'),
          tabPiecesShort: app.i18n.t('task.task-pieces-progress-short'),
          tabSettingsShort: app.i18n.t('task.task-settings-short'),
          sizeText,
          speedText: `${app.i18n.t('task.task-download-speed')}: ${speedValue}`,
          avgSpeedText: `${app.i18n.t('task.task-average-speed')}: ${avgSpeedValue}`,
          connectionsText: `${app.i18n.t('task.task-connections')}: ${connections}`,
          // 断点续传：与渲染层推送口径一致（协议层面 + 全局开关）
          resumeSupportText: `${app.i18n.t('task.task-resume-support')}: ${formatResumeSupport(resolveResumeSupport(task), app.i18n.t)}`,
          remainingText,
          piecesData,
          connectionsData,
          pauseText: app.i18n.t('task.pause'),
          resumeText: status === TASK_STATUS.WAITING ? app.i18n.t('task.waiting-auto-start') : app.i18n.t('task.resume'),
          cancelText: app.i18n.t('task.delete'),
          canPause,
          canResume,
          canCancel,
          showPause: true,
          showResume: true,
          showCancel: true
        }
      }
    })

    // 单任务限速「上次设置值」缓存：进度窗关闭单任务限速时引擎任务选项会被
    // 写回 "0"（跟随全局），旧值不再保留在引擎里；这里按 gid 记住最近一次
    // 非零限速，重新开启单任务限速或重开进度窗时恢复用户此前设置的值，
    // 而不是重置为默认的 1024 KB/s（仅主进程内存，LRU 上限 200 条）。
    const TASK_LIMIT_DRAFT_MAX = 200
    const taskLimitDraftByGid = new Map()
    const isZeroTaskLimit = (value) => {
      const text = `${value == null ? '' : value}`.trim()
      return !text || text === '0'
    }
    const rememberTaskLimitDraft = (gid, key, value) => {
      if (!gid || isZeroTaskLimit(value)) {
        return
      }
      const draft = taskLimitDraftByGid.get(gid) || {}
      draft[key] = `${value}`.trim()
      taskLimitDraftByGid.delete(gid)
      taskLimitDraftByGid.set(gid, draft)
      while (taskLimitDraftByGid.size > TASK_LIMIT_DRAFT_MAX) {
        const oldestGid = taskLimitDraftByGid.keys().next().value
        taskLimitDraftByGid.delete(oldestGid)
      }
    }

    // 独立进度窗口"设置"分类：读取单任务限速配置与任务类型。
    // bittorrent 字段存在 → BT/磁力任务（可设上传+下载限速），
    // 否则 HTTP/HTTPS 任务（仅下载限速）。
    ipcMain.handle('task-progress:get-option', async (_event, payload = {}) => {
      const gid = payload && payload.gid ? String(payload.gid) : ''
      if (!gid) {
        return { success: false, error: 'invalid-gid' }
      }
      try {
        const task = await app.engineClient.call('tellStatus', gid)
        if (!task || !task.gid) {
          return { success: false, error: 'task-not-found' }
        }
        const isBT = !!task.bittorrent
        let maxDownloadLimit = '0'
        let maxUploadLimit = '0'
        try {
          const opt = await app.engineClient.call('getOption', gid)
          if (opt) {
            maxDownloadLimit = String(opt['max-download-limit'] != null ? opt['max-download-limit'] : '0')
            maxUploadLimit = String(opt['max-upload-limit'] != null ? opt['max-upload-limit'] : '0')
          }
        } catch (e) {}
        // 当前未启用单任务限速时返回上次设置过的值，供进度窗保留显示
        let draftMaxDownloadLimit = ''
        let draftMaxUploadLimit = ''
        if (isZeroTaskLimit(maxDownloadLimit)) {
          draftMaxDownloadLimit = (taskLimitDraftByGid.get(gid) || {})['max-download-limit'] || ''
        } else {
          rememberTaskLimitDraft(gid, 'max-download-limit', maxDownloadLimit)
        }
        if (isZeroTaskLimit(maxUploadLimit)) {
          draftMaxUploadLimit = (taskLimitDraftByGid.get(gid) || {})['max-upload-limit'] || ''
        } else {
          rememberTaskLimitDraft(gid, 'max-upload-limit', maxUploadLimit)
        }
        return {
          success: true,
          isBT,
          maxDownloadLimit,
          maxUploadLimit,
          draftMaxDownloadLimit,
          draftMaxUploadLimit,
          labels: {
            download: app.i18n.t('task.task-speed-limit-download'),
            upload: app.i18n.t('task.task-speed-limit-upload'),
            enable: app.i18n.t('task.task-speed-limit-enable'),
            save: app.i18n.t('task.task-speed-limit-save'),
            saved: app.i18n.t('task.task-speed-limit-saved'),
            invalid: app.i18n.t('task.task-speed-limit-invalid'),
            unlimitedTip: app.i18n.t('task.task-speed-limit-unlimited-tip'),
            completePopup: app.i18n.t('task.task-complete-popup')
          }
        }
      } catch (e) {
        return { success: false, error: e && e.message ? e.message : 'get-option-failed' }
      }
    })

    // 独立进度窗口"设置"分类：保存单任务限速（热生效 + 会话持久化）。
    // 任务级优先覆盖全局，未设置（"0"）跟随全局。
    ipcMain.handle('task-progress:set-option', async (_event, payload = {}) => {
      const gid = payload && payload.gid ? String(payload.gid) : ''
      const options = payload && payload.options ? payload.options : null
      if (!gid || !options || typeof options !== 'object') {
        return { success: false, error: 'invalid-params' }
      }
      const allowed = {}
      if (options['max-download-limit'] !== undefined) {
        allowed['max-download-limit'] = String(options['max-download-limit'])
      }
      if (options['max-upload-limit'] !== undefined) {
        allowed['max-upload-limit'] = String(options['max-upload-limit'])
      }
      if (Object.keys(allowed).length === 0) {
        return { success: false, error: 'no-valid-options' }
      }
      try {
        // 关闭某项限速前先记住引擎当前的非零值，便于重新开启时恢复
        const draft = taskLimitDraftByGid.get(gid) || {}
        const missingZeroKeys = Object.keys(allowed)
          .filter(k => isZeroTaskLimit(allowed[k]) && !draft[k])
        if (missingZeroKeys.length > 0) {
          try {
            const opt = await app.engineClient.call('getOption', gid)
            if (opt) {
              missingZeroKeys.forEach((k) => {
                rememberTaskLimitDraft(gid, k, opt[k])
              })
            }
          } catch (e) {}
        }
        await app.engineClient.call('changeOption', gid, allowed)
        Object.keys(allowed).forEach((k) => {
          if (!isZeroTaskLimit(allowed[k])) {
            rememberTaskLimitDraft(gid, k, allowed[k])
          }
        })
        return { success: true }
      } catch (e) {
        return { success: false, error: e && e.message ? e.message : 'set-option-failed' }
      }
    })

    // 种子任务做种目标（分享率 / 做种时长）：注册到主进程管理器，
    // 由它轮询该任务做种状态，达标后只对该任务调用 task.stopSeed，
    // 不修改全局做种参数、不影响其他任务。
    ipcMain.handle('bt-seed-target:register', async (_event, payload = {}) => {
      try {
        const manager = app.btSeedTargetManager
        if (!manager) {
          return { ok: false, error: 'not-ready' }
        }
        return await manager.register(payload || {})
      } catch (e) {
        return { ok: false, error: e && e.message ? e.message : 'register-failed' }
      }
    })

    // Get video sniffer config
    ipcMain.handle('get-video-sniffer-config', async () => {
      return app._videoSnifferConfig
    })

    // Get file categories config
    ipcMain.handle('get-file-categories-config', async () => {
      return app.configManager.getUserConfig('file-categories') || {
        images: { name: 'image-files', extensions: ['jpg', 'jpeg', 'png', 'gif', 'bmp', 'webp', 'svg'] },
        documents: { name: 'document-files', extensions: ['pdf', 'doc', 'docx', 'txt', 'rtf', 'xls', 'xlsx', 'ppt', 'pptx'] },
        audio: { name: 'audio-files', extensions: ['mp3', 'wav', 'flac', 'aac', 'ogg', 'wma'] },
        video: { name: 'video-files', extensions: ['mp4', 'avi', 'mkv', 'mov', 'wmv', 'flv', 'webm'] },
        archives: { name: 'archive-files', extensions: ['zip', 'rar', '7z', 'tar', 'gz'] },
        programs: { name: 'program-files', extensions: ['exe', 'msi', 'dmg', 'pkg', 'deb', 'rpm'] },
        others: { name: 'other-files', extensions: [] }
      }
    })

    // Priority rebalance handler
    ipcMain.handle('priority:rebalance', async () => {
      return { success: true }
    })

    // Tracker 源提取请求走主进程，确保渲染层 axios(XHR) 无法生效的代理配置
    // 在这里（Node adapter）真正生效
    ipcMain.handle('tracker-source:fetch', async (_event, { url, proxy }) => {
      return fetchTrackerSourceText(url, proxy)
    })

    ipcMain.handle('bt-tracker:fetch', async (_event, { source, proxy, useGithubMirror, githubMirrorUrls }) => {
      return fetchBtTrackerFromSource(source, proxy, { useGithubMirror, githubMirrorUrls })
    })

    // 批量解析 .xfer 断点控制文件：重启后 paused 任务在 unpause 前引擎上报进度为 0，
    // 渲染层用它读取引擎自己保存的真实断点（与开始任务后的实际进度一致）
    ipcMain.handle('engine-control:progress', (_event, { candidates }) => {
      const lists = Array.isArray(candidates) ? candidates : []
      return lists.map(cand => {
        const arr = Array.isArray(cand) ? cand : []
        for (const p of arr) {
          const r = parseEngineControlProgress(p)
          if (r) {
            return r
          }
        }
        return null
      })
    })

    ipcMain.handle('application:repair-download-file-permission', async (event, filePath) => {
      try {
        return await app.repairDownloadFilePermission(filePath)
      } catch (err) {
        logger.warn('[Lerxu] repair-download-file-permission IPC failed:', err && err.message ? err.message : err)
        return { repaired: false, reason: 'exception' }
      }
    })

    // 代理渲染进程发起的 HEAD/Range 请求，绕过浏览器 CORS 限制
    ipcMain.handle('uri:fetch-size', async (_event, { url, headers: customHeaders }) => {
      try {
        const { net } = require('electron')
        const result = await new Promise((resolve) => {
          const headers = { ...(customHeaders || {}) }
          headers.Accept = headers.Accept || '*/*'
          let settled = false
          const finish = (data) => {
            if (settled) return
            settled = true
            resolve(data)
          }

          const handleResponse = (resp) => {
            const ch = resp.headers
            const contentLength = ch['Content-Length'] || ch['content-length'] || ''
            const contentDisposition = ch['Content-Disposition'] || ch['content-disposition'] || ''
            const responseHeaders = {}
            for (const key of Object.keys(ch)) {
              responseHeaders[key] = ch[key]
            }
            let len = contentLength
            if (!len || len === '0') {
              // HEAD 没返回 content-length，尝试 Range GET
              const rangeReq = net.request({ url, method: 'GET', redirect: 'follow' })
              rangeReq.setHeader('Range', 'bytes=0-0')
              for (const [k, v] of Object.entries(headers)) {
                rangeReq.setHeader(k, v)
              }
              rangeReq.on('response', (rangeResp) => {
                const rh = rangeResp.headers
                const cr = rh['Content-Range'] || rh['content-range'] || ''
                const m = /\/(\d+)$/i.exec(cr)
                const finalLen = m && m[1] ? m[1] : ''
                const disp = rh['Content-Disposition'] || rh['content-disposition'] || contentDisposition
                rangeResp.destroy()
                finish({ contentLength: finalLen, contentDisposition: disp, status: rangeResp.statusCode })
              })
              rangeReq.on('error', () => {
                finish({ contentLength: '', contentDisposition: contentDisposition, status: resp.statusCode })
              })
              rangeReq.end()
              return
            }
            finish({ contentLength: len, contentDisposition, status: resp.statusCode })
          }

          const req = net.request({ url, method: 'HEAD', redirect: 'follow' })
          for (const [k, v] of Object.entries(headers)) {
            req.setHeader(k, v)
          }
          req.on('response', handleResponse)
          req.on('error', () => {
            finish({ contentLength: '', contentDisposition: '', status: 0 })
          })
          req.end()

          setTimeout(() => {
            finish({ contentLength: '', contentDisposition: '', status: 0 })
          }, 15000)
        })
        return { ok: true, ...result }
      } catch (err) {
        return { ok: false, error: err && err.message ? err.message : 'fetch failed' }
      }
    })

}
