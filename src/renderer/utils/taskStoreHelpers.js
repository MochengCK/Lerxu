import { EMPTY_STRING } from '@shared/constants'
import { getTaskFilterTimestamp } from '@/utils/taskDate'
import { PAIR_ROLE_AUDIO, PAIR_ROLE_VIDEO } from '@/utils/taskPair'

/**
 * 刚添加的「一对 B 站音视频」：两条流分别 addUri，第一条流启动时列表会
 * 先刷出一条**还没有 pairId** 的原始行（历史里的配对信息是 addUri 返回后
 * 才写进去的），名字就是 `xxx_video.mp4` 这种零件名 —— 用户看到的一瞬间
 * 原始文件名。
 *
 * 添加前先把两个产物名登记下来，列表拿到这种原始行时临时补上
 * pairId/pairRole，折叠逻辑于是立刻按配对记录取名（产物预览名），
 * 第一帧就是处理后的文件名。
 *
 * 匹配时容忍两类改名：
 *   · 重名避让加上的 " (1)"（位于扩展名之前）；
 *   · 下载中后缀（如 `.lerxu`）。
 */
export function resolvePendingPairPart (task, pendingPairs = [], downloadingSuffix = '') {
  if (!task || `${task.pairId || ''}`) {
    return null
  }
  const files = Array.isArray(task.files) ? task.files : []
  const rawPath = files[0] && files[0].path ? `${files[0].path}` : ''
  let base = rawPath ? rawPath.split(/[\\/]/).pop() : `${task.name || ''}`
  base = `${base || ''}`.trim()
  if (!base) {
    return null
  }
  if (downloadingSuffix && base.endsWith(downloadingSuffix)) {
    base = base.slice(0, -downloadingSuffix.length)
  }
  base = base.replace(/\s*\(\d+\)(\.[^.]+)$/, '$1')
  for (const pair of Array.isArray(pendingPairs) ? pendingPairs : []) {
    if (!pair || !pair.pairId) {
      continue
    }
    if (pair.videoName && pair.videoName === base) {
      return { pairId: `${pair.pairId}`, pairRole: PAIR_ROLE_VIDEO }
    }
    if (pair.audioName && pair.audioName === base) {
      return { pairId: `${pair.pairId}`, pairRole: PAIR_ROLE_AUDIO }
    }
  }
  return null
}

/** B 站资源窗送来的标题 → 安全文件名（去掉路径分隔符等非法字符）。 */
export function sanitizeBiliFilename (raw) {
  return `${raw || ''}`
    .replace(/[\\/:*?"<>|]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120)
}

/**
 * 资源流自带的容器扩展名 → 产物后缀。
 *
 * 接口直连的 B 站流不带 ext，仍按 mp4 / 编码推断；嗅探来的通用流会带上
 * mp4 / m3u8 等容器，产物必须跟着它走（HLS 清单落 .ts，写成 .mp4 播不了）。
 * 认不出的一律退回调用方的默认值。
 */
export function mediaOutputExt (raw, kind) {
  const ext = `${raw || ''}`.trim().toLowerCase()
  if (!ext) return ''
  if (ext === 'm3u8' || ext === 'm3u') return kind === 'audio' ? '' : 'ts'
  if (ext === 'm4s') return ''
  const videoExts = ['mp4', 'mkv', 'webm', 'mov', 'avi', 'flv', 'ts', 'm2ts', 'mts', '3gp', 'ogv', 'm4v']
  // 'webm' 也算音频扩展名：YouTube 的 Opus 音轨是 WebM 容器（audio/webm），
  // 归到 .m4a 会让合并工具与播放器按 AAC 去解，探测不到真实编码。
  const audioExts = ['m4a', 'mp3', 'aac', 'flac', 'ogg', 'oga', 'opus', 'wav', 'eac3', 'webm']
  return (kind === 'audio' ? audioExts : videoExts).includes(ext) ? ext : ''
}

/**
 * 一条记录背后的引擎任务。
 *
 * 「一对音视频」折叠成一条记录之后，**引擎里仍然是两条独立任务**：暂停、继续、
 * 删除都必须落到两条上，否则会出现"画面停了、声音还在跑"或"删了记录另一半还在下"。
 * 非配对任务返回 `[task]` 本身。
 */
export function pairMemberTasks (task) {
  if (!task) {
    return []
  }
  const members = Array.isArray(task.pairMembers) ? task.pairMembers.filter(Boolean) : []
  if (members.length > 0) {
    return members
  }
  return [task]
}

/**
 * 对同一条记录背后的多个成员执行同一个操作。
 *
 * 主成员（index 0）的失败照旧抛给调用方 —— 用户要看到"暂停失败"这类提示；
 * 伙伴的失败只记日志：合并流程可能已经把伙伴从引擎里摘掉了，那不是错误。
 */
export function runForMembers (members, fn, label) {
  const list = Array.isArray(members) ? members.filter(Boolean) : []
  if (list.length === 0) {
    return Promise.resolve([])
  }
  return Promise.all(list.map((member, index) => Promise.resolve()
    .then(() => fn(member))
    .catch((err) => {
      if (index === 0) {
        throw err
      }
      console.warn(`[Lerxu] ${label || 'pair op'} on pair partner failed:`, err && err.message ? err.message : err)
      return null
    })))
}

export function normalizeGid (gid) {
  const s = `${gid || ''}`
  return s
}

export function pruneObjectByGidSet (obj, gidSet) {
  const keys = Object.keys(obj || {})
  if (keys.length === 0) {
    return obj
  }
  let changed = false
  const next = {}
  keys.forEach(k => {
    if (gidSet.has(k)) {
      next[k] = obj[k]
    } else {
      changed = true
    }
  })
  return changed ? next : obj
}

export function capObjectByTimestamp (obj, cap, getTs) {
  const keys = Object.keys(obj || {})
  if (keys.length <= cap) {
    return obj
  }
  const entries = keys.map(k => ({ k, ts: Number(getTs(k)) || 0 }))
  entries.sort((a, b) => a.ts - b.ts)
  const removeCount = entries.length - cap
  if (removeCount <= 0) {
    return obj
  }
  const removeSet = new Set(entries.slice(0, removeCount).map(it => it.k))
  const next = {}
  keys.forEach(k => {
    if (!removeSet.has(k)) {
      next[k] = obj[k]
    }
  })
  return next
}

// 排序辅助函数
export function brokenTorrentUriToMagnet (uri) {
  const text = `${uri || ''}`.trim()
  if (!text) {
    return EMPTY_STRING
  }
  const match = text.match(/^[a-zA-Z]:\/\/.*?([0-9a-fA-F]{40})\.torrent(?:[?#].*)?$/)
  if (!match || !match[1]) {
    return EMPTY_STRING
  }
  return `magnet:?xt=urn:btih:${match[1].toLowerCase()}`
}

export function normalizeBtIpBanList (value) {
  const list = Array.isArray(value)
    ? value
    : `${value || ''}`.split(/[\n,;，；\s]+/g)
  const result = []
  const seen = new Set()
  list.forEach(item => {
    const text = `${item || ''}`.trim()
    if (!text || seen.has(text)) {
      return
    }
    seen.add(text)
    result.push(text)
  })
  return result
}

/** 取任务在某个排序字段上的比较值（store 与列表共用同一口径） */
export function getTaskSortValue (task, field) {
  switch (field) {
  case 'completedTime':
    // 完成时间排序 - 使用savedAt字段作为完成时间
    return parseInt(task.savedAt) || 0
  case 'remainingTime': {
    // 剩余时间排序 - 计算剩余下载时间
    const totalLength = parseInt(task.totalLength) || 0
    const completedLength = parseInt(task.completedLength) || 0
    const downloadSpeed = parseInt(task.downloadSpeed) || 0

    if (totalLength <= 0 || completedLength >= totalLength) {
      return 0 // 已完成的任务
    }

    if (downloadSpeed <= 0) {
      return Infinity // 无法计算剩余时间的任务排在最后
    }

    const remaining = totalLength - completedLength
    return remaining / downloadSpeed // 剩余时间（秒）
  }
  case 'speed':
    // 下载速度排序
    return (parseInt(task.downloadSpeed) || 0) + (parseInt(task.uploadSpeed) || 0)
  case 'size':
    // 文件大小排序
    return parseInt(task.totalLength) || 0
  case 'name': {
    // 文件名排序 - 从files数组中获取文件名，或使用dir作为备选
    // 「一对音视频」折叠记录显示的是**产物名**（画面流名字去掉角色标记），
    // 排序必须跟显示用同一个名字，否则"看到的顺序"和"排序键"不一致
    if (task && task.pairDisplayName && Number(task.pairCount) >= 2) {
      return `${task.pairDisplayName}`.toLowerCase()
    }
    // 尝试从files数组获取第一个文件的路径
    if (task.files && task.files.length > 0 && task.files[0].path) {
      const filePath = task.files[0].path
      // 提取文件名（去掉路径）
      return filePath.split(/[\\/]/).pop().toLowerCase()
    }
    // 备选：使用目录名
    if (task.dir) {
      return task.dir.split(/[\\/]/).pop().toLowerCase()
    }
    // 最后备选：使用gid
    return task.gid || ''
  }
  default:
    return 0
  }
}

/** 按排序字段比较两条任务（store 与列表共用同一口径） */
export function compareTaskByField (a, b, field, order = 'asc') {
  let valueA = getTaskSortValue(a, field)
  let valueB = getTaskSortValue(b, field)

  // 都没有 savedAt 时按 gid 排序（作为创建顺序的近似）
  if (field === 'completedTime' && valueA === 0 && valueB === 0) {
    valueA = a.gid || ''
    valueB = b.gid || ''
  }

  // 处理字符串比较
  if (typeof valueA === 'string' && typeof valueB === 'string') {
    return order === 'asc' ? valueA.localeCompare(valueB) : valueB.localeCompare(valueA)
  }

  // 处理数值比较
  if (valueA < valueB) {
    return order === 'asc' ? -1 : 1
  } else if (valueA > valueB) {
    return order === 'asc' ? 1 : -1
  }
  return 0
}

export function sortTaskList (taskList, field, order) {
  return [...taskList].sort((a, b) => compareTaskByField(a, b, field, order))
}

// 日期过滤辅助函数（供 fetchList 和侧边栏全量任务列表复用）
export function applyDateFilter (data, filterDate) {
  if (!filterDate) return data
  const [year, month, day] = filterDate.split('-').map(Number)
  return data.filter(task => {
    const timestamp = getTaskFilterTimestamp(task)
    if (timestamp === 0) return false
    const taskDate = new Date(timestamp)
    return taskDate.getFullYear() === year &&
           (taskDate.getMonth() + 1) === month &&
           taskDate.getDate() === day
  })
}
