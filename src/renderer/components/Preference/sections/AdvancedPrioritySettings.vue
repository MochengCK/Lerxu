<template>
<!-- 任务优先性设置卡片 -->
<div v-if="activeCategory === 'advanced'" class="preference-card" data-category="advanced">
  <h3 class="card-title">{{ t('preferences.task-priority') }}</h3>
  <el-form-item size="small">
    <el-col class="form-item-sub" :span="24">
      <div class="toggle-row toggle-row--with-desc">
        <div class="toggle-row__text">
          <span class="toggle-label">{{ t('preferences.enable-task-priority') }}</span>
          <div class="toggle-desc">{{ t('preferences.task-priority-tips') }}</div>
        </div>
        <el-switch v-model="form.taskPriorityEnabled" @change="autoSaveForm" />
      </div>
    </el-col>
  </el-form-item>
</div>
</template>

<script setup>
// 任务优先性引擎：开关由下载引擎执行优先度调度与连接分配。
const { t, activeCategory, form, autoSaveForm } = inject('preferenceAdvanced')
</script>
