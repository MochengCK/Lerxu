import {
  copyFileSync,
  existsSync,
  renameSync,
  statSync,
  unlinkSync,
  utimesSync
} from 'node:fs'
import { basename, dirname, join } from 'node:path'

/** 重命名并尽量保留原文件的 atime/mtime；跨盘时退化为复制后删除。 */
export function renamePreserveTimes (from, to) {
  let st = null
  try {
    st = statSync(from)
  } catch (_) {}
  try {
    renameSync(from, to)
  } catch (err) {
    if (err && err.code === 'EXDEV') {
      try {
        copyFileSync(from, to)
        unlinkSync(from)
      } catch (_) {
        return false
      }
    } else {
      return false
    }
  }
  if (st) {
    try {
      utimesSync(to, st.atime, st.mtime)
    } catch (_) {}
  }
  return existsSync(to) && !existsSync(from)
}

/**
 * 清理引擎下载控制文件（<file>.xfer）。
 * 下载完成后应用会把带后缀的文件重命名为最终文件名，此时引擎的
 * 控制文件可能因竞态未被引擎自身删除而残留，这里统一清理。
 */
export function cleanupEngineControlFiles (paths) {
  const list = Array.isArray(paths) ? paths : [paths]
  list.forEach((p) => {
    if (!p) return
    ;['.xfer'].forEach((ext) => {
      const controlPath = `${p}${ext}`
      try {
        if (existsSync(controlPath)) {
          unlinkSync(controlPath)
          console.log(`[Lerxu] Cleaned up engine control file: ${controlPath}`)
        }
      } catch (e) {
        console.warn(`[Lerxu] Failed to remove engine control file ${controlPath}:`, e && e.message ? e.message : e)
      }
    })
  })
}

/**
 * 修复带有下载后缀的文件名中的序号位置
 * 例如：/path/to/5EClient-8.2.5.exe (1).vxdv -> /path/to/5EClient-8.2.5 (1).exe.vxdv
 */
export function fixFileNameWithSuffix (filePath, downloadingFileSuffix) {
  if (!downloadingFileSuffix || !filePath.endsWith(downloadingFileSuffix)) {
    return filePath
  }

  const dir = dirname(filePath)
  const fullFilename = basename(filePath)

  // 移除下载后缀得到原始文件名（可能带有错误位置的序号）
  const filenameWithoutDownloadSuffix = fullFilename.slice(0, -downloadingFileSuffix.length)

  // 检查是否有引擎添加的序号 (1), (2), etc. 在扩展名后面
  // 例如：5EClient-8.2.5.exe (1) 应该变成 5EClient-8.2.5 (1).exe
  const duplicatePattern = /^(.+?)(\.[^.\s]+)(\s+\(\d+\))$/
  const match = filenameWithoutDownloadSuffix.match(duplicatePattern)

  if (match) {
    const [, baseName, extension, duplicateNumber] = match
    // 重新组织文件名：baseName + duplicateNumber + extension + downloadingFileSuffix
    const fixedFilename = baseName + duplicateNumber + extension + downloadingFileSuffix
    return join(dir, fixedFilename)
  }

  return filePath
}
