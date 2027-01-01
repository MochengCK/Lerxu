import { existsSync } from 'fs'
import { basename, isAbsolute, resolve } from 'path'
import { generateUniqueTaskName, checkTaskIsBT, checkTaskIsSeeder } from '@shared/utils'
import { TASK_STATUS } from '@shared/constants'

// existsSync 结果缓存：该判断在高频轮询中对每个 stopped 任务执行，
// 用 path 做 key 缓存，避免每秒重复同步 fs 调用
const dashPartExistsCache = new Map()
const DASH_PART_CACHE_LIMIT = 500

export const looksLikeBilibiliDashPart = (task) => {
  try {
    if (!task || typeof task !== 'object') {
      return false
    }
    const status = `${task.status || ''}`
    const { COMPLETE, ERROR, REMOVED } = TASK_STATUS
    if (![COMPLETE, ERROR, REMOVED].includes(status)) {
      return false
    }
    const files = Array.isArray(task.files) ? task.files : []
    if (!files.length) {
      return false
    }
    const first = files[0] || {}
    const rawPath = first && first.path ? `${first.path}` : ''
    if (!rawPath) {
      return false
    }
    const base = basename(rawPath)
    const lower = base.toLowerCase()
    const looksLikePart = lower.endsWith('_video.mp4') ||
      lower.endsWith('_audio.m4a') ||
      /\.m4s$/i.test(base)
    if (!looksLikePart) {
      return false
    }
    const taskDir = task && task.dir ? `${task.dir}` : ''
    let absolutePath = rawPath
    try {
      if (!isAbsolute(rawPath) && taskDir) {
        absolutePath = resolve(taskDir, rawPath)
      }
    } catch (_) {
      absolutePath = rawPath
    }
    let missing = false
    if (dashPartExistsCache.has(absolutePath)) {
      missing = !dashPartExistsCache.get(absolutePath)
    } else {
      let exists = false
      try {
        exists = existsSync(absolutePath)
      } catch (_) {}
      if (dashPartExistsCache.size >= DASH_PART_CACHE_LIMIT) {
        dashPartExistsCache.clear()
      }
      dashPartExistsCache.set(absolutePath, exists)
      missing = !exists
    }
    return missing
  } catch (_) {
    return false
  }
}

/**
 * 「一对音视频」的源文件（扩展带 `pairId` 发来的画面流 / 声音流）在**合并完成前
 * 不能按"DASH 分片"隐藏掉**。
 *
 * 隐藏规则（`looksLikeBilibiliDashPart`）是按**文件名**判断的：`_video.mp4` /
 * `_audio.m4a` / `.m4s`。一对音视频的两条流正好长这样 —— 于是**某条流一下完
 * 就从列表里消失**，折叠记录的成员数掉到 1：
 *   · 进度条"待合并"（黄）的判据 `memberCount >= 2` 失效 → 100% 了还是绿的；
 *   · 两条都下完时整条记录会**从列表里整个消失** → 合并那几秒根本没有卡片，
 *     合并进度看不到，等合并结束、记录重新出现（产物名）时"一下子跳出来"。
 * 合并成功后 `afterBilibiliMerge` 会把源任务收拢成一条产物记录
 * （`dashMerged: true`）并删掉源条目，所以这里只对"还没合并的配对源"放行。
 */
const isUnmergedPairSource = (task) => {
  try {
    if (!task || typeof task !== 'object') {
      return false
    }
    if (task.dashMerged === true) {
      return false
    }
    const pairId = task.pairId || (task.pair && task.pair.id) || ''
    if (!`${pairId}`) {
      return false
    }
    // 源文件**还在盘上**才算"还没合并的配对源"：文件已经被清理掉（合并过的残留、
    // 用户自己删的）就照旧隐藏，别让一条已经没文件的记录占着列表。
    // （`looksLikeBilibiliDashPart` 的判据也是"文件缺失"，这里与它对齐。）
    const files = Array.isArray(task.files) ? task.files : []
    const first = files[0] || {}
    const raw = first && first.path ? `${first.path}` : ''
    if (!raw) {
      return false
    }
    const taskDir = task && task.dir ? `${task.dir}` : ''
    let absolutePath = raw
    try {
      if (!isAbsolute(raw) && taskDir) {
        absolutePath = resolve(taskDir, raw)
      }
    } catch (_) {
      absolutePath = raw
    }
    return existsSync(absolutePath)
  } catch (_) {
    return false
  }
}

/** 真正该从列表里隐藏的 DASH 分片（未合并的配对源不算）。 */
export const isHiddenDashPart = (task) => looksLikeBilibiliDashPart(task) && !isUnmergedPairSource(task)

/**
 * 暂停做种任务：BT 任务下载已完成、仅剩上传，被「停止做种（暂停任务）」暂停。
 * 这类任务的 status 仍是 paused，但语义上属于已停止类，不应算进等待中。
 * 判据与 TaskProgressInfo 的「已暂停做种」文案一致：优先引擎 seeder 标志，
 * 恢复中的任务短暂缺元信息时用「已下载 ≥ 已知总长」兜底。
 */
export const isPausedSeedingTask = (task) => {
  if (!task || typeof task !== 'object') {
    return false
  }
  if (`${task.status || ''}` !== TASK_STATUS.PAUSED) {
    return false
  }
  if (checkTaskIsSeeder(task)) {
    return true
  }
  if (!checkTaskIsBT(task)) {
    return false
  }
  const total = Number(task.totalLength) || 0
  const completed = Number(task.completedLength) || 0
  return total > 0 && completed >= total
}

/** 任务是否属于「等待中」分类：排队中，或仍在下载阶段被暂停的任务。 */
export const isWaitingCategoryTask = (task) => {
  const s = `${(task && task.status) || ''}`
  if (s === TASK_STATUS.WAITING) {
    return true
  }
  return s === TASK_STATUS.PAUSED && !isPausedSeedingTask(task)
}

export const isStoppedCategoryStatus = (status) => {
  const s = `${status || ''}`
  return s === TASK_STATUS.COMPLETE ||
    s === TASK_STATUS.ERROR ||
    s === TASK_STATUS.REMOVED
}

/** 任务是否属于「已停止」分类：完成/失败/移除，以及暂停做种任务。 */
export const isStoppedCategoryTask = (task) => {
  if (isPausedSeedingTask(task)) {
    return true
  }
  return isStoppedCategoryStatus(task && task.status)
}

export const isHistoryStoppedStatus = (status) => {
  const s = `${status || ''}`
  return s === TASK_STATUS.COMPLETE ||
    s === TASK_STATUS.ERROR ||
    s === TASK_STATUS.REMOVED
}

export const isTransientMagnetTask = (task) => {
  if (!task || typeof task !== 'object') {
    return false
  }
  const bt = task.bittorrent
  return !!(bt && !bt.info)
}

export const isNonEmptyString = (value) => {
  return typeof value === 'string' && value.trim() !== ''
}

/**
 * 将应用层的 BT 加密选项（bt-encryption-mode / bt-force-encryption）
 * 规范化为 aria2 原生键（bt-require-crypto / bt-min-crypto-level）。
 * @param {Object} options 原始选项
 * @param {Object} [opts]
 * @param {boolean} [opts.keepAppKeys=false] 为 true 时保留应用层键（持久化需要），
 *        否则删除，避免把 aria2 不认识的键通过 RPC 传给引擎
 */
export const normalizeBtEncryptionForEngine = (options, { keepAppKeys = false } = {}) => {
  const normalized = { ...options }
  if (normalized['bt-encryption-mode'] !== undefined) {
    const mode = normalized['bt-encryption-mode']
    if (mode === 'force') {
      normalized['bt-require-crypto'] = true
      normalized['bt-min-crypto-level'] = 'arc4'
    } else if (mode === 'none') {
      normalized['bt-require-crypto'] = false
      normalized['bt-min-crypto-level'] = 'plain'
    } else {
      normalized['bt-require-crypto'] = false
      normalized['bt-min-crypto-level'] = 'arc4'
    }
    if (!keepAppKeys) {
      delete normalized['bt-encryption-mode']
    }
    delete normalized['bt-force-encryption']
  } else if (normalized['bt-force-encryption'] !== undefined) {
    const forceEncryption = normalized['bt-force-encryption'] === true || normalized['bt-force-encryption'] === 'true'
    normalized['bt-require-crypto'] = forceEncryption
    normalized['bt-min-crypto-level'] = forceEncryption ? 'arc4' : 'plain'
    if (!keepAppKeys) {
      delete normalized['bt-force-encryption']
    }
  }
  return normalized
}

export const cloneTaskFiles = (files) => {
  if (!Array.isArray(files)) {
    return files
  }
  return files.map((file) => {
    if (!file || typeof file !== 'object') {
      return file
    }
    const next = { ...file }
    if (Array.isArray(file.uris)) {
      next.uris = file.uris.map((u) => {
        if (!u || typeof u !== 'object') {
          return u
        }
        return { ...u }
      })
    }
    return next
  })
}

export const cloneBittorrent = (bt) => {
  if (!bt || typeof bt !== 'object') {
    return bt
  }
  const next = { ...bt }
  if (bt.info && typeof bt.info === 'object') {
    next.info = { ...bt.info }
  }
  return next
}

export const ensureUniqueOut = (out, dir, existingNames) => {
  const name = out ? `${out}` : ''
  if (!name) {
    return out
  }
  const names = existingNames instanceof Set ? existingNames : new Set()
  const normalizedDir = dir ? `${dir}` : ''
  const resolveOut = (candidate) => {
    const c = candidate ? `${candidate}` : ''
    if (!c) return ''
    if (isAbsolute(c)) return resolve(c)
    if (!normalizedDir) return ''
    return resolve(normalizedDir, c)
  }

  const baseUnique = generateUniqueTaskName(name, names)
  const basePath = resolveOut(baseUnique)
  if (basePath && !existsSync(basePath)) {
    return baseUnique
  }

  const lastDotIndex = name.lastIndexOf('.')
  const nameWithoutExt = lastDotIndex > 0 ? name.substring(0, lastDotIndex) : name
  const ext = lastDotIndex > 0 ? name.substring(lastDotIndex) : ''

  for (let counter = 1; counter < 1000; counter++) {
    const candidate = `${nameWithoutExt} (${counter})${ext}`
    if (names.has(candidate)) {
      continue
    }
    const p = resolveOut(candidate)
    if (!p) {
      return candidate
    }
    if (!existsSync(p)) {
      return candidate
    }
  }

  return baseUnique
}

export const shouldAdoptHistoryFiles = (task, historyTask) => {
  const liveFiles = Array.isArray(task && task.files) ? task.files : []
  const historyFiles = Array.isArray(historyTask && historyTask.files) ? historyTask.files : []
  if (historyFiles.length === 0) {
    return false
  }
  if (liveFiles.length === 0) {
    return true
  }

  const liveFirst = liveFiles[0] || {}
  const livePath = isNonEmptyString(liveFirst.path) ? liveFirst.path : ''
  // 引擎已经解析出实际落盘路径就不再覆盖
  if (isNonEmptyString(`${livePath}`)) {
    return false
  }

  // 引擎任务尚无路径（如「稍后下载」在工作者解析文件名之前就被暂停）：
  // 只要历史里有已知路径就优先采用，避免详情文件列表空白/任务名丢失
  const histFirst = historyFiles[0] || {}
  const histPath = isNonEmptyString(histFirst.path) ? histFirst.path : ''
  if (isNonEmptyString(`${histPath}`)) {
    return true
  }

  const liveUris = Array.isArray(liveFirst.uris) ? liveFirst.uris : []
  const liveUri0 = liveUris[0] && isNonEmptyString(liveUris[0].uri) ? liveUris[0].uri : ''
  if (isNonEmptyString(`${liveUri0}`)) {
    return false
  }
  const histUris = Array.isArray(histFirst.uris) ? histFirst.uris : []
  const histUri0 = histUris[0] && isNonEmptyString(histUris[0].uri) ? histUris[0].uri : ''
  return isNonEmptyString(`${histUri0}`)
}

/**
 * 引擎尚未解析出文件路径时的兜底（如「稍后下载」任务在工作者初始化前就被暂停，
 * 或刚添加还没启动）：从任务唯一文件的原 URI 推出文件名并补出 dir/name 路径，
 * 让任务列表、详情文件名与文件列表不出现空白。
 */
export const ensureTaskFilesFallback = (task) => {
  if (!task || typeof task !== 'object') {
    return task
  }
  const files = Array.isArray(task.files) ? task.files : []
  if (files.length !== 1) {
    return task
  }
  const first = files[0] || {}
  if (isNonEmptyString(`${first.path || ''}`)) {
    return task
  }
  const uris = Array.isArray(first.uris) ? first.uris : []
  const uri = uris[0] && isNonEmptyString(uris[0].uri) ? `${uris[0].uri}` : ''
  if (!uri || /^magnet:/i.test(uri)) {
    return task
  }
  const clean = uri.split('#')[0].split('?')[0]
  const rawName = clean.substring(clean.lastIndexOf('/') + 1)
  if (!rawName) {
    return task
  }
  let name = rawName
  try {
    name = decodeURIComponent(rawName)
  } catch (_) {}
  if (!name) {
    return task
  }
  const dir = `${task.dir || ''}`.replace(/[\\/]+$/, '')
  const sep = `${task.dir || ''}`.includes('\\') ? '\\' : '/'
  const path = dir ? `${dir}${sep}${name}` : name
  return {
    ...task,
    name: task.name || name,
    files: [{ ...first, path }]
  }
}
