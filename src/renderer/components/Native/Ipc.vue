<template>
  <div v-if="false"></div>
</template>

<script setup>
// 组件名用于全局/局部注册与 KeepAlive 缓存，保持稳定
defineOptions({ name: 'mo-ipc' })

import { onMounted, onBeforeUnmount } from 'vue'
import { ipcRenderer } from 'electron'
import { commands } from '@/components/CommandManager/instance'

let _commandHandler = null

const bindIpcEvents = () => {
  _commandHandler = (event, command, ...args) => {
    commands.execute(command, ...args)
  }
  ipcRenderer.on('command', _commandHandler)
}

const unbindIpcEvents = () => {
  if (_commandHandler) {
    ipcRenderer.removeListener('command', _commandHandler)
    _commandHandler = null
  }
}

onMounted(() => {
  bindIpcEvents()
})

onBeforeUnmount(() => {
  unbindIpcEvents()
})
</script>
