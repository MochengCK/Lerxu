<template>
  <el-container id="container">
    <div class="content-area">
      <router-view />
    </div>
    <TaskPlanDialog />
    <Teleport to="body">
      <mo-add-task
        v-if="addTaskVisible"
        :visible="addTaskVisible"
        :type="addTaskType"
      />
      <mo-task-detail
        v-if="taskDetailVisible"
        :visible="taskDetailVisible"
        :gid="currentTaskGid"
        :task="currentTaskItem"
        :files="currentTaskFiles"
        :peers="currentTaskPeers"
      />
      <mo-preference-dialog
        v-if="preferenceVisible"
      />
    </Teleport>
    <mo-dragger />
  </el-container>
</template>


<script setup>
import { ref, computed, watch, onMounted, onBeforeUnmount, defineAsyncComponent } from 'vue'
import { commands } from '@/components/CommandManager/instance'
import { useAppStore } from '@/store/app'
import { useTaskStore } from '@/store/task'
import { usePreferenceStore } from '@/store/preference'
import { storeToRefs } from 'pinia'
import TaskPlanDialog from '@/components/Task/TaskPlanDialog.vue'
import { useTaskWindows } from '@/composables/useTaskWindows'
// mo-engine-client, mo-extend-select are globally registered in main.js
const moAddTask = defineAsyncComponent(() => import('@/components/Task/AddTask'))
const moTaskDetail = defineAsyncComponent(() => import('@/components/TaskDetail/TaskDetailDrawer'))
const moPreferenceDialog = defineAsyncComponent(() => import('@/components/Preference/PreferenceDialog'))
const moDragger = defineAsyncComponent(() => import('@/components/Dragger/DragDropZone'))

defineOptions({ name: 'MoMain' })

const appStore = useAppStore()
const taskStore = useTaskStore()
const preferenceStore = usePreferenceStore()
const { addTaskVisible, addTaskType, systemTheme, preferenceVisible } = storeToRefs(appStore)
const { taskDetailVisible, currentTaskGid, currentTaskItem, currentTaskFiles, currentTaskPeers, taskList, taskListRevision } = storeToRefs(taskStore)
const { config: preferenceConfig } = storeToRefs(preferenceStore)

const {
  handleTaskListChange,
  handleThemeChangeForProgressWindow,
  handleShowTaskProgress,
  handleTaskProgressControl,
  handleTaskProgressAutoOpen,
  handleTaskProgressSetCompletePopup
} = useTaskWindows()

// --- Data ---
const hasModalMaskVisible = ref(false)
const hasModalDialogVisible = ref(false)
let _modalObserver = null

function updateModalMaskVisible () {
  try {
    const body = document.body
    hasModalMaskVisible.value = !!(body && body.querySelector('.v-modal'))

    const isVisible = (el) => {
      if (!el) return false
      try {
        const style = window.getComputedStyle ? window.getComputedStyle(el) : null
        if (style && (style.display === 'none' || style.visibility === 'hidden')) return false
        if (style && Number(style.opacity) <= 0.01) return false
        if (el.getAttribute && el.getAttribute('aria-hidden') === 'true') return false
        return !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length)
      } catch (e) {
        return true
      }
    }

    const modalBodies = body
      ? Array.from(body.querySelectorAll('.el-dialog, .el-message-box'))
      : []
    hasModalDialogVisible.value = modalBodies.some(el => {
      const wrapper = el.closest && el.closest('.el-overlay, .el-dialog__wrapper, .el-message-box__wrapper')
      if (wrapper && wrapper.style && wrapper.style.display === 'none') return false
      if (wrapper && wrapper.getAttribute && wrapper.getAttribute('aria-hidden') === 'true') return false
      return isVisible(el)
    })
  } catch (e) {
    hasModalMaskVisible.value = false
    hasModalDialogVisible.value = false
  }
}

// --- Computed ---
const prefTheme = computed(() => preferenceConfig.value && preferenceConfig.value.theme)

// --- Watchers ---
// taskList 由 store 以 splice 原地更新（引用不变），直接 watch 不会触发；
// 改为监听 revision 计数，store 在列表实际变化时递增
watch(taskListRevision, () => {
  handleTaskListChange(taskList.value || [])
})
watch(prefTheme, () => {
  handleThemeChangeForProgressWindow()
})
watch(systemTheme, () => {
  handleThemeChangeForProgressWindow()
})

// --- Lifecycle ---
onMounted(() => {
  updateModalMaskVisible()
  if (typeof MutationObserver === 'undefined') return
  _modalObserver = new MutationObserver(() => {
    updateModalMaskVisible()
  })
  try {
    _modalObserver.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['style', 'class', 'aria-hidden']
    })
  } catch (e) {}
  commands.on('show-task-progress', handleShowTaskProgress)
  commands.on('task-progress:control', handleTaskProgressControl)
  // 独立进度窗口"完成后弹窗"单任务开关：经主进程转发回主窗口的 IPC
  // 命令由 Ipc.vue 走 commands.execute 分发（只查 register 注册表），
  // 必须 register 而非 on——此前用 on 注册导致监听永远不触发，偏好
  // 从未写入 localStorage，重启后勾选状态恢复为默认勾选。
  commands.register('task-progress:set-complete-popup', handleTaskProgressSetCompletePopup)
  commands.on('task-progress:auto-open', handleTaskProgressAutoOpen)
  preloadHeavyOverlays()
})

// 预热重型弹层组件：mo-task-detail / mo-add-task 均为 defineAsyncComponent，
// 首次点击"任务详情/新建任务"时才拉取并解析 chunk，导致弹层延迟数秒才出现。
// 启动空闲时提前触发同样的动态 import（模块 promise 全局共享），
// 之后 defineAsyncComponent 立即 resolve，弹层即点即出。
function preloadHeavyOverlays () {
  const preload = () => {
    import('@/components/TaskDetail/TaskDetailDrawer')
    import('@/components/Task/AddTask')
  }
  if (typeof window !== 'undefined' && typeof window.requestIdleCallback === 'function') {
    window.requestIdleCallback(preload, { timeout: 3000 })
  } else {
    setTimeout(preload, 1500)
  }
}
onBeforeUnmount(() => {
  if (_modalObserver) {
    try {
      _modalObserver.disconnect()
      _modalObserver = null
    } catch (e) {}
  }
  commands.off('show-task-progress', handleShowTaskProgress)
  commands.off('task-progress:control', handleTaskProgressControl)
  commands.unregister('task-progress:set-complete-popup')
  commands.off('task-progress:auto-open', handleTaskProgressAutoOpen)
})
</script>

<style lang="scss">
  @import '@/components/Theme/Variables';
  @import '@/components/Theme/Light/Variables';

  .content-area {
    position: relative;
    flex: 1;
    overflow: hidden;
    display: flex;
    flex-direction: column;
  }

  .el-dialog.task-plan-dialog {
    max-width: 360px;
    min-width: 320px;
    /* 不强制最小高度，让弹窗高度=内容（footer 自然贴底、按钮贴右下角），
       避免类型切换时弹窗底部出现大段空白 */
    min-height: 0;
    border-radius: 16px;
    /* 底部收紧：保存按钮距弹窗底边 ≈ 4px(padding) + 6px(footer 内居中) = 10px */
    padding-bottom: 4px;
    /* 放开裁剪，让 ExtendSelect 的选项区能延伸到弹窗外。
       用 !important 防止被 .theme-dark .el-dialog { overflow: hidden } 覆盖
       （深色模式同名规则特异性同为 0,2,0，靠加载顺序胜出，致选项区被裁剪） */
    overflow: visible !important;
  }

  /* EP 默认 .el-overlay 有 overflow:auto，会裁剪延伸出去的选项区。
     通过 modal-class 直接选中 .el-overlay，放开裁剪限制 */
  .el-overlay.task-plan-overlay {
    overflow: visible;
  }

  /* EP 默认 .el-overlay-dialog 有 overflow:auto，会裁剪延伸出去的选项区 */
  .el-overlay-dialog:has(> .el-dialog.task-plan-dialog) {
    overflow: visible;
  }

  /* 弹窗 body 也必须放开裁剪，否则 ExtendSelect 选项区在 body 内被裁切 */
  .el-dialog.task-plan-dialog .el-dialog__body {
    overflow: visible;
  }

  .el-dialog.task-plan-dialog .task-plan-dialog-title {
    display: flex;
    align-items: center;
    margin-right: 28px;
    margin-top: -8px;
  }

  /* 任务计划分类切换滑块：项内边距加大 */
  .task-plan-dialog .task-type-slider .lc-segmented__item {
    padding: 0 20px;
  }

  .el-dialog.task-plan-dialog .el-select {
    width: 100%;
  }

  /* 任务计划弹窗内第二个选择框（时间选择器）与 ExtendSelect 选择框同规格：
     视觉高度 26px（24px 内容 + 1px 边框），同圆角、同字号。
     直接写死高度：EP 的 --el-input-height 变量在根元素上解析，覆盖子元素无效 */
  .el-dialog.task-plan-dialog .el-input__wrapper {
    height: 26px;
    border-radius: var(--lc-radius-dropdown);
  }

  .el-dialog.task-plan-dialog .el-input__inner {
    height: 24px;
    line-height: 24px;
    font-size: 14px;
  }

  /* 表单项（两个选择框所在行）垂直间距统一 */
  .el-dialog.task-plan-dialog .el-form-item {
    margin-bottom: 12px;
  }

  .el-dialog.task-plan-dialog .el-form-item:last-of-type {
    margin-bottom: 0;
  }

  .el-dialog.task-plan-dialog .el-dialog__footer {
    padding: 0;
    background-color: transparent;
    /* 兜底定位上下文：即使 .dialog-footer 的定位被覆盖，
       提交按钮也始终锚定在 footer（弹窗底部）内 */
    position: relative;
  }

  .task-plan-dialog .dialog-footer {
    display: flex;
    /* 按钮贴 footer 底部：增高的空间留在按钮上方，拉开与表单内容的间距，
       底部仍由 padding-bottom + 弹窗 padding-bottom 控制为 10px */
    align-items: flex-end;
    /* 右对齐：按钮固定在弹窗右下角，不随弹窗内容增减漂移 */
    justify-content: flex-end;
    min-height: 56px;
    padding: 0 0 6px;
    box-sizing: border-box;
  }

  /* 保存按钮固定在弹窗右下角：flex 右对齐 + 弹窗 padding 提供边缘间距。
     不再使用 absolute 定位（依赖定位上下文，内容变化时位置会漂移） */
  .task-plan-dialog .dialog-submit-btn {
    height: 28px;
    padding: 0 16px;
    border-radius: 8px !important;
  }

  /* 时间选择器下拉面板：提升 z-index，避免被弹窗遮罩
     （macOS 原生透明模式下遮罩 z-index 提到 5100）遮挡导致显示不全 */
  .task-plan-time-popper {
    z-index: 5200 !important;
  }

  .el-dialog.task-plan-dialog .el-dialog__footer::before {
    display: none;
  }
</style>
