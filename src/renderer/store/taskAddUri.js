import { existsSync } from 'node:fs'
import { join } from 'node:path'
import api from '@/api'
import {
  getFileNameFromFile,
  isGithubUrl,
  getGithubUrlsWithMirrors,
  repairMagnetDisplayName,
  unwrapMulticallValues
} from '@shared/utils'
import { brokenTorrentUriToMagnet, normalizeGid } from '@/utils/taskStoreHelpers'
import { isHlsManifestUri } from '@/utils/task'
import taskHistory from '@/api/TaskHistory'
import { useAppStore } from './app'
import { usePreferenceStore } from './preference'

/**
 * 新增 URL / 磁力任务：镜像转换、下载中后缀、重名避让、历史与优先级落库，
 * 最后刷新列表并通知新增任务弹窗收尾。
 */
export function addUriFlow (store, data) {
  const { uris, outs, options, optionsList, dirs, priorities } = data

  // Handle downloading file suffix
  const config = usePreferenceStore().config || {}
  const suffix = config.downloadingFileSuffix

  // GitHub 镜像配置：尊重用户显式设置的 useGithubMirror 开关，
  // 若未显式设置则由镜像列表是否非空推断（保持向后兼容）。
  // 之前直接用 length 推断会忽略用户"配置镜像但暂时禁用"的意图。
  const githubMirrorUrls = config.githubMirrorUrls || config['github-mirror-urls'] || []
  const useGithubMirror = config.useGithubMirror !== undefined
    ? !!config.useGithubMirror
    : githubMirrorUrls.length > 0

  const normalizedOptions = options ? { ...options } : {}

  // 处理 URI，应用 GitHub 镜像转换
  // 对于 GitHub URL，返回包含所有镜像的数组，让 aria2 自动进行故障转移
  let hasMultipleMirrors = false
  const normalizedUris = Array.isArray(uris)
    ? uris.map((uri) => {
      const magnet = brokenTorrentUriToMagnet(uri)
      // 磁力的 dn 若不是合法 UTF-8（中文站点常用 GBK 百分号编码），引擎会
      // 解出一串 U+FFFD（界面显示为乱码）。交给引擎前先规范成 UTF-8，
      // 使任务名、文件选择、落盘目录名都取到正确名称。
      const finalUri = magnet || repairMagnetDisplayName(uri)

      // 如果是 GitHub URL 且启用了镜像，返回镜像 URL 数组
      if (isGithubUrl(finalUri)) {
        const mirrorUrls = getGithubUrlsWithMirrors(finalUri, githubMirrorUrls, useGithubMirror)
        // 如果有多个镜像 URL，标记需要启用多镜像并发
        if (mirrorUrls.length > 1) {
          hasMultipleMirrors = true
        }
        // 返回所有镜像 URL 数组，aria2 会自动尝试所有源
        return mirrorUrls.length > 0 ? mirrorUrls : [finalUri]
      }

      // 非 GitHub URL 返回单个 URL 的数组
      return [finalUri]
    })
    : uris

  // 如果检测到有多个镜像，自动启用多镜像并发下载
  if (hasMultipleMirrors && !normalizedOptions['uri-selector']) {
    normalizedOptions['uri-selector'] = 'multimirror'

    // 确保有足够的总连接数
    if (!normalizedOptions.split || normalizedOptions.split < 8) {
      normalizedOptions.split = 16
    }

    // 每个服务器的最大连接数受用户配置的 engineMaxConnectionPerServer 上限约束，
    // 避免单任务突破用户全局连接数限制。默认按 split 的一半设置。
    const userMaxPerServer = Number(config.engineMaxConnectionPerServer) || 0
    const splitValue = normalizedOptions.split || 16
    let maxPerServer = Math.max(4, Math.floor(splitValue / 2))
    if (userMaxPerServer > 0 && maxPerServer > userMaxPerServer) {
      maxPerServer = userMaxPerServer
    }
    if (!normalizedOptions['max-connection-per-server'] || normalizedOptions['max-connection-per-server'] < maxPerServer) {
      normalizedOptions['max-connection-per-server'] = maxPerServer
    }

    // 设置最小分段大小，与引擎全局默认一致（4M 兼顾分片数与请求开销，
    // 过小的分片在高带宽下会因 HTTP Range 请求往返开销导致利用率下降）
    if (!normalizedOptions['min-split-size']) {
      normalizedOptions['min-split-size'] = '4M'
    }
  }

  const isMagnetLikeUri = (uri) => {
    // uri 可能是字符串或数组（GitHub 镜像情况）
    const uriStr = Array.isArray(uri) ? uri[0] : uri
    return /^magnet:/i.test(`${uriStr || ''}`.trim())
  }
  const hasMagnetUri = Array.isArray(normalizedUris) && normalizedUris.some(uri => isMagnetLikeUri(uri))
  if (hasMagnetUri) {
    if (typeof normalizedOptions.allowOverwrite === 'undefined') {
      normalizedOptions.allowOverwrite = true
    }
    if (typeof normalizedOptions.autoFileRenaming === 'undefined') {
      normalizedOptions.autoFileRenaming = false
    }
    if (typeof normalizedOptions.btHashCheckSeed === 'undefined') {
      normalizedOptions.btHashCheckSeed = true
    }
    if (typeof normalizedOptions.btSeedUnverified === 'undefined') {
      normalizedOptions.btSeedUnverified = true
    }
    // 磁力流程全权交给引擎：元数据就绪后由引擎暂停进入文件选择阶段
    // （多文件等待用户勾选；单文件引擎自动重启续下，不打断体验）
    if (typeof normalizedOptions['bt-file-selection'] === 'undefined') {
      normalizedOptions['bt-file-selection'] = 'true'
    }
  }
  const safeGetNameFromUri = (uri) => {
    try {
      // uri 可能是字符串或数组（GitHub 镜像情况）
      const uriStr = Array.isArray(uri) ? uri[0] : uri
      // HLS 清单（.m3u8）不从 URL 末段取名：清单不是产物，末段又常是
      // index/playlist 这类通用名。不填 out，交给引擎按"末段是通用名则
      // 回退上级目录名 + 按实际容器定扩展名（fMP4→.mp4，其余→.ts）"命名，
      // 产物名因此更贴近站点自己的命名。
      if (isHlsManifestUri(uriStr)) {
        return ''
      }
      return getFileNameFromFile({ uris: [{ uri: uriStr }] })
    } catch (_) {
      return ''
    }
  }

  // 辅助函数：为文件名添加正确位置的序号
  const addDuplicateNumber = (filename, num) => {
    const lastDotIndex = filename.lastIndexOf('.')
    if (lastDotIndex > 0) {
      const name = filename.substring(0, lastDotIndex)
      const ext = filename.substring(lastDotIndex)
      return `${name} (${num})${ext}`
    }
    return `${filename} (${num})`
  }

  // 辅助函数：检查文件是否存在并生成唯一文件名
  const getUniqueFilename = (dir, filename, downloadingSuffix) => {
    if (!dir || !filename) return filename

    try {
      // 检查带后缀的文件名
      const filenameWithSuffix = downloadingSuffix ? `${filename}${downloadingSuffix}` : filename
      const targetPath = join(dir, filenameWithSuffix)

      // 也检查不带后缀的文件名（可能已经下载完成）
      const targetPathWithoutSuffix = join(dir, filename)

      if (!existsSync(targetPath) && !existsSync(targetPathWithoutSuffix)) {
        return filename // 文件不存在，使用原始文件名
      }

      // 文件存在，需要添加序号
      let num = 1
      while (num < 1000) { // 防止无限循环
        const newFilename = addDuplicateNumber(filename, num)
        const newFilenameWithSuffix = downloadingSuffix ? `${newFilename}${downloadingSuffix}` : newFilename
        const newPath = join(dir, newFilenameWithSuffix)
        const newPathWithoutSuffix = join(dir, newFilename)

        if (!existsSync(newPath) && !existsSync(newPathWithoutSuffix)) {
          return newFilename
        }
        num++
      }

      return filename // 如果找不到唯一名称，返回原始名称
    } catch (e) {
      console.warn('[Lerxu] getUniqueFilename error:', e.message)
      return filename
    }
  }

  const hasOuts = Array.isArray(outs) && outs.length > 0
  const hasSingleOptionOut = !!(Array.isArray(normalizedUris) && normalizedUris.length === 1 && normalizedOptions && typeof normalizedOptions.out === 'string' && normalizedOptions.out.trim() !== '')

  // 获取默认下载目录
  const defaultDir = (options && options.dir) || config.dir || ''

  if (hasSingleOptionOut && Array.isArray(normalizedUris) && normalizedUris.length === 1 && isMagnetLikeUri(normalizedUris[0])) {
    delete normalizedOptions.out
  } else if (suffix && hasSingleOptionOut) {
    const onlyUri = normalizedUris[0]
    if (onlyUri && !isMagnetLikeUri(onlyUri) && !normalizedOptions.out.endsWith(suffix)) {
      // 检查文件是否存在，如果存在则添加序号
      const dir = Array.isArray(dirs) && dirs[0] ? dirs[0] : defaultDir
      const uniqueFilename = getUniqueFilename(dir, normalizedOptions.out, suffix)
      normalizedOptions.out = `${uniqueFilename}${suffix}`
    }
  } else if (!suffix && hasSingleOptionOut) {
    const onlyUri = normalizedUris[0]
    if (onlyUri && !isMagnetLikeUri(onlyUri)) {
      const dir = Array.isArray(dirs) && dirs[0] ? dirs[0] : defaultDir
      const uniqueFilename = getUniqueFilename(dir, normalizedOptions.out, '')
      normalizedOptions.out = uniqueFilename
    }
  }

  const shouldDeriveOuts = !!(Array.isArray(normalizedUris) && normalizedUris.length > 0 && !hasOuts && !hasSingleOptionOut)
  const baseOuts = shouldDeriveOuts
    ? normalizedUris.map((uri) => {
      if (!uri || isMagnetLikeUri(uri)) {
        return null
      }
      // uri may be an array (GitHub mirrors) or a string (single URL)
      // Extract the first URL for name extraction to avoid turning the
      // array into a comma-separated string which breaks getFileNameFromFile.
      const firstUri = Array.isArray(uri) ? uri[0] : uri
      const name = safeGetNameFromUri(firstUri)
      return name || null
    })
    : outs

  let newOuts = baseOuts

  if (suffix && Array.isArray(baseOuts)) {
    newOuts = baseOuts.map((out, index) => {
      const uri = normalizedUris[index]
      // Only append suffix if out is present and uri is not a magnet link
      if (out && uri && !isMagnetLikeUri(uri)) {
        if (!out.endsWith(suffix)) {
          // 检查文件是否存在，如果存在则添加序号
          const dir = Array.isArray(dirs) && dirs[index] ? dirs[index] : defaultDir
          const uniqueFilename = getUniqueFilename(dir, out, suffix)
          return uniqueFilename + suffix
        }
      }
      return out
    })
  } else if (!suffix && shouldDeriveOuts && Array.isArray(baseOuts)) {
    newOuts = baseOuts.map((out, index) => {
      const uri = normalizedUris[index]
      if (out && uri && !isMagnetLikeUri(uri)) {
        const dir = Array.isArray(dirs) && dirs[index] ? dirs[index] : defaultDir
        const uniqueFilename = getUniqueFilename(dir, out, '')
        return uniqueFilename === out ? null : uniqueFilename
      }
      return out
    })
  }

  if (Array.isArray(newOuts) && Array.isArray(normalizedUris) && normalizedUris.length > 0) {
    newOuts = newOuts.map((out, index) => {
      const uri = normalizedUris[index]
      if (!isMagnetLikeUri(uri)) {
        return out
      }
      const text = `${out || ''}`.trim().toLowerCase()
      if (!text || text === 'magnet:' || text === 'magnet:?') {
        return null
      }
      return out
    })
  }

  return api.addUri({ uris: normalizedUris, outs: newOuts, options: normalizedOptions, optionsList, dirs })
    .then(async (res) => {
      if (Array.isArray(res)) {
        // gid 的取法必须**同时认两族协议**（aria2 的 [gid] 包裹 vs 原生协议的裸
        // gid）：只按前者取 r[0] 时，原生协议下拿到的是 gid 的第一个字符，
        // 下面那些"写进任务历史"的字段（配对 id / 创建时间 / 来源标记）就全
        // 挂到了不存在的 gid 上 —— 一对音视频因此永远折叠不成一条记录，
        // 合并也一直靠文件名猜（见 @shared/utils 的 unwrapMulticallValues）
        const gids = unwrapMulticallValues(res).filter(Boolean).map(gid => normalizeGid(gid))
        const hasBrowserExtensionHeader = (opt) => {
          try {
            const o = opt && typeof opt === 'object' ? opt : {}
            const hs = o && o.header ? o.header : []
            const headers = Array.isArray(hs) ? hs : (typeof hs === 'string' ? [hs] : [])
            return headers.some(h => /X-Lerxu-Source\s*:\s*BrowserExtension/i.test(`${h}`))
          } catch (_) {
            return false
          }
        }
        const fromBrowserExtension =
          hasBrowserExtensionHeader(normalizedOptions) ||
          (Array.isArray(optionsList) && optionsList.some(o => hasBrowserExtensionHeader(o)))
        // 扩展发来的一对音视频（画面流 / 声音流）带同一个 pairId 与各自角色，
        // 必须**落进任务历史**：下载完成事件里要据此配对合并，而那时任务可能
        // 已经被引擎清理、只剩历史可查（用户点名要合并可靠）
        const pairId = data && data.pairId ? `${data.pairId}` : ''
        const pairRole = data && data.pairRole ? `${data.pairRole}` : ''
        // 这条任务自己选的合并产出格式（浏览器扩展里逐条设置）。合并/换封装
        // 发生在下载完成之后，那时任务可能已从引擎清掉，只能靠历史把选择找回来。
        const mergeFormat = data && data.mergeFormat ? `${data.mergeFormat}`.trim().toLowerCase() : ''
        // 片段区间（秒）：单文件任务的裁剪发生在下载完成之后，任务那时可能
        // 已被引擎清掉 —— 只能靠历史把「要裁哪一段」找回来
        const rawClipStart = Number(data && data.clipStart)
        const rawClipEnd = Number(data && data.clipEnd)
        const clipRange = (Number.isFinite(rawClipStart) && Number.isFinite(rawClipEnd) && rawClipEnd > rawClipStart)
          ? { start: rawClipStart, end: rawClipEnd }
          : null
        try {
          const now = Date.now()
          gids.forEach(gid => {
            const patch = { createdAt: now }
            if (fromBrowserExtension) patch.fromBrowserExtension = true
            if (pairId) {
              patch.pairId = pairId
              patch.pairRole = pairRole
            }
            if (mergeFormat) patch.mergeFormat = mergeFormat
            if (clipRange) {
              patch.clipStart = clipRange.start
              patch.clipEnd = clipRange.end
            }
            taskHistory.updateTask(`${gid}`, patch, null)
          })
        } catch (e) {}
        if (Array.isArray(priorities) && priorities.length === gids.length) {
          const mapping = {}
          for (let i = 0; i < gids.length; i++) {
            mapping[gids[i]] = Number(priorities[i]) || 0
          }
          store.UPDATE_TASK_PRIORITIES(mapping)

          try {
            const existing = (usePreferenceStore() && usePreferenceStore().config && usePreferenceStore().config.taskPriorities) || {}
            const persist = { ...existing }
            for (let i = 0; i < gids.length; i++) {
              const dir = Array.isArray(dirs) && dirs[i] ? dirs[i] : (options && options.dir) || (usePreferenceStore() && usePreferenceStore().config && usePreferenceStore().config.dir) || ''
              const out = Array.isArray(baseOuts) && baseOuts[i] ? baseOuts[i] : ''
              if (dir && out) {
                const key = `${dir}|${out}`
                persist[key] = Number(priorities[i]) || 0
              }
            }
            usePreferenceStore().save({ taskPriorities: persist })
            // 延迟通知优先级管理器重新平衡资源，确保配置已保存
            setTimeout(() => {
              try {
                api.rebalancePriority()
              } catch (e) {}
            }, 500)
          } catch (e) {}
        }
        const preferenceConfig = (usePreferenceStore() && usePreferenceStore().config) || {}
        const autoOpenTaskProgressWindow = preferenceConfig.autoOpenTaskProgressWindow !== false
        if (autoOpenTaskProgressWindow && gids.length > 0) {
          try {
            const { commands: commandsInstance } = await import('@/components/CommandManager/instance')
            const gid = `${gids[0]}`
            commandsInstance.emit('task-progress:auto-open', { gid })
          } catch (e) {}
        }
      }
      store.fetchList()
      useAppStore().updateAddTaskOptions()
    })
}
