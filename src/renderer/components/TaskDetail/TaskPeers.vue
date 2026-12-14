<template>
  <div class="mo-task-peers">
    <div class="mo-best-peer" v-if="bestPeer">
      <div class="best-peer-label">{{ t('task.best-peer') }}</div>
      <div class="best-peer-info">
        <div class="best-peer-item">
          <span class="best-peer-key">{{ t('task.task-peer-host') }}:</span>
          <span class="best-peer-value">{{ bestPeer.ip }}:{{ bestPeer.port }}</span>
        </div>
        <div class="best-peer-item">
          <span class="best-peer-key">{{ t('task.task-peer-location') }}:</span>
          <span class="best-peer-value">
            <span
              v-if="getPeerCountryCode(bestPeer.ip)"
              :class="getPeerCountryClass(bestPeer.ip)"
            ></span>
            {{ getPeerLocation(bestPeer.ip) }}
          </span>
        </div>
        <div class="best-peer-item">
          <span class="best-peer-key">{{ t('task.task-peer-client') }}:</span>
          <span class="best-peer-value">{{ renderPeerClient(bestPeer) }}</span>
        </div>
        <div class="best-peer-item">
          <span class="best-peer-key">{{ t('task.task-peer-progress') }}:</span>
          <span class="best-peer-value">{{ bitfieldToPercent(bestPeer.bitfield, false, peerNumPieces) }}%</span>
        </div>
        <div class="best-peer-item">
          <span class="best-peer-key">{{ t('task.task-peer-upload-speed') }}:</span>
          <span class="best-peer-value">{{ bytesToSize(bestPeer.uploadSpeed) }}/s</span>
        </div>
        <div class="best-peer-item">
          <span class="best-peer-key">{{ t('task.task-peer-download-speed') }}:</span>
          <span class="best-peer-value">{{ bytesToSize(bestPeer.downloadSpeed) }}/s</span>
        </div>
      </div>
    </div>
    <div class="mo-table-wrapper" ref="tableWrapper" @contextmenu.prevent="handleTableContextMenu">
      <el-table
        ref="peerTable"
        class="mo-peer-table"
        size="small"
        :data="groupedPeers"
        :height="tableHeight"
        row-key="id"
        :expand-row-keys="expandedGroupKeys"
        :tree-props="{children: 'children', hasChildren: 'hasChildren'}"
        :span-method="handleSpanMethod"
        :row-class-name="rowClassNameFn"
        @sort-change="handleSortChange"
        @expand-change="handleExpandChange"
        @row-click="handleRowClick"
        @row-contextmenu="handleRowContextMenu"
      >
        <el-table-column
          :label="t('task.task-peer-host')"
          prop="ip"
          sortable="custom"
          min-width="140">
          <template #default="scope">
            <template v-if="scope.row.isGroup">
              <span class="mo-peer-group-label">{{ scope.row.groupLabel }}</span>
            </template>
            <template v-else>
              <!-- 所有peer都显示IP:Port格式，保持一致；封禁条目按 IP 记录，
                   无端口时只显示 IP（否则会渲染出 "1.2.3.4:"） -->
              <mo-hover-tip effect="dark" :content="scope.row.port ? `${scope.row.ip}:${scope.row.port}` : `${scope.row.ip}`" placement="top" :open-delay="300" :disabled="!getOverflow(scope.row, 'host') || !scope.row.ip">
                <span class="mo-peer-text" data-field="host" :data-row-id="scope.row.id" :class="{ 'is-truncated': getOverflow(scope.row, 'host') }" @mouseenter="handleTextOverflow($event, scope.row, 'host')">{{ scope.row.port ? `${scope.row.ip}:${scope.row.port}` : scope.row.ip }}</span>
              </mo-hover-tip>
            </template>
          </template>
        </el-table-column>
        <el-table-column
          :label="t('task.task-peer-location')"
          prop="ip"
          sortable="custom"
          min-width="100">
          <template #default="scope">
            <mo-hover-tip effect="dark" :content="getPeerLocation(scope.row.ip)" placement="top" :open-delay="300" :disabled="!getOverflow(scope.row, 'location') || !getPeerLocation(scope.row.ip) || getPeerLocation(scope.row.ip) === '-'">
              <span class="mo-peer-location">
                <span
                  v-if="getPeerCountryCode(scope.row.ip)"
                  :class="getPeerCountryClass(scope.row.ip)"
                ></span>
                <span class="mo-peer-text" data-field="location" :data-row-id="scope.row.id" :class="{ 'is-truncated': getOverflow(scope.row, 'location') }" @mouseenter="handleTextOverflow($event, scope.row, 'location')">{{ getPeerLocation(scope.row.ip) }}</span>
              </span>
            </mo-hover-tip>
          </template>
        </el-table-column>
        <el-table-column
          :label="t('task.task-peer-client')"
          prop="peerId"
          sortable="custom"
          min-width="125">
          <template #default="scope">
            <mo-hover-tip effect="dark" :content="getOverflow(scope.row, 'client') ? `${renderPeerClient(scope.row)} / ${getPeerIdPrefix(scope.row)}` : getPeerIdPrefix(scope.row)" placement="top" :open-delay="300" :disabled="!getPeerIdPrefix(scope.row)">
              <span class="mo-peer-text" data-field="client" :data-row-id="scope.row.id" :class="{ 'is-truncated': getOverflow(scope.row, 'client') }" @mouseenter="handleTextOverflow($event, scope.row, 'client')">{{ renderPeerClient(scope.row) }}</span>
            </mo-hover-tip>
          </template>
        </el-table-column>
        <el-table-column
          :label="t('task.task-peer-connection-time')"
          prop="connectionTime"
          sortable="custom"
          min-width="120">
          <template #default="scope">
            <template v-if="scope.row.status === 'banned'">
              <!-- remainingTime 0 = 永久封禁，直接显示「永久」而非 0s -->
              <span style="color: #f56c6c;">{{ scope.row.remainingTime > 0 ? formatDuration(scope.row.remainingTime) : t('task.ban-duration-forever') }}</span>
            </template>
            <template v-else-if="scope.row.status === 'attempting'">
              <span style="color: #909399;">{{ t('task.peer-status-attempting') }}</span>
            </template>
            <template v-else-if="scope.row.status === 'disconnected'">
              -
            </template>
            <template v-else>
              {{ formatDuration(scope.row.connectionTime) || '-' }}
            </template>
          </template>
        </el-table-column>
        <el-table-column
          :label="t('task.task-peer-status')"
          prop="status"
          sortable="custom"
          min-width="120">
          <template #default="scope">
            <!-- 分组行默认只展开「已连接」，已封禁组是收起的一行：以前状态列
                 只是 "-"，悬停没有任何提示，看不出封禁原因（用户报的形态）。
                 这里按原因聚合一句话（"空闲 ×8，坏数据 ×2"）放进悬停提示。 -->
            <template v-if="scope.row.isGroup">
              <mo-hover-tip
                v-if="scope.row.id === 'group-banned' && getGroupBanReasonText(scope.row)"
                effect="dark"
                :content="getGroupBanReasonText(scope.row)"
                placement="top"
                :open-delay="200">
                <span class="mo-peer-text" style="color: #F56C6C;">{{ t('task.peer-status-banned') }}</span>
              </mo-hover-tip>
              <template v-else>-</template>
            </template>
            <template v-else-if="scope.row.status === 'disconnected'">
              <mo-hover-tip effect="dark" :content="getPeerFailureDetailText(scope.row)" placement="top" :open-delay="300" :disabled="!getPeerFailureDetailText(scope.row)">
                <span class="mo-peer-text" data-field="status" :data-row-id="scope.row.id" :class="{ 'is-truncated': getOverflow(scope.row, 'status') }" @mouseenter="handleTextOverflow($event, scope.row, 'status')">{{ getPeerFailureSummaryText(scope.row) }}</span>
              </mo-hover-tip>
            </template>
            <!-- 已封禁：悬停状态即可看到封禁原因（用户要求加回来） -->
            <template v-else-if="scope.row.status === 'banned'">
              <mo-hover-tip effect="dark" :content="getBanReasonText(scope.row)" placement="top" :open-delay="200" :disabled="!getBanReasonText(scope.row)">
                <span class="mo-peer-text" data-field="status" :data-row-id="scope.row.id" style="color: #F56C6C;">{{ getPeerStatusShort(scope.row) }}</span>
              </mo-hover-tip>
            </template>
            <template v-else>
              {{ getPeerStatusShort(scope.row) }}
            </template>
          </template>
        </el-table-column>
        <el-table-column
          :label="t('task.task-peer-protocol')"
          prop="protocol"
          sortable="custom"
          width="110">
          <template #default="scope">
            {{ getPeerProtocol(scope.row) }}
          </template>
        </el-table-column>
        <el-table-column
          :label="t('task.task-peer-encryption')"
          prop="encrypted"
          sortable="custom"
          width="90">
          <template #default="scope">
            <template v-if="scope.row.isGroup">
              -
            </template>
            <template v-else>
              {{ getPeerEncryption(scope.row) }}
            </template>
          </template>
        </el-table-column>
        <el-table-column
          :label="t('task.task-peer-source')"
          prop="source"
          sortable="custom"
          width="90">
          <template #default="scope">
            <template v-if="scope.row.isGroup">
              -
            </template>
            <template v-else-if="scope.row.engineStatus === 'banned'">
              <mo-hover-tip effect="dark" :content="getBanReasonText(scope.row)" placement="top" :open-delay="300" :disabled="!getOverflow(scope.row, 'source') || !getBanReasonText(scope.row)">
                <span class="mo-peer-text" data-field="source" :data-row-id="scope.row.id" :class="{ 'is-truncated': getOverflow(scope.row, 'source') }" :style="{ color: '#F56C6C' }" @mouseenter="handleTextOverflow($event, scope.row, 'source')">{{ getPeerSource(scope.row) }}</span>
              </mo-hover-tip>
            </template>
            <template v-else>
              {{ getPeerSource(scope.row) }}
            </template>
          </template>
        </el-table-column>
        <el-table-column
          :label="t('task.task-peer-downloaded')"
          prop="downloadLength"
          sortable="custom"
          align="right"
          width="110">
          <template #default="scope">
            {{ bytesToSize(scope.row.downloadLength) }}
          </template>
        </el-table-column>
        <el-table-column
          :label="t('task.task-peer-progress')"
          prop="bitfield"
          sortable="custom"
          align="right"
          width="90">
          <template #default="scope">
            {{ bitfieldToPercent(scope.row.bitfield, true, peerNumPieces) }}%
          </template>
        </el-table-column>
        <el-table-column
          :label="t('task.task-peer-upload-speed')"
          prop="uploadSpeed"
          sortable="custom"
          align="right"
          width="110">
          <template #default="scope">
            {{ bytesToSize(scope.row.uploadSpeed) }}/s
          </template>
        </el-table-column>
        <el-table-column
          :label="t('task.task-peer-download-speed')"
          prop="downloadSpeed"
          sortable="custom"
          align="right"
          width="110">
          <template #default="scope">
            {{ bytesToSize(scope.row.downloadSpeed) }}/s
          </template>
        </el-table-column>
      </el-table>
    </div>
    <!-- 右键菜单 -->
    <div
      v-show="contextMenuVisible"
      class="mo-peer-context-menu"
      :style="{ left: contextMenuX + 'px', top: contextMenuY + 'px' }"
    >
      <template v-if="contextMenuType === 'blank'">
        <div class="context-menu-item" @click="resetPeerGroupVisibility">
          <el-icon><Refresh /></el-icon>
          {{ t('task.peers-group-show-all') }}
        </div>
        <div class="context-menu-divider"></div>
        <div class="context-menu-item" @click="togglePeerGroupVisibility('connected')">
          <el-icon :style="{ opacity: peerGroupVisibility.connected ? 1 : 0 }"><Check /></el-icon>
          {{ t('task.peers-group-connected') }}
        </div>
        <div class="context-menu-item" @click="togglePeerGroupVisibility('attempting')">
          <el-icon :style="{ opacity: peerGroupVisibility.attempting ? 1 : 0 }"><Check /></el-icon>
          {{ t('task.peers-group-attempting') }}
        </div>
        <div class="context-menu-item" @click="togglePeerGroupVisibility('banned')">
          <el-icon :style="{ opacity: peerGroupVisibility.banned ? 1 : 0 }"><Check /></el-icon>
          {{ t('task.peers-group-banned') }}
        </div>
        <div class="context-menu-item" @click="togglePeerGroupVisibility('disconnected')">
          <el-icon :style="{ opacity: peerGroupVisibility.disconnected ? 1 : 0 }"><Check /></el-icon>
          {{ t('task.peers-group-disconnected') }}
        </div>
      </template>
      <template v-else-if="contextMenuPeer && contextMenuPeer.status === 'banned'">
        <template v-if="isAutoBannedPeer(contextMenuPeer)">
          <div class="context-menu-item" @click="banPeer(300)">
            <el-icon><CircleCloseFilled /></el-icon>
            {{ t('task.ban-peer-5min') }}
          </div>
          <div class="context-menu-item" @click="banPeer(3600)">
            <el-icon><CircleCloseFilled /></el-icon>
            {{ t('task.ban-peer-1hour') }}
          </div>
          <div class="context-menu-item" @click="banPeer(86400)">
            <el-icon><CircleCloseFilled /></el-icon>
            {{ t('task.ban-peer-1day') }}
          </div>
          <div class="context-menu-item" @click="banPeer(-1)">
            <el-icon><CircleCloseFilled /></el-icon>
            {{ t('task.ban-peer-forever') }}
          </div>
          <div class="context-menu-divider"></div>
          <div class="context-menu-item" @click="unbanPeer">
            <el-icon><CircleCheckFilled /></el-icon>
            {{ t('task.unban-peer') }}
          </div>
        </template>
        <template v-else>
          <div class="context-menu-item" @click="banPeer(300)">
            <el-icon><CirclePlus /></el-icon>
            {{ t('task.extend-ban-5min') }}
          </div>
          <div class="context-menu-item" @click="banPeer(3600)">
            <el-icon><CirclePlus /></el-icon>
            {{ t('task.extend-ban-1hour') }}
          </div>
          <div class="context-menu-item" @click="banPeer(86400)">
            <el-icon><CirclePlus /></el-icon>
            {{ t('task.extend-ban-1day') }}
          </div>
          <div class="context-menu-item" @click="banPeer(-1)">
            <el-icon><CirclePlus /></el-icon>
            {{ t('task.extend-ban-forever') }}
          </div>
          <div class="context-menu-divider"></div>
          <div class="context-menu-item" @click="unbanPeer">
            <el-icon><CircleCheckFilled /></el-icon>
            {{ t('task.unban-peer') }}
          </div>
        </template>
      </template>
      <template v-else>
        <div class="context-menu-item" @click="banPeer(300)">
          <el-icon><CircleCloseFilled /></el-icon>
          {{ t('task.ban-peer-5min') }}
        </div>
        <div class="context-menu-item" @click="banPeer(3600)">
          <el-icon><CircleCloseFilled /></el-icon>
          {{ t('task.ban-peer-1hour') }}
        </div>
        <div class="context-menu-item" @click="banPeer(86400)">
          <el-icon><CircleCloseFilled /></el-icon>
          {{ t('task.ban-peer-1day') }}
        </div>
        <div class="context-menu-item" @click="banPeer(-1)">
          <el-icon><CircleCloseFilled /></el-icon>
          {{ t('task.ban-peer-forever') }}
        </div>
      </template>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, watch, nextTick, onMounted, onBeforeUnmount } from 'vue'
import {
  bitfieldToPercent,
  bytesToSize,
  peerIdParser,
  timeFormat
} from '@shared/utils'
import { ElMessage, ElMessageBox } from 'element-plus'
import i18n from '@/plugins/i18n'
import { usePreferenceStore } from '@/store/preference'
import { useTaskStore } from '@/store/task'
import { storeToRefs } from 'pinia'
import { createMsg } from '@/components/Msg'
import { createTextOverflowState } from '@/utils/textOverflow'
import {
  getPeerInfo,
  getPeerCountryCode,
  getPeerCountryClass,
  getPeerLocation,
  classifyFailType,
  getPeerIdPrefix,
  isPeerClientUnknown,
  renderPeerClient,
  getPeerSource,
  isAutoBannedPeer,
  getBanReasonText,
  getBanReasonShort,
  getPeerProtocol,
  getPeerEncryption,
  getPeerStatusShort
} from '@/utils/peerInsights'
import 'flag-icons/css/flag-icons.min.css'

const { t } = i18n.global

const msg = createMsg(ElMessage, { showClose: true })


const props = defineProps({
  peers: {
    type: [Object, Array],
    default: () => ({ connected: [], attempting: [], banned: [], disconnected: [] })
  },
  searchText: {
    type: String,
    default: () => ''
  },
  task: {
    type: Object,
    default: () => ({})
  }
})

defineOptions({ name: 'mo-task-peers' })

const preferenceStore = usePreferenceStore()
const taskStore = useTaskStore()
const { config: preferenceConfig } = storeToRefs(preferenceStore)

const filterMode = ref('all')
const search = ref('')
const sortProp = ref('downloadSpeed')
const sortOrder = ref('descending')
const tableHeight = ref('100%')
const expandedGroupKeys = ref(['group-connected'])
// 溢出状态：key = `${rowId}:${field}`，value = boolean
// 用 reactive 对象而非直接写 row 属性，确保 Vue 能追踪变化
const {
  getOverflow,
  handleTextOverflow,
  checkAllOverflow: scanAllOverflow
} = createTextOverflowState('.mo-peer-text[data-field][data-row-id]')
const contextMenuVisible = ref(false)
const contextMenuX = ref(0)
const contextMenuY = ref(0)
const contextMenuPeer = ref(null)
const attemptStats = ref({})
const disconnectedMap = ref({})
const lastAttemptingMap = ref({})
const lastConnectedMap = ref({})
const peerOrderMap = ref({})
const peerOrderSeed = ref(1)
const contextMenuType = ref('')
let contextMenuCloseHandler = null
let contextMenuEscHandler = null

const peerTable = ref(null)

const peerGroupVisibility = computed(() => {
  const config = preferenceConfig.value || {}
  const raw = config.peerGroupVisibility || {}
  return {
    connected: raw.connected !== false,
    attempting: raw.attempting !== false,
    banned: raw.banned !== false,
    disconnected: raw.disconnected !== false
  }
})

/**
 * 已封禁分组行的封禁原因汇总（按原因计数）。
 *
 * 分组折叠时用户看到的只有一行「已封禁 (n)」，其状态列以前是 "-"，
 * 悬停也不给原因；这里用短标签聚合成「空闲 ×8，坏数据 ×2」，一行看得懂。
 */
function getGroupBanReasonText (row) {
  const children = Array.isArray(row && row.children) ? row.children : []
  if (!children.length) return ''
  const counts = new Map()
  children.forEach(peer => {
    const label = getBanReasonShort(peer)
    if (!label) return
    counts.set(label, (counts.get(label) || 0) + 1)
  })
  return Array.from(counts.entries())
    .map(([label, n]) => (n > 1 ? `${label} ×${n}` : label))
    .join('，')
}

const rowClassNameFn = computed(() => {
  const cmVisible = contextMenuVisible.value
  const cmPeerId = contextMenuPeer.value ? contextMenuPeer.value.id : null
  return ({ row }) => {
    if (row.isGroup) {
      const groupId = row.id || ''
      const groupType = groupId.replace('group-', '')
      return `mo-peer-group-row mo-peer-group-${groupType}`
    }
    if (cmVisible && cmPeerId && row.id === cmPeerId) {
      return 'mo-peer-row-active'
    }
    return ''
  }
})

// 任务真实分片数：对端完成度只按真实分片位统计（位图末 nibble 的填充位
// 无对应分片，计入分母会让 seed 节点显示 95.83% 而不是 100%）
const peerNumPieces = computed(() => Number(props.task && props.task.numPieces) || 0)

const bestPeer = computed(() => {
  let peers = props.peers || {}
  if (Array.isArray(peers)) {
    peers = { connected: peers }
  }
  const connected = Array.isArray(peers.connected) ? peers.connected : []
  if (connected.length === 0) return null
  return connected.reduce((best, current) => {
    const bestSpeed = Number(best.downloadSpeed) || 0
    const currentSpeed = Number(current.downloadSpeed) || 0
    return currentSpeed > bestSpeed ? current : best
  }, connected[0])
})


const groupedPeers = computed(() => {
        let peers = props.peers || {}

        // 兼容旧格式：如果peers是数组，转换为新格式
        if (Array.isArray(peers)) {
          peers = {
            connected: peers,
            attempting: [],
            banned: [],
            disconnected: []
          }
        }

        // 从新的数据结构中提取三种类型的节点
        const connected = Array.isArray(peers.connected) ? peers.connected : []
        const attempting = Array.isArray(peers.attempting) ? peers.attempting : []
        const banned = Array.isArray(peers.banned) ? peers.banned : []
        let disconnected = getMergedDisconnectedPeers(peers)

        // 限制“已断开”分类只显示最新100行
        disconnected.sort((a, b) => (b.lastDisconnectedAt || 0) - (a.lastDisconnectedAt || 0))
        if (disconnected.length > 100) {
          disconnected = disconnected.slice(0, 100)
        }

        const normalizeEngineStatus = (peer) => {
          if (!peer) return
          const status = `${peer.engineStatus || ''}`.toLowerCase()
          if (status === 'banned' || status === 'attempting' || status === 'downloading' || status === 'uploading' || status === 'seeding' || status === 'idle') {
            peer.engineStatus = status
            return
          }
          if (Object.prototype.hasOwnProperty.call(peer, 'engineStatus')) {
            peer.engineStatus = ''
          }
        }

        connected.forEach(p => {
          normalizeEngineStatus(p)
          p.status = 'connected'
        })
        attempting.forEach(p => {
          normalizeEngineStatus(p)
          p.status = 'attempting'
        })
        banned.forEach(p => {
          normalizeEngineStatus(p)
          p.status = 'banned'
        })
        disconnected.forEach(p => {
          normalizeEngineStatus(p)
          p.status = 'disconnected'
        })

        // 应用过滤和搜索 - 优化：减少重复计算
        const q = search.value.trim().toLowerCase()
        const hasSearch = q.length > 0

        const filterAndSearch = (peerList) => {
          if (!peerList || peerList.length === 0) return []

          return peerList.filter(p => {
            // 搜索过滤
            if (hasSearch) {
              const host = `${p.ip}:${p.port}`.toLowerCase()
              const client = peerIdParser(p.peerId || '').toLowerCase()
              if (!host.includes(q) && !client.includes(q)) {
                return false
              }
            }

            // 模式过滤（仅对已连接节点有效）
            if (p.status !== 'attempting' && p.status !== 'banned' && p.status !== 'disconnected') {
              const up = Number(p.uploadSpeed) || 0
              const down = Number(p.downloadSpeed) || 0
              const percent = bitfieldToPercent(p.bitfield, false, peerNumPieces.value)
              switch (filterMode.value) {
              case 'downloading':
                return down > 0
              case 'uploading':
                return up > 0 || percent >= 100
              case 'idle':
                return up === 0 && down === 0
              default:
                return true
              }
            }
            return true
          })
        }

        const allPeers = connected.concat(attempting, banned, disconnected)
        allPeers.forEach(p => ensurePeerOrder(p))

        const filteredConnected = filterAndSearch(connected)
        const filteredAttempting = filterAndSearch(attempting)
        const filteredBanned = filterAndSearch(banned)

        // 排序 - 优化：使用浅拷贝，减少条件判断
        const sortPeers = (peerList) => {
          if (!sortProp.value || peerList.length === 0) return peerList

          const sorted = peerList.slice() // 浅拷贝
          const prop = sortProp.value
          const isAsc = sortOrder.value === 'ascending'

          sorted.sort((a, b) => {
            let valA = a[prop]
            let valB = b[prop]
            const orderA = getPeerOrder(a)
            const orderB = getPeerOrder(b)

            if (prop === 'bitfield') {
              valA = bitfieldToPercent(valA, false, peerNumPieces.value)
              valB = bitfieldToPercent(valB, false, peerNumPieces.value)
            }

            if (prop === 'ip') {
              valA = getLocationFromIp(valA)
              valB = getLocationFromIp(valB)
              const compare = isAsc
                ? valA.localeCompare(valB, 'zh-CN')
                : valB.localeCompare(valA, 'zh-CN')
              return compare === 0 ? orderA - orderB : compare
            }

            if (prop === 'peerId') {
              const aUnknown = isPeerClientUnknown(a)
              const bUnknown = isPeerClientUnknown(b)
              if (!isAsc && aUnknown !== bUnknown) {
                return aUnknown ? 1 : -1
              }
              valA = renderPeerClient(a)
              valB = renderPeerClient(b)
              const compare = isAsc
                ? valA.localeCompare(valB, 'zh-CN')
                : valB.localeCompare(valA, 'zh-CN')
              return compare === 0 ? orderA - orderB : compare
            }

            if (prop === 'status') {
              const getText = (p) => {
                if (p.status === 'disconnected') return getPeerFailureSummaryText(p)
                return getPeerStatusShort(p)
              }
              valA = getText(a)
              valB = getText(b)
              const compare = isAsc
                ? valA.localeCompare(valB, 'zh-CN')
                : valB.localeCompare(valA, 'zh-CN')
              return compare === 0 ? orderA - orderB : compare
            }

            valA = Number(valA) || 0
            valB = Number(valB) || 0
            const compare = isAsc ? valA - valB : valB - valA
            return compare === 0 ? orderA - orderB : compare
          })

          return sorted
        }

        const sortedConnected = sortPeers(filteredConnected)
        const sortedAttempting = sortPeers(filteredAttempting)
        const filteredDisconnected = filterAndSearch(disconnected)
        const sortedBanned = sortPeers(filteredBanned)
        const sortedDisconnected = sortPeers(filteredDisconnected)

        // 构建分组结构 - 返回新对象，避免在 computed 中修改源 peer 对象
        const result = []
        if (sortedConnected.length > 0 && peerGroupVisibility.value.connected) {
          result.push({
            id: 'group-connected',
            isGroup: true,
            groupLabel: `${t('task.peers-connected')} (${sortedConnected.length})`,
            children: sortedConnected.map(p => ({
              ...p,
              status: 'connected',
              id: `${p.peerId}-${p.ip}:${p.port}`
            }))
          })
        }
        if (sortedDisconnected.length > 0 && peerGroupVisibility.value.disconnected) {
          result.push({
            id: 'group-disconnected',
            isGroup: true,
            groupLabel: `${t('task.peers-disconnected')} (${sortedDisconnected.length})`,
            children: sortedDisconnected.map(p => ({
              ...p,
              status: 'disconnected',
              id: `disconnected-${p.ip}:${p.port}`
            }))
          })
        }
        if (sortedAttempting.length > 0 && peerGroupVisibility.value.attempting) {
          result.push({
            id: 'group-attempting',
            isGroup: true,
            groupLabel: `${t('task.peers-attempting')} (${sortedAttempting.length})`,
            children: sortedAttempting.map(p => ({
              ...p,
              status: 'attempting',
              id: `attempting-${p.ip}:${p.port}`
            }))
          })
        }
        if (sortedBanned.length > 0 && peerGroupVisibility.value.banned) {
          result.push({
            id: 'group-banned',
            isGroup: true,
            groupLabel: `${t('task.peers-banned')} (${sortedBanned.length})`,
            children: sortedBanned.map(p => ({
              ...p,
              status: 'banned',
              id: `banned-${p.ip}`
            }))
          })
        }

        return result
      })

// Lifecycle
onBeforeUnmount(() => {
  if (contextMenuCloseHandler) {
    document.removeEventListener('mousedown', contextMenuCloseHandler, true)
    contextMenuCloseHandler = null
  }
  if (contextMenuEscHandler) {
    document.removeEventListener('keydown', contextMenuEscHandler, true)
    contextMenuEscHandler = null
  }
})

// Watchers
watch(() => props.searchText, (value) => {
  search.value = value || ''
}, { immediate: true })

watch(() => props.peers, (peers) => {
  updateAttemptStats(peers)
}, { immediate: true })

// Methods
function normalizePeers (peers) {
  if (Array.isArray(peers)) {
    return { connected: peers, attempting: [], banned: [], disconnected: [] }
  }
  return {
    connected: Array.isArray(peers.connected) ? peers.connected : [],
    attempting: Array.isArray(peers.attempting) ? peers.attempting : [],
    banned: Array.isArray(peers.banned) ? peers.banned : [],
    disconnected: Array.isArray(peers.disconnected) ? peers.disconnected : []
  }
}

function peerKey (peer) {
  if (!peer) return ''
  const ip = peer.ip || ''
  const port = peer.port || ''
  return port ? `${ip}:${port}` : `${ip}`
}

function ensurePeerOrder (peer) {
  const key = peerKey(peer)
  if (!key) return
  if (!Object.prototype.hasOwnProperty.call(peerOrderMap.value, key)) {
    peerOrderMap.value[key] = peerOrderSeed.value
    peerOrderSeed.value += 1
  }
}

function getPeerOrder (peer) {
  const key = peerKey(peer)
  if (!key) return Number.MAX_SAFE_INTEGER
  return peerOrderMap.value[key] || Number.MAX_SAFE_INTEGER
}

function getMergedDisconnectedPeers (peers) {
  const normalized = normalizePeers(peers || {})
  const merged = {}
  normalized.disconnected.forEach(p => {
    const key = peerKey(p)
    if (key) {
      merged[key] = p
    }
  })
  Object.keys(disconnectedMap.value || {}).forEach(key => {
    if (!merged[key]) {
      merged[key] = disconnectedMap.value[key]
    }
  })
  return Object.values(merged)
}

function updateAttemptStats (peers) {
  const normalized = normalizePeers(peers || {})
  const currentAttemptingMap = {}
  const currentConnectedMap = {}

  normalized.attempting.forEach(p => {
    const key = peerKey(p)
    if (key) {
      currentAttemptingMap[key] = p
    }
  })

  normalized.connected.forEach(p => {
    const key = peerKey(p)
    if (key) {
      currentConnectedMap[key] = p
    }
  })

  Object.keys(currentAttemptingMap).forEach(key => {
    if (!lastAttemptingMap.value[key]) {
      const prev = attemptStats.value[key] || { attempts: 0, fails: 0, tcpFails: 0, utpFails: 0, udpFails: 0 }
      const next = { ...prev, attempts: prev.attempts + 1 }
      attemptStats.value[key] = next
    }
  })

  Object.keys(lastAttemptingMap.value).forEach(key => {
    if (!currentAttemptingMap[key] && !currentConnectedMap[key]) {
      const lastPeer = lastAttemptingMap.value[key]
      const prev = attemptStats.value[key] || { attempts: 0, fails: 0, tcpFails: 0, utpFails: 0, udpFails: 0 }
      const type = classifyFailType(lastPeer)
      const next = { ...prev, fails: prev.fails + 1 }
      if (type === 'utp') next.utpFails = (next.utpFails || 0) + 1
      else if (type === 'udp') next.udpFails = (next.udpFails || 0) + 1
      else next.tcpFails = (next.tcpFails || 0) + 1
      attemptStats.value[key] = next
      if (lastPeer) {
        disconnectedMap.value[key] = {
          ...lastPeer,
          status: 'disconnected',
          lastDisconnectedAt: Date.now()
        }
      }
    }
  })

  normalized.disconnected.forEach(p => {
    const key = peerKey(p)
    if (key) {
      disconnectedMap.value[key] = {
        ...p,
        status: 'disconnected',
        lastDisconnectedAt: Date.now()
      }
    }
  })

  Object.keys(currentConnectedMap).forEach(key => {
    if (disconnectedMap.value[key]) {
      delete disconnectedMap.value[key]
    }
  })

  lastAttemptingMap.value = currentAttemptingMap
  lastConnectedMap.value = currentConnectedMap
}


function getPeerFailureCounts (peer) {
  if (peer) {
    const hasTcp = Object.prototype.hasOwnProperty.call(peer, 'tcpFails')
    const hasUtp = Object.prototype.hasOwnProperty.call(peer, 'utpFails')
    const hasUdp = Object.prototype.hasOwnProperty.call(peer, 'udpFails')
    if (hasTcp || hasUtp || hasUdp) {
      return {
        tcp: Number(peer.tcpFails) || 0,
        utp: Number(peer.utpFails) || 0,
        udp: Number(peer.udpFails) || 0
      }
    }
  }
  const key = peerKey(peer)
  if (!key) return { tcp: 0, utp: 0, udp: 0 }
  const stat = attemptStats.value[key] || {}
  return {
    tcp: Number(stat.tcpFails) || 0,
    utp: Number(stat.utpFails) || 0,
    udp: Number(stat.udpFails) || 0
  }
}

function getPeerFailureSummaryText (peer) {
  const { tcp, utp, udp } = getPeerFailureCounts(peer)
  const tcpLabel = t('task.peer-failure-short-tcp')
  const utpLabel = t('task.peer-failure-short-utp')
  const udpLabel = t('task.peer-failure-short-udp')
  const parts = []
  if (tcp > 0) parts.push(`${tcpLabel} ${tcp}`)
  if (utp > 0) parts.push(`${utpLabel} ${utp}`)
  if (udp > 0) parts.push(`${udpLabel} ${udp}`)
  if (parts.length > 0) return parts.join(' ')
  return `${tcpLabel} 0`
}

function getPeerFailureDetailText (peer) {
  const { tcp, utp, udp } = getPeerFailureCounts(peer)
  const parts = []
  if (tcp > 0) parts.push(`${t('task.peer-status-tcp-failed')} ${tcp}`)
  if (utp > 0) parts.push(`${t('task.peer-status-utp-failed')} ${utp}`)
  if (udp > 0) parts.push(`${t('task.peer-status-udp-punch-failed')} ${udp}`)
  return parts.length > 0 ? parts.join(' ') : ''
}



function formatDuration (seconds) {
  const s = Number(seconds) || 0
  if (s <= 0) return '0s'
  const i18nObj = {
    hour: t('app.hour') || 'h',
    minute: t('app.minute') || 'm',
    second: t('app.second') || 's'
  }
  return timeFormat(s, { i18n: i18nObj })
}

function updateTableHeight () {
  // height="100%" handled by CSS
}

/* 批量检测表格中所有 .mo-peer-text 的溢出状态，
   在数据变化或表格渲染后自动调用，使渐隐效果在初始渲染时就生效 */
function checkAllOverflow () {
  scanAllOverflow(peerTable.value?.$el)
}

// 数据变化后自动检测（用 rAF 确保 el-table 内部渲染完成）
watch(() => groupedPeers.value, () => {
  nextTick(() => requestAnimationFrame(() => checkAllOverflow()))
}, { deep: false })

// 挂载后检测一次
onMounted(() => {
  nextTick(() => requestAnimationFrame(() => checkAllOverflow()))
  // 监听容器尺寸变化：v-show 从隐藏切换到可见时需要重新检测溢出状态
  if (peerTable.value?.$el) {
    resizeObserver = new ResizeObserver(() => {
      checkAllOverflow()
    })
    resizeObserver.observe(peerTable.value.$el)
  }
})

let resizeObserver = null

onBeforeUnmount(() => {
  if (resizeObserver) {
    resizeObserver.disconnect()
    resizeObserver = null
  }
})

function handleSortChange ({ prop, order }) {
  sortProp.value = prop || 'downloadSpeed'
  sortOrder.value = order || 'descending'
}

function getLocationFromIp (ip) {
  const info = getPeerInfo(ip)
  return info ? info.location : '-'
}




function handleExpandChange (row, expanded) {
  if (row.isGroup) {
    if (expanded) {
      if (!expandedGroupKeys.value.includes(row.id)) {
        expandedGroupKeys.value.push(row.id)
      }
    } else {
      expandedGroupKeys.value = expandedGroupKeys.value.filter(k => k !== row.id)
    }
  }
  nextTick(() => checkAllOverflow())
}

function handleSpanMethod ({ row, column, rowIndex, columnIndex }) {
  if (row.isGroup) {
    if (columnIndex === 0) {
      return [1, 12]
    } else {
      return [0, 0]
    }
  }
}

function handleRowClick (row) {
  if (row.isGroup) {
    peerTable.value.toggleRowExpansion(row)
  }
}

function handleRowContextMenu (row, column, event) {
  if (!row.isGroup) {
    event.preventDefault()
    contextMenuPeer.value = row
    contextMenuType.value = 'peer'

    const isBanned = row && row.status === 'banned'
    const menuWidth = 160
    const menuItems = isBanned ? 5 : 4
    const menuHeight = menuItems * 36 + 10
    openContextMenu(event, menuWidth, menuHeight)
  }
}

function handleTableContextMenu (event) {
  const target = event && event.target
  if (target && (target.closest('.el-table__row') || target.closest('.el-table__header-wrapper'))) {
    return
  }
  contextMenuPeer.value = null
  contextMenuType.value = 'blank'
  const menuWidth = 180
  const menuItems = 5
  const menuHeight = menuItems * 36 + 10
  openContextMenu(event, menuWidth, menuHeight)
}

function openContextMenu (event, menuWidth, menuHeight) {
  const windowWidth = window.innerWidth
  const windowHeight = window.innerHeight
  let x = event.clientX
  let y = event.clientY

  if (x + menuWidth > windowWidth) {
    x = windowWidth - menuWidth - 5
  }
  if (y + menuHeight > windowHeight) {
    y = windowHeight - menuHeight - 5
  }
  if (x < 5) x = 5
  if (y < 5) y = 5

  contextMenuX.value = x
  contextMenuY.value = y
  contextMenuVisible.value = true

  // 关闭监听：捕获阶段 + mousedown。冒泡阶段的 click 会被路径上任一
  // stopPropagation 拦截，且延迟绑定存在关闭窗口；捕获阶段先于所有
  // 目标元素处理器执行，点击任意菜单外区域都能可靠关闭。触发菜单的
  // 那次 contextmenu 发生在本绑定之前，不会误关。
  if (contextMenuCloseHandler) {
    document.removeEventListener('mousedown', contextMenuCloseHandler, true)
  }
  if (contextMenuEscHandler) {
    document.removeEventListener('keydown', contextMenuEscHandler, true)
  }
  contextMenuCloseHandler = (e) => {
    const target = e && e.target
    // 点击菜单自身内部 → 不关闭（让菜单项的 @click 自行处理后调用
    // closeContextMenu）
    if (target && target.closest && target.closest('.mo-peer-context-menu')) {
      return
    }
    closeContextMenu()
  }
  contextMenuEscHandler = (e) => {
    if (e.key === 'Escape') {
      closeContextMenu()
    }
  }
  document.addEventListener('mousedown', contextMenuCloseHandler, true)
  document.addEventListener('keydown', contextMenuEscHandler, true)
}

function closeContextMenu () {
  contextMenuVisible.value = false
  contextMenuPeer.value = null
  contextMenuType.value = ''
  if (contextMenuCloseHandler) {
    document.removeEventListener('mousedown', contextMenuCloseHandler, true)
    contextMenuCloseHandler = null
  }
  if (contextMenuEscHandler) {
    document.removeEventListener('keydown', contextMenuEscHandler, true)
    contextMenuEscHandler = null
  }
}

function togglePeerGroupVisibility (key) {
  const current = peerGroupVisibility.value
  const next = {
    connected: current.connected,
    attempting: current.attempting,
    banned: current.banned,
    disconnected: current.disconnected
  }
  if (Object.prototype.hasOwnProperty.call(next, key)) {
    next[key] = !next[key]
    savePeerGroupVisibility(next)
  }
  closeContextMenu()
}

function resetPeerGroupVisibility () {
  const next = {
    connected: true,
    attempting: true,
    banned: true,
    disconnected: true
  }
  savePeerGroupVisibility(next)
  closeContextMenu()
}

function savePeerGroupVisibility (next) {
  preferenceStore.save({
    peerGroupVisibility: next
  })
}

async function banPeer (duration) {
  const peer = contextMenuPeer.value
  closeContextMenu()

  if (!peer) return
  const ip = String(peer.ip || '')
  const isBanned = peer.status === 'banned'

  if (!ip) {
    msg.error('Invalid IP address')
    return
  }

  try {
    let durationText = ''
    if (duration === 300) {
      durationText = t('task.ban-duration-5min')
    } else if (duration === 3600) {
      durationText = t('task.ban-duration-1hour')
    } else if (duration === 86400) {
      durationText = t('task.ban-duration-1day')
    } else {
      durationText = t('task.ban-duration-forever')
    }

    const confirmMessage = isBanned
      ? t('task.extend-ban-confirm', { ip, duration: durationText })
      : t('task.ban-peer-confirm', { ip, duration: durationText })
    const confirmTitle = isBanned
      ? t('task.extend-ban-title')
      : t('task.ban-peer-title')

    await ElMessageBox.confirm(
      confirmMessage,
      confirmTitle,
      {
        confirmButtonText: t('app.yes'),
        cancelButtonText: t('app.no'),
        type: 'warning'
      }
    )

    await taskStore.banPeer({
      gid: props.task.gid,
      ip: ip,
      duration: duration
    })

    msg.success(t('task.ban-peer-success', { ip }))
  } catch (err) {
    if (err !== 'cancel') {
      console.error('[TaskPeers] Ban peer failed:', err)
      msg.error(t('task.ban-peer-failed'))
    }
  }
}

async function unbanPeer () {
  const peer = contextMenuPeer.value
  closeContextMenu()

  if (!peer) return
  const ip = String(peer.ip || '')

  if (!ip) {
    msg.error('Invalid IP address')
    return
  }

  try {
    await ElMessageBox.confirm(
      t('task.unban-peer-confirm', { ip }),
      t('task.unban-peer-title'),
      {
        confirmButtonText: t('app.yes'),
        cancelButtonText: t('app.no'),
        type: 'info'
      }
    )

    await taskStore.unbanPeer({
      gid: props.task.gid,
      ip: ip
    })

    msg.success(t('task.unban-peer-success', { ip }))
  } catch (err) {
    if (err !== 'cancel') {
      console.error('[TaskPeers] Unban peer failed:', err)
      msg.error(t('task.unban-peer-failed'))
    }
  }
}

defineExpose({
  updateTableHeight
})
</script>

<style lang="scss">
.mo-task-peers {
  height: 100%;
  display: flex;
  flex-direction: column;
  .mo-table-wrapper {
    border: 1px solid var(--lc-border-base);
    border-radius: 8px;
    box-sizing: border-box;
    padding: 0;
  }
}
.mo-table-wrapper {
  flex: 1;
  overflow: hidden;
  min-height: 200px;
  position: relative;
  border-radius: 8px;
}
.el-table.mo-peer-table {
  height: 100% !important;
  border: none !important;
  border-radius: 8px;
  overflow: hidden;
  &::before, &::after {
    display: none !important;
  }
  .el-table--border::after, .el-table--group::after {
    display: none !important;
  }
  // 修复滚动条出现时表头错位问题（针对自定义滚动条优化）
  th.gutter, colgroup.gutter {
    display: none !important;
    width: 0 !important;
  }
  .el-table__header colgroup col[name="gutter"] {
    display: none !important;
    width: 0 !important;
  }
  // 修复底部边框重复导致粗细不一
  .el-table__body tr:last-child td {
    border-bottom: none !important;
  }
  th.el-table__cell {
    border-bottom: none !important;
  }
  .cell {
    padding-left: 10px !important;
    padding-right: 10px !important;
  }
  /* mo-hover-tip trigger 默认 inline-flex 会撑开宽度，
     改为 block 并限制宽度，确保 text-overflow 和溢出检测生效 */
  .lc-hover-tip__trigger {
    display: block;
    overflow: hidden;
  }
  .mo-peer-text {
    display: block;
    white-space: nowrap;
    overflow: hidden;
    position: relative;
    text-overflow: clip; /* 不使用 ellipsis，避免双重省略效果 */
    /* 文本被截断时右侧渐隐，避免硬截断突兀 */
    &.is-truncated {
      -webkit-mask-image: linear-gradient(to right, rgba(0, 0, 0, 1) 85%, rgba(0, 0, 0, 0));
      mask-image: linear-gradient(to right, rgba(0, 0, 0, 1) 85%, rgba(0, 0, 0, 0));
    }
  }
  .mo-peer-location {
    display: flex;
    align-items: center;
    gap: 6px;
    overflow: hidden;
    .mo-peer-text {
      flex: 1;
      min-width: 0;
    }
  }
  .mo-peer-flag {
    width: 20px;
    height: 15px;
    border-radius: 2px;
    flex-shrink: 0;
    box-shadow: 0 0 1px rgba(0, 0, 0, 0.2);
  }
  .mo-peer-flag-local {
    width: 16px;
    height: 16px;
    border-radius: 50%;
    background: #67c23a;
    box-shadow: inset 0 0 0 2px #f5f7fa, 0 0 1px rgba(0, 0, 0, 0.2);
  }
  .mo-peer-group-label {
    font-weight: 600;
    color: var(--lc-text-secondary);
    font-size: 13px;
    line-height: 1;
    margin-left: 4px;
    vertical-align: middle;
  }
.mo-peer-group-row {
    background-color: var(--lc-table-striped-bg, #f5f7fa) !important;
    cursor: pointer;
    position: sticky;
    top: 0;
    z-index: 10;
    td,
    td.el-table__cell {
      background-color: var(--lc-table-striped-bg, #f5f7fa) !important;
    }
  }
  // 严格强制单行高度并修复对齐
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
        // 确保内边距与表头一致 (Element UI 默认 10px)
        padding-left: 10px !important;
        padding-right: 10px !important;
      }
      // 根据 Element UI 的类名处理水平对齐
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
  // 树形结构图标对齐
  .el-table__indent, .el-table__placeholder {
    margin: 0 !important;
    vertical-align: middle;
    display: inline-block;
  }
  .el-table__expand-icon {
    display: inline-flex !important;
    align-items: center !important;
    justify-content: center !important;
    height: 32px !important;
    width: 24px !important;
    line-height: 32px !important;
    margin: 0 !important;
    cursor: pointer;
    // 修复旋转时可能产生的偏移
    transition: transform 0.2s ease-in-out;
    .el-icon {
      font-size: 14px;
      line-height: 1;
    }
  }
}
.el-table.mo-peer-table .el-table__body tr.mo-peer-row-active > td,
.el-table.mo-peer-table .el-table__body tr.mo-peer-row-active > td.el-table__cell {
  background-color: rgba(64, 158, 255, 0.12) !important;
}
.el-table.mo-peer-table .el-table__body tr.mo-peer-row-active:hover > td,
.el-table.mo-peer-table .el-table__body tr.mo-peer-row-active:hover > td.el-table__cell {
  background-color: rgba(64, 158, 255, 0.12) !important;
}
.mo-best-peer {
  background: transparent;
  border: 1px solid var(--lc-border-base);
  border-radius: 8px;
  padding: 12px;
  margin-bottom: 12px;
  overflow-x: auto;
  white-space: nowrap;
}
.best-peer-label {
  font-size: 13px;
  font-weight: 600;
  color: var(--lc-text-secondary);
  margin-bottom: 8px;
}
.best-peer-info {
  display: flex;
  flex-wrap: nowrap;
  gap: 16px;
}
.best-peer-item {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
}
.best-peer-key {
  color: var(--lc-text-secondary);
}
.best-peer-value {
  color: var(--lc-text-regular);
  font-weight: 500;
  display: flex;
  align-items: center;
  gap: 6px;
  .mo-peer-flag {
    width: 20px;
    height: 15px;
    border-radius: 2px;
    box-shadow: 0 0 1px rgba(0, 0, 0, 0.2);
  }
}

// 右键菜单样式
.mo-peer-context-menu {
  position: fixed;
  z-index: 9999;
  background: var(--lc-bg-popover, #fff);
  border: 1px solid var(--lc-border-base);
  border-radius: 8px;
  box-shadow: 0 2px 12px 0 rgba(0, 0, 0, 0.1);
  padding: 5px 0;
  min-width: 150px;

  .context-menu-item {
    height: 36px;
    line-height: 36px;
    padding: 0 20px;
    font-size: 13px;
    color: var(--lc-text-regular);
    cursor: pointer;

    i {
      margin-right: 8px;
      color: #f56c6c;
    }

    &:hover {
      background-color: var(--lc-color-primary-light);
      color: var(--lc-color-primary);
    }
  }

  .context-menu-divider {
    height: 1px;
    background-color: var(--lc-border-base);
    margin: 5px 0;
  }
}

// 暗色主题适配 - 与 el-table 保持一致
.theme-dark .mo-best-peer {
  background: transparent;
  border-color: var(--lc-border-base);
}
.theme-dark .best-peer-label {
  color: var(--lc-text-secondary);
}
.theme-dark .best-peer-key {
  color: var(--lc-text-secondary);
}
.theme-dark .best-peer-value {
  color: var(--lc-text-regular);
}
.theme-dark .mo-peer-context-menu {
  background: var(--lc-bg-popover);
  border-color: var(--lc-border-base);

  .context-menu-item {
    color: var(--lc-text-regular);

    &:hover {
      background-color: var(--lc-color-primary-light);
      color: var(--lc-color-primary);
    }
  }

  .context-menu-divider {
    background-color: var(--lc-border-base);
  }
}
.theme-dark .mo-task-peers .mo-table-wrapper {
  border-color: var(--lc-border-base) !important;
  background-color: var(--lc-task-item-bg) !important;
}
.theme-dark .mo-peer-table {
  border-color: transparent !important;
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
    // 树形表格子行（不同层级）背景强制透明
    &.el-table__row--level-0,
    &.el-table__row--level-1,
    &.el-table__row--level-2 {
      background-color: transparent !important;
      td {
        background-color: transparent !important;
      }
    }
  }
  // 悬停高亮：强制覆盖 Element UI 默认白色背景
  .el-table__body tr:hover > td,
  .el-table__body tr:hover > td.el-table__cell,
  .el-table--enable-row-hover .el-table__body tr:hover > td {
    background-color: var(--lc-table-hover-bg) !important;
  }
  .mo-peer-group-row {
    background-color: var(--lc-table-striped-bg) !important;
    color: var(--lc-text-secondary) !important;
    &.el-table__row td,
    td.el-table__cell {
      background-color: var(--lc-table-striped-bg) !important;
      border-bottom: 1px solid var(--lc-border-base) !important;
    }
    .mo-peer-group-label {
      color: var(--lc-text-secondary) !important;
    }
    &.el-table__row:hover > td,
    &:hover > td {
      background-color: var(--lc-table-hover-bg) !important;
    }
  }
  .el-table__expand-icon {
    color: var(--lc-text-secondary) !important;
    background-color: transparent !important;
  }
  &.el-table thead th,
  &.el-table thead th.el-table__cell,
  &.el-table thead th.is-leaf,
  &.el-table thead th.el-table__cell.is-leaf {
    background-color: transparent !important;
    color: var(--lc-text-secondary) !important;
    border-bottom: none !important;
  }
  td.el-table__cell {
    background-color: transparent !important;
    color: var(--lc-text-regular) !important;
    border-bottom: 1px solid var(--lc-border-base) !important;
  }
  .el-table__empty-block {
    background-color: transparent !important;
  }
  .el-table__empty-text {
    color: var(--lc-text-placeholder) !important;
  }
  .el-table--border::after, .el-table--group::after, .el-table::before {
    display: none !important;
  }
  .el-checkbox__inner {
    background-color: var(--lc-bg-input) !important;
    border-color: var(--lc-border-base) !important;
  }
}
.theme-dark .el-table.mo-peer-table .el-table__body tr.mo-peer-row-active > td,
.theme-dark .el-table.mo-peer-table .el-table__body tr.mo-peer-row-active > td.el-table__cell {
  background-color: rgba(64, 158, 255, 0.2) !important;
}
.theme-dark .el-table.mo-peer-table .el-table__body tr.mo-peer-row-active:hover > td,
.theme-dark .el-table.mo-peer-table .el-table__body tr.mo-peer-row-active:hover > td.el-table__cell {
  background-color: rgba(64, 158, 255, 0.2) !important;
}
</style>
