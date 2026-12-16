import { app as electronApp } from 'electron'
import UpdateManager from '../core/UpdateManager'
import logger from '../core/LogManager'

/**
 * 更新状态推送：主窗口就绪后把已保存的更新检查结果发给渲染层。
 * 从 Application 迁出，应用实例通过参数注入。
 */
export function sendUpdateStatusWhenReady (app) {
    if (app._updateStatusWatchTimer) {
      return
    }
    const tryAttach = () => {
      const mainWindow = app.windowManager.getWindow('index')
      if (!mainWindow || mainWindow.isDestroyed()) {
        return false
      }
      mainWindow.webContents.once('did-finish-load', () => {
        // 延迟发送更新状态，确保前端组件已完全初始化
        setTimeout(() => {
          app.loadAndSendUpdateStatus()
        }, 500)
      })
      return true
    }

    if (tryAttach()) {
      return
    }

    // 窗口尚未创建，每 200ms 轮询一次，最多等待 10 秒
    app._updateStatusWatchTimer = setInterval(() => {
      if (tryAttach()) {
        clearInterval(app._updateStatusWatchTimer)
        app._updateStatusWatchTimer = null
        return
      }
      const timeout = Date.now() - (app._updateStatusWatchStartedAt || Date.now())
      if (timeout > 10000) {
        clearInterval(app._updateStatusWatchTimer)
        app._updateStatusWatchTimer = null
        logger.warn('[Lerxu] Timed out waiting for main window to send update status')
      }
    }, 200)
    app._updateStatusWatchStartedAt = Date.now()
  }

  /**
   * 加载保存的更新状态并发送给前端
   */
export function loadAndSendUpdateStatus (app) {
    try {
      if (app._updateStatusInitialized) {
        return
      }
      // 从用户配置中加载保存的更新状态
      const updateAvailable = app.configManager.getUserConfig('update-available') || false
      const newVersion = app.configManager.getUserConfig('new-version') || ''
      const lastCheckUpdateTime = app.configManager.getUserConfig('last-check-update-time') || 0
      // 上次检查时持久化的版本说明：重发 update-available 时必须一并下发，
      // 否则渲染端监听器会用空说明覆盖已恢复的内容，预览更新就会显示"暂无版本说明"
      const releaseNotes = app.configManager.getUserConfig('release-notes') || ''

      // 校验残留的"有新版本"是否仍有效（保存的版本号确实比当前版本新），
      // 用户已手动升级后该状态会过期，清除并通知无更新，避免误显示
      const validUpdate = updateAvailable && !!newVersion && UpdateManager.isNewerVersion(newVersion, electronApp.getVersion())

      logger.info('[Lerxu] Loading saved update status:', {
        updateAvailable,
        validUpdate,
        newVersion,
        lastCheckUpdateTime
      })

      // 发送更新状态给所有窗口
      if (validUpdate) {
        // 如果检测到有新版本可用，发送update-available事件（携带持久化的版本说明）
        const windows = app.windowManager.getWindowList()
        windows.forEach(window => {
          try {
            if (window && !window.isDestroyed() && window.webContents) {
              window.webContents.send('update-available', newVersion, releaseNotes)
            }
          } catch (_) {}
        })
      } else {
        if (updateAvailable) {
          // 残留状态过期，清除配置中的过期更新信息
          app.configManager.setUserConfig({
            'update-available': false,
            'new-version': '',
            'release-notes': ''
          })
        }
        // 如果没有新版本可用，发送update-not-available事件
        const windows = app.windowManager.getWindowList()
        windows.forEach(window => {
          try {
            if (window && !window.isDestroyed() && window.webContents) {
              window.webContents.send('update-not-available')
            }
          } catch (_) {}
        })
      }
    } catch (error) {
      logger.warn('[Lerxu] Failed to load and send update status:', error.message)
    }
  }
