import { checkTaskIsBT, checkTaskIsSeeder } from '@shared/utils'
import { TASK_STATUS } from '@shared/constants'
import {
  cloneBittorrent,
  cloneTaskFiles,
  isNonEmptyString,
  shouldAdoptHistoryFiles
} from './taskHelpers'

/**
 * 把任务历史里比引擎更完整的信息合并回实时任务：
 * 目录、URI、文件名、配对信息、BT 元数据、平均速度，以及重启后的状态纠正。
 */
export function mergeHistoryToTasks (tasks, historyTasks) {
  if (!Array.isArray(historyTasks) || historyTasks.length === 0) {
    return tasks
  }

  const historyMap = new Map(historyTasks
    .filter(task => task && task.gid)
    .map(task => [task.gid, task]))
  const activeStatuses = new Set([TASK_STATUS.ACTIVE, TASK_STATUS.WAITING, TASK_STATUS.PAUSED])
  const stoppedStatuses = new Set([TASK_STATUS.COMPLETE, TASK_STATUS.ERROR, TASK_STATUS.REMOVED])
  return tasks.map(task => {
    const historyTask = historyMap.get(task.gid)
    if (historyTask) {
      const { savedAt, startedAt, createdAt, averageDownloadSpeed, averageSpeedSampleCount } = historyTask
      const mergedFields = {}
      if (!isNonEmptyString(`${task && task.dir ? task.dir : ''}`) && isNonEmptyString(`${historyTask.dir || ''}`)) {
        mergedFields.dir = historyTask.dir
      }
      if (!isNonEmptyString(`${task && task.uri ? task.uri : ''}`) && isNonEmptyString(`${historyTask.uri || ''}`)) {
        mergedFields.uri = historyTask.uri
      }
      if (!isNonEmptyString(`${task && task.name ? task.name : ''}`) && isNonEmptyString(`${historyTask.name || ''}`)) {
        mergedFields.name = historyTask.name
      }
      if (shouldAdoptHistoryFiles(task, historyTask)) {
        mergedFields.files = cloneTaskFiles(historyTask.files)
      }

      // 「一对音视频」的配对信息（扩展发来时带的 pairId / pairRole）只存在
      // **任务历史**里 —— 引擎侧没有这个概念。列表要按它把画面流与声音流
      // 折叠成一条记录（见 @/utils/taskPair），所以必须透传到任务对象上；
      // 否则下载中的两条流会各自成卡片，用户看到的就是两个任务。
      const historyPairId = historyTask.pairId != null ? `${historyTask.pairId}` : ''
      if (historyPairId) {
        mergedFields.pairId = historyPairId
        mergedFields.pairRole = historyTask.pairRole != null ? `${historyTask.pairRole}` : ''
      }
      if (historyTask.fromBrowserExtension) {
        mergedFields.fromBrowserExtension = true
      }

      // 断点续传能力：引擎只在真实探测过之后才给 acceptsRanges，重启或任务
      // 结束后可能回到 null。历史里持久化的是上一次的**实际结果**，用它补上，
      // 界面就不会因为重启又变成"由服务器决定"。
      const histAcceptsRanges = historyTask.acceptsRanges === true || historyTask.acceptsRanges === 'true'
        ? true
        : (historyTask.acceptsRanges === false || historyTask.acceptsRanges === 'false' ? false : null)
      if (task.acceptsRanges == null && histAcceptsRanges !== null) {
        mergedFields.acceptsRanges = histAcceptsRanges
      }

      const liveBtName = task && task.bittorrent && task.bittorrent.info && task.bittorrent.info.name
        ? `${task.bittorrent.info.name}`
        : ''
      const histBtName = historyTask && historyTask.bittorrent && historyTask.bittorrent.info && historyTask.bittorrent.info.name
        ? `${historyTask.bittorrent.info.name}`
        : ''
      if (!isNonEmptyString(liveBtName) && isNonEmptyString(histBtName)) {
        mergedFields.bittorrent = cloneBittorrent(historyTask.bittorrent)
      }

      const liveStatus = `${task.status || ''}`
      const historyStatus = `${historyTask.status || ''}`
      const total = Number(task.totalLength || historyTask.totalLength || 0)
      const completed = Number(task.completedLength || historyTask.completedLength || 0)
      // Do not coerce active BT tasks to stopped history status when they are
      // seeding (or ready-to-seed right after app restart).
      const isBtTask = checkTaskIsBT(task) || checkTaskIsBT(historyTask)
      const isSeeding = checkTaskIsSeeder(task) || checkTaskIsSeeder(historyTask)
      const isBtCompletedActive = isBtTask &&
        activeStatuses.has(liveStatus) &&
        Number.isFinite(total) &&
        total > 0 &&
        Number.isFinite(completed) &&
        completed >= total
      const shouldCoerceToHistoryStatus =
        !(isSeeding || isBtCompletedActive || (isBtTask && activeStatuses.has(liveStatus))) &&
        activeStatuses.has(liveStatus) &&
        stoppedStatuses.has(historyStatus) &&
        Number.isFinite(total) && total > 0 &&
        Number.isFinite(completed) && completed >= total
      // 应用重启后引擎会从会话文件恢复已失败的任务并重新加入等待队列（重新下载）。
      // 若历史记录为 error 且任务并未实际下载完成，恢复为 error 显示，
      // 配合 fixResumedErroredTasks 在轮询中把引擎里的下载移除。
      const shouldCoerceErroredStatus =
        !(isSeeding || isBtCompletedActive || (isBtTask && activeStatuses.has(liveStatus))) &&
        activeStatuses.has(liveStatus) &&
        historyStatus === TASK_STATUS.ERROR &&
        !(Number.isFinite(total) && total > 0 &&
          Number.isFinite(completed) && completed >= total)
      const shouldUseMergedHistory = !!historyTask.dashMerged && historyStatus === TASK_STATUS.COMPLETE
      return {
        ...task,
        ...mergedFields,
        ...(shouldUseMergedHistory
          ? {
            ...historyTask,
            status: TASK_STATUS.COMPLETE,
            statusHint: '',
            engineStatus: '',
            downloadSpeed: '0',
            uploadSpeed: '0'
          }
          : {}),
        ...((shouldCoerceToHistoryStatus || shouldCoerceErroredStatus) ? { status: historyStatus } : {}),
        ...(savedAt ? { savedAt } : {}),
        ...(startedAt ? { startedAt } : {}),
        ...(createdAt ? { createdAt } : {}),
        ...(averageDownloadSpeed != null ? { averageDownloadSpeed } : {}),
        ...(averageSpeedSampleCount != null ? { averageSpeedSampleCount } : {})
      }
    }
    return task
  })
}
