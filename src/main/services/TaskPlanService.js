import { spawn } from 'node:child_process'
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
