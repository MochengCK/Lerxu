import api from '@/api'
import { TASK_STATUS } from '@shared/constants'
import { intersection } from '@shared/utils'
import { applyDateFilter } from '@/utils/taskStoreHelpers'
import taskHistory from '@/api/TaskHistory'
import { ensureTaskFilesFallback } from '@/api/taskHelpers'
import { usePreferenceStore } from './preference'

// 非「全部」列表时，侧边栏计数用的全量任务列表刷新间隔（毫秒）。
// 每秒单独再拉一次全量（tellActive+tellWaiting+tellStopped 全字段）
// 会让引擎与渲染进程负担翻倍，而它只影响侧边栏计数与待选择扫描
const ALL_LIST_REFRESH_INTERVAL = 3000
let _lastAllListFetchAt = 0

/**
 * 拉取当前分类的任务列表，并同步历史、日期过滤、选择集、优先级缓存与全量计数列表。
 * 状态容器仍是 Pinia store，这里只搬流程，`store` 即 store 实例。
 */
export function fetchTaskList (store) {
  const params = { type: store.currentList }

  return api.fetchTaskList(params)
    .then((data) => {
      try {
        const now = Date.now()
        data.forEach(task => {
          const gid = task && task.gid ? `${task.gid}` : ''
          if (!gid) return
          // 检查是否为元数据任务 - 这些任务不应该保存到历史记录
          const taskName = task && task.name ? `${task.name}` : ''
          const isMetadataTask = taskName.startsWith('[METADATA]')
          if (isMetadataTask) return
          // 引擎探测到的断点续传能力随任务历史持久化：只写实际的
          // true/false（null = 还没探测到，见 TaskHistory.setAcceptsRanges）
          taskHistory.setAcceptsRanges(gid, task.acceptsRanges, task)
          const status = `${task.status || ''}`
          if (![TASK_STATUS.ACTIVE, TASK_STATUS.WAITING, TASK_STATUS.PAUSED].includes(status)) return
          const hasSavedAt = task.savedAt != null && Number(task.savedAt) > 0
          const hasCreatedAt = task.createdAt != null && Number(task.createdAt) > 0
          if (!hasSavedAt && !hasCreatedAt) {
            taskHistory.updateTask(gid, { createdAt: now }, task)
            task.createdAt = now
          }
        })
      } catch (e) {}

      // 应用日期过滤；对引擎尚未解析文件路径的任务（稍后下载等）补兜底文件名/路径
      const filteredData = applyDateFilter(data, store.filterDate).map(ensureTaskFilesFallback)

      store.UPDATE_TASK_LIST(filteredData)
      // 首屏遮罩据此关闭（只置一次，避免每轮触发依赖）
      if (!store.listLoaded) {
        store.listLoaded = true
      }

      const { selectedGidList } = store
      const gids = filteredData.map((task) => task.gid)
      store.UPDATE_SELECTED_GID_LIST(intersection(selectedGidList, gids))

      try {
        const saved = (usePreferenceStore() && usePreferenceStore().config && usePreferenceStore().config.taskPriorities) || {}
        const mapping = {}
        filteredData.forEach(task => {
          const dir = task.dir || ''
          let base = ''
          try {
            const fp = task.files && task.files[0] && (task.files[0].path || '')
            base = fp ? fp.split(/[\\/]/).pop() : ''
          } catch (_) {}
          if (dir && base) {
            const key = `${dir}|${base}`
            if (saved[key] != null) {
              mapping[task.gid] = Number(saved[key]) || 0
            }
          }
        })
        if (Object.keys(mapping).length > 0) {
          store.UPDATE_TASK_PRIORITIES(mapping)
        }
      } catch (e) {}

      store.PRUNE_TASK_CACHES({ gids, keepGids: [store.currentTaskGid] })

      // 更新全量任务列表（用于侧边栏计数，不受 currentList 影响）
      if (store.currentList === 'all') {
        store.UPDATE_ALL_TASK_LIST(filteredData)
      } else if (Date.now() - _lastAllListFetchAt >= ALL_LIST_REFRESH_INTERVAL) {
        _lastAllListFetchAt = Date.now()
        api.fetchTaskList({ type: 'all' })
          .then((allData) => {
            const allFiltered = applyDateFilter(allData, store.filterDate).map(ensureTaskFilesFallback)
            store.UPDATE_ALL_TASK_LIST(allFiltered)
          })
          .catch(() => {})
      }
    })
    .catch(() => {
      // 引擎启动 / 断线重连窗口内的失败由下一轮轮询自动重试。
      // 这里兜住 changeCurrentList / 分类切换等 fire-and-forget 调用方，
      // 避免 "fetch failed" 变成未捕获的 Promise rejection（控制台红字）。
    })
}
