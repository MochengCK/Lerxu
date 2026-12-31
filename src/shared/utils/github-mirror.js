/**
 * GitHub 镜像加速工具
 * 用于将 GitHub URL 转换为镜像 URL
 */

/**
 * 检查 URL 是否为 GitHub URL
 * @param {string} url - 要检查的 URL
 * @returns {boolean}
 */
export function isGithubUrl (url) {
  if (!url || typeof url !== 'string') {
    return false
  }
  try {
    const hostname = new URL(url).hostname.toLowerCase()
    return hostname === 'github.com' ||
      hostname.endsWith('.github.com') ||
      hostname === 'raw.githubusercontent.com' ||
      hostname === 'github.io' ||
      hostname.endsWith('.github.io')
  } catch (e) {
    return false
  }
}

/**
 * 将 GitHub URL 转换为镜像 URL
 * @param {string} url - 原始 GitHub URL
 * @param {string} mirrorUrl - 镜像站点 URL（不含 https://）
 * @returns {string} - 转换后的镜像 URL
 */
export function convertToMirrorUrl (url, mirrorUrl) {
  if (!url || !mirrorUrl) {
    return url
  }

  try {
    const urlObj = new URL(url)
    const hostname = urlObj.hostname.toLowerCase()

    // 确保镜像 URL 格式正确
    const cleanMirrorUrl = mirrorUrl.trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '')
    if (!cleanMirrorUrl) {
      return url
    }

    // GitHub 主站 URL
    if (hostname === 'github.com') {
      // 对于 release 下载链接，使用特殊处理
      if (urlObj.pathname.includes('/releases/download/')) {
        return `https://${cleanMirrorUrl}/${url}`
      }
      // 基于解析结果重建镜像 URL，兼容 http:// 前缀的输入
      return `https://${cleanMirrorUrl}/https://github.com${urlObj.pathname}${urlObj.search}${urlObj.hash}`
    }

    // GitHub Raw 内容 URL
    if (hostname === 'raw.githubusercontent.com') {
      return `https://${cleanMirrorUrl}/https://raw.githubusercontent.com${urlObj.pathname}${urlObj.search}${urlObj.hash}`
    }

    // GitHub Pages URL (github.io)
    if (hostname === 'github.io' || hostname.endsWith('.github.io')) {
      return `https://${cleanMirrorUrl}/https://${hostname}${urlObj.pathname}${urlObj.search}${urlObj.hash}`
    }

    return url
  } catch (e) {
    console.warn('[GitHub Mirror] Failed to convert URL:', url, e)
    return url
  }
}

/**
 * 返回访问 GitHub 资源的候选 URL 列表。
 *
 * 策略：原始 GitHub URL 永远排在最前（由调用方按用户代理配置决定直连或走代理），
 * 只有原始地址请求失败时才回退到镜像站点；未启用镜像时只返回原始地址。
 *
 * @param {string} url - 原始 GitHub URL
 * @param {Array<string>} mirrorUrls - 镜像站点列表
 * @param {boolean} useGithubMirror - 是否启用镜像兜底
 * @returns {Array<string>} - 返回 URL 列表（原始 URL 在前，镜像 URL 在后）
 */
export function getGithubUrlsWithMirrors (url, mirrorUrls = [], useGithubMirror = true) {
  if (!url) {
    return []
  }

  // 如果不是 GitHub URL，直接返回原始 URL
  if (!isGithubUrl(url)) {
    return [url]
  }

  // 原始地址优先，保证网络可直连（或代理可直连）时不会先走镜像
  const urls = [url]

  // 镜像仅作为原始地址不可达时的兜底
  if (useGithubMirror && Array.isArray(mirrorUrls) && mirrorUrls.length > 0) {
    mirrorUrls.forEach(mirrorUrl => {
      if (mirrorUrl && typeof mirrorUrl === 'string') {
        const mirrorUrlConverted = convertToMirrorUrl(url, mirrorUrl)
        if (mirrorUrlConverted && mirrorUrlConverted !== url && !urls.includes(mirrorUrlConverted)) {
          urls.push(mirrorUrlConverted)
        }
      }
    })
  }

  return urls
}

/**
 * 尝试使用镜像 URL 获取资源（带重试机制）
 * @param {string} url - 原始 GitHub URL
 * @param {Object} config - 配置对象
 * @param {Array<string>} config.mirrorUrls - 镜像站点列表
 * @param {boolean} config.useGithubMirror - 是否启用镜像
 * @param {Function} fetchFn - 获取资源的函数
 * @returns {Promise<any>} - 返回获取的资源
 */
export async function fetchWithGithubMirror (url, config = {}, fetchFn) {
  const { mirrorUrls = [], useGithubMirror = true } = config

  if (!fetchFn || typeof fetchFn !== 'function') {
    throw new Error('fetchFn is required and must be a function')
  }

  const urls = getGithubUrlsWithMirrors(url, mirrorUrls, useGithubMirror)
  let lastError = null

  // 依次尝试每个 URL
  for (const tryUrl of urls) {
    try {
      const result = await fetchFn(tryUrl)
      return result
    } catch (error) {
      lastError = error
      console.warn(`[GitHub Mirror] Failed to fetch from ${tryUrl}:`, error.message)
      // 继续尝试下一个 URL
    }
  }

  // 所有 URL 都失败，抛出最后一个错误
  throw lastError || new Error('Failed to fetch resource from all URLs')
}

/**
 * 获取 GitHub API URL 的镜像版本
 * @param {string} apiUrl - GitHub API URL
 * @param {string} mirrorUrl - 镜像站点 URL
 * @returns {string} - 镜像 API URL
 */
export function getGithubApiMirrorUrl (apiUrl, mirrorUrl) {
  if (!apiUrl || !mirrorUrl) {
    return apiUrl
  }

  try {
    const cleanMirrorUrl = mirrorUrl.replace(/^https?:\/\//, '').replace(/\/$/, '')
    const urlObj = new URL(apiUrl)

    // GitHub API URL 通常是 https://api.github.com/...
    if (urlObj.hostname.toLowerCase() === 'api.github.com') {
      return `https://${cleanMirrorUrl}/https://api.github.com${urlObj.pathname}${urlObj.search}${urlObj.hash}`
    }

    return apiUrl
  } catch (e) {
    console.warn('[GitHub Mirror] Failed to convert API URL:', apiUrl, e)
    return apiUrl
  }
}

/**
 * 从配置中获取 GitHub 镜像设置
 * @param {Object} config - 应用配置对象
 * @returns {Object} - 返回 { useGithubMirror, mirrorUrls }
 */
export function getGithubMirrorConfig (config) {
  if (!config || typeof config !== 'object') {
    return {
      useGithubMirror: false,
      mirrorUrls: []
    }
  }

  const useGithubMirror = config.useGithubMirror !== undefined ? config.useGithubMirror : true
  const mirrorUrls = Array.isArray(config.githubMirrorUrls) ? config.githubMirrorUrls : []

  return {
    useGithubMirror,
    mirrorUrls
  }
}
