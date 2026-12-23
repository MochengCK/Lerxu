<template>
  <div
    ref="root"
    class="mo-history-directory"
    :class="{ 'is-open': visible }"
  >
    <button
      type="button"
      class="mo-history-trigger"
      :class="{ 'has-custom-trigger': $slots.default }"
      :aria-label="t('task.directory-history')"
      @click="handleTriggerClick"
      @mouseenter="openOnHover"
      @mouseleave="scheduleClose"
    >
      <slot>
        <svg
          class="lc-history-clock"
          viewBox="0 0 24 24"
          width="13"
          height="13"
          aria-hidden="true"
        >
          <path
            fill="currentColor"
            d="M12 2a10 10 0 1 0 .001 20.001A10 10 0 0 0 12 2zm0 2a8 8 0 1 1 0 16 8 8 0 0 1 0-16zm-.7 3H13v5.6l3.9 2.3-.9 1.5L12 14.4V7z"
          ></path>
        </svg>
      </slot>
    </button>

    <!-- 浮层 Teleport 到 body + fixed 定位：新建任务弹窗的 .el-dialog__body
         是 overflow-y: auto 的滚动容器，内联的绝对定位浮层向上展开时
         上半截会被它裁掉（表现为被弹窗框住、显示不全）。挂到 body 后
         不再受任何滚动容器裁剪，位置按触发器矩形实时计算。 -->
    <Teleport to="body">
      <transition name="mo-history-fade">
        <div
          ref="dropdown"
          v-show="visible"
          class="mo-history-dropdown"
          :class="{ 'mo-history-dropdown--up': isUp }"
          :style="dropdownStyle"
          role="listbox"
          @mouseenter="cancelClose"
          @mouseleave="scheduleClose"
        >
          <!-- 搜索框固定在弹窗顶部，圆角悬浮、四周留白不贴边 -->
          <div class="mo-history-search" @click.stop>
            <el-icon class="mo-history-search__icon"><Search /></el-icon>
            <input
              v-model="keyword"
              type="text"
              class="mo-history-search__input"
              :placeholder="t('task.directory-search-placeholder')"
              spellcheck="false"
              autocomplete="off"
              @focus="cancelClose"
              @keydown.esc.stop="handleSearchEscape"
            >
            <button
              v-if="keyword"
              type="button"
              class="mo-history-search__clear"
              :aria-label="t('task.directory-search-clear')"
              @click="keyword = ''"
            >
              <el-icon><CircleClose /></el-icon>
            </button>
          </div>
          <div class="mo-history-body">
            <div
              v-if="filteredFavorites.length > 0"
              class="mo-history-section"
            >
              <!-- 收藏分组不显示标题，由每个收藏项上常亮的星标标识 -->
              <ul class="mo-directory-list">
                <li
                  v-for="directory in filteredFavorites"
                  :key="`favorite-${directory}`"
                  class="mo-directory-item"
                  :class="{ 'is-current': isCurrentDirectory(directory) }"
                  role="option"
                  :aria-selected="isCurrentDirectory(directory)"
                  :title="directory"
                  @click.stop="() => handleSelectItem(directory)"
                >
                  <span class="mo-directory-path">{{directory}}</span>
                  <span class="mo-directory-actions">
                    <el-icon
                      class="mo-directory-action icon-history-favorited"
                      :title="t('task.directory-favorite-remove')"
                      @click.stop="() => handleCancelFavoriteItem(directory)"
                    ><StarFilled /></el-icon>
                    <el-icon
                      class="mo-directory-action icon-history-remove"
                      :title="t('task.directory-remove')"
                      @click.stop="() => handleRemoveItem(directory)"
                    ><Delete /></el-icon>
                  </span>
                </li>
              </ul>
            </div>
            <div
              v-if="filteredHistory.length > 0"
              class="mo-history-section"
              :class="{ 'has-divider': filteredFavorites.length > 0 }"
            >
              <ul class="mo-directory-list">
                <li
                  v-for="directory in filteredHistory"
                  :key="`history-${directory}`"
                  class="mo-directory-item"
                  :class="{ 'is-current': isCurrentDirectory(directory) }"
                  role="option"
                  :aria-selected="isCurrentDirectory(directory)"
                  :title="directory"
                  @click.stop="() => handleSelectItem(directory)"
                >
                  <span class="mo-directory-path">{{directory}}</span>
                  <span class="mo-directory-actions">
                    <el-icon
                      v-if="showFavoriteAction"
                      class="mo-directory-action icon-history-favorite"
                      :title="t('task.directory-favorite-add')"
                      @click.stop="() => handleFavoriteItem(directory)"
                    ><Star /></el-icon>
                    <el-icon
                      class="mo-directory-action icon-history-remove"
                      :title="t('task.directory-remove')"
                      @click.stop="() => handleRemoveItem(directory)"
                    ><Delete /></el-icon>
                  </span>
                </li>
              </ul>
            </div>
            <div v-if="empty" class="mo-history-empty">
              <span class="mo-history-empty__icon">
                <el-icon><FolderOpened /></el-icon>
              </span>
              <span class="mo-history-empty__text">
                {{ hasAnyDirectory ? t('task.directory-search-empty') : t('task.directory-history-empty') }}
              </span>
            </div>
          </div>
        </div>
      </transition>
    </Teleport>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onBeforeUnmount, nextTick } from 'vue'
import { MAX_NUM_OF_DIRECTORIES } from '@shared/constants'
import { cloneArray } from '@shared/utils'
import { usePreferenceStore } from '@/store'
import { storeToRefs } from 'pinia'
import { Star, StarFilled, Delete, FolderOpened, Search, CircleClose } from '@element-plus/icons-vue'
import i18n from '@/plugins/i18n'

const { t } = i18n.global

const props = defineProps({
  width: {
    type: Number,
    default: 340
  },
  placement: {
    type: String,
    default: 'bottom-start'
  },
  // 当前输入框里的目录：与它相同的那条高亮，便于确认现在用的是哪一个
  current: {
    type: String,
    default: ''
  },
  // false：点击触发器不切换浮层（浮层只由悬停 / 外部点击控制），
  // 交给使用方在自定义内容上挂自己的点击动作（例如直接打开目录选择框）
  openOnClick: {
    type: Boolean,
    default: true
  }
})

const emit = defineEmits(['selected'])
defineOptions({ name: 'mo-history-directory' })

const preferenceStore = usePreferenceStore()
const { config } = storeToRefs(preferenceStore)

const root = ref(null)
const dropdown = ref(null)
const visible = ref(false)
// 底部搜索框关键字：按目录路径做大小写不敏感的子串过滤
const keyword = ref('')
// 浮层方向与实际位置（fixed 定位，随触发器位置 / 滚动实时更新）
const isUp = ref(false)
const dropdownStyle = ref({})
let closeTimer = null
let openTimer = null

// 悬停触发延迟（ms）：避免鼠标路过控件就弹出历史列表
const HOVER_OPEN_DELAY = 450

// 浮层与触发器之间的间距 / 视口最小留白 / 展开方向的最大高度
const PANEL_GAP = 6
const VIEWPORT_MARGIN = 8
const MAX_PANEL_HEIGHT = 300

const historyDirectories = computed(() => cloneArray(config.value?.historyDirectories, true))
const favoriteDirectories = computed(() => cloneArray(config.value?.favoriteDirectories, true))
const hasAnyDirectory = computed(() =>
  favoriteDirectories.value.length + historyDirectories.value.length > 0
)

const normalizedKeyword = computed(() => keyword.value.trim().toLowerCase())
const filteredFavorites = computed(() => filterDirectories(favoriteDirectories.value))
const filteredHistory = computed(() => filterDirectories(historyDirectories.value))

const empty = computed(() =>
  filteredFavorites.value.length + filteredHistory.value.length === 0
)

function filterDirectories (list) {
  const kw = normalizedKeyword.value
  if (!kw) {
    return list
  }
  return list.filter((dir) => `${dir || ''}`.toLowerCase().includes(kw))
}

const showFavoriteAction = computed(() =>
  favoriteDirectories.value.length < MAX_NUM_OF_DIRECTORIES
)

/** 目录比较口径：去掉首尾空白与末尾分隔符（根目录 "/"、"C:\" 本身保留） */
function normalizeDirectory (dir) {
  const value = `${dir || ''}`.trim()
  if (!value) {
    return ''
  }
  const trimmed = value.replace(/[\\/]+$/, '')
  return trimmed || value
}

function isCurrentDirectory (directory) {
  const current = normalizeDirectory(props.current)
  return !!current && normalizeDirectory(directory) === current
}

/**
 * 以触发器的矩形为基准算浮层位置：默认贴在上方（placement 以 top 开头）
 * 或下方，并留出间距；那一侧空间不够时自动翻到另一侧，高度也跟着收缩，
 * 保证浮层始终完整落在视口内。
 */
function updatePanelPosition () {
  if (!root.value) return
  const rect = root.value.getBoundingClientRect()
  const viewportW = window.innerWidth || document.documentElement.clientWidth
  const viewportH = window.innerHeight || document.documentElement.clientHeight
  const preferUp = `${props.placement}`.startsWith('top')
  const spaceAbove = rect.top - VIEWPORT_MARGIN
  const spaceBelow = viewportH - rect.bottom - VIEWPORT_MARGIN
  const needed = MAX_PANEL_HEIGHT + PANEL_GAP
  if (preferUp) {
    isUp.value = spaceAbove >= needed || spaceAbove >= spaceBelow
  } else {
    isUp.value = spaceBelow < needed && spaceAbove > spaceBelow
  }

  // 宽度：默认 props.width，窄窗口下收进视口；左边缘再夹一次，避免右侧出界
  const width = Math.max(Math.min(props.width, viewportW - VIEWPORT_MARGIN * 2), 200)
  const left = Math.min(
    Math.max(rect.left, VIEWPORT_MARGIN),
    viewportW - width - VIEWPORT_MARGIN
  )
  const available = Math.max((isUp.value ? spaceAbove : spaceBelow) - PANEL_GAP, 80)

  const next = {
    left: `${Math.round(left)}px`,
    width: `${Math.round(width)}px`,
    maxHeight: `${Math.round(Math.min(MAX_PANEL_HEIGHT, available))}px`
  }
  if (isUp.value) {
    next.bottom = `${Math.round(viewportH - rect.top + PANEL_GAP)}px`
    next.top = 'auto'
  } else {
    next.top = `${Math.round(rect.bottom + PANEL_GAP)}px`
    next.bottom = 'auto'
  }
  dropdownStyle.value = next
}

function openPanel () {
  if (visible.value) {
    return
  }
  // 每次展开都从完整列表开始，避免上次搜索词残留
  keyword.value = ''
  // 先摆好位置再显示，避免首帧出现在左上角
  updatePanelPosition()
  visible.value = true
  nextTick(updatePanelPosition)
}

function handleSearchEscape () {
  if (keyword.value) {
    keyword.value = ''
  } else {
    visible.value = false
  }
}

function toggle () {
  if (visible.value) {
    visible.value = false
  } else {
    openPanel()
  }
}

function handleTriggerClick (e) {
  // 点击时取消尚未触发的悬停延时展开
  cancelOpen()
  // openOnClick=false 时不拦截冒泡：文档点击监听会关掉正在悬停展示的浮层，
  // 点击事件继续传给外层（如打开系统目录选择框）
  if (!props.openOnClick) {
    return
  }
  e.stopPropagation()
  toggle()
}

function openOnHover () {
  cancelClose()
  if (visible.value || openTimer) {
    return
  }
  openTimer = setTimeout(() => {
    openTimer = null
    openPanel()
  }, HOVER_OPEN_DELAY)
}

function cancelOpen () {
  if (openTimer) {
    clearTimeout(openTimer)
    openTimer = null
  }
}

function isSearchFocused () {
  const active = document.activeElement
  return !!(active && dropdown.value && dropdown.value.contains(active))
}

function scheduleClose () {
  cancelOpen()
  cancelClose()
  // 搜索框有焦点时不因悬停离开关闭：输入过滤会让列表高度变化，
  // 顶部（或底部锚定）内容位移会触发鼠标离开事件，不能把弹窗直接关掉
  if (isSearchFocused()) {
    return
  }
  closeTimer = setTimeout(() => {
    if (isSearchFocused()) {
      return
    }
    visible.value = false
  }, 200)
}

function cancelClose () {
  if (closeTimer) {
    clearTimeout(closeTimer)
    closeTimer = null
  }
}

function handleDocClick (e) {
  // 点击任何位置都取消未触发的悬停展开
  cancelOpen()
  if (!visible.value) {
    return
  }
  // 浮层已经 Teleport 到 body，不在 root 的子树里，必须单独判断
  const inTrigger = root.value && root.value.contains(e.target)
  const inPanel = dropdown.value && dropdown.value.contains(e.target)
  if (!inTrigger && !inPanel) {
    visible.value = false
  }
}

function handleKeydown (e) {
  if (e.key === 'Escape' && visible.value) {
    visible.value = false
  }
}

/** 弹窗内容区 / 页面滚动、窗口缩放时，浮层跟着触发器走（捕获阶段监听所有滚动容器） */
function handleViewportChange () {
  if (visible.value) {
    updatePanelPosition()
  }
}

function handleSelectItem (directory) {
  emit('selected', directory.trim())
  visible.value = false
}

function handleFavoriteItem (directory) {
  preferenceStore.favoriteDirectory(directory)
}

function handleCancelFavoriteItem (directory) {
  preferenceStore.cancelFavoriteDirectory(directory)
}

function handleRemoveItem (directory) {
  preferenceStore.removeDirectory(directory)
}

onMounted(() => {
  document.addEventListener('click', handleDocClick)
  document.addEventListener('keydown', handleKeydown)
  document.addEventListener('scroll', handleViewportChange, true)
  window.addEventListener('resize', handleViewportChange)
})

onBeforeUnmount(() => {
  document.removeEventListener('click', handleDocClick)
  document.removeEventListener('keydown', handleKeydown)
  document.removeEventListener('scroll', handleViewportChange, true)
  window.removeEventListener('resize', handleViewportChange)
  cancelOpen()
  cancelClose()
})
</script>

<style lang="scss">
.mo-history-directory {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 100%;

  .mo-history-trigger {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    height: 100%;
    width: 28px;
    padding: 0;
    border: none;
    border-radius: 0;
    background: transparent;
    color: var(--lc-text-secondary);
    line-height: 1;
    cursor: pointer;
    transition: color 0.15s ease;

    &:hover {
      color: var(--lc-color-primary);
    }

    /* 自定义内容（如「存储路径文字 + 箭头」）：宽度随内容，不再固定为图标槽 */
    &.has-custom-trigger {
      width: auto;
      max-width: 100%;
      min-width: 0;
      padding: 0;
    }

    .lc-history-clock {
      display: block;
    }
  }
}

/* 浮层：Teleport 到 body + fixed 定位（见模板注释）。
   因此它不再是 .mo-history-directory 的子节点，样式不能嵌在那一层里。
   z-index 取 5200：高于 Element Plus 弹窗遮罩（macOS 透明模式下被提到
   5100 / 弹窗本体 5101），确保浮层盖在新建任务弹窗之上。 */
.mo-history-dropdown {
  /* 列表项悬停与「选中（当前路径）」底色：选中比悬停更亮一档，保持中性灰不偏蓝 */
  --mo-dir-hover-bg: var(--lc-table-hover-bg, #f5f7fa);
  --mo-dir-current-bg: #e4eaf1;
  /* 搜索框底色：与弹窗背景拉开明显差距，便于辨识 */
  --mo-search-bg: #e9eef5;
  position: fixed;
  z-index: 5200;
  max-height: 300px;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  box-sizing: border-box;
  padding: 0;
  border: 1px solid var(--lc-border-base);
  border-radius: 12px;
  background-color: var(--lc-bg-dropdown, #fff);
  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.16), 0 2px 8px rgba(0, 0, 0, 0.08);
}

.theme-dark .mo-history-dropdown {
  --mo-dir-current-bg: #454e5b;
  --mo-search-bg: #20242a;
}

.mo-history-body {
  flex: 1 1 auto;
  min-height: 0;
  /* 滚动条槽（stable 6px）+ 右内边距 4px = 右侧总留白 10px，与左侧 10px 对称；
     滚动条出现时正好落在右侧留白区内贴弹窗右缘，不额外挤占内容宽度 */
  padding: 0 4px 10px 10px;
  overflow-y: auto;
  overflow-x: hidden;
  scrollbar-gutter: stable;

  &::-webkit-scrollbar {
    width: 6px;
  }
  &::-webkit-scrollbar-track {
    background: transparent;
  }
  &::-webkit-scrollbar-thumb {
    border-radius: 999px;
    background-color: var(--lc-border-hover, #c0c4cc);
  }
}

.mo-history-fade-enter-active {
  transition: opacity 0.16s ease, transform 0.16s ease;
}
.mo-history-fade-leave-active {
  transition: opacity 0.12s ease, transform 0.12s ease;
}
.mo-history-fade-enter-from,
.mo-history-fade-leave-to {
  opacity: 0;
  transform: translateY(-4px) scale(0.985);
}
.mo-history-dropdown--up.mo-history-fade-enter-from,
.mo-history-dropdown--up.mo-history-fade-leave-to {
  transform: translateY(4px) scale(0.985);
}

.mo-history-section {
  & + & {
    margin-top: 4px;
    padding-top: 4px;
    border-top: 1px solid var(--lc-border-base);
  }
}

.mo-directory-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 0;
  margin: 0;
  list-style: none;
}

.mo-directory-item {
  display: flex;
  align-items: center;
  gap: 8px;
  height: 30px;
  min-height: 30px;
  box-sizing: border-box;
  padding: 4px 8px;
  border-radius: 8px;
  list-style: none;
  font-size: 13px;
  line-height: 20px;
  color: var(--lc-text-regular, #606266);
  cursor: pointer;
  outline: none;
  user-select: none;
  transition: background-color 0.12s ease, color 0.12s ease;

  &:hover,
  &:focus-visible {
    background-color: var(--mo-dir-hover-bg);
  }

  &:focus-visible {
    box-shadow: inset 0 0 0 1px var(--lc-color-primary);
  }

  /* 当前路径：比悬停更亮一档的中性底色 + 常规文字色，不用蓝色高亮 */
  &.is-current {
    background-color: var(--mo-dir-current-bg);
    color: var(--lc-text-regular, #606266);

    .mo-directory-path {
      font-weight: 500;
    }

    &:hover,
    &:focus-visible {
      background-color: var(--mo-dir-current-bg);
    }
  }
}

.mo-directory-path {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.mo-directory-actions {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  flex: 0 0 auto;
  margin-left: 2px;
}

.mo-directory-action {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  border-radius: 6px;
  font-size: 14px;
  color: var(--lc-text-secondary, #909399);
  opacity: 0;
  transform: translateX(2px);
  transition: opacity 0.12s ease, transform 0.12s ease, background-color 0.12s ease, color 0.12s ease;

  &:hover,
  &:focus-visible {
    background-color: var(--lc-subnav-hover-bg);
  }
}

/* 普通操作（加收藏 / 删除）仅悬停或键盘聚焦该行时显示 */
.mo-directory-item:hover .mo-directory-action,
.mo-directory-item:focus-within .mo-directory-action {
  opacity: 1;
  transform: none;
}

/* 已收藏的星标常亮：不随悬停隐藏，始终可见 */
.icon-history-favorited,
.mo-directory-item:hover .icon-history-favorited,
.mo-directory-item:focus-within .icon-history-favorited {
  opacity: 1;
  transform: none;
  color: var(--el-color-warning);
}

.icon-history-favorite:hover,
.icon-history-favorite:focus-visible {
  color: var(--el-color-warning);
}
.icon-history-remove:hover,
.icon-history-remove:focus-visible {
  color: var(--el-color-danger);
}

.mo-history-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 18px 12px 16px;

  &__icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 38px;
    height: 38px;
    border-radius: 50%;
    background-color: var(--lc-table-hover-bg, #f5f7fa);
    color: var(--lc-text-secondary, #909399);
    font-size: 18px;
  }

  &__text {
    font-size: 12px;
    line-height: 16px;
    color: var(--lc-text-secondary, #909399);
  }
}

/* 顶部搜索框：无边框、无阴影的独立圆角胶囊，四周留白不贴边，底色与弹窗背景对比明显；
   左右各留 10px，与列表选项（含右侧 6px 滚动条槽）宽度完全一致 */
.mo-history-search {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  gap: 6px;
  height: 30px;
  box-sizing: border-box;
  margin: 10px 10px 6px;
  padding: 0 9px;
  border: none;
  border-radius: 10px;
  background-color: var(--mo-search-bg, #e9eef5);
  box-shadow: none;

  &__icon {
    flex: 0 0 auto;
    font-size: 13px;
    color: var(--lc-text-secondary, #909399);
  }

  &__input {
    flex: 1 1 auto;
    min-width: 0;
    height: 100%;
    padding: 0;
    border: none;
    outline: none;
    background: transparent;
    color: var(--lc-text-regular, #606266);
    font-family: inherit;
    font-size: 12px;
    line-height: 16px;

    &::placeholder {
      color: var(--lc-text-placeholder, #8492a6);
    }
  }

  &__clear {
    flex: 0 0 auto;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 18px;
    height: 18px;
    padding: 0;
    border: none;
    border-radius: 50%;
    background: transparent;
    color: var(--lc-text-secondary, #909399);
    font-size: 13px;
    cursor: pointer;
    transition: background-color 0.12s ease, color 0.12s ease;

    &:hover,
    &:focus-visible {
      background-color: var(--lc-subnav-hover-bg);
      color: var(--lc-text-regular, #606266);
    }
  }
}

@media (hover: none) {
  .mo-directory-item .mo-directory-action {
    opacity: 1;
    transform: none;
  }
}
</style>
