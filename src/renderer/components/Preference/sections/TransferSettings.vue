<template>
<!-- 默认下载路径 -->
<div
  v-if="activeCategory === 'transfer'"
  class="preference-card"
  data-category="transfer"
>
  <h3 class="card-title">
    {{ t('preferences.default-dir') }}
  </h3>
  <el-form-item size="small">
    <el-col
      class="form-item-sub"
      :span="24"
    >
      <div class="pref-row-text">
        <div class="pref-row-desc">{{ t('preferences.default-dir-desc') }}</div>
      </div>
      <el-input
        v-model="form.dir"
        placeholder=""
        :readonly="isMas"
      >
        <template #prepend>
          <mo-history-directory
            :current="form.dir"
            @selected="handleHistoryDirectorySelected"
          />
        </template>
        <template #append>
          <mo-select-directory
            v-if="isRenderer"
            @selected="handleNativeDirectorySelected"
          />
        </template>
      </el-input>
      <div
        v-if="isMas"
        class="el-form-item__info"
        style="margin-top: 8px;"
      >
        {{ t('preferences.mas-default-dir-tips') }}
      </div>
    </el-col>
  </el-form-item>
</div>

<!-- 正常限速：默认模式，侧边栏滑块拨到「正常」时套用的上下限 -->
<div
  v-if="activeCategory === 'transfer'"
  class="preference-card"
  data-category="transfer"
>
  <h3 class="card-title">
    {{ t('preferences.speed-limit-normal-card') }}
  </h3>
  <el-form-item size="small">
    <el-col
      class="form-item-sub speed-limit-row"
      :span="24"
    >
      <div class="pref-row-text">
        <span class="pref-row-label">{{ t('preferences.transfer-speed-upload') }}</span>
        <div class="pref-row-desc">{{ t('preferences.transfer-speed-upload-desc') }}</div>
      </div>
      <el-input-number
        v-model="normalUploadLimitParsed"
        controls-position="right"
        :min="0"
        :max="65535"
        :step="1"
      />
      <mo-extend-select
        v-model="normalUploadUnit"
        :options="speedUnits"
        @change="handleSpeedModeUnitChange('speedLimitNormalUpload', $event)"
      />
    </el-col>
    <el-col
      class="form-item-sub speed-limit-row"
      :span="24"
    >
      <div class="pref-row-text">
        <span class="pref-row-label">{{ t('preferences.transfer-speed-download') }}</span>
        <div class="pref-row-desc">{{ t('preferences.transfer-speed-download-desc') }}</div>
      </div>
      <el-input-number
        v-model="normalDownloadLimitParsed"
        controls-position="right"
        :min="0"
        :max="65535"
        :step="1"
      />
      <mo-extend-select
        v-model="normalDownloadUnit"
        :options="speedUnits"
        @change="handleSpeedModeUnitChange('speedLimitNormalDownload', $event)"
      />
    </el-col>
  </el-form-item>
</div>

<!-- 低速限速：侧边栏滑块拨到「低速」时套用的上下限 -->
<div
  v-if="activeCategory === 'transfer'"
  class="preference-card"
  data-category="transfer"
>
  <h3 class="card-title">
    {{ t('preferences.speed-limit-low-card') }}
  </h3>
  <el-form-item size="small">
    <el-col
      class="form-item-sub speed-limit-row"
      :span="24"
    >
      <div class="pref-row-text">
        <span class="pref-row-label">{{ t('preferences.transfer-speed-upload') }}</span>
        <div class="pref-row-desc">{{ t('preferences.transfer-speed-upload-desc') }}</div>
      </div>
      <el-input-number
        v-model="lowUploadLimitParsed"
        controls-position="right"
        :min="0"
        :max="65535"
        :step="1"
      />
      <mo-extend-select
        v-model="lowUploadUnit"
        :options="speedUnits"
        @change="handleSpeedModeUnitChange('speedLimitLowUpload', $event)"
      />
    </el-col>
    <el-col
      class="form-item-sub speed-limit-row"
      :span="24"
    >
      <div class="pref-row-text">
        <span class="pref-row-label">{{ t('preferences.transfer-speed-download') }}</span>
        <div class="pref-row-desc">{{ t('preferences.transfer-speed-download-desc') }}</div>
      </div>
      <el-input-number
        v-model="lowDownloadLimitParsed"
        controls-position="right"
        :min="0"
        :max="65535"
        :step="1"
      />
      <mo-extend-select
        v-model="lowDownloadUnit"
        :options="speedUnits"
        @change="handleSpeedModeUnitChange('speedLimitLowDownload', $event)"
      />
    </el-col>
  </el-form-item>
</div>

<!-- M3U8（HLS）下载设置卡片 -->
<div
  v-if="activeCategory === 'transfer'"
  class="preference-card"
  data-category="transfer"
>
  <h3 class="card-title">
    {{ t('preferences.hls-settings') }}
  </h3>
  <el-form-item size="small">
    <el-col
      class="form-item-sub form-item-sub--inline form-item-sub--inline-hls"
      :span="24"
    >
      <div class="pref-row-text">
        <span class="pref-row-label">{{ t('preferences.hls-variant') }}</span>
        <div class="pref-row-desc">{{ t('preferences.hls-variant-desc') }}</div>
      </div>
      <mo-extend-select
        v-model="form.hlsVariant"
        :options="hlsVariantChoices"
        @change="autoSaveForm"
      />
    </el-col>
    <el-col
      class="form-item-sub form-item-sub--inline form-item-sub--inline-hls"
      :span="24"
    >
      <div class="pref-row-text">
        <span class="pref-row-label">{{ t('preferences.hls-write-mode') }}</span>
        <div class="pref-row-desc">{{ t('preferences.hls-write-mode-desc') }}</div>
      </div>
      <mo-extend-select
        v-model="form.hlsWriteMode"
        :options="hlsWriteModeChoices"
        @change="autoSaveForm"
      />
    </el-col>
    <el-col
      class="form-item-sub form-item-sub--inline form-item-sub--inline-hls"
      :span="24"
    >
      <div class="pref-row-text">
        <span class="pref-row-label">{{ t('preferences.hls-concurrency') }}</span>
        <div class="pref-row-desc">{{ t('preferences.hls-concurrency-desc') }}</div>
      </div>
      <mo-extend-select
        v-model="form.hlsConcurrency"
        :options="hlsConcurrencyChoices"
        @change="autoSaveForm"
      />
    </el-col>
    <el-col
      class="form-item-sub"
      :span="24"
    >
      <div class="pref-row-text">
        <span class="pref-row-label">{{ t('preferences.hls-segment-retries') }}</span>
        <div class="pref-row-desc">{{ t('preferences.hls-segment-retries-desc') }}</div>
      </div>
      <el-input-number
        v-model="form.hlsSegmentRetries"
        controls-position="right"
        :min="1"
        :max="10"
        :step="1"
        :label="t('preferences.hls-segment-retries')"
        @change="autoSaveForm"
      />
    </el-col>
    <el-col
      class="form-item-sub"
      :span="24"
    >
      <div class="pref-row-text">
        <span class="pref-row-label">{{ t('preferences.hls-probe-size') }}</span>
        <div class="pref-row-desc">{{ t('preferences.hls-probe-size-desc') }}</div>
      </div>
      <el-switch
        v-model="form.hlsProbeSize"
        @change="autoSaveForm"
      />
    </el-col>
  </el-form-item>
</div>
</template>

<script setup>
// 传输设置：默认目录、正常/低速限速、HLS（M3U8）。
// 表单与限速单位、HLS 选项等由 Preference/Basic.vue 通过
// provide('preferenceBasic') 注入，保存逻辑仍由父组件统一处理。
const {
  t,
  form,
  activeCategory,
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
  autoSaveForm
} = inject('preferenceBasic')
</script>

<style lang="scss" scoped>
/* 上传/下载限速行：文案在左，数字框与单位选择框右对齐等高 */
:deep(.speed-limit-row) {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 132px 120px;
  align-items: center;
  column-gap: 8px;
  width: 100%;

  --lc-speed-control-height: 30px;

  .el-input-number {
    width: 132px !important;
    min-width: 0;
    --el-component-size: var(--lc-speed-control-height);
    --el-input-height: var(--lc-speed-control-height);
  }

  .el-input-number .el-input__wrapper {
    box-sizing: border-box;
    min-height: var(--lc-speed-control-height);
    height: var(--lc-speed-control-height);
  }

  .el-input-number .el-input__inner {
    height: var(--lc-speed-control-height);
    line-height: var(--lc-speed-control-height);
    text-align: center;
  }

  /* 单位选择框（自定义选择框，默认高 24px）：与左侧数字框等高，
     宽度比默认略宽（列宽也可能是 auto，故控件自身也定宽） */
  .lc-extend-select {
    width: 120px;
    height: var(--lc-speed-control-height);
  }
}
</style>
