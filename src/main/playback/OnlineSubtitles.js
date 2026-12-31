/**
 * 在线字幕：按视频文件指纹（OpenSubtitles OSDB 哈希 / 射手网 4 段 MD5）精确匹配，
 * 同时用清洗后的片名（含季集信息）做全文搜索兜底；多源并发、增量推送结果。
 *
 * 这里全部是纯 Node 逻辑（不依赖 Electron），方便单测直接 import：
 *   · 指纹计算：computeFileHashes
 *   · 片名解析：parseVideoFileName
 *   · 排序去重：rankCandidates
 *   · 字幕解码与转 WebVTT：convertSubtitleBuffer / convertSubtitleText
 *   · 业务编排：OnlineSubtitleService（IPC 层只负责取 filePath 与回发结果）
 */
import { createHash } from 'node:crypto'
import { open, stat } from 'node:fs/promises'
import { basename } from 'node:path'
import { gunzipSync } from 'node:zlib'
import axios from 'axios'

const USER_AGENT = 'Lerxu/3.3.8'
const OS_SEARCH_API = 'https://rest.opensubtitles.org/search'
const SHOOTER_API = 'https://www.shooter.cn/api/subapi.php'
const BANGUMI_SEARCH_API = 'https://api.bgm.tv/search'
const BANGUMI_SUBJECT_API = 'https://api.bgm.tv/v0/subjects'
// OpenSubtitles 旧接口支持的语言代码：简体 / 繁体 / 中英双语 / 英文
const OS_QUERY_LANGS = ['chi', 'zht', 'zhe', 'eng']
const SUPPORTED_FORMATS = new Set(['srt', 'vtt', 'ass', 'ssa'])
const CACHE_TTL_MS = 10 * 60 * 1000
const MAX_RESULTS = 40
const MAX_DOWNLOAD_BYTES = 8 * 1024 * 1024

const BASE_HEADERS = {
  'User-Agent': USER_AGENT,
  Accept: 'application/json, text/plain, */*'
}

const TECH_WORDS = new Set([
  // 分辨率
  '4k', '8k', '2160p', '1440p', '1080p', '1080i', '720p', '576p', '480p', '360p',
  // 片源
  'bluray', 'blu-ray', 'bdrip', 'brrip', 'web-dl', 'webdl', 'webrip', 'web-rip',
  'remux', 'hdtv', 'dvdrip', 'dvdscr', 'hdrip', 'hdcam', 'camrip', 'bdremux', 'uhd',
  // 编码 / 动态范围
  'x264', 'x265', 'h264', 'h265', 'hevc', 'avc', 'av1', 'vp9', 'xvid', 'divx',
  '10bit', '8bit', '12bit', 'hdr', 'hdr10', 'hdr10+', 'dv', 'dovi', 'dolby', 'vision', 'sdr',
  // 音频
  'aac', 'ac3', 'eac3', 'ddp', 'dts', 'dtshd', 'truehd', 'atmos', 'flac', 'opus', 'mp3',
  '2ch', '6ch', '8ch',
  // 其他发布标签
  'proper', 'repack', 'extended', 'unrated', 'remastered', 'imax', 'internal', 'uncut', 'limited'
])

// ── 文件指纹 ───────────────────────────────────────────────────────

async function readExact (fh, position, length) {
  const buf = Buffer.alloc(length)
  const { bytesRead } = await fh.read(buf, 0, length, position)
  return bytesRead === length ? buf : buf.subarray(0, bytesRead)
}

/**
 * 一次打开文件同时算两套指纹：
 *   · osdbHash：OpenSubtitles 64KiB 头 + 64KiB 尾的 uint64 累加（16 位小写 hex）
 *   · shooterHash：4 个偏移各 4KiB 的 MD5，用 `;` 拼接
 * 文件太小 / 读取失败时对应字段为空字符串（不阻塞按片名搜索）。
 */
export async function computeFileHashes (filePath) {
  const result = { size: 0, osdbHash: '', shooterHash: '' }
  let st
  try {
    st = await stat(filePath)
  } catch (_) {
    return result
  }
  result.size = Number(st.size) || 0
  if (result.size < 16384) return result
  let fh
  try {
    fh = await open(filePath, 'r')
    if (result.size >= 131072) {
      const head = await readExact(fh, 0, 65536)
      const tail = await readExact(fh, result.size - 65536, 65536)
      if (head.length === 65536 && tail.length === 65536) {
        let h = BigInt(result.size) & 0xFFFFFFFFFFFFFFFFn
        for (let i = 0; i < 65536; i += 8) {
          h = (h + head.readBigUInt64LE(i)) & 0xFFFFFFFFFFFFFFFFn
        }
        for (let i = 0; i < 65536; i += 8) {
          h = (h + tail.readBigUInt64LE(i)) & 0xFFFFFFFFFFFFFFFFn
        }
        result.osdbHash = h.toString(16).padStart(16, '0')
      }
    }
    const offsets = [4096, Math.floor(result.size / 3), Math.floor((result.size * 2) / 3), result.size - 8192]
    if (offsets.every((o) => o >= 0 && o + 4096 <= result.size)) {
      const hashes = []
      for (const off of offsets) {
        const chunk = await readExact(fh, off, 4096)
        if (chunk.length !== 4096) {
          hashes.length = 0
          break
        }
        hashes.push(createHash('md5').update(chunk).digest('hex'))
      }
      if (hashes.length === 4) result.shooterHash = hashes.join(';')
    }
  } catch (_) {
    // 文件不可读 / 边下边播暂时读不到就只走片名检索
  } finally {
    if (fh) {
      try { await fh.close() } catch (_) {}
    }
  }
  return result
}

// ── 片名解析 ───────────────────────────────────────────────────────

function isTechToken (token) {
  const t = `${token || ''}`.toLowerCase()
  if (TECH_WORDS.has(t)) return true
  if (/^\d{3,4}[pi]$/.test(t)) return true
  if (/^\d{1,2}bit$/.test(t)) return true
  return false
}

function normalizeForMatch (text) {
  return `${text || ''}`
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[&＆]/g, ' and ')
    .toLowerCase()
    .replace(/[^a-z0-9\u3400-\u9fff]+/g, ' ')
    .trim()
}

const TITLE_ARTICLES = new Set(['the', 'a', 'an'])

/** 片名比较用的键：忽略标点 / 大小写 / 末尾括号年份 / 冠词与词序差异，但绝不做模糊包含匹配。 */
function titleMatchKeys (text) {
  const raw = `${text || ''}`.replace(/[([{]\s*(?:19|20)\d{2}\s*[)\]}]/g, ' ')
  const normalized = normalizeForMatch(raw)
  if (!normalized) return []
  const tokens = normalized.split(' ').filter(Boolean)
  const withoutArticles = tokens.filter((t) => !TITLE_ARTICLES.has(t))
  const keys = new Set([normalized])
  if (withoutArticles.length) {
    keys.add(withoutArticles.join(' '))
    keys.add([...withoutArticles].sort().join(' '))
  }
  return Array.from(keys)
}

function hasPhrase (haystack, phrase) {
  const hay = ` ${normalizeForMatch(haystack)} `
  const needle = normalizeForMatch(phrase)
  return !!needle && hay.includes(` ${needle} `)
}

// 超过“今年 + 1”的四位数字更像片名/代号（例如 Blade Runner 2049），不当作发行年份
const MAX_RELEASE_YEAR = new Date().getFullYear() + 1

function isYearToken (token) {
  const m = `${token || ''}`.match(/^(?:19|20)\d{2}$/)
  if (!m) return false
  return Number(token) <= MAX_RELEASE_YEAR
}

function yearOfToken (token) {
  const m = `${token || ''}`.match(/^((?:19|20)\d{2})/)
  if (!m) return 0
  const y = Number(m[1])
  return y <= MAX_RELEASE_YEAR ? y : 0
}

/** 中文数字（含常见简繁写法）转整数，用于 `第二季` / `第十二集` 这类文件名。 */
function parseChineseNumber (text) {
  const s = `${text || ''}`
  if (/^\d+$/.test(s)) return Number(s) || 0
  const digits = { 零: 0, 〇: 0, 一: 1, 二: 2, 两: 2, 兩: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 }
  let total = 0
  let current = 0
  for (const ch of s) {
    if (ch in digits) {
      current = digits[ch]
    } else if (ch === '十') {
      total += (current || 1) * 10
      current = 0
    } else if (ch === '百') {
      total += (current || 1) * 100
      current = 0
    } else {
      return 0
    }
  }
  return total + current
}

/**
 * 把视频文件名拆成搜索需要的信息：
 * `{ title, year, season, episode, group, query, tokens, tags }`
 * 例如 `The.Matrix.1999.1080p.BluRay.x264-CMCT.mkv`
 *   → title `The Matrix`、year 1999、query `The Matrix`、group `CMCT`
 * 季集信息单独放在 season / episode 里，不再拼进 query（避免 `Frieren 01` 这类查询零召回）。
 */
export function parseVideoFileName (input) {
  let raw = basename(`${input || ''}`).replace(/\.[a-z0-9]{2,5}$/i, '')
  let leadingGroup = ''
  const lead = raw.match(/^\s*[[【]([^\]】]+)[\]】]\s*/)
  if (lead) {
    leadingGroup = `${lead[1] || ''}`.trim()
    raw = raw.slice(lead[0].length)
  }
  const cleaned = raw
    .replace(/[._]+/g, ' ')
    .replace(/[【】()（）{}《》[\]]/g, ' ')
    // 把紧贴片名的 `第二季` / `第1集` 拆成独立 token，兼容中文与阿拉伯数字写法
    .replace(/第\s*([0-9零〇一二两兩三四五六七八九十百]+)\s*([集季话話])/g, ' 第$1$2 ')
    .replace(/\s+/g, ' ')
    .trim()
  const tokens = cleaned.split(' ').filter(Boolean)
  const lower = tokens.map((t) => t.toLowerCase())

  let techIndex = -1
  for (let i = 0; i < tokens.length; i++) {
    if (isTechToken(tokens[i])) {
      techIndex = i
      break
    }
  }
  const searchLimit = techIndex >= 0 ? techIndex : tokens.length

  let season = 0
  let episode = 0
  let tvIndex = -1
  const tvJoined = tokens.slice(0, searchLimit).join(' ')
  const seMatch = tvJoined.match(/\bS(\d{1,2})\s*E(\d{1,3})\b/i)
  if (seMatch) {
    season = Number(seMatch[1]) || 0
    episode = Number(seMatch[2]) || 0
    const seIdx = lower.findIndex((t, i) => i < searchLimit && /^s\d{1,2}e\d{1,3}$/.test(t))
    tvIndex = seIdx >= 0 ? seIdx : -1
  } else {
    const xMatch = tvJoined.match(/\b(\d{1,2})x(\d{1,3})\b/)
    if (xMatch) {
      season = Number(xMatch[1]) || 0
      episode = Number(xMatch[2]) || 0
      const xIdx = lower.findIndex((t, i) => i < searchLimit && /^\d{1,2}x\d{1,3}$/.test(t))
      tvIndex = xIdx >= 0 ? xIdx : -1
    }
  }
  if (tvIndex < 0) {
    for (let i = 0; i < searchLimit; i++) {
      const t = lower[i]
      const sm = t.match(/^(?:season|s)(\d{1,2})$/)
      const em = t.match(/^(?:episode|ep|e)(\d{1,3})$/)
      const zh = tokens[i].match(/^第([0-9零〇一二两兩三四五六七八九十百]+)([集季话話])$/)
      if (sm || em || zh) {
        // 同一文件名里可能同时出现 `第二季` 和 `第1集`，逐个解析季与集，不能命中一个就停
        if (tvIndex < 0) tvIndex = i
        if (sm) season = Number(sm[1]) || season
        if (em) episode = Number(em[1]) || episode
        if (zh) {
          const n = parseChineseNumber(zh[1])
          if (zh[2] === '季') season = n || season
          else episode = n || episode
        }
        continue
      }
      if (t === 'season' && i + 1 < searchLimit && /^\d{1,2}$/.test(lower[i + 1])) {
        season = Number(lower[i + 1]) || 0
        if (tvIndex < 0) tvIndex = i
        i++
        continue
      }
      if ((t === 'episode' || t === 'ep') && i + 1 < searchLimit && /^\d{1,3}$/.test(lower[i + 1])) {
        episode = Number(lower[i + 1]) || 0
        if (tvIndex < 0) tvIndex = i
        i++
      }
    }
  }

  // 年份：在技术标签 / 季集标记之前取最后一个像年份的 token（兼容 "Blade Runner 2049 2017"）
  let year = 0
  let yearIndex = -1
  const yearLimit = Math.min(searchLimit, tvIndex >= 0 ? tvIndex : searchLimit)
  for (let i = yearLimit - 1; i >= 0; i--) {
    if (isYearToken(tokens[i])) {
      year = yearOfToken(tokens[i])
      yearIndex = i
      break
    }
  }

  // 动画常见 `Title - 01` 集数：只认连字符 + 1~3 位数字
  let episodeOnlyIndex = -1
  if (!episode && !season) {
    for (let i = 0; i + 1 < searchLimit; i++) {
      if ((tokens[i] === '-' || tokens[i] === '—') && /^\d{1,3}$/.test(tokens[i + 1])) {
        episode = Number(tokens[i + 1]) || 0
        episodeOnlyIndex = i
        break
      }
    }
  }

  const boundaries = [techIndex, yearIndex, tvIndex, episodeOnlyIndex].filter((i) => i >= 0)
  let boundary = boundaries.length ? Math.min(...boundaries) : tokens.length
  if (boundary <= 0) boundary = Math.min(techIndex >= 0 ? techIndex : tokens.length, tokens.length)
  let titleTokens = tokens.slice(0, boundary).filter((t) => t && t !== '-' && t !== '—')
  let title = titleTokens.join(' ').replace(/^[-_:\s]+|[-_:\s]+$/g, '').trim()
  if (!title) {
    title = tokens.slice(0, techIndex >= 0 ? techIndex : tokens.length).join(' ').trim() || raw.trim()
    titleTokens = title.split(' ').filter(Boolean)
  }

  let group = ''
  const groupMatch = raw.match(/-([A-Za-z0-9@]{2,20})$/)
  if (groupMatch) {
    const g = groupMatch[1]
    // 只有技术标签之后的后缀才当作压制组（避免把 Spider-Man 的 Man 当组名）
    if (!TECH_WORDS.has(g.toLowerCase()) && techIndex >= 0) {
      const rawLower = raw.toLowerCase()
      const techToken = lower[techIndex]
      if (techToken && rawLower.lastIndexOf(techToken) < rawLower.lastIndexOf(`-${g.toLowerCase()}`)) {
        group = g
      }
    }
  }
  if (!group && leadingGroup) group = leadingGroup

  const tagHay = lower.join(' ')
  const resolution = lower.find((t) => /^(?:4k|8k|\d{3,4}[pi])$/.test(t)) || ''
  const source = lower.find((t) => /^(?:bluray|blu-ray|bdrip|brrip|web-dl|webdl|webrip|web-rip|remux|hdtv|dvdrip|dvdscr|hdrip|hdcam|camrip|bdremux|uhd)$/.test(t)) || ''
  const titleForQuery = title.replace(/\s+/g, ' ').trim()
  // 查询词只保留片名；季集通过 OpenSubtitles 搜索路径的 season/episode 段传入，
  // 这样动画 `Frieren - 01` 不会拼成 `Frieren 01` 而召回为 0。
  return {
    title: titleForQuery,
    year,
    season,
    episode,
    group,
    query: titleForQuery,
    tokens: titleTokens.map((t) => t.toLowerCase()).filter((t) => t.length >= 2 || /[\u3400-\u9fff]/.test(t)),
    tags: {
      resolution,
      source,
      group: group ? group.toLowerCase() : '',
      hay: tagHay
    }
  }
}

// ── 字幕语言 / 排序去重 ────────────────────────────────────────────

function openSubtitlesLang (code) {
  const c = `${code || ''}`.toLowerCase()
  if (c === 'chi' || c === 'chs' || c === 'chn' || c === 'zh' || c === 'zho') {
    return { language: 'zh-Hans', langLabel: '简体中文' }
  }
  if (c === 'zht' || c === 'cht') {
    return { language: 'zh-Hant', langLabel: '繁體中文' }
  }
  if (c === 'zhe') {
    return { language: 'zh-Hans', langLabel: '中英双语' }
  }
  if (c === 'eng' || c === 'en') {
    return { language: 'en', langLabel: 'English' }
  }
  return { language: c || 'und', langLabel: c || '未知语言' }
}

function shooterLang (langParam, desc) {
  const d = `${desc || ''}`
  if (langParam === 'Eng') return { language: 'en', langLabel: 'English' }
  if (/繁|繁體|繁體中文|繁中/.test(d)) return { language: 'zh-Hant', langLabel: '繁體中文' }
  return { language: 'zh-Hans', langLabel: '中文' }
}

function cleanDisplayText (text) {
  return `${text || ''}`.replace(/\p{Cc}/gu, '').replace(/\s+/g, ' ').trim()
}

function formatLabel (format) {
  const f = `${format || ''}`.toLowerCase()
  return f ? f.toUpperCase() : 'SRT'
}

function candidateTitleWeights (c) {
  const weights = new Map()
  const add = (text, weight) => {
    for (const key of titleMatchKeys(text)) {
      if (!weights.has(key) || weights.get(key) < weight) weights.set(key, weight)
    }
  }
  const movieName = cleanDisplayText(c.movieName)
  if (movieName) {
    // OpenSubtitles 的剧集片名常写成 `"Breaking Bad" Pilot`：引号内才是剧名，防止把集名并进来。
    const quoted = movieName.match(/^["'“”‘’](.+?)["'“”‘’]\s*(.*)$/)
    add(quoted ? quoted[1] : movieName, 1700)
  }
  add(cleanDisplayText(c.movieNameEng), 1600)
  for (const [text, weight] of [[c.releaseName, 1300], [c.fileName, 1250], [c.displayTitle, 1200]]) {
    if (!text) continue
    const parsed = parseVideoFileName(text)
    if (parsed.title) add(parsed.title, weight)
  }
  return weights
}

/** 候选自带的片名（引号内剧名优先，其次英文名 / 原始 MovieName）。 */
function candidateRawTitles (c) {
  const out = []
  const movieName = cleanDisplayText(c.movieName)
  if (movieName) {
    const quoted = movieName.match(/^["'“”‘’](.+?)["'“”‘’]\s*(.*)$/)
    out.push(quoted ? quoted[1] : movieName)
  }
  if (c.movieNameEng) out.push(cleanDisplayText(c.movieNameEng))
  return out
}

/** `Frieren: Beyond Journey's End` → `{ head: 'Frieren', tail: 'Beyond Journey\'s End' }`；只认冒号或带空格的破折号副标题。 */
function splitSubtitleTitle (raw) {
  const text = cleanDisplayText(raw)
  const m = text.match(/^(.+?)(?:\s*[:：]\s*|\s+[-–—]\s+)(.+)$/)
  if (!m) return null
  const head = m[1].trim()
  const tail = m[2].trim()
  if (!head || !tail) return null
  return { head, tail }
}

/** 剧集副标题别名：仅限「片名: 副标题」且后续季集硬校验通过时加分（电影续集不走这里）。 */
function candidateSubtitleAliasScore (c, infoNorm) {
  for (const title of candidateRawTitles(c)) {
    const split = splitSubtitleTitle(title)
    if (!split) continue
    const headKeys = titleMatchKeys(split.head)
    if (headKeys.some((k) => infoNorm.primaryKeys.has(k))) return 1250
    if (headKeys.some((k) => infoNorm.aliasKeys.has(k))) return 1100
  }
  return 0
}

function candidateYearOf (c) {
  const fromMeta = Number(c.movieYear) || 0
  if (fromMeta > 0) return fromMeta
  for (const text of [c.releaseName, c.fileName, c.displayTitle, c.movieName]) {
    if (!text) continue
    const parsed = parseVideoFileName(text)
    if (!parsed.year) continue
    // 片名本身就含这个年份数字（如《1917》《2001 太空漫游》）时，不能把它当发行年。
    if (normalizeForMatch(parsed.title).split(' ').includes(String(parsed.year))) continue
    return parsed.year
  }
  return 0
}

function candidateEpisodeOf (c) {
  let season = Number(c.season) || 0
  let episode = Number(c.episode) || 0
  if (season || episode) return { season, episode }
  for (const text of [c.releaseName, c.fileName, c.displayTitle, c.movieName]) {
    if (!text) continue
    const parsed = parseVideoFileName(text)
    if (parsed.season || parsed.episode) {
      return { season: parsed.season || 0, episode: parsed.episode || 0 }
    }
    const sxe = `${text}`.match(/\bS(\d{1,2})\s*E(\d{1,3})\b/i) || `${text}`.match(/\b(\d{1,2})x(\d{1,3})\b/i)
    if (sxe) return { season: Number(sxe[1]) || 0, episode: Number(sxe[2]) || 0 }
  }
  return { season, episode: 0 }
}

function candidateKindOf (c, episodeInfo) {
  const kind = normalizeForMatch(c.movieKind)
  if (episodeInfo.season > 0 || episodeInfo.episode > 0) return 'episode'
  if (kind.includes('episode') || kind.includes('tv')) return 'episode'
  return 'movie'
}

/**
 * 给候选字幕打分：哈希精确匹配最高；全文结果必须先通过「同一部影片」的硬校验
 * （片名完整相等 / 年份相符 / 剧集季集相符 / 电影与剧集类型一致），
 * 再按发行版本匹配度、下载量与评分排序。中文字幕在同等条件下略优先。
 */
export function rankCandidates (candidates, info) {
  const byKey = new Map()
  for (const raw of candidates || []) {
    if (!raw || !raw.key) continue
    const prev = byKey.get(raw.key)
    if (!prev) {
      byKey.set(raw.key, { ...raw })
      continue
    }
    const merged = { ...prev }
    if (raw.hashMatch) merged.hashMatch = true
    if (raw.provider === 'opensubtitles' && raw.matchedBy === 'moviehash') merged.matchedBy = 'moviehash'
    if (!merged.downloadUrl && raw.downloadUrl) merged.downloadUrl = raw.downloadUrl
    if (!merged.movieName && raw.movieName) merged.movieName = raw.movieName
    if (!merged.releaseName && raw.releaseName) merged.releaseName = raw.releaseName
    if (!merged.fileName && raw.fileName) merged.fileName = raw.fileName
    if (!merged.displayTitle && raw.displayTitle) merged.displayTitle = raw.displayTitle
    byKey.set(raw.key, merged)
  }

  const primaryKeys = new Set(titleMatchKeys(info && info.title))
  const aliasKeys = new Set()
  for (const alias of Array.isArray(info && info.aliases) ? info.aliases : []) {
    for (const key of titleMatchKeys(alias)) {
      if (!primaryKeys.has(key)) aliasKeys.add(key)
    }
  }
  const infoNorm = {
    title: normalizeForMatch(info && info.title),
    titleKeys: new Set([...primaryKeys, ...aliasKeys]),
    primaryKeys,
    aliasKeys,
    tokens: Array.isArray(info && info.tokens) ? info.tokens.map((t) => normalizeForMatch(t)).filter(Boolean) : [],
    year: Number(info && info.year) || 0,
    season: Number(info && info.season) || 0,
    episode: Number(info && info.episode) || 0,
    tags: (info && info.tags) || {}
  }
  const isTv = !!(infoNorm.season || infoNorm.episode)

  const scored = []
  for (const c of byKey.values()) {
    if (Number(c.subBad) > 0) continue
    const hashMatch = !!c.hashMatch
    const titleWeights = candidateTitleWeights(c)
    const episodeInfo = candidateEpisodeOf(c)
    const candKind = candidateKindOf(c, episodeInfo)
    const candYear = candidateYearOf(c)
    let score = hashMatch ? (c.provider === 'shooter' ? 9000 : 8500) : 600

    if (c.provider === 'opensubtitles' && c.matchedBy === 'moviehash') score += 300

    let titleScore = 0
    for (const key of infoNorm.primaryKeys) {
      if (titleWeights.has(key)) titleScore = Math.max(titleScore, titleWeights.get(key))
    }
    for (const key of infoNorm.aliasKeys) {
      if (titleWeights.has(key)) titleScore = Math.max(titleScore, titleWeights.get(key) - 180)
    }
    let aliasPrefixScore = 0
    if (!titleScore && isTv) aliasPrefixScore = candidateSubtitleAliasScore(c, infoNorm)

    if (!hashMatch) {
      // 全文结果必须确认是同一部影片：片名完整相等（容忍冠词/词序）才算命中，
      // 不做「包含片名 / 命中几个词」的模糊放行，避免续集、同名综艺、混剪混进来。
      // 唯一例外：已验证元数据的别名（如中文片名解析出的英文正式名），
      // 以及剧集「片名: 副标题」在季集硬校验通过后的别名匹配。
      if (!titleScore && !aliasPrefixScore) continue
      if (isTv) {
        if (candKind === 'movie') continue
        const cs = episodeInfo.season
        const ce = episodeInfo.episode
        if (infoNorm.season && infoNorm.episode) {
          if (!ce || ce !== infoNorm.episode) continue
          if (cs && cs !== infoNorm.season) continue
          score += 1600
        } else if (infoNorm.season) {
          if (!cs || cs !== infoNorm.season) continue
          score += 1300
        } else {
          if (!ce || ce !== infoNorm.episode || cs > 1) continue
          // 正片只给了集数（第 1 集）时，明确标成 S00Exx 的特别篇不能混进来
          if (cs === 0 && /\bS00E\d{1,3}\b/i.test([c.releaseName, c.fileName, c.displayTitle].filter(Boolean).join(' '))) continue
          score += 1400
        }
      } else {
        if (aliasPrefixScore) continue
        if (candKind === 'episode') continue
        // 电影：片名年份明确不符（相差超过 1 年，容忍不同地区上映年）的直接剔除，
        // 避免同名重拍片 / 同系列续集混进结果列表。指纹精确匹配不受此限制。
        if (infoNorm.year && candYear && Math.abs(candYear - infoNorm.year) > 1) continue
      }
    }

    score += titleScore || aliasPrefixScore
    if (infoNorm.year && candYear) {
      if (infoNorm.year === candYear) score += 220
      else if (!isTv) score += 40
      else score -= 30
    }

    const hay = normalizeForMatch([c.movieName, c.movieNameEng, c.displayTitle, c.releaseName, c.fileName, c.desc].filter(Boolean).join(' '))
    const tags = infoNorm.tags
    if (tags.resolution && hasPhrase(hay, tags.resolution)) score += 80
    if (tags.source && hasPhrase(hay, tags.source)) score += 60
    if (tags.group && hasPhrase(hay, tags.group)) score += 180
    if (Number(c.trusted) > 0) score += 40
    if (Number(c.autoTranslation) > 0) score -= 80
    if ((Number(c.subSumCD) || 0) > 1) score -= 120
    score += Math.min(300, Math.log10((Number(c.downloads) || 0) + 1) * 80)
    score += Math.min(150, (Number(c.rating) || 0) * 4)
    if (c.language === 'zh-Hans' || c.language === 'zh-Hant' || c.language === 'zh') score += 45

    scored.push({
      ...c,
      _score: score,
      _displayTitle: cleanDisplayText(c.displayTitle || c.releaseName || c.fileName || c.movieName || '在线字幕'),
      _meta: {
        provider: c.providerLabel || c.provider || '',
        lang: c.langLabel || '未知语言',
        format: formatLabel(c.format),
        badge: c.hashMatch ? '精确匹配' : ''
      }
    })
  }

  scored.sort((a, b) => {
    if (b._score !== a._score) return b._score - a._score
    if ((b.downloads || 0) !== (a.downloads || 0)) return (b.downloads || 0) - (a.downloads || 0)
    return `${a.key}`.localeCompare(`${b.key}`)
  })

  return {
    candidates: scored,
    results: scored.slice(0, MAX_RESULTS).map((c) => ({
      id: c.key,
      provider: c.provider,
      providerLabel: c.providerLabel || c.provider,
      language: c.language,
      langLabel: c.langLabel || '未知语言',
      title: c._displayTitle,
      format: formatLabel(c.format),
      badge: c.hashMatch ? '精确匹配' : '',
      score: Math.round(c._score)
    }))
  }
}

// ── 字幕文本解码 / 转 WebVTT ───────────────────────────────────────

function decodeHtmlEntities (text) {
  return `${text || ''}`
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      try { return String.fromCodePoint(parseInt(hex, 16)) } catch (_) { return '' }
    })
    .replace(/&#(\d+);/g, (_, num) => {
      try { return String.fromCodePoint(Number(num)) } catch (_) { return '' }
    })
    .replace(/&nbsp;/gi, ' ')
    .replace(/&lrm;|&rlm;/gi, '')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&amp;/gi, '&')
}

function escapeVttText (text) {
  return `${text || ''}`
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

function cleanCueText (line) {
  let s = `${line || ''}`
  s = s.replace(/\{[^}]*\}/g, '')
  s = s.replace(/<br\s*\/?>/gi, '\n')
  s = s.replace(/<[^>]*>/g, '')
  s = decodeHtmlEntities(s)
  return s.replace(/\u00a0/g, ' ').replace(/[ \t]+$/g, '').trim()
}

function parseClockTimestamp (raw) {
  const m = `${raw || ''}`.trim().match(/^(?:(\d{1,3}):)?(\d{1,2}):(\d{2})(?:[,.](\d{1,3}))?$/)
  if (!m) return NaN
  const h = Number(m[1] || 0)
  const min = Number(m[2] || 0)
  const sec = Number(m[3] || 0)
  const fracRaw = `${m[4] || '0'}`.padEnd(3, '0').slice(0, 3)
  return h * 3600 + min * 60 + sec + Number(fracRaw) / 1000
}

function formatVttTimestamp (sec) {
  const totalMs = Math.max(0, Math.round((Number(sec) || 0) * 1000))
  const ms = totalMs % 1000
  const totalSec = Math.floor(totalMs / 1000)
  const s = totalSec % 60
  const m = Math.floor(totalSec / 60) % 60
  const h = Math.floor(totalSec / 3600)
  const pad = (n, w = 2) => `${n}`.padStart(w, '0')
  return `${pad(h)}:${pad(m)}:${pad(s)}.${pad(ms, 3)}`
}

function buildVtt (cues) {
  const out = ['WEBVTT', '']
  let count = 0
  for (const cue of cues) {
    if (!cue || !(cue.end > cue.start)) continue
    const text = (cue.lines || [])
      .map((line) => cleanCueText(line))
      .join('\n')
      .replace(/\n[ \t]*\n+/g, '\n')
      .trim()
    if (!text) continue
    out.push(`${formatVttTimestamp(cue.start)} --> ${formatVttTimestamp(cue.end)}`)
    out.push(escapeVttText(text))
    out.push('')
    count++
  }
  return count ? out.join('\n') : ''
}

function convertSrt (text) {
  const lines = text.split('\n')
  const cues = []
  const tsLineRe = /^\s*(\d{1,3}:\d{1,2}:\d{2}[,.]\d{1,3})\s*-->\s*(\d{1,3}:\d{1,2}:\d{2}[,.]\d{1,3})/
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(tsLineRe)
    if (!m) continue
    const start = parseClockTimestamp(m[1])
    const end = parseClockTimestamp(m[2])
    const body = []
    let j = i + 1
    while (j < lines.length) {
      const line = lines[j]
      if (!line.trim()) break
      if (tsLineRe.test(line)) break
      if (/^\s*\d+\s*$/.test(line) && j + 1 < lines.length && tsLineRe.test(lines[j + 1])) break
      body.push(line)
      j++
    }
    i = j - 1
    if (Number.isFinite(start) && Number.isFinite(end) && end > start && body.length) {
      cues.push({ start, end, lines: body })
    }
  }
  return buildVtt(cues)
}

function convertVtt (text) {
  const cleaned = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
  const blocks = cleaned.split(/\n{2,}/)
  const cues = []
  const timeRe = /(?:(\d{1,3}):)?(\d{1,2}):(\d{2})[,.](\d{1,3})\s*-->\s*(?:(\d{1,3}):)?(\d{1,2}):(\d{2})[,.](\d{1,3})/
  for (const block of blocks) {
    if (!block || /^\s*(?:WEBVTT|NOTE|STYLE|REGION)\b/i.test(block)) continue
    const lines = block.split('\n')
    const idx = lines.findIndex((l) => l.includes('-->'))
    if (idx < 0) continue
    const m = lines[idx].match(timeRe)
    if (!m) continue
    const mk = (h, mm, ss, frac) => Number(h || 0) * 3600 + Number(mm) * 60 + Number(ss) + Number(`${frac}`.padEnd(3, '0').slice(0, 3)) / 1000
    const start = mk(m[1], m[2], m[3], m[4])
    const end = mk(m[5], m[6], m[7], m[8])
    const body = lines.slice(idx + 1)
    if (Number.isFinite(start) && Number.isFinite(end) && end > start && body.length) {
      cues.push({ start, end, lines: body })
    }
  }
  return buildVtt(cues)
}

function splitAssFields (rest, count) {
  const out = []
  let cur = rest
  for (let i = 0; i < count - 1; i++) {
    const idx = cur.indexOf(',')
    if (idx < 0) break
    out.push(cur.slice(0, idx))
    cur = cur.slice(idx + 1)
  }
  out.push(cur)
  while (out.length < count) out.push('')
  return out
}

function convertAss (text) {
  const lines = text.split('\n')
  const cues = []
  let fields = ['layer', 'start', 'end', 'style', 'name', 'marginl', 'marginr', 'marginv', 'effect', 'text']
  let inEvents = false
  for (const rawLine of lines) {
    const line = rawLine.trim()
    const sec = line.match(/^\[(.+)\]$/)
    if (sec) {
      inEvents = /^events$/i.test(sec[1].trim())
      continue
    }
    if (!inEvents) continue
    const fmt = line.match(/^format\s*:\s*(.+)$/i)
    if (fmt) {
      fields = fmt[1].split(',').map((s) => s.trim().toLowerCase())
      continue
    }
    const dia = line.match(/^dialogue\s*:\s*(.*)$/i)
    if (!dia) continue
    const parts = splitAssFields(dia[1], fields.length)
    const startIdx = fields.indexOf('start')
    const endIdx = fields.indexOf('end')
    const textIdx = fields.indexOf('text')
    const sIdx = startIdx >= 0 ? startIdx : 1
    const eIdx = endIdx >= 0 ? endIdx : 2
    const tIdx = textIdx >= 0 ? textIdx : fields.length - 1
    const start = parseClockTimestamp(parts[sIdx])
    const end = parseClockTimestamp(parts[eIdx])
    let body = `${parts[tIdx] || ''}`
    if (/\\p[1-9]/.test(body)) continue
    body = body
      .replace(/\\N/g, '\n')
      .replace(/\\n/g, '\n')
      .replace(/\\h/g, ' ')
      .replace(/\{[^}]*\}/g, '')
      // ASS 里的 `<` / `>` 是字幕正文，不是 HTML/VTT 标签，先按实体保护
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
    const bodyLines = body.split('\n').map((l) => l.trim()).filter(Boolean)
    if (Number.isFinite(start) && Number.isFinite(end) && end > start && bodyLines.length) {
      cues.push({ start, end, lines: bodyLines })
    }
  }
  return buildVtt(cues)
}

export function decodeSubtitleBuffer (buf) {
  const b = Buffer.isBuffer(buf) ? buf : Buffer.from(buf || '')
  if (b.length >= 3 && b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf) {
    return { text: new TextDecoder('utf-8').decode(b.subarray(3)), encoding: 'utf-8' }
  }
  if (b.length >= 2 && b[0] === 0xff && b[1] === 0xfe) {
    return { text: new TextDecoder('utf-16le').decode(b.subarray(2)), encoding: 'utf-16le' }
  }
  if (b.length >= 2 && b[0] === 0xfe && b[1] === 0xff) {
    return { text: new TextDecoder('utf-16be').decode(b.subarray(2)), encoding: 'utf-16be' }
  }
  try {
    return { text: new TextDecoder('utf-8', { fatal: true }).decode(b), encoding: 'utf-8' }
  } catch (_) {}
  try {
    return { text: new TextDecoder('gb18030').decode(b), encoding: 'gb18030' }
  } catch (_) {}
  return { text: new TextDecoder('windows-1252').decode(b), encoding: 'windows-1252' }
}

export function convertSubtitleText (text, formatHint = '') {
  const clean = `${text || ''}`.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
  let format = `${formatHint || ''}`.toLowerCase().replace(/^\./, '')
  if (!SUPPORTED_FORMATS.has(format)) {
    if (/^\s*WEBVTT/i.test(clean)) format = 'vtt'
    else if (/^\s*\[Script Info\]|^\s*\[Events\]/mi.test(clean) || /^Dialogue\s*:/mi.test(clean)) format = 'ass'
    else format = 'srt'
  }
  let vtt = ''
  if (format === 'vtt') vtt = convertVtt(clean)
  else if (format === 'ass' || format === 'ssa') vtt = convertAss(clean)
  else vtt = convertSrt(clean)
  return { vtt, format }
}

export function convertSubtitleBuffer (buf, formatHint = '') {
  const decoded = decodeSubtitleBuffer(buf)
  const { vtt, format } = convertSubtitleText(decoded.text, formatHint)
  if (!vtt) throw new Error('字幕内容为空或格式不支持')
  return { vtt, format, encoding: decoded.encoding }
}

// ── 业务服务 ───────────────────────────────────────────────────────

function friendlyNetError (err) {
  const code = `${(err && (err.code || err.name)) || ''}`
  const status = Number(err && err.response && err.response.status) || 0
  if (status === 404 || status === 410) return '字幕链接已失效'
  if (status === 429) return '请求过于频繁，请稍后重试'
  if (code.includes('TIMEOUT') || code.includes('ECONNABORTED') || code === 'ETIMEDOUT' || code === 'AbortError') return '请求超时'
  return '网络请求失败'
}

export default class OnlineSubtitleService {
  constructor ({ getAxiosConfig, logger, timeoutMs = 8000 } = {}) {
    this.getAxiosConfig = typeof getAxiosConfig === 'function' ? getAxiosConfig : () => ({})
    this.logger = logger || console
    this.timeoutMs = Math.max(2000, Number(timeoutMs) || 8000)
    this.cache = new Map()
    this.hashCache = new Map()
    this.sessions = new Map()
    this.downloadCache = new Map()
  }

  _baseConfig () {
    try {
      const cfg = this.getAxiosConfig() || {}
      return { ...cfg }
    } catch (_) {
      return {}
    }
  }

  _ensureSession (sessionId) {
    let session = this.sessions.get(sessionId)
    if (!session) {
      session = { candidates: new Map(), generation: 0, controller: null }
      this.sessions.set(sessionId, session)
      while (this.sessions.size > 6) {
        const first = this.sessions.keys().next().value
        if (first === sessionId) break
        const old = this.sessions.get(first)
        try { old?.controller?.abort() } catch (_) {}
        this.sessions.delete(first)
      }
    }
    return session
  }

  async _hashesFor (filePath, fileSize) {
    let mtimeMs = 0
    try {
      const st = await stat(filePath)
      mtimeMs = st.mtimeMs
    } catch (_) {}
    const key = `${filePath}|${fileSize}|${mtimeMs}`
    const cached = this.hashCache.get(key)
    if (cached) return cached
    const hashes = await computeFileHashes(filePath)
    this.hashCache.set(key, hashes)
    if (this.hashCache.size > 40) {
      const first = this.hashCache.keys().next().value
      this.hashCache.delete(first)
    }
    return hashes
  }

  /**
   * 非拉丁片名 → 正式英文别名（Bangumi 动画条目元数据，只取拉丁字母别名）。
   * 一次搜索最多 1 次检索 + 1 次详情；失败/超时静默降级，不影响原搜索。
   */
  async _lookupTitleAliases (title, parentSignal) {
    const query = `${title || ''}`.trim()
    if (!query) return []
    const baseConfig = this._baseConfig()
    const headers = { ...BASE_HEADERS, ...(baseConfig.headers || {}) }
    const deadline = Date.now() + Math.max(2500, Math.min(this.timeoutMs, 5500))
    const remaining = () => Math.max(800, deadline - Date.now())
    const signalFor = () => {
      const ms = remaining()
      try {
        return parentSignal ? AbortSignal.any([parentSignal, AbortSignal.timeout(ms)]) : AbortSignal.timeout(ms)
      } catch (_) {
        return parentSignal || AbortSignal.timeout(ms)
      }
    }
    const getJson = async (url, maxBytes) => {
      const res = await axios.request({
        ...baseConfig,
        method: 'get',
        url,
        headers,
        responseType: 'json',
        timeout: remaining(),
        signal: signalFor(),
        maxContentLength: maxBytes
      })
      return res.data
    }

    const searchUrl = (type) => `${BANGUMI_SEARCH_API}/subject/${encodeURIComponent(query)}?type=${type}&responseGroup=small&max_results=5&nsfw=false`
    const titleKeys = new Set(titleMatchKeys(query))
    const matchesTitle = (item) => !!(item && item.id && (
      titleMatchKeys(item.name_cn).some((k) => titleKeys.has(k)) ||
      titleMatchKeys(item.name).some((k) => titleKeys.has(k))
    ))
    const searchType = async (type) => {
      const list = await getJson(searchUrl(type), 512 * 1024).catch(() => null)
      const items = Array.isArray(list && list.list) ? list.list : []
      return items.find(matchesTitle) || null
    }
    // type=2 是动画；type=6 是三次元（影视），只在动画里没有精确同名条目时兜底，避免把同名动画/真人版混在一起
    let match = await searchType(2)
    if (!match) match = await searchType(6)
    if (!match) return []

    const detail = await getJson(`${BANGUMI_SUBJECT_API}/${match.id}`, 1024 * 1024).catch(() => null)
    if (!detail || typeof detail !== 'object') return []

    const rawAliases = []
    const add = (value) => {
      const text = cleanDisplayText(value)
      if (text) rawAliases.push(text)
    }
    add(detail.name_cn)
    add(detail.name)
    for (const box of Array.isArray(detail.infobox) ? detail.infobox : []) {
      const key = `${box && box.key ? box.key : ''}`.trim().toLowerCase()
      if (!['别名', '中文名', '英文名', '英文名称', '英文名/原名'].includes(key)) continue
      const value = box.value
      if (typeof value === 'string') add(value)
      else if (Array.isArray(value)) {
        for (const entry of value) {
          if (typeof entry === 'string') add(entry)
          else if (entry && typeof entry === 'object') add(entry.v)
        }
      }
    }

    const originalKeys = new Set(titleMatchKeys(query))
    const seen = new Set()
    const candidates = []
    for (const raw of rawAliases) {
      // NFKC 把全角字符 / 罗马数字（如 Ⅱ）规整成 OpenSubtitles 可检索的写法
      const text = raw.normalize('NFKC').replace(/\s+/g, ' ').trim()
      if (!text || seen.has(text)) continue
      seen.add(text)
      if (!/[A-Za-z]/.test(text)) continue
      if (/[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/.test(text)) continue
      const keys = titleMatchKeys(text)
      if (keys.some((k) => originalKeys.has(k))) continue
      const asciiOnly = /^[\x20-\x7E]+$/.test(text)
      const words = text.split(' ').filter(Boolean).length
      const hasColon = /[:：]/.test(text)
      candidates.push({ text, asciiOnly, words, hasColon, length: text.length })
    }
    if (!candidates.length) return []
    candidates.sort((a, b) => {
      if (a.asciiOnly !== b.asciiOnly) return a.asciiOnly ? -1 : 1
      // 过滤掉只有单个词的非标题别名（除非只剩它）
      if ((a.words === 1) !== (b.words === 1)) return a.words === 1 ? 1 : -1
      // 带副标题冒号的通常是官方英文全名（Frieren: Beyond Journey's End），优先于罗马音短名
      if (a.hasColon !== b.hasColon) return a.hasColon ? -1 : 1
      if (a.length !== b.length) return a.length - b.length
      return a.text.localeCompare(b.text)
    })
    return [candidates[0].text]
  }

  /**
   * 开始一次在线字幕搜索；通过 onUpdate 增量推送：
   *   { sessionId, status: 'searching'|'done'|'error', results, message, info }
   * 同一会话重复调用会取消上一轮请求；命中内存缓存时同步回调一次 done。
   */
  async startSearch (opts = {}, onUpdate = () => {}) {
    const sessionId = `${opts.sessionId || ''}`
    const filePath = `${opts.filePath || ''}`
    if (!sessionId || !filePath) {
      onUpdate({ sessionId, status: 'error', results: [], message: '缺少视频会话信息', info: null })
      return
    }
    const session = this._ensureSession(sessionId)
    session.generation++
    const generation = session.generation
    try { session.controller?.abort() } catch (_) {}
    const controller = new AbortController()
    session.controller = controller
    session.candidates = new Map()

    const name = `${opts.name || basename(filePath)}`
    const info = parseVideoFileName(name)
    if ((!info.title || info.title.length < 2) && opts.meta && opts.meta.title) {
      info.title = cleanDisplayText(opts.meta.title)
      info.query = info.title
    }

    let fileSize = 0
    try {
      const st = await stat(filePath)
      fileSize = Number(st.size) || 0
    } catch (_) {}
    const cacheKey = `${basename(name)}|${fileSize}|${filePath}`
    const cached = !opts.refresh ? this.cache.get(cacheKey) : null
    if (cached && Date.now() - cached.at < CACHE_TTL_MS) {
      if (Array.isArray(cached.aliases) && cached.aliases.length) info.aliases = cached.aliases.slice()
      for (const cand of cached.candidates) session.candidates.set(cand.key, cand)
      const ranked = rankCandidates(Array.from(session.candidates.values()), info)
      onUpdate({
        sessionId,
        status: 'done',
        results: ranked.results,
        message: ranked.results.length ? '' : '未找到匹配的在线字幕',
        info,
        cached: true
      })
      return
    }

    const isCurrent = () => session.generation === generation && !controller.signal.aborted
    const baseConfig = this._baseConfig()
    const timeoutSignal = (ms) => {
      try {
        return AbortSignal.any([controller.signal, AbortSignal.timeout(ms)])
      } catch (_) {
        return controller.signal
      }
    }
    const providerState = {
      opensubtitles: { pending: 0, ok: false, error: '' },
      shooter: { pending: 0, ok: false, error: '' }
    }
    let finished = false
    // 非拉丁片名（中/日/韩）需要先解析一次正式别名，期间不能提前判定搜索结束
    let aliasPending = 0

    const addCandidates = (list) => {
      let added = 0
      for (const cand of list || []) {
        if (!cand || !cand.key) continue
        const prev = session.candidates.get(cand.key)
        if (!prev) {
          session.candidates.set(cand.key, cand)
          added++
        } else if (cand.hashMatch && !prev.hashMatch) {
          prev.hashMatch = true
          prev.matchedBy = cand.matchedBy || prev.matchedBy
        }
      }
      return added
    }

    const buildUpdate = (status, message = '') => {
      const ranked = rankCandidates(Array.from(session.candidates.values()), info)
      return {
        sessionId,
        status,
        results: ranked.results,
        message,
        info,
        sources: {
          opensubtitles: { ...providerState.opensubtitles },
          shooter: { ...providerState.shooter }
        }
      }
    }

    const emitPartial = () => {
      if (!isCurrent()) return
      onUpdate(buildUpdate('searching'))
    }

    const finalizeIfDone = () => {
      if (!isCurrent() || finished) return
      if (providerState.opensubtitles.pending > 0 || providerState.shooter.pending > 0 || aliasPending > 0) return
      finished = true
      const okAny = providerState.opensubtitles.ok || providerState.shooter.ok
      const ranked = rankCandidates(Array.from(session.candidates.values()), info)
      if (okAny) {
        this.cache.set(cacheKey, {
          at: Date.now(),
          candidates: Array.from(session.candidates.values()),
          aliases: Array.isArray(info.aliases) ? info.aliases.slice() : []
        })
        if (this.cache.size > 30) {
          const first = this.cache.keys().next().value
          this.cache.delete(first)
        }
        onUpdate({
          sessionId,
          status: 'done',
          results: ranked.results,
          message: ranked.results.length ? '' : '未找到匹配的在线字幕',
          info,
          sources: {
            opensubtitles: { ...providerState.opensubtitles },
            shooter: { ...providerState.shooter }
          }
        })
      } else {
        onUpdate({
          sessionId,
          status: 'error',
          results: ranked.results,
          message: '在线字幕搜索失败，请检查网络连接后重试',
          info,
          sources: {
            opensubtitles: { ...providerState.opensubtitles },
            shooter: { ...providerState.shooter }
          }
        })
      }
    }

    const runOsQuery = async (lang, queryInfo) => {
      const enc = encodeURIComponent
      let url = `${OS_SEARCH_API}/query-${enc(queryInfo.query)}`
      if (queryInfo.season && queryInfo.episode) {
        url += `/season-${queryInfo.season}/episode-${queryInfo.episode}`
      } else if (queryInfo.episode) {
        url += `/episode-${queryInfo.episode}`
      } else if (queryInfo.season) {
        url += `/season-${queryInfo.season}`
      }
      url += `/sublanguageid-${lang}`
      try {
        const res = await axios.request({
          ...baseConfig,
          method: 'get',
          url,
          headers: { ...BASE_HEADERS, ...(baseConfig.headers || {}) },
          responseType: 'json',
          timeout: this.timeoutMs,
          signal: timeoutSignal(this.timeoutMs),
          maxContentLength: 6 * 1024 * 1024
        })
        if (!isCurrent()) return
        providerState.opensubtitles.ok = true
        const items = Array.isArray(res.data) ? res.data : []
        const candidates = []
        for (const item of items) {
          const cand = this._candidateFromOs(item, { queryLang: lang, hashQuery: false })
          if (cand) candidates.push(cand)
        }
        const added = addCandidates(candidates)
        providerState.opensubtitles.pending--
        if (added > 0) emitPartial()
        finalizeIfDone()
      } catch (err) {
        if (!isCurrent()) return
        providerState.opensubtitles.pending--
        if (!providerState.opensubtitles.error) providerState.opensubtitles.error = friendlyNetError(err)
        this.logger?.warn?.(`[Lerxu] OpenSubtitles 搜索失败(${lang}):`, err && err.message ? err.message : err)
        finalizeIfDone()
      }
    }

    const runOsHashQuery = async (osdbHash, size) => {
      const url = `${OS_SEARCH_API}/moviehash-${osdbHash}/moviebytesize-${size}`
      try {
        const res = await axios.request({
          ...baseConfig,
          method: 'get',
          url,
          headers: { ...BASE_HEADERS, ...(baseConfig.headers || {}) },
          responseType: 'json',
          timeout: this.timeoutMs,
          signal: timeoutSignal(this.timeoutMs),
          maxContentLength: 6 * 1024 * 1024
        })
        if (!isCurrent()) return
        providerState.opensubtitles.ok = true
        const items = Array.isArray(res.data) ? res.data : []
        const candidates = []
        for (const item of items) {
          const langMeta = openSubtitlesLang(item.SubLanguageID)
          if (langMeta.language !== 'zh-Hans' && langMeta.language !== 'zh-Hant' && langMeta.language !== 'en') continue
          const cand = this._candidateFromOs(item, { queryLang: item.SubLanguageID, hashQuery: true })
          if (cand) candidates.push(cand)
        }
        const added = addCandidates(candidates)
        providerState.opensubtitles.pending--
        if (added > 0) emitPartial()
        finalizeIfDone()
      } catch (err) {
        if (!isCurrent()) return
        providerState.opensubtitles.pending--
        if (!providerState.opensubtitles.error) providerState.opensubtitles.error = friendlyNetError(err)
        this.logger?.warn?.('[Lerxu] OpenSubtitles 指纹搜索失败:', err && err.message ? err.message : err)
        finalizeIfDone()
      }
    }

    const runShooter = async (hash, langParam, pathinfo) => {
      try {
        const form = new URLSearchParams({
          filehash: hash,
          pathinfo,
          format: 'json',
          lang: langParam
        }).toString()
        const res = await axios.request({
          ...baseConfig,
          method: 'post',
          url: SHOOTER_API,
          data: form,
          headers: {
            ...BASE_HEADERS,
            ...(baseConfig.headers || {}),
            'Content-Type': 'application/x-www-form-urlencoded',
            Referer: 'https://www.shooter.cn/'
          },
          responseType: 'arraybuffer',
          timeout: this.timeoutMs,
          signal: timeoutSignal(this.timeoutMs),
          maxContentLength: 6 * 1024 * 1024,
          maxBodyLength: 1024 * 1024
        })
        if (!isCurrent()) return
        const buf = Buffer.from(res.data || [])
        let list = []
        const isNone = buf.length === 0 || (buf.length <= 4 && buf.includes(0xff))
        if (!isNone) {
          const text = buf.toString('utf8').replace(/^\uFEFF/, '').trim()
          if (text && text !== '[]') {
            try {
              const parsed = JSON.parse(text)
              if (Array.isArray(parsed)) list = parsed
            } catch (_) {
              this.logger?.warn?.('[Lerxu] 射手网返回了无法解析的内容')
            }
          }
        }
        providerState.shooter.ok = true
        const candidates = []
        for (const item of list) {
          for (const cand of this._candidatesFromShooter(item, { info, langParam })) {
            candidates.push(cand)
          }
        }
        const added = addCandidates(candidates)
        providerState.shooter.pending--
        if (added > 0) emitPartial()
        finalizeIfDone()
      } catch (err) {
        if (!isCurrent()) return
        providerState.shooter.pending--
        if (!providerState.shooter.error) providerState.shooter.error = friendlyNetError(err)
        this.logger?.warn?.(`[Lerxu] 射手网搜索失败(${langParam}):`, err && err.message ? err.message : err)
        finalizeIfDone()
      }
    }

    // 不依赖文件哈希的全文检索立刻并发发出（简体 / 繁体 / 中英双语 / 英文）
    providerState.opensubtitles.pending = OS_QUERY_LANGS.length + 1 // 4 个语言查询 + 指纹
    const queryPromise = Promise.all(OS_QUERY_LANGS.map((lang) => runOsQuery(lang, info)))

    // 中文 / 日文 / 韩文片名：额外按正式别名（如 我独自升级 → Solo Leveling）补搜一轮，
    // 否则 OpenSubtitles 对中文查询词基本召回不到正确的英文字幕条目。
    if (info.title && info.title.length >= 2 && /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/.test(info.title)) {
      aliasPending = 1
      this._lookupTitleAliases(info.title, controller.signal).then((aliases) => {
        if (!isCurrent()) return
        const usable = Array.isArray(aliases) ? aliases.filter((a) => typeof a === 'string' && a.trim()) : []
        if (usable.length) {
          info.aliases = usable.map((a) => a.trim())
          const aliasQueries = info.aliases.map((alias) => ({ ...info, query: alias }))
          providerState.opensubtitles.pending += aliasQueries.length * OS_QUERY_LANGS.length
          aliasPending = 0
          emitPartial()
          for (const aliasInfo of aliasQueries) {
            for (const lang of OS_QUERY_LANGS) runOsQuery(lang, aliasInfo)
          }
        } else {
          aliasPending = 0
        }
        finalizeIfDone()
      }).catch((err) => {
        if (!isCurrent()) return
        aliasPending = 0
        this.logger?.warn?.('[Lerxu] 字幕片名别名解析失败:', err && err.message ? err.message : err)
        finalizeIfDone()
      })
    }

    // 文件指纹算完后再并发发出指纹精确查询（OpenSubtitles + 射手网）
    this._hashesFor(filePath, fileSize).then((hashes) => {
      if (!isCurrent()) return
      if (hashes.osdbHash) {
        runOsHashQuery(hashes.osdbHash, hashes.size || fileSize)
      } else {
        providerState.opensubtitles.pending--
      }
      if (hashes.shooterHash) {
        providerState.shooter.pending = 2
        const pathinfo = basename(name)
        runShooter(hashes.shooterHash, 'Chn', pathinfo)
        runShooter(hashes.shooterHash, 'Eng', pathinfo)
      }
      finalizeIfDone()
    }).catch((err) => {
      if (!isCurrent()) return
      providerState.opensubtitles.pending--
      this.logger?.warn?.('[Lerxu] 字幕指纹计算失败:', err && err.message ? err.message : err)
      finalizeIfDone()
    })

    queryPromise.catch(() => {})
  }

  _candidateFromOs (item, { queryLang, hashQuery }) {
    if (!item || typeof item !== 'object') return null
    const format = `${item.SubFormat || ''}`.toLowerCase()
    if (format && !SUPPORTED_FORMATS.has(format)) return null
    const url = `${item.SubDownloadLink || ''}`
    if (!/^https?:\/\//i.test(url)) return null
    const langMeta = openSubtitlesLang(item.SubLanguageID || queryLang)
    const id = item.IDSubtitleFile || createHash('md5').update(url).digest('hex')
    const releaseName = cleanDisplayText(item.MovieReleaseName || '')
    const fileName = cleanDisplayText(item.SubFileName || '')
    const movieName = cleanDisplayText(item.MovieName || item.MovieNameEng || '')
    const matchedByText = `${item.MatchedBy || ''}`.toLowerCase()
    const hashMatch = !!hashQuery || matchedByText.includes('hash') || matchedByText.includes('moviehash')
    let displayTitle = releaseName || fileName || movieName
    if (!displayTitle && movieName) displayTitle = `${movieName}${item.MovieYear ? ` (${item.MovieYear})` : ''}`
    return {
      key: `os-${id}`,
      provider: 'opensubtitles',
      providerLabel: 'OpenSubtitles',
      language: langMeta.language,
      langLabel: langMeta.langLabel,
      displayTitle,
      fileName,
      releaseName,
      movieName,
      movieNameEng: cleanDisplayText(item.MovieNameEng || ''),
      movieYear: Number(item.MovieYear) || 0,
      season: Number(item.SeriesSeason) || 0,
      episode: Number(item.SeriesEpisode) || 0,
      format: format || 'srt',
      downloads: Number(item.SubDownloadsCnt) || 0,
      rating: Number(item.Score) || 0,
      movieKind: cleanDisplayText(item.MovieKind || '').toLowerCase(),
      subBad: Number(item.SubBad) || 0,
      trusted: Number(item.SubFromTrusted) || 0,
      autoTranslation: Number(item.SubAutoTranslation) || 0,
      subSumCD: Number(item.SubSumCD) || 0,
      idMovie: `${item.IDMovie || ''}`,
      imdbId: `${item.IDMovieImdb || item.SeriesIMDBParent || ''}`,
      hashMatch,
      matchedBy: hashMatch ? 'moviehash' : 'fulltext',
      downloadUrl: url
    }
  }

  _candidatesFromShooter (item, { info, langParam }) {
    const out = []
    if (!item || typeof item !== 'object' || !Array.isArray(item.Files)) return out
    const desc = cleanDisplayText(item.Desc || '')
    const fallbackTitle = info && info.title
      ? `${info.title}${info.year ? ` (${info.year})` : ''}${info.season && info.episode ? ` S${String(info.season).padStart(2, '0')}E${String(info.episode).padStart(2, '0')}` : ''}`
      : '射手网字幕'
    for (const file of item.Files) {
      const url = `${file && file.Link ? file.Link : ''}`
      if (!/^https?:\/\//i.test(url)) continue
      let ext = `${file && file.Ext ? file.Ext : ''}`.toLowerCase().replace(/^\./, '')
      if (!ext) {
        const m = url.split('?')[0].match(/\.([a-z0-9]{2,4})$/i)
        ext = m ? m[1].toLowerCase() : ''
      }
      if (!SUPPORTED_FORMATS.has(ext)) continue
      const langMeta = shooterLang(langParam, `${desc} ${url}`)
      let fileName = ''
      try {
        fileName = decodeURIComponent(new URL(url).pathname.split('/').pop() || '')
      } catch (_) {}
      const key = `sh-${createHash('md5').update(url).digest('hex').slice(0, 16)}`
      out.push({
        key,
        provider: 'shooter',
        providerLabel: '射手网',
        language: langMeta.language,
        langLabel: langMeta.langLabel,
        displayTitle: desc || (fileName ? cleanDisplayText(fileName) : `${fallbackTitle} ${ext.toUpperCase()}`),
        fileName: fileName || `${fallbackTitle}.${ext}`,
        desc,
        format: ext,
        downloads: 0,
        rating: 0,
        hashMatch: true,
        matchedBy: 'shooter-hash',
        downloadUrl: url
      })
    }
    return out
  }

  /** 下载候选字幕 → 解压/解码/转 WebVTT → 返回给播放器渲染 */
  async load (sessionId, id) {
    const session = this.sessions.get(`${sessionId || ''}`)
    const cand = session && session.candidates.get(`${id || ''}`)
    if (!cand) return { ok: false, error: '字幕候选已失效，请重新搜索' }
    const cacheKey = `${cand.downloadUrl}`
    const cached = this.downloadCache.get(cacheKey)
    if (cached) return { ok: true, subtitle: { ...cached } }
    try {
      const baseConfig = this._baseConfig()
      const headers = { ...BASE_HEADERS, ...(baseConfig.headers || {}) }
      if (cand.provider === 'shooter') headers.Referer = 'https://www.shooter.cn/'
      const res = await axios.request({
        ...baseConfig,
        method: 'get',
        url: cand.downloadUrl,
        headers,
        responseType: 'arraybuffer',
        timeout: 15000,
        signal: AbortSignal.timeout(15000),
        maxContentLength: MAX_DOWNLOAD_BYTES,
        maxBodyLength: MAX_DOWNLOAD_BYTES
      })
      let buf = Buffer.from(res.data || [])
      if (buf.length >= 2 && buf[0] === 0x1f && buf[1] === 0x8b) {
        buf = gunzipSync(buf)
      }
      if (buf.length >= 4 && buf[0] === 0x50 && buf[1] === 0x4b) {
        return { ok: false, error: '该字幕为压缩包格式，暂不支持' }
      }
      const converted = convertSubtitleBuffer(buf, cand.format)
      const subtitle = {
        name: cand.fileName || cand.displayTitle || '在线字幕',
        lang: cand.langLabel || '未知语言',
        language: cand.language || '',
        format: converted.format,
        encoding: converted.encoding,
        content: converted.vtt
      }
      this.downloadCache.set(cacheKey, subtitle)
      if (this.downloadCache.size > 40) {
        const first = this.downloadCache.keys().next().value
        this.downloadCache.delete(first)
      }
      return { ok: true, subtitle: { ...subtitle } }
    } catch (err) {
      const msg = friendlyNetError(err)
      this.logger?.warn?.('[Lerxu] 在线字幕下载失败:', err && err.message ? err.message : err)
      return { ok: false, error: `字幕加载失败（${msg}）` }
    }
  }
}
