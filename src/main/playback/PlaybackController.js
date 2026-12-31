import { app as electronApp, dialog, screen } from 'electron'
import { randomBytes } from 'node:crypto'
import { mkdirSync, unlinkSync } from 'node:fs'
import { basename, join } from 'node:path'
import { MEDIA_PLAYER_ENABLED } from '@shared/constants'
import { PLAYBACK } from '@shared/playback-api'
import { planPlayback } from '@shared/playback-plan'
import { decodeModeOf } from '@shared/zuvrust'
import is from '@shared/platform'
import pageConfig from '../configs/page'
import logger from '../core/LogManager'
import MediaStreamServer, { mimeOf } from '../core/MediaStreamServer'
import PlaybackSession from './PlaybackSession'
import EnginePlayer from './EnginePlayer'
import { loadDanmakuForVideo } from '../core/BiliDanmaku'
import { createPlayheadHint } from './PlayheadHint'
import { buildAvailability, writeAvailabilityFile } from './AvailabilityMap'
import { hasFileHead, STREAM_MAX_ATTEMPTS, STREAM_POLL_MS, STREAM_WAIT_MS } from './StreamWait'
import { resolveMediaEnginePath } from '../utils'
import { readMediaMeta, mediaKindOf } from '../utils/mediaMeta'
import { mediaEngineService } from '../engine/MediaEngineService'

/**
 * 播放器窗口"等画面尺寸"的兜底时长（毫秒）。
 *
 * 视频尺寸读得出来（mp4 / mkv）时窗口立刻就用正确比例露面；读不出来（ts / HLS 产物 /
 * 分片 / 边下边播）时先把窗口藏着、等首帧报尺寸 —— 但首帧可能迟迟不到（引擎起不来、
 * 数据还没下到），那时候也必须让用户看见窗口，否则就是"点了播放，屏幕上什么都没发生"。
 */
const PLAYER_SHOW_FALLBACK_MS = 1800

/**
 * 播放器窗口的最小宽高（逻辑像素）—— **直接取 `configs/page.js` 里 player 的
 * `minWidth/minHeight`**，不另写一份：两处各写一个数的话，改了一处就又是黑边。
 *
 * **它不能当成"按比例算出的尺寸"的下限**：`setContentSize` 会被它夹住，而竖屏 /
 * 方形这类视频按比例算出来的宽度可能比它还窄（9:16 在 900 高的屏上只有 ~415 宽）⇒
 * 窗口被硬撑宽、比例当场被破坏 ⇒ 画面留黑边（2026-10-06 用户点名"是不是最小大小
 * 导致的"，确实就是它）。所以按比例调尺寸时先把它放开，调完再设回**不超过当前尺寸**
 * 的值，见 [Application.applyVideoAspect]。
 */
const PLAYER_MIN_WIDTH = Number(pageConfig?.player?.attrs?.minWidth) || 460
const PLAYER_MIN_HEIGHT = Number(pageConfig?.player?.attrs?.minHeight) || 320

/**
 * 播放装配：从引擎取流、可用性/速度轮询、播放器窗口尺寸与进度联动。
 * 从 Application 迁出，应用实例通过参数注入，原有入口保持不变。
 */

export async function openMediaPlayer (app, payload = {}, opts = {}) {
    // **播放功能暂时停用**（见 `@shared/constants` 的 MEDIA_PLAYER_ENABLED）。
    // 挡在**方法最前面**，所以人工点播放、"等数据"的自动重试、以及将来任何新入口
    // 都走这一条规则 —— 不会出现"界面上关掉了、某条内部路径还在偷偷播"的情况。
    if (!MEDIA_PLAYER_ENABLED) {
      logger.info('[Lerxu] 播放功能暂时停用（MEDIA_PLAYER_ENABLED = false），已拦下这次播放请求')
      return { ok: false, error: 'disabled' }
    }
    const filePath = payload && payload.path ? `${payload.path}` : ''
    if (!filePath) {
      return { ok: false, error: 'no-path' }
    }
    const kind = mediaKindOf(filePath)
    if (!kind) {
      return { ok: false, error: 'unsupported' }
    }
    // 用户开的这次播放：把"等数据重试"的次数清零（自动重试不重置，否则会无限重开）
    if (!opts.retry) {
      app._streamRetryAttempts = 0
    }
    try {
      if (!app.mediaStream) {
        app.mediaStream = new MediaStreamServer({ logger })
      }
      // 播放器窗口一次只服务一个文件：先把上一个会话收掉
      app.closePlaybackSession()

      const gid = payload.gid ? `${payload.gid}` : ''
      const downloading = !!payload.downloading
      const totalBytes = Number(payload.size) || 0

      // ── 边下边播的"优先下载"通道 ─────────────────────────────────
      //
      // 只有 **BT 任务**有这条通道（本地完整文件、HTTP 任务不需要）。宿主把
      // 播放头（种子内的字节偏移）转达给下载引擎，选片随即把这一带提到最前 ——
      // 位置来源是**媒体引擎每读一段在 stderr 上报的播放头**（`sourceOffset`，
      // 它就是"引擎正在读文件里的哪个字节"，比按播放位置 × 码率估算准得多）。
      // 换文件时必须先清掉上一条提示，否则选片会一直朝着上一个文件的
      // 播放位置使劲（那正是"没人在看却只下某一段"的来源）。
      app.closePlaybackHint()
      const hint = payload.bt && gid
        ? createPlayheadHint({
          fileOffset: Number(payload.fileOffset) || 0,
          send: (offset) => {
            // 尽力而为：引擎不在（暂停中/非 BT）时回 applied:false，不是错误
            return app.engineClient?.call('task.setPlayhead', { gid, offset })
          },
          logger
        })
        : null
      app.playbackHint = hint
      // **开播先给"文件开头"**：容器头（MP4 的 moov / TS 的 PMT）没到，
      // 媒体引擎连流都起不来、也就报不出播放头 —— 这个初始提示是打破死锁的那一下。
      // 等下载引擎刷完写回缓存再继续，避免媒体引擎抢先读到磁盘上的零字节。
      if (hint) await hint.prime(0)

      // 可用性图：让媒体引擎知道"哪些字节已经真的下到了"。没有它，引擎读到
      // 空洞里的一片零会当成码流损坏（实测：H.264 找不到起始码 → 播放终止）。
      const availPath = payload.bt && gid && downloading
        ? app.startAvailabilityPolling(gid, {
          fileOffset: Number(payload.fileOffset) || 0,
          total: totalBytes
        })
        : ''

      // 元数据（标题/艺术家/封面只读文件头里的一小段）
      let meta = {}
      try {
        meta = readMediaMeta(filePath) || {}
      } catch (_) {
        meta = {}
      }

      // ① 数据侧：**只有媒体引擎这一个内核**（视频与音频都是）。
      //
      // 把裸文件交给 `<video>` 只在"文件完整、且容器与编码都在浏览器支持面内"时
      // 成立：TS、fMP4 分片、还没下完的文件全都播不了 —— 那正是"这个文件浏览器
      // 无法直接播放"的由来。现在连**解码**也在引擎里（视频出 NV12 帧、音频出
      // PCM，见 API `stream` 的 mode=frames + audioPcm），播放器页只负责上屏与发声 ——
      // 这样"引擎能脱离浏览器播放"这条路线才立得住（换成别的前端也照样能播）。
      //
      // 引擎解不了的（H.265/AV1/VP9、引擎还没接的音频编码、引擎不认的容器）
      // **明确报错、不回退浏览器**：回退只会把引擎的缺口藏起来，用户看到的原因
      // 也就不准了（详细口径见 `@shared/playback-plan`）。
      const enginePath = resolveMediaEnginePath()
      const plan = planPlayback({ enginePath })
      if (!plan.engine) {
        logger.warn(`[Lerxu] 播放器不可用：没有找到媒体引擎（${plan.reason}）`)
        dialog.showErrorBox?.('播放器不可用', '没有找到媒体引擎（zuvrust），无法播放这个文件。')
        return { ok: false, error: plan.reason }
      }
      // 引擎带不带视频解码模块（`--features video`）决定能不能走"引擎出帧"：
      // 发行包默认只编了 mux/remux（转封装），这时 `stream --video=frames`
      // 会直接报"未包含视频解析模块"—— 必须退回 fMP4 + MSE（播放器页用浏览器
      // 解码器上屏），弹幕/字幕层照常叠在画面上。
      // `video-frames` 配置 / `LERXU_VIDEO_FRAMES=0` 仍保留为诊断开关（强制 MSE）。
      let engineHasVideoModule = false
      try {
        const info = await mediaEngineService.version()
        const modules = Array.isArray(info && info.modules) ? info.modules : []
        engineHasVideoModule = modules.includes('video')
      } catch (err) {
        logger.warn('[Lerxu] 读取媒体引擎能力失败，退回转封装+MSE 播放:', err && err.message ? err.message : err)
      }
      const engineDecode = engineHasVideoModule &&
        app.configManager?.getUserConfig?.('video-frames') !== false &&
        process.env.LERXU_VIDEO_FRAMES !== '0'
      const enginePlayer = new EnginePlayer({
        engine: mediaEngineService,
        enginePath,
        input: filePath,
        size: totalBytes,
        // 「视频」设置项：解码线程数（0 = 引擎默认）与解码方式（自适应/仅硬解/仅软解）
        threads: Number(app.configManager?.getUserConfig?.('decode-threads') || 0),
        decodeMode: decodeModeOf({
          decodeMode: app.configManager?.getUserConfig?.('decode-mode')
        }),
        // 边下边播是常态；文件已下完时它照样读完（读不动就判定 EOF）
        grow: true,
        // 引擎上报的播放头 = "正在读文件里的哪个位置"，比按码率估算准得多
        onPlayhead: hint ? (p) => hint.push(Number(p && p.sourceOffset) || 0) : null,
        onPrioritize: hint ? (bytes, force) => (force ? hint.jump(bytes) : hint.push(bytes)) : null,
        availPath,
        engineDecode,
        logger
      })
      const provider = enginePlayer
      // 播放器页（Worker）直连引擎的启动规格：主进程不再中转 1080p 的 NV12
      // 字节流（不经 HTTP / NetworkService / 主进程再次搬运）。直连不可用时
      // 播放器仍会退回 `src` 的 HTTP 流。
      let direct = null
      if (engineDecode) {
        try {
          direct = mediaEngineService.directStreamSpec(filePath, { ...enginePlayer.streamParams(0), seek: 0 })
        } catch (e) {
          logger.warn('[Lerxu] 直连帧流参数生成失败，退回 HTTP 流:', e && e.message ? e.message : e)
        }
      }
      const streamUrl = await app.mediaStream.registerEngine(enginePlayer)
      const mseMode = true
      logger.info(`[Lerxu] 播放内核：媒体引擎 ${enginePath}（${plan.reason}·${engineDecode ? '引擎解码' : (engineHasVideoModule ? '转封装+MSE（诊断）' : '转封装+MSE')}）`)

      // ② 会话：把数据、进度、下载速度汇在一起，算出播放器该显示什么
      const id = randomBytes(8).toString('hex')
      // 弹幕：优先读应用缓存（合并进视频时留下的 ASS），其次同目录弹幕文件
      let danmaku = null
      if (kind === 'video') {
        try {
          danmaku = loadDanmakuForVideo(filePath, join(electronApp.getPath('userData'), 'danmaku-cache'))
        } catch (e) {
          logger.warn('[Lerxu] 读取弹幕失败:', e && e.message ? e.message : e)
          danmaku = null
        }
      }
      const session = new PlaybackSession({
        id,
        name: payload.name || basename(filePath),
        kind,
        provider,
        mime: mimeOf(filePath),
        durationSecs: Number(payload.duration) || 0,
        totalBytes,
        meta,
        streaming: downloading,
        mse: mseMode,
        frames: engineDecode,
        danmaku,
        direct,
        onState: (state) => app.pushPlaybackState(state),
        logger
      })
      session.taskGid = gid
      // 在线字幕按本地文件做指纹/文件名检索；路径只留在主进程，不下发给播放器页
      session.filePath = filePath
      // 记住这次的参数：等数据重试（BT 空洞）要按同样的参数重开
      app._playbackPayload = { ...payload, path: filePath }

      session.streamUrl = streamUrl
      app.playbackSession = session
      app.playbackEngine = enginePlayer
      app.playbackToken = app.mediaStream.tokenOf(streamUrl)

      // ④ 边下边播才需要"下载速度"这个判据；下载中的任务让主窗口定时回报
      if (downloading && gid) {
        app.startPlaybackSpeedPolling(gid)
      }

      // ⑤ 打开窗口：**先把客户区按视频比例调好，再让它露面**。
      // 画面尺寸读得出来（mp4 / mkv 的文件头里有）就立刻定尺寸、立刻露面；读不出来
      // （ts / HLS 产物 / 分片 / 还在下载的文件…）就先藏着，等首帧报尺寸
      // （PLAYBACK.METADATA）—— 否则窗口会先带着"配置里的固定尺寸或上次记住的尺寸"
      // 出现，比例对不上就是一条黑边（用户点名："初始大小应该跟随视频"）。
      const knownVideoSize = !!(meta && meta.videoSize)
      const win = app.windowManager.openWindow('player', { hidden: !knownVideoSize })
      app._playerAspect = 0
      if (app._playerShowTimer) {
        clearTimeout(app._playerShowTimer)
        app._playerShowTimer = null
      }
      if (knownVideoSize) {
        app._playerAspect = meta.videoSize.width / meta.videoSize.height
        app.applyVideoAspect(win, meta.videoSize)
        // 复用已有窗口时它本来就是显示的；新建的那条会由 ready-to-show 露面 —— 这句
        // 只是把两条路都收成"尺寸定好了就露"。
        app.showPlayerWindow()
      } else {
        // **自己把窗口藏起来**：WindowManager 的 `hidden` 只是"这次不主动亮出来"，
        // 而第二次开播走的是复用分支、窗口本来就可见 —— 不显式藏，它就会带着上一个
        // 视频的比例先露面（比例还没调好 ⇒ 黑边，2026-10-06 用户报"还是有黑边"）。
        try {
          win.hide()
        } catch (_) {}
        app._playerShowTimer = setTimeout(() => app.showPlayerWindow(), PLAYER_SHOW_FALLBACK_MS)
      }
      const pushSession = () => {
        try {
          win.webContents.send(PLAYBACK.OPEN, session.toSession())
        } catch (_) {}
      }
      if (win.webContents.isLoading()) {
        win.webContents.once('did-finish-load', pushSession)
      } else {
        pushSession()
      }

      if (!app._playerWindowBound) {
        app._playerWindowBound = true
        win.on('closed', () => {
          app._playerWindowBound = false
          app.closePlaybackSession()
        })
      }
      session.start()
      return { ok: true }
    } catch (e) {
      logger.warn('[Lerxu] 打开播放器失败:', e && e.message ? e.message : e)
      return { ok: false, error: `${e && e.message ? e.message : e}` }
    }
}

/**
 * 让窗口客户区的比例 = 视频比例。
 *
 * 为什么必须做：`<video>` 用 `object-fit: contain`（画面不裁边），
 * 窗口比例只要和画面不一致，就一定有黑边 —— 用户说的"有黑边"全是这个原因。
 * 控制栏是**覆盖在画面上**的浮层、不占高度，所以直接把客户区调成视频比例即可；
 * 再用 `setAspectRatio` 让用户手动缩放时也保持这个比例。
 */
export function applyVideoAspect (app, win, { width, height }) {
    try {
      if (!win || win.isDestroyed() || !width || !height) {
        return
      }
      const ratio = width / height
      // 以窗口当前所在的那块屏幕为准（多显示器时别按主屏算）
      const area = screen.getDisplayMatching(win.getBounds()).workAreaSize
      const maxW = Math.max(480, Math.min(1400, Math.round(area.width * 0.82)))
      const maxH = Math.max(320, Math.min(900, Math.round(area.height * 0.82)))
      let w = maxW
      let h = Math.round(w / ratio)
      if (h > maxH) {
        h = maxH
        w = Math.round(h * ratio)
      }
      // **先把最小尺寸放开**（见 PLAYER_MIN_WIDTH 的说明）：带着 `minWidth/minHeight`
      // 时 `setContentSize` 会被夹住，竖屏这类"按比例算出来更窄"的视频就被撑宽、
      // 比例被破坏 —— 表现正是"黑边一直在"。
      try {
        win.setMinimumSize(1, 1)
      } catch (_) {}
      // **先声明比例、再改尺寸**：比例约束一旦生效，有的平台会把 setContentSize 夹回
      // 旧比例 —— 那样从一种比例切到另一种（16:9 → 4:3 / 21:9）时窗口永远对不上，
      // 表现就是"黑边一直在"。两个动作都按**新**比例走，顺序必须是这个。
      win.setAspectRatio(ratio)
      win.setContentSize(w, h)
      // 再把下限设回去，但**不超过当前尺寸**：用户手动拖动时仍有一个合理的地板
      //（不会缩到看不见控制栏），同时保证它这次不会反过来夹住已经调好的比例。
      try {
        win.setMinimumSize(Math.min(PLAYER_MIN_WIDTH, w), Math.min(PLAYER_MIN_HEIGHT, h))
      } catch (_) {}
      win.center()
    } catch (e) {
      logger.warn('[Lerxu] 按视频比例调整窗口失败:', e && e.message ? e.message : e)
    }
}

/**
 * 让播放器窗口露面（幂等，重复调用只会清掉兜底定时器）。
 *
 * 为什么需要"什么时候露面"这一档：窗口只要带着**与画面不一致的比例**出现就一定留黑边
 * （`<video>` 是 `object-fit: contain`）。而画面尺寸只有 mp4 / mkv 能从文件头直接读出来
 * （见 `readMediaMeta`），其余格式要等**首帧**报上来才知道 —— 那一路就得先把窗口藏着，
 * 等尺寸到了再露（放行点见 PLAYBACK.METADATA）。出错与超时兜底也会调它：
 * 宁可露一个比例还没对上的窗口，也不能"点了播放什么都没发生"。
 */
export function showPlayerWindow (app) {
    if (app._playerShowTimer) {
      clearTimeout(app._playerShowTimer)
      app._playerShowTimer = null
    }
    const win = app.windowManager.getWindow('player')
    if (!win || win.isDestroyed()) {
      return
    }
    try {
      win.show()
    } catch (_) {}
}

/** 把状态推给播放器窗口（播放器只显示，不做任何推导）。 */
export function pushPlaybackState (app, state) {
    const win = app.windowManager.getWindow('player')
    if (!win || win.isDestroyed()) {
      return
    }
    try {
      win.webContents.send(PLAYBACK.STATE, state)
    } catch (_) {}
}

/** 收掉当前播放会话（换文件 / 关窗口时）。 */
export function closePlaybackSession (app) {
    // "等画面尺寸"的兜底定时器要一起收掉：否则换文件后它还会醒来把窗口露出来
    // （那时该由新会话决定什么时候露）。见 showPlayerWindow。
    if (app._playerShowTimer) {
      clearTimeout(app._playerShowTimer)
      app._playerShowTimer = null
    }
    if (app._playbackSpeedTimer) {
      clearInterval(app._playbackSpeedTimer)
      app._playbackSpeedTimer = null
    }
    app.cancelStreamRetry()
    app.closePlaybackHint()
    app.stopAvailabilityPolling()
    if (app.playbackToken && app.mediaStream) {
      app.mediaStream.release(app.playbackToken)
    }
    // 引擎播放器要显式停掉：它持有子进程，光释放 token 不够（release 会调到
    // player.stop()，这里再清引用，避免下次换文件时误用旧实例）
    app.playbackEngine = null
    app.playbackToken = ''
    try {
      app.playbackSession?.close?.()
    } catch (_) {}
    app.playbackSession = null
}

/**
 * 每秒把下载引擎的**片位图**翻译成可用性图，原子写到一个临时文件里。
 *
 * 为什么每秒：媒体引擎在空洞上等的时候会反复读它；宿主一停，图就判过期，
 * 引擎退回老行为（照读）—— 所以刷新必须比"过期阈值"（引擎侧 10 秒）快得多。
 * 为什么由宿主做：位图只有管下载任务的一侧有，引擎只认"哪些字节可用"。
 *
 * @returns {string} 图文件路径（传给引擎 `--avail=`）；失败时也给路径（引擎会按"不知道"处理）
 */
export function startAvailabilityPolling (app, gid, { fileOffset = 0, total = 0 } = {}) {
    app.stopAvailabilityPolling()
    const dir = join(electronApp.getPath('userData'), 'playback-avail')
    try {
      mkdirSync(dir, { recursive: true })
    } catch (_) {}
    const path = join(dir, `${gid}-${randomBytes(4).toString('hex')}.json`)
    app._availPath = path
    const tick = async () => {
      try {
        const status = await app.engineClient?.call('task.tell', {
          gid,
          keys: ['bitfield', 'pieceLength']
        })
        const map = buildAvailability({
          bitfield: status && status.bitfield,
          pieceLength: status && Number(status.pieceLength),
          fileOffset,
          total
        })
        if (map) {
          writeAvailabilityFile(path, map)
        }
      } catch (_) {
        // 查询失败（引擎重启中、任务刚被删）不该刷屏：下一轮再试
      }
    }
    tick()
    app._availTimer = setInterval(tick, 1000)
    return path
}

/** 停掉可用性图刷新，并把图删掉（引擎下次按"不知道"处理）。 */
export function stopAvailabilityPolling (app) {
    if (app._availTimer) {
      clearInterval(app._availTimer)
      app._availTimer = null
    }
    if (app._availPath) {
      try { unlinkSync(app._availPath) } catch (_) {}
      app._availPath = ''
    }
}

/** 收掉"优先下载"提示（停止播放 / 关窗 / 换文件时）：选片退回 rarest-first。 */
export function closePlaybackHint (app) {
    try {
      app.playbackHint?.clear?.()
    } catch (_) {}
    app.playbackHint = null
}

/**
 * 媒体引擎"数据还没到"时的等待：**不判失败，等文件开头的数据到达**。
 *
 * 为什么需要：BT 文件（尤其刚下到中段的）开头常常还是空洞，媒体引擎读到的
 * 是零字节 → 立刻报"无法识别的容器"。这不是这次播放失败，而是数据还在路上，
 * 而**它恰恰是优先下载要解决的问题**：宿主已把播放头（文件开头）报给下载引擎，
 * 此刻正在抢那几片。
 *
 * 做法：每 `STREAM_POLL_MS` 看一眼本地文件开头有没有数据（空洞读出来是零），
 * 有就重开一次引擎流（重开后引擎自己会等后续数据 —— 它有 NeedMore 重试）。
 * 为什么不在数据没到时就去试：每次尝试都要起一个引擎进程 + 让播放器闪一下
 * "正在打开…"，而结果必然是同一个错误 —— 等数据到了再试才有意义。
 *
 * 两道闸：等 `STREAM_WAIT_MS` 还没等到数据、或重开次数到 `STREAM_MAX_ATTEMPTS`，
 * 就停下等待、把原因留在提示条上（**没有别的内核可退**：桌面播放器只有引擎）。
 * 播放头提示**不清** —— 用户稍后再点播放时，开头那几片还在抢。
 *
 * @returns {boolean} 是否接管了这次失败
 */
export function waitForStreamData (app) {
    const payload = app._playbackPayload
    if (!payload || !payload.path || app._streamRetryTimer) {
      return false
    }
    if (app._streamRetryAttempts >= STREAM_MAX_ATTEMPTS) {
      return false
    }
    const deadline = Date.now() + STREAM_WAIT_MS
    app.playbackSession?.setNotice?.('文件开头还没下到，正在优先下载…（就绪后会自动开始播放）')
    const attempt = () => {
      app._streamRetryTimer = null
      // 期间换了文件 / 关了窗口：这次等待作废
      if (app._playbackPayload !== payload || !app.playbackSession) {
        return
      }
      if (!hasFileHead(payload.path)) {
        if (Date.now() >= deadline) {
          // 等不到就是等不到（没有别的来源/下载已停）：如实把状态留在提示条上，
          // 等用户下次点播放再抢一次 —— 这里**不回退浏览器**（它读同一个文件，
          // 面对的还是同一片空洞，只会把原因掩盖成"无法直接播放"）。
          logger.warn('[Lerxu] 等不到文件开头的数据，停止自动重试（点击播放可再试）')
          app.playbackSession?.setNotice?.('文件开头还没下到（暂时没有可用的数据来源），稍后再点播放试试')
          return
        }
        app._streamRetryTimer = setTimeout(attempt, STREAM_POLL_MS)
        return
      }
      app._streamRetryAttempts += 1
      logger.info(`[Lerxu] 文件开头已有数据，重开引擎流（第 ${app._streamRetryAttempts}/${STREAM_MAX_ATTEMPTS} 次）`)
      app.openMediaPlayer(payload, { retry: true }).catch((e) => {
        logger.warn('[Lerxu] 重开引擎流失败:', e && e.message ? e.message : e)
      })
    }
    app._streamRetryTimer = setTimeout(attempt, STREAM_POLL_MS)
    return true
}

export function cancelStreamRetry (app) {
    if (app._streamRetryTimer) {
      clearTimeout(app._streamRetryTimer)
      app._streamRetryTimer = null
    }
}

/**
 * 边下边播时，每秒向主窗口要一次"这个任务的当前下载速度"。
 *
 * 为什么找主窗口要而不是自己去查引擎：主窗口本来就每秒同步任务列表，
 * 主进程再建一条查询通道等于把同一份数据维护两遍。将来若要独立，
 * 换成直接查 `EngineClient.client` 即可 —— 会话侧完全不用改。
 */
export function startPlaybackSpeedPolling (app, gid) {
    if (app._playbackSpeedTimer) {
      clearInterval(app._playbackSpeedTimer)
    }
    const ask = () => {
      const win = app.windowManager.getWindow('index')
      if (win && !win.isDestroyed()) {
        try {
          win.webContents.send('playback:query-speed', { gid })
        } catch (_) {}
      }
    }
    ask()
    app._playbackSpeedTimer = setInterval(ask, 1000)
}

export function handleProgressChange (app, progress) {
    if (app.updateManager && app.updateManager.isChecking) {
      return
    }
    if (!is.windows() && progress === 2) {
      progress = 0
    }
    app._lastDockProgress = progress
    const win = app.windowManager.getWindow('index')
    if (win && !win.isDestroyed()) {
      win.setProgressBar(progress)
    }
}

/// 重设 Dock 进度条：app.dock.setIcon 会重置 Dock 图块，
/// 叠加自绘速度图标后必须立即重设进度条，否则进度条随每次
/// 图标更新闪烁。
export function redrawDockProgress (app) {
    if (app._lastDockProgress === undefined) {
      return
    }
    const win = app.windowManager.getWindow('index')
    if (win && !win.isDestroyed()) {
      win.setProgressBar(app._lastDockProgress)
    }
}

export function bindProgressChange (app) {
    if (app.listeners('progress-change').length > 0) {
      return
    }

    app.on('progress-change', app.handleProgressChange)
}

export function unbindProgressChange (app) {
    if (app.listeners('progress-change').length === 0) {
      return
    }

    app.off('progress-change', app.handleProgressChange)
    const win = app.windowManager.getWindow('index')
    if (win && !win.isDestroyed()) {
      win.setProgressBar(-1)
    }
}
