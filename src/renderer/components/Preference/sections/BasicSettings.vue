<template>
<!-- 语言与运行模式：同一张卡片内「左标题 + 右选择框」 -->
<div
  v-if="activeCategory === 'basic'"
  class="preference-card"
  data-category="basic"
>
  <h3 class="card-title">
    {{ t('preferences.language-and-run-mode') }}
  </h3>
  <el-form-item size="small">
    <el-col
      class="form-item-sub form-item-sub--inline"
      :span="24"
    >
      <div class="pref-row-text">
        <span class="pref-row-label">{{ t('preferences.language') }}</span>
        <div class="pref-row-desc">{{ t('preferences.language-desc') }}</div>
      </div>
      <mo-extend-select
        v-model="form.locale"
        :options="locales.map(item => ({ label: item.value === 'auto' ? `${item.label} (${systemLocaleName})` : item.label, value: item.value }))"
        :placeholder="t('preferences.change-language')"
        class="language-select"
        @change="handleLocaleChange(form.locale)"
      />
    </el-col>
    <el-col
      v-if="isMac"
      class="form-item-sub form-item-sub--inline"
      :span="24"
    >
      <div class="pref-row-text">
        <span class="pref-row-label">{{ t('preferences.run-mode') }}</span>
        <div class="pref-row-desc">{{ t('preferences.run-mode-desc') }}</div>
      </div>
      <mo-extend-select
        v-model="form.runMode"
        :options="runModes"
        @change="autoSaveForm"
      />
    </el-col>
  </el-form-item>
</div>

<!-- 启动设置卡片 -->
<div
  v-if="activeCategory === 'basic'"
  class="preference-card"
  data-category="basic"
>
  <h3 class="card-title">
    {{ t('preferences.startup') }}
  </h3>
  <el-form-item size="small">
    <el-col
      v-if="!isLinux"
      class="form-item-sub"
      :span="24"
    >
      <div class="toggle-row toggle-row--with-desc">
        <div class="toggle-row__text">
          <span class="toggle-label">{{ t('preferences.open-at-login') }}</span>
          <div class="toggle-desc">
            {{ t('preferences.open-at-login-desc') }}
          </div>
        </div>
        <el-switch
          v-model="form.openAtLogin"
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
          <span class="toggle-label">{{ t('preferences.keep-window-state') }}</span>
          <div class="toggle-desc">
            {{ t('preferences.keep-window-state-desc') }}
          </div>
        </div>
        <el-switch
          v-model="form.keepWindowState"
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
          <span class="toggle-label">{{ t('preferences.auto-resume-all') }}</span>
          <div class="toggle-desc">
            {{ t('preferences.auto-resume-all-desc') }}
          </div>
        </div>
        <el-switch
          v-model="form.resumeAllWhenAppLaunched"
          @change="autoSaveForm"
        />
      </div>
    </el-col>
  </el-form-item>
</div>

<!-- 快捷键卡片 -->
<div
  v-if="activeCategory === 'basic'"
  class="preference-card"
  data-category="basic"
>
  <h3 class="card-title">
    {{ t('preferences.shortcuts') }}
  </h3>
  <el-form-item size="small">
    <div class="shortcut-grid shortcut-grid--head">
      <span>{{ t('preferences.shortcut-command') }}</span>
      <span>{{ t('preferences.shortcut-keystroke') }}</span>
    </div>
    <div
      v-for="command in getShortcutCommands()"
      :key="command"
      class="shortcut-grid"
    >
      <el-input
        :value="getCommandLabel(command)"
        readonly
      />
      <el-input
        :value="formatKeystrokeForDisplay(getKeystrokeByCommand(command))"
        :placeholder="t('preferences.shortcut-placeholder')"
        @keydown="handleShortcutKeydown(command, $event)"
      />
    </div>
    <el-button
      class="pref-row-action shortcuts-reset-btn"
      @click="resetShortcuts"
    >
      {{ t('preferences.shortcut-reset-default') }}
    </el-button>
  </el-form-item>
</div>
</template>

<script setup>
// 基础设置：语言/运行模式、启动行为、快捷键。
// 由 Preference/Basic.vue 通过 provide('preferenceBasic') 注入表单与辅助函数，
// 组件本身不持有状态，保存逻辑仍由父组件统一处理。
const {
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
  getCommandLabel
} = inject('preferenceBasic')
</script>
