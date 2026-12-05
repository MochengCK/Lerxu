import { EventEmitter } from 'node:events'
import { join } from 'node:path'
import { Tray, Menu, nativeImage } from 'electron'
import is from '@shared/platform'

import { APP_RUN_MODE, APP_THEME } from '@shared/constants'
import { getInverseTheme } from '@shared/utils'
import logger from '../core/LogManager'
import { getI18n } from './Locale'
import {
  translateTemplate,
  flattenMenuItems,
  updateStates
} from '../utils/menu'
import { convertArrayBufferToBuffer } from '../utils/index'
import keymap from '@shared/keymap'
// 静态引入，确保 Rollup 打包时内联 JSON
import trayTemplate from '../menus/tray.json'

let tray = null
const { platform } = process

export default class TrayManager extends EventEmitter {
  constructor (options = {}) {
    super()

    this.options = options
    this.theme = options.theme || APP_THEME.AUTO

    this.systemTheme = options.systemTheme
    this.inverseSystemTheme = getInverseTheme(this.systemTheme)
    this.macOS = platform === 'darwin'

    this.speedometer = options.speedometer
    this.runMode = options.runMode

    this.i18n = getI18n()
    this.menu = null
    this.cache = {}

    this.uploadSpeed = 0
    this.downloadSpeed = 0
    this.status = false
    this.focused = false
    this.initialized = false

    // 确保初始状态为未下载状态
    logger.info('[TrayManager] 初始化状态:', { status: this.status, platform: platform })

    this.init()
  }

  init () {
    if (tray || this.initialized || this.runMode === APP_RUN_MODE.HIDE_TRAY) {
      return
    }

    this.loadTemplate()
    this.loadImages()
    this.initTray()
    this.setupMenu()
    this.bindEvents()

    this.initialized = true
  }

  loadTemplate () {
    this.template = trayTemplate
  }

  getMergedKeymap () {
    const base = keymap
    let custom = {}
    try {
      if (global.application && global.application.configManager) {
        custom = global.application.configManager.getUserConfig('custom-keymap') || {}
      }
    } catch (e) {
      custom = {}
    }
    return { ...base, ...custom }
  }

  loadImages () {
    switch (platform) {
    case 'darwin':
      this.loadImagesForMacOS()
      break
    case 'win32':
      this.loadImagesForWindows()
      break
    case 'linux':
      this.loadImagesForLinux()
      break

    default:
      this.loadImagesForDefault()
      break
    }
  }

  loadImagesForMacOS () {
    // 托盘图标只保留 @2x 变体（@1x 已删）：nativeImage 会按 Retina 自动缩放渲染
    this.normalIcon = this.getFromCacheOrCreateImage('lerxu-tray-light-normal@2x.png')
  }

  loadImagesForWindows () {
    this.normalIcon = this.getFromCacheOrCreateImage('lerxu-tray-colorful-normal.png')
    this.activeIcon = this.normalIcon // 使用相同的图标，因为用户要求永远显示未下载状态
    this.inverseNormalIcon = this.normalIcon
    this.inverseActiveIcon = this.activeIcon
  }

  loadImagesForLinux () {
    // 与 macOS 保持一致：使用同一份托盘图标设计（lerxu-tray-light-normal@2x.png），
    // 由系统/DE 按面板主题渲染为合适大小。不再做 active/inverse 切换，
    // 避免 getIcons() 在浅色主题聚焦时返回 undefined。
    this.normalIcon = this.getFromCacheOrCreateImage('lerxu-tray-light-normal@2x.png')
    this.activeIcon = this.normalIcon
    this.inverseNormalIcon = this.normalIcon
    this.inverseActiveIcon = this.activeIcon
  }

  loadImagesForDefault () {
    // 与 macOS 保持一致：使用同一份托盘图标设计
    this.normalIcon = this.getFromCacheOrCreateImage('lerxu-tray-light-normal@2x.png')
    this.activeIcon = this.normalIcon
    this.inverseNormalIcon = this.normalIcon
    this.inverseActiveIcon = this.activeIcon
  }

  getFromCacheOrCreateImage (key) {
    let file = this.getCache(key)
    if (file) {
      return file
    }

    file = nativeImage.createFromPath(join(__static, `./${key}`))
    // macOS 菜单栏按系统规范以模板（单色）渲染，自动适配深浅色
    file.setTemplateImage(this.macOS)
    this.setCache(key, file)
    return file
  }

  getCache (key) {
    return this.cache[key]
  }

  setCache (key, value) {
    this.cache[key] = value
  }

  buildMenu () {
    const mergedKeymap = this.getMergedKeymap()
    const keystrokesByCommand = {}
    for (const item in mergedKeymap) {
      keystrokesByCommand[mergedKeymap[item]] = item
    }

    // Deepclone the menu template to refresh menu
    const template = JSON.parse(JSON.stringify(this.template))
    const tpl = translateTemplate(template, keystrokesByCommand, this.i18n)
    this.menu = Menu.buildFromTemplate(tpl)
    this.items = flattenMenuItems(this.menu)
  }

  setupMenu () {
    this.buildMenu()

    this.updateContextMenu()
  }

  initTray () {
    const { icon } = this.getIcons()
    tray = new Tray(icon)
    // tray.setPressedImage(inverseIcon)

    if (!this.macOS) {
      tray.setToolTip('Lerxu')
    }
  }

  bindEvents () {
    // All OS
    tray.on('click', this.handleTrayClick)

    // macOS, Windows
    // tray.on('double-click', this.handleTrayDbClick)
    tray.on('right-click', this.handleTrayRightClick)
    tray.on('mouse-down', this.handleTrayMouseDown)
    tray.on('mouse-up', this.handleTrayMouseUp)

    // macOS only
    tray.setIgnoreDoubleClickEvents(true)
    tray.on('drop-files', this.handleTrayDropFiles)
    tray.on('drop-text', this.handleTrayDropText)
  }

  unbindEvents () {
    // All OS
    tray.removeListener('click', this.handleTrayClick)

    // macOS, Windows
    tray.removeListener('right-click', this.handleTrayRightClick)
    tray.removeListener('mouse-down', this.handleTrayMouseDown)
    tray.removeListener('mouse-up', this.handleTrayMouseUp)

    // macOS only
    tray.removeListener('drop-files', this.handleTrayDropFiles)
    tray.removeListener('drop-text', this.handleTrayDropText)
  }

  handleTrayClick = (event) => {
    global.application.toggle()
  }

  handleTrayDbClick = (event) => {
    global.application.show()
  }

  handleTrayRightClick = (event) => {
    tray.popUpContextMenu(this.menu)
  }

  handleTrayMouseDown = (event) => {
    this.focused = true
    this.emit('mouse-down', {
      focused: true,
      theme: this.inverseSystemTheme
    })
    this.renderTray()
  }

  handleTrayMouseUp = (event) => {
    this.focused = false
    this.emit('mouse-up', {
      focused: false,
      theme: this.theme
    })
    this.renderTray()
  }

  handleTrayDropFiles = (event, files) => {
    this.emit('drop-files', files)
  }

  handleTrayDropText = (event, text) => {
    this.emit('drop-text', text)
  }

  toggleSpeedometer (enabled) {
    this.speedometer = enabled
  }

  async renderTray () {
    if (!tray || this.speedometer) {
      return
    }

    const { icon } = this.getIcons()

    tray.setImage(icon)
    // tray.setPressedImage(inverseIcon)

    this.updateContextMenu()
  }

  getIcons () {
    if (this.macOS) {
      return { icon: this.normalIcon }
    }

    const { focused, systemTheme } = this

    // 永远使用未下载状态图标
    const icon = this.normalIcon
    if (systemTheme === APP_THEME.DARK) {
      return {
        icon
      }
    }

    const inverseIcon = this.inverseNormalIcon

    return {
      icon: focused ? inverseIcon : icon
      // inverseIcon: focused ? icon : inverseIcon
    }
  }

  updateContextMenu () {
    /**
     * Linux requires setContextMenu to be called
     * in order for the context menu to populate correctly
     */
    if (!tray || process.platform !== 'linux') {
      return
    }

    tray.setContextMenu(this.menu)
  }

  updateMenuStates (visibleStates, enabledStates, checkedStates) {
    updateStates(this.items, visibleStates, enabledStates, checkedStates)

    this.updateContextMenu()
  }

  updateMenuItemVisibleState (id, flag) {
    const visibleStates = {
      [id]: flag
    }
    this.updateMenuStates(visibleStates, null, null)
  }

  updateMenuItemEnabledState (id, flag) {
    const enabledStates = {
      [id]: flag
    }
    this.updateMenuStates(null, enabledStates, null)
  }

  handleLocaleChange (locale) {
    this.setupMenu()
  }

  handleRunModeChange (mode) {
    this.runMode = mode

    if (mode === APP_RUN_MODE.HIDE_TRAY) {
      this.destroy()
    } else {
      this.init()
    }
  }

  handleSpeedometerEnableChange (enabled) {
    this.toggleSpeedometer(enabled)

    this.renderTray()
  }

  handleSystemThemeChange (systemTheme = APP_THEME.LIGHT) {
    if (!is.macOS()) {
      return
    }

    this.systemTheme = systemTheme
    this.inverseSystemTheme = getInverseTheme(systemTheme)

    this.loadImages()

    this.renderTray()
  }

  // 移除下载状态变化处理，永远保持未下载状态
  handleDownloadStatusChange (status) {
    // 忽略状态变化，永远保持未下载状态
    // this.status = status
    // this.renderTray()
  }

  async handleSpeedChange ({ uploadSpeed, downloadSpeed }) {
    if (!this.speedometer) {
      return
    }

    this.uploadSpeed = uploadSpeed
    this.downloadSpeed = downloadSpeed

    await this.renderTray()
  }

  async updateTrayByImage (ab) {
    if (!tray) {
      return
    }

    const buffer = convertArrayBufferToBuffer(ab)
    const image = nativeImage.createFromBuffer(buffer, {
      scaleFactor: 2
    })
    image.setTemplateImage(this.macOS)
    tray.setImage(image)
  }

  destroy () {
    logger.info('[Lerxu] TrayManager.destroy')
    if (!tray) {
      return
    }

    this.unbindEvents()
    tray.destroy()
    tray = null
    this.initialized = false
  }
}
