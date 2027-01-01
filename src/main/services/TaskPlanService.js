import { spawn } from 'node:child_process'
import logger from '../core/LogManager'

/**
 * 任务计划：全部下载完成后执行关机、休眠或退出程序。
 *
 * 只保留「下载完成后」一种触发方式（原定时任务模式及其计时器已移除）。
 */
export function getTaskPlanAction (app) {
  const raw = app.configManager.getUserConfig('task-plan-action', 'none')
  const action = `${raw || 'none'}`
  if (['none', 'shutdown', 'sleep', 'quit'].includes(action)) {
    return action
  }
  return 'none'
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
  if (app._taskPlanCheckTimer) {
    clearTimeout(app._taskPlanCheckTimer)
    app._taskPlanCheckTimer = null
  }
  if (action === 'none') {
    app._taskPlanTriggered = false
    app._taskPlanHasCompletionSinceEnabled = false
    app._taskPlanKey = ''
    return
  }

  if (app._taskPlanKey !== action) {
    app._taskPlanKey = action
    app._taskPlanHasCompletionSinceEnabled = false
    app._taskPlanTriggered = false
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
  app.configManager.setUserConfig({
    'task-plan-action': 'none'
  })
}

export async function executeTaskPlanAction (app, action) {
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
