import { ipcRenderer } from 'electron'
import { basename, dirname, sep } from 'node:path'
import { TASK_STATUS } from '@shared/constants'

// .xfer 控制文件解析结果缓存（gid -> {totalLength, completedLength}）：
// 重启后 paused/waiting 任务每轮轮询都会命中，避免反复同步读盘
const controlFileCache = new Map()
const CONTROL_CACHE_LIMIT = 500

// 候选控制文件路径：单文件为 <file>.xfer；多文件 BT 位于 dir/<种子根目录>.xfer
export function buildControlFileCandidates (task) {
  try {
    const files = Array.isArray(task.files) ? task.files : []
    const first = files[0] && files[0].path ? `${files[0].path}` : ''
    if (!first) {
      return []
    }
    const cands = [`${first}.xfer`]
    if (files.length > 1) {
      const innerDir = dirname(first)
      const rootName = basename(innerDir)
      cands.push(`${dirname(innerDir)}${sep}${rootName}.xfer`)
    }
    return cands
  } catch (_) {
    return []
  }
}

// 重启后 paused/waiting 任务在引擎加载断点前 completedLength 上报为 0。
// 这里读取 .xfer 控制文件（引擎暂停时自己落盘的真实断点）回填显示，
// 数值与用户点击「开始」后引擎上报的进度一致，不存在"记录值≠实际值"。
export async function enrichProgressFromControlFiles (tasks = []) {
  try {
    const byGid = new Map()
    const pending = []
    tasks.forEach(t => {
      if (!t || !t.gid) {
        return
      }
      const st = `${t.status || ''}`
      if (![TASK_STATUS.PAUSED, TASK_STATUS.WAITING].includes(st)) {
        return
      }
      if (Number(t.completedLength || 0) > 0) {
        return
      }
      const gid = `${t.gid}`
      if (controlFileCache.has(gid)) {
        byGid.set(gid, controlFileCache.get(gid))
        return
      }
      const cands = buildControlFileCandidates(t)
      if (!cands.length) {
        return
      }
      pending.push({ gid, cands })
    })
    if (pending.length) {
      const results = await ipcRenderer.invoke('engine-control:progress', { candidates: pending.map(p => p.cands) }).catch(() => null)
      if (Array.isArray(results)) {
        pending.forEach((p, i) => {
          const r = results[i]
          if (r && Number(r.completedLength) > 0) {
            if (controlFileCache.size > CONTROL_CACHE_LIMIT) {
              controlFileCache.clear()
            }
            controlFileCache.set(p.gid, r)
            byGid.set(p.gid, r)
          }
        })
      }
    }
    if (!byGid.size) {
      return tasks
    }
    return tasks.map(t => {
      if (!t || !t.gid) {
        return t
      }
      const r = byGid.get(`${t.gid}`)
      if (!r || Number(t.completedLength || 0) > 0) {
        return t
      }
      return {
        ...t,
        completedLength: `${r.completedLength}`,
        ...(Number(t.totalLength || 0) <= 0 ? { totalLength: `${r.totalLength}` } : {})
      }
    })
  } catch (_) {
    return tasks
  }
}
