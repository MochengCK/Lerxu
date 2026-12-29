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
import { openAddTaskWindow, openMediaPlayer } from '@/utils/nativeBridge'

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


onMounted(() => {
  preventDefault = ev => ev.preventDefault()

  onDrop = async (ev) => {
    // 阻止浏览器/Electron 默认的拖放行为（拖入链接时直接导航），
    // 否则磁力等链接可能被默认处理或导致页面跳走
    if (ev && typeof ev.preventDefault === 'function') {
      ev.preventDefault()
    }

    const dataTransfer = ev && ev.dataTransfer
    const droppedFiles = [...((dataTransfer && dataTransfer.files) || [])]
    // 种子文件只在用户松开（drop）后才打开新建任务弹窗，拖入悬停阶段保持安静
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
  document.body.addEventListener('drop', onDrop)
})

onBeforeUnmount(() => {
  document.removeEventListener('dragover', preventDefault)
  document.body.removeEventListener('drop', onDrop)
})
</script>
