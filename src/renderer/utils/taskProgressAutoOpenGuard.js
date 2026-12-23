// 「稍后下载」等场景需要在任务首次进入列表时抑制自动弹出进度窗：
// 由创建方在拿到 gid 后登记，列表快照与显式 auto-open 都会跳过这些 gid。
// 放在独立工具模块里，避免 useTaskWindows 与 task store 互相导入成环。
const suppressedGids = new Set()

export function suppressTaskProgressAutoOpen (gids) {
  const list = Array.isArray(gids) ? gids : [gids]
  for (const gid of list) {
    const key = gid ? `${gid}` : ''
    if (key) suppressedGids.add(key)
  }
}

export function isTaskProgressAutoOpenSuppressed (gid) {
  const key = gid ? `${gid}` : ''
  return !!key && suppressedGids.has(key)
}
