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

    <!-- 实时检测维度（用户 2026-12-13：不再有 IP 订阅源，改为按行为判定） -->
    <el-form-item
      v-for="dim in (!unsupported ? DIMENSIONS : [])"
      :key="dim.key"
      size="small"
    >
      <div class="form-item-sub">
        <div class="toggle-row toggle-row--with-desc">
          <div class="toggle-row__text">
            <span class="toggle-label">{{ t(dim.label) }}</span>
            <div class="toggle-desc">
              {{ t(dim.desc) }}
            </div>
          </div>
          <el-switch
            :model-value="config.dimensions[dim.key]"
            @change="(v) => onToggleDim(dim.key, v)"
          />
        </div>
      </div>
    </el-form-item>

    <div
      v-if="unsupported"
      class="el-form-item__info antileech-unsupported"
    >
      {{ t('preferences.bt-antileech-unsupported') }}
    </div>

    <template v-else>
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
import { onMounted, onBeforeUnmount, reactive, ref } from 'vue'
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
  rules: [],
  // 实时检测的四个维度（引擎 15s 巡检一轮，各维度独立开关）
  dimensions: { leech: true, dead: true, flood: true, dial: true }
})

/** 维度开关的展示顺序与文案 key */
const DIMENSIONS = [
  { key: 'leech', label: 'preferences.bt-antileech-dim-leech', desc: 'preferences.bt-antileech-dim-leech-desc' },
  { key: 'dead', label: 'preferences.bt-antileech-dim-dead', desc: 'preferences.bt-antileech-dim-dead-desc' },
  { key: 'flood', label: 'preferences.bt-antileech-dim-flood', desc: 'preferences.bt-antileech-dim-flood-desc' },
  { key: 'dial', label: 'preferences.bt-antileech-dim-dial', desc: 'preferences.bt-antileech-dim-dial-desc' }
]

const addingRule = ref(false)
const newRule = reactive({ target: 'client_name', pattern: '' })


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
  const dims = data.dimensions || {}
  config.dimensions = {
    leech: dims.leech !== false,
    dead: dims.dead !== false,
    flood: dims.flood !== false,
    dial: dims.dial !== false
  }
  totalEntries.value = Number(data.totalEntries) || 0
}

async function load () {
  try {
    applyConfig(await rpc('getAntiLeech'))
    unsupported.value = false
    refreshing.value = false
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

function onToggleDim (key, value) {
  const on = Boolean(value)
  config.dimensions[key] = on
  save({ [key]: on })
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

function targetLabel (target) {
  return target === 'peer_id'
    ? t('preferences.bt-antileech-target-peer-id')
    : t('preferences.bt-antileech-target-client-name')
}

onMounted(load)

onBeforeUnmount(() => {})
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
