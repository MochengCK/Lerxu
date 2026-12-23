<template>
  <div
    ref="root"
    class="mo-option-select"
    :class="{ 'is-open': visible }"
  >
    <button
      type="button"
      class="mo-option-select__trigger"
      :class="{ 'is-placeholder': !selectedOption }"
      aria-haspopup="listbox"
      :aria-expanded="visible"
      @click.stop="toggle"
      @keydown.down.prevent="handleTriggerArrow(1, $event)"
      @keydown.up.prevent="handleTriggerArrow(-1, $event)"
      @keydown.enter.prevent="handleTriggerEnter"
      @keydown.esc.stop="closePanel"
    >
      <span class="mo-option-select__label">
        {{ selectedOption ? selectedOption.name : placeholder }}
      </span>
      <span class="mo-option-select__arrow" aria-hidden="true">
        <mo-icon name="chevron-right" width="12" height="12" />
      </span>
    </button>

    <!-- 浮层 Teleport 到 body + fixed 定位：新建任务弹窗内部是滚动容器，
         挂到 body 可避免向下展开时被裁剪；位置按触发器矩形实时计算 -->
    <Teleport to="body">
      <transition name="mo-option-select-fade">
        <div
          v-if="visible"
          ref="panel"
          class="mo-option-select__panel"
          :class="{ 'mo-option-select__panel--up': isUp }"
          :style="panelStyle"
          role="listbox"
        >
          <ul v-if="options.length > 0" class="mo-option-select__list" role="presentation">
            <li
              v-for="(option, index) in options"
              :key="option.id"
              class="mo-option-select__item"
              :class="{
                'is-selected': option.id === modelValue,
                'is-active': index === activeIndex
              }"
              role="option"
              :aria-selected="option.id === modelValue"
              @mouseenter="activeIndex = index"
              @click="handleSelect(option)"
            >
              <span class="mo-option-select__text">
                <span class="mo-option-select__name">{{ option.name }}</span>
                <span
                  v-if="option.detail"
                  class="mo-option-select__meta"
                >{{ option.detail }}</span>
              </span>
              <button
                v-if="option.removable !== false"
                type="button"
                class="mo-option-select__remove"
                tabindex="-1"
                :title="removeLabel"
                :aria-label="removeLabel"
                @click.stop="emit('remove', option.id)"
              >
                <el-icon><Delete /></el-icon>
              </button>
            </li>
          </ul>
          <div v-else class="mo-option-select__empty">{{ emptyText }}</div>
        </div>
      </transition>
    </Teleport>
  </div>
</template>

<script setup>
import { ref, computed, watch, nextTick, onMounted, onBeforeUnmount } from 'vue'
import { Delete } from '@element-plus/icons-vue'

defineOptions({ name: 'mo-option-select' })

const props = defineProps({
  options: {
    type: Array,
    default: () => []
  },
  modelValue: {
    type: String,
    default: ''
  },
  placeholder: {
    type: String,
    default: ''
  },
  emptyText: {
    type: String,
    default: ''
  },
  removeLabel: {
    type: String,
    default: ''
  }
})

const emit = defineEmits(['select', 'remove'])

const PANEL_GAP = 6
const VIEWPORT_MARGIN = 8
const MAX_PANEL_HEIGHT = 260

const root = ref(null)
const panel = ref(null)
const visible = ref(false)
const isUp = ref(false)
const panelStyle = ref({})
const activeIndex = ref(-1)

const selectedOption = computed(() =>
  props.options.find(option => option.id === props.modelValue) || null
)

function updatePanelPosition () {
  if (!root.value) return
  const trigger = root.value.querySelector('.mo-option-select__trigger') || root.value
  const rect = trigger.getBoundingClientRect()
  const triggerRadius = window.getComputedStyle(trigger).borderRadius || '7px'
  const viewportW = window.innerWidth || document.documentElement.clientWidth
  const viewportH = window.innerHeight || document.documentElement.clientHeight
  const spaceAbove = rect.top - VIEWPORT_MARGIN
  const spaceBelow = viewportH - rect.bottom - VIEWPORT_MARGIN
  const needed = MAX_PANEL_HEIGHT + PANEL_GAP
  isUp.value = spaceBelow < needed && spaceAbove > spaceBelow

  const width = Math.max(
    Math.min(Math.round(rect.width), viewportW - VIEWPORT_MARGIN * 2),
    180
  )
  const left = Math.min(
    Math.max(Math.round(rect.left), VIEWPORT_MARGIN),
    viewportW - width - VIEWPORT_MARGIN
  )
  const available = Math.max((isUp.value ? spaceAbove : spaceBelow) - PANEL_GAP, 80)
  const next = {
    left: `${left}px`,
    width: `${width}px`,
    borderRadius: triggerRadius,
    maxHeight: `${Math.round(Math.min(MAX_PANEL_HEIGHT, available))}px`
  }
  if (isUp.value) {
    next.bottom = `${Math.round(viewportH - rect.top + PANEL_GAP)}px`
    next.top = 'auto'
  } else {
    next.top = `${Math.round(rect.bottom + PANEL_GAP)}px`
    next.bottom = 'auto'
  }
  panelStyle.value = next
}

function openPanel () {
  if (visible.value) return
  const selectedIndex = props.options.findIndex(option => option.id === props.modelValue)
  activeIndex.value = selectedIndex >= 0 ? selectedIndex : (props.options.length > 0 ? 0 : -1)
  updatePanelPosition()
  visible.value = true
  nextTick(updatePanelPosition)
}

function closePanel () {
  if (visible.value) {
    visible.value = false
  }
}

function toggle () {
  if (visible.value) {
    closePanel()
  } else {
    openPanel()
  }
}

function handleTriggerArrow (delta, e) {
  // 阻止冒泡到 document 的键盘监听，避免同一次按键移动两步
  if (e) e.stopPropagation()
  if (!visible.value) {
    openPanel()
    return
  }
  moveActive(delta)
}

function handleTriggerEnter (e) {
  if (e) e.stopPropagation()
  if (!visible.value) {
    openPanel()
    return
  }
  const option = props.options[activeIndex.value]
  if (option) {
    handleSelect(option)
  }
}

function moveActive (delta) {
  const total = props.options.length
  if (total === 0) return
  const current = activeIndex.value < 0 ? 0 : activeIndex.value
  activeIndex.value = (current + delta + total) % total
}

function handleSelect (option) {
  emit('select', option.id)
  closePanel()
}

function handleDocClick (e) {
  if (!visible.value) return
  const inTrigger = root.value && root.value.contains(e.target)
  const inPanel = panel.value && panel.value.contains(e.target)
  if (!inTrigger && !inPanel) {
    closePanel()
  }
}

function handleKeydown (e) {
  if (!visible.value) return
  if (e.key === 'Escape') {
    closePanel()
    e.stopPropagation()
  } else if (e.key === 'ArrowDown') {
    e.preventDefault()
    moveActive(1)
  } else if (e.key === 'ArrowUp') {
    e.preventDefault()
    moveActive(-1)
  } else if (e.key === 'Enter') {
    const option = props.options[activeIndex.value]
    if (option) {
      e.preventDefault()
      handleSelect(option)
    }
  }
}

function handleViewportChange () {
  if (visible.value) {
    updatePanelPosition()
  }
}

watch(() => props.options.length, (len) => {
  if (visible.value && len === 0) {
    activeIndex.value = -1
  } else if (visible.value && activeIndex.value >= len) {
    activeIndex.value = Math.max(len - 1, 0)
  }
})

onMounted(() => {
  document.addEventListener('click', handleDocClick)
  document.addEventListener('keydown', handleKeydown)
  window.addEventListener('resize', handleViewportChange)
  window.addEventListener('scroll', handleViewportChange, true)
})

onBeforeUnmount(() => {
  document.removeEventListener('click', handleDocClick)
  document.removeEventListener('keydown', handleKeydown)
  window.removeEventListener('resize', handleViewportChange)
  window.removeEventListener('scroll', handleViewportChange, true)
})
</script>

<style lang="scss">
.mo-option-select {
  position: relative;
  width: 100%;
  min-width: 0;

  &__trigger {
    display: flex;
    align-items: center;
    gap: 6px;
    width: 100%;
    height: 24px;
    box-sizing: border-box;
    padding: 0 8px;
    border: 1px solid var(--lc-border-base, #dcdfe6);
    border-radius: var(--add-task-control-radius, 7px);
    /* 只显示边框，透出底层容器背景（与输入框一致） */
    background-color: transparent;
    color: var(--lc-text-regular, #606266);
    font-family: inherit;
    font-size: 12px;
    line-height: 16px;
    text-align: left;
    cursor: pointer;
    transition: border-color 0.15s ease;

    &:hover {
      border-color: var(--lc-border-hover, #c0c4cc);
    }

    &:focus-visible {
      outline: none;
      border-color: var(--lc-color-primary);
    }

    &.is-placeholder .mo-option-select__label {
      color: var(--lc-text-placeholder, #8492a6);
    }
  }

  &.is-open .mo-option-select__trigger {
    border-color: var(--lc-color-primary);
  }

  &__label {
    flex: 1 1 auto;
    min-width: 0;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  &__arrow {
    flex: 0 0 auto;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    color: var(--lc-text-secondary, #909399);
    transform: rotate(90deg);
    transition: transform 0.2s ease, color 0.15s ease;
  }

  &.is-open .mo-option-select__arrow {
    color: var(--lc-color-primary);
    transform: rotate(-90deg);
  }

  &__panel {
    /* 与历史路径弹窗一致：悬停 / 选中均为中性底色，选中比悬停更亮一档，不用蓝色 */
    --mo-option-hover-bg: var(--lc-table-hover-bg, #f5f7fa);
    --mo-option-current-bg: #e4eaf1;
    position: fixed;
    z-index: 5200;
    display: flex;
    flex-direction: column;
    box-sizing: border-box;
    padding: 4px;
    overflow: hidden;
    border: 1px solid var(--lc-border-base);
    border-radius: var(--add-task-control-radius, 7px);
    background-color: var(--lc-bg-dropdown, #fff);
    box-shadow: 0 12px 32px rgba(0, 0, 0, 0.16), 0 2px 8px rgba(0, 0, 0, 0.08);
  }

  &__list {
    flex: 1 1 auto;
    min-height: 0;
    margin: 0;
    padding: 0;
    list-style: none;
    overflow-y: auto;
    overflow-x: hidden;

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

  &__item {
    display: flex;
    align-items: center;
    gap: 8px;
    height: 32px;
    box-sizing: border-box;
    padding: 0 4px;
    border-radius: 6px;
    font-size: 13px;
    line-height: 20px;
    color: var(--lc-text-regular, #606266);
    cursor: pointer;
    user-select: none;
    transition: background-color 0.12s ease, color 0.12s ease;

    & + & {
      margin-top: 4px;
    }

    &:hover,
    &.is-active {
      background-color: var(--mo-option-hover-bg);
    }

    &.is-selected {
      background-color: var(--mo-option-current-bg);
      color: var(--lc-text-regular, #606266);

      .mo-option-select__name {
        font-weight: 500;
      }

      &:hover {
        background-color: var(--mo-option-current-bg);
      }
    }
  }

  &__text {
    display: flex;
    align-items: baseline;
    gap: 6px;
    flex: 1 1 auto;
    min-width: 0;
    overflow: hidden;
  }

  &__name {
    flex: 0 1 auto;
    min-width: 0;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  &__meta {
    flex: 0 1 auto;
    min-width: 0;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
    font-size: 12px;
    color: var(--lc-text-secondary, #909399);
  }

  &__remove {
    flex: 0 0 auto;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 22px;
    height: 22px;
    padding: 0;
    border: none;
    border-radius: 6px;
    background: transparent;
    color: var(--lc-text-secondary, #909399);
    font-size: 13px;
    opacity: 0;
    transform: translateX(2px);
    cursor: pointer;
    transition: opacity 0.12s ease, transform 0.12s ease, color 0.12s ease, background-color 0.12s ease;

    &:hover,
    &:focus-visible {
      color: var(--el-color-danger);
      background-color: var(--lc-subnav-hover-bg, rgba(0, 0, 0, 0.05));
    }
  }

  &__empty {
    padding: 16px 12px;
    text-align: center;
    font-size: 12px;
    line-height: 18px;
    color: var(--lc-text-secondary, #909399);
  }
}

.theme-dark .mo-option-select__panel {
  --mo-option-current-bg: #454e5b;
}

.mo-option-select-fade-enter-active {
  transition: opacity 0.16s ease, transform 0.16s ease;
}

.mo-option-select-fade-leave-active {
  transition: opacity 0.12s ease, transform 0.12s ease;
}

.mo-option-select-fade-enter-from,
.mo-option-select-fade-leave-to {
  opacity: 0;
  transform: translateY(-4px) scale(0.985);
}

.mo-option-select__panel--up.mo-option-select-fade-enter-from,
.mo-option-select__panel--up.mo-option-select-fade-leave-to {
  transform: translateY(4px) scale(0.985);
}

.mo-option-select__item:hover .mo-option-select__remove,
.mo-option-select__item:focus-within .mo-option-select__remove,
.mo-option-select__item.is-active .mo-option-select__remove {
  opacity: 1;
  transform: none;
}

@media (hover: none) {
  .mo-option-select__remove {
    opacity: 1;
    transform: none;
  }
}
</style>
