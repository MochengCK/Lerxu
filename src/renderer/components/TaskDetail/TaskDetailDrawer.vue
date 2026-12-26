<template>
  <el-drawer
    :class="drawerClass"
    size="73.7%"
    v-if="gid"
    :with-header="true"
    :show-close="false"
    :destroy-on-close="true"
    v-model="drawerVisible"
    :before-close="handleClose"
    append-to-body
    @open="handleOpen"
    @opened="handleOpened"
    @closed="handleClosed"
  >
    <div class="task-detail-drawer-title">
        <div class="task-detail-nav-wrapper">
          <mo-segmented-slider
            ref="navSlider"
            class="task-detail-nav-bar"
            :value="activeTab"
            :options="navOptions"
            @change="handleTabChange"
          />
        <div class="task-detail-nav-actions">
          <el-input
            v-if="activeTab === 'peers' && isBT"
            v-model="peerSearch"
            size="small"
            class="task-detail-peer-search"
            :placeholder="t('task.peers-search')"
            clearable
          />
          <button type="button" class="task-detail-close" aria-label="Close" @click="handleClose">
            <mo-hover-tip :content="t('task.close-task-detail')" placement="bottom">
              <mo-icon name="task-detail-close" width="16" height="16" />
            </mo-hover-tip>
          </button>
        </div>
      </div>
    </div>
    <div class="task-detail-content">
      <div v-show="activeTab === 'general'">
        <mo-task-general :task="task" />
      </div>
      <div v-show="activeTab === 'activity'">
        <TaskActivity ref="taskGraphic" :task="task" />
      </div>
      <div v-show="activeTab === 'trackers'" v-if="isBT" class="task-detail-pane">
        <mo-task-trackers :task="task" />
      </div>
      <div v-show="activeTab === 'peers'" v-if="isBT" class="task-detail-pane">
        <TaskPeers ref="taskPeers" :peers="displayPeers" :task="task" :search-text="peerSearch" />
      </div>
      <div v-show="activeTab === 'sources'" v-if="isEd2k" class="task-detail-pane">
        <TaskEd2kSources ref="taskSources" :peers="displayPeers" :task="task" />
      </div>
      <div v-show="activeTab === 'files'" class="task-detail-pane">
        <TaskFiles
          ref="detailFileList"
          mode="DETAIL"
          :files="fileList"
          :dir="task && task.dir ? `${task.dir}` : ''"
          :gid="task && task.gid ? `${task.gid}` : ''"
          :bt="isBT"
          @selection-change="handleSelectionChange"
          @confirm-selection="saveTaskFilesSelection"
        />
      </div>
      <div v-show="activeTab === 'connections'">
        <mo-task-connections :task="task" />
      </div>
    </div>
    <div class="task-detail-actions">
      <div class="action-wrapper action-wrapper-center">
        <mo-task-item-actions mode="DETAIL" :task="task" />
      </div>
    </div>
  </el-drawer>
</template>

<script setup>
import { ref, computed, reactive, watch, onMounted, onUnmounted, nextTick } from 'vue'
import { debounce } from '@shared/utils/object'

import is from '@shared/platform'
import {
  checkTaskIsBT,
  isEd2kTask,
  getFileName,
  getFileExtension
} from '@shared/utils'
import {
  EMPTY_STRING,
  NONE_SELECTED_FILES,
  SELECTED_ALL_FILES,
  TASK_STATUS
} from '@shared/constants'
import i18n from '@/plugins/i18n'
// mo-task-item-actions, mo-task-general, mo-task-trackers,
// mo-segmented-slider are globally registered in main.js
// TaskActivity/TaskPeers/TaskEd2kSources/TaskFiles 必须本地 import：
// 组件通过 ref 访问其 defineExpose 的实例方法（updateGraphicWidth /
// updateTableHeight / toggleSelection 等），defineAsyncComponent 包装器
// 不会透传实例方法。
import TaskActivity from './TaskActivity'
import TaskPeers from './TaskPeers'
import TaskEd2kSources from './TaskEd2kSources'
import TaskFiles from './TaskFiles'
import '@/components/Icons/task-detail-close'
import { ElMessage } from 'element-plus'
import { createMsg } from '@/components/Msg'
import { usePreferenceStore } from '@/store/preference'
import { useTaskStore } from '@/store/task'
import { storeToRefs } from 'pinia'

const { t } = i18n.global
const msg = createMsg(ElMessage, { showClose: true })

const props = defineProps({
  gid: {
    type: String
  },
  task: {
    type: Object
  },
  files: {
    type: Array,
    default: () => []
  },
  peers: {
    type: [Object, Array],
    default: () => ({ connected: [], attempting: [], banned: [], disconnected: [] })
  },
  visible: {
    type: Boolean,
    default: false
  }
})

defineOptions({ name: 'mo-task-detail' })

const preferenceStore = usePreferenceStore()
const taskStore = useTaskStore()
const { config: preferenceConfig } = storeToRefs(preferenceStore)

const cached = { files: [] }
const EMPTY_PEERS = { connected: [], attempting: [], banned: [], disconnected: [] }

// 已完成/失败/已移除的任务不再展示节点快照（以及全局封禁名单）：
// 任务结束后的节点与连接已全部断开，继续显示只会是上一轮轮询的残留。
const isTerminalStatus = computed(() => {
  const status = `${props.task?.status || ''}`
  return status === TASK_STATUS.COMPLETE || status === TASK_STATUS.ERROR || status === TASK_STATUS.REMOVED
})
const displayPeers = computed(() => (isTerminalStatus.value ? EMPTY_PEERS : props.peers))

const activeTab = ref('general')
const peerSearch = ref('')
const filesSelection = ref(EMPTY_STRING)
const selectionChangedCount = ref(0)
const statusHintTruncated = ref(false)
let resizeHandler = null
const drawerAnimationDone = ref(false)
const drawerVisible = ref(props.visible)

const taskGraphic = ref(null)
const taskPeers = ref(null)
const taskSources = ref(null)
const detailFileList = ref(null)
const detailStatusText = ref(null)
const navSlider = ref(null)

watch(() => props.visible, (val) => {
  drawerVisible.value = val
})

const taskDetailDefaultTransparentEnabled = computed(() => {
  const cfg = preferenceConfig.value || {}
  return cfg.taskDetailDefaultTransparent === undefined ? false : !!cfg.taskDetailDefaultTransparent
})

const taskDetailFrostedBlurValue = computed(() => {
  const cfg = preferenceConfig.value || {}
  const raw = Number(cfg.taskDetailFrostedBlur)
  return Number.isFinite(raw) ? Math.min(Math.max(raw, 0), 10) : 0
})

const shouldEnableBackdrop = computed(() => taskDetailDefaultTransparentEnabled.value && taskDetailFrostedBlurValue.value > 0)

const drawerClass = computed(() => {
  const base = 'panel task-detail-drawer'
  const mods = []
  if (shouldEnableBackdrop.value) mods.push('task-detail-drawer--backdrop')
  // 抽屉挂在 body 上，够不到 #app 的平台类，需自带平台标记
  // - mac：标题区作为拖拽带（见样式里的 task-detail-drawer--mac）
  // - windows/linux：右上角是自绘窗口控制按钮，需在标题行右侧预留空间
  if (is.macOS()) mods.push('task-detail-drawer--mac')
  else if (is.windows() || is.linux()) mods.push('task-detail-drawer--custom-titlebar')
  return [base, ...mods].join(' ')
})

const isBT = computed(() => checkTaskIsBT(props.task))
const isEd2k = computed(() => isEd2kTask(props.task))

const navTabs = computed(() => {
  const tabs = ['general', 'activity']
  if (isBT.value) tabs.push('trackers', 'peers')
  if (isEd2k.value) tabs.push('sources')
  tabs.push('files', 'connections')
  return tabs
})

const navOptions = computed(() => {
  const labelMap = {
    general: t('task.task-detail-general'),
    activity: t('task.task-detail-activity'),
    trackers: t('task.task-detail-trackers'),
    peers: t('task.task-detail-peers'),
    sources: t('task.task-detail-sources'),
    files: t('task.task-detail-files'),
    connections: t('task.task-detail-connections')
  }
  return navTabs.value.map(tab => ({ value: tab, label: labelMap[tab] || tab }))
})

const statusHintText = computed(() => {
  const task = props.task || {}
  if (!task) return ''
  const raw = `${task.statusHint || ''}`.trim()
  if (!raw) return ''
  if (raw.startsWith('task.')) return t(raw)
  return raw
})

const fileList = computed(() => {
  const task = props.task || {}
  const cfg = preferenceConfig.value || {}
  const suffix = cfg.downloadingFileSuffix || ''
  const completedStatuses = [TASK_STATUS.COMPLETE, TASK_STATUS.ERROR, TASK_STATUS.REMOVED]
  const shouldStripSuffix = !!(suffix && !isBT.value && completedStatuses.includes(task.status))
  const result = props.files.map((item) => {
    const rawName = getFileName(item.path)
    const name = shouldStripSuffix && rawName && rawName.endsWith(suffix)
      ? rawName.slice(0, -suffix.length)
      : rawName
    const extension = getFileExtension(name)
    return {
      idx: Number(item.index),
      // 引擎原生协议 selected 为布尔，aria2 兼容协议为 'true'/'false' 字符串
      selected: item.selected === 'true' || item.selected === true,
      path: item.path,
      name,
      extension: extension ? `.${extension}` : '',
      length: parseInt(item.length, 10),
      completedLength: item.completedLength
    }
  })
  syncCachedFiles(result)
  return cached.files
})

// 任务下载中 props.files 每秒刷新，而 el-table 的勾选状态依赖行对象引用，
// 因此不能重建数组/行对象，只能就地更新（数组引用与行对象引用都保持不变，
// el-table 不会清空勾选）。但行对象必须是响应式的：就地更新非响应式对象
// 不会触发单元格重渲染，表格内容看起来"不刷新"（需切换分类再切回才更新）。
function syncCachedFiles (result) {
  cached.files.length = result.length
  result.forEach((item, index) => {
    const row = cached.files[index]
    if (row && row.idx === item.idx) {
      Object.assign(row, item)
    } else {
      cached.files[index] = reactive(item)
    }
  })
}

const selectedFileList = computed(() => fileList.value.filter((item) => item.selected))

// Lifecycle
onMounted(() => {
  // 组件随抽屉开关整体挂载（Main.vue 的 v-if），挂载即代表本次打开，
  // 在这里同步顶部行位最可靠（el-drawer 首次以 v-model=true 挂载时不发 open 事件）
  syncTaskDetailNavTop()
  resizeHandler = debounce(() => {
    if (activeTab.value === 'activity' && taskGraphic.value) {
      taskGraphic.value.updateGraphicWidth()
    }
    updateNavIndicator()
  }, 250)
  window.addEventListener('resize', resizeHandler)
  nextTick(() => updateNavIndicator())
})

onUnmounted(() => {
  window.removeEventListener('resize', resizeHandler)
  if (resizeHandler && resizeHandler.cancel) {
    resizeHandler.cancel()
  }
  cached.files = []
})

// Watchers
watch(() => props.gid, () => {
  cached.files = []
  // 文件表启用了 row-key + reserve-selection（勾选按 idx 保留，不再随刷新丢失），
  // 切换任务时必须显式清空：否则上个任务勾选的 idx 会让新任务同 idx 文件误显示为已勾选
  if (detailFileList.value && detailFileList.value.clearSelection) {
    detailFileList.value.clearSelection()
  }
})

watch(statusHintText, () => {
  updateStatusTruncation()
})

watch(isBT, () => {
  nextTick(() => updateNavIndicator())
})

watch(isEd2k, () => {
  nextTick(() => updateNavIndicator())
})

// Methods
// 抽屉顶部控制行与任务视图控件行对齐：打开时实时量取主面板控件行的
// 实际位置写入 CSS 变量，macOS / Windows / Linux（含 Windows 自定义
// 标题栏的窗口按钮让位）都跟随同一份布局，抽屉里不再另抄一套平台算术。
function syncTaskDetailNavTop () {
  const row = document.querySelector('.panel-header.task-panel-header .task-actions')
  if (!row) return
  const top = Math.round(row.getBoundingClientRect().top)
  document.documentElement.style.setProperty('--task-detail-nav-top', `${top}px`)
}

function handleOpen () {
  drawerAnimationDone.value = false
}

function handleOpened () {
  const done = () => {
    drawerAnimationDone.value = true
    if (activeTab.value === 'peers' || activeTab.value === 'sources') {
      taskStore.toggleEnabledFetchPeers(true)
      if (activeTab.value === 'peers' && isBT.value && !isTerminalStatus.value && props.task && props.task.gid) {
        taskStore.fetchItemWithPeers(props.task.gid)
      }
    }
    if (activeTab.value === 'peers' && taskPeers.value) {
      setImmediate(() => {
        taskPeers.value.updateTableHeight()
      })
    }
    if (activeTab.value === 'sources' && taskSources.value) {
      setImmediate(() => {
        taskSources.value.updateTableHeight()
      })
    }
    if (activeTab.value === 'activity' && taskGraphic.value) {
      taskGraphic.value.updateGraphicWidth()
    }
    nextTick(() => updateNavIndicator())
  }
  if (typeof window !== 'undefined' && window.requestAnimationFrame) {
    window.requestAnimationFrame(() => window.requestAnimationFrame(done))
    return
  }
  setTimeout(done, 0)
}

function handleClose (done) {
  drawerAnimationDone.value = false
  taskStore.toggleEnabledFetchPeers(false)
  taskStore.hideTaskDetail()
  window.removeEventListener('resize', resizeHandler)
  if (resizeHandler && resizeHandler.cancel) {
    resizeHandler.cancel()
  }
  if (typeof done === 'function') {
    done()
  }
}

function handleClosed (done) {
  drawerAnimationDone.value = false
  taskStore.updateCurrentTaskGid(EMPTY_STRING)
  taskStore.updateCurrentTaskItem(null)
  resetTaskFilesSelection()
}

function updateStatusTruncation () {
  nextTick(() => {
    const el = detailStatusText.value
    if (!el || !el.scrollWidth || !el.clientWidth) {
      statusHintTruncated.value = false
      return
    }
    statusHintTruncated.value = el.scrollWidth > el.clientWidth
  })
}

function handleTabChange (tabName) {
  const prevTab = activeTab.value
  activeTab.value = tabName
  updateNavIndicator()
  switch (tabName) {
  case 'peers':
  case 'sources':
    taskStore.toggleEnabledFetchPeers(true)
    if (tabName === 'peers' && isBT.value && !isTerminalStatus.value && props.task && props.task.gid) {
      taskStore.fetchItemWithPeers(props.task.gid)
    }
    setImmediate(() => {
      const ref = tabName === 'sources' ? taskSources.value : taskPeers.value
      if (ref) {
        ref.updateTableHeight()
      }
    })
    break
  case 'activity':
    nextTick(() => {
      if (taskGraphic.value) {
        taskGraphic.value.updateGraphicWidth()
      }
    })
    break
  case 'files':
    setImmediate(() => {
      updateFilesListSelection()
    })
    break
  }
  if ((prevTab === 'peers' || prevTab === 'sources') && tabName !== 'peers' && tabName !== 'sources') {
    taskStore.toggleEnabledFetchPeers(false)
  }
}

function updateNavIndicator () {
  if (navSlider.value && navSlider.value.updateIndicator) {
    navSlider.value.updateIndicator()
  }
}

function updateFilesListSelection () {
  if (!detailFileList.value) return
  detailFileList.value.toggleSelection(selectedFileList.value)
  detailFileList.value.activeType = 'all'
}

function handleSelectionChange (val) {
  filesSelection.value = val
}

function resetTaskFilesSelection () {
  filesSelection.value = EMPTY_STRING
  selectionChangedCount.value = 0
  if (detailFileList.value) {
    detailFileList.value.hideConfirm()
  }
}

function saveTaskFilesSelection () {
  const { gid, filesSelection: fs } = { gid: props.gid, filesSelection: filesSelection.value }
  if (fs === NONE_SELECTED_FILES) {
    msg.warning(t('task.select-at-least-one'))
    return
  }
  const options = {
    selectFile: fs !== SELECTED_ALL_FILES ? fs : EMPTY_STRING
  }
  taskStore.changeTaskOption({ gid, options })
}
</script>

<style lang="scss">
.el-drawer__wrapper:has(.task-detail-drawer) {
  overflow: visible !important;
}
.task-detail-default-transparent {
  .task-detail-drawer,
  .task-detail-drawer .el-drawer__header,
  .task-detail-drawer .el-drawer__body,
  .task-detail-content {
    background-color: transparent !important;
    background: transparent !important;
  }

  .task-detail-drawer {
    backdrop-filter: none;
    -webkit-backdrop-filter: none;

    .el-input__inner,
    .el-textarea__inner,
    .el-input-group__append,
    .el-input-group__prepend,
    .el-divider__text {
      background-color: transparent !important;
      background: transparent !important;
    }

    .el-table,
    .el-table__header-wrapper,
    .el-table__body-wrapper,
    .el-table__footer-wrapper,
    .el-table__fixed,
    .el-table__fixed-right,
    .el-table__fixed-header-wrapper,
    .el-table__fixed-body-wrapper,
    .el-table__fixed-footer-wrapper,
    .el-table__empty-block,
    .el-table__body,
    .el-table__header,
    .el-table tr,
    .el-table th,
    .el-table td {
      background-color: transparent !important;
      background: transparent !important;
    }

    .el-table::before,
    .el-table--border::after,
    .el-table__border-left-patch {
      background-color: transparent !important;
    }

    .mo-connections-summary,
    .graphic-box {
      background: transparent !important;
      background-color: transparent !important;
    }
  }

  .task-detail-drawer.task-detail-drawer--backdrop {
    backdrop-filter: blur(var(--task-detail-frosted-blur, 0px));
    -webkit-backdrop-filter: blur(var(--task-detail-frosted-blur, 0px));
  }
}

.theme-light.task-detail-default-transparent {
  .task-detail-drawer {
    background-color: rgba(255, 255, 255, var(--task-detail-frosted-alpha, 0)) !important;
    background: rgba(255, 255, 255, var(--task-detail-frosted-alpha, 0)) !important;
  }

  .task-detail-drawer {
    .el-form-item__label,
    .el-form-item__content,
    .form-static-value,
    .summary-label,
    .summary-value,
    .el-table,
    .el-table .cell,
    .el-table th,
    .el-table td {
      color: #000 !important;
    }

    .el-input__inner,
    .el-textarea__inner {
      color: #000 !important;
    }

    .el-input__inner::placeholder,
    .el-textarea__inner::placeholder {
      color: #606266 !important;
    }
  }
}

.theme-dark.task-detail-default-transparent {
  .task-detail-drawer {
    background-color: rgba(0, 0, 0, var(--task-detail-frosted-alpha, 0)) !important;
    background: rgba(0, 0, 0, var(--task-detail-frosted-alpha, 0)) !important;
  }

  .task-detail-drawer {
    .el-table,
    .el-table__header-wrapper,
    .el-table__body-wrapper,
    .el-table__footer-wrapper,
    .el-table__fixed,
    .el-table__fixed-right,
    .el-table__fixed-header-wrapper,
    .el-table__fixed-body-wrapper,
    .el-table__fixed-footer-wrapper,
    .el-table__empty-block,
    .el-table__body,
    .el-table__header,
    .el-table tr,
    .el-table th,
    .el-table td,
    .mo-connections-summary,
    .graphic-box {
      background-color: rgba(0, 0, 0, var(--task-detail-frosted-alpha, 0)) !important;
      background: rgba(0, 0, 0, var(--task-detail-frosted-alpha, 0)) !important;
    }
  }
}

.theme-light {
  .task-detail-drawer {
    .task-detail-hint,
    .task-detail-completion-time,
    .files-summary,
    .average-speed-samples,
    .mo-task-connections .mo-connections-empty,
    .mo-task-connections .mo-connections-loading,
    .mo-task-connections .mo-connections-summary .summary-label {
      color: #000 !important;
    }
  }
}

.theme-light.has-app-background-image:not(.task-detail-default-transparent) {
  .task-detail-drawer {
    background-color: var(--lc-bg-panel) !important;
    background: var(--lc-bg-panel) !important;
  }

  .task-detail-drawer {
    .el-form-item__label,
    .el-form-item__content,
    .form-static-value,
    .summary-label,
    .summary-value,
    .el-table,
    .el-table .cell,
    .el-table th,
    .el-table td {
      color: #000 !important;
    }

    .el-input__inner,
    .el-textarea__inner {
      color: #000 !important;
    }

    .el-input__inner::placeholder,
    .el-textarea__inner::placeholder {
      color: #606266 !important;
    }
  }

  .task-detail-drawer .el-drawer__header,
  .task-detail-drawer .el-drawer__body,
  .task-detail-content {
    background-color: transparent !important;
    background: transparent !important;
  }
}

.theme-dark.has-app-background-image:not(.task-detail-default-transparent) {
  .task-detail-drawer {
    background-color: var(--lc-bg-panel) !important;
    background: var(--lc-bg-panel) !important;
  }

  .task-detail-drawer .el-drawer__header,
  .task-detail-drawer .el-drawer__body,
  .task-detail-content {
    background-color: transparent !important;
    background: transparent !important;
  }
}

.task-detail-drawer {
  position: absolute !important;
  right: 8px !important;
  top: 8px !important;
  bottom: 8px !important;
  left: auto !important;
  min-width: 478px;
  height: auto !important;
  border-radius: 12px;
  box-shadow: 0 8px 32px rgba(0, 0, 0, 0.12);
  .el-drawer__header {
    padding: 0 !important;
    margin-bottom: 0 !important;
    /* 顶部控制行与任务视图控件行同高：--task-detail-nav-top 由组件在打开时
       实时量取主面板控件行位置写入（三平台通用，见 syncTaskDetailNavTop）。
       标题区自抽屉顶部 8px + 正文内边距 20px 之后起算，行内再下探 6px，
       因此偏移 = 变量 − 34px；兜底值 20px 对应 macOS / 原生标题栏布局。 */
    margin-top: calc(var(--task-detail-nav-top, 20px) - 34px);
  }
  .el-drawer__header > .el-drawer__title {
    width: 100%;
    display: block;
  }
  .el-drawer__body {
    position: relative;
    overflow: hidden;
    display: flex;
    flex-direction: column;
    /* 内容显示区左右留白收紧：正文两侧 20px→8px，
       叠加 .task-detail-content 的 4px 后内容距抽屉边缘 12px */
    padding-left: 8px;
    padding-right: 8px;
  }
  .task-detail-hint {
    padding: 0.25rem 0.75rem 0.5rem;
    color: #9B9B9B;
    .task-detail-hint__text {
      display: inline-block;
      max-width: 100%;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
  }
  .task-detail-drawer-title {
    display: flex;
    align-items: center;
    justify-content: flex-start;
    width: 100%;
    /* 顶部行位由 .el-drawer__header 的 margin-top（--task-detail-nav-top）
       驱动，与任务视图控件行实时对齐；这里只保留行内间距与左右收紧。 */
    padding: 0.375rem 0.1875rem 1rem 0.3125rem;
    box-sizing: border-box;
  }
  /* macOS：抽屉标题区参与顶部拖拽带（与主面板头部同一套模式）——
     标题区空白处可拖窗口；标签滑块 / 对等搜索 / 关闭按钮 no-drag 保持可点击 */
  &.task-detail-drawer--mac .task-detail-drawer-title {
    -webkit-app-region: drag;
    .task-detail-nav-bar,
    .task-detail-nav-actions {
      -webkit-app-region: no-drag;
    }
  }
  /* Windows/Linux 自绘标题栏：右上角三个窗口按钮覆盖在抽屉上方（28px 高、96px 宽、
     距窗口右缘 22px）；抽屉距窗口右缘 8px，占据 110px 区域。
     标题行在此基础上再多留 9px 放竖向分割线（左右各 8px 间距），
     关闭按钮停在 x=915，与主工具栏视图切换右缘对齐 */
  &.task-detail-drawer--custom-titlebar .task-detail-drawer-title {
    padding-right: 119px;
  }
  .task-detail-nav-wrapper {
    display: flex;
    align-items: center;
    width: 100%;
    justify-content: space-between;
    gap: 12px;
  }
  .task-detail-nav-bar {
    z-index: 2;
  }
  .task-detail-nav-actions {
    position: relative;
    display: flex;
    align-items: center;
    gap: 12px;
    min-width: 0;
  }
  /* 任务详情关闭按钮与窗口控制按钮之间的竖向分割线，对齐主工具栏同位置的分割线 */
  &.task-detail-drawer--custom-titlebar .task-detail-nav-actions::after {
    content: '';
    position: absolute;
    left: 100%;
    top: 50%;
    margin-left: 8px;
    width: 1px;
    height: 14px;
    transform: translateY(-50%);
    background-color: var(--lc-task-action, currentColor);
    opacity: 0.2;
    pointer-events: none;
  }
  .task-detail-close {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex: 0 0 28px;
    width: 28px;
    height: 28px;
    padding: 0;
    border: 0;
    border-radius: 8px;
    background: transparent;
    /* 与窗口控制按钮保持同一档不透明主文字色，不再用偏淡的次级灰 */
    color: var(--lc-text-primary, #dfe3e8);
    opacity: 1;
    cursor: pointer;
    transition: background-color 0.18s ease;
    > .lc-hover-tip__trigger {
      width: 100%;
      height: 100%;
      justify-content: center;
    }
  }
  .task-detail-close:hover {
    background-color: var(--lc-bg-hover);
  }
  .task-detail-peer-search {
    flex: 0 1 240px;
    width: 240px;
    min-width: 0;
    max-width: 240px;
    /* 搜索框整体向左让出一点距离，窄窗口下优先收缩自身而不是压到关闭按钮 */
    margin-right: 8px;
    :deep(.el-input__inner) {
      border-radius: 8px;
    }
  }
}

.task-detail-content {
  flex: 1;
  height: 0; /* Ensures flex container scrolls correctly */
  padding: 0.125rem 0.25rem; /* 继续收紧抽屉内容区顶部/下/左右留白 */
  box-sizing: border-box;
  overflow-x: hidden;
  overflow-y: auto;
}

.task-detail-pane {
  height: 100%;
}

.task-detail-drawer {
  .action-wrapper {
    flex: 1;
  }
  .task-detail-actions {
    position: relative; /* Reset from absolute/sticky */
    z-index: 10;
    width: 100%;
    text-align: center;
    font-size: 0;
    padding: 0.5rem 1.25rem 0.375rem; /* 收紧底部控制按钮的底部留白 */
    display: flex;
    align-content: center;
    justify-content: center;
    flex-shrink: 0;
  }
  .action-wrapper-center {
    padding: 1px 0;
    &> .task-item-actions {
      margin: 0 auto;
    }
  }
  .el-button {
    border-radius: 8px;
  }
}

.tab-panel-actions {
  display: flex;
  justify-content: space-between;
  position: absolute;
  bottom: -28px;
  left: 0;
  width: 100%;
}
</style>
