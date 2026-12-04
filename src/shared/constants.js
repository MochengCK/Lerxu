export const EMPTY_STRING = ''
export const PORTABLE_EXECUTABLE_DIR = process.env.PORTABLE_EXECUTABLE_DIR
export const IS_PORTABLE = PORTABLE_EXECUTABLE_DIR && PORTABLE_EXECUTABLE_DIR !== EMPTY_STRING

export const APP_THEME = {
  AUTO: 'auto',
  LIGHT: 'light',
  DARK: 'dark'
}

export const APP_RUN_MODE = {
  STANDARD: 1,
  TRAY: 2,
  HIDE_TRAY: 3
}

export const ADD_TASK_TYPE = {
  URI: 'uri',
  TORRENT: 'torrent'
}

export const TASK_STATUS = {
  ACTIVE: 'active',
  WAITING: 'waiting',
  PAUSED: 'paused',
  ERROR: 'error',
  COMPLETE: 'complete',
  REMOVED: 'removed',
  SEEDING: 'seeding',
  MERGING: 'merging'
}

export const LOG_LEVELS = [
  'error',
  'warn',
  'info',
  'verbose',
  'debug',
  'silly'
]

export const MAX_NUM_OF_DIRECTORIES = 5

/**
 * **前端的播放功能暂时停用**（2026-10-06 用户要求："暂时先把前端的播放功能给禁用掉"）。
 *
 * 播放链路（引擎出帧 / 边下边播 / 独立播放器窗口）还在收尾，先把**功能整体关掉**，
 * 关在**这一个开关**上：
 * · **界面**：任务详情的「操作」列（播放按钮那一列）整列不渲染 —— **入口在前端看不见**，
 *   而不是"按钮还在、点了没反应"；
 * · **主进程**：`Application.openMediaPlayer` 开头直接返回 `error: 'disabled'` ——
 *   除了界面，人工点播放之外还有"等数据"的**自动重试**那条内部路径，那道拦截管住它。
 *
 * 两边读的是同一份常量，所以以后**新增**播放入口也会自动被同一条规则拦住。
 * 关掉的只是"能不能发起播放"，播放器与引擎那一整套实现**一行都没动** ——
 * 恢复播放把这里改回 `true` 即可。
 */
export const MEDIA_PLAYER_ENABLED = false

export const ENGINE_RPC_HOST = '127.0.0.1'
export const ENGINE_RPC_PORT = 16800
// MCP（Model Context Protocol）服务默认端口：给本机 AI Agent 调用引擎用
export const ENGINE_MCP_PORT = 16801
export const ENGINE_MAX_CONCURRENT_DOWNLOADS = 10
export const ENGINE_MAX_CONNECTION_PER_SERVER = 128
export const ENGINE_CONNECTION_FALLBACK = {
  defaultMax: 16,
  max: 16,
  splitMax: 16
}
export const ENGINE_CONNECTION_POLICY = {
  xfercore: { defaultMax: 32, max: 128, splitMax: 128 },
  xferrust: { defaultMax: 32, max: 128, splitMax: 128 },
  'aria2-1.36.0': { defaultMax: 64, max: 64, splitMax: 64 },
  'aria2-1.37.0': { defaultMax: 16, max: 16, splitMax: 16 }
}

// Local app HTTP endpoint for browser extension
export const APP_HTTP_PORT = 16900

export const BUILTIN_ED2K_SERVERS = [
  // 来源: emule-security.org + shortypower.org (2026-07-31)
  // 按活跃用户数排序,定期根据上述站点更新
  '176.123.5.89:4725', // eMule Sunrise (~49K users, 20M files)
  '45.82.80.155:5687', // eMule Security (~46K users, 25M files)
  '91.208.162.87:4232', // Sharing-Devils No.4 (~7.8K users, 3.6M files)
  '37.15.61.236:4232', // Mazinga Server (~6.4K users, 1.4M files)
  '85.121.5.137:4232', // Sharing-Devils No.2 (~5.6K users, 2.7M files)
  '213.252.245.239:43333', // Astra-3 (~3.3K users, 1.6M files)
  '185.25.48.89:18357', // Akteon Server (~2.4K users, 1.2M files)
  '213.252.245.239:33333', // Astra-5 (~2.2K users, 1.3M files)
  '185.237.185.226:31031' // Gaal Server (~262 users, 164K files)
]

// BT 反吸血内置订阅源 / 客户端规则：属于**应用层**，引擎启动后由这里通过
// bt.seedAntiLeech 注入（引擎自身不内置任何来源）。
// same id 的内置源再次注入时只会校正名称与 URL（上游地址失效可随版本更新）。
export const BUILTIN_ANTILEECH_SOURCES = [
  {
    id: 'builtin-naunter',
    name: 'Naunter BT BlockLists',
    url: 'https://raw.githubusercontent.com/Naunter/BT_BlockLists/master/bt_blocklists.gz'
  },
  {
    id: 'builtin-pbh',
    name: 'PBH BTN Collected Rules',
    // 旧路径 ip-blacklist.txt 已被仓库移除（恒 404），这里是合并后的全量列表
    url: 'https://raw.githubusercontent.com/PBH-BTN/BTN-Collected-Rules/main/combine/all.txt'
  }
]

export const BUILTIN_ANTILEECH_RULES = [
  { label: '迅雷', target: 'peer_id', pattern: '-XL' },
  { label: '迅雷（SD）', target: 'peer_id', pattern: '-SD' },
  { label: '迅雷', target: 'client_name', pattern: 'xunlei' },
  { label: '迅雷 Thunder', target: 'client_name', pattern: 'thunder' }
]

export const UNKNOWN_PEERID = '%00%00%00%00%00%00%00%00%00%00%00%00%00%00%00%00%00%00%00%00'
export const UNKNOWN_PEERID_NAME = 'task.peer-client-unknown'
export const GRAPHIC = '░▒▓█'

export const ONE_SECOND = 1000
export const ONE_MINUTE = ONE_SECOND * 60
export const ONE_HOUR = ONE_MINUTE * 60

// 12 Hours
export const AUTO_SYNC_TRACKER_INTERVAL = ONE_HOUR * 12

// 24 Hours
export const AUTO_SYNC_ED2K_SERVER_INTERVAL = ONE_HOUR * 24

export const MAX_BT_TRACKER_LENGTH = 6144

/**
 * ngosang/trackerslist：仓库已归档，列表不再新增，但内容仍然有效，且不少
 * 客户端只认这一份。保留 raw；CDN 走 fastly 节点——默认的 cdn.jsdelivr.net
 * 对这个仓库实测不可达（2026-10 校验）。
 *
 * @see https://github.com/ngosang/trackerslist
 */
export const NGOSANG_TRACKERS_BEST_URL = 'https://raw.githubusercontent.com/ngosang/trackerslist/master/trackers_best.txt'
export const NGOSANG_TRACKERS_BEST_IP_URL = 'https://raw.githubusercontent.com/ngosang/trackerslist/master/trackers_best_ip.txt'

export const NGOSANG_TRACKERS_BEST_URL_CDN = 'https://fastly.jsdelivr.net/gh/ngosang/trackerslist/trackers_best.txt'
export const NGOSANG_TRACKERS_BEST_IP_URL_CDN = 'https://fastly.jsdelivr.net/gh/ngosang/trackerslist/trackers_best_ip.txt'

/**
 * XIU2/TrackersListCollection：仍在每日更新，是默认订阅的主力。
 * CDN 同样走 fastly 节点（cdn.jsdelivr.net 在部分网络下不稳定）。
 *
 * @see https://github.com/XIU2/TrackersListCollection
 */
export const XIU2_TRACKERS_BEST_URL = 'https://raw.githubusercontent.com/XIU2/TrackersListCollection/master/best.txt'
export const XIU2_TRACKERS_ALL_URL = 'https://raw.githubusercontent.com/XIU2/TrackersListCollection/master/all.txt'
export const XIU2_TRACKERS_HTTP_URL = 'https://raw.githubusercontent.com/XIU2/TrackersListCollection/master/http.txt'

export const XIU2_TRACKERS_BEST_URL_CDN = 'https://fastly.jsdelivr.net/gh/XIU2/TrackersListCollection/best.txt'
export const XIU2_TRACKERS_ALL_URL_CDN = 'https://fastly.jsdelivr.net/gh/XIU2/TrackersListCollection/all.txt'
export const XIU2_TRACKERS_HTTP_URL_CDN = 'https://fastly.jsdelivr.net/gh/XIU2/TrackersListCollection/http.txt'

// For bt-exclude-tracker
export const XIU2_TRACKERS_BLACK_URL = 'https://fastly.jsdelivr.net/gh/XIU2/TrackersListCollection/blacklist.txt'

/**
 * 已下线的源：ngosang 仓库归档后 `all` / `all_ip` 不再更新，内容只是 best 的超集，
 * 2026-10 从选项里移除。三种历史 URL 形式都列在这里，供配置迁移时剔除
 * （含已弃用的 cdn.jsdelivr.net 写法）。
 */
export const RETIRED_TRACKER_SOURCES = [
  'https://raw.githubusercontent.com/ngosang/trackerslist/master/trackers_all.txt',
  'https://raw.githubusercontent.com/ngosang/trackerslist/master/trackers_all_ip.txt',
  'https://fastly.jsdelivr.net/gh/ngosang/trackerslist/trackers_all.txt',
  'https://fastly.jsdelivr.net/gh/ngosang/trackerslist/trackers_all_ip.txt',
  'https://cdn.jsdelivr.net/gh/ngosang/trackerslist/trackers_all.txt',
  'https://cdn.jsdelivr.net/gh/ngosang/trackerslist/trackers_all_ip.txt'
]

export const TRACKER_SOURCE_OPTIONS = [
  {
    label: 'ngosang/trackerslist',
    options: [
      {
        value: NGOSANG_TRACKERS_BEST_URL,
        isDefault: true,
        label: 'trackers_best.txt',
        cdn: false
      },
      {
        value: NGOSANG_TRACKERS_BEST_IP_URL,
        isDefault: true,
        label: 'trackers_best_ip.txt',
        cdn: false
      },
      {
        value: NGOSANG_TRACKERS_BEST_URL_CDN,
        label: 'trackers_best.txt',
        cdn: true
      },
      {
        value: NGOSANG_TRACKERS_BEST_IP_URL_CDN,
        label: 'trackers_best_ip.txt',
        cdn: true
      },
    ]
  },
  {
    label: 'XIU2/TrackersListCollection',
    options: [
      {
        value: XIU2_TRACKERS_BEST_URL,
        isDefault: true,
        label: 'best.txt',
        cdn: false
      },
      {
        value: XIU2_TRACKERS_ALL_URL,
        label: 'all.txt',
        cdn: false
      },
      {
        value: XIU2_TRACKERS_HTTP_URL,
        isDefault: true,
        label: 'http.txt',
        cdn: false
      },
      {
        value: XIU2_TRACKERS_BEST_URL_CDN,
        label: 'best.txt',
        cdn: true
      },
      {
        value: XIU2_TRACKERS_ALL_URL_CDN,
        label: 'all.txt',
        cdn: true
      },
      {
        value: XIU2_TRACKERS_HTTP_URL_CDN,
        label: 'http.txt',
        cdn: true
      }
    ]
  }
]

export const PROXY_SCOPES = {
  DOWNLOAD: 'download',
  UPDATE_APP: 'update-app',
  UPDATE_TRACKERS: 'update-trackers'
}

export const PROXY_SCOPE_OPTIONS = [
  PROXY_SCOPES.DOWNLOAD,
  PROXY_SCOPES.UPDATE_APP,
  PROXY_SCOPES.UPDATE_TRACKERS
]

// 代理模式
export const PROXY_MODE = {
  NONE: 'none', // 不使用代理
  SYSTEM: 'system', // 使用系统代理
  CUSTOM: 'custom' // 自定义代理
}

export const NONE_SELECTED_FILES = 'none'
export const SELECTED_ALL_FILES = 'all'

export const IP_VERSION = {
  V4: 4,
  V6: 6
}

export const LOGIN_SETTING_OPTIONS = {
  // For Windows
  args: [
    '--opened-at-login=1'
  ]
}

// 托盘速度计画布尺寸（单位 pt，渲染时 ×2 生成 Retina 像素）。
// 图标与菜单栏同高（22pt）；速度文字 8pt，两行在画布内垂直居中
// （tray.js 负责居中，高度无需为文字顶满）。
export const TRAY_CANVAS_CONFIG = {
  WIDTH: 70,
  HEIGHT: 22,
  ICON_WIDTH: 22,
  ICON_HEIGHT: 22,
  TEXT_WIDTH: 46,
  TEXT_FONT_SIZE: 8
}

export const COMMON_RESOURCE_TAGS = ['http://', 'https://', 'ftp://', 'sftp://', 'magnet:', 'ed2k://']
export const THUNDER_RESOURCE_TAGS = ['thunder://']

export const RESOURCE_TAGS = [
  ...COMMON_RESOURCE_TAGS,
  ...THUNDER_RESOURCE_TAGS
]

export const SUPPORT_RTL_LOCALES = [
  /* 'العربية', Arabic */
  'ar',
  /* 'فارسی', Persian */
  'fa',
  /* 'עברית', Hebrew */
  'he',
  /* 'Kurdî / كوردی', Kurdish */
  'ku',
  /* 'پنجابی', Western Punjabi */
  'pa',
  /* 'پښتو', Pashto, */
  'ps',
  /* 'سنڌي', Sindhi */
  'sd',
  /* 'اردو', Urdu */
  'ur',
  /* 'ייִדיש', Yiddish */
  'yi'
]

export const IMAGE_SUFFIXES = [
  '.ai',
  '.bmp',
  '.eps',
  '.fig',
  '.gif',
  '.heic',
  '.icn',
  '.ico',
  '.jpeg',
  '.jpg',
  '.png',
  '.psd',
  '.raw',
  '.sketch',
  '.svg',
  '.tif',
  '.webp',
  '.xd'
]

export const AUDIO_SUFFIXES = [
  '.aac',
  '.ape',
  '.flac',
  '.flav',
  '.m4a',
  '.mp3',
  '.ogg',
  '.wav',
  '.wma'
]

export const VIDEO_SUFFIXES = [
  '.avi',
  '.m4v',
  '.mkv',
  '.mov',
  '.mp4',
  '.mpg',
  '.rmvb',
  '.vob',
  '.wmv'
]

export const SUB_SUFFIXES = [
  '.ass',
  '.idx',
  '.smi',
  '.srt',
  '.ssa',
  '.sst',
  '.sub'
]

export const DOCUMENT_SUFFIXES = [
  '.azw3',
  '.csv',
  '.doc',
  '.docx',
  '.epub',
  '.key',
  '.mobi',
  '.numbers',
  '.pages',
  '.pdf',
  '.ppt',
  '.pptx',
  '.txt',
  '.xls',
  '.xlsx'
]
