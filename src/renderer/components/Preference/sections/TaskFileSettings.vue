<template>
<!-- 任务行为卡片 -->
<div
  v-if="activeCategory === 'task'"
  class="preference-card"
  data-category="task"
>
  <h3 class="card-title">
    {{ t('preferences.task-behavior') }}
  </h3>
  <el-form-item size="small">
    <el-col
      class="form-item-sub"
      :span="24"
    >
      <div class="pref-row-text">
        <span class="pref-row-label">{{ t('preferences.max-concurrent-downloads') }}</span>
        <div class="pref-row-desc">{{ t('preferences.max-concurrent-downloads-desc') }}</div>
      </div>
      <el-input-number
        v-model="form.maxConcurrentDownloads"
        controls-position="right"
        :min="1"
        :max="maxConcurrentDownloads"
        :step="1"
        :label="t('preferences.max-concurrent-downloads')"
        @change="autoSaveForm"
      />
    </el-col>
    <el-col
      class="form-item-sub"
      :span="24"
    >
      <div class="pref-row-text">
        <span class="pref-row-label">{{ t('preferences.max-connection-per-server') }}</span>
        <div class="pref-row-desc">{{ t('preferences.max-connection-per-server-desc') }}</div>
      </div>
      <el-input-number
        v-model="form.maxConnectionPerServer"
        controls-position="right"
        :min="0"
        :max="form.engineMaxConnectionPerServer"
        :step="1"
        :label="t('preferences.max-connection-per-server')"
        @change="autoSaveForm"
      />
    </el-col>
    <el-col
      class="form-item-sub"
      :span="24"
    >
      <div class="toggle-row toggle-row--with-desc">
        <div class="toggle-row__text">
          <span class="toggle-label">{{ t('preferences.continue') }}</span>
          <div class="toggle-desc">
            {{ t('preferences.continue-desc') }}
          </div>
        </div>
        <el-switch
          v-model="form.continue"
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
          <span class="toggle-label">{{ t('preferences.no-confirm-before-delete-task') }}</span>
          <div class="toggle-desc">
            {{ t('preferences.no-confirm-before-delete-task-desc') }}
          </div>
        </div>
        <el-switch
          v-model="form.noConfirmBeforeDeleteTask"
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
          <span class="toggle-label">{{ t('preferences.auto-purge-record') }}</span>
          <div class="toggle-desc">
            {{ t('preferences.auto-purge-record-desc') }}
          </div>
        </div>
        <el-switch
          v-model="form.autoPurgeRecord"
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
          <span class="toggle-label">{{ t('preferences.auto-open-task-progress-window') }}</span>
          <div class="toggle-desc">
            {{ t('preferences.auto-open-task-progress-window-desc') }}
          </div>
        </div>
        <el-switch
          v-model="form.autoOpenTaskProgressWindow"
          @change="autoSaveForm"
        />
      </div>
    </el-col>
    <el-col
      v-if="form.autoOpenTaskProgressWindow"
      class="form-item-sub-sub"
      :span="24"
    >
      <el-radio-group
        v-model="form.taskProgressWindowMode"
        @change="autoSaveForm"
      >
        <el-radio value="first">
          {{ t('preferences.task-progress-window-first-only') }}
        </el-radio>
        <el-radio value="all">
          {{ t('preferences.task-progress-window-all') }}
        </el-radio>
      </el-radio-group>
    </el-col>
    <el-col
      class="form-item-sub"
      :span="24"
    >
      <div class="toggle-row toggle-row--with-desc">
        <div class="toggle-row__text">
          <span class="toggle-label">{{ t('preferences.new-task-show-downloading') }}</span>
          <div class="toggle-desc">
            {{ t('preferences.new-task-show-downloading-desc') }}
          </div>
        </div>
        <el-switch
          v-model="form.newTaskShowDownloading"
          @change="autoSaveForm"
        />
      </div>
    </el-col>
    <el-col
      v-if="form.newTaskShowDownloading"
      class="form-item-sub-sub"
      :span="24"
    >
      <mo-hover-tip
        effect="dark"
        :content="t('preferences.new-task-jump-target')"
        placement="top"
        :open-delay="400"
      >
        <el-radio-group
          v-model="form.newTaskJumpTarget"
          @change="autoSaveForm"
        >
          <el-radio value="all">
            {{ t('preferences.new-task-jump-target-all') }}
          </el-radio>
          <el-radio value="downloading">
            {{ t('preferences.new-task-jump-target-downloading') }}
          </el-radio>
        </el-radio-group>
      </mo-hover-tip>
    </el-col>
    <el-col
      class="form-item-sub"
      :span="24"
    >
      <div class="toggle-row toggle-row--with-desc">
        <div class="toggle-row__text">
          <span class="toggle-label">{{ t('preferences.show-task-completed-window') }}</span>
          <div class="toggle-desc">
            {{ t('preferences.show-task-completed-window-desc') }}
          </div>
        </div>
        <el-switch
          v-model="form.showTaskCompletedWindow"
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
          <span class="toggle-label">{{ t('preferences.task-completed-notify') }}</span>
          <div class="toggle-desc">
            {{ t('preferences.task-completed-notify-desc') }}
          </div>
        </div>
        <el-switch
          v-model="form.taskNotification"
          @change="autoSaveForm"
        />
      </div>
    </el-col>
    <el-col
      v-if="form.taskNotification"
      class="form-item-sub-sub"
      :span="24"
    >
      <mo-hover-tip
        effect="dark"
        :content="t('preferences.task-complete-notify-click-action-tips')"
        placement="top"
        :open-delay="400"
      >
        <el-radio-group
          v-model="form.taskCompleteNotifyClickAction"
          @change="autoSaveForm"
        >
          <el-radio value="open-folder">
            {{ t('preferences.task-complete-notify-click-action-open-folder') }}
          </el-radio>
          <el-radio value="show-app">
            {{ t('preferences.task-complete-notify-click-action-show-app') }}
          </el-radio>
          <el-radio value="execute-file">
            {{ t('preferences.task-complete-notify-click-action-execute-file') }}
          </el-radio>
        </el-radio-group>
      </mo-hover-tip>
    </el-col>
  </el-form-item>
</div>

<!-- 文件管理卡片 -->
<div
  v-if="activeCategory === 'file'"
  class="preference-card"
  data-category="file"
>
  <h3 class="card-title">
    {{ t('preferences.file-handling') }}
  </h3>
  <el-form-item size="small">
    <el-col
      class="form-item-sub"
      :span="24"
    >
      <el-input
        v-model="form.downloadingFileSuffix"
        :placeholder="t('preferences.downloading-file-suffix-tips')"
        @change="autoSaveForm"
      >
        <template #prepend>
          {{ t('preferences.downloading-file-suffix') }}
        </template>
      </el-input>
    </el-col>
    <el-col
      class="form-item-sub"
      :span="24"
    >
      <div class="toggle-row toggle-row--with-desc">
        <div class="toggle-row__text">
          <span class="toggle-label">{{ t('preferences.set-file-mtime-on-complete') }}</span>
          <div class="toggle-desc">
            {{ t('preferences.set-file-mtime-on-complete-desc') }}
          </div>
        </div>
        <el-switch
          v-model="form.setFileMtimeOnComplete"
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
          <span class="toggle-label">{{ t('preferences.auto-categorize-files') }}</span>
          <div class="toggle-desc">
            {{ t('preferences.auto-categorize-files-tips') }}
          </div>
        </div>
        <el-switch
          v-model="form.autoCategorizeFiles"
          @change="autoSaveForm"
        />
      </div>
      <div class="edit-rules-btn">
        <el-button
          class="pref-row-action"
          @click="openFileCategoriesSettings"
        >
          <el-icon><Edit /></el-icon>
          {{ t('preferences.file-categories-edit') }}
        </el-button>
      </div>
    </el-col>
  </el-form-item>
</div>

<!-- 安全卡片 -->
<div
  v-if="activeCategory === 'file'"
  class="preference-card"
  data-category="file"
>
  <h3 class="card-title">
    {{ t('preferences.security') }}
  </h3>
  <div class="card-content">
    <el-form-item size="small">
      <el-col
        class="form-item-sub"
        :span="24"
      >
        <div class="toggle-row toggle-row--with-desc">
          <div class="toggle-row__text">
            <span class="toggle-label">{{ t('preferences.enable-security-scan') }}</span>
            <div class="toggle-desc">
              {{ t('preferences.security-scan-tips') }}
            </div>
          </div>
          <el-switch
            v-model="form.enableSecurityScan"
            @change="autoSaveForm"
          />
        </div>
      </el-col>
      <el-col
        v-if="form.enableSecurityScan"
        class="form-item-sub"
        :span="24"
      >
        <el-form-item :label="t('preferences.security-scan-tool')">
          <mo-extend-select
            v-model="form.securityScanTool"
            :options="[
              { label: t('preferences.security-scan-tool-system'), value: 'system' },
              { label: t('preferences.security-scan-tool-custom'), value: 'custom' }
            ]"
            @change="autoSaveForm"
          />
        </el-form-item>
      </el-col>
      <el-col
        v-if="form.enableSecurityScan && form.securityScanTool === 'custom'"
        class="form-item-sub"
        :span="24"
      >
        <el-form-item :label="t('preferences.custom-security-scan-path')">
          <el-input
            v-model="form.customSecurityScanPath"
            :placeholder="t('preferences.custom-security-scan-path-tips')"
            @change="autoSaveForm"
          >
            <template #append>
              <mo-select-directory
                v-if="isRenderer"
                type="file"
                @selected="handleSecurityScanPathSelected"
              />
            </template>
          </el-input>
        </el-form-item>
      </el-col>
    </el-form-item>
  </div>
</div>

<!-- 剪贴板卡片 -->
<div
  v-if="activeCategory === 'task'"
  class="preference-card"
  data-category="task"
>
  <h3 class="card-title">
    {{ t('preferences.clipboard-settings') }}
  </h3>
  <div class="card-content">
    <el-form-item size="small">
      <el-col
        class="form-item-sub"
        :span="24"
      >
        <div class="toggle-row toggle-row--with-desc">
          <div class="toggle-row__text">
            <span class="toggle-label">{{ t('preferences.clipboard-auto-paste') }}</span>
            <div class="toggle-desc">
              {{ t('preferences.clipboard-auto-paste-desc') }}
            </div>
          </div>
          <el-switch
            v-model="form.clipboardAutoPaste"
            @change="autoSaveForm"
          />
        </div>
      </el-col>
      <el-col
        v-if="form.clipboardAutoPaste"
        class="form-item-sub"
        :span="24"
      >
        <div class="form-item-sub-sub">
          <div class="toggle-row toggle-row--with-desc">
            <div class="toggle-row__text">
              <span class="toggle-label">{{ t('preferences.clipboard-auto-open-add-task') }}</span>
              <div class="toggle-desc">
                {{ t('preferences.clipboard-auto-open-add-task-desc') }}
              </div>
            </div>
            <el-switch
              v-model="form.clipboardAutoOpenAddTask"
              @change="autoSaveForm"
            />
          </div>
        </div>
      </el-col>
    </el-form-item>
  </div>
</div>
</template>

<script setup>
// 任务行为、文件处理、安全扫描与剪贴板设置。
// 表单与相关操作由 Preference/Basic.vue 通过 provide('preferenceBasic') 注入。
const {
  t,
  form,
  activeCategory,
  isRenderer,
  autoSaveForm,
  maxConcurrentDownloads,
  openFileCategoriesSettings,
  handleSecurityScanPathSelected
} = inject('preferenceBasic')
</script>

<style lang="scss" scoped>
 /* 编辑规则按钮：与设置行内的次要操作按钮保持一致的低调样式 */
.edit-rules-btn {
   margin-top: 8px;
}
</style>
