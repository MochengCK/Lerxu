<template>
  <div
    class="lc-segmented"
    :class="[`lc-segmented--${size}`, { 'lc-segmented--icon-only': iconOnly }]"
    ref="root"
    role="group"
  >
    <div
      class="lc-segmented__indicator"
      :style="indicatorStyle"
    ></div>
    <mo-hover-tip
      v-for="opt in options"
      :key="opt.value"
      effect="dark"
      placement="bottom"
      :content="opt.tooltip || ''"
      :disabled="!opt.tooltip"
    >
      <div
        :class="[
          'lc-segmented__item',
          {
            'lc-segmented__item--active': isActive(opt),
            'lc-segmented__item--disabled': opt.disabled
          }
        ]"
        :ref="getItemRef(opt.value)"
        @click="onSelect(opt, $event)"
      >
        <mo-icon
          v-if="opt.icon"
          :name="opt.icon"
          :width="iconSize"
          :height="iconSize"
        />
        <span v-else class="lc-segmented__item-label">{{ opt.label }}</span>
      </div>
    </mo-hover-tip>
  </div>
</template>

<script setup>
import { ref, shallowRef, computed, watch, onMounted, onBeforeUnmount, nextTick } from 'vue'

defineOptions({ name: 'mo-segmented-slider' })

const props = defineProps({
  modelValue: {
    type: [String, Number],
    default: ''
  },
  options: {
    type: Array,
    default: () => []
  },
  size: {
    type: String,
    default: 'default',
    validator: v => ['default', 'mini'].includes(v)
  },
  iconOnly: {
    type: Boolean,
    default: false
  },
  iconSize: {
    type: Number,
    default: 14
  },
  stopPropagation: {
    type: Boolean,
    default: false
  }
})

const emit = defineEmits(['update:modelValue', 'change'])

const root = ref(null)
const itemWidths = shallowRef({})
let ro = null

// 模板 ref 回调按选项值缓存，避免每次渲染都生成新函数导致 Vue 反复解绑/重绑
const itemRefs = {}
const itemRefFns = new Map()

const getItemRef = (value) => {
  let fn = itemRefFns.get(value)
  if (!fn) {
    fn = (el) => {
      if (el) {
        itemRefs[value] = el
      } else {
        delete itemRefs[value]
        itemRefFns.delete(value)
      }
    }
    itemRefFns.set(value, fn)
  }
  return fn
}

const activeValue = computed(() => {
  const hit = props.options.find(opt => opt.value === props.modelValue && !opt.disabled)
  return hit ? hit.value : ''
})

const indicatorStyle = computed(() => {
  if (!activeValue.value) {
    return { opacity: 0, transform: 'translate3d(0,0,0)', width: '0px' }
  }
  const idx = props.options.findIndex(opt => opt.value === activeValue.value)
  if (idx < 0) {
    return { opacity: 0, transform: 'translate3d(0,0,0)', width: '0px' }
  }
  let translateX = 0
  for (let i = 0; i < idx; i++) {
    translateX += itemWidths.value[props.options[i].value] || 0
  }
  const width = itemWidths.value[activeValue.value] || 0
  return {
    opacity: width > 0 ? 1 : 0,
    width: width ? `${width}px` : '0px',
    transform: `translate3d(${translateX}px, 0, 0)`
  }
})

const isActive = (opt) => opt.value === activeValue.value && !opt.disabled

const onSelect = (opt, event) => {
  if (opt.disabled || opt.value === activeValue.value) {
    return
  }
  if (props.stopPropagation) {
    event && event.stopPropagation && event.stopPropagation()
  }
  emit('update:modelValue', opt.value)
  emit('change', opt.value, props.modelValue)
}

const measure = () => {
  const widths = {}
  props.options.forEach(opt => {
    const el = itemRefs[opt.value]
    if (el && el.offsetWidth) {
      widths[opt.value] = el.offsetWidth
    }
  })
  const prev = itemWidths.value
  const keys = Object.keys(widths)
  if (keys.length === Object.keys(prev).length && keys.every(k => prev[k] === widths[k])) {
    return
  }
  itemWidths.value = widths
}

const setupResizeObserver = () => {
  if (typeof ResizeObserver === 'undefined' || !root.value) {
    return
  }
  if (!ro) {
    ro = new ResizeObserver(() => measure())
  }
  ro.disconnect()
  ro.observe(root.value)
  props.options.forEach(opt => {
    const el = itemRefs[opt.value]
    if (el) {
      ro.observe(el)
    }
  })
}

const updateIndicator = () => {
  nextTick(measure)
}

// 选项变化才需要重新测量（值切换只需更新指示器位置，无需再触发一次布局读取）
watch(() => props.options, () => {
  nextTick(() => {
    measure()
    setupResizeObserver()
  })
}, { deep: true })

onMounted(() => {
  nextTick(() => {
    measure()
    setupResizeObserver()
  })
})

onBeforeUnmount(() => {
  if (ro) {
    ro.disconnect()
    ro = null
  }
  itemRefFns.clear()
})

defineExpose({ updateIndicator })
</script>

<style lang="scss">
  .lc-segmented {
    position: relative;
    display: inline-flex;
    /* 顶对齐而非居中：指示器绝对定位在 padding-box top:2px、高 22px，
       项高同为 22px，顶对齐才能与高亮完全重合（居中会下移 1px，
       视觉上高亮向上偏移） */
    align-items: flex-start;
    padding: 2px;
    background-color: transparent;
    border: 1px solid var(--lc-task-item-border);
    border-radius: 8px;
    box-sizing: border-box;
    height: 28px;
    flex-shrink: 0;
    overflow: hidden;

    &--mini {
      height: 26px;
    }

    &__indicator {
      position: absolute;
      top: 2px;
      left: 2px;
      height: 22px;
      border-radius: 6px;
      background-color: var(--lc-color-primary);
      transition: transform 0.25s cubic-bezier(0.34, 1.56, 0.64, 1),
                  width 0.25s cubic-bezier(0.34, 1.56, 0.64, 1),
                  opacity 0.18s ease;
      z-index: 1;
      pointer-events: none;
      will-change: transform, width, opacity;
    }

    &--mini &__indicator {
      height: 20px;
    }

    &__item {
      position: relative;
      z-index: 2;
      display: flex;
      align-items: center;
      justify-content: center;
      height: 22px;
      padding: 0 14px;
      border-radius: 6px;
      cursor: pointer;
      user-select: none;
      font-size: 13px;
      color: var(--lc-task-action);
      transition: color 0.2s ease;
      white-space: nowrap;

      &:hover {
        color: var(--lc-task-action-hover);
      }

      &--active {
        color: #fff;
        &:hover {
          color: #fff;
        }
      }

      &--disabled {
        cursor: not-allowed;
        opacity: 0.4;
        &:hover {
          color: var(--lc-task-action);
        }
      }
    }

    &--mini &__item {
      height: 20px;
      padding: 0 12px;
      font-size: 12px;
    }

    &--icon-only &__item {
      width: 28px;
      padding: 0;
    }

    &--icon-only.lc-segmented--mini &__item {
      width: 26px;
    }

    &__item-label {
      display: inline-block;
    }
  }

  /* 修复 el-tooltip 包裹元素尺寸（图标场景） */
  .lc-segmented--icon-only > span {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 28px;
    height: 22px;
    flex-shrink: 0;
  }

  .lc-segmented--icon-only.lc-segmented--mini > span {
    width: 26px;
    height: 20px;
  }

  /* 背景图模式下边框加亮 */
  .theme-light.has-app-background-image .lc-segmented,
  .theme-dark.has-app-background-image .lc-segmented {
    border-color: var(--lc-task-item-hover-border);
  }
</style>
