<template>
  <div class="title-bar">
    <span class="title-text" id="titleText">{{ t('video-sniffer-add-format', '添加格式') }}</span>
    <div class="title-actions">
      <button class="title-btn title-btn--close" id="closeBtn" type="button" :aria-label="t('close', '关闭')" @click="closeWindow()">
        <svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" aria-hidden="true"><path d="M1.5 1.5l9 9M10.5 1.5l-9 9"/></svg>
      </button>
    </div>
  </div>

  <div class="container">
    <div class="form-item">
      <label class="form-label" id="formatLabel" for="formatInput">{{ t('video-sniffer-formats', '格式') }}</label>
      <input
        ref="formatInputRef"
        v-model="ui.format"
        type="text"
        id="formatInput"
        :placeholder="t('video-sniffer-format-placeholder', '输入格式（如 mp4）')"
        @keydown.enter.prevent="confirmFormat()"
        @keydown.esc.prevent="cancel()"
      >
    </div>
    <div class="button-group">
      <button class="button-secondary" id="cancelBtn" type="button" @click="cancel()">{{ t('cancel', '取消') }}</button>
      <button id="confirmBtn" type="button" @click="confirmFormat()">{{ t('confirm', '确定') }}</button>
    </div>
  </div>
</template>

<script setup>
import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { ui, t, start, stop, confirmFormat, cancel, closeWindow } from './controller.js'

const formatInputRef = ref(null)

onMounted(async () => {
  start()
  await nextTick()
  if (formatInputRef.value) {
    formatInputRef.value.focus()
  }
})

onBeforeUnmount(() => {
  stop()
})
</script>
