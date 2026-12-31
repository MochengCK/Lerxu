#!/usr/bin/env node
/**
 * 在线字幕模块单测（纯 Node，不访问外网）：
 *   node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON test/subtitle/run.mjs
 *
 * 覆盖：文件指纹、片名解析、排序去重、SRT/VTT/ASS 转 WebVTT、编码识别、
 * gzip 下载转换、多源并发编排与缓存。
 */
import { createHash } from 'node:crypto'
import { createServer } from 'node:http'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import axios from 'axios'

import OnlineSubtitleService, {
  computeFileHashes,
  parseVideoFileName,
  rankCandidates,
  convertSubtitleText,
  convertSubtitleBuffer,
  decodeSubtitleBuffer
} from '../../src/main/playback/OnlineSubtitles.js'

let passed = 0
const failures = []
function ok (cond, name, detail = '') {
  if (cond) {
    passed++
    process.stdout.write(`  ✓ ${name}\n`)
  } else {
    failures.push(`${name}${detail ? ` — ${detail}` : ''}`)
    process.stdout.write(`  ✗ ${name}${detail ? ` — ${detail}` : ''}\n`)
  }
}
function eq (actual, expected, name) {
  ok(actual === expected, name, `期望 ${JSON.stringify(expected)}，实际 ${JSON.stringify(actual)}`)
}
function section (title) {
  process.stdout.write(`\n${title}\n`)
}

// ── 临时样片 ───────────────────────────────────────────────────────
const workDir = mkdtempSync(path.join(os.tmpdir(), 'lerxu-subtitle-test-'))
function makeFile (name, size, seed = 7) {
  const file = path.join(workDir, name)
  const buf = Buffer.alloc(size)
  let x = seed
  for (let i = 0; i < size; i++) {
    x = (x * 1103515245 + 12345) & 0x7fffffff
    buf[i] = x & 0xff
  }
  writeFileSync(file, buf)
  return { file, buf }
}

// ── 指纹 ───────────────────────────────────────────────────────────
section('文件指纹')
{
  const { file, buf } = makeFile('hash-test.bin', 300 * 1024 + 13, 11)
  const hashes = await computeFileHashes(file)
  eq(hashes.size, buf.length, '返回文件大小')

  // 独立按定义重算 OpenSubtitles hash
  let expectOsdb = BigInt(buf.length) & 0xFFFFFFFFFFFFFFFFn
  for (let i = 0; i < 65536; i += 8) expectOsdb = (expectOsdb + buf.readBigUInt64LE(i)) & 0xFFFFFFFFFFFFFFFFn
  const tailStart = buf.length - 65536
  for (let i = 0; i < 65536; i += 8) expectOsdb = (expectOsdb + buf.readBigUInt64LE(tailStart + i)) & 0xFFFFFFFFFFFFFFFFn
  eq(hashes.osdbHash, expectOsdb.toString(16).padStart(16, '0'), 'OSDB 哈希与定义一致（16 位 hex）')

  const offsets = [4096, Math.floor(buf.length / 3), Math.floor((buf.length * 2) / 3), buf.length - 8192]
  const expectShooter = offsets.map((off) => createHash('md5').update(buf.subarray(off, off + 4096)).digest('hex')).join(';')
  eq(hashes.shooterHash, expectShooter, '射手网 4 段 MD5 哈希与定义一致')

  const tiny = makeFile('tiny.bin', 1024, 3)
  const tinyHash = await computeFileHashes(tiny.file)
  eq(tinyHash.osdbHash, '', '小文件不生成 OSDB 哈希')
  eq(tinyHash.shooterHash, '', '小文件不生成射手网哈希')
  const missing = await computeFileHashes(path.join(workDir, 'no-such-file.mkv'))
  eq(missing.osdbHash, '', '文件不存在时安全返回空指纹')
}

// ── 片名解析 ───────────────────────────────────────────────────────
section('片名解析')
{
  const movie = parseVideoFileName('The.Matrix.1999.1080p.BluRay.x264-CMCT.mkv')
  eq(movie.title, 'The Matrix', '电影：去掉年份与发布标签')
  eq(movie.year, 1999, '电影：年份')
  eq(movie.group, 'CMCT', '电影：压制组')
  eq(movie.query, 'The Matrix', '电影：搜索 query')
  eq(movie.tags.resolution, '1080p', '电影：分辨率标签')
  eq(movie.tags.source, 'bluray', '电影：片源标签')

  const tv = parseVideoFileName('Breaking.Bad.S01E05.1080p.WEB-DL.x264-GROUP.mkv')
  eq(tv.title, 'Breaking Bad', '剧集：片名')
  eq(tv.season, 1, '剧集：季')
  eq(tv.episode, 5, '剧集：集')
  eq(tv.query, 'Breaking Bad', '剧集：query 只保留片名（季集单独传搜索路径）')

  const sequelTitle = parseVideoFileName('Blade Runner 2049.mkv')
  eq(sequelTitle.title, 'Blade Runner 2049', '片名里的未来年份不误判为发行年')
  eq(sequelTitle.year, 0, '片名里的未来年份不当作 year')
  const sequel = parseVideoFileName('Blade.Runner.2049.2017.1080p.BluRay.x264-GROUP.mkv')
  eq(sequel.title, 'Blade Runner 2049', '标题含 2049 + 发行年 2017')
  eq(sequel.year, 2017, '取发行年 2017')

  const zh = parseVideoFileName('流浪地球2.2023.2160p.WEB-DL.H265.mkv')
  eq(zh.title, '流浪地球2', '中文片名保留数字')
  eq(zh.year, 2023, '中文片名年份')

  const anime = parseVideoFileName('[SubsPlease] Frieren - 01 (1080p).mkv')
  eq(anime.title, 'Frieren', '动画：去掉字幕组前缀')
  eq(anime.episode, 1, '动画：连字符集数')
  eq(anime.query, 'Frieren', '动画：query 只保留片名，集数走 /episode-N 路径')

  const zhAnime = parseVideoFileName('我独自升级 第二季 -起于暗影- - 第1集 你不是E级，对吧？.mp4')
  eq(zhAnime.title, '我独自升级', '中文动画：去掉季集与副标题')
  eq(zhAnime.season, 2, '中文动画：解析中文数字季')
  eq(zhAnime.episode, 1, '中文动画：解析集')
  eq(zhAnime.query, '我独自升级', '中文动画：query 为纯片名')
  const zhJoined = parseVideoFileName('我独自升级第二季第3集.mp4')
  eq(zhJoined.title, '我独自升级', '中文动画：季集紧贴片名也能拆开')
  eq(zhJoined.season, 2, '中文动画：紧贴写法解析季')
  eq(zhJoined.episode, 3, '中文动画：紧贴写法解析集')

  const range = parseVideoFileName('The.Last.of.Us.2023.S01E02.2160p.HDR.WEB-DL.mkv')
  eq(range.title, 'The Last of Us', '带年份的剧集片名')
  eq(range.year, 2023, '带年份的剧集年份')
  eq(range.season, 1, '带年份的剧集季')
  eq(range.episode, 2, '带年份的剧集集')
}

// ── 字幕转换 ───────────────────────────────────────────────────────
section('字幕转 WebVTT')
{
  const srt = '1\r\n00:00:01,000 --> 00:00:03,500\r\nHello & <i>world</i>\r\n第二行\r\n\r\n2\r\n00:00:04,000 --> 00:00:05,250\r\nA &lt; B\r\n'
  const r = convertSubtitleText(srt, 'srt')
  eq(r.format, 'srt', 'SRT 识别')
  ok(r.vtt.startsWith('WEBVTT\n\n'), 'SRT 输出带 WEBVTT 头')
  ok(r.vtt.includes('00:00:01.000 --> 00:00:03.500'), 'SRT 逗号时间转点号')
  ok(r.vtt.includes('Hello &amp; world\n第二行'), 'SRT 去标签、转义 &、保留换行')
  ok(r.vtt.includes('A &lt; B'), 'SRT 实体保留为转义文本')

  const srtNoBlank = '1\n00:00:01,000 --> 00:00:02,000\n第一行\n2\n00:00:03,000 --> 00:00:04,000\n第二行'
  const r2 = convertSubtitleText(srtNoBlank, 'srt')
  ok(r2.vtt.includes('第一行\n\n00:00:03.000 --> 00:00:04.000'), '无空行 SRT 也能切分（不把下一句序号吃进正文）')
  ok(r2.vtt.includes('第二行'), '无空行 SRT 第二句保留')

  const vtt = 'WEBVTT\n\nNOTE 注释\n\n00:01.000 --> 00:02.500 align:start\n<v Speaker>你好</v>\n\n00:00:03.000 --> 00:00:04.000\nline1\nline2\n'
  const r3 = convertSubtitleText(vtt, 'vtt')
  ok(r3.vtt.includes('00:00:01.000 --> 00:00:02.500'), 'VTT 短时间补全小时位')
  ok(r3.vtt.includes('你好'), 'VTT 去 <v> 标签')
  ok(!r3.vtt.includes('NOTE'), 'VTT 去掉 NOTE 块')

  const ass = [
    '[Script Info]',
    'Title: test',
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
    'Dialogue: 0,0:00:01.20,0:00:03.50,Default,,0,0,0,,{\\an8}第一行\\N第二行',
    'Dialogue: 0,0:00:04.00,0:00:05.00,Default,,0,0,0,,{\\p1}m 0 0 l 10 10{\\p0}',
    'Dialogue: 0,0:00:06.00,0:00:07.00,Default,,0,0,0,,{\\i1}斜体{\\i0} & <ok>'
  ].join('\n')
  const r4 = convertSubtitleText(ass, 'ass')
  eq(r4.format, 'ass', 'ASS 识别')
  ok(r4.vtt.includes('00:00:01.200 --> 00:00:03.500'), 'ASS 时间（厘秒）转换')
  ok(r4.vtt.includes('第一行\n第二行'), 'ASS \\N 转换换行并去覆盖标签')
  ok(!r4.vtt.includes('0 0 l 10 10'), 'ASS 矢量绘图行跳过')
  ok(r4.vtt.includes('斜体 &amp; &lt;ok&gt;'), 'ASS 尖括号与 & 转义')

  const gbk = new TextEncoder().encode('1\n00:00:01,000 --> 00:00:02,000\n中文测试\n')
  void gbk
  // 用 GB18030 编码一段简单中文：用已知字节（“中文” GBK 是 D6 D0 CE C4）
  const gbkBuf = Buffer.concat([
    Buffer.from('1\n00:00:01,000 --> 00:00:02,000\n', 'ascii'),
    Buffer.from([0xd6, 0xd0, 0xce, 0xc4]),
    Buffer.from('\n', 'ascii')
  ])
  const decoded = decodeSubtitleBuffer(gbkBuf)
  eq(decoded.encoding, 'gb18030', '非 UTF-8 字节回退 GB18030 解码')
  ok(decoded.text.includes('中文'), 'GB18030 中文正确')
  const bom = Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from('WEBVTT\n\n00:00:01.000 --> 00:00:02.000\nok\n')])
  const convBom = convertSubtitleBuffer(bom, 'vtt')
  ok(convBom.vtt.includes('ok'), 'UTF-8 BOM 可正常转换')
}

// ── 排序去重 ───────────────────────────────────────────────────────
section('排序去重')
{
  const info = parseVideoFileName('The.Matrix.1999.1080p.BluRay.x264-CMCT.mkv')
  const cands = [
    {
      key: 'os-2', provider: 'opensubtitles', providerLabel: 'OpenSubtitles', language: 'zh-Hans', langLabel: '简体中文',
      displayTitle: 'The.Matrix.Reloaded.2003.BluRay.x264-GROUP', movieName: 'The Matrix Reloaded', movieYear: 2003,
      fileName: 'The.Matrix.Reloaded.2003.srt', format: 'srt', downloads: 50000, rating: 25, hashMatch: false
    },
    {
      key: 'os-1', provider: 'opensubtitles', providerLabel: 'OpenSubtitles', language: 'zh-Hans', langLabel: '简体中文',
      displayTitle: 'The.Matrix.1999.BluRay.1080p.x264-CMCT', movieName: 'The Matrix', movieYear: 1999,
      fileName: 'The.Matrix.1999.BluRay.1080p.x264-CMCT.srt', format: 'srt', downloads: 100, rating: 20, hashMatch: false
    },
    {
      key: 'os-1', provider: 'opensubtitles', providerLabel: 'OpenSubtitles', language: 'zh-Hans', langLabel: '简体中文',
      displayTitle: 'The.Matrix.1999.BluRay.1080p.x264-CMCT', movieName: 'The Matrix', movieYear: 1999,
      fileName: 'The.Matrix.1999.BluRay.1080p.x264-CMCT.srt', format: 'srt', downloads: 100, rating: 20, hashMatch: true, matchedBy: 'moviehash'
    },
    {
      key: 'sh-1', provider: 'shooter', providerLabel: '射手网', language: 'en', langLabel: 'English',
      displayTitle: 'The Matrix', desc: 'The Matrix', fileName: 'The.Matrix.srt', format: 'srt', downloads: 0, rating: 0, hashMatch: true
    },
    {
      key: 'os-3', provider: 'opensubtitles', providerLabel: 'OpenSubtitles', language: 'en', langLabel: 'English',
      displayTitle: 'The.Matrix.1999.UnknownYear', movieName: 'The Matrix', movieYear: 0,
      fileName: 'The.Matrix.1999.UnknownYear.srt', format: 'srt', downloads: 10, rating: 10, hashMatch: false
    }
  ]
  const ranked = rankCandidates(cands, info)
  eq(ranked.results.length, 3, '按 key 合并重复候选，并剔除片名年份不符的电影字幕')
  ok(ranked.results.slice(0, 2).some((r) => r.id === 'sh-1'), '射手网哈希精确匹配排在前两')
  ok(ranked.results.slice(0, 2).some((r) => r.id === 'os-1'), 'OpenSubtitles 指纹匹配排在前两')
  ok(ranked.results.slice(0, 2).every((r) => r.badge === '精确匹配'), '前两条都是精确匹配')
  ok(!ranked.results.some((r) => r.id === 'os-2'), '续集 / 年份不符的电影字幕不进入结果列表')
  ok(ranked.results.some((r) => r.id === 'os-3'), '候选没有年份信息时保留')

  const tvInfo = parseVideoFileName('Breaking.Bad.S01E01.1080p.WEB-DL.x264.mkv')
  const tvRanked = rankCandidates([
    {
      key: 'wrong-show', provider: 'opensubtitles', providerLabel: 'OpenSubtitles', language: 'en', langLabel: 'English',
      displayTitle: 'The.Bad.Guys.Breaking.In.S01E01.1080p', movieName: '"The Bad Guys: Breaking In" Bad Beginnings', movieYear: 2025,
      season: 1, episode: 1, format: 'srt', downloads: 12000, rating: 23, hashMatch: false
    },
    {
      key: 'right-show', provider: 'opensubtitles', providerLabel: 'OpenSubtitles', language: 'en', langLabel: 'English',
      displayTitle: 'Breaking.Bad.S01E01.Pilot.DVDRip.en', movieName: '"Breaking Bad" Pilot', movieYear: 2008,
      season: 1, episode: 1, format: 'srt', downloads: 1000, rating: 20, hashMatch: false
    }
  ], tvInfo)
  eq(tvRanked.results[0].id, 'right-show', '剧集优先片名 + 季集匹配正确的字幕')

  const zhVsEn = rankCandidates([
    { key: 'en', provider: 'opensubtitles', providerLabel: 'OpenSubtitles', language: 'en', langLabel: 'English', movieName: 'The Matrix', movieYear: 1999, format: 'srt', downloads: 10, rating: 10, hashMatch: false },
    { key: 'zh', provider: 'opensubtitles', providerLabel: 'OpenSubtitles', language: 'zh-Hans', langLabel: '简体中文', movieName: 'The Matrix', movieYear: 1999, format: 'srt', downloads: 10, rating: 10, hashMatch: false }
  ], info)
  eq(zhVsEn.results[0].id, 'zh', '同等条件中文字幕优先')

  // 文件名没有年份时：片名必须完整命中，不能把续集 / 同系列动画 / 其他影片带进来
  const noYearInfo = parseVideoFileName('The.Matrix.1080p.BluRay.x264-CMCT.mkv')
  const noYearRanked = rankCandidates([
    { key: 'right', provider: 'opensubtitles', providerLabel: 'OpenSubtitles', language: 'zh-Hans', langLabel: '简体中文', movieName: 'The Matrix', movieYear: 1999, movieKind: 'movie', format: 'srt', downloads: 10, rating: 10, hashMatch: false },
    { key: 'short-title', provider: 'opensubtitles', providerLabel: 'OpenSubtitles', language: 'zh-Hans', langLabel: '简体中文', movieName: 'Matrix', movieYear: 1999, movieKind: 'movie', format: 'srt', downloads: 10, rating: 10, hashMatch: false },
    { key: 'sequel', provider: 'opensubtitles', providerLabel: 'OpenSubtitles', language: 'zh-Hans', langLabel: '简体中文', movieName: 'The Matrix Reloaded', movieYear: 2003, movieKind: 'movie', format: 'srt', downloads: 999999, rating: 99, hashMatch: false },
    { key: 'animatrix', provider: 'opensubtitles', providerLabel: 'OpenSubtitles', language: 'zh-Hans', langLabel: '简体中文', movieName: 'The Animatrix', movieYear: 2003, movieKind: 'movie', format: 'srt', downloads: 500000, rating: 50, hashMatch: false },
    { key: 'transformers', provider: 'opensubtitles', providerLabel: 'OpenSubtitles', language: 'zh-Hans', langLabel: '简体中文', movieName: 'The Transformers: The Movie', movieYear: 1986, movieKind: 'movie', format: 'srt', downloads: 500000, rating: 50, hashMatch: false },
    { key: 'tv-episode', provider: 'opensubtitles', providerLabel: 'OpenSubtitles', language: 'zh-Hans', langLabel: '简体中文', movieName: 'The Matrix', movieYear: 1999, movieKind: 'episode', season: 1, episode: 1, format: 'srt', downloads: 10, rating: 10, hashMatch: false },
    { key: 'bad-rated', provider: 'opensubtitles', providerLabel: 'OpenSubtitles', language: 'zh-Hans', langLabel: '简体中文', movieName: 'The Matrix', movieYear: 1999, movieKind: 'movie', subBad: 1, format: 'srt', downloads: 10, rating: 10, hashMatch: false }
  ], noYearInfo)
  ok(noYearRanked.results.some((r) => r.id === 'right'), '无年份：片名完全一致的正确字幕保留')
  ok(noYearRanked.results.some((r) => r.id === 'short-title'), '片名仅缺冠词（The）时仍可匹配')
  ok(noYearRanked.results.every((r) => !['sequel', 'animatrix', 'transformers', 'tv-episode', 'bad-rated'].includes(r.id)),
    '无年份：续集 / 同系列动画 / 其他影片 / 剧集 / 差评全部剔除')
  eq(noYearRanked.results.length, 2, '无年份：只留下同一部电影的两条候选')

  // 同名重拍片年份不符直接剔除；相差 1 年（地区上映年）容忍
  const yearStrict = rankCandidates([
    { key: 'same-1999', provider: 'opensubtitles', providerLabel: 'OpenSubtitles', language: 'zh-Hans', langLabel: '简体中文', movieName: 'The Matrix', movieYear: 1999, movieKind: 'movie', format: 'srt', downloads: 10, rating: 10, hashMatch: false },
    { key: 'one-year-diff', provider: 'opensubtitles', providerLabel: 'OpenSubtitles', language: 'zh-Hans', langLabel: '简体中文', movieName: 'The Matrix', movieYear: 2000, movieKind: 'movie', format: 'srt', downloads: 10, rating: 10, hashMatch: false },
    { key: 'remake-2024', provider: 'opensubtitles', providerLabel: 'OpenSubtitles', language: 'zh-Hans', langLabel: '简体中文', movieName: 'The Matrix', movieYear: 2024, movieKind: 'movie', format: 'srt', downloads: 999999, rating: 99, hashMatch: false }
  ], info)
  ok(yearStrict.results.some((r) => r.id === 'same-1999'), '年份完全一致的电影保留')
  ok(yearStrict.results.some((r) => r.id === 'one-year-diff'), '上映年相差 1 年的地区差异保留')
  ok(!yearStrict.results.some((r) => r.id === 'remake-2024'), '同名但年份不符的重拍片剔除')

  const numericTitleInfo = parseVideoFileName('1917.2019.1080p.BluRay.x264-GROUP.mkv')
  eq(numericTitleInfo.title, '1917', '数字片名正确解析')
  eq(numericTitleInfo.year, 2019, '数字片名后的年份识别为发行年')
  const numericTitleRanked = rankCandidates([
    { key: '1917', provider: 'opensubtitles', providerLabel: 'OpenSubtitles', language: 'zh-Hans', langLabel: '简体中文', movieName: '1917', movieYear: 0, fileName: '1917.srt', format: 'srt', downloads: 10, rating: 10, hashMatch: false }
  ], numericTitleInfo)
  eq(numericTitleRanked.results.length, 1, '候选缺年份时不会把片名数字（1917）误当发行年而误杀')

  const ampInfo = parseVideoFileName('Fast.&.Furious.2009.1080p.BluRay.x264-GROUP.mkv')
  const ampRanked = rankCandidates([
    { key: 'amp', provider: 'opensubtitles', providerLabel: 'OpenSubtitles', language: 'zh-Hans', langLabel: '简体中文', movieName: 'Fast and Furious', movieYear: 2009, movieKind: 'movie', format: 'srt', downloads: 10, rating: 10, hashMatch: false }
  ], ampInfo)
  eq(ampRanked.results.length, 1, '片名中的 & 与 and 视为同一片名')

  // 剧集：片名 / 季 / 集三者都要对；`"剧名" 集名` 取引号内剧名比较
  const tvStrict = rankCandidates([
    { key: 'tv-right', provider: 'opensubtitles', providerLabel: 'OpenSubtitles', language: 'en', langLabel: 'English', movieName: '"Breaking Bad" Pilot', movieNameEng: '', movieYear: 2008, movieKind: 'episode', season: 1, episode: 1, releaseName: 'Breaking.Bad.S01E01.720p.HDTV.x264-BiA', format: 'srt', downloads: 10, rating: 10, hashMatch: false },
    { key: 'tv-wrong-show', provider: 'opensubtitles', providerLabel: 'OpenSubtitles', language: 'en', langLabel: 'English', movieName: '"The Bad Guys: Breaking In" Bad Beginnings', movieYear: 2025, movieKind: 'episode', season: 1, episode: 1, releaseName: 'The.Bad.Guys.Breaking.In.S01E01.1080p.WEB.h264-DOLORES', format: 'srt', downloads: 999999, rating: 99, hashMatch: false },
    { key: 'tv-wrong-episode', provider: 'opensubtitles', providerLabel: 'OpenSubtitles', language: 'en', langLabel: 'English', movieName: '\'Breaking Bad\' Cat\'s in the Bag...', movieYear: 2008, movieKind: 'episode', season: 1, episode: 2, format: 'srt', downloads: 999999, rating: 99, hashMatch: false },
    { key: 'tv-movie-kind', provider: 'opensubtitles', providerLabel: 'OpenSubtitles', language: 'en', langLabel: 'English', movieName: '"Breaking Bad" Pilot', movieYear: 2008, movieKind: 'movie', season: 0, episode: 0, format: 'srt', downloads: 999999, rating: 99, hashMatch: false },
    { key: 'tv-release-episode', provider: 'opensubtitles', providerLabel: 'OpenSubtitles', language: 'en', langLabel: 'English', movieName: '"Breaking Bad" Pilot', movieYear: 2008, movieKind: 'episode', season: 0, episode: 0, releaseName: 'Breaking.Bad.S01E01.1080p.WEB-DL.x264-GROUP', format: 'srt', downloads: 10, rating: 10, hashMatch: false }
  ], tvInfo)
  ok(tvStrict.results.some((r) => r.id === 'tv-right'), '剧集：引号内剧名 + 季集都正确的字幕保留')
  ok(tvStrict.results.some((r) => r.id === 'tv-release-episode'), '剧集：元数据缺季集时从发布名解析 S01E01')
  ok(tvStrict.results.every((r) => !['tv-wrong-show', 'tv-wrong-episode', 'tv-movie-kind'].includes(r.id)),
    '剧集：其他剧 / 同剧不同集 / 电影类型全部剔除')
  eq(tvStrict.results.length, 2, '剧集：只留下同一集的两条候选')

  // 动画短标题：OpenSubtitles 常用「片名: 副标题」，剧集季集一致时可按副标题别名召回，但错集/无关片仍剔除
  const frierenInfo = parseVideoFileName('[SubsPlease] Frieren - 01 (1080p).mkv')
  const frierenRanked = rankCandidates([
    { key: 'frieren-full', provider: 'opensubtitles', providerLabel: 'OpenSubtitles', language: 'en', langLabel: 'English', movieName: '"Frieren: Beyond Journey\'s End" Bôken no owari', movieYear: 2023, movieKind: 'episode', season: 1, episode: 1, format: 'srt', downloads: 100, rating: 20, hashMatch: false },
    { key: 'frieren-wrong-episode', provider: 'opensubtitles', providerLabel: 'OpenSubtitles', language: 'en', langLabel: 'English', movieName: '"Frieren: Beyond Journey\'s End" Another Episode', movieYear: 2023, movieKind: 'episode', season: 1, episode: 2, format: 'srt', downloads: 9999, rating: 30, hashMatch: false },
    { key: 'frieren-other-show', provider: 'opensubtitles', providerLabel: 'OpenSubtitles', language: 'en', langLabel: 'English', movieName: '"Frieren Something Else" Episode 1', movieYear: 2023, movieKind: 'episode', season: 1, episode: 1, format: 'srt', downloads: 9999, rating: 30, hashMatch: false },
    { key: 'frieren-special', provider: 'opensubtitles', providerLabel: 'OpenSubtitles', language: 'zh-Hans', langLabel: '简体中文', movieName: '"Frieren: Beyond Journey\'s End" Mini Anime', movieYear: 2023, movieKind: 'episode', season: 0, episode: 1, releaseName: 'Frieren.S00E01.Mini.Anime.1080p', format: 'srt', downloads: 9999, rating: 30, hashMatch: false }
  ], frierenInfo)
  eq(frierenRanked.results.length, 1, '动画副标题别名：只保留同剧同集的一条')
  eq(frierenRanked.results[0].id, 'frieren-full', '动画副标题别名：正确候选通过，错集、无关片与 S00 特别篇被剔除')

  // 中文片名解析出正式英文别名后，OpenSubtitles 的英文条目能通过同一套严格校验
  const cjkAliasInfo = parseVideoFileName('我独自升级 第二季 -起于暗影- - 第1集 你不是E级，对吧？.mp4')
  cjkAliasInfo.aliases = ['Solo Leveling']
  const cjkAliasRanked = rankCandidates([
    { key: 'solo-right', provider: 'opensubtitles', providerLabel: 'OpenSubtitles', language: 'zh-Hans', langLabel: '简体中文', movieName: '"Solo Leveling" You Aren\'t E-Rank, Are You?', movieYear: 2025, movieKind: 'episode', season: 2, episode: 1, format: 'srt', downloads: 100, rating: 20, hashMatch: false },
    { key: 'solo-other-season', provider: 'opensubtitles', providerLabel: 'OpenSubtitles', language: 'en', langLabel: 'English', movieName: '"Solo Leveling" Season One', movieYear: 2024, movieKind: 'episode', season: 1, episode: 1, format: 'srt', downloads: 9999, rating: 30, hashMatch: false },
    { key: 'unrelated', provider: 'opensubtitles', providerLabel: 'OpenSubtitles', language: 'en', langLabel: 'English', movieName: 'Another Show', movieYear: 2025, movieKind: 'episode', season: 2, episode: 1, format: 'srt', downloads: 9999, rating: 30, hashMatch: false }
  ], cjkAliasInfo)
  eq(cjkAliasRanked.results.length, 1, '中文别名：同名剧的错季与无关剧被剔除')
  eq(cjkAliasRanked.results[0].id, 'solo-right', '中文别名：正确的第二季第一集通过校验')
}

// ── 在线加载与多源编排（模拟 HTTP） ────────────────────────────────
section('加载与编排')
{
  const { file, buf } = makeFile('The.Matrix.1999.1080p.BluRay.x264-CMCT.mkv', 300 * 1024, 19)
  const srt = '1\r\n00:00:01,000 --> 00:00:02,500\r\n来自在线的字幕\r\n'
  const gzipBuf = (await import('node:zlib')).gzipSync(Buffer.from(srt, 'utf8'))
  let serverHits = 0
  const server = createServer((req, res) => {
    serverHits++
    res.writeHead(200, { 'Content-Type': 'application/gzip' })
    res.end(gzipBuf)
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const port = server.address().port
  const downloadUrl = `http://127.0.0.1:${port}/sub.gz`

  const calls = []
  const service = new OnlineSubtitleService({
    getAxiosConfig: () => ({
      adapter: async (config) => {
        const url = config.url || ''
        calls.push(`${config.method}:${url}`)
        if (url === downloadUrl) {
          // 用真实 HTTP 拿 gzip 字节，验证 load 的 gunzip 链路
          const r = await axios.get(downloadUrl, { responseType: 'arraybuffer', proxy: false, adapter: 'http' })
          return { data: Buffer.from(r.data), status: 200, statusText: 'OK', headers: {}, config, request: {} }
        }
        if (url.includes('/moviehash-')) {
          return {
            data: [{
              IDSubtitleFile: '1001', SubFileName: 'The.Matrix.1999.hash.srt', SubFormat: 'srt', SubLanguageID: 'chi',
              MovieName: 'The Matrix', MovieNameEng: 'The Matrix', MovieYear: '1999', MovieReleaseName: 'The.Matrix.1999.BluRay.1080p.x264-CMCT',
              SeriesSeason: '0', SeriesEpisode: '0', SubDownloadsCnt: '9999', Score: '30', MatchedBy: 'moviehash',
              SubDownloadLink: downloadUrl
            }],
            status: 200, statusText: 'OK', headers: {}, config, request: {}
          }
        }
        if (url.includes('rest.opensubtitles.org')) {
          const isChi = url.endsWith('-chi')
          return {
            data: isChi ? [{
              IDSubtitleFile: '1002', SubFileName: 'The.Matrix.1999.name.srt', SubFormat: 'srt', SubLanguageID: 'chi',
              MovieName: 'The Matrix', MovieNameEng: 'The Matrix', MovieYear: '1999', MovieReleaseName: 'The.Matrix.1999.BluRay.1080p.x264-GROUP',
              SeriesSeason: '0', SeriesEpisode: '0', SubDownloadsCnt: '100', Score: '20', MatchedBy: 'fulltext',
              SubDownloadLink: downloadUrl
            }] : [],
            status: 200, statusText: 'OK', headers: {}, config, request: {}
          }
        }
        if (url.includes('shooter.cn/api/subapi.php')) {
          const body = `${config.data || ''}`
          if (body.includes('lang=Chn')) {
            const payload = [{
              Desc: '黑客帝国 简体中文', Delay: 0,
              Files: [{ Ext: 'srt', Link: downloadUrl }, { Ext: 'idx', Link: 'http://127.0.0.1:1/skip.idx' }]
            }]
            return { data: Buffer.from(JSON.stringify(payload), 'utf8'), status: 200, statusText: 'OK', headers: {}, config, request: {} }
          }
          return { data: Buffer.from([0xff]), status: 200, statusText: 'OK', headers: {}, config, request: {} }
        }
        throw new Error(`unexpected request ${url}`)
      }
    }),
    logger: { warn: () => {} }
  })

  const updates = []
  const final = await new Promise((resolve) => {
    service.startSearch({ sessionId: 'sess', filePath: file, name: path.basename(file) }, (u) => {
      updates.push(u)
      if (u.status === 'done' || u.status === 'error') resolve(u)
    })
  })
  eq(final.status, 'done', '编排：搜索完成')
  ok(updates.some((u) => u.status === 'searching'), '编排：有增量 searching 推送')
  ok(final.results.some((r) => r.provider === 'shooter' && r.badge === '精确匹配'), '编排：射手网哈希结果进入列表')
  ok(final.results.some((r) => r.provider === 'opensubtitles' && r.badge === '精确匹配'), '编排：OpenSubtitles 指纹结果进入列表')
  ok(final.results.every((r) => !('downloadUrl' in r)), '编排：返回给渲染层的结果不暴露下载 URL')
  equalUrlCalls(calls, 7, '编排：并发 4 全文 + 1 指纹 + 2 射手网，共 7 次上游请求')
  eq(service.sessions.get('sess').candidates.size, 3, '编排：射手网 idx 被过滤，候选共 3 条')

  const loaded = await service.load('sess', final.results[0].id)
  ok(loaded.ok, '加载：选择第一条候选可下载并转换', loaded.error || '')
  ok(loaded.ok && loaded.subtitle.content.includes('来自在线的字幕'), '加载：gzip SRT 解压并转 WebVTT 成功')
  ok(loaded.ok && loaded.subtitle.content.startsWith('WEBVTT'), '加载：返回 WebVTT')
  const hitsAfterFirst = serverHits
  const loadedAgain = await service.load('sess', final.results[0].id)
  ok(loadedAgain.ok && serverHits === hitsAfterFirst, '加载：同一候选二次选择走缓存，不重复下载')

  // 缓存命中：新会话同文件不再发请求
  const callsBefore = calls.length
  const cachedFinal = await new Promise((resolve) => {
    service.startSearch({ sessionId: 'sess2', filePath: file, name: path.basename(file) }, (u) => {
      if (u.status === 'done' || u.status === 'error') resolve(u)
    })
  })
  eq(cachedFinal.status, 'done', '缓存：同文件再次搜索直接完成')
  eq(calls.length, callsBefore, '缓存：命中内存缓存不再请求上游')
  ok(cachedFinal.results.length >= 3, '缓存：缓存返回完整结果')

  // zip 拒绝
  const zipServer = createServer((req, res) => {
    res.writeHead(200)
    res.end(Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00]))
  })
  await new Promise((resolve) => zipServer.listen(0, '127.0.0.1', resolve))
  const zipUrl = `http://127.0.0.1:${zipServer.address().port}/x.zip`
  const zipService = new OnlineSubtitleService({ getAxiosConfig: () => ({ proxy: false }) })
  zipService.sessions.set('z', {
    candidates: new Map([['z1', { key: 'z1', provider: 'opensubtitles', format: 'srt', downloadUrl: zipUrl, fileName: 'x.srt', langLabel: '中文', language: 'zh' }]])
  })
  const zipRes = await zipService.load('z', 'z1')
  eq(zipRes.ok, false, 'zip 压缩包返回明确失败')
  ok(/压缩包/.test(zipRes.error || ''), 'zip 失败文案可读')
  zipServer.close()
  server.close()
  void buf
}

// ── 中文片名别名编排（模拟 Bangumi + OpenSubtitles） ──────────────
section('中文片名别名编排')
{
  const { file } = makeFile('我独自升级 第二季 -起于暗影- - 第1集.mp4', 4096, 23)
  const aliasCalls = []
  const aliasService = new OnlineSubtitleService({
    getAxiosConfig: () => ({
      adapter: async (config) => {
        const url = config.url || ''
        aliasCalls.push(`${config.method}:${url}`)
        if (url.startsWith('https://api.bgm.tv/search/subject/')) {
          return {
            data: {
              list: [
                { id: 390353, name: '俺だけレベルアップな件', name_cn: '我独自升级' },
                { id: 487630, name: '俺だけレベルアップな件 Season 2 -Arise from the Shadow-', name_cn: '我独自升级 第二季 -起于暗影-' }
              ]
            },
            status: 200, statusText: 'OK', headers: {}, config, request: {}
          }
        }
        if (url === 'https://api.bgm.tv/v0/subjects/390353') {
          return {
            data: {
              name: '俺だけレベルアップな件',
              name_cn: '我独自升级',
              infobox: [
                { key: '别名', value: [{ v: 'Solo Leveling' }, { v: 'Ore dake Level Up na Ken' }] }
              ]
            },
            status: 200, statusText: 'OK', headers: {}, config, request: {}
          }
        }
        if (url.includes('rest.opensubtitles.org/search/query-')) {
          const isAliasQuery = url.startsWith('https://rest.opensubtitles.org/search/query-Solo%20Leveling/season-2/episode-1/sublanguageid-chi')
          return {
            data: isAliasQuery ? [{
              IDSubtitleFile: '2001', SubFileName: '我独自升级 第二季 01.zh.srt', SubFormat: 'srt', SubLanguageID: 'chi',
              MovieName: '"Solo Leveling" You Aren\'t E-Rank, Are You?', MovieNameEng: '', MovieYear: '2025',
              MovieReleaseName: 'Solo.Leveling.S02E01.1080p.WEB-DL', SeriesSeason: '2', SeriesEpisode: '1',
              SubDownloadsCnt: '500', Score: '20', MatchedBy: 'fulltext', SubDownloadLink: 'http://127.0.0.1:1/alias.srt'
            }] : [],
            status: 200, statusText: 'OK', headers: {}, config, request: {}
          }
        }
        throw new Error(`unexpected request ${url}`)
      }
    }),
    logger: { warn: () => {} }
  })

  const updates = []
  const final = await new Promise((resolve) => {
    aliasService.startSearch({ sessionId: 'zh', filePath: file, name: path.basename(file) }, (u) => {
      updates.push(u)
      if (u.status === 'done' || u.status === 'error') resolve(u)
    })
  })
  eq(final.status, 'done', '别名编排：搜索完成')
  eq(final.info.title, '我独自升级', '别名编排：中文片名解析正确')
  eq(final.info.season, 2, '别名编排：中文季解析正确')
  eq(final.info.episode, 1, '别名编排：集解析正确')
  ok(Array.isArray(final.info.aliases) && final.info.aliases[0] === 'Solo Leveling', '别名编排：从 Bangumi 解析出英文别名')
  eq(final.results.length, 1, '别名编排：英文别名查询召回正确字幕并过滤无关结果')
  eq(final.results[0].id, 'os-2001', '别名编排：返回正确候选')
  eq(aliasCalls.filter((c) => c.includes('api.bgm.tv/search/subject/')).length, 1, '别名编排：只查 1 次 Bangumi 搜索')
  eq(aliasCalls.filter((c) => c === 'get:https://api.bgm.tv/v0/subjects/390353').length, 1, '别名编排：只取 1 次条目详情')
  const queryCalls = aliasCalls.filter((c) => c.includes('rest.opensubtitles.org/search/query-'))
  eq(queryCalls.length, 8, '别名编排：原中文 4 语言 + 英文别名 4 语言')
  eq(queryCalls.filter((c) => c.includes('query-Solo%20Leveling/season-2/episode-1/')).length, 4, '别名编排：别名查询走 season/episode 路径')
  eq(queryCalls.filter((c) => c.includes('query-Solo%20Leveling/sublanguageid-')).length, 0, '别名编排：别名查询不再把季集拼进 query 文本')
  eq(aliasCalls.filter((c) => c.includes('rest.opensubtitles.org/search/query-') && c.includes('sublanguageid-zhe')).length, 2, '别名编排：中文名与别名都包含 zhe 双语查询')

  const callsBeforeCache = aliasCalls.length
  const cached = await new Promise((resolve) => {
    aliasService.startSearch({ sessionId: 'zh2', filePath: file, name: path.basename(file) }, (u) => {
      if (u.status === 'done' || u.status === 'error') resolve(u)
    })
  })
  eq(cached.results.length, 1, '别名编排：缓存命中仍保留别名匹配结果')
  eq(aliasCalls.length, callsBeforeCache, '别名编排：缓存命中不再请求上游')

  // 动画条目里没有同名时，回退到 Bangumi type=6（影视）解析中文电影英文名，并规整罗马数字（Ⅱ → II）
  const movie = makeFile('流浪地球2.2023.2160p.WEB-DL.mkv', 4096, 29)
  const movieCalls = []
  const movieService = new OnlineSubtitleService({
    getAxiosConfig: () => ({
      adapter: async (config) => {
        const url = config.url || ''
        movieCalls.push(url)
        if (url.includes('api.bgm.tv/search/subject/') && url.includes('type=2')) {
          return { data: { list: [] }, status: 200, statusText: 'OK', headers: {}, config, request: {} }
        }
        if (url.includes('api.bgm.tv/search/subject/') && url.includes('type=6')) {
          return { data: { list: [{ id: 320871, name: '流浪地球2', name_cn: '' }] }, status: 200, statusText: 'OK', headers: {}, config, request: {} }
        }
        if (url === 'https://api.bgm.tv/v0/subjects/320871') {
          return {
            data: { name: '流浪地球2', name_cn: '', infobox: [{ key: '别名', value: [{ v: 'The Wandering Earth Ⅱ' }, { v: '流浪地球 前传' }] }] },
            status: 200, statusText: 'OK', headers: {}, config, request: {}
          }
        }
        if (url.startsWith('https://rest.opensubtitles.org/search/query-The%20Wandering%20Earth%20II/sublanguageid-chi')) {
          return {
            data: [{
              IDSubtitleFile: '3001', SubFileName: 'The.Wandering.Earth.II.2023.zh.srt', SubFormat: 'srt', SubLanguageID: 'chi',
              MovieName: 'The Wandering Earth II', MovieNameEng: '', MovieYear: '2023', MovieKind: 'movie',
              SubDownloadsCnt: '800', Score: '25', MatchedBy: 'fulltext', SubDownloadLink: 'http://127.0.0.1:1/movie.srt'
            }],
            status: 200, statusText: 'OK', headers: {}, config, request: {}
          }
        }
        if (url.includes('rest.opensubtitles.org/search/query-')) {
          return { data: [], status: 200, statusText: 'OK', headers: {}, config, request: {} }
        }
        throw new Error(`unexpected request ${url}`)
      }
    }),
    logger: { warn: () => {} }
  })
  const movieFinal = await new Promise((resolve) => {
    movieService.startSearch({ sessionId: 'movie', filePath: movie.file, name: path.basename(movie.file) }, (u) => {
      if (u.status === 'done' || u.status === 'error') resolve(u)
    })
  })
  eq(movieFinal.status, 'done', '影视别名兜底：搜索完成')
  ok(Array.isArray(movieFinal.info.aliases) && movieFinal.info.aliases[0] === 'The Wandering Earth II', '影视别名兜底：Ⅱ 规整为 II')
  eq(movieFinal.results.length, 1, '影视别名兜底：召回同名电影字幕')
  eq(movieFinal.results[0].id, 'os-3001', '影视别名兜底：返回正确候选')
  eq(movieCalls.filter((u) => u.includes('api.bgm.tv/search/subject/')).length, 2, '影视别名兜底：动画无结果后补查一次影视条目')
}

function equalUrlCalls (calls, expected, name) {
  eq(calls.length, expected, name)
  ok(calls.filter((c) => c.includes('rest.opensubtitles.org/search/query-')).length === 4, `${name}（4 个语言查询，含 zhe 双语）`)
  ok(calls.filter((c) => c.includes('moviehash-')).length === 1, `${name}（1 个指纹查询）`)
  ok(calls.filter((c) => c.includes('shooter.cn/api/subapi.php')).length === 2, `${name}（2 个射手网请求）`)
}

// ── 收尾 ───────────────────────────────────────────────────────────
try { rmSync(workDir, { recursive: true, force: true }) } catch (_) {}
process.stdout.write(`\n${passed} passed, ${failures.length} failed\n`)
if (failures.length) {
  failures.forEach((f) => process.stdout.write(`  - ${f}\n`))
  process.exit(1)
}
