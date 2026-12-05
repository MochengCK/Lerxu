import { TASK_STATUS } from '@shared/constants'

const IN_PROGRESS_STATUSES = new Set([
  TASK_STATUS.ACTIVE,
  TASK_STATUS.WAITING,
  TASK_STATUS.PAUSED
])

// 引擎/历史记录的时间戳既有秒也有毫秒，统一成毫秒。
export function normalizeTaskTimestamp (value) {
  const raw = parseInt(value)
  if (!Number.isFinite(raw) || raw <= 0) return 0
  if (raw < 1000000000000) return raw * 1000
  return raw
}

/**
 * 任务归类到日期筛选用哪个时间：
 * 进行中的任务看开始时间，已结束的看保存/完成/停止时间，最后回退创建时间。
 */
export function getTaskFilterTimestamp (task) {
  const status = `${task && task.status ? task.status : ''}`
  const isInProgress = IN_PROGRESS_STATUSES.has(status)
  return isInProgress
    ? (normalizeTaskTimestamp(task.startTime) ||
       normalizeTaskTimestamp(task.startedAt) ||
       normalizeTaskTimestamp(task.createdAt) ||
       normalizeTaskTimestamp(task.creationTime))
    : (normalizeTaskTimestamp(task.savedAt) ||
       normalizeTaskTimestamp(task.completedTime) ||
       normalizeTaskTimestamp(task.stopTime) ||
       normalizeTaskTimestamp(task.createdAt) ||
       normalizeTaskTimestamp(task.creationTime))
}

export function getTaskDateKey (timestamp) {
  const date = new Date(timestamp)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}
