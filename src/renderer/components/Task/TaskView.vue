<template>
  <el-container
    class="main panel"
    direction="horizontal"
  >
    <!-- 三栏布局的左侧固定导航 -->
    <el-aside width="220px" class="subnav three-column-subnav" :class="{ 'is-auto-hide-aside': autoHideAside, 'is-proximity-hovered': isSubnavProximityHovered }">
      <mo-task-subnav :current="activeStatus" />
    </el-aside>

    <el-container
      class="content panel"
      direction="vertical"
    >
      <el-header
        class="panel-header task-panel-header"
        :class="{ 'is-list-scrolled': isTaskListScrolled }"
        height="44"
      >
        <div class="task-window-drag-zone" aria-hidden="true"></div>
        <mo-task-actions
          :dateFilter="taskActionsDateFilter"
          @date-filter-click="onDateFilterClick"
          @date-filter-hover="onDateFilterHover"
          @date-filter-leave="onDateFilterLeave"
        >
          <div class="task-search-box" :class="{ 'is-focused': isSearchFocused }">
            <el-icon class="task-search-icon"><Search /></el-icon>
            <input
              ref="taskSearchInput"
              type="text"
              class="task-search-input"
              :placeholder="t('task.search-tasks')"
              v-model="taskSearchQuery"
              @focus="onSearchFocus"
              @blur="onSearchBlur"
            />
          </div>
        </mo-task-actions>
      </el-header>
      <el-main class="panel-content" @scroll.passive="onTaskListScroll" @contextmenu="onTaskPageContextMenu">
        <mo-task-list :category="categoryFilter" :keyword="taskSearchQuery" />
      </el-main>
    </el-container>

    <transition name="popup-scale">
      <mo-custom-date-picker
        v-if="datePickerVisible"
        v-model="selectedDate"
        :frosted="dateFilterFrosted"
        :task-counts="taskDateCounts"
        :trigger-rect="dateFilterBtnRect"
        @change="onDateChange"
        @hover="onDateHover"
        @clear="onDateClear"
        @close="closeDatePicker"
      />
    </transition>
  </el-container>
</template>

<script setup>
import { ref, computed, watch, onMounted, onBeforeUnmount, onUnmounted, getCurrentInstance } from 'vue'
// 偏好设置表单同步导入：避免 defineAsyncComponent 在 dev 模式下导致
// 组件 JS 与 scoped CSS 分离加载，首次渲染时样式未就绪（FOUC）。
import { popupMenu, showMessageBox, openAddTaskWindow } from '@/utils/nativeBridge'
import { ipcRenderer } from 'electron'
import { ElMessage } from 'element-plus'

import api from '@/api'
import i18n from '@/plugins/i18n'
import { commands } from '@/components/CommandManager/instance'
import { ADD_TASK_TYPE, TASK_STATUS } from '@shared/constants'
import { getTaskDateKey, getTaskFilterTimestamp } from '@/utils/taskDate'
// mo-task-actions, mo-task-list, mo-task-subnav, mo-custom-date-picker
// are globally registered in main.js
import { createMsg } from '@/components/Msg'
import { useTaskStore } from '@/store/task'
import { useAppStore } from '@/store/app'
import { usePreferenceStore } from '@/store/preference'
import { storeToRefs } from 'pinia'
import {
  getTaskUri,
  parseHeader
} from '@shared/utils'
import { showItemInFolder } from '@/utils/native'
import {
  createTaskRemover,
  pauseTaskWithFeedback,
  resumeTaskWithFeedback
} from '@/utils/taskCommands'

const { t } = i18n.global
const msg = createMsg(ElMessage, { showClose: true })

const props = defineProps({
  status: {
    type: String,
    default: null
  },
  filterDate: {
    type: String,
    default: null
  }
})

const taskStore = useTaskStore()
const appStore = useAppStore()
const preferenceStore = usePreferenceStore()
const { config: preferenceConfig } = storeToRefs(preferenceStore)

// --- Store refs ---
const { taskList, currentList, selectedGidList, taskDetailVisible, searchKeyword: taskSearchKeyword, filterDate: storeFilterDate } = storeToRefs(taskStore)
const { taskPlanVisible } = storeToRefs(appStore)

// --- Data ---
const isHoveringCategoryPopper = ref(false)
const isCategoryPopperEventsBound = ref(false)
let categoryHoverCloseTimer = null
let categoryPopperMouseEnterHandler = null
let categoryPopperMouseLeaveHandler = null
const datePickerVisible = ref(false)
const selectedDate = ref('')
const taskDateCounts = ref({})
const showDateText = ref(false)
const dateFilterBtnRect = ref({})
const hoverDate = ref(null)
const isSubnavProximityHovered = ref(false)
const isSearchFocused = ref(false)
const isTaskListScrolled = ref(false)
const taskSearchInput = ref(null)
const categorySelect = ref(null)
const dateFilterBtn = ref(null)
let _subnavMouseRaf = null
let _subnavMouseEvent = null
let _handleWindowMouseMoveForSubnav = null

const instance = getCurrentInstance()

// --- Computed ---
const noConfirmBeforeDelete = computed(() => preferenceConfig.value.noConfirmBeforeDeleteTask)

const {
  removeTask,
  removeTaskRecord,
  removeTasks
} = createTaskRemover({
  api,
  taskStore,
  getPreferenceConfig: () => preferenceConfig.value || {},
  msg,
  t
})
const dateFilterFrosted = computed(() => preferenceConfig.value.dateFilterFrosted)
const autoHideAside = computed(() => preferenceConfig.value.autoHideAside)


const taskSearchQuery = computed({
  get () { return taskSearchKeyword.value },
  set (val) { taskStore.updateTaskSearchKeyword(val) }
})

const categoryFilter = computed({
  get () { return taskStore.categoryFilter },
  set (val) { taskStore.updateCategoryFilter(val) }
})

const currentDateText = computed(() => storeFilterDate.value || t('task.all-tasks'))

const displayDateText = computed(() => {
  if (datePickerVisible.value && hoverDate.value) {
    return hoverDate.value
  }
  return currentDateText.value
})

const taskActionsDateFilter = computed(() => ({
  storeFilterDate: storeFilterDate.value,
  displayDateText: displayDateText.value,
  // 悬停展开日期文字只显示背景高亮，不再触发 is-active 把图标/文字染成主题色
  active: datePickerVisible.value,
  showText: showDateText.value || datePickerVisible.value,
  dateFilterFrosted: dateFilterFrosted.value
}))

const blockCategoryHoverOpen = computed(() => !!(taskDetailVisible.value || taskPlanVisible.value))


// --- Watchers ---
watch(() => props.status, () => {
  onStatusChange()
})

const activeStatus = computed(() => {
  return props.status || 'all'
})
watch(blockCategoryHoverOpen, (val) => {
  if (val) {
    forceCloseCategorySelect()
    if (datePickerVisible.value) {
      closeDatePicker()
    }
  }
})
watch(storeFilterDate, (val) => {
  selectedDate.value = val || ''
}, { immediate: true })
// --- Methods ---

function onTaskPageContextMenu (event) {
  const target = event && event.target
  if (!target || typeof target.closest !== 'function') {
    return
  }
  if (
    target.closest('.task-item') ||
    target.closest('.task-item-actions') ||
    target.closest('.task-item-actions-wrapper')
  ) {
    return
  }
  if (event && typeof event.preventDefault === 'function') {
    event.preventDefault()
  }

  popupMenu([
    {
      label: t('task.new-task'),
      click: () => commands.execute('application:new-task', { type: ADD_TASK_TYPE.URI })
    },
    {
      label: t('task.new-bt-task'),
      click: () => commands.execute('application:new-bt-task')
    },
    { type: 'separator' },
    {
      label: t('task.refresh-list'),
      click: () => taskStore.fetchList()
    },
    { type: 'separator' },
    {
      label: t('task.pause-all-task'),
      click: () => commands.execute('application:pause-all-task')
    },
    {
      label: t('task.resume-all-task'),
      click: () => commands.execute('application:resume-all-task')
    },
    { type: 'separator' },
    {
      label: t('task.select-all-task'),
      click: () => commands.execute('application:select-all-task')
    }
  ], {
    x: event.x != null ? event.x : event.clientX,
    y: event.y != null ? event.y : event.clientY
  })
}

function forceCloseCategorySelect () {
  clearCategoryHoverCloseTimer()
  const select = categorySelect.value
  if (select && select.visible) {
    select.visible = false
  }
  unbindCategoryPopperEvents()
  blurCategorySelect()
}

function clearCategoryHoverCloseTimer () {
  if (!categoryHoverCloseTimer) {
    return
  }
  clearTimeout(categoryHoverCloseTimer)
  categoryHoverCloseTimer = null
}


function blurCategorySelect () {
  const select = categorySelect.value
  if (!select) {
    return
  }
  clearTextSelection()
  if (select.blur) {
    select.blur()
    return
  }
  const input = select.$el && select.$el.querySelector('input')
  if (input && input.blur) {
    input.blur()
  }
  setTimeout(() => {
    clearTextSelection()
  }, 10)
}


function unbindCategoryPopperEvents () {
  const select = categorySelect.value
  const popper = select && select.popperElm
  if (!popper) {
    return
  }
  if (categoryPopperMouseEnterHandler) {
    popper.removeEventListener('mouseenter', categoryPopperMouseEnterHandler)
  }
  if (categoryPopperMouseLeaveHandler) {
    popper.removeEventListener('mouseleave', categoryPopperMouseLeaveHandler)
  }
  isCategoryPopperEventsBound.value = false
  categoryPopperMouseEnterHandler = null
  categoryPopperMouseLeaveHandler = null
  isHoveringCategoryPopper.value = false
}



function onOtherPopupOpen (source) {
  if (source !== 'date-picker' && datePickerVisible.value) {
    datePickerVisible.value = false
    hoverDate.value = null
  }
}

function toggleDatePicker (rect) {
  clearTextSelection()
  if (datePickerVisible.value) {
    datePickerVisible.value = false
    commands.emit('popup:closed')
    return
  }
  commands.emit('popup:open', 'date-picker')
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      datePickerVisible.value = true
      loadTaskDateCounts()
      if (rect) {
        dateFilterBtnRect.value = rect
      } else if (dateFilterBtn.value) {
        dateFilterBtnRect.value = dateFilterBtn.value.getBoundingClientRect()
      }
    })
  })
}

function closeDatePicker () {
  datePickerVisible.value = false
  hoverDate.value = null
  commands.emit('popup:closed')
}

function onDateHover (date) {
  hoverDate.value = date
}

function onDateClear () {
  selectedDate.value = ''
  taskStore.updateFilterDate(null)
  taskStore.fetchList()
  datePickerVisible.value = false
  hoverDate.value = null
  commands.emit('popup:closed')
}

function onDateFilterClick ({ event, rect }) {
  if (event) {
    event.stopPropagation()
    event.preventDefault()
  }
  clearTextSelection()
  if (storeFilterDate.value && !datePickerVisible.value) {
    selectedDate.value = ''
    taskStore.updateFilterDate(null)
    taskStore.fetchList()
    return
  }
  toggleDatePicker(rect)
}

async function loadTaskDateCounts () {
  const counts = {}
  let data = []
  try {
    data = await api.fetchTaskList({ type: currentList.value })
  } catch (e) {
    data = []
  }
  data.forEach(task => {
    const timestamp = getTaskFilterTimestamp(task)
    if (timestamp <= 0) {
      return
    }
    const dateStr = getTaskDateKey(timestamp)
    counts[dateStr] = (counts[dateStr] || 0) + 1
  })

  taskDateCounts.value = counts
}

function clearTextSelection () {
  if (window.getSelection) {
    const selection = window.getSelection()
    if (selection.rangeCount > 0) {
      selection.removeAllRanges()
    }
  }
  if (document.selection && document.selection.empty) {
    document.selection.empty()
  }
}

function onDateFilterHover () {
  clearTextSelection()
  showDateText.value = true
}

function onDateFilterLeave () {
  clearTextSelection()
  showDateText.value = false
}

function onDateChange (date) {
  if (date) {
    selectedDate.value = date
    taskStore.updateFilterDate(date)
    taskStore.fetchList()
  }
  datePickerVisible.value = false
  commands.emit('popup:closed')
}

function onStatusChange () {
  changeCurrentList()
}

function changeCurrentList () {
  if (props.status === 'date' && props.filterDate) {
    taskStore.changeCurrentListWithDate({
      currentList: props.status,
      filterDate: props.filterDate
    })
  } else {
    taskStore.changeCurrentList(props.status)
  }
}

function directAddTask (uri, options = {}) {
  const uris = [uri]
  const payload = {
    uris,
    options: {
      ...options
    }
  }
  taskStore.addUri(payload)
    .catch((err) => {
      msg.error(err.message)
    })
}

function showAddTaskDialog (uri, options = {}) {
  const {
    header,
    ...rest
  } = options
  const headers = parseHeader(header)
  const newOptions = {
    ...rest,
    ...headers
  }
  openAddTaskWindow({
    type: ADD_TASK_TYPE.URI,
    url: uri || '',
    options: newOptions
  }).catch((err) => {
    console.warn('[Lerxu] Failed to open add task window:', err)
  })
}





async function handlePauseTask (payload) {
  const { task, taskName } = payload
  // 先看能不能暂停再提示：以前是"先弹已暂停、再看有没有目标"，于是合并中/
  // 已完成的任务点了没反应却显示"已暂停"（用户报的"任务无法暂停"就是这样来的）
  await pauseTaskWithFeedback(task, { taskStore, msg, t, taskName })
}

async function handleResumeTask (payload) {
  const { task, taskName } = payload
  await resumeTaskWithFeedback(task, { taskStore, msg, t, taskName })
}

function handleStopTaskSeeding (payload) {
  const { task } = payload
  taskStore.stopSeeding(task).catch(() => {
    msg.error(t('task.bt-stop-seeding-fail'))
  })
  msg.info({
    message: t('task.bt-stopping-seeding-tip'),
    duration: 8000
  })
}

function handleRestartTask (payload) {
  const { task, taskName, showDialog } = payload
  const { gid, status } = task
  const uri = getTaskUri(task)
  // 失败的任务**就地重跑**，不要走"删记录 + 新建同名任务"。
  //
  // 引擎的 unpause 现在也认失败态：任务的产物路径、控制文件与段目录（HLS 的
  // `<产物>.hlseg/`）都原样保留，重跑走的是**断点续传**。旧路径会畸形地丢掉进度 ——
  // 它先用原地址新建一条任务、再 `removeTaskRecord` 删掉旧记录，而删记录会连带清掉
  // 控制文件；新任务于是既找不到续传现场、又因为同名文件已存在而改名成 `xxx.1.ts`，
  // 用户看到的就是"一出错，重新下载必定从零开始"。
  //
  // 只对 `error` 这么做：`complete` / `removed` 本来就要走新建（前者是重下、
  // 后者引擎记录已经没了），所以它们的入口仍然给 `showDialog`。
  if (!showDialog && status === TASK_STATUS.ERROR) {
    taskStore.resumeSingleTask(task)
      .then(() => taskStore.fetchList())
      .catch(() => {
        // 就地重跑没成功（如引擎不支持失败态 unpause）→ 退回原来的
        // "删记录 + 新建任务"，至少不会点了没反应
        return taskStore.getTaskOption(gid).then((data) => {
          const { dir, header, split } = data
          directAddTask(uri, { dir, header, split, out: taskName })
          taskStore.removeTaskRecord(task)
        })
      })
    return
  }
  taskStore.getTaskOption(gid)
    .then((data) => {
      console.log('[Lerxu] get task option:', data)
      const { dir, header, split } = data
      const options = {
        dir,
        header,
        split,
        out: taskName
      }
      if (showDialog) {
        showAddTaskDialog(uri, options)
      } else {
        directAddTask(uri, options)
        taskStore.removeTaskRecord(task)
      }
    })
}

function handleRevealInFolder (payload) {
  const { path } = payload
  showItemInFolder(path, {
    errorMsg: t('task.file-not-exist')
  })
}

function handleDeleteTask (payload) {
  const { task, taskName, deleteWithFiles } = payload
  if (noConfirmBeforeDelete.value) {
    removeTask(task, taskName, deleteWithFiles)
    return
  }
  showMessageBox({
    type: 'warning',
    title: t('task.delete-task'),
    message: t('task.delete-task-confirm', { taskName }),
    buttons: [t('app.yes'), t('app.no')],
    cancelId: 1,
    checkboxLabel: t('task.delete-task-label'),
    checkboxChecked: deleteWithFiles
  }).then(({ response, checkboxChecked }) => {
    if (response === 0) {
      removeTask(task, taskName, checkboxChecked)
    }
  })
}

function handleDeleteTaskRecord (payload) {
  const { task, taskName, deleteWithFiles } = payload
  if (noConfirmBeforeDelete.value) {
    removeTaskRecord(task, taskName, deleteWithFiles)
    return
  }
  showMessageBox({
    type: 'warning',
    title: t('task.remove-record'),
    message: t('task.remove-record-confirm', { taskName }),
    buttons: [t('app.yes'), t('app.no')],
    cancelId: 1,
    checkboxLabel: t('task.remove-record-label'),
    checkboxChecked: !!deleteWithFiles
  }).then(({ response, checkboxChecked }) => {
    if (response === 0) {
      removeTaskRecord(task, taskName, checkboxChecked)
    }
  })
}

async function handleBatchDeleteTask (payload) {
  const { deleteWithFiles } = payload
  const selectedIds = selectedGidList.value || []
  if (selectedIds.length === 0) {
    return
  }
  const engineGids = new Set(selectedIds.map(id => `${id}`))
  const selectedTaskList = taskList.value.filter(task => engineGids.has(`${task.gid}`))
  const totalCount = selectedTaskList.length
  if (totalCount === 0) {
    taskStore.selectTasks([])
    return
  }
  const runDelete = (withFiles) => {
    removeTasks(selectedTaskList, withFiles)
  }
  if (noConfirmBeforeDelete.value) {
    runDelete(deleteWithFiles)
    return
  }
  showMessageBox({
    type: 'warning',
    title: t('task.delete-selected-task'),
    message: t('task.batch-delete-task-confirm', { count: `${totalCount}` }),
    buttons: [t('app.yes'), t('app.no')],
    cancelId: 1,
    checkboxLabel: t('task.delete-task-label'),
    checkboxChecked: deleteWithFiles
  }).then(({ response, checkboxChecked }) => {
    if (response === 0) {
      runDelete(!!checkboxChecked)
    }
  })
}

function handleCopyTaskLink (payload) {
  const { task } = payload
  const uri = getTaskUri(task)
  try {
    ipcRenderer.invoke('clipboard:write-text', uri)
    msg.success(t('task.copy-link-success'))
  } catch (e) {
    msg.error(t('preferences.save-fail-message'))
  }
}

function updateSubnavProximityHover (event) {
  if (!autoHideAside.value) {
    if (isSubnavProximityHovered.value) {
      isSubnavProximityHovered.value = false
    }
    return
  }
  if (!event) {
    return
  }
  const height = typeof window !== 'undefined' ? window.innerHeight : 0
  if (!height) {
    return
  }
  const withinX = event.clientX <= 120
  if (withinX !== isSubnavProximityHovered.value) {
    isSubnavProximityHovered.value = withinX
  }
}

function handleWindowMouseMoveForSubnav (event) {
  _subnavMouseEvent = event
  if (_subnavMouseRaf) {
    return
  }
  _subnavMouseRaf = window.requestAnimationFrame(() => {
    _subnavMouseRaf = null
    const lastEvent = _subnavMouseEvent
    _subnavMouseEvent = null
    updateSubnavProximityHover(lastEvent)
  })
}

function handleShowTaskInfo (payload) {
  const { task } = payload
  taskStore.showTaskDetail(task)
}

function onSearchFocus () {
  isSearchFocused.value = true
}

function onSearchBlur () {
  if (!taskSearchQuery.value) {
    isSearchFocused.value = false
  }
}

function onTaskListScroll (event) {
  isTaskListScrolled.value = event.target.scrollTop > 0.5
}

function handleDocumentClick (event) {
  const el = instance.proxy.$el
  const searchBox = el && el.querySelector('.task-search-box')
  if (searchBox && !searchBox.contains(event.target)) {
    const input = taskSearchInput.value
    if (input) {
      input.blur()
    }
  }
}

// --- Lifecycle ---
changeCurrentList()

onMounted(() => {
  if (typeof window !== 'undefined') {
    _handleWindowMouseMoveForSubnav = (event) => {
      handleWindowMouseMoveForSubnav(event)
    }
    window.addEventListener('mousemove', _handleWindowMouseMoveForSubnav)
  }
  commands.on('pause-task', handlePauseTask)
  commands.on('resume-task', handleResumeTask)
  commands.on('stop-task-seeding', handleStopTaskSeeding)
  commands.on('restart-task', handleRestartTask)
  commands.on('reveal-in-folder', handleRevealInFolder)
  commands.on('delete-task', handleDeleteTask)
  commands.on('delete-task-record', handleDeleteTaskRecord)
  commands.on('batch-delete-task', handleBatchDeleteTask)
  commands.on('copy-task-link', handleCopyTaskLink)
  commands.on('show-task-info', handleShowTaskInfo)
  commands.on('popup:open', onOtherPopupOpen)
  document.addEventListener('click', handleDocumentClick)
})

onBeforeUnmount(() => {
  if (typeof window !== 'undefined') {
    if (_handleWindowMouseMoveForSubnav) {
      window.removeEventListener('mousemove', _handleWindowMouseMoveForSubnav)
      _handleWindowMouseMoveForSubnav = null
    }
  }
  if (_subnavMouseRaf) {
    window.cancelAnimationFrame(_subnavMouseRaf)
    _subnavMouseRaf = null
  }
  document.removeEventListener('click', handleDocumentClick)
})

onUnmounted(() => {
  clearCategoryHoverCloseTimer()
  unbindCategoryPopperEvents()
  commands.off('pause-task', handlePauseTask)
  commands.off('resume-task', handleResumeTask)
  commands.off('stop-task-seeding', handleStopTaskSeeding)
  commands.off('restart-task', handleRestartTask)
  commands.off('reveal-in-folder', handleRevealInFolder)
  commands.off('delete-task', handleDeleteTask)
  commands.off('delete-task-record', handleDeleteTaskRecord)
  commands.off('batch-delete-task', handleBatchDeleteTask)
  commands.off('copy-task-link', handleCopyTaskLink)
  commands.off('show-task-info', handleShowTaskInfo)
  commands.removeListener('popup:open', onOtherPopupOpen)
})
</script>

<style lang="scss">
.main.panel {
  height: 100vh;
  overflow: hidden;
}

/* 右侧任务面板：四角圆角 + 悬浮卡片。
   顶部/右侧/底部统一留 8px 窗口间隙（露出 --lc-bg-main 底色），
   与任务详情抽屉（8px 间隙 + 12px 圆角）是同一套「浮起面板」语言。 */
.content.panel {
  height: calc(100% - 16px);
  overflow: hidden;
  display: flex;
  flex-direction: column;
  background-color: var(--lc-bg-panel);
  border-radius: 12px;
  margin: 8px 8px 8px 0;
}

/* Windows/Linux 保留自定义标题栏时，四个任务工具栏组件与右上角窗口按钮
   同一行（y=18，高 28px），整体放在窗口按钮左侧；头部 margin-top 收为 0，
   任务列表随之整体上移，首个任务卡片从 92px 上移到 56px。
   拖拽区由独立的 .task-window-drag-zone 承担，并止于窗口按钮左缘——不再
   把整个头部设为 drag，否则覆盖在右上角的窗口按钮会被拖拽区吞掉点击。 */
#app.has-custom-titlebar .content.panel .panel-header.task-panel-header {
  margin-top: 0;
}
/* 只覆盖窗口按钮左侧的头部背景：右缘 = 面板右缘 - 窗口按钮区宽度。
   窗口按钮区 = 96px 宽 + 22px 右间距 - 面板 8px 右间隙 = 110px。 */
#app.has-custom-titlebar .content.panel .panel-header.task-panel-header .task-window-drag-zone {
  display: block;
  position: absolute;
  top: 0;
  left: 0;
  bottom: 0;
  right: 110px;
  -webkit-app-region: drag;
}
#app.has-custom-titlebar .content.panel .panel-header.task-panel-header .task-actions {
  top: 10px;
  /* 与下方任务卡片右侧对齐：只延伸到窗口按钮区左缘，右边距 8px 留给分隔线与按钮的间隔 */
  right: 110px;
  /* 任务卡片左缘在头部起点 +14px；6px 头部内边距 + 控件组 6px + 首按钮 2px = 14px */
  padding-left: 6px;
  padding-right: 8px;
  z-index: 1;
}
/* 常驻 6px 滚动条槽，卡片右缘始终是「面板右缘 - 6 - 右内边距」，不随是否出现滚动条跳动；
   自定义标题栏下把右内边距从 14px 收到 8px（6px 槽 + 8px = 14px），
   让卡片右侧视觉留白与左侧 14px 一致，同时窗口按钮右缘（右间距 22px）继续对齐卡片右边框 */
#app.has-custom-titlebar .content.panel .panel-content {
  scrollbar-gutter: stable;
}
#app.has-custom-titlebar .content.panel .task-list {
  padding-top: 4px;
  /* 工具栏上移后列表可视高度增加了 36px；去掉底部 64px 空白滚动范围，
     只保留最后一张卡片自身的 8px 外边距，滚到底刚好完整露出末卡，
     高度足够展示全部卡片时不再出现无意义的上下滚动 */
  padding-bottom: 0;
}
@media only screen and (min-width: 568px) {
  #app.has-custom-titlebar .content.panel .task-list {
    padding-right: 8px;
  }
}
@media only screen and (max-width: 567px) {
  #app.has-custom-titlebar .content.panel .task-list {
    padding-right: 0;
  }
}
#app.has-custom-titlebar .content.panel .panel-header.task-panel-header .task-control-group,
#app.has-custom-titlebar .content.panel .panel-header.task-panel-header .task-search-box,
#app.has-custom-titlebar .content.panel .panel-header.task-panel-header .task-action-group,
#app.has-custom-titlebar .content.panel .panel-header.task-panel-header .view-mode-nav {
  -webkit-app-region: no-drag;
}
#app.has-custom-titlebar .task-actions .task-divider--window {
  display: block;
}

/* macOS：面板头部不再追加留白（回到通用 6px margin），控件行整体上移到
   20px（8px 面板间隙 + 6px 头部 margin + 6px 头部内偏移）。
   顶部拖拽条停在控件行上沿（见 Native/TitleBar.vue 的 `#app.is-mac .title-bar`）；
   头部里的 .task-window-drag-zone 只铺到控件行下沿（头部内 y=0..34，窗口 y=14..48），
   不再让整块 44px 头部参与拖拽，控件行下方的 10px 留白也不再触发拖拽。
   控件本体 no-drag，仍可通过顶部带按压拖动（见 Native/TitleBar.vue 脚本）。 */
#app.is-mac .content.panel .panel-header.task-panel-header .task-window-drag-zone {
  display: block;
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: auto;
  height: 34px;
  -webkit-app-region: drag;
}
#app.is-mac .content.panel .panel-header.task-panel-header .task-actions {
  z-index: 1;
}
#app.is-mac .content.panel .panel-header.task-panel-header .task-control-group,
#app.is-mac .content.panel .panel-header.task-panel-header .task-search-box,
#app.is-mac .content.panel .panel-header.task-panel-header .task-action-group,
#app.is-mac .content.panel .panel-header.task-panel-header .view-mode-nav {
  -webkit-app-region: no-drag;
}

/* 仅自定义标题栏与 macOS 头部拖拽层显示此元素（默认隐藏） */
.task-window-drag-zone {
  display: none;
}

.content.panel .panel-header {
  flex-shrink: 0;
}

.content.panel .panel-content {
  flex: 1;
  overflow-y: auto;
  overflow-x: hidden;
}

.panel-header {
  position: relative;
  z-index: 100;
  transition: all 0.35s cubic-bezier(0.215, 0.61, 0.355, 1);
}

/* 任务页面 panel-header：移除外层边框，改为内部独立容器 */
.content.panel .panel-header.task-panel-header {
border: none !important;
padding: 0 !important;
margin: 6px 0 0;
height: 44px !important;
}

/* 任务列表滚动后，顶部控制按钮下缘向下延伸一段与面板同色的渐隐层：
   滑进工具栏下方的任务卡不再在面板内容区上沿被硬切，而是自然淡出。
   不拦截鼠标事件；右缘避开 panel-content 的常驻 6px 滚动条槽。 */
.content.panel .panel-header.task-panel-header::after {
  content: '';
  position: absolute;
  left: 0;
  right: 8px;
  top: 34px;
  height: 38px;
  background: linear-gradient(
    to bottom,
    var(--lc-bg-panel) 0,
    var(--lc-bg-panel) 9px,
    rgba(var(--lc-bg-panel-rgb, 255, 255, 255), 0) 100%
  );
  opacity: 0;
  pointer-events: none;
  transition: opacity 0.2s ease;
  will-change: opacity;
}

#app.has-custom-titlebar .content.panel .panel-header.task-panel-header::after {
  /* 自定义标题栏下控制按钮底缘在 38px（top 10 + 28 高） */
  top: 38px;
  height: 34px;
}

.content.panel .panel-header.task-panel-header.is-list-scrolled::after {
  opacity: 1;
}

/* 宽屏下两侧都要与任务卡片的 14px 边框对齐：
   左侧首按钮自带 .task-control-group 的 6px 左内边距和 2px 外边距（共 8px），
   所以 .task-actions 左内边距取 6px，按钮左缘落在 6 + 8 = 14px；
   右侧视图切换没有额外外边距，保持 14px 即与卡片右缘对齐。
   Windows/Linux 自定义标题栏的规则（#app.has-custom-titlebar）优先级更高，不受影响。 */
@media only screen and (min-width: 568px) {
  .content.panel .panel-header.task-panel-header .task-actions {
    padding-left: 6px;
    padding-right: 14px;
  }
}

/* dark theme: task-category-select 边框色由 CSS 变量自动适配 */

.task-category-select {
  position: absolute;
  top: 6px;
  left: 123px;
  display: flex;
  justify-content: flex-start;
  pointer-events: none;
  user-select: none;
  -webkit-user-select: none;
  -moz-user-select: none;
  -ms-user-select: none;
  transition: all 0.35s cubic-bezier(0.215, 0.61, 0.355, 1);
}

.task-category-select .el-select {
  width: 160px;
  pointer-events: auto;
  opacity: 1;
  transition: opacity 0.2s ease;
}

.task-category-select .el-select .el-input__inner {
  user-select: none !important;
  -webkit-user-select: none !important;
  -moz-user-select: none !important;
  -ms-user-select: none !important;
  background-color: transparent !important;
  border: 1px solid var(--lc-task-item-border) !important;
  border-radius: 8px !important;
  height: 28px !important;
  line-height: 28px !important;
}

/* dark theme: task-category-select 边框色由 CSS 变量自动适配 */

.task-category-select .el-select .el-input__icon {
  line-height: 28px !important;
}

.task-search-box {
  flex: 1;
  min-width: 0;
  height: 28px;
  display: flex;
  align-items: center;
  border: none;
  background-color: transparent;
  box-sizing: border-box;
  padding: 0 8px;
  pointer-events: auto;

  .task-search-icon {
    flex-shrink: 0;
    font-size: 14px;
    color: var(--lc-task-action);
    margin-right: 6px;
  }

  .task-search-input {
    flex: 1;
    border: none;
    outline: none;
    background: transparent;
    font-size: 13px;
    color: var(--lc-text-regular, #333);
    height: 100%;
    min-width: 0;

    &::placeholder {
      color: var(--lc-text-secondary, #999);
      opacity: 1;
    }
  }
}

.theme-dark .task-search-box {
  .task-search-icon {
    color: var(--lc-text-secondary, #999);
  }
  .task-search-input {
    color: var(--lc-text-regular, #ddd);
  }
}

.task-category-select .el-select:hover,
.task-category-select .el-select:focus-within {
  opacity: 1;
}

/* 背景图模式下：分类选择框边框加亮 */
.theme-light.has-app-background-image .task-category-select .el-select .el-input__inner,
.theme-dark.has-app-background-image .task-category-select .el-select .el-input__inner {
  border-color: var(--lc-task-item-hover-border) !important;
}

.theme-light.has-app-background-image {
  .task-category-select .el-select .el-input__inner {
    background-color: rgba(255, 255, 255, var(--app-ui-opacity-task-category-select, var(--app-ui-opacity, 0.9))) !important;
    backdrop-filter: blur(var(--app-ui-frosted-blur-task-category-select, var(--app-ui-frosted-blur, 0px)));
    -webkit-backdrop-filter: blur(var(--app-ui-frosted-blur-task-category-select, var(--app-ui-frosted-blur, 0px)));
  }
  .task-category-select-dropdown {
    background-color: rgba(255, 255, 255, var(--app-ui-opacity-task-category-select, var(--app-ui-opacity, 0.9)));
    backdrop-filter: blur(var(--app-ui-frosted-blur-task-category-select, var(--app-ui-frosted-blur, 0px)));
    -webkit-backdrop-filter: blur(var(--app-ui-frosted-blur-task-category-select, var(--app-ui-frosted-blur, 0px)));
  }
}

.theme-dark.has-app-background-image {
  .task-category-select .el-select .el-input__inner {
    background-color: rgba(45, 45, 45, var(--app-ui-opacity-task-category-select, var(--app-ui-opacity, 0.9))) !important;
    backdrop-filter: blur(var(--app-ui-frosted-blur-task-category-select, var(--app-ui-frosted-blur, 0px)));
    -webkit-backdrop-filter: blur(var(--app-ui-frosted-blur-task-category-select, var(--app-ui-frosted-blur, 0px)));
    border-color: rgba(255, 255, 255, 0.1) !important;
    color: #eee !important;
  }
  .task-category-select-dropdown {
    background-color: rgba(45, 45, 45, var(--app-ui-opacity-task-category-select, var(--app-ui-opacity, 0.9)));
    backdrop-filter: blur(var(--app-ui-frosted-blur-task-category-select, var(--app-ui-frosted-blur, 0px)));
    -webkit-backdrop-filter: blur(var(--app-ui-frosted-blur-task-category-select, var(--app-ui-frosted-blur, 0px)));
    border-color: rgba(255, 255, 255, 0.12);
  }
  .task-category-select-dropdown .el-select-dropdown__item {
    color: #eee;
  }
  .task-category-select-dropdown .el-select-dropdown__item.hover,
  .task-category-select-dropdown .el-select-dropdown__item:hover {
    background-color: rgba(255, 255, 255, 0.08);
  }
}

.dialog-footer {
  text-align: right;
}

.dialog-footer .el-button {
  margin-left: 10px;
}

/* ── 偏好设置表单样式已全部迁移到偏好设置弹窗自己的样式表 ──
   （src/renderer/components/Preference/preference-dialog.scss）。
   偏好设置自 v3.1.0 起内嵌为主窗口内的弹窗，不再是 .content.panel 下的
   独立视图，这里遗留的 .form-preference / .card-title 等规则会以更高特异性
   覆盖弹窗样式（例如把卡片标题染成主文本色、给卡片加回描边），故整段移除。 */

.form-actions {
  position: sticky;
  bottom: 0;
  left: auto;
  z-index: 10;
  width: -webkit-fill-available;
  box-sizing: border-box;
  padding: 24px 16px;
}

</style>
