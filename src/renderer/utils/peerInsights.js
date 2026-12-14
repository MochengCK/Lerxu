import { searchInfoSync } from '@shared/utils/ip2region'
import { peerIdParser } from '@shared/utils'
import i18n from '@/plugins/i18n'

// IP 归属地缓存：查询走 ip2region，结果按 IP 复用（组件内外共用同一份）
const { t } = i18n.global

const ipInfoCache = new Map()

// Module-level country name -> ISO code map (built once, not per call).
const COUNTRY_NAME_TO_CODE = {
    // 亚洲
    中国: 'CN',
    日本: 'JP',
    韩国: 'KR',
    印度: 'IN',
    新加坡: 'SG',
    泰国: 'TH',
    马来西亚: 'MY',
    马拉雅: 'MY',
    印度尼西亚: 'ID',
    菲律宾: 'PH',
    越南: 'VN',
    香港: 'HK',
    台湾: 'TW',
    澳门: 'MO',
    蒙古: 'MN',
    朝鲜: 'KP',
    缅甸: 'MM',
    老挝: 'LA',
    柬埔寨: 'KH',
    文莱: 'BN',
    东帝汶: 'TL',
    尼泊尔: 'NP',
    不丹: 'BT',
    孟加拉国: 'BD',
    斯里兰卡: 'LK',
    马尔代夫: 'MV',
    巴基斯坦: 'PK',
    阿富汗: 'AF',
    哈萨克斯坦: 'KZ',
    乌兹别克斯坦: 'UZ',
    土库曼斯坦: 'TM',
    吉尔吉斯斯坦: 'KG',
    塔吉克斯坦: 'TJ',
    // 欧洲
    英国: 'GB',
    'United Kingdom': 'GB',
    UK: 'GB',
    'Great Britain': 'GB',
    England: 'GB',
    Scotland: 'GB',
    Wales: 'GB',
    'Northern Ireland': 'GB',
    法国: 'FR',
    France: 'FR',
    德国: 'DE',
    Germany: 'DE',
    意大利: 'IT',
    Italy: 'IT',
    西班牙: 'ES',
    Spain: 'ES',
    荷兰: 'NL',
    Netherlands: 'NL',
    'The Netherlands': 'NL',
    Holland: 'NL',
    瑞士: 'CH',
    Switzerland: 'CH',
    瑞典: 'SE',
    Sweden: 'SE',
    波兰: 'PL',
    Poland: 'PL',
    比利时: 'BE',
    Belgium: 'BE',
    奥地利: 'AT',
    Austria: 'AT',
    挪威: 'NO',
    Norway: 'NO',
    丹麦: 'DK',
    Denmark: 'DK',
    芬兰: 'FI',
    Finland: 'FI',
    爱尔兰: 'IE',
    Ireland: 'IE',
    'Republic of Ireland': 'IE',
    葡萄牙: 'PT',
    Portugal: 'PT',
    希腊: 'GR',
    Greece: 'GR',
    捷克: 'CZ',
    'Czech Republic': 'CZ',
    Czechia: 'CZ',
    匈牙利: 'HU',
    Hungary: 'HU',
    罗马尼亚: 'RO',
    Romania: 'RO',
    乌克兰: 'UA',
    Ukraine: 'UA',
    俄罗斯: 'RU',
    Russia: 'RU',
    'Russian Federation': 'RU',
    白俄罗斯: 'BY',
    Belarus: 'BY',
    保加利亚: 'BG',
    Bulgaria: 'BG',
    塞尔维亚: 'RS',
    Serbia: 'RS',
    克罗地亚: 'HR',
    Croatia: 'HR',
    斯洛伐克: 'SK',
    Slovakia: 'SK',
    斯洛文尼亚: 'SI',
    Slovenia: 'SI',
    立陶宛: 'LT',
    Lithuania: 'LT',
    拉脱维亚: 'LV',
    Latvia: 'LV',
    爱沙尼亚: 'EE',
    Estonia: 'EE',
    冰岛: 'IS',
    Iceland: 'IS',
    卢森堡: 'LU',
    Luxembourg: 'LU',
    马耳他: 'MT',
    Malta: 'MT',
    摩纳哥: 'MC',
    Monaco: 'MC',
    列支敦士登: 'LI',
    Liechtenstein: 'LI',
    安道尔: 'AD',
    Andorra: 'AD',
    圣马力诺: 'SM',
    'San Marino': 'SM',
    梵蒂冈: 'VA',
    'Vatican City': 'VA',
    Cyprus: 'CY',
    塞浦路斯: 'CY',
    Moldova: 'MD',
    摩尔多瓦: 'MD',
    欧洲: 'EU',
    Europe: 'EU',
    欧盟: 'EU',
    欧洲联盟: 'EU',
    'European Union': 'EU',
    EU: 'EU',
    // 北美洲
    美国: 'US',
    加拿大: 'CA',
    安大略: 'CA',
    安大略省: 'CA',
    Ontario: 'CA',
    魁北克: 'CA',
    魁北克省: 'CA',
    Quebec: 'CA',
    不列颠哥伦比亚: 'CA',
    不列颠哥伦比亚省: 'CA',
    'British Columbia': 'CA',
    卑诗: 'CA',
    卑诗省: 'CA',
    Alberta: 'CA',
    阿尔伯塔: 'CA',
    阿尔伯塔省: 'CA',
    Manitoba: 'CA',
    马尼托巴: 'CA',
    马尼托巴省: 'CA',
    Saskatchewan: 'CA',
    萨斯喀彻温: 'CA',
    萨斯喀彻温省: 'CA',
    'Nova Scotia': 'CA',
    新斯科舍: 'CA',
    新斯科舍省: 'CA',
    'New Brunswick': 'CA',
    新不伦瑞克: 'CA',
    新不伦瑞克省: 'CA',
    'Newfoundland and Labrador': 'CA',
    纽芬兰与拉布拉多: 'CA',
    纽芬兰与拉布拉多省: 'CA',
    'Prince Edward Island': 'CA',
    爱德华王子岛: 'CA',
    爱德华王子岛省: 'CA',
    Yukon: 'CA',
    育空: 'CA',
    'Northwest Territories': 'CA',
    西北地区: 'CA',
    Nunavut: 'CA',
    努纳武特: 'CA',
    墨西哥: 'MX',
    古巴: 'CU',
    牙买加: 'JM',
    海地: 'HT',
    多米尼加: 'DO',
    巴拿马: 'PA',
    哥斯达黎加: 'CR',
    危地马拉: 'GT',
    洪都拉斯: 'HN',
    尼加拉瓜: 'NI',
    萨尔瓦多: 'SV',
    伯利兹: 'BZ',
    // 南美洲
    巴西: 'BR',
    阿根廷: 'AR',
    智利: 'CL',
    秘鲁: 'PE',
    哥伦比亚: 'CO',
    委内瑞拉: 'VE',
    厄瓜多尔: 'EC',
    玻利维亚: 'BO',
    巴拉圭: 'PY',
    乌拉圭: 'UY',
    圭亚那: 'GY',
    苏里南: 'SR',
    // 大洋洲
    澳大利亚: 'AU',
    新西兰: 'NZ',
    斐济: 'FJ',
    巴布亚新几内亚: 'PG',
    所罗门群岛: 'SB',
    瓦努阿图: 'VU',
    萨摩亚: 'WS',
    汤加: 'TO',
    // 非洲
    南非: 'ZA',
    'South Africa': 'ZA',
    埃及: 'EG',
    Egypt: 'EG',
    尼日利亚: 'NG',
    Nigeria: 'NG',
    肯尼亚: 'KE',
    Kenya: 'KE',
    埃塞俄比亚: 'ET',
    Ethiopia: 'ET',
    加纳: 'GH',
    Ghana: 'GH',
    坦桑尼亚: 'TZ',
    Tanzania: 'TZ',
    乌干达: 'UG',
    Uganda: 'UG',
    阿尔及利亚: 'DZ',
    Algeria: 'DZ',
    摩洛哥: 'MA',
    Morocco: 'MA',
    突尼斯: 'TN',
    Tunisia: 'TN',
    利比亚: 'LY',
    Libya: 'LY',
    苏丹: 'SD',
    Sudan: 'SD',
    索马里: 'SO',
    Somalia: 'SO',
    津巴布韦: 'ZW',
    Zimbabwe: 'ZW',
    赞比亚: 'ZM',
    Zambia: 'ZM',
    莫桑比克: 'MZ',
    Mozambique: 'MZ',
    博茨瓦纳: 'BW',
    Botswana: 'BW',
    纳米比亚: 'NA',
    Namibia: 'NA',
    安哥拉: 'AO',
    Angola: 'AO',
    喀麦隆: 'CM',
    Cameroon: 'CM',
    塞内加尔: 'SN',
    Senegal: 'SN',
    科特迪瓦: 'CI',
    'Côte d’Ivoire': 'CI',
    "Côte d'Ivoire": 'CI',
    "Cote d'Ivoire": 'CI',
    'Cote d Ivoire': 'CI',
    'Ivory Coast': 'CI',
    马达加斯加: 'MG',
    Madagascar: 'MG',
    毛里求斯: 'MU',
    Mauritius: 'MU',
    // 中东
    土耳其: 'TR',
    以色列: 'IL',
    沙特阿拉伯: 'SA',
    阿联酋: 'AE',
    伊朗: 'IR',
    伊拉克: 'IQ',
    叙利亚: 'SY',
    约旦: 'JO',
    黎巴嫩: 'LB',
    科威特: 'KW',
    卡塔尔: 'QA',
    巴林: 'BH',
    阿曼: 'OM',
    也门: 'YE'
  }

export function getPeerInfo (ip) {
  if (!ip) return null
  const key = `${ip}`
  if (ipInfoCache.has(key)) {
    return ipInfoCache.get(key)
  }
  let info = null
  if (isPrivateIp(ip)) {
    info = { location: '-', countryCode: 'local' }
  } else {
    const result = searchInfoSync(ip)
    if (result && result.region) {
      let location = '-'
      if (result.country) location = result.country
      else if (result.province) location = result.province
      else if (result.city) location = result.city
      let code = result.countryCode || null
      if (!code) {
        const candidates = [result.country, result.province, result.city]
        for (const value of candidates) {
          code = countryNameToCode(value)
          if (code) break
        }
      }
      info = { location, countryCode: code }
    }
  }
  if (!info) info = { location: '-', countryCode: null }
  ipInfoCache.set(key, info)
  return info
}

export function getPeerCountryCode (ip) {
  const info = getPeerInfo(ip)
  return info ? info.countryCode : null
}

export function getPeerCountryClass (ip) {
  const code = getPeerCountryCode(ip)
  if (!code) return ''
  if (code === 'local') {
    return ['mo-peer-flag', 'mo-peer-flag-local']
  }
  return ['fi', `fi-${code.toLowerCase()}`, 'mo-peer-flag']
}

export function getPeerLocation (ip) {
  const info = getPeerInfo(ip)
  return info ? info.location : '-'
}

export function countryNameToCode (countryName) {
  const name = `${countryName || ''}`.trim()
  if (!name) return null
  return COUNTRY_NAME_TO_CODE[name] || null
}

export function isPrivateIp (ip) {
  const value = `${ip || ''}`.trim()
  if (!value) return false
  const lower = value.toLowerCase()
  if (lower === 'localhost') return true
  if (lower === '::1') return true
  if (lower.startsWith('fc') || lower.startsWith('fd')) return true
  if (lower.startsWith('fe80:')) return true
  const parts = value.split('.').map(p => Number(p))
  if (parts.length !== 4 || parts.some(n => Number.isNaN(n))) return false
  const [a, b] = parts
  if (a === 10) return true
  if (a === 127) return true
  if (a === 192 && b === 168) return true
  if (a === 169 && b === 254) return true
  if (a === 172 && b >= 16 && b <= 31) return true
  return false
}

// ---------------------------------------------------------------------------
// 失败分类 / 客户端识别 / 来源 / 封禁原因 / 协议与状态文案
// 从 TaskPeers.vue 抽出，均为「peer 对象 → 展示文案」的纯函数（i18n 走全局实例）。

export function classifyFailType (peer) {
  let errorText = ''
  if (peer) {
    errorText = `${peer.error || peer.errorMessage || peer.failureReason || peer.disconnectReason || peer.reason || ''}`.toLowerCase()
  }
  if (!peer) return 'tcp'
  if (peer.utp === true || peer.protocol === 'utp' || peer.protocol === 'UTP' || errorText.includes('utp')) {
    return 'utp'
  }
  if (peer.udpHolePunch === true || peer.udpHolePunching === true || peer.holePunch === true || peer.holePunching === true || peer.udpPunching === true || errorText.includes('punch') || errorText.includes('hole') || errorText.includes('udp')) {
    return 'udp'
  }
  return 'tcp'
}

export function getPeerIdPrefix (peer) {
  const peerId = typeof peer === 'string' ? peer : (peer && peer.peerId)
  if (!peerId) return ''
  let decoded = ''
  try {
    decoded = unescape(peerId)
  } catch (e) {
    decoded = `${peerId}`
  }
  const value = `${decoded || peerId}`.trim()
  if (!value) return ''
  return value.length >= 8 ? value.slice(0, 8) : value
}

export function getSafePeerIdPrefix (peer) {
  const prefix = getPeerIdPrefix(peer)
  if (!prefix) return ''
  if (!/^[A-Za-z0-9-]+$/.test(prefix)) {
    return ''
  }
  return prefix
}

/* 引擎给出的客户端描述（task.getPeers 的 client 字段）：BEP 10 扩展握手
   自报的 "v" 优先（如 "qBittorrent/4.6.0"），否则由 peer_id 前缀解析并
   自带版本（如 "qBittorrent 4.5.7" / "Unknown(FG)"）。 */
export function getEngineClientName (peer) {
  if (typeof peer !== 'object' || !peer) return ''
  const raw = peer.clientName || peer.client || peer.client_name || peer.userAgent || peer.agent || peer.name || ''
  return `${raw}`.trim()
}

export function isPeerClientUnknown (peer) {
  const peerId = typeof peer === 'string' ? peer : (peer && peer.peerId)
  const result = peerIdParser(peerId)
  if (result !== 'task.peer-client-unknown') {
    return false
  }
  // 前端解析器认不出、引擎也没有可用描述才算「未知」
  return !getEngineClientName(peer)
}

export function renderPeerClient (peer) {
  const peerId = typeof peer === 'string' ? peer : (peer && peer.peerId)
  const result = peerIdParser(peerId)
  if (result !== 'task.peer-client-unknown') {
    return result
  }
  // 前端解析器认不出（未知前缀 / 非 Azureus 风格 peerId）：改用引擎给的
  // 描述兜底——它本身已带版本号，再拼 " / N/A" 只会让同一列一半带 N/A
  // 一半不带（用户反馈的「客户端后面多个 N/A」正是如此）。
  const engineName = getEngineClientName(peer)
  if (engineName) {
    return engineName
  }
  const prefix = getSafePeerIdPrefix(peer)
  return prefix || '-'
}

export function getPeerSource (peer) {
  if (!peer) return '-'
  const source = `${peer.source || ''}`.toLowerCase()
  if (source === 'lsd') return t('task.peer-source-lsd')
  if (source === 'dht') return t('task.peer-source-dht')
  if (source === 'pex') return t('task.peer-source-pex')
  if (source === 'tracker') return t('task.peer-source-tracker')
  if (source === 'holepunch') return t('task.peer-source-holepunch')
  if (source === 'incoming') return t('task.peer-source-incoming')
  if (source === 'manual') return t('task.peer-source-manual')
  if (source === 'auto') return t('task.peer-source-auto')
  if (peer.localPeer === 'true' || peer.localPeer === true) return t('task.peer-source-lsd')
  if (peer.fromDHT === 'true' || peer.fromDHT === true) return t('task.peer-source-dht')
  if (peer.fromPEX === 'true' || peer.fromPEX === true) return t('task.peer-source-pex')
  return '-'
}

export function isAutoBannedPeer (peer) {
  if (!peer) return false
  return `${peer.source || ''}`.toLowerCase() === 'auto'
}

export function getBanReasonText (peer) {
  if (!peer) return ''
  const reason = `${peer.banReason || ''}`.toLowerCase()
  // 引擎实际写入的原因码（xfer-bt 的 AutoBanReason）：leech / dead / flood / dial，
  // 外加名单类 ban_list 与手动 manual。以前只映射 idle/bad_data/... 这些**旧码**，
  // 真实原因全部落进下面的 source 兜底，于是所有自动封禁都显示"被引擎自动封禁"。
  if (reason === 'leech') return t('task.peer-ban-reason-leech')
  if (reason === 'dead') return t('task.peer-ban-reason-dead')
  if (reason === 'flood') return t('task.peer-ban-reason-flood')
  if (reason === 'dial') return t('task.peer-ban-reason-dial')
  if (reason === 'idle') return t('task.peer-ban-reason-idle')
  if (reason === 'bad_data') return t('task.peer-ban-reason-bad-data')
  if (reason === 'ban_list') return t('task.peer-ban-reason-ban-list')
  if (reason === 'zero_progress') return t('task.peer-ban-reason-zero-progress')
  if (reason === 'snubbing') return t('task.peer-ban-reason-snubbing')
  if (reason === 'manual') return t('task.peer-ban-reason-manual')
  if (reason === 'auto') return t('task.peer-ban-reason-auto')
  // 未知原因时回退到 source 显示
  const source = `${peer.source || ''}`.toLowerCase()
  if (source === 'auto') return t('task.peer-ban-reason-auto')
  if (source === 'manual') return t('task.peer-ban-reason-manual')
  return t('task.peer-ban-reason-auto')
}

/// 封禁原因的**短标签**（分组行汇总用；完整句式见 getBanReasonText）
export function getBanReasonShort (peer) {
  if (!peer) return ''
  const reason = `${peer.banReason || ''}`.toLowerCase()
  const map = {
    leech: 'task.peer-ban-short-leech',
    dead: 'task.peer-ban-short-dead',
    flood: 'task.peer-ban-short-flood',
    dial: 'task.peer-ban-short-dial',
    idle: 'task.peer-ban-short-idle',
    bad_data: 'task.peer-ban-short-bad-data',
    ban_list: 'task.peer-ban-short-ban-list',
    zero_progress: 'task.peer-ban-short-zero-progress',
    snubbing: 'task.peer-ban-short-snubbing',
    manual: 'task.peer-ban-short-manual',
    auto: 'task.peer-ban-short-auto'
  }
  if (map[reason]) return t(map[reason])
  const source = `${peer.source || ''}`.toLowerCase()
  if (source === 'manual') return t('task.peer-ban-short-manual')
  return t('task.peer-ban-short-auto')
}

export function getPeerProtocol (peer) {
  if (!peer) return '-'
  const protocol = `${peer.protocol || ''}`.toLowerCase()
  if (protocol === 'tcp') return t('task.peer-protocol-tcp')
  if (protocol === 'utp') return t('task.peer-protocol-utp')
  if (protocol === 'tcp-ext') return t('task.peer-protocol-tcp-ext')
  if (protocol === 'utp-ext') return t('task.peer-protocol-utp-ext')
  return protocol || '-'
}

export function getPeerEncryption (peer) {
  if (!peer) return '-'
  const encrypted = peer.encrypted
  if (encrypted === null || encrypted === undefined) return '-'
  if (encrypted === true || encrypted === 'true' || encrypted === '1' || encrypted === 1) {
    return t('task.peer-encryption-mse')
  }
  return t('task.peer-encryption-plaintext')
}

// 状态列短文案：下载中/上传中/做种中固定显示两个字（下载/上传/做种），
// 多状态以「/」连接（如「下载/上传」）；其余状态（空闲/已封禁/连接中）
// 无简写，直接用完整文案
const PEER_STATUS_SHORT_KEY = {
  downloading: 'task.peer-status-downloading-short',
  uploading: 'task.peer-status-uploading-short',
  seeding: 'task.peer-status-seeding-short'
}

export function getPeerStates (peer) {
  if (!peer) return []
  if (Array.isArray(peer.peerStates) && peer.peerStates.length > 0) {
    return peer.peerStates
  }
  const status = `${peer.engineStatus || ''}`.toLowerCase()
  return status ? [status] : []
}

export function getPeerStatusLabel (state) {
  switch (state) {
    case 'banned': return t('task.peer-status-banned')
    case 'attempting': return t('task.peer-status-attempting')
    case 'downloading': return t('task.peer-status-downloading')
    case 'uploading': return t('task.peer-status-uploading')
    case 'seeding': return t('task.peer-status-seeding')
    case 'idle': return t('task.peer-status-idle')
    default: return '-'
  }
}

export function getPeerStatusShort (peer) {
  const states = getPeerStates(peer)
  if (states.length === 0) return '-'
  return states
    .map((s) => (PEER_STATUS_SHORT_KEY[s] ? t(PEER_STATUS_SHORT_KEY[s]) : getPeerStatusLabel(s)))
    .join('/')
}
