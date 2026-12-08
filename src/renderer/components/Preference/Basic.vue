<template>
  <el-main class="panel-content">
    <el-form
      ref="basicForm"
      class="form-preference"
      label-position="right"
      size="small"
      :model="form"
      :rules="rules"
    >
      <AppearanceSettings />

      <BasicSettings />

      <ExtensionSettings />

      <TransferSettings />

      <BtSettings />

      <TaskFileSettings />

      <VideoSettings />
    </el-form>

    <div
      v-if="hasNoResults"
      class="no-results"
    >
      <div class="no-results-inner">
        {{ t('preferences.no-settings-found') }}
      </div>
    </div>
  </el-main>
</template>

<script setup>


import { ref, computed, watch, onMounted, onBeforeUnmount, nextTick } from 'vue'
import { cloneDeep, isEmpty } from '@shared/utils/object'
import { useRoute, useRouter } from 'vue-router'
import is from '@shared/platform'
import { ipcRenderer } from 'electron'
import { openDialog, cacheBackgroundImage } from '@/utils/nativeBridge'
import { getUserDataPath, getAppPath } from '@/utils/appPaths'
import path from 'node:path'
import fs from 'node:fs'
import { ElMessage, ElMessageBox } from 'element-plus'
import 'element-plus/es/components/message-box/style/css'

// mo-history-directory, mo-select-directory,
// mo-segmented-slider are globally registered in main.js
import { availableLanguages, getLanguage, getSystemLocaleName } from '@shared/locales'
import { getLocaleManager } from '@/components/Locale'
import i18n from '@/plugins/i18n'
import { createMsg } from '@/components/Msg'
import { useAppStore } from '@/store/app'
import { usePreferenceStore } from '@/store/preference'
import { useTaskStore } from '@/store/task'
import { storeToRefs } from 'pinia'
import {
  calcFormLabelWidth,
  changedConfig,
  checkIsNeedRestart,
  convertLineToComma,
  convertCommaToLine,
  diffConfig,
  extractSpeedUnit,
  generateRandomInt
} from '@shared/utils'
import {
  APP_HTTP_PORT,
  APP_RUN_MODE,
  APP_THEME,
  EMPTY_STRING,
  ENGINE_MAX_CONCURRENT_DOWNLOADS,
  ENGINE_RPC_PORT,
  TRACKER_SOURCE_OPTIONS
} from '@shared/constants'
import { reduceTrackerString } from '@shared/utils/tracker'
import { initForm, normalizeBtIpBanList } from '@/utils/preferenceSchema'
import BasicSettings from './sections/BasicSettings.vue'
import AppearanceSettings from './sections/AppearanceSettings.vue'
import TransferSettings from './sections/TransferSettings.vue'
import VideoSettings from './sections/VideoSettings.vue'
import TaskFileSettings from './sections/TaskFileSettings.vue'
import BtSettings from './sections/BtSettings.vue'
import ExtensionSettings from './sections/ExtensionSettings.vue'
import keymap from '@shared/keymap'
import '@/components/Icons/dice'
import '@/components/Icons/sync'
import '@/components/Icons/select-all'
import '@/components/Icons/deselect-all'

defineOptions({ name: 'MoPreferenceBasic' })

const { t } = i18n.global
const msg = createMsg(ElMessage, { showClose: true })
const route = useRoute()
const router = useRouter()

const props = defineProps({
  category: {
    type: String,
    default: 'basic'
  }
})

const appStore = useAppStore()
const preferenceStore = usePreferenceStore()
const taskStore = useTaskStore()
const { config: preferenceConfig } = storeToRefs(preferenceStore)
const { searchKeyword } = storeToRefs(preferenceStore)

// --- Data ---
const form = ref(initForm(preferenceConfig.value))
// 限速单位独立存储：不再从 form 值推导（'0' 表示不限速时单位会丢失，
// 且 computed setter 无法写回状态导致下拉选择无效），由 v-model 直接写入。
// 「正常 / 低速」两档各一组（侧边栏滑块切档时套用对应的一组）。
const normalDownloadUnit = ref(extractSpeedUnit(form.value.speedLimitNormalDownload))
const normalUploadUnit = ref(extractSpeedUnit(form.value.speedLimitNormalUpload))
const lowDownloadUnit = ref(extractSpeedUnit(form.value.speedLimitLowDownload))
const lowUploadUnit = ref(extractSpeedUnit(form.value.speedLimitLowUpload))
const formLabelWidth = ref(calcFormLabelWidth(preferenceConfig.value.locale))
const formOriginal = ref(initForm(preferenceConfig.value))
// 没有全局 IPv6 时 DHT over IPv6 无法工作，开关置灰显示为关闭；
// 已保存的偏好不改写，换到 IPv6 网络后自动恢复。
const hasGlobalIpv6Available = ref(true)
async function refreshIpv6Availability () {
  try {
    hasGlobalIpv6Available.value = await ipcRenderer.invoke('system:has-global-ipv6')
  } catch (_) {
    hasGlobalIpv6Available.value = true
  }
}

const locales = ref(availableLanguages)
const rules = ref({})
let saveTimeout = null
const originalLocale = ref(preferenceConfig.value.locale)
const hasNoResults = ref(false)
const collapseTagsBackgroundUiOpacityScope = ref(false)
const collapseTagsBackgroundUiFrostedBlurScope = ref(false)
// measureTextWidth 内部按 ref 使用（.value），此处必须用 ref，裸值会在背景图
// + 多选场景触发 computeScopeSelectCollapse 时抛 null.value TypeError
const textMeasureCanvas = ref(null)
// Tracker 多选可见 tag 数：collapse-tags 模式下动态控制，单行铺满可用宽度后再折叠为 "+N"
const trackerMaxCollapse = ref(1)
const extensionInput = ref('')
const domainInput = ref('')
const trackerSourceOptions = ref([])
const trackerSyncing = ref(false)
const trackerSourceConfigVisible = ref(false)
const trackerSourceInput = ref('')
const trackerSourceConfigLoading = ref(false)
let _filterTimer = null
let _extensionUpdateHandler = null
let originHoldTimers = {}
let originHoldActivated = false
const trackerDropdownVisible = ref(false)
const backgroundUiOpacityScopeSelectRef = ref(null)
const backgroundUiFrostedBlurScopeSelectRef = ref(null)
const extensionInputRef = ref(null)
const domainInputRef = ref(null)
const trackerSelectRef = ref(null)
// 模板 ref="basicForm" 由 setup 中同名 ref 自动绑定（Options API 迁移遗留的 formRefs 映射未实现注册）
const basicForm = ref(null)
const formRefs = {}

// --- Computed ---

      const isRenderer = computed(() => is.renderer())
      const isMac = computed(() => is.macOS())
      // RPC 默认端口：保存偏好时用户清空端口则回退到该值
      const rpcDefaultPort = computed(() => ENGINE_RPC_PORT)
      const isMas = computed(() => is.mas())
      const isLinux = computed(() => is.linux())
      // 主题选择框（原三态切换改为下拉选择）
      const themeOptions = computed(() => [
        { value: APP_THEME.AUTO, label: t('preferences.theme-auto') },
        { value: APP_THEME.LIGHT, label: t('preferences.theme-light') },
        { value: APP_THEME.DARK, label: t('preferences.theme-dark') }
      ])
      const btEncryptionOptions = computed(() => {
        return [
          { value: 'none', label: t('preferences.bt-encryption-none') },
          { value: 'adaptive', label: t('preferences.bt-encryption-adaptive') },
          { value: 'force', label: t('preferences.bt-encryption-force') }
        ]
      })
      const btConnectProtocolOptions = computed(() => {
        return [
          { value: 'both', label: t('preferences.bt-connect-protocol-both') },
          { value: 'utp', label: t('preferences.bt-connect-protocol-utp') },
          { value: 'tcp', label: t('preferences.bt-connect-protocol-tcp') }
        ]
      })
      const backgroundTypeOptions = computed(() => {
        return [
          { value: 'color', label: t('preferences.background-type-color') },
          { value: 'image', label: t('preferences.background-type-image') }
        ]
      })
      const systemLocaleName = computed(() => {
        return getSystemLocaleName()
      })
      const activeCategory = computed(() => {
        return props.category || 'basic'
      })
      const title = computed(() => {
        const subnav = subnavs.value.find(item => item.key === activeCategory.value)
        return subnav ? subnav.title : t('preferences.basic')
      })
      const maxConcurrentDownloads = computed(() => {
        return ENGINE_MAX_CONCURRENT_DOWNLOADS
      })
      const extensionTags = computed(() => {
        const value = form.value.extensionSkipFileExtensions || ''
        if (!value.trim()) return []

        // 支持逗号和换行符分隔
        return value
          .split(/[\n,]+/)
          .map(ext => ext.trim())
          .filter(ext => ext.length > 0)
      })
      const domainTags = computed(() => {
        const value = form.value.extensionExcludeDomains || ''
        if (!value.trim()) return []

        // 支持逗号和换行符分隔
        return value
          .split(/[\n,]+/)
          .map(domain => domain.trim())
          .filter(domain => domain.length > 0)
      })
      // 引擎实际生效的限速（max-overall-*）没有独立输入框了：它由侧边栏滑块
      // 按当前档位从下面两组预设里写进来，见 applyActivePresetIfNeeded。
      // 档位预设的四项：写法与上面两行一致（>0 时拼成 "1M" 这种引擎/应用都认的串）
      const speedModeLimitParsed = (field, unitRef) => computed({
        get () {
          return parseInt(form.value[field]) || 0
        },
        set (value) {
          form.value[field] = value > 0 ? `${value}${unitRef.value}` : 0
        }
      })
      const normalDownloadLimitParsed = speedModeLimitParsed('speedLimitNormalDownload', normalDownloadUnit)
      const normalUploadLimitParsed = speedModeLimitParsed('speedLimitNormalUpload', normalUploadUnit)
      const lowDownloadLimitParsed = speedModeLimitParsed('speedLimitLowDownload', lowDownloadUnit)
      const lowUploadLimitParsed = speedModeLimitParsed('speedLimitLowUpload', lowUploadUnit)
      const btIpBanListText = computed({
        get () {
          const list = Array.isArray(form.value.btIpBanList) ? form.value.btIpBanList : []
          return list.join('\n')
        },
        set (value) {
          form.value.btIpBanList = normalizeBtIpBanList(value)
          autoSaveForm()
        }
      })
      const runModes = computed(() => {
        let result = [
          {
            label: t('preferences.run-mode-standard'),
            value: APP_RUN_MODE.STANDARD
          },
          {
            label: t('preferences.run-mode-tray'),
            value: APP_RUN_MODE.TRAY
          }
        ]

        if (isMac.value) {
          result = [
            ...result,
            {
              label: t('preferences.run-mode-hide-tray'),
              value: APP_RUN_MODE.HIDE_TRAY
            }
          ]
        }

        return result
      })
      const speedUnits = computed(() => {
        return [
          {
            label: 'KB/s',
            value: 'K'
          },
          {
            label: 'MB/s',
            value: 'M'
          }
        ]
      })
      // HLS（M3U8）各档位："自动/默认"用 'auto' 哨兵值表示——'' 会被选择框
      // 当作「未选择」而显示占位文案（Element Plus 直接显示 "Select"）。
      // 哨兵只在表单里存在，提交时由 submitForm 还原为 ''（不下发该键，
      // 交给引擎默认）。
      const hlsVariantChoices = computed(() => [
        { label: t('preferences.hls-variant-highest'), value: 'auto' },
        { label: t('preferences.hls-variant-lowest'), value: 'worst' }
      ])
      const hlsWriteModeChoices = computed(() => [
        { label: t('preferences.hls-write-mode-unordered'), value: 'auto' },
        { label: t('preferences.hls-write-mode-ordered'), value: 'ordered' }
      ])
      const hlsConcurrencyChoices = computed(() => [
        { label: t('preferences.hls-concurrency-auto'), value: 'auto' },
        { label: '8', value: '8' },
        { label: '16', value: '16' },
        { label: '32', value: '32' },
        { label: '48', value: '48' },
        { label: '64', value: '64' }
      ])
      const preferenceBasePath = computed(() => {
        const path = `${route.path || ''}`
        return path.startsWith('/preference-window') ? '/preference-window' : '/preference'
      })
      const subnavs = computed(() => {
        const base = preferenceBasePath.value
        return [
          {
            key: 'basic',
            title: t('preferences.basic'),
            route: `${base}/basic`
          },
          {
            key: 'appearance',
            title: t('preferences.appearance'),
            route: `${base}/appearance`
          },
          {
            key: 'transfer',
            title: t('preferences.transfer-settings'),
            route: `${base}/transfer`
          },
          {
            key: 'bt',
            title: t('preferences.bt-settings'),
            route: `${base}/bt`
          },
          {
            key: 'task',
            title: t('preferences.task-manage'),
            route: `${base}/task`
          },
          {
            key: 'file',
            title: t('preferences.file-manage'),
            route: `${base}/file`
          },
          {
            key: 'advanced',
            title: t('preferences.advanced'),
            route: `${base}/advanced`
          }
        ]
      })
      const showHideAppMenuOption = computed(() => {
        return is.windows() || is.linux()
      })
      const backgroundImageOpacityPercent = computed({
        get () {
          const o = Number(form.value.backgroundImageOpacity)
          const clamped = Number.isFinite(o) ? Math.min(Math.max(o, 0.3), 1) : 0.4
          return Math.round(clamped * 100)
        },
        set (value) {
          const n = Number(value)
          const percent = Number.isFinite(n) ? Math.min(Math.max(n, 30), 100) : 40
          form.value.backgroundImageOpacity = percent / 100
        }
      })
      const backgroundUiOpacityPercent = computed({
        get () {
          const o = Number(form.value.backgroundUiOpacity)
          const clamped = Number.isFinite(o) ? Math.min(Math.max(o, 0.4), 1) : 0.9
          return Math.round(clamped * 100)
        },
        set (value) {
          const n = Number(value)
          const percent = Number.isFinite(n) ? Math.min(Math.max(n, 40), 100) : 90
          form.value.backgroundUiOpacity = percent / 100
        }
      })
      const backgroundUiFrostedBlurScopeOptions = computed(() => {
        return [
          { value: 'date-filter', label: t('preferences.background-ui-frosted-scope-date-filter') },
          { value: 'task-category-select', label: t('preferences.background-ui-frosted-scope-task-category-select') },
          { value: 'task-item', label: t('preferences.background-ui-frosted-scope-task-item') },
          { value: 'preference-card', label: t('preferences.background-ui-frosted-scope-preference-card') },
          { value: 'aside', label: t('preferences.background-ui-frosted-scope-aside') },
          { value: 'subnav', label: t('preferences.background-ui-frosted-scope-subnav') }
        ]
      })
      const backgroundUiOpacityScopeOptions = computed(() => {
        return [
          { value: 'date-filter', label: t('preferences.background-ui-opacity-scope-date-filter') },
          { value: 'task-category-select', label: t('preferences.background-ui-opacity-scope-task-category-select') },
          { value: 'task-item', label: t('preferences.background-ui-opacity-scope-task-item') },
          { value: 'preference-card', label: t('preferences.background-ui-opacity-scope-preference-card') },
          { value: 'aside', label: t('preferences.background-ui-opacity-scope-aside') },
          { value: 'subnav', label: t('preferences.background-ui-opacity-scope-subnav') }
        ]
      })
      const backgroundImageDisplay = computed(() => {
        const p = form.value.backgroundImage
        if (!p) return t('preferences.background-image-not-selected')
        try {
          return path.basename(p)
        } catch (_) {
          return p
        }
      })
      const appChannelUrl = computed(() => {
        return `ws://127.0.0.1:${APP_HTTP_PORT}/ws`
      })
            // 本地化文件分类名称
      const localizedFileCategories = computed(() => {
        const categories = { ...form.value.fileCategories }

        // 遍历所有分类，将名称键值转换为本地化文本
        Object.keys(categories).forEach(key => {
          const category = categories[key]
          // 如果名称是键值（如'image-files'），则进行本地化
          if (category.name && category.name.includes('-files')) {
            categories[key] = {
              ...category,
              name: t(`preferences.${category.name}`)
            }
          }
        })

        return categories
      })
      const originListForDisplay = computed(() => {
        const builtin = (TRACKER_SOURCE_OPTIONS || [])
          .map(g => g && g.label ? g.label : '')
          .filter(Boolean)
          .filter(l => l.includes('/'))
          .map(l => `https://github.com/${l}`)
        const saved = Array.isArray(form.value.trackerSourceOrigins) ? form.value.trackerSourceOrigins : []
        const normalizedSaved = saved.map(o => normalizeOriginUrl(o))
        return Array.from(new Set([...builtin.map(normalizeOriginUrl), ...normalizedSaved]))
      })
      const isAllTrackerSourcesSelected = computed(() => {
        // 获取所有可用的源
        const allSources = []
        ;(trackerSourceOptions.value || []).forEach(group => {
          (group.options || []).forEach(opt => {
            if (opt.value && !allSources.includes(opt.value)) {
              allSources.push(opt.value)
            }
          })
        })

        // 如果没有可用源，返回false
        if (allSources.length === 0) {
          return false
        }

        // 获取当前选中的源
        const selectedSources = Array.isArray(form.value.trackerSource) ? form.value.trackerSource : []

        // 检查是否所有源都被选中
        return allSources.length === selectedSources.length &&
          allSources.every(source => selectedSources.includes(source))
      })

// --- Watchers ---
watch(searchKeyword, (val) => {
  applyFilters(val)
}, { immediate: true })

watch(() => props.category, () => {
  // 切换分类时立即同步过滤，不走 120ms 防抖。
  filterCards(searchKeyword.value, activeCategory.value)
  // 进入 BT 页后 el-select 通过 v-if 首次渲染，nextTick 后 DOM 已挂载但
  // Element Plus 内部可能仍在异步初始化（如 popper 定位）。用双层 RAF
  // 确保布局稳定后再计算折叠数量，同时 updateTrackerCollapse 内部还有
  // RAF 重试机制兜底。
  if (props.category === 'bt') {
    nextTick(() => {
      requestAnimationFrame(() => { updateTrackerCollapse() })
    })
  }
}, { immediate: true })

// Tracker 源变化（勾选/取消/全选/重置/同步落库）后按宽度重算单行可见 tag 数
watch(() => form.value.trackerSource, () => {
  nextTick(() => {
    requestAnimationFrame(() => { updateTrackerCollapse() })
  })
}, { deep: true })

watch(() => form.value.extensionExcludeDomains, () => {
  // 当配置变化时，更新表单显示
  // 这个 watcher 确保从浏览器扩展添加的域名能实时显示在界面上
})

let _syncingFromStore = false

watch(form, () => {
  if (_syncingFromStore) return
  autoSaveForm()
}, { deep: true })

// 每次进入「BT」分类重新探测：网络从单栈切到双栈（或反过来）时，
// 不重启应用也能立刻反映到开关的可操作状态。
watch(() => props.category, (val) => {
  if (val === 'bt') refreshIpv6Availability()
})

watch(() => preferenceConfig.value.engineMaxConnectionPerServer, (val) => {
  if (val === undefined || val === null) return
  _syncingFromStore = true
  form.value.engineMaxConnectionPerServer = val
  formOriginal.value.engineMaxConnectionPerServer = val
  if (form.value.maxConnectionPerServer > val) {
    form.value.maxConnectionPerServer = val
    formOriginal.value.maxConnectionPerServer = val
  }
  nextTick(() => { _syncingFromStore = false })
})

watch(() => preferenceConfig.value.extensionExcludeDomains, (newVal) => {
  if (newVal !== undefined && newVal !== form.value.extensionExcludeDomains) {
    _syncingFromStore = true
    form.value.extensionExcludeDomains = newVal
    formOriginal.value.extensionExcludeDomains = newVal
    nextTick(() => { _syncingFromStore = false })
  }
})

watch(() => preferenceConfig.value.extensionSkipFileExtensions, (newVal) => {
  if (newVal !== undefined && newVal !== form.value.extensionSkipFileExtensions) {
    _syncingFromStore = true
    form.value.extensionSkipFileExtensions = convertCommaToLine(newVal)
    formOriginal.value.extensionSkipFileExtensions = convertCommaToLine(newVal)
    nextTick(() => { _syncingFromStore = false })
  }
})

watch(() => form.value.backgroundType, () => {
  updateUiScopeSelectCollapse()
})

watch(() => form.value.backgroundUiOpacityScope, () => {
  updateUiScopeSelectCollapse()
}, { deep: true })

watch(() => form.value.backgroundUiFrostedBlurScope, () => {
  updateUiScopeSelectCollapse()
}, { deep: true })

watch(trackerSourceConfigVisible, (visible) => {
  if (!visible) {
    document.removeEventListener('mousedown', handleTrackerSourceOutsideClick)
  }
})

// --- Methods ---

      function measureTextWidth(text, font) {
        try {
          const canvas = textMeasureCanvas.value || (textMeasureCanvas.value = document.createElement('canvas'))
          const ctx = canvas.getContext('2d')
          if (!ctx) return `${text || ''}`.length * 10
          ctx.font = font || '12px sans-serif'
          return ctx.measureText(`${text || ''}`).width
        } catch (_) {
          return `${text || ''}`.length * 10
        }
      }
      function onBackgroundTypeChange(value) {
        if (form.value.backgroundType !== value) {
          form.value.backgroundType = value
          autoSaveForm()
        }
      }
      function computeScopeSelectCollapse(selectRef, values, options) {
        const el = selectRef && selectRef.$el
        if (!el) return false
        const v = Array.isArray(values) ? values : []
        if (v.length <= 1) return false
        const inputInner = el.querySelector('.el-input__inner') || el.querySelector('.el-input')
        if (!inputInner) return false
        const rect = inputInner.getBoundingClientRect()
        const width = rect && rect.width ? rect.width : 0
        if (!width) return false
        const available = Math.max(width - 72, 120)
        const map = new Map((options || []).map(o => [o.value, o.label]))
        const font = window.getComputedStyle(inputInner).font
        let total = 0
        v.forEach(val => {
          const label = map.get(val) || `${val}`
          total += measureTextWidth(label, font) + 46
        })
        return total > available
      }
      function updateUiScopeSelectCollapse() {
        if (!form.value || form.value.backgroundType !== 'image') {
          collapseTagsBackgroundUiOpacityScope.value = false
          collapseTagsBackgroundUiFrostedBlurScope.value = false
          return
        }
        nextTick(() => {
          collapseTagsBackgroundUiOpacityScope.value = computeScopeSelectCollapse(
            backgroundUiOpacityScopeSelectRef.value,
            form.value.backgroundUiOpacityScope,
            backgroundUiOpacityScopeOptions.value
          )
          collapseTagsBackgroundUiFrostedBlurScope.value = computeScopeSelectCollapse(
            backgroundUiFrostedBlurScopeSelectRef.value,
            form.value.backgroundUiFrostedBlurScope,
            backgroundUiFrostedBlurScopeOptions.value
          )
        })
      }
      function applyFilters(keyword) {
        if (_filterTimer) {
          clearTimeout(_filterTimer)
        }
        _filterTimer = setTimeout(() => {
          filterCards(keyword, activeCategory.value)
        }, 120)
      }
      function filterCards(keyword, category) {
        nextTick(() => {
          const root = document.querySelector('.preference-dialog .preference-content')
          if (!root) return
          const cards = root.querySelectorAll('.preference-card, .preference-bottom-actions')
          const k = (keyword || '').toLowerCase()
          let visibleCount = 0
          cards.forEach(card => {
            if (!k) {
              card.style.display = ''
              visibleCount++
              return
            }
            const text = card.textContent.toLowerCase()
            if (text.includes(k)) {
              card.style.display = ''
              visibleCount++
            } else {
              card.style.display = 'none'
            }
          })
          hasNoResults.value = visibleCount === 0 && k !== ''
        })
      }
      function getShortcutCommands() {
        const baseCommands = Object.values(keymap)
        const customCommands = Object.values(form.value.customKeymap || {})
        const set = new Set([...baseCommands, ...customCommands, 'task:multi-select'])
        const list = Array.from(set)
        const idx = list.indexOf('task:multi-select')
        if (idx !== -1) {
          list.splice(idx, 1)
        }
        list.push('task:multi-select')
        return list
      }
      function getKeystrokeByCommand(command) {
        if (command === 'task:multi-select') {
          return form.value.taskMultiSelectModifier || ''
        }
        const custom = form.value.customKeymap || {}
        const customEntries = Object.entries(custom)
        for (const [ks, cmd] of customEntries) {
          if (cmd === command) return ks
        }
        const baseEntries = Object.entries(keymap)
        for (const [ks, cmd] of baseEntries) {
          if (cmd === command) return ks
        }
        return ''
      }
      function normalizeKeystroke(event) {
        event.preventDefault()
        const parts = []
        if (event.ctrlKey || event.metaKey) parts.push('cmdctrl')
        if (event.shiftKey) parts.push('shift')
        if (event.altKey) parts.push('alt')
        let key = event.key || ''
        key = key.toLowerCase()
        if (key === 'control' || key === 'meta' || key === 'shift' || key === 'alt') {
          return ''
        }
        if (key === 'arrowup') key = 'up'
        if (key === 'arrowdown') key = 'down'
        if (key === 'arrowleft') key = 'left'
        if (key === 'arrowright') key = 'right'
        if (key === 'escape') key = 'esc'
        const result = [...parts, key].filter(Boolean).join('-')
        return result
      }
      function normalizeModifierKeystroke(event) {
        event.preventDefault()
        const parts = []
        if (event.ctrlKey) parts.push('ctrl')
        if (event.metaKey) parts.push('cmd')
        if (event.shiftKey) parts.push('shift')
        if (event.altKey) parts.push('alt')
        return parts.join('-')
      }
      function normalizeTaskMultiSelectKeystroke(event) {
        const key = `${event && event.key ? event.key : ''}`.toLowerCase()
        if (['control', 'meta', 'shift', 'alt'].includes(key)) {
          return normalizeModifierKeystroke(event)
        }
        return normalizeKeystroke(event)
      }
      function formatKeystrokeForDisplay(keystroke) {
        if (!keystroke) return ''
        const parts = keystroke.split('-').filter(Boolean)
        if (parts.length === 0) return ''
        const modifiers = []
        let key = ''
        parts.forEach(p => {
          switch (p) {
          case 'cmdctrl':
            modifiers.push('Ctrl/Cmd')
            break
          case 'ctrl':
            modifiers.push('Ctrl')
            break
          case 'cmd':
            modifiers.push('Cmd')
            break
          case 'shift':
            modifiers.push('Shift')
            break
          case 'alt':
            modifiers.push('Alt')
            break
          default:
            key = p
            break
          }
        })
        const specials = {
          esc: 'Esc',
          up: 'Up',
          down: 'Down',
          left: 'Left',
          right: 'Right'
        }
        const displayKey = specials[key] || (key.length === 1 ? key.toUpperCase() : key)
        return [...modifiers, displayKey].filter(Boolean).join(' + ')
      }
      function setTaskMultiSelectModifier(keystroke) {
        if (!keystroke) return
        if (keystroke === form.value.taskMultiSelectModifier) return
        const existingCommand = getCommandByKeystroke(keystroke)
        if (existingCommand) {
          const existingCommandLabel = getCommandLabel(existingCommand)
          const keystrokeDisplay = formatKeystrokeForDisplay(keystroke)
          const message = t('preferences.shortcut-duplicate-message', {
            keystroke: keystrokeDisplay,
            command: existingCommandLabel
          })
          ElMessage({
            type: 'warning',
            message: message,
            duration: 4000,
            dangerouslyUseHTMLString: true,
            showClose: true
          })
          return
        }
        form.value.taskMultiSelectModifier = keystroke
        autoSaveForm()
      }
      function resetShortcuts() {
        form.value.customKeymap = {}
        form.value.taskMultiSelectModifier = 'ctrl'
        autoSaveForm()
      }
      function handleShortcutKeydown(command, event) {
        if (command === 'task:multi-select') {
          setTaskMultiSelectModifier(normalizeTaskMultiSelectKeystroke(event))
          return
        }
        setCommandKeystroke(command, normalizeKeystroke(event))
      }
      function setCommandKeystroke(command, keystroke) {
        if (!keystroke) {
          // 如果没有按键，只是清除当前命令的快捷键
          const custom = { ...(form.value.customKeymap || {}) }
          Object.keys(custom).forEach(k => {
            if (custom[k] === command) {
              delete custom[k]
            }
          })
          form.value.customKeymap = custom
          autoSaveForm()
          return
        }

        // 检查快捷键是否已被其他命令使用
        const existingCommand = getCommandByKeystroke(keystroke)
        if (existingCommand && existingCommand !== command) {
          // 显示错误通知，不允许设置重复快捷键
          const existingCommandLabel = getCommandLabel(existingCommand)
          const keystrokeDisplay = formatKeystrokeForDisplay(keystroke)

          // 使用多语言本地化提示
          const message = t('preferences.shortcut-duplicate-message', {
            keystroke: keystrokeDisplay,
            command: existingCommandLabel
          })
          ElMessage({
            type: 'warning',
            message: message,
            duration: 4000,
            dangerouslyUseHTMLString: true,
            showClose: true
          })
          return
        }

        // 没有冲突，直接应用
        const custom = { ...(form.value.customKeymap || {}) }

        // 删除当前命令的旧快捷键
        Object.keys(custom).forEach(k => {
          if (custom[k] === command) {
            delete custom[k]
          }
        })

        // 设置新的快捷键
        custom[keystroke] = command

        form.value.customKeymap = custom
        autoSaveForm()
      }

      function getCommandByKeystroke(keystroke) {
        // 构建完整的当前快捷键映射
        const currentKeymap = getCurrentKeymap()
        return currentKeymap[keystroke] || null
      }

      function getCurrentKeymap() {
        // 从默认快捷键开始
        const current = { ...keymap }
        const custom = form.value.customKeymap || {}

        // 首先移除被自定义快捷键覆盖的默认快捷键
        Object.values(custom).forEach(command => {
          // 找到并删除该命令在默认快捷键中的绑定
          Object.keys(current).forEach(key => {
            if (current[key] === command) {
              delete current[key]
            }
          })
        })

        // 然后应用自定义快捷键
        Object.keys(custom).forEach(key => {
          current[key] = custom[key]
        })

        const multi = form.value.taskMultiSelectModifier || ''
        if (multi) {
          current[multi] = 'task:multi-select'
        }

        return current
      }
      function getCommandLabel(command) {
        const map = {
          'application:quit': 'app.quit',
          'application:new-task': 'task.new-task',
          'application:new-bt-task': 'task.new-bt-task',
          'application:open-file': 'task.open-torrent-file',
          'application:task-list': 'app.task-list',
          'application:preferences': 'app.preferences',
          'application:pause-all-task': 'task.pause-all-task',
          'application:resume-all-task': 'task.resume-all-task',
          'application:select-all-task': 'task.select-all-task',
          'task:multi-select': null
        }
        if (command === 'task:multi-select') {
          return t('preferences.multi-select-task')
        }
        const key = map[command]
        return key ? t(key) : command
      }
      function autoSaveForm() {
        // Debounce auto-save to avoid too many requests
        if (saveTimeout) {
          clearTimeout(saveTimeout)
        }
        saveTimeout = setTimeout(() => {
          // 验证下载中文件后缀格式
          validateDownloadingFileSuffix()

          // Double-check there are actual changes before submitting
          if (!isEmpty(diffConfig(formOriginal.value, form.value))) {
            submitForm('basicForm')
          }
        }, 300)
      }
      // BT 协议开关/选项的专用保存：点击立即保存、失败立即回弹并弹错误
      // 提示。任何异常都必须可见，不能静默失败（否则用户看到的就是
      // "点了没反应"）。
      // 生效方式（引擎已支持 changeGlobalOption 热更新）：
      // - 连接协议（bt-connect-protocol）：由三态选择器处理，立即生效
      // 仅剩三类引擎真实支持的开关：
      // - bt-enable-lpd：保存后引擎热应用（新任务生效）
      // - enable-upnp → 引擎 bt-port-mapping（BT 监听端口的 TCP+UDP 映射，
      //   由引擎在绑定实际端口后建立并续期；应用侧不再做任何映射）
      function onNatToggleChange(key, value) {
        const data = {}
        data[key] = value
        const original = formOriginal.value[key]
        preferenceStore.save(data)
          .then(() => {
            appStore.fetchEngineOptions()
            formOriginal.value[key] = value
            const restartOnNextBootKeys = ['enableUpnp']
            if (restartOnNextBootKeys.includes(key)) {
              msg.info(t('preferences.restart-to-apply'))
            }
          })
          .catch(() => {
            // 保存失败：回弹开关，让 UI 与实际配置保持一致，并明确报错
            form.value[key] = original
            msg.error(t('preferences.save-fail-message'))
          })
      }
      function onBtPortDiceClick() {
        const port = generateRandomInt(20000, 24999)
        form.value.listenPort = port
      }
      function onDhtPortDiceClick() {
        const port = generateRandomInt(25000, 29999)
        form.value.dhtListenPort = port
      }
      function validateDownloadingFileSuffix() {
        const suffix = form.value.downloadingFileSuffix
        if (suffix && suffix.trim() !== '' && !suffix.startsWith('.')) {
          // 如果用户输入的后缀不以"."开头，自动添加"."
          form.value.downloadingFileSuffix = '.' + suffix
          msg.warning(t('preferences.downloading-file-suffix-format-warning'))
        }
      }
      function handleLocaleChange(locale) {
        const lng = getLanguage(locale)
        getLocaleManager().changeLanguage(lng)
        // 同步更新 vue-i18n 的 locale，使 t() 实时切换语言（composition 模式用 .value）
        i18n.global.locale.value = lng
        autoSaveForm()
      }
      function handleThemeChange(theme) {
        form.value.theme = theme
        autoSaveForm()
      }
      function normalizeUiScopeValues(values, allowedOptions) {
        const opts = Array.isArray(allowedOptions) ? allowedOptions : []
        const set = new Set(opts.map(s => `${s}`))
        const v = Array.isArray(values) ? values : null
        if (!v) return [...opts]
        const filtered = v
          .map(s => `${s}`.trim())
          .filter(s => set.has(s))
        return filtered.length > 0 ? filtered : [...opts]
      }
      function normalizeUiNumber(value, min, max, fallback) {
        const n = Number(value)
        if (!Number.isFinite(n)) return fallback
        return Math.min(Math.max(n, min), max)
      }
      function getBackgroundImageCacheDir() {
        try {
          const userData = getUserDataPath()
          return path.join(userData, 'background-images')
        } catch (e) {
          return ''
        }
      }
      function isCachedBackgroundImagePath(p) {
        try {
          const cacheDir = getBackgroundImageCacheDir()
          if (!cacheDir) return false
          const resolvedCache = path.resolve(cacheDir)
          const resolvedPath = path.resolve(p || '')
          const prefix = resolvedCache.endsWith(path.sep) ? resolvedCache : `${resolvedCache}${path.sep}`
          return resolvedPath.toLowerCase().startsWith(prefix.toLowerCase())
        } catch (e) {
          return false
        }
      }
      async function cacheBackgroundImageToAppDir(sourcePath) {
        const src = `${sourcePath || ''}`.trim()
        if (!src) return ''
        if (isCachedBackgroundImagePath(src)) return src

        const cacheDir = getBackgroundImageCacheDir()
        if (!cacheDir) return ''

        // 缩放/转码交给主进程（nativeImage 只在主进程可用）：一次 IPC 完成，
        // 不再像 remote 那样 resize / toJPEG / toPNG 各走一次同步调用
        try {
          return await cacheBackgroundImage(src, cacheDir)
        } catch (e) {
          return ''
        }
      }

      async function deleteCachedBackgroundImageIfNeeded(p) {
        const target = `${p || ''}`.trim()
        if (!target) return
        if (!isCachedBackgroundImagePath(target)) return
        try {
          await fs.promises.unlink(target)
        } catch (e) {}
      }
      async function selectBackgroundImage() {
        try {
          const result = await openDialog({
            title: t('preferences.background-image-select'),
            properties: ['openFile'],
            filters: [
              { name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'svg'] }
            ]
          })
          if (result.canceled || !result.filePaths || result.filePaths.length === 0) {
            return
          }
          const selected = result.filePaths[0]
          const oldPath = form.value.backgroundImage
          const cached = await cacheBackgroundImageToAppDir(selected)
          if (!cached) {
            throw new Error('cache background image failed')
          }
          form.value.backgroundImage = cached
          form.value.backgroundType = 'image'
          autoSaveForm()
          if (oldPath && oldPath !== cached) {
            await deleteCachedBackgroundImageIfNeeded(oldPath)
          }
        } catch (e) {
          msg.error(t('preferences.save-fail-message'))
        }
      }
      function clearBackgroundImage() {
        const oldPath = form.value.backgroundImage
        form.value.backgroundImage = ''
        form.value.backgroundType = 'color'
        autoSaveForm()
        deleteCachedBackgroundImageIfNeeded(oldPath)
      }
      // 「正常 / 低速」两档：谁在生效就跟着谁改，改完立刻写进引擎限速
      function speedLimitBps(raw) {
        if (raw === undefined || raw === null || raw === '') {
          return 0
        }
        const m = `${raw}`.trim().match(/^(\d+(?:\.\d+)?)\s*([KMG])?/i)
        if (!m) {
          return 0
        }
        const unit = (m[2] || '').toUpperCase()
        const mul = unit === 'G' ? 1024 ** 3 : unit === 'M' ? 1024 ** 2 : unit === 'K' ? 1024 : 1
        return Math.round(parseFloat(m[1]) * mul)
      }
      // 判据与侧边栏一致：引擎当前限速 == 低速预设 ⇒ 低速档；两档相同时永远算正常
      const isLowLimitMode = computed(() => {
        const c = preferenceConfig.value || {}
        const samePreset =
          speedLimitBps(c.speedLimitNormalDownload) === speedLimitBps(c.speedLimitLowDownload) &&
          speedLimitBps(c.speedLimitNormalUpload) === speedLimitBps(c.speedLimitLowUpload)
        if (samePreset) {
          return false
        }
        return speedLimitBps(c.maxOverallDownloadLimit) === speedLimitBps(c.speedLimitLowDownload) &&
          speedLimitBps(c.maxOverallUploadLimit) === speedLimitBps(c.speedLimitLowUpload)
      })
      function applyActivePreset(mode) {
        const preset = mode === 'low'
          ? { download: form.value.speedLimitLowDownload, upload: form.value.speedLimitLowUpload }
          : { download: form.value.speedLimitNormalDownload, upload: form.value.speedLimitNormalUpload }
        form.value.maxOverallDownloadLimit = preset.download
        form.value.maxOverallUploadLimit = preset.upload
        autoSaveForm()
      }
      watch(
        () => [form.value.speedLimitNormalDownload, form.value.speedLimitNormalUpload],
        () => {
          if (!isLowLimitMode.value) {
            applyActivePreset('normal')
          }
        }
      )
      watch(
        () => [form.value.speedLimitLowDownload, form.value.speedLimitLowUpload],
        () => {
          if (isLowLimitMode.value) {
            applyActivePreset('low')
          }
        }
      )
      // 档位预设（正常/低速 × 下载/上传）的单位切换：v-model 已把新单位写进
      // 对应的 unit ref，这里只需要把 "1M" 这个串重新拼成 "1K"/"1G"
      function handleSpeedModeUnitChange(field, value) {
        const rawLimit = form.value[field]
        const match = String(rawLimit).match(/^(\d+\.?\d*)/)
        const num = match ? match[1] : '0'
        form.value[field] = parseFloat(rawLimit) > 0 ? `${num}${value}` : 0
        autoSaveForm()
      }
      function onKeepSeedingChange(enable) {
        form.value.seedRatio = enable ? 0 : 1
        form.value.seedTime = enable ? 525600 : 60
        autoSaveForm()
      }
      function onBtEncryptionModeChange(mode) {
        const modeConfig = {
          none: { 'bt-require-crypto': false, 'bt-min-crypto-level': 'plain' },
          adaptive: { 'bt-require-crypto': false, 'bt-min-crypto-level': 'arc4' },
          force: { 'bt-require-crypto': true, 'bt-min-crypto-level': 'arc4' }
        }
        const cfg = modeConfig[mode] || modeConfig.adaptive
        form.value.btEncryptionMode = mode
        form.value.btRequireCrypto = cfg['bt-require-crypto']
        form.value.btMinCryptoLevel = cfg['bt-min-crypto-level']
        autoSaveForm()
      }
      function onBtConnectProtocolChange(mode) {
        form.value.btConnectProtocol = mode
        // uTP 传输保持托管（enable-utp=true），由 bt-connect-protocol
        // 决定策略；这样在三种模式间热切换无需重启引擎。
        form.value.enableUtp = true
        autoSaveForm()
      }
      function onStopSeedingActionChange(action) {
        form.value.stopSeedingAction = action === 'complete' ? 'complete' : 'pause'
        autoSaveForm()
      }
      function handleHistoryDirectorySelected(dir) {
        form.value.dir = dir
        autoSaveForm()
      }
      function addExtension() {
        const input = extensionInput.value.trim()
        if (!input) return

        // 分割扩展名（支持多种分隔符：逗号、分号、空格）
        const newExtensions = input
          .split(/[,，;；\s]+/)
          .map(ext => ext.trim().toLowerCase().replace(/^\./, '')) // 移除开头的点并转小写
          .filter(ext => ext.length > 0)

        if (newExtensions.length === 0) {
          extensionInput.value = ''
          return
        }

        // 获取现有扩展名
        const existingExtensions = extensionTags.value

        // 合并并去重
        const allExtensions = [...existingExtensions, ...newExtensions]
        const uniqueExtensions = Array.from(new Set(allExtensions))

        // 更新表单（使用换行符分隔）
        form.value.extensionSkipFileExtensions = uniqueExtensions.join('\n')

        // 清空输入框
        extensionInput.value = ''

        // 保存
        autoSaveForm()
      }
      function removeExtension(ext) {
        // 从列表中移除指定扩展名
        const extensions = extensionTags.value.filter(e => e !== ext)

        // 更新表单（使用换行符分隔）
        form.value.extensionSkipFileExtensions = extensions.join('\n')

        // 保存
        autoSaveForm()
      }
      function focusExtensionInput() {
        // 点击容器时聚焦到输入框
        nextTick(() => {
          if (extensionInputRef.value) {
            extensionInputRef.value.focus()
          }
        })
      }
      function handleDeleteKey(event) {
        // 当输入框为空且按下删除键时，删除最后一个标签
        if (extensionInput.value === '' && extensionTags.value.length > 0) {
          event.preventDefault()
          const lastExt = extensionTags.value[extensionTags.value.length - 1]
          removeExtension(lastExt)
        }
      }
      function addDomain() {
        const input = domainInput.value.trim()
        if (!input) return

        // 分割域名（支持多种分隔符：逗号、分号、空格）
        const newDomains = input
          .split(/[,，;；\s]+/)
          .map(domain => domain.trim().toLowerCase())
          .filter(domain => domain.length > 0)

        if (newDomains.length === 0) {
          domainInput.value = ''
          return
        }

        // 获取现有域名
        const existingDomains = domainTags.value

        // 合并并去重
        const allDomains = [...existingDomains, ...newDomains]
        const uniqueDomains = Array.from(new Set(allDomains))

        // 更新表单（使用换行符分隔）
        form.value.extensionExcludeDomains = uniqueDomains.join('\n')

        // 清空输入框
        domainInput.value = ''

        // 保存
        autoSaveForm()
      }
      function removeDomain(domain) {
        // 从列表中移除指定域名
        const domains = domainTags.value.filter(d => d !== domain)

        // 更新表单（使用换行符分隔）
        form.value.extensionExcludeDomains = domains.join('\n')

        // 保存
        autoSaveForm()
      }
      function focusDomainInput() {
        // 点击容器时聚焦到输入框
        nextTick(() => {
          if (domainInputRef.value) {
            domainInputRef.value.focus()
          }
        })
      }
      function handleDomainDeleteKey(event) {
        // 当输入框为空且按下删除键时，删除最后一个标签
        if (domainInput.value === '' && domainTags.value.length > 0) {
          event.preventDefault()
          const lastDomain = domainTags.value[domainTags.value.length - 1]
          removeDomain(lastDomain)
        }
      }
      function handleNativeDirectorySelected(dir) {
        form.value.dir = dir
        preferenceStore.recordHistoryDirectory(dir)
        autoSaveForm()
      }
      function handleSecurityScanPathSelected(path) {
        form.value.customSecurityScanPath = path
        autoSaveForm()
      }
      async function copyChannelUrl() {
        const text = appChannelUrl.value
        if (!text) return
        try {
          await ipcRenderer.invoke('clipboard:write-text', text)
          msg.success(t('preferences.save-success-message'))
        } catch (e) {
          msg.error(t('preferences.save-fail-message'))
        }
      }
      // 获取浏览器扩展目录路径
      // 开发环境：<workspace>/extensions/lerxu-webextension
      // 生产环境：<resourcesPath>/lerxu-webextension（extraResources 打包到 asar 外部）
      function getExtensionDir () {
        const rp = process && process.resourcesPath ? process.resourcesPath : ''
        if (rp) {
          // 打包后扩展目录可能在不同位置，依次检查
          const candidates = [
            path.join(rp, 'lerxu-webextension'),
            path.join(rp, 'app.asar', 'extensions', 'lerxu-webextension')
          ]
          for (const p of candidates) {
            if (fs.existsSync(p)) return p
          }
        }
        // 开发环境
        const appPath = getAppPath()
        return path.join(appPath, 'extensions', 'lerxu-webextension')
      }

      // Firefox 用户走商店安装：AMO 上的版本会自动更新，不需要像 Chrome / Edge
      // 那样"加载已解压的扩展程序"，所以直接打开附加组件页面，不去开扩展目录。
      const FIREFOX_ADDON_URL = 'https://addons.mozilla.org/zh-CN/firefox/addon/lerxu/'
      function openFirefoxAddon () {
        try {
          ipcRenderer.send('command', 'application:open-external', FIREFOX_ADDON_URL)
        } catch (e) {}
      }

      // 点击浏览器按钮：跳转到对应浏览器的扩展管理页面，
      // 并在文件管理器中打开扩展目录，方便用户在浏览器
      // "加载已解压的扩展程序"时选中该目录。
      async function openBrowserExtension (browser) {
        const extensionDir = getExtensionDir()

        if (!fs.existsSync(extensionDir)) {
          msg.error(t('preferences.extension-file-not-found'))
          return
        }

        const extensionUrl = browser === 'edge' ? 'edge://extensions/' : 'chrome://extensions/'

        // 先启动浏览器并跳转到扩展管理页面
        // shell.openExternal 无法打开 chrome:// 等浏览器内部协议，
        // 由主进程负责启动（Windows 下优先直接调用浏览器可执行文件）
        let result = null
        try {
          result = await ipcRenderer.invoke('open-browser-extension-page', { browser })
        } catch (e) {}

        if (result && result.ok === false) {
          msg.error(t('preferences.extension-open-failed', { url: extensionUrl }))
        } else if (result && result.navigated === false) {
          // Windows 版 Edge 会丢弃命令行传入的 edge:// URL（安全过滤），
          // 因此 Edge 不做任何拉起；Chrome 已在运行时也只激活不导航。
          // 两种情况都把地址复制到剪贴板，提示用户粘贴到地址栏打开。
          try { ipcRenderer.invoke('clipboard:write-text', extensionUrl) } catch (e) {}
          if (result.running) {
            msg.warning(t('preferences.extension-open-running', { url: extensionUrl }))
          } else {
            msg.warning(t('preferences.extension-open-manual', { url: extensionUrl }))
          }
        }

        // 延迟后再打开扩展目录：让资源管理器窗口在浏览器之后出现、
        // 位于最前，方便拖拽加载。此前"先开目录再延迟二次激活"的
        // 方式在 Windows 下会开出两个相同的目录窗口（explorer 带路径
        // 参数是新开窗口而非聚焦已有窗口），已移除。
        setTimeout(() => {
          ipcRenderer.invoke('reveal-extension-dir', { dir: extensionDir })
        }, 1500)
      }
      function openVideoDetectionSettings() {
        ipcRenderer.send('open-video-detection-settings')
      }
      function openFileCategoriesSettings() {
        ipcRenderer.send('open-file-categories-settings')
      }
      function onDirectorySelected(dir) {
        form.value.dir = dir
        autoSaveForm()
      }
      function syncFormConfig() {
        console.log('[Basic] syncFormConfig called')

        preferenceStore.fetchPreference()
          .then((config) => {
            console.log('[Basic] Fetched config:', config)
            form.value = initForm(config)
            formOriginal.value = cloneDeep(form.value)
            normalDownloadUnit.value = extractSpeedUnit(config.speedLimitNormalDownload)
            normalUploadUnit.value = extractSpeedUnit(config.speedLimitNormalUpload)
            lowDownloadUnit.value = extractSpeedUnit(config.speedLimitLowDownload)
            lowUploadUnit.value = extractSpeedUnit(config.speedLimitLowUpload)
            console.log('[Basic] Form updated:', form.value)
          })
      }
      function submitForm(formName) {
        const formRef = formName === 'basicForm' ? basicForm.value : formRefs[formName]
        if (!formRef) {
          console.error('[Lerxu] form ref not found:', formName)
          return false
        }
        formRef.validate((valid) => {
          if (!valid) {
            console.error('[Lerxu] preference form valid:', valid)
            return false
          }

          const diffResult = diffConfig(formOriginal.value, form.value)
          if (!isEmpty(diffResult)) {
            console.log('[Lerxu] diffConfig result:', JSON.stringify(diffResult))
          }

          const data = {
            ...diffResult,
            ...changedConfig.advanced
          }

          // HLS 三个下拉的 'auto' 哨兵（见 hlsVariantChoices 注释）还原为 ''：
          // 引擎桥接层会丢弃空串键，语义仍是"自动/默认"。
          for (const key of ['hlsVariant', 'hlsWriteMode', 'hlsConcurrency']) {
            if (data[key] === 'auto') {
              data[key] = ''
            }
          }

          const {
            autoHideWindow,
            btTracker,
            extensionSkipFileExtensions,
            extensionExcludeDomains,
            rpcListenPort
          } = data

          if ('btEncryptionMode' in data) {
            const mode = data.btEncryptionMode
            const modeConfig = {
              none: { 'bt-require-crypto': false, 'bt-min-crypto-level': 'plain' },
              adaptive: { 'bt-require-crypto': false, 'bt-min-crypto-level': 'arc4' },
              force: { 'bt-require-crypto': true, 'bt-min-crypto-level': 'arc4' }
            }
            const cfg = modeConfig[mode] || modeConfig.adaptive
            data['bt-require-crypto'] = cfg['bt-require-crypto']
            data['bt-min-crypto-level'] = cfg['bt-min-crypto-level']
            // 保留 btEncryptionMode 以便持久化到 system.json（bt-encryption-mode），
            // 否则重新打开偏好设置时会因读取不到该值而回退到默认值 adaptive。
            delete data.btForceEncryption
            delete data.btRequireCrypto
            delete data.btMinCryptoLevel
          }

          if (btTracker) {
            data.btTracker = reduceTrackerString(convertLineToComma(btTracker))
          }

          if (extensionSkipFileExtensions) {
            // 将换行符格式转换为逗号分隔格式
            data.extensionSkipFileExtensions = convertLineToComma(extensionSkipFileExtensions)
          }

          if (extensionExcludeDomains) {
            // 将换行符格式转换为逗号分隔格式
            data.extensionExcludeDomains = convertLineToComma(extensionExcludeDomains)
          }

          if (rpcListenPort === EMPTY_STRING) {
            data.rpcListenPort = rpcDefaultPort.value
          }

          console.log('[Lerxu] preference changed data:', data)

          preferenceStore.save(data)
            .then(() => {
              appStore.fetchEngineOptions()
              // 只更新 formOriginal，保持 form 不变
              formOriginal.value = cloneDeep(form.value)
              // Don't show success message for auto-save to avoid constant notifications
            })
            .catch(() => {
              msg.error(t('preferences.save-fail-message'))
            })

          changedConfig.basic = {}
          changedConfig.advanced = {}

          if (isRenderer.value) {
            if ('autoHideWindow' in data) {
              ipcRenderer.send('command',
                                              'application:auto-hide-window', autoHideWindow)
            }

            if (checkIsNeedRestart(data)) {
              console.warn('[Lerxu] preference change requires restart, data:', data)
              ipcRenderer.send('command', 'application:relaunch')
            }
          }
        })
      }

      // ---- Tracker Methods ----
      function extractTrackerLines(text) {
        const raw = `${text}`
        const tokens = raw.split(/\r?\n|,/)
        return tokens.map(t => `${t}`.trim()).filter(Boolean).filter(t => /^(udp|http|https):\/\//i.test(t))
      }
      function getBuiltinOrigins() {
        return (TRACKER_SOURCE_OPTIONS || [])
          .map(g => g && g.label ? g.label : '')
          .filter(Boolean)
          .filter(l => l.includes('/'))
          .map(l => `https://github.com/${l}`)
      }
      function onOriginMouseDown(o, e) {
        if (!e || e.button !== 0) return
        if (!originHoldTimers) originHoldTimers = {}
        originHoldActivated = false
        const tid = setTimeout(() => {
          originHoldActivated = true
          deleteOrigin(o)
        }, 800)
        originHoldTimers[o] = tid
      }
      function onOriginMouseUp(o) {
        cancelOriginHold(o)
      }
      function onOriginMouseLeave(o) {
        cancelOriginHold(o)
      }
      function cancelOriginHold(o) {
        if (originHoldTimers && originHoldTimers[o]) {
          clearTimeout(originHoldTimers[o])
          delete originHoldTimers[o]
        }
      }
      function onOriginClick(o) {
        if (originHoldActivated) return
        try {
          window.open(o, '_blank')
        } catch (_) {}
      }
      function deleteOrigin(o) {
        const builtin = getBuiltinOrigins()
        if (builtin.includes(o)) {
          msg.warning(t('preferences.builtin-origin-undeletable'))
          return
        }
        const origins = Array.isArray(form.value.trackerSourceOrigins) ? [...form.value.trackerSourceOrigins] : []
        const idx = origins.indexOf(o)
        if (idx >= 0) origins.splice(idx, 1)
        form.value.trackerSourceOrigins = origins
        const discovered = Array.isArray(form.value.trackerSourceDiscovered) ? [...form.value.trackerSourceDiscovered] : []
        const map = typeof form.value.trackerSourceMap === 'object' && form.value.trackerSourceMap ? { ...form.value.trackerSourceMap } : {}
        const filtered = discovered.filter(u => {
          const origin = map[u] || deriveOriginSite(u)
          return origin !== o
        })
        form.value.trackerSourceDiscovered = filtered
        Object.keys(map).forEach(k => { if (map[k] === o) delete map[k] })
        form.value.trackerSourceMap = map
        const selected = Array.isArray(form.value.trackerSource) ? [...form.value.trackerSource] : []
        const selectedFiltered = selected.filter(u => {
          const origin = map[u] || deriveOriginSite(u)
          return origin !== o
        })
        form.value.trackerSource = selectedFiltered
        rebuildTrackerSourceOptions()
        sanitizeSelectedSources()
        autoSaveForm()
        recomputeBtTrackerFromSelected()
        msg.success(t('preferences.origin-removed'))
      }
      function recomputeBtTrackerFromSelected() {
        const selected = Array.isArray(form.value.trackerSource) ? form.value.trackerSource : []
        if (!selected.length) {
          form.value.btTracker = ''
          form.value.lastSyncTrackerTime = Date.now()
          return
        }
        trackerSyncing.value = true
        preferenceStore.fetchBtTracker(selected)
          .then((data) => {
            const texts = Array.isArray(data) ? data : []
            const lines = []
            texts.forEach(t => {
              const ls = extractTrackerLines(t)
              if (ls && ls.length) lines.push(...ls)
            })
            const uniq = Array.from(new Set(lines))
            const tracker = uniq.join('\n')
            form.value.lastSyncTrackerTime = Date.now()
            form.value.btTracker = tracker
            trackerSyncing.value = false
          })
          .catch((_) => {
            trackerSyncing.value = false
          })
      }
      function sanitizeSelectedSources() {
        const allowed = new Set()
        ;(trackerSourceOptions.value || []).forEach(group => {
          (group.options || []).forEach(opt => allowed.add(opt.value))
        })
        const current = Array.isArray(form.value.trackerSource) ? form.value.trackerSource : []
        const filtered = current.filter(v => allowed.has(v))
        if (filtered.length !== current.length) {
          form.value.trackerSource = filtered
        }
      }
      function applyTrackerResult(lines, usedUrls = [], originSite = '') {
        const uniq = Array.from(new Set(lines))
        form.value.btTracker = uniq.join('\n')
        form.value.lastSyncTrackerTime = Date.now()
        const discovered = Array.isArray(form.value.trackerSourceDiscovered) ? [...form.value.trackerSourceDiscovered] : []
        usedUrls.forEach(u => { if (!discovered.includes(u)) discovered.push(u) })
        form.value.trackerSourceDiscovered = discovered
        const origins = Array.isArray(form.value.trackerSourceOrigins) ? [...form.value.trackerSourceOrigins] : []
        const normalizedOrigin = originSite ? normalizeOriginUrl(originSite) : ''
        if (normalizedOrigin && !origins.map(o => normalizeOriginUrl(o)).includes(normalizedOrigin)) origins.push(normalizedOrigin)
        form.value.trackerSourceOrigins = origins
        const map = typeof form.value.trackerSourceMap === 'object' && form.value.trackerSourceMap ? { ...form.value.trackerSourceMap } : {}
        usedUrls.forEach(u => { if (originSite) map[u] = originSite })
        form.value.trackerSourceMap = map
        rebuildTrackerSourceOptions()
        autoSaveForm()
        msg.success(t('preferences.extract-success', { count: uniq.length }))
      }
      function applySourceDiscovery(usedUrls = [], originSite = '') {
        const discovered = Array.isArray(form.value.trackerSourceDiscovered) ? [...form.value.trackerSourceDiscovered] : []
        usedUrls.forEach(u => { if (!discovered.includes(u)) discovered.push(u) })
        form.value.trackerSourceDiscovered = discovered
        const origins = Array.isArray(form.value.trackerSourceOrigins) ? [...form.value.trackerSourceOrigins] : []
        const normalizedOrigin = originSite ? normalizeOriginUrl(originSite) : ''
        if (normalizedOrigin && !origins.map(o => normalizeOriginUrl(o)).includes(normalizedOrigin)) origins.push(normalizedOrigin)
        form.value.trackerSourceOrigins = origins
        const map = typeof form.value.trackerSourceMap === 'object' && form.value.trackerSourceMap ? { ...form.value.trackerSourceMap } : {}
        usedUrls.forEach(u => { if (originSite) map[u] = originSite })
        form.value.trackerSourceMap = map
        rebuildTrackerSourceOptions()
        sanitizeSelectedSources()
        autoSaveForm()
        msg.success(t('preferences.added-origin-files-success', { count: usedUrls.length }))
      }
      function rebuildTrackerSourceOptions() {
        const base = structuredClone(TRACKER_SOURCE_OPTIONS)
        const srcs = Array.isArray(form.value.trackerSourceDiscovered) ? form.value.trackerSourceDiscovered : []
        const groups = {}
        srcs.forEach(u => {
          const groupLabel = deriveTrackerGroup(u) || deriveTrackerGroupByHost(u)
          const opt = { value: u, label: deriveTrackerLabel(u), cdn: false }
          if (!groupLabel) return
          if (!groups[groupLabel]) groups[groupLabel] = []
          groups[groupLabel].push(opt)
        })
        Object.keys(groups).forEach(label => {
          const idx = base.findIndex(i => i.label === label)
          if (idx >= 0) {
            const exist = base[idx].options || []
            const merged = [...exist]
            groups[label].forEach(opt => {
              if (!merged.find(o => o.value === opt.value)) merged.push(opt)
            })
            base[idx].options = merged
          } else {
            base.push({ label, options: groups[label] })
          }
        })
        trackerSourceOptions.value = base
        sanitizeSelectedSources()
      }
      function deriveTrackerLabel(u) {
        const m = /([^/]+\.txt)(?:\?.*)?$/i.exec(`${u}`)
        if (m) return m[1]
        return u
      }
      // 计算 Tracker 多选在单行内最多能完整显示的 tag 数量：
      // 用 canvas 逐项测量 tag 文本宽度（口径与 computeScopeSelectCollapse 一致），
      // 累加后若还能放下剩余项则全部显示，否则只显示能放下的前 N 个，其余折叠成 "+N"。
      // updateTrackerCollapse 可能在 v-if 首次渲染时被过早调用（el-select 内部 DOM 尚未完成）。
      // _trackerCollapseRafId 用于在下一帧重试，确保布局稳定后才计算 tag 可见数。
      let _trackerCollapseRafId = 0
      let _trackerCollapseRetries = 0
      function updateTrackerCollapse() {
        const refVal = trackerSelectRef.value
        const el = refVal && (refVal.$el || refVal)
        const total = Array.isArray(form.value.trackerSource) ? form.value.trackerSource.length : 0
        if (!el || total === 0) {
          trackerMaxCollapse.value = Math.max(1, total || 1)
          return
        }
        const selection = el.querySelector('.el-select__selection')
        // el-select 通过 v-if 刚渲染时，内部 DOM（.el-select__selection / .el-tag）
        // 可能尚未挂载或宽度为 0。用 requestAnimationFrame 延迟到下一帧重试，
        // 最多重试 10 帧（约 160ms@60fps），覆盖 Element Plus 内部异步渲染周期。
        if (!selection || !selection.clientWidth) {
          if (_trackerCollapseRafId) cancelAnimationFrame(_trackerCollapseRafId)
          _trackerCollapseRetries++
          if (_trackerCollapseRetries > 10) {
            _trackerCollapseRetries = 0
            trackerMaxCollapse.value = Math.max(1, total - 1)
            return
          }
          _trackerCollapseRafId = requestAnimationFrame(() => {
            _trackerCollapseRafId = 0
            updateTrackerCollapse()
          })
          return
        }
        // DOM 已就绪，重置重试计数
        _trackerCollapseRetries = 0
        const avail = selection.clientWidth
        if (!avail) return
        const tagEl = el.querySelector('.el-tag')
        const font = tagEl ? window.getComputedStyle(tagEl).font : '12px sans-serif'
        // 每个 tag 的文本外占位：左右内边距 + 关闭按钮 + 边框，约 34-44px
        const TAG_EXTRA = 40
        const GAP = 6
        // 折叠 chip "+N" 自身宽度 + 右侧空隙预留；全部放得下时不显示 chip，无需预留
        const collapseChipW = 44
        const limit = avail - 12 // selection 左右内边距
        let acc = 0
        let visible = 0
        const vals = form.value.trackerSource
        // 尽量一行放满（不给 chip 预留），全部放得下则全部显示；
        // 放不下时给 "+N" 预留位置，只显示能容纳的前 N 个
        let allFit = true
        for (let i = 0; i < total; i++) {
          const w = measureTextWidth(deriveTrackerLabel(vals[i]), font) + TAG_EXTRA
          if (acc + w + GAP > limit) { allFit = false; break }
          acc += w + GAP
          visible++
        }
        if (allFit) {
          trackerMaxCollapse.value = total
          return
        }
        // 需要折叠：重新按"预留 chip 宽度"计算可见数
        const chipLimit = limit - collapseChipW
        acc = 0
        visible = 0
        for (let i = 0; i < total; i++) {
          const w = measureTextWidth(deriveTrackerLabel(vals[i]), font) + TAG_EXTRA
          if (acc + w + GAP > chipLimit) break
          acc += w + GAP
          visible++
        }
        trackerMaxCollapse.value = Math.max(1, Math.min(visible, total - 1))
      }
      function deriveTrackerGroup(u) {
        const s = `${u}`
        const m1 = /^https:\/\/raw\.githubusercontent\.com\/([^/]+)\/([^/]+)\//i.exec(s)
        if (m1) return `${m1[1]}/${m1[2]}`
        const m2 = /^https:\/\/(?:cdn|fastly|gcore|testingcf)\.jsdelivr\.net\/gh\/([^/]+)\/([^/]+)\//i.exec(s)
        if (m2) return `${m2[1]}/${m2[2]}`
        const m3 = /^https:\/\/github\.com\/([^/]+)\/([^/]+)\/blob\//i.exec(s)
        if (m3) return `${m3[1]}/${m3[2]}`
        if (/down\.adysec\.com/i.test(s)) return 'adysec/tracker'
        return ''
      }
      function deriveTrackerGroupByHost(u) {
        try {
          const { host } = new URL(u)
          return host
        } catch (_) {
          return ''
        }
      }
      function openTrackerSourceConfigDialog() {
        if (trackerSourceConfigVisible.value) {
          closeTrackerSourcePopup()
          return
        }
        trackerSourceInput.value = ''
        trackerSourceConfigVisible.value = true
        nextTick(() => {
          adjustTrackerPopupPosition()
          document.addEventListener('mousedown', handleTrackerSourceOutsideClick)
        })
      }
      function adjustTrackerPopupPosition() {
        const popup = document.querySelector('.tracker-source-popup')
        const wrapper = document.querySelector('.tracker-source-popup-wrapper')
        if (!popup || !wrapper) return
        const popupRect = popup.getBoundingClientRect()
        const viewportW = window.innerWidth
        const viewportH = window.innerHeight
        popup.style.left = ''
        popup.style.right = ''
        popup.style.top = ''
        popup.style.bottom = ''
        // 默认从按钮位置（顶部）放大缩小
        popup.style.transformOrigin = 'top right'
        if (popupRect.right > viewportW - 8) {
          popup.style.right = '0'
        }
        if (popupRect.left < 8) {
          popup.style.left = '0'
          popup.style.right = ''
          // 左侧对齐时锚点跟随
          popup.style.transformOrigin = 'top left'
        }
        if (popupRect.bottom > viewportH - 8) {
          popup.style.top = 'auto'
          popup.style.bottom = '100%'
          popup.style.marginBottom = '6px'
          popup.style.marginTop = '0'
          // 翻转到按钮上方时，从按钮位置（弹窗底部）放大缩小
          if (popup.style.right === '0') {
            popup.style.transformOrigin = 'bottom right'
          } else if (popup.style.left === '0') {
            popup.style.transformOrigin = 'bottom left'
          } else {
            popup.style.transformOrigin = 'bottom right'
          }
        }
      }
      function handleTrackerSourceOutsideClick(e) {
        const popup = document.querySelector('.tracker-source-popup-wrapper')
        if (popup && !popup.contains(e.target)) {
          closeTrackerSourcePopup()
        }
      }
      function closeTrackerSourcePopup() {
        const popup = document.querySelector('.tracker-source-popup')
        if (popup) {
          popup.style.left = ''
          popup.style.right = ''
          popup.style.top = ''
          popup.style.bottom = ''
          popup.style.marginTop = ''
          popup.style.marginBottom = ''
          popup.style.transformOrigin = ''
        }
        trackerSourceConfigVisible.value = false
        document.removeEventListener('mousedown', handleTrackerSourceOutsideClick)
      }
      function onTrackerDropdownVisibleChange(visible) {
        trackerDropdownVisible.value = visible
      }
      function onTrackerSourceChange() {
        autoSaveForm()
        recomputeBtTrackerFromSelected()
      }
      function toggleTrackerDropdown() {
        const selectRef = trackerSelectRef.value
        if (selectRef) {
          if (trackerDropdownVisible.value) {
            selectRef.blur()
          } else {
            selectRef.focus()
          }
        }
      }
      async function addTrackerSourceFromInput() {
        const url = `${trackerSourceInput.value}`.trim()
        if (!url) return
        if (trackerSourceConfigLoading.value) return
        trackerSourceConfigLoading.value = true
        // 提取可能较慢（遍历仓库 README/候选文件），先给出进度提示
        const loadingMsg = ElMessage({ message: t('preferences.extract-progress'), type: 'info', duration: 0 })
        try {
          await configureTrackerFromGithubWithUrl(url)
        } finally {
          trackerSourceConfigLoading.value = false
          try {
            loadingMsg.close()
          } catch (_) {
            ElMessage.closeAll()
          }
        }
        trackerSourceInput.value = ''
        closeTrackerSourcePopup()
      }
      function removeDiscoveredSource(u) {
        const list = Array.isArray(form.value.trackerSourceDiscovered) ? [...form.value.trackerSourceDiscovered] : []
        const idx = list.indexOf(u)
        if (idx >= 0) {
          list.splice(idx, 1)
          form.value.trackerSourceDiscovered = list
          rebuildTrackerSourceOptions()
          autoSaveForm()
        }
      }
      function resetTrackerSelectBoxSources() {
        form.value.trackerSource = []
        form.value.trackerSourceDiscovered = []
        form.value.trackerSourceMap = {}
        rebuildTrackerSourceOptions()
        sanitizeSelectedSources()
        autoSaveForm()
        msg.success(t('preferences.reset-select-sources-success'))
      }
      function toggleAllTrackerSources() {
        // 判断当前是否全选
        if (isAllTrackerSourcesSelected.value) {
          // 如果已全选，则取消全选
          form.value.trackerSource = []
          msg.success(t('preferences.deselect-all-tracker-sources-success'))

          // 清除输入框里的Tracker服务器内容
          recomputeBtTrackerFromSelected()
        } else {
          // 否则全选
          const allSources = []
          ;(trackerSourceOptions.value || []).forEach(group => {
            (group.options || []).forEach(opt => {
              if (opt.value && !allSources.includes(opt.value)) {
                allSources.push(opt.value)
              }
            })
          })

          form.value.trackerSource = allSources
          msg.success(t('preferences.select-all-tracker-sources-success', { count: allSources.length }))

          // 自动同步Tracker
          recomputeBtTrackerFromSelected()
        }

        // 自动保存配置
        autoSaveForm()
      }
      function syncTrackerFromSource() {
        trackerSyncing.value = true
        const { trackerSource } = form.value
        preferenceStore.fetchBtTracker(trackerSource)
          .then((data) => {
            const texts = Array.isArray(data) ? data : []
            const lines = []
            texts.forEach(t => {
              const ls = extractTrackerLines(t)
              if (ls && ls.length) lines.push(...ls)
            })
            const uniq = Array.from(new Set(lines))
            const tracker = uniq.join('\n')
            form.value.lastSyncTrackerTime = Date.now()
            form.value.btTracker = tracker
            trackerSyncing.value = false
            if (!uniq.length) {
              msg.warning(t('preferences.sync-none'))
            } else {
              msg.success(t('preferences.sync-success', { count: uniq.length }))
            }
          })
          .catch((_) => {
            trackerSyncing.value = false
            msg.error(t('preferences.sync-failed'))
          })
      }
      // 渲染层 axios 使用 XHR adapter，proxy 选项不生效；改为走主进程请求，
      // 使「使用系统代理/自定义代理」配置真正作用于 Tracker 源提取
      function getTrackerProxyConfig() {
        const cfg = preferenceConfig.value || {}
        return cfg && typeof cfg.proxy === 'object' && cfg.proxy ? cfg.proxy : {}
      }
      async function fetchTrackerText(url) {
        // 深拷贝去除 Vue 响应式 Proxy 包装，IPC 序列化要求纯原生对象
        const plainParams = JSON.parse(JSON.stringify({ url: `${url}`, proxy: getTrackerProxyConfig() }))
        const text = await ipcRenderer.invoke('tracker-source:fetch', plainParams)
        return `${text || ''}`
      }
      async function configureTrackerFromGithub() {
        try {
          const r = await ElMessageBox.prompt(
            t('preferences.configure-tracker-prompt-message'),
            t('preferences.configure-tracker-prompt-title'),
            {
              confirmButtonText: t('preferences.extract'),
              cancelButtonText: t('app.cancel'),
              inputPlaceholder: t('preferences.tracker-source-input-placeholder')
            }
          )
          const url = `${r.value}`.trim()
          if (!url) return
          await configureTrackerFromGithubWithUrl(url)
        } catch (e) {
          if (e && e === 'cancel') return
          msg.error(t('preferences.extract-failed'))
        }
      }
      async function configureTrackerFromGithubWithUrl(url) {
        try {
          const origin = deriveOriginSite(url)
          if (origin && isOriginDuplicated(origin)) {
            msg.warning(t('preferences.origin-exists'))
            return
          }
          if (isGithubRepoUrl(url)) {
            const result = await resolveGithubRepo(url)
            const lines = result.trackers || []
            if (!lines.length) {
              msg.error(t('preferences.extract-empty-repo'))
              return
            }
            applySourceDiscovery(result.usedUrls || [], origin)
            return
          }
          const raw = toRawUrl(url)
          if (isSourceDuplicated(raw)) {
            msg.warning(t('preferences.source-exists'))
            return
          }
          const resp = await fetchTrackerText(raw)
          const text = `${resp || ''}`
          const trackers = extractTrackerLines(text)
          if (!trackers.length) {
            msg.error(t('preferences.extract-empty-link'))
            return
          }
          applySourceDiscovery([raw], deriveOriginSite(url))
        } catch (e) {
          msg.error(t('preferences.extract-failed'))
        }
      }
      function isOriginDuplicated(origin) {
        const n = normalizeOriginUrl(origin)
        const builtin = getBuiltinOrigins().map(o => normalizeOriginUrl(o))
        const saved = (Array.isArray(form.value.trackerSourceOrigins) ? form.value.trackerSourceOrigins : []).map(o => normalizeOriginUrl(o))
        return builtin.includes(n) || saved.includes(n)
      }
      function isSourceDuplicated(rawUrl) {
        const discovered = Array.isArray(form.value.trackerSourceDiscovered) ? form.value.trackerSourceDiscovered : []
        if (discovered.includes(rawUrl)) return true
        const allOptionValues = []
        ;(trackerSourceOptions.value || []).forEach(g => {
          (g.options || []).forEach(opt => allOptionValues.push(opt.value))
        })
        return allOptionValues.includes(rawUrl)
      }
      function deriveOriginSite(url) {
        const s = `${url}`
        const repo = /^https:\/\/github\.com\/([^/]+)\/([^/]+)\/?$/i.exec(s)
        if (repo) return normalizeOriginUrl(`https://github.com/${repo[1]}/${repo[2]}`)
        let m = /^https:\/\/raw\.githubusercontent\.com\/([^/]+)\/([^/]+)\//i.exec(s)
        if (m) return normalizeOriginUrl(`https://github.com/${m[1]}/${m[2]}`)
        m = /^https:\/\/github\.com\/([^/]+)\/([^/]+)\/blob\//i.exec(s)
        if (m) return normalizeOriginUrl(`https://github.com/${m[1]}/${m[2]}`)
        m = /^https:\/\/(?:cdn|fastly|gcore|testingcf)\.jsdelivr\.net\/gh\/([^/]+)\/([^/]+)\//i.exec(s)
        if (m) return normalizeOriginUrl(`https://github.com/${m[1]}/${m[2]}`)
        try {
          const u = new URL(s)
          return normalizeOriginUrl(`${u.protocol}//${u.host}`)
        } catch (_) {
          return normalizeOriginUrl(s)
        }
      }
      function normalizeOriginUrl(url) {
        try {
          const s = `${url}`.trim()
          const repo = /^https:\/\/github\.com\/([^/]+)\/([^/]+)\/?$/i.exec(s)
          if (repo) {
            const owner = repo[1]
            const name = repo[2]
            return `https://github.com/${owner}/${name}`
          }
          const u = new URL(s)
          const protocol = u.protocol.toLowerCase()
          const host = u.host.toLowerCase()
          return `${protocol}//${host}`
        } catch (_) {
          return url.replace(/\/+$/, '')
        }
      }
      function deriveOriginLabel(url) {
        const s = `${url}`
        const m = /^https:\/\/github\.com\/([^/]+)\/([^/]+)\/?$/i.exec(s)
        if (m) return `${m[1]}/${m[2]}`
        try {
          const u = new URL(s)
          return u.host
        } catch (_) {
          return s
        }
      }
      function isGithubRepoUrl(url) {
        return /^https:\/\/github\.com\/[^/]+\/[^/]+\/?$/i.test(`${url}`)
      }
      async function resolveGithubRepo(url) {
        const m = /^https:\/\/github\.com\/([^/]+)\/([^/]+)\/?$/i.exec(`${url}`)
        if (!m) return { trackers: [], usedUrls: [] }
        const owner = m[1]
        const repo = m[2]
        const branches = ['main', 'master']
        const files = [
          'trackers_best.txt',
          'trackers_all.txt',
          'trackers_best_http.txt',
          'trackers_best_https.txt',
          'trackers_best_udp.txt',
          'trackers_best_wss.txt',
          'best.txt'
        ]
        const readmeCandidates = branches.map(b => `https://raw.githubusercontent.com/${owner}/${repo}/${b}/README.md`)
        const fileCandidates = []
        branches.forEach(b => {
          files.forEach(f => fileCandidates.push(`https://raw.githubusercontent.com/${owner}/${repo}/${b}/${f}`))
        })
        const used = []
        let lines = []
        for (let i = 0; i < readmeCandidates.length; i++) {
          const u = readmeCandidates[i]
          try {
            const r = await fetchTrackerText(u)
            const text = `${r || ''}`
            const linkUrls = extractTxtLinksFromReadme(text)
            const rawUrls = linkUrls.map(toRawUrl)
            const rawSet = Array.from(new Set(rawUrls))
            const fetched = await fetchTrackersFromUrls(rawSet)
            if (fetched.lines && fetched.lines.length) {
              const preferred = preferCanonicalSources(fetched.usedUrls)
              used.push(...preferred)
              lines = fetched.lines
              break
            }
          } catch (_) {}
        }
        if (!lines.length) {
          const fetched = await fetchTrackersFromUrls(fileCandidates)
          if (fetched.lines && fetched.lines.length) {
            const preferred = preferCanonicalSources(fetched.usedUrls)
            used.push(...preferred)
            lines = fetched.lines
          }
        }
        if (!lines.length && owner.toLowerCase() === 'adysec' && repo.toLowerCase() === 'tracker') {
          try {
            const r = await fetchTrackerText('https://down.adysec.com/trackers_best.txt')
            const text = `${r || ''}`
            const fetched = extractTrackerLines(text)
            if (fetched.length) {
              used.push('https://down.adysec.com/trackers_best.txt')
              lines = fetched
            }
          } catch (_) {}
        }
        return { trackers: lines, usedUrls: used }
      }
      function extractTxtLinksFromReadme(text) {
        const raw = `${text}`
        const urls = []
        const regex = /(https?:\/\/[^\s)]+?trackers[^\s)]*?\.txt|https?:\/\/[^\s)]+?best\.txt)/ig
        let m
        while ((m = regex.exec(raw)) !== null) {
          urls.push(m[1])
        }
        const blobRegex = /https?:\/\/github\.com\/[^\s)]+?\.txt/ig
        let mb
        while ((mb = blobRegex.exec(raw)) !== null) {
          urls.push(mb[0])
        }
        return Array.from(new Set(urls))
      }
      async function fetchTrackersFromUrls(urls) {
        const allLines = []
        const usedUrls = []
        for (let i = 0; i < urls.length; i++) {
          const u = urls[i]
          try {
            const r = await fetchTrackerText(u)
            const text = `${r || ''}`
            const lines = extractTrackerLines(text)
            if (lines.length) {
              usedUrls.push(u)
              allLines.push(...lines)
            }
          } catch (_) {}
        }
        return { lines: Array.from(new Set(allLines)), usedUrls: Array.from(new Set(usedUrls)) }
      }
      function toRawUrl(url) {
        const u = `${url}`
        if (/^https:\/\/raw\.githubusercontent\.com\//i.test(u)) return u
        if (/^https:\/\/github\.com\//i.test(u)) {
          return u.replace('https://github.com/', 'https://raw.githubusercontent.com/').replace('/blob/', '/')
        }
        const m = /^https:\/\/(?:cdn|fastly|gcore|testingcf)\.jsdelivr\.net\/gh\/([^/]+)\/([^/@]+)(?:@([^/]+))?\/(.+)$/i.exec(u)
        if (m) {
          const owner = m[1]
          const repo = m[2]
          const branch = m[3] || 'main'
          const path = m[4]
          return `https://raw.githubusercontent.com/${owner}/${repo}/${branch}/${path}`
        }
        return u
      }
      function preferCanonicalSources(urls) {
        const items = (urls || []).map(u => ({ url: u, label: deriveTrackerLabel(u), rank: getSourceRank(u) }))
        const byLabel = {}
        items.forEach(it => {
          if (!byLabel[it.label]) byLabel[it.label] = []
          byLabel[it.label].push(it)
        })
        const result = []
        Object.keys(byLabel).forEach(label => {
          const arr = byLabel[label]
          arr.sort((a, b) => a.rank - b.rank)
          result.push(arr[0].url)
        })
        return Array.from(new Set(result))
      }
      function getSourceRank(u) {
        try {
          const url = new URL(u)
          const host = url.host
          let base = 100
          if (/raw\.githubusercontent\.com$/i.test(host)) base = 1
          else if (/github\.com$/i.test(host)) base = 2
          else if (/(?:cdn|fastly|gcore|testingcf)\.jsdelivr\.net$/i.test(host)) base = 3
          else if (/down\.adysec\.com$/i.test(host)) base = 4
          // 优先 main 分支
          let branchRank = 0
          const m = /^https:\/\/raw\.githubusercontent\.com\/[^/]+\/[^/]+\/([^/]+)\//i.exec(u)
          if (m) {
            const br = m[1].toLowerCase()
            branchRank = br === 'main' ? 0 : (br === 'master' ? 1 : 2)
          }
          return base * 10 + branchRank
        } catch (_) {
          return 999
        }
      }

// --- Lifecycle ---
let _trackerResizeObserver = null
onMounted(() => {
      if (activeCategory.value === 'bt') refreshIpv6Availability()
      rebuildTrackerSourceOptions()
      window.addEventListener('resize', updateUiScopeSelectCollapse)
      window.addEventListener('resize', updateTrackerCollapse)
      updateUiScopeSelectCollapse()
      // 立即同步过滤卡片，避免组件首次挂载时所有分类卡片都可见
      // 导致 appearance 卡片（排在前 4 个）闪烁显示。
      filterCards(searchKeyword.value, activeCategory.value)
      // 使用 ipcRenderer 直接监听从浏览器扩展更新配置的命令
      _extensionUpdateHandler = (event, command) => {
        if (command === 'preference:update-from-extension') {
          console.log('[Basic] Received preference:update-from-extension, syncing config...')
          syncFormConfig()
        }
      }
      ipcRenderer.on('command', _extensionUpdateHandler)
      // 初始即为 BT 分类时，el-select 通过 v-if 首次渲染，需等 DOM 就绪后计算折叠数
      // updateTrackerCollapse 内部有 RAF 重试机制，安全调用
      if (activeCategory.value === 'bt') {
        nextTick(() => { updateTrackerCollapse() })
      }
      // 用 ResizeObserver 监听 el-select 容器尺寸变化（如窗口拖拽、侧边栏折叠），
      // 比 window.resize 更精准地捕获 select 自身的宽度变化
      nextTick(() => {
        const refVal = trackerSelectRef.value
        const el = refVal && (refVal.$el || refVal)
        if (el && typeof ResizeObserver !== 'undefined') {
          _trackerResizeObserver = new ResizeObserver(() => {
            updateTrackerCollapse()
          })
          _trackerResizeObserver.observe(el)
        }
      })
})

onBeforeUnmount(() => {

      document.removeEventListener('mousedown', handleTrackerSourceOutsideClick)
      window.removeEventListener('resize', updateUiScopeSelectCollapse)
      window.removeEventListener('resize', updateTrackerCollapse)
      if (_trackerResizeObserver) {
        _trackerResizeObserver.disconnect()
        _trackerResizeObserver = null
      }
      if (_trackerCollapseRafId) {
        cancelAnimationFrame(_trackerCollapseRafId)
        _trackerCollapseRafId = 0
      }
      if (_filterTimer) {
        clearTimeout(_filterTimer)
      }
      if (saveTimeout) {
        clearTimeout(saveTimeout)
        saveTimeout = null
      }
      if (originHoldTimers) {
        Object.keys(originHoldTimers).forEach((key) => {
          clearTimeout(originHoldTimers[key])
        })
        originHoldTimers = {}
      }
      // 移除 ipcRenderer 监听
      if (ipcRenderer && _extensionUpdateHandler) {
        ipcRenderer.removeListener('command', _extensionUpdateHandler)
      }
})


// 子组件用函数 ref 回填父组件的模板 ref：
// <script setup> 的 setupState 是 proxyRefs，模板里 :ref="someRef" 会被自动
// 解包成 ref 的值（初始为 null），拿不到 ref 对象本身，必须用函数形式回填。
const setExtensionInputEl = (el) => { extensionInputRef.value = el }
const setDomainInputEl = (el) => { domainInputRef.value = el }
const setTrackerSelectEl = (el) => { trackerSelectRef.value = el }

// 按设置域拆出的子卡片组件通过 inject 读取同一份表单与辅助函数
provide('preferenceBasic', {
  t,
  form,
  activeCategory,
  isMac,
  isLinux,
  locales,
  systemLocaleName,
  runModes,
  autoSaveForm,
  handleLocaleChange,
  getShortcutCommands,
  getKeystrokeByCommand,
  formatKeystrokeForDisplay,
  handleShortcutKeydown,
  resetShortcuts,
  getCommandLabel,
  isMas,
  isRenderer,
  handleHistoryDirectorySelected,
  handleNativeDirectorySelected,
  normalUploadLimitParsed,
  normalDownloadLimitParsed,
  lowUploadLimitParsed,
  lowDownloadLimitParsed,
  normalUploadUnit,
  normalDownloadUnit,
  lowUploadUnit,
  lowDownloadUnit,
  speedUnits,
  handleSpeedModeUnitChange,
  hlsVariantChoices,
  hlsWriteModeChoices,
  hlsConcurrencyChoices,
  appChannelUrl,
  copyChannelUrl,
  openBrowserExtension,
  openFirefoxAddon,
  openVideoDetectionSettings,
  extensionTags,
  domainTags,
  extensionInput,
  domainInput,
  extensionInputRef,
  domainInputRef,
  trackerSelectRef,
  setExtensionInputEl,
  setDomainInputEl,
  setTrackerSelectEl,
  focusExtensionInput,
  focusDomainInput,
  removeExtension,
  addExtension,
  handleDeleteKey,
  removeDomain,
  addDomain,
  handleDomainDeleteKey,
  handleThemeChange,
  themeOptions,
  showHideAppMenuOption,
  backgroundTypeOptions,
  onBackgroundTypeChange,
  selectBackgroundImage,
  backgroundImageOpacityPercent,
  backgroundUiOpacityPercent,
  collapseTagsBackgroundUiOpacityScope,
  collapseTagsBackgroundUiFrostedBlurScope,
  backgroundUiOpacityScopeOptions,
  backgroundUiFrostedBlurScopeOptions,
  maxConcurrentDownloads,
  openFileCategoriesSettings,
  handleSecurityScanPathSelected,
  btEncryptionOptions,
  onBtEncryptionModeChange,
  btIpBanListText,
  onKeepSeedingChange,
  onStopSeedingActionChange,
  isAllTrackerSourcesSelected,
  toggleAllTrackerSources,
  trackerMaxCollapse,
  trackerSourceOptions,
  onTrackerSourceChange,
  syncTrackerFromSource,
  trackerSyncing,
  trackerSourceConfigVisible,
  openTrackerSourceConfigDialog,
  trackerSourceInput,
  addTrackerSourceFromInput,
  trackerSourceConfigLoading,
  originListForDisplay,
  onOriginMouseDown,
  onOriginMouseUp,
  onOriginMouseLeave,
  onOriginClick,
  deriveOriginLabel,
  btConnectProtocolOptions,
  onBtConnectProtocolChange,
  onNatToggleChange,
  hasGlobalIpv6Available,
  onBtPortDiceClick,
  onDhtPortDiceClick
})

</script>

<style lang="scss" scoped>
.content {
  height: 100%;
}

 .panel {
   background: var(--panel-background);
 }

 .panel-header {
   padding: 0 24px;
   border-bottom: 1px solid var(--border-color);
   display: flex;
   align-items: center;
   justify-content: space-between;
 }

 .panel-content {
   padding: 0;
 }

 .no-results {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 10;
  user-select: none;
}

/* 空状态外观统一由 preference-dialog.scss 提供，这里只保留占位 */



 /* 设置分隔线样式统一由 preference-dialog.scss 提供 */

 /* 视频嗅探设置按钮已改用统一的 pref-row-action 样式（见 preference-dialog.scss） */



</style>

<!-- 非 scoped 全局样式：el-select 下拉面板通过 teleport 挂载到 body，
     scoped 样式（即使 :global）在某些编译器版本下可能无法正确穿透到 body 下的元素。
     使用独立的非 scoped <style> 块确保这些样式真正全局生效。 -->
<style lang="scss">
/* === el-select 下拉面板全局样式 ===
   下拉面板通过 teleport 挂载到 body，必须使用非 scoped <style>。
   Element Plus 的 .el-select-dropdown 默认有 padding: 6px 0，
   .el-select-dropdown__list 也有默认 padding，两者叠加导致
   下拉框顶部和底部出现间距。以下清零这两层 padding 使内容完整显示。 */

/* 下拉面板容器自身 padding 清零 */
.tracker-source-popper.el-select__popper .el-select-dropdown {
  padding: 0;
}

/* 列表容器 padding 清零 */
.tracker-source-popper.el-select__popper .el-select-dropdown__list {
  padding: 0;
}

/* Tracker 多选下拉面板：选项行高 28px，与限速单位选择框一致 */
.tracker-source-popper.el-select__popper .el-select-dropdown__item {
  height: 28px;
  line-height: 28px;
  padding: 0 12px;
}

/* Tracker 多选下拉面板：分组标题 */
.tracker-source-popper.el-select__popper .el-select-group__title {
  line-height: 20px;
  padding: 4px 12px;
}

/* mo-hover-tip trigger 在 el-input append 内撑满，使骰子图标居中 */
.el-input-group__append .lc-hover-tip__trigger {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 100%;
}
</style>
