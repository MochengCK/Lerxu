<template>
  <div :key="task.gid" :class="['task-item', `task-item--${viewMode}`]" v-on:dblclick="onDbClick">
    <div v-if="showTaskTypeBadge" class="task-type-badge" :class="[`task-type-badge--${taskType}`, { 'is-magnet-en': taskType === 'magnet' && taskTypeLabel === 'Magnet' }]">
      <span class="task-type-badge__text">{{ taskTypeLabel }}</span>
    </div>
    <div class="task-name" :style="{ marginRight: `${taskNameRightInset}px` }">
      <mo-hover-tip
        effect="dark"
        :content="taskFullName"
        placement="top"
        :open-delay="500"
        :disabled="!taskNameTruncated"
      >
        <span ref="taskNameText" :class="['task-name__text', { 'is-truncated': taskNameTruncated }]">{{ taskFullName }}</span>
      </mo-hover-tip>
    </div>
    <mo-task-item-actions ref="taskActions" mode="LIST" :task="task" />
    <div class="task-progress">
      <mo-task-progress
        :completed="isVerifying ? verifyVerified : Number(task.completedLength)"
        :total="isVerifying ? verifyTotal : Number(task.totalLength)"
        :gid="task.gid ? `${task.gid}` : ''"
        :status="taskStatus"
        :speed="Number(task.downloadSpeed)"
        :pending-selection="isPendingFileSelection"
        :fetching-metadata="isFetchingMetadata && !isLiveTask"
        :is-live="isLiveTask"
        :pair-gids="pairGids"
        :pair-member-count="pairMemberCount"
        :is-pair="isPairTask"
        :merged="isMergedPair"
        :merge-skipped="isMergeSkippedPair"
      />
      <mo-task-progress-info :task="task" :view-mode="viewMode" />
    </div>
  </div>
</template>

<script setup>
import { ref, computed, watch, onMounted, onBeforeUnmount, nextTick } from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessage } from 'element-plus'
import { createMsg } from '@/components/Msg'
import { basename } from 'node:path'
import { checkTaskIsSeeder, getTaskName, ellipsis, isEd2kTask, isMagnetTask, getTaskUris, isSftpUri } from '@shared/utils'
import { TASK_STATUS } from '@shared/constants'
import { openItem, getTaskActualPath } from '@/utils/native'
import { getPairGidCandidates, isPairRow } from '@/utils/taskPair'
import { commands } from '@/components/CommandManager/instance'
import { usePreferenceStore, useTaskStore } from '@/store'
import { storeToRefs } from 'pinia'

const props = defineProps({
  task: {
    type: Object
  },
  viewMode: {
    type: String,
    default: 'list'
  },
  resizeVersion: {
    type: Number,
    default: 0
  }
})

defineOptions({
  name: 'mo-task-item'
})

const { t } = useI18n()
const msg = createMsg(ElMessage, { showClose: true })

const preferenceStore = usePreferenceStore()
const taskStore = useTaskStore()
const { config: preferenceConfig } = storeToRefs(preferenceStore)
const { taskDisplayNames, pendingFileSelection } = storeToRefs(taskStore)

const taskNameTruncated = ref(false)
const taskNameText = ref(null)
const taskActions = ref(null)
// 任务名右侧要避开的操作区宽度：操作栏是绝对定位，默认给 170px；
// 校验/安全扫描文字等把操作栏撑宽时同步加大，避免按钮压到任务名上才触发截断
const MIN_TASK_NAME_RIGHT_INSET = 170
const taskNameRightInset = ref(MIN_TASK_NAME_RIGHT_INSET)
let actionsResizeObserver = null

const showTaskTypeBadge = computed(() => preferenceConfig.value?.showTaskTypeBadge === true)

const taskType = computed(() => {
  const type = props.task?.taskType ? `${props.task.taskType}`.toLowerCase() : ''
  const hasInfoHash = !!(props.task?.infoHash)
  const hasBittorrent = !!(props.task?.bittorrent)
  // SFTP 靠地址识别：引擎把它和 HTTP 一样当普通单文件任务，没有额外字段
  if (getTaskUris(props.task).some(isSftpUri)) return 'sftp'
  if (type === 'ed2k' || isEd2kTask(props.task)) return 'ed2k'
  if (['bt', 'magnet', 'http', 'https', 'ftp'].includes(type)) {
    if (type === 'http' && (hasBittorrent || hasInfoHash)) {
      const btInfo = hasBittorrent && props.task.bittorrent?.info
      return btInfo ? 'bt' : 'magnet'
    }
    return type
  }
  if (hasBittorrent || hasInfoHash) {
    const btInfo = hasBittorrent && props.task.bittorrent?.info
    return btInfo ? 'bt' : 'magnet'
  }
  return 'http'
})

const taskTypeLabel = computed(() => {
  const typeMap = {
    bt: 'BT',
    magnet: t('task.task-type-magnet') || 'Magnet',
    http: 'HTTP',
    https: 'HTTPS',
    ftp: 'FTP',
    sftp: 'SFTP',
    ed2k: 'ED2K'
  }
  return typeMap[taskType.value] || 'HTTP'
})

const isSeeder = computed(() => checkTaskIsSeeder(props.task))
const taskStatus = computed(() => {
  if (isSeeder.value && props.task.status === TASK_STATUS.ACTIVE) {
    return TASK_STATUS.SEEDING
  }
  return props.task.status
})

// 已有数据校验中：进度条展示校验进度（已处理/应处理），而不是下载进度
const isVerifying = computed(() => {
  const task = props.task || {}
  if (task.verifying !== true) return false
  const total = Number(task.totalLength) || 0
  const completed = Number(task.completedLength) || 0
  // 已完成的做种任务恢复：进度本应保持满格，不能因为后台校验把进度条拉回 0
  if (total > 0 && completed >= total) return false
  return true
})
const verifyVerified = computed(() => Number(props.task?.verifyProgress?.verifiedLength) || 0)
const verifyTotal = computed(() => Number(props.task?.verifyProgress?.totalLength) || 0)

const isPendingFileSelection = computed(() => {
  const gid = props.task?.gid ? `${props.task.gid}` : ''
  if (!gid) return false
  return !!(pendingFileSelection.value && pendingFileSelection.value[gid])
})

// 正在获取数据：进度条上还没有任何可展示的量。两种情形：
//   1) 磁力任务元数据就绪前（任务名此刻还是临时的）；
//   2) 任何任务"已经开始但一个字节都没到"——HLS 要先取播放列表（大清单不再
//      预探测分片大小，总长是随后估算出来的），普通 HTTP 也要先握手。
// 这两种情形进度恒为 0，交给进度条上的"从左到右"扫光动效表示在动
// （BT 取元数据时就是这个动效，用户点名要一致）。
const isFetchingMetadata = computed(() => {
  const task = props.task || {}
  if (`${task.status || ''}` !== TASK_STATUS.ACTIVE) return false
  if (isVerifying.value) return false
  if (isMagnetTask(task)) return true
  // 待选择文件有自己的一档（橙色底槽），不叠加扫光
  if (isPendingFileSelection.value) return false
  // 首片还没校验落盘：**不管有没有速度**都交给扫光。BT/磁力按片落盘，
  // 这段窗口里没有"确定进度"可画 —— 若按速度外推，就会出现"条在往前挪、
  // 左下角一直是 0"的割裂（用户报的正是这个）。
  return Number(task.completedLength || 0) === 0
})

/**
 * 直播任务（引擎 isLive 置位后恒真）：进度条不画百分比，改走「录制专属」
 * 三态视觉 —— 录制中流动光带 / 暂停减速变灰 / 完成绿色铺满（见
 * TaskProgress.vue 的 .is-live）。录制没有"总长"这个分母，装成一根会走到
 * 100% 的下载条是假的。
 */
const isLiveTask = computed(() => {
  const task = props.task || {}
  return task.isLive === true
})

function getCompletedDisplayName (task) {
  // 「一对音视频」在列表里显示的是**合并产物**的名字（画面流名字去掉角色标记，
  // 与合并落盘的名字同一套规则），而不是 `xxx_video.mp4` 这种"零件名"。
  // 只剩一条成员时（合并已完成 / 伙伴被删）不再用它：那时磁盘上就是那一个文件。
  // mergeSkipped（重试耗尽 / 缺另一半 / 合并失败）同理：产物不存在，
  // 卡片必须显示成员文件的实际名字，不能还挂着没落盘的 `.mkv` 预览名。
  if (isPairRow(task) && task.mergeSkipped !== true && Number(task.pairCount) >= 2 && task.pairDisplayName) {
    return `${task.pairDisplayName}`
  }
  const config = preferenceConfig.value || {}
  const suffix = config.downloadingFileSuffix || ''
  const path = getTaskActualPath(task, config)
  const base = basename(path || '')
  if (suffix && base.endsWith(suffix)) {
    return base.slice(0, -suffix.length)
  }
  return base
}

/** 折叠记录身上"已经固定下来的显示名"：任一成员 gid 上写着都算。 */
function getCachedDisplayName (task) {
  const map = taskDisplayNames.value || {}
  for (const gid of getPairGidCandidates(task)) {
    if (map[gid]) {
      return `${map[gid]}`
    }
  }
  return ''
}

/**
 * 这条记录是"一对音视频"折叠出来的，**而且还没合并出产物** —— 显示名用
 * 折叠后的产物名（`pairDisplayName`）。
 *
 * 判据不能用 `pairCount >= 2`：成员下完被摘掉后（历史/引擎侧的正常变化）它会掉到 1，
 * 名字就会退回成零件的名字（`xxx_audio.m4a`）。合并成功后
 * `afterBilibiliMerge` 会把记录的名字改成落盘产物名（`task.name`），
 * 所以这里用 `dashMerged` 收口即可。
 */
const isPendingPair = computed(() => {
  const task = props.task
  const merged = task && (task.dashMerged === true || task.pairMerged === true)
  // mergeSkipped 的配对不会再产出合并文件，名字必须回到成员文件的真实名字，
  // 不能算作"待合并"继续用产物预览名。
  const skipped = task && task.mergeSkipped === true
  return !!(isPairRow(task) && !merged && !skipped && task.pairDisplayName)
})

const pairGids = computed(() => {
  const task = props.task
  if (!isPairRow(task)) {
    return []
  }
  return (task.pairGids || []).map(g => `${g}`)
})

const pairMemberCount = computed(() => {
  const task = props.task
  return isPairRow(task) ? Number(task.pairCount) || 0 : 0
})

// 记录级的"这是一对音视频"标记：**用 isPair/pairId，不看还剩几条流**。
// 折叠记录在成员被摘掉后仍带 isPair/pairId，用它才能让进度条在
// "下载完成 → 待合并 → 合并中" 这几档之间稳定切换。
const isPairTask = computed(() => {
  const task = props.task || {}
  return task.isPair === true || !!task.pairId
})

// 已经合并出产物（`afterBilibiliMerge` 落的 dashMerged）：回到普通满格绿。
// 判据看**整对**（`pairMerged`：任一成员带 dashMerged）—— 产物通常落在
// "后下完、触发合并"的那条成员上，而它未必是记录的主记录；只看主记录的
// `dashMerged` 会在另一半还没被清掉时判成"没合并"，于是又回到"待合并/正在合并"。
const isMergedPair = computed(() => {
  const task = props.task || {}
  return task.dashMerged === true || task.pairMerged === true
})

// 这一对**不会再合并**了（重试耗尽 / 缺另一半 / 合并失败收尾）：进度条与文案
// 都按普通"已完成"收尾，不再显示黄条与"等待合并…"。
const isMergeSkippedPair = computed(() => {
  const task = props.task || {}
  return task.mergeSkipped === true
})

// 还没合并出产物的配对记录：预览名（含「视频 → 合并格式」选定的扩展名）
// 必须压过 taskDisplayNames 里的成员零件名缓存 —— 合并阶段成员完成事件
// 曾把 `xxx_video.mp4` 写进缓存，不压过它卡片就会一直显示源文件的 MP4。
const pairPreviewName = computed(() => {
  if (!isPendingPair.value) {
    return ''
  }
  return `${props.task.pairDisplayName || ''}`
})

const taskFullName = computed(() => {
  const task = props.task
  const isStopped = !!task && (task.status === TASK_STATUS.COMPLETE || task.status === TASK_STATUS.MERGING)
  if (pairPreviewName.value) return pairPreviewName.value
  const cached = isStopped ? getCachedDisplayName(task) : ''
  if (cached) return cached
  if (isPendingPair.value) return `${task.pairDisplayName}`
  if (isStopped) return getCompletedDisplayName(task)
  return getTaskName(task, {
    defaultName: t('task.get-task-name'),
    hashFallbackLabel: t('task.magnet-pending-name'),
    maxLen: -1
  })
})

const taskName = computed(() => {
  const task = props.task
  const isStopped = !!task && (task.status === TASK_STATUS.COMPLETE || task.status === TASK_STATUS.MERGING)
  if (pairPreviewName.value) return ellipsis(pairPreviewName.value, 64)
  const cached = isStopped ? getCachedDisplayName(task) : ''
  if (cached) return ellipsis(cached, 64)
  if (isPendingPair.value) return ellipsis(`${task.pairDisplayName}`, 64)
  if (isStopped) return ellipsis(getCompletedDisplayName(task), 64)
  return getTaskName(task, {
    defaultName: t('task.get-task-name'),
    hashFallbackLabel: t('task.magnet-pending-name')
  })
})

watch(() => props.task?.status, (val) => {
  if (val === TASK_STATUS.COMPLETE || val === TASK_STATUS.MERGING) {
    ensureFixedDisplayName()
  }
}, { immediate: true })

watch(taskFullName, () => {
  updateTaskNameTruncation()
}, { immediate: true })

watch(() => props.resizeVersion, () => {
  updateTaskNameTruncation()
})

function ensureFixedDisplayName () {
  const task = props.task
  const gid = task?.gid ? `${task.gid}` : ''
  if (!gid) return
  // 还没合并出产物的配对记录不固定名字：显示名要跟着「合并格式」与合并结果走
  //（成功 → 主流程写入产物名；失败/跳过 → 回落到成员文件的真实名字）。
  if (isPendingPair.value) return
  // 配对记录：任一成员 gid 上已经有固定名就不用再写（合并完成后主流程会写
  // 在"最后下完的那条"的 gid 上）
  if (getCachedDisplayName(task)) return
  const name = getCompletedDisplayName(task)
  if (name) {
    taskStore.setTaskDisplayName({ gid, name })
  }
}

function updateTaskNameTruncation () {
  nextTick(() => {
    const el = taskNameText.value
    if (!el || !el.scrollWidth || !el.clientWidth) {
      taskNameTruncated.value = false
      return
    }
    taskNameTruncated.value = el.scrollWidth > el.clientWidth
  })
}

function measureTaskNameRightInset () {
  const el = taskActions.value?.$el || taskActions.value
  if (!el) return
  // 按操作栏里第一个可见按钮的实际左边缘来留距离。操作栏自身的
  // padding / 按钮热区 / 过渡 transform 都不该把任务名提前截掉，
  // 否则渐隐会和右侧图标之间隔着很大一段空白。
  const hostEl = (typeof el.closest === 'function' && el.closest('.task-item')) || null
  const elRect = typeof el.getBoundingClientRect === 'function' ? el.getBoundingClientRect() : null
  let firstActionLeft = Infinity
  if (el && typeof el.querySelectorAll === 'function' && elRect) {
    const actions = el.querySelectorAll('.task-item-action')
    for (const action of actions) {
      if (!action || typeof action.getClientRects !== 'function' || !action.getClientRects().length) continue
      const rect = action.getBoundingClientRect()
      if (!rect.width || !rect.height) continue
      // 测“看得见的图标/校验文字”的左边缘，而不是按钮热区矩形：
      // verify 栏的文案有 margin-left:-17px，热区矩形会比实际可见内容靠右，
      // 用它算会把任务名压到校验文案上；普通按钮热区则含 5px padding，
      // 用它算又会显得离图标偏远。统一按可见内容量。
      let contentLeft = Infinity
      const visuals = action.querySelectorAll('svg, .task-security-scan-label')
      for (const visual of visuals) {
        if (visual.closest('.task-verify-panel')) continue
        if (typeof visual.getClientRects !== 'function' || !visual.getClientRects().length) continue
        const vr = visual.getBoundingClientRect()
        if (!vr.width || !vr.height) continue
        if (vr.left < contentLeft) contentLeft = vr.left
      }
      let left = Number.isFinite(contentLeft) ? contentLeft : rect.left
      const ul = action.closest('.task-item-actions')
      if (ul && ul.offsetParent === el) {
        // verify 栏滑入/滑出时 ul 上有 translateX 过渡，量布局位置时
        // 要把这段 transform 扣掉，否则过渡中途会把间距算大。
        const ulLayoutLeft = elRect.left + ul.offsetLeft
        const transformDx = ul.getBoundingClientRect().left - ulLayoutLeft
        left -= transformDx
      }
      if (left < firstActionLeft) firstActionLeft = left
    }
  }
  let next = MIN_TASK_NAME_RIGHT_INSET + 12
  if (hostEl && Number.isFinite(firstActionLeft)) {
    const hostRect = hostEl.getBoundingClientRect()
    const cs = getComputedStyle(hostEl)
    const contentRight = hostRect.right -
      (parseFloat(cs.borderRightWidth) || 0) -
      (parseFloat(cs.paddingRight) || 0)
    const ACTION_GAP = 6
    next = Math.ceil(contentRight - (firstActionLeft - ACTION_GAP))
  } else {
    const width = el && typeof el.getBoundingClientRect === 'function'
      ? el.getBoundingClientRect().width
      : 0
    next = Math.max(MIN_TASK_NAME_RIGHT_INSET, Math.ceil(width) + 12)
  }
  next = Math.max(0, next)
  if (next !== taskNameRightInset.value) {
    taskNameRightInset.value = next
  }
}

watch(taskNameRightInset, () => {
  updateTaskNameTruncation()
})

function onDbClick () {
  const { status } = props.task
  const { COMPLETE, WAITING, PAUSED, ACTIVE, MERGING } = TASK_STATUS
  if (status === COMPLETE) {
    openTask()
    return
  }
  if (status === MERGING) return
  if ([WAITING, PAUSED, ACTIVE].includes(status)) {
    commands.emit('show-task-progress', { task: props.task })
    return
  }
  toggleTask()
}

async function openTask () {
  const tn = taskName.value
  msg.info(t('task.opening-task-message', { taskName: tn }))
  const config = preferenceConfig.value || {}
  const fullPath = getTaskActualPath(props.task, config)
  const result = await openItem(fullPath)
  if (result) {
    msg.error(t('task.file-not-exist'))
  }
}

function toggleTask () {
  taskStore.toggleTask(props.task)
}

onMounted(() => {
  updateTaskNameTruncation()
  nextTick(() => {
    measureTaskNameRightInset()
    const el = taskActions.value?.$el || taskActions.value
    if (el && typeof ResizeObserver === 'function') {
      actionsResizeObserver = new ResizeObserver(() => measureTaskNameRightInset())
      actionsResizeObserver.observe(el)
    }
  })
})

onBeforeUnmount(() => {
  if (actionsResizeObserver) {
    actionsResizeObserver.disconnect()
    actionsResizeObserver = null
  }
})
</script>

<style lang="scss">
.task-item {
  position: relative;
  min-height: 96px;
  padding: 12px 12px;
  background-color: var(--lc-task-item-bg);
  border: 1px solid var(--lc-task-item-border);
  border-radius: 8px;
  margin-bottom: 16px;
  transition: border-color 0.25s cubic-bezier(.645,.045,.355,1);
  box-sizing: border-box;

  &:hover {
    border-color: var(--lc-task-item-hover-border);
  }

  .task-item-actions-wrapper {
    position: absolute;
    top: 12px;
    right: -4px;
  }

  &.task-item--grid {
    margin-bottom: 0;
    border: 1px solid var(--lc-task-item-border);
    border-radius: 8px;
    background-color: var(--lc-task-item-bg);
    height: 96px;
    min-height: 96px;
    padding: 12px 12px;
    overflow: visible;
    transition: border-color 0.25s cubic-bezier(.645,.045,.355,1);
    box-sizing: border-box;

    &:hover {
      border-color: var(--lc-task-item-hover-border);
    }

    .task-name {
      margin-right: 170px;
      margin-bottom: 0.75rem;

      .lc-hover-tip__trigger {
        display: block;
        overflow: hidden;
      }

      .task-name__text {
        font-size: 14px;
        line-height: 26px;
        display: block;
        overflow: hidden;
        white-space: nowrap;
        text-overflow: clip;

        /* 渐隐固定占末尾 24px，且不依赖 JS 检测结果即时生效；
           名称较短、没走到渐隐区时不受影响 */
        -webkit-mask-image: linear-gradient(to right, rgba(0, 0, 0, 1) calc(100% - 24px), rgba(0, 0, 0, 0));
        mask-image: linear-gradient(to right, rgba(0, 0, 0, 1) calc(100% - 24px), rgba(0, 0, 0, 0));
      }
    }

    .task-item-actions-wrapper {
      top: 12px;
      right: -4px;
      z-index: 10;
    }
  }
}

.task-type-badge {
  /* 任务类型水印：铺满卡片内容区后用 flex 做垂直居中，不再依赖
     `top:50% + height:0 + translateY(em)`——那套写法在 120px 字号下受
     字体行高/缩放影响很大，会在部分屏幕/DPI 下被推到卡片外。
     固定字号上限并裁剪到卡片内，任何分辨率/缩放/字体回退都不会溢出。 */
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: flex-start;
  padding: 0 8px;
  box-sizing: border-box;
  overflow: hidden;
  border-radius: inherit;
  font-size: 112px;
  font-weight: 700;
  color: #a8b8d8;
  text-transform: uppercase;
  letter-spacing: 1.5px;
  white-space: nowrap;
  user-select: none;
  pointer-events: none;
  opacity: 0.18;
  line-height: 1;

  .task-type-badge__text {
    display: block;
    /* 按「大写字母顶（cap）→ 基线（alphabetic）」裁剪行盒：浏览器不同字体/
       系统/分辨率下的 ascent/descent 差异不再参与居中，flex 居中即精确
       对齐大写字母的实际墨迹范围（Chrome 133+ 支持）。 */
    text-box: trim-both cap alphabetic;
  }

  /* 旧内核不支持 text-box 时退回按 em 修正视觉中心 */
  @supports not (text-box: trim-both cap alphabetic) {
    padding-bottom: 0.11em;
  }

  &.task-type-badge--magnet {
    font-size: 84px;

    &.is-magnet-en {
      font-size: 90px;
    }
  }

  &.task-type-badge--ed2k {
    font-size: 90px;
  }

  &.task-type-badge--sftp {
    font-size: 80px;
  }
}

.theme-dark .task-type-badge {
  color: #5f5b54;
  opacity: 0.16;
}

.theme-light.has-app-background-image .task-item,
.theme-dark.has-app-background-image .task-item {
  background-color: transparent;
  backdrop-filter: blur(var(--app-ui-frosted-blur-task-item, var(--app-ui-frosted-blur, 0px)));
  -webkit-backdrop-filter: blur(var(--app-ui-frosted-blur-task-item, var(--app-ui-frosted-blur, 0px)));
}

.theme-dark.has-app-background-image .task-item {
  border-color: var(--lc-task-item-hover-border);
}

.task-name {
  color: #505753;
  margin-bottom: 0.75rem;
  margin-right: 170px;
  margin-left: 0;
  min-height: 26px;

  /* mo-hover-tip trigger 默认 inline-flex 会撑开宽度，
     这里改为 block 并限制宽度，确保 text-overflow 生效 */
  .lc-hover-tip__trigger {
    display: block;
    overflow: hidden;
  }

  .task-name__text {
    font-size: 14px;
    line-height: 26px;
    display: block;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: clip;
    position: relative;

    /* 渐隐固定占末尾 24px，且不依赖 JS 检测结果即时生效；
       名称较短、没走到渐隐区时不受影响 */
    -webkit-mask-image: linear-gradient(to right, rgba(0, 0, 0, 1) calc(100% - 24px), rgba(0, 0, 0, 0));
    mask-image: linear-gradient(to right, rgba(0, 0, 0, 1) calc(100% - 24px), rgba(0, 0, 0, 0));
  }
}

/* SFTP 协议标识放在进度信息行（与「视频+音频」同一处），名称左侧不加标签 */
</style>
