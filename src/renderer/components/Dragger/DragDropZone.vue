<template>
  <div v-if="false"></div>
</template>

<script setup>
// Options API 父组件通过 [Dragger.name]: Dragger 注册，必须有 name
defineOptions({ name: 'mo-dragger' })

import { onMounted, onBeforeUnmount } from 'vue'
import i18n from '@/plugins/i18n' // vue-i18n legacy 模式下 useI18n() 会抛错，直接用共享实例
import { createMsg } from '@/components/Msg'
import { ElMessage } from 'element-plus'
import { ADD_TASK_TYPE } from '@shared/constants'
import { openAddTaskWindow } from '@/utils/nativeBridge'

const { t } = i18n.global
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

onMounted(() => {
  preventDefault = ev => ev.preventDefault()
  let count = 0
  // 独立的新建任务窗口不随拖离自动关闭：拖入时打开一次，后续拖拽复用
  let openedByDrag = false

  onDragEnter = (ev) => {
    // 仅文件拖拽在 dragenter 时预开「种子任务」窗口拿到即时反馈；
    // 链接（磁力等文本）要等 drop 拿到内容后按类型打开对应任务页
    const types = Array.from((ev && ev.dataTransfer && ev.dataTransfer.types) || [])
    const hasFiles = types.includes('Files')
    if (hasFiles && count === 0 && !openedByDrag) {
      openedByDrag = true
      openAddTaskWindow({ type: ADD_TASK_TYPE.TORRENT }).catch(() => {})
    }
    count++
  }

  onDragLeave = () => {
    count--
    if (count <= 0) {
      count = 0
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

    const dataTransfer = ev && ev.dataTransfer
    const torrentFiles = [...((dataTransfer && dataTransfer.files) || [])]
      .filter(item => /\.torrent$/i.test(item.name))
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
