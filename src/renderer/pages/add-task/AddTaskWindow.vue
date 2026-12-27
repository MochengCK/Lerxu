<template>
  <el-config-provider :size="'small'">
    <div
      ref="windowRef"
      class="add-task-window"
      :class="{ 'has-custom-titlebar': showCustomTitlebar, 'has-mac-titlebar': isMac && !useCustomFrame }"
    >
      <div
        v-if="showTitlebar"
        class="add-task-titlebar"
        :class="{ 'is-mac-inset': isMac && !useCustomFrame }"
      >
        <span class="add-task-titlebar__title">{{ t('task.new-task') }}</span>
        <!-- 任务类型导航由 AddTask 经 Teleport 挂载到这里并居中
             （Windows/Linux 自定义标题栏与 macOS 原生 hiddenInset 标题栏共用） -->
        <div
          v-if="showTitlebar"
          id="add-task-titlebar-nav"
          class="add-task-titlebar__nav"
        ></div>
        <div v-if="showWindowButtons" class="add-task-titlebar__actions">
          <button
            type="button"
            class="add-task-titlebar__btn"
            :aria-label="t('window.minimize')"
            @click="minimizeWindow"
          >
            <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true">
              <line x1="2" y1="6" x2="10" y2="6" fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="1.25" />
            </svg>
          </button>
          <button
            type="button"
            class="add-task-titlebar__btn is-close"
            :aria-label="t('window.close')"
            @click="closeWindow"
          >
            <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true">
              <line x1="2.5" y1="2.5" x2="9.5" y2="9.5" fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="1.25" />
              <line x1="9.5" y1="2.5" x2="2.5" y2="9.5" fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="1.25" />
            </svg>
          </button>
        </div>
      </div>
      <div class="add-task-window__body">
        <AddTask
          :key="payloadRevision"
          :type="addTaskType"
          @close="closeWindow"
        />
      </div>
    </div>
  </el-config-provider>
</template>

<script setup>
import { ref, computed, watchEffect, onMounted, onBeforeUnmount, nextTick } from 'vue'
import { ipcRenderer } from 'electron'
import { storeToRefs } from 'pinia'
import is from '@shared/platform'
import { getLangDirection } from '@shared/utils'
import { getLanguage } from '@shared/locales'
import { useI18n } from 'vue-i18n'
import themeTokens from '@/utils/themeTokens'
import { getSystemTheme } from '@/utils/native'
import { useAppStore, usePreferenceStore } from '@/store'
import AddTask from '@/components/Task/AddTask.vue'
import { windowAction, onAddTaskPayloadChange, resizeAddTaskWindow } from '@/utils/nativeBridge'
import { applyAddTaskPayload } from './applyPayload'

defineOptions({ name: 'AddTaskWindow' })

const { t, locale: i18nLocale } = useI18n()
const appStore = useAppStore()
const preferenceStore = usePreferenceStore()
const { addTaskType } = storeToRefs(appStore)
const { config } = storeToRefs(preferenceStore)

const isMac = is.macOS()
const payloadRevision = ref(0)
const systemTheme = ref(getSystemTheme())
const windowRef = ref(null)
// Windows / Linux 固定使用自定义标题栏（frameless）；macOS 只在显式配置时
// 切自定义标题栏，默认仍是原生 hiddenInset 红绿灯
const useCustomFrame = computed(() => !isMac || !!config.value.hideAppMenu)
const showCustomTitlebar = computed(() => useCustomFrame.value)
const showWindowButtons = computed(() => useCustomFrame.value)
const showTitlebar = computed(() => isMac || useCustomFrame.value)

const locale = computed(() => config.value.locale || 'en-US')
const direction = computed(() => getLangDirection(locale.value))
const effectiveTheme = computed(() => themeTokens.resolveTheme(config.value.theme, systemTheme.value))

watchEffect(() => {
  const lng = getLanguage(locale.value)
  if (i18nLocale.value !== lng) {
    i18nLocale.value = lng
  }
  document.title = t('task.new-task')
  document.documentElement.className = [
    `theme-${effectiveTheme.value}`,
    `i18n-${locale.value}`,
    `dir-${direction.value}`
  ].join(' ')
})

function closeWindow () {
  windowAction('close').catch(() => {})
}

function minimizeWindow () {
  windowAction('minimize').catch(() => {})
}

// --- 按内容自适应高度 ---
// 窗口宽度固定，高度由这里量出「标题栏 + 弹窗内边距 + 表单自然高度 + 页脚」
// 后交给主进程设置。不能用滚动容器的 scrollHeight：窗口较高时它会等于可视高度，
// 内容变矮时窗口就缩不回去。这里直接量表单自身高度，并把折叠到表单外的首/末
// 子元素外边距补回来。
let resizeObserver = null
let mutationObserver = null
let observedTargets = []
let measureRaf = 0
let lastSentHeight = 0

function measureNaturalHeight (root) {
  const titlebar = root.querySelector('.add-task-titlebar')
  const dialog = root.querySelector('.add-task-dialog')
  const scroll = root.querySelector('.add-task-dialog__scroll')
  const form = scroll ? scroll.querySelector(':scope > .el-form') : null
  const footer = root.querySelector('.add-task-dialog > .dialog-footer')
  if (!dialog || !scroll || !form || !footer) {
    return 0
  }
  const dialogStyle = getComputedStyle(dialog)
  const scrollStyle = getComputedStyle(scroll)
  const formStyle = getComputedStyle(form)
  const formHeight = form.getBoundingClientRect().height
  if (formHeight <= 0) {
    return 0
  }
  let extra = 0
  const first = form.firstElementChild
  const last = form.lastElementChild
  if (first) {
    extra += Math.max(0, parseFloat(getComputedStyle(first).marginTop) || 0)
  }
  if (last) {
    extra += Math.max(0, parseFloat(getComputedStyle(last).marginBottom) || 0)
  }
  extra += Math.max(0, parseFloat(formStyle.marginTop) || 0)
  extra += Math.max(0, parseFloat(formStyle.marginBottom) || 0)
  const scrollPadding = (parseFloat(scrollStyle.paddingTop) || 0) + (parseFloat(scrollStyle.paddingBottom) || 0)
  const titleHeight = titlebar ? titlebar.getBoundingClientRect().height : 0
  const footerHeight = footer.getBoundingClientRect().height
  const total = titleHeight
    + (parseFloat(dialogStyle.paddingTop) || 0)
    + (parseFloat(dialogStyle.paddingBottom) || 0)
    + formHeight + extra + scrollPadding
    + footerHeight
  return Math.ceil(total)
}

function measureAndResize () {
  const root = windowRef.value
  if (!root) {
    return
  }
  const height = measureNaturalHeight(root)
  if (height > 0 && Math.abs(height - lastSentHeight) >= 1) {
    lastSentHeight = height
    resizeAddTaskWindow({ height }).catch(() => {})
  }
}

function scheduleMeasure () {
  if (measureRaf) {
    return
  }
  measureRaf = requestAnimationFrame(() => {
    measureRaf = 0
    measureAndResize()
  })
}

function syncResizeTargets () {
  const root = windowRef.value
  if (!root || !resizeObserver) {
    return
  }
  const targets = [
    root.querySelector('.add-task-titlebar'),
    root.querySelector('.add-task-dialog__scroll > .el-form'),
    root.querySelector('.add-task-dialog > .dialog-footer')
  ].filter(Boolean)
  const same = targets.length === observedTargets.length && targets.every((el, i) => el === observedTargets[i])
  if (same) {
    return
  }
  resizeObserver.disconnect()
  observedTargets = targets
  targets.forEach((el) => resizeObserver.observe(el))
}

function startContentObservers () {
  const root = windowRef.value
  if (!root || typeof ResizeObserver === 'undefined') {
    return
  }
  resizeObserver = new ResizeObserver(() => scheduleMeasure())
  mutationObserver = new MutationObserver(() => {
    syncResizeTargets()
    scheduleMeasure()
  })
  mutationObserver.observe(root, { childList: true, subtree: true })
  syncResizeTargets()
  scheduleMeasure()
}

function stopContentObservers () {
  if (measureRaf) {
    cancelAnimationFrame(measureRaf)
    measureRaf = 0
  }
  if (resizeObserver) {
    resizeObserver.disconnect()
    resizeObserver = null
  }
  if (mutationObserver) {
    mutationObserver.disconnect()
    mutationObserver = null
  }
  observedTargets = []
}

let stopPayload = null

function handleCommand (_event, command, ...args) {
  const data = args[0] || {}
  if (command === 'application:update-theme' && data.theme) {
    preferenceStore.updateAppTheme(data.theme)
  } else if (command === 'application:update-system-theme' && data.theme) {
    systemTheme.value = data.theme
  } else if (command === 'application:update-locale' && data.locale) {
    preferenceStore.updateAppLocale(data.locale)
  }
}

function handleSyncTheme (_event, data) {
  if (data && data.theme) preferenceStore.updateAppTheme(data.theme)
}

function handleSyncLocale (_event, data) {
  if (data && data.locale) preferenceStore.updateAppLocale(data.locale)
}

function handleAddTaskPayload (payload) {
  const rawType = `${(payload && payload.type) || ''}`
  const incomingType = rawType === 'torrent' || rawType === 'sftp' ? rawType : 'uri'
  const incomingUrl = payload && typeof payload.url === 'string' ? payload.url.trim() : ''
  const currentType = `${addTaskType.value || ''}`
  // 窗口已处于链接任务表单时，再次收到链接（浏览器连续点多个下载链接）
  // 沿用旧弹窗行为：追加到现有输入框，不清空已填内容、不重挂载组件
  if (incomingType === 'uri' && currentType === 'uri' && incomingUrl) {
    if (payload.options && typeof payload.options === 'object') {
      appStore.updateAddTaskOptions(payload.options)
    }
    appStore.updateAddTaskUrl(incomingUrl)
    return
  }
  applyAddTaskPayload(appStore, payload)
  // 重新挂载表单，让新建任务组件按新载荷重跑初始化
  payloadRevision.value++
}

onMounted(() => {
  stopPayload = onAddTaskPayloadChange((payload) => {
    handleAddTaskPayload(payload)
  })
  // 监听已就绪：通知主进程补发窗口加载期间排队的载荷
  ipcRenderer.invoke('add-task:ready').catch(() => {})
  ipcRenderer.on('command', handleCommand)
  ipcRenderer.on('sync-theme', handleSyncTheme)
  ipcRenderer.on('sync-locale', handleSyncLocale)
  nextTick(() => {
    startContentObservers()
  })
})

// 载荷切换后表单会按 key 重新挂载：等下一帧重新绑定观察目标并量高
watchEffect((onCleanup) => {
  // 读取 payloadRevision 建立依赖
  const revision = payloadRevision.value
  if (!revision) {
    return
  }
  const timer = setTimeout(() => {
    syncResizeTargets()
    scheduleMeasure()
  }, 0)
  onCleanup(() => clearTimeout(timer))
})

onBeforeUnmount(() => {
  stopContentObservers()
  if (stopPayload) {
    stopPayload()
    stopPayload = null
  }
  ipcRenderer.removeListener('command', handleCommand)
  ipcRenderer.removeListener('sync-theme', handleSyncTheme)
  ipcRenderer.removeListener('sync-locale', handleSyncLocale)
})
</script>

<style lang="scss">
html,
body,
#root {
  width: 100%;
  height: 100%;
  margin: 0;
  padding: 0;
  overflow: hidden;
}

body {
  background: var(--lc-bg-dialog, #ffffff);
  color: var(--lc-dialog-text, #606266);
}

.add-task-window {
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  min-height: 0;
  overflow: hidden;
  background: var(--lc-bg-dialog, #ffffff);
}

.add-task-titlebar {
  position: relative;
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  gap: 8px;
  height: 40px;
  padding: 0 8px 0 12px;
  box-sizing: border-box;
  background: var(--lc-bg-dialog, #ffffff);
  -webkit-app-region: drag;
  user-select: none;
}

.add-task-titlebar.is-mac-inset {
  /* macOS 原生标题栏（hiddenInset）：左上角是红绿灯，标题与其他独立窗口
     （进度窗口、下载完成窗口）一致靠右对齐，而不是紧跟在红绿灯右侧靠左 */
  justify-content: flex-end;
  padding: 0 16px 0 78px;

  .add-task-titlebar__title {
    flex: 0 1 auto;
    text-align: right;
  }
}

.add-task-titlebar__title {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 13px;
  font-weight: 600;
  letter-spacing: .01em;
  line-height: 1.25;
  color: var(--lc-dialog-title, #303133);
}

/* 标题栏中间的任务类型导航挂载点：绝对居中，不参与拖拽区，可点击 */
.add-task-titlebar__nav {
  position: absolute;
  top: 0;
  bottom: 0;
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  align-items: center;
  justify-content: center;
  -webkit-app-region: no-drag;
}

.add-task-titlebar__actions {
  display: flex;
  align-items: center;
  gap: 6px;
  flex: 0 0 auto;
  -webkit-app-region: no-drag;
}

.add-task-titlebar__btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  padding: 0;
  border: none;
  border-radius: 8px;
  background: transparent;
  color: var(--lc-dialog-title, #303133);
  opacity: .72;
  cursor: pointer;
  transition: background-color .16s ease, opacity .16s ease;
}

.add-task-titlebar__btn svg {
  display: block;
}

.add-task-titlebar__btn:hover {
  background: rgba(0, 0, 0, 0.08);
  opacity: 1;
}

.theme-dark .add-task-titlebar__btn:hover {
  background: rgba(255, 255, 255, 0.1);
}

.add-task-window__body {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  overflow: hidden;
}

.add-task-window__body > .add-task-dialog {
  flex: 1 1 auto;
  min-width: 0;
  min-height: 0;
}
</style>
