<template>
  <el-container id="container">
    <div class="content-area">
      <router-view />
    </div>
    <Teleport to="body">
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
import { useTaskWindows } from '@/composables/useTaskWindows'
// mo-engine-client, mo-extend-select are globally registered in main.js
const moTaskDetail = defineAsyncComponent(() => import('@/components/TaskDetail/TaskDetailDrawer'))
const moPreferenceDialog = defineAsyncComponent(() => import('@/components/Preference/PreferenceDialog'))
const moDragger = defineAsyncComponent(() => import('@/components/Dragger/DragDropZone'))

defineOptions({ name: 'MoMain' })

const appStore = useAppStore()
const taskStore = useTaskStore()
const preferenceStore = usePreferenceStore()
const { systemTheme, preferenceVisible } = storeToRefs(appStore)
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

</style>
