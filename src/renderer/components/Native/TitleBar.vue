<template>
  <div class="title-bar">
    <div
      v-if="showActions"
      class="title-bar-logo"
      :class="{ 'is-open': logoMenuVisible }"
      aria-label="Lerxu"
      @click.stop="toggleLogoMenu"
    >
      <!-- 纯文字 wordmark：Ler 深色 + xu 主题色，同字重同基线，
           阅读动线从文字色自然流向品牌色，无需图形元素即可成立 -->
      <span
        class="title-bar-logo__text"
      ><span class="title-bar-logo__text-main">Ler</span><span class="title-bar-logo__text-accent">xu</span></span>
      <svg class="title-bar-logo__chevron" viewBox="0 0 12 12" aria-hidden="true">
        <path class="title-bar-logo__chevron-path" d="M2.5 4.5L6 8l3.5-3.5" />
      </svg>
      <transition name="popup-scale">
        <div
          v-if="logoMenuVisible"
          ref="logoMenuRef"
          class="title-bar-logo__menu"
          @click.stop
          @mouseover="handleLogoMenuMouseOver"
          @mousemove="handleLogoMenuMouseMove"
          @mouseleave="handleLogoMenuMouseLeave"
        >
          <div
            v-for="menu in menuBarItems"
            :key="menu.id"
            class="title-bar-logo__menu-item"
            :class="{ 'is-active': activeMenu === menu.id }"
            :data-menu-id="menu.id"
            @mouseenter="handleMenuItemMouseEnter(menu.id, $event)"
            @click="handleMenuItemClick(menu.id)"
          >
            <span>{{ menu.label }}</span>
            <svg class="title-bar-logo__menu-item-arrow" viewBox="0 0 12 12" aria-hidden="true">
              <path class="title-bar-logo__menu-item-arrow-path" d="M4.5 2.5L8 6l-3.5 3.5" />
            </svg>
            <transition name="submenu-pop">
              <div
                v-if="activeMenu === menu.id && menu.items.length"
                class="title-bar-logo__submenu"
                :data-menu-id="menu.id"
                @mouseenter="handleSubmenuMouseEnter"
              >
                <template v-for="(item, index) in menu.items">
                  <div v-if="item.separator" :key="`sep-${index}`" class="title-bar-logo__submenu-separator"></div>
                  <div
                    v-else
                    :key="`${menu.id}-${index}`"
                    class="title-bar-logo__submenu-item"
                    :class="{ 'is-disabled': item.disabled }"
                    @click.stop="handleMenuAction(item)"
                  >
                    <span>{{ item.label }}</span>
                  </div>
                </template>
              </div>
            </transition>
          </div>
          <div class="title-bar-logo__menu-footer">
            <div class="title-bar-logo__separator"></div>
            <div class="title-bar-logo__menu-item" @click="handleMenuAction({ command: 'application:quit' })">
              <span>{{ t('app.quit') }}</span>
            </div>
          </div>
        </div>
      </transition>
    </div>
    <div class="title-bar-dragger"></div>
    <ul v-if="showActions" class="window-actions">
      <li @click="handleMinimize">
        <mo-hover-tip :content="t('window.minimize')" placement="bottom">
          <mo-icon name="win-minimize" width="12" height="12" />
        </mo-hover-tip>
      </li>
      <li @click="handleMaximize">
        <mo-hover-tip
          :content="isMaximized ? t('window.restore') : t('window.maximize')"
          placement="bottom"
        >
          <mo-icon :name="isMaximized ? 'win-restore' : 'win-maximize'" width="12" height="12" />
        </mo-hover-tip>
      </li>
      <li @click="handleClose" class="win-close-btn">
        <mo-hover-tip :content="t('window.close')" placement="bottom">
          <mo-icon name="win-close" width="12" height="12" />
        </mo-hover-tip>
      </li>
    </ul>
  </div>
</template>

<script setup>
// Options API 父组件通过 [TitleBar.name]: TitleBar 注册，必须有 name
defineOptions({ name: 'mo-title-bar' })

import { ref, computed, onMounted, onBeforeUnmount } from 'vue'
import i18n from '@/plugins/i18n' // vue-i18n legacy 模式下 useI18n() 会抛错，直接用共享实例
import { windowAction, getWindowBounds, setWindowBounds, getWindowState, onWindowStateChange } from '@/utils/nativeBridge'
import { ipcRenderer } from 'electron'
import is from '@shared/platform'
import { commands } from '@/components/CommandManager/instance'
import { TASK_STATUS } from '@shared/constants'
import { useTaskStore } from '@/store/task'
import { storeToRefs } from 'pinia'
import { isPointerMovingTowardRect, prunePointerSamples } from '@/utils/menuHoverIntent'
import '@/components/Icons/win-minimize'
import '@/components/Icons/win-maximize'
import '@/components/Icons/win-restore'
import '@/components/Icons/win-close'

defineProps({
  showActions: {
    type: Boolean
  }
})

const { t } = i18n.global

const logoMenuVisible = ref(false)
const activeMenu = ref('')
const logoMenuRef = ref(null)
const isMaximized = ref(false)
let stopWindowState = null

// 悬停切换二级弹窗的意图预判：
// 指针从主菜单选项斜着滑向已展开的二级弹窗时，途经下方其它主菜单项不能
// 立刻切走。新选项先进入 150ms 的候选期；期间若指针仍朝当前二级弹窗移动，
// 就保留旧弹窗并稍后再判断，直到指针进入二级弹窗（取消候选）或停下/转向
// （真正想选新选项，此时才切换）。
const MENU_SWITCH_DELAY_MS = 150
const MENU_INTENT_RECHECK_MS = 40
let menuSwitchTimer = null
let pendingMenu = ''
const pointerSamples = []


// 选中任务驱动菜单可用性：未选中任何任务时，暂停/继续/删除等
// 针对选中项的操作一律禁用（灰色不可点）
const taskStore = useTaskStore()
const { selectedGidList } = storeToRefs(taskStore)
const hasSelectedTasks = computed(() => selectedGidList.value.length > 0)

// 「暂停/恢复全部」基于全部任务列表判断是否存在可操作目标：
// aria2 pauseAll 作用于 active/waiting，unpauseAll 只作用于 paused；
// 没有可执行目标时菜单项同样禁用
const hasPausableTasks = computed(() =>
  taskStore.allTaskList.some(task =>
    [TASK_STATUS.ACTIVE, TASK_STATUS.WAITING].includes(task.status)
  )
)
const hasResumableTasks = computed(() =>
  taskStore.allTaskList.some(task => task.status === TASK_STATUS.PAUSED)
)

const menuBarItems = computed(() => {
  const needSelection = !hasSelectedTasks.value
  return [
  {
    id: 'file',
    label: t('menu.file'),
    items: [
      { label: t('task.new-task'), command: 'application:new-task' },
      { label: t('task.new-bt-task'), command: 'application:new-bt-task' },
      { label: t('task.open-torrent-file'), command: 'application:open-file' },
      { separator: true },
      { label: t('app.show'), command: 'application:show' },
      { label: t('app.preferences'), command: 'application:preferences' },
      { label: t('app.check-for-updates'), command: 'application:check-for-updates' },
      { separator: true },
      { label: t('app.quit'), command: 'application:quit' }
    ]
  },
  {
    id: 'task',
    label: t('menu.task'),
    items: [
      { label: t('app.task-list'), command: 'application:task-list' },
      { separator: true },
      { label: t('task.pause-task'), command: 'application:pause-task', disabled: needSelection },
      { label: t('task.resume-task'), command: 'application:resume-task', disabled: needSelection },
      { label: t('task.delete-task'), command: 'application:delete-task', disabled: needSelection },
      { label: t('task.move-task-up'), command: 'application:move-task-up', disabled: needSelection },
      { label: t('task.move-task-down'), command: 'application:move-task-down', disabled: needSelection },
      { separator: true },
      { label: t('task.pause-all-task'), command: 'application:pause-all-task', disabled: !hasPausableTasks.value },
      { label: t('task.resume-all-task'), command: 'application:resume-all-task', disabled: !hasResumableTasks.value },
      { label: t('task.select-all-task'), command: 'application:select-all-task', disabled: taskStore.allTaskList.length === 0 },
      { separator: true },
      { label: t('task.clear-recent-tasks'), command: 'application:clear-recent-tasks' }
    ]
  },
  {
    id: 'edit',
    label: t('menu.edit'),
    items: [
      { label: t('edit.undo'), role: 'undo' },
      { label: t('edit.redo'), role: 'redo' },
      { separator: true },
      { label: t('edit.cut'), role: 'cut' },
      { label: t('edit.copy'), role: 'copy' },
      { label: t('edit.paste'), role: 'paste' },
      { label: t('edit.delete'), role: 'delete' },
      { label: t('edit.select-all'), role: 'selectall' }
    ]
  },
  {
    id: 'window',
    label: t('menu.window'),
    items: [
      { label: t('window.reload'), role: 'reload' },
      { label: t('window.close'), role: 'close' },
      { label: t('window.minimize'), role: 'minimize' },
      { label: t('window.zoom'), role: 'zoom' },
      { label: t('window.toggle-fullscreen'), role: 'togglefullscreen' },
      { separator: true },
      { label: t('window.front'), role: 'front' }
    ]
  },
  {
    id: 'help',
    label: t('menu.help'),
    items: [
      { label: t('help.official-website'), command: 'help:official-website' },
      { label: t('help.release-notes'), command: 'help:release-notes' },
      { separator: true },
      { label: t('help.report-problem'), command: 'help:report-problem' },
      { separator: true },
      { label: t('help.toggle-dev-tools'), role: 'toggledevtools' }
    ]
  }
  ]
})

let _handleDocumentClick = null
let _appObserver = null

const observeAppClass = () => {
  const appEl = document.getElementById('app')
  if (!appEl) return
  const modalFlags = ['is-task-detail-open', 'is-task-plan-open']
  _appObserver = new MutationObserver(() => {
    if (modalFlags.some(cls => appEl.classList.contains(cls))) {
      closeLogoMenu()
    }
  })
  _appObserver.observe(appEl, { attributes: true, attributeFilter: ['class'] })
}

const clearMenuSwitchTimer = () => {
  if (menuSwitchTimer !== null) {
    clearTimeout(menuSwitchTimer)
    menuSwitchTimer = null
  }
}

const cancelPendingMenuSwitch = () => {
  clearMenuSwitchTimer()
  pendingMenu = ''
}

const recordMenuPointer = (event) => {
  if (!event || typeof event.clientX !== 'number' || typeof event.clientY !== 'number') {
    return
  }
  const now = performance.now()
  pointerSamples.push({ x: event.clientX, y: event.clientY, t: now })
  prunePointerSamples(pointerSamples, now)
}

const isPointerHeadingToActiveSubmenu = () => {
  if (!activeMenu.value || !logoMenuRef.value) {
    return false
  }
  const submenuEl = logoMenuRef.value.querySelector(
    `.title-bar-logo__submenu[data-menu-id="${activeMenu.value}"]`
  )
  if (!submenuEl) {
    return false
  }
  return isPointerMovingTowardRect(pointerSamples, submenuEl.getBoundingClientRect(), performance.now())
}

const trySwitchPendingMenu = () => {
  menuSwitchTimer = null
  if (!pendingMenu || !activeMenu.value || pendingMenu === activeMenu.value) {
    pendingMenu = ''
    return
  }
  // 指针还在斜向滑往当前二级弹窗：保留旧弹窗，稍后再确认一次
  if (isPointerHeadingToActiveSubmenu()) {
    menuSwitchTimer = setTimeout(trySwitchPendingMenu, MENU_INTENT_RECHECK_MS)
    return
  }
  activeMenu.value = pendingMenu
  pendingMenu = ''
  pointerSamples.length = 0
}

const handleMenuItemMouseEnter = (menuId, event) => {
  recordMenuPointer(event)
  if (!activeMenu.value) {
    cancelPendingMenuSwitch()
    activeMenu.value = menuId
    return
  }
  if (menuId === activeMenu.value) {
    cancelPendingMenuSwitch()
    return
  }
  // 其它选项先进入候选期：只有停在这里（或不再朝二级弹窗移动）才切换
  clearMenuSwitchTimer()
  pendingMenu = menuId
  menuSwitchTimer = setTimeout(trySwitchPendingMenu, MENU_SWITCH_DELAY_MS)
}

const handleMenuItemClick = (menuId) => {
  cancelPendingMenuSwitch()
  activeMenu.value = menuId
}

const handleSubmenuMouseEnter = (event) => {
  recordMenuPointer(event)
  cancelPendingMenuSwitch()
}

const handleLogoMenuMouseOver = (event) => {
  const target = event.target
  if (!target || typeof target.closest !== 'function') {
    return
  }
  if (target.closest('.title-bar-logo__submenu') ||
      target.closest('.title-bar-logo__menu-item[data-menu-id]')) {
    return
  }
  // 主菜单内边距、分隔线或底部「退出」项：不是可展开选项，收起二级弹窗
  cancelPendingMenuSwitch()
  activeMenu.value = ''
}

const handleLogoMenuMouseMove = (event) => {
  recordMenuPointer(event)
}

const handleLogoMenuMouseLeave = () => {
  cancelPendingMenuSwitch()
  activeMenu.value = ''
  pointerSamples.length = 0
}

// 关闭快捷弹窗时必须同步重置 activeMenu，否则残留的二级弹窗状态
// 会在下次打开时让子菜单立即处于展开状态
const closeLogoMenu = () => {
  cancelPendingMenuSwitch()
  pointerSamples.length = 0
  logoMenuVisible.value = false
  activeMenu.value = ''
}

const toggleLogoMenu = () => {
  if (logoMenuVisible.value) {
    closeLogoMenu()
  } else {
    cancelPendingMenuSwitch()
    pointerSamples.length = 0
    logoMenuVisible.value = true
  }
}

const handleMenuAction = (item) => {
  // 禁用项（如未选中任务时的暂停/继续/删除）不可触发
  if (item.disabled) return
  closeLogoMenu()
  if (item.command) {
    if (!commands.execute(item.command)) {
      ipcRenderer.send('command', item.command)
    }
    return
  }
  switch (item.role) {
    case 'undo': document.execCommand('undo'); break
    case 'redo': document.execCommand('redo'); break
    case 'cut': document.execCommand('cut'); break
    case 'copy': document.execCommand('copy'); break
    case 'paste': document.execCommand('paste'); break
    case 'delete': document.execCommand('delete'); break
    case 'selectall': document.execCommand('selectAll'); break
    case 'reload': windowAction('reload'); break
    case 'close': windowAction('close'); break
    case 'minimize': windowAction('minimize'); break
    case 'zoom': windowAction('toggle-maximize'); break
    case 'togglefullscreen': windowAction('toggle-fullscreen'); break
    case 'front': windowAction('front'); break
    case 'toggledevtools': windowAction('toggle-devtools'); break
  }
}

const handleMinimize = () => windowAction('minimize')
const handleMaximize = () => windowAction('toggle-maximize')
const handleClose = () => windowAction('close')

// --- 顶部拖拽带：按住控件拖动（macOS 与 Windows/Linux 自定义标题栏）---
// 顶部带的控件是 no-drag（保证可点击/输入），但 no-drag 会把拖拽整个吞掉；
// 弹窗遮罩打开时遮罩还会接管按压，控件自身根本收不到事件。因此在 document
// 层统一判断：按压点（用 elementsFromPoint 穿透遮罩与各层级栈）落在顶部带
// 控件上时进入“按住拖动”——位移超过阈值才移动窗口（普通点击不受影响），
// 拖动期间按屏幕坐标差 setPosition 跟手，结束后短时吞掉一次 click，
// 避免拖完顺手触发控件或误触弹窗遮罩的关闭。
// Windows/Linux 的整块头部拖拽区只铺到窗口按钮左缘（见 Task/TaskView.vue 的
// .task-window-drag-zone），窗口控制按钮本身仍由 DOM 点击处理。
const TITLE_DRAG_THRESHOLD = 4
const TITLE_DRAG_CLICK_SUPPRESS_MS = 250
const TITLE_BAND_CONTROL_SELECTOR = [
  // 主面板头部控件
  '.task-control-group', '.task-search-box', '.task-action-group', '.view-mode-nav',
  // 任务详情抽屉导航控件（抽屉挂在 body 上，同样属于顶部带）
  '.task-detail-nav-bar', '.task-detail-nav-actions'
].join(', ')
// 双击放大/还原只作用于任务列表顶部的四个组件（抽屉里的标签按钮保持自己的双击行为）
const TITLE_BAND_MAXIMIZE_SELECTOR = [
  '.task-control-group', '.task-search-box', '.task-action-group', '.view-mode-nav'
].join(', ')

// macOS 与 Windows/Linux 自定义标题栏都启用「按住顶部带控件拖动」：
// 控件本身是 no-drag（否则无法点击/输入），改由指针位移阈值区分点击与拖拽。
function _titleBandPressDragEnabled () {
  if (is.macOS()) {
    return true
  }
  const app = document.getElementById('app')
  return !!(app && app.classList.contains('has-custom-titlebar'))
}

let _titleDrag = null
let _titleDragRaf = 0
let _titleDragSuppressClickUntil = 0

function _hitTitleBandControl (x, y, selector = TITLE_BAND_CONTROL_SELECTOR) {
  const stack = document.elementsFromPoint
    ? document.elementsFromPoint(x, y)
    : [document.elementFromPoint(x, y)]
  return stack.some(el => el && el.closest && el.closest(selector))
}

function onDocumentPointerDown (e) {
  if (!_titleBandPressDragEnabled() || e.button !== 0 || !e.isPrimary) {
    return
  }
  if (!_hitTitleBandControl(e.clientX, e.clientY)) {
    return
  }
  _titleDrag = {
    pointerId: e.pointerId,
    startScreenX: e.screenX,
    startScreenY: e.screenY,
    lastScreenX: e.screenX,
    lastScreenY: e.screenY,
    // 窗口位置是异步取的（IPC）；拿到之前不移动，避免从 (0,0) 起跳
    winX: null,
    winY: null,
    started: false
  }
  const drag = _titleDrag
  getWindowBounds().then((bounds) => {
    if (_titleDrag === drag) {
      drag.winX = bounds.x
      drag.winY = bounds.y
    }
  }).catch(() => {})
  window.addEventListener('pointermove', onDocumentPointerMove, true)
  window.addEventListener('pointerup', onDocumentPointerEnd, true)
  window.addEventListener('pointercancel', onDocumentPointerEnd, true)
}

function onDocumentPointerMove (e) {
  const st = _titleDrag
  if (!st || e.pointerId !== st.pointerId) {
    return
  }
  // 指针拖出窗口再回来时收不到 pointerup，用按键状态兜底结束
  if (!(e.buttons & 1)) {
    onDocumentPointerEnd(e)
    return
  }
  st.lastScreenX = e.screenX
  st.lastScreenY = e.screenY
  if (!st.started) {
    if (Math.abs(e.screenX - st.startScreenX) < TITLE_DRAG_THRESHOLD &&
        Math.abs(e.screenY - st.startScreenY) < TITLE_DRAG_THRESHOLD) {
      return
    }
    st.started = true
  }
  if (_titleDragRaf) {
    return
  }
  _titleDragRaf = window.requestAnimationFrame(() => {
    _titleDragRaf = 0
    const s = _titleDrag
    if (!s || !s.started) {
      return
    }
    if (s.winX == null || s.winY == null) {
      return
    }
    setWindowBounds({
      x: Math.round(s.winX + (s.lastScreenX - s.startScreenX)),
      y: Math.round(s.winY + (s.lastScreenY - s.startScreenY))
    })
  })
}

function onDocumentPointerEnd (e) {
  const st = _titleDrag
  if (!st || e.pointerId !== st.pointerId) {
    return
  }
  if (st.started) {
    _titleDragSuppressClickUntil = Date.now() + TITLE_DRAG_CLICK_SUPPRESS_MS
  }
  _detachDocumentTitleDrag()
}

function _detachDocumentTitleDrag () {
  if (_titleDragRaf) {
    window.cancelAnimationFrame(_titleDragRaf)
    _titleDragRaf = 0
  }
  _titleDrag = null
  window.removeEventListener('pointermove', onDocumentPointerMove, true)
  window.removeEventListener('pointerup', onDocumentPointerEnd, true)
  window.removeEventListener('pointercancel', onDocumentPointerEnd, true)
}

function onDocumentClickCapture (e) {
  if (Date.now() < _titleDragSuppressClickUntil) {
    e.stopPropagation()
    e.preventDefault()
  }
}

// 双击顶部四个组件与双击原生标题栏一样切换最大化/还原。
// 使用 document 捕获阶段：组件自身是 no-drag，事件仍由控件接收；
// 拖拽刚结束时忽略，避免拖完后的双击误触解放大。
function onDocumentDoubleClick (e) {
  if (e.button !== 0 || !_titleBandPressDragEnabled()) {
    return
  }
  if (Date.now() < _titleDragSuppressClickUntil) {
    return
  }
  if (!_hitTitleBandControl(e.clientX, e.clientY, TITLE_BAND_MAXIMIZE_SELECTOR)) {
    return
  }
  e.preventDefault()
  e.stopPropagation()
  windowAction('toggle-maximize')
}

onMounted(() => {
  getWindowState().then((state) => {
    if (state) isMaximized.value = !!state.maximized
  }).catch(() => {})
  stopWindowState = onWindowStateChange((state) => {
    if (state) isMaximized.value = !!state.maximized
  })
  _handleDocumentClick = () => {
    if (logoMenuVisible.value) {
      closeLogoMenu()
    }
  }
  document.addEventListener('click', _handleDocumentClick)
  document.addEventListener('pointerdown', onDocumentPointerDown, true)
  document.addEventListener('click', onDocumentClickCapture, true)
  document.addEventListener('dblclick', onDocumentDoubleClick, true)
  observeAppClass()
})

onBeforeUnmount(() => {
  if (stopWindowState) {
    stopWindowState()
    stopWindowState = null
  }
  cancelPendingMenuSwitch()
  if (_handleDocumentClick) {
    document.removeEventListener('click', _handleDocumentClick)
  }
  document.removeEventListener('pointerdown', onDocumentPointerDown, true)
  document.removeEventListener('click', onDocumentClickCapture, true)
  document.removeEventListener('dblclick', onDocumentDoubleClick, true)
  if (_titleDrag) {
    _detachDocumentTitleDrag()
  }
  if (_appObserver) {
    _appObserver.disconnect()
    _appObserver = null
  }
})
</script>

<style lang="scss">
.title-bar {
  position: fixed;
  top: 0;
  left: 0;
  display: flex;
  flex-direction: row;
  width: 100%;
  height: 42px;
  background: transparent;
  background-color: transparent;
  isolation: isolate;
  /* 20000：远高于 Element Plus popper 的全局递增 z-index（自 2000 起只增不减），
     避免长期使用后设置页下拉等弹层盖住标题栏；
     弹窗打开时由下方 .is-*-open 规则压回 5000，让遮罩正常覆盖 */
  z-index: 20000;
  pointer-events: none;
  .title-bar-dragger {
    margin: 0;
    flex: 1;
    user-select: none;
    -webkit-app-region: drag;
    -webkit-user-select: none;
    pointer-events: auto;
  }
  .title-bar-title {
    display: flex;
    align-items: center;
    max-width: 320px;
    margin-left: 16px;
    margin-top: 6px;
    height: 30px;
    pointer-events: auto;
    -webkit-app-region: drag;
    color: var(--lc-text-primary);
    font-size: 16px;
    font-weight: 500;
    @media only screen and (min-width: 568px) {
      margin-left: 36px;
    }
  }
  .title-bar-title__text {
    display: block;
    max-width: 100%;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .window-actions {
    opacity: 0.4;
    transition: opacity 300ms cubic-bezier(0.23, 1, 0.32, 1);
    list-style: none;
    padding: 0;
    margin: 0;
    z-index: 20010;
    font-size: 0;
    pointer-events: auto;
    -webkit-app-region: no-drag;
    display: flex;
    align-items: stretch;
    height: 42px;
    &:hover {
      opacity: 1;
    }
    > li {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      padding: 0 18px;
      height: 100%;
      font-size: 16px;
      margin: 0;
      color: var(--lc-text-primary);
      -webkit-app-region: no-drag;
      /* 悬停提示触发层撑满整个窗口按钮，鼠标进入按钮任意位置都会弹出名称提示 */
      > .lc-hover-tip__trigger {
        width: 100%;
        height: 100%;
        justify-content: center;
        -webkit-app-region: no-drag;
      }
      &:hover {
        background-color: rgba(0, 0, 0, 0.08);
      }
      &.win-close-btn:hover {
        background-color: #fd0007;
      }
    }
  }
}
/* Windows/Linux 自定义标题栏：三个窗口按钮改成悬浮在任务面板右上角内的
   圆角小块。上留 18px（与工具栏同一行 y=18..46）、右留 22px（面板距窗口 8px + 卡片视觉内边距 14px）：
   任务面板自身从 8px 起，圆角 12px，按钮背景完整落在圆角面板内，右缘又与
   任务卡片右边框对齐（常驻滚动条槽 6px 已在任务列表的右内边距里扣掉），
   不贴窗口边也不压到圆角裁切处。
   单个按钮是 28×28 的圆角正方形、间隔 6px，底边在 40px。
   顶部标题栏拖拽条只保留面板上方的 8px 窗口间隙，不压住已上移到同一行
   （y=18..46）的任务工具栏；面板头部自身作为拖拽区、控件 no-drag，
   与 macOS 的拖拽方案一致（见 Task/TaskView.vue）。 */
.has-custom-titlebar .title-bar .title-bar-dragger {
  margin-left: 0;
  height: 8px;
}
.has-custom-titlebar .title-bar .window-actions {
  opacity: 1;
  height: 28px;
  margin: 18px 22px 0 0;
  gap: 6px;
  align-self: flex-start;
  align-items: center;
  > li {
    width: 28px;
    height: 28px;
    padding: 0;
    border-radius: 8px;
    box-sizing: border-box;
    transition: background-color 0.18s ease, color 0.18s ease;
  }
}
/* Windows/Linux 自定义标题栏：三个窗口按钮常亮（100% 不透明），
   打开任务详情/计划弹窗时也不降透明度 */
#app.has-custom-titlebar .title-bar .window-actions,
#app.has-custom-titlebar .title-bar:hover .window-actions,
#app.has-custom-titlebar .title-bar .window-actions:hover {
  opacity: 1;
}
.has-custom-titlebar .title-bar .title-bar-logo {
  position: relative;
  display: inline-flex;
  align-items: center;
  height: 38px;
  padding: 0 14px;
  align-self: flex-start;
  margin-left: 6px;
  margin-top: 4px;
  cursor: pointer;
  pointer-events: auto;
  -webkit-app-region: no-drag;
  user-select: none;
  &::before {
    content: '';
    position: absolute;
    inset: 5px;
    border-radius: 8px;
    background-color: transparent;
    transition: background-color 0.2s ease;
  }
  &:hover::before,
  &.is-open::before {
    background-color: rgba(26, 35, 50, 0.1);
  }
  /* 纯文字 wordmark：同一字体同一字重，ler 文字色 + xu 主题色，
     颜色沿阅读方向自然过渡，无图形元素，天然一体 */
  &__text {
    position: relative;
    z-index: 1;
    /* 标题栏视觉中心略高于几何中心，文字整体上移以对齐视觉重心 */
    margin-top: -2px;
    display: inline-flex;
    align-items: baseline;
    font-family: 'Inter', 'Segoe UI Variable Display', 'Segoe UI', -apple-system, BlinkMacSystemFont, system-ui, 'Helvetica Neue', Arial, sans-serif;
    font-size: 15.5px;
    font-weight: 750;
    letter-spacing: -0.02em;
    line-height: 1;
    transition: color 0.2s ease, opacity 0.2s ease;
  }
  &__text-main {
    color: var(--lc-text-primary);
    transition: color 0.2s ease;
  }
  &__text-accent {
    color: var(--lc-color-primary);
    transition: color 0.2s ease;
  }
  &__chevron {
    position: relative;
    z-index: 1;
    width: 10px;
    height: 10px;
    display: block;
    align-self: center;
    margin-top: -1px;
    margin-left: 7px;
    transition: transform 0.2s ease;
  }
  &.is-open .title-bar-logo__chevron { transform: rotate(180deg); }
  &__chevron-path {
    fill: none;
    stroke: var(--lc-text-secondary);
    stroke-width: 1.6;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  &__menu {
    position: absolute;
    top: 42px;
    left: 6px;
    min-width: 160px;
    padding: 4px;
    border-radius: var(--lc-radius-dropdown);
    background-color: var(--lc-bg-popover);
    box-shadow: 0 6px 24px rgba(0, 0, 0, 0.12);
    z-index: 20020;
    pointer-events: auto;
    -webkit-app-region: no-drag;
  }
  &__menu-item {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 6px 10px;
    border-radius: 6px;
    font-size: 13px;
    line-height: 16px;
    color: var(--lc-text-primary);
    cursor: pointer;
    white-space: nowrap;
    user-select: none;
    transition: background-color 0.15s ease, color 0.15s ease;
    &:hover,
    &.is-active {
      color: var(--lc-text-primary);
      background-color: var(--lc-bg-hover);
    }
  }
  &__menu-item-arrow {
    flex-shrink: 0;
    width: 10px;
    height: 10px;
    display: block;
    opacity: 0.7;
  }
  &__menu-item-arrow-path {
    fill: none;
    stroke: var(--lc-text-secondary);
    stroke-width: 1.6;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  &__submenu {
    position: absolute;
    top: -4px;
    left: 100%;
    min-width: 176px;
    padding: 4px;
    border-radius: var(--lc-radius-dropdown);
    background-color: var(--lc-bg-popover);
    box-shadow: 0 6px 24px rgba(0, 0, 0, 0.12);
    max-height: 400px;
    overflow-y: auto;
  }
  &__submenu-item {
    display: flex;
    align-items: center;
    padding: 6px 10px;
    border-radius: 6px;
    font-size: 13px;
    line-height: 16px;
    color: var(--lc-text-primary);
    cursor: pointer;
    white-space: nowrap;
    user-select: none;
    transition: background-color 0.15s ease;
    &:hover { background-color: var(--lc-bg-hover); }
    /* 禁用项：无选中任务时的暂停/继续/删除等，灰色且完全不可交互 */
    &.is-disabled {
      color: var(--lc-text-disabled);
      cursor: default;
      pointer-events: none;
    }
  }
  &__submenu-separator {
    height: 1px;
    margin: 3px 10px;
    /* border-light 介于默认的 border-lighter（几乎不可见）与 border-base（过重）之间 */
    background-color: var(--lc-border-light);
  }
  &__menu-footer { padding: 2px 0 2px; }
  &__separator {
    height: 1px;
    margin: 3px 10px;
    background-color: var(--lc-border-light);
  }
}
.submenu-pop-enter-active,
.submenu-pop-leave-active {
  transition: opacity 0.16s ease, transform 0.2s cubic-bezier(0.22, 1, 0.36, 1);
  transform-origin: left center;
}
.submenu-pop-enter-from { opacity: 0; transform: scale(0.85); }
.submenu-pop-leave-to { opacity: 0; transform: scale(0.85); }
.theme-dark .has-custom-titlebar .title-bar .title-bar-logo {
  &:hover::before,
  &.is-open::before { background-color: var(--lc-bg-hover); }
}
.is-preference-window .title-bar .title-bar-logo { display: none; }
#app:not(.has-custom-titlebar):not(.is-mac) .title-bar .title-bar-dragger {
  -webkit-app-region: no-drag;
  pointer-events: none;
}
/* macOS：顶部拖拽条 = 20px（面板间隙 8px + 头部 margin 6px + 头部内偏移 6px），
   正好停在任务面板控件行（搜索框/按钮）的上沿，不会吃掉控件点击；
   控件行所在的头部本身也参与拖拽（见 Task/TaskView.vue），
   拖拽带从窗口顶一直延伸到控件行下沿，只有控件本体是 no-drag。
   左侧导航首个分区标签在 28px 起（让开红绿灯），且不可交互，不冲突。 */
#app.is-mac .title-bar {
  height: 20px;
}
.has-custom-titlebar .title-bar .title-bar-title {
  margin-left: 16px;
  @media only screen and (min-width: 568px) { margin-left: 36px; }
}
.has-three-column-layout .title-bar .title-bar-title {
  margin-left: calc(200px + 6px + 6px);
  transition: margin-left 0.35s cubic-bezier(0.22, 1, 0.36, 1);
  @media only screen and (min-width: 568px) { margin-left: calc(200px + 6px + 6px); }
}
.has-three-column-layout.is-aside-auto-hide:not(.is-aside-hovered) .title-bar .title-bar-title {
  margin-left: 16px;
  @media only screen and (min-width: 568px) { margin-left: 36px; }
}
.show-window-actions .title-bar {
  background: transparent;
  background-color: transparent;
}
.is-task-detail-open .title-bar { z-index: 5000; }
.is-task-plan-open .title-bar { z-index: 5000; }
/* macOS：任务计划等居中弹窗打开后，弹窗遮罩盖住面板头部，
   头部自带的拖拽区失效——把顶部拖拽条顺势延伸到头部带下沿
   （58px = 面板顶部 8px + 头部 margin 6px + 头部高 44px），
   让打开弹窗前后的顶部可拖拽区域保持一致（弹窗本体居中，
   此 58px 带内没有弹窗的交互元素，不会挡住弹窗操作）。 */
#app.is-mac.is-task-plan-open .title-bar {
  height: 58px;
}
.is-task-detail-open.show-window-actions .title-bar,
.is-task-plan-open.show-window-actions .title-bar {
  background: transparent;
  backdrop-filter: none;
  -webkit-backdrop-filter: none;
}
.is-task-detail-open .title-bar .title-bar-title,
.is-task-plan-open .title-bar .title-bar-title { opacity: 0.4; }
.is-task-detail-open .title-bar .title-bar-logo,
.is-task-plan-open .title-bar .title-bar-logo { display: none; }
.is-task-detail-open.show-window-actions .title-bar::before,
.is-task-plan-open.show-window-actions .title-bar::before { display: none; }
.is-task-detail-open .title-bar:hover .window-actions,
.is-task-plan-open .title-bar:hover .window-actions { opacity: 0.4; }
.is-task-detail-open .title-bar .window-actions:hover,
.is-task-plan-open .title-bar .window-actions:hover { opacity: 1; }
.is-preference-window .title-bar .title-bar-dragger { margin-left: 220px; }
.is-preference-window .title-bar {
  /* 偏好设置窗口下，标题栏取色与内容面板（--lc-bg-panel）一致：
     明色为白、暗色为深蓝灰，避免顶部出现与程序背景脱节的纯黑/纯白条带。
     用 !important 压住通用的 .show-window-actions { background: transparent }，
     这是偏好设置窗口下的确定性设计决策。 */
  background: var(--lc-bg-panel) !important;
  background-color: var(--lc-bg-panel) !important;
  backdrop-filter: none !important;
  -webkit-backdrop-filter: none !important;
  border-bottom: none !important;
}
html.mac-native-transparent .is-preference-window .title-bar {
  /* 偏好设置窗口即使在 macOS 原生透明模式下也保持纯色，
     防止毛玻璃出现与内容面板不同的色相 */
  background-color: var(--lc-bg-panel);
  backdrop-filter: none;
  -webkit-backdrop-filter: none;
}
@media only screen and (min-width: 568px) {
  .title-bar {
    .title-bar-title { margin-left: 36px; }
  }
}
</style>
