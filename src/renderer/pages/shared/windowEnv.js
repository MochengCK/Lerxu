import { reactive } from 'vue'
import enUS from '@shared/locales/en-US/window.js'
import zhCN from '@shared/locales/zh-CN/window.js'
import zhTW from '@shared/locales/zh-TW/window.js'

const { ipcRenderer } = globalThis.require('electron')

const WINDOW_LOCALES = {
  'en-US': enUS,
  'zh-CN': zhCN,
  'zh-TW': zhTW
}

function resolveTheme (theme) {
  if (theme === 'dark') return 'dark'
  if (theme === 'light') return 'light'
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

/**
 * 独立小窗共用的主题 / 语言 / 窗口装饰同步。
 * 与主进程的 sync-theme / sync-locale / command 广播和 get-app-* 接口保持同一套口径。
 */
export function createWindowEnv () {
  const env = reactive({
    locale: 'zh-CN',
    translations: WINDOW_LOCALES['zh-CN'],
    useCustomFrame: false,
    macInset: false
  })

  let mediaQuery = null
  let syncTimer = 0

  function applyTheme (theme) {
    if (!theme) return
    const dark = resolveTheme(theme) === 'dark'
    document.body.classList.toggle('dark', dark)
  }

  function applyFrame (appConfig) {
    const platform = typeof process !== 'undefined' && process ? process.platform : ''
    const custom = platform === 'win32' || platform === 'linux' ||
      !!(appConfig && appConfig['hide-app-menu'])
    env.useCustomFrame = custom
    env.macInset = platform === 'darwin' && !custom
    document.body.classList.toggle('use-custom-frame', custom)
    document.body.classList.toggle('mac-inset', env.macInset)
  }

  function applyLocale (locale) {
    env.locale = locale && WINDOW_LOCALES[locale] ? locale : 'zh-CN'
    env.translations = WINDOW_LOCALES[env.locale] || WINDOW_LOCALES['en-US'] || {}
  }

  function t (key, fallback) {
    const value = env.translations && Object.prototype.hasOwnProperty.call(env.translations, key)
      ? env.translations[key]
      : ''
    return value || fallback || key
  }

  async function syncAppearance () {
    try {
      const [appConfig, appLocale] = await Promise.all([
        ipcRenderer.invoke('get-app-config'),
        ipcRenderer.invoke('get-app-locale')
      ])
      if (appConfig) {
        if (appConfig.theme) applyTheme(appConfig.theme)
        applyFrame(appConfig)
      }
      if (appLocale) applyLocale(appLocale)
    } catch {
      // 忽略：窗口可能已经关闭
    }
  }

  function onSystemThemeChange (e) {
    ipcRenderer.invoke('get-app-config').then((appConfig) => {
      if (appConfig && appConfig.theme === 'auto') {
        applyTheme(e.matches ? 'dark' : 'light')
      }
    }).catch(() => {})
  }

  const onCommand = (_event, command, ...args) => {
    const data = args[0]
    if (command === 'application:update-system-theme' || command === 'application:update-theme') {
      if (data && data.theme) applyTheme(data.theme)
    } else if (command === 'application:update-locale') {
      if (data && data.locale) applyLocale(data.locale)
    }
  }
  const onSyncTheme = (_event, data) => {
    const theme = data && data.theme ? data.theme : data
    if (theme) applyTheme(theme)
  }
  const onSyncLocale = (_event, data) => {
    const locale = data && data.locale ? data.locale : data
    if (locale) applyLocale(locale)
  }

  function start () {
    syncAppearance()
    ipcRenderer.on('command', onCommand)
    ipcRenderer.on('sync-theme', onSyncTheme)
    ipcRenderer.on('sync-locale', onSyncLocale)
    mediaQuery = window.matchMedia('(prefers-color-scheme: dark)')
    mediaQuery.addEventListener('change', onSystemThemeChange)
    syncTimer = setInterval(syncAppearance, 1000)
  }

  function stop () {
    if (syncTimer) {
      clearInterval(syncTimer)
      syncTimer = 0
    }
    ipcRenderer.removeListener('command', onCommand)
    ipcRenderer.removeListener('sync-theme', onSyncTheme)
    ipcRenderer.removeListener('sync-locale', onSyncLocale)
    if (mediaQuery) {
      mediaQuery.removeEventListener('change', onSystemThemeChange)
      mediaQuery = null
    }
  }

  return { env, t, applyTheme, applyFrame, applyLocale, syncAppearance, start, stop }
}
