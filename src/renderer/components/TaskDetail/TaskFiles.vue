<template>
  <div :class="['mo-task-files', { 'is-detail-mode': mode === 'DETAIL', 'is-compact': compact, 'is-table-scrolled': tableScrolled }]" v-if="files">
    <div class="mo-table-wrapper">
      <!-- 详情模式下任务下载中每秒刷新 files，必须用 row-key + reserve-selection：
           否则 el-table 依赖行对象身份维护勾选（cleanSelection 会剔除"不在数据里"的行），
           reactive 行对象每秒触发 setData 时会误清空用户勾选 -->
      <el-table
        ref="torrentTable"
        :height="computedTableHeight"
        :data="visibleRows"
        row-key="id"
        style="width: 100%"
        :row-class-name="rowClassName"
        @row-click="handleRowClick"
        @scroll="handleTableScroll">
        <!-- 自定义勾选：文件按 idx 记录，文件夹勾选=全选其下所有文件。
             不用 el-table 内置 selection，避免目录收起后隐藏行丢选/全选漏选 -->
        <el-table-column
          :width="selectionWidth"
          class-name="task-file-select">
          <template #header>
            <el-checkbox
              :model-value="allFilesSelected"
              :indeterminate="someFilesSelected && !allFilesSelected"
              :disabled="files.length === 0"
              @change="toggleAllSelection"
            />
          </template>
          <template #default="scope">
            <span class="task-file-check" @click.stop>
              <el-checkbox
                v-if="scope.row.kind === 'file'"
                :model-value="selectedIds.has(Number(scope.row.idx))"
                @change="toggleFileRow(scope.row)"
              />
              <el-checkbox
                v-else
                :model-value="folderState(scope.row).all"
                :indeterminate="folderState(scope.row).some && !folderState(scope.row).all"
                @change="toggleFolderRow(scope.row)"
              />
            </span>
          </template>
        </el-table-column>
        <el-table-column
          :label="t('task.file-name')"
          :min-width="nameMinWidth">
          <template #default="scope">
            <div class="mo-file-cell" :style="mode === 'DETAIL' ? null : { paddingLeft: `${scope.row.depth * 32}px` }">
              <i class="file-type-icon">
                <!-- 文件夹一律使用应用内文件夹图标：解析阶段的目录还没落盘，走系统图标
                     会按下载目录/驱动器特殊位置取图标，出现系统盘图标。 -->
                <mo-icon
                  v-if="scope.row.kind === 'folder'"
                  :name="bt ? 'bt-folder' : 'folder'"
                  width="14"
                  height="14"
                />
                <img
                  v-else-if="iconSrc(scope.row)"
                  class="file-type-img"
                  :src="iconSrc(scope.row)"
                  alt=""
                />
                <mo-icon
                  v-else-if="iconFailed.has(iconKeyOf(scope.row))"
                  :name="fileIconOf(scope.row)"
                  width="14"
                  height="14"
                />
              </i>
              <el-input
                v-if="editableNames && scope.row.source && scope.row.source.editing"
                size="small"
                v-model="scope.row.source.name"
                @blur="disableNameEdit(scope.row)"
                @keyup.enter="disableNameEdit(scope.row)"
                @dblclick="stopDblclick"
              />
              <mo-hover-tip v-else :content="editableNames ? t('task.double-click-to-edit') : scope.row.name" placement="top" :disabled="editableNames ? false : (!getOverflow(scope.row, 'name') || !scope.row.name)" :open-delay="300">
                <span
                  class="mo-file-name"
                  data-field="name"
                  :data-row-id="scope.row.id"
                  :class="{ 'is-truncated': getOverflow(scope.row, 'name'), 'is-folder-name': scope.row.kind === 'folder' }"
                  @mouseenter="handleNameMouseEnter($event, scope.row)"
                  @dblclick="handleNameDblclick(scope.row, $event)"
                >{{ scope.row.name }}</span>
              </mo-hover-tip>
            </div>
          </template>
        </el-table-column>
        <el-table-column
          :label="t('task.file-extension')"
          :width="extensionWidth"
          class-name="task-file-extension">
          <template #default="scope">{{ scope.row.kind === 'folder' ? '' : rowExtension(scope.row) }}</template>
        </el-table-column>
        <!-- 添加任务阶段：磁盘上已有同名数据时，展示本次可继承的已校验字节。
             没有已有数据（普通新任务）时整列不出现，避免每行都是 0 B 的噪声 -->
        <el-table-column
          v-if="mode === 'ADD' && showVerifiedColumn"
          :label="t('task.verified-size')"
          align="right"
          :width="verifiedWidth">
          <template #default="scope">
            <span v-if="scope.row.previewState === 'verifying'">{{ bytesToSize(scope.row.verifiedLength || 0) }}</span>
            <span v-else-if="scope.row.exists === false">—</span>
            <span v-else>{{ bytesToSize(scope.row.verifiedLength || 0) }}</span>
          </template>
        </el-table-column>
        <el-table-column
          v-if="mode === 'DETAIL'"
          :label="`%`"
          align="right"
          width="60"
          class-name="task-file-progress"
          :show-overflow-tooltip="false">
          <template #default="scope">{{ calcProgress(scope.row.length, scope.row.completedLength, 1) }}</template>
        </el-table-column>
        <el-table-column
          v-if="mode === 'DETAIL'"
          :label="`✓`"
          align="right"
          width="100">
          <template #default="scope">{{ bytesToSize(scope.row.completedLength) }}</template>
        </el-table-column>
        <el-table-column
          :label="t('task.file-size')"
          align="right"
          :width="sizeWidth">
          <template #default="scope">
            <span v-if="scope.row.sizeText !== undefined">{{ scope.row.sizeText }}</span>
            <span v-else>{{ bytesToSize(scope.row.length) }}</span>
          </template>
        </el-table-column>
        <!-- 调用方追加的表格列（如链接任务的 HLS / 优先性选项） -->
        <slot name="extra-columns" />
<!-- 操作列（表头「操作」）：**每一行都有播放按钮** —— 不能播的置灰
     （不是干脆不显示：按钮突然消失会让人以为"这个文件没有播放功能"，
     置灰 + 悬停说明原因才说得清）。视频与音频都走同一个独立播放器窗口。
     表头单元格也会带上 class-name，所以 .task-file-actions .cell 的
     padding:0 / 居中 对表头同样生效，52px 宽放得下这两个字。
     ⚠️ **播放功能暂时停用**（`MEDIA_PLAYER_ENABLED = false`，2026-10-06 用户要求
     "暂时先把前端的播放功能给禁用掉"）：这里**整列不渲染** —— 入口在前端看不见，
     而不是"按钮还在但点了没反应"。播放那一整条链路（`canPlay` / `playTip` /
     `playFile` 与主进程的拦截）一行都没动，把开关改回 true 就整体回来。 -->
        <el-table-column
          v-if="mode === 'DETAIL' && MEDIA_PLAYER_ENABLED"
          :label="t('task.file-actions')"
          align="center"
          width="52"
          class-name="task-file-actions">
          <template #default="scope">
            <mo-hover-tip
              v-if="scope.row.kind === 'file'"
              :content="playTip(scope.row)"
              placement="top"
              :open-delay="200">
              <button
                type="button"
                class="file-play-btn"
                :class="{ 'is-disabled': !canPlay(scope.row) }"
                @click.stop="playFile(scope.row)"
              >
                <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
                  <path d="M8.2 5.4c0-.95 1.05-1.53 1.85-1.02l9.5 6.05c.75.48.75 1.57 0 2.05l-9.5 6.05A1.2 1.2 0 0 1 8.2 18.6V5.4z" fill="currentColor" />
                </svg>
              </button>
            </mo-hover-tip>
          </template>
        </el-table-column>
      </el-table>
    </div>
    <div class="file-filters">
      <div class="quick-filters">
        <div class="file-type-slider" role="group">
          <div
            class="slider-indicator"
            :class="{ 'is-hidden': !activeType }"
            :style="indicatorStyle"
          ></div>
          <button
            v-for="item in fileTypes"
            :key="item.key"
            type="button"
            class="slider-btn"
            :class="{ active: activeType === item.key }"
            @click="toggleTypeSelection(item.key)"
          >
            <mo-icon :name="item.icon" width="14" height="14" />
          </button>
        </div>
        <button
          v-if="showConfirm && mode === 'DETAIL'"
          type="button"
          class="slider-confirm-btn"
          @click="confirmSelection"
        >
          {{ t('app.save') }}
        </button>
      </div>
      <div class="files-summary">
        {{ t('task.selected-files-sum', { selectedFilesCount, selectedFilesTotalSize }) }}
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, reactive, computed, watch, nextTick, onMounted, onBeforeUnmount } from 'vue'
import { ipcRenderer } from 'electron'
import { basename } from 'node:path'
import {
  absolutePathOf,
  buildFileTree,
  canPlay,
  collectFileIds,
  fileIconOf,
  fileOffsetOf,
  iconKeyOf,
  normalizeFilePath
} from '@/utils/fileTree'
import { mediaKindOf } from '@shared/mediaKinds'
import '@/components/Icons/video'
import '@/components/Icons/audio'
import '@/components/Icons/image'
import '@/components/Icons/document'
import '@/components/Icons/select-all'
import '@/components/Icons/folder'
import '@/components/Icons/bt-folder'
import '@/components/Icons/subnav-archives'
import '@/components/Icons/subnav-programs'
import {
  MEDIA_PLAYER_ENABLED,
  NONE_SELECTED_FILES,
  SELECTED_ALL_FILES
} from '@shared/constants'
import {
  bytesToSize,
  calcProgress,
  filterAudioFiles,
  filterDocumentFiles,
  filterImageFiles,
  filterVideoFiles
} from '@shared/utils'
import { useI18n } from 'vue-i18n'
import { createTextOverflowState } from '@/utils/textOverflow'

const { t } = useI18n()

const props = defineProps({
  mode: {
    type: String,
    default: 'ADD',
    validator: function (value) {
      return ['ADD', 'DETAIL'].includes(value)
    }
  },
  height: {
    type: [Number, String]
  },
  tableHeight: {
    type: [Number, String],
    default: '100%'
  },
  files: {
    type: Array,
    default: function () {
      return []
    }
  },
  // 任务目录：列表里的文件只有**相对名**（Aria2 的 files[].name），
  // 而播放要知道文件的绝对路径，所以由调用方把 dir 递进来
  dir: {
    type: String,
    default: ''
  },
  // 任务 gid：播放"还在下载的文件"时，宿主要靠它查下载速度来判断能否顺畅播下去
  gid: {
    type: String,
    default: ''
  },
  // 是不是 BT 任务：只有 BT 才有"优先下载"通道（宿主会把播放头转达给下载引擎，
  // 让播放位置附近的片先下；HTTP/本地文件没有这条通道）
  bt: {
    type: Boolean,
    default: false
  },
  // 新建任务时默认全选（旧 el-table 由父组件 toggleAllSelection 完成，
  // 自定义勾选改为声明式，避免 props 更新时序导致首次没选上）
  selectAllByDefault: {
    type: Boolean,
    default: false
  },
  // 紧凑布局：链接任务的已解析表格列更多，需要收窄单元格内边距与列宽
  compact: {
    type: Boolean,
    default: false
  },
  // 允许双击文件名进入编辑（链接任务用；种子/详情保持只读）
  editableNames: {
    type: Boolean,
    default: false
  },
  selectionWidth: {
    type: [Number, String],
    default: 42
  },
  nameMinWidth: {
    type: [Number, String],
    default: 200
  },
  extensionWidth: {
    type: [Number, String],
    default: 80
  },
  verifiedWidth: {
    type: [Number, String],
    default: 100
  },
  sizeWidth: {
    type: [Number, String],
    default: 108
  }
})

const emit = defineEmits(['selection-change', 'confirm-selection'])

defineOptions({ name: 'mo-task-files' })

const torrentTable = ref(null)
const activeType = ref('all')
const showConfirm = ref(false)
const initialSelectedFileIndex = ref(null)
// 勾选按文件 idx 存（不依赖行对象/可见性）：目录收起后隐藏文件仍保持勾选
const selectedIds = reactive(new Set())
// 表体是否已向上滚动，用于在表头下方显示渐变遮罩
const tableScrolled = ref(false)
function handleTableScroll (event) {
  const top = Number(event && (event.scrollTop ?? event.target?.scrollTop)) || 0
  tableScrolled.value = top > 0
}
// 展开的文件夹 id（根文件夹默认展开，子文件夹默认收起）
const expandedFolders = reactive(new Set())
const seenFolderIds = new Set()
// 系统真实图标（data URL）：按目录+相对路径缓存；失败时文件回退类型图标
const iconCache = reactive(new Map())
const iconFailed = reactive(new Set())
const iconLoading = new Set()

// 溢出状态：key = `${rowId}:${field}`，value = boolean
const {
  getOverflow,
  handleTextOverflow,
  checkAllOverflow: scanAllOverflow
} = createTextOverflowState('.mo-file-name[data-field][data-row-id]')

// ── 播放（视频 / 音频都走同一个独立播放器窗口）────────────────────




function playTip (row) {
  const name = `${(row && row.name) || ''}`
  if (!mediaKindOf(name)) {
    // DASH 分片值得单独说一句：它**是**音视频数据，只是单条放不了
    // （索引在初始化段里），用户看到"不是视频或音频"会更糊涂。
    return /\.m4s$/i.test(name) ? t('task.play-dash-part') : t('task.play-not-media')
  }
  return canPlay(row) ? t('task.play') : t('task.play-not-downloaded')
}

async function playFile (row) {
  if (!canPlay(row)) {
    return
  }
  const filePath = absolutePathOf(row, props.dir)
  if (!filePath) {
    return
  }
  try {
    const length = Number(row.length) || 0
    const completed = Number(row.completedLength) || 0
    const r = await ipcRenderer.invoke('open-media-player', {
      path: filePath,
      name: row.name || basename(filePath),
      size: length,
      gid: props.gid || '',
      // 还没下完 → 宿主知道这是"边下边播"，会开启速度判据与优先下载
      downloading: length > 0 && completed < length,
      // BT 任务的"优先下载"要一个**种子内的字节偏移**（选片的坐标是整份种子，
      // 不是单个文件）：本文件在种子里的起点 = 前面所有文件的长度之和。
      // 多文件种子必须算对，否则会把别的文件那一段当成"播放位置"抢下来。
      bt: props.bt,
      fileOffset: fileOffsetOf(row, props.files)
    })
    if (!r || !r.ok) {
      console.warn('[Lerxu] 打开播放器失败:', r && r.error)
    }
  } catch (e) {
    console.warn('[Lerxu] 打开播放器失败:', e && e.message ? e.message : e)
  }
}

/* 批量检测表格中所有 .mo-file-name 的溢出状态 */
function checkAllOverflow () {
  scanAllOverflow(torrentTable.value?.$el)
}

// 表格在抽屉动画 / v-show 切换 / 列宽重排期间会经历多次“临时很窄”的布局，
// 只在那一刻检测会把未超出的文件名误标成渐隐；因此同时做帧后、延迟与动画后复检
let overflowRafId = null
let overflowTimer = null
let overflowLateTimer = null

function scheduleOverflowCheck () {
  if (overflowRafId) cancelAnimationFrame(overflowRafId)
  if (overflowTimer) clearTimeout(overflowTimer)
  if (overflowLateTimer) clearTimeout(overflowLateTimer)
  overflowRafId = requestAnimationFrame(() => {
    overflowRafId = null
    checkAllOverflow()
  })
  overflowTimer = setTimeout(() => {
    overflowTimer = null
    checkAllOverflow()
  }, 120)
  overflowLateTimer = setTimeout(() => {
    overflowLateTimer = null
    checkAllOverflow()
  }, 420)
}

function clearOverflowCheckTimers () {
  if (overflowRafId) {
    cancelAnimationFrame(overflowRafId)
    overflowRafId = null
  }
  if (overflowTimer) {
    clearTimeout(overflowTimer)
    overflowTimer = null
  }
  if (overflowLateTimer) {
    clearTimeout(overflowLateTimer)
    overflowLateTimer = null
  }
}

// 数据变化后自动检测（用 rAF 确保 el-table 内部渲染完成）
watch(() => props.files, () => {
  nextTick(() => scheduleOverflowCheck())
}, { deep: false })

// 挂载后检测
onMounted(() => {
  nextTick(() => scheduleOverflowCheck())
  // 监听容器尺寸变化：v-show 从隐藏切换到可见、抽屉展开动画和窗口缩放
  // 都会改变容器宽度，等尺寸稳定后重新检测溢出状态
  if (torrentTable.value?.$el) {
    resizeObserver = new ResizeObserver(() => {
      scheduleOverflowCheck()
    })
    resizeObserver.observe(torrentTable.value.$el)
  }
})

let resizeObserver = null

onBeforeUnmount(() => {
  clearOverflowCheckTimers()
  if (resizeObserver) {
    resizeObserver.disconnect()
    resizeObserver = null
  }
})

const fileTypes = [
  { key: 'all', icon: 'select-all' },
  { key: 'video', icon: 'video', filter: filterVideoFiles },
  { key: 'audio', icon: 'audio', filter: filterAudioFiles },
  { key: 'image', icon: 'image', filter: filterImageFiles },
  { key: 'document', icon: 'document', filter: filterDocumentFiles }
]

const computedTableHeight = computed(() => {
  if (props.height !== undefined && props.height !== null) return props.height
  return props.mode === 'DETAIL' ? props.tableHeight : undefined
})

// 只有"添加任务且磁盘已有数据"才显示已验证列：普通新任务没有这一列。
// 校验中先亮出来（列出现本身就是在告诉用户"检测到已有数据"）。
const showVerifiedColumn = computed(() => props.mode === 'ADD' && props.files.some(row => {
  if (!row) return false
  return row.previewState === 'verifying' || row.hasExistingData === true
}))



const fileTree = computed(() => buildFileTree(props.files, props.dir))

const visibleRows = computed(() => {
  const rows = []
  const walk = (nodes) => {
    for (const node of nodes) {
      rows.push(node)
      if (node.kind === 'folder' && expandedFolders.has(node.id)) {
        walk(node.subRows)
      }
    }
  }
  walk(fileTree.value)
  return rows
})

// 展开/收起文件夹等可见行变化后重新检测
watch(visibleRows, () => {
  nextTick(() => scheduleOverflowCheck())
}, { flush: 'post' })

let lastPathSignature = ''
watch(fileTree, (roots) => {
  const signature = props.files
    .map(f => `${f.idx}:${normalizeFilePath(f, props.dir)}`)
    .join('|')
  if (signature !== lastPathSignature) {
    lastPathSignature = signature
    expandedFolders.clear()
    seenFolderIds.clear()
  }
  const markFolders = (nodes) => {
    for (const node of nodes) {
      if (node.kind !== 'folder') continue
      if (!seenFolderIds.has(node.id)) {
        seenFolderIds.add(node.id)
        // 根文件夹默认展开；根里面的子文件夹默认收起
        if (node.depth === 0) expandedFolders.add(node.id)
      }
      markFolders(node.subRows)
    }
  }
  markFolders(roots)
}, { immediate: true })


function iconSrc (row) {
  return iconCache.get(iconKeyOf(row, props.dir)) || ''
}

function loadRowIcon (row) {
  // 文件夹固定用应用内文件夹图标，不再向系统取图标（解析阶段目录不存在，
  // 系统回退会取到下载目录/系统盘的特殊图标）。
  if (!row || row.kind === 'folder') return
  const key = iconKeyOf(row, props.dir)
  if (!key || iconCache.has(key) || iconFailed.has(key) || iconLoading.has(key)) return
  iconLoading.add(key)
  const extMatch = `${(row && (row.name || row.path)) || ''}`.match(/\.([a-z0-9]+)$/i)
  const ext = extMatch ? extMatch[1].toLowerCase() : ''
  Promise.resolve(ipcRenderer.invoke('file-icon', {
    path: absolutePathOf(row, props.dir),
    kind: row && row.kind === 'folder' ? 'folder' : 'file',
    ext
  })).then((src) => {
    if (src) {
      if (iconCache.size >= 1000) iconCache.clear()
      iconCache.set(key, src)
    } else {
      iconFailed.add(key)
    }
  }).catch(() => {
    iconFailed.add(key)
  }).finally(() => {
    iconLoading.delete(key)
  })
}

watch(visibleRows, (rows) => {
  for (const row of rows) loadRowIcon(row)
}, { immediate: true })

// 目录变化会改变图标查找路径（同一个相对文件在另一个目录可能是另一种真实图标）
watch(() => props.dir, () => {
  for (const row of visibleRows.value) loadRowIcon(row)
})

function toggleFolder (row) {
  if (!row || row.kind !== 'folder') return
  if (expandedFolders.has(row.id)) {
    expandedFolders.delete(row.id)
  } else {
    expandedFolders.add(row.id)
  }
}

function rowClassName ({ row }) {
  if (!row || row.kind !== 'folder') return ''
  return expandedFolders.has(row.id) ? 'is-folder-expanded' : ''
}

function handleRowClick (row, column, event) {
  if (!row || row.kind !== 'folder') return
  // 点击文件夹整行负责展开/收起；勾选框和内嵌选择控件等交互元素自己处理点击
  const target = event && event.target
  if (target && typeof target.closest === 'function' && target.closest(
    '.task-file-check, .el-checkbox, .parsed-inline-select, .lc-extend-select, button, input, textarea, select, a, .task-file-actions'
  )) {
    return
  }
  toggleFolder(row)
}



function folderState (row) {
  const ids = collectFileIds(row)
  let selected = 0
  for (const id of ids) {
    if (selectedIds.has(id)) selected++
  }
  return { all: ids.length > 0 && selected === ids.length, some: selected > 0 }
}

const allFileIds = computed(() => props.files
  .map(f => Number(f.idx))
  .filter(id => Number.isFinite(id) && id > 0))

const selectedFiles = computed(() => props.files.filter(f => selectedIds.has(Number(f.idx))))
const allFilesSelected = computed(() => allFileIds.value.length > 0 && allFileIds.value.every(id => selectedIds.has(id)))
const someFilesSelected = computed(() => allFileIds.value.some(id => selectedIds.has(id)))

const selectedFilesCount = computed(() => selectedFiles.value.length)

const selectedFilesTotalSize = computed(() => {
  const result = selectedFiles.value.reduce((acc, cur) => acc + parseInt(cur.length, 10), 0)
  return bytesToSize(result)
})

const selectedFileIndex = computed(() => {
  if (props.files.length === 0 || selectedFiles.value.length === 0) return NONE_SELECTED_FILES
  if (props.files.length === selectedFiles.value.length) return SELECTED_ALL_FILES
  const indexArr = selectedFiles.value.map((item) => item.idx)
  return indexArr.join(',')
})

const indicatorStyle = computed(() => {
  if (!activeType.value) return { opacity: 0 }
  const idx = fileTypes.findIndex(t => t.key === activeType.value)
  if (idx < 0) return { opacity: 0 }
  return { transform: `translateX(${idx * 100}%)`, opacity: 1 }
})

function handleNameMouseEnter (event, row) {
  handleTextOverflow(event, row, 'name')
}

function rowExtension (row) {
  const listed = `${(row && row.extension) || ''}`.replace(/^\./, '')
  if (listed) return listed
  const name = `${(row && (row.name || row.path)) || ''}`
  const match = name.match(/\.([a-z0-9]+)$/i)
  return match ? match[1] : ''
}

function handleNameDblclick (row, event) {
  if (!props.editableNames || !row) return
  event.stopPropagation()
  const source = row.source || row
  source.editing = true
}

function stopDblclick (event) {
  event.stopPropagation()
}

function disableNameEdit (row) {
  const source = (row && (row.source || row)) || null
  if (!source) return
  source.editing = false
  const originalName = source.originalName || source.name || ''
  if (!source.originalName && originalName) {
    source.originalName = originalName
  }
  const currentName = source.name || ''
  const renamed = originalName && currentName && currentName !== originalName
  source.renamed = !!renamed
}

function toggleFileRow (row) {
  const id = Number(row && row.idx)
  if (!Number.isFinite(id)) return
  if (selectedIds.has(id)) {
    selectedIds.delete(id)
  } else {
    selectedIds.add(id)
  }
}

function toggleFolderRow (row) {
  const ids = collectFileIds(row)
  if (ids.length === 0) return
  if (folderState(row).all) {
    ids.forEach(id => selectedIds.delete(id))
  } else {
    ids.forEach(id => selectedIds.add(id))
  }
}

function toggleAllSelection () {
  if (allFilesSelected.value) {
    selectedIds.clear()
  } else {
    allFileIds.value.forEach(id => selectedIds.add(id))
  }
}

function clearSelection () {
  selectedIds.clear()
  activeType.value = 'all'
  nextTick(() => {
    initialSelectedFileIndex.value = selectedFileIndex.value
    showConfirm.value = false
  })
}

function toggleSelection (rows) {
  selectedIds.clear()
  const list = Array.isArray(rows) ? rows : []
  for (const row of list) {
    if (!row) continue
    if (row.kind === 'folder') {
      collectFileIds(row).forEach(id => selectedIds.add(id))
    } else {
      const id = Number(row.idx)
      if (Number.isFinite(id)) selectedIds.add(id)
    }
  }
}

function hideConfirm () {
  showConfirm.value = false
}

function toggleTypeSelection (type) {
  activeType.value = type
  if (type === 'all') {
    toggleSelection(props.files)
  } else {
    const item = fileTypes.find(t => t.key === type)
    if (!item) return
    const filtered = item.filter(props.files)
    toggleSelection(filtered)
  }
}

function confirmSelection () {
  initialSelectedFileIndex.value = selectedFileIndex.value
  showConfirm.value = false
  emit('confirm-selection')
}



watch(selectedFileIndex, (val) => {
  if (initialSelectedFileIndex.value === null) {
    initialSelectedFileIndex.value = val
    showConfirm.value = false
  } else {
    showConfirm.value = val !== initialSelectedFileIndex.value
  }
  emit('selection-change', val)
})

watch(() => props.files, (files) => {
  // 文件列表变化（换种子/任务刷新）时清掉已不存在的勾选，其余保留
  const ids = new Set((files || []).map(f => Number(f.idx)))
  if (props.selectAllByDefault && props.mode === 'ADD') {
    // 新种子默认全选；后续用户勾选变化不会替换 files 数组，不会被这里覆盖
    selectedIds.clear()
    for (const id of ids) selectedIds.add(id)
  } else {
    for (const id of [...selectedIds]) {
      if (!ids.has(id)) selectedIds.delete(id)
    }
  }
  initialSelectedFileIndex.value = null
  showConfirm.value = false
}, { immediate: true })

defineExpose({
  selectedFileIndex,
  activeType,
  toggleSelection,
  toggleAllSelection,
  clearSelection,
  hideConfirm
})
</script>

<style lang="scss">
@import '@/components/Theme/Variables';
@import '@/components/Theme/Light/Variables';

.mo-task-files {
  /* 浅色主题行悬停底色：原来的 #f5f7fa 在白底上过于接近背景，几乎看不出悬停；
     用明显但中性的浅灰，不改变文字颜色、也不引入蓝色倾向 */
  --mo-task-row-hover-bg: #e7eaee;
  /* 文件表：自定义勾选 + 目录树 */
  .task-file-select .cell {
    padding: 0;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .mo-file-cell {
    display: flex;
    align-items: center;
    /* 图标与文件名之间留出间距，避免贴得太紧 */
    gap: 4px;
    min-width: 0;
    overflow: hidden;
  }
  .task-file-check {
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }
  /* 文件类型图标（视频/音频/图片/压缩包/程序/文档），普通文件与文件夹名对齐 */
  .file-type-icon {
    flex: 0 0 20px;
    width: 20px;
    height: 16px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    /* 文字的视觉中心在行盒中线下方约 1px，图标轻微下移 1px 才能与文字齐平
       （下移 2px 会明显偏低） */
    transform: translateY(1px);
    color: var(--lc-text-secondary);
  }
  .file-type-img {
    width: 16px;
    height: 16px;
    display: block;
    object-fit: contain;
  }
  .is-folder-name {
    font-weight: 500;
    cursor: pointer;
  }
  .mo-file-cell .lc-hover-tip__trigger {
    /* 只让悬停提示覆盖文件名本身，不要把整格空白区域都算作触发区 */
    flex: 0 1 auto;
    min-width: 0;
    max-width: 100%;
  }
  .mo-table-wrapper {
    border: 1px solid var(--lc-border-base);
    border-radius: 8px;
  }
  /* 表头向下延伸的渐变遮罩：表体向上滚动后出现，遮住滚到表头下方的内容 */
  .el-table__header-wrapper {
    position: relative;
    z-index: 2;
    overflow: visible !important;

    &::after {
      content: '';
      position: absolute;
      left: 0;
      right: 0;
      top: 100%;
      height: 14px;
      pointer-events: none;
      background: linear-gradient(
        to bottom,
        var(--lc-bg-dialog, #ffffff) 0%,
        var(--lc-bg-dialog, #ffffff) 20%,
        transparent 100%
      );
      opacity: 0;
      transition: opacity 0.16s ease;
    }
  }
  &.is-table-scrolled .el-table__header-wrapper::after {
    opacity: 1;
  }
  /* 表格行悬停高亮：浅色主题的 --el-fill-color-light 被设为 transparent，
     Element Plus 默认行悬停会完全透明；这里用更明显的浅蓝灰底色 */
  .el-table__body tr:hover > td.el-table__cell {
    background-color: var(--mo-task-row-hover-bg, #dfe8f3) !important;
  }
  /* 打开的文件夹整行高亮，表示这是所属文件夹区域 */
  .el-table__body tr.is-folder-expanded > td.el-table__cell {
    background-color: rgba(var(--lc-color-primary-rgb), 0.1) !important;
  }
  .el-table--enable-row-hover .el-table__body tr.is-folder-expanded:hover > td.el-table__cell {
    background-color: rgba(var(--lc-color-primary-rgb), 0.17) !important;
  }
  /* 半选横杠居中：Element Plus 对 el-table 内的 checkbox 会加 el-checkbox--small
     并把 top 固定为 4px，16px 主题勾选框下会明显偏上；用更高优先级 + 50% 定位覆盖 */
  .el-checkbox__input.is-indeterminate .el-checkbox__inner::before {
    top: 50% !important;
    height: 2px !important;
    transform: translateY(-50%) scale(0.5) !important;
    transform-origin: center !important;
  }

  &.is-detail-mode {
    height: 100%;
    display: flex;
    flex-direction: column;

    .mo-table-wrapper {
      flex: 1;
      min-height: 0;
      overflow: hidden;
    }
  }
  &.is-compact {
    .el-table {
      /* 表头与内容显示区统一左右内边距 12px，两边内容与列边缘保持同样的呼吸空间 */
      .el-table__header-wrapper th.el-table__cell .cell,
      .el-table__body-wrapper td.el-table__cell .cell {
        padding-left: 12px;
        padding-right: 12px;
      }
      /* 表头末列额外预留右侧滚动条宽度（6px 滚动条 + 2px 边距 + 间距），
         确保表头文字不会伸到滚动条下方 */
      .el-table__header-wrapper th.el-table__cell:last-child .cell {
        padding-right: 16px;
      }
      /* 末列数据行：边框 4px + 右内边距 12px = 16px，与表头右缘对齐；
         优先性选择框宽 52px，左侧补 6px 刚好放进 74px 固定列宽 */
      .el-table__body-wrapper td.el-table__cell:last-child .cell {
        padding-left: 6px;
        padding-right: 12px;
      }
      /* 首列数据行：边框 4px + 左内边距 8px + 右内边距 6px，保持勾选框居中且位置不变 */
      .el-table__body-wrapper td.el-table__cell.task-file-select .cell {
        padding-left: 8px;
        padding-right: 6px;
      }
    }
  }
  .el-table {
    border-radius: 8px;
    border: none !important;
    /* Element Plus 会在 .el-table__inner-wrapper::before 画一条底部 1px 线，
       和外层 .mo-table-wrapper 的边框叠在一起变成双边框，这里一并去掉 */
    &::before, &::after,
    .el-table__inner-wrapper::before,
    .el-table__inner-wrapper::after {
      display: none !important;
    }
    th.gutter, colgroup col[name="gutter"] {
      display: none !important;
      width: 0 !important;
    }
    .el-table__header-wrapper {
      th.el-table__cell {
        border-bottom: none !important;
        padding: 4px 0;
        .cell {
          padding: 0 16px;
          font-size: 12px;
          line-height: 1.5;
        }
      }
      /* 表头勾选框与数据行首列对齐：通过等效内边距让表头勾选框与数据行勾选框重合 */
      th.el-table__cell.task-file-select .cell {
        padding-left: 16px;
        padding-right: 10px;
      }
      /* 末列表头给右侧滚动条预留空间（普通模式 16px + 8px 滚动条安全区），
         避免表头内容显示到滚动条下方；紧凑模式在上方覆盖为 16px */
      th.el-table__cell:last-child .cell {
        padding-right: 24px;
      }
      /* 操作列表头同样不能吃末列右内边距：52px 宽里「操作」两字只能单行 */
      th.el-table__cell.task-file-actions .cell {
        padding: 0;
        white-space: nowrap;
      }
    }
    .el-table__body-wrapper {
      overflow-y: auto !important;
      overflow-x: hidden !important;
      /* 固定高度滚动时，最后一行内容底部留一点呼吸空间 */
      .el-scrollbar__view {
        padding-bottom: 4px;
        box-sizing: border-box;
      }
      td.el-table__cell {
        /* 行悬停/选中高亮背景做成内缩的圆角悬浮块：透明边框预留 2px 上下、
           4px 左右留白，与相邻行背景之间 4px 的上下间隔保持一致；
           首/末列内容用内边距补回原来的位置，组件和文字都不发生位移。 */
        border-top: 2px solid transparent !important;
        border-bottom: 2px solid transparent !important;
        background-clip: padding-box;
        padding: 4px 0;
        &:first-child {
          border-left: 4px solid transparent !important;
          border-top-left-radius: 12px;
          border-bottom-left-radius: 12px;
        }
        &:last-child {
          border-right: 4px solid transparent !important;
          border-top-right-radius: 12px;
          border-bottom-right-radius: 12px;
        }
        .cell {
          padding: 0 16px;
          font-size: var(--el-font-size-base);
          line-height: 1.5;
          /* 大小等数值列必须单行显示，列宽不够时不能折成两行把行高撑开 */
          white-space: nowrap;
        }
        /* 首列内容左内边距补回 12px（边框 4px + 内边距 12px = 原内容起点 16px），
           勾选框位置保持原样；右内边距 10px 保证内容区宽 16px 完整容纳勾选框 */
        &.task-file-select .cell {
          padding-left: 12px;
          padding-right: 10px;
        }
        /* 详情模式的进度百分比列较窄（60px），左右内边距单独收窄避免 100% 被裁切 */
        &.task-file-progress .cell {
          padding-left: 8px;
          padding-right: 8px;
        }
        /* 末列内容右内边距补回 24px（边框 4px + 内边距 20px = 与普通表头右缘 24px 对齐） */
        &:last-child .cell {
          padding-right: 20px;
        }
        /* 操作列只有 52px：不能被上面的末列右内边距与通用左右内边距挤占，
           否则「操作」表头会折行、播放按钮会裁切 */
        &.task-file-actions .cell {
          padding: 0;
          white-space: nowrap;
        }
        /* mo-hover-tip trigger 默认 inline-flex 会撑开宽度，
           改为 block 并限制宽度，确保 text-overflow 和溢出检测生效 */
        .lc-hover-tip__trigger {
          display: block;
          overflow: hidden;
        }
        .mo-file-name {
          display: block;
          overflow: hidden;
          text-overflow: clip; /* 不使用 ellipsis，避免双重省略效果 */
          white-space: nowrap;
          &.is-truncated {
            -webkit-mask-image: linear-gradient(to right, rgba(0, 0, 0, 1) 85%, rgba(0, 0, 0, 0));
            mask-image: linear-gradient(to right, rgba(0, 0, 0, 1) 85%, rgba(0, 0, 0, 0));
          }
        }
      }
    }

    /* 勾选框样式与新建任务弹窗左下角「高级选项」一致：16px + 4px 圆角 + 居中对勾。
     用 !important 防止详情抽屉异步加载的 EP checkbox 样式（默认 14px）后写覆盖 */
    .el-checkbox__inner {
      width: 16px !important;
      height: 16px !important;
      border-radius: 4px !important;
      background-color: var(--lc-bg-input) !important;
      border-color: var(--lc-border-base) !important;

      &::after {
        width: 4px;
        height: 8px;
        left: 50%;
        top: 44%;
        transform: translate(-50%, -50%) rotate(45deg) scaleY(0);
        transform-origin: center;
      }
    }

    .el-checkbox__input.is-checked .el-checkbox__inner::after {
      transform: translate(-50%, -50%) rotate(45deg) scaleY(1);
    }

    /* 勾选/半选状态背景用主题色，避免被上面的灰色内框压成「灰底白勾」，
       浅色模式下几乎不可见而误以为未勾选（本规则特异性高于灰色内框规则） */
    .el-checkbox__input.is-checked .el-checkbox__inner,
    .el-checkbox__input.is-indeterminate .el-checkbox__inner {
      background-color: var(--el-checkbox-checked-bg-color, var(--lc-color-primary)) !important;
      border-color: var(--el-checkbox-checked-border-color, var(--lc-color-primary)) !important;
    }
  }
}
.file-filters {
  margin-top: 0.5rem;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0;
  .quick-filters {
    position: relative;
    display: inline-flex;
    align-items: center;
    flex-shrink: 0;

    .file-type-slider {
      position: relative;
      z-index: 2;
      display: inline-flex;
      align-items: center;
      padding: 2px;
      background: transparent !important;
      border: 1px solid var(--lc-border-base) !important;
      border-radius: 8px;
      overflow: hidden;
      box-sizing: border-box;

      .slider-indicator {
        position: absolute;
        top: 2px;
        left: 2px;
        width: calc(20% - 0.8px);
        height: calc(100% - 4px);
        background: rgba(0, 0, 0, 0.08);
        border-radius: 6px;
        transition: transform 0.32s cubic-bezier(0.4, 0, 0.2, 1),
                    opacity 0.2s ease;
        z-index: 0;
        pointer-events: none;

        &.is-hidden {
          opacity: 0;
        }
      }

      .slider-btn {
        position: relative;
        z-index: 1;
        flex: 1 0 auto;
        min-width: 0;
        height: 26px;
        padding: 0 7px;
        background: transparent !important;
        border: none !important;
        border-radius: 6px;
        cursor: pointer;
        outline: none !important;
        box-shadow: none !important;
        color: var(--el-text-color-secondary);
        display: inline-flex;
        align-items: center;
        justify-content: center;
        transition: color 0.2s ease, background-color 0.2s ease;

        &:hover {
          color: var(--el-text-color-primary);
          background-color: rgba(0, 0, 0, 0.055) !important;
        }

        &.active {
          color: var(--el-color-primary);

          &:hover {
            /* 选中项悬停只加深中性底色，仍保持选中项的普通高亮色 */
            background-color: rgba(0, 0, 0, 0.1) !important;
          }
        }
      }
    }

    .slider-confirm-btn {
      position: relative;
      z-index: 1;
      flex: 0 0 auto;
      height: 30px;
      padding: 0 12px;
      margin-left: 6px;
      background: transparent !important;
      border: 1px solid var(--lc-border-base) !important;
      border-radius: 8px;
      cursor: pointer;
      outline: none !important;
      box-shadow: none !important;
      color: #000000;
      font-size: 12px;
      font-weight: 500;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      white-space: nowrap;
      box-sizing: border-box;
      transition: background 0.2s ease, color 0.2s ease;

      &:hover {
        background: rgba(0, 0, 0, 0.05) !important;
        color: #000000;
      }
    }
  }
  .files-summary {
    display: inline-flex;
    align-items: center;
    height: 30px;
    font-size: 12px;
    color: var(--el-text-color-regular);
    padding: 0 12px;
    background: transparent !important;
    border: 1px solid var(--lc-border-base) !important;
    border-radius: 8px;
    white-space: nowrap;
    flex-shrink: 0;
    box-sizing: border-box;
  }
}

.theme-dark {
  .file-filters .quick-filters {
    .file-type-slider {
      background: transparent !important;
      border-color: var(--lc-border-base) !important;

      .slider-indicator {
        background: rgba(255, 255, 255, 0.12);
      }

      .slider-btn {
        color: rgba(255, 255, 255, 0.55);

        &:hover {
          color: rgba(255, 255, 255, 0.85);
          background-color: rgba(255, 255, 255, 0.08) !important;
        }

        &.active {
          color: var(--el-color-primary);

          &:hover {
            background-color: rgba(255, 255, 255, 0.12) !important;
          }
        }
      }
    }

    .slider-confirm-btn {
      background: transparent !important;
      border-color: var(--lc-border-base) !important;
      color: #ffffff;

      &:hover {
        background: rgba(255, 255, 255, 0.08) !important;
        color: #ffffff;
      }
    }
  }
  .file-filters .files-summary {
    background: transparent !important;
    border-color: var(--lc-border-base) !important;
    color: rgba(255, 255, 255, 0.75);
  }
}

/* ── 操作区：播放按钮 ──────────────────────────────────────────
   只在悬停时给底色，保持列表本身干净（无边框、无渐变）。 */
.mo-task-files .task-file-actions .cell {
  padding: 0;
  display: flex;
  align-items: center;
  justify-content: center;
}

.mo-task-files .file-play-btn {
  width: 26px;
  height: 26px;
  padding: 0;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: var(--lc-text-secondary);
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  transition: color 0.14s ease, transform 0.14s ease;
}

/* 只高亮图标，不给底色（与播放器控制栏一致） */
.mo-task-files .file-play-btn:hover {
  color: var(--lc-text-regular);
}

.mo-task-files .file-play-btn:active {
  transform: scale(0.9);
}

.mo-task-files .file-play-btn.is-disabled {
  opacity: 0.3;
  cursor: not-allowed;
}

.mo-task-files .file-play-btn.is-disabled:hover {
  background: transparent;
  color: var(--lc-text-secondary);
}

.theme-dark .mo-task-files .mo-table-wrapper {
  border-color: var(--lc-border-base) !important;
  background-color: var(--lc-task-item-bg) !important;
}

.theme-dark .mo-task-files .el-table {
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

  thead th,
  thead th.el-table__cell,
  thead th.is-leaf,
  thead th.el-table__cell.is-leaf,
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
    border-bottom-color: transparent !important;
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

  &::before, &::after {
    display: none !important;
  }
}

.mo-task-files .task-file-extension .cell {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: clip;
  display: block;
  -webkit-mask-image: linear-gradient(90deg, rgba(0, 0, 0, 1) 0%, rgba(0, 0, 0, 1) 70%, rgba(0, 0, 0, 0) 100%);
  mask-image: linear-gradient(90deg, rgba(0, 0, 0, 1) 0%, rgba(0, 0, 0, 1) 70%, rgba(0, 0, 0, 0) 100%);
}

.theme-dark .mo-task-files {
  --mo-task-row-hover-bg: var(--lc-table-hover-bg);
}
.theme-dark .mo-task-files .el-table__body tr.is-folder-expanded > td.el-table__cell {
  background-color: rgba(var(--lc-color-primary-rgb), 0.18) !important;
}
.theme-dark .mo-task-files .el-table .el-table--enable-row-hover .el-table__body tr.is-folder-expanded:hover > td.el-table__cell {
  background-color: rgba(var(--lc-color-primary-rgb), 0.26) !important;
}
</style>
