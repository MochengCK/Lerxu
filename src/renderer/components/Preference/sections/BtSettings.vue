<template>
<!-- BT设置卡片 -->
<div
  v-if="activeCategory === 'bt'"
  class="preference-card"
  data-category="bt"
>
  <h3 class="card-title">
    {{ t('preferences.bt-options') }}
  </h3>
  <el-form-item size="small">
    <el-col
      class="form-item-sub"
      :span="24"
    >
      <div class="toggle-row toggle-row--with-desc">
        <div class="toggle-row__text">
          <span class="toggle-label">{{ t('preferences.bt-encryption-mode') }}</span>
          <div class="toggle-desc">
            {{ t('preferences.bt-encryption-mode-desc') }}
          </div>
        </div>
        <mo-segmented-slider
          ref="btEncryptionSegmented"
          :model-value="form.btEncryptionMode"
          :options="btEncryptionOptions"
          size="mini"
          @change="onBtEncryptionModeChange"
        />
      </div>
    </el-col>
    <el-col
      class="form-item-sub"
      :span="24"
    >
      <div class="pref-field-label">
        {{ t('preferences.bt-ip-ban-list') }}
      </div>
      <el-input
        v-model="btIpBanListText"
        type="textarea"
        :rows="3"
        :placeholder="t('preferences.bt-ip-ban-placeholder')"
      />
      <div
        class="el-form-item__info"
        style="margin-top: 8px;"
      >
        {{ t('preferences.bt-ip-ban-tips') }}
      </div>
    </el-col>
  </el-form-item>
</div>

<!-- 做种设置卡片 -->
<div
  v-if="activeCategory === 'bt'"
  class="preference-card"
  data-category="bt"
>
  <h3 class="card-title">
    {{ t('preferences.bt-seeding-settings') }}
  </h3>
  <el-form-item size="small">
    <el-col
      class="form-item-sub"
      :span="24"
    >
      <div class="toggle-row toggle-row--with-desc">
        <div class="toggle-row__text">
          <span class="toggle-label">{{ t('preferences.keep-seeding') }}</span>
          <div class="toggle-desc">
            {{ t('preferences.keep-seeding-desc') }}
          </div>
        </div>
        <el-switch
          v-model="form.keepSeeding"
          @change="onKeepSeedingChange"
        />
      </div>
    </el-col>
    <el-col
      v-if="!form.keepSeeding"
      class="form-item-sub"
      :span="24"
    >
      <div class="pref-row-text">
        <span class="pref-row-label">{{ t('preferences.seed-ratio') }}</span>
        <div class="pref-row-desc">{{ t('preferences.seed-ratio-desc') }}</div>
      </div>
      <el-input-number
        v-model="form.seedRatio"
        controls-position="right"
        :min="1"
        :max="100"
        :step="0.1"
        :label="t('preferences.seed-ratio')"
        @change="autoSaveForm"
      />
    </el-col>
    <el-col
      v-if="!form.keepSeeding"
      class="form-item-sub"
      :span="24"
    >
      <div class="pref-row-text">
        <span class="pref-row-label">{{ t('preferences.seed-time') }}</span>
        <div class="pref-row-desc">{{ t('preferences.seed-time-desc') }}</div>
      </div>
      <el-input-number
        v-model="form.seedTime"
        controls-position="right"
        :min="60"
        :max="525600"
        :step="1"
        :label="t('preferences.seed-time')"
        @change="autoSaveForm"
      />
    </el-col>
    <el-col
      class="form-item-sub"
      :span="24"
    >
      <div class="toggle-row toggle-row--with-desc">
        <div class="toggle-row__text">
          <span class="toggle-label">{{ t('preferences.stop-seeding-action') }}</span>
          <div class="toggle-desc">
            {{ t('preferences.stop-seeding-action-desc') }}
          </div>
        </div>
        <mo-segmented-slider
          :model-value="form.stopSeedingAction"
          :options="[
            { value: 'pause', label: t('preferences.stop-seeding-action-pause') },
            { value: 'complete', label: t('preferences.stop-seeding-action-complete') }
          ]"
          size="mini"
          @change="onStopSeedingActionChange"
        />
      </div>
    </el-col>
  </el-form-item>
</div>

<!-- BT Tracker设置卡片 -->
<div
  v-if="activeCategory === 'bt'"
  class="preference-card"
  data-category="bt"
>
  <h3 class="card-title">
    {{ t('preferences.bt-tracker') }}
  </h3>
  <el-form-item size="small">
    <div class="form-item-sub bt-tracker">
      <el-row :gutter="4">
        <el-col :span="24">
          <div
            class="tracker-row"
            style="display:flex; align-items:stretch;"
          >
            <div class="tracker-left">
              <mo-hover-tip
                effect="dark"
                :content="isAllTrackerSourcesSelected ? t('preferences.deselect-all-tracker-sources') : t('preferences.select-all-tracker-sources')"
                placement="bottom"
              >
                <el-button
                  size="small"
                  class="sync-tracker-btn"
                  @click="toggleAllTrackerSources"
                >
                  <mo-icon
                    :name="isAllTrackerSourcesSelected ? 'deselect-all' : 'select-all'"
                    width="12"
                    height="12"
                  />
                </el-button>
              </mo-hover-tip>
            </div>
            <div
              class="track-source"
              style="flex:1;"
            >
              <!-- collapse-tags 保证只占一行；max-collapse-tags 由实际宽度动态计算
                   （updateTrackerCollapse），一行内尽量多显示、右侧空间用满后才折叠 -->
              <el-select
                :ref="setTrackerSelectEl"
                v-model="form.trackerSource"
                class="select-track-source"
                allow-create
                filterable
                multiple
                collapse-tags
                :max-collapse-tags="trackerMaxCollapse"
                popper-class="tracker-source-popper"
                style="width:100%;"
                @change="onTrackerSourceChange"
              >
                <el-option-group
                  v-for="group in trackerSourceOptions"
                  :key="group.label"
                  :label="group.label"
                >
                  <el-option
                    v-for="item in group.options"
                    :key="item.value"
                    :label="item.label"
                    :value="item.value"
                  >
                    <span style="float: left">{{ item.label }}</span>
                    <span
                      v-if="item.cdn"
                      style="float: right; margin-right: 24px; color: var(--lc-color-primary);"
                    >
                      CDN
                    </span>
                  </el-option>
                </el-option-group>
              </el-select>
            </div>
            <div class="tracker-right sync-tracker">
              <mo-hover-tip
                effect="dark"
                :content="t('preferences.sync-tracker-tips')"
                placement="bottom"
              >
                <el-button
                  size="small"
                  class="sync-tracker-btn"
                  @click="syncTrackerFromSource"
                >
                  <mo-icon
                    v-if="trackerSyncing"
                    name="refresh"
                    width="12"
                    height="12"
                    :spin="true"
                  />
                  <mo-icon
                    v-else
                    name="sync"
                    width="12"
                    height="12"
                  />
                </el-button>
              </mo-hover-tip>
              <div class="tracker-source-popup-wrapper">
                <mo-hover-tip
                  effect="dark"
                  :content="t('preferences.add-source')"
                  placement="bottom"
                  :disabled="trackerSourceConfigVisible"
                >
                  <el-button
                    size="small"
                    class="sync-tracker-btn"
                    @click="openTrackerSourceConfigDialog"
                  >
                    <mo-icon
                      name="link"
                      width="12"
                      height="12"
                    />
                  </el-button>
                </mo-hover-tip>
                <transition name="popup-scale">
                  <div
                    v-if="trackerSourceConfigVisible"
                    class="tracker-source-popup"
                    @click.stop
                  >
                    <div class="tracker-source-popup__header">
                      <span>{{ t('preferences.add-source') }}</span>
                    </div>
                    <div class="tracker-source-popup__body">
                      <el-input
                        v-model="trackerSourceInput"
                        :placeholder="t('preferences.tracker-source-input-placeholder')"
                        clearable
                        size="small"
                        @keydown.enter="addTrackerSourceFromInput"
                      />
                    </div>
                    <div class="tracker-source-popup__footer">
                      <el-button
                        size="small"
                        type="primary"
                        :loading="trackerSourceConfigLoading"
                        :disabled="trackerSourceConfigLoading"
                        @click="addTrackerSourceFromInput"
                      >
                        {{ t('app.submit') }}
                      </el-button>
                    </div>
                  </div>
                </transition>
              </div>
            </div>
          </div>
        </el-col>
      </el-row>
      <el-input
        v-model="form.btTracker"
        type="textarea"
        :autosize="{ minRows: 3, maxRows: 10 }"
        auto-complete="off"
        :placeholder="`${t('preferences.bt-tracker-input-tips')}`"
      />
      <div
        class="el-form-item__info tracker-origins-info"
        style="margin-top: 8px;"
      >
        <template v-if="!(originListForDisplay && originListForDisplay.length)">
          {{ t('preferences.bt-tracker-tips') }}
        </template>
        <template v-else>
          {{ t('preferences.added-origins') }}
          <span
            v-for="o in originListForDisplay"
            :key="o"
            style="margin-right: 12px;"
          >
            <mo-hover-tip
              effect="dark"
              :content="t('preferences.long-press-to-delete')"
              placement="top"
            >
              <a
                href="javascript:;"
                @mousedown="(e) => onOriginMouseDown(o, e)"
                @mouseup="() => onOriginMouseUp(o)"
                @mouseleave="() => onOriginMouseLeave(o)"
                @click.prevent="() => onOriginClick(o)"
              >
                {{ deriveOriginLabel(o) }}
                <mo-icon
                  name="link"
                  width="12"
                  height="12"
                />
              </a>
            </mo-hover-tip>
          </span>
        </template>
      </div>
    </div>
    <div class="form-item-sub">
      <div class="toggle-row toggle-row--with-desc">
        <div class="toggle-row__text">
          <span class="toggle-label">{{ t('preferences.auto-sync-tracker') }}</span>
          <div class="toggle-desc">
            {{ t('preferences.auto-sync-tracker-desc') }}
          </div>
        </div>
        <el-switch v-model="form.autoSyncTracker" />
      </div>
    </div>
    <div
      v-if="form.autoSyncTracker"
      class="form-item-sub"
      style="margin-top: 12px;"
    >
      <div
        class="sync-time-setting"
        style="display: flex; align-items: center;"
      >
        <el-time-picker
          v-model="form.autoSyncTrackerTime"
          placeholder="选择时间"
          format="HH:mm"
          value-format="HH:mm"
          size="small"
          style="width: 100%;"
          @change="autoSaveForm"
        />
      </div>
    </div>
  </el-form-item>
  <!-- 最近更新时间：作为时间选择框下方的说明文字直接展示（不再包
       .form-item-sub 行容器——其 min-height/内边距会把间距撑大）。
       与上方控件保持 9px：由 .preference-card > .el-form-item 的
       padding-bottom 提供，故此处不再叠加 margin-top（对齐自动更新
       卡片「更新条 ↔ 最近检测更新文字」的 9px）；
       与卡片底边的间距由 .tracker-sync-time-note 的 padding-bottom
       提供，避免说明文字贴边渲染。 -->
  <div
    v-if="form.lastSyncTrackerTime > 0"
    class="el-form-item__info tracker-sync-time-note"
    style="margin-top: 0; text-align: center;"
  >
    {{ t('preferences.last-sync-tracker-time') }}: {{ new Date(form.lastSyncTrackerTime).toLocaleString() }}
  </div>
</div>

<!-- BT 反吸血：订阅 IP 区间 + 客户端规则（设置由引擎持有，直接走 RPC） -->
<AntiLeech :active-category="activeCategory" />

<!-- 传输协议卡片 -->
<div
  v-if="activeCategory === 'bt'"
  class="preference-card"
  data-category="bt"
>
  <h3 class="card-title">
    {{ t('preferences.bt-transport-protocol') }}
  </h3>
  <el-form-item size="small">
    <el-col
      class="form-item-sub"
      :span="24"
    >
      <div class="toggle-row toggle-row--with-desc">
        <div class="toggle-row__text">
          <span class="toggle-label">{{ t('preferences.bt-connect-protocol') }}</span>
          <div class="toggle-desc">
            {{ t('preferences.bt-connect-protocol-desc') }}
          </div>
        </div>
        <mo-segmented-slider
          :model-value="form.btConnectProtocol"
          :options="btConnectProtocolOptions"
          size="mini"
          @change="onBtConnectProtocolChange"
        />
      </div>
    </el-col>
    <el-col
      class="form-item-sub"
      :span="24"
    >
      <div class="toggle-row toggle-row--with-desc">
        <div class="toggle-row__text">
          <span class="toggle-label">{{ t('preferences.enable-lpd') }}</span>
          <div class="toggle-desc">
            {{ t('preferences.enable-lpd-desc') }}
          </div>
        </div>
        <el-switch
          v-model="form.btEnableLpd"
          @change="(val) => onNatToggleChange('btEnableLpd', val)"
        />
      </div>
    </el-col>
  </el-form-item>
</div>

<!-- 网络发现卡片 -->
<div
  v-if="activeCategory === 'bt'"
  class="preference-card"
  data-category="bt"
>
  <h3 class="card-title">
    {{ t('preferences.bt-network-discovery') }}
  </h3>
  <el-form-item size="small">
    <el-col
      class="form-item-sub"
      :span="24"
    >
      <div class="toggle-row toggle-row--with-desc">
        <div class="toggle-row__text">
          <span class="toggle-label">{{ t('preferences.enable-dht') }}</span>
          <div class="toggle-desc">
            {{ t('preferences.enable-dht-desc') }}
          </div>
        </div>
        <el-switch
          v-model="form.enableDht"
          @change="(val) => onNatToggleChange('enableDht', val)"
        />
      </div>
    </el-col>
    <el-col
      class="form-item-sub"
      :span="24"
    >
      <div class="toggle-row toggle-row--with-desc">
        <div class="toggle-row__text">
          <span class="toggle-label">{{ t('preferences.enable-dht6') }}</span>
          <div class="toggle-desc">
            {{ t('preferences.enable-dht6-desc') }}
          </div>
        </div>
        <el-switch
          :model-value="hasGlobalIpv6Available ? form.enableDht6 : false"
          :disabled="!hasGlobalIpv6Available"
          @change="(val) => onNatToggleChange('enableDht6', val)"
        />
      </div>
    </el-col>
    <el-col
      class="form-item-sub"
      :span="24"
    >
      <div class="toggle-row toggle-row--with-desc">
        <div class="toggle-row__text">
          <span class="toggle-label">{{ t('preferences.enable-peer-exchange') }}</span>
          <div class="toggle-desc">
            {{ t('preferences.enable-peer-exchange-desc') }}
          </div>
        </div>
        <el-switch
          v-model="form.enablePeerExchange"
          @change="(val) => onNatToggleChange('enablePeerExchange', val)"
        />
      </div>
    </el-col>
    <el-col
      class="form-item-sub"
      :span="24"
    >
      <div class="toggle-row toggle-row--with-desc">
        <div class="toggle-row__text">
          <span class="toggle-label">{{ t('preferences.enable-upnp') }}</span>
          <div class="toggle-desc">
            {{ t('preferences.enable-upnp-desc') }}
          </div>
        </div>
        <el-switch
          v-model="form.enableUpnp"
          @change="(val) => onNatToggleChange('enableUpnp', val)"
        />
      </div>
    </el-col>
  </el-form-item>
</div>

<!-- 监听端口卡片 -->
<div
  v-if="activeCategory === 'bt'"
  class="preference-card"
  data-category="bt"
>
  <h3 class="card-title">
    {{ t('preferences.bt-port-settings') }}
  </h3>
  <el-form-item size="small">
    <el-col
      class="form-item-sub form-item-sub--inline form-item-sub--inline-narrow"
      :span="24"
    >
      <div class="pref-row-text">
        <span class="pref-row-label">{{ t('preferences.bt-port') }}</span>
        <div class="pref-row-desc">{{ t('preferences.bt-port-desc') }}</div>
      </div>
      <el-input
        v-model="form.listenPort"
        placeholder="BT Port"
        :maxlength="8"
      >
        <template #append>
          <mo-hover-tip
            effect="dark"
            :content="t('preferences.random-generate')"
            placement="bottom"
            :open-delay="300"
          >
            <i
              class="rpc-dice-btn"
              @click.prevent="onBtPortDiceClick"
            >
              <mo-icon
                name="dice"
                width="12"
                height="12"
              />
            </i>
          </mo-hover-tip>
        </template>
      </el-input>
    </el-col>
    <el-col
      class="form-item-sub form-item-sub--inline form-item-sub--inline-narrow"
      :span="24"
    >
      <div class="pref-row-text">
        <span class="pref-row-label">{{ t('preferences.dht-port') }}</span>
        <div class="pref-row-desc">{{ t('preferences.dht-port-desc') }}</div>
      </div>
      <el-input
        v-model="form.dhtListenPort"
        placeholder="DHT Port"
        :maxlength="8"
      >
        <template #append>
          <mo-hover-tip
            effect="dark"
            :content="t('preferences.random-generate')"
            placement="bottom"
            :open-delay="300"
          >
            <i
              class="rpc-dice-btn"
              @click.prevent="onDhtPortDiceClick"
            >
              <mo-icon
                name="dice"
                width="12"
                height="12"
              />
            </i>
          </mo-hover-tip>
        </template>
      </el-input>
    </el-col>
  </el-form-item>
</div>

<!-- 连接与缓存卡片 -->
<div
  v-if="activeCategory === 'bt'"
  class="preference-card"
  data-category="bt"
>
  <h3 class="card-title">
    {{ t('preferences.bt-connections') }}
  </h3>
  <el-form-item size="small">
    <el-col
      class="form-item-sub form-item-sub--inline form-item-sub--inline-narrow"
      :span="24"
    >
      <div class="pref-row-text">
        <span class="pref-row-label">{{ t('preferences.bt-max-peers') }}</span>
        <div class="pref-row-desc">{{ t('preferences.bt-max-peers-desc') }}</div>
      </div>
      <el-input
        v-model="form.btMaxPeers"
        :maxlength="5"
        @change="autoSaveForm"
      />
    </el-col>
    <el-col
      class="form-item-sub"
      :span="24"
    >
      <div class="toggle-row toggle-row--with-desc">
        <div class="toggle-row__text">
          <span class="toggle-label">{{ t('preferences.bt-save-metadata') }}</span>
          <div class="toggle-desc">
            {{ t('preferences.bt-save-metadata-desc') }}
          </div>
        </div>
        <el-switch
          v-model="form.btSaveMetadata"
          @change="(val) => onNatToggleChange('btSaveMetadata', val)"
        />
      </div>
    </el-col>
    <el-col
      class="form-item-sub"
      :span="24"
    >
      <div class="pref-row-text">
        <span class="pref-row-label">{{ t('preferences.disk-cache') }}</span>
        <div class="pref-row-desc">{{ t('preferences.disk-cache-desc') }}</div>
      </div>
      <el-input
        v-model="form.diskCache"
        placeholder="128M"
        :maxlength="16"
        @change="autoSaveForm"
      />
    </el-col>
  </el-form-item>
</div>
</template>

<script setup>
// BT 设置：加密/封禁、做种、Tracker、反吸血、传输协议、网络发现、端口与连接缓存。
// 表单与 Tracker 相关操作由 Preference/Basic.vue 通过
// provide('preferenceBasic') 注入，保存逻辑仍由父组件统一处理。
import AntiLeech from '../AntiLeech.vue'

const {
  t,
  form,
  activeCategory,
  autoSaveForm,
  btEncryptionOptions,
  onBtEncryptionModeChange,
  btIpBanListText,
  onKeepSeedingChange,
  onStopSeedingActionChange,
  isAllTrackerSourcesSelected,
  toggleAllTrackerSources,
  trackerMaxCollapse,
  setTrackerSelectEl,
  trackerSourceOptions,
  onTrackerSourceChange,
  syncTrackerFromSource,
  trackerSyncing,
  trackerSourceConfigVisible,
  openTrackerSourceConfigDialog,
  trackerSourceInput,
  addTrackerSourceFromInput,
  trackerSourceConfigLoading,
  originListForDisplay,
  onOriginMouseDown,
  onOriginMouseUp,
  onOriginMouseLeave,
  onOriginClick,
  deriveOriginLabel,
  btConnectProtocolOptions,
  onBtConnectProtocolChange,
  onNatToggleChange,
  hasGlobalIpv6Available,
  onBtPortDiceClick,
  onDhtPortDiceClick
} = inject('preferenceBasic')
</script>

<style lang="scss" scoped>
/* Local popup for adding tracker source (appears below the button) */
.tracker-source-popup-wrapper {
  position: relative;
  display: inline-flex;
}

.tracker-source-popup {
  position: absolute;
  top: 100%;
  right: 0;
  margin-top: 14px;
  width: 280px;
  background: var(--lc-bg-dropdown, #fff);
  border: none;
  border-radius: var(--lc-radius-dropdown);
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.12);
  z-index: 999;
  overflow: hidden;
  transform-origin: top right;
}

.tracker-source-popup__header {
  padding: 10px 14px 0;
  font-size: 13px;
  font-weight: 600;
  color: var(--lc-text-primary, #333);
}

.tracker-source-popup__body {
  padding: 10px 14px;
}

:deep(.tracker-source-popup__body .el-input__inner) {
  padding-left: 8px;
  padding-right: 8px;
  background-color: transparent !important;
}

.tracker-source-popup__footer {
  display: flex;
  justify-content: center;
  padding: 4px 8px 12px;
}

/* 特异性必须高于 :deep(.tracker-row) .tracker-right .el-button（:global 同类
     padding: 0 5px !important / height: 100% !important）。相同特异性时后写的
     规则胜出，而本规则位于其前，故用重复类提高特异性并加 !important 防再被压小 */
  :deep(.tracker-source-popup .tracker-source-popup__footer.tracker-source-popup__footer .el-button.el-button--primary) {
    border-radius: 8px;
    padding: 6px 20px !important;
    height: auto !important;
    background-color: var(--lc-color-primary) !important;
    border-color: var(--lc-color-primary) !important;
    color: #fff !important;

  &:hover,
  &:focus {
    background-color: var(--lc-color-primary) !important;
    border-color: var(--lc-color-primary) !important;
    color: #fff !important;
    opacity: 0.85;
  }
}

/* Tracker 按钮与输入框等高：按钮容器和按钮拉伸填满 */
:deep(.tracker-row) {
  .tracker-left,
  .tracker-right {
    display: flex;
    align-items: stretch;

    .lc-hover-tip__trigger {
      display: flex !important;
      align-items: stretch !important;
      height: 100%;
    }

    .el-button {
      height: 100% !important;
      display: flex !important;
      align-items: center !important;
      justify-content: center !important;
      vertical-align: top !important;
      /* 图标在按钮内垂直居中 */
      padding: 0 5px !important;
      line-height: 1;
    }
  }

  /* Tracker 多选标签圆角与 GitHub 镜像卡片一致 */
  .el-select .el-tag {
    border-radius: 6px;
  }
}
</style>
