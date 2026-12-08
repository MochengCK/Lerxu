import { spawn } from 'node:child_process'
import is from '@shared/platform'
import logger from '../core/LogManager'

/**
 * 任务计划：按时间/空闲/完成条件执行关机、休眠、退出、打开文件等动作。
 * 从 Application 迁出，应用实例通过 app 参数注入，保持原有调用入口不变。
 */

export function getTaskPlanAction (app) {
    const raw = app.configManager.getUserConfig('task-plan-action', 'none')
    const action = `${raw || 'none'}`
    if ([
      'none',
      'resume-selected',
      'resume-all',
      'pause-selected',
      'pause-all',
      'shutdown',
      'sleep',
      'quit'
    ].includes(action)) {
      return action
    }
    return 'none'
  }

export function getTaskPlanGids (app) {
    const raw = app.configManager.getUserConfig('task-plan-gids', [])
    const list = Array.isArray(raw) ? raw : []
    return list.map(x => `${x || ''}`.trim()).filter(Boolean)
  }

export function getTaskPlanOnlyWhenIdle (app) {
    return !!app.configManager.getUserConfig('task-plan-only-when-idle', false)
  }

export function getTaskPlanType (app) {
    const raw = app.configManager.getUserConfig('task-plan-type', 'complete')
    const type = `${raw || 'complete'}`
    if (['complete', 'scheduled'].includes(type)) {
      return type
    }
    return 'complete'
  }

export function getTaskPlanTime (app) {
    const raw = app.configManager.getUserConfig('task-plan-time', '')
    const value = `${raw || ''}`
    if (!value) {
      return ''
    }
    const m = value.match(/^(\d{2}):(\d{2})$/)
    if (!m) {
      return ''
    }
    const hh = Number(m[1])
    const mm = Number(m[2])
    if (Number.isNaN(hh) || Number.isNaN(mm) || hh < 0 || hh > 23 || mm < 0 || mm > 59) {
      return ''
    }
    return value
  }

export function getTaskPlanScheduledDelayMs (app, time) {
    const m = `${time || ''}`.match(/^(\d{2}):(\d{2})$/)
    if (!m) {
      return null
    }
    const hh = Number(m[1])
    const mm = Number(m[2])
    if (Number.isNaN(hh) || Number.isNaN(mm) || hh < 0 || hh > 23 || mm < 0 || mm > 59) {
      return null
    }
    const now = new Date()
    const target = new Date(now.getTime())
    target.setHours(hh, mm, 0, 0)
    if (target.getTime() <= now.getTime()) {
      target.setDate(target.getDate() + 1)
    }
    return target.getTime() - now.getTime()
  }

export async function triggerScheduledTaskPlan (app) {
    try {
      const action = app.getTaskPlanAction()
      const type = app.getTaskPlanType()
      const time = app.getTaskPlanTime()
      const onlyWhenIdle = app.getTaskPlanOnlyWhenIdle()

      if (action === 'none' || type !== 'scheduled' || !time) {
        app._taskPlanTriggered = false
        app._taskPlanScheduledNotBeforeTime = null
        return
      }

      if (app._taskPlanTriggered) {
        return
      }
      if (onlyWhenIdle) {
        app._taskPlanScheduledNotBeforeTime = Date.now()
        app._taskPlanTriggered = false
        app.scheduleCheckTaskPlan(0)
        return
      }

      app._taskPlanTriggered = true

      try {
        await app.engineClient.call('saveSession')
      } catch (e) {}

      const ok = await app.executeTaskPlanAction(action)
      if (!ok) {
        app._taskPlanTriggered = false
        app.scheduleCheckTaskPlan(2000)
      }
    } catch (e) {
      app._taskPlanTriggered = false
      throw e
    }
  }

export function isActiveTaskDownloaded (app, task = {}) {
    const total = Number(task.totalLength || 0)
    const completed = Number(task.completedLength || 0)
    if (total <= 0) {
      return false
    }
    return completed >= total
  }

export function performSecurityScan (app, task, filePath) {
    const window = app.windowManager && app.windowManager.getWindow('index')
    const sendStatus = (status, extra = {}) => {
      try {
        if (!window || !window.webContents || !task || !task.gid || !filePath) {
          return
        }
        window.webContents.send('security-scan-status', {
          gid: task.gid,
          filePath,
          status,
          ...extra
        })
      } catch (e) {
        logger.warn('[Lerxu] send security-scan-status failed:', e.message)
      }
    }

    try {
      const enableSecurityScan = app.configManager.getUserConfig('enable-security-scan')
      if (!enableSecurityScan) {
        sendStatus('skipped')
        return
      }

      const securityScanTool = app.configManager.getUserConfig('security-scan-tool') || 'system'
      const customSecurityScanPath = app.configManager.getUserConfig('custom-security-scan-path')

      const fs = require('fs')

      // 检查文件是否存在
      if (!fs.existsSync(filePath)) {
        logger.warn('[Lerxu] Security scan: file not found:', filePath)
        sendStatus('failed', { reason: 'file-not-found' })
        return
      }

      let scanCommand = ''
      let scanArgs = []

      if (securityScanTool === 'custom') {
        // 使用自定义杀毒软件
        if (!customSecurityScanPath || !fs.existsSync(customSecurityScanPath)) {
          logger.warn('[Lerxu] Security scan: custom antivirus not found:', customSecurityScanPath)
          sendStatus('failed', { reason: 'custom-tool-not-found' })
          return
        }
        scanCommand = customSecurityScanPath
        scanArgs = [filePath]
      } else {
        // 使用系统默认杀毒软件（三平台，退出码语义各自正确）
        if (is.windows()) {
          // Windows Defender 命令行工具：退出码 0=干净，2=发现威胁，其他=错误。
          // （Start-MpScan 是 PowerShell cmdlet，退出码恒 0，无法反映扫描结果，
          // 故改用 MpCmdRun.exe）
          const candidatePaths = [
            'C:\\Program Files\\Windows Defender\\MpCmdRun.exe',
            'C:\\Program Files (x86)\\Windows Defender\\MpCmdRun.exe'
          ]
          const mpCmd = candidatePaths.find(p => {
            try { return fs.existsSync(p) } catch (_) { return false }
          })
          if (!mpCmd) {
            logger.warn('[Lerxu] Security scan: MpCmdRun.exe not found on Windows, skipping scan')
            sendStatus('skipped', { reason: 'defender-tool-not-found' })
            return
          }
          scanCommand = mpCmd
          scanArgs = ['-Scan', '-ScanType', '3', '-File', filePath]
        } else if (is.macOS()) {
          // macOS 没有免费命令行杀毒引擎，改用隔离属性（quarantine）判定：
          // com.apple.quarantine 存在 = 文件来自外部来源（下载/邮件），
          // 触发 warning 级提示；不存在 = 本地安全。
          // xattr -p 退出码：0=有该属性，1=无该属性。
          scanCommand = 'xattr'
          scanArgs = ['-p', 'com.apple.quarantine', filePath]
        } else if (is.linux()) {
          // Linux 尝试使用 ClamAV
          // 先检查 clamscan 是否存在
          const { execSync } = require('child_process')
          try {
            execSync('which clamscan', { stdio: 'ignore' })
            scanCommand = 'clamscan'
            scanArgs = ['--no-summary', filePath]
          } catch (e) {
            logger.warn('[Lerxu] Security scan: clamscan not found on Linux, skipping scan')
            sendStatus('skipped', { reason: 'clamscan-not-installed' })
            return
          }
        } else {
          logger.warn('[Lerxu] Security scan: unsupported platform')
          sendStatus('skipped', { reason: 'unsupported-platform' })
          return
        }
      }

      logger.info('[Lerxu] Starting security scan:', filePath)
      sendStatus('running')

      const scanProcess = spawn(scanCommand, scanArgs, {
        detached: false,
        stdio: ['ignore', 'pipe', 'pipe']
      })

      let stderr = ''

      if (scanProcess.stderr) {
        scanProcess.stderr.on('data', (data) => {
          stderr += data.toString()
        })
      }

      scanProcess.on('error', (error) => {
        logger.warn('[Lerxu] Security scan error:', error.message)
        sendStatus('failed', { reason: 'process-error', error: error.message })
      })

      scanProcess.on('exit', (code) => {
        logger.info('[Lerxu] Security scan exited with code:', code, '| stderr:', stderr)
        if (is.macOS()) {
          // xattr -p com.apple.quarantine：0 = 文件带隔离标记（外部来源，
          // 需用户注意），1 = 无隔离标记（本地/安全）
          if (code === 0) {
            sendStatus('failed', { reason: 'quarantine-flag', code })
          } else {
            sendStatus('success')
          }
          return
        }
        if (is.windows()) {
          // MpCmdRun.exe：0 = 干净，2 = 发现威胁，其他 = 扫描错误
          if (code === 2) {
            sendStatus('failed', { reason: 'virus-detected', code })
          } else if (code === 0) {
            sendStatus('success')
          } else {
            sendStatus('failed', { reason: 'scan-error', code })
          }
          return
        }
        // Linux clamscan：0 = 干净，1 = 发现病毒，其他 = 错误
        if (code === 0) {
          sendStatus('success')
        } else if (code === 1) {
          sendStatus('failed', { reason: 'virus-detected', code })
        } else {
          sendStatus('failed', { reason: 'scan-error', code })
        }
      })
    } catch (error) {
      logger.error('[Lerxu] Security scan failed:', error.message)
      sendStatus('failed', { reason: 'exception', error: error.message })
    }
  }

export function scheduleCheckTaskPlan (app, delay = 800) {
    const action = app.getTaskPlanAction()
    if (action === 'none') {
      if (app._taskPlanCheckTimer) {
        clearTimeout(app._taskPlanCheckTimer)
        app._taskPlanCheckTimer = null
      }
      if (app._taskPlanScheduleTimer) {
        clearTimeout(app._taskPlanScheduleTimer)
        app._taskPlanScheduleTimer = null
      }
      app._taskPlanTriggered = false
      app._taskPlanHasCompletionSinceEnabled = false
      app._taskPlanKey = ''
      app._taskPlanScheduledNotBeforeTime = null
      return
    }

    const type = app.getTaskPlanType()
    try {
      const time = app.getTaskPlanTime()
      const onlyWhenIdle = app.getTaskPlanOnlyWhenIdle()
      const gids = app.getTaskPlanGids()
      const key = `${action}|${type}|${time}|${onlyWhenIdle ? '1' : '0'}|${gids.join(',')}`
      if (key !== app._taskPlanKey) {
        app._taskPlanKey = key
        app._taskPlanHasCompletionSinceEnabled = false
        app._taskPlanTriggered = false
        app._taskPlanScheduledNotBeforeTime = null
      }
    } catch (_) {}
    if (type === 'scheduled') {
      const onlyWhenIdle = app.getTaskPlanOnlyWhenIdle()
      const notBefore = app._taskPlanScheduledNotBeforeTime
      if (onlyWhenIdle && notBefore && Date.now() >= notBefore) {
        if (app._taskPlanScheduleTimer) {
          clearTimeout(app._taskPlanScheduleTimer)
          app._taskPlanScheduleTimer = null
        }
        if (app._taskPlanCheckTimer) {
          clearTimeout(app._taskPlanCheckTimer)
        }
        app._taskPlanCheckTimer = setTimeout(() => {
          app._taskPlanCheckTimer = null
          app.checkTaskPlanIdle().catch((e) => {
            app._taskPlanTriggered = false
            logger.warn('[Lerxu] checkTaskPlanIdle failed:', e && e.message ? e.message : e)
          })
        }, delay)
        return
      }

      app._taskPlanScheduledNotBeforeTime = null
      if (app._taskPlanCheckTimer) {
        clearTimeout(app._taskPlanCheckTimer)
        app._taskPlanCheckTimer = null
      }
      if (app._taskPlanScheduleTimer) {
        clearTimeout(app._taskPlanScheduleTimer)
      }
      const time = app.getTaskPlanTime()
      const delayMs = app.getTaskPlanScheduledDelayMs(time)
      if (delayMs === null) {
        app._taskPlanTriggered = false
        return
      }
      app._taskPlanScheduleTimer = setTimeout(() => {
        app._taskPlanScheduleTimer = null
        app.triggerScheduledTaskPlan().catch((e) => {
          app._taskPlanTriggered = false
          logger.warn('[Lerxu] triggerScheduledTaskPlan failed:', e && e.message ? e.message : e)
        })
      }, delayMs)
      if (app._taskPlanScheduleTimer && typeof app._taskPlanScheduleTimer.unref === 'function') {
        app._taskPlanScheduleTimer.unref()
      }
      return
    }

    if (app._taskPlanScheduleTimer) {
      clearTimeout(app._taskPlanScheduleTimer)
      app._taskPlanScheduleTimer = null
    }

    if (app._taskPlanCheckTimer) {
      clearTimeout(app._taskPlanCheckTimer)
    }

    app._taskPlanCheckTimer = setTimeout(() => {
      app._taskPlanCheckTimer = null
      app.checkTaskPlan().catch((e) => {
        app._taskPlanTriggered = false
        logger.warn('[Lerxu] checkTaskPlan failed:', e && e.message ? e.message : e)
      })
    }, delay)
  }

export async function checkTaskPlan (app) {
    try {
      const action = app.getTaskPlanAction()
      if (action === 'none') {
        app._taskPlanTriggered = false
        return
      }

      const active = await app.engineClient.call('tellActive')
      const activeList = Array.isArray(active) ? active : []
      const hasBlockingActive = activeList.some(t => {
        const isBt = !!(t && t.bittorrent)
        if (isBt && app.isActiveTaskDownloaded(t)) {
          return false
        }
        return true
      })
      if (hasBlockingActive) {
        app._taskPlanTriggered = false
        app.scheduleCheckTaskPlan(2000)
        return
      }

      const waiting = await app.engineClient.call('tellWaiting', 0, 1000)
      const waitingList = Array.isArray(waiting) ? waiting : []
      if (waitingList.length > 0) {
        app._taskPlanTriggered = false
        app.scheduleCheckTaskPlan(2000)
        return
      }

      if (!app._taskPlanHasCompletionSinceEnabled) {
        app._taskPlanTriggered = false
        app.scheduleCheckTaskPlan(2000)
        return
      }

      if (app._taskPlanTriggered) {
        return
      }
      app._taskPlanTriggered = true
      await app.engineClient.call('saveSession')
      const ok = await app.executeTaskPlanAction(action)
      if (!ok) {
        app._taskPlanTriggered = false
        app.scheduleCheckTaskPlan(2000)
      }
    } catch (e) {
      app._taskPlanTriggered = false
      throw e
    }
  }

export async function checkTaskPlanIdle (app) {
    try {
      const action = app.getTaskPlanAction()
      const type = app.getTaskPlanType()
      const onlyWhenIdle = app.getTaskPlanOnlyWhenIdle()
      const notBefore = app._taskPlanScheduledNotBeforeTime

      if (action === 'none') {
        app._taskPlanTriggered = false
        app._taskPlanScheduledNotBeforeTime = null
        return
      }

      if (type !== 'scheduled' || !onlyWhenIdle || !notBefore || Date.now() < notBefore) {
        app._taskPlanTriggered = false
        app._taskPlanScheduledNotBeforeTime = null
        app.scheduleCheckTaskPlan(0)
        return
      }

      const active = await app.engineClient.call('tellActive')
      const activeList = Array.isArray(active) ? active : []
      const hasBlockingActive = activeList.some(t => {
        const isBt = !!(t && t.bittorrent)
        if (isBt && app.isActiveTaskDownloaded(t)) {
          return false
        }
        return true
      })
      if (hasBlockingActive) {
        app._taskPlanTriggered = false
        app.scheduleCheckTaskPlan(2000)
        return
      }

      const waiting = await app.engineClient.call('tellWaiting', 0, 1000)
      const waitingList = Array.isArray(waiting) ? waiting : []
      if (waitingList.length > 0) {
        app._taskPlanTriggered = false
        app.scheduleCheckTaskPlan(2000)
        return
      }

      if (app._taskPlanTriggered) {
        return
      }
      app._taskPlanTriggered = true
      await app.engineClient.call('saveSession')
      const ok = await app.executeTaskPlanAction(action)
      if (!ok) {
        app._taskPlanTriggered = false
        app.scheduleCheckTaskPlan(2000)
      }
    } catch (e) {
      app._taskPlanTriggered = false
      throw e
    }
  }

export function spawnDetached (app, command, args = []) {
    try {
      spawn(command, args, {
        detached: true,
        stdio: 'ignore',
        windowsHide: true
      }).unref()
      return true
    } catch (e) {
      logger.warn('[Lerxu] spawnDetached failed:', e && e.message ? e.message : e)
      return false
    }
  }

export function clearTaskPlanConfig (app) {
    app._taskPlanTriggered = false
    app._taskPlanHasCompletionSinceEnabled = false
    app._taskPlanKey = ''
    app._taskPlanScheduledNotBeforeTime = null
    app.configManager.setUserConfig({
      'task-plan-action': 'none',
      'task-plan-type': 'complete',
      'task-plan-time': '',
      'task-plan-gids': [],
      'task-plan-only-when-idle': false
    })
  }

export async function executeTaskPlanAction (app, action) {
    if (action === 'pause-all') {
      const res = await app.engineClient.call('pauseAll')
      if (!res) {
        await app.engineClient.call('forcePauseAll')
      }
      app.clearTaskPlanConfig()
      return true
    }

    if (action === 'resume-all') {
      await app.engineClient.call('unpauseAll')
      app.clearTaskPlanConfig()
      return true
    }

    if (action === 'pause-selected') {
      const gids = app.getTaskPlanGids()
      if (gids.length > 0) {
        await Promise.allSettled(gids.map(gid => app.engineClient.call('pause', gid)))
      }
      app.clearTaskPlanConfig()
      return true
    }

    if (action === 'resume-selected') {
      const gids = app.getTaskPlanGids()
      if (gids.length > 0) {
        await Promise.allSettled(gids.map(gid => app.engineClient.call('unpause', gid)))
      }
      app.clearTaskPlanConfig()
      return true
    }

    if (action === 'quit') {
      app.clearTaskPlanConfig()
      await app.quit()
      return true
    }

    const platform = process.platform
    let ok = false

    if (action === 'shutdown') {
      if (platform === 'win32') {
        ok = app.spawnDetached('shutdown', ['/s', '/t', '0'])
      } else if (platform === 'darwin') {
        ok = app.spawnDetached('osascript', ['-e', 'tell application "System Events" to shut down'])
      } else {
        ok = app.spawnDetached('systemctl', ['poweroff'])
      }
    }

    if (action === 'sleep') {
      if (platform === 'win32') {
        ok = app.spawnDetached('rundll32.exe', ['powrprof.dll,SetSuspendState', '0,1,0'])
      } else if (platform === 'darwin') {
        ok = app.spawnDetached('pmset', ['sleepnow'])
      } else {
        ok = app.spawnDetached('systemctl', ['suspend'])
      }
    }

    if (ok) {
      app.clearTaskPlanConfig()
      await app.quit()
      return true
    } else {
      app._taskPlanTriggered = false
      return false
    }
  }
