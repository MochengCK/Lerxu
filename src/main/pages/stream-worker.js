/**
 * 播放器渲染页里的直连帧流 Worker。
 *
 * 为什么要有这一层：1080p AV1 一帧 NV12 约 3.1 MB，30fps 就是 90 MB/s。
 * 之前这条流的路径是 引擎 stdout → 主进程 HTTP → Chromium NetworkService →
 * 渲染页 fetch/ReadableStream 解析 → WebGL，主进程 + NetworkService 光搬运
 * 就吃掉大半个核。这里利用播放器窗口已有的 Node 能力，直接在 Worker 线程里
 * 拉起 `zuvrust stream`，读 stdout、切 MEV1 包，把整帧 ArrayBuffer 零拷贝
 * 转交给页面主线程；主线程只负责 WebGL 上传/发声。画完的 ArrayBuffer 再
 * transfer 回来复用，稳态不产生 90 MB/s 的分配与 GC。
 *
 * 协议（与 player.js 约定）：
 *   主线程 → Worker：
 *     { type:'open', id, spec:{ bin,args,env }, seek?:秒 }
 *     { type:'stop' }
 *     { type:'ack', id, count, recycle?:ArrayBuffer }   // 归还帧缓冲 + 确认消费
 *   Worker → 主线程：
 *     { type:'meta', id, meta }
 *     { type:'packet', id, kind, a, b, ptsUs, data:ArrayBuffer }
 *     { type:'playhead', data }
 *     { type:'end', id }
 *     { type:'error', id, message }
 */
'use strict'

const { spawn } = require('node:child_process')

const HEADER_BYTES = 28
const MAGIC = 0x4d455631 // "MEV1"（大端 u32）
const KIND_VIDEO = 0

/** 主线程还没画完的帧上限：约 48×3.1MB≈150MB（1.6 秒 30fps 缓冲），超过就暂停引擎 stdout 背压。 */
const MAX_OUTSTANDING_VIDEO = 48
const MAX_POOL_PER_SIZE = 24

/** @type {Map<number, ArrayBuffer[]>} */
const bufferPool = new Map()

function takeBuffer (len) {
  const list = bufferPool.get(len)
  if (list && list.length) {
    return list.pop()
  }
  return new ArrayBuffer(len)
}

function recycleBuffer (ab) {
  if (!ab || typeof ab.byteLength !== 'number') return
  const len = ab.byteLength
  if (len <= 0 || len > 16 * 1024 * 1024) return
  let list = bufferPool.get(len)
  if (!list) {
    list = []
    bufferPool.set(len, list)
  }
  if (list.length < MAX_POOL_PER_SIZE) {
    list.push(ab)
  }
}

let current = null

function post (msg, transfer) {
  try {
    if (transfer && transfer.length) {
      postMessage(msg, transfer)
    } else {
      postMessage(msg)
    }
  } catch (_) {}
}

function peekHeader (st) {
  const out = Buffer.allocUnsafe(HEADER_BYTES)
  let off = 0
  for (let i = 0; i < st.parts.length && off < HEADER_BYTES; i++) {
    const part = st.parts[i]
    const take = Math.min(part.length, HEADER_BYTES - off)
    out.set(part.subarray(0, take), off)
    off += take
  }
  return out
}

function dropHead (st, n) {
  let left = n
  while (left > 0 && st.parts.length) {
    const first = st.parts[0]
    if (first.length <= left) {
      st.parts.shift()
      st.partsLen -= first.length
      left -= first.length
    } else {
      st.parts[0] = first.subarray(left)
      st.partsLen -= left
      left = 0
    }
  }
}

function takePayload (st, len) {
  const ab = takeBuffer(len)
  const out = new Uint8Array(ab)
  let off = 0
  while (off < len) {
    const part = st.parts[0]
    const take = Math.min(part.length, len - off)
    out.set(part.subarray(0, take), off)
    off += take
    if (take === part.length) {
      st.parts.shift()
    } else {
      st.parts[0] = part.subarray(take)
    }
  }
  st.partsLen -= len
  return ab
}

function pauseStdout (st) {
  if (st.paused || !st.child || !st.child.stdout) return
  st.paused = true
  try { st.child.stdout.pause() } catch (_) {}
}

function resumeStdout (st) {
  if (!st.paused || !st.child || !st.child.stdout) return
  st.paused = false
  try { st.child.stdout.resume() } catch (_) {}
}

function feed (st, buf) {
  if (!buf || !buf.length || current !== st) return
  st.parts.push(buf)
  st.partsLen += buf.length
  while (st.partsLen >= HEADER_BYTES) {
    const head = peekHeader(st)
    const hv = new DataView(head.buffer, head.byteOffset, HEADER_BYTES)
    if (hv.getUint32(0, false) !== MAGIC) {
      fail(st, '引擎的输出流错位了（不是帧/音频包流）')
      return
    }
    const kind = hv.getUint32(4, true)
    const a = hv.getUint32(8, true)
    const b = hv.getUint32(12, true)
    const ptsUs = Number(hv.getBigInt64(16, true))
    const len = hv.getUint32(24, true)
    if (st.partsLen < HEADER_BYTES + len) {
      break
    }
    dropHead(st, HEADER_BYTES)
    const ab = takePayload(st, len)
    if (kind === KIND_VIDEO) {
      st.outstanding += 1
    }
    post({ type: 'packet', id: st.id, kind, a, b, ptsUs, data: ab }, [ab])
    if (st.outstanding >= MAX_OUTSTANDING_VIDEO) {
      pauseStdout(st)
    }
  }
}

function onStderr (st, chunk) {
  let text = st.stderrText + chunk.toString('utf8')
  let idx
  while ((idx = text.indexOf('\n')) >= 0) {
    const line = text.slice(0, idx).trim()
    text = text.slice(idx + 1)
    if (!line || line[0] !== '{') continue
    try {
      const msg = JSON.parse(line)
      if (msg && msg.type === 'playhead' && msg.data) {
        post({ type: 'playhead', data: msg.data })
        continue
      }
      // 引擎的致命错误（stdout 随之关闭）走 stderr 的 NDJSON：
      // {"ok":false,"error":{"kind":"unsupported","message":"..."}}
      // 必须把它记下来/立刻上报，否则 stdout 关闭时只会得到一句
      // 「引擎没有返回流元信息」，真正的失败原因被吞掉，播放器也无法及时降级。
      if (msg && msg.ok === false) {
        const err = msg.error
        const text = err && typeof err === 'object'
          ? (err.message || err.kind || '引擎错误')
          : (typeof err === 'string' && err ? err : '引擎错误')
        st.engineError = `${text}`
        fail(st, st.engineError)
        return
      }
    } catch (_) {}
  }
  st.stderrText = text.length > 8192 ? text.slice(-8192) : text
}

function onChunk (st, chunk) {
  if (current !== st) return
  if (!st.metaDone) {
    st.metaBuf = Buffer.concat([st.metaBuf, chunk])
    const nl = st.metaBuf.indexOf(0x0a)
    if (nl < 0) {
      if (st.metaBuf.length > (1 << 20)) {
        fail(st, 'stream-meta 行过长')
      }
      return
    }
    const line = st.metaBuf.subarray(0, nl).toString('utf8').trim()
    const rest = st.metaBuf.subarray(nl + 1)
    st.metaBuf = Buffer.alloc(0)
    let msg
    try {
      msg = JSON.parse(line)
    } catch (e) {
      fail(st, `stream-meta 解析失败: ${e && e.message ? e.message : e}`)
      return
    }
    if (!msg || msg.ok === false || msg.type !== 'stream-meta' || !msg.data) {
      const err = msg && msg.error
      fail(st, err && err.message ? err.message : '引擎未返回 stream-meta')
      return
    }
    st.metaDone = true
    post({ type: 'meta', id: st.id, meta: msg.data })
    if (rest.length) {
      feed(st, rest)
    }
    return
  }
  feed(st, chunk)
}

function finish (st) {
  if (current !== st || st.finished) return
  st.finished = true
  if (st.failed) return
  post({ type: 'end', id: st.id })
}

function fail (st, message) {
  if (current !== st || st.finished) return
  st.finished = true
  st.failed = true
  post({ type: 'error', id: st.id, message: `${message || '帧流中断'}` })
}

function stopCurrent () {
  const st = current
  current = null
  if (!st) return
  st.finished = true
  try { st.child.stdin.end() } catch (_) {}
  try { st.child.stdout.destroy() } catch (_) {}
  try { st.child.stderr.destroy() } catch (_) {}
  try { st.child.kill() } catch (_) {}
}

function startStream (msg) {
  stopCurrent()
  const spec = msg && msg.spec ? msg.spec : {}
  if (!spec.bin) {
    post({ type: 'error', id: msg && msg.id, message: '没有可用的媒体引擎路径' })
    return
  }
  const id = msg.id
  const args = Array.isArray(spec.args) ? spec.args.slice() : []
  const seek = Number(msg.seek) || 0
  if (seek > 0) {
    const jsonAt = args.indexOf('--json')
    if (jsonAt >= 0) args.splice(jsonAt, 0, `--seek=${seek}`)
    else args.push(`--seek=${seek}`)
  }
  const env = Object.assign({}, process.env, spec.env || {})
  let child
  try {
    child = spawn(spec.bin, args, {
      env,
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe']
    })
  } catch (e) {
    post({ type: 'error', id, message: `无法启动媒体引擎：${e && e.message ? e.message : e}` })
    return
  }
  const st = {
    id,
    child,
    metaDone: false,
    metaBuf: Buffer.alloc(0),
    stderrText: '',
    engineError: '',
    parts: [],
    partsLen: 0,
    outstanding: 0,
    paused: false,
    finished: false,
    failed: false
  }
  current = st
  child.stdin.on('error', () => {})
  child.stdout.on('data', (chunk) => onChunk(st, chunk))
  child.stdout.on('error', (e) => {
    if (current === st && !st.finished) fail(st, e && e.message ? e.message : '引擎 stdout 错误')
  })
  child.stdout.on('end', () => {
    if (current !== st) return
    if (!st.metaDone) {
      fail(st, st.engineError || '引擎没有返回流元信息')
      return
    }
    finish(st)
  })
  child.stderr.on('data', (chunk) => onStderr(st, chunk))
  child.stderr.on('error', () => {})
  child.on('error', (e) => {
    if (current === st) fail(st, `无法启动媒体引擎：${e && e.message ? e.message : e}`)
  })
  child.on('exit', (code, signal) => {
    if (current !== st) return
    if (!st.metaDone) {
      const tail = (st.engineError || st.stderrText).trim()
      fail(st, `引擎退出（${code == null ? '?' : code}${signal ? ` ${signal}` : ''}）${tail ? `：${tail.slice(-300)}` : ''}`)
    } else {
      finish(st)
    }
  })
}

self.onmessage = (ev) => {
  const msg = ev && ev.data ? ev.data : {}
  if (msg.type === 'open') {
    startStream(msg)
    return
  }
  if (msg.type === 'stop') {
    stopCurrent()
    return
  }
  if (msg.type === 'ack') {
    if (msg.recycle) {
      recycleBuffer(msg.recycle)
    }
    const st = current
    if (st && msg.id === st.id) {
      const count = Math.max(0, Number(msg.count) || 0)
      if (count > 0) {
        st.outstanding = Math.max(0, st.outstanding - count)
      }
      if (st.paused && st.outstanding < MAX_OUTSTANDING_VIDEO) {
        resumeStdout(st)
      }
    }
  }
}