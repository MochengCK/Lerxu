<template>
<!-- 自动更新设置卡片 -->
<div v-if="activeCategory === 'advanced'" class="preference-card" data-category="advanced">
  <h3 class="card-title">{{ t('preferences.auto-update') }}</h3>
  <el-form-item size="small">
    <el-col class="form-item-sub" :span="24">
      <div class="toggle-row toggle-row--with-desc">
        <div class="toggle-row__text">
          <span class="toggle-label">{{ t('preferences.auto-check-update') }}</span>
          <div class="toggle-desc">{{ t('preferences.auto-check-update-desc') }}</div>
        </div>
        <el-switch v-model="form.autoCheckUpdate" @change="autoSaveForm" />
      </div>
    </el-col>
    <el-col class="form-item-sub" :span="24">
      <div class="toggle-row toggle-row--with-desc">
        <div class="toggle-row__text">
          <span class="toggle-label">{{ t('preferences.update-channel') }}</span>
          <div class="toggle-desc">{{ t('preferences.update-channel-desc') }}</div>
        </div>
        <mo-segmented-slider
          :model-value="form.updateChannel"
          :options="updateChannelOptions"
          size="mini"
          @change="onUpdateChannelChange"
        />
      </div>
    </el-col>
  </el-form-item>
  <div
    class="update-bar"
    :class="{
      'update-available': updateAvailable && !updateDownloaded && !isDownloadingUpdate,
      'is-checking': isCheckingUpdate,
      'downloading': isDownloadingUpdate,
      'downloaded': updateDownloaded,
      'is-disabled': isDownloadingUpdate
    }"
    :style="{ pointerEvents: isDownloadingUpdate ? 'none' : 'auto' }"
    @click="handleVersionItemClick"
  >
    <span class="update-bar-text">{{ versionText }}</span>
  </div>
  <div
    class="auto-update-footer"
    v-if="lastCheckUpdateTime !== 0 || (updateAvailable || isDownloadingUpdate || updateDownloaded)"
  >
    <span class="auto-update-time" v-if="lastCheckUpdateTime !== 0">
      {{ t('preferences.last-check-update-time') + ': ' +
        (lastCheckUpdateTime !== 0 ?
          new Date(lastCheckUpdateTime).toLocaleString() :
          new Date().toLocaleString())
      }}
    </span>
    <span
      class="action-link"
      :class="{ 'action-link--disabled': isCheckingUpdate }"
      v-if="updateAvailable || isDownloadingUpdate || updateDownloaded"
      @click.prevent="isCheckingUpdate ? null : onPreviewUpdateClick()"
    >
      {{ t('app.preview-update') }}
    </span>
  </div>
</div>
</template>

<script setup>
// 自动更新：检查开关、更新通道与更新状态条。
const {
  t,
  activeCategory,
  form,
  autoSaveForm,
  updateChannelOptions,
  onUpdateChannelChange,
  updateAvailable,
  updateDownloaded,
  isDownloadingUpdate,
  isCheckingUpdate,
  handleVersionItemClick,
  versionText,
  lastCheckUpdateTime,
  onPreviewUpdateClick
} = inject('preferenceAdvanced')
</script>
