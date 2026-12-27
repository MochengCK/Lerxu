<template>
<!-- 扩展：连接（渠道地址 + 浏览器入口） -->
<div
  v-if="activeCategory === 'extension'"
  class="preference-card"
  data-category="extension"
>
  <h3 class="card-title">
    {{ t('preferences.browser-extensions') }}
  </h3>
  <el-form-item size="small">
    <el-col
      class="form-item-sub"
      :span="24"
    >
      <div class="pref-row-text">
        <span class="pref-row-label">{{ t('preferences.extension-channel') }}</span>
        <div class="pref-row-desc">{{ t('preferences.extension-channel-desc') }}</div>
      </div>
      <el-input
        :model-value="appChannelUrl"
        readonly
      >
        <template #append>
          <el-button
            class="extension-copy-btn"
            @click="copyChannelUrl"
          >
            <el-icon><DocumentCopy /></el-icon>
            {{ t('preferences.extension-copy-channel') }}
          </el-button>
        </template>
      </el-input>
    </el-col>
    <el-col
      class="form-item-sub"
      :span="24"
    >
      <span
        class="text-link pref-link"
        @click="openBrowserExtension('chrome')"
      >
        Chrome
      </span>
      <span
        class="text-link pref-link"
        @click="openBrowserExtension('edge')"
      >
        Edge
      </span>
      <span
        class="text-link pref-link"
        @click="openFirefoxAddon()"
      >
        Firefox
      </span>
    </el-col>
  </el-form-item>
</div>

<!-- 扩展：下载接管 -->
<div
  v-if="activeCategory === 'extension'"
  class="preference-card"
  data-category="extension"
>
  <h3 class="card-title">
    {{ t('preferences.extension-takeover') }}
  </h3>
  <el-form-item size="small">
    <el-col
      class="form-item-sub"
      :span="24"
    >
      <div class="toggle-row toggle-row--with-desc">
        <div class="toggle-row__text">
          <span class="toggle-label">{{ t('preferences.extension-intercept-all-downloads') }}</span>
          <div class="toggle-desc">
            {{ t('preferences.extension-intercept-all-downloads-desc') }}
          </div>
        </div>
        <el-switch
          v-model="form.extensionInterceptAllDownloads"
          @change="autoSaveForm"
        />
      </div>
    </el-col>
    <el-col
      class="form-item-sub"
      :span="24"
    >
      <div class="toggle-row toggle-row--with-desc">
        <div class="toggle-row__text">
          <span class="toggle-label">{{ t('preferences.extension-fallback-save-dialog') }}</span>
          <div class="toggle-desc">
            {{ t('preferences.extension-fallback-save-dialog-desc') }}
          </div>
        </div>
        <el-switch
          v-model="form.extensionFallbackSaveDialog"
          @change="autoSaveForm"
        />
      </div>
    </el-col>
    <el-col
      class="form-item-sub"
      :span="24"
    >
      <div class="toggle-row toggle-row--with-desc">
        <div class="toggle-row__text">
          <span class="toggle-label">{{ t('preferences.extension-silent-download') }}</span>
          <div class="toggle-desc">
            {{ t('preferences.extension-silent-download-desc') }}
          </div>
        </div>
        <el-switch
          v-model="form.extensionSilentDownload"
          @change="autoSaveForm"
        />
      </div>
    </el-col>
    <el-col
      class="form-item-sub"
      :span="24"
    >
      <div class="toggle-row toggle-row--with-desc">
        <div class="toggle-row__text">
          <span class="toggle-label">{{ t('preferences.extension-shift-toggle-enabled') }}</span>
          <div class="toggle-desc">
            {{ t('preferences.extension-shift-toggle-enabled-desc') }}
          </div>
        </div>
        <el-switch
          v-model="form.extensionShiftToggleEnabled"
          @change="autoSaveForm"
        />
      </div>
    </el-col>
    <el-col
      class="form-item-sub"
      :span="24"
    >
      <div class="pref-row-text">
        <span class="pref-row-label">{{ t('preferences.extension-min-file-size') }}</span>
        <div class="pref-row-desc">{{ t('preferences.extension-min-file-size-desc') }}</div>
      </div>
      <el-input-number
        v-model="form.extensionMinFileSize"
        controls-position="right"
        :min="0"
        :max="10240"
        :step="1"
        :precision="0"
        size="small"
      />
      <span class="pref-unit">MB</span>
    </el-col>
  </el-form-item>
</div>

<!-- 扩展：过滤规则 -->
<div
  v-if="activeCategory === 'extension'"
  class="preference-card"
  data-category="extension"
>
  <h3 class="card-title">
    {{ t('preferences.extension-filters') }}
  </h3>
  <el-form-item size="small">
    <el-col
      class="form-item-sub"
      :span="24"
    >
      {{ t('preferences.extension-skip-file-extensions') }}
      <div
        class="extension-tag-input"
        @click="focusExtensionInput"
      >
        <transition-group
          name="tag-fade"
          tag="div"
          class="tags-container"
        >
          <el-tag
            v-for="ext in extensionTags"
            :key="ext"
            closable
            size="small"
            class="extension-tag"
            @close="removeExtension(ext)"
          >
            {{ ext }}
          </el-tag>
        </transition-group>
        <input
          :ref="setExtensionInputEl"
          v-model="extensionInput"
          type="text"
          class="extension-input"
          :placeholder="extensionTags.length === 0 ? t('preferences.extension-skip-file-extensions-tips') : ''"
          @keydown.enter="addExtension"
          @keydown.delete="handleDeleteKey"
          @blur="addExtension"
        >
      </div>
    </el-col>
    <el-col
      class="form-item-sub"
      :span="24"
    >
      {{ t('preferences.extension-exclude-domains') }}
      <div
        class="extension-tag-input"
        @click="focusDomainInput"
      >
        <transition-group
          name="tag-fade"
          tag="div"
          class="tags-container"
        >
          <el-tag
            v-for="domain in domainTags"
            :key="domain"
            closable
            size="small"
            class="extension-tag"
            @close="removeDomain(domain)"
          >
            {{ domain }}
          </el-tag>
        </transition-group>
        <input
          :ref="setDomainInputEl"
          v-model="domainInput"
          type="text"
          class="extension-input"
          :placeholder="domainTags.length === 0 ? t('preferences.extension-exclude-domains-tips') : ''"
          @keydown.enter="addDomain"
          @keydown.delete="handleDomainDeleteKey"
          @blur="addDomain"
        >
      </div>
    </el-col>
  </el-form-item>
</div>

<!-- 扩展：视频嗅探 -->
<div
  v-if="activeCategory === 'extension'"
  class="preference-card"
  data-category="extension"
>
  <h3 class="card-title">
    {{ t('preferences.extension-video-sniff') }}
  </h3>
  <el-form-item size="small">
    <el-col
      class="form-item-sub pref-action-row"
      :span="24"
    >
      <el-button
        class="pref-row-action"
        @click="openVideoDetectionSettings"
      >
        {{ t('preferences.video-detection-settings') }}
      </el-button>
    </el-col>
  </el-form-item>
</div>
</template>

<script setup>
// 浏览器扩展：渠道地址、下载接管、过滤规则与视频嗅探入口。
// 表单、标签输入状态与相关操作由 Preference/Basic.vue 通过
// provide('preferenceBasic') 注入，保存逻辑仍由父组件统一处理。
const {
  t,
  form,
  activeCategory,
  autoSaveForm,
  appChannelUrl,
  copyChannelUrl,
  openBrowserExtension,
  openFirefoxAddon,
  openVideoDetectionSettings,
  extensionTags,
  domainTags,
  extensionInput,
  domainInput,
  setExtensionInputEl,
  setDomainInputEl,
  focusExtensionInput,
  focusDomainInput,
  removeExtension,
  addExtension,
  handleDeleteKey,
  removeDomain,
  addDomain,
  handleDomainDeleteKey
} = inject('preferenceBasic')
</script>

<style lang="scss" scoped>
.extension-tag-input {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  padding: 3px 8px 3px 4px;
  border: 1px solid var(--lc-border-base);
  border-radius: 6px;
  background-color: var(--lc-bg-input);
  min-height: 28px;
  max-height: 120px;
  overflow-y: auto;
  box-sizing: border-box;
  cursor: text;
  transition: border-color 0.2s cubic-bezier(0.645, 0.045, 0.355, 1);

  &:hover {
    border-color: var(--lc-border-hover);
  }

  &:focus-within {
    border-color: var(--lc-color-primary);
  }
}

.tags-container {
  display: contents;
}

// 标签进入和离开动画
.tag-fade-enter-active {
  animation: tag-fade-in 0.3s cubic-bezier(0.34, 1.56, 0.64, 1);
}

.tag-fade-leave-active {
  animation: tag-fade-out 0.2s cubic-bezier(0.4, 0, 1, 1);
}

.tag-fade-move {
  transition: transform 0.3s cubic-bezier(0.4, 0, 0.2, 1);
}

@keyframes tag-fade-in {
  0% {
    opacity: 0;
    transform: scale(0.8) translateY(-4px);
  }
  100% {
    opacity: 1;
    transform: scale(1) translateY(0);
  }
}

@keyframes tag-fade-out {
  0% {
    opacity: 1;
    transform: scale(1);
  }
  100% {
    opacity: 0;
    transform: scale(0.8);
  }
}

.extension-tag {
  margin: 0 !important;
  flex-shrink: 0;
  background-color: var(--lc-tag-info-bg) !important;
  border-color: var(--lc-tag-info-border) !important;
  color: var(--lc-tag-info-text) !important;
  transition: all 0.2s cubic-bezier(0.645, 0.045, 0.355, 1);
  display: inline-flex !important;
  align-items: center !important;
  height: 20px !important;
  padding: 0 8px !important;
  line-height: 20px !important;
  font-size: 12px !important;
  box-sizing: border-box !important;

  &:hover {
    background-color: var(--lc-bg-hover) !important;
    border-color: var(--lc-border-hover) !important;
    color: var(--lc-text-primary) !important;
  }

  :deep(span) {
    line-height: 20px;
    position: relative;
    top: -2px;
  }

  :deep(.el-tag__content) {
    line-height: 20px !important;
    position: relative;
    top: -2px;
  }

  :deep(.add-task-type-floating__close-icon) {
    color: var(--lc-text-secondary) !important;
    transition: color 0.2s;
    margin-left: 4px !important;
    margin-right: 0 !important;
    margin-top: 0 !important;
    margin-bottom: 0 !important;
    padding: 0 !important;
    width: 14px !important;
    height: 14px !important;
    line-height: 14px !important;
    text-align: center !important;
    border-radius: 50%;
    font-size: 12px !important;
    vertical-align: middle !important;
    display: inline-block !important;
    position: relative !important;
    top: 0 !important;
    transform: translateY(0) !important;

    &:hover {
      background-color: var(--lc-bg-active) !important;
      color: var(--lc-text-primary) !important;
    }

    &::before {
      display: inline-block;
      vertical-align: middle;
    }
  }
}

.extension-input {
  flex: 1;
  min-width: 120px;
  border: none;
  outline: none;
  background: transparent;
  font-size: 14px;
  color: var(--lc-text-regular);
  padding: 2px 4px;
  line-height: 1.5;

  &::placeholder {
    color: var(--lc-text-placeholder);
  }

  &::selection {
    background-color: var(--lc-color-primary-lighter);
    color: inherit;
  }
}

/* 扩展通道地址输入框右侧复制按钮：修正视觉偏上，略微下移 */
.extension-copy-btn {
  transform: translateY(1px);
}
</style>
