import { EventEmitter } from 'node:events'
import { createWriteStream, createReadStream, unlinkSync, existsSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs'
import { resolve, basename, join, dirname } from 'node:path'
import { tmpdir } from 'node:os'
import { createHash } from 'node:crypto'
import { pipeline } from 'node:stream'
import { promisify } from 'node:util'
import { execFile } from 'node:child_process'
import { app, session } from 'electron'
import axios from 'axios'
import yaml from 'js-yaml'
import semver from 'semver'

import logger from './LogManager'

const pipe = promisify(pipeline)
const execFileAsync = promisify(execFile)

// 通过管理员权限复制 .app：路径作为 argv 传给 osascript，再由 AppleScript
// 的 quoted form 做 shell 转义，不把路径拼进 AppleScript/shell 字符串。
async function copyAppWithAdminPrivileges (source, target) {
  await execFileAsync('osascript', [
    '-e', 'on run argv',
    '-e', 'do shell script ("ditto " & quoted form of item 1 of argv & " " & quoted form of item 2 of argv) with administrator privileges',
    '-e', 'end run',
    source,
    target
  ])
}

// 配置
const GITHUB_OWNER = 'MochengCK'
const GITHUB_REPO = 'Lerxu'
const CURRENT_VERSION = app.getVersion()

// GitHub 镜像列表，按优先级排序
// 2026-09 实测（本机代理环境，探测地址 raw.githubusercontent.com 与本仓库 latest-mac.yml）：
//   已失效：mirror.ghproxy.com（DNS 已被污染，连接直接失败）
//           ghproxy.com（已 301 迁往 ghfast.top，带路径时返回站点首页）
//           github.moeyy.xyz（已下线）
//   可用：gh-proxy.com / ghfast.top / gh.ddlc.top / gh.xmly.dev / cors.isteed.cc / ghproxy.net
const MIRROR_HOSTS = [
  'gh-proxy.com',
  'ghfast.top',
  'gh.ddlc.top',
  'gh.xmly.dev',
  'cors.isteed.cc',
  'ghproxy.net'
]

// 已停服/已迁址的镜像：用户配置里即使保留了也不再使用
const RETIRED_MIRROR_HOSTS = ['mirror.ghproxy.com', 'github.moeyy.xyz', 'ghproxy.com']

/**
 * 构建 latest.yml 的下载 URL 列表（优先平台特定 YML，再通用 YML）
 * 稳定渠道：固定从 releases/latest 拉取（electron-builder 的 latest.yml
 * 永远指向最新正式版，即使存在 pre-release 也不包含）。
 */
function buildLatestYmlUrls () {
  const ymlNames = getYmlNames()
  const urls = []

  for (const ymlName of ymlNames) {
    // GitHub 直连
    urls.push(
      `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/releases/latest/download/${ymlName}`,
      `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/releases/download/v${CURRENT_VERSION}/${ymlName}`
    )
    // 各镜像
    for (const host of MIRROR_HOSTS) {
      urls.push(`https://${host}/https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/releases/latest/download/${ymlName}`)
    }
  }
  return urls
}

/**
 * 构建指定 release tag 的 latest.yml 下载 URL 列表（beta/all 渠道用）。
 * tagName 形如 v3.0.1-beta.1。
 */
function buildTaggedYmlUrls (tagName) {
  const ymlNames = getYmlNames()
  const urls = []

  for (const ymlName of ymlNames) {
    urls.push(
      `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/releases/download/${tagName}/${ymlName}`
    )
    for (const host of MIRROR_HOSTS) {
      urls.push(`https://${host}/https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/releases/download/${tagName}/${ymlName}`)
    }
  }
  return urls
}

function getYmlNames () {
  const ymlNames = []
  // 优先平台特定的 YML 文件
  if (process.platform === 'darwin') {
    ymlNames.push('latest-mac.yml')
  } else if (process.platform === 'linux') {
    ymlNames.push('latest-linux.yml')
  }
  // 通用 YML 作为回退
  ymlNames.push('latest.yml')
  return ymlNames
}

/**
 * 从 GitHub Releases API 拉取 release 列表（含 pre-release 标志），
 * 供 beta/all 渠道挑选目标版本。
 *
 * api.github.com 未认证限流 60 次/小时（按出口 IP 共享），限流或不可达
 * 时依次降级：镜像代理的 API、GitHub 官网 releases.atom（含 pre-release、
 * 不含草稿，仅最近 10 条）、镜像代理的 Atom feed。Atom 不提供 prerelease
 * 标志，按版本号推断。结果缓存 5 分钟，避免频繁检查快速耗尽 API 配额。
 */
let _releaseListCache = { data: null, time: 0 }
const RELEASE_LIST_CACHE_TTL = 5 * 60 * 1000

function decodeXmlEntities (str) {
  return String(str || '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&amp;/g, '&')
}

/**
 * 解析 GitHub releases.atom 为与 Releases API 兼容的 release 对象数组。
 * 解析失败（无有效 entry）返回空数组。
 */
function parseReleasesAtom (xml) {
  const releases = []
  const blocks = String(xml || '').split('<entry')
  for (let i = 1; i < blocks.length; i++) {
    const titleMatch = blocks[i].match(/<title[^>]*>([\s\S]*?)<\/title>/i)
    const updatedMatch = blocks[i].match(/<updated[^>]*>([\s\S]*?)<\/updated>/i)
    const contentMatch = blocks[i].match(/<content[^>]*>([\s\S]*?)<\/content>/i)
    const tagName = titleMatch ? decodeXmlEntities(titleMatch[1].trim()) : ''
    if (!tagName) continue
    releases.push({
      tag_name: tagName,
      name: tagName,
      draft: false,
      // Atom 不提供 prerelease 标志，按版本号推断
      prerelease: isPrereleaseVersion(tagName),
      published_at: updatedMatch ? updatedMatch[1].trim() : '',
      body: contentMatch ? decodeXmlEntities(contentMatch[1]) : '',
      // 标记来源：Atom 仅含最近 10 条 release，stable 渠道挑 tag 时不
      // 信任它（可能漏掉更早的正式版），beta/all 只取最新预发布不受影响
      source: 'atom'
    })
  }
  return releases
}

async function fetchReleaseList (axiosConfig = {}) {
  if (_releaseListCache.data && Date.now() - _releaseListCache.time < RELEASE_LIST_CACHE_TTL) {
    return _releaseListCache.data
  }
  const apiUrls = [
    `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/releases?per_page=50`,
    ...MIRROR_HOSTS.slice(0, 2).map(host => `https://${host}/https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/releases?per_page=50`)
  ]
  const atomUrls = [
    `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/releases.atom`,
    ...MIRROR_HOSTS.slice(0, 3).map(host => `https://${host}/https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/releases.atom`)
  ]
  const config = {
    ...axiosConfig,
    timeout: 8000,
    maxRedirects: 5
  }
  let lastError = null
  for (const url of apiUrls) {
    try {
      const response = await axios.get(url, {
        ...config,
        headers: { Accept: 'application/vnd.github.v3+json', 'User-Agent': 'Lerxu-UpdateCheck' }
      })
      if (response.status === 200 && Array.isArray(response.data) && response.data.length > 0) {
        _releaseListCache = { data: response.data, time: Date.now() }
        return response.data
      }
    } catch (err) {
      lastError = err
      logger.warn(`[Lerxu] Releases API failed: ${url} - ${err.message}`)
    }
  }
  for (const url of atomUrls) {
    try {
      const response = await axios.get(url, {
        ...config,
        headers: { Accept: 'application/atom+xml, application/xml, text/xml, */*' }
      })
      if (response.status === 200 && typeof response.data === 'string') {
        const releases = parseReleasesAtom(response.data)
        if (releases.length > 0) {
          logger.info(`[Lerxu] Release list fetched via Atom feed: ${url} (${releases.length} entries)`)
          _releaseListCache = { data: releases, time: Date.now() }
          return releases
        }
      }
    } catch (err) {
      lastError = err
      logger.warn(`[Lerxu] Releases Atom feed failed: ${url} - ${err.message}`)
    }
  }
  if (lastError) {
    throw lastError
  }
  return null
}

/**
 * 按渠道挑选目标 release，渠道语义严格隔离：
 * - stable：只挑正式版（非 pre-release、非草稿）——调用方已先过滤；
 * - beta：只挑 GitHub 标记为 pre-release 的 release（官方 Beta 标识）；
 * - all：任意 release（含 pre-release），取版本最高。
 * 返回 { tagName, prerelease, version }，无可用 release 时返回 null。
 */
function pickReleaseByChannel (releases, channel) {
  if (!Array.isArray(releases) || releases.length === 0) {
    return null
  }
  const clean = (r) => semver.clean(r.tag_name || r.name || '') || '0.0.0'
  let pool = releases
  if (channel === 'beta') {
    // Beta 渠道只认 pre-release（GitHub 官方 Beta 标识）：
    // 正式版发布后仍只推送最新 Beta，用户想升正式版需切换 stable 渠道
    pool = releases.filter(r => r.prerelease && !r.draft)
  }
  if (pool.length === 0) {
    return null
  }
  pool = pool.filter(r => !r.draft)
  // GitHub tag 大小写敏感（v3.0.2-Beta2 与 v3.0.2-beta.1 可能并存），
  // 排序前统一小写，避免 semver 大小写敏感导致挑错版本
  pool.sort((a, b) => {
    const va = clean(a).toLowerCase()
    const vb = clean(b).toLowerCase()
    return semver.gt(vb, va) ? 1 : -1
  })
  const best = pool[0]
  if (!best) {
    return null
  }
  const tagName = best.tag_name
  return {
    tagName,
    prerelease: !!best.prerelease,
    version: clean(best) || (tagName || '').replace(/^v/, ''),
    publishedAt: best.published_at || ''
  }
}

/**
 * Markdown → HTML 的最小转换（零依赖）。
 *
 * 为什么需要：GitHub 的 html+json 接口能直接给渲染好的 HTML，但只要它失败
 * （限流、镜像、Atom 降级），拿到的就是 Markdown 原文。渲染层只做标签白名单
 * 过滤、不做 Markdown 解析，把原文直接送进去会让 `##`、`-`、`**` 原样显示，
 * 更新说明看起来像一堆标记符号。这里在送往前端之前先转换。
 *
 * 覆盖发布说明实际用到的语法：围栏代码块、标题、有序/无序列表、引用、分隔线、
 * 粗体/斜体/行内代码/链接。所有文本先做 HTML 转义，链接只放行 http(s)，
 * 避免把远端内容当代码注入。
 */
function markdownToHtml (markdown) {
  if (!markdown || typeof markdown !== 'string') return ''
  // 占位标记：行内代码与围栏代码块在替换期间需要被「保护」起来，
  // 避免其中的 * _ [ ] 被后续行内规则二次处理。
  // 不用控制字符做标记（会触发 ESLint no-control-regex），
  // 也不用 HTML 注释（会被 escapeHtml 转义），这里用不可能出现在正文里的标记串。
  const CODE_OPEN = '@@LERXUCODE'
  const BLOCK_OPEN = '@@LERXUBLOCK'
  const MARK_CLOSE = '@@'
  const codePlaceholderRe = new RegExp(`${CODE_OPEN}(\\d+)${MARK_CLOSE}`, 'g')
  const blockLineRe = new RegExp(`^${BLOCK_OPEN}(\\d+)${MARK_CLOSE}$`)

  const escapeHtml = (s) => String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')

  const inline = (text) => {
    let s = escapeHtml(text)
    // 行内代码优先（内部不再做其它替换）
    const codes = []
    s = s.replace(/`([^`]+)`/g, (_, code) => {
      codes.push(code)
      return `${CODE_OPEN}${codes.length - 1}${MARK_CLOSE}`
    })
    // 链接 [文本](url) —— 只放行 http(s)
    s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, (_, label, url) => `<a href="${url}" target="_blank" rel="noopener noreferrer">${label}</a>`)
    // 裸链接
    s = s.replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, (_, pre, url) => `${pre}<a href="${url}" target="_blank" rel="noopener noreferrer">${url}</a>`)
    // @提及 → 用户主页（GitHub 官方渲染同样会把 @user 变成链接）。
    // 前缀允许行首、空白与各类括号（含中文全角「（」），否则带中文括号的
    // 提及（如「（@MochengCK）」）会漏掉；同时要求 @ 前不是普通字母，
    // 避免把邮箱 me@example.com 误转。
    s = s.replace(/(^|[\s(（[【])@([a-zA-Z0-9](?:[a-zA-Z0-9-]{0,37}[a-zA-Z0-9])?)/g, (_, pre, user) => `${pre}<a href="https://github.com/${user}" target="_blank" rel="noopener noreferrer">@${user}</a>`)
    s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    s = s.replace(/(^|[^*])\*([^*]+)\*/g, '$1<em>$2</em>')
    s = s.replace(/~~([^~]+)~~/g, '<del>$1</del>')
    return s.replace(codePlaceholderRe, (_, i) => `<code>${codes[Number(i)]}</code>`)
  }

  // 先摘出围栏代码块，避免内部内容被当作 Markdown 处理
  const blocks = []
  const withoutFences = String(markdown).replace(/```([a-zA-Z0-9+#.-]*)\n([\s\S]*?)```/g, (_, lang, code) => {
    blocks.push(`<pre><code${lang ? ` class="language-${escapeHtml(lang)}"` : ''}>${escapeHtml(code.replace(/\n$/, ''))}</code></pre>`)
    return `${BLOCK_OPEN}${blocks.length - 1}${MARK_CLOSE}`
  })

  const lines = withoutFences.split(/\r?\n/)
  const out = []
  let listType = null
  let paragraph = []

  const flushParagraph = () => {
    if (paragraph.length) {
      out.push(`<p>${inline(paragraph.join(' '))}</p>`)
      paragraph = []
    }
  }
  const closeList = () => {
    if (listType) {
      out.push(listType === 'ul' ? '</ul>' : '</ol>')
      listType = null
    }
  }

  for (const rawLine of lines) {
    const line = rawLine.replace(/\s+$/, '')
    const trimmed = line.trim()

    const blockPlaceholder = trimmed.match(blockLineRe)
    if (blockPlaceholder) {
      flushParagraph()
      closeList()
      out.push(blocks[Number(blockPlaceholder[1])])
      continue
    }
    if (!trimmed) {
      flushParagraph()
      closeList()
      continue
    }
    const heading = trimmed.match(/^(#{1,6})\s+(.*)$/)
    if (heading) {
      flushParagraph()
      closeList()
      const level = heading[1].length
      out.push(`<h${level}>${inline(heading[2])}</h${level}>`)
      continue
    }
    // 单独的 # 行（无标题文字）：GitHub 渲染为空标题（<h1></h1>）。
    // 不特殊处理的话它会作为普通文本并入下一段，界面上会看到一个孤立的 "#"。
    const emptyHeading = trimmed.match(/^(#{1,6})$/)
    if (emptyHeading) {
      flushParagraph()
      closeList()
      const level = emptyHeading[1].length
      out.push(`<h${level}></h${level}>`)
      continue
    }
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      flushParagraph()
      closeList()
      out.push('<hr>')
      continue
    }
    const quote = trimmed.match(/^>\s?(.*)$/)
    if (quote) {
      flushParagraph()
      closeList()
      out.push(`<blockquote><p>${inline(quote[1])}</p></blockquote>`)
      continue
    }
    const bullet = trimmed.match(/^[-*+]\s+(.*)$/)
    if (bullet) {
      flushParagraph()
      if (listType !== 'ul') {
        closeList()
        out.push('<ul>')
        listType = 'ul'
      }
      out.push(`<li>${inline(bullet[1])}</li>`)
      continue
    }
    const ordered = trimmed.match(/^\d+[.)]\s+(.*)$/)
    if (ordered) {
      flushParagraph()
      if (listType !== 'ol') {
        closeList()
        out.push('<ol>')
        listType = 'ol'
      }
      out.push(`<li>${inline(ordered[1])}</li>`)
      continue
    }
    paragraph.push(trimmed)
  }
  flushParagraph()
  closeList()
  return out.join('\n')
}

/**
 * 获取指定 release 的发行说明正文（供「预览更新」使用）。
 *
 * 取数顺序：
 *   1. GitHub API + `Accept: html+json` → 直接拿渲染好的 `body_html`；
 *   2. GitHub API + 默认 Accept → `body`（Markdown），本地转 HTML；
 *   3. `releases.atom`（含镜像）按 tag 匹配 → Markdown，本地转 HTML；
 *   4. 全部失败：返回可点击的 GitHub 链接占位，而不是空串——预览层拿不到
 *      内容时只会提示「暂无更新说明」，让用户误以为上游没写说明。
 *
 * @returns {{ notes: string, source: string }}
 */
async function fetchReleaseNotesDetail (tagName, version, axiosConfig = {}) {
  const tag = tagName || (version ? `v${version}` : '')
  const config = { timeout: 15000, maxRedirects: 5, ...axiosConfig }
  const apiUrls = tag
    ? [
      `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/releases/tags/${tag}`,
      ...MIRROR_HOSTS.slice(0, 2).map(host => `https://${host}/https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/releases/tags/${tag}`)
    ]
    : [
      `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/releases/latest`,
      ...MIRROR_HOSTS.slice(0, 2).map(host => `https://${host}/https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/releases/latest`)
    ]

  // 1) GitHub 渲染好的 HTML
  for (const url of apiUrls) {
    try {
      const response = await axios.get(url, {
        ...config,
        headers: { Accept: 'application/vnd.github.v3.html+json', 'User-Agent': 'Lerxu-UpdateCheck' }
      })
      const html = response.data && response.data.body_html
      if (html && String(html).trim()) {
        logger.info(`[Lerxu] Release notes fetched as HTML: ${url}`)
        return { notes: String(html), source: 'github-html' }
      }
    } catch (err) {
      logger.warn(`[Lerxu] Release notes (HTML) failed: ${url} - ${err.message}`)
    }
  }

  // 2) Markdown 原文 → 本地转换
  for (const url of apiUrls) {
    try {
      const response = await axios.get(url, {
        ...config,
        headers: { Accept: 'application/vnd.github.v3+json', 'User-Agent': 'Lerxu-UpdateCheck' }
      })
      const md = response.data && response.data.body
      if (md && String(md).trim()) {
        logger.info(`[Lerxu] Release notes fetched as Markdown: ${url}`)
        return { notes: markdownToHtml(String(md)), source: 'github-markdown' }
      }
    } catch (err) {
      logger.warn(`[Lerxu] Release notes (Markdown) failed: ${url} - ${err.message}`)
    }
  }

  // 3) Atom feed 降级
  const atomUrls = [
    `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/releases.atom`,
    ...MIRROR_HOSTS.slice(0, 3).map(host => `https://${host}/https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/releases.atom`)
  ]
  const target = String(version || tag || '').trim().toLowerCase().replace(/^v/, '')
  for (const url of atomUrls) {
    try {
      const response = await axios.get(url, {
        ...config,
        timeout: 8000,
        headers: { Accept: 'application/atom+xml, application/xml, text/xml, */*' }
      })
      if (response.status !== 200 || typeof response.data !== 'string') continue
      const entries = parseReleasesAtom(response.data)
      const entry = target
        ? entries.find(e => e.tag_name && e.tag_name.toLowerCase().replace(/^v/, '') === target)
        : entries[0]
      if (entry && entry.body) {
        logger.info(`[Lerxu] Release notes fetched via Atom feed: ${url}`)
        return { notes: markdownToHtml(entry.body), source: 'atom' }
      }
    } catch (err) {
      logger.warn(`[Lerxu] Release notes Atom failed: ${url} - ${err.message}`)
    }
  }

  // 4) 兜底：给出可点击的官方链接（优于空内容）
  const link = tag
    ? `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/releases/tag/${tag}`
    : `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/releases`
  return {
    notes: `<p>Release notes could not be loaded automatically. You can read them on GitHub:</p>` +
      `<p><a href="${link}" target="_blank" rel="noopener noreferrer">${link}</a></p>`,
    source: 'fallback'
  }
}

/**
 * 尝试从多个 URL 获取内容，返回最先成功的
 */
async function fetchFromMirrors (urls, axiosConfig = {}) {
  let lastError = null
  for (const url of urls) {
    try {
      logger.info(`[Lerxu] Trying: ${url}`)
      const response = await axios.get(url, {
        timeout: 15000,
        responseType: 'text',
        maxRedirects: 5,
        ...axiosConfig
      })
      if (response.status === 200) {
        logger.info(`[Lerxu] Success: ${url}`)
        return { data: response.data, url }
      }
    } catch (err) {
      lastError = err
      logger.warn(`[Lerxu] Failed: ${url} - ${err.message}`)
      continue
    }
  }
  throw lastError || new Error('All URLs failed')
}

/**
 * 解析 latest.yml
 */
function parseUpdateInfo (ymlContent) {
  const doc = yaml.load(ymlContent)
  if (!doc || !doc.version) {
    throw new Error('Invalid latest.yml: missing version')
  }

  const files = (doc.files || []).map(f => ({
    url: f.url || '',
    sha512: f.sha512 || '',
    size: f.size || 0
  }))

  // 提取 releaseDate
  let releaseDate = doc.releaseDate || ''
  if (!releaseDate && doc.path) {
    // 某些格式的兼容
    releaseDate = ''
  }

  return {
    version: doc.version,
    files,
    path: doc.path || '',
    sha512: doc.sha512 || '',
    releaseDate,
    releaseNotes: doc.releaseNotes || ''
  }
}

/**
 * 版本号规范化：优先完整 semver（clean 保留 pre-release 标签，
 * 如 3.0.2-Beta1 → 3.0.2-Beta1），clean 失败时退回 coerce（兼容
 * 非标准写法）。GitHub tag 大小写敏感（v3.0.2-Beta2 与 v3.0.2-beta2
 * 可能是不同 release），yml version 与 package.json 版本大小写也
 * 可能不一致，比较前统一小写避免误判。
 */
function normalizeVersion (version) {
  const cleaned = semver.clean(String(version || '').trim())
  if (cleaned) {
    return cleaned.toLowerCase()
  }
  const coerced = semver.coerce(version)
  return coerced ? coerced.version : '0.0.0'
}

/**
 * 比较版本号，返回 true 表示有新版本。
 * 保留完整 pre-release 语义：3.0.2-Beta1 < 3.0.2-Beta2 < 3.0.2。
 * 注意不能用 coerce 比较 —— coerce 会把三个版本全部折叠成 3.0.2，
 * 导致 Beta1/Beta2 用户永远检测不到正式版 3.0.2 的升级。
 */
function isNewerVersion (latest, current) {
  try {
    return semver.gt(normalizeVersion(latest), normalizeVersion(current))
  } catch {
    return latest !== current
  }
}

/**
 * 判断版本号是否带 pre-release 标识（beta/alpha/rc/pre/test/nightly 等）。
 * stable 渠道用它硬性排除预发布版本，保证稳定版渠道只提示正式版。
 */
function isPrereleaseVersion (version) {
  return /[-.](beta|alpha|rc|pre|test|nightly)[.-]?\d*$/i.test(String(version || ''))
}

/**
 * 验证文件 SHA512
 */
function verifySha512 (filePath, expectedSha512) {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha512')
    const stream = createReadStream(filePath)
    stream.on('data', chunk => hash.update(chunk))
    stream.on('end', () => {
      const actual = hash.digest('base64')
      resolve(actual === expectedSha512)
    })
    stream.on('error', reject)
  })
}

/**
 * 解析 Electron session.resolveProxy() 的返回值，如
 * "PROXY 127.0.0.1:7890;DIRECT" / "HTTPS proxy.example.com:443" /
 * "SOCKS5 127.0.0.1:1080" / "DIRECT"。
 * 返回 { protocol, host, port }；无可用代理（DIRECT/未知）返回 null。
 */
function parseProxyString (proxyString) {
  if (!proxyString || typeof proxyString !== 'string') return null
  const parts = String(proxyString).split(';')
  for (const part of parts) {
    const m = part.trim().match(/^(PROXY|HTTPS|SOCKS4|SOCKS5)\s+([^:\s]+):(\d+)$/i)
    if (!m) continue
    const type = m[1].toLowerCase()
    return {
      // axios 的 proxy.protocol 支持 http/https/socks4/socks5
      protocol: type === 'proxy' ? 'http' : type,
      host: m[2],
      port: parseInt(m[3], 10)
    }
  }
  return null
}

/**
 * 清理历次更新残留的安装包（启动后延迟调用）。
 *
 * ① <tmpdir>/Lerxu-Setup-*.exe（以及 mac 的 dmg/zip、Linux 的 AppImage）：
 *    downloadUpdate 把安装包落在 tmpdir，_installExe/_installDmg 启动安装器后
 *    本进程退出，文件从未被删除 —— 每更新一次就多留一份约 127MB，越积越多。
 * ② Windows：%LOCALAPPDATA%\lerxu-updater\installer.exe —— NSIS 安装器在
 *    更新时留下的安装包副本，应用运行不依赖它。
 *
 * 正在运行的安装器会锁住自身文件，unlink 失败就跳过（下次启动再清）；
 * 其余异常一律吞掉，清理失败不能影响更新检查和启动。
 */
export function cleanupUpdateLeftovers () {
  let removed = 0
  let freed = 0
  const tryRemove = (file) => {
    try {
      const st = statSync(file)
      if (!st.isFile()) return
      unlinkSync(file)
      removed++
      freed += st.size
    } catch (_) {}
  }

  try {
    const tmp = tmpdir()
    // 只认更新下载的安装包命名：Lerxu-Setup-3.3.6.exe / Lerxu-3.3.6-arm64.dmg 等
    const installerRE = /^Lerxu-(?:Setup-)?\d+\.\d+\.\d+.*\.(?:exe|dmg|zip|AppImage)$/i
    for (const name of readdirSync(tmp)) {
      if (installerRE.test(name)) {
        tryRemove(join(tmp, name))
      }
    }
  } catch (_) {}

  if (process.platform === 'win32') {
    try {
      const localAppData = process.env.LOCALAPPDATA
      if (localAppData) {
        tryRemove(join(localAppData, 'lerxu-updater', 'installer.exe'))
      }
    } catch (_) {}
  }

  if (removed > 0) {
    logger.info(`[Lerxu] Cleaned ${removed} stale update installer(s), freed ${(freed / 1048576).toFixed(1)} MB`)
  }
}

export default class UpdateManager extends EventEmitter {
  constructor (options = {}) {
    super()
    this.options = options

    this.isChecking = false
    this.isDownloading = false
    this._downloadAborted = false
    this._cancelSource = null
    this._currentProgress = null
    this._proxyConfig = null
    // 系统代理（mode: system）解析结果缓存，由 _refreshSystemProxy() 更新
    this._systemProxy = null
    this._isInstalling = false
    this._beforeInstallCallback = null
    // 最近一次 check 失败的错误信息（downloadUpdate 重检时用于区分
    // "检查失败" 与 "已是最新版本"，避免误导性报错）
    this._lastCheckError = null

    // 存储更新信息
    this._updateInfo = null
    this._downloadUrl = null
    this._downloadSha512 = null
    this._downloadSize = 0
    this._downloadedFile = null
    this._downloadedFileType = null // 'dmg', 'zip', 'exe', 'appimage'

    this.autoCheckData = {
      checkEnable: this.options.autoCheck,
      userCheck: false
    }
    this._autoCheckTimer = null

    logger.info('[Lerxu] UpdateManager initialized')
    this.init()
  }

  /**
   * 设置代理配置
   */
  setupProxy (proxyConfig) {
    this._proxyConfig = proxyConfig
  }

  /**
   * 获取 axios 配置（包含代理设置）
   */
  _getAxiosConfig (extraConfig = {}) {
    const config = {
      timeout: 15000,
      maxRedirects: 5,
      ...extraConfig
    }

    try {
      // 优先使用传入的代理配置，否则从全局配置获取
      let proxy = this._proxyConfig
      if (!proxy) {
        const cfg = global.application?.configManager
        if (cfg) {
          proxy = cfg.getUserConfig('proxy')
        }
      }

      if (proxy) {
        const { mode, server, port, username, password } = proxy
        if (mode === 'custom' && server) {
          // 完整解析 [http://][USER:PASSWORD@]HOST[:PORT] 格式的代理地址。
          // 之前只剥掉协议头，未处理 host:port，用户按提示填 127.0.0.1:7890
          // 时 host 会变成 "127.0.0.1:7890" 且端口恒为 80，导致所有请求失败。
          let raw = `${server}`.trim()
          let proxyProtocol = 'http'
          const protocolMatch = raw.match(/^(https?):\/\//i)
          if (protocolMatch) {
            proxyProtocol = protocolMatch[1].toLowerCase()
            raw = raw.slice(protocolMatch[0].length)
          }
          let proxyUsername = username
          let proxyPassword = password || ''
          const authMatch = raw.match(/^([^:@/]+):([^@/]*)@/)
          if (authMatch) {
            try {
              proxyUsername = proxyUsername || decodeURIComponent(authMatch[1])
              proxyPassword = proxyPassword || decodeURIComponent(authMatch[2] || '')
            } catch (_) {
              proxyUsername = proxyUsername || authMatch[1]
              proxyPassword = proxyPassword || authMatch[2] || ''
            }
            raw = raw.slice(authMatch[0].length)
          }
          let proxyHost = raw
          let proxyPort = port || (proxyProtocol === 'https' ? 443 : 80)
          const hostPortMatch = raw.match(/^([^:/]+):(\d+)$/)
          if (hostPortMatch) {
            proxyHost = hostPortMatch[1]
            proxyPort = parseInt(hostPortMatch[2], 10)
          } else if (raw.includes(':')) {
            // 无法识别的多余端口/异常片段，取第一个冒号前的主机部分
            proxyHost = raw.split(':')[0]
          }
          config.proxy = {
            protocol: proxyProtocol,
            host: proxyHost,
            port: proxyPort
          }
          if (proxyUsername) {
            config.proxy.auth = {
              username: proxyUsername,
              password: proxyPassword
            }
          }
          logger.info(`[Lerxu] Using custom proxy: ${proxyProtocol}://${proxyHost}:${proxyPort}`)
        } else if (mode === 'system') {
          // 系统代理：axios 不会自动读取 macOS/Windows 系统偏好设置里的
          // 代理，必须用 Electron session.resolveProxy() 解析后显式设置。
          // 开启系统代理时应优先走系统代理，而不是直连。
          if (this._systemProxy) {
            if (this._systemProxy.protocol.startsWith('socks')) {
              // axios 1.x 不支持 socks protocol，需 socks-proxy-agent 自定义 agent
              try {
                const SocksProxyAgent = require('socks-proxy-agent').SocksProxyAgent
                const agent = new SocksProxyAgent(`socks${this._systemProxy.protocol === 'socks4' ? '4' : '5'}://${this._systemProxy.host}:${this._systemProxy.port}`)
                config.httpAgent = agent
                config.httpsAgent = agent
                logger.info(`[Lerxu] Using system SOCKS proxy: ${this._systemProxy.protocol}://${this._systemProxy.host}:${this._systemProxy.port}`)
              } catch (e) {
                logger.warn(`[Lerxu] socks-proxy-agent unavailable, system SOCKS proxy skipped: ${e.message}`)
              }
            } else {
              config.proxy = {
                protocol: this._systemProxy.protocol,
                host: this._systemProxy.host,
                port: this._systemProxy.port
              }
              logger.info(`[Lerxu] Using system proxy: ${this._systemProxy.protocol}://${this._systemProxy.host}:${this._systemProxy.port}`)
            }
          } else {
            logger.warn('[Lerxu] System proxy not resolved, requests will go direct')
          }
        } else if (mode === 'none') {
          // 显式禁用代理：axios 1.x 默认会读取 HTTP_PROXY/HTTPS_PROXY
          // 环境变量（代理软件常设置），用户选择"不使用代理"时应强制直连
          config.proxy = false
        }
      }
    } catch (_) {}

    return config
  }

  /**
   * 解析系统代理（mode: system）并缓存，供 _getAxiosConfig 使用。
   * 用 Electron session.resolveProxy()（跨平台读取系统代理配置），
   * 仅当配置的代理模式为 system 时生效。
   */
  async _refreshSystemProxy () {
    try {
      let proxy = this._proxyConfig
      if (!proxy) {
        const cfg = global.application?.configManager
        if (cfg) {
          proxy = cfg.getUserConfig('proxy')
        }
      }
      this._systemProxy = null
      if (!proxy || proxy.mode !== 'system') return
      const ses = session.defaultSession
      if (!ses || typeof ses.resolveProxy !== 'function') return
      const result = await ses.resolveProxy('https://github.com/')
      this._systemProxy = parseProxyString(result)
      if (this._systemProxy) {
        logger.info(`[Lerxu] System proxy resolved: ${result}`)
      } else {
        logger.info(`[Lerxu] System proxy resolved as DIRECT/unsupported: ${result}`)
      }
    } catch (err) {
      logger.warn(`[Lerxu] Failed to resolve system proxy: ${err.message}`)
      this._systemProxy = null
    }
  }

  /**
   * 获取强制直连（不读取任何代理配置/环境变量代理）的 axios 配置。
   */
  _getDirectAxiosConfig (extraConfig = {}) {
    const config = this._getAxiosConfig(extraConfig)
    config.proxy = false
    delete config.httpAgent
    delete config.httpsAgent
    return config
  }

  setAutoCheckEnabled (enabled) {
    const next = !!enabled
    const prev = !!this.autoCheckData.checkEnable
    this.autoCheckData.checkEnable = next

    if (next) {
      this.startAutoCheckTimer()
      if (!prev && !this.isChecking) {
        this.autoCheckData.userCheck = false
        this.check()
      }
    } else {
      this.stopAutoCheckTimer()
    }
  }

  startAutoCheckTimer () {
    this.stopAutoCheckTimer()
    if (!this.autoCheckData.checkEnable) return
    const intervalMs = 60 * 60 * 1000
    this._autoCheckTimer = setInterval(() => {
      if (!this.autoCheckData.checkEnable) return
      if (this.isChecking) return
      const cfg = global.application?.configManager
      if (cfg && cfg.getUserConfig('update-available')) {
        // 持久化的"有新版本"可能已过期（例如用户已手动升级到该版本），
        // 若保存的新版本号不再大于当前版本则清除残留状态并继续检查；
        // 否则跳过本次自动检查（已有待下载的新版本，无需反复检查）。
        const savedVersion = cfg.getUserConfig('new-version')
        if (!savedVersion || !isNewerVersion(savedVersion, CURRENT_VERSION)) {
          logger.info(`[Lerxu] Clearing stale update-available state (${savedVersion || 'none'}), resuming auto check`)
          cfg.setUserConfig({ 'update-available': false, 'new-version': '', 'release-notes': '' })
        } else {
          return
        }
      }
      this.autoCheckData.userCheck = false
      this.check()
    }, intervalMs)
    if (this._autoCheckTimer?.unref) this._autoCheckTimer.unref()
  }

  stopAutoCheckTimer () {
    if (this._autoCheckTimer) {
      clearInterval(this._autoCheckTimer)
      this._autoCheckTimer = null
    }
  }

  init () {
    // 历史更新残留（tmpdir 里的安装包、lerxu-updater\installer.exe）延迟清理，
    // 不占首屏时间；此时本会话还没有下载任何更新，临时目录里的安装包都是旧的
    setTimeout(() => {
      try { cleanupUpdateLeftovers() } catch (_) {}
    }, 3000)

    if (this.autoCheckData.checkEnable && !this.isChecking) {
      this.autoCheckData.userCheck = false
      this.check()
    }
    if (this.autoCheckData.checkEnable) {
      this.startAutoCheckTimer()
    }
  }

  // ===== 检测更新 =====

  async check () {
    if (this.isChecking) return
    // 每次检查前刷新系统代理（用户可能随时切换代理模式/代理软件）
    await this._refreshSystemProxy()
    this.isChecking = true
    this._lastCheckError = null
    this._notifyWindows('checking-for-update')
    this.emit('checking')

    try {
      const axiosConfig = this._getAxiosConfig()

      // 读取更新渠道：stable（正式版）/ beta（最新预发布）/ all（全部取最新）。
      // 兼容历史默认值 'latest'（视为 stable）。读取失败时退回 stable。
      let channel = 'stable'
      try {
        const cfg = global.application?.configManager
        if (cfg && typeof cfg.getUserConfig === 'function') {
          const raw = cfg.getUserConfig('update-channel')
          if (raw === 'beta' || raw === 'all') {
            channel = raw
          }
        }
      } catch (e) {
        logger.warn(`[Lerxu] Failed to read update-channel, fallback to stable: ${e.message}`)
      }

      let urls
      let channelPrerelease = false
      let releaseListAvailable = true
      try {
        const releases = await fetchReleaseList(axiosConfig)
        releaseListAvailable = Array.isArray(releases) && releases.length > 0
        if (channel === 'beta' || channel === 'all') {
          // beta/all 渠道：先从 Releases API 挑目标 release（GitHub 的
          // prerelease 标志即官方 Beta 标识），再下载对应 tag 的 latest.yml。
          const pick = pickReleaseByChannel(releases, channel)
          if (pick && pick.tagName) {
            urls = buildTaggedYmlUrls(pick.tagName)
            channelPrerelease = !!pick.prerelease
            logger.info(`[Lerxu] Update channel "${channel}" targeting ${pick.tagName} (prerelease=${pick.prerelease})`)
          }
        } else if (channel === 'stable') {
          // stable 渠道：显式挑选最新正式版（非 pre-release、非草稿），
          // 与 releases/latest 语义一致；即使 releases/latest 或镜像
          // 返回了 pre-release 的 yml 也不会被选中。仅信任 API 返回的
          // 完整列表（Atom 只有最近 10 条，可能漏掉更新的正式版）。
          const stableReleases = (releases || []).filter(r => r.source !== 'atom' && !r.prerelease && !r.draft)
          const pick = pickReleaseByChannel(stableReleases, 'stable')
          if (pick && pick.tagName) {
            urls = buildTaggedYmlUrls(pick.tagName)
            logger.info(`[Lerxu] Update channel "stable" targeting ${pick.tagName}`)
          }
        }
      } catch (err) {
        releaseListAvailable = false
        logger.warn(`[Lerxu] Channel "${channel}" release lookup failed, falling back to default URLs: ${err.message}`)
      }
      if (!urls) {
        // beta/all 渠道拿不到发布列表时（API 限流/网络异常），回退到
        // releases/latest 只能拿到正式版 yml，会被下方渠道守卫拒绝并
        // 误报"已是最新版本"，导致 Beta 用户永远漏掉新 Beta——这里直接
        // 报错，把真实原因呈现给用户而不是假装没有新版本。
        if (!releaseListAvailable && (channel === 'beta' || channel === 'all')) {
          throw new Error('Unable to fetch the GitHub release list (API rate limited or network error), cannot check for updates on this channel')
        }
        urls = buildLatestYmlUrls()
      }

      const { data: ymlContent } = await fetchFromMirrors(urls, axiosConfig)
      const info = parseUpdateInfo(ymlContent)
      if (info.version && info.version.toLowerCase().includes('beta') && !channelPrerelease) {
        // 兜底：即使 tag 选择偏差，也记录真实类型供前端展示
        channelPrerelease = true
      }

      // stable 渠道硬性排除 pre-release：无论 yml 来自哪条 URL
      // （releases/latest 异常、镜像缓存错乱、tag 大小写偏差），
      // 只要版本号带 pre-release 标识就不提示更新，
      // 保证稳定版渠道永远只看到正式版。
      if (channel === 'stable' && isPrereleaseVersion(info.version)) {
        logger.info(`[Lerxu] Stable channel ignored pre-release yml version: ${info.version}`)
        this.isChecking = false
        this._notifyWindows('update-not-available')
        this.emit('update-not-available', info)
        this._saveCheckResult(false, '')
        return
      }

      // beta 渠道对称地只认 pre-release：即使 yml 来自兜底 URL
      // （如 releases/latest 返回正式版、release 漏勾 Pre-release 标志），
      // 只要版本号不带 pre-release 标识就不提示更新，
      // 保证 Beta 渠道永远只看到测试版；想升级正式版请切换 stable 渠道。
      if (channel === 'beta' && !isPrereleaseVersion(info.version)) {
        logger.info(`[Lerxu] Beta channel ignored stable yml version: ${info.version}`)
        this.isChecking = false
        this._notifyWindows('update-not-available')
        this.emit('update-not-available', info)
        this._saveCheckResult(false, '')
        return
      }

      // 版本比较：所有渠道统一用完整 semver（保留 pre-release 标签语义）。
      // stable 渠道同样适用 —— coerce 会把 3.0.2-Beta1 / 3.0.2-Beta2 /
      // 3.0.2 全部折叠成 3.0.2，导致 Beta 用户检测不到正式版升级；
      // 且 stable 渠道已在上方用 isPrereleaseVersion 排除了远端 pre-release，
      // 这里只会拿到正式版 yml，与当前 Beta 版本比较时
      // semver.gt('3.0.2', '3.0.2-beta1') 为 true，升级可被正确识别。
      const newer = isNewerVersion(info.version, CURRENT_VERSION)

      if (!newer) {
        this.isChecking = false
        this._notifyWindows('update-not-available')
        this.emit('update-not-available', info)
        this._saveCheckResult(false, '')
        return
      }

      // 找到适合当前平台和架构的文件，并设置下载信息
      if (!this._applyUpdateInfo(info)) {
        throw new Error(`No matching file found for ${process.platform}/${process.arch} in release v${info.version}`)
      }

      // 获取发行说明（latest.yml 中不包含，需从 GitHub API 获取）
      let releaseNotes = info.releaseNotes || ''
      if (!releaseNotes) {
        // 统一取「渲染好的 HTML」：旧实现调用 fetchReleaseNotes 拿到的是
        // Markdown 原文，前端按 HTML 渲染时会丢掉换行与结构——更新说明会
        // 挤成一行、`##`/`-` 原样显示。
        const detail = await fetchReleaseNotesDetail(`v${info.version}`, info.version, axiosConfig)
        releaseNotes = detail.notes
        logger.info(`[Lerxu] Release notes for update-available: source=${detail.source} length=${releaseNotes.length}`)
      }
      // 写回内存状态：get-update-status 需要向渲染端返回说明，
      // 否则"下载中/已下载"态的预览更新会显示"暂无版本说明"
      if (this._updateInfo) {
        this._updateInfo.releaseNotes = releaseNotes
      }
      this.isChecking = false
      // 第三参标识该更新是否为预发布版（Beta），供前端 UI 展示徽标
      this._notifyWindows('update-available', info.version, releaseNotes, channelPrerelease)
      info.prerelease = channelPrerelease
      this.emit('update-available', info)
      this._saveCheckResult(true, info.version, releaseNotes)
    } catch (err) {
      this.isChecking = false
      const errMsg = err?.message || `${err}`
      this._lastCheckError = errMsg
      logger.warn(`[Lerxu] Check failed: ${errMsg}`)
      this._notifyWindows('update-error', errMsg)
      this.emit('update-error', err)
    }
  }

  // ===== 下载更新 =====

  /**
   * 根据 update info 选择当前平台/架构的安装包并设置下载状态。
   * 供 check()（新检查到更新）与 _restoreUpdateInfoFromConfig()（重启后恢复）复用。
   * @returns {boolean} true 表示已就绪；false 表示没有匹配当前平台的文件
   */
  _applyUpdateInfo (info) {
    const platform = process.platform // darwin, win32, linux
    const arch = process.arch // x64, arm64

    logger.info(`[Lerxu] Platform: ${platform}/${arch}, available files: ${info.files.map(f => f.url).join(', ')}`)

    let asset = null
    if (platform === 'darwin') {
      // macOS: 优先选择 ZIP（支持静默替换），其次是 DMG
      const allMacFiles = info.files.filter(f => {
        const name = (f.url || '').toLowerCase()
        return name.endsWith('.dmg') || name.endsWith('-mac.zip') || name.endsWith('.zip') || name.includes('darwin') || name.includes('mac')
      })

      // 优先找 ZIP 文件（静默安装），按架构匹配
      const zipFiles = allMacFiles.filter(f => {
        const name = (f.url || '').toLowerCase()
        return name.endsWith('-mac.zip') || name.endsWith('.zip')
      })
      const dmgFiles = allMacFiles.filter(f => (f.url || '').toLowerCase().endsWith('.dmg'))

      // 按架构匹配函数
      const matchArch = (files, targetArch) => {
        return files.find(f => {
          const name = (f.url || '').toLowerCase()
          if (targetArch === 'arm64') return name.includes('arm64') || name.includes('aarch64')
          if (targetArch === 'x64') return name.includes('x64') || name.includes('amd64') || (!name.includes('arm64') && !name.includes('aarch64'))
          return false
        })
      }

      // 优先使用 ZIP（静默安装）
      asset = matchArch(zipFiles, arch)
      if (!asset && zipFiles.length > 0) {
        asset = zipFiles[0]
        logger.warn(`[Lerxu] No ${arch} ZIP found, falling back to first ZIP: ${asset.url}`)
      }

      // 如果没有 ZIP，再尝试 DMG
      if (!asset) {
        asset = matchArch(dmgFiles, arch)
        if (!asset && dmgFiles.length > 0) {
          asset = dmgFiles[0]
          logger.warn(`[Lerxu] No ${arch} DMG found, falling back to first DMG: ${asset.url}`)
        }
      }

      // 最后回退到任意 macOS 文件
      if (!asset && allMacFiles.length > 0) {
        asset = allMacFiles[0]
        logger.warn(`[Lerxu] No matching mac file found, falling back to: ${asset.url}`)
      }
    } else if (platform === 'win32') {
      asset = info.files.find(f => (f.url || '').toLowerCase().endsWith('.exe'))
    } else if (platform === 'linux') {
      asset = info.files.find(f => (f.url || '').toLowerCase().endsWith('.appimage'))
    }

    if (!asset) {
      logger.warn(`[Lerxu] No matching file found for ${platform}/${arch} in release v${info.version}. Files: ${info.files.map(f => f.url).join(', ')}`)
      return false
    }

    // YML 中的文件 URL 是相对路径，需要构建为完整的 GitHub 下载 URL
    const filename = asset.url
    const downloadBase = `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/releases/download/v${info.version}`
    const fullDownloadUrl = filename.startsWith('http') ? filename : `${downloadBase}/${filename}`

    // 检测文件类型
    const fn = filename.toLowerCase()
    let fileType = null
    if (fn.endsWith('.dmg')) fileType = 'dmg'
    else if (fn.endsWith('.exe')) fileType = 'exe'
    else if (fn.endsWith('.appimage')) fileType = 'appimage'
    else if (fn.endsWith('-mac.zip') || fn.endsWith('.zip')) fileType = 'zip'

    this._updateInfo = info
    this._downloadUrl = fullDownloadUrl
    this._downloadSha512 = asset.sha512 || info.sha512 || ''
    this._downloadSize = asset.size || 0
    this._downloadedFileType = fileType

    logger.info(`[Lerxu] Update available: ${info.version} (current: ${CURRENT_VERSION}), selected: ${filename}`)
    return true
  }

  /**
   * 构建下载 URL 候选列表（原始地址优先，GitHub 镜像仅作兜底）：
   * 1. GitHub 直连（或用户代理直连）原始发布地址
   * 2. 用户配置的 GitHub 镜像
   * 3. 内置镜像
   *
   * 实际请求时还会按「直连 → 代理 → 镜像」探测可达性，见 _buildDownloadCandidates。
   */
  _buildDownloadUrls () {
    const originalUrl = this._downloadUrl || ''
    const match = originalUrl.match(/github\.com\/(.+)/)
    const ghPath = match ? match[1] : ''
    if (!ghPath) {
      return [originalUrl].filter(Boolean)
    }

    const urls = [originalUrl]
    let useGithubMirror = true
    try {
      const cfg = global.application?.configManager
      if (cfg && typeof cfg.getUserConfig === 'function') {
        const rawUseMirror = cfg.getUserConfig('use-github-mirror', true)
        useGithubMirror = rawUseMirror !== false && rawUseMirror !== 'false'
        // 用户配置的镜像（Advanced 设置页 GitHub 镜像列表，host 格式如 ghproxy.net）
        if (useGithubMirror) {
          const userMirrors = cfg.getUserConfig('github-mirror-urls') || cfg.getUserConfig('githubMirrorUrls') || []
          if (Array.isArray(userMirrors)) {
            for (const host of userMirrors) {
              if (host && typeof host === 'string') {
                const cleanHost = host.trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '')
                if (cleanHost && !RETIRED_MIRROR_HOSTS.includes(cleanHost.toLowerCase())) {
                  urls.push(`https://${cleanHost}/https://github.com/${ghPath}`)
                }
              }
            }
          }
        }
      }
    } catch (_) {}
    // 内置镜像
    if (useGithubMirror) {
      for (const host of MIRROR_HOSTS) {
        urls.push(`https://${host}/https://github.com/${ghPath}`)
      }
    }
    // 去重
    return urls.filter((v, i) => urls.indexOf(v) === i)
  }

  /**
   * 以极短超时探测某个地址是否可达（只取首字节，不下载正文）。
   */
  async _probeUrlReachable (url, axiosConfig = {}, timeout = 2500) {
    try {
      const response = await axios.get(url, {
        ...axiosConfig,
        timeout,
        maxRedirects: 5,
        responseType: 'stream',
        validateStatus: (status) => status >= 200 && status < 400,
        headers: {
          ...(axiosConfig.headers || {}),
          Range: 'bytes=0-0',
          'Accept-Encoding': 'identity'
        }
      })
      try {
        if (response.data && typeof response.data.destroy === 'function') {
          response.data.destroy()
        }
      } catch (_) {}
      return true
    } catch (_) {
      return false
    }
  }

  /**
   * 构造更新包下载候选：直连优先，代理其次，镜像最后。
   * 每一项带独立的 axios 配置（直连项强制不走代理/环境变量代理）。
   */
  async _buildDownloadCandidates (baseAxiosConfig) {
    const urls = this._buildDownloadUrls()
    if (urls.length === 0) return []
    const originalUrl = urls[0]
    const mirrorUrls = urls.slice(1)
    let isGithubUrl = false
    try {
      isGithubUrl = new URL(originalUrl).hostname.toLowerCase() === 'github.com'
    } catch (_) {}
    if (!isGithubUrl) {
      return urls.map(url => ({ url, config: baseAxiosConfig, route: 'original' }))
    }

    const directConfig = this._getDirectAxiosConfig({
      timeout: baseAxiosConfig.timeout,
      responseType: baseAxiosConfig.responseType,
      maxRedirects: baseAxiosConfig.maxRedirects
    })
    const hasProxy = !!(baseAxiosConfig.proxy || baseAxiosConfig.httpAgent || baseAxiosConfig.httpsAgent)

    // 直连与代理并发探测，但结果优先级永远直连 > 代理
    const directProbe = this._probeUrlReachable(originalUrl, directConfig, 2500)
    const proxyProbe = hasProxy
      ? this._probeUrlReachable(originalUrl, baseAxiosConfig, 3000)
      : Promise.resolve(false)
    const directOk = await directProbe
    // 代理探测与直连探测并发启动；即使直连成功也取回代理探测结果，
    // 以便直连下载中断时按「直连 → 代理 → 镜像」顺序回退到代理，而不是直接跳镜像。
    const proxyOk = hasProxy ? await proxyProbe : false

    const candidates = []
    if (directOk) {
      logger.info(`[Lerxu] GitHub route probe: direct reachable, using original URL ${originalUrl}`)
      candidates.push({ url: originalUrl, config: directConfig, route: 'direct' })
      if (proxyOk) {
        candidates.push({ url: originalUrl, config: baseAxiosConfig, route: 'proxy-fallback' })
      }
    } else if (proxyOk) {
      logger.info(`[Lerxu] GitHub route probe: direct unreachable, proxy reachable, using ${originalUrl}`)
      candidates.push({ url: originalUrl, config: baseAxiosConfig, route: 'proxy' })
    } else {
      logger.info('[Lerxu] GitHub route probe: direct and proxy unreachable, falling back to mirrors')
    }

    for (const mirrorUrl of mirrorUrls) {
      candidates.push({ url: mirrorUrl, config: directConfig, route: 'mirror-direct' })
      if (hasProxy) {
        candidates.push({ url: mirrorUrl, config: baseAxiosConfig, route: 'mirror-proxy' })
      }
    }

    // 探测可能受瞬时抖动/HEAD 限制误判：最后仍保留原始地址兜底
    if (!directOk && !proxyOk) {
      candidates.push({
        url: originalUrl,
        config: hasProxy ? baseAxiosConfig : directConfig,
        route: hasProxy ? 'proxy-fallback' : 'direct-fallback'
      })
      if (hasProxy) {
        candidates.push({ url: originalUrl, config: directConfig, route: 'direct-fallback' })
      }
    }

    return candidates
  }

  async downloadUpdate () {
    if (this.isDownloading) return
    // 下载前刷新系统代理，保证走最新的系统代理配置
    await this._refreshSystemProxy()

    if (!this._downloadUrl || !this._updateInfo) {
      // 应用重启后内存中的 update info 会丢失，但前端"下载新版本"按钮
      // 是从持久化配置恢复的。先尝试从配置直接恢复，避免重新联网检查；
      // 恢复失败再重新检查。
      if (!this._restoreUpdateInfoFromConfig()) {
        logger.info('[Lerxu] No persisted update info, re-checking for updates before download...')
        this.autoCheckData.userCheck = true
        try {
          await this.check()
        } catch (err) {
          this._notifyWindows('update-error', 'Failed to check for updates: ' + err.message)
          return
        }
        if (!this._downloadUrl || !this._updateInfo) {
          // check() 失败时已在内部发过 update-error（含真实原因），这里补发
          // 一条驱动 downloadUpdate 的前端监听器收尾（清理"下载中"状态）。
          // 若 check 成功但无新版本（_lastCheckError 为空），提示已是最新，
          // 并同步发 update-not-available 让前端清除过期的"下载新版本"按钮。
          if (!this._lastCheckError) {
            this._notifyWindows('update-not-available')
            this.emit('update-not-available')
          }
          const msg = this._lastCheckError || 'You are already on the latest version'
          this._notifyWindows('update-error', msg)
          return
        }
      }
    }

    this.isDownloading = true
    this._downloadAborted = false
    this._currentProgress = { percent: 0, total: this._downloadSize || 0, transferred: 0 }
    this.emit('download-start')
    this._notifyWindows('download-start')

    const downloadAxiosConfig = this._getAxiosConfig({
      // 60 秒无数据超时（axios 的 timeout 是 socket 空闲超时，
      // 大文件持续有数据不会触发；无速度时能尽快切换下一个源，
      // 避免原 5 分钟超时导致用户长时间"无速度"）
      timeout: 60000,
      responseType: 'stream'
    })
    const candidates = await this._buildDownloadCandidates(downloadAxiosConfig)

    for (const candidate of candidates) {
      const url = candidate.url
      const requestConfig = candidate.config
      if (this._downloadAborted) {
        this.isDownloading = false
        this.emit('update-cancelled')
        this._notifyWindows('update-cancelled')
        return
      }

      try {
        logger.info(`[Lerxu] Downloading (${candidate.route}): ${url}`)
        const tmpFile = resolve(tmpdir(), basename(url))

        // 清理旧文件
        if (existsSync(tmpFile)) {
          try { unlinkSync(tmpFile) } catch (_) {}
        }

        // 取消上一个请求的 CancelToken（若有残留）。
        // 注意：axios 1.x 的 `new CancelToken(executor)` 传给 executor 的
        // 参数是 cancel 函数本身（无 .cancel 属性），之前直接存 executor
        // 参数导致后续 `_cancelSource.cancel()` 抛
        // "cancel is not a function" —— 所有镜像 URL 被这个 bug 误杀。
        // 改用 CancelToken.source() 获取标准 { token, cancel } 结构。
        if (this._cancelSource) {
          try {
            this._cancelSource.cancel('Download canceled')
          } catch (_) {}
          this._cancelSource = null
        }
        const cancelSource = axios.CancelToken.source()
        this._cancelSource = cancelSource

        const { data: stream, headers } = await axios.get(url, {
          ...requestConfig,
          cancelToken: cancelSource.token,
          // 不使用压缩传输，确保 content-length 是实际文件大小
          headers: {
            ...(requestConfig.headers || {}),
            'Accept-Encoding': 'identity'
          }
        })

        // 优先使用 YML 中声明的大小，其次使用响应头中的大小
        const declaredSize = this._downloadSize || 0
        const headerSize = parseInt(headers['content-length'] || '0', 10)
        const totalSize = declaredSize > 0 ? declaredSize : headerSize
        let downloadedSize = 0
        let lastPercent = -1

        const writer = createWriteStream(tmpFile)
        stream.on('data', chunk => {
          downloadedSize += chunk.length
          if (!this._downloadAborted) {
            // 计算进度，不超过 99%（完成时再设为 100%）
            let percent = totalSize > 0 ? Math.floor((downloadedSize / totalSize) * 100) : 0
            if (percent > 99) percent = 99
            if (percent > lastPercent) {
              lastPercent = percent
              this._currentProgress = {
                percent,
                bytesPerSecond: 0,
                total: totalSize,
                transferred: downloadedSize
              }
              this.emit('download-progress', this._currentProgress)
              this._notifyWindows('download-progress', this._currentProgress)
            }
          }
        })

        await pipe(stream, writer)
        this._cancelSource = null

        if (this._downloadAborted) {
          try { unlinkSync(tmpFile) } catch (_) {}
          this.isDownloading = false
          this._currentProgress = null
          this.emit('update-cancelled')
          this._notifyWindows('update-cancelled')
          return
        }

        // 获取实际下载文件大小，发送 100% 进度
        let actualFileSize = downloadedSize
        try {
          const stats = statSync(tmpFile)
          actualFileSize = stats.size
        } catch (_) {}

        this._currentProgress = {
          percent: 100,
          bytesPerSecond: 0,
          total: totalSize || actualFileSize,
          transferred: actualFileSize
        }
        this.emit('download-progress', this._currentProgress)
        this._notifyWindows('download-progress', this._currentProgress)

        // 验证 SHA512
        if (this._downloadSha512) {
          logger.info('[Lerxu] Verifying SHA512...')
          const valid = await verifySha512(tmpFile, this._downloadSha512)
          if (!valid) {
            logger.warn(`[Lerxu] SHA512 mismatch for: ${url}`)
            try { unlinkSync(tmpFile) } catch (_) {}
            continue // 尝试下一个镜像
          }
          logger.info('[Lerxu] SHA512 verified')
        }

        // 下载成功，自动触发安装（用户已点击下载即表示确认）
        this.isDownloading = false
        this._currentProgress = null
        this._downloadedFile = tmpFile
        const data = {
          version: this._updateInfo.version,
          downloadedFile: tmpFile,
          fileType: this._downloadedFileType,
          // 同样取渲染好的 HTML（见上文 update-available 处的说明）
          releaseNotes: await fetchReleaseNotesDetail(`v${this._updateInfo.version}`, this._updateInfo.version, this._getAxiosConfig())
            .then(result => result.notes)
            .catch(() => '')
        }
        this.emit('update-downloaded', data)
        this._notifyWindows('update-downloaded', data)
        logger.info(`[Lerxu] Download complete: ${tmpFile}, type: ${this._downloadedFileType}, auto-installing...`)

        // 延迟一小段时间让UI更新后，自动执行安装
        setTimeout(() => {
          if (!this._isInstalling) {
            Promise.resolve(this.quitAndInstall()).catch((err) => {
              logger.error('[Lerxu] auto quitAndInstall failed:', err && err.message ? err.message : err)
            })
          }
        }, 500)
        return
      } catch (err) {
        if (axios.isCancel(err) || this._downloadAborted) {
          this.isDownloading = false
          this._currentProgress = null
          this.emit('update-cancelled')
          this._notifyWindows('update-cancelled')
          return
        }
        logger.warn(`[Lerxu] Download failed from ${url}: ${err.message}`)
      }
    }

    // 所有下载尝试都失败
    this.isDownloading = false
    this._currentProgress = null
    const errMsg = 'All download sources failed, please check your network connection'
    logger.warn(`[Lerxu] ${errMsg}`)
    this._notifyWindows('update-error', errMsg)
    this.emit('update-error', new Error(errMsg))
  }

  /**
   * 取消下载
   */
  cancelDownload () {
    this._downloadAborted = true
    if (this._cancelSource) {
      try {
        this._cancelSource.cancel('User canceled')
      } catch (_) {}
      this._cancelSource = null
    }
  }

  /**
   * 设置安装前回调（用于停止引擎等清理工作）
   */
  setBeforeInstallCallback (callback) {
    this._beforeInstallCallback = callback
  }

  /**
   * 退出并安装更新
   */
  async quitAndInstall () {
    if (!this._downloadedFile) {
      logger.warn('[Lerxu] No downloaded file to install')
      this._notifyWindows('update-error', 'No update file downloaded')
      return
    }

    const fileType = this._downloadedFileType
    const downloadedFile = this._downloadedFile

    logger.info(`[Lerxu] Starting install: ${downloadedFile} (${fileType})`)
    this._isInstalling = true

    try {
      this._notifyWindows('installing-update')
      this.emit('installing-update')

      // 执行安装前回调（停止引擎等）
      if (typeof this._beforeInstallCallback === 'function') {
        try {
          logger.info('[Lerxu] Running before-install callback...')
          await this._beforeInstallCallback()
          logger.info('[Lerxu] Before-install callback completed')
        } catch (err) {
          logger.warn('[Lerxu] Before-install callback error:', err.message)
        }
      }

      if (process.platform === 'darwin') {
        // macOS: 优先使用ZIP静默安装，DMG作为备选
        if (fileType === 'zip') {
          await this._installMacZip(downloadedFile)
        } else if (fileType === 'dmg') {
          await this._installDmg(downloadedFile)
        } else {
          await this._openFile(downloadedFile)
        }
      } else if (process.platform === 'win32') {
        await this._installExe(downloadedFile)
      } else {
        await this._installLinux(downloadedFile)
      }
    } catch (err) {
      this._isInstalling = false
      logger.error(`[Lerxu] Install failed: ${err.message}`)
      this._notifyWindows('update-error', `Install failed: ${err.message}`)
      this.emit('update-error', err)
    }
  }

  /**
   * macOS: 安装 DMG 文件
   */
  async _installDmg (dmgPath) {
    logger.info('[Lerxu] Installing DMG...')

    // 挂载 DMG
    const { stdout: attachOutput } = await execFileAsync('hdiutil', ['attach', '-nobrowse', '-noautoopen', dmgPath])
    logger.info(`[Lerxu] hdiutil attach output: ${attachOutput}`)

    // 解析挂载点（通常是 /Volumes/xxx）
    const mountMatch = attachOutput.match(/\/Volumes\/[^\n]+/)
    if (!mountMatch) {
      throw new Error('Could not find mounted volume')
    }
    const mountPoint = mountMatch[0].trim()
    logger.info(`[Lerxu] Mount point: ${mountPoint}`)

    try {
      // 在挂载点中查找 .app 文件
      const files = readdirSync(mountPoint)
      const appFile = files.find(f => f.endsWith('.app'))
      if (!appFile) {
        throw new Error('No .app file found in DMG')
      }

      const sourceApp = join(mountPoint, appFile)
      const targetApp = join('/Applications', appFile)

      logger.info(`[Lerxu] Copying ${sourceApp} to ${targetApp}`)

      // 如果目标已存在，先删除（需要权限，会提示用户输入密码）
      try {
        // 使用 ditto 复制（保留权限和符号链接）
        await execFileAsync('ditto', [sourceApp, targetApp])
        logger.info('[Lerxu] App copied successfully')
      } catch (copyErr) {
        // 如果复制失败（可能是权限问题），使用 osascript 提示认证
        logger.warn(`[Lerxu] Copy failed, trying with privileges: ${copyErr.message}`)
        await copyAppWithAdminPrivileges(sourceApp, targetApp)
        logger.info('[Lerxu] App copied with admin privileges')
      }

      // 卸载 DMG
      try {
        await execFileAsync('hdiutil', ['detach', mountPoint, '-quiet'])
      } catch (_) {}

      // 打开新版本
      logger.info('[Lerxu] Relaunching new version...')
      this._relaunchApp(targetApp)
    } catch (err) {
      // 确保卸载 DMG
      try {
        await execFileAsync('hdiutil', ['detach', mountPoint, '-quiet', '-force'])
      } catch (_) {}
      throw err
    }
  }

  /**
   * macOS: 安装 ZIP 更新包（优先方案，静默安装）
   */
  async _installMacZip (zipPath) {
    logger.info('[Lerxu] Installing ZIP update (silent replace)...')
    const appPath = app.getAppPath()
    const appBundlePath = dirname(dirname(dirname(appPath))) // 从 app.asar 向上找 .app 包
    logger.info(`[Lerxu] Current app bundle: ${appBundlePath}`)

    const tmpExtractDir = join(tmpdir(), `lerxu-update-${Date.now()}`)
    mkdirSync(tmpExtractDir, { recursive: true })

    try {
      // 解压 ZIP
      await execFileAsync('unzip', ['-o', '-q', zipPath, '-d', tmpExtractDir])

      // 查找解压后的 .app 文件
      const findApp = (dir) => {
        const entries = readdirSync(dir, { withFileTypes: true })
        for (const entry of entries) {
          const fullPath = join(dir, entry.name)
          if (entry.isDirectory() && entry.name.endsWith('.app')) {
            return fullPath
          }
          if (entry.isDirectory() && !entry.name.startsWith('.')) {
            const found = findApp(fullPath)
            if (found) return found
          }
        }
        return null
      }

      const newAppPath = findApp(tmpExtractDir)
      if (!newAppPath) {
        throw new Error('No .app found in ZIP')
      }

      logger.info(`[Lerxu] New app: ${newAppPath}`)

      // 尝试静默替换（ditto保留权限和符号链接）
      try {
        await execFileAsync('ditto', [newAppPath, appBundlePath])
        logger.info('[Lerxu] App replaced successfully with ditto')
      } catch (copyErr) {
        logger.warn(`[Lerxu] Silent copy failed, trying with privileges: ${copyErr.message}`)
        // 如果权限不足，提示用户输入密码进行认证
        await copyAppWithAdminPrivileges(newAppPath, appBundlePath)
        logger.info('[Lerxu] App replaced with admin privileges')
      }

      this._relaunchApp(appBundlePath)
    } finally {
      // 清理临时目录
      try {
        rmSync(tmpExtractDir, { recursive: true, force: true })
      } catch (_) {}
    }
  }

  /**
   * Windows: 安装 EXE 文件
   */
  async _installExe (exePath) {
    logger.info('[Lerxu] Installing EXE...')
    const { spawn } = require('node:child_process')
    spawn(exePath, ['/S', '--force-run'], {
      detached: true,
      stdio: 'ignore'
    }).unref()

    setTimeout(() => {
      app.exit(0)
    }, 500)
  }

  /**
   * Linux: 安装 AppImage
   */
  async _installLinux (filePath) {
    logger.info('[Lerxu] Installing Linux update...')
    const currentAppImage = process.env.APPIMAGE ? `${process.env.APPIMAGE}` : ''
    const fs = require('node:fs')
    const path = require('node:path')

    const ensureExecutable = (p) => {
      try { fs.chmodSync(p, 0o755) } catch (_) {}
    }

    const spawnDetached = (p) => {
      ensureExecutable(p)
      // 旧进程必须先退出再启动新版本，否则 16900 端口被旧进程占用，
      // 新实例的浏览器扩展通道绑定失败。用 bash 延迟 2 秒后 exec。
      const { spawn } = require('node:child_process')
      const child = spawn('/bin/bash', ['-c', 'sleep 2; exec "$1"', 'lerxu-relaunch', p], {
        detached: true,
        stdio: 'ignore',
        env: process.env
      })
      child.unref()
      setTimeout(() => app.exit(0), 500)
    }

    // 尝试替换当前 AppImage
    if (currentAppImage && fs.existsSync(currentAppImage) && fs.existsSync(filePath)) {
      try {
        fs.accessSync(path.dirname(currentAppImage), fs.constants.W_OK)
        fs.accessSync(currentAppImage, fs.constants.W_OK)
        fs.copyFileSync(filePath, currentAppImage)
        ensureExecutable(currentAppImage)
        logger.info('[Lerxu] AppImage replaced, relaunching...')
        spawnDetached(currentAppImage)
        return
      } catch (err) {
        logger.warn('[Lerxu] Cannot replace AppImage in-place:', err.message)
      }
    }

    // 回退：打开文件让用户手动处理
    await this._openFile(filePath)
  }

  /**
   * 通用：用系统默认程序打开文件
   */
  async _openFile (filePath) {
    const { shell } = require('electron')
    await shell.openPath(filePath)
    setTimeout(() => app.exit(0), 1000)
  }

  /**
   * 重新启动应用
   */
  _relaunchApp (appPath) {
    logger.info(`[Lerxu] Relaunching app: ${appPath}`)

    // 时序要求：旧进程必须先完全退出，新实例才能启动。否则：
    //  1) macOS 上 open 对"运行中"的 bundle 只是激活旧实例，不会
    //     拉起新进程，随后旧实例退出，应用直接消失；
    //  2) 新旧实例并存时 16900 端口被旧进程占用，新实例的浏览器扩展
    //     通道（HTTP/WS 服务）绑定失败。
    // 因此先退出本进程（延迟 500ms 确保 relaunch 脚本已托管），
    // 脚本等待 3 秒后再打开新版本，保证端口已释放。
    // 路径通过 argv 传给固定脚本的 "$1"，不拼接 shell 字符串。
    try {
      const { spawn } = require('node:child_process')
      const child = spawn('/bin/bash', ['-c', 'sleep 3; exec open "$1"', 'lerxu-relaunch', appPath], {
        detached: true,
        stdio: 'ignore'
      })
      child.on('error', (err) => {
        logger.warn(`[Lerxu] Relaunch spawn failed: ${err.message}`)
      })
      child.unref()
    } catch (err) {
      logger.warn(`[Lerxu] Relaunch error: ${err.message}`)
    }

    // 尽快退出，让端口与单实例锁在新版本启动前释放
    setTimeout(() => {
      logger.info('[Lerxu] Exiting for update...')
      app.exit(0)
    }, 500)
  }

  // ===== 内部方法 =====

  _saveCheckResult (available, version, releaseNotes) {
    if (global.application?.configManager) {
      // 合并为一次对象写入，避免逐 key set 导致整个 user.json 被重写 4 次
      const payload = {
        'update-available': available,
        'new-version': version || '',
        'last-check-update-time': Date.now(),
        'release-notes': available && releaseNotes ? releaseNotes : ''
      }
      if (available && this._updateInfo) {
        // 持久化完整更新信息，供应用重启后直接恢复下载（无需重新联网检查）
        payload['update-info'] = {
          version: this._updateInfo.version,
          path: this._updateInfo.path || '',
          sha512: this._updateInfo.sha512 || '',
          releaseDate: this._updateInfo.releaseDate || '',
          releaseNotes: releaseNotes || '',
          files: (this._updateInfo.files || []).map(f => ({
            url: f.url || '',
            sha512: f.sha512 || '',
            size: f.size || 0
          }))
        }
      } else {
        // undefined 触发 setUserConfig 删除该 key，避免残留过期更新信息
        payload['update-info'] = undefined
      }
      global.application.configManager.setUserConfig(payload)
    }
  }

  /**
   * 从持久化配置恢复上次检查到的更新信息（应用重启后内存状态丢失时用）。
   * @returns {boolean} 是否恢复成功
   */
  _restoreUpdateInfoFromConfig () {
    try {
      const cfg = global.application?.configManager
      if (!cfg || typeof cfg.getUserConfig !== 'function') return false
      const saved = cfg.getUserConfig('update-info')
      if (!saved || !saved.version || !Array.isArray(saved.files) || saved.files.length === 0) {
        return false
      }
      const info = {
        version: saved.version,
        path: saved.path || '',
        sha512: saved.sha512 || '',
        releaseDate: saved.releaseDate || '',
        releaseNotes: saved.releaseNotes || '',
        files: saved.files.map(f => ({
          url: f.url || '',
          sha512: f.sha512 || '',
          size: f.size || 0
        }))
      }
      logger.info(`[Lerxu] Restored update info from config: v${info.version}`)
      return this._applyUpdateInfo(info)
    } catch (err) {
      logger.warn(`[Lerxu] Failed to restore update info from config: ${err.message}`)
      return false
    }
  }

  getStatus () {
    return {
      isChecking: this.isChecking,
      isDownloading: this.isDownloading,
      updateAvailable: !!this._updateInfo && !this.isDownloading && !this._downloadedFile,
      updateDownloaded: !!this._downloadedFile,
      newVersion: this._updateInfo?.version || '',
      releaseNotes: this._updateInfo?.releaseNotes || '',
      downloadProgress: this._currentProgress?.percent || 0,
      downloadTotal: this._currentProgress?.total || this._downloadSize || 0,
      downloadTransferred: this._currentProgress?.transferred || 0
    }
  }

  /**
   * 预览更新：获取远端「最新版本」的发行说明，与是否存在可用更新解耦。
   *
   * 旧行为：发行说明只在检测到可用更新时才抓取，且判定「已是最新」时会
   * 把它清空（_saveCheckResult(false, '')）。于是用户在偏好设置点「预览更新」
   * 永远只看到「该版本暂无更新说明」——即使 GitHub 上一直有最新版本的说明可读。
   * 预览的语义应当是「看看最新版带来了什么」，因此这里按当前渠道独立选版并
   * 抓取说明，并做会话级缓存（同一会话内重复点击不再请求网络）。
   *
   * @returns {Promise<{version: string, tagName: string, notes: string,
   *   source: string, channel: string, prerelease: boolean, cached: boolean}>}
   */
  async getReleaseNotesForPreview () {
    if (this._previewNotesCache && this._previewNotesCache.notes) {
      return { ...this._previewNotesCache, cached: true }
    }

    const axiosConfig = this._getAxiosConfig()

    let channel = 'stable'
    try {
      const cfg = global.application?.configManager
      if (cfg && typeof cfg.getUserConfig === 'function') {
        const raw = cfg.getUserConfig('update-channel')
        if (raw === 'beta' || raw === 'all') channel = raw
      }
    } catch (e) {
      logger.warn(`[Lerxu] Preview: failed to read update-channel: ${e.message}`)
    }

    let tagName = ''
    let version = ''
    let prerelease = false
    try {
      const releases = await fetchReleaseList(axiosConfig)
      // stable 渠道显式只认正式版（与 check() 的选版规则保持一致）
      const pool = channel === 'stable'
        ? (releases || []).filter(r => r.source !== 'atom' && !r.prerelease && !r.draft)
        : releases
      const pick = pickReleaseByChannel(pool, channel)
      if (pick && pick.tagName) {
        tagName = pick.tagName
        version = pick.version
        prerelease = !!pick.prerelease
      }
    } catch (e) {
      logger.warn(`[Lerxu] Preview: release list unavailable: ${e.message}`)
    }

    if (!tagName) {
      // 发布列表拿不到（限流/离线）：至少展示当前运行版本对应的说明
      tagName = `v${CURRENT_VERSION}`
      version = CURRENT_VERSION
    }

    const { notes, source } = await fetchReleaseNotesDetail(tagName, version, axiosConfig)
    const result = {
      version: version || tagName.replace(/^v/, ''),
      tagName,
      notes,
      source,
      channel,
      prerelease,
      cached: false
    }
    if (notes) {
      this._previewNotesCache = result
    }
    logger.info(`[Lerxu] Preview notes ready: tag=${tagName} channel=${channel} source=${source} length=${notes.length}`)
    return result
  }

  /**
   * 静态版本比较（与模块级 isNewerVersion 同语义），供 Application 等
   * 外部模块校验持久化更新状态是否仍有效。
   */
  static isNewerVersion (latest, current) {
    return isNewerVersion(latest, current)
  }

  _notifyWindows (channel, ...args) {
    const windows = global.application?.windowManager?.getWindowList() || []
    windows.forEach(window => {
      try {
        if (window && !window.isDestroyed() && window.webContents) {
          window.webContents.send(channel, ...args)
        }
      } catch (_) {}
    })
  }
}
