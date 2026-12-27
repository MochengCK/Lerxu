/**
 * 资源治理器（ResourceGovernor）—— 应用「后台/托盘」期间的资源回收。
 * 三个桌面平台（Windows / macOS / Linux）共用这一套逻辑：
 *
 * Electron 的常驻内存由几块构成：浏览器进程、GPU 进程、网络服务、渲染进程。
 * 通用启动开关（见 src/main/index.js 的 --in-process-gpu）把 GPU 进程合流进
 * 浏览器进程，先削掉一层进程基线（三平台都启用）；
 * 真正能进一步省下来的是「窗口已经不在屏幕上、应用却还在跑」时的这部分：
 *
 *  1. 渲染进程挂起：通知渲染层进入后台省电态（暂停引擎轮询、图表计时器等
 *     界面节拍）。窗口恢复时原样唤醒。有活跃/等待下载任务或打开了任务详情时
 *     不算空闲：保持轮询与托盘速度刷新，不做深度回收。（三平台通用）
 *  2. 内存回收：对渲染进程发 Chromium 内存压力通知
 *     （Memory.simulatePressureNotification，触发 Blink/V8 释放缓存页），
 *     并触发 V8 GC（主进程与渲染进程都启用了 --expose-gc）。（三平台通用）
 *  3. Windows 工作集清理：调用随包分发的 memtrim.exe（EmptyWorkingSet），把
 *     隐藏期间没在用的物理页还给系统（任务管理器里内存占用显著回落）。
 *     页面随后被访问时由系统按需缺页恢复，不影响功能。
 *     macOS / Linux 没有等价的公开「按进程清工作集」接口，由 OS 自己的内存
 *     回收策略 + 第 2/4 步承担：GC 释放后的页由系统收回，深度休眠直接清掉
 *     整个渲染进程。
 *  4. 深度休眠：窗口隐藏、且没有活跃任务持续一段时间后，直接销毁主窗口的
 *     渲染进程（约 50MB 私有内存 / 120MB 工作集）；下次显示时由 WindowManager
 *     重建窗口，走正常加载流程。（三平台通用）
 *
 * 开关：用户配置 resource-saver（默认 true）；环境变量 LERXU_RESOURCE_SAVER=0
 * 可整体关闭，LERXU_DEEP_SLEEP_MS 可覆盖深度休眠等待时长（测试用）。
 */

import { app, ipcMain } from 'electron'
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'

import logger from './LogManager'

const DEFAULT_DEEP_SLEEP_MS = 5 * 60 * 1000
// 进入后台后稍等片刻再回收：让窗口隐藏收尾、可能紧跟着的重新显示（托盘闪烁等）先落定
const PURGE_DELAY_MS = 1200
// 压力回收 + GC 之后再清工作集，避免刚回收的页又被 GC 前的收尾动作重新拉回
const TRIM_DELAY_MS = 3000

export default class ResourceGovernor {
  constructor ({ windowManager, getUserConfig, getEngineStat } = {}) {
    this.windowManager = windowManager
    this.getUserConfig = typeof getUserConfig === 'function' ? getUserConfig : () => ({})
    // 主进程侧查询引擎全局状态（getGlobalStat）：
    // 渲染层上报的 busy 依赖它最近一次轮询（空闲时轮询间隔会退避到几十秒），
    // 任务刚启动/外部唤起新增任务时可能还是旧值，这里在进入后台/深度休眠前兜底核验一次。
    this.getEngineStat = typeof getEngineStat === 'function' ? getEngineStat : null

    this.inBackground = false
    // 渲染层上报：是否有活跃/等待任务或任务详情打开（此时不做挂起/深度休眠）
    this.rendererBusy = false
    // 是否已通知渲染层进入后台省电态（挂起轮询）
    this._rendererPaused = false
    this.slept = false

    this._purgeTimer = null
    this._trimTimer = null
    this._deepSleepTimer = null
    this._checkScheduled = false
    this._busyReportSeq = 0
    this._boundWindows = new WeakSet()

    this._onWindowCreated = (_event, win) => this._bindWindow(win)
    app.on('browser-window-created', this._onWindowCreated)
    try {
      (this.windowManager?.getWindowList?.() || []).forEach((w) => this._bindWindow(w))
    } catch (e) {}

    try {
      ipcMain.on('resource:busy-state', (_event, payload) => {
        this._handleBusyReport(!!(payload && payload.busy))
      })
    } catch (e) {}
  }

  _handleBusyReport (busy) {
    const seq = ++this._busyReportSeq
    if (busy) {
      if (!this.rendererBusy) {
        this.rendererBusy = true
        if (this.inBackground) this._syncBusyWhileBackground()
      }
      return
    }
    if (!this.rendererBusy) return
    if (!this.inBackground) {
      this.rendererBusy = false
      return
    }
    // 后台收到“空闲”上报：渲染层轮询可能滞后于引擎真实状态，
    // 向引擎核验后再接受；有新上报进来则丢弃这次核验结果
    this._engineHasPendingTasks().then((engineBusy) => {
      if (seq !== this._busyReportSeq) return
      if (engineBusy) {
        this.rendererBusy = true
        if (this.inBackground) this._enterBusyBackground()
        return
      }
      this.rendererBusy = false
      if (this.inBackground) this._syncBusyWhileBackground()
    }).catch(() => {})
  }

  _enabled () {
    try {
      if (process.env.LERXU_RESOURCE_SAVER === '0') return false
      const raw = this.getUserConfig()['resource-saver']
      return raw !== false
    } catch (e) {
      return true
    }
  }

  _deepSleepMs () {
    const raw = Number(process.env.LERXU_DEEP_SLEEP_MS)
    if (Number.isFinite(raw) && raw > 0) return raw
    return DEFAULT_DEEP_SLEEP_MS
  }

  _bindWindow (win) {
    if (!win || typeof win.on !== 'function') return
    if (this._boundWindows.has(win)) return
    this._boundWindows.add(win)
    const check = () => this._scheduleCheck()
    ;['show', 'hide', 'minimize', 'restore', 'closed', 'ready-to-show'].forEach((ev) => {
      try { win.on(ev, check) } catch (e) {}
    })
  }

  _scheduleCheck () {
    if (this._checkScheduled) return
    this._checkScheduled = true
    setTimeout(() => {
      this._checkScheduled = false
      this._evaluate()
    }, 80)
  }

  _windows () {
    try {
      return (this.windowManager?.getWindowList?.() || []).filter(
        (w) => w && typeof w.isDestroyed === 'function' && !w.isDestroyed()
      )
    } catch (e) {
      return []
    }
  }

  _visibleWindows () {
    return this._windows().filter((w) => {
      try { return w.isVisible() && !w.isMinimized() } catch (e) { return false }
    })
  }

  _evaluate () {
    const anyVisible = this._visibleWindows().length > 0
    if (this.slept) {
      // 深度休眠后窗口会由显示入口重新创建（全新渲染进程，默认前台态）；
      // 一旦重新可见就退出休眠/后台态，后续再隐藏才能重新走进入后台的流程。
      if (anyVisible) {
        this.slept = false
        this.inBackground = false
        this._rendererPaused = false
        this._clearTimers()
        for (const win of this._windows()) this._applyBackgroundThrottling(win, false)
      } else if (this._windows().length > 0) {
        // 深度休眠后由外部唤起按需重建了隐藏窗口（例如静默下载）：
        // 重新纳入后台评估，避免新隐藏窗口脱离休眠计时永久存活。
        this.slept = false
        this.inBackground = false
        this._rendererPaused = false
        this._scheduleCheck()
      }
      return
    }
    if (anyVisible === !this.inBackground) return
    if (anyVisible) {
      this._onForeground()
    } else {
      this._onBackground()
    }
  }

  async _engineHasPendingTasks () {
    if (!this.getEngineStat) return false
    try {
      const stat = await this.getEngineStat()
      if (!stat) return false
      return Number(stat.numActive || 0) + Number(stat.numWaiting || 0) > 0
    } catch (e) {
      return false
    }
  }

  async _onBackground () {
    this.inBackground = true
    this._clearTimers()
    if (!this._enabled()) return
    // 进入后台前先向引擎核验一次是否有活跃/等待任务（渲染层上报可能滞后）
    const engineBusy = await this._engineHasPendingTasks()
    if (!this.inBackground) return
    if (engineBusy) {
      this.rendererBusy = true
      this._enterBusyBackground()
      return
    }
    this._enterIdleBackground()
  }

  // 后台且空闲：挂起渲染层、开节流、安排内存回收与深度休眠
  _enterIdleBackground () {
    if (this.rendererBusy) {
      // 有活跃任务/任务详情：走 busy 后台，不挂起、不休眠
      this._enterBusyBackground()
      return
    }
    const windows = this._windows()
    logger.info('[ResourceGovernor] enter background (idle), windows:', windows.length)
    for (const win of windows) {
      this._sendPowerMode(win, true)
      this._applyBackgroundThrottling(win, true)
    }
    this._rendererPaused = true
    if (!this._enabled()) return
    this._scheduleMaintenance()
    this._scheduleDeepSleep()
  }

  // 后台但有活跃任务：不做挂起/深度休眠，保持轮询与托盘速度刷新；
  // 关闭后台节流，避免隐藏久了定时器被 Chromium 压到 1 次/分钟
  _enterBusyBackground () {
    this._clearTimers()
    const windows = this._windows()
    logger.info('[ResourceGovernor] enter background (busy), keep polling')
    for (const win of windows) {
      // 仅当之前确实把渲染层挂起过才需要发恢复通知，
      // 避免重复通知引发渲染层反复回报 busy 的乒乓
      if (this._rendererPaused) this._sendPowerMode(win, false)
      this._applyBackgroundThrottling(win, false)
    }
    this._rendererPaused = false
  }

  _scheduleMaintenance () {
    if (this._purgeTimer || this._trimTimer) return
    this._purgeTimer = setTimeout(() => {
      this._purgeTimer = null
      if (!this.inBackground || this.rendererBusy) return
      for (const win of this._windows()) this._purgeWindow(win)
      try { if (typeof global.gc === 'function') global.gc() } catch (e) {}
      this._trimTimer = setTimeout(() => {
        this._trimTimer = null
        if (!this.inBackground || this.rendererBusy) return
        this._trimWorkingSet()
      }, TRIM_DELAY_MS)
    }, PURGE_DELAY_MS)
  }

  _onForeground () {
    this.inBackground = false
    this._rendererPaused = false
    this._clearTimers()
    const windows = this._windows()
    logger.info('[ResourceGovernor] back to foreground')
    for (const win of windows) {
      this._applyBackgroundThrottling(win, false)
      this._sendPowerMode(win, false)
    }
  }

  _syncBusyWhileBackground () {
    if (!this.inBackground) return
    if (this.rendererBusy) {
      this._enterBusyBackground()
    } else {
      this._enterIdleBackground()
    }
  }

  _clearTimers () {
    if (this._purgeTimer) { clearTimeout(this._purgeTimer); this._purgeTimer = null }
    if (this._trimTimer) { clearTimeout(this._trimTimer); this._trimTimer = null }
    this._clearDeepSleepTimer()
  }

  _clearDeepSleepTimer () {
    if (this._deepSleepTimer) { clearTimeout(this._deepSleepTimer); this._deepSleepTimer = null }
  }

  _scheduleDeepSleep () {
    this._clearDeepSleepTimer()
    this._deepSleepTimer = setTimeout(() => {
      this._deepSleepTimer = null
      this._deepSleep()
    }, this._deepSleepMs())
  }

  async _deepSleep () {
    if (!this.inBackground || this.rendererBusy) return
    if (this._visibleWindows().length > 0) return
    // 渲染层在后台是暂停轮询的，任务可能在此期间由外部唤起/协议新增：休眠前再向引擎核验一次
    const engineBusy = await this._engineHasPendingTasks()
    if (!this.inBackground) return
    if (engineBusy) {
      this.rendererBusy = true
      this._enterBusyBackground()
      return
    }
    const win = this.windowManager?.getWindow?.('index')
    if (!win || (typeof win.isDestroyed === 'function' && win.isDestroyed())) return
    logger.info('[ResourceGovernor] deep sleep: releasing main window renderer')
    this.slept = true
    this._rendererPaused = false
    try {
      win.destroy()
    } catch (e) {
      this.slept = false
      logger.warn('[ResourceGovernor] deep sleep failed:', e && e.message ? e.message : e)
    }
  }

  _sendPowerMode (win, background) {
    try {
      const wc = win && !win.isDestroyed() ? win.webContents : null
      if (!wc || wc.isDestroyed()) return
      wc.send('resource:power-mode', { background: !!background })
    } catch (e) {}
  }

  _applyBackgroundThrottling (win, throttled) {
    try {
      const wc = win && !win.isDestroyed() ? win.webContents : null
      if (!wc || wc.isDestroyed()) return
      if (typeof wc.setBackgroundThrottling === 'function') {
        wc.setBackgroundThrottling(!!throttled)
      }
    } catch (e) {}
  }

  async _purgeWindow (win) {
    if (!win || win.isDestroyed()) return
    const wc = win.webContents
    if (!wc || wc.isDestroyed()) return
    // 1) 渲染进程 V8 GC（--js-flags=--expose-gc 暴露的 window.gc）
    try {
      await wc.executeJavaScript('try { if (typeof window.gc === "function") window.gc() } catch (e) {}', true)
    } catch (e) {}
    // 2) Chromium 内存压力通知：触发 Blink/V8 释放缓存页。
    //    DevTools 已占用调试器（dev 模式开着开发者工具）时 attach 会失败，跳过即可。
    let attachedHere = false
    try {
      const dbg = wc.debugger
      if (!dbg.isAttached()) {
        dbg.attach('1.3')
        attachedHere = true
      }
      try {
        await dbg.sendCommand('Memory.simulatePressureNotification', { level: 'critical' })
      } catch (e) {}
      try {
        await dbg.sendCommand('HeapProfiler.collectGarbage')
      } catch (e) {}
    } catch (e) {
      attachedHere = false
    }
    if (attachedHere) {
      setTimeout(() => {
        try {
          if (!wc.isDestroyed() && wc.debugger.isAttached()) wc.debugger.detach()
        } catch (e) {}
      }, 400)
    }
  }

  _trimHelperPath () {
    if (process.platform !== 'win32') return ''
    const candidates = []
    try {
      if (process.resourcesPath) candidates.push(join(process.resourcesPath, 'memtrim.exe'))
    } catch (e) {}
    try {
      candidates.push(join(app.getAppPath(), 'extra', 'win32', 'x64', 'memtrim.exe'))
    } catch (e) {}
    try {
      // 打包后 __dirname 是 resources/app.asar/dist/electron；开发/未打包时
      // __dirname 是 dist/electron，两者的 ../../extra 都不对，这里只兜底 dev：
      candidates.push(join(__dirname, '..', '..', '..', 'extra', 'win32', 'x64', 'memtrim.exe'))
    } catch (e) {}
    return candidates.find((p) => {
      try { return existsSync(p) } catch (e) { return false }
    }) || ''
  }

  _trimWorkingSet () {
    if (process.platform !== 'win32') return
    const helper = this._trimHelperPath()
    if (!helper) return
    let pids = []
    try {
      pids = (app.getAppMetrics() || [])
        .map((m) => m && m.pid)
        .filter((pid) => Number.isInteger(pid) && pid > 0)
    } catch (e) {}
    if (!pids.length) return
    try {
      const child = spawn(helper, pids.map((v) => `${v}`), {
        stdio: 'ignore',
        windowsHide: true
      })
      child.on('error', () => {})
      child.unref()
    } catch (e) {}
  }
}