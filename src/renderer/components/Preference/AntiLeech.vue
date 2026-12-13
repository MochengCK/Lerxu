<template>
  <div
    v-if="activeCategory === 'bt'"
    class="preference-card"
    data-category="bt"
  >
    <h3 class="card-title">
      {{ t('preferences.bt-antileech') }}
    </h3>

    <el-form-item size="small">
      <div class="form-item-sub">
        <div class="toggle-row toggle-row--with-desc">
          <div class="toggle-row__text">
            <span class="toggle-label">{{ t('preferences.bt-antileech-enable') }}</span>
            <div class="toggle-desc">
              {{ t('preferences.bt-antileech-enable-desc') }}
            </div>
          </div>
          <el-switch
            :model-value="config.enabled"
            :disabled="unsupported"
            @change="onToggleEnabled"
          />
        </div>
      </div>
    </el-form-item>

    <el-form-item
      v-if="!unsupported"
      size="small"
    >
      <!-- 与其它设置行同一套结构：左「标题 + 副标题」、右控件；
           裸 el-form-item + label 走不到 .form-item-sub--inline 的布局。 -->
      <el-col
        class="form-item-sub form-item-sub--inline form-item-sub--inline-narrow"
        :span="24"
      >
        <div class="pref-row-text">
          <span class="pref-row-label">{{ t('preferences.bt-antileech-interval') }}</span>
          <div class="pref-row-desc">
            {{ t('preferences.bt-antileech-interval-desc') }}
          </div>
        </div>
        <el-input-number
          :model-value="intervalDays"
          :min="1"
          :max="30"
          :step="1"
          controls-position="right"
          size="small"
          @change="onIntervalChange"
        />
      </el-col>
    </el-form-item>

    <div
      v-if="unsupported"
      class="el-form-item__info antileech-unsupported"
    >
      {{ t('preferences.bt-antileech-unsupported') }}
    </div>

    <template v-else>
      <!-- 订阅源 -->
      <el-form-item
        size="small"
        class="antileech-section"
      >
        <div class="antileech-section-head">
          <span class="antileech-section-title">{{ t('preferences.bt-antileech-sources') }}</span>
          <div class="antileech-section-actions">
            <span
              v-if="totalEntries > 0"
              class="antileech-count"
            >
              {{ t('preferences.bt-antileech-entries', { n: totalEntries }) }}
            </span>
            <el-button
              size="small"
              :loading="refreshing"
              @click="onRefresh"
            >
              {{ refreshing ? t('preferences.bt-antileech-refreshing') : t('preferences.bt-antileech-refresh') }}
            </el-button>
          </div>
        </div>

        <div
          v-if="!config.sources.length"
          class="el-form-item__info antileech-empty"
        >
          {{ t('preferences.bt-antileech-empty') }}
        </div>

        <div
          v-for="item in config.sources"
          :key="item.id || item.url"
          class="antileech-row"
        >
          <div class="antileech-row__main">
            <span class="antileech-row__name">
              {{ item.name || item.url }}
              <span
                v-if="item.builtin"
                class="antileech-badge"
              >{{ t('preferences.bt-antileech-builtin') }}</span>
            </span>
            <span class="antileech-row__meta">
              {{ sourceMeta(item) }}
            </span>
            <span
              v-if="item.last_error"
              class="antileech-row__error"
              :title="item.last_error"
            >{{ item.last_error }}</span>
          </div>
          <div class="antileech-row__ops">
            <el-switch
              :model-value="item.enabled"
              size="small"
              @change="(v) => onToggleSource(item, v)"
            />
            <el-button
              size="small"
              text
              @click="onRemoveSource(item)"
            >
              {{ t('preferences.bt-antileech-delete') }}
            </el-button>
          </div>
        </div>

        <div
          v-if="addingSource"
          class="antileech-add"
        >
          <el-input
            v-model="newSource.name"
            size="small"
            :placeholder="t('preferences.bt-antileech-name')"
            style="width: 140px;"
          />
          <el-input
            v-model="newSource.url"
            size="small"
            :placeholder="t('preferences.bt-antileech-url')"
            style="flex: 1; min-width: 200px;"
          />
          <el-button
            size="small"
            type="primary"
            :loading="saving"
            @click="onConfirmAddSource"
          >
            {{ t('preferences.bt-antileech-confirm') }}
          </el-button>
          <el-button
            size="small"
            text
            @click="addingSource = false"
          >
            {{ t('preferences.cancel') }}
          </el-button>
        </div>
        <el-button
          v-else
          size="small"
          class="antileech-add-btn"
          @click="addingSource = true"
        >
          + {{ t('preferences.bt-antileech-add-source') }}
        </el-button>
      </el-form-item>

      <!-- 客户端规则 -->
      <el-form-item
        size="small"
        class="antileech-section"
      >
        <div class="antileech-section-head">
          <span class="antileech-section-title">{{ t('preferences.bt-antileech-rules') }}</span>
        </div>
        <div class="el-form-item__info antileech-hint">
          {{ t('preferences.bt-antileech-rules-desc') }}
        </div>

        <div
          v-for="rule in config.rules"
          :key="rule.id || (rule.target + rule.pattern)"
          class="antileech-row"
        >
          <div class="antileech-row__main">
            <span class="antileech-row__name">
              {{ rule.label || rule.pattern }}
              <span
                v-if="rule.builtin"
                class="antileech-badge"
              >{{ t('preferences.bt-antileech-builtin') }}</span>
            </span>
            <span class="antileech-row__meta">
              {{ targetLabel(rule.target) }} · {{ rule.pattern }}
            </span>
          </div>
          <div class="antileech-row__ops">
            <el-switch
              :model-value="rule.enabled"
              size="small"
              @change="(v) => onToggleRule(rule, v)"
            />
            <el-button
              size="small"
              text
              @click="onRemoveRule(rule)"
            >
              {{ t('preferences.bt-antileech-delete') }}
            </el-button>
          </div>
        </div>

        <div
          v-if="addingRule"
          class="antileech-add"
        >
          <el-select
            v-model="newRule.target"
            size="small"
            style="width: 150px;"
          >
            <el-option
              value="peer_id"
              :label="t('preferences.bt-antileech-target-peer-id')"
            />
            <el-option
              value="client_name"
              :label="t('preferences.bt-antileech-target-client-name')"
            />
          </el-select>
          <el-input
            v-model="newRule.pattern"
            size="small"
            :placeholder="t('preferences.bt-antileech-pattern')"
            style="flex: 1; min-width: 140px;"
          />
          <el-button
            size="small"
            type="primary"
            :loading="saving"
            @click="onConfirmAddRule"
          >
            {{ t('preferences.bt-antileech-confirm') }}
          </el-button>
          <el-button
            size="small"
            text
            @click="addingRule = false"
          >
            {{ t('preferences.cancel') }}
          </el-button>
        </div>
        <el-button
          v-else
          size="small"
          class="antileech-add-btn"
          @click="addingRule = true"
        >
          + {{ t('preferences.bt-antileech-add-rule') }}
        </el-button>
      </el-form-item>
    </template>
  </div>
</template>

<script setup>
import { computed, onMounted, onBeforeUnmount, reactive, ref } from 'vue'
import { ipcRenderer } from 'electron'
import { ElMessage } from 'element-plus'
import i18n from '@/plugins/i18n'

defineOptions({ name: 'MoPreferenceAntiLeech' })

defineProps({
  activeCategory: {
    type: String,
    default: ''
  }
})

const { t } = i18n.global

const unsupported = ref(false)
const refreshing = ref(false)
const saving = ref(false)
const totalEntries = ref(0)
const config = reactive({
  enabled: true,
  intervalSec: 24 * 3600,
  // 引擎正在后台抓取订阅（新引擎提供）：用来轮询结束并驱动按钮文案
  refreshing: false,
  sources: [],
  rules: []
})

const addingSource = ref(false)
const newSource = reactive({ name: '', url: '' })
const addingRule = ref(false)
const newRule = reactive({ target: 'client_name', pattern: '' })

const intervalDays = computed(() => Math.max(1, Math.round((config.intervalSec || 86400) / 86400)))

/** 统一走主进程 engine:rpc（与其它设置项同一条链路）。 */
async function rpc (method, args = []) {
  const res = await ipcRenderer.invoke('engine:rpc', { method, args })
  if (!res || res.ok === false) {
    const err = new Error((res && res.error && res.error.message) || 'engine rpc failed')
    err.code = res && res.error ? res.error.code : undefined
    throw err
  }
  return res.result
}

function applyConfig (data) {
  if (!data || typeof data !== 'object') return
  config.enabled = data.enabled !== false
  config.intervalSec = Number(data.intervalSec) || 24 * 3600
  config.refreshing = data.refreshing === true
  config.sources = Array.isArray(data.sources) ? data.sources : []
  config.rules = Array.isArray(data.rules) ? data.rules : []
  totalEntries.value = Number(data.totalEntries) || 0
}

async function load () {
  try {
    applyConfig(await rpc('getAntiLeech'))
    unsupported.value = false
    // 打开设置时可能已有后台刷新在跑（定时任务或上次手动点击）：
    // 接着轮询，让每源完成时逐条刷新
    if (config.refreshing) {
      refreshing.value = true
      startRefreshPolling()
    }
  } catch (e) {
    // 旧引擎没有这三个方法：整块禁用并给出提示，不弹报错
    if (`${e && e.message}`.includes('Method not found')) {
      unsupported.value = true
      return
    }
    ElMessage.error(`${t('preferences.bt-antileech')}: ${e && e.message ? e.message : ''}`)
  }
}

// 保存请求序号：开关是乐观更新的，慢请求返回时不能把后面的点击结果覆盖掉
let saveSeq = 0

/** sources / rules 是全量替换语义：改一项就提交整张表。 */
async function save (patch) {
  const seq = ++saveSeq
  saving.value = true
  try {
    // ⚠️ config.sources / config.rules 是 reactive 数组，直接 filter/map 出来的
    // 元素仍是 Vue 的响应式 Proxy；IPC（结构化克隆）不接受 Proxy，会报
    // "An object could not be cloned."。发出去之前先转成纯 JSON。
    const payload = JSON.parse(JSON.stringify(patch || {}))
    const data = await rpc('setAntiLeech', [payload])
    // 只有最后一次保存的结果能回写界面（setAntiLeech 可能比点击慢很多）
    if (seq === saveSeq) {
      applyConfig(data)
    }
  } catch (e) {
    if (seq === saveSeq) {
      ElMessage.error(`${t('preferences.bt-antileech-save-failed')}: ${e && e.message ? e.message : ''}`)
      await load()
    }
  } finally {
    if (seq === saveSeq) {
      saving.value = false
    }
  }
}

function onToggleEnabled (value) {
  const enabled = Boolean(value)
  // 先改本地状态，开关立刻响应；引擎保存慢时不再"点了半天才动"
  config.enabled = enabled
  save({ enabled })
}

function onIntervalChange (days) {
  const n = Number(days)
  if (!Number.isFinite(n) || n < 1) return
  const intervalSec = Math.round(n) * 86400
  config.intervalSec = intervalSec
  save({ intervalSec })
}

function onToggleSource (item, value) {
  const enabled = Boolean(value)
  if (item) item.enabled = enabled
  const sources = config.sources.map((s) => (
    s.url === item.url ? { ...s, enabled } : s
  ))
  save({ sources })
}

function onRemoveSource (item) {
  config.sources = config.sources.filter((s) => s.url !== item.url)
  save({ sources: config.sources })
}

async function onConfirmAddSource () {
  const url = newSource.url.trim()
  if (!/^https?:\/\//i.test(url)) {
    ElMessage.warning(t('preferences.bt-antileech-url-invalid'))
    return
  }
  const name = newSource.name.trim() || url
  const sources = [...config.sources, { url, name, enabled: true }]
  await save({ sources })
  addingSource.value = false
  newSource.name = ''
  newSource.url = ''
}

function onToggleRule (rule, value) {
  const enabled = Boolean(value)
  if (rule) rule.enabled = enabled
  const rules = config.rules.map((r) => (
    r.target === rule.target && r.pattern === rule.pattern
      ? { ...r, enabled }
      : r
  ))
  save({ rules })
}

function onRemoveRule (rule) {
  config.rules = config.rules.filter(
    (r) => !(r.target === rule.target && r.pattern === rule.pattern)
  )
  save({ rules: config.rules })
}

async function onConfirmAddRule () {
  const pattern = newRule.pattern.trim()
  if (!pattern) {
    ElMessage.warning(t('preferences.bt-antileech-pattern-invalid'))
    return
  }
  const rules = [...config.rules, { target: newRule.target, pattern, enabled: true }]
  await save({ rules })
  addingRule.value = false
  newRule.pattern = ''
}

let refreshPollTimer = null
let refreshPollStartedAt = 0
// 轮询上限：引擎异常（进程挂掉等）时不能让按钮永远停在"刷新中"
const REFRESH_POLL_MAX_MS = 10 * 60 * 1000

function stopRefreshPolling () {
  if (refreshPollTimer) {
    clearInterval(refreshPollTimer)
    refreshPollTimer = null
  }
}

/** 一次刷新收尾：按钮复位，并按各启用源的结果给出提示。 */
function finishRefresh () {
  stopRefreshPolling()
  refreshing.value = false
  const enabled = (config.sources || []).filter(s => s && s.enabled)
  const failed = enabled.filter(s => s && s.last_error)
  if (enabled.length > 0 && failed.length === enabled.length) {
    ElMessage.error(
      `${t('preferences.bt-antileech-refresh-failed')}: ${failed.map(s => s.last_error).join('；')}`
    )
  } else {
    ElMessage.success(t('preferences.bt-antileech-refresh-done'))
  }
}

/** 后台刷新期间轮询状态：每完成一个源就刷新一行，用户始终能看到进度。 */
function startRefreshPolling () {
  stopRefreshPolling()
  refreshPollStartedAt = Date.now()
  refreshPollTimer = setInterval(async () => {
    if (!refreshing.value) {
      stopRefreshPolling()
      return
    }
    if (Date.now() - refreshPollStartedAt > REFRESH_POLL_MAX_MS) {
      stopRefreshPolling()
      refreshing.value = false
      ElMessage.error(`${t('preferences.bt-antileech-refresh-failed')}: timeout`)
      return
    }
    try {
      const data = await rpc('getAntiLeech')
      applyConfig(data)
      if (!config.refreshing) {
        finishRefresh()
      }
    } catch (_) {
      // 单次查询失败（引擎重连窗口）不终止轮询，下一轮继续
    }
  }, 1000)
}

async function onRefresh () {
  if (refreshing.value) {
    return
  }
  refreshing.value = true
  try {
    // 引擎校验后立即返回 { started: true }，抓取在后台进行
    await rpc('refreshAntiLeech')
  } catch (e) {
    refreshing.value = false
    ElMessage.error(`${t('preferences.bt-antileech-refresh-failed')}: ${e && e.message ? e.message : ''}`)
    return
  }
  startRefreshPolling()
}

function sourceMeta (item) {
  const updated = Number(item.last_updated) > 0
    ? new Date(Number(item.last_updated) * 1000).toLocaleString()
    : t('preferences.bt-antileech-never')
  const count = Number(item.last_count) > 0
    ? t('preferences.bt-antileech-entries', { n: Number(item.last_count) })
    : ''
  return [updated, count].filter(Boolean).join(' · ')
}

function targetLabel (target) {
  return target === 'peer_id'
    ? t('preferences.bt-antileech-target-peer-id')
    : t('preferences.bt-antileech-target-client-name')
}

onMounted(load)

onBeforeUnmount(stopRefreshPolling)
</script>

<style scoped>
/* 与其它卡片的行内边距对齐：卡片 6px + 行 10px = 16px */
.antileech-section :deep(.el-form-item__content) {
  padding: 0 10px;
  box-sizing: border-box;
}

.antileech-section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
}

.antileech-section-title {
  font-weight: 500;
}

.antileech-section-actions {
  display: flex;
  align-items: center;
  gap: 10px;
}

.antileech-count {
  font-size: 12px;
  opacity: 0.65;
}

.antileech-hint,
.antileech-empty {
  margin-top: 4px;
  font-size: 12px;
}

.antileech-unsupported {
  padding: 6px 10px;
  font-size: 12px;
}

.antileech-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  /* 作为 el-form-item__content 的 flex 子项时，默认 min-width:auto 会被
     内部 nowrap 的订阅地址/错误信息撑开，导致整行溢出卡片，这里必须归零 */
  min-width: 0;
  width: 100%;
  box-sizing: border-box;
  padding: 6px 0;
  border-bottom: 1px solid var(--lc-preference-divider, rgba(128, 128, 128, 0.14));
}

.antileech-row:last-of-type {
  border-bottom: none;
}

.antileech-row__main {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.antileech-row__name {
  min-width: 0;
  max-width: 100%;
  font-size: 13px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.antileech-row__meta {
  min-width: 0;
  max-width: 100%;
  font-size: 12px;
  opacity: 0.65;
}

.antileech-row__error {
  min-width: 0;
  max-width: 100%;
  font-size: 12px;
  color: var(--lc-color-danger, #f56c6c);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.antileech-row__ops {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
}

.antileech-badge {
  margin-left: 6px;
  padding: 0 5px;
  border-radius: 4px;
  font-size: 11px;
  opacity: 0.7;
  border: 1px solid currentColor;
}

.antileech-add {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 8px;
  flex-wrap: wrap;
}

.antileech-add-btn {
  margin-top: 8px;
}
</style>
