<template>
<!-- SFTP：认证与信任库。密码不在这里配置 —— 逐任务填写，避免明文落盘 -->
<div v-if="activeCategory === 'advanced'" class="preference-card" data-category="advanced">
  <h3 class="card-title">{{ t('preferences.sftp') }}</h3>
  <el-form-item size="small">
    <el-col class="form-item-sub" :span="24">
      <div class="pref-row-text">
        <span class="pref-row-label">{{ t('preferences.sftp-private-key') }}</span>
        <div class="pref-row-desc">{{ t('preferences.sftp-private-key-desc') }}</div>
      </div>
      <el-input
        v-model="form.sftpPrivateKey"
        :placeholder="t('preferences.sftp-private-key-placeholder')"
      >
        <template #append>
          <mo-hover-tip
            effect="dark"
            :content="t('preferences.sftp-pick-key')"
            placement="bottom"
            :open-delay="300"
          >
            <i class="sftp-key-btn" @click.prevent="pickSftpPrivateKey">
              <mo-icon name="folder" width="12" height="12" />
            </i>
          </mo-hover-tip>
        </template>
      </el-input>
    </el-col>
    <el-col class="form-item-sub" :span="24">
      <div class="pref-row-text">
        <span class="pref-row-label">{{ t('preferences.sftp-private-key-passphrase') }}</span>
        <div class="pref-row-desc">{{ t('preferences.sftp-private-key-passphrase-desc') }}</div>
      </div>
      <el-input
        v-model="form.sftpPrivateKeyPassphrase"
        type="password"
        show-password
        autocomplete="new-password"
        :placeholder="t('preferences.sftp-private-key-passphrase-placeholder')"
      />
    </el-col>
    <el-col class="form-item-sub" :span="24">
      <div class="pref-row-text">
        <span class="pref-row-label">{{ t('preferences.sftp-known-hosts') }}</span>
        <div class="pref-row-desc">{{ t('preferences.sftp-known-hosts-desc') }}</div>
      </div>
      <el-input
        v-model="form.sftpKnownHosts"
        :placeholder="t('preferences.sftp-known-hosts-placeholder')"
      />
    </el-col>
    <el-col class="form-item-sub form-item-sub--inline" :span="24">
      <div class="pref-row-text">
        <span class="pref-row-label">{{ t('preferences.sftp-strict-host-key') }}</span>
        <div class="pref-row-desc">{{ t('preferences.sftp-strict-host-key-desc') }}</div>
      </div>
      <el-switch v-model="form.sftpStrictHostKey" />
    </el-col>
    <el-col class="form-item-sub form-item-sub--inline" :span="24">
      <div class="pref-row-text">
        <span class="pref-row-label">{{ t('preferences.sftp-connections') }}</span>
        <div class="pref-row-desc">{{ t('preferences.sftp-connections-desc') }}</div>
      </div>
      <el-input-number
        class="sftp-num-input"
        v-model="form.sftpConnections"
        :min="0"
        :max="8"
        :step="1"
        controls-position="right"
      />
    </el-col>
    <el-col class="form-item-sub form-item-sub--inline" :span="24">
      <div class="pref-row-text">
        <span class="pref-row-label">{{ t('preferences.sftp-timeout') }}</span>
        <div class="pref-row-desc">{{ t('preferences.sftp-timeout-desc') }}</div>
      </div>
      <el-input-number
        class="sftp-num-input"
        v-model="form.sftpTimeout"
        :min="5"
        :max="300"
        :step="5"
        controls-position="right"
      />
    </el-col>
  </el-form-item>
</div>
</template>

<script setup>
// SFTP：私钥、信任库、严格校验、并发与超时。
const {
  t,
  activeCategory,
  form,
  pickSftpPrivateKey
} = inject('preferenceAdvanced')
</script>
