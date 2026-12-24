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
import { tmpdir } from 'node:os'
import { mediaEngineService } from '../engine/MediaEngineService'
import logger from './LogManager'

// 弹幕排版坐标系：B 站播放器的弹幕画布按 720p 高度设计（默认字号 25 即 25/720
// 的画面高度），播放器/外部 libass 都按实际画面等比缩放，视觉比例才和 B 站一致。
const PLAY_RES_X = 1280
const PLAY_RES_Y = 720
const DEFAULT_FONT_SIZE = 25
// 滚动速度（720p 坐标系的 px/s）。B 站普通弹幕横穿整屏约 7~8 秒；旧值
// 1920 宽 / 5 秒 ≈ 384px/s（720p 下）明显偏快，用户反馈"太快了"。
const SCROLL_SPEED = 200
// 同轨道前后两条之间的最小像素间隙（避免紧贴/追尾）
const SCROLL_GAP = 40
const FIXED_DURATION = 4.5
const TOP_MARGIN = 8
const BOTTOM_MARGIN = 8
// 轨道高度：默认字号 25 行高约 32px；1080 全屏等比后约 48px，与 B 站行距接近
const LANE_HEIGHT = 32
const LANE_COUNT = Math.floor((PLAY_RES_Y - TOP_MARGIN - BOTTOM_MARGIN) / LANE_HEIGHT)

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

/** 估算一段弹幕文本在给定字号下的像素宽度（CJK 全角按 1em、ASCII 按约 0.56em）。 */
function charAdvance (codePoint, fontSize) {
  if (codePoint === 32) return fontSize * 0.32
  if (codePoint >= 0x1100 && (
    codePoint <= 0x115f ||
    (codePoint >= 0x2e80 && codePoint <= 0xa4cf) ||
    (codePoint >= 0xac00 && codePoint <= 0xd7a3) ||
    (codePoint >= 0xf900 && codePoint <= 0xfaff) ||
    (codePoint >= 0xfe30 && codePoint <= 0xfe6f) ||
    (codePoint >= 0xff00 && codePoint <= 0xff60) ||
    (codePoint >= 0xffe0 && codePoint <= 0xffe6)
  )) {
    return fontSize
  }
  return fontSize * 0.56
}

function estimateTextWidth (text, fontSize) {
  let width = 0
  for (const ch of `${text || ''}`) {
    width += charAdvance(ch.codePointAt(0) || 0, fontSize)
  }
  return Math.max(fontSize, Math.round(width))
}

/**
 * 给弹幕分配轨道与时间轴（与 B 站播放器一致的排版规则）：
 * · 滚动弹幕：从最顶上一行开始往下找第一条已经空出来的轨道（前一条的尾巴
 *   离开右边界后才复用）；横穿速度恒定（SCROLL_SPEED），长弹幕耗时更长；
 * · 顶部弹幕：顶部居中，按出现顺序自上而下堆叠；
 * · 底部弹幕：底部居中，按出现顺序自下而上堆叠。
 * 返回值里的 x1/y1/x2/y2/an 都已是 1280×720 设计坐标。
 */
function layoutDanmaku (entries) {
  const scrollFree = new Array(LANE_COUNT).fill(-Infinity)
  const topFree = new Array(LANE_COUNT).fill(-Infinity)
  const bottomFree = new Array(LANE_COUNT).fill(-Infinity)
  const alloc = (free, start) => {
    for (let i = 0; i < free.length; i++) {
      if (free[i] <= start) return i
    }
    // 轨道全被占满：挤进最早空出来的那条（B 站弹幕密集时也会叠行）
    let lane = 0
    for (let i = 1; i < free.length; i++) {
      if (free[i] < free[lane]) lane = i
    }
    return lane
  }
  const items = []
  for (const item of entries) {
    const start = item.time
    const size = Math.max(12, Math.min(64, item.fontSize || DEFAULT_FONT_SIZE))
    if (item.mode === 4) {
      const lane = alloc(bottomFree, start)
      bottomFree[lane] = start + FIXED_DURATION + 0.1
      const y = PLAY_RES_Y - BOTTOM_MARGIN - lane * LANE_HEIGHT
      items.push({
        start, end: start + FIXED_DURATION, mode: 4, size, color: item.color, text: item.text,
        an: 2, x1: PLAY_RES_X / 2, y1: y, x2: PLAY_RES_X / 2, y2: y
      })
    } else if (item.mode === 5) {
      const lane = alloc(topFree, start)
      topFree[lane] = start + FIXED_DURATION + 0.1
      const y = TOP_MARGIN + lane * LANE_HEIGHT
      items.push({
        start, end: start + FIXED_DURATION, mode: 5, size, color: item.color, text: item.text,
        an: 8, x1: PLAY_RES_X / 2, y1: y, x2: PLAY_RES_X / 2, y2: y
      })
    } else {
      const reverse = item.mode === 6
      const width = estimateTextWidth(item.text, size)
      const duration = Math.max(2.5, (PLAY_RES_X + width) / SCROLL_SPEED)
      const lane = alloc(scrollFree, start)
      scrollFree[lane] = start + (width + SCROLL_GAP) / SCROLL_SPEED + 0.05
      const y = TOP_MARGIN + lane * LANE_HEIGHT
      items.push({
        start, end: start + duration, mode: reverse ? 6 : 1, size, color: item.color, text: item.text,
        an: 7,
        x1: reverse ? -width : PLAY_RES_X,
        y1: y,
        x2: reverse ? PLAY_RES_X : -width,
        y2: y
      })
    }
  }
  return items
}

/** 把排版后的弹幕条目渲染成 ASS 文本（`layoutDanmaku` 的产物 → 文件内容）。 */
function renderAss (entries) {
  const items = layoutDanmaku(entries)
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
    // Outline 由 2 降到 1.1（720p 设计稿下约 1.1px，1080p 等比约 1.65px）：
    // 2px 描边在亮色/浅色画面里显得又黑又粗；Shadow 保留极轻的一档增加可读性。
    `Style: Danmaku,Arial,${DEFAULT_FONT_SIZE},&H00FFFFFF,&H00FFFFFF,&H00000000,&H80000000,0,0,0,0,100,100,0,0,1,1.1,0.5,7,0,0,0,1`,
    '',
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text'
  ]
  const lines = items.map((item) => {
    const colorTag = `\\c${assColor(item.color)}`
    const scaleTag = item.size !== DEFAULT_FONT_SIZE ? `\\fs${item.size}` : ''
    let text = ''
    if (item.an === 2) {
      text = `{\\an2\\pos(${item.x1},${item.y1})${colorTag}${scaleTag}}${item.text}`
    } else if (item.an === 8) {
      text = `{\\an8\\pos(${item.x1},${item.y1})${colorTag}${scaleTag}}${item.text}`
    } else {
      text = `{\\an7\\move(${item.x1},${item.y1},${item.x2},${item.y2})${colorTag}${scaleTag}}${item.text}`
    }
    return `Dialogue: 0,${formatAssTime(item.start)},${formatAssTime(item.end)},Danmaku,,0,0,0,,${text}`
  })
  return {
    ass: `${header.join('\n')}\n${lines.join('\n')}\n`,
    count: entries.length
  }
}

/** 把 B 站弹幕 XML 解析成 ASS 文本（返回 { ass, count }）。 */
export function buildAssFromDanmakuXml (xml) {
  return renderAss(parseDanmakuEntries(xml))
}

/** `#RRGGBB` → B 站/ASS 用的十进制 0xRRGGBB。 */
function hexToRgbNumber (hex) {
  const raw = `${hex || ''}`.replace(/^#/, '')
  const n = parseInt(raw.length >= 6 ? raw.slice(0, 6) : raw.padEnd(6, '0'), 16)
  return Number.isFinite(n) ? n : 0xFFFFFF
}

/**
 * 旧版排版（1920×1080、5 秒横穿、轨道随手轮转）的 ASS 按当前排版（720p 设计稿、
 * 恒速滚动、轨道避让）重新生成一份。用于升级已合并视频里的弹幕字幕轨。
 */
export function relayoutAssText (assText) {
  const parsed = parseAssToEvents(assText)
  const entries = parsed.events.map((ev) => {
    const moving = ev.x1 !== ev.x2
    let mode = 1
    if (!moving) {
      mode = (ev.an === 1 || ev.an === 2 || ev.an === 3) ? 4 : 5
    } else if (ev.x2 > ev.x1) {
      mode = 6
    }
    return {
      time: ev.start,
      mode,
      fontSize: ev.size,
      color: hexToRgbNumber(ev.color),
      text: ev.text
    }
  })
  entries.sort((a, b) => a.time - b.time)
  return renderAss(entries)
}

/**
 * 把 B 站弹幕 XML 直接解析成播放器用的弹幕事件（不经过 ASS）。
 * 每条事件：`{ start, end, text, color, size, x1, y1, x2, y2, an }`（秒与 1280×720 坐标）。
 */
export function buildEventsFromDanmakuXml (xml) {
  const entries = parseDanmakuEntries(xml)
  const items = layoutDanmaku(entries)
  const events = items.map(item => ({
    start: item.start,
    end: item.end,
    text: item.text.replace(/\\N/g, ' '),
    color: rgbNumberToHex(item.color),
    size: item.size,
    x1: item.x1,
    y1: item.y1,
    x2: item.x2,
    y2: item.y2,
    an: item.an
  }))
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

// ── 弹幕预取缓存 ───────────────────────────────────────────────────────────
// 任务创建时就开始按 cid 拉 XML 并排好 ASS；下载结束时（合并/收尾前）直接命中，
// 不再让"合并"卡在等待接口和排版上 —— 弹幕合并几乎无感。
const DANMAKU_CACHE_LIMIT = 32
const danmakuCache = new Map() // cid → { xmlText, ass, count, at }
const danmakuInflight = new Map() // cid → Promise<entry>

function rememberDanmaku (cid, xmlText) {
  const built = buildAssFromDanmakuXml(xmlText)
  const entry = { xmlText, ass: built.ass, count: built.count, at: Date.now() }
  danmakuCache.set(cid, entry)
  if (danmakuCache.size > DANMAKU_CACHE_LIMIT) {
    let oldestKey = ''
    let oldestAt = Infinity
    for (const [key, value] of danmakuCache.entries()) {
      if (value && value.at < oldestAt) {
        oldestAt = value.at
        oldestKey = key
      }
    }
    if (oldestKey) danmakuCache.delete(oldestKey)
  }
  return entry
}

/** 取弹幕 XML + 排版后的 ASS：命中缓存直接返回，未命中则拉取并缓存（同 cid 并发去重）。 */
async function getDanmakuEntry (cid, referer) {
  const id = `${cid || ''}`.trim()
  if (!id) throw new Error('缺少弹幕 cid')
  const hit = danmakuCache.get(id)
  if (hit) return hit
  const pending = danmakuInflight.get(id)
  if (pending) return pending
  const job = (async () => {
    const xmlText = await fetchDanmakuXml(id, referer)
    return rememberDanmaku(id, xmlText)
  })()
  danmakuInflight.set(id, job)
  try {
    return await job
  } finally {
    danmakuInflight.delete(id)
  }
}

/** 预取弹幕（任务创建/开始下载时调用；失败不影响下载，之后合并时会重试）。 */
export async function prefetchBiliDanmaku ({ cid, referer } = {}) {
  const id = `${cid || ''}`.trim()
  if (!id) return { ok: false, error: '缺少弹幕 cid' }
  try {
    const entry = await getDanmakuEntry(id, referer)
    return { ok: true, count: entry.count }
  } catch (err) {
    return { ok: false, error: err && err.message ? err.message : '弹幕下载失败' }
  }
}

/**
 * 给已完成（或已合并）的视频落弹幕：按需合并进视频，并清理所有中间文件。
 *
 * 用于没有「音视频合并」这一步的单条任务（弹幕合并单独作为合并阶段执行），
 * 以及只下载弹幕（不合并）的情况。B 站 DASH 音视频合并走
 * `prepareBiliDanmaku` + mux `subtitle` + `finalizeBiliDanmaku`，弹幕与音视频
 * 同一次 mux、共用一份合并进度。
 *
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
    // 合并弹幕固定产出 MKV（ASS 才能滚动）；原本不是 .mkv 的单条视频直接一步
    // 合并到这个 .mkv 里，不再先换封装一次、再带字幕合并一次（省掉一整遍读写）。
    let outputTarget = target
    let mergeExt = extname(target).toLowerCase()
    if (merge && mergeExt !== '.mkv') {
      let candidate = join(dir, `${base}.mkv`)
      let n = 1
      while (existsSync(candidate) && resolve(candidate) !== resolve(target)) {
        candidate = join(dir, `${base} (${n}).mkv`)
        n++
      }
      outputTarget = candidate
      mergeExt = '.mkv'
    }
    const tempOut = `${stem}.danmaku-merge${mergeExt}`
    let entry = null
    report('download', 0)
    try {
      // 预取命中时这里只是取内存里的 XML + ASS，不再等网络
      entry = await getDanmakuEntry(cid, danmaku && danmaku.referer)
    } catch (err) {
      logger.warn('[Lerxu] Failed to fetch danmaku:', err && err.message ? err.message : err)
      return { ok: false, error: err && err.message ? err.message : '弹幕下载失败' }
    }
    const xmlText = entry.xmlText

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
    const { ass, count } = entry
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
      const replaced = resolve(outputTarget) === resolve(target)
      if (replaced) {
        // 用合并产物替换原视频（先留备份，任一步失败都能回滚）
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
      } else {
        // 输出成新的 .mkv，再删掉原视频（如 .mp4）
        if (existsSync(outputTarget)) {
          try { unlinkSync(outputTarget) } catch (_) {}
        }
        renameSync(tempOut, outputTarget)
        try { unlinkSync(target) } catch (_) {}
        try {
          const xf = `${target}.xfer`
          if (existsSync(xf)) unlinkSync(xf)
        } catch (_) {}
      }
      try { utimesSync(outputTarget, before.atime, before.mtime) } catch (_) {}
      // 弹幕进视频后落一份 ASS 到应用缓存（内置播放器据此显示滚动弹幕）
      saveDanmakuCache(cacheDir, outputTarget, ass)
      // 合并成功：原始弹幕 XML / 临时 ASS / 残留备份一并清掉
      try { unlinkSync(xmlPath) } catch (_) {}
      try { unlinkSync(assPath) } catch (_) {}
      try { const bak = `${target}.danmaku-bak`; if (existsSync(bak)) unlinkSync(bak) } catch (_) {}
      processed.add(key)
      report('done', 100)
      return { ok: true, merged: true, path: outputTarget }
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

/**
 * 合并音视频之前准备弹幕字幕：拉取 XML、按 B 站排版生成 ASS，写到临时文件并返回
 * `assPath`。渲染层随合并 mux 的 `subtitle` 参数把它交给引擎 —— 字幕与音视频在
 * **同一次 mux** 里写完，共用同一份合并进度，不再单独跑二次合并。
 *
 * 同时留下临时 XML（`xmlPath`）：合并结束后由 `finalizeBiliDanmaku` 按需落回视频
 * 同目录（没弹幕内容 / 合并失败 / 只下载不合并）。
 *
 * @param {{ cid: string, referer?: string, tempDir?: string }} payload
 * @returns {Promise<{ ok: boolean, error?: string, empty?: boolean, assPath?: string, xmlPath?: string, count?: number }>}
 */
export async function prepareBiliDanmaku ({ cid, referer, tempDir = '' } = {}) {
  const id = `${cid || ''}`.trim()
  if (!id) {
    return { ok: false, error: '缺少弹幕 cid' }
  }
  let entry = null
  try {
    entry = await getDanmakuEntry(id, referer)
  } catch (err) {
    logger.warn('[Lerxu] Failed to fetch danmaku:', err && err.message ? err.message : err)
    return { ok: false, error: err && err.message ? err.message : '弹幕下载失败' }
  }
  const xmlText = entry.xmlText
  let dir = ''
  try {
    dir = tempDir ? resolve(`${tempDir}`) : join(tmpdir(), 'lerxu-danmaku')
    mkdirSync(dir, { recursive: true })
  } catch (err) {
    return { ok: false, error: err && err.message ? err.message : '弹幕临时目录不可用' }
  }
  const token = `pending-${Date.now()}-${Math.random().toString(16).slice(2)}`
  const xmlPath = join(dir, `${token}.xml`)
  try {
    writeFileSync(xmlPath, xmlText, 'utf8')
  } catch (err) {
    return { ok: false, error: err && err.message ? err.message : '弹幕临时文件写入失败' }
  }
  const { ass, count } = entry
  if (count === 0) {
    // 没有弹幕内容：不需要字幕轨，保留 XML 即可
    return { ok: true, empty: true, xmlPath, count: 0 }
  }
  const assPath = join(dir, `${token}.ass`)
  try {
    writeFileSync(assPath, ass, 'utf8')
  } catch (err) {
    try { unlinkSync(xmlPath) } catch (_) {}
    return { ok: false, error: err && err.message ? err.message : '弹幕字幕临时文件写入失败' }
  }
  return { ok: true, assPath, xmlPath, count }
}

/**
 * 弹幕随合并的收尾（与 `prepareBiliDanmaku` 配对）：
 * · merged=true：把 ASS 写入应用缓存（内置播放器读它渲染滚动弹幕），对应缓存名按
 *   最终文件路径计算；
 * · keepXml=true：把原始弹幕 XML 保存为 `<视频名>.danmaku.xml`（仅下载弹幕 / 无弹幕 /
 *   合并失败时的保留物）；
 * 无论成功与否都清掉临时 ASS 与临时 XML。
 *
 * @param {{ filePath?: string, cacheDir?: string, assPath?: string, xmlPath?: string, merged?: boolean, keepXml?: boolean }} payload
 */
export function finalizeBiliDanmaku ({
  filePath = '',
  cacheDir = '',
  assPath = '',
  xmlPath = '',
  merged = false,
  keepXml = false
} = {}) {
  const target = filePath ? resolve(`${filePath}`) : ''
  const cleanup = () => {
    for (const p of [assPath, xmlPath]) {
      try { if (p && existsSync(p)) unlinkSync(p) } catch (_) {}
    }
  }
  try {
    let cachePath = ''
    if (merged && target && assPath && existsSync(assPath)) {
      try {
        const assText = readFileSync(assPath, 'utf8')
        cachePath = saveDanmakuCache(cacheDir, target, assText) || ''
      } catch (err) {
        logger.warn('[Lerxu] Failed to cache danmaku:', err && err.message ? err.message : err)
      }
    }
    if (keepXml && target && xmlPath && existsSync(xmlPath)) {
      try {
        const dir = dirname(target)
        const base = basename(target, extname(target))
        try { mkdirSync(dir, { recursive: true }) } catch (_) {}
        writeFileSync(join(dir, `${base}.danmaku.xml`), readFileSync(xmlPath, 'utf8'), 'utf8')
      } catch (err) {
        logger.warn('[Lerxu] Failed to keep danmaku xml:', err && err.message ? err.message : err)
      }
    }
    return { ok: true, cachePath }
  } finally {
    cleanup()
  }
}
