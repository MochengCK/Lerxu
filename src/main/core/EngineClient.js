'use strict'

import { XferRust } from '@shared/xferrust'

import logger from './LogManager'
import {
  compactUndefined,
  formatOptionsForEngine,
  normalizeBtEncryptionOptions
} from '@shared/utils'
import { deduplicateTrackerString } from '@shared/utils/tracker'
import {
  ENGINE_RPC_HOST,
  ENGINE_RPC_PORT,
  EMPTY_STRING,
} from '@shared/constants'

// 引擎调用失败日志节流：每个方法每 10s 最多记一条（同一方法高频超时时只留一条 + 计数）
const CALL_FAIL_LOG_MS = 10_000
const CALL_FAIL_LOG_AT = new Map()
const CALL_FAIL_SKIPPED = new Map()

const defaults = {
  host: ENGINE_RPC_HOST,
  port: ENGINE_RPC_PORT,
  secret: EMPTY_STRING
}

// 需要从引擎实时推送给渲染进程的通知事件
const ENGINE_EVENTS = [
  'onDownloadStart',
  'onDownloadPause',
  'onDownloadStop',
  'onDownloadComplete',
  'onDownloadError',
  'onBtDownloadComplete'
]

export default class EngineClient {
  static instance = null
  static client = null

  constructor (options = {}) {
    this.options = {
      ...defaults,
      ...options
    }

    this._eventForwarder = null
    this._reconnectTimer = null
    this._reconnectAttempts = 0
    this._intentionalClose = false
    this._ready = Promise.resolve()

    this.init()
  }

  init () {
    this._ready = this.connect()
  }

  /**
   * 有界等待首次连接 + 全局选项快照同步完成（启动流程使用）。
   * 引擎未就绪时不会无限阻塞启动，连接成功后仍会由 reconnect 路径完成同步。
   */
  async waitReady (timeout = 3000) {
    let timer = null
    try {
      await Promise.race([
        this._ready,
        new Promise((resolve) => {
          timer = setTimeout(resolve, timeout)
          if (timer && typeof timer.unref === 'function') timer.unref()
        })
      ])
    } finally {
      if (timer) clearTimeout(timer)
    }
  }

  /**
   * 建立与引擎的 WebSocket 连接（单一长连接）。
   * 渲染进程不再直连引擎，统一经主进程转发，
   * 避免 Chromium 走系统代理导致本地 RPC 端口被拒。
   */
  connect () {
    logger.info('[Lerxu] main engine client connect', {
      host: this.options.host,
      port: this.options.port
    })
    const { host, port, secret } = this.options
    // 引擎原生 RPC 客户端（task.* / engine.* / events.*），
    // 内部完成 aria2 风格调用面 → 原生协议的双向适配
    const client = new XferRust({ host, port, secret })

    // 引擎通知事件（onDownloadStart 等）转发给渲染进程
    this.bindEngineEvents(client)

    // 引擎未启动 / 崩溃时 socket 会 emit('error')，
    // 必须监听防止 EventEmitter 抛未捕获异常导致应用崩溃
    client.on('error', (err) => {
      logger.warn('[Lerxu] engine websocket error:', err && err.message ? err.message : err)
    })

    // 断线自动重连（引擎崩溃重启 / 网络波动）
    client.on('close', () => {
      if (this._intentionalClose) {
        return
      }
      this.scheduleReconnect()
    })

    this.client = client
    EngineClient.client = client

    return client.open()
      .then(async () => {
        await this.seedAntiLeechBuiltins(client)
        await this.syncGlobalOptions(client)
      })
      .catch((err) => {
        logger.warn('[Lerxu] engine websocket connect fail:', err && err.message ? err.message : err)
      })
  }

  /**
   * 把应用层内置的反吸血订阅源 / 客户端规则交给引擎。
   *
   * 引擎自身不内置任何来源；每次连接都调用一次，已注入过时引擎只会校正
   * 仍然存在的内置项（URL 失效可随版本更新），用户删掉的不会补回。
   */
  /**
   * 反吸血不再注入任何"预设"内容（2026-12-13）：
   * - IP 订阅源整块下线（大段 IP 会把正常 peer 一起拒掉，实测 13MB/s → 2MB/s）；
   * - 客户端规则保留，但**默认一条都没有**，只在用户自己添加后生效。
   *
   * 老版本的会话里可能已经存着内置源/内置规则，这里连上引擎后顺手把 `builtin`
   * 条目清掉一次，保证升级上来的用户也回到"默认无规则"。
   */
  async seedAntiLeechBuiltins (client = this.client) {
    if (!client) {
      return
    }
    try {
      const cfg = await client.call('getAntiLeech', {})
      const sources = (cfg && Array.isArray(cfg.sources) ? cfg.sources : []).filter((s) => !s.builtin)
      const rules = (cfg && Array.isArray(cfg.rules) ? cfg.rules : []).filter((r) => !r.builtin)
      const hadBuiltin = sources.length !== (cfg && cfg.sources ? cfg.sources.length : 0) ||
        rules.length !== (cfg && cfg.rules ? cfg.rules.length : 0)
      if (hadBuiltin) {
        await client.call('setAntiLeech', { sources, rules })
      }
    } catch (err) {
      logger.warn('[Lerxu] strip builtin antiLeech entries failed:', err && err.message ? err.message : err)
    }
  }

  bindEngineEvents (client) {
    ENGINE_EVENTS.forEach((name) => {
      client.on(name, (...args) => {
        if (this._eventForwarder) {
          this._eventForwarder(name, ...args)
        }
      })
    })
  }

  /**
   * 注册引擎事件转发回调（由 Application 注入，广播到渲染进程窗口）。
   */
  setEventForwarder (fn) {
    this._eventForwarder = fn
  }

  scheduleReconnect () {
    if (this._reconnectTimer || this._intentionalClose) {
      return
    }
    this._reconnectAttempts += 1
    const delay = Math.min(1000 * Math.pow(2, this._reconnectAttempts - 1), 15000)
    logger.warn(`[Lerxu] engine websocket disconnected, reconnect in ${delay}ms (attempt ${this._reconnectAttempts})`)
    this._reconnectTimer = setTimeout(() => {
      this._reconnectTimer = null
      this.reconnect()
    }, delay)
  }

  async reconnect () {
    try {
      const { host, port, secret } = this.options
      const client = new XferRust({ host, port, secret })
      this.bindEngineEvents(client)
      client.on('error', (err) => {
        logger.warn('[Lerxu] engine websocket error:', err && err.message ? err.message : err)
      })
      client.on('close', () => {
        if (this._intentionalClose) {
          return
        }
        this.scheduleReconnect()
      })
      await client.open()
      this.client = client
      EngineClient.client = client
      this._reconnectAttempts = 0
      logger.info('[Lerxu] engine websocket reconnected')
      await this.seedAntiLeechBuiltins(client)
      await this.syncGlobalOptions(client)
      // 通知渲染进程连接已恢复（用于刷新断线期间的数据）
      if (this._eventForwarder) {
        this._eventForwarder('reconnect')
      }
    } catch (err) {
      logger.warn('[Lerxu] engine websocket reconnect fail:', err && err.message ? err.message : err)
      this.scheduleReconnect()
    }
  }

  /**
   * 主进程内部调用：失败时吞错返回 null（保持原有语义）。
   */
  async call (method, ...args) {
    if (!this.client) {
      return null
    }
    return this.client.call(method, ...args).catch((err) => {
      // 同一个方法在短时间内反复失败（引擎忙 / 超时）只记一条，避免刷屏：
      // 线上一次卡顿能连打十几行 "JSONRPC call timeout: task.tell"。
      const now = Date.now()
      const last = CALL_FAIL_LOG_AT.get(method) || 0
      if (now - last >= CALL_FAIL_LOG_MS) {
        CALL_FAIL_LOG_AT.set(method, now)
        const skipped = CALL_FAIL_SKIPPED.get(method) || 0
        CALL_FAIL_SKIPPED.delete(method)
        logger.warn(
          '[Lerxu] call client fail:',
          skipped > 0 ? `${err.message}（另有 ${skipped} 次同类失败未记录）` : err.message
        )
      } else {
        CALL_FAIL_SKIPPED.set(method, (CALL_FAIL_SKIPPED.get(method) || 0) + 1)
      }
      return null
    })
  }

  /**
   * 供渲染进程 IPC 转发使用：失败时向上抛错，让调用方感知引擎不可用。
   */
  async callForRenderer (method, ...args) {
    if (!this.client) {
      throw new Error('engine client is closed')
    }
    return this.client.call(method, ...args)
  }

  async multicall (calls) {
    if (!this.client) {
      throw new Error('engine client is closed')
    }
    return this.client.multicall(calls)
  }

  _prepareGlobalOptions (options = {}) {
    const normalizedOptions = { ...options }
    // Deduplicate bt-tracker URLs before sending to the engine so it
    // never wastes announce cycles on duplicate trackers.
    if (normalizedOptions['bt-tracker'] !== undefined && normalizedOptions['bt-tracker']) {
      normalizedOptions['bt-tracker'] = deduplicateTrackerString(normalizedOptions['bt-tracker'])
    }
    if (normalizedOptions['bt-encryption-mode'] !== undefined || normalizedOptions['bt-force-encryption'] !== undefined) {
      // 必须先读取原键再删除：normalizeBtEncryptionOptions 依赖入参中的
      // bt-encryption-mode/bt-force-encryption 计算引擎选项，若先 delete
      // 再调用，函数读不到键会直接返回原对象，BT 加密设置被静默丢弃。
      // normalize 返回的新对象已剔除应用层键，但 Object.assign 不会删除
      // 原对象中已存在的键，因此仍需显式 delete，避免把引擎不认识的
      // bt-encryption-mode/bt-force-encryption 通过 RPC 传给引擎。
      const normalizedBt = normalizeBtEncryptionOptions(normalizedOptions)
      delete normalizedOptions['bt-encryption-mode']
      delete normalizedOptions['bt-force-encryption']
      Object.assign(normalizedOptions, normalizedBt)
    }
    return formatOptionsForEngine(normalizedOptions)
  }

  async changeGlobalOption (options) {
    logger.info('[Lerxu] change engine global option:', options)
    return this.call('changeGlobalOption', this._prepareGlobalOptions(options))
  }

  /**
   * 连接/重连后把应用当前配置作为唯一事实来源同步给引擎。
   *
   * 引擎自己的 session 文件会保存上一次的 global_options；只靠启动参数
   * 覆盖部分键时，首次安装、清理会话或某个键从未传给 CLI 时，界面上的
   * 偏好会悄悄不生效。这里每次连上引擎都发送完整快照，空值（代理/UA/
   * HLS 自动/SFTP 私钥）同样下发，确保能清除旧会话里的残留。
   */
  async syncGlobalOptions (client = this.client) {
    const provider = this.options.getGlobalOptions
    if (!client || typeof provider !== 'function') {
      return
    }
    let rawOptions
    try {
      rawOptions = provider()
    } catch (err) {
      logger.warn('[Lerxu] collect engine global options failed:', err && err.message ? err.message : err)
      return
    }
    if (!rawOptions || typeof rawOptions !== 'object') {
      return
    }
    const args = this._prepareGlobalOptions(rawOptions)
    try {
      await client.call('changeGlobalOption', args)
      logger.info('[Lerxu] engine global option snapshot applied:', Object.keys(args).join(', '))
    } catch (err) {
      logger.warn('[Lerxu] engine global option snapshot failed:', err && err.message ? err.message : err)
    }
  }

  async shutdown (options = {}) {
    const { force = false } = options
    const { secret } = this.options

    const method = force ? 'forceShutdown' : 'shutdown'
    const args = compactUndefined([secret])
    return this.call(method, ...args)
  }

  /**
   * 主动关闭与引擎的连接：停止自动重连并清理定时器。
   * 应用退出 / 引擎停止时调用，防止重连定时器无限存活。
   */
  close () {
    this._intentionalClose = true
    if (this._reconnectTimer) {
      clearTimeout(this._reconnectTimer)
      this._reconnectTimer = null
    }
    const client = this.client
    this.client = null
    EngineClient.client = null
    if (client) {
      try {
        client.removeAllListeners && client.removeAllListeners()
        client.close && client.close()
      } catch (err) {
        logger.warn('[Lerxu] engine client close fail:', err && err.message ? err.message : err)
      }
    }
  }
}
