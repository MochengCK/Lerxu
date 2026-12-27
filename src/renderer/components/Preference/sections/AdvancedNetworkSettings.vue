<template>
<!-- 代理设置卡片 -->
<div v-if="activeCategory === 'advanced'" class="preference-card" data-category="advanced">
  <h3 class="card-title">{{ t('preferences.proxy') }}</h3>  <el-form-item size="small">
    <!-- 代理模式：左标题 + 副标题 / 右滑块按钮 -->
    <el-col class="form-item-sub form-item-sub--inline" :span="24">
      <div class="pref-row-text">
        <span class="pref-row-label">{{ t('preferences.proxy-mode') }}</span>
        <div class="pref-row-desc">{{ t('preferences.proxy-mode-desc') }}</div>
      </div>
      <mo-segmented-slider
        :model-value="form.proxy.mode"
        :options="proxyModeOptions"
        size="mini"
        @change="onProxyModeChangeAndSave"
      />
    </el-col>
    <!-- 当前生效的代理端口：左侧标题用输入框前缀呈现，自定义代理模式下不显示 -->
    <el-col
      v-if="form.proxy.mode !== 'custom'"
      class="form-item-sub"
      :span="24"
    >
      <el-input
        :model-value="activeProxyPort"
        :placeholder="t('preferences.proxy-port-desc')"
        readonly
      >
        <template #prepend>
          {{ t('preferences.proxy-port') }}
        </template>
      </el-input>
    </el-col>
  </el-form-item>
  <el-form-item size="small" v-if="form.proxy.mode === 'custom'">
    <el-col
      class="form-item-sub"
      :xs="24"
      :sm="20"
      :md="16"
      :lg="16"
    >
      <el-input
        placeholder="[http://][USER:PASSWORD@]HOST[:PORT]"
        @change="(val) => { onProxyServerChange(val); autoSaveForm(); }"
        v-model="form.proxy.server">
      </el-input>
    </el-col>
    <el-col
      class="form-item-sub"
      :xs="24"
      :sm="24"
      :md="20"
      :lg="20"
    >
      <el-input
        type="textarea"
        :rows="2"
        auto-complete="off"
        @change="handleProxyBypassChange"
        :placeholder="`${t('preferences.proxy-bypass-input-tips')}`"
        v-model="form.proxy.bypass">
      </el-input>
    </el-col>
    <el-col
      class="form-item-sub"
      :xs="24"
      :sm="24"
      :md="20"
      :lg="20"
    >
      <el-select
        class="proxy-scope"
        v-model="form.proxy.scope"
        multiple
      >
        <el-option
          v-for="item in proxyScopeOptions"
          :key="item"
          :label="t(`preferences.proxy-scope-${item}`)"
          :value="item"
        />
      </el-select>
      <div class="el-form-item__info" style="margin-top: 8px;">
        {{ t('preferences.proxy-tips') }}
      </div>
    </el-col>
  </el-form-item>
</div>

<!-- GitHub 镜像设置卡片 -->
<div v-if="activeCategory === 'advanced'" class="preference-card" data-category="advanced">
  <h3 class="card-title">{{ t('preferences.github-mirror') }}</h3>
  <el-form-item size="small">
    <el-col class="form-item-sub" :span="24">
      <div class="github-mirror-row" style="display: flex; align-items: center; margin-bottom: 8px;">
        <div style="flex: 1;">
          <!-- 与 Tracker 多选一致：collapse-tags 保证单行，可见数量按实际宽度动态计算
               （updateGithubMirrorCollapse），右侧空间用满后才折叠为 "+N" -->
          <el-select
            :ref="setGithubMirrorSelectEl"
            v-model="form.githubMirrorUrls"
            multiple
            filterable
            collapse-tags
            :max-collapse-tags="githubMirrorMaxCollapse"
            :placeholder="t('preferences.github-mirror-select-placeholder')"
            @change="onGithubMirrorChange"
            style="width: 100%;"
          >
            <el-option-group :label="t('preferences.github-mirror-builtin')">
              <el-option
                v-for="mirror in builtinGithubMirrors"
                :key="mirror.value"
                :label="mirror.label"
                :value="mirror.value"
              >
                <span style="float: left">{{ mirror.label }}</span>
                <span style="float: right; font-size: 13px; margin-right: 8px;">
                  <span v-if="mirror.checking" style="color: #909399;">
                    <el-icon class="is-loading"><Loading /></el-icon> {{ t('preferences.checking') }}
                  </span>
                  <span v-else-if="mirror.latency !== null" :style="{ color: getLatencyColor(mirror.latency), fontWeight: '500' }">
                    {{ formatLatency(mirror) }}
                  </span>
                </span>
              </el-option>
            </el-option-group>
          </el-select>
        </div>
        <div class="github-mirror-actions" style="display:flex; align-items:center;">
          <mo-hover-tip
            effect="dark"
            :content="t('preferences.check-github-mirror-latency')"
            placement="bottom"
          >
            <el-button
              @click="checkSelectedGithubMirrors"
              class="sync-tracker-btn"
              :disabled="githubMirrorCheckingAll"
            >
              <mo-icon
                name="refresh"
                width="12"
                height="12"
                :spin="githubMirrorCheckingAll"
              />
            </el-button>
          </mo-hover-tip>
          <div class="github-mirror-popup-wrapper">
            <mo-hover-tip
              effect="dark"
              :content="t('preferences.add-mirror')"
              placement="bottom"
              :disabled="githubMirrorConfigVisible"
            >
              <el-button
                @click="openGithubMirrorConfigDialog"
                class="sync-tracker-btn"
              >
                <mo-icon name="link" width="12" height="12" />
              </el-button>
            </mo-hover-tip>
            <transition name="popup-scale">
              <div
                class="github-mirror-popup"
                v-if="githubMirrorConfigVisible"
                @click.stop
              >
                <div class="github-mirror-popup__header">
                  <span>{{ t('preferences.add-mirror') }}</span>
                </div>
                <div class="github-mirror-popup__body">
                  <el-input
                    v-model="githubMirrorInput"
                    :placeholder="t('preferences.github-mirror-input-placeholder')"
                    clearable
                    size="small"
                    @keydown.enter="addGithubMirrorFromInput"
                  >
                  </el-input>
                </div>
                <div class="github-mirror-popup__footer">
                  <el-button size="small" type="primary" @click="addGithubMirrorFromInput">{{ t('app.submit') }}</el-button>
                </div>
              </div>
            </transition>
          </div>
        </div>
      </div>
      <div class="el-form-item__info" style="margin-top: 8px;">
        {{ t('preferences.github-mirror-tips') }}
      </div>
    </el-col>
  </el-form-item>
</div>
</template>

<script setup>
// 代理与 GitHub 镜像：代理模式/地址/绕过/作用域，镜像多选、测速与自定义来源。
const {
  t,
  activeCategory,
  form,
  autoSaveForm,
  proxyModeOptions,
  onProxyModeChangeAndSave,
  activeProxyPort,
  onProxyServerChange,
  handleProxyBypassChange,
  proxyScopeOptions,
  setGithubMirrorSelectEl,
  builtinGithubMirrors,
  getLatencyColor,
  formatLatency,
  githubMirrorCheckingAll,
  checkSelectedGithubMirrors,
  githubMirrorConfigVisible,
  openGithubMirrorConfigDialog,
  githubMirrorInput,
  addGithubMirrorFromInput,
  githubMirrorMaxCollapse,
  onGithubMirrorChange
} = inject('preferenceAdvanced')
</script>
