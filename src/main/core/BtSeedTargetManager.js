import logger from './LogManager'

/**
 * 单任务做种目标管理器（应用层实现）。
 *
 * XferRust 引擎目前只支持全局做种参数（bt-seed-mode / bt-seed-ratio），
 * 任务级选项不驱动做种，因此「仅对该种子生效」的分享率 / 做种时长目标
 * 由主进程轮询引擎状态实现：
 *   - 目标持久化在 userConfig 的 `bt-task-seed-targets`（以 infoHash 为键，
 *     兜底 gid；重启后自动恢复）；
 *   - 仅当任务处于做种状态时累计有效做种时长（暂停 / 等待 / 下载不计时）；
 *   - 任一目标达成后只对该任务调用引擎原生 `task.stopSeed`（做种结束 →
 *     任务转完成），不修改全局做种参数，不影响其他任务；
 *   - 任务被删除 / 已结束（complete / removed / error）时自动清理目标。
 */
const CONFIG_KEY = 'bt-task-seed-targets'
const POLL_INTERVAL_MS = 2000
const PERSIST_INTERVAL_MS = 15000
const NOT_FOUND_LIMIT = 3
const STOP_RETRY_LIMIT = 10
const STOP_ATTEMPT_GAP_MS = 1200
// 两次轮询间隔异常拉长时（休眠 / 卡顿）单轮最多计入的做种时长
const MAX_COUNT_GAP_MS = POLL_INTERVAL_MS * 3

const STATUS_KEYS = [
  'gid',
  'status',
  'seedRatio',
  'uploadLength',
  'totalLength',
  'completedLength',
  'infoHash'
]

const toPositiveNumber = (value) => {
  const n = Number(value)
  return Number.isFinite(n) && n > 0 ? n : 0
}

const normalizeInfoHash = (value) => `${value || ''}`.trim().toLowerCase()

const ratioOfTask = (status) => {
  const direct = Number(status && status.seedRatio)
  if (Number.isFinite(direct) && direct >= 0) {
    return direct
  }
  const uploaded = Number(status && status.uploadLength) || 0
  const total = Number(status && status.totalLength) || 0
  return total > 0 ? uploaded / total : 0
}

const normalizeEntry = (raw, fallbackKey) => {
  if (!raw || typeof raw !== 'object') {
    return null
  }
  const gid = `${raw.gid || ''}`.trim()
  const infoHash = normalizeInfoHash(raw.infoHash)
  const ratio = toPositiveNumber(raw.ratio)
  const timeMinutes = toPositiveNumber(raw.timeMinutes)
  const key = infoHash || gid || `${fallbackKey || ''}`.trim()
  if (!key || (!ratio && !timeMinutes)) {
    return null
  }
  return {
    gid,
    infoHash,
    ratio,
    timeMinutes,
    seedElapsedMs: Math.max(0, Number(raw.seedElapsedMs) || 0),
    lastSeedingAt: 0,
    notFoundCount: 0,
    stopFailCount: 0,
    lastStopAttemptAt: 0
  }
}

export default class BtSeedTargetManager {
  constructor (app) {
    this.app = app || null
    this.targets = Object.create(null)
    this.timer = null
    this.polling = false
    this.dirty = false
    this.lastPersistAt = 0
    this.stopped = false

    this.load()
    if (Object.keys(this.targets).length > 0) {
      this.scheduleNext(0)
    }
  }

  load () {
    try {
      const raw = this.app && this.app.configManager
        ? this.app.configManager.getUserConfig(CONFIG_KEY, {})
        : {}
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        return
      }
      Object.keys(raw).forEach((key) => {
        const entry = normalizeEntry(raw[key], key)
        if (!entry) {
          return
        }
        this.targets[entry.infoHash || entry.gid || key] = entry
      })
    } catch (err) {
      logger.warn('[Lerxu] bt seed target load failed:', err && err.message ? err.message : err)
      this.targets = Object.create(null)
    }
  }

  persist (force = false) {
    if (!this.app || !this.app.configManager) {
      return
    }
    const now = Date.now()
    if (!force && (!this.dirty || now - this.lastPersistAt < PERSIST_INTERVAL_MS)) {
      return
    }
    const store = {}
    Object.keys(this.targets).forEach((key) => {
      const entry = this.targets[key]
      if (!entry) {
        return
      }
      store[key] = {
        gid: entry.gid || '',
        infoHash: entry.infoHash || '',
        ratio: entry.ratio || 0,
        timeMinutes: entry.timeMinutes || 0,
        seedElapsedMs: Math.max(0, Math.round(entry.seedElapsedMs || 0))
      }
    })
    try {
      this.app.configManager.setUserConfig(CONFIG_KEY, store)
      this.lastPersistAt = now
      this.dirty = false
    } catch (err) {
      logger.warn('[Lerxu] bt seed target persist failed:', err && err.message ? err.message : err)
    }
  }

  scheduleNext (delay = POLL_INTERVAL_MS) {
    if (this.stopped || this.timer) {
      return
    }
    this.timer = setTimeout(() => {
      this.timer = null
      this.tick().catch((err) => {
        logger.warn('[Lerxu] bt seed target tick failed:', err && err.message ? err.message : err)
        if (!this.stopped && Object.keys(this.targets).length > 0) {
          this.scheduleNext()
        }
      })
    }, Math.max(0, delay))
  }

  /**
   * 注册单任务做种目标（新任务创建成功后由主窗口调用）。
   * 同一任务重复注册时更新目标值；同一 infoHash 换了新 gid 视为新任务，累计时长归零。
   */
  async register (payload = {}) {
    if (this.stopped) {
      return { ok: false, error: 'stopped' }
    }
    const gid = `${payload.gid || ''}`.trim()
    const ratio = toPositiveNumber(payload.ratio)
    const timeMinutes = toPositiveNumber(payload.timeMinutes)
    if (!gid) {
      return { ok: false, error: 'invalid-gid' }
    }
    if (!ratio && !timeMinutes) {
      return { ok: true, skipped: true }
    }

    let infoHash = normalizeInfoHash(payload.infoHash)
    const engine = this.app && this.app.engineClient
    if (!infoHash && engine) {
      const status = await engine.call('tellStatus', gid, ['gid', 'infoHash'])
      if (status && status.infoHash) {
        infoHash = normalizeInfoHash(status.infoHash)
      }
    }

    const key = infoHash || gid
    const existing = this.targets[key]
    if (existing) {
      const gidChanged = !!existing.gid && existing.gid !== gid
      existing.gid = gid
      existing.infoHash = existing.infoHash || infoHash
      existing.ratio = ratio
      existing.timeMinutes = timeMinutes
      if (gidChanged) {
        existing.seedElapsedMs = 0
        existing.lastSeedingAt = 0
        existing.stopFailCount = 0
        existing.lastStopAttemptAt = 0
      }
      existing.notFoundCount = 0
    } else {
      this.targets[key] = {
        gid,
        infoHash,
        ratio,
        timeMinutes,
        seedElapsedMs: 0,
        lastSeedingAt: 0,
        notFoundCount: 0,
        stopFailCount: 0,
        lastStopAttemptAt: 0
      }
    }

    this.dirty = true
    this.persist(true)
    this.scheduleNext(0)
    logger.info('[Lerxu] bt seed target registered:', key, `gid=${gid}`, `ratio=${ratio}`, `timeMinutes=${timeMinutes}`)
    return { ok: true, key }
  }

  async tick () {
    if (this.stopped) {
      return
    }
    if (this.polling) {
      this.scheduleNext()
      return
    }
    const keys = Object.keys(this.targets)
    if (keys.length === 0) {
      return
    }
    const engine = this.app && this.app.engineClient
    if (!engine) {
      this.scheduleNext(POLL_INTERVAL_MS * 2)
      return
    }

    this.polling = true
    try {
      for (const key of keys) {
        if (this.stopped) {
          break
        }
        const entry = this.targets[key]
        if (!entry) {
          continue
        }
        await this.checkEntry(key, entry, engine)
      }
      if (this.dirty) {
        this.persist(false)
      }
    } finally {
      this.polling = false
      if (!this.stopped && Object.keys(this.targets).length > 0) {
        this.scheduleNext()
      }
    }
  }

  async checkEntry (key, entry, engine) {
    let status = entry.gid
      ? await engine.call('tellStatus', entry.gid, STATUS_KEYS)
      : null

    if (!status || !status.gid) {
      if (!entry.infoHash) {
        // 尚无 infoHash 可回查：先确认引擎可达，避免引擎短暂不可用时误删目标
        const stats = await engine.call('getGlobalStat')
        if (!stats) {
          return
        }
        entry.notFoundCount = (entry.notFoundCount || 0) + 1
        if (entry.notFoundCount >= NOT_FOUND_LIMIT) {
          logger.info('[Lerxu] bt seed target dropped (task not found):', key, entry.gid)
          delete this.targets[key]
          this.persist(true)
        }
        return
      }
      const resolved = await this.resolveByInfoHash(entry.infoHash)
      if (resolved === undefined) {
        // 引擎不可用 / RPC 失败：跳过本轮，不误判任务被删除
        return
      }
      if (!resolved) {
        entry.notFoundCount = (entry.notFoundCount || 0) + 1
        if (entry.notFoundCount >= NOT_FOUND_LIMIT) {
          logger.info('[Lerxu] bt seed target dropped (task not found):', key, entry.gid)
          delete this.targets[key]
          this.persist(true)
        }
        return
      }
      status = resolved
    }

    entry.notFoundCount = 0
    const gid = `${status.gid || entry.gid || ''}`.trim()
    if (gid) {
      entry.gid = gid
    }
    if (!entry.infoHash && status.infoHash) {
      entry.infoHash = normalizeInfoHash(status.infoHash)
    }

    const statusText = `${status.status || ''}`.trim().toLowerCase()
    const totalLength = Number(status.totalLength) || 0
    const completedLength = Number(status.completedLength) || 0
    const activeCompleted = statusText === 'active' && totalLength > 0 && completedLength >= totalLength
    const isSeeding = statusText === 'seeding' || activeCompleted

    if (isSeeding) {
      const now = Date.now()
      if (entry.lastSeedingAt && now > entry.lastSeedingAt) {
        const delta = Math.min(now - entry.lastSeedingAt, MAX_COUNT_GAP_MS)
        entry.seedElapsedMs = (entry.seedElapsedMs || 0) + delta
        this.dirty = true
      }
      entry.lastSeedingAt = now

      const ratio = ratioOfTask(status)
      const ratioReached = entry.ratio > 0 && ratio + 1e-9 >= entry.ratio
      const timeReached = entry.timeMinutes > 0 && entry.seedElapsedMs >= entry.timeMinutes * 60 * 1000
      if (ratioReached || timeReached) {
        await this.stopSeeding(key, entry, engine, ratioReached
          ? `ratio=${ratio.toFixed(3)}`
          : `elapsed=${Math.round(entry.seedElapsedMs / 1000)}s`)
      }
      return
    }

    // 非做种状态不计时（下载中 / 等待 / 暂停）
    entry.lastSeedingAt = 0
    if (statusText === 'complete' || statusText === 'removed' || statusText === 'error') {
      logger.info('[Lerxu] bt seed target removed (task finished):', key, statusText)
      delete this.targets[key]
      this.persist(true)
    }
  }

  async stopSeeding (key, entry, engine, reason) {
    const now = Date.now()
    if (now - (entry.lastStopAttemptAt || 0) < STOP_ATTEMPT_GAP_MS) {
      return
    }
    entry.lastStopAttemptAt = now

    let ok = false
    try {
      // 引擎原生 task.stopSeed：只结束该任务的做种生命周期（任务转 complete），
      // 不改全局做种参数，其他任务不受影响。成功时 okToOK 返回 'OK'。
      const res = await engine.call('stopSeed', entry.gid)
      ok = res === 'OK'
    } catch (err) {
      ok = false
    }

    if (ok) {
      logger.info('[Lerxu] bt seed target reached, stop seeding:', key, entry.gid, reason)
      delete this.targets[key]
      this.persist(true)
      return
    }

    entry.stopFailCount = (entry.stopFailCount || 0) + 1
    if (entry.stopFailCount >= STOP_RETRY_LIMIT) {
      logger.warn('[Lerxu] bt seed target stop seeding failed too many times, drop target:', key, entry.gid)
      delete this.targets[key]
      this.persist(true)
    }
  }

  /**
   * gid 失效（磁力任务重启后 gid 变更）时按 infoHash 在活动 / 等待 / 已停止列表里回查。
   * 返回值：匹配到的任务对象 / null（确认不存在）/ undefined（引擎请求全部失败，无法判断）。
   */
  async resolveByInfoHash (infoHash) {
    const target = normalizeInfoHash(infoHash)
    if (!target) {
      return null
    }
    const engine = this.app && this.app.engineClient
    if (!engine) {
      return undefined
    }
    const scopes = [
      () => engine.call('tellActive', STATUS_KEYS),
      () => engine.call('tellWaiting', 0, 1000, STATUS_KEYS),
      () => engine.call('tellStopped', 0, 1000, STATUS_KEYS)
    ]
    let anySuccess = false
    for (const fetchList of scopes) {
      const list = await fetchList()
      if (!Array.isArray(list)) {
        continue
      }
      anySuccess = true
      const matched = list.find((task) => task && normalizeInfoHash(task.infoHash) === target)
      if (matched) {
        return matched
      }
    }
    return anySuccess ? null : undefined
  }

  stop () {
    this.stopped = true
    if (this.timer) {
      clearTimeout(this.timer)
      this.timer = null
    }
    if (this.dirty) {
      this.persist(true)
    }
  }
}
