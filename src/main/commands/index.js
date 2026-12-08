import { dialog } from 'electron'
import is from '@shared/platform'
import logger from '../core/LogManager'
import { getEngineList, showItemInFolder } from '../utils'

/**
 * 主进程命令总线：菜单、托盘、快捷键、协议与渲染层命令统一在 Application 上
 * 通过事件名分发。从 Application.handleCommands 迁出，实例通过参数注入。
 */
export function registerCommands (app) {
    app.on('application:save-preference', app.savePreference)

    // 偏好设置内嵌弹窗模式：菜单/托盘/快捷键/协议
    // 触发的命令在主进程统一处理——先把主窗口带到前台，再下发导航命令，
    // 渲染层接收命令后打开偏好设置弹窗。
    app.on('application:preferences', (payload) => {
      app.openPreference(payload)
    })

    app.on('application:open-preference-category', (payload) => {
      app.openPreference(payload)
    })

    app.on('application:update-tray', (tray) => {
      app.trayManager.updateTrayByImage(tray)
    })

    app.on('application:update-dock-icon', (dock) => {
      app.dockManager.setSpeedIcon(dock)
      app.redrawDockProgress()
    })

    app.on('application:relaunch', () => {
      app.relaunch()
    })

    app.on('application:log', ({ level, message }) => {
      if (level === 'warn') {
        logger.warn(message)
      } else {
        logger.info(message)
      }
    })

    app.on('application:quit', () => {
      app.quit()
    })

    app.on('application:show', ({ page }) => {
      app.show(page)
    })

    app.on('application:bring-to-front', ({ page }) => {
      if (!app.windowManager) return
      app.windowManager.bringToFront(page || 'index')
    })

    app.on('application:hide', ({ page }) => {
      app.hide(page)
    })

    app.on('application:reset-session', () => app.resetSession())

    app.on('application:factory-reset', () => {
      app.offConfigListeners()
      app.configManager.reset()
      app.relaunch()
    })

    app.on('application:check-for-updates', () => {
      if (app.updateManager) {
        app.updateManager.autoCheckData.userCheck = true
        // 正在检查中（自动检查/上一次手动检查未结束）时，不能静默吞掉
        // 手动点击——先通知前端展示"正在检查更新"状态，让点击有可见
        // 反馈；当前检查结束后 isChecking 复位，用户再次点击即可发起
        // 新的检查。
        if (app.updateManager.isChecking) {
          app.updateManager._notifyWindows('checking-for-update')
        }
        app.updateManager.check()
      }
    })

    app.on('application:download-update', () => {
      app.updateManager.downloadUpdate()
    })

    app.on('application:quit-and-install-update', () => {
      if (app.updateManager) {
        app.updateManager.quitAndInstall()
      }
    })

    app.on('application:change-theme', (theme) => {
      app.themeManager.updateSystemTheme(theme)
      app.sendCommandToAll('application:update-theme', { theme })
    })

    app.on('application:change-locale', (locale) => {
      app.localeManager.changeLanguageByLocale(locale)
        .then(() => {
          app.menuManager.handleLocaleChange(locale)
          app.trayManager.handleLocaleChange(locale)
        })
    })

    app.on('application:toggle-dock', (visible) => {
      if (visible) {
        app.dockManager.show()
      } else {
        app.dockManager.hide()
        // Hiding the dock icon will trigger the entire app to hide.
        app.show()
      }
    })

    app.on('application:auto-hide-window', (hide) => {
      if (hide) {
        app.windowManager.handleWindowBlur()
      } else {
        app.windowManager.unbindWindowBlur()
      }
    })

    app.on('application:change-menu-states', (visibleStates, enabledStates, checkedStates) => {
      app.menuManager.updateMenuStates(visibleStates, enabledStates, checkedStates)
      app.trayManager.updateMenuStates(visibleStates, enabledStates, checkedStates)
    })

    app.on('application:open-file', (event) => {
      dialog.showOpenDialog({
        properties: ['openFile'],
        filters: [
          {
            name: 'Torrent',
            extensions: ['torrent']
          }
        ]
      }).then(({ canceled, filePaths }) => {
        if (canceled || filePaths.length === 0) {
          return
        }

        const [filePath] = filePaths
        app.handleFile(filePath)
      })
    })

    app.on('application:clear-recent-tasks', () => {
      app.clearRecentDocuments()
    })

    app.on('application:setup-protocols-client', (protocols) => {
      if (is.dev() || is.mas() || !protocols) {
        return
      }
      logger.info('[Lerxu] setup protocols client:', protocols)
      if (app.protocolManager) {
        app.protocolManager.setup(protocols)
      } else {
        logger.warn('[Lerxu] protocolManager not initialized')
      }
    })

    app.on('application:open-external', (url) => {
      app.openExternal(url)
    })

    app.on('task-progress:control', (payload = {}) => {
      const window = app.windowManager.getWindow('index')
      if (!window) {
        return
      }
      app.windowManager.sendCommandTo(window, 'task-progress:control', payload)
    })

    // 独立进度窗口"设置"分类：单任务"完成后是否弹出完成窗口"偏好，
    // 由主窗口渲染进程持久化（localStorage）
    app.on('task-progress:set-complete-popup', (payload = {}) => {
      const window = app.windowManager.getWindow('index')
      if (!window) {
        return
      }
      app.windowManager.sendCommandTo(window, 'task-progress:set-complete-popup', payload)
    })

    app.on('engine:get-version-info', async () => {
      try {
        const versionInfo = await app.getEngineVersionInfo()
        app.sendCommandToAll('engine-version-info', versionInfo)
      } catch (error) {
        logger.error('[Lerxu] Failed to get engine version info:', error)
        app.sendCommandToAll('engine-version-info', {
          error: error.message,
          version: 'Unknown',
          architecture: 'Unknown',
          features: [],
          dependencies: [],
          compileInfo: 'Unknown'
        })
      }
    })

    app.on('engine:get-list', async () => {
      try {
        const { platform, arch } = process
        const engineList = getEngineList(platform, arch)
        logger.info('[Lerxu] Engine list retrieved:', engineList)
        app.sendCommandToAll('engine-list', {
          engines: engineList,
          platform,
          arch,
          timestamp: Date.now()
        })
      } catch (error) {
        logger.error('[Lerxu] Failed to get engine list:', error)
        app.sendCommandToAll('engine-list', {
          error: error.message,
          engines: [],
          platform: process.platform,
          arch: process.arch,
          timestamp: Date.now()
        })
      }
    })

    app.on('application:reveal-in-folder', (data) => {
      const { gid, path } = data
      logger.info('[Lerxu] application:reveal-in-folder===>', path)
      if (path) {
        showItemInFolder(path)
      }
      if (gid) {
        app.sendCommandToAll('application:show-task-detail', { gid })
      }
    })

    app.on('help:official-website', () => {
      const url = 'https://github.com/MochengCK/Lerxu'
      app.openExternal(url)
    })

    app.on('help:release-notes', () => {
      const url = 'https://github.com/MochengCK/Lerxu/releases'
      app.openExternal(url)
    })

    app.on('help:report-problem', () => {
      const url = 'https://github.com/MochengCK/Lerxu/issues'
      app.openExternal(url)
    })
}
