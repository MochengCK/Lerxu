// 页面世界（MAIN world）的「流地址观察者」。
//
// 为什么单独要有这一层：内容脚本跑在隔离世界（isolated world），页面里的
// XHR / fetch / WebSocket 都是**页面世界**的对象 —— 在隔离世界改它们的原型
// 对页面毫无影响，也读不到接口响应体。而不少站点的直播地址正是这样下发的：
// 播放器在 Web Worker 里取流（页面侧看不到媒体请求），或者流地址只出现在
// 接口 JSON / 长连接帧里。
//
// 这里在页面世界里挂三处**只读**观察：
//   1. XHR 的 JSON 响应体（`load` 事件时读一次）；
//   2. fetch 的 JSON 响应体（clone 一份解析，不动页面拿到的那份）；
//   3. WebSocket 消息帧 —— 文本帧直接扫；二进制帧先试 gzip 解压（部分站点
//      的长连接是压缩后的二进制载荷），解压不了就按 UTF-8 文本扫
//      （protobuf 里的地址是明文 ASCII）。
// 捞到的媒体地址经 `postMessage` 交给隔离世界的内容脚本登记：两个世界共享
// DOM 与 window 消息，但不共享 JS 对象。
//
// 约束：**绝不改变页面行为**（只在原函数调用之外做自己的事，异常一律吞掉）、
// 单条载荷扫描有大小上限、只认 http(s) 且带媒体扩展名的地址。
(function () {
  'use strict'

  // 保留一份原生 fetch：后面的嗅探钩子会包一层 window.fetch，YouTube 取流桥
  // 走这份原始函数，避免自己的请求又被打包后的观察器重复扫描。
  const nativeFetch = typeof window.fetch === 'function' ? window.fetch.bind(window) : null

  // B 站视频 / 番剧 / 影视页不再做资源嗅探（改由内容脚本直接调接口）：
  // 这个观察者会挂钩页面的 XHR / fetch / WebSocket，跳过它连开销一起省掉。
  // 其他站点与 B 站其它页面照旧观察。
  try {
    const host = `${window.location.hostname || ''}`.toLowerCase()
    const path = `${window.location.pathname || ''}`.toLowerCase()
    const search = `${window.location.search || ''}`.toLowerCase()
    const isBiliHost = host === 'bilibili.com' || host.endsWith('.bilibili.com')
    const isBiliVideoDetail = isBiliHost &&
      (/^\/video\/(bv[0-9a-z]+|av\d+)/i.test(path) || /[?&]bvid=bv/i.test(search))
    const isBiliBangumiDetail = isBiliHost &&
      /^\/bangumi\/(play\/(ep|ss)\d+|media\/md\d+)/i.test(path)
    if (isBiliVideoDetail || isBiliBangumiDetail) {
      return
    }
  } catch (e) {}

  const MSG_KEY = '__lerxuStreamUrls'
  /// 单条载荷的扫描上限（超过就跳过：接口响应与长连接帧不该这么大）。
  const SCAN_MAX_BYTES = 2 * 1024 * 1024
  /// 一条载荷最多上报多少条地址（防恶意页面刷爆列表）。
  const MAX_URLS_PER_PAYLOAD = 32
  /// 一个页面（框架）最多上报多少条地址：直播流常按"清晰度 × 封装"铺开
  /// （同一条流能有一二十个变体），全铺在列表里反而没法选。页面/接口通常
  /// 把主推的那条放最前，留前若干条即可。
  const MAX_REPORTED_TOTAL = 12
  /// 只认这几种容器的流地址（与扩展的媒体嗅探范围一致）。
  /// 后缀判定放宽到「扩展名后面不是字母 / 数字 / 斜杠」：页面里的链接常写成
  /// href="…m3u8" / "…mp4"，严格用 `$` 收尾会整条漏掉。
  const MEDIA_EXT_RE = /\.(?:m3u8?|flv|mpd)(?![0-9a-z/])/i
  /// 普通视频文件：只有当地址里带清晰度记号时才上报 —— 站点自己的多清晰度
  /// 下载链接基本都长这样；不带记号的 .mp4 多是预告片 / 广告 / 预览，别灌进列表。
  const QUALITY_VIDEO_EXT_RE = /\.(?:mp4|webm|m4v|mov|mkv)(?![0-9a-z/])/i
  const QUALITY_HINT_RE = /(?:^|[^0-9a-z])(?:8k|4k|2k|2160p?|1440p?|1080p?|720p?|480p?|360p?|240p?)(?:[^0-9a-z]|$)|[?&](?:quality|res|resolution|height|definition|q|ratio|bitrate)=[^&#]*(?:2160|1440|1080|720|480|360|240|4k|2k|8k|hd|fhd|uhd|sd)/i
  const isReportableUrl = (url) => {
    if (MEDIA_EXT_RE.test(url)) return true
    if (!QUALITY_VIDEO_EXT_RE.test(url)) return false
    return QUALITY_HINT_RE.test(url)
  }
  const ABS_URL_RE = /https?:\/\/[^\s"'\\<>\])}]+?\.(?:m3u8?|flv|mpd|mp4|webm|m4v|mov|mkv)(?:[?#][^\s"'\\<>\])}]*)?/gi
  /// 已经上报过的地址（几个时间点会重扫，同一地址不重复占额度/重复上报）
  const reported = new Set()

  /**
   * 文本里扫绝对媒体地址。
   *
   * 先做一次**转义还原**：接口/内嵌数据里的地址常常是转义形态，不还原就会
   * 在转义处截断（地址少了签名参数就是一条打不开的死链）：
   * - `\\u0026` 这类 `\uXXXX`（JSON/JS 字符串里的 `&` `=` 等）；
   * - `\\/`（JSON 里的斜杠）。
   */
  const scanText = (text) => {
    const out = new Set()
    if (typeof text !== 'string' || !text) return out
    let normalized = text
    if (normalized.indexOf('\\u') >= 0) {
      normalized = normalized.replace(/\\u([0-9a-fA-F]{4})/g, (m, hex) => {
        const code = parseInt(hex, 16)
        return code >= 0x20 && code <= 0x7e ? String.fromCharCode(code) : m
      })
    }
    if (normalized.indexOf('\\/') >= 0) {
      normalized = normalized.replace(/\\\//g, '/')
    }
    if (!MEDIA_EXT_RE.test(normalized) && !QUALITY_VIDEO_EXT_RE.test(normalized)) return out
    const re = new RegExp(ABS_URL_RE.source, 'gi')
    let m
    while ((m = re.exec(normalized))) {
      if (!isReportableUrl(m[0])) continue
      out.add(m[0])
      if (out.size >= MAX_URLS_PER_PAYLOAD) break
    }
    return out
  }

  /** 响应是不是 HLS 清单（按 Content-Type 或地址后缀判断）。 */
  const isHlsResponse = (url, contentType) => {
    const ct = `${contentType || ''}`.toLowerCase()
    if (ct.includes('mpegurl') || ct.includes('m3u8') || ct.includes('vnd.apple')) return true
    return /\.m3u8?(?:[?#]|$)/i.test(`${url || ''}`)
  }

  /**
   * HLS 主清单文本 → 各变体清单地址。
   *
   * 播放器加载主清单时顺手把 `#EXT-X-STREAM-INF` 后面的变体地址全捞出来：
   * 这样即使后台代抓清单失败（需要 Referer / 签名），资源窗仍能按变体
   * 列出清晰度，而不是只剩一条「原始画质」。只报**音视频同清单**的变体
   * （带 AUDIO 组的是独立音轨，单独下会无声），也不报音轨 / 字幕清单。
   */
  const scanPlaylistText = (text, baseUrl) => {
    try {
      if (typeof text !== 'string' || !text || !text.includes('#EXT-X-STREAM-INF')) return
      const urls = new Set()
      const lines = text.split(/\r?\n/)
      let pending = false
      let pendingHasAudioGroup = false
      for (const rawLine of lines) {
        const line = rawLine.trim()
        if (!line) continue
        if (line.startsWith('#EXT-X-STREAM-INF')) {
          pending = true
          const audioAttr = line.match(/(?:^|,)\s*AUDIO\s*=\s*("[^"]*"|[^,]*)/i)
          pendingHasAudioGroup = !!(audioAttr && `${audioAttr[1] || ''}`.replace(/"/g, '').trim())
          continue
        }
        if (line.startsWith('#')) continue
        if (!pending) continue
        pending = false
        if (pendingHasAudioGroup) continue
        try {
          const resolved = new URL(line, baseUrl).href
          if (/^https?:/i.test(resolved)) urls.add(resolved)
        } catch (e) {}
      }
      if (urls.size > 0) report(urls)
    } catch (e) {}
  }

  /**
   * JSON 值里递归捞媒体地址。
   *
   * - 绝对地址直接用；
   * - 协议相对（`//host/path.flv`）补上页面协议；
   * - **相对路径**（接口把 `host` 与 `base_url` 分开放：
   *   `{"host":"https://…","base_url":"/live/….flv?…"}`）用同一对象里
   *   最近的 http(s) 主机字段拼出完整地址 —— 这个形态在直播接口里很常见，
   *   只正则匹配绝对地址会整片漏掉。
   */
  const scanJsonValue = (root) => {
    const out = new Set()
    const seen = new Set()
    const visit = (value, hostHint) => {
      if (out.size >= MAX_URLS_PER_PAYLOAD) return
      if (typeof value === 'string') {
        const s = value.trim()
        if (!isReportableUrl(s)) return
        if (/^https?:\/\//i.test(s)) {
          out.add(s)
          return
        }
        if (s.startsWith('//')) {
          out.add(`${location.protocol || 'https:'}${s}`)
          return
        }
        if (s.startsWith('/') && hostHint) {
          out.add(`${hostHint}${s}`)
        }
        return
      }
      if (Array.isArray(value)) {
        for (const v of value) visit(v, hostHint)
        return
      }
      if (value && typeof value === 'object') {
        if (seen.has(value)) return
        seen.add(value)
        let host = hostHint
        for (const key of Object.keys(value)) {
          const v = value[key]
          if (typeof v !== 'string') continue
          const sv = v.trim()
          if (/^https?:\/\//i.test(sv) && !MEDIA_EXT_RE.test(sv) && /host|domain|origin|prefix|server|base/i.test(key)) {
            host = sv.replace(/\/+$/, '')
          }
        }
        for (const key of Object.keys(value)) visit(value[key], host)
      }
    }
    visit(root, '')
    return out
  }

  const report = (urls) => {
    if (!urls || urls.size === 0) return
    for (const url of urls) {
      if (reported.has(url)) continue
      if (reported.size >= MAX_REPORTED_TOTAL) return
      reported.add(url)
      try {
        // 控制台留痕：排障时能一眼看出"观察器到底有没有捞到地址"
        console.debug('[Lerxu] page-world stream url:', url)
      } catch (e) {}
      try {
        window.postMessage({ [MSG_KEY]: url }, '*')
      } catch (e) {}
    }
  }

  /** 任意载荷（JSON 值 / JSON 文本 / 任意文本）→ 上报媒体地址。 */
  const scanPayload = (payload) => {
    try {
      let urls = null
      if (typeof payload === 'string') {
        const text = payload.length > SCAN_MAX_BYTES ? payload.slice(0, SCAN_MAX_BYTES) : payload
        try {
          urls = scanJsonValue(JSON.parse(text))
        } catch (e) {
          urls = scanText(text)
        }
      } else if (payload && typeof payload === 'object') {
        urls = scanJsonValue(payload)
      }
      if (urls) report(urls)
    } catch (e) {}
  }

  /** WebSocket 帧：文本直接扫；二进制/Blob 先试 gzip，再按 UTF-8 文本扫。 */
  const scanFrame = (data) => {
    try {
      if (typeof data === 'string') {
        scanPayload(data)
        return
      }
      if (typeof Blob !== 'undefined' && data instanceof Blob) {
        // 浏览器默认把二进制帧交给页面为 Blob（播放器常这么用）——
        // 大小设限后读一次（帧已在内存里，读它不影响长连接节奏）
        if (data.size === 0 || data.size > SCAN_MAX_BYTES) return
        data.arrayBuffer().then((buf) => scanFrame(buf)).catch(() => {})
        return
      }
      let bytes = null
      if (data instanceof ArrayBuffer) {
        bytes = new Uint8Array(data)
      } else if (data && ArrayBuffer.isView(data)) {
        bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
      } else {
        return
      }
      if (bytes.byteLength === 0 || bytes.byteLength > SCAN_MAX_BYTES) return
      if (bytes[0] === 0x1f && bytes[1] === 0x8b && typeof DecompressionStream === 'function') {
        const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))
        new Response(stream).text().then((text) => scanPayload(text)).catch(() => {})
        return
      }
      scanPayload(new TextDecoder('utf-8', { fatal: false }).decode(bytes))
    } catch (e) {}
  }

  /** 容错百分号解码：整体解不开时先把孤立的 `%` 转义掉再解。 */
  const pctDecodeTolerant = (text) => {
    if (text.indexOf('%') < 0) return text
    try {
      return decodeURIComponent(text)
    } catch (e) {
      try {
        return decodeURIComponent(text.replace(/%(?![0-9a-fA-F]{2})/g, '%25'))
      } catch (e2) {
        return text
      }
    }
  }

  /**
   * 页面 HTML / 内联脚本里内嵌的流地址。
   *
   * 服务端渲染的页面常把整份房间数据（含流地址）塞在内联脚本里，而且是
   * 整串百分号编码的（`%7B%22…` 这种）：只扫 XHR / 长连接会整片漏掉。
   * 这里把内联脚本的文本（必要时解码一次）按与别处同一套规则扫一遍。
   */
  const scanInlineScripts = () => {
    try {
      const scripts = document.scripts || []
      let budget = 4 * 1024 * 1024
      for (let i = 0; i < scripts.length && budget > 0; i++) {
        const s = scripts[i]
        if (!s || s.src) continue
        let text = ''
        try {
          text = s.textContent || ''
        } catch (e) {
          continue
        }
        if (!text || text.length > budget) {
          if (text) budget = 0
          continue
        }
        budget -= text.length
        if (text.indexOf('.flv') < 0 && text.indexOf('.m3u8') < 0 && text.indexOf('.m3u') < 0 &&
            text.indexOf('.mp4') < 0 && text.indexOf('.webm') < 0 && text.indexOf('.m4v') < 0 &&
            text.indexOf('.mov') < 0 && text.indexOf('.mkv') < 0 &&
            text.indexOf('%2F') < 0 && text.indexOf('%2f') < 0) {
          continue
        }
        scanPayload(text)
        const decoded = pctDecodeTolerant(text)
        if (decoded !== text) scanPayload(decoded)
      }
    } catch (e) {}
  }

  // 内联脚本可能随水合/路由变化晚到：几个时间点各扫一次（都是只读且带预算）
  try {
    const rescan = () => {
      try {
        scanInlineScripts()
      } catch (e) {}
    }
    const rescanAll = () => {
      rescan()
      try {
        // 少数页面把数据放在非脚本的位置（属性 / 注释 / 模板）：
        // load 后再整页扫一遍（只此一次，带预算）
        const html = document.documentElement ? document.documentElement.outerHTML : ''
        if (html) scanPayload(pctDecodeTolerant(html))
      } catch (e) {}
    }
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', rescan, { once: true })
    } else {
      rescan()
    }
    window.addEventListener('load', rescanAll, { once: true })
    setTimeout(rescan, 1500)
    setTimeout(rescan, 5000)
  } catch (e) {}

  // ---- 观察点 1：XHR 的响应体（JSON 抓地址；HLS 主清单抓变体） ----
  try {
    const send = XMLHttpRequest.prototype.send
    if (typeof send === 'function') {
      XMLHttpRequest.prototype.send = function () {
        try {
          this.addEventListener('load', () => {
            try {
              const ct = this.getResponseHeader && this.getResponseHeader('Content-Type')
              const responseUrl = this.responseURL || this._url || ''
              const len = parseInt(this.getResponseHeader('Content-Length') || '0', 10) || 0
              if (len > SCAN_MAX_BYTES) return
              const type = this.responseType

              if (ct && /json/i.test(ct)) {
                let body = null
                if (type === '' || type === 'text') body = this.responseText
                else if (type === 'json') body = this.response
                if (body != null) scanPayload(body)
                return
              }
              if (isHlsResponse(responseUrl, ct)) {
                if (type === '' || type === 'text') {
                  scanPlaylistText(this.responseText, responseUrl)
                } else if (type === 'arraybuffer' && this.response instanceof ArrayBuffer) {
                  scanPlaylistText(new TextDecoder('utf-8', { fatal: false }).decode(this.response), responseUrl)
                }
              }
            } catch (e) {}
          })
        } catch (e) {}
        return send.apply(this, arguments)
      }
    }
  } catch (e) {}

  // ---- 观察点 2：fetch 的响应体（clone 解析，页面拿到的那份不动） ----
  try {
    const origFetch = window.fetch
    if (typeof origFetch === 'function') {
      window.fetch = function () {
        const p = origFetch.apply(this, arguments)
        try {
          p.then((resp) => {
            try {
              if (!resp || !resp.headers || typeof resp.clone !== 'function') return
              const ct = resp.headers.get('Content-Type') || ''
              const responseUrl = resp.url || ''
              const len = parseInt(resp.headers.get('Content-Length') || '0', 10) || 0
              if (len > SCAN_MAX_BYTES) return
              if (/json/i.test(ct)) {
                resp.clone().json().then((v) => scanPayload(v)).catch(() => {})
                return
              }
              if (isHlsResponse(responseUrl, ct)) {
                resp.clone().text().then((text) => scanPlaylistText(text, responseUrl)).catch(() => {})
              }
            } catch (e) {}
          }).catch(() => {})
        } catch (e) {}
        return p
      }
    }
  } catch (e) {}

  // ---- 观察点 3：WebSocket 消息帧（addEventListener 与 onmessage 两条路） ----
  try {
    const proto = WebSocket.prototype
    const origAdd = proto.addEventListener
    if (typeof origAdd === 'function') {
      proto.addEventListener = function (type, listener, options) {
        try {
          if (type === 'message' && typeof listener === 'function') {
            const wrapped = function (event) {
              try {
                scanFrame(event && event.data)
              } catch (e) {}
              return listener.apply(this, arguments)
            }
            return origAdd.call(this, type, wrapped, options)
          }
        } catch (e) {}
        return origAdd.apply(this, arguments)
      }
    }
    const desc = Object.getOwnPropertyDescriptor(proto, 'onmessage')
    if (desc && typeof desc.set === 'function' && typeof desc.get === 'function') {
      Object.defineProperty(proto, 'onmessage', {
        configurable: true,
        enumerable: !!desc.enumerable,
        get () {
          return desc.get.call(this)
        },
        set (fn) {
          let wrapped = fn
          if (typeof fn === 'function') {
            wrapped = function (event) {
              try {
                scanFrame(event && event.data)
              } catch (e) {}
              return fn.apply(this, arguments)
            }
          }
          try {
            return desc.set.call(this, wrapped)
          } catch (e) {
            return undefined
          }
        }
      })
    }
  } catch (e) {}

  // ---- 观察点 4：YouTube 取流（页面同源请求 InnerTube） ----
  //
  // 为什么必须在页面世界发请求：扩展后台（chrome-extension:// / moz-extension://）
  // 发出的跨域 POST 会带 `Origin: chrome-extension://…`，YouTube 的 InnerTube
  // 对这种来源直接回 HTTP 403；页面同源（Origin: https://www.youtube.com）请求
  // 则正常返回 200。内容脚本（隔离世界）通过 window.postMessage 委托这里发起，
  // 结果再 postMessage 回去；只处理带标记的请求，页面本身拿不到任何额外能力。
  //
  // 并行问两个会直接下发可用 url 的客户端：
  // - IOS_PRODUCER（客户端号 92）：H.264 + AAC、最高 1080p，地址不带 n 限速参数，
  //   不依赖登录 Cookie / PO Token，是稳定可用的主来源（也最容易合并成 MP4）；
  // - ANDROID_VR（客户端号 28）：能拿到 VP9 / AV1 / Opus 的高码率档位（最高 4K+），
  //   受 IP 信誉影响（部分网络会返回“请登录以确认不是机器人”），取得到就并入列表。
  try {
    const YT_PLAYER_URL = 'https://www.youtube.com/youtubei/v1/player?prettyPrint=false'
    const YT_PLAYER_CLIENTS = [
      {
        key: 'ios_producer',
        headerName: '92',
        headerVersion: '0.147.945',
        client: {
          clientName: 'IOS_PRODUCER',
          clientVersion: '0.147.945',
          deviceMake: 'Apple',
          deviceModel: 'iPhone16,2',
          osName: 'iPhone',
          osVersion: '18.3.2.22D82',
          userAgent: 'com.google.ios.youtubeproducer/0.147.945 (iPhone16,2; U; CPU iOS 18_3_2 like Mac OS X;)'
        }
      },
      {
        key: 'android_vr',
        headerName: '28',
        headerVersion: '1.60.19',
        client: {
          clientName: 'ANDROID_VR',
          clientVersion: '1.60.19',
          deviceMake: 'Oculus',
          deviceModel: 'Quest 3',
          androidSdkVersion: 32,
          osName: 'Android',
          osVersion: '12',
          userAgent: 'com.google.android.apps.youtube.vr.oculus/1.60.19 (Linux; U; Android 12; en_US; Quest 3; Build/SQ3A.220605.009.A1) gzip'
        }
      }
    ]

    const ytPlayabilityError = (status, reason) => {
      const text = `${reason || ''}`
      if (status === 'LOGIN_REQUIRED' || /sign in|not a bot|login required/i.test(text)) {
        return 'YouTube 要求登录或人机验证，暂时无法获取视频流'
      }
      if (/age/i.test(text)) {
        return '该视频有年龄限制，无法获取视频流'
      }
      if (/unavailable|not available|removed|private/i.test(text)) {
        return '该视频不可用（可能已删除、私有或受地区限制）'
      }
      return text || `视频不可用（${status || 'UNKNOWN'}）`
    }

    const ytNormalizeFormats = (streamingData) => {
      const sd = streamingData && typeof streamingData === 'object' ? streamingData : {}
      const list = Array.isArray(sd.adaptiveFormats) ? sd.adaptiveFormats : []
      const formats = []
      list.forEach((f) => {
        if (!f || typeof f.url !== 'string' || !/^https?:\/\//i.test(f.url)) return
        const mimeType = `${f.mimeType || ''}`
        const mime = mimeType.toLowerCase()
        if (!mime.startsWith('video/') && !mime.startsWith('audio/')) return
        const codecMatch = mimeType.match(/codecs="([^"]+)"/i)
        formats.push({
          itag: Number(f.itag) || 0,
          mimeType,
          codecs: codecMatch ? codecMatch[1] : '',
          width: Number(f.width) || 0,
          height: Number(f.height) || 0,
          fps: Number(f.fps) || 0,
          bitrate: Number(f.bitrate) || 0,
          averageBitrate: Number(f.averageBitrate) || 0,
          contentLength: Number(f.contentLength) || 0,
          qualityLabel: `${f.qualityLabel || ''}`,
          audioQuality: `${f.audioQuality || ''}`,
          audioSampleRate: Number(f.audioSampleRate) || 0,
          audioChannels: Number(f.audioChannels) || 0,
          url: f.url
        })
      })
      return formats
    }

    const ytFetchForClient = async (videoId, cfg, lang) => {
      if (!nativeFetch) return { ok: false, error: '当前环境不支持取流' }
      const controller = typeof AbortController === 'function' ? new AbortController() : null
      const timer = controller ? setTimeout(() => { try { controller.abort() } catch (_) {} }, 12000) : null
      try {
        const client = Object.assign({}, cfg.client, { hl: lang || 'en', gl: 'US' })
        const resp = await nativeFetch(YT_PLAYER_URL, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-YouTube-Client-Name': cfg.headerName,
            'X-YouTube-Client-Version': cfg.headerVersion
          },
          body: JSON.stringify({
            context: { client },
            videoId,
            contentCheckOk: true,
            racyCheckOk: true
          }),
          credentials: 'same-origin',
          cache: 'no-store',
          signal: controller ? controller.signal : undefined
        })
        if (!resp || !resp.ok) {
          return { ok: false, error: `请求失败（HTTP ${resp ? resp.status : '?'}）` }
        }
        let data = null
        try {
          data = await resp.json()
        } catch (e) {
          return { ok: false, error: '响应解析失败' }
        }
        const play = data && data.playabilityStatus ? data.playabilityStatus : null
        const status = play && play.status ? `${play.status}` : ''
        if (status && status !== 'OK') {
          return { ok: false, error: ytPlayabilityError(status, play && play.reason) }
        }
        const details = (data && data.videoDetails) || {}
        const thumbs = details.thumbnail && Array.isArray(details.thumbnail.thumbnails)
          ? details.thumbnail.thumbnails
          : []
        const cover = thumbs.length > 0 ? `${thumbs[thumbs.length - 1].url || ''}` : ''
        const formats = ytNormalizeFormats(data && data.streamingData)
        if (formats.length === 0) {
          return { ok: false, error: '没有可用的视频流' }
        }
        return {
          ok: true,
          client: cfg.key,
          title: `${details.title || ''}`,
          author: `${details.author || ''}`,
          duration: Number(details.lengthSeconds) || 0,
          cover,
          live: !!details.isLiveContent,
          formats
        }
      } catch (e) {
        const msg = e && e.name === 'AbortError' ? '请求超时' : (e && e.message ? e.message : '网络错误')
        return { ok: false, error: msg }
      } finally {
        if (timer) clearTimeout(timer)
      }
    }

    const handleYouTubePlayerRequest = async (payload) => {
      const id = payload && payload.id
      if (!id) return
      const videoId = `${(payload && payload.videoId) || ''}`
      let results = []
      if (!/^[0-9A-Za-z_-]{11}$/.test(videoId)) {
        results = [{ ok: false, error: '无效的 YouTube 视频 ID' }]
      } else {
        const lang = `${(payload && payload.lang) || ''}`.trim() || 'en'
        results = await Promise.all(
          YT_PLAYER_CLIENTS.map((cfg) => ytFetchForClient(videoId, cfg, lang))
        )
      }
      try {
        window.postMessage({ __lerxuYouTubePlayerResult: { id, results } }, '*')
      } catch (e) {}
    }

    window.addEventListener('message', (event) => {
      try {
        if (event.source !== window) return
        const data = event.data
        if (!data || !data.__lerxuYouTubePlayer) return
        const host = `${location.hostname || ''}`.toLowerCase()
        const isYouTube = host === 'youtube.com' || host.endsWith('.youtube.com') ||
          host === 'youtu.be' || host.endsWith('.youtu.be')
        if (!isYouTube) return
        handleYouTubePlayerRequest(data.__lerxuYouTubePlayer)
      } catch (e) {}
    })
  } catch (e) {}
})()
