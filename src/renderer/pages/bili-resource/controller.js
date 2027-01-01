import { nextTick, reactive } from 'vue'

const { ipcRenderer } = globalThis.require('electron')

const token = new URLSearchParams(window.location.search).get('token') || ''
const $ = (id) => document.getElementById(id)
const MERGE_FORMATS = ['mp4', 'mkv', 'flv', 'ts']

const state = {
  mergeFormat: 'mp4',
  videoGroups: [],
  videoGroupIndex: 0,
  videoStreamIndex: 0,
  audioGroups: [],
  audioGroupIndex: 0,
  audioStreamIndex: 0,
  duration: 0,
  metaParts: [],
  // 番剧 / 合集：整季的集数或合集视频清单 + 当前勾选的 id
  isBangumi: false,
  isCollection: false,
  // 直播：脚本窗口只负责选清晰度并开始录制（不显示音频/合并格式）
  isLive: false,
  // YouTube：部分编码组合（VP9/AV1/Opus…）装不进 MP4/FLV/TS，只能合并成 MKV
  isYouTube: false,
  // 编码兼容锁定合并格式之前用户选的格式，编码换回兼容组合后恢复
  mergeFormatBeforeCodec: '',
  // 弹幕合并锁定 MKV 之前用户选的格式，取消勾选后恢复
  mergeFormatBeforeDanmaku: ''
}

/** 视图层响应式状态（Vue 模板只读这里）。 */
export const ui = reactive({
  status: 'loading', // loading | error | ready
  errorMessage: '',
  actionTitle: '下载视频',
  videoTitle: '',
  videoMeta: '',
  videoSize: '',
  cover: '',
  coverFailed: false,
  isLive: false,
  showDanmakuRow: false,
  showEpisodeBlock: false,
  episodeHeadLabel: '集数',
  episodeIndexHead: '集数',
  episodeHint: '',
  episodeAllChecked: false,
  episodeAllIndeterminate: false,
  episodes: [],
  currentEpisodeId: '',
  selectedEpisodeIds: new Set(),
  qualityTitle: '清晰度',
  videoCodecTitle: '视频编码',
  codecHint: 'AVC 兼容性更好，AV1 体积更小',
  audioHint: '码率越高，声音细节越多',
  audioCodecHint: 'AAC 兼容性最好',
  mergeFormatHint: '下载完成后自动合并为所选容器',
  danmakuDownload: false,
  formError: '',
  submitIdleText: '开始下载',
  submitState: 'idle', // idle | submitting | joined
  openSelectId: '',
  selects: {
    qualitySelect: { items: [], index: 0, disabled: false },
    videoCodecSelect: { items: [], index: 0, disabled: false },
    audioSelect: { items: [], index: 0, disabled: false },
    audioCodecSelect: { items: [], index: 0, disabled: false },
    mergeFormat: { items: [{ label: 'MP4' }], index: 0, disabled: false }
  }
})

function formatDuration (seconds) {
  const total = Math.max(0, Math.round(Number(seconds) || 0))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  const mm = h > 0 ? `${m}`.padStart(2, '0') : `${m}`
  const ss = `${s}`.padStart(2, '0')
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`
}

function formatBytes (bytes) {
  const value = Number(bytes) || 0
  if (value <= 0) {
    return ''
  }
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  let size = value
  let unit = 0
  while (size >= 1024 && unit < units.length - 1) {
    size /= 1024
    unit++
  }
  const digits = size >= 100 ? 0 : size >= 10 ? 1 : 2
  return `${size.toFixed(digits)} ${units[unit]}`
}

function qualityLabel (item) {
  return `${(item && item.qualityName) || ''}`.replace(/\s*·.*$/, '').trim() || '未知画质'
}

function groupStreams (list) {
  const groups = []
  const index = new Map()
  list.forEach((stream) => {
    const id = Number(stream.id) || 0
    if (!index.has(id)) {
      index.set(id, groups.length)
      groups.push({
        id,
        title: qualityLabel(stream),
        streams: []
      })
    }
    groups[index.get(id)].streams.push(stream)
  })
  return groups
}

// ── 自绘下拉（由 Vue 的 LxSelect 渲染，控制器只管选项与开合状态） ──

function setSelectOptions (id, items, selectedIndex) {
  const select = ui.selects[id]
  if (!select) {
    return
  }
  select.items = Array.isArray(items) ? items : []
  const max = Math.max(0, select.items.length - 1)
  select.index = Math.min(Math.max(Number(selectedIndex) || 0, 0), max)
}

function setSelectDisabled (id, disabled) {
  const select = ui.selects[id]
  if (!select) {
    return
  }
  select.disabled = !!disabled
  if (select.disabled && ui.openSelectId === id) {
    closeSelectMenu()
  }
}

function openSelectMenu (id) {
  const select = ui.selects[id]
  if (!select || select.disabled || select.items.length === 0) {
    return
  }
  ui.openSelectId = id
}

function closeSelectMenu () {
  ui.openSelectId = ''
}

export function toggleSelectMenu (id) {
  const select = ui.selects[id]
  if (!select || select.disabled) {
    return
  }
  if (ui.openSelectId === id) {
    closeSelectMenu()
    return
  }
  openSelectMenu(id)
}

const selectChangeHandlers = {
  qualitySelect (index) {
    state.videoGroupIndex = index
    setFormError('')
    renderVideoCodecs(true)
  },
  videoCodecSelect (index) {
    state.videoStreamIndex = index
    setFormError('')
    updateDownloadSummary()
  },
  audioSelect (index) {
    state.audioGroupIndex = index
    state.audioStreamIndex = 0
    setFormError('')
    renderAudioCodecs()
  },
  audioCodecSelect (index) {
    state.audioStreamIndex = index
    setFormError('')
    updateAudioHints()
  },
  mergeFormat (index) {
    state.mergeFormat = MERGE_FORMATS[index] || 'mp4'
    setFormError('')
  }
}

export function onSelectPick (id, index) {
  const select = ui.selects[id]
  if (!select || select.disabled) {
    return
  }
  select.index = index
  closeSelectMenu()
  const handler = selectChangeHandlers[id]
  if (typeof handler === 'function') {
    handler(index)
  }
}

function setFormError (message) {
  ui.formError = message || ''
}

function showError (message) {
  ui.status = 'error'
  ui.errorMessage = message
  resizeWindowToContent()
}

function selectedVideoStream () {
  const group = state.videoGroups[state.videoGroupIndex]
  if (!group) {
    return null
  }
  return group.streams[state.videoStreamIndex] || group.streams[0] || null
}

function selectedAudioStream () {
  const group = state.audioGroups[state.audioGroupIndex]
  if (!group) {
    return null
  }
  return group.streams[state.audioStreamIndex] || group.streams[0] || null
}

/** 集数关卡：与左侧标题融为一体，显示为「集数（已选/总数）」。 */
function updateEpisodeHint () {
  const total = ui.episodes.length
  const selected = ui.selectedEpisodeIds.size
  ui.episodeHint = total > 0 ? `（${selected}/${total}）` : ''
  ui.episodeAllChecked = total > 0 && selected === total
  ui.episodeAllIndeterminate = selected > 0 && selected < total
}

/** 番剧 / 合集资源窗：填充清单并默认勾选当前项（合集默认全选）。 */
function renderEpisodes (payload) {
  const kind = `${(payload && payload.kind) || ''}`
  state.isBangumi = kind === 'bangumi'
  state.isCollection = kind === 'collection'
  const episodesMode = state.isBangumi || state.isCollection
  const rawEpisodes = episodesMode && Array.isArray(payload.episodes) ? payload.episodes : []
  ui.showEpisodeBlock = episodesMode && rawEpisodes.length > 0
  if (!ui.showEpisodeBlock) {
    ui.episodes = []
    ui.currentEpisodeId = ''
    ui.selectedEpisodeIds = new Set()
    return
  }
  ui.episodeHeadLabel = state.isCollection ? '视频' : '集数'
  ui.episodeIndexHead = state.isCollection ? '序号' : '集数'
  const currentId = `${(payload && payload.currentEpId) || ''}`
  ui.currentEpisodeId = currentId
  ui.episodes = rawEpisodes.map((ep) => ({
    id: `${ep.epId}`,
    titleText: ep.title || `第${ep.index || ''}集`,
    longTitleText: ep.longTitle || '—',
    longTitleTitle: ep.longTitle || '',
    durationText: Number(ep.duration) > 0 ? formatDuration(ep.duration) : '',
    duration: Number(ep.duration) || 0
  }))
  const selected = new Set()
  ui.episodes.forEach((ep) => {
    // 合集：默认全选；番剧：默认只勾当前正在看的那一集
    if (state.isCollection || (currentId && ep.id === currentId)) {
      selected.add(ep.id)
    }
  })
  // 当前集不在清单里（接口没回这个 ep）→ 默认勾第一集，保证能直接下载
  if (selected.size === 0 && ui.episodes.length > 0) {
    selected.add(ui.episodes[0].id)
  }
  ui.selectedEpisodeIds = selected
  updateEpisodeHint()
}

export function onEpisodeToggle (epId, checked) {
  if (checked) {
    ui.selectedEpisodeIds.add(epId)
  } else {
    ui.selectedEpisodeIds.delete(epId)
  }
  updateEpisodeHint()
  updateDownloadSummary()
}

// 番剧集数「全选 / 全不选」：只改勾选与本集合
export function onEpisodeAllChange (checked) {
  ui.selectedEpisodeIds = new Set(checked ? ui.episodes.map((ep) => ep.id) : [])
  updateEpisodeHint()
  updateDownloadSummary()
}

/** 列表打开时滚动到当前播放项；没有时退到第一个勾选项。 */
function scrollEpisodeIntoView () {
  nextTick(() => {
    requestAnimationFrame(() => {
      const list = $('episodeList')
      if (!list) return
      const currentRow = list.querySelector('.episode-item.current')
      const checked = list.querySelector('input[type="checkbox"]:checked')
      const checkedRow = checked && checked.closest ? checked.closest('.episode-item') : null
      const targetRow = currentRow || checkedRow
      if (targetRow && targetRow.scrollIntoView) {
        targetRow.scrollIntoView({ block: 'nearest' })
      }
    })
  })
}

/** 已选清单的总时长：预计大小按它算，多集 / 多视频时不再只按当前项。 */
function selectedEpisodeDuration () {
  if (!state.isBangumi && !state.isCollection) {
    return Number(state.duration) || 0
  }
  let total = 0
  ui.selectedEpisodeIds.forEach((epId) => {
    const ep = ui.episodes.find(item => item.id === epId)
    total += Number(ep && ep.duration) || 0
  })
  return total
}

/**
 * 让窗口高度贴合内容：集数表最多 7 行，超出时由表格自己滚动；
 * 窗口按表格受限后的高度计算，保证其余内容始终完整可见、不出现
 * 整窗滚动。只有屏幕高度连“受限后的内容”都放不下时，才继续压缩
 * 表格，而不是让窗口内容整体滚动。
 *
 * 不能用 `content.scrollHeight`：`.content` 是 `flex: 1`，窗口偏矮时
 * 它会被拉成窗口高度，算出来永远缩不回去。这里按"当前可见区块 +
 * 标题栏 + 页脚 + 内边距"实际高度求和。
 */
function resizeWindowToContent () {
  nextTick(() => {
    requestAnimationFrame(() => {
      try {
        const titleBar = $('titleBar')
        const titleH = titleBar && getComputedStyle(titleBar).display !== 'none'
          ? titleBar.offsetHeight
          : 0
        const content = document.querySelector('.content')
        const footer = document.querySelector('.footer')
        const form = $('form')
        const loading = $('loading')
        const error = $('error')
        const list = $('episodeList')
        let pad = 0
        if (content) {
          const style = getComputedStyle(content)
          pad = (parseFloat(style.paddingTop) || 0) + (parseFloat(style.paddingBottom) || 0)
        }
        const measure = () => {
          let inner = 0
          if (form) {
            inner = form.offsetHeight
          } else if (error) {
            inner = error.offsetHeight
          } else if (loading) {
            inner = loading.offsetHeight
          }
          return Math.ceil(titleH + pad + inner + (footer ? footer.offsetHeight : 0))
        }

        // 清掉脚本上轮可能写入的内联限高，回到样式里的 7 行上限
        if (list) {
          list.style.maxHeight = ''
        }
        let height = measure()

        // 小屏兜底：受限后的内容仍放不下时继续压缩表格，
        // 上限与主进程 bili-resource:resize 的钳制口径保持一致。
        const availHeight = window.screen && window.screen.availHeight
          ? window.screen.availHeight
          : 900
        const maxHeight = Math.max(240, availHeight - 40)
        if (list && height > maxHeight) {
          const overflow = height - maxHeight
          const nextMax = Math.max(96, list.offsetHeight - overflow)
          list.style.maxHeight = `${nextMax}px`
          height = measure()
        }
        if (height > 0) {
          ipcRenderer.send('bili-resource:resize', height)
        }
      } catch (e) {}
    })
  })
}

/** 单条流的字节数：优先用嗅探得到的真实大小，其次按带宽 × 时长估算。 */
function streamBytes (stream, duration) {
  const size = Number(stream && stream.size) || 0
  if (size > 0) return size
  const bandwidth = Number(stream && stream.bandwidth) || 0
  return bandwidth > 0 && duration > 0 ? (bandwidth * duration) / 8 : 0
}

/**
 * 当前（YouTube）所选的视频 + 音频编码组合，能不能装进 MP4 / FLV / TS。
 *
 * 只有 H.264 画面 + AAC 声音（或无独立音轨）走这些容器才稳（ZuvRust 的 MP4
 * 封装器对 WebM 里的 VP9 缺 vpcC、Opus 在 WebM 输入下时基也不是 48k，都会直接
 * 报错，合并任务就会一直等重试）。其余组合（VP9 / AV1 / Opus 等）统一只允许 MKV。
 */
function youtubeSelectionAllowsNonMkv () {
  const video = selectedVideoStream()
  const audio = selectedAudioStream()
  const videoText = `${(video && video.codecs) || ''} ${(video && video.codecName) || ''} ${(video && video.ext) || ''}`.toLowerCase()
  const audioText = audio
    ? `${(audio.codecs) || ''} ${(audio.codecName) || ''} ${(audio.ext) || ''}`.toLowerCase()
    : ''
  const videoH264 = /avc|h\.?264/.test(videoText) && !/vp0?9|av0?1|vp8/.test(videoText)
  const audioAac = !audio || (/mp4a|aac/.test(audioText) && !/opus|vorbis|flac|webm/.test(audioText))
  return videoH264 && audioAac
}

/** 按当前所选编码收窄 / 恢复「合并格式」选项（只作用于 YouTube 来源）。 */
function syncMergeFormatAvailability () {
  if (!state.isYouTube) {
    return
  }
  const allowAll = youtubeSelectionAllowsNonMkv()
  if (!allowAll) {
    if (state.mergeFormat !== 'mkv' && !state.mergeFormatBeforeCodec) {
      state.mergeFormatBeforeCodec = state.mergeFormat || 'mp4'
    }
    state.mergeFormat = 'mkv'
    setSelectOptions('mergeFormat', [{ label: 'MKV' }], 0)
    setSelectDisabled('mergeFormat', true)
    ui.mergeFormatHint = '当前编码组合需使用 MKV 容器'
    return
  }
  if (state.mergeFormatBeforeCodec) {
    state.mergeFormat = state.mergeFormatBeforeCodec
    state.mergeFormatBeforeCodec = ''
  }
  const index = Math.max(0, MERGE_FORMATS.indexOf(state.mergeFormat))
  setSelectOptions(
    'mergeFormat',
    MERGE_FORMATS.map((format) => ({ label: format.toUpperCase() })),
    index
  )
  setSelectDisabled('mergeFormat', MERGE_FORMATS.length <= 1)
  ui.mergeFormatHint = '下载完成后自动合并为所选容器'
}

/** 预计下载大小：真实大小优先，没有就按带宽 × 时长估算（视频 + 音频）。 */
function updateDownloadSummary () {
  const video = selectedVideoStream()
  const audio = selectedAudioStream()
  const duration = selectedEpisodeDuration()
  const bytes = streamBytes(video, duration) + streamBytes(audio, duration)
  const sizeText = formatBytes(bytes)
  ui.videoSize = sizeText ? `· 约 ${sizeText}` : ''
  // 每次改清晰度 / 编码都会走到这里：顺手校正合并格式是否仍可用
  syncMergeFormatAvailability()
}

/** 画面流的容器是不是通常已自带音轨（单文件视频 / HLS 清单）。 */
function videoHasEmbeddedAudio (stream) {
  const ext = `${(stream && stream.ext) || ''}`.toLowerCase()
  if (!ext) return false
  return ['mp4', 'mkv', 'webm', 'mov', 'avi', 'flv', 'ts', 'm2ts', 'mts', '3gp', 'ogv', 'm4v', 'm3u8'].includes(ext)
}

function updateAudioHints () {
  const stream = selectedAudioStream()
  if (!stream) {
    // 单文件视频（嗅探到的 mp4 / HLS）本身就有声音，别让「将只下载视频」
    // 看起来像丢音轨；真正的纯画面流（DASH 分离流）才提示只下画面。
    const embedded = videoHasEmbeddedAudio(selectedVideoStream())
    ui.audioHint = embedded ? '音频已包含在视频文件中' : '该视频没有独立音频流'
    ui.audioCodecHint = embedded ? '无需单独下载音频' : '将只下载视频'
  } else {
    // 副标题只解释选项含义，不重复选择框里的档位 / 编码
    ui.audioHint = '码率越高，声音细节越多'
    ui.audioCodecHint = 'AAC 兼容性最好'
  }
  updateDownloadSummary()
}

function renderVideoCodecs (preferAvc) {
  const group = state.videoGroups[state.videoGroupIndex]
  if (!group) {
    setSelectOptions('videoCodecSelect', [{ label: '—' }], 0)
    setSelectDisabled('videoCodecSelect', true)
    updateDownloadSummary()
    return
  }
  const items = group.streams.map((stream) => ({ label: stream.codecName || '未知编码' }))
  let index = 0
  if (preferAvc) {
    const avc = group.streams.findIndex((stream) => Number(stream.codecid) === 7)
    index = avc >= 0 ? avc : 0
  } else {
    index = Math.min(state.videoStreamIndex, group.streams.length - 1)
  }
  state.videoStreamIndex = index
  setSelectOptions('videoCodecSelect', items, index)
  setSelectDisabled('videoCodecSelect', group.streams.length <= 1)
  updateDownloadSummary()
}

function renderAudioCodecs () {
  const group = state.audioGroups[state.audioGroupIndex]
  if (!group) {
    setSelectOptions('audioCodecSelect', [{ label: '—' }], 0)
    setSelectDisabled('audioCodecSelect', true)
    updateAudioHints()
    return
  }
  const items = group.streams.map((stream) => ({ label: stream.codecName || '未知编码' }))
  state.audioStreamIndex = Math.min(state.audioStreamIndex, group.streams.length - 1)
  setSelectOptions('audioCodecSelect', items, state.audioStreamIndex)
  setSelectDisabled('audioCodecSelect', group.streams.length <= 1)
  updateAudioHints()
}

function renderVideoQuality () {
  setSelectOptions(
    'qualitySelect',
    state.videoGroups.map((group) => ({ label: group.title })),
    state.videoGroupIndex
  )
  setSelectDisabled('qualitySelect', state.videoGroups.length <= 1)
  renderVideoCodecs(true)
}

function renderAudioQuality () {
  if (state.audioGroups.length === 0) {
    setSelectOptions('audioSelect', [{ label: '无独立音频流' }], 0)
    setSelectDisabled('audioSelect', true)
    renderAudioCodecs()
    return
  }
  setSelectOptions(
    'audioSelect',
    state.audioGroups.map((group) => ({ label: group.title })),
    state.audioGroupIndex
  )
  setSelectDisabled('audioSelect', state.audioGroups.length <= 1)
  renderAudioCodecs()
}

function syncDanmakuControls () {
  syncDanmakuMergeFormat()
}

/**
 * 弹幕不再提供"是否合并进视频"的选项：勾选「下载弹幕」即自动合并进视频
 *（并删除原始文件，见下载完成后的弹幕处理），所以合并格式固定为 MKV ——
 * 只有 `S_TEXT/ASS` 能保留 B 站弹幕的滚动轨迹与颜色，MP4 的 `tx3g` 是静态纯文本。
 * 取消勾选后恢复原来的格式选择。
 */
function syncDanmakuMergeFormat () {
  const locking = ui.danmakuDownload && !state.isLive
  if (locking) {
    if (state.mergeFormat !== 'mkv' && !state.mergeFormatBeforeDanmaku) {
      state.mergeFormatBeforeDanmaku = state.mergeFormat
    }
    state.mergeFormat = 'mkv'
    setSelectOptions(
      'mergeFormat',
      MERGE_FORMATS.map((format) => ({ label: format.toUpperCase() })),
      MERGE_FORMATS.indexOf('mkv')
    )
    setSelectDisabled('mergeFormat', true)
    ui.mergeFormatHint = '合并弹幕需使用 MKV 容器'
    return
  }
  if (state.mergeFormatBeforeDanmaku) {
    state.mergeFormat = state.mergeFormatBeforeDanmaku
    state.mergeFormatBeforeDanmaku = ''
  }
  const index = Math.max(0, MERGE_FORMATS.indexOf(state.mergeFormat))
  if (index >= 0) {
    setSelectOptions(
      'mergeFormat',
      MERGE_FORMATS.map((format) => ({ label: format.toUpperCase() })),
      index
    )
  }
  setSelectDisabled('mergeFormat', MERGE_FORMATS.length <= 1)
  ui.mergeFormatHint = '下载完成后自动合并为所选容器'
}

export function onDanmakuChange (checked) {
  ui.danmakuDownload = !!checked
  setFormError('')
  syncDanmakuControls()
  resizeWindowToContent()
}

function render (data) {
  const payload = data && data.payload
  if (!payload || !Array.isArray(payload.videos) || payload.videos.length === 0) {
    showError('没有可用的视频流，请在网页上重新点击下载')
    return
  }

  state.mergeFormat = MERGE_FORMATS.includes(`${data.mergeFormat || ''}`)
    ? data.mergeFormat
    : 'mp4'
  state.mergeFormatBeforeDanmaku = ''
  state.mergeFormatBeforeCodec = ''

  // 与进度窗一致：macOS（hiddenInset）始终画 26px 标题栏；其它平台
  // 只在隐藏应用菜单（frameless）时才画，否则用系统原生标题栏
  document.body.classList.toggle('show-title-bar', !!(data.isMac || data.customFrame))
  // macOS 且保留系统红绿灯（hiddenInset）时才走进度窗那种"标题右对齐、
  // 隐藏自绘按钮"的形态；frameless 时没有红绿灯，必须留自绘的最小化/关闭
  document.body.classList.toggle('mac', !!(data.isMac && !data.customFrame))

  // 标题栏只写动作名，视频标题放到下方封面信息里，避免两处重复
  const isBangumi = `${payload.kind || ''}` === 'bangumi'
  const isCollection = `${payload.kind || ''}` === 'collection'
  const isLive = `${payload.kind || ''}` === 'live'
  const isYouTube = `${payload.kind || ''}` === 'youtube'
  state.isLive = isLive
  state.isYouTube = isYouTube
  const actionTitle = isLive
    ? '录制直播'
    : isCollection
      ? '下载合集'
      : isBangumi
        ? '下载剧集'
        : '下载视频'
  ui.actionTitle = actionTitle
  document.title = actionTitle

  ui.videoTitle = payload.title ||
    (isLive ? '直播' : isCollection ? '合集' : isBangumi ? '番剧' : '视频')
  state.duration = Number(payload.duration) || 0
  state.metaParts = []
  if (payload.owner) {
    state.metaParts.push(payload.owner)
  }
  if (isLive) {
    state.metaParts.push('直播')
  } else if (isCollection && Array.isArray(payload.episodes) && payload.episodes.length > 0) {
    state.metaParts.push(`共 ${payload.episodes.length} 个视频`)
  } else if (isBangumi && Array.isArray(payload.episodes) && payload.episodes.length > 0) {
    state.metaParts.push(`共 ${payload.episodes.length} 集`)
  } else {
    if (state.duration > 0) {
      state.metaParts.push(`时长 ${formatDuration(state.duration)}`)
    }
    if (Number(payload.pageCount) > 1) {
      state.metaParts.push(`P${payload.page}/${payload.pageCount}`)
    }
  }
  ui.videoMeta = state.metaParts.join(' · ') ||
    (isLive ? '直播' : isCollection ? '合集' : isBangumi ? '番剧' : '视频')

  // 直播只选清晰度：音频随流、录制产物也不做合并
  ui.isLive = isLive
  ui.showDanmakuRow = !isLive && (isBangumi || isCollection || !!`${payload.cid || ''}`.trim())
  // 每次打开资源窗回到默认：不下载弹幕
  ui.danmakuDownload = false
  syncDanmakuControls()
  ui.qualityTitle = '清晰度'
  ui.videoCodecTitle = isLive ? '流格式' : '视频编码'
  ui.codecHint = isLive ? '由站点提供的直播流格式' : 'AVC 兼容性更好，AV1 体积更小'
  ui.submitIdleText = isLive ? '开始录制' : '开始下载'

  const cover = `${payload.cover || ''}`.trim()
  ui.cover = cover
  ui.coverFailed = false

  const videos = payload.videos.filter((item) => item && item.url)
  const audios = Array.isArray(payload.audios) ? payload.audios.filter((item) => item && item.url) : []
  state.videoGroups = groupStreams(videos)
  state.audioGroups = groupStreams(audios)
  if (state.videoGroups.length === 0) {
    showError('没有可用的视频流，请在网页上重新点击下载')
    return
  }

  state.videoGroupIndex = 0
  state.videoStreamIndex = 0
  const preferredAudio = state.audioGroups.findIndex((group) => Number(group.id) === 30280)
  state.audioGroupIndex = preferredAudio >= 0 ? preferredAudio : 0
  state.audioStreamIndex = 0

  // 必须在画质/大小提示之前：集数决定「已选时长」，预计大小按它算
  renderEpisodes(payload)

  setSelectOptions(
    'mergeFormat',
    MERGE_FORMATS.map((format) => ({ label: format.toUpperCase() })),
    MERGE_FORMATS.indexOf(state.mergeFormat)
  )
  setSelectDisabled('mergeFormat', MERGE_FORMATS.length <= 1)

  renderVideoQuality()
  renderAudioQuality()

  setFormError('')
  ui.submitState = 'idle'
  ui.status = 'ready'
  if (ui.showEpisodeBlock) {
    scrollEpisodeIntoView()
  }
  resizeWindowToContent()
}

export async function submit () {
  if (ui.submitState !== 'idle') {
    return
  }
  setFormError('')
  closeSelectMenu()
  const video = selectedVideoStream()
  if (!video || !video.url) {
    setFormError('请选择清晰度')
    return
  }
  const audio = state.isLive ? null : selectedAudioStream()

  let selection
  if (state.isBangumi || state.isCollection) {
    const episodeIds = Array.from(ui.selectedEpisodeIds)
    if (episodeIds.length === 0) {
      setFormError(`请选择要下载的${state.isCollection ? '视频' : '集数'}`)
      return
    }
    // 番剧：只带"选集 + 全局画质/编码偏好"，每一集的播放地址由应用反向
    // 请求网页内容脚本去取（一次最多 50 集，主进程会再校验）。
    selection = {
      episodeIds,
      videoQualityId: Number(video.id) || 0,
      videoCodecid: Number(video.codecid) || 0,
      audioId: audio ? Number(audio.id) || 0 : 0,
      audioCodecid: audio ? Number(audio.codecid) || 0 : 0,
      mergeFormat: state.mergeFormat,
      danmaku: ui.danmakuDownload
        ? { download: true, merge: true }
        : null
    }
  } else {
    selection = {
      video: {
        url: video.url,
        codecs: video.codecs || '',
        codecid: Number(video.codecid) || 0,
        // 嗅探来的流没有接口编码信息，但容器扩展名决定了产物后缀
        ext: `${video.ext || ''}`
      },
      audio: audio
        ? {
          url: audio.url,
          codecs: audio.codecs || '',
          codecid: Number(audio.codecid) || 0,
          ext: `${audio.ext || ''}`
        }
        : null,
      // 直播是单条流：录制产物不做合并，交给引擎按流本身处理
      mergeFormat: state.isLive ? '' : state.mergeFormat,
      live: state.isLive,
      danmaku: ui.danmakuDownload && !state.isLive
        ? { download: true, merge: true }
        : null
    }
  }

  ui.submitState = 'submitting'

  try {
    const res = await ipcRenderer.invoke('bili-resource:submit', { token, selection })
    if (!res || !res.ok) {
      setFormError((res && res.error) || '加入下载任务失败')
      ui.submitState = 'idle'
      return
    }
    ui.submitState = 'joined'
    setTimeout(() => window.close(), 500)
  } catch (err) {
    setFormError(err && err.message ? err.message : '加入下载任务失败')
    ui.submitState = 'idle'
  }
}

async function boot () {
  if (!token) {
    showError('资源已失效，请在网页上重新点击下载')
    return
  }
  try {
    const data = await ipcRenderer.invoke('bili-resource:get', token)
    if (!data) {
      showError('资源已失效，请在网页上重新点击下载')
      return
    }
    render(data)
  } catch (err) {
    showError(err && err.message ? err.message : '读取资源失败')
  }
}

let currentTheme = document.documentElement.classList.contains('dark') ? 'dark' : 'light'
let themeTimer = 0

function applyTheme (theme) {
  if (!theme || theme === currentTheme) {
    return
  }
  currentTheme = theme
  // 主题类挂在 <html> 上，首帧主题脚本与这里共用同一个开关
  document.documentElement.classList.toggle('dark', theme === 'dark')
}

// 独立窗口不在主窗口的广播列表里：主动向主进程要一次当前主题，
// 并定时轮询 —— 主程序切换浅色/深色后这里能实时跟上。
async function syncCurrentTheme () {
  try {
    const result = await ipcRenderer.invoke('bili-resource:theme')
    if (result && result.theme) {
      applyTheme(result.theme)
    }
  } catch (e) {}
}

export function minimizeWindow () {
  ipcRenderer.send('minimize-progress-window')
}

export function closeWindow () {
  ipcRenderer.send('close-progress-window')
}

/** 由 Vue 在挂载完成后调用。 */
export function start () {
  ipcRenderer.on('sync-theme', (_event, data) => {
    applyTheme(data && data.theme)
  })
  syncCurrentTheme()
  themeTimer = setInterval(syncCurrentTheme, 600)

  document.addEventListener('click', () => closeSelectMenu())
  const content = document.querySelector('.content')
  if (content) content.addEventListener('scroll', () => closeSelectMenu())
  window.addEventListener('blur', () => closeSelectMenu())
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') {
      return
    }
    if (ui.openSelectId) {
      closeSelectMenu()
      return
    }
    window.close()
  })

  boot()
}

export function stop () {
  if (themeTimer) {
    clearInterval(themeTimer)
    themeTimer = 0
  }
}
