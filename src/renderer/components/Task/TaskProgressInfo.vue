<template>
  <div class="task-progress-info-wrap">
  <div class="task-progress-info">
  <div class="task-progress-info-left">
      <!-- 直播录制任务：**当前状态 + 已录制时长 + 已录制大小**，状态左侧是
           录制图标（录制中为红点，其余状态随文字色变灰）。它优先于下面所有
           分支 —— 直播的总长是未知的（流在生长），"已下载 / 总大小 / 百分比"
           那套在此没有意义。 -->
      <div v-if="isLiveTask" class="task-live-info">
        <i class="task-live-record" :class="{ 'is-recording': isLiveRecording }">
          <mo-icon name="record" width="11" height="11" />
        </i>
        <span>{{ liveStatusText }}</span>
        <span class="task-progress-sep"></span>
        <span>{{ liveRecordedText }}</span>
      </div>
      <!-- 合并期间**进度属于合并**：下载已结束，再显示"已下载 / 总大小"就是
           一直停在 100% 不动，看不出还在干活。 -->
      <div v-else-if="mergePercentText">
        <span>{{ t('task.merging') }}</span>
        <span class="task-progress-sep"></span>
        <span class="task-progress-percent">{{ mergePercentText }}</span>
      </div>
      <!-- 已有数据校验：下载还没开始，先显示实时校验进度（按已处理字节/应处理字节） -->
      <div v-else-if="isVerifying">
        <span class="task-progress-percent">{{ verifyPercentText }}</span>
      </div>
      <!-- 已经开工、但一个字节都还没落盘：先说明"正在取数据"，**不能**显示
           `0 KB / 总大小`。这条必须排在下面那条之前 —— 见
           `connectingStatusText` 里的注释（BT 按片落盘，首片校验完成之前
           completedLength 恒为 0，而 totalLength 早已有值；进度条那边靠速度
           外推在动，左下角却钉死在 0 KB，用户报的就是这个形态）。 -->
      <mo-hover-tip
        v-else-if="connectingStatusText"
        effect="dark"
        :content="connectingStatusText"
        placement="top"
        :disabled="!isStatusTruncated"
      >
        <div
          ref="statusText"
          class="task-magnet-hint task-magnet-hint--ellipsis"
        >
          {{ connectingStatusText }}
        </div>
      </mo-hover-tip>
      <!-- 有进度可显示就显示进度：已下载 / 已知总大小 / 百分比。
           HLS 的总大小是逐步收敛的（先来自清单码率、再被实测外推修正），
           所以这里只要 `totalLength > 0` 就带上它，不再等"精确总长"。 -->
      <div v-else-if="task.completedLength > 0 || task.totalLength > 0">
        <span>{{ bytesToSize(displayCompletedLength, 2) }}</span>
        <span v-if="task.totalLength > 0"> / {{ bytesToSize(task.totalLength, 2) }}</span>
        <span v-if="downloadPercentText" class="task-progress-sep"></span>
        <span v-if="downloadPercentText" class="task-progress-percent">{{ downloadPercentText }}</span>
        <!-- SFTP：与下面「一对音视频」同一处标注协议，名称行不放标签 -->
        <span v-if="isSftpTask" class="task-progress-sep"></span>
        <span v-if="isSftpTask" class="task-proto-hint">SFTP</span>
        <!-- 「一对音视频」：一条记录背后是两个文件（视频流 + 音频流），
             大小与百分比都是两者之和；合并完成后也继续显示（这条记录仍然
             是"一对流合出来的"） -->
        <span v-if="showPairHint" class="task-progress-sep"></span>
        <span v-if="showPairHint" class="task-pair-hint">{{ t('task.pair-streams-hint') }}</span>
      </div>
    </div>
    <div class="task-progress-info-right">
      <div class="task-completion-time" v-if="statusRightText">
        <span>{{ statusRightText }}</span>
      </div>
      <div class="task-speed-info" v-else-if="isActive && !isSeeder && !isVerifying">
        <div class="task-speed-text" v-if="isBT">
          <i><mo-icon name="arrow-up" width="10" height="14" /></i>
          <span>{{ bytesToSize(task.uploadSpeed) }}/s</span>
        </div>
        <!-- is-download：极窄卡片只放得下一项时，必须留「下载速度」而不是「上传速度」 -->
        <div class="task-speed-text is-download">
          <i><mo-icon name="arrow-down" width="10" height="14" /></i>
          <span>{{ bytesToSize(task.downloadSpeed) }}/s</span>
        </div>
        <div class="task-speed-text hidden-sm-and-down" v-if="remaining > 0">
          <span>
            {{
              timeFormat(remaining, {
                prefix: t('task.remaining-prefix'),
                i18n: {
                  'gt1d': t('app.gt1d'),
                  'hour': t('app.hour'),
                  'minute': t('app.minute'),
                  'second': t('app.second')
                }
              })
            }}
          </span>
        </div>
        <div class="task-speed-text hidden-sm-and-down" v-if="isBT">
          <i><mo-icon name="magnet" width="10" height="14" /></i>
          <span>{{ task.numSeeders }}</span>
        </div>
        <div class="task-speed-text hidden-sm-and-down">
          <i><mo-icon name="node" width="10" height="14" /></i>
          <span>{{ task.connections }}</span>
        </div>
        <div class="task-speed-text" v-if="taskPriority > 0">
          <span>{{ t('task.priority-short') }} {{ taskPriorityLabel }}</span>
        </div>
      </div>
      <!-- 「已下载完、还没合并」与「正在合并」共用同一句话：进度条此刻是满格
           黄条（见 TaskProgress.vue 的 resolveProgressView，唯一实现），
           说"完成"是假的 —— 产物还没生成。这两者必须同一个口径，
           否则就会出现"条是黄的、文案写着下载完成"（用户报的形态）。 -->
      <!-- 暂停：右下角以前整块是空的（普通任务与做种任务都没有任何分支命中）。
           做种中暂停必须说「已暂停做种」——下载早已完成、只剩上传，
           只说「已暂停」会让人以为下载没下完。 -->
      <div class="task-completion-time" v-else-if="isPaused">
        <span>{{ pausedStatusText }}</span>
      </div>
      <div class="task-completion-time" v-else-if="isMerging || isPendingMerge">
        <span v-if="mergeProgressText">{{ mergeProgressText }}</span>
        <span v-else>{{ isPendingMerge && !isMerging ? t('task.merging-pending') : t('task.merging') }}</span>
      </div>
      <div class="task-completion-time" v-else-if="danmakuProgressText">
        <span>{{ danmakuProgressText }}</span>
      </div>
      <div class="task-completion-time" v-else-if="isCompleted">
        <span>{{ isError ? t('task.error-at') : t('task.completed-at') }} {{ completionTime }}</span>
      </div>
      <!-- 做种任务显示上传速度 -->
      <div class="task-speed-info" v-else-if="isSeeder">
        <div class="task-speed-text" v-if="isBT">
          <i><mo-icon name="arrow-up" width="10" height="14" /></i>
          <span>{{ bytesToSize(task.uploadSpeed) }}/s</span>
        </div>
        <div class="task-speed-text" v-if="isBT">
          <i><mo-icon name="magnet" width="10" height="14" /></i>
          <span>{{ task.numSeeders }}</span>
        </div>
        <div class="task-speed-text">
          <i><mo-icon name="node" width="10" height="14" /></i>
          <span>{{ task.connections }}</span>
        </div>
        <div class="task-speed-text" v-if="isBT">
          <span>{{ t('task.task-ratio') }} {{ shareRatio }}</span>
        </div>
      </div>
    </div>
  </div>
  </div>
</template>

<script setup>
import { ref, computed, watch, onMounted, onBeforeUnmount, nextTick, getCurrentInstance } from 'vue'
import {
  bytesToSize,
  checkTaskIsBT,
  checkTaskIsSeeder,
  timeFormat,
  timeRemaining,
  isMagnetTask,
  isEd2kTask,
  getTaskUris,
  isSftpUri,
  calcProgress,
  calcRatio
} from '@shared/utils'
import { TASK_STATUS, getTaskPriorityLabelKey } from '@shared/constants'
import { getPairGidCandidates, resolveProgressView } from '@/utils/taskPair'
import '@/components/Icons/arrow-up'
import '@/components/Icons/arrow-down'
import '@/components/Icons/node'
import '@/components/Icons/magnet'
import '@/components/Icons/record'
import { useTaskStore } from '@/store/task'
import { usePreferenceStore } from '@/store/preference'
import { storeToRefs } from 'pinia'
import i18n from '@/plugins/i18n' // vue-i18n legacy 模式下 useI18n() 会抛错，直接用共享实例

const { t } = i18n.global

const taskStore = useTaskStore()
const preferenceStore = usePreferenceStore()
const { magnetStatuses, taskPriorities, mergeProgresses, danmakuProgresses, pendingFileSelection } = storeToRefs(taskStore)
const { config: preferenceConfig } = storeToRefs(preferenceStore)

const instance = getCurrentInstance()

const props = defineProps({
  task: {
    type: Object
  },
  viewMode: {
    type: String,
    default: 'list'
  }
})

defineOptions({ name: 'mo-task-progress-info' })

const statusText = ref(null)
const isStatusTruncated = ref(false)

let _handleResize = null
let _resizeDebounceTimer = null

const isActive = computed(() => {
  const task = props.task || {}
  return task.status === TASK_STATUS.ACTIVE
})

// 已有数据校验中（下载尚未开始）：显示实时进度而不是 0 B / 总大小
const isVerifying = computed(() => {
  const task = props.task || {}
  return task.verifying === true
})

const verifyPercentText = computed(() => {
  const task = props.task || {}
  const p = task.verifyProgress || {}
  const verified = Number(p.verifiedLength) || 0
  const total = Number(p.totalLength) || 0
  const percent = total > 0 ? Math.min(100, Math.round((verified / total) * 100)) : 0
  return `${percent}%`
})

/**
 * 这条任务是不是**直播录制**（引擎在清单确认没有 `#EXT-X-ENDLIST` 时置位，
 * 见引擎 status 的 `isLive` 字段）。
 *
 * 直播任务的卡片下半行换一套信息：当前状态 + 已录制时长 + 已录制大小 ——
 * 直播的总长在录制中永远未知，"已下载 / 总大小 / 百分比"没有分母。
 */
const isLiveTask = computed(() => {
  const task = props.task || {}
  return task.isLive === true
})

/** 正在录制（红点）；暂停/完成/失败时图标随文字色（灰）。 */
const isLiveRecording = computed(() => {
  const task = props.task || {}
  return task.status === TASK_STATUS.ACTIVE
})

const liveStatusText = computed(() => {
  const task = props.task || {}
  const status = `${task.status || ''}`
  const map = {
    [TASK_STATUS.ACTIVE]: 'task.live-recording',
    [TASK_STATUS.WAITING]: 'task.status-waiting',
    [TASK_STATUS.PAUSED]: 'task.live-paused',
    [TASK_STATUS.COMPLETE]: 'task.live-completed',
    [TASK_STATUS.ERROR]: 'task.live-error',
    [TASK_STATUS.REMOVED]: 'task.status-removed'
  }
  const key = map[status]
  return key ? t(key) : status
})

/**
 * 「时长 · 大小」——**不再加"已录制"前缀**：这一行前面已经有状态词
 * （录制中 / 已暂停 / 录制完成），再顶一个"已录制"是重复（用户点名去掉）。
 * 时长取引擎上报的 `liveRecordedMs` —— 口径是
 * **已拼进产物的媒体分片 `#EXTINF` 之和**（产物能播多长），不是"从按下
 * 录制过去了多久"：断网追帧时两者会分叉，用户关心的是前者。
 */
const liveRecordedText = computed(() => {
  const task = props.task || {}
  const ms = Number(task.liveRecordedMs)
  const secs = Number.isFinite(ms) && ms > 0 ? Math.floor(ms / 1000) : 0
  const h = Math.floor(secs / 3600)
  const m = Math.floor((secs % 3600) / 60)
  const s = secs % 60
  const pad = (n) => String(n).padStart(2, '0')
  const duration = h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`
  const size = bytesToSize(Number(task.completedLength) || 0, 2)
  return `${duration} · ${size}`
})

const isCompleted = computed(() => {
  const task = props.task || {}
  // 做种中暂停的状态是 PAUSED，本来就不在下面的完成态里（暂停的是上传，
  // 不是下载结束）。真正停止做种后引擎会转 COMPLETE，但 BT 任务仍保留
  // `bittorrent` + `seeder=true`（表示这份数据是完整种子），不能再用
  // checkTaskIsSeeder 把完成态排除，否则右下角不显示「完成于 xx」。
  return [TASK_STATUS.COMPLETE, TASK_STATUS.ERROR, TASK_STATUS.REMOVED].includes(task.status)
})

const isMerging = computed(() => {
  const task = props.task || {}
  return task.status === TASK_STATUS.MERGING
})

const isError = computed(() => {
  const task = props.task || {}
  return task.status === TASK_STATUS.ERROR
})

/**
 * 这条记录当前的**合并进度**（引擎实时上报的 percent / 已写字节 / 速率）。
 *
 * 只认带 `percent` 的条目。「先下完的那条流」留下的 `{waitingForPair:true}`
 * 是内部状态（合并闸门用它避免提前合并、避免删掉还在写的输入文件），
 * **不再往上翻成文案**：折叠记录本身就是两条流的总进度，
 * 一条下完时用户看到的应该是"还在下载 + 总量进度"，而不是"等待配对文件下载完成"
 * —— 那个状态对用户没有信息量，还和进度条上的总进度自相矛盾。
 * 两条都下完、合并真的开始之后才有 percent，界面才切到合并进度。
 */
const mergeProgress = computed(() => {
  // 合并进度挂在"后下完的那条流"的 gid 上，未必是这条记录的主 gid，
  // 所以要遍历记录背后的全部成员（折叠记录的 pairGids）。
  const map = mergeProgresses.value || {}
  for (const gid of getPairGidCandidates(props.task)) {
    const entry = map[gid]
    if (!entry || entry.waitingForPair) {
      continue
    }
    if (Number.isFinite(Number(entry.percent))) {
      return entry
    }
  }
  return null
})

/**
 * 「一对音视频」标记要不要显示。
 *
 * **合并完成后也继续显示**：合并流程会把记录收敛成一条（pairCount 变 1），
 * 但它仍然是"一对流合出来的产物"，标记不该跟着消失 —— 所以这里只看
 * `isPair` / `pairId`，不看还剩几条成员。
 */
const showPairHint = computed(() => {
  const task = props.task || {}
  return task.isPair === true || !!task.pairId
})

// SFTP：在进度行尾标注协议（与「一对音视频」同一处），名称行不再挂标签
const isSftpTask = computed(() => getTaskUris(props.task).some(isSftpUri))

/**
 * 「两个文件都下完了、还没合并」阶段（进度条是满格黄条那一档）。
 *
 * 判据直接复用进度条那条唯一实现 `resolveProgressView`，两者不允许各判一次 ——
 * 一旦分叉就会复现"黄条 + 完成文案"的自相矛盾。
 * 注意成员全部完成时聚合状态本身就是 complete（`dashMerged` 还没落），
 * 所以不能只看 status。
 */
const isPendingMerge = computed(() => {
  const task = props.task || {}
  if (!(task.isPair === true || task.pairId)) {
    return false
  }
  const view = resolveProgressView({
    isPair: true,
    merged: task.dashMerged === true || task.pairMerged === true,
    mergeSkipped: task.mergeSkipped === true,
    status: `${task.status || ''}`,
    total: Number(task.totalLength) || 0,
    completed: Number(task.completedLength) || 0,
    mergePercent: -1
  })
  return view.mode !== 'plain'
})

const mergeProgressText = computed(() => {
  const p = mergeProgress.value
  if (!p) return ''
  const parts = []
  // 已写 / 输入总量：合并是"只搬字节"，这两个数的比值就是进度条的分母
  if (p.totalSize > 0) {
    parts.push(p.inputBytes > 0
      ? `${bytesToSize(p.totalSize)} / ${bytesToSize(p.inputBytes)}`
      : bytesToSize(p.totalSize))
  }
  // 引擎报的是**写入速率**（字节/秒）。以前把它当倍数显示（"123456x"）是错的
  if (p.speed > 0) parts.push(`${bytesToSize(p.speed)}/s`)
  return parts.length ? parts.join(' · ') : t('task.merging')
})

/**
 * 合并百分比（引擎实时上报）。合并期间左侧显示它，而不是"已下载 / 总大小" ——
 * 那时下载早就 100% 了，再显示那两个数字看不出合并在动。
 */
const mergePercentText = computed(() => {
  const p = mergeProgress.value
  if (!p) return ''
  const v = Number(p.percent)
  if (!Number.isFinite(v) || v <= 0) return ''
  return `${Math.min(100, Math.round(v))}%`
})

/**
 * 弹幕处理进度（任务下载/音视频合并之后的独立收尾流程）。
 * 挂在触发完成的成员 gid 上，折叠记录要遍历全部成员 gid 才能找到。
 */
const danmakuProgress = computed(() => {
  const map = danmakuProgresses.value || {}
  for (const gid of getPairGidCandidates(props.task || {})) {
    const entry = map[gid]
    if (entry && entry.phase) {
      return entry
    }
  }
  return null
})

const danmakuProgressText = computed(() => {
  const p = danmakuProgress.value
  if (!p) return ''
  if (p.phase === 'mux') {
    const v = Number(p.percent)
    const pct = Number.isFinite(v) ? ` ${Math.max(0, Math.min(100, Math.round(v)))}%` : ''
    return `${t('task.danmaku-merging')}${pct}`
  }
  if (p.phase === 'download') return t('task.danmaku-downloading')
  if (p.phase === 'prepare') return t('task.danmaku-preparing')
  return t('task.danmaku-processing')
})

const isBT = computed(() => {
  return props.task ? checkTaskIsBT(props.task) : false
})

const isSeeder = computed(() => {
  const task = props.task || {}
  const status = `${task.status || ''}`
  // 引擎在做种阶段会上报 status=seeding（不再伪装成 active）；
  // 两种状态下只要 seeder 标志成立都按做种展示上传速度/节点/分享率。
  return (status === TASK_STATUS.ACTIVE || status === TASK_STATUS.SEEDING) &&
    checkTaskIsSeeder(task)
})

const isPaused = computed(() => {
  const status = `${props.task?.status || ''}`
  return status === TASK_STATUS.PAUSED
})

/**
 * 暂停态的右下角文案。
 *
 * 「做种中暂停」与「下载中暂停」必须分开说：前者下载已完成、只剩上传，
 * 统一写「已暂停」会让人以为文件没下完（用户报的形态）。判据用引擎的
 * seeder 标志；部分恢复中的任务会短暂缺 bittorrent 元信息，再用
 * 「已下载 ≥ 已知总长」兜一层。
 */
const pausedStatusText = computed(() => {
  const task = props.task || {}
  const total = Number(task.totalLength) || 0
  const completed = Number(task.completedLength) || 0
  const seeding = checkTaskIsSeeder(task) || (checkTaskIsBT(task) && total > 0 && completed >= total)
  return t(seeding ? 'task.status-paused-seeding' : 'task.status-paused')
})

const isPendingFileSelection = computed(() => {
  const task = props.task || {}
  const gid = task.gid ? `${task.gid}` : ''
  if (!gid) return false
  return !!(pendingFileSelection.value && pendingFileSelection.value[gid])
})

const connectingStatusText = computed(() => {
  const task = props.task || {}
  if (isPendingFileSelection.value) return ''
  const total = Number(task.totalLength)
  const completed = Number(task.completedLength)

  if (isEd2kTask(task) && completed === 0) {
    const taskStatus = `${task.status || ''}`
    if (taskStatus === TASK_STATUS.COMPLETE || taskStatus === TASK_STATUS.ERROR || taskStatus === TASK_STATUS.PAUSED) return ''
    const statusHint = `${task.statusHint || ''}`.trim()
    if (statusHint === 'task.ed2k-searching-sources') return t(statusHint)
    return t('task.ed2k-searching-sources')
  }

  // 首片窗口不单独出文案：BT/磁力按片落盘，首片校验完成前 completedLength
  // 本来就是 0，界面照常显示 `0 KB / 总大小 / 百分比` 即可（与 qB 一致）。
  // 根因（引擎暂停、分母口径）修好后这段窗口很短，再多一套「正在下载首个
  // 分片 / 已接收 X」的文案反而像在掩盖问题。
  // 唯一保留的说明是**磁力还没拿到元信息**（total 未知，界面确实没有任何
  // 可显示的数字）；这一档优先用 `magnetHintText` 的「已连 N 个节点 /
  // 等待了多久」，比一句固定文案更有信息量。
  if (
    `${task.status || ''}` === TASK_STATUS.ACTIVE &&
    completed === 0 &&
    total <= 0 &&
    isMagnetTask(task)
  ) {
    return magnetHintText.value || t('task.magnet-fetching-metadata')
  }

  if (total > 0 || completed > 0) return ''

  const engineConnectingHints = ['task.status-waiting']
  const hintConnectingHints = ['task.waiting-download-data', 'task.magnet-fetching-metadata', 'task.ed2k-searching-sources']
  const taskStatus = `${task.status || ''}`
  if (taskStatus === TASK_STATUS.ACTIVE) {
    const statusHint = `${task.statusHint || ''}`.trim()
    if (hintConnectingHints.includes(statusHint) && statusHint !== 'task.waiting-download-data') {
      return t(statusHint)
    }
    return ''
  }
  const engineStatus = `${task.engineStatus || ''}`.trim()
  const statusHint = `${task.statusHint || ''}`.trim()
  if (engineConnectingHints.includes(engineStatus)) return t(engineStatus)
  if (hintConnectingHints.includes(statusHint)) return t(statusHint)
  return ''
})

const statusRightText = computed(() => {
  const task = props.task || {}
  if (isPendingFileSelection.value) return t('task.pending-file-selection')
  if (isMagnetTask(task)) return ''
  const raw = `${task.statusRightText || ''}`.trim()
  if (!raw) return ''
  if (raw.startsWith('task.')) return t(raw)
  return raw
})

/**
 * 界面显示用的「已下载」字节数。
 *
 * 引擎的 `completedLength` 是分片级精确值：一整片（这个种子 8 MB）校验
 * 落盘才变一次，低速率下几十秒才跳；`liveCompletedLength` 是叠加了在途片
 * 已收字节的连续值，每秒都在涨。旧引擎没有后者时回退到精确值。
 */
const displayCompletedLength = computed(() => {
  const task = props.task || {}
  const live = Number(task.liveCompletedLength)
  if (Number.isFinite(live) && live > 0) return live
  return Number(task.completedLength) || 0
})

const remaining = computed(() => {
  const { totalLength, downloadSpeed } = props.task
  return timeRemaining(totalLength, displayCompletedLength.value, downloadSpeed)
})

const downloadPercentText = computed(() => {
  const { totalLength } = props.task || {}
  const total = Number(totalLength)
  if (!(total > 0)) return ''
  const percent = calcProgress(total, displayCompletedLength.value)
  if (!Number.isFinite(percent)) return ''
  return `${percent}%`
})

const completionTime = computed(() => {
  // 优先用引擎的完成时间戳；旧记录/历史任务回退到 savedAt
  const timestamp = Number(props.task.finishedAt) || props.task.savedAt || Date.now()
  const date = new Date(timestamp)
  return date.toLocaleString()
})

const magnetHintText = computed(() => {
  const zero = Number(props.task.downloadSpeed) === 0
  const isMagnet = isMagnetTask(props.task)
  if (!(isMagnet && zero)) return ''
  const s = magnetStatuses.value[props.task.gid]
  if (!s) return t('task.magnet-fetching-metadata')
  const { peerCount = 0, trackerCount = 0, elapsedSec = 0, phase = '', peerTrend = 'flat', globalLimitLow = false, pauseMetadata = false } = s
  const cfg = preferenceConfig.value || {}
  const dhtEnabled = Number(cfg['dht-listen-port'] || cfg.dhtListenPort || 0) > 0
  const trackersConfigured = `${cfg['bt-tracker'] || cfg.btTracker || ''}`.trim().length > 0
  const elapsedMin = Math.floor(elapsedSec / 60)

  const metadataReady = props.task.totalLength > 0 && props.task.files && props.task.files.length > 0
  if (metadataReady) return ''

  if (phase === 'no_trackers' || (peerCount === 0 && trackerCount === 0)) {
    const base = trackersConfigured ? t('task.magnet-status-contacting-trackers', { trackerCount }) : t('task.magnet-status-no-trackers')
    const suggest = t('task.magnet-suggest-add-trackers')
    return `${base}，${suggest}`
  }
  if (phase === 'contacting_trackers' || (peerCount === 0 && trackerCount > 0)) {
    const base = t('task.magnet-status-contacting-trackers', { trackerCount })
    if (elapsedMin >= 2) {
      const wait = t('task.magnet-status-long-wait') + ' ' + t('task.magnet-status-elapsed-minutes', { minutes: elapsedMin })
      const extra = dhtEnabled ? '' : (' ' + t('task.magnet-suggest-open-port'))
      const limit = globalLimitLow ? (' ' + t('task.magnet-suggest-limit')) : ''
      const paused = pauseMetadata ? (' ' + t('task.magnet-suggest-unpause-metadata')) : ''
      return `${base}，${wait}${extra}${limit}${paused}`
    }
    return base
  }
  const peersText = t('task.magnet-status-peers', { peerCount })
  const trackersText = t('task.magnet-status-trackers', { trackerCount })
  if (elapsedMin >= 2) {
    const wait = t('task.magnet-status-long-wait') + ' ' + t('task.magnet-status-elapsed-minutes', { minutes: elapsedMin })
    const trendText = peerTrend === 'up' ? t('task.magnet-trend-up') : (peerTrend === 'down' ? t('task.magnet-trend-down') : t('task.magnet-trend-flat'))
    const limit = globalLimitLow ? (' ' + t('task.magnet-suggest-limit')) : ''
    const paused = pauseMetadata ? (' ' + t('task.magnet-suggest-unpause-metadata')) : ''
    return `${peersText}，${trackersText}，${wait}，${trendText}${limit}${paused}`
  }
  const trendText = peerTrend === 'up' ? t('task.magnet-trend-up') : (peerTrend === 'down' ? t('task.magnet-trend-down') : '')
  return `${peersText}，${trackersText}${trendText ? '，' + trendText : ''}`
})

const taskPriority = computed(() => {
  const task = props.task || {}
  // 优先用引擎任务状态里的 priority（新增任务/热修改均以引擎为准），
  // 旧历史记录没有该字段时回退本地映射。
  if (task.priority !== undefined && task.priority !== null && task.priority !== '') {
    const value = Number(task.priority)
    if (Number.isFinite(value)) return value
  }
  const gid = task.gid
  const map = taskPriorities.value || {}
  return (gid && map[gid]) ? Number(map[gid]) : 0
})

const taskPriorityLabel = computed(() => t(getTaskPriorityLabelKey(taskPriority.value)))

const shareRatio = computed(() => {
  if (!props.task) return 0
  const { totalLength, uploadLength } = props.task
  return calcRatio(totalLength, uploadLength)
})

function updateStatusTruncation () {
  nextTick(() => {
    const el = statusText.value
    if (!el || !el.scrollWidth || !el.clientWidth) {
      isStatusTruncated.value = false
      return
    }
    isStatusTruncated.value = el.scrollWidth > el.clientWidth
  })
}

/// 速度项之间的水平间距（= `.task-speed-text` 的 margin-left: 0.375rem）
const SPEED_ITEM_GAP = 6

/**
 * 按**本行真正可用的宽度**裁掉放不下的速度项。
 *
 * 旧实现用「右栏自身 clientWidth」当可用宽度：右栏是 `flex: 0 0 auto`，
 * 宽度永远等于内容宽度，于是它永远"放得下" —— 真正的溢出交给卡片
 * `overflow: hidden` 硬裁，磁贴视图里就变成"只剩第一项（BT 是上传速度），
 * 其余全被裁掉"（用户报的形态）。另外旧实现每项都 +6 当间距，和已有的
 * margin 重复计算，列表视图里**连接数这一项永远会被误藏**。
 *
 * 现在：可用宽度 = 整行宽度 − 左栏占位；放不下就从尾部隐藏，留出的
 * 一定是完整项（不会半截）。只放得下一项时保「下载速度」。
 */
function recalcSpeedItems () {
  nextTick(() => {
    const root = instance?.proxy?.$el
    if (!root) return
    const containers = root.querySelectorAll('.task-speed-info')
    containers.forEach(container => {
      const parent = container.parentElement
      const row = parent?.parentElement
      if (!parent || !row) return
      const left = row.querySelector('.task-progress-info-left')
      const leftWidth = left ? left.getBoundingClientRect().width : 0
      const availableWidth = Math.max(0, row.clientWidth - leftWidth)
      if (!availableWidth) return

      const items = Array.from(container.querySelectorAll('.task-speed-text'))
      if (!items.length) return

      items.forEach(item => { item.style.display = '' })

      const widths = items.map(item => item.getBoundingClientRect().width)
      const gapCount = Math.max(0, items.length - 1)
      let totalWidth = widths.reduce((sum, w) => sum + w, 0) + gapCount * SPEED_ITEM_GAP
      let fitCount = items.length

      while (totalWidth > availableWidth && fitCount > 1) {
        fitCount--
        totalWidth -= widths[fitCount] + SPEED_ITEM_GAP
      }

      const keep = items.slice(0, fitCount)
      const download = container.querySelector('.task-speed-text.is-download')
      const visible = download && !keep.includes(download) ? [download] : keep

      items.forEach(item => {
        item.style.display = visible.includes(item) ? '' : 'none'
      })
    })
  })
}

watch(connectingStatusText, () => {
  updateStatusTruncation()
})

watch(() => props.task?.status, () => {
  nextTick(() => recalcSpeedItems())
})

// 数字文案一变（`999 KB/s` → `1.0 MB/s`、剩余时间换位）每项宽度就变：
// 不重算就会出现"放得下却仍被藏、放不下却露出半截"。按 300ms 合并，
// 避免每秒每行都强制重排。
let _fitTimer = null
watch(() => [
  props.task?.downloadSpeed,
  props.task?.uploadSpeed,
  props.task?.numSeeders,
  props.task?.connections,
  displayCompletedLength.value,
  remaining.value
].join('|'), () => {
  if (_fitTimer) clearTimeout(_fitTimer)
  _fitTimer = setTimeout(() => {
    _fitTimer = null
    recalcSpeedItems()
  }, 300)
})

watch(() => props.viewMode, () => {
  nextTick(() => recalcSpeedItems())
})

onMounted(() => {
  updateStatusTruncation()
  nextTick(() => recalcSpeedItems())
  if (typeof window !== 'undefined') {
    _handleResize = () => {
      // 每个任务行都会挂一个 resize 监听：拖动窗口时每秒上百次回调 × 行数，
      // 每次都要读 DOM 尺寸（强制重排）⇒ 明显掉帧。合并成 100ms 一次。
      if (_resizeDebounceTimer) {
        clearTimeout(_resizeDebounceTimer)
      }
      _resizeDebounceTimer = setTimeout(() => {
        _resizeDebounceTimer = null
        updateStatusTruncation()
        recalcSpeedItems()
      }, 100)
    }
    window.addEventListener('resize', _handleResize)
  }
})

onBeforeUnmount(() => {
  if (_fitTimer) {
    clearTimeout(_fitTimer)
    _fitTimer = null
  }
  if (typeof window !== 'undefined' && _handleResize) {
    window.removeEventListener('resize', _handleResize)
    _handleResize = null
  }
  if (_resizeDebounceTimer) {
    clearTimeout(_resizeDebounceTimer)
    _resizeDebounceTimer = null
  }
})
</script>

<style lang="scss">
/* 左右两栏改成**内容自适应的 flex**：以前用 el-col 按栅格定死宽度
   （左栏 lg 只有 25%），「一对音视频」的大小 + 百分比 + 标记一长就被裁掉，
   而右边明明还有大片空余。现在左栏按需伸展、右栏只占自己需要的宽度。 */
.task-progress-info {
  display: flex;
  /* 必须 center，不能用 baseline：右栏（速度/ETA 那一列）第一行里带着
     14px 的行内图标（vertical-align:middle 的 <i>），它会把右栏的
     "首行基线"压到比自己文字更低的位置——baseline 对齐时右栏整体被顶低
     约 4px，看起来就是"右下角信息比左侧往下偏"。两侧都是一行、行高一致，
     center 与 baseline 的差异只体现在这段偏移上（实测：改前右侧文字 top
     比左侧低 4px，改后完全一致）。 */
  align-items: center;
  /* 右栏（速度 / 剩余时间 / 完成时间）必须贴住卡片右边。
     列表视图靠左栏 `flex: 1 1 auto` 把空隙吃掉，看不出问题；但磁贴视图里
     左栏被改成了 `flex: 0 0 auto`（见 .task-item--grid 覆盖），两栏都不
     伸长了，整行就会靠左挤成一团、右侧空出一大片。space-between 让剩余
     空间落在两栏之间，两种视图下右栏都在最右侧。 */
  justify-content: space-between;
  font-size: 0.75rem;
  line-height: 0.875rem;
  min-height: 0.875rem;
  color: #9B9B9B;
  margin-top: 0.6rem;
  overflow: hidden;
  i {
    font-style: normal;
  }
}

.task-progress-info-left {
  flex: 1 1 auto;
  min-width: 0; // 允许被右栏挤压：真放不下时才省略，而不是溢出压住右栏
  min-height: 0.875rem;
  text-align: left;
  overflow: hidden;

  // 进度文字仅保证不换行，不进入省略模式：右边 speed-info 列还有空余空间时
  // 不应提前截断成 "12.3 MB / 45.6 MB …"
  & > div {
    white-space: nowrap;
    min-width: 0; // 允许flex收缩但保持内容可见
  }

  // 在网格视图下给任务大小信息更多空间
  .task-item--grid & {
    flex: 0 0 auto; // 防止收缩
    min-width: 120px; // 设置最小宽度确保任务大小信息完整显示
  }
}
.task-progress-percent {
  margin-left: 0;
}
.task-progress-sep {
  display: inline-block;
  width: 1px;
  height: 0.625rem;
  background: currentColor;
  opacity: 0.65;
  margin: 0 0.25rem;
  vertical-align: middle;
  position: relative;
  top: -1px;
}
/* 「一对音视频」标记：与大小文字同色系但更淡，不抢进度数字的注意力 */
.task-pair-hint {
  opacity: 0.75;
}
.task-proto-hint {
  opacity: 0.75;
}
/* 直播录制信息行：录制图标（状态左侧）+ 当前状态 + 已录制时长 · 大小 */
.task-live-info {
  display: flex;
  align-items: center;
  /* flex 子项在挤压时会各自换行（文本里的空格就是断点）—— 直播信息必须是
     一行，放不下时交给外层 overflow: hidden 裁掉（与其它行的口径一致） */
  white-space: nowrap;
  /* 分隔条在 flex 行里由 align-items:center 居中即可：全局的 `top:-1px` 是
     给**行内文本**语境校的（vertical-align:middle 的基准不同），在 flex 里
     会把它整体抬高 1px —— 看起来就是"横杠向上偏移"（实测 sep 中心比文字
     中心高 1px，置 0 后完全对齐）。 */
  .task-progress-sep {
    top: 0;
  }
  .task-live-record {
    display: inline-flex;
    align-items: center;
    height: 0.875rem;
    margin-right: 0.25rem;
    /* 非录制态（暂停/完成/失败）随文字色变灰；录制中才是红点 */
    color: inherit;
    opacity: 0.65;
    & > svg {
      display: block;
    }
    &.is-recording {
      color: var(--lc-color-danger, #f56c6c);
      opacity: 1;
    }
  }
}
.task-progress-info-right {
  flex: 0 0 auto; // 速度/时间等右栏内容只占自己需要的宽度
  max-width: 100%; // 极端窄卡：最多占满整行，绝不把内容顶出卡片被硬裁
  min-height: 0.875rem;
  text-align: right;
  overflow: hidden;
}
.task-speed-info {
  font-size: 0;
  white-space: nowrap;
  & > .task-speed-text {
    margin-left: 0.375rem;
    font-size: 0;
    line-height: 0.875rem;
    vertical-align: middle;
    display: inline-block;
    &:first-of-type {
      margin-left: 0;
    }
    & > i, & > span {
      height: 0.875rem;
      line-height: 0.875rem;
      display: inline-block;
      vertical-align: middle;
    }
    & > i {
      margin-right: 0.125rem;
    }
    & > span {
      font-size: 0.75rem;
    }
  }
}
.task-completion-time {
  font-size: 0.75rem;
  line-height: 0.875rem;
  color: #9B9B9B;
  text-align: right;
  min-height: 0.875rem;
}
.task-magnet-hint {
  font-size: 0.75rem;
  line-height: 0.875rem;
  min-height: 0.875rem;
  color: #9B9B9B;
}
.task-magnet-hint--ellipsis {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  width: 100%;
}
.task-magnet-hint-row {
  margin-top: 2px;
}
</style>
