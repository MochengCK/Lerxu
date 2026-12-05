import {
  AUDIO_SUFFIXES,
  DOCUMENT_SUFFIXES,
  IMAGE_SUFFIXES,
  SUB_SUFFIXES,
  VIDEO_SUFFIXES
} from '@shared/constants'
import { getFileNameFromFile, getFileExtension } from '@shared/utils'

const normalizeSuffixes = (suffixes) => new Set(
  suffixes.map(s => `${s}`.toLowerCase().replace(/^\./, ''))
)

// 文件类型分类后缀集合；store 与任务列表共用，避免两处口径漂移。
const CATEGORY_SUFFIXES = {
  archives: new Set(['zip', 'rar', '7z', 'tar', 'gz', 'bz2', 'xz']),
  programs: new Set(['exe', 'msi', 'deb', 'rpm', 'dmg', 'apk', 'app']),
  videos: normalizeSuffixes([...VIDEO_SUFFIXES, ...SUB_SUFFIXES]),
  music: normalizeSuffixes(AUDIO_SUFFIXES),
  images: normalizeSuffixes(IMAGE_SUFFIXES),
  documents: normalizeSuffixes(DOCUMENT_SUFFIXES)
}

const EMPTY_SUFFIXES = new Set()

export function getCategorySuffixes (category) {
  return CATEGORY_SUFFIXES[category] || EMPTY_SUFFIXES
}

export function getTaskFileExtensions (task, downloadingFileSuffix) {
  const files = (task && task.files) || []
  const suffix = downloadingFileSuffix || ''
  const result = []
  files.forEach((file) => {
    let name = getFileNameFromFile(file)
    if (suffix && name && name.endsWith(suffix)) {
      name = name.slice(0, -suffix.length)
    }
    const ext = `${getFileExtension(name)}`.toLowerCase()
    if (ext) {
      result.push(ext)
    }
  })
  return result
}

export function taskMatchesCategory (task, category, downloadingFileSuffix) {
  const suffixes = getCategorySuffixes(category)
  if (suffixes.size === 0) {
    return false
  }
  const exts = getTaskFileExtensions(task, downloadingFileSuffix)
  return exts.some((ext) => suffixes.has(ext))
}
