<template>
  <el-dialog
    v-model="dialogVisible"
    class="preference-dialog"
    modal-class="preference-dialog-overlay"
    append-to-body
    :modal="true"
    :close-on-click-modal="true"
    :show-close="true"
    destroy-on-close
    @open="onDialogOpen"
    @closed="onDialogClosed"
  >
    <template #header>
      <!-- 顶栏只留右上角关闭按钮（Element Plus 自己的 .el-dialog__headerbtn）：
           左上角的「偏好设置」大标题改由侧边栏第一个分组标签「设置」承担，
           搜索框位于左侧侧边栏顶部。顶栏本身不占纵向空间，
           左侧一段留给侧边栏（见 preference-dialog.scss 的 --pref-header-h）。 -->
    </template>

    <div class="preference-dialog-body">
      <!-- 侧边栏导航：顶部搜索框 + 分组标签 + 分组内的选项 -->
      <nav class="preference-sidebar">
        <div class="preference-sidebar-search">
          <div
            class="pref-search"
            :class="{ 'is-focused': isSearchFocused }"
          >
            <el-icon class="pref-search__icon">
              <Search />
            </el-icon>
            <input
              ref="searchInput"
              v-model="searchKeyword"
              type="text"
              class="pref-search__input"
              :placeholder="t('preferences.search-settings')"
              @focus="isSearchFocused = true"
              @blur="isSearchFocused = false"
              @input="onSearchInput"
              @keydown.esc.prevent.stop="clearSearch"
            >
            <span
              v-if="searchKeyword"
              class="pref-search__clear"
              @mousedown.prevent
              @click="clearSearch"
            >
              <el-icon><Close /></el-icon>
            </span>
          </div>
        </div>
        <div class="preference-nav-scroll">
          <div
            v-for="section in preferenceNavSections"
            :key="section.key"
            class="preference-section"
          >
            <div class="preference-section-label">{{ section.label }}</div>
            <ul class="preference-nav-list">
              <li
                v-for="item in section.items"
                :key="item.value"
                class="preference-nav-item"
                :class="{ 'is-active': currentCategory === item.value }"
                @click="navPreference(item.value)"
              >
                <i class="preference-nav-icon">
                  <mo-icon
                    :name="item.icon"
                    width="17"
                    height="17"
                  />
                </i>
                <span class="preference-nav-label">{{ item.label }}</span>
              </li>
            </ul>
          </div>
        </div>
      </nav>

      <!-- 右侧设置内容 -->
      <div
        ref="contentRef"
        class="preference-content"
        :class="{ 'is-empty': noResults }"
      >
        <component
          :is="preferenceFormComponent"
          :category="currentCategory"
        />

        <div
          v-if="noResults"
          class="preference-empty"
        >
          <div class="preference-empty__inner">
            <svg
              class="preference-empty__icon"
              viewBox="0 0 120 100"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              aria-hidden="true"
            >
              <circle
                cx="54"
                cy="46"
                r="40"
                class="pe-halo"
              />
              <rect
                x="18"
                y="12"
                width="54"
                height="68"
                rx="10"
                class="pe-card"
              />
              <path
                d="M30 27h20M60 27h4"
                class="pe-row pe-row--strong"
              />
              <path
                d="M30 41h24M30 54h17M30 67h11"
                class="pe-row"
              />
              <circle
                cx="74"
                cy="62"
                r="24"
                class="pe-lens-halo"
              />
              <circle
                cx="74"
                cy="62"
                r="18"
                class="pe-lens"
              />
              <path
                d="M87 75l13 13"
                class="pe-handle"
              />
              <path
                d="M68 62h12"
                class="pe-mark"
              />
              <circle
                cx="14"
                cy="60"
                r="2.2"
                class="pe-dot"
              />
              <circle
                cx="100"
                cy="24"
                r="2.8"
                class="pe-dot"
              />
            </svg>
            <p class="preference-empty__text">
              {{ t('preferences.no-settings-found') }}
            </p>
          </div>
        </div>
      </div>
    </div>
  </el-dialog>
</template>

<script setup>
import { ref, computed, watch, nextTick, onBeforeUnmount } from 'vue'
import i18n from '@/plugins/i18n'
import { useAppStore, usePreferenceStore } from '@/store'
import { storeToRefs } from 'pinia'
import { Search, Close } from '@element-plus/icons-vue'
import PreferenceBasic from '@/components/Preference/Basic.vue'
import PreferenceAdvanced from '@/components/Preference/Advanced.vue'

// 导入侧边栏导航图标
import '@/components/Icons/preference-basic'
import '@/components/Icons/preference-appearance'
import '@/components/Icons/preference-transfer'
import '@/components/Icons/preference-bt'
import '@/components/Icons/preference-extension'
import '@/components/Icons/preference-task'
import '@/components/Icons/preference-file'
import '@/components/Icons/preference-advanced'
import '@/components/Icons/video'

const { t } = i18n.global
const appStore = useAppStore()
const preferenceStore = usePreferenceStore()

const { preferenceVisible, preferenceCategory, engineInfo } = storeToRefs(appStore)

const dialogVisible = computed({
  get: () => preferenceVisible.value,
  set: (val) => appStore.updatePreferenceVisible(val)
})

const currentCategory = computed(() => preferenceCategory.value || 'basic')

const contentRef = ref(null)
const searchInput = ref(null)
const isSearchFocused = ref(false)

// 侧边栏分类：与主窗口侧边栏同构，按「设置 → 下载 → 扩展」三组排列。
// 第一个分组标签「设置」同时充当弹窗标题（左上角原「偏好设置」大标题已移除）。
const preferenceNavSections = computed(() => [
  {
    key: 'settings',
    label: t('preferences.section-settings'),
    items: [
      { value: 'basic', label: t('preferences.basic'), icon: 'preference-basic' },
      { value: 'appearance', label: t('preferences.appearance'), icon: 'preference-appearance' }
    ]
  },
  {
    key: 'download',
    label: t('preferences.section-download'),
    items: [
      { value: 'transfer', label: t('preferences.transfer-settings'), icon: 'preference-transfer' },
      { value: 'bt', label: t('preferences.bt-settings'), icon: 'preference-bt' },
      { value: 'task', label: t('preferences.task-manage'), icon: 'preference-task' },
      { value: 'file', label: t('preferences.file-manage'), icon: 'preference-file' }
    ]
  },
  {
    key: 'media',
    label: t('preferences.section-media'),
    items: [
      { value: 'video', label: t('preferences.video'), icon: 'video' }
    ]
  },
  {
    key: 'extension',
    label: t('preferences.section-extension'),
    items: [
      { value: 'extension', label: t('preferences.browser-extensions'), icon: 'preference-extension' },
      { value: 'advanced', label: t('preferences.advanced'), icon: 'preference-advanced' }
    ]
  }
])

const preferenceFormComponent = computed(() => {
  switch (currentCategory.value) {
    case 'advanced':
      return PreferenceAdvanced
    default:
      return PreferenceBasic
  }
})

// --- 搜索 ---
const searchKeyword = computed({
  get: () => preferenceStore.searchKeyword,
  set: (val) => preferenceStore.updateSearchKeyword(val)
})

// 各分类下参与搜索的 i18n key，用于「当前分类没有命中时跳转到最近的命中分类」
const preferenceSearchIndex = computed(() => {
  return {
    basic: [
      'preferences.language', 'preferences.run-mode', 'preferences.shortcuts',
      'preferences.startup', 'preferences.open-at-login', 'preferences.auto-resume-all',
      'preferences.keep-window-state'
    ],
    appearance: [
      'preferences.theme', 'preferences.ui', 'preferences.background-image-select',
      'preferences.background-image-opacity',
      'preferences.background-image-frosted-strength',
      'preferences.background-ui-opacity', 'preferences.background-ui-opacity-scope',
      'preferences.background-ui-frosted-strength', 'preferences.background-ui-frosted-scope',
      'preferences.task-detail-frosted-strength',
      'preferences.hide-app-menu', 'preferences.auto-hide-window',
      'preferences.mac-native-transparent', 'preferences.show-progress-bar',
      'preferences.show-task-type-badge', 'preferences.task-detail-default-transparent',
      'preferences.tray-speedometer'
    ],
    transfer: [
      'preferences.default-dir', 'preferences.speed-limit',
      'preferences.transfer-speed-download'
    ],
    bt: [
      'preferences.bt-options', 'preferences.bt-seeding-settings',
      'preferences.bt-tracker', 'preferences.bt-transport-protocol',
      'preferences.bt-network-discovery', 'preferences.bt-port-settings',
      'preferences.bt-connections',
      'preferences.seed-ratio', 'preferences.seed-time', 'preferences.keep-seeding',
      'preferences.enable-dht', 'preferences.enable-dht6', 'preferences.enable-lpd',
      'preferences.enable-peer-exchange', 'preferences.enable-upnp',
      'preferences.enable-nat-pmp', 'preferences.bt-connect-protocol',
      'preferences.bt-save-metadata', 'preferences.bt-auto-download-content',
      'preferences.auto-sync-tracker', 'preferences.bt-auto-ban-bad-data',
      'preferences.bt-auto-ban-peer', 'preferences.bt-auto-ban-snubbing',
      'preferences.bt-auto-ban-zero-progress'
    ],
    task: [
      'preferences.task-behavior', 'preferences.clipboard-settings',
      'preferences.max-concurrent-downloads', 'preferences.max-connection-per-server',
      'preferences.continue', 'preferences.new-task-show-downloading',
      'preferences.no-confirm-before-delete-task',
      'preferences.auto-purge-record', 'preferences.show-task-completed-window',
      'preferences.task-completed-notify', 'preferences.clipboard-auto-paste',
      'preferences.clipboard-auto-open-add-task',
      'preferences.auto-open-task-progress-window'
    ],
    file: [
      'preferences.file-handling', 'preferences.security',
      'preferences.auto-categorize-files', 'preferences.set-file-mtime-on-complete',
      'preferences.enable-security-scan', 'preferences.security-scan-tool',
      'preferences.custom-security-scan-path', 'preferences.downloading-file-suffix'
    ],
    video: [
      'preferences.video', 'preferences.video-engine', 'preferences.merge-format',
      'preferences.merge-fragment', 'preferences.decode-threads', 'preferences.decode-mode'
    ],
    extension: [
      'preferences.browser-extensions', 'preferences.extension-channel',
      'preferences.extension-takeover', 'preferences.extension-filters',
      'preferences.extension-video-sniff',
      'preferences.extension-intercept-all-downloads',
      'preferences.extension-fallback-save-dialog',
      'preferences.extension-silent-download',
      'preferences.extension-shift-toggle-enabled',
      'preferences.extension-skip-file-extensions',
      'preferences.extension-exclude-domains',
      'preferences.extension-min-file-size',
      'preferences.video-detection-settings'
    ],
    advanced: [
      'preferences.auto-update', 'preferences.proxy', 'preferences.github-mirror',
      'preferences.rpc', 'preferences.download-protocol', 'preferences.engine',
      'preferences.video-merge', 'preferences.user-agent', 'preferences.developer'
    ]
  }
})

const preferenceSearchOrder = ['basic', 'appearance', 'transfer', 'bt', 'task', 'file', 'video', 'extension', 'advanced']

const noResults = ref(false)

let searchTimer = null
let rowFilterTimer = null

function categoryMatches (category, keyword) {
  const keys = preferenceSearchIndex.value[category] || []
  return keys.some(key => t(key).toLowerCase().includes(keyword))
}

function onSearchInput () {
  if (searchTimer) clearTimeout(searchTimer)
  searchTimer = setTimeout(() => {
    searchPreferences()
  }, 180)
}

function searchPreferences () {
  const keyword = (searchKeyword.value || '').trim().toLowerCase()
  preferenceStore.updateSearchKeyword(keyword)
  if (!keyword) {
    clearRowFilter()
    return
  }
  // 当前分类已有命中则不跳转，避免用户正在浏览的分类被抢走
  if (!categoryMatches(currentCategory.value, keyword)) {
    const matchedCategory = preferenceSearchOrder.find(cat => categoryMatches(cat, keyword))
    if (matchedCategory && matchedCategory !== currentCategory.value) {
      appStore.updatePreferenceCategory(matchedCategory)
    }
  }
  scheduleRowFilter()
}

/* 统一搜索过滤（卡片 + 行级）：命中的分组内只保留命中的设置行，让结果一眼可见。
   分组标题本身命中（例如搜索「代理」）时保留整组；全部未命中时由本组件在右侧
   内容区居中显示空状态，不再由 Basic / Advanced 各自维护一套过滤和绝对定位层。 */
function scheduleRowFilter () {
  if (rowFilterTimer) clearTimeout(rowFilterTimer)
  nextTick(applyRowFilter)
  rowFilterTimer = setTimeout(() => {
    nextTick(applyRowFilter)
  }, 200)
}

function clearRowFilter () {
  if (rowFilterTimer) {
    clearTimeout(rowFilterTimer)
    rowFilterTimer = null
  }
  noResults.value = false
  const root = contentRef.value
  if (!root) return
  root.querySelectorAll('.is-search-hidden').forEach(el => el.classList.remove('is-search-hidden'))
  root.querySelectorAll('.preference-card, .preference-bottom-actions').forEach(el => {
    el.style.display = ''
  })
}

function applyRowFilter () {
  const root = contentRef.value
  if (!root) return
  const keyword = (searchKeyword.value || '').trim().toLowerCase()
  const cards = root.querySelectorAll('.preference-card')

  root.querySelectorAll('.preference-bottom-actions').forEach(el => {
    el.style.display = keyword ? 'none' : ''
  })

  let visibleCount = 0
  cards.forEach(card => {
    // 每次显式重置 display，避免切分类或改关键词后残留上一次的隐藏状态
    if (!keyword) {
      card.style.display = ''
      card.querySelectorAll('.is-search-hidden').forEach(el => el.classList.remove('is-search-hidden'))
      return
    }

    const titleEl = card.querySelector('.card-title')
    const titleMatched = titleEl ? titleEl.textContent.toLowerCase().includes(keyword) : false
    const cardMatched = card.textContent.toLowerCase().includes(keyword)

    // 只处理「叶子行」，避免把仅用于布局的包装行一起隐藏
    const rows = Array.from(card.querySelectorAll('.form-item-sub'))
      .filter(row => !row.querySelector('.form-item-sub') && !row.querySelector('.form-item-sub-sub'))
    const matched = rows.filter(row => row.textContent.toLowerCase().includes(keyword))

    if (!cardMatched) {
      card.style.display = 'none'
      rows.forEach(row => row.classList.remove('is-search-hidden'))
      return
    }

    card.style.display = ''
    visibleCount++
    if (titleMatched || matched.length === 0) {
      rows.forEach(row => row.classList.remove('is-search-hidden'))
    } else {
      rows.forEach(row => row.classList.toggle('is-search-hidden', !matched.includes(row)))
    }
  })

  noResults.value = Boolean(keyword) && visibleCount === 0
  if (keyword) {
    root.scrollTop = 0
  }
}

function clearSearch () {
  if (searchTimer) clearTimeout(searchTimer)
  searchKeyword.value = ''
  preferenceStore.updateSearchKeyword('')
  clearRowFilter()
  nextTick(() => {
    if (searchInput.value) searchInput.value.focus()
  })
}

function navPreference (category = 'basic') {
  appStore.updatePreferenceCategory(category)
}

// 切换分类时重置内容区滚动位置与行过滤状态
watch(currentCategory, () => {
  nextTick(() => {
    if (contentRef.value) contentRef.value.scrollTop = 0
    if (searchKeyword.value) {
      scheduleRowFilter()
    } else {
      clearRowFilter()
    }
  })
})

// Cmd/Ctrl + F 聚焦搜索；Esc 有内容时先清空
function onDialogKeydown (event) {
  const isFind = (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'f'
  if (isFind) {
    event.preventDefault()
    if (searchInput.value) searchInput.value.focus()
  }
}

function onDialogOpen () {
  window.addEventListener('keydown', onDialogKeydown)
  nextTick(() => {
    if (contentRef.value) contentRef.value.scrollTop = 0
  })
  // 引擎能力可能还没拉回来（启动早期那次 getVersion 超时只返回空 features）⇒
  // 打开设置时补拉一次（「高级」里的引擎信息卡片读的是它）
  const features = (engineInfo.value && engineInfo.value.features) || []
  if (features.length === 0) {
    appStore.fetchEngineInfo().catch(() => {})
  }
}

function onDialogClosed () {
  window.removeEventListener('keydown', onDialogKeydown)
  if (searchTimer) clearTimeout(searchTimer)
  if (rowFilterTimer) clearTimeout(rowFilterTimer)
  preferenceStore.updateSearchKeyword('')
  isSearchFocused.value = false
  nextTick(clearRowFilter)
}

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onDialogKeydown)
  if (searchTimer) clearTimeout(searchTimer)
  if (rowFilterTimer) clearTimeout(rowFilterTimer)
  preferenceStore.updateSearchKeyword('')
})
</script>

<style lang="scss">
@import '@/components/Theme/Variables';
@import '@/components/Theme/Light/Variables';
@import './preference-dialog.scss';
</style>
