<template>
  <el-dialog
    v-model="taskPlanVisible"
    width="360px"
    class="task-plan-dialog"
    modal-class="task-plan-overlay"
    append-to-body
    :modal="true"
  >
    <template #header>
      <div class="task-plan-dialog-title">
        <mo-segmented-slider
          v-model="taskPlanType"
          class="task-type-slider"
          :options="taskPlanTypeOptions"
        />
      </div>
    </template>
    <el-form label-position="top">
      <el-form-item>
        <mo-extend-select
          v-model="taskPlanAction"
          :options="taskPlanActionOptions"
          :placeholder="t('app.task-plan-select-placeholder')"
        />
      </el-form-item>
      <el-form-item v-if="taskPlanType === 'scheduled'">
        <el-time-picker
          v-model="taskPlanTime"
          :placeholder="t('app.task-plan-time-placeholder')"
          format="HH:mm"
          value-format="HH:mm"
          popper-class="task-plan-time-popper"
          style="width: 100%;"
        />
      </el-form-item>
      <el-form-item v-if="taskPlanType === 'scheduled' && isTaskPlanOnlyWhenIdleVisible">
        <div class="toggle-row">
          <span class="toggle-label">{{ t('app.task-plan-only-when-idle') }}</span>
          <el-switch v-model="taskPlanOnlyWhenIdle" />
        </div>
      </el-form-item>
    </el-form>
    <template #footer>
      <div class="dialog-footer">
        <el-button
          type="primary"
          class="dialog-submit-btn"
          :disabled="isTaskPlanSaveDisabled"
          @click="saveTaskPlan"
        >
          {{ t('app.save') }}
        </el-button>
      </div>
    </template>
  </el-dialog>
</template>

<script setup>
import { ref, computed, watch } from 'vue'
import { storeToRefs } from 'pinia'
import { ElMessage } from 'element-plus'
import i18n from '@/plugins/i18n'
import { createMsg } from '@/components/Msg'
import { useAppStore } from '@/store/app'
import { useTaskStore } from '@/store/task'
import { usePreferenceStore } from '@/store/preference'
// mo-extend-select, mo-segmented-slider 在 main.js 全局注册

const { t } = i18n.global
const msg = createMsg(ElMessage, { showClose: true })

const appStore = useAppStore()
const taskStore = useTaskStore()
const preferenceStore = usePreferenceStore()
const { selectedGidList } = storeToRefs(taskStore)
const { config: preferenceConfig } = storeToRefs(preferenceStore)

const taskPlanAction = ref('shutdown')
const taskPlanType = ref('complete')
const taskPlanTime = ref('')
const taskPlanOnlyWhenIdle = ref(false)

const taskPlanVisible = computed({
  get () { return appStore.taskPlanVisible },
  set (val) { appStore.updateTaskPlanVisible(val) }
})

const taskPlanActionFromConfig = computed(() => (preferenceConfig.value && preferenceConfig.value.taskPlanAction) || 'none')
const taskPlanTypeFromConfig = computed(() => (preferenceConfig.value && preferenceConfig.value.taskPlanType) || 'complete')
const taskPlanTimeFromConfig = computed(() => (preferenceConfig.value && preferenceConfig.value.taskPlanTime) || '')
const taskPlanOnlyWhenIdleFromConfig = computed(() => !!(preferenceConfig.value && preferenceConfig.value.taskPlanOnlyWhenIdle))
const isTaskPlanCompleteTypeDisabled = computed(() => isTaskPlanRequireScheduledType(taskPlanAction.value))
const isTaskPlanOnlyWhenIdleVisible = computed(() => {
  const action = normalizeTaskPlanAction(taskPlanAction.value)
  return ['shutdown', 'sleep', 'quit'].includes(action)
})
const isTaskPlanSaveDisabled = computed(() => {
  if (!taskPlanAction.value) return true
  const action = normalizeTaskPlanAction(taskPlanAction.value)
  if (isTaskPlanRequireSelection(action) && getSelectedGids().length === 0) return true
  if (taskPlanType.value === 'scheduled' && !taskPlanTime.value) return true
  return false
})
const taskPlanTypeOptions = computed(() => [
  { value: 'complete', label: t('app.task-plan-type-complete'), disabled: isTaskPlanCompleteTypeDisabled.value },
  { value: 'scheduled', label: t('app.task-plan-type-scheduled') }
])
const taskPlanActionOptions = computed(() => {
  const actions = [
    { value: 'shutdown', label: t('app.task-plan-action-shutdown') },
    { value: 'sleep', label: t('app.task-plan-action-sleep') },
    { value: 'quit', label: t('app.task-plan-action-quit') }
  ]
  if (taskPlanType.value === 'scheduled') {
    actions.unshift(
      { value: 'resume-selected', label: t('app.task-plan-action-resume-selected') },
      { value: 'resume-all', label: t('app.task-plan-action-resume-all') },
      { value: 'pause-selected', label: t('app.task-plan-action-pause-selected') },
      { value: 'pause-all', label: t('app.task-plan-action-pause-all') }
    )
  }
  return actions
})

watch(taskPlanActionFromConfig, () => {
  if (!taskPlanVisible.value) {
    taskPlanAction.value = normalizeTaskPlanAction(taskPlanActionFromConfig.value)
    taskPlanType.value = normalizeTaskPlanType(taskPlanTypeFromConfig.value, taskPlanActionFromConfig.value)
    taskPlanTime.value = normalizeTaskPlanTime(taskPlanTimeFromConfig.value)
    taskPlanOnlyWhenIdle.value = !!taskPlanOnlyWhenIdleFromConfig.value
  }
})
watch(taskPlanAction, () => {
  const action = normalizeTaskPlanAction(taskPlanAction.value)
  if (isTaskPlanRequireScheduledType(action) && taskPlanType.value !== 'scheduled') {
    taskPlanType.value = 'scheduled'
  }
})
watch(taskPlanType, () => {
  if (taskPlanType.value !== 'complete') return
  const action = normalizeTaskPlanAction(taskPlanAction.value)
  if (!['shutdown', 'sleep', 'quit'].includes(action)) {
    taskPlanAction.value = ''
  }
  taskPlanTime.value = ''
  taskPlanOnlyWhenIdle.value = false
  alignTaskPlanActionToFirstOption()
})
watch(taskPlanVisible, (val) => {
  if (val) {
    taskPlanAction.value = normalizeTaskPlanAction(taskPlanActionFromConfig.value)
    taskPlanType.value = normalizeTaskPlanType(taskPlanTypeFromConfig.value, taskPlanActionFromConfig.value)
    taskPlanTime.value = normalizeTaskPlanTime(taskPlanTimeFromConfig.value)
    taskPlanOnlyWhenIdle.value = !!taskPlanOnlyWhenIdleFromConfig.value
    alignTaskPlanActionToFirstOption()
  }
})

function normalizeTaskPlanAction (action) {
  const v = `${action || ''}`
  if (['resume-selected', 'resume-all', 'pause-selected', 'pause-all', 'shutdown', 'sleep', 'quit'].includes(v)) {
    return v
  }
  return ''
}
function alignTaskPlanActionToFirstOption () {
  const actions = taskPlanActionOptions.value
  const first = actions && actions.length > 0 ? actions[0].value : ''
  const current = normalizeTaskPlanAction(taskPlanAction.value)
  if (!current && first !== '') {
    taskPlanAction.value = first
  }
}
function normalizeTaskPlanType (type, action) {
  const a = `${action || 'none'}`
  if (a === 'none') {
    return 'complete'
  }
  if (isTaskPlanRequireScheduledType(a)) {
    return 'scheduled'
  }
  const t = `${type || 'complete'}`
  if (['complete', 'scheduled'].includes(t)) {
    return t
  }
  return 'complete'
}
function normalizeTaskPlanTime (time) {
  const v = `${time || ''}`
  if (!v) {
    return ''
  }
  return /^\d{2}:\d{2}$/.test(v) ? v : ''
}
function isTaskPlanRequireSelection (action) {
  return ['resume-selected', 'pause-selected'].includes(`${action || ''}`)
}
function isTaskPlanRequireScheduledType (action) {
  return ['resume-selected', 'resume-all', 'pause-selected', 'pause-all'].includes(`${action || ''}`)
}
function getSelectedGids () {
  const list = Array.isArray(selectedGidList.value) ? selectedGidList.value : []
  return list.map(x => `${x || ''}`.trim()).filter(Boolean)
}
function saveTaskPlan () {
  const action = normalizeTaskPlanAction(taskPlanAction.value)
  const type = normalizeTaskPlanType(taskPlanType.value, action)
  const time = normalizeTaskPlanTime(taskPlanTime.value)
  if (!action) {
    msg.warning(t('app.task-plan-select-warning'))
    return
  }
  const gids = isTaskPlanRequireSelection(action) ? getSelectedGids() : []
  if (isTaskPlanRequireSelection(action) && gids.length === 0) {
    msg.warning(t('app.task-plan-selected-warning'))
    return
  }
  if (type === 'scheduled' && !time) {
    msg.warning(t('app.task-plan-time-warning'))
    return
  }
  preferenceStore.save({
    taskPlanAction: action,
    taskPlanType: type,
    taskPlanTime: type === 'scheduled' ? time : '',
    taskPlanGids: gids,
    taskPlanOnlyWhenIdle: type === 'scheduled' && isTaskPlanOnlyWhenIdleVisible.value ? !!taskPlanOnlyWhenIdle.value : false
  })
  taskPlanVisible.value = false
  const labelKey = {
    'resume-selected': 'app.task-plan-action-resume-selected',
    'resume-all': 'app.task-plan-action-resume-all',
    'pause-selected': 'app.task-plan-action-pause-selected',
    'pause-all': 'app.task-plan-action-pause-all',
    shutdown: 'app.task-plan-action-shutdown',
    sleep: 'app.task-plan-action-sleep',
    quit: 'app.task-plan-action-quit'
  }[action] || 'app.task-plan-action-quit'
  const label = type === 'scheduled' && time
    ? `${t(labelKey)} (${time})`
    : t(labelKey)
  msg.success(t('app.task-plan-set-message', { action: label }))
}
</script>
