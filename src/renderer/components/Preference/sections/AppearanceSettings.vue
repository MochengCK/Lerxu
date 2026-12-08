<template>
<!-- 主题与界面：主题为「左标题 + 副标题 / 右选择框」，其余为开关行 -->
<div
  v-if="activeCategory === 'appearance'"
  class="preference-card"
  data-category="appearance"
>
  <h3 class="card-title">
    {{ t('preferences.theme-and-ui') }}
  </h3>
  <el-form-item size="small">
    <el-col
      class="form-item-sub form-item-sub--inline"
      :span="24"
    >
      <div class="pref-row-text">
        <span class="pref-row-label">{{ t('preferences.theme') }}</span>
        <div class="pref-row-desc">{{ t('preferences.theme-desc') }}</div>
      </div>
      <mo-extend-select
        v-model="form.theme"
        :options="themeOptions"
        @change="handleThemeChange"
      />
    </el-col>
    <el-col
      v-if="showHideAppMenuOption"
      class="form-item-sub"
      :span="24"
    >
      <div class="toggle-row toggle-row--with-desc">
        <div class="toggle-row__text">
          <span class="toggle-label">{{ t('preferences.hide-app-menu') }}</span>
          <div class="toggle-desc">
            {{ t('preferences.hide-app-menu-desc') }}
          </div>
        </div>
        <el-switch
          v-model="form.hideAppMenu"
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
          <span class="toggle-label">{{ t('preferences.auto-hide-window') }}</span>
          <div class="toggle-desc">
            {{ t('preferences.auto-hide-window-desc') }}
          </div>
        </div>
        <el-switch
          v-model="form.autoHideWindow"
          @change="autoSaveForm"
        />
      </div>
    </el-col>
    <el-col
      v-if="isMac"
      class="form-item-sub"
      :span="24"
    >
      <div class="toggle-row toggle-row--with-desc">
        <div class="toggle-row__text">
          <span class="toggle-label">{{ t('preferences.tray-speedometer') }}</span>
          <div class="toggle-desc">
            {{ t('preferences.tray-speedometer-desc') }}
          </div>
        </div>
        <el-switch
          v-model="form.traySpeedometer"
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
          <span class="toggle-label">{{ t('preferences.show-progress-bar') }}</span>
          <div class="toggle-desc">
            {{ t('preferences.show-progress-bar-desc') }}
          </div>
        </div>
        <el-switch
          v-model="form.showProgressBar"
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
          <span class="toggle-label">{{ t('preferences.task-detail-default-transparent') }}</span>
          <div class="toggle-desc">
            {{ t('preferences.task-detail-default-transparent-desc') }}
          </div>
        </div>
        <el-switch
          v-model="form.taskDetailDefaultTransparent"
          @change="autoSaveForm"
        />
      </div>
    </el-col>
    <el-col
      v-if="form.taskDetailDefaultTransparent"
      class="form-item-sub-sub"
      :span="24"
    >
      <el-form-item
        class="background-slider-item"
        :label="t('preferences.task-detail-frosted-strength')"
      >
        <el-slider
          v-model="form.taskDetailFrostedBlur"
          :min="0"
          :max="10"
          :step="1"
          @change="autoSaveForm"
        />
      </el-form-item>
    </el-col>
    <el-col
      class="form-item-sub"
      :span="24"
    >
      <div class="toggle-row toggle-row--with-desc">
        <div class="toggle-row__text">
          <span class="toggle-label">{{ t('preferences.show-task-type-badge') }}</span>
          <div class="toggle-desc">
            {{ t('preferences.show-task-type-badge-tips') }}
          </div>
        </div>
        <el-switch
          v-model="form.showTaskTypeBadge"
          @change="autoSaveForm"
        />
      </div>
    </el-col>
    <el-col
      v-if="isMac"
      class="form-item-sub"
      :span="24"
    >
      <div class="toggle-row toggle-row--with-desc">
        <div class="toggle-row__text">
          <span class="toggle-label">{{ t('preferences.mac-native-transparent') }}</span>
          <div class="toggle-desc">
            {{ t('preferences.mac-native-transparent-tips') }}
          </div>
        </div>
        <el-switch
          v-model="form.macNativeTransparent"
          @change="autoSaveForm"
        />
      </div>
    </el-col>
  </el-form-item>
</div>

<!-- 背景设置卡片：第一行是「纯色 / 图片」切换控件而非文字标题，
     因此保留在卡片内部，纯色模式下整张卡片就是这一行工具条 -->
<div
  v-if="activeCategory === 'appearance'"
  class="preference-card preference-card--toolbar"
  data-category="appearance"
>
  <div class="card-title background-type-nav">
    <div class="background-type-nav__left">
      <mo-segmented-slider
        ref="backgroundTypeSegmented"
        :value="form.backgroundType"
        :options="backgroundTypeOptions"
        size="mini"
        @change="onBackgroundTypeChange"
      />
    </div>
    <div class="background-type-nav__right">
      <el-button
        class="pref-row-action"
        @click.stop="selectBackgroundImage"
      >
        {{ t('preferences.background-image-select') }}
      </el-button>
    </div>
  </div>
  <el-form-item size="small">
    <el-col
      v-if="form.backgroundType === 'image'"
      class="form-item-sub"
      :span="24"
    >
      <el-form-item
        class="background-slider-item"
        :label="t('preferences.background-image-opacity')"
      >
        <el-slider
          v-model="backgroundImageOpacityPercent"
          :min="30"
          :max="100"
          :step="1"
          @change="autoSaveForm"
        />
      </el-form-item>
    </el-col>
    <el-col
      v-if="form.backgroundType === 'image'"
      class="form-item-sub"
      :span="24"
    >
      <el-form-item
        class="background-slider-item"
        :label="t('preferences.background-image-frosted-strength')"
      >
        <el-slider
          v-model="form.backgroundImageFrostedBlur"
          :min="0"
          :max="10"
          :step="1"
          @change="autoSaveForm"
        />
      </el-form-item>
    </el-col>
    <el-col
      v-if="form.backgroundType === 'image'"
      class="form-item-sub"
      :span="24"
    >
      <el-form-item
        class="background-slider-item"
        :label="t('preferences.background-ui-opacity')"
      >
        <el-slider
          v-model="backgroundUiOpacityPercent"
          :min="40"
          :max="100"
          :step="1"
          @change="autoSaveForm"
        />
      </el-form-item>
    </el-col>
    <el-col
      v-if="form.backgroundType === 'image'"
      class="form-item-sub"
      :span="24"
    >
      <el-form-item
        class="background-slider-item"
        :label="t('preferences.background-ui-opacity-scope')"
      >
        <el-select
          ref="backgroundUiOpacityScopeSelect"
          v-model="form.backgroundUiOpacityScope"
          filterable
          multiple
          :collapse-tags="collapseTagsBackgroundUiOpacityScope"
          style="width: 100%;"
          @change="autoSaveForm"
        >
          <el-option
            v-for="item in backgroundUiOpacityScopeOptions"
            :key="item.value"
            :label="item.label"
            :value="item.value"
          />
        </el-select>
      </el-form-item>
    </el-col>
    <el-col
      v-if="form.backgroundType === 'image'"
      class="form-item-sub"
      :span="24"
    >
      <el-form-item
        class="background-slider-item"
        :label="t('preferences.background-ui-frosted-strength')"
      >
        <el-slider
          v-model="form.backgroundUiFrostedBlur"
          :min="0"
          :max="10"
          :step="1"
          @change="autoSaveForm"
        />
      </el-form-item>
    </el-col>
    <el-col
      v-if="form.backgroundType === 'image'"
      class="form-item-sub"
      :span="24"
    >
      <el-form-item
        class="background-slider-item"
        :label="t('preferences.background-ui-frosted-scope')"
      >
        <el-select
          ref="backgroundUiFrostedBlurScopeSelect"
          v-model="form.backgroundUiFrostedBlurScope"
          filterable
          multiple
          :collapse-tags="collapseTagsBackgroundUiFrostedBlurScope"
          style="width: 100%;"
          @change="autoSaveForm"
        >
          <el-option
            v-for="item in backgroundUiFrostedBlurScopeOptions"
            :key="item.value"
            :label="item.label"
            :value="item.value"
          />
        </el-select>
      </el-form-item>
    </el-col>
  </el-form-item>
</div>
</template>

<script setup>
// 外观设置：主题与界面开关、背景（纯色/图片）与磨砂强度。
// 表单、主题选项与背景控件状态由 Preference/Basic.vue 通过
// provide('preferenceBasic') 注入，保存逻辑仍由父组件统一处理。
const {
  t,
  form,
  activeCategory,
  isMac,
  autoSaveForm,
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
  backgroundUiFrostedBlurScopeOptions
} = inject('preferenceBasic')
</script>

<style lang="scss" scoped>
.background-type-nav {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.background-type-nav :deep(.el-radio-group) {
  display: inline-flex;
}

.background-type-nav__left {
  display: flex;
  align-items: center;
  min-width: 0;
}

.background-type-nav__right {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  flex: 0 0 auto;
}

:deep(.background-slider-item .el-form-item__label) {
  float: none;
  display: block;
  text-align: left;
  line-height: 1.2;
  padding: 0 0 8px;
}

:deep(.background-slider-item .el-form-item__content) {
  margin-left: 0 !important;
}

:deep(.background-slider-item.el-form-item) {
  margin-bottom: 0px;
}
</style>
