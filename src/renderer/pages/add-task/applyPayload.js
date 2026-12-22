import { ADD_TASK_TYPE } from '@shared/constants'
import { buildFileList } from '@shared/utils'

/**
 * 把主进程传来的种子文件（base64）还原成 SelectTorrent 期望的 el-upload 文件列表。
 */
export function buildTorrentFileList (torrents = []) {
  const fileList = []
  ;(Array.isArray(torrents) ? torrents : []).forEach((item) => {
    if (!item) return
    const name = `${(typeof item === 'object' && item.name) || ''}` || 'task.torrent'
    const dataURL = typeof item === 'string'
      ? item
      : `${item.dataURL || item.dataUrl || ''}`
    if (!dataURL) return
    try {
      const byteString = atob(dataURL)
      const bytes = new Uint8Array(byteString.length)
      for (let i = 0; i < byteString.length; i++) {
        bytes[i] = byteString.charCodeAt(i)
      }
      const blob = new Blob([bytes], { type: 'application/x-bittorrent' })
      const file = new File([blob], name, { type: 'application/x-bittorrent' })
      fileList.push(...buildFileList(file))
    } catch (_) { }
  })
  return fileList
}

/**
 * 把一份新建任务窗口载荷写入该窗口自己的 Pinia store：
 * 表单初始化（initTaskForm）和 SelectTorrent 都直接读这些状态。
 */
export function applyAddTaskPayload (appStore, payload) {
  if (!appStore || !payload) return
  const rawType = `${payload.type || ''}`
  const type = rawType === 'torrent' || rawType === 'sftp' ? rawType : ADD_TASK_TYPE.URI
  // 复用的窗口里保留着上一次的输入：先清空再灌入本次载荷
  appStore.updateAddTaskUrl('')
  appStore.updateAddTaskTorrents([])
  appStore.resetAddTaskOptions()
  appStore.changeAddTaskType(type)
  if (payload.options && typeof payload.options === 'object') {
    appStore.updateAddTaskOptions(payload.options)
  }
  if (typeof payload.url === 'string' && payload.url) {
    appStore.updateAddTaskUrl(payload.url)
  }
  if (Array.isArray(payload.torrents)) {
    appStore.addTaskAddTorrents({ fileList: buildTorrentFileList(payload.torrents) })
  }
}
