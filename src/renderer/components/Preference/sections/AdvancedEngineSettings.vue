<template>
<!-- 引擎信息卡片 -->
<div v-if="activeCategory === 'advanced'" class="preference-card" data-category="advanced">
  <h3 class="card-title">{{ t('preferences.engine') }}</h3>
  <el-form-item size="small">
    <el-col class="form-item-sub pref-info-block" :span="24">
      <el-row :gutter="16" class="pref-info-row">
        <el-col :span="24" class="pref-info-item">
          <span class="pref-info-label">{{ t('preferences.engine-select') }}</span>
          <mo-extend-select
            v-model="activeEngineBinary"
            disabled
            :options="[{ label: activeEngineBinary || '--', value: activeEngineBinary || '' }]"
            class="pref-info-value"
          />
        </el-col>
      </el-row>
      <el-row :gutter="16" class="pref-info-row">
        <el-col :span="12" class="pref-info-item">
          <span class="pref-info-label">{{ t('preferences.engine-version') }}</span>
          <span class="pref-info-value">{{ storeEngineInfo.version || '--' }}</span>
        </el-col>
        <el-col :span="12" class="pref-info-item">
          <span class="pref-info-label">{{ t('preferences.engine-architecture') }}</span>
          <span class="pref-info-value">{{ storeEngineInfo.architecture || '--' }}</span>
        </el-col>
      </el-row>
      <el-row :gutter="16" class="pref-info-row">
        <el-col :span="24" class="pref-info-item">
          <span class="pref-info-label">{{ t('preferences.engine-features') }}</span>
          <span class="pref-info-value">{{ engineFeaturesText }}</span>
        </el-col>
      </el-row>
    </el-col>
  </el-form-item>
</div>

<!-- 开发者选项卡片 -->
<div v-if="activeCategory === 'advanced'" class="preference-card" data-category="advanced">
  <h3 class="card-title">{{ t('preferences.developer') }}</h3>
  <el-form-item size="small">
    <el-col class="form-item-sub form-item-sub--inline form-item-sub--inline-wide" :span="24">
      <div class="pref-row-text">
        <span class="pref-row-label">{{ t('preferences.download-session-path') }}</span>
        <div class="pref-row-desc">{{ t('preferences.download-session-path-desc') }}</div>
      </div>
      <el-input placeholder="" disabled v-model="sessionPath">
        <template #append>
          <mo-show-in-folder
            v-if="isRenderer"
            :path="sessionPath"
          />
        </template>
      </el-input>
    </el-col>
    <el-col class="form-item-sub form-item-sub--inline form-item-sub--inline-wide" :span="24">
      <div class="pref-row-text">
        <span class="pref-row-label">{{ t('preferences.app-log-path') }}</span>
        <div class="pref-row-desc">{{ t('preferences.app-log-path-desc') }}</div>
      </div>
      <el-input placeholder="" disabled v-model="logPath">
        <template #append>
          <mo-show-in-folder
            v-if="isRenderer"
            :path="logPath"
          />
        </template>
      </el-input>
    </el-col>
    <el-col class="form-item-sub form-item-sub--inline form-item-sub--inline-narrow" :span="24">
      <div class="pref-row-text">
        <span class="pref-row-label">{{ t('preferences.log-level') }}</span>
        <div class="pref-row-desc">{{ t('preferences.log-level-desc') }}</div>
      </div>
      <mo-extend-select
        v-model="form.logLevel"
        :options="logLevels.map(item => ({ label: item, value: item }))"
      />
    </el-col>
    <el-col class="form-item-sub form-item-sub--inline form-item-sub--inline-wide" :span="24">
      <div class="pref-row-text">
        <span class="pref-row-label">{{ t('preferences.engine-log-path') }}</span>
        <div class="pref-row-desc">{{ t('preferences.engine-log-path-desc') }}</div>
      </div>
      <el-input placeholder="" disabled v-model="engineLogPath">
        <template #append>
          <mo-hover-tip
            effect="dark"
            :content="t('task.reveal-in-folder')"
            placement="top"
            :open-delay="500"
          >
            <i v-if="isRenderer" @click="openEngineLogFolder" style="display: flex; align-items: center; justify-content: center; width: 100%; height: 100%; cursor: pointer;">
              <mo-icon name="folder" width="12" height="12" />
            </i>
          </mo-hover-tip>
        </template>
      </el-input>
    </el-col>
    <el-col class="form-item-sub pref-action-row" :span="24">
      <el-button class="pref-row-action" @click="() => onSessionResetClick()">
        {{ t('preferences.session-reset') }}
      </el-button>
      <el-button class="pref-row-action pref-row-action--danger" @click="() => onFactoryResetClick()">
        {{ t('preferences.factory-reset') }}
      </el-button>
      </el-col>
  </el-form-item>
</div>
</template>

<script setup>
// 引擎信息与开发者选项：引擎路径/版本/能力、会话与日志路径、重置操作。
const {
  t,
  activeCategory,
  form,
  isRenderer,
  activeEngineBinary,
  storeEngineInfo,
  engineFeaturesText,
  sessionPath,
  logPath,
  logLevels,
  engineLogPath,
  openEngineLogFolder,
  onSessionResetClick,
  onFactoryResetClick
} = inject('preferenceAdvanced')
</script>
