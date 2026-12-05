/**
 * 任务操作服务。
 *
 * 删除/批量删除、暂停/继续在任务列表、进度窗口里各有一份实现，
 * 这里把「配对成员展开、预取引擎选项、清理合并重试定时器、删除文件、
 * 结果提示」这些流程收敛到一处，组件只负责确认弹窗与调用。
 */
import { TASK_STATUS } from '@shared/constants'
import {
  delayDeleteTaskFiles,
  moveTaskFilesToTrash
} from '@/utils/native'
import { clearMergeRetryTimer } from '@/utils/mergeRetryManager'

/**
 * 「一对音视频」在列表里折叠成一条记录，但磁盘上是两个文件（画面流 + 声音流）。
 * 带文件删除、清理合并定时器时必须展开到全部成员。
 */
export function getPairMemberTargets (task) {
  const members = Array.isArray(task && task.pairMembers) ? task.pairMembers.filter(Boolean) : []
  return members.length > 1 ? members : [task]
}

/** 清理一条记录背后全部成员 gid 的合并重试定时器 */
export function clearTaskMergeTimers (task) {
  const pairGids = task && Array.isArray(task.pairGids) ? task.pairGids : []
  const gids = pairGids.length > 0 ? pairGids : [task && task.gid]
  gids.filter(Boolean).forEach((gid) => {
    try {
      clearMergeRetryTimer(`${gid}`)
    } catch (e) {}
  })
}

/**
 * 删除前补齐任务信息：先取最新状态，再预取引擎选项（dir + out）。
 * 任务被引擎删除后 getOption 会失败，文件路径就解析不出来了。
 */
export async function enrichTaskForDeletion (api, task, logPrefix = '[Lerxu]') {
  let taskForDeletion = task
  try {
    const fresh = await api.fetchTaskItem({ gid: task.gid })
    if (fresh && fresh.gid) {
      taskForDeletion = { ...task, ...fresh }
    }
  } catch (e) {
    console.warn(`${logPrefix} Failed to fetch fresh task for deletion:`, e.message)
  }
  try {
    const opt = await api.getOption({ gid: task.gid })
    if (opt) {
      taskForDeletion = { ...taskForDeletion, _engineOptions: opt }
    }
  } catch (e) {
    console.warn(`${logPrefix} Failed to pre-fetch getOption for deletion:`, e.message)
  }
  return taskForDeletion
}

/** 把一条记录（含配对成员）对应的文件移入回收站 */
export async function deleteTaskFiles (task, config = {}, { onError } = {}) {
  const downloadingFileSuffix = config.downloadingFileSuffix || ''
  try {
    for (const target of getPairMemberTargets(task)) {
      await moveTaskFilesToTrash(target, downloadingFileSuffix, config)
    }
  } catch (err) {
    console.warn('[Lerxu] deleteTaskFiles error:', err)
    if (onError) {
      const taskName = (task && task.name) ? task.name : (task && task.gid ? task.gid : '')
      onError(taskName)
    }
  }
}

/** 批量删除文件：展开配对成员后错峰丢进回收站 */
export function batchDeleteTaskFiles (taskList, config = {}, { onError, delayStep = 200 } = {}) {
  const downloadingFileSuffix = config.downloadingFileSuffix || ''
  const flattened = []
  ;(Array.isArray(taskList) ? taskList : []).forEach((task) => {
    flattened.push(...getPairMemberTargets(task))
  })
  const promises = flattened.map((task, index) => {
    return delayDeleteTaskFiles(task, index * delayStep, downloadingFileSuffix, config)
  })
  Promise.allSettled(promises).then((results) => {
    const failures = results.filter((r) => r.status === 'rejected')
    if (failures.length > 0) {
      console.warn('[Lerxu] batch delete task files - failures:', failures)
      if (onError) {
        onError(failures.length)
      }
    }
  })
}

function pauseFeedback (res, { taskName, msg, t }) {
  if (res && res.changed > 0) {
    msg.info(t('task.download-pause-message', { taskName }))
  } else {
    msg.warning(t('task.pause-task-unavailable', { taskName }))
  }
}

function resumeFeedback (res, { taskName, msg, t }) {
  if (!(res && res.changed > 0)) {
    msg.warning(t('task.resume-task-unavailable', { taskName }))
  }
}

/** 暂停并在结果出来后再提示，避免"没暂停却显示已暂停" */
export async function pauseTaskWithFeedback (task, { taskStore, msg, t, taskName }) {
  try {
    const res = await taskStore.pauseTask(task)
    pauseFeedback(res, { taskName, msg, t })
  } catch (e) {
    msg.error(t('task.pause-task-fail', { taskName }))
  }
}

/** 继续任务；无法继续时如实提示 */
export async function resumeTaskWithFeedback (task, { taskStore, msg, t, taskName }) {
  try {
    const res = await taskStore.resumeTask(task)
    resumeFeedback(res, { taskName, msg, t })
  } catch (e) {
    msg.error(t('task.resume-task-fail', { taskName }))
  }
}

/**
 * 创建单条/批量删除流程。
 *
 * @param {object} deps
 * @param {object} deps.api
 * @param {object} deps.taskStore
 * @param {() => object} deps.getPreferenceConfig 返回当前偏好配置
 * @param {object} deps.msg 消息提示器
 * @param {Function} deps.t i18n 翻译函数
 */
export function createTaskRemover ({ api, taskStore, getPreferenceConfig, msg, t }) {
  const removeFiles = (task) => deleteTaskFiles(task, getPreferenceConfig() || {}, {
    onError: (taskName) => msg.error(`删除文件失败: ${taskName}`)
  })

  async function removeTaskItem (task, taskName) {
    try {
      await taskStore.removeTask(task)
      msg.success(t('task.delete-task-success', { taskName }))
    } catch ({ code }) {
      if (code === 1) {
        msg.error(t('task.delete-task-fail', { taskName }))
      }
    }
  }

  async function removeTaskRecordItem (task, taskName) {
    try {
      await taskStore.removeTaskRecord(task)
      msg.success(t('task.remove-record-success', { taskName }))
    } catch ({ code }) {
      if (code === 1) {
        msg.error(t('task.remove-record-fail', { taskName }))
      }
    }
  }

  async function removeTask (task, taskName, isRemoveWithFiles = false) {
    if (task && task.status === TASK_STATUS.MERGING) {
      clearTaskMergeTimers(task)
      await taskStore.removeFromMergingList(task)
      try { await taskStore.removeTask(task) } catch (e) {}
      if (isRemoveWithFiles) {
        await removeFiles(task)
      }
      await taskStore.fetchList()
      msg.success(t('task.delete-task-success', { taskName }))
      return
    }
    const taskForDeletion = isRemoveWithFiles
      ? await enrichTaskForDeletion(api, task)
      : task
    await taskStore.forcePauseTask(task)
      .finally(async () => {
        await removeTaskItem(task, taskName)
        if (isRemoveWithFiles) {
          await new Promise(resolve => setTimeout(resolve, 500))
          await removeFiles(taskForDeletion)
        }
      })
  }

  async function removeTaskRecord (task, taskName, isRemoveWithFiles = false) {
    if (task && task.status === TASK_STATUS.MERGING) {
      clearTaskMergeTimers(task)
      await taskStore.removeFromMergingList(task)
      try { await taskStore.removeTaskRecord(task) } catch (e) {}
      if (isRemoveWithFiles) {
        await removeFiles(task)
      }
      await taskStore.fetchList()
      msg.success(t('task.remove-record-success', { taskName }))
      return
    }
    const taskForDeletion = isRemoveWithFiles
      ? await enrichTaskForDeletion(api, task)
      : task
    await taskStore.forcePauseTask(task)
      .finally(async () => {
        await removeTaskRecordItem(task, taskName)
        if (isRemoveWithFiles) {
          await new Promise(resolve => setTimeout(resolve, 500))
          await removeFiles(taskForDeletion)
        }
      })
  }

  async function removeTaskItems (gids) {
    try {
      await taskStore.batchRemoveTask(gids)
      msg.success(t('task.batch-delete-task-success'))
    } catch ({ code }) {
      if (code === 1) {
        msg.error(t('task.batch-delete-task-fail'))
      }
    }
  }

  async function removeTasks (taskList, isRemoveWithFiles = false) {
    const mergingTasks = taskList.filter(task => task && task.status === TASK_STATUS.MERGING)
    const normalTasks = taskList.filter(task => task && task.status !== TASK_STATUS.MERGING)
    if (mergingTasks.length > 0) {
      for (const task of mergingTasks) {
        clearTaskMergeTimers(task)
        await taskStore.removeFromMergingList(task)
        try { await taskStore.removeTask(task) } catch (e) {}
        if (isRemoveWithFiles) {
          await removeFiles(task)
        }
      }
    }
    taskList = normalTasks
    if (taskList.length === 0) {
      await taskStore.fetchList()
      return
    }
    let taskListForDeletion = taskList
    if (isRemoveWithFiles) {
      taskListForDeletion = await Promise.all(taskList.map(async (task) => {
        return enrichTaskForDeletion(api, task, '[Lerxu] batch:')
      }))
    }
    const gids = taskList.map((task) => task.gid)
    taskStore.batchForcePauseTask(gids)
      .finally(async () => {
        await removeTaskItems(gids)
        if (isRemoveWithFiles) {
          await new Promise(resolve => setTimeout(resolve, 500))
          batchDeleteTaskFiles(taskListForDeletion, getPreferenceConfig() || {}, {
            onError: (count) => msg.error(`部分文件删除失败（${count}个）`)
          })
        }
      })
  }

  return {
    removeTask,
    removeTaskRecord,
    removeTasks,
    removeFiles
  }
}
