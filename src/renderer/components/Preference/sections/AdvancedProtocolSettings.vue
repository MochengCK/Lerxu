<template>
<!-- 下载协议设置卡片 -->
<div v-if="activeCategory === 'advanced'" class="preference-card" data-category="advanced">
  <h3 class="card-title">{{ t('preferences.download-protocol') }}</h3>
  <el-form-item size="small">
    <el-col class="form-item-sub" :span="24">
      <div class="toggle-row toggle-row--with-desc">
        <div class="toggle-row__text">
          <span class="toggle-label">{{ t('preferences.protocols-magnet') }}</span>
          <div class="toggle-desc">{{ t('preferences.protocols-magnet-desc') }}</div>
        </div>
        <el-switch
          v-model="form.protocols.magnet"
          @change="(val) => onProtocolsChange('magnet', val)"
        />
      </div>
    </el-col>
    <el-col class="form-item-sub" :span="24">
      <div class="toggle-row toggle-row--with-desc">
        <div class="toggle-row__text">
          <span class="toggle-label">{{ t('preferences.protocols-thunder') }}</span>
          <div class="toggle-desc">{{ t('preferences.protocols-thunder-desc') }}</div>
        </div>
        <el-switch
          v-model="form.protocols.thunder"
          @change="(val) => onProtocolsChange('thunder', val)"
        />
      </div>
    </el-col>
  </el-form-item>
</div>
</template>

<script setup>
// 下载协议：磁力 / 迅雷协议接管开关。
const {
  t,
  activeCategory,
  form,
  onProtocolsChange
} = inject('preferenceAdvanced')
</script>
