<template>
  <div class="lx-select" :id="id" :class="{ open, disabled }">
    <button ref="triggerRef" type="button" class="lx-select-trigger" :disabled="disabled" @click.stop="$emit('toggle')">
      <span class="lx-select-value">{{ currentLabel }}</span>
      <svg class="lx-select-arrow" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 6l4 4 4-4" /></svg>
    </button>

    <Teleport to="body">
      <div
        ref="menuRef"
        class="lx-select-menu"
        :class="{ open: menuOpen, 'drop-up': dropUp }"
        :hidden="!menuMounted"
        :style="menuStyle"
        @click.stop
        @scroll.stop
      >
        <div
          v-for="(option, index) in options"
          :key="index"
          class="lx-select-option"
          :class="{ selected: index === modelValue }"
          @click.stop="choose(index)"
        >
          <span>{{ option.label }}</span>
          <span v-if="index === modelValue" class="lx-select-check">✓</span>
        </div>
      </div>
    </Teleport>
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, reactive, ref, watch } from 'vue'

const props = defineProps({
  id: { type: String, required: true },
  options: { type: Array, default: () => [] },
  modelValue: { type: Number, default: 0 },
  disabled: { type: Boolean, default: false },
  open: { type: Boolean, default: false }
})
const emit = defineEmits(['toggle', 'select'])

const triggerRef = ref(null)
const menuRef = ref(null)
const menuMounted = ref(false)
const menuOpen = ref(false)
const dropUp = ref(false)
const menuStyle = reactive({ width: '0px', left: '0px', top: '0px' })
let hideTimer = 0
let enterRaf = 0

const currentLabel = computed(() => {
  const item = props.options[props.modelValue]
  return item ? item.label : '—'
})

function clearTimers () {
  if (hideTimer) {
    clearTimeout(hideTimer)
    hideTimer = 0
  }
  if (enterRaf) {
    cancelAnimationFrame(enterRaf)
    enterRaf = 0
  }
}

function positionMenu () {
  const menu = menuRef.value
  const trigger = triggerRef.value
  if (!menu || !trigger) return
  const rect = trigger.getBoundingClientRect()
  const width = Math.max(rect.width, 140)
  menuStyle.width = `${width}px`
  menuStyle.left = '0px'
  menuStyle.top = '0px'
  const height = menu.offsetHeight
  let left = Math.min(rect.left, window.innerWidth - width - 8)
  if (left < 8) {
    left = 8
  }
  let top = rect.bottom + 4
  let up = false
  if (top + height > window.innerHeight - 8) {
    top = Math.max(8, rect.top - height - 4)
    up = true
  }
  dropUp.value = up
  menuStyle.left = `${left}px`
  menuStyle.top = `${top}px`
}

async function showMenu () {
  clearTimers()
  menuOpen.value = false
  menuMounted.value = true
  await nextTick()
  const menu = menuRef.value
  if (!menu || !props.open) return
  positionMenu()
  // 先以隐藏态（opacity 0 + 下移）完成测量与定位，再在下一帧进入，
  // 否则同一次样式计算里会直接从 open 态开始，看不到动画
  void menu.offsetHeight
  enterRaf = requestAnimationFrame(() => {
    enterRaf = 0
    if (props.open) {
      menuOpen.value = true
    }
  })
}

function hideMenu () {
  if (enterRaf) {
    cancelAnimationFrame(enterRaf)
    enterRaf = 0
  }
  if (hideTimer) {
    clearTimeout(hideTimer)
    hideTimer = 0
  }
  menuOpen.value = false
  // 等淡出动画结束再真正隐藏（140ms + 一点余量）
  hideTimer = setTimeout(() => {
    hideTimer = 0
    if (!props.open) {
      menuMounted.value = false
      dropUp.value = false
    }
  }, 170)
}

function choose (index) {
  emit('select', index)
}

watch(() => props.open, (open) => {
  if (open) {
    showMenu()
  } else if (menuMounted.value) {
    hideMenu()
  }
}, { immediate: true })

watch(() => props.options, async () => {
  if (!props.open || !menuMounted.value) return
  await nextTick()
  if (props.open && menuRef.value) {
    positionMenu()
  }
}, { deep: true })

onBeforeUnmount(() => {
  clearTimers()
})
</script>
