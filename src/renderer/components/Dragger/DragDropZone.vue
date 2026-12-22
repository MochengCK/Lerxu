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

onMounted(() => {
  preventDefault = ev => ev.preventDefault()
  let count = 0
  // 独立的新建任务窗口不随拖离自动关闭：拖入时打开一次，后续拖拽复用
  let openedByDrag = false

  onDragEnter = () => {
    if (count === 0 && !openedByDrag) {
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
    count = 0
    openedByDrag = false

    const torrentFiles = [...ev.dataTransfer.files]
      .filter(item => /\.torrent$/i.test(item.name))
    if (!torrentFiles.length) {
      msg.error(t('task.select-torrent'))
      return
    }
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
