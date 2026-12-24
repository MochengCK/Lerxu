/**
 * B 站弹幕：按 cid 拉取 XML、转 ASS，按需合并进视频，并为内置播放器提供弹幕事件。
 *
 * · 勾选「下载弹幕」不合并 → 原始 `<视频名>.danmaku.xml` 留在视频同目录；
 * · 勾选「合并进视频」→ 视频使用 Matroska（MKV）容器：交给媒体引擎（zuvrust）
 *   把 ASS 作为 `S_TEXT/ASS` 软字幕并入视频，播放器（libass / VLC / mpv / PotPlayer）
 *   据此还原 B 站式滚动、顶部、底部弹幕与颜色字号；MP4 的 `tx3g` 只能装静态纯文本，
 *   无法滚动，所以合并弹幕时容器固定为 MKV。成功后原始 XML / 临时 ASS / 临时产物
 *   全部删除，只在应用数据缓存里留一份 ASS（供内置播放器显示弹幕，不污染下载目录）。
 * 进度按阶段回调：`download`（拉取 XML）→ `prepare`（生成 ASS）→
 * `mux`（引擎合并，带 percent）→ `done`。
 */
import { createHash } from 'node:crypto'
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  statSync,
  unlinkSync,
  utimesSync,
  writeFileSync
} from 'node:fs'
import { basename, dirname, extname, join, resolve } from 'node:path'
import { mediaEngineService } from '../engine/MediaEngineService'
import logger from './LogManager'

const PLAY_RES_X = 1920
const PLAY_RES_Y = 1080
const DEFAULT_FONT_SIZE = 25
const SCROLL_DURATION = 5
const FIXED_DURATION = 4

const processed = new Set()
const inflight = new Map()

function decodeXmlText (raw) {
  return `${raw || ''}`
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, num) => String.fromCodePoint(Number(num)))
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
}

function formatAssTime (seconds) {
  const totalCs = Math.max(0, Math.round(Number(seconds) * 100))
  const cs = totalCs % 100
  const totalSec = Math.floor(totalCs / 100)
  const s = totalSec % 60
  const m = Math.floor(totalSec / 60) % 60
  const h = Math.floor(totalSec / 3600)
  const pad = (n, w = 2) => `${n}`.padStart(w, '0')
  return `${h}:${pad(m)}:${pad(s)}.${pad(cs)}`
}

function parseAssTime (raw) {
  const parts = `${raw || ''}`.trim().split(':')
  if (parts.length !== 3) return NaN
  const h = Number(parts[0])
  const m = Number(parts[1])
  const s = Number(parts[2])
  if (!Number.isFinite(h) || !Number.isFinite(m) || !Number.isFinite(s)) return NaN
  return h * 3600 + m * 60 + s
}

function rgbNumberToHex (value) {
  const n = Math.max(0, Math.min(0xFFFFFF, Number(value) || 0xFFFFFF))
  return `#${n.toString(16).toUpperCase().padStart(6, '0')}`
}

/** ASS 颜色是 `&HBBGGRR&`（BGR）→ `#RRGGBB` */
function bgrToHex (raw) {
  const h = `${raw || ''}`.replace(/&/g, '').toUpperCase()
  const padded = h.length >= 6 ? h.slice(-6) : h.padStart(6, '0')
  const b = padded.slice(0, 2)
  const g = padded.slice(2, 4)
  const r = padded.slice(4, 6)
  return `#${r}${g}${b}`
}

function assColor (decimalColor) {
  const n = Math.max(0, Math.min(0xFFFFFF, Number(decimalColor) || 0xFFFFFF))
  // B 站弹幕颜色是 0xRRGGBB，ASS 覆盖码是 &HBBGGRR&
  const r = (n >> 16) & 0xFF
  const g = (n >> 8) & 0xFF
  const b = n & 0xFF
  const hex = (v) => v.toString(16).toUpperCase().padStart(2, '0')
  return `&H${hex(b)}${hex(g)}${hex(r)}&`
}

function escapeAssText (raw) {
  return decodeXmlText(raw)
    .replace(/\r?\n/g, '\\N')
    .replace(/\{/g, '｛')
    .replace(/\}/g, '｝')
    .trim()
}

function parseDanmakuEntries (xml) {
  const entries = []
  const re = /<d\s+p="([^"]*)"[^>]*>([\s\S]*?)<\/d>/g
  let match
  while ((match = re.exec(`${xml || ''}`))) {
    const p = `${match[1] || ''}`.split(',')
    const time = Number(p[0])
    const mode = Number(p[1]) || 1
    const fontSize = Math.max(12, Math.min(64, Number(p[2]) || DEFAULT_FONT_SIZE))
    const color = Number(p[3]) || 0xFFFFFF
    const text = escapeAssText(match[2])
    if (!Number.isFinite(time) || time < 0 || !text) continue
    entries.push({ time, mode, fontSize, color, text })
  }
  entries.sort((a, b) => a.time - b.time)
  return entries
}

/** 把 B 站弹幕 XML 解析成 ASS 文本（返回 { ass, count }）。 */
export function buildAssFromDanmakuXml (xml) {
  const entries = parseDanmakuEntries(xml)
  const header = [
    '[Script Info]',
    'Title: Bilibili Danmaku',
    'ScriptType: v4.00+',
    `PlayResX: ${PLAY_RES_X}`,
    `PlayResY: ${PLAY_RES_Y}`,
    'WrapStyle: 2',
    'ScaledBorderAndShadow: yes',
    '',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    'Style: Danmaku,Arial,25,&H00FFFFFF,&H00FFFFFF,&H00000000,&H80000000,0,0,0,0,100,100,0,0,1,2,1,7,0,0,0,1',
    '',
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text'
  ]
  const lines = []
  let lane = 0
  entries.forEach((item) => {
    const start = item.time
    const colorTag = `\\c${assColor(item.color)}`
    const scaleTag = item.fontSize !== DEFAULT_FONT_SIZE ? `\\fs${item.fontSize}` : ''
    let end = start + SCROLL_DURATION
    let text = ''
    if (item.mode === 4) {
      end = start + FIXED_DURATION
      text = `{\\an2\\pos(960,1040)${colorTag}${scaleTag}}${item.text}`
    } else if (item.mode === 5) {
      end = start + FIXED_DURATION
      text = `{\\an8\\pos(960,40)${colorTag}${scaleTag}}${item.text}`
    } else if (item.mode === 6) {
      end = start + SCROLL_DURATION
      const y = 70 + (lane % 14) * 56
      lane += 1
      text = `{\\move(-600,${y},1980,${y})${colorTag}${scaleTag}}${item.text}`
    } else {
      end = start + SCROLL_DURATION
      const y = 70 + (lane % 14) * 56
      lane += 1
      text = `{\\move(1980,${y},-600,${y})${colorTag}${scaleTag}}${item.text}`
    }
    lines.push(`Dialogue: 0,${formatAssTime(start)},${formatAssTime(end)},Danmaku,,0,0,0,,${text}`)
  })
  return {
    ass: `${header.join('\n')}\n${lines.join('\n')}\n`,
    count: entries.length
  }
}

/**
 * 把 B 站弹幕 XML 直接解析成播放器用的弹幕事件（不经过 ASS）。
 * 每条事件：`{ start, end, text, color, size, x1, y1, x2, y2, an }`（秒与 1920×1080 坐标）。
 */
export function buildEventsFromDanmakuXml (xml) {
  const entries = parseDanmakuEntries(xml)
  const events = []
  let lane = 0
  entries.forEach((item) => {
    const start = item.time
    const color = rgbNumberToHex(item.color)
    let event
    if (item.mode === 4) {
      event = { start, end: start + FIXED_DURATION, x1: 960, y1: 1040, x2: 960, y2: 1040, an: 2 }
    } else if (item.mode === 5) {
      event = { start, end: start + FIXED_DURATION, x1: 960, y1: 40, x2: 960, y2: 40, an: 8 }
    } else if (item.mode === 6) {
      const y = 70 + (lane % 14) * 56
      lane += 1
      event = { start, end: start + SCROLL_DURATION, x1: -600, y1: y, x2: 1980, y2: y, an: 7 }
    } else {
      const y = 70 + (lane % 14) * 56
      lane += 1
      event = { start, end: start + SCROLL_DURATION, x1: 1980, y1: y, x2: -600, y2: y, an: 7 }
    }
    events.push({
      ...event,
      text: item.text.replace(/\\N/g, ' '),
      color,
      size: item.fontSize
    })
  })
  events.sort((a, b) => a.start - b.start)
  return { resX: PLAY_RES_X, resY: PLAY_RES_Y, events }
}

/**
 * 把 ASS 文本解析成播放器用的弹幕事件。
 * 支持 \move / \pos / \an / \fs / \c(&HBBGGRR&)，其余覆盖标签忽略；默认样式按左上对齐。
 */
export function parseAssToEvents (assText) {
  let resX = PLAY_RES_X
  let resY = PLAY_RES_Y
  const events = []
  let inEvents = false
  for (const rawLine of `${assText || ''}`.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line) continue
    const section = /^\[(.+)\]$/.exec(line)
    if (section) {
      inEvents = /^events$/i.test(section[1].trim())
      continue
    }
    const resXMatch = /^PlayResX\s*:\s*(\d+)/i.exec(line)
    if (resXMatch) {
      resX = Number(resXMatch[1]) || resX
      continue
    }
    const resYMatch = /^PlayResY\s*:\s*(\d+)/i.exec(line)
    if (resYMatch) {
      resY = Number(resYMatch[1]) || resY
      continue
    }
    if (!inEvents || !/^Dialogue\s*:/i.test(line)) continue
    const body = line.replace(/^Dialogue\s*:\s*/i, '')
    const parts = body.split(',')
    if (parts.length < 10) continue
    const start = parseAssTime(parts[1])
    const end = parseAssTime(parts[2])
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) continue
    const rawText = parts.slice(9).join(',')
    const tagText = Array.from(rawText.matchAll(/\{([^}]*)\}/g)).map(m => m[1]).join('')
    const plain = rawText
      .replace(/\{[^}]*\}/g, '')
      .replace(/\\N/g, ' ')
      .replace(/\\n/g, ' ')
      .replace(/\\h/g, ' ')
      .trim()
    if (!plain) continue
    let an = 7
    let size = DEFAULT_FONT_SIZE
    let color = '#FFFFFF'
    const anMatch = /\\an(\d)/.exec(tagText)
    if (anMatch) an = Number(anMatch[1]) || an
    const fsMatch = /\\fs(\d+(?:\.\d+)?)/.exec(tagText)
    if (fsMatch) size = Number(fsMatch[1]) || size
    const colorMatch = /\\(?:1?c)&H([0-9A-Fa-f]+)&?/.exec(tagText)
    if (colorMatch) color = bgrToHex(colorMatch[1])
    const moveMatch = /\\move\(\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)/.exec(tagText)
    const posMatch = /\\pos\(\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*\)/.exec(tagText)
    let x1
    let y1
    let x2
    let y2
    if (moveMatch) {
      x1 = Number(moveMatch[1])
      y1 = Number(moveMatch[2])
      x2 = Number(moveMatch[3])
      y2 = Number(moveMatch[4])
    } else if (posMatch) {
      x1 = x2 = Number(posMatch[1])
      y1 = y2 = Number(posMatch[2])
    } else {
      // 普通对话字幕：默认底部居中（ASS 默认对齐 2）
      x1 = x2 = resX / 2
      y1 = y2 = resY
      if (!anMatch) an = 2
    }
    events.push({ start, end, text: plain, color, size, x1, y1, x2, y2, an })
  }
  events.sort((a, b) => a.start - b.start)
  return { resX, resY, events }
}

function danmakuCacheKey (filePath) {
  const key = process.platform === 'win32' ? `${filePath}`.toLowerCase() : `${filePath}`
  return createHash('sha1').update(key).digest('hex')
}

function saveDanmakuCache (cacheDir, filePath, assText) {
  if (!cacheDir || !filePath || !assText) return ''
  try {
    const dir = resolve(`${cacheDir}`)
    mkdirSync(dir, { recursive: true })
    const file = join(dir, `${danmakuCacheKey(resolve(`${filePath}`))}.ass`)
    writeFileSync(file, assText, 'utf8')
    return file
  } catch (err) {
    logger.warn('[Lerxu] Failed to cache danmaku:', err && err.message ? err.message : err)
    return ''
  }
}

/**
 * 给播放器找这条视频对应的弹幕：
 * ① 应用数据缓存（合并进视频后留下的 ASS，不污染下载目录）
 * ② 视频同目录的临时 `.danmaku.ass`
 * ③ 视频同目录未合并的 `<视频名>.danmaku.xml`
 */
export function loadDanmakuForVideo (filePath, cacheDir) {
  const target = filePath ? resolve(`${filePath}`) : ''
  if (!target) return null
  const dir = dirname(target)
  const stem = basename(target, extname(target))
  const assCandidates = []
  if (cacheDir) {
    assCandidates.push(join(resolve(`${cacheDir}`), `${danmakuCacheKey(target)}.ass`))
  }
  assCandidates.push(join(dir, `${stem}.danmaku.ass`))
  for (const p of assCandidates) {
    if (!existsSync(p)) continue
    try {
      const parsed = parseAssToEvents(readFileSync(p, 'utf8'))
      if (parsed.events.length > 0) return parsed
    } catch (_) {}
  }
  const xmlPath = join(dir, `${stem}.danmaku.xml`)
  if (existsSync(xmlPath)) {
    try {
      const parsed = buildEventsFromDanmakuXml(readFileSync(xmlPath, 'utf8'))
      if (parsed.events.length > 0) return parsed
    } catch (_) {}
  }
  return null
}

async function fetchDanmakuXml (cid, referer) {
  const id = `${cid || ''}`.trim()
  if (!id) throw new Error('缺少弹幕 cid')
  const headers = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    Referer: referer || 'https://www.bilibili.com/'
  }
  const urls = [
    `https://api.bilibili.com/x/v1/dm/list.so?oid=${encodeURIComponent(id)}`,
    `https://comment.bilibili.com/${encodeURIComponent(id)}.xml`
  ]
  let lastError = null
  for (const url of urls) {
    try {
      const options = { headers }
      if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
        options.signal = AbortSignal.timeout(15000)
      }
      const res = await fetch(url, options)
      if (!res.ok) {
        lastError = new Error(`HTTP ${res.status}`)
        continue
      }
      const text = await res.text()
      if (text && (text.includes('<d ') || text.includes('<i>'))) {
        return text
      }
      lastError = new Error('弹幕接口返回空内容')
    } catch (err) {
      lastError = err
    }
  }
  throw lastError || new Error('弹幕下载失败')
}

/**
 * 给已完成（或已合并）的视频落弹幕：按需合并进视频，并清理所有中间文件。
 * @param {{ filePath: string, danmaku: { cid: string, merge?: boolean, referer?: string }, cacheDir?: string, onProgress?: Function }} payload
 */
export async function applyBiliDanmaku ({ filePath, danmaku, cacheDir = '', onProgress = null } = {}) {
  const target = filePath ? resolve(`${filePath}`) : ''
  const cid = danmaku && danmaku.cid ? `${danmaku.cid}`.trim() : ''
  if (!target || !cid) {
    return { ok: false, error: '缺少弹幕参数' }
  }
  if (!existsSync(target)) {
    return { ok: false, error: '视频文件不存在' }
  }
  const merge = !!(danmaku && danmaku.merge)
  const key = `${target}|${cid}|${merge ? 'merge' : 'raw'}`
  if (processed.has(key)) {
    return { ok: true, skipped: true }
  }
  if (inflight.has(key)) {
    return inflight.get(key)
  }
  const report = (phase, percent = 0) => {
    try {
      onProgress?.({ phase, percent })
    } catch (_) {}
  }
  const job = (async () => {
    const dir = dirname(target)
    const base = basename(target, extname(target))
    const stem = join(dir, base)
    const xmlPath = `${stem}.danmaku.xml`
    const assPath = `${stem}.danmaku.ass`
    const tempOut = `${stem}.danmaku-merge${extname(target)}`
    let xmlText = ''
    report('download', 0)
    try {
      xmlText = await fetchDanmakuXml(cid, danmaku && danmaku.referer)
    } catch (err) {
      logger.warn('[Lerxu] Failed to fetch danmaku:', err && err.message ? err.message : err)
      return { ok: false, error: err && err.message ? err.message : '弹幕下载失败' }
    }

    if (!merge) {
      try {
        try { mkdirSync(dir, { recursive: true }) } catch (_) {}
        writeFileSync(xmlPath, xmlText, 'utf8')
      } catch (err) {
        return { ok: false, error: err && err.message ? err.message : '弹幕文件保存失败' }
      }
      processed.add(key)
      report('done', 100)
      return { ok: true, merged: false, xmlPath }
    }

    report('prepare', 0)
    const { ass, count } = buildAssFromDanmakuXml(xmlText)
    if (count === 0) {
      // 没有弹幕内容：保留原始 XML，不当成合并失败
      try {
        try { mkdirSync(dir, { recursive: true }) } catch (_) {}
        writeFileSync(xmlPath, xmlText, 'utf8')
      } catch (_) {}
      processed.add(key)
      report('done', 100)
      return { ok: true, merged: false, empty: true, xmlPath }
    }
    try {
      writeFileSync(assPath, ass, 'utf8')
      if (existsSync(tempOut)) {
        try { unlinkSync(tempOut) } catch (_) {}
      }
      const before = statSync(target)
      report('mux', 0)
      await mediaEngineService.mux(tempOut, [target], {
        subtitle: assPath,
        onProgress: (data) => {
          const percent = Number(data && data.percent)
          if (Number.isFinite(percent)) {
            report('mux', Math.max(0, Math.min(100, percent)))
          }
        }
      })
      if (!existsSync(tempOut)) {
        throw new Error('媒体引擎没有产出合并文件')
      }
      // 用合并产物替换原视频（先留备份，任一一步失败都能回滚）
      const backup = `${target}.danmaku-bak`
      if (existsSync(backup)) {
        try { unlinkSync(backup) } catch (_) {}
      }
      renameSync(target, backup)
      try {
        renameSync(tempOut, target)
      } catch (err) {
        try { renameSync(backup, target) } catch (_) {}
        throw err
      }
      try { unlinkSync(backup) } catch (_) {}
      try { utimesSync(target, before.atime, before.mtime) } catch (_) {}
      // 弹幕进视频后落一份 ASS 到应用缓存（内置播放器据此显示滚动弹幕）
      saveDanmakuCache(cacheDir, target, ass)
      // 合并成功：原始弹幕 XML / 临时 ASS / 残留备份一并清掉
      try { unlinkSync(xmlPath) } catch (_) {}
      try { unlinkSync(assPath) } catch (_) {}
      try { if (existsSync(backup)) unlinkSync(backup) } catch (_) {}
      processed.add(key)
      report('done', 100)
      return { ok: true, merged: true, path: target }
    } catch (err) {
      logger.warn('[Lerxu] Failed to merge danmaku:', err && err.message ? err.message : err)
      try { if (existsSync(tempOut)) unlinkSync(tempOut) } catch (_) {}
      // 合并失败：保留原始视频，原始弹幕 XML 落盘（退化为「仅下载弹幕」，可重试）
      try {
        if (!existsSync(xmlPath)) writeFileSync(xmlPath, xmlText, 'utf8')
      } catch (_) {}
      report('error', 0)
      return { ok: false, error: err && err.message ? err.message : '弹幕合并失败' }
    } finally {
      try { unlinkSync(assPath) } catch (_) {}
      try { if (existsSync(tempOut)) unlinkSync(tempOut) } catch (_) {}
    }
  })()
  inflight.set(key, job)
  try {
    return await job
  } finally {
    inflight.delete(key)
  }
}
