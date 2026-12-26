/**
 * 引擎轮询调度骨架。
 *
 * 只负责「何时调用 onTick」：正常间隔、窗口隐藏时放宽、用户操作后立即补一次、
 * 单次异常不打断循环。具体轮询业务仍留在 EngineClient.vue，通过 onTick 注入。
 */

// 窗口隐藏（最小化/切到后台）时进度无需秒级刷新：即使有活跃任务，
// 也把轮询放宽到 3s（下载与引擎行为不受影响，仅界面数据少刷几次），
// 恢复可见时 visibilitychange 会立即 kick 补一次
export const HIDDEN_POLLING_INTERVAL = 3000

export function createEnginePoller ({ getInterval, onTick, onError } = {}) {
  let timer = null
  let lastKickAt = 0

  const reportError = onError || ((...args) => console.error(...args))

  function stop () {
    clearTimeout(timer)
    timer = null
  }

  function delay () {
    const base = Number(getInterval && getInterval()) || 0
    const hidden = typeof document !== 'undefined' && !!document.hidden
    return hidden ? Math.max(base, HIDDEN_POLLING_INTERVAL) : base
  }

  function runAfter (waitMs) {
    stop()
    timer = setTimeout(() => {
      try {
        if (onTick) onTick()
      } catch (err) {
        // 单次轮询的同步异常不能中断轮询循环，
        // 否则任务列表会永久停止刷新（start 不再被调用）
        reportError('[Lerxu] polling error, loop continues:', err)
      }
      start()
    }, waitMs)
  }

  function start () {
    runAfter(delay())
  }

  function kick () {
    const now = Date.now()
    if (lastKickAt && now - lastKickAt < 400) {
      return
    }
    lastKickAt = now
    runAfter(0)
  }

  // 从暂停（stop）中恢复：不受 kick 的节流窗口影响，立即补一轮并继续循环
  function resume () {
    lastKickAt = 0
    runAfter(0)
  }

  return { start, stop, kick, resume, delay }
}
