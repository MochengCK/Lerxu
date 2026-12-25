import { EventEmitter } from 'node:events'
import { extname } from 'node:path'
import { app } from 'electron'
import is from '@shared/platform'

import ExceptionHandler from './core/ExceptionHandler'
import logger from './core/LogManager'
import Application from './Application'
import {
  splitArgv,
  parseArgvAsUrl,
  parseArgvAsFile
} from './utils'
import { EMPTY_STRING } from '@shared/constants'

const isTorrentFile = (filePath) => !!filePath && extname(`${filePath}`).toLowerCase() === '.torrent'

export default class Launcher extends EventEmitter {
  constructor () {
    super()
    this.url = EMPTY_STRING
    this.file = EMPTY_STRING

    this.makeSingleInstance(() => {
      this.init()
    })
  }

  makeSingleInstance (callback) {
    // Mac App Store Sandboxed App not support requestSingleInstanceLock
    if (is.mas()) {
      callback && callback()
      return
    }

    const gotSingleLock = app.requestSingleInstanceLock()

    if (!gotSingleLock) {
      app.quit()
    } else {
      app.on('second-instance', (event, argv, workingDirectory) => {
        // 系统里双击 .torrent（文件关联）走的是 second-instance：这种情况只该弹出
        // 新建任务窗，不能顺带把主窗口拉到前台。先处理启动参数，只有没消费种子文件
        // （比如用户只是又双击了一次应用图标）才 showPage('index')。
        const openedTorrent = !is.macOS() && argv.length > 1
          ? this.handleAppLaunchArgv(argv)
          : false
        if (!openedTorrent && global.application) {
          global.application.showPage('index')
        }
      })

      callback && callback()
    }
  }

  init () {
    this.exceptionHandler = new ExceptionHandler()

    this.openedAtLogin = is.macOS()
      ? app.getLoginItemSettings().wasOpenedAtLogin
      : false

    if (process.argv.length > 1) {
      this.handleAppLaunchArgv(process.argv)
    }

    logger.info('[Lerxu] openedAtLogin:', this.openedAtLogin)

    this.handleAppEvents()
  }

  handleAppEvents () {
    this.handleOpenUrl()
    this.handleOpenFile()

    this.handelAppReady()
    this.handleAppWillQuit()
  }

  /**
   * handleOpenUrl
   * Event 'open-url' macOS only
   * "name": "Lerxu Protocol",
   * "schemes": ["lerxu"]
   */
  handleOpenUrl () {
    if (is.mas() || !is.macOS()) {
      return
    }
    app.on('open-url', (event, url) => {
      logger.info(`[Lerxu] open-url: ${url}`)
      event.preventDefault()
      this.url = url
      this.sendUrlToApplication()
    })
  }

  /**
   * handleOpenFile
   * Event 'open-file' macOS only
   * handle open torrent file
   */
  handleOpenFile () {
    if (!is.macOS()) {
      return
    }
    app.on('open-file', (event, path) => {
      logger.info(`[Lerxu] open-file: ${path}`)
      event.preventDefault()
      this.file = path
      this.sendFileToApplication()
    })
  }

  /**
   * handleAppLaunchArgv
   * For Windows, Linux
   * @param {array} argv
   */
  handleAppLaunchArgv (argv) {
    logger.info('[Lerxu] handleAppLaunchArgv:', argv)

    // args: array, extra: map
    const { args, extra } = splitArgv(argv)
    logger.info('[Lerxu] split argv args:', args)
    logger.info('[Lerxu] split argv extra:', extra)
    if (extra['--opened-at-login'] === '1') {
      this.openedAtLogin = true
    }

    const file = parseArgvAsFile(args)
    if (file) {
      this.file = file
      this.sendFileToApplication()
    }

    const url = parseArgvAsUrl(args)
    if (url) {
      this.url = url
      this.sendUrlToApplication()
    }

    // 是否消费了种子文件（供 second-instance 判断要不要显示主窗口）
    return isTorrentFile(file)
  }

  sendUrlToApplication () {
    if (this.url && global.application && global.application.isReady) {
      global.application.handleProtocol(this.url)
      this.url = EMPTY_STRING
    }
  }

  sendFileToApplication () {
    if (this.file && global.application && global.application.isReady) {
      global.application.handleFile(this.file)
      this.file = EMPTY_STRING
    }
  }

  handelAppReady () {
    app.on('ready', () => {
      global.application = new Application()

      const { openedAtLogin } = this
      // 冷启动也是因为打开 .torrent（文件关联/拖到应用图标）：主窗口先藏着，
      // 只让新建任务窗露面。
      global.application.start('index', {
        openedAtLogin,
        hidden: isTorrentFile(this.file)
      })

      global.application.on('ready', () => {
        this.sendUrlToApplication()

        this.sendFileToApplication()
      })
    })

    app.on('activate', () => {
      if (global.application) {
        logger.info('[Lerxu] activate')
        global.application.handleActivate()
      }
    })
  }

  handleAppWillQuit () {
    app.on('will-quit', (event) => {
      logger.info('[Lerxu] will-quit')
      // 如果 Application.quit() 已经处理了引擎关闭（engine.instance 为 null），
      // 则直接退出，不重复操作。
      if (!global.application || !global.application.engine || !global.application.engine.instance) {
        return
      }

      // will-quit 可以为异步：preventDefault 后在 stopEngine 完成再 exit。
      // 这样引擎能收到 SIGTERM、保存 session，不会变成孤儿进程。
      event.preventDefault()
      logger.info('[Lerxu] will-quit.engine.stop (async)')
      global.application.stopEngine().finally(() => {
        app.exit(0)
      })
    })
  }
}
