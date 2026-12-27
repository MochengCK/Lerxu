<template>
  <div class="add-task-dialog">
    <div class="add-task-dialog__scroll">
    <el-form
            ref="taskFormRef"
            :model="form"
    >
      <el-form-item>
        <div
          class="add-task-primary-input-wrap"
          :class="{ 'has-titlebar-nav': useTitlebarNav }"
        >
          <!-- 自定义顶部标题栏时：任务类型导航 Teleport 到标题栏中间，改为纯文字 + 底部横杠高亮 -->
          <template v-if="useTitlebarNav">
            <Teleport
              v-if="titlebarNavTarget"
              :to="titlebarNavTarget"
            >
              <div class="add-task-type-floating__bar is-titlebar-nav">
                <div
                  ref="typeTabsRef"
                  class="add-task-type-tabs"
                  role="tablist"
                >
                  <button
                    v-for="opt in taskTypeOptions"
                    :key="opt.value"
                    type="button"
                    role="tab"
                    class="add-task-type-tab"
                    :class="{ 'is-active': taskType === opt.value }"
                    :aria-selected="taskType === opt.value"
                    @click="handleTaskTypeInput(opt.value)"
                  >{{ opt.label }}</button>
                  <!-- 唯一的高亮横杠：平移 + 拉伸过渡滑到选中项，避免逐项伪元素消失再出现 -->
                  <span
                    class="add-task-type-tab-indicator"
                    :style="typeTabIndicatorStyle"
                    aria-hidden="true"
                  ></span>
                </div>
              </div>
            </Teleport>
          </template>
          <template v-else>
            <div class="add-task-type-floating__bar">
              <mo-segmented-slider
                class="task-type-slider"
                :model-value="taskType"
                :options="taskTypeOptions"
                @change="handleTaskTypeInput"
              />
            </div>
          </template>
          <div v-show="taskType === 'uri'" class="add-task-content-pane">
            <el-input
              ref="uriInput"
              type="textarea"
              auto-complete="off"
              :autosize="{ minRows: 5, maxRows: 5 }"

              :placeholder="t('task.uri-task-tips')"
              @paste="handleUriPaste"
              v-model="form.uris"
            >
            </el-input>
          </div>
          <div v-show="taskType === 'torrent'" class="add-task-content-pane">
            <mo-select-torrent ref="selectTorrent" :dir="form.dir" @change="handleTorrentChange" />
          </div>
          <!-- SFTP：主机 / 端口 / 用户名 / 密码 / 远程路径 / 文件名。
               密码不进 URL，单独作为逐任务选项下发（任务列表与会话里不留明文） -->
          <div v-show="taskType === 'sftp'" class="add-task-content-pane sftp-panel">
            <!-- 常用服务器：保存主机/端口/用户名（不保存密码），下次一键回填 -->
            <div class="sftp-row sftp-servers-row">
              <div class="sftp-field sftp-field--grow">
                <span class="sftp-label">{{ t('task.sftp-servers') }}</span>
                <div class="sftp-server-control">
                  <option-select
                    class="sftp-server-picker"
                    :options="sftpServerOptions"
                    :model-value="matchedSftpServer ? matchedSftpServer.id : ''"
                    :placeholder="t('task.sftp-server-placeholder')"
                    :empty-text="t('task.sftp-server-empty')"
                    :remove-label="t('task.sftp-server-remove')"
                    @select="applySftpServer"
                    @remove="removeSftpServer"
                  />
                  <el-button type="primary" class="sftp-server-save" @click="openSaveSftpServerDialog">
                    {{ t('task.sftp-server-save') }}
                  </el-button>
                </div>
              </div>
            </div>
            <div class="sftp-row">
              <div class="sftp-field sftp-field--grow">
                <span class="sftp-label">{{ t('task.sftp-host') }}</span>
                <el-input
                  v-model="form.sftpHost"
                  :placeholder="t('task.sftp-host-placeholder')"
                  @keyup.enter="submitForm"
                />
              </div>
              <div class="sftp-field sftp-field--port">
                <span class="sftp-label">{{ t('task.sftp-port') }}</span>
                <el-input
                  v-model="form.sftpPort"
                  placeholder="22"
                  @keyup.enter="submitForm"
                />
              </div>
            </div>
            <div class="sftp-row">
              <div class="sftp-field sftp-field--grow">
                <span class="sftp-label">{{ t('task.sftp-user') }}</span>
                <el-input
                  v-model="form.sftpUser"
                  :placeholder="t('task.sftp-user-placeholder')"
                  @keyup.enter="submitForm"
                />
              </div>
              <div class="sftp-field sftp-field--grow">
                <span class="sftp-label">{{ t('task.sftp-password') }}</span>
                <el-input
                  v-model="form.sftpPassword"
                  type="password"
                  show-password
                  autocomplete="new-password"
                  :placeholder="t('task.sftp-password-placeholder')"
                  @keyup.enter="submitForm"
                />
              </div>
            </div>
            <div class="sftp-field">
              <span class="sftp-label">{{ t('task.sftp-path') }}</span>
              <el-input
                v-model="form.sftpPath"
                :placeholder="t('task.sftp-path-placeholder')"
                @keyup.enter="submitForm"
              />
            </div>
            <div class="sftp-field">
              <span class="sftp-label">{{ t('task.sftp-out') }}</span>
              <el-input
                v-model="form.out"
                :placeholder="t('task.sftp-out-placeholder')"
                @keyup.enter="submitForm"
              />
            </div>
          </div>
        </div>
      </el-form-item>
      <div class="parsed-preview" v-if="taskType === 'uri' && parsedTasks.length > 0">
          <div class="mo-table-wrapper">
            <el-table
              :data="parsedTasks"
              class="mo-parsed-table"
              size="small"
              :max-height="parsedTableMaxHeight"
            >
              <el-table-column :label="t('task.task-name')" min-width="186">
                <template #default="scope">
                  <mo-hover-tip v-if="!scope.row.editing" :content="t('task.double-click-to-edit')" placement="top" :open-delay="300">
                    <span class="mo-parsed-text" @dblclick="enableNameEdit(scope.$index)">{{ scope.row.name }}</span>
                  </mo-hover-tip>
                  <el-input
                    v-else
                    size="small"
                    v-model="scope.row.name"
                    @blur="disableNameEdit(scope.$index)"
                    @keyup.enter="disableNameEdit(scope.$index)"
                  />
                </template>
              </el-table-column>
              <el-table-column :label="t('task.file-size')" min-width="50" align="right">
                <template #default="scope">
                  <span>{{ scope.row.sizeText }}</span>
                </template>
              </el-table-column>
              <!-- 磁力链接在添加阶段先核对目标目录里的已有数据：只有真的存在
                   可继承数据时才亮出这一列（普通新链接不出现，避免噪声） -->
              <el-table-column
                v-if="showBtVerifiedColumn"
                :label="t('task.verified-size')"
                min-width="76"
                align="right"
              >
                <template #default="scope">
                  <span v-if="scope.row.btPreviewState === 'checking'">{{ scope.row.verifyPercent || 0 }}%</span>
                  <span v-else-if="isMagnetLink(scope.row.url) && scope.row.btPreviewState === 'done'">{{ bytesToSize(scope.row.verifiedLength || 0) }}</span>
                  <span v-else class="mo-parsed-text mo-parsed-empty">—</span>
                </template>
              </el-table-column>
              <!-- 逐链接的 HLS 选项：只对 M3U8 清单地址有意义，其余行留空
                   （表格里的值就是这条链接实际生效的值，会覆盖高级区的全局设置）；
                   整列在没有 M3U8 链接时干脆不出现 -->
              <el-table-column
                v-if="hasHlsLinks"
                :label="t('task.hls-variant')"
                min-width="68"
              >
                <template #default="scope">
                  <mo-extend-select
                    v-if="isHlsManifestUri(scope.row.url)"
                    v-model="scope.row.hlsVariant"
                    class="parsed-inline-select"
                    :placeholder="t('task.hls-variant-highest')"
                    :options="hlsVariantOptions"
                  />
                  <span v-else class="mo-parsed-text mo-parsed-empty">—</span>
                </template>
              </el-table-column>
              <el-table-column
                v-if="hasHlsLinks"
                :label="t('task.hls-write-mode')"
                min-width="82"
              >
                <template #default="scope">
                  <mo-extend-select
                    v-if="isHlsManifestUri(scope.row.url)"
                    v-model="scope.row.hlsWriteMode"
                    class="parsed-inline-select"
                    :placeholder="t('task.hls-write-mode-unordered')"
                    :options="hlsWriteModeOptions"
                  />
                  <span v-else class="mo-parsed-text mo-parsed-empty">—</span>
                </template>
              </el-table-column>
              <!-- 最右侧优先性列：逐任务设置优先度（0 = 普通，数值越大越优先；
                   由下载引擎按优先度调度启动顺序与连接数分配） -->
              <el-table-column :label="t('task.priority-short')" min-width="84" align="right">
                <template #default="scope">
                  <!-- 优先度改为分级选择：默认无边框，仅显示当前级别文字 + 右侧箭头 -->
                  <div class="parsed-priority-cell">
                    <mo-extend-select
                      v-model="scope.row.priority"
                      class="parsed-inline-select parsed-priority-select"
                      :placeholder="t('task.priority-normal')"
                      :options="priorityOptions"
                    />
                  </div>
                </template>
              </el-table-column>
            </el-table>
          </div>
        </div>
      <div class="task-advanced-options" v-if="showAdvanced && !isSftpMode">
        <span class="adv-divider" aria-hidden="true"></span>
        <!-- 高级选项预设仅用于 HTTP 任务（请求头 / 代理 / HLS），种子任务不需要 -->
        <div class="adv-field adv-field--full" v-if="!isTorrentMode">
          <span class="adv-label">{{ t('task.advanced-presets') }}:</span>
          <div class="adv-preset-row">
            <option-select
              class="advanced-preset-picker"
              :options="presetSelectOptions"
              :model-value="matchedAdvancedPreset ? matchedAdvancedPreset.id : '__none__'"
              :placeholder="t('task.preset-select-placeholder')"
              :empty-text="t('task.preset-empty')"
              :remove-label="t('task.delete-advanced-preset')"
              @select="onAdvancedPresetChange"
              @remove="removeAdvancedPreset"
            />
            <div class="preset-actions">
              <el-button type="primary" size="small" @click="openSavePresetDialog">{{ t('task.preset-save-current') }}</el-button>
            </div>
          </div>
        </div>
        <!-- 种子任务专属高级选项：单任务限速（仅作用于该种子，不影响其他任务）
             与做种目标（分享率 / 做种时长，达标后仅停止该种子的做种）。 -->
        <template v-if="isTorrentMode">
          <div class="adv-grid">
            <div class="adv-field">
              <span class="adv-label">{{ t('task.task-speed-limit-download') }}:</span>
              <div class="adv-limit-row">
                <el-input
                  auto-complete="off"
                  inputmode="decimal"
                  :placeholder="t('task.torrent-follow-global')"
                  v-model="form.torrentMaxDownloadLimit"
                />
                <mo-extend-select
                  class="adv-unit-select"
                  v-model="form.torrentMaxDownloadLimitUnit"
                  :options="speedUnitOptions"
                />
              </div>
            </div>
            <div class="adv-field">
              <span class="adv-label">{{ t('task.task-speed-limit-upload') }}:</span>
              <div class="adv-limit-row">
                <el-input
                  auto-complete="off"
                  inputmode="decimal"
                  :placeholder="t('task.torrent-follow-global')"
                  v-model="form.torrentMaxUploadLimit"
                />
                <mo-extend-select
                  class="adv-unit-select"
                  v-model="form.torrentMaxUploadLimitUnit"
                  :options="speedUnitOptions"
                />
              </div>
            </div>
            <div class="adv-field">
              <span class="adv-label">{{ t('task.torrent-seed-ratio') }}:</span>
              <el-input
                auto-complete="off"
                inputmode="decimal"
                :placeholder="t('task.torrent-follow-global')"
                v-model="form.torrentSeedRatio"
              />
            </div>
            <div class="adv-field">
              <span class="adv-label">{{ t('task.torrent-seed-time') }}:</span>
              <el-input
                auto-complete="off"
                inputmode="numeric"
                :placeholder="t('task.torrent-follow-global')"
                v-model="form.torrentSeedTime"
              />
            </div>
          </div>
        </template>
        <!-- HTTP 任务高级选项：两列网格，请求头相关字段两两并排，代理独占一行；
             HLS 两项仅在输入里含 M3U8 链接时出现（对普通地址没有意义）。 -->
        <template v-else>
          <div class="adv-grid">
            <div v-if="hasHlsLinks" class="adv-field">
              <span class="adv-label">{{ t('task.hls-variant') }}:</span>
              <mo-extend-select
                v-model="form.hlsVariant"
                :placeholder="t('task.hls-variant-highest')"
                :options="hlsVariantOptions"
              />
            </div>
            <div v-if="hasHlsLinks" class="adv-field">
              <span class="adv-label">{{ t('task.hls-write-mode') }}:</span>
              <mo-extend-select
                v-model="form.hlsWriteMode"
                :placeholder="t('task.hls-write-mode-unordered')"
                :options="hlsWriteModeOptions"
              />
            </div>
            <div class="adv-field">
              <span class="adv-label">{{ t('task.task-user-agent') }}:</span>
              <el-input
                auto-complete="off"
                :placeholder="t('task.task-user-agent')"
                v-model="form.userAgent"
              />
            </div>
            <div class="adv-field">
              <span class="adv-label">{{ t('task.task-referer') }}:</span>
              <el-input
                auto-complete="off"
                :placeholder="t('task.task-referer')"
                v-model="form.referer"
              />
            </div>
            <div class="adv-field">
              <span class="adv-label">{{ t('task.task-authorization') }}:</span>
              <el-input
                auto-complete="off"
                :placeholder="t('task.task-authorization')"
                v-model="form.authorization"
              />
            </div>
            <div class="adv-field">
              <span class="adv-label">{{ t('task.task-cookie') }}:</span>
              <el-input
                auto-complete="off"
                :placeholder="t('task.task-cookie')"
                v-model="form.cookie"
              />
            </div>
          </div>
          <div class="adv-field adv-field--full">
            <span class="adv-label">{{ t('task.task-proxy') }}:</span>
            <el-input
              placeholder="[http://][USER:PASSWORD@]HOST[:PORT]"
              v-model="form.allProxy"
            />
          </div>
        </template>
      </div>
  </el-form>
    </div>
<div class="dialog-footer">
        <span class="advanced-option-tip">
          <mo-hover-tip
            effect="dark"
            placement="top"
            :content="t('task.sftp-advanced-disabled-tip')"
            :disabled="!isSftpMode"
            :open-delay="200"
          >
            <el-checkbox
:model-value="showAdvanced && !isSftpMode"
:disabled="isSftpMode"
class="chk"
@update:model-value="(val) => { showAdvanced = !!val }"
>
{{t('task.show-advanced-options')}}
</el-checkbox>
          </mo-hover-tip>
        </span>
        <span class="dialog-footer__divider" aria-hidden="true"></span>
        <!-- 存储路径：标题 + 路径文字 + 箭头作为一个整体；悬停展开历史目录，点击打开系统目录选择框 -->
        <div
          class="save-path-picker"
          :title="form.dir"
          @click="handlePickDirectory"
        >
          <mo-history-directory
            placement="top-start"
            :current="form.dir"
            :open-on-click="false"
            @selected="handleHistoryDirectorySelected"
          >
            <span class="save-path-picker__label">{{ t('task.task-dir') }}</span>
            <span class="save-path-picker__text">{{ form.dir || '—' }}</span>
            <span
              v-if="isRenderer"
              class="save-path-picker__arrow"
              aria-hidden="true"
            >
              <mo-icon name="chevron-right" width="14" height="14" />
            </span>
          </mo-history-directory>
        </div>
        <div class="dialog-submit-group">
          <el-button
            type="primary"
            class="dialog-submit-btn"
            @click="submitForm()"
          >
            {{t('app.download')}}
          </el-button>
          <span class="dialog-submit-divider" aria-hidden="true"></span>
          <mo-hover-tip
            effect="dark"
            placement="top"
            :content="t('app.download-later')"
          >
            <el-button
              type="primary"
              class="dialog-later-btn"
              :aria-label="t('app.download-later')"
              @click="submitForm({ startPaused: true })"
            >
              <mo-icon name="task-later" width="14" height="14" />
            </el-button>
          </mo-hover-tip>
        </div>
      </div>
    <el-dialog
      class="save-advanced-preset-dialog"
      width="420px"
      :title="t('task.preset-save-title')"
      v-model="savePresetDialogVisible"
      :append-to-body="true"
    >
      <div>
        <el-form label-position="left">
          <el-form-item :label="`${t('task.preset-name')}: `" :label-width="formLabelWidth">
            <el-input
              v-model="savePresetName"
              :placeholder="t('task.preset-name-placeholder')"
              @keyup.enter="saveAdvancedPreset"
            />
            <div v-if="savePresetSummary" class="save-item-dialog-meta">
              <div class="save-item-dialog-meta__primary">{{ savePresetSummary }}</div>
              <div class="save-item-dialog-meta__hint">{{ t('task.preset-save-hint') }}</div>
            </div>
          </el-form-item>
        </el-form>
      </div>
      <template #footer>
        <div class="dialog-footer">
          <el-button @click="savePresetDialogVisible=false">{{ t('app.cancel') }}</el-button>
          <el-button type="primary" @click="saveAdvancedPreset">{{ t('app.save') }}</el-button>
        </div>
      </template>
    </el-dialog>
    <el-dialog
      class="save-sftp-server-dialog"
      width="420px"
      :title="t('task.sftp-server-save-title')"
      v-model="saveSftpDialogVisible"
      :append-to-body="true"
    >
      <div>
        <el-form label-position="left">
          <el-form-item :label="`${t('task.sftp-server-name')}: `" :label-width="formLabelWidth">
            <el-input
              v-model="saveSftpName"
              :placeholder="t('task.sftp-server-name-placeholder')"
              @keyup.enter="saveSftpServer"
            />
            <div v-if="saveSftpTargetDisplay" class="save-item-dialog-meta">
              <div class="save-item-dialog-meta__primary">{{ saveSftpTargetDisplay }}</div>
              <div class="save-item-dialog-meta__hint">{{ t('task.sftp-server-hint') }}</div>
            </div>
          </el-form-item>
        </el-form>
      </div>
      <template #footer>
        <div class="dialog-footer">
          <el-button @click="saveSftpDialogVisible=false">{{ t('app.cancel') }}</el-button>
          <el-button type="primary" @click="saveSftpServer">{{ t('app.save') }}</el-button>
        </div>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { ref, computed, watch, onMounted, onBeforeUnmount, nextTick } from 'vue'
import { isEmpty } from '@shared/utils/object'
import { ElMessage } from 'element-plus'
import is from '@shared/platform'
import { ipcRenderer } from 'electron'

// mo-history-directory, mo-select-directory, mo-select-torrent,
// mo-segmented-slider, mo-hover-tip, mo-extend-select are globally registered in main.js
import {
  initTaskForm,
  buildUriPayload,
  buildTorrentPayload,
  buildSftpPayload,
  normalizeSftpServer,
  getSftpServerKey,
  getSftpServerDisplay,
  isHlsManifestUri
} from '@/utils/task'
import { useI18n } from 'vue-i18n'
import api from '@/api'
import { createMsg } from '@/components/Msg'
import { useAppStore } from '@/store/app'
import { useTaskStore } from '@/store/task'
import { usePreferenceStore } from '@/store/preference'
import { storeToRefs } from 'pinia'
import { ADD_TASK_TYPE, TASK_PRIORITY_VALUES } from '@shared/constants'
import { detectResource, splitTaskLinks, normalizeCookie, generateUniqueTaskName, bytesToSize as sharedBytesToSize } from '@shared/utils'
import '@/components/Icons/folder'
import '@/components/Icons/chevron-right'
import '@/components/Icons/link'
import '@/components/Icons/task-later'
import { openDialog } from '@/utils/nativeBridge'
import OptionSelect from './OptionSelect.vue'

defineOptions({ name: 'mo-add-task' })
const emit = defineEmits(['close'])

const { t } = useI18n()
const msg = createMsg(ElMessage, { showClose: true })

const props = defineProps({
  type: {
    type: String,
    default: ADD_TASK_TYPE.URI
  }
})

const appStore = useAppStore()
const preferenceStore = usePreferenceStore()
const { config } = storeToRefs(preferenceStore)
const { addTaskUrl: addTaskUrlFromStore } = storeToRefs(appStore)
const { taskList } = storeToRefs(useTaskStore())

// --- Data ---
const formLabelWidth = '110px'
const showAdvanced = ref(false)
const form = ref({})
const parsedTasks = ref([])
const keepTrailingNewline = ref(false)
const advancedPresets = ref([])

// 单任务限速单位：与独立进度窗一致（KB/s、MB/s）
const speedUnitOptions = [
  { label: 'KB/s', value: 'K' },
  { label: 'MB/s', value: 'M' }
]

// HLS（m3u8）清晰度：空值 = 引擎默认（主清单里码率最高的变体）。
// 只对播放列表清单地址有效；普通地址选了也无效（引擎按普通文件下载）。
const hlsVariantOptions = computed(() => [
  { label: t('task.hls-variant-highest'), value: '' },
  { label: t('task.hls-variant-lowest'), value: 'worst' }
])

// HLS 落盘方式：空值 = 引擎默认（乱序落盘 —— 各段先落自己的段文件、连续前缀
// 就位再拼进产物；进度与速度同步、内存占用极低、队头慢分片不会拖停其他连接）。
// 选「顺序」= 边下边按清单顺序直接写产物，下载中途的产物就是一个能播的完整
// 前缀，代价是内存里要攒住"下好但还没轮到写"的分片。
const hlsWriteModeOptions = computed(() => [
  { label: t('task.hls-write-mode-unordered'), value: '' },
  { label: t('task.hls-write-mode-ordered'), value: 'ordered' }
])

// 逐链接优先度：固定档位（0 普通 / 10 高 / 20 紧急），不再无级调节数字
const priorityOptions = computed(() => [
  { label: t('task.priority-normal'), value: TASK_PRIORITY_VALUES.NORMAL },
  { label: t('task.priority-high'), value: TASK_PRIORITY_VALUES.HIGH },
  { label: t('task.priority-urgent'), value: TASK_PRIORITY_VALUES.URGENT }
])

/**
 * 已解析的链接里是否有 M3U8 清单：两个 HLS 选项（高级区那两项、表格那两列）
 * 只在有时才出现 —— 它们对普通地址毫无意义，常驻只是多两行无用项（用户点名）。
 */
const hasHlsLinks = computed(() => parsedTasks.value.some(it => isHlsManifestUri(it && it.url)))

function isMagnetLink (url) {
  return typeof url === 'string' && url.toLowerCase().startsWith('magnet:')
}

// 磁力链接的展示名：优先取 dn（URLSearchParams 会自动解码百分号编码），
// 没有 dn 时用 infoHash 前 8 位生成「磁力任务 XXXXXXXX」占位名。
function getMagnetDisplayName (url) {
  const text = `${url || ''}`
  try {
    const query = text.slice(text.indexOf('?') + 1).split('#')[0]
    const dn = new URLSearchParams(query).get('dn')
    if (dn && dn.trim()) {
      return dn.trim()
    }
  } catch (_) {}
  const match = /xt=urn:btih:([a-z0-9]+)/i.exec(text)
  if (match && match[1]) {
    return t('task.magnet-pending-name', { hash: match[1].slice(0, 8).toUpperCase() })
  }
  return ''
}

// 添加阶段磁力的"已验证"列：只有检测到磁盘已有数据时才出现
const showBtVerifiedColumn = computed(() => parsedTasks.value.some(it =>
  isMagnetLink(it && it.url) && (
    it.btPreviewState === 'checking' ||
    (it.btPreviewState === 'done' && it.hasExistingData === true)
  )
))
const savePresetDialogVisible = ref(false)
const savePresetName = ref('')
const savePresetTargetId = ref('')
const savePresetData = ref(null)
const saveSftpDialogVisible = ref(false)
const saveSftpName = ref('')
const saveSftpTarget = ref(null)
let clipboardTimer = null
const lastClipboardText = ref('')

// --- Template refs ---
const taskFormRef = ref(null)
const uriInput = ref(null)
const selectTorrent = ref(null)

// --- Computed ---
const isRenderer = is.renderer()

const taskType = computed(() => props.type === 'video' ? ADD_TASK_TYPE.URI : props.type)
// 标题栏（Windows/Linux 自定义标题栏、macOS 原生 hiddenInset 标题栏）中间
// 均承载任务类型导航：统一挪到标题栏居中显示；非标题栏场景的旧滑块布局不再使用
const useTitlebarNav = computed(() => true)
// 标题栏文字导航的滑动横杠：按当前激活项的 offsetLeft/offsetWidth 定位
// 标题栏挂载点需在挂载后从 DOM 取（子组件 setup 时父级标题栏节点尚未插入）
const titlebarNavTarget = ref(null)
const typeTabsRef = ref(null)
const typeTabIndicator = ref({ left: 0, width: 0, ready: false })
let typeTabResizeObserver = null
// SFTP 是独立表单：目录/线程数仍然共用；HTTP 那套高级选项（Referer、Cookie、
// 代理）对它没有意义，切到这一页时整块隐藏。
const isSftpMode = computed(() => taskType.value === 'sftp')
// 种子任务：高级选项展示单任务限速 + 做种目标（与 HTTP 的请求头/代理/HLS 字段不同）
const isTorrentMode = computed(() => taskType.value === ADD_TASK_TYPE.TORRENT)
// 常用服务器配置（只存主机/端口/用户名，不存密码）：从偏好配置派生，保存后即时刷新
const sftpServers = computed(() => {
  const raw = config.value && config.value.sftpServers
  if (!Array.isArray(raw)) return []
  return raw
    .filter(item => item && typeof item === 'object' && `${item.host || ''}`.trim())
    .map((item, index) => {
      const host = `${item.host || ''}`.trim()
      const port = `${item.port === undefined || item.port === null ? '' : item.port}`.trim()
      const user = `${item.user || ''}`.trim()
      const id = `${item.id || ''}`.trim() || `sftp-server-${index}`
      const name = `${item.name || ''}`.trim() || getSftpServerDisplay({ host, port, user })
      return { id, name, host, port, user }
    })
})
const currentSftpServerKey = computed(() => {
  if (!form.value) return ''
  return getSftpServerKey({
    host: form.value.sftpHost,
    port: form.value.sftpPort,
    user: form.value.sftpUser
  })
})
const matchedSftpServer = computed(() => {
  if (!currentSftpServerKey.value) return null
  return sftpServers.value.find(server => getSftpServerKey(server) === currentSftpServerKey.value) || null
})
const saveSftpTargetDisplay = computed(() => getSftpServerDisplay(saveSftpTarget.value || {}))
// 常用服务器选择器选项：名称 + 自定义名称时附带连接摘要
const sftpServerOptions = computed(() => sftpServers.value.map(server => {
  const autoName = getSftpServerDisplay(server)
  return {
    id: server.id,
    name: server.name,
    detail: server.name && server.name !== autoName ? autoName : ''
  }
}))

// 高级选项预设：与常用服务器同一套选择器 / 保存弹窗逻辑。
// 仅用于 HTTP 任务（种子任务没有高级选项预设）。
// 当前高级选项与某条预设完全一致时视为选中该预设（下拉显示其名称）。
function advancedPresetDataKey (data) {
  const d = data || {}
  return JSON.stringify([
    `${d.userAgent || ''}`,
    `${d.authorization || ''}`,
    `${d.referer || ''}`,
    `${d.cookie || ''}`,
    `${d.allProxy || ''}`,
    `${d.hlsVariant || ''}`,
    `${d.hlsWriteMode || ''}`
  ])
}

function advancedPresetSummary (data) {
  const d = data || {}
  const items = []
  if (`${d.userAgent || ''}`.trim()) items.push(t('task.task-user-agent'))
  if (`${d.referer || ''}`.trim()) items.push(t('task.task-referer'))
  if (`${d.authorization || ''}`.trim()) items.push(t('task.task-authorization'))
  if (`${d.cookie || ''}`.trim()) items.push(t('task.task-cookie'))
  if (`${d.allProxy || ''}`.trim()) items.push(t('task.task-proxy'))
  if (`${d.hlsVariant || ''}`.trim()) items.push(t('task.hls-variant'))
  if (`${d.hlsWriteMode || ''}`.trim()) items.push(t('task.hls-write-mode'))
  return items.join(' · ')
}

const currentAdvancedPresetData = computed(() => ({
  userAgent: form.value.userAgent || '',
  authorization: form.value.authorization || '',
  referer: form.value.referer || '',
  cookie: form.value.cookie || '',
  allProxy: form.value.allProxy || '',
  hlsVariant: form.value.hlsVariant || '',
  hlsWriteMode: form.value.hlsWriteMode || ''
}))

const matchedAdvancedPreset = computed(() => {
  const key = advancedPresetDataKey(currentAdvancedPresetData.value)
  return advancedPresets.value.find(preset => advancedPresetDataKey(preset && preset.data) === key) || null
})

const presetSelectOptions = computed(() => advancedPresets.value.map(preset => ({
  id: preset.id,
  name: preset.name || t('task.preset-default-name', { time: '' }).trim(),
  detail: advancedPresetSummary(preset.data),
  removable: true
})))

const savePresetSummary = computed(() => advancedPresetSummary(savePresetData.value || {}))
const taskTypeOptions = computed(() => [
  { value: 'uri', label: t('task.uri-task') },
  { value: 'torrent', label: t('task.torrent-task') },
  { value: 'sftp', label: t('task.sftp-task') }
])
const typeTabIndicatorStyle = computed(() => {
  const { left, width, ready } = typeTabIndicator.value
  return {
    width: `${width}px`,
    transform: `translate3d(${left}px, 0, 0)`,
    opacity: ready && width > 0 ? 1 : 0
  }
})

function updateTypeTabIndicator () {
  const wrap = typeTabsRef.value
  const active = wrap && wrap.querySelector('.add-task-type-tab.is-active')
  if (!wrap || !active) {
    typeTabIndicator.value = { left: 0, width: 0, ready: false }
    return
  }
  typeTabIndicator.value = {
    left: active.offsetLeft,
    width: active.offsetWidth,
    ready: true
  }
}

function syncTypeTabIndicator () {
  nextTick(() => {
    const wrap = typeTabsRef.value
    if (!wrap) {
      typeTabIndicator.value = { left: 0, width: 0, ready: false }
      if (typeTabResizeObserver) {
        typeTabResizeObserver.disconnect()
      }
      return
    }
    updateTypeTabIndicator()
    if (typeof ResizeObserver === 'undefined') {
      return
    }
    if (!typeTabResizeObserver) {
      typeTabResizeObserver = new ResizeObserver(() => updateTypeTabIndicator())
    }
    typeTabResizeObserver.disconnect()
    typeTabResizeObserver.observe(wrap)
    wrap.querySelectorAll('.add-task-type-tab').forEach((el) => typeTabResizeObserver.observe(el))
  })
}

watch(
  [taskType, useTitlebarNav, titlebarNavTarget, () => taskTypeOptions.value.map(opt => opt.label).join('|')],
  syncTypeTabIndicator,
  { immediate: true, flush: 'post' }
)
const parsedTableMaxHeight = computed(() => {
  const count = parsedTasks.value.length
  if (count === 0) return undefined
  const headerHeight = 40
  const rowHeight = 32
  const maxRows = 5
  const maxHeight = headerHeight + maxRows * rowHeight
  return Math.min(headerHeight + count * rowHeight, maxHeight)
})

// --- Watchers ---
watch(taskType, (current, previous) => {
  // 切换任务类型时清除解析预览，防止种子文件列表显示在链接任务的解析框中
  if (current !== previous) {
    parsedTasks.value = []
  }

  if (isUriLikeType(previous)) {
    return
  }

  if (isUriLikeType(current)) {
    // 切换到链接任务时，如果已有 URL 则重新构建预览
    if (form.value.uris) {
      updateUriPreview(form.value.uris)
    }
    setTimeout(() => {
      uriInput.value && uriInput.value.focus()
    }, 50)
  }
})

watch(addTaskUrlFromStore, (current, previous) => {
  applyUrlFromStore(current, previous)
})

watch(() => form.value.uris, (val) => {
  if (isUriLikeType(taskType.value)) {
    updateUriPreview(val)
  }
})

// 高级区改了 HLS 全局设置 → 表格里没单独改过的行跟着变（改过的行保持不动），
// 这样表格里显示的就是每条链接实际生效的值
watch(() => form.value.hlsVariant, (cur, prev) => syncRowHlsOption('hlsVariant', cur || '', prev || ''))
watch(() => form.value.hlsWriteMode, (cur, prev) => syncRowHlsOption('hlsWriteMode', cur || '', prev || ''))

// --- Lifecycle ---
onMounted(() => {
  titlebarNavTarget.value = document.getElementById('add-task-titlebar-nav')
  handleOpen()
  syncTypeTabIndicator()
  nextTick(() => {
    handleOpened()
  })
  document.addEventListener('keydown', handleHotkey)
  const cfg = config.value || {}
  const clipboardAutoPasteEnabled = cfg.clipboardAutoPaste === undefined ? true : !!cfg.clipboardAutoPaste
  if (clipboardAutoPasteEnabled) {
    startClipboardWatch()
  }
})

onBeforeUnmount(() => {
  btPreviewTokens.clear()
  if (_btPreviewDirTimer) {
    clearTimeout(_btPreviewDirTimer)
    _btPreviewDirTimer = null
  }
  if (typeTabResizeObserver) {
    typeTabResizeObserver.disconnect()
    typeTabResizeObserver = null
  }
  stopClipboardWatch()
  document.removeEventListener('keydown', handleHotkey)
})

// --- Methods ---
function isUriLikeType (type) {
  return type === ADD_TASK_TYPE.URI
}

function applyUrlFromStore (current, previous) {
  if (!isUriLikeType(taskType.value)) {
    return
  }
  const cur = (current || '').trim()
  const prev = (previous || '').trim()
  if (!cur || cur === prev) {
    return
  }
  const existing = (form.value.uris || '').trim()
  const lines = existing ? existing.split(/\r?\n/).filter(Boolean) : []
  if (!lines.includes(cur)) {
    const next = existing ? `${existing}\n${cur}` : cur
    keepTrailingNewline.value = true
    form.value.uris = next
  }
}

function loadAdvancedPresets () {
  const { advancedOptionPresets = [] } = config.value || {}
  advancedPresets.value = Array.isArray(advancedOptionPresets)
    ? advancedOptionPresets.filter(preset => preset && preset.id)
    : []
}

function openSavePresetDialog () {
  const data = { ...currentAdvancedPresetData.value }
  const allEmpty = [
    data.userAgent,
    data.authorization,
    data.referer,
    data.cookie,
    data.allProxy,
    data.hlsVariant,
    data.hlsWriteMode
  ].every(v => !v || !String(v).trim())
  if (allEmpty) {
    msg.warning(t('task.empty-advanced-options-tips'))
    return
  }
  const matched = matchedAdvancedPreset.value
  const existing = matched && matched.id
    ? advancedPresets.value.find(preset => preset.id === matched.id)
    : null
  savePresetTargetId.value = existing ? existing.id : ''
  savePresetData.value = data
  savePresetName.value = existing
    ? existing.name
    : t('task.preset-default-name', { time: new Date().toLocaleString() })
  savePresetDialogVisible.value = true
}

function saveAdvancedPreset () {
  const data = savePresetData.value
  if (!data) return
  const fallbackName = t('task.preset-default-name', { time: new Date().toLocaleString() })
  const name = `${savePresetName.value || ''}`.trim() || fallbackName
  const targetId = savePresetTargetId.value
  let next
  let updated = false
  if (targetId && advancedPresets.value.some(preset => preset.id === targetId)) {
    next = advancedPresets.value.map(preset => (
      preset.id === targetId ? { ...preset, name, data: { ...data } } : preset
    ))
    updated = true
  } else {
    const id = `preset-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
    next = [{ id, name, data: { ...data } }, ...advancedPresets.value]
  }
  advancedPresets.value = next
  preferenceStore.save({ advancedOptionPresets: next })
  msg.success(t(updated ? 'task.update-preset-success' : 'task.save-preset-success'))
  savePresetDialogVisible.value = false
}

function persistSftpServers (list) {
  preferenceStore.save({
    sftpServers: (list || []).map(server => ({
      id: server.id,
      name: server.name,
      host: server.host,
      port: server.port,
      user: server.user
    }))
  })
}

function applySftpServer (id) {
  const server = sftpServers.value.find(item => item.id === id)
  if (!server) return
  const changed = getSftpServerKey(server) !== currentSftpServerKey.value
  form.value.sftpHost = server.host
  form.value.sftpPort = server.port
  form.value.sftpUser = server.user
  // 切换到另一台服务器时清掉原密码，避免把上一台的密码带给新主机
  if (changed) {
    form.value.sftpPassword = ''
  }
}

function openSaveSftpServerDialog () {
  let normalized = null
  try {
    normalized = normalizeSftpServer({
      host: form.value.sftpHost,
      port: form.value.sftpPort,
      user: form.value.sftpUser
    })
  } catch (err) {
    msg.error(t(err.message))
    return
  }
  const key = getSftpServerKey(normalized)
  const existing = sftpServers.value.find(server => getSftpServerKey(server) === key)
  saveSftpTarget.value = normalized
  saveSftpName.value = existing ? existing.name : getSftpServerDisplay(normalized)
  saveSftpDialogVisible.value = true
}

function saveSftpServer () {
  const target = saveSftpTarget.value
  if (!target) return
  const normalized = normalizeSftpServer(target)
  const key = getSftpServerKey(normalized)
  const display = getSftpServerDisplay(normalized)
  const name = `${saveSftpName.value || ''}`.trim() || display
  const existing = sftpServers.value.find(server => getSftpServerKey(server) === key)
  let next
  if (existing) {
    next = sftpServers.value.map(server => (
      server.id === existing.id ? { ...server, ...normalized, name } : server
    ))
  } else {
    const id = `sftp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
    next = [{ id, name, ...normalized }, ...sftpServers.value]
  }
  persistSftpServers(next)
  msg.success(t('task.sftp-server-saved'))
  saveSftpDialogVisible.value = false
}

function removeSftpServer (id) {
  const server = sftpServers.value.find(item => item.id === id)
  if (!server) return
  persistSftpServers(sftpServers.value.filter(item => item.id !== id))
  msg.success(t('task.sftp-server-removed'))
}

function onAdvancedPresetChange (id) {
  if (!id) return
  const preset = advancedPresets.value.find(p => p.id === id)
  if (!preset) return
  const d = preset.data || {}
  form.value.userAgent = d.userAgent || ''
  form.value.authorization = d.authorization || ''
  form.value.referer = d.referer || ''
  form.value.cookie = d.cookie || ''
  form.value.allProxy = d.allProxy || ''
  form.value.hlsVariant = d.hlsVariant || ''
  form.value.hlsWriteMode = d.hlsWriteMode || ''
  msg.success(t('task.apply-preset-success'))
}

function removeAdvancedPreset (id) {
  const preset = advancedPresets.value.find(p => p.id === id)
  if (!preset) return
  const next = advancedPresets.value.filter(p => p.id !== id)
  advancedPresets.value = next
  preferenceStore.save({ advancedOptionPresets: next })
  msg.success(t('task.delete-preset-success'))
}

async function autofillResourceLink () {
  try {
    const content = await ipcRenderer.invoke('clipboard:read-text')
    const text = (content || '').trim()
    if (!text) {
      return
    }
    lastClipboardText.value = text

    if (isEmpty(form.value.uris)) {
      const hasResource = detectResource(text)
      if (!hasResource) {
        return
      }
      form.value.uris = text
      updateUriPreview(form.value.uris)
      keepTrailingNewline.value = true
      ensureTrailingNewlineAndCaret()
    }
  } catch (e) {
  }
}

function startClipboardWatch () {
  if (clipboardTimer) {
    return
  }
  const readClipboard = () => ipcRenderer.invoke('clipboard:read-text')
  const checkClipboard = async () => {
    if (!isUriLikeType(taskType.value)) {
      return
    }
    const content = await readClipboard()
    const text = (content || '').trim()
    if (!text) {
      return
    }
    if (text === lastClipboardText.value) {
      return
    }
    lastClipboardText.value = text
    const hasResource = detectResource(text)
    if (!hasResource) {
      return
    }
    const existing = (form.value.uris || '').trim()
    if (!existing) {
      form.value.uris = text
    } else {
      const lines = existing.split(/\r?\n/).filter(Boolean)
      if (lines.includes(text)) {
        return
      }
      form.value.uris = `${existing}\n${text}`
    }
    updateUriPreview(form.value.uris)
    keepTrailingNewline.value = true
    ensureTrailingNewlineAndCaret()
  }
  clipboardTimer = setInterval(checkClipboard, 1000)
}

function stopClipboardWatch () {
  if (clipboardTimer) {
    clearInterval(clipboardTimer)
    clipboardTimer = null
  }
}

function buildStoreState () {
  return {
    app: {
      addTaskUrl: appStore.addTaskUrl,
      addTaskOptions: appStore.addTaskOptions
    },
    preference: {
      config: config.value
    }
  }
}

function handleOpen () {
  form.value = initTaskForm(buildStoreState())
  parsedTasks.value = []
  // 不再调用 onAdvancedPresetChange('') 清空高级区：
  // initTaskForm 已用全局默认值初始化，并让 addTaskOptions（含浏览器扩展传来的
  // Referer / User-Agent / Cookie / Authorization）覆盖其上。用户未改动时沿用
  // 扩展传来的值；用户在高级区修改或套用预设后则以用户设置为准。
  loadAdvancedPresets()
  if (isUriLikeType(taskType.value)) {
    if (addTaskUrlFromStore.value) {
      applyUrlFromStore(addTaskUrlFromStore.value, '')
    }
    if (!isEmpty(form.value.uris)) {
      updateUriPreview(form.value.uris)
      keepTrailingNewline.value = true
      ensureTrailingNewlineAndCaret()
    }
    const cfg = config.value || {}
    const clipboardAutoPasteEnabled = cfg.clipboardAutoPaste === undefined ? true : !!cfg.clipboardAutoPaste
    if (clipboardAutoPasteEnabled) {
      autofillResourceLink()
    }
    setTimeout(() => {
      uriInput.value && uriInput.value.focus()
    }, 50)
  }
}

function handleOpened () {
  detectThunderResource(form.value.uris)
}

function handleClose () {
  stopClipboardWatch()
  emit('close')
}

function handleHotkey (event) {
  if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
    event.preventDefault()
    submitForm()
  }
}

function handleTaskTypeInput (type) {
  appStore.changeAddTaskType(type)
}

function handleUriPaste (event) {
  const pastedText = (event.clipboardData || window.clipboardData).getData('text') || ''
  if (pastedText) {
    detectThunderResource(pastedText)
    updateUriPreview(pastedText)
  }
  setImmediate(() => {
    keepTrailingNewline.value = true
    ensureTrailingNewlineAndCaret()
  })
}

function ensureTrailingNewlineAndCaret () {
  let uris = uriInput.value && (uriInput.value.value || (uriInput.value.$refs && uriInput.value.$refs.textarea && uriInput.value.$refs.textarea.value))
  if (!uris) return
  if (!/\n$/.test(uris)) {
    uris = uris.replace(/\s+$/, '') + '\n'
    form.value.uris = uris
  }
  nextTick(() => {
    const textarea = uriInput.value && uriInput.value.$refs && uriInput.value.$refs.textarea
    if (textarea) {
      const end = form.value.uris.length
      textarea.selectionStart = end
      textarea.selectionEnd = end
    }
    keepTrailingNewline.value = false
  })
}

function detectThunderResource (uris = '') {
  if (uris.includes('thunder://')) {
    msg({
      type: 'warning',
      message: t('task.thunder-link-tips'),
      duration: 6000
    })
  }
}

function handleTorrentChange (torrent, selectedFileIndex, files) {
  form.value.torrent = torrent
  form.value.selectFile = selectedFileIndex
  // 种子面板用 v-show 常驻挂载：它在链接任务下初始化/清空时也会触发 change，
  // 此时不能覆盖链接任务的已解析表格（否则自动填入的首个链接解析结果会被清空）
  if (taskType.value !== 'torrent') {
    return
  }
  if (Array.isArray(files) && files.length > 0) {
    parsedTasks.value = files.map(f => {
      const size = (typeof f.length === 'number') ? f.length : (typeof f.size === 'number' ? f.size : 0)
      return { name: f.path || f.name, sizeText: bytesToSize(size) }
    })
  } else {
    updateTorrentPreview()
  }
}

function handleHistoryDirectorySelected (dir) {
  form.value.dir = dir
}

function handleNativeDirectorySelected (dir) {
  form.value.dir = dir
  preferenceStore.recordHistoryDirectory(dir)
}

async function handlePickDirectory () {
  // MAS 版没有原生目录选择（与旧输入框隐藏选择按钮一致）
  if (!isRenderer) return
  try {
    const { canceled, filePaths } = await openDialog({
      properties: ['openDirectory', 'createDirectory']
    })
    if (canceled || !filePaths || filePaths.length === 0) {
      return
    }
    handleNativeDirectorySelected(filePaths[0])
  } catch (_) {}
}

function enableNameEdit (idx) {
  if (parsedTasks.value[idx]) {
    parsedTasks.value[idx].editing = true
  }
}

function disableNameEdit (idx) {
  const task = parsedTasks.value[idx]
  if (!task) return
  task.editing = false
  const originalName = task.originalName || task.name || ''
  if (!task.originalName && originalName) {
    task.originalName = originalName
  }
  const currentName = task.name || ''
  const renamed = originalName && currentName && currentName !== originalName
  task.renamed = !!renamed
}


/**
 * 表格里逐链接的 HLS 选项默认跟随高级区的全局设置（用户没单独改过就跟着走）；
 * 单独改过某一行之后，那一行不再被全局设置覆盖 —— 表格显示的就是该链接实际
 * 生效的值（`Api.addUri` 把逐链接选项并到该任务上，覆盖全局）。
 */
function syncRowHlsOption (key, next, prev) {
  parsedTasks.value.forEach((row) => {
    if (row[key] === undefined || row[key] === prev) {
      row[key] = next
    }
  })
}

async function updateUriPreview (uris = '') {
  const sanitized = splitTaskLinks(uris || '')
  const seen = new Set()
  const lines = []
  for (const u of sanitized) {
    if (!seen.has(u)) {
      seen.add(u)
      lines.push(u)
    }
  }
  const removed = sanitized.length - lines.length
  const joined = lines.join('\n')
  const currentJoined = (uris || '').trim().replace(/(?:\r\n|\r|\n)/g, '\n')
  if (joined !== currentJoined) {
    form.value.uris = joined
    if (removed > 0) {
      msg.info(t('task.remove-duplicate-links-message', { count: removed }))
    }
  }

  const existingMap = new Map()
  for (const task of parsedTasks.value) {
    if (task.url) {
      existingMap.set(task.url, task)
    }
  }

  const suggestedName = lines.length === 1 && form.value.out && typeof form.value.out === 'string' && form.value.out.trim()
    ? form.value.out.trim()
    : null

  if (suggestedName) {
    form.value.out = ''
  }

  const items = lines.map((u, i) => {
    if (suggestedName) {
      try {
        const url = decodeURI(u)
        const lastSlash = url.lastIndexOf('/')
        let name = lastSlash >= 0 ? url.substring(lastSlash + 1) : url
        if (name) {
          const qIdx = name.indexOf('?')
          const hIdx = name.indexOf('#')
          const cutIdx = [qIdx, hIdx].filter(i => i >= 0).sort((a, b) => a - b)[0]
          if (typeof cutIdx === 'number') {
            name = name.substring(0, cutIdx)
          }
        }
        const uniqueName = generateUniqueTaskNameFn(suggestedName)
        return {
          name: uniqueName,
          originalName: suggestedName,
          renamed: uniqueName !== suggestedName,
          sizeText: '-',
          editing: false,
          priority: 0,
          url: u,
          order: i
        }
      } catch (e) {
        const uniqueName = generateUniqueTaskNameFn(suggestedName)
        return {
          name: uniqueName,
          originalName: suggestedName,
          renamed: uniqueName !== suggestedName,
          sizeText: '-',
          editing: false,
          priority: 0,
          url: u,
          order: i
        }
      }
    }

    const existing = existingMap.get(u)
    if (existing) {
      const originalName = existing.originalName || existing.name || ''
      const uniqueName = generateUniqueTaskNameFn(existing.name)
      return {
        ...existing,
        name: uniqueName,
        originalName,
        renamed: uniqueName !== existing.name,
        order: i
      }
    }

    try {
      let name = ''
      if (u.toLowerCase().startsWith('ed2k://|file|')) {
        const parts = u.split('|')
        if (parts.length >= 3) {
          name = decodeURIComponent(parts[2])
        }
      } else if (isMagnetLink(u)) {
        // 磁力链接取 dn 作为任务名；没有 dn 时用 infoHash 前 8 位兜底，
        // 不能按普通 URL 截 '?' 之前——那会得到没有意义的 "magnet:"
        name = getMagnetDisplayName(u)
      } else {
        const url = decodeURI(u)
        const lastSlash = url.lastIndexOf('/')
        name = lastSlash >= 0 ? url.substring(lastSlash + 1) : url
        if (name) {
          const qIdx = name.indexOf('?')
          const hIdx = name.indexOf('#')
          const cutIdx = [qIdx, hIdx].filter(i => i >= 0).sort((a, b) => a - b)[0]
          if (typeof cutIdx === 'number') {
            name = name.substring(0, cutIdx)
          }
        }
      }
      const finalName = suggestedName || name || u
      const uniqueName = generateUniqueTaskNameFn(finalName)
      return {
        name: uniqueName,
        originalName: finalName,
        renamed: uniqueName !== finalName,
        sizeText: '-',
        editing: false,
        priority: 0,
        url: u,
        order: i
      }
    } catch (e) {
      const finalName = suggestedName || u
      const uniqueName = generateUniqueTaskNameFn(finalName)
      return {
        name: uniqueName,
        originalName: finalName,
        renamed: uniqueName !== finalName,
        sizeText: '-',
        editing: false,
        priority: 0,
        url: u,
        order: i
      }
    }
  })
  // 逐链接的 HLS 选项：新行默认跟随高级区的全局设置；已有行（上面的 `...existing`）
  // 保留用户单独改过的值，只有从未设过（undefined）时才补一个初值。
  items.forEach((it) => {
    if (it.hlsVariant === undefined) it.hlsVariant = form.value.hlsVariant || ''
    if (it.hlsWriteMode === undefined) it.hlsWriteMode = form.value.hlsWriteMode || ''
    // 磁力行：添加阶段核对已有数据（外部数据盘/旧任务留下的半成品），
    // 结果只用于表格展示，未检测完前不显示"校验中"
    if (isMagnetLink(it.url)) {
      if (it.btPreviewState === undefined) it.btPreviewState = 'idle'
      if (it.verifiedLength === undefined) it.verifiedLength = 0
      if (it.hasExistingData === undefined) it.hasExistingData = false
    }
  })
  parsedTasks.value = items
  items.forEach((it) => {
    if (isMagnetLink(it.url) && it.btPreviewState === 'idle') {
      startMagnetPreview(it.url)
    }
  })

  const newLines = lines.filter(u => !existingMap.has(u))
  if (newLines.length > 0) {
    await fetchUriSizes(lines)
  }

  if (keepTrailingNewline.value && lines.length > 0) {
    ensureTrailingNewlineAndCaret()
  }
}

// 添加阶段磁力"已验证"预览：同一链接只跑一轮；换目录会作废旧一轮。
const btPreviewTokens = new Map()
const btPreviewInflight = new Set()
let _btPreviewDirTimer = null

async function startMagnetPreview (url, force = false) {
  const key = `${form.value.dir || ''}\n${url}`
  if (!force && btPreviewInflight.has(key)) return
  const token = (btPreviewTokens.get(url) || 0) + 1
  btPreviewTokens.set(url, token)
  btPreviewInflight.add(key)
  const isCurrent = () => btPreviewTokens.get(url) === token
  const update = (state, res) => {
    if (!isCurrent()) return
    const row = parsedTasks.value.find(r => r && r.url === url)
    if (!row) return
    row.btPreviewState = state
    if (res) {
      row.hasExistingData = res.hasExistingData === true
      row.verifiedLength = Number(res.verifiedLength) || 0
      if (state === 'checking') {
        row.verifyPercent = Math.min(100, Math.max(0, Math.round((Number(res.progress) || 0) * 100)))
      }
      const total = Number(res.totalLength) || 0
      if (total > 0 && (!row.sizeText || row.sizeText === '-')) {
        row.sizeText = bytesToSize(total)
      }
    }
  }
  try {
    // 引擎逐片哈希可能持续较久：轮询到出结果为止（关闭弹窗/换目录即停）
    for (let i = 0; i < 1200; i++) {
      if (!isCurrent()) return
      const res = await api.previewBt({ magnet: url, dir: form.value.dir })
      if (!isCurrent()) return
      if (res && res.state === 'verifying') {
        update('checking')
        await new Promise(resolve => setTimeout(resolve, 500))
        continue
      }
      if (res && res.state === 'done' && res.hasMetadata) {
        update('done', res)
      } else {
        update('unknown', res)
      }
      return
    }
  } catch (e) {
    update('unknown')
  } finally {
    btPreviewInflight.delete(key)
  }
}

// 目录是"已有数据"的判定范围：改完（防抖）重新核对所有磁力行
watch(() => form.value.dir, () => {
  if (_btPreviewDirTimer) clearTimeout(_btPreviewDirTimer)
  _btPreviewDirTimer = setTimeout(() => {
    _btPreviewDirTimer = null
    parsedTasks.value.forEach((row) => {
      if (!isMagnetLink(row && row.url)) return
      row.btPreviewState = 'idle'
      row.verifiedLength = 0
      row.hasExistingData = false
    })
    parsedTasks.value.forEach((row) => {
      if (isMagnetLink(row && row.url)) startMagnetPreview(row.url, true)
    })
  }, 500)
})

async function fetchUriSizes (lines = []) {
  const buildHeaders = () => {
    const h = {}
    if (form.value.userAgent) h['User-Agent'] = form.value.userAgent
    if (form.value.referer) h.Referer = form.value.referer
    if (form.value.cookie) {
      const cookie = normalizeCookie(form.value.cookie)
      if (cookie) {
        h.Cookie = cookie
      }
    }
    if (form.value.authorization) h.Authorization = form.value.authorization
    h.Accept = '*/*'
    return h
  }
  const parseDisposition = (v) => {
    if (!v) return null
    const star = /filename\*=([^;]+)/i.exec(v)
    if (star && star[1]) {
      const part = star[1].trim()
      const m = /^([^']*)'[^']*'(.*)$/.exec(part)
      const name = m ? decodeURIComponent(m[2]) : decodeURIComponent(part)
      return name
    }
    const normal = /filename="?([^";]+)"?/i.exec(v)
    if (normal && normal[1]) return normal[1]
    return null
  }
  const updates = await Promise.all(lines.map(async (u, idx) => {
    // 磁力的大小由 BT 预览异步补上（拿到保存的元数据后才知道），
    // 这里不能回写 '-'，否则会把预览结果覆盖掉
    if (u.toLowerCase().startsWith('magnet:')) {
      return { idx, sizeText: null, dispName: null }
    }
    if (!/^https?:/i.test(u)) {
      if (u.toLowerCase().startsWith('ed2k://|file|')) {
        const parts = u.split('|')
        if (parts.length >= 4) {
          const size = parseInt(parts[3], 10)
          if (!isNaN(size) && size > 0) {
            return { idx, sizeText: bytesToSize(size), dispName: null }
          }
        }
      }
      return { idx, sizeText: '-', dispName: null }
    }
    const headers = buildHeaders()
    try {
      const res = await ipcRenderer.invoke('uri:fetch-size', { url: u, headers })
      let len = res && res.ok ? res.contentLength : ''
      let disp = res && res.ok ? parseDisposition(res.contentDisposition) : null
      if (!len || len === '0') {
        // HEAD/Range 都没拿到，返回 '-'
      }
      const sizeText = len ? bytesToSize(parseInt(len, 10)) : '-'
      return { idx, sizeText, dispName: disp }
    } catch (_) {
      return { idx, sizeText: '-', dispName: null }
    }
  }))
  updates.forEach(({ idx, sizeText, dispName }) => {
    if (parsedTasks.value[idx]) {
      if (sizeText !== null) {
        parsedTasks.value[idx].sizeText = sizeText
      }
      if (dispName) {
        parsedTasks.value[idx].name = dispName
      }
    }
  })
}

function updateTorrentPreview () {
  if (taskType.value !== 'torrent') {
    return
  }
  const selectComp = selectTorrent.value
  let items = []
  if (selectComp && Array.isArray(selectComp.files) && selectComp.files.length > 0) {
    items = selectComp.files.map(f => {
      const size = (typeof f.length === 'number') ? f.length : (typeof f.size === 'number' ? f.size : 0)
      return { name: f.path || f.name, sizeText: bytesToSize(size), editing: false }
    })
  }
  parsedTasks.value = items
}

function bytesToSize (n) {
  if (!n || n <= 0) return '-'
  return sharedBytesToSize(n, 1)
}

function generateUniqueTaskNameFn (name) {
  const list = taskList.value || []
  const existingNames = new Set(list.map(t => t.name))
  return generateUniqueTaskName(name, existingNames)
}

async function submitAddTaskRequest (kind, payload, meta = {}) {
  // IPC 结构化克隆不接受 Vue 响应式 Proxy：先转成纯对象
  const plainPayload = JSON.parse(JSON.stringify(payload || {}))
  const res = await ipcRenderer.invoke('add-task:submit', {
    kind,
    payload: plainPayload,
    showDownloading: !!meta.showDownloading,
    jumpTarget: meta.jumpTarget || 'downloading',
    startPaused: !!meta.startPaused
  })
  if (!res || !res.ok) {
    throw new Error((res && res.error) || 'add-task-failed')
  }
}

async function addTask (type, formData, meta = {}) {
  if (isUriLikeType(type)) {
    const payload = await buildUriPayload(formData)
    await submitAddTaskRequest('uri', payload, meta)
  } else if (type === ADD_TASK_TYPE.TORRENT) {
    const payload = buildTorrentPayload(formData)
    await submitAddTaskRequest('torrent', payload, meta)
  } else {
    throw new Error('add-task-unsupported-type')
  }
}

function currentSubmitMeta (options = {}) {
  const cfg = config.value || {}
  // 「稍后下载」创建后任务处于等待队列（暂停态），跳转目标固定为等待中
  return {
    // 是否跳转到下载页只由偏好设置里的全局选项决定，新建任务弹窗不再单独覆盖
    showDownloading: !!cfg.newTaskShowDownloading,
    jumpTarget: options.startPaused
      ? 'waiting'
      : (form.value.newTaskJumpTarget || cfg.newTaskJumpTarget || 'downloading'),
    startPaused: !!options.startPaused
  }
}

async function submitForm (options = {}) {
  // SFTP：地址由表单拼，密码走逐任务选项（不进 URL）。校验失败时把字段级
  // 原因直接弹出来，不做静默忽略。
  if (isSftpMode.value) {
    let payload = null
    try {
      payload = buildSftpPayload(form.value)
    } catch (err) {
      msg.error(t(err.message))
      return
    }
    try {
      await submitAddTaskRequest('uri', payload, currentSubmitMeta(options))
      form.value.sftpPassword = ''
      handleClose()
    } catch (err) {
      msg.error(t(err.message))
    }
    return
  }

  const valid = await new Promise(resolve => {
    taskFormRef.value.validate(v => resolve(v))
  })
  if (!valid) {
    return
  }

  try {
    if (isUriLikeType(taskType.value) && parsedTasks.value.length > 0) {
      const buckets = {}
      const prios = []
      parsedTasks.value.forEach(item => {
        const p = Number(item.priority) || 0
        if (!buckets[p]) {
          buckets[p] = []
          prios.push(p)
        }
        buckets[p].push(item)
      })
      prios.sort((a, b) => b - a)
      const ordered = []
      let remaining = parsedTasks.value.length
      const indices = prios.map(() => 0)
      while (remaining > 0) {
        for (let i = 0; i < prios.length; i++) {
          const p = prios[i]
          const arr = buckets[p]
          const idx = indices[i]
          if (idx < arr.length) {
            ordered.push(arr[idx])
            indices[i] = idx + 1
            remaining--
            if (remaining <= 0) break
          }
        }
      }
      form.value.customOuts = ordered.map(i => i.name)
      // 逐链接 HLS 选项按同一顺序回填（`buildUriPayload` 按 uri 下标取用；
      // 非 M3U8 行留空 → 该任务不下发这两个选项）
      form.value.customHlsVariants = ordered.map(i => (isHlsManifestUri(i.url) ? (i.hlsVariant || '') : ''))
      form.value.customHlsWriteModes = ordered.map(i => (isHlsManifestUri(i.url) ? (i.hlsWriteMode || '') : ''))
      const urisOrdered = ordered.map(i => i.url)
      form.value.uris = urisOrdered.join('\n')
      form.value.priorities = ordered.map(i => Number(i.priority) || 0)
    }
    await addTask(taskType.value, form.value, currentSubmitMeta(options))
    handleClose()
  } catch (err) {
    msg.error(t(err.message))
  }
}
</script>

<style lang="scss">
.add-task-primary-input-wrap {
  position: relative;
  padding-top: 38px;
  padding-bottom: 0;
  width: 100%;

  /* 导航已移入顶部标题栏：不再为左上角滑块预留高度 */
  &.has-titlebar-nav {
    padding-top: 0;
  }

  .add-task-content-pane {
    min-height: 120px;
    width: 100%;

    /* 种子模式下文件表格底部与存储路径之间的间距 */
    .selective-torrent {
      .mo-task-files {
        .file-filters {
          margin-bottom: 12px;
        }
      }
    }
  }

  .el-textarea__inner,
  .el-upload-dragger {
    /* 与新建任务弹窗内的按钮/选择框/输入框统一圆角 */
    border-radius: var(--add-task-control-radius, 6px) !important;
    background: transparent !important;
  }

  .el-textarea__inner {
    padding-left: 12px;
    min-height: 120px;
  }
}

.add-task-dialog .el-form > .el-form-item:first-child {
  margin-bottom: 0 !important;
}

/* 「高级选项」在 SFTP / 文件传输下不可点：Element Plus 的禁用色在深色主题里
   和正常态太接近，补一个透明度让它一眼看出是灰的 */
.add-task-dialog .chk.is-disabled {
  opacity: 0.45;
}

/* SFTP 表单：两列一行（主机 + 端口、用户名 + 密码），路径与文件名各占一行。
   输入框上方的小标签只做字段说明，不与下面的「保存目录」抢视觉。 */
.add-task-content-pane.sftp-panel {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-height: 0;
  padding: 2px 0 0;
  /* 首项 form-item 的底部间距为 0，SFTP 面板自身补上与「存储路径」的间距 */
  margin-bottom: 14px;
}

.sftp-panel .sftp-row {
  display: flex;
  gap: 10px;
}

.sftp-panel .sftp-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

.sftp-panel .sftp-field--grow {
  flex: 1 1 0;
}

.sftp-panel .sftp-field--port {
  flex: 0 0 92px;
}

.sftp-panel .sftp-field--port .el-input__inner {
  text-align: center;
}

.sftp-panel .sftp-label {
  font-size: 12px;
  line-height: 1;
  /* 与「高级选项」及常规表单标签同一档文字色，不再使用更淡的次级色 */
  color: var(--lc-text-regular, #3d4d5c);
}

.sftp-panel .sftp-server-control {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.sftp-panel .sftp-server-picker {
  flex: 1 1 0;
  min-width: 0;
}

.sftp-panel .sftp-server-save {
  flex: 0 0 auto;
}

/* 保存常用服务器弹窗：连接摘要与安全提示 */
.save-item-dialog-meta {
  width: 100%;
  margin-top: 10px;
  padding: 8px 10px;
  box-sizing: border-box;
  border-radius: var(--add-task-control-radius, 6px);
  background-color: var(--lc-table-hover-bg, #f5f7fa);
  line-height: 1.5;
}

.save-item-dialog-meta__primary {
  font-size: 12px;
  color: var(--lc-text-regular, #606266);
  word-break: break-all;
}

.save-item-dialog-meta__hint {
  margin-top: 2px;
  font-size: 12px;
  color: var(--lc-text-secondary, #909399);
}

/* 新建任务关联弹窗（append-to-body 挂到 body，不在 .add-task-dialog 内）：
   输入框/按钮同样统一 4px 圆角 */
.save-advanced-preset-dialog,
.save-sftp-server-dialog {
  .el-button {
    border-radius: var(--add-task-control-radius, 6px);
  }

  .el-input__wrapper,
  .el-input__inner,
  .el-textarea__inner {
    border-radius: var(--add-task-control-radius, 6px);
  }
}

.add-task-type-floating__bar {
  position: absolute;
  top: 0;
  left: 0;
  z-index: 1;
  display: flex;
  align-items: center;

  /* 移入自定义标题栏：脱离表单定位，撑满标题栏高度 */
  &.is-titlebar-nav {
    position: static;
    height: 100%;
    z-index: auto;
  }
}

/* 自定义标题栏内的任务类型导航：仅文字 + 唯一滑动横杠表示选中，选中文字高亮 */
.add-task-type-tabs {
  position: relative;
  display: flex;
  align-items: stretch;
  height: 100%;
  gap: 22px;
}

.add-task-type-tab {
  position: relative;
  z-index: 1;
  display: inline-flex;
  align-items: center;
  height: 100%;
  padding: 0 2px;
  border: none;
  background: transparent;
  color: var(--lc-text-secondary, #909399);
  font-family: inherit;
  font-size: 13px;
  font-weight: 500;
  line-height: 1;
  white-space: nowrap;
  cursor: pointer;
  transition: color 0.18s ease;

  &:hover {
    color: var(--lc-text-primary, #303133);
  }

  &.is-active {
    color: var(--lc-color-primary);
    font-weight: 600;
  }

  &:focus-visible {
    outline: 2px solid var(--lc-color-primary);
    outline-offset: -6px;
    border-radius: var(--add-task-control-radius, 7px);
  }
}

/* 高亮横杠：单一元素，通过 translate3d + width 过渡平滑滑向选中项 */
.add-task-type-tab-indicator {
  position: absolute;
  left: 0;
  bottom: 0;
  z-index: 2;
  height: 2px;
  border-radius: 2px 2px 0 0;
  background-color: var(--lc-color-primary);
  pointer-events: none;
  will-change: transform, width;
  transition: transform 0.24s cubic-bezier(0.4, 0, 0.2, 1),
              width 0.24s cubic-bezier(0.4, 0, 0.2, 1),
              opacity 0.15s ease;
}

/* 新建任务分类切换滑块：项内边距加大 */
.task-type-slider .lc-segmented__item {
  padding: 0 20px;
}

/* 新建任务弹窗及其关联弹窗（append-to-body）内按钮/选择框/输入框统一圆角 */
.add-task-dialog,
.save-advanced-preset-dialog,
.save-sftp-server-dialog {
  --add-task-control-radius: 7px;
}

.add-task-dialog {
  display: flex;
  flex-direction: column;
  flex: 1 1 auto;
  min-width: 0;
  min-height: 0;
  width: 100%;
  height: 100%;
  box-sizing: border-box;
  overflow: hidden;
  background: var(--lc-bg-dialog, #ffffff);
  color: var(--lc-dialog-text, #606266);

  /* 顶部/底部整体留白：在收紧基础上适度放宽上下间距，窗口高度由页面量出后自适应。
     水平内边距下沉到滚动容器自身，使滚动容器横跨整窗、
     高级选项分隔横线能一直延伸到窗口右缘 */
  padding: 12px 0 14px;

  .add-task-dialog__scroll {
    /* 撑满窗口剩余高度，内容超高时在这里滚动（页脚固定可见） */
    flex: 1 1 auto;
    min-height: 0;
    overflow-y: auto;
    /* 竖向滚动条出现后表格宽度会残留旧值（比容器宽 6px），直接禁止横向滚动 */
    overflow-x: hidden;
    padding: 4px 16px 6px;
  }

  .el-button {
    border-radius: var(--add-task-control-radius, 6px);
  }

  /* 新建任务弹窗内的输入框/选择框统一圆角（与常用服务器选择框一致） */
  .el-input__wrapper,
  .el-select__wrapper,
  .el-input__inner,
  .el-textarea__inner {
    border-radius: var(--add-task-control-radius, 6px);
  }

  /* 高级选项里的预设 / 清晰度 / 落盘方式选择框同样走统一圆角 */
  .lc-extend-select:not(.parsed-inline-select) > .lc-extend-select__head {
    border-radius: var(--add-task-control-radius, 6px);
  }

  /* 确保输入框/输入框组在窗内占满可用宽度 */
  .el-form-item__content {
    .el-input,
    .el-textarea,
    .el-input-group,
    .el-input-number {
      width: 100%;
    }
  }

  /* 已解析链接预览：一个 1px 圆角边框包住表格，容器高度完全跟随表格内容。
     注意：TaskTrackers / TaskPeers / TaskEd2kSources 的 <style> 不是 scoped，
     它们给全局 .mo-table-wrapper 设了 flex:1 / min-height:200px /
     position:relative —— 会污染到这里：行数少时容器被撑到 200px，底部留出
     一大片空白并把弹窗顶高。所以下面必须显式重置这几个属性。 */
  .parsed-preview {
    margin-top: 0;
    margin-bottom: 16px;

    .mo-table-wrapper {
      flex: none;
      position: static;
      min-height: 0;
      box-sizing: border-box;
      padding: 0;
      border: 1px solid var(--lc-border-base);
      border-radius: 8px;
      overflow: hidden;
    }

    .el-table.mo-parsed-table {
      border: none !important;

      /* 表格自己画的边框线全部去掉：底边线（.el-table__inner-wrapper::before）
         会和容器边框叠成双线，其余是 EP 的默认边框残留 */
      &::before,
      &::after,
      .el-table__inner-wrapper::before,
      .el-table__inner-wrapper::after,
      .el-table--border::after,
      .el-table--group::after {
        display: none !important;
      }

      /* 竖向滚动条占位列：去掉，否则表头右侧多出一条空列 */
      th.gutter,
      colgroup.gutter,
      .el-table__header colgroup col[name="gutter"] {
        display: none !important;
        width: 0 !important;
      }

      /* 列宽已随弹窗宽度分配（见各列 min-width），禁用横向滚动 */
      .el-scrollbar__wrap,
      .el-table__body-wrapper {
        overflow-x: hidden !important;
      }

      th.el-table__cell {
        background-color: transparent !important;
        border-bottom: none !important;

        .cell {
          white-space: nowrap !important;
          overflow: hidden !important;
          text-overflow: ellipsis !important;
        }
      }

      /* 单元格左右内边距：表头与数据行保持一致 */
      .cell {
        padding-left: 6px !important;
        padding-right: 6px !important;
      }

      .mo-parsed-text {
        display: block;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      /* 该链接不适用这一列（例如普通 HTTP 地址没有 HLS 清晰度/落盘方式） */
      .mo-parsed-empty {
        color: var(--el-text-color-placeholder, #a8abb2);
      }

      /* 行分隔线（底部横杠）：两侧各内收 6px（与单元格左右内边距一致，恰好覆盖
         全部选项文字范围），由每个 td 的 ::after 拼接成整行线，最后一行不画 */
      td.el-table__cell {
        position: relative;
        border-bottom: none !important;

        &::after {
          content: '';
          position: absolute;
          left: 0;
          right: 0;
          bottom: 0;
          height: 1px;
          background-color: var(--lc-border-base);
          pointer-events: none;
        }

        &:first-child::after {
          left: 6px;
        }

        &:last-child::after {
          right: 6px;
        }
      }

      .el-table__row:last-child td.el-table__cell::after {
        display: none;
      }

      /* 表格内嵌选择框（清晰度 / 落盘方式 / 优先性）：无边框，只显示文字 + 右侧箭头；
         展开时箭头旋转指向上 */
      .parsed-inline-select {
        width: 64px;
        height: 24px;

        .lc-extend-select__head {
          height: 24px;
          padding: 0;
          border: none !important;
          border-radius: 0;
          background-color: transparent !important;
          justify-content: flex-start;
          color: var(--lc-text-regular, #606266);
          transition: color 0.15s ease;

          &:hover {
            border-color: transparent !important;
            color: var(--lc-color-primary);
          }
        }

        &.is-open .lc-extend-select__head,
        &:hover .lc-extend-select__head {
          color: var(--lc-color-primary);
        }

        .lc-extend-select__label {
          flex: 0 1 auto;
          text-align: left;

          &.is-placeholder {
            color: var(--lc-text-regular, #606266);
            opacity: 1;
          }
        }

        .lc-extend-select__caret {
          flex-shrink: 0;
          margin-left: 4px;
          color: var(--lc-text-secondary, #909399);
          transition: transform 0.2s ease, color 0.15s ease;
        }

        &.is-open .lc-extend-select__caret,
        &:hover .lc-extend-select__caret {
          color: var(--lc-color-primary);
        }

        /* 无论向下还是向上展开，展开后箭头一律朝上（覆盖 is-drop-top 的复位） */
        &.is-open .lc-extend-select__caret {
          transform: rotate(180deg);
        }
      }

      /* 最右侧优先性列：沿用无边框样式，仅改为右对齐 */
      .parsed-priority-cell {
        display: flex;
        align-items: center;
        justify-content: flex-end;
        width: 100%;

        .parsed-priority-select {
          width: 72px;

          .lc-extend-select__head {
            justify-content: flex-end;
          }

          .lc-extend-select__label {
            text-align: right;
          }
        }
      }

      /* 数据行固定 32px 高，行间用 td 的下边框分隔，最后一行不画 */
      .el-table__row {
        height: 32px !important;

        td {
          padding: 0 !important;

          .cell {
            line-height: 32px !important;
            height: 32px !important;
            display: flex;
            align-items: center;
            padding-top: 0 !important;
            padding-bottom: 0 !important;
            padding-left: 6px !important;
            padding-right: 6px !important;
            white-space: nowrap !important;
            overflow: hidden !important;
            text-overflow: ellipsis !important;
          }

          &.is-right .cell {
            justify-content: flex-end;
            text-align: right;
          }

          &.is-center .cell {
            justify-content: center;
            text-align: center;
          }
        }
      }

      .el-table__body tr:last-child td {
        border-bottom: none !important;
      }
    }
  }
  .el-input-number.el-input-number--mini {
    width: 100%;
  }
  /* 表单项标题左对齐：与顶部输入框（链接输入区）最左侧上下对齐。
     EP 2.8 el-form-item__label 默认 display:flex + justify-content:flex-end
     （label-position: right），flex 布局下 text-align 失效，必须改 justify-content */
  .el-form-item__label {
    justify-content: flex-start;
  }
  .dialog-footer {
    position: relative;
    display: flex;
    align-items: center;
    min-height: 40px;
    /* 弹窗水平内边距已下沉到滚动容器，页脚自行保留左右内边距 */
    padding-left: 20px;
    padding-right: 16px;
  /* 高级选项整体（含禁用时的悬停提示触发器）保持单行不收缩 */
  .advanced-option-tip {
    flex: 0 0 auto;
  }
  .chk {
    flex: 0 0 auto;
    line-height: 28px;
    &.el-checkbox {
      /* 勾选框 16px（默认 14px 略小、18px 偏大）；
         对勾用 50%/50% + translate 定位并覆盖 checked 态 transform，保证视觉居中 */
      .el-checkbox__inner {
        width: 16px;
        height: 16px;
        border-radius: 4px;

        &::after {
          width: 4px;
          height: 8px;
          left: 50%;
          top: 44%;
          transform: translate(-50%, -50%) rotate(45deg) scaleY(0);
          transform-origin: center;
        }
      }
      &.is-checked .el-checkbox__inner::after,
      .el-checkbox__input.is-checked .el-checkbox__inner::after {
        transform: translate(-50%, -50%) rotate(45deg) scaleY(1);
      }
      .el-checkbox__label {
        display: inline-flex;
        align-items: center;
        padding-left: 6px;
        font-size: 13px;
        line-height: 16px;
        color: var(--lc-text-regular, #606266);
      }
      &.is-checked .el-checkbox__label {
        color: var(--lc-text-regular, #606266);
      }
    }
  }
  /* 页脚区域分隔线：上/下留白由页脚高度自然形成 */
  .dialog-footer__divider {
    flex: 0 0 auto;
    width: 1px;
    height: 14px;
    margin: 0 12px;
    border-radius: 1px;
    background-color: var(--lc-border-base, #dcdfe6);
  }
  /* 「存储路径」标题：与路径文字/箭头同属一个点击区域，样式和左侧「高级选项」一致 */
  .save-path-picker__label {
    flex: 0 0 auto;
    font-size: 13px;
    line-height: 16px;
    color: inherit;
    white-space: nowrap;
    user-select: none;
  }
  /* 存储路径：标题 + 路径文字 + 箭头一体；点击打开目录选择框，悬停仅文字整体高亮 */
  .save-path-picker {
    display: inline-flex;
    align-items: center;
    flex: 0 1 auto;
    min-width: 0;
    /* 为右侧绝对定位的下载按钮组留出空间 */
    margin-right: 102px;
    height: 28px;
    cursor: pointer;

    .mo-history-directory {
      display: inline-flex;
      align-items: center;
      min-width: 0;
      max-width: 100%;
      height: 100%;

      .mo-history-trigger.has-custom-trigger {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        max-width: 100%;
        min-width: 0;
        height: 100%;
        padding: 0;
        border-radius: 0;
        background: transparent;
        color: var(--lc-text-regular, #606266);
        font-size: 13px;
        line-height: 16px;
        cursor: pointer;
        transition: color 0.15s ease;

        &:hover {
          background: transparent;
          color: var(--lc-color-primary);
        }
      }
    }

    &__text {
      flex: 0 1 auto;
      min-width: 0;
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
      color: inherit;
    }

    &__arrow {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex: 0 0 auto;
      height: 16px;
      line-height: 1;
      color: inherit;

      .mo-icon {
        display: block;
      }
    }
  }
  }
  /* 提交（下载）+ 稍后下载（图标）共用一个主色底，右侧图标按钮与提交按钮
     之间用一条上下留空的竖线划分 */
  .dialog-submit-group {
    position: absolute;
    /* 页脚横跨整窗，绝对定位需自行让出右内边距（与滚动内容右缘对齐） */
    right: 16px;
    bottom: 4px;
    display: inline-flex;
    align-items: stretch;
    height: 28px;
    border-radius: var(--add-task-control-radius, 6px);
    overflow: hidden;
    background-color: var(--el-color-primary);

    .lc-hover-tip__trigger {
      display: inline-flex;
      align-items: stretch;
      height: 100%;
    }

    .dialog-submit-btn,
    .dialog-later-btn {
      position: static;
      height: 28px;
      margin: 0;
      padding: 0;
      border: none !important;
      border-radius: 0 !important;
      background-color: transparent !important;
      color: #fff !important;
      box-shadow: none !important;
      transition: background-color 0.16s ease;

      &:hover,
      &:focus-visible {
        background-color: rgba(255, 255, 255, 0.16) !important;
        color: #fff !important;
      }
      &:active {
        background-color: rgba(255, 255, 255, 0.24) !important;
      }
    }

    .dialog-submit-btn {
      padding: 0 16px;
    }

    .dialog-later-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 32px;
      box-sizing: border-box;
    }

    .dialog-submit-divider {
      align-self: center;
      flex-shrink: 0;
      width: 1px;
      height: 14px;
      background-color: rgba(255, 255, 255, 0.42);
    }
  }
}

.task-advanced-options {
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin-bottom: 14px;

  /* 存储路径与高级选项预设之间的分隔横线：左端对齐两项标题首字（内容区左缘），
     右端伸出内容区到窗口右缘；展开高级选项时从右侧向左生长出来 */
  .adv-divider {
    display: block;
    height: 1px;
    /* 补偿滚动容器右侧 16px 内边距，顶到窗口右缘（超出部分被 scroll 容器裁掉） */
    margin-right: -16px;
    background: var(--lc-border-base, #d3dde6);
    transform-origin: right center;
    animation: adv-divider-grow 0.32s cubic-bezier(0.22, 1, 0.36, 1) both;
  }

  .adv-field {
    display: flex;
    flex-direction: column;
    gap: 5px;
    min-width: 0;
  }

  .adv-field--full {
    grid-column: 1 / -1;
  }

  .adv-label {
    font-size: 12px;
    line-height: 16px;
    /* 与 el-form-item 标签（如「存储路径」）保持同一颜色 */
    color: var(--el-text-color-regular, #606266);
  }

  .adv-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px 14px;
  }

  /* 单任务限速：数值输入框 + 单位选择框并排，单位框高度跟随输入框 */
  .adv-limit-row {
    display: flex;
    align-items: stretch;
    gap: 6px;

    > .el-input {
      flex: 1 1 0;
      width: auto;
      min-width: 0;
    }

    .adv-unit-select {
      flex: 0 0 80px;
      width: 80px;
      height: auto;
      align-self: stretch;

      .lc-extend-select__head {
        height: 100%;
        padding: 0 8px;
      }
    }
  }

  .adv-preset-row {
    display: flex;
    align-items: center;
    gap: 8px;

    > :first-child {
      flex: 1 1 0;
      min-width: 0;
    }
  }

  .preset-actions {
    display: flex;
    flex-direction: row;
    justify-content: flex-end;
    align-items: center;
    gap: 6px;
    flex-wrap: nowrap;
    flex: 0 0 auto;

    .el-button {
      border-radius: var(--add-task-control-radius, 6px);
    }
  }

  .el-input,
  .el-textarea {
    width: 100%;
  }
}

.theme-dark .add-task-dialog .parsed-preview {
  .mo-table-wrapper {
    border-color: var(--lc-border-base) !important;
    background-color: var(--lc-task-item-bg) !important;
  }
  .el-table.mo-parsed-table {
    background-color: transparent !important;
    color: var(--lc-text-regular) !important;
    .el-table__inner-wrapper {
      background-color: transparent !important;
    }
    .el-table__header-wrapper,
    .el-table__body-wrapper,
    .el-table__footer-wrapper {
      background-color: transparent !important;
    }
    .el-table__header,
    .el-table__body,
    .el-table__footer {
      background-color: transparent !important;
    }
    .el-table__row {
      background-color: transparent !important;
    }
    th.el-table__cell {
      background-color: transparent !important;
      color: var(--lc-text-secondary) !important;
      border-bottom: none !important;
    }
    // 悬停高亮：强制覆盖 Element UI 默认白色背景
    .el-table__body tr:hover > td,
    .el-table__body tr:hover > td.el-table__cell,
    .el-table--enable-row-hover .el-table__body tr:hover > td {
      background-color: var(--lc-table-hover-bg) !important;
    }
    td.el-table__cell {
      background-color: transparent !important;
      color: var(--lc-text-regular) !important;
      border-bottom: none !important;

      /* 行分隔线靠上面的 ::after（两侧内收 10px），深色下沿用同一变量色 */
      &::after {
        background-color: var(--lc-border-base) !important;
      }
    }
    .el-table__empty-block {
      background-color: transparent !important;
    }
    .el-table__empty-text {
      color: var(--lc-text-placeholder) !important;
    }
    .el-checkbox__inner {
      background-color: var(--lc-bg-input) !important;
      border-color: var(--lc-border-base) !important;
    }
  }
}

@keyframes adv-divider-grow {
  from {
    transform: scaleX(0);
    opacity: 0.4;
  }
  to {
    transform: scaleX(1);
    opacity: 1;
  }
}

.theme-dark .add-task-dialog .mo-task-files {
  .mo-table-wrapper {
    border-color: var(--lc-border-base);
  }
  .el-table th.gutter {
    display: none !important;
    border-bottom: none !important;
  }
}
</style>
