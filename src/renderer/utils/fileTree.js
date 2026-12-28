// 任务文件列表的路径 / 目录树 / 图标分类辅助（纯函数，无 Vue 依赖）。
// 从 TaskDetail/TaskFiles.vue 抽出：目录由调用方显式传入，便于在别处复用。
import { basename, isAbsolute, relative, resolve } from 'node:path'
import { mediaKindOf } from '@shared/mediaKinds'

/**
 * 文件在磁盘上的绝对路径：优先用列表里给的绝对路径，
 * 否则由任务目录 + 相对名拼出来。
 */
export function absolutePathOf (row, dir = '') {
  try {
    if (!row) return ''
    const listed = row.path ? `${row.path}` : ''
    if (listed && isAbsolute(listed)) return listed
    // 相对路径要拼**引擎给的 path**，不是文件名：BT 多文件种子的文件在自己的
    // 目录里（`FC2PPV-4981875/xxx.mp4`），只拿 name 拼出来的路径根本不存在
    // —— 播放时会以"文件不存在"收场（2026-09-27 实测踩到）。
    const rel = listed || (row.name ? `${row.name}` : '')
    if (!rel) return ''
    const baseDir = dir ? `${dir}` : ''
    if (baseDir) return resolve(baseDir, rel)
    return rel
  } catch (_) {
    return ''
  }
}

/**
 * 本文件在**种子总数据**里的起始字节。
 *
 * 选片是按整份种子的片位图做的（前面文件占掉的字节要先减掉），所以播放头
 * 报给下载引擎之前必须换算成这个坐标 —— 单文件种子自然是 0。
 */
export function fileOffsetOf (row, files = []) {
  try {
    const idx = Number(row && row.idx) || 0
    return files.reduce((sum, f) => {
      const i = Number(f && f.idx) || 0
      return i > 0 && i < idx ? sum + (Number(f.length) || 0) : sum
    }, 0)
  } catch (_) {
    return 0
  }
}

/**
 * 这一行能不能播：**要是可播放的媒体**（视频/音频，见 `mediaKindOf`），
 * 且已经下到过数据 —— 一个字节都没有时点了也是白等（服务端等不到数据）。
 *
 * 两类"不能播"是两回事，`playTip` 会分别说清（不是媒体 / 还没下到数据）。
 */
export function canPlay (row) {
  if (!mediaKindOf(row && row.name)) {
    return false
  }
  return Number(row && row.completedLength) > 0
}

// ── 目录树 ──────────────────────────────────────────────────────
// 文件路径（parse-torrent / 引擎 status）本身带根目录：`pack/sub/a.bin`。
// 这里按路径建树；单文件种子（路径无 `/`）直接作为顶层文件行。
export function normalizeFilePath (row, dir = '') {
  const raw = `${(row && (row.path || row.name)) || ''}`.replace(/\\/g, '/')
  if (!raw) return ''
  // BT 路径本来就是相对下载目录的；普通下载的 files[].path 可能是绝对路径。
  // 绝对路径先换算成相对任务目录，避免把 /Users/xxx/Downloads 拆成系统文件夹；
  // 不在任务目录下的绝对路径只保留文件名（文件没有根目录就不显示文件夹）。
  if (isAbsolute(raw)) {
    const baseDir = `${dir || ''}`
    if (baseDir && isAbsolute(baseDir)) {
      const rel = relative(baseDir, raw)
      if (rel && !rel.startsWith('..') && !isAbsolute(rel)) {
        return rel.replace(/\\/g, '/').replace(/^\.\//, '')
      }
    }
    return basename(raw)
  }
  return raw.replace(/^\/+|\/+$/g, '')
}

export function buildFileTree (files = [], dir = '') {
  const roots = []
  const folders = new Map()
  files.forEach((file) => {
    const rel = normalizeFilePath(file, dir)
    if (!rel) return
    const parts = rel.split('/').filter(Boolean)
    const node = {
      ...file,
      id: `file:${file.idx}`,
      kind: 'file',
      // 保留原始行引用：链接任务的逐行选项（HLS / 优先性）与双击改名都改在原始行上，
      // 否则展开树复制出来的临时节点会把修改留在副本里。
      source: file,
      name: file.name || parts[parts.length - 1] || rel,
      depth: parts.length > 1 ? parts.length - 1 : 0
    }
    if (parts.length <= 1) {
      roots.push(node)
      return
    }
    let siblings = roots
    let acc = ''
    let depth = 0
    for (let i = 0; i < parts.length - 1; i++) {
      acc = acc ? `${acc}/${parts[i]}` : parts[i]
      const id = `folder:${acc}`
      let folder = folders.get(id)
      if (!folder) {
        folder = { id, kind: 'folder', name: parts[i], depth, subRows: [], path: acc }
        folders.set(id, folder)
        siblings.push(folder)
      }
      siblings = folder.subRows
      depth++
    }
    node.depth = depth
    siblings.push(node)
  })
  const sum = (list, key) => list.reduce((n, item) => n + (Number(item[key]) || 0), 0)
  const finalize = (node) => {
    if (node.kind === 'file') return
    node.subRows.forEach(finalize)
    const children = node.subRows
    // 文件夹排在文件前，目录结构更清楚（仅显示顺序，不影响文件 idx）
    children.sort((a, b) => (a.kind === 'folder' ? 0 : 1) - (b.kind === 'folder' ? 0 : 1))
    node.length = sum(children, 'length')
    node.completedLength = sum(children, 'completedLength')
    node.verifiedLength = sum(children, 'verifiedLength')
    node.exists = children.some(c => c.exists !== false)
    node.hasExistingData = children.some(c => c.hasExistingData === true)
    const present = children.filter(c => c.exists !== false)
    if (present.some(c => c.previewState === 'verifying')) {
      node.previewState = 'verifying'
      const total = sum(present, 'length')
      node.verifyPercent = total > 0
        ? Math.min(100, Math.round(sum(present, 'verifiedLength') / total * 100))
        : 0
    } else if (children.some(c => c.previewState === 'done' || c.previewState === 'missing')) {
      node.previewState = 'done'
    } else {
      node.previewState = ''
    }
    node.extension = ''
  }
  roots.forEach(finalize)
  return roots
}

export function iconKeyOf (row, dir = '') {
  if (!row) return ''
  const baseDir = dir || ''
  return `${row.kind}:${baseDir}|${row.path || row.name || row.id}`
}

const ARCHIVE_EXTENSIONS = new Set(['zip', 'rar', '7z', 'tar', 'gz', 'tgz', 'bz2', 'xz', 'zst', 'iso'])
const PROGRAM_EXTENSIONS = new Set(['exe', 'msi', 'apk', 'dmg', 'pkg', 'deb', 'rpm', 'appimage', 'app'])

/** 普通文件按实际类型显示图标（视频/音频/图片/压缩包/程序/文档）。 */
export function fileIconOf (row) {
  const name = `${(row && (row.name || row.path)) || ''}`
  const kind = mediaKindOf(name)
  if (kind === 'video' || kind === 'audio') return kind
  const ext = (name.match(/\.([a-z0-9]+)$/i) || [])[1]?.toLowerCase() || ''
  if (ext === 'gif' || ext === 'webp' || ['jpg', 'jpeg', 'png', 'bmp', 'svg', 'ico', 'avif', 'heic', 'tiff'].includes(ext)) {
    return 'image'
  }
  if (ARCHIVE_EXTENSIONS.has(ext)) return 'subnav-archives'
  if (PROGRAM_EXTENSIONS.has(ext)) return 'subnav-programs'
  return 'document'
}

export function collectFileIds (node, out = []) {
  if (node.kind === 'file') {
    const id = Number(node.idx)
    if (Number.isFinite(id)) out.push(id)
    return out
  }
  for (const child of node.subRows || []) {
    collectFileIds(child, out)
  }
  return out
}
