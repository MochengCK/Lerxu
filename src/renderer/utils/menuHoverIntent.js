/**
 * 自定义窗口的左上角快捷菜单：判定指针是否正朝二级弹窗移动。
 *
 * 二级弹窗紧贴在主菜单右侧、并比主菜单单项高得多。若只按 mouseenter 切换，
 * 指针斜着滑向二级弹窗（尤其是靠下的菜单项）时，中途会扫过主菜单里更靠下
 * 的选项，于是还没到二级弹窗就被切走。这里用最近一小段位移预测指针到达
 * 二级弹窗左边缘时的纵向位置：落进弹窗的上下范围内，就认为是在前往该弹窗。
 * 配合调用侧的短暂停留延迟，既能保留斜向移动，又能让真正停留在别的选项上
 * 的用户在很短时间内切过去。
 */

/** 只统计最近这段时间内的指针采样，避免旧轨迹干扰当前判断 */
export const MENU_HOVER_SAMPLE_WINDOW_MS = 120
/** 最近一次移动超过这段时间就视为停住了，不再具有方向性 */
export const MENU_HOVER_IDLE_MS = 80
/**
 * 按当前速度，最多预测多久之后到达二级弹窗左边缘。
 * 放宽到 1.5s：慢速、刻意地斜着滑向二级弹窗（例如 80px/s）时，走到左边缘
 * 可能要 0.8s 以上；旧的 420ms 会把这种慢速移动误判成想选下方主菜单项。
 */
export const MENU_HOVER_LOOKAHEAD_MS = 1500
/** 预测落点允许超出二级弹窗上下边缘的像素，抵消一点手抖/弹窗入场动画 */
const MENU_HOVER_VERTICAL_MARGIN_PX = 12
/** 最近采样窗口内至少要移动这么多像素才算“在移动”，过滤 1px 抖动 */
const MENU_HOVER_MIN_DISPLACEMENT_PX = 2
/** 向右的最小速度（px/ms）：低于这个值更像是在主菜单里上下选别的选项 */
const MENU_HOVER_MIN_RIGHT_SPEED = 0.02

/**
 * 丢掉采样窗口之外的旧点（原地修改并返回 samples，方便鼠标移动时反复调用）。
 */
export function prunePointerSamples (samples, now, windowMs = MENU_HOVER_SAMPLE_WINDOW_MS) {
  while (samples.length && now - samples[0].t > windowMs) {
    samples.shift()
  }
  return samples
}

/**
 * 指针是否正朝 rect 移动（从左向右滑入）。
 *
 * @param {Array<{x:number,y:number,t:number}>} samples 按时间升序的指针采样
 * @param {{left:number,right:number,top:number,bottom:number}} rect 二级弹窗的视口矩形
 * @param {number} now performance.now() 得到的时间戳
 */
export function isPointerMovingTowardRect (samples, rect, now) {
  if (!Array.isArray(samples) || samples.length < 2 || !rect) {
    return false
  }

  const last = samples[samples.length - 1]
  if (!last || now - last.t > MENU_HOVER_IDLE_MS) {
    return false
  }

  // 取采样窗口内最早的一个点，和最新点做线性估算，平滑掉单个事件的抖动
  let first = samples[0]
  for (let i = 0; i < samples.length; i++) {
    if (last.t - samples[i].t <= MENU_HOVER_SAMPLE_WINDOW_MS) {
      first = samples[i]
      break
    }
  }
  const dt = last.t - first.t
  if (dt <= 0) {
    return false
  }

  const dx = last.x - first.x
  const dy = last.y - first.y
  if (Math.hypot(dx, dy) < MENU_HOVER_MIN_DISPLACEMENT_PX) {
    return false
  }

  // 已经进入二级弹窗区域（或从它内部经过）：保持当前弹窗即可
  if (last.x >= rect.left && last.x <= rect.right &&
      last.y >= rect.top && last.y <= rect.bottom) {
    return true
  }

  // 还在弹窗右侧或已经越过左边缘但纵向不在其范围：不算驶入
  if (last.x >= rect.left) {
    return false
  }

  const vx = dx / dt
  const vy = dy / dt
  if (vx < MENU_HOVER_MIN_RIGHT_SPEED) {
    return false
  }

  // 按当前水平速度到达弹窗左边缘还需要多久；太慢/太远就不是“正在滑向”
  const timeToLeft = (rect.left - last.x) / vx
  if (timeToLeft <= 0 || timeToLeft > MENU_HOVER_LOOKAHEAD_MS) {
    return false
  }
  const predictedY = last.y + vy * timeToLeft
  return predictedY >= rect.top - MENU_HOVER_VERTICAL_MARGIN_PX &&
    predictedY <= rect.bottom + MENU_HOVER_VERTICAL_MARGIN_PX
}
