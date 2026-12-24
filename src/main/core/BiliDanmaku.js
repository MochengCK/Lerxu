/**
 * B 站弹幕：按 cid 拉取 XML、转 ASS，并按需合并进视频（合并后删除原始文件）。
 *
 * 合并由媒体引擎（zuvrust）完成：`mux(out, [video], { subtitle: assPath })`。
 * 不合并时只把原始弹幕 XML 留在视频同目录。
 */
import {
  existsSync,
  mkdirSync,
  renameSync,
  statSync,
  unlinkSync,
  utimesSync,
  writeFileSync
} from 'node:fs'
import { basename, dirname, extname, join, resolve } from 'node:path'
import { mediaEngineService } from '../engine/MediaEngineService'
import logger from './LogManager'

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

/** 把 B 站弹幕 XML 解析成 ASS 文本（返回 { ass, count }）。 */
export function buildAssFromDanmakuXml (xml) {
  const entries = []
  const re = /<d\s+p="([^"]*)"[^>]*>([\s\S]*?)<\/d>/g
  let match
  while ((match = re.exec(`${xml || ''}`))) {
    const p = `${match[1] || ''}`.split(',')
    const time = Number(p[0])
    const mode = Number(p[1]) || 1
    const fontSize = Math.max(18, Math.min(64, Number(p[2]) || 30))
    const color = Number(p[3]) || 0xFFFFFF
    const text = escapeAssText(match[2])
    if (!Number.isFinite(time) || time < 0 || !text) continue
    entries.push({ time, mode, fontSize, color, text })
  }
  entries.sort((a, b) => a.time - b.time)

  const header = [
    '[Script Info]',
    'Title: Bilibili Danmaku',
    'ScriptType: v4.00+',
    'PlayResX: 1920',
    'PlayResY: 1080',
    'WrapStyle: 2',
    'ScaledBorderAndShadow: yes',
    '',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    'Style: Danmaku,Arial,42,&H00FFFFFF,&H00FFFFFF,&H00000000,&H80000000,0,0,0,0,100,100,0,0,1,2,1,7,0,0,0,1',
    '',
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text'
  ]
  const lines = []
  let lane = 0
  entries.forEach((item) => {
    const start = item.time
    const colorTag = `\\c${assColor(item.color)}`
    const scaleTag = item.fontSize !== 42 ? `\\fs${item.fontSize}` : ''
    let end = start + 4.5
    let text = ''
    if (item.mode === 4) {
      end = start + 4
      text = `{\\an2\\pos(960,1040)${colorTag}${scaleTag}}${item.text}`
    } else if (item.mode === 5) {
      end = start + 4
      text = `{\\an8\\pos(960,40)${colorTag}${scaleTag}}${item.text}`
    } else if (item.mode === 6) {
      end = start + 5
      const y = 70 + (lane % 14) * 56
      lane += 1
      text = `{\\move(-600,${y},1980,${y})${colorTag}${scaleTag}}${item.text}`
    } else {
      end = start + 5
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
 * 给已完成（或已合并）的视频落弹幕文件。
 * @param {{ filePath: string, danmaku: { cid: string, merge?: boolean, referer?: string } }} payload
 */
export async function applyBiliDanmaku ({ filePath, danmaku } = {}) {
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
  const job = (async () => {
    const dir = dirname(target)
    const base = basename(target, extname(target))
    const stem = join(dir, base)
    const xmlPath = `${stem}.danmaku.xml`
    const assPath = `${stem}.danmaku.ass`
    const tempOut = `${stem}.danmaku-merge${extname(target)}`
    let xmlText = ''
    try {
      xmlText = await fetchDanmakuXml(cid, danmaku && danmaku.referer)
      try { mkdirSync(dir, { recursive: true }) } catch (_) {}
      writeFileSync(xmlPath, xmlText, 'utf8')
    } catch (err) {
      logger.warn('[Lerxu] Failed to fetch danmaku:', err && err.message ? err.message : err)
      return { ok: false, error: err && err.message ? err.message : '弹幕下载失败' }
    }

    if (!merge) {
      processed.add(key)
      return { ok: true, merged: false, xmlPath }
    }

    const { ass, count } = buildAssFromDanmakuXml(xmlText)
    if (count === 0) {
      // 没有弹幕内容：保留原始 XML，不当成合并失败
      processed.add(key)
      return { ok: true, merged: false, empty: true, xmlPath }
    }
    try {
      writeFileSync(assPath, ass, 'utf8')
      if (existsSync(tempOut)) {
        try { unlinkSync(tempOut) } catch (_) {}
      }
      const before = statSync(target)
      await mediaEngineService.mux(tempOut, [target], { subtitle: assPath })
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
      // 合并成功：删除弹幕原始文件与临时 ASS
      try { unlinkSync(xmlPath) } catch (_) {}
      try { unlinkSync(assPath) } catch (_) {}
      processed.add(key)
      return { ok: true, merged: true, path: target }
    } catch (err) {
      logger.warn('[Lerxu] Failed to merge danmaku:', err && err.message ? err.message : err)
      try { if (existsSync(tempOut)) unlinkSync(tempOut) } catch (_) {}
      // 合并失败：保留原始视频与弹幕 XML（可重试）
      return { ok: false, error: err && err.message ? err.message : '弹幕合并失败' }
    } finally {
      try { unlinkSync(assPath) } catch (_) {}
    }
  })()
  inflight.set(key, job)
  try {
    return await job
  } finally {
    inflight.delete(key)
  }
}
