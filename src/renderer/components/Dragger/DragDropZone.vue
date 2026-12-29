<template>
  <div v-if="false"></div>
</template>

<script setup>
// 组件名用于全局/局部注册与 KeepAlive 缓存，保持稳定
defineOptions({ name: 'mo-dragger' })

import { onMounted, onBeforeUnmount } from 'vue'
import { useI18n } from 'vue-i18n'
import { webUtils } from 'electron'
import { createMsg } from '@/components/Msg'
import { ElMessage } from 'element-plus'
import { ADD_TASK_TYPE } from '@shared/constants'
import { isPlayableMedia } from '@shared/mediaKinds'
import { closeAddTaskWindow, openAddTaskWindow, openMediaPlayer } from '@/utils/nativeBridge'

const { t } = useI18n()
const msg = createMsg(ElMessage, { showClose: true })

const arrayBufferToBase64 = (buffer) => {
  const bytes = new Uint8Array(buffer)
  let binary = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk))
  }
  return btoa(binary)
}

let preventDefault = null
let onDragEnter = null
let onDragLeave = null
let onDrop = null

// 从拖拽数据里提取可下载链接（磁力 / 普通链接 / 电驴 / 迅雷等）。
// 浏览器拖链接时通常放在 text/uri-list（纯文本链接可能只在 text/plain）。
const readDroppedLinks = (dataTransfer) => {
  if (!dataTransfer) return ''
  let raw = ''
  try {
    raw = dataTransfer.getData('text/uri-list') || ''
  } catch (_) {}
  if (!raw) {
    try {
      raw = dataTransfer.getData('text/plain') || dataTransfer.getData('text') || ''
    } catch (_) {}
  }
  if (!raw) return ''
  const links = `${raw}`
    .split(/\r?\n/)
    .map(line => line.trim())
    .filter(line => line && !line.startsWith('#'))
    .filter(line => /^(magnet:|thunder:|ed2k:\/\/|https?:\/\/|s?ftp:\/\/)/i.test(line))
  return links.join('\n')
}

// 拖入的可播放文件 → 磁盘绝对路径。
// Electron 32+ 已移除 File.path，必须走 webUtils.getPathForFile；
// 旧字段只作兼容兜底。
const droppedFilePath = (file) => {
  if (!file) return ''
  try {
    const filePath = webUtils.getPathForFile(file)
    if (filePath) return filePath
  } catch (_) {}
  try {
    return file.path ? `${file.path}` : ''
  } catch (_) {
    return ''
  }
}

// dragenter 阶段只能看到 MIME / 文件名（拿不到文件完整路径），先判断是不是媒体，
// 是的话不要预开种子任务窗，等 drop 直接交给播放器。
const looksLikePlayableDrag = (dataTransfer) => {
  try {
    const items = Array.from((dataTransfer && dataTransfer.items) || [])
    return items.some((item) => {
      if (!item || item.kind !== 'file') return false
      if (/^(video|audio)\//i.test(`${item.type || ''}`)) return true
      try {
        const file = typeof item.getAsFile === 'function' ? item.getAsFile() : null
        return !!(file && isPlayableMedia(file.name || droppedFilePath(file)))
      } catch (_) {
        return false
      }
    })
  } catch (_) {
    return false
  }
}

onMounted(() => {
  preventDefault = ev => ev.preventDefault()
  let count = 0
  // 独立的新建任务窗口不随拖离自动关闭：拖入时打开一次，后续拖拽复用
  let openedByDrag = false
  let preopenedAddTaskPromise = null

  onDragEnter = (ev) => {
    // 仅文件拖拽在 dragenter 时预开「种子任务」窗口拿到即时反馈；
    // 可播放媒体文件不预开，等 drop 直接打开播放器；链接（磁力等文本）要等
    // drop 拿到内容后按类型打开对应任务页
    const types = Array.from((ev && ev.dataTransfer && ev.dataTransfer.types) || [])
    const hasFiles = types.includes('Files')
    if (hasFiles && count === 0 && !openedByDrag) {
      openedByDrag = true
      if (!looksLikePlayableDrag(ev && ev.dataTransfer)) {
        preopenedAddTaskPromise = openAddTaskWindow({ type: ADD_TASK_TYPE.TORRENT }).catch(() => null)
      }
    }
    count++
  }

  onDragLeave = () => {
    count--
    if (count <= 0) {
      count = 0
      // 拖离后预开窗口已不归本次拖拽管，下次 drop 不能再把它当成刚创建的关掉
      preopenedAddTaskPromise = null
    }
  }

  onDrop = async (ev) => {
    // 阻止浏览器/Electron 默认的拖放行为（拖入链接时直接导航），
    // 否则磁力等链接可能被默认处理或导致页面跳走
    if (ev && typeof ev.preventDefault === 'function') {
      ev.preventDefault()
    }
    count = 0
    openedByDrag = false
    const pendingAddTask = preopenedAddTaskPromise
    preopenedAddTaskPromise = null

    const dataTransfer = ev && ev.dataTransfer
    const droppedFiles = [...((dataTransfer && dataTransfer.files) || [])]
    const torrentFiles = droppedFiles.filter(item => /\.torrent$/i.test(item.name))
    if (torrentFiles.length) {
      try {
        const torrents = []
        for (const item of torrentFiles) {
          const buffer = await item.arrayBuffer()
          torrents.push({ name: item.name, dataURL: arrayBufferToBase64(buffer) })
        }
        await openAddTaskWindow({ type: ADD_TASK_TYPE.TORRENT, torrents })
      } catch (err) {
        console.warn('[Lerxu] Failed to hand dropped torrents to add task window:', err)
      }
      return
    }

    // 直接拖入可播放的视频/音频文件：自动用内置播放器打开
    const mediaFile = droppedFiles.find(item => isPlayableMedia((item && item.name) || ''))
    if (mediaFile) {
      // 若 dragenter 时已预开了种子任务窗（MIME 信息不全等导致没提前识别），
      // 且它确实是这次拖拽新建的，关掉它，避免留给用户一个空的新建任务窗
      if (pendingAddTask) {
        try {
          const opened = await pendingAddTask
          if (opened && opened.created) {
            await closeAddTaskWindow().catch(() => {})
          }
        } catch (_) {}
      }
      const filePath = droppedFilePath(mediaFile)
      if (!filePath) {
        msg.error(t('task.drop-play-failed'))
        return
      }
      const name = mediaFile.name || filePath.split(/[\\/]/).pop() || ''
      try {
        const res = await openMediaPlayer({
          path: filePath,
          name,
          size: Number(mediaFile.size) || 0,
          gid: '',
          downloading: false,
          bt: false,
          fileOffset: 0
        })
        if (!res || !res.ok) {
          console.warn('[Lerxu] 打开拖入的媒体文件失败:', res && res.error)
          msg.error(t('task.drop-play-failed'))
        }
      } catch (err) {
        console.warn('[Lerxu] 打开拖入的媒体文件失败:', err && err.message ? err.message : err)
        msg.error(t('task.drop-play-failed'))
      }
      return
    }

    // 拖入磁力链接等文本链接：打开新建任务窗口并切到链接任务页，自动填入链接
    const droppedLinks = readDroppedLinks(dataTransfer)
    if (droppedLinks) {
      try {
        await openAddTaskWindow({ type: ADD_TASK_TYPE.URI, url: droppedLinks })
      } catch (err) {
        console.warn('[Lerxu] Failed to hand dropped links to add task window:', err)
      }
      return
    }

    msg.error(t('task.select-torrent'))
  }

  document.addEventListener('dragover', preventDefault)
  document.body.addEventListener('dragenter', onDragEnter)
  document.body.addEventListener('dragleave', onDragLeave)
  document.body.addEventListener('drop', onDrop)
})

onBeforeUnmount(() => {
  document.removeEventListener('dragover', preventDefault)
  document.body.removeEventListener('dragenter', onDragEnter)
  document.body.removeEventListener('dragleave', onDragLeave)
  document.body.removeEventListener('drop', onDrop)
})
</script>
