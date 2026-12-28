<template>
  <el-upload
    class="upload-torrent"
    drag
    action="/"
    v-if="isTorrentsEmpty"
    :limit="1"
    :multiple="false"
    accept=".torrent"
    :on-change="handleChange"
    :on-exceed="handleExceed"
    :auto-upload="false"
    :show-file-list="false">
    <i class="upload-inbox-icon"><mo-icon name="inbox" width="24" height="24" /></i>
    <div class="el-upload__text">
      {{ t('task.select-torrent') }}
      <div class="torrent-name" v-if="name">{{ name }}</div>
    </div>
  </el-upload>
  <div
    class="selective-torrent"
    v-else
  >
    <div class="torrent-info">
      <div class="torrent-name">
        <span class="torrent-name-label">{{ t('task.torrent-name-label') }}</span>
        <mo-hover-tip effect="dark" :content="name" placement="top" class="torrent-name-tip">
          <span class="torrent-name-text">{{ name }}</span>
        </mo-hover-tip>
      </div>
      <div class="torrent-actions">
        <span class="torrent-size">{{ torrentSizeText }}</span>
        <mo-hover-tip effect="dark" :content="t('task.delete')" placement="top" :open-delay="300">
          <button
            type="button"
            class="torrent-delete-btn"
            :aria-label="t('task.delete')"
            @click="handleTrashClick">
            <mo-icon name="trash" width="14" height="14" />
          </button>
        </mo-hover-tip>
      </div>
    </div>
    <mo-task-files
      ref="torrentFileList"
      mode="ADD"
      select-all-by-default
      bt
      :files="files"
      :height="220"
      @selection-change="handleSelectionChange"
    />
  </div>
</template>

<script setup>
import { ref, computed, watch, onBeforeUnmount, nextTick } from 'vue'
import { useI18n } from 'vue-i18n'
import { remote } from 'parse-torrent'
import api from '@/api'
// mo-task-files is globally registered in main.js
import '@/components/Icons/inbox'
import '@/components/Icons/bt-folder'
import {
  EMPTY_STRING,
  NONE_SELECTED_FILES,
  SELECTED_ALL_FILES
} from '@shared/constants'
import {
  buildFileList,
  listTorrentFiles,
  getAsBase64,
  bytesToSize,
} from '@shared/utils'
import '@/components/Icons/trash'
import { useAppStore } from '@/store'
import { storeToRefs } from 'pinia'

defineOptions({
  name: 'mo-select-torrent'
})

const props = defineProps({
  // 下载目录：添加阶段预览"已验证大小"要按这个目录找已有数据
  dir: {
    type: String,
    default: ''
  }
})

const emit = defineEmits(['change'])
const { t } = useI18n()

const appStore = useAppStore()
const { addTaskTorrents: torrents } = storeToRefs(appStore)

const name = ref(EMPTY_STRING)
const currentTorrent = ref(EMPTY_STRING)
const files = ref([])
const torrentFileList = ref(null)

const isTorrentsEmpty = computed(() => torrents.value.length === 0)

// 种子文件（.torrent）本身的大小；已选文件的总大小由右下角统计展示
const torrentSizeText = computed(() => {
  const file = torrents.value[0]
  const rawSize = Number(file && (file.size ?? (file.raw && file.raw.size)))
  return bytesToSize(Number.isFinite(rawSize) && rawSize > 0 ? rawSize : 0)
})

// 目录预览防抖与预览代际：放在 watch 之前（immediate 回调里的 reset 会用到）
let dirPreviewTimer = null
let previewToken = 0

watch(torrents, (fileList) => {
  if (fileList.length === 0) {
    reset()
    return
  }

  const file = fileList[0]
  if (!file.raw) return

  remote(file.raw, { timeout: 60 * 1000 }, (err, parsedTorrent) => {
    if (err) throw err
    console.log('[Lerxu] parsed torrent: ', parsedTorrent)
    files.value = listTorrentFiles(parsedTorrent.files)
    // 等子组件拿到新 files 再全选（props 更新在下一 tick）
    nextTick(() => torrentFileList.value?.toggleAllSelection())

    getAsBase64(file.raw).then((torrent) => {
      name.value = file.name
      currentTorrent.value = torrent
      emit('change', torrent, SELECTED_ALL_FILES, files.value)
      loadExistingPreview(torrent)
    })
  })
}, { immediate: true })

// 目录变了，已有数据的判定对象也变了：重新预览（防抖，输入路径时别每键都读盘）
watch(() => props.dir, () => {
  if (!currentTorrent.value) return
  if (dirPreviewTimer) clearTimeout(dirPreviewTimer)
  dirPreviewTimer = setTimeout(() => {
    dirPreviewTimer = null
    loadExistingPreview()
  }, 500)
})

/**
 * 预览磁盘上已有数据（引擎后台逐片 SHA-1）。
 *
 * 引擎首包对"没有已有数据"的种子立即返回 done；只有真有数据才进入
 * verifying 并需要轮询。所以这里先不把列切成"校验中"——新种子不会
 * 闪一下已验证列。
 */
async function loadExistingPreview (torrent = currentTorrent.value) {
  if (!torrent) return
  const token = ++previewToken
  try {
    for (let i = 0; i < 600; i++) {
      const res = await api.previewBt({ torrent, dir: props.dir })
      if (token !== previewToken) return
      if (res && res.state === 'verifying') {
        const byIndex = previewFilesByIndex(res)
        files.value.forEach((row, i) => {
          const fp = byIndex.get(Number(row.idx)) || byIndex.get(i + 1)
          if (fp && fp.exists === false) {
            // 磁盘上不存在的文件不参与校验进度，显示为“—”
            row.exists = false
            row.hasExistingData = false
            row.checkedLength = 0
            row.verifiedLength = 0
            row.previewState = 'done'
            return
          }
          const length = Number(fp && fp.length) || Number(row.length) || 0
          const verified = Number(fp && fp.verifiedLength) || 0
          row.exists = true
          row.hasExistingData = true
          row.checkedLength = Number(fp && fp.checkedLength) || 0
          row.verifiedLength = verified
          row.previewState = 'verifying'
          // 单文件进度也用"已验证字节"口径，和完成后的已验证大小一致
          row.verifyPercent = length > 0
            ? Math.min(100, Math.round((verified / length) * 100))
            : 0
        })
        await new Promise(resolve => setTimeout(resolve, 500))
        if (token !== previewToken) return
        continue
      }
      applyPreviewResult(res)
      return
    }
  } catch (e) {
    if (token === previewToken) {
      files.value.forEach((row) => { row.previewState = 'done' })
    }
  }
}

function previewFilesByIndex (res) {
  const map = new Map()
  if (Array.isArray(res && res.files)) {
    res.files.forEach((f) => {
      map.set(Number(f.index), f)
    })
  }
  return map
}

function applyPreviewResult (res) {
  const done = res && res.state === 'done'
  const hasExisting = done && res.hasExistingData === true
  const byIndex = previewFilesByIndex(res)
  files.value.forEach((row, i) => {
    const fp = byIndex.get(Number(row.idx)) || byIndex.get(i + 1)
    const exists = fp ? fp.exists !== false : true
    row.exists = exists
    row.hasExistingData = hasExisting && exists
    row.verifiedLength = done && fp ? (Number(fp.verifiedLength) || 0) : 0
    row.checkedLength = done && exists ? (Number(row.length) || 0) : 0
    row.previewState = 'done'
    row.verifyPercent = 100
  })
}

onBeforeUnmount(() => {
  previewToken++
  if (dirPreviewTimer) clearTimeout(dirPreviewTimer)
})

function reset () {
  previewToken++
  if (dirPreviewTimer) {
    clearTimeout(dirPreviewTimer)
    dirPreviewTimer = null
  }
  name.value = EMPTY_STRING
  currentTorrent.value = EMPTY_STRING
  files.value = []
  if (torrentFileList.value) {
    torrentFileList.value.clearSelection()
  }
  emit('change', EMPTY_STRING, NONE_SELECTED_FILES)
}

function handleChange (file, fileList) {
  appStore.addTaskAddTorrents({ fileList })
}

function handleExceed (files) {
  const fileList = buildFileList(files[0])
  appStore.addTaskAddTorrents({ fileList })
}

function handleTrashClick () {
  appStore.addTaskAddTorrents({ fileList: [] })
}

function handleSelectionChange (val) {
  emit('change', currentTorrent.value, val, files.value)
}
</script>

<style lang="scss">
.upload-torrent {
  width: 100%;
  margin: 0;
  display: block;
  .el-upload, .el-upload-dragger {
    width: 100%;
    margin: 0;
  }
  .el-upload {
    display: block;
  }
  .el-upload-dragger {
    padding: 16px 24px;
    height: auto;
    border-radius: 8px;
    min-height: 0;
  }
  .upload-inbox-icon {
    display: inline-block;
    margin-bottom: 12px;
  }
  .torrent-name {
    margin-top: 4px;
    font-size: var(--el-font-size-small);
    color: var(--el-text-color-secondary);
    line-height: 16px;
  }
}
.selective-torrent {
  .torrent-info {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    margin-bottom: 12px;
    min-height: 24px;
  }
  .torrent-name {
    display: flex;
    align-items: center;
    flex: 1 1 auto;
    min-width: 0;
    font-size: 13px;
    font-weight: 400;
    line-height: 20px;
    color: var(--lc-text-primary, #2c3e50);
  }
  .torrent-name-label {
    flex: 0 0 auto;
    white-space: nowrap;
  }
  .torrent-name-tip.lc-hover-tip__trigger {
    flex: 1 1 auto;
    min-width: 0;
    max-width: 100%;
    overflow: hidden;
  }
  .torrent-name-text {
    display: block;
    min-width: 0;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
    font-size: 13px;
    font-weight: 400;
    line-height: 20px;
    color: var(--lc-text-primary, #2c3e50);
  }
  .torrent-actions {
    display: flex;
    align-items: center;
    flex: 0 0 auto;
    gap: 8px;
  }
  .torrent-size {
    font-size: 13px;
    line-height: 20px;
    color: var(--lc-text-regular, #3d4d5c);
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
  }
  .torrent-delete-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 24px;
    height: 24px;
    padding: 0;
    border: none;
    border-radius: 5px;
    background: transparent;
    color: var(--lc-text-regular, #3d4d5c);
    cursor: pointer;
    transition: color 0.15s ease, background-color 0.15s ease;

    &:hover {
      color: var(--lc-color-danger, #f56c6c);
      background-color: var(--el-color-danger-light-9, rgba(245, 108, 108, 0.12));
    }
    &:active {
      color: var(--lc-color-danger, #f56c6c);
      background-color: var(--el-color-danger-light-8, rgba(245, 108, 108, 0.2));
    }
    &:focus-visible {
      outline: 2px solid var(--lc-color-danger, #f56c6c);
      outline-offset: 1px;
    }
  }
}
</style>
