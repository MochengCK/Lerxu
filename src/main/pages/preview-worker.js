'use strict'

/**
 * 进度条悬停缩略图 Worker（常驻单帧预览）。
 *
 * 主线程 → Worker：
 *   { type:'preview', id, spec:{ bin,args,env }, seek:秒 }
 *   { type:'warm', spec, seek:秒 }           （仅提前拉起/预热进程，不出图）
 *   { type:'cancel' }
 *   { type:'close' }
 * Worker → 主线程：
 *   { type:'thumb', id, width, height, ptsUs, data:ArrayBuffer }  （已缩小的 RGBA 缩略图）
 *   { type:'error', id, message }
 *
 * 为什么常驻：`zuvrust stream --seek` 每次重新拉起进程 + 打开容器 + 初始化解码器
 * 要 300~500ms，悬停切换位置会明显发慢。这里让一条带 `--control-stdin` 的预览流
 * 常驻：出帧后立刻 `pause`，下一次悬停只需通过控制通道 `seek` + `resume`，实测
 * 80~150ms 就能出关键帧；空闲 60 秒再自动收掉进程，避免白占内存。
 * NV12→缩略图 RGBA 直接在 Worker 里做（只回传 176px 级的小图，省掉 3MB NV12
 * 跨线程搬运以及主线程 WebGL 上传/编码），悬停时主线程只做一次 putImageData。
 *
 * 预览只取 seek 落点的关键帧（误差在半个 GOP 内），不追到目标时间——追几秒的
 * GOP 要解上百帧，交互等不起。用 PTS 窗口过滤控制通道切换时管道里残留的旧帧。
 */

const { spawn } = require('node:child_process')

const HEADER_BYTES = 28
const MAGIC = 0x4d455631 // "MEV1"
const KIND_VIDEO = 0
const FRAME_TIMEOUT_MS = 2500
const IDLE_MS = 60000
const ACCEPT_BACK_US = 20 * 1000 * 1000
const ACCEPT_AHEAD_US = 2 * 1000 * 1000
const THUMB_MAX_W = 176
const THUMB_MAX_H = 104

let proc = null
let idleTimer = 0

function post (msg, transfer) {
  try {
    if (transfer) self.postMessage(msg, transfer)
    else self.postMessage(msg)
  } catch (_) {}
}

function clearIdle () {
  if (idleTimer) {
    clearTimeout(idleTimer)
    idleTimer = 0
  }
}

function scheduleIdle () {
  clearIdle()
  idleTimer = setTimeout(() => {
    idleTimer = 0
    if (proc && proc.activeId === null) {
      stopProcess(false)
    }
  }, IDLE_MS)
}

function sendControl (p, obj) {
  try {
    p.child.stdin.write(JSON.stringify(obj) + '\n')
  } catch (_) {}
}

function clearFrameTimer (p) {
  if (p.frameTimer) {
    clearTimeout(p.frameTimer)
    p.frameTimer = 0
  }
}

function armFrameTimer (p) {
  clearFrameTimer(p)
  p.frameTimer = setTimeout(() => {
    p.frameTimer = 0
    if (proc !== p) return
    const id = p.activeId
    stopProcess(false)
    if (id !== null) {
      post({ type: 'error', id, message: '预览帧超时' })
    }
  }, FRAME_TIMEOUT_MS)
}

function stopProcess (notifyError, message) {
  const p = proc
  proc = null
  clearIdle()
  if (!p) return
  clearFrameTimer(p)
  if (notifyError && p.activeId !== null) {
    post({ type: 'error', id: p.activeId, message: message || '预览流已关闭' })
  }
  try { p.child.stdin.end() } catch (_) {}
  try { p.child.stdout.destroy() } catch (_) {}
  try { p.child.stderr.destroy() } catch (_) {}
  try { p.child.kill() } catch (_) {}
}

function peekHeader (p) {
  const out = new Uint8Array(HEADER_BYTES)
  let off = 0
  for (let i = 0; i < p.parts.length && off < HEADER_BYTES; i++) {
    const part = p.parts[i]
    const take = Math.min(part.length, HEADER_BYTES - off)
    out.set(part.subarray(0, take), off)
    off += take
  }
  return out
}

function dropHead (p, n) {
  let left = n
  while (left > 0) {
    const first = p.parts[0]
    if (first.length <= left) {
      p.parts.shift()
      p.partsLen -= first.length
      left -= first.length
    } else {
      p.parts[0] = first.subarray(left)
      p.partsLen -= left
      left = 0
    }
  }
}

function takeBytes (p, n) {
  const out = new Uint8Array(n)
  let off = 0
  while (off < n) {
    const part = p.parts[0]
    const take = Math.min(part.length, n - off)
    out.set(part.subarray(0, take), off)
    off += take
    if (take === part.length) p.parts.shift()
    else p.parts[0] = part.subarray(take)
  }
  p.partsLen -= n
  return out
}

/** NV12 → 小尺寸 RGBA（BT.601 video range）；4 点平均降低缩略图锯齿。 */
function makeThumb (nv12, sw, sh) {
  if (!(sw > 0) || !(sh > 0) || nv12.length < (sw * sh * 3) / 2) return null
  const scale = Math.min(THUMB_MAX_W / sw, THUMB_MAX_H / sh)
  const dw = Math.max(32, Math.round(sw * scale))
  const dh = Math.max(18, Math.round(sh * scale))
  const xs0 = new Int32Array(dw)
  const xs1 = new Int32Array(dw)
  for (let dx = 0; dx < dw; dx++) {
    const a = Math.min(sw - 1, Math.floor((dx * sw) / dw))
    xs0[dx] = a
    xs1[dx] = Math.min(sw - 1, Math.max(a, Math.ceil(((dx + 1) * sw) / dw) - 1))
  }
  const ys0 = new Int32Array(dh)
  const ys1 = new Int32Array(dh)
  for (let dy = 0; dy < dh; dy++) {
    const a = Math.min(sh - 1, Math.floor((dy * sh) / dh))
    ys0[dy] = a
    ys1[dy] = Math.min(sh - 1, Math.max(a, Math.ceil(((dy + 1) * sh) / dh) - 1))
  }
  const out = new Uint8ClampedArray(dw * dh * 4)
  const uvOff = sw * sh
  for (let dy = 0; dy < dh; dy++) {
    const y0 = ys0[dy]
    const y1 = ys1[dy]
    const cy0 = y0 >> 1
    const cy1 = y1 >> 1
    const row0 = y0 * sw
    const row1 = y1 * sw
    const uvRow0 = uvOff + cy0 * sw
    const uvRow1 = uvOff + cy1 * sw
    let di = dy * dw * 4
    for (let dx = 0; dx < dw; dx++) {
      const x0 = xs0[dx]
      const x1 = xs1[dx]
      const cx0 = (x0 >> 1) << 1
      const cx1 = (x1 >> 1) << 1
      const yAvg = (nv12[row0 + x0] + nv12[row0 + x1] + nv12[row1 + x0] + nv12[row1 + x1]) * 0.25
      const cb = (nv12[uvRow0 + cx0] + nv12[uvRow0 + cx1] + nv12[uvRow1 + cx0] + nv12[uvRow1 + cx1]) * 0.25 - 128
      const cr = (nv12[uvRow0 + cx0 + 1] + nv12[uvRow0 + cx1 + 1] + nv12[uvRow1 + cx0 + 1] + nv12[uvRow1 + cx1 + 1]) * 0.25 - 128
      const yf = 1.164 * (yAvg - 16)
      out[di] = yf + 1.596 * cr
      out[di + 1] = yf - 0.813 * cr - 0.391 * cb
      out[di + 2] = yf + 2.018 * cb
      out[di + 3] = 255
      di += 4
    }
  }
  return { width: dw, height: dh, data: out }
}

function feed (p, chunk) {
  if (chunk && chunk.length) {
    p.parts.push(chunk)
    p.partsLen += chunk.length
  }
  while (p.partsLen >= HEADER_BYTES) {
    const head = peekHeader(p)
    const hv = new DataView(head.buffer, head.byteOffset, HEADER_BYTES)
    if (hv.getUint32(0, false) !== MAGIC) {
      const id = p.activeId
      stopProcess(false)
      if (id !== null) post({ type: 'error', id, message: '预览输出流错位（不是帧/音频包流）' })
      return
    }
    const kind = hv.getUint32(4, true)
    const a = hv.getUint32(8, true)
    const b = hv.getUint32(12, true)
    const ptsUs = Number(hv.getBigInt64(16, true))
    const len = hv.getUint32(24, true)
    if (p.partsLen < HEADER_BYTES + len) break

    const accept = kind === KIND_VIDEO && p.activeId !== null &&
      ptsUs >= p.acceptMinUs && ptsUs <= p.acceptMaxUs
    if (!accept) {
      dropHead(p, HEADER_BYTES + len)
      continue
    }

    dropHead(p, HEADER_BYTES)
    const payload = takeBytes(p, len)
    const thumb = makeThumb(payload, a, b)
    if (!thumb) {
      const id = p.activeId
      p.activeId = null
      clearFrameTimer(p)
      post({ type: 'error', id, message: '预览帧尺寸无效' })
      return
    }
    const id = p.activeId
    p.activeId = null
    clearFrameTimer(p)
    post({
      type: 'thumb',
      id,
      width: thumb.width,
      height: thumb.height,
      ptsUs,
      data: thumb.data.buffer
    }, [thumb.data.buffer])
    // 出一帧就暂停：既停止解码耗 CPU，也防止后面没用的帧继续写满 stdout
    sendControl(p, { cmd: 'pause' })
    p.paused = true
    p.readyAt = Date.now() + 50
    scheduleIdle()
  }
}

function onData (p, chunk) {
  if (!p.metaDone) {
    p.metaBuf = Buffer.concat([p.metaBuf, chunk])
    const nl = p.metaBuf.indexOf(0x0a)
    if (nl < 0) {
      if (p.metaBuf.length > (1 << 20)) {
        const id = p.activeId
        stopProcess(false)
        if (id !== null) post({ type: 'error', id, message: '预览流元信息过长' })
      }
      return
    }
    const line = p.metaBuf.subarray(0, nl).toString('utf8').trim()
    const rest = p.metaBuf.subarray(nl + 1)
    p.metaBuf = Buffer.alloc(0)
    let msg
    try {
      msg = JSON.parse(line)
    } catch (e) {
      const id = p.activeId
      stopProcess(false)
      if (id !== null) post({ type: 'error', id, message: `预览流元信息解析失败: ${e && e.message ? e.message : e}` })
      return
    }
    if (!msg || msg.ok === false || msg.type !== 'stream-meta' || !msg.data) {
      const err = msg && msg.error
      const id = p.activeId
      stopProcess(false)
      if (id !== null) post({ type: 'error', id, message: err && err.message ? err.message : '引擎未返回预览流元信息' })
      return
    }
    p.metaDone = true
    if (rest.length) feed(p, Buffer.from(rest))
    return
  }
  feed(p, chunk)
}

function onStderr (p, chunk) {
  let text = p.stderrText + chunk.toString('utf8')
  let idx
  while ((idx = text.indexOf('\n')) >= 0) {
    const line = text.slice(0, idx).trim()
    text = text.slice(idx + 1)
    if (!line || line[0] !== '{') continue
    try {
      const msg = JSON.parse(line)
      if (msg && msg.ok === false) {
        const err = msg.error
        const reason = err && typeof err === 'object'
          ? (err.message || err.kind || '引擎错误')
          : (typeof err === 'string' && err ? err : '引擎错误')
        p.engineError = `${reason}`
        const id = p.activeId
        stopProcess(false)
        if (id !== null) post({ type: 'error', id, message: p.engineError })
        return
      }
    } catch (_) {}
  }
  p.stderrText = text.length > 8192 ? text.slice(-8192) : text
}

function startProcess (req) {
  clearIdle()
  const spec = req.spec
  if (!spec || !spec.bin) {
    post({ type: 'error', id: req.id, message: '没有可用的媒体引擎路径' })
    return
  }
  const args = Array.isArray(spec.args) ? spec.args.slice() : []
  const seekSec = Math.max(0, Number(req.seek) || 0)
  if (seekSec > 0) {
    const jsonAt = args.indexOf('--json')
    if (jsonAt >= 0) args.splice(jsonAt, 0, `--seek=${seekSec}`)
    else args.push(`--seek=${seekSec}`)
  }
  let child
  try {
    child = spawn(spec.bin, args, {
      env: Object.assign({}, process.env, spec.env || {}),
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe']
    })
  } catch (e) {
    post({ type: 'error', id: req.id, message: `无法启动预览引擎：${e && e.message ? e.message : e}` })
    return
  }
  const p = {
    child,
    metaDone: false,
    metaBuf: Buffer.alloc(0),
    stderrText: '',
    engineError: '',
    parts: [],
    partsLen: 0,
    activeId: req.id,
    acceptMinUs: Math.max(0, req.seekUs - ACCEPT_BACK_US),
    acceptMaxUs: req.seekUs + ACCEPT_AHEAD_US,
    frameTimer: 0,
    paused: false,
    readyAt: 0
  }
  proc = p
  armFrameTimer(p)
  child.on('error', (err) => {
    if (proc !== p) return
    const id = p.activeId
    stopProcess(false)
    if (id !== null) post({ type: 'error', id, message: `无法启动预览引擎：${err && err.message ? err.message : err}` })
  })
  child.on('close', () => {
    if (proc !== p) return
    const id = p.activeId
    const reason = p.engineError || '预览进程提前退出'
    stopProcess(false)
    if (id !== null) post({ type: 'error', id, message: reason })
  })
  child.on('exit', () => {
    if (proc !== p) return
    const id = p.activeId
    const reason = p.engineError || '预览进程提前退出'
    stopProcess(false)
    if (id !== null) post({ type: 'error', id, message: reason })
  })
  child.stdout.on('data', (chunk) => {
    if (proc === p) onData(p, chunk)
  })
  child.stderr.on('data', (chunk) => {
    if (proc === p) onStderr(p, chunk)
  })
  child.stdin.on('error', () => {})
}

function requestPreview (msg) {
  const req = {
    id: msg.id,
    spec: msg.spec,
    seek: Math.max(0, Number(msg.seek) || 0)
  }
  req.seekUs = Math.max(0, Math.round(req.seek * 1e6))
  if (!proc) {
    startProcess(req)
    return
  }
  const p = proc
  if (!p.metaDone) {
    // 进程还在启动阶段：不重新拉起，直接通过控制通道改目标（stdin 会缓冲指令）
    p.activeId = req.id
    p.acceptMinUs = Math.max(0, req.seekUs - ACCEPT_BACK_US)
    p.acceptMaxUs = req.seekUs + ACCEPT_AHEAD_US
    armFrameTimer(p)
    sendControl(p, { cmd: 'seek', us: req.seekUs })
    sendControl(p, { cmd: 'resume' })
    return
  }
  clearIdle()
  p.activeId = req.id
  p.acceptMinUs = Math.max(0, req.seekUs - ACCEPT_BACK_US)
  p.acceptMaxUs = req.seekUs + ACCEPT_AHEAD_US
  armFrameTimer(p)
  sendControl(p, { cmd: 'seek', us: req.seekUs })
  if (p.paused) {
    sendControl(p, { cmd: 'resume' })
    p.paused = false
  }
}

function requestWarm (msg) {
  if (proc) return
  const seek = Math.max(0, Number(msg.seek) || 0)
  startProcess({
    id: -1, // 预热请求的 id，主线程不认领，只用来让进程进入“已出帧并暂停”状态
    spec: msg.spec,
    seek,
    seekUs: Math.max(0, Math.round(seek * 1e6))
  })
}

function cancelPreview () {
  if (!proc) return
  const p = proc
  p.activeId = null
  clearFrameTimer(p)
  clearIdle()
  if (!p.paused) {
    sendControl(p, { cmd: 'pause' })
    p.paused = true
  }
  scheduleIdle()
}

self.onmessage = (ev) => {
  const m = ev && ev.data ? ev.data : {}
  if (m.type === 'preview') {
    requestPreview(m)
  } else if (m.type === 'warm') {
    requestWarm(m)
  } else if (m.type === 'cancel') {
    cancelPreview()
  } else if (m.type === 'close') {
    stopProcess(false)
    try { self.close() } catch (_) {}
  }
}
