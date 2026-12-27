<template>
<!-- RPC设置卡片 -->
<div v-if="activeCategory === 'advanced'" class="preference-card" data-category="advanced">
  <h3 class="card-title">{{ t('preferences.rpc') }}</h3>
  <el-form-item size="small">
    <el-row>
      <el-col class="form-item-sub form-item-sub--inline form-item-sub--inline-narrow" :span="24">
        <div class="pref-row-text">
          <span class="pref-row-label">{{ t('preferences.rpc-listen-port') }}</span>
          <div class="pref-row-desc">{{ t('preferences.rpc-listen-port-desc') }}</div>
        </div>
        <el-input
          :placeholder="`${rpcDefaultPort}`"
          :maxlength="8"
          v-model="form.rpcListenPort"
          @change="onRpcListenPortChange"
        >
          <template #append>
            <mo-hover-tip
              effect="dark"
              :content="t('preferences.random-generate')"
              placement="bottom"
              :open-delay="300"
            >
              <i class="rpc-dice-btn" @click.prevent="onRpcPortDiceClick">
                <mo-icon name="dice" width="12" height="12" />
              </i>
            </mo-hover-tip>
          </template>
        </el-input>
      </el-col>
    </el-row>
    <el-row>
      <el-col class="form-item-sub form-item-sub--inline" :span="24">
        <div class="pref-row-text">
          <span class="pref-row-label">{{ t('preferences.rpc-secret') }}</span>
          <div class="pref-row-desc">{{ t('preferences.rpc-secret-desc') }}</div>
        </div>
        <el-input
          :show-password="hideRpcSecret"
          placeholder="RPC Secret"
          :maxlength="64"
          v-model="form.rpcSecret"
        >
          <template #append>
            <mo-hover-tip
              effect="dark"
              :content="t('preferences.random-generate')"
              placement="bottom"
              :open-delay="300"
            >
              <i class="rpc-dice-btn" @click.prevent="onRpcSecretDiceClick">
                <mo-icon name="dice" width="12" height="12" />
              </i>
            </mo-hover-tip>
          </template>
        </el-input>
      </el-col>
    </el-row>
  </el-form-item>
</div>

<!-- MCP 服务卡片：把引擎能力暴露给本机 AI Agent -->
<div v-if="activeCategory === 'advanced'" class="preference-card" data-category="advanced">
  <h3 class="card-title">{{ t('preferences.mcp') }}</h3>
  <el-form-item size="small">
    <el-row>
      <el-col class="form-item-sub form-item-sub--inline form-item-sub--inline-narrow" :span="24">
        <div class="pref-row-text">
          <span class="pref-row-label">{{ t('preferences.mcp-enabled') }}</span>
          <div class="pref-row-desc">{{ t('preferences.mcp-enabled-desc') }}</div>
        </div>
        <el-switch v-model="form.mcpEnabled" />
      </el-col>
    </el-row>
    <el-row>
      <el-col class="form-item-sub form-item-sub--inline form-item-sub--inline-narrow" :span="24">
        <div class="pref-row-text">
          <span class="pref-row-label">{{ t('preferences.mcp-listen-port') }}</span>
          <div class="pref-row-desc">{{ t('preferences.mcp-listen-port-desc') }}</div>
        </div>
        <el-input
          :placeholder="`${mcpDefaultPort}`"
          :maxlength="5"
          :disabled="!form.mcpEnabled"
          v-model="form.mcpListenPort"
        />
      </el-col>
    </el-row>
    <!-- 客户端配置：标题与复制按钮都在代码框顶部（框内一行），
         代码内容直接摊在下面，长路径折行显示。 -->
    <el-row>
      <el-col class="form-item-sub" :span="24">
        <div class="mcp-config">
          <div class="mcp-config-box">
            <div class="mcp-config-head">
              <span class="mcp-config-title">{{ t('preferences.mcp-client-config') }}</span>
              <button
                type="button"
                class="mcp-copy-btn"
                :disabled="!engineSupportsMcp"
                @click="copyMcpConfig"
              >
                <mo-icon name="copy" width="12" height="12" />
                <span>{{ t('preferences.mcp-copy-config') }}</span>
              </button>
            </div>
            <!-- 每行由若干分片拼成，分片之间插入 <wbr>：只在目录分隔符处折行；
                 分片与 <wbr> 都不产生额外字符，框里看到的仍是完整 JSON。 -->
            <pre class="mcp-config-code"><span v-for="(line, i) in mcpConfigLines" :key="i"><span v-for="(seg, j) in line.segments" :key="j"><wbr v-if="j > 0" />{{ seg }}</span>{{ line.newline }}</span></pre>
          </div>
          <div class="el-form-item__info">{{ mcpHintText }}</div>
        </div>
      </el-col>
    </el-row>
  </el-form-item>
</div>

<!-- 用户代理设置卡片 -->
<div v-if="activeCategory === 'advanced'" class="preference-card" data-category="advanced">
  <h3 class="card-title">{{ t('preferences.user-agent') }}</h3>
  <el-form-item size="small">
    <el-col class="form-item-sub" :span="24">
      {{ t('preferences.mock-user-agent') }}
      <el-input
        type="textarea"
        :rows="2"
        auto-complete="off"
        placeholder="User-Agent"
        v-model="form.userAgent">
      </el-input>
      <mo-segmented-slider
        ref="uaSegmented"
        class="ua-segmented"
        :model-value="activeUAValue"
        :options="uaOptions"
        size="mini"
        @change="changeUA"
      />
    </el-col>
  </el-form-item>
</div>
</template>

<script setup>
// RPC / MCP / 用户代理：监听端口与密钥、MCP 客户端配置、UA 快速选择。
const {
  t,
  activeCategory,
  form,
  rpcDefaultPort,
  onRpcListenPortChange,
  onRpcPortDiceClick,
  hideRpcSecret,
  onRpcSecretDiceClick,
  mcpDefaultPort,
  engineSupportsMcp,
  copyMcpConfig,
  mcpConfigLines,
  mcpHintText,
  activeUAValue,
  uaOptions,
  changeUA
} = inject('preferenceAdvanced')
</script>
