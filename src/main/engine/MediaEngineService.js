/**
 * 主进程的媒体引擎单例。
 *
 * 整个应用只维护一个 `zuvrust serve --stdio`：
 *   · 渲染进程的 probe / mux / remux 经 IPC 调这里；
 *   · 主进程播放经 `openStream()` 直接调这里；
 *   · 引擎路径变化（用户数据目录热替换）时自动换进程；
 *   · 应用退出时统一 close。
 */

import { spawn } from 'node:child_process'
import EngineApi, { EngineApiError } from './EngineApi'
import { resolveMediaEnginePath } from '../utils'

/**
 * 直连子进程的帧流：不再让 `zuvrust serve --stdio` 用 JSON-RPC 二进制帧把
 * 3 MB/帧的 NV12 搬进主进程 JS 再写 HTTP（那条路 1080p 下光主进程搬运就能
 * 吃掉一个多核），而是把 `zuvrust stream` 的 stdout 直接 pipe 给 HTTP 响应。
 * stdout 第一行是 stream-meta JSON，之后全是 MEV1 包流。
 */
class DirectEngineStream {
  constructor (child, { onPlayhead = null, signal = null, logger = console } = {}) {
    this.child = child
    this._onPlayhead = onPlayhead
    this._logger = logger
    this._metaBuf = Buffer.alloc(0)
    this._stderrText = ''
    this._metaSettled = false
    this._closed = false
    this._error = null
    this._piped = false
    this._cleanupSignal = null
    let resolveReady, rejectReady
    this.ready = new Promise((resolve, reject) => {
      resolveReady = resolve
      rejectReady = reject
    })
    this._resolveReady = (meta) => {
      if (this._metaSettled) return
      this._metaSettled = true
      resolveReady(meta)
    }
    this._rejectReady = (error) => {
      if (this._metaSettled) return
      this._metaSettled = true
      rejectReady(error)
    }

    const stdout = child.stdout
    const onMetaData = (chunk) => {
      this._metaBuf = Buffer.concat([this._metaBuf, chunk])
      const nl = this._metaBuf.indexOf(0x0a)
      if (nl < 0) {
        if (this._metaBuf.length > (1 << 20)) {
          this._fail(new EngineApiError('stream-meta 行过长'))
        }
        return
      }
      const line = this._metaBuf.subarray(0, nl).toString('utf8').trim()
      const rest = this._metaBuf.subarray(nl + 1)
      this._metaBuf = Buffer.alloc(0)
      let msg
      try {
        msg = JSON.parse(line)
      } catch (e) {
        this._fail(new EngineApiError(`stream-meta 解析失败: ${e.message}`))
        return
      }
      if (!msg || msg.ok === false || msg.type !== 'stream-meta' || !msg.data) {
        const err = msg && msg.error
        this._fail(new EngineApiError(err && err.message ? err.message : '引擎未返回 stream-meta', {
          code: err && Number.isInteger(err.code) ? err.code : 0,
          data: err && err.data ? err.data : null
        }))
        return
      }
      stdout.removeListener('data', onMetaData)
      stdout.pause()
      if (rest.length) stdout.unshift(rest)
      this._resolveReady(msg.data)
    }
    stdout.on('data', onMetaData)
    child.stderr.on('data', (chunk) => this._onStderr(chunk))
    child.on('error', (error) => {
      this._closed = true
      const err = new EngineApiError(`engine process: ${error.message}`)
      this._error = err
      this._fail(err)
    })
    child.on('exit', (code, signal) => {
      this._closed = true
      if (!this._metaSettled) {
        const suffix = this._stderrTail() ? `: ${this._stderrTail()}` : ''
        this._fail(new EngineApiError(`engine exited${code == null ? '' : ` with code ${code}`}${signal ? ` (${signal})` : ''}${suffix}`, {
          code: 1005,
          data: { kind: 'internal', retryable: false, exitCode: code }
        }))
      }
      this._detachSignal()
    })
    child.stdin.on('error', () => {})
    if (signal) {
      if (signal.aborted) {
        this.cancel()
        this._rejectReady(abortError())
        return
      }
      const onAbort = () => {
        this.cancel()
        this._rejectReady(abortError())
      }
      signal.addEventListener('abort', onAbort, { once: true })
      this._cleanupSignal = () => signal.removeEventListener('abort', onAbort)
    }
  }

  _stderrTail () {
    const s = this._stderrText.trim()
    return s.length > 400 ? s.slice(-400) : s
  }

  _onStderr (chunk) {
    let text = this._stderrText + chunk.toString('utf8')
    if (!this._metaSettled) {
      // 元信息到之前留一小段 stderr 供报错；到之后才按 NDJSON 解析 playhead
      this._stderrText = text.length > 2048 ? text.slice(-2048) : text
      return
    }
    let idx
    while ((idx = text.indexOf('\n')) >= 0) {
      const line = text.slice(0, idx).trim()
      text = text.slice(idx + 1)
      if (!line || line[0] !== '{') continue
      try {
        const msg = JSON.parse(line)
        if (msg && msg.type === 'playhead' && msg.data) {
          try { this._onPlayhead?.(msg.data) } catch (_) {}
        } else if (msg && msg.ok === false && msg.error) {
          this._logger.warn?.(`[Lerxu] 播放流：${msg.error.message || '引擎错误'}`)
        }
      } catch (_) {}
    }
    this._stderrText = text.length > 8192 ? text.slice(-8192) : text
  }

  _fail (error) {
    this._error = error
    this._rejectReady(error)
  }

  _detachSignal () {
    if (this._cleanupSignal) {
      this._cleanupSignal()
      this._cleanupSignal = null
    }
  }

  /** 把流接到 HTTP 响应（调用前 EnginePlayer 已经写好响应头）。 */
  pipe (res) {
    if (this._piped || this._closed) {
      if (this._closed && !this._piped) {
        try { res.end() } catch (_) {}
      }
      return
    }
    this._piped = true
    const stdout = this.child.stdout
    const onErr = () => {
      try { res.destroy() } catch (_) {}
    }
    stdout.once('error', onErr)
    this.child.once('error', onErr)
    // pipe 自己处理背压并在 stdout 结束时 end(res)
    stdout.pipe(res)
  }

  cancel () {
    if (this._closed) return Promise.resolve({ cancelled: true })
    this._closed = true
    this._detachSignal()
    try { this.child.stdin.end() } catch (_) {}
    try { this.child.kill() } catch (_) {}
    try { this.child.stdout.destroy() } catch (_) {}
    return Promise.resolve({ cancelled: true })
  }

  stop () {
    return this.cancel()
  }
}

function abortError () {
  const err = new Error('The operation was aborted')
  err.name = 'AbortError'
  return err
}

class MediaEngineService {
  constructor () {
    this.client = null
    this.enginePath = ''
    this._starting = null
    this._directStreams = new Set()
  }

  /** 确保引擎已启动；返回 EngineApi。 */
  async ensure () {
    if (this._starting) return this._starting
    const path = resolveMediaEnginePath()
    if (!path) {
      throw new EngineApiError('没有找到媒体引擎（zuvrust）', {
        code: 1002,
        data: { kind: 'engine-missing', retryable: false, exitCode: 2 }
      })
    }
    if (this.client && !this.client.closed && this.enginePath === path) {
      return this.client
    }
    this._starting = this._start(path)
    try {
      return await this._starting
    } finally {
      this._starting = null
    }
  }

  async _start (path) {
    await this.closeClient()
    const client = await EngineApi.start({ bin: path, env: { ...process.env } })
    this.client = client
    this.enginePath = path
    client.on('close', () => {
      if (this.client === client) {
        this.client = null
      }
    })
    return client
  }

  async version () {
    const client = await this.ensure()
    return client.version()
  }

  async status () {
    try {
      const client = await this.ensure()
      return {
        ok: true,
        result: {
          path: this.enginePath,
          engine: client.engine
        }
      }
    } catch (error) {
      return { ok: false, error: serializeEngineError(error) }
    }
  }

  async probe (input, options = {}) {
    const client = await this.ensure()
    return client.probe(input, options)
  }

  async mux (output, inputs, options = {}) {
    const client = await this.ensure()
    return client.mux(output, inputs, options)
  }

  async remux (output, input, options = {}) {
    const client = await this.ensure()
    return client.remux(output, input, options)
  }

  async download (input, options = {}) {
    const client = await this.ensure()
    return client.download(input, options)
  }

  async decode (input, options = {}) {
    const client = await this.ensure()
    return client.decode(input, options)
  }

  /** 打开一条原始流（EngineStream）；调用方自己消费字节/进度。 */
  async openStream (input, options = {}) {
    const client = await this.ensure()
    return client.stream(input, options)
  }

  /**
   * 生成直连帧流的启动参数（供主进程 `openDirectStream` 与播放器 Worker 共用）。
   * env 只带需要覆盖的变量，Worker 侧会与自身 `process.env` 合并。
   */
  directStreamSpec (input, options = {}) {
    const bin = this.enginePath || resolveMediaEnginePath()
    if (!bin) {
      throw new EngineApiError('没有找到媒体引擎（zuvrust）', {
        code: 1002,
        data: { kind: 'engine-missing', retryable: false, exitCode: 2 }
      })
    }
    const args = ['stream', input]
    const mode = options.mode || 'frames'
    if (mode === 'frames') {
      args.push('--video=frames', '--control-stdin')
      if (options.audioPcm) args.push('--audio=pcm')
    }
    if (Number(options.seek) > 0) args.push(`--seek=${Number(options.seek)}`)
    const fragmentMs = Math.max(0, Math.trunc(Number(options.fragmentMs) || 0))
    if (fragmentMs > 0) args.push(`--fragment-ms=${fragmentMs}`)
    const size = Math.trunc(Number(options.size) || 0)
    if (size > 0) args.push(`--size=${size}`)
    if (Number(options.maxHeight) > 0) args.push(`--max-height=${Math.trunc(Number(options.maxHeight))}`)
    if (Number(options.maxBandwidth) > 0) args.push(`--max-bandwidth=${Math.trunc(Number(options.maxBandwidth))}`)
    if (Number(options.waitTimeoutMs) > 0) args.push(`--wait-timeout=${Math.trunc(Number(options.waitTimeoutMs))}`)
    if (options.avail) args.push(`--avail=${options.avail}`)
    if (options.grow === false) args.push('--no-grow')
    args.push('--json')

    const env = {}
    // 帧流由播放器按音频时钟消费（前端已有队列 + 背压）：引擎再按 PTS
    // 实时 pacing 会把它切成 30fps 的小段，且最后 1.5ms 自旋等点，反而和
    // AV1 解码/滤波线程抢 CPU。放开 pacing 让解码尽量把前端缓冲填满。
    if (mode === 'frames') env.ME_NO_PACE = '1'
    if (options.decodeMode === 'hardware') env.ME_DECODE = 'hardware'
    else if (options.decodeMode === 'software') env.ME_DECODE = 'software'
    const threads = Math.trunc(Number(options.threads) || 0)
    if (threads > 0) env.ME_THREADS = String(Math.min(256, threads))
    return { bin, args, env }
  }

  /**
   * 直连帧流：直接起 `zuvrust stream`，把 stdout 的 MEV1 字节流接到响应上。
   * 仅播放路径使用（不经过 serve 的 JSON-RPC 二进制帧和逐块 JS 转发）。
   */
  async openDirectStream (input, options = {}) {
    await this.ensure()
    if (!this.enginePath) {
      throw new EngineApiError('没有找到媒体引擎（zuvrust）', {
        code: 1002,
        data: { kind: 'engine-missing', retryable: false, exitCode: 2 }
      })
    }
    const spec = this.directStreamSpec(input, options)
    const { bin, args } = spec
    const env = { ...process.env, ...spec.env }

    const child = spawn(bin, args, { env, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] })
    const handle = new DirectEngineStream(child, {
      onPlayhead: options.onPlayhead || null,
      signal: options.signal || null,
      logger: console
    })
    this._directStreams.add(handle)
    const cleanup = () => {
      this._directStreams.delete(handle)
      child.removeListener('exit', cleanup)
      child.removeListener('error', cleanup)
    }
    child.once('exit', cleanup)
    child.once('error', cleanup)
    return handle
  }

  async closeClient () {
    const client = this.client
    this.client = null
    this.enginePath = ''
    for (const handle of Array.from(this._directStreams)) {
      try { handle.cancel() } catch (_) {}
    }
    this._directStreams.clear()
    if (client) {
      try { await client.close() } catch (_) {}
    }
  }

  async close () {
    if (this._starting) {
      try { await this._starting } catch (_) {}
    }
    await this.closeClient()
  }
}

export function serializeEngineError (error) {
  if (error && error.name === 'AbortError') {
    return {
      message: 'cancelled',
      kind: 'cancelled',
      retryable: false,
      code: 1006,
      exitCode: 6
    }
  }
  if (error instanceof EngineApiError) {
    return {
      message: error.message,
      kind: error.kind || 'internal',
      retryable: !!error.retryable,
      code: error.code || 1005,
      exitCode: error.exitCode
    }
  }
  return {
    message: error && error.message ? error.message : `${error}`,
    kind: 'internal',
    retryable: false,
    code: 1005,
    exitCode: null
  }
}

export const mediaEngineService = new MediaEngineService()
export { EngineApi }
