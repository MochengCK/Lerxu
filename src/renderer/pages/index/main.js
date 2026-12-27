import { createApp, defineAsyncComponent, watch } from 'vue'
import { createPinia } from 'pinia'
import { ipcRenderer } from 'electron'
import { ElLoading, ElMessage } from 'element-plus'
// 说明：Element Plus 组件按需引入由 unplugin-vue-components 的
// ElementPlusResolver 自动完成（含组件样式）；JS 中直接调用的 API
// （ElMessage/ElLoading）在此手动 import，并显式引入其样式。
// 全局 size 配置由 App.vue 的 el-config-provider 提供。
import 'element-plus/es/components/message/style/css'
import 'element-plus/es/components/loading/style/css'

import App from './App.vue'
import router from '@/router'
import { getLocaleManager } from '@/components/Locale'
import { getLanguage } from '@shared/locales'
import Icon from '@/components/Icons/Icon.vue'
import ExtendSelect from '@/components/ExtendSelect/ExtendSelect.vue'
import HoverTip from '@/components/HoverTip/HoverTip.vue'
import TitleBar from '@/components/Native/TitleBar'
import EngineClient from '@/components/Native/EngineClient'
import Ipc from '@/components/Native/Ipc'
import DynamicTray from '@/components/Native/DynamicTray'
import DynamicDock from '@/components/Native/DynamicDock'
import SegmentedSlider from '@/components/SegmentedSlider/SegmentedSlider'
import TaskSubnav from '@/components/Subnav/TaskSubnav'
import TaskActions from '@/components/Task/TaskActions'
import SelectDirectory from '@/components/Native/SelectDirectory'
import ShowInFolder from '@/components/Native/ShowInFolder'
import DragSelect from '@/components/DragSelect/DragSelect'
import HistoryDirectory from '@/components/Preference/HistoryDirectory'
import TaskItem from '@/components/Task/TaskItem'
import TaskItemActions from '@/components/Task/TaskItemActions'
import TaskList from '@/components/Task/TaskList'
import TaskProgress from '@/components/Task/TaskProgress'
import TaskProgressInfo from '@/components/Task/TaskProgressInfo'
import TaskStatus from '@/components/Task/TaskStatus'
import CustomDatePicker from '@/components/Task/DatePicker'
import { createMsg } from '@/components/Msg'
import { commands } from '@/components/CommandManager/instance'
import { setupIcons } from '@/plugins/icons'

// 低频组件异步注册（首次渲染时才加载，避免全部打进主 chunk）：
// mo-add-task / mo-task-detail / mo-dragger 由 Main.vue 本地 defineAsyncComponent 提供，
// 这里保留仍有全局标签使用点的异步注册。
const SelectTorrent = defineAsyncComponent(() => import('@/components/Task/SelectTorrent'))
const TaskGeneral = defineAsyncComponent(() => import('@/components/TaskDetail/TaskGeneral'))
const TaskConnections = defineAsyncComponent(() => import('@/components/TaskDetail/TaskConnections'))
const TaskFiles = defineAsyncComponent(() => import('@/components/TaskDetail/TaskFiles'))
const TaskTrackers = defineAsyncComponent(() => import('@/components/TaskDetail/TaskTrackers'))
// TaskActivity 模板用 <mo-task-graphic>（kebab 解析为 MoTaskGraphic，与本地 import 的
// TaskGraphic 变量名不匹配），必须保留全局注册；异步化避免进主 chunk
const TaskGraphic = defineAsyncComponent(() => import('@/components/TaskGraphic/TaskGraphic'))

import { usePreferenceStore } from '@/store'
import { useTaskStore } from '@/store'
import { useAppStore } from '@/store'

import i18n from '@/plugins/i18n'

import '@/components/Theme/Index.scss'

// Create a single Pinia instance shared across the app lifecycle
const pinia = createPinia()

// 新建任务独立窗口：与主窗口共用同一份 index.html 入口，按 hash 走轻量分支。
const isAddTaskWindow = new URLSearchParams(window.location.search).get('window') === 'add-task'

// 独立新建任务窗口提交后，主进程把建任务请求转交回主窗口：
// 任务历史、优先级、配对与自动打开进度窗都在主窗口里完成，避免两个窗口
// 各自写一份 taskHistory / 优先级状态。
let addTaskApplyBound = false
function bindAddTaskApply () {
  if (addTaskApplyBound) return
  addTaskApplyBound = true
  ipcRenderer.on('add-task:apply', async (_event, request = {}) => {
    const requestId = `${request && request.requestId ? request.requestId : ''}`
    try {
      const taskStore = useTaskStore(pinia)
      const payload = {
        ...(request.payload || {}),
        startPaused: !!request.startPaused
      }
      if (request.kind === 'torrent') {
        await taskStore.addTorrent(payload)
      } else {
        await taskStore.addUri(payload)
      }
      if (request.showDownloading) {
        const target = `${request.jumpTarget || ''}`
        const status = target === 'all' ? 'all' : (target === 'waiting' ? 'waiting' : 'active')
        router.push({ path: `/task/${status}` }).catch(() => {})
      }
      ipcRenderer.send('add-task:result', { requestId, ok: true })
    } catch (err) {
      ipcRenderer.send('add-task:result', {
        requestId,
        ok: false,
        error: err && err.message ? err.message : `${err || ''}`
      })
    }
  })
}

if (!isAddTaskWindow) {
  bindAddTaskApply()
}

// B 站独立资源窗口确认后，主进程通过这个通道把选择送回主窗口。
// 只允许绑定一次：init() 在主题/语言切换等场景可能被再次调用。
let biliResourceApplyBound = false

function init (config) {
  const app = createApp(App)

  // Pinia state management (reuse the instance created at module load)
  app.use(pinia)

  if (!biliResourceApplyBound) {
    biliResourceApplyBound = true
    ipcRenderer.on('bili-resource:apply', (_event, selection) => {
      try {
        const taskStore = useTaskStore(pinia)
        // 番剧资源窗会一次带回多集（selections），普通视频仍是单条选择。
        // 串行建任务：一集是一对音视频，并发发会把引擎与配对簿记搅在一起。
        const list = Array.isArray(selection && selection.selections) ? selection.selections : [selection]
        // 番剧 / 合集里取不到流的集数（付费 / 地区限制 / 已下架）：其余集照常建任务，
        // 这里把跳过的名单提示出来 —— 否则用户只会看到"选 10 集下出来 8 集"。
        const skipped = Array.isArray(selection && selection.skipped) ? selection.skipped : []
        ;(async () => {
          for (const item of list) {
            await taskStore.addBiliResourceTasks(item)
          }
          if (skipped.length) {
            const names = skipped
              .slice(0, 3)
              .map(item => `${(item && item.title) || ''}`.trim())
              .filter(Boolean)
              .join('、')
            ElMessage.warning(
              `已跳过 ${skipped.length} 集：${names}${skipped.length > 3 ? '…' : ''}（可能无权限或已下架）`
            )
          }
        })().catch((err) => {
          ElMessage.error(err && err.message ? err.message : '加入下载任务失败')
        })
      } catch (err) {
        ElMessage.error(err && err.message ? err.message : '加入下载任务失败')
      }
    })
  }

  // Router
  app.use(router)

  // Internationalization (vue-i18n composition mode)
  // 注意：composition 模式下 i18n.global.locale 是 computed ref，
  // 必须通过 .value 赋值，直接 i18n.global.locale = xxx 不会生效。
  const localeManager = getLocaleManager()
  const initialLng = getLanguage(config.locale || 'en-US')
  localeManager.changeLanguageByLocale(initialLng)
  // Sync locale to vue-i18n（不依赖 i18next 的异步 changeLanguage 结果，避免竞态）
  i18n.global.locale.value = initialLng
  app.use(i18n)

  // Element Plus 组件按需导入（unplugin-vue-components），
  // 全局默认尺寸由 App.vue 的 el-config-provider 提供
  // Message service (replaces Vue.prototype.$msg / $message)
  const msg = createMsg(ElMessage, { showClose: true })
  app.config.globalProperties.$msg = msg
  app.config.globalProperties.$message = msg

  // Global component registration
  app.component('mo-icon', Icon)
  app.component('mo-extend-select', ExtendSelect)
  app.component('mo-hover-tip', HoverTip)
  app.component('mo-title-bar', TitleBar)
  app.component('mo-engine-client', EngineClient)
  app.component('mo-ipc', Ipc)
  app.component('mo-dynamic-tray', DynamicTray)
  app.component('mo-dynamic-dock', DynamicDock)
  app.component('mo-segmented-slider', SegmentedSlider)
  app.component('mo-task-subnav', TaskSubnav)
  app.component('mo-task-actions', TaskActions)
  app.component('mo-select-torrent', SelectTorrent)
  app.component('mo-select-directory', SelectDirectory)
  app.component('mo-show-in-folder', ShowInFolder)
  app.component('mo-drag-select', DragSelect)
  app.component('mo-history-directory', HistoryDirectory)
  app.component('mo-task-item', TaskItem)
  app.component('mo-task-item-actions', TaskItemActions)
  app.component('mo-task-list', TaskList)
  app.component('mo-task-progress', TaskProgress)
  app.component('mo-task-progress-info', TaskProgressInfo)
  app.component('mo-task-status', TaskStatus)
  app.component('mo-task-graphic', TaskGraphic)
  app.component('mo-task-connections', TaskConnections)
  app.component('mo-task-files', TaskFiles)
  app.component('mo-task-general', TaskGeneral)
  app.component('mo-task-trackers', TaskTrackers)
  app.component('mo-custom-date-picker', CustomDatePicker)

  // Register the Element Plus icons used by templates (14, not all 293)
  setupIcons(app)

  // Loading overlay
  const loading = ElLoading.service({
    fullscreen: true,
    background: 'rgba(0, 0, 0, 0.1)'
  })

  // Mount app (vuex-router-sync not needed - Pinia + vue-router 4 work natively)
  global.app = app.mount('#root')

  // Initialize currentPage after router is ready
  router.isReady().then(() => {
    try {
      const appStore = useAppStore()
      appStore.updateCurrentPage('/task')
    } catch (e) {
      console.warn('[Lerxu] Failed to update current page:', e)
    }
    dismissLoadingWhenReady(loading)
  })

  global.app.commands = commands
  import('./commands')
    .then(() => {
      // commands.js 注册完 application:* 命令后再握手，
      // 主进程据此补发后台休眠期间排队的命令。
      ipcRenderer.send('window:index-ready')
    })
    .catch((err) => {
      console.warn('[Lerxu] Failed to load commands:', err)
    })
}

/**
 * 关闭启动遮罩的时机：首屏结构画出来、并且**第一轮任务列表已经落地**。
 *
 * 原来是一个固定 400ms 的 setTimeout —— 无论界面多快就绪都要白等，慢的时候
 * 又可能盖不住空列表的闪烁。现在改成等真实信号：
 *   · 列表已加载（taskStore.listLoaded）→ 再等两帧（让 DOM/样式提交）后关闭；
 *   · 兜底 900ms：引擎迟迟不返回也不至于一直转圈。
 */
function dismissLoadingWhenReady (loading) {
  const taskStore = useTaskStore(pinia)
  let done = false
  let timer = null
  let unwatch = null

  const close = () => {
    if (done) return
    done = true
    if (timer) clearTimeout(timer)
    if (unwatch) unwatch()
    // 两帧：第一帧提交 Vue 的 DOM 更新，第二帧等样式/绘制落地，避免闪一下空态
    requestAnimationFrame(() => {
      requestAnimationFrame(() => loading.close())
    })
  }

  if (taskStore.listLoaded) {
    close()
    return
  }

  unwatch = watch(() => taskStore.listLoaded, (loaded) => {
    if (loaded) close()
  })
  timer = setTimeout(close, 900)
}

/**
 * 新建任务独立窗口的轻量引导：
 * 只挂载 AddTaskWindow（不启动主界面、EngineClient、托盘/停靠栏轮询），
 * 但仍复用同一套 Pinia 状态、主题/语言与全局组件注册。
 */
async function bootstrapAddTaskWindow () {
  const [{ default: AddTaskWindow }, { applyAddTaskPayload }] = await Promise.all([
    import('../add-task/AddTaskWindow.vue'),
    import('../add-task/applyPayload')
  ])

  const app = createApp(AddTaskWindow)
  app.use(pinia)

  const preferenceStore = usePreferenceStore(pinia)
  let config = {}
  try {
    config = (await preferenceStore.fetchPreference()) || {}
  } catch (err) {
    console.warn('[Lerxu] add-task window failed to load preference:', err)
  }
  const localeManager = getLocaleManager()
  const initialLng = getLanguage(config.locale || 'en-US')
  localeManager.changeLanguageByLocale(initialLng)
  i18n.global.locale.value = initialLng
  app.use(i18n)

  app.component('mo-icon', Icon)
  app.component('mo-hover-tip', HoverTip)
  app.component('mo-extend-select', ExtendSelect)
  app.component('mo-segmented-slider', SegmentedSlider)
  app.component('mo-select-torrent', SelectTorrent)
  app.component('mo-select-directory', SelectDirectory)
  app.component('mo-history-directory', HistoryDirectory)
  app.component('mo-task-files', TaskFiles)
  setupIcons(app)

  const appStore = useAppStore(pinia)
  try {
    const payload = await ipcRenderer.invoke('add-task:get-payload')
    applyAddTaskPayload(appStore, payload)
  } catch (err) {
    console.warn('[Lerxu] add-task window failed to load payload:', err)
  }

  global.app = app.mount('#root')
}

// Bootstrap: fetch preference using the shared Pinia instance,
// then init the app with the fetched config.
// The Pinia stores retain their state from the fetch into the mounted app.
if (isAddTaskWindow) {
  bootstrapAddTaskWindow().catch((err) => {
    console.error('[Lerxu] Failed to bootstrap add-task window:', err)
  })
} else {
  const preferenceStore = usePreferenceStore(pinia)
  preferenceStore.fetchPreference()
    .then((config) => {
      console.info('[Lerxu] load preference:', config)
      const taskStore = useTaskStore(pinia)
      taskStore.initializeViewMode(config)
      taskStore.initializeFilterDate(config)
      init(config)
    })
    .catch((err) => {
      alert(err)
    })
}
