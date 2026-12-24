/**
 * 媒体引擎（mux / remux / probe）调用封装。
 *
 * 引擎进程由主进程单例管理，渲染进程只通过 IPC 发起任务并接收进度；
 * 合并/转封装是长任务，组件卸载时必须能取消，所以正在跑的 jobId 收在这里。
 */
import { ipcRenderer } from 'electron'
import { existsSync, renameSync, unlinkSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import {
  MEDIA_ENGINE_IPC,
  progressFromEngineEvent,
  probeHasVideoAndAudio
} from '@shared/zuvrust'

// 合并卡死的两道兜底：无进度输出的空闲时限，以及硬性总时限。
// 都只是为了"别把卡死的进程一直留在后台"，正常合并远够用。
const MUX_IDLE_TIMEOUT_MS = 180 * 1000
const MUX_HARD_TIMEOUT_MS = 60 * 60 * 1000

const activeMuxJobs = new Set()
const progressHandlers = new Map()

/** 主进程 IPC → 统一的 `{ok,result|error}` 契约；失败抛带 kind/retryable 的 Error。 */
export async function invokeMediaEngine (channel, params = {}) {
  const response = await ipcRenderer.invoke(channel, params)
  if (!response || response.ok !== true) {
    const error = new Error(response?.error?.message || '媒体引擎调用失败')
    Object.assign(error, response?.error || {})
    throw error
  }
  return response.result
}

function newMediaEngineJobId (prefix) {
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}`
}

function withTimeout (promise, ms, label) {
  let timer = null
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(`${label} 超时（${ms}ms）`)), ms)
    })
  ]).finally(() => clearTimeout(timer))
}

/** 主进程 `media-engine:progress` 事件入口 */
export function handleMediaEngineProgress (payload = {}) {
  const handler = progressHandlers.get(payload.jobId)
  if (handler) handler(payload)
}

/** 取消并清空所有在跑的媒体引擎任务（组件卸载时） */
export function cancelActiveMuxJobs () {
  for (const jobId of activeMuxJobs) {
    ipcRenderer.invoke(MEDIA_ENGINE_IPC.CANCEL, { jobId }).catch(() => {})
  }
  activeMuxJobs.clear()
  progressHandlers.clear()
}

/**
 * @param {object} deps
 * @param {() => object} deps.getPreferenceConfig 返回当前偏好配置
 * @param {(payload: { gid: string, progress: object }) => void} deps.setMergeProgress 写入合并进度
 */
export function createMediaEngine ({ getPreferenceConfig, setMergeProgress }) {
  /**
   * 调媒体引擎合并音视频（JSON-RPC `mux`）。
   *
   * 谁是画面、谁是声音由**引擎自己探测**，同角色的多个输入按传入顺序接起来。
   * 进度通过主进程的 `media-engine:progress` 推送；超时/组件卸载通过
   * `media-engine:cancel` 取消 —— 渲染进程不再持有任何引擎子进程。
   */
  function runEngineMux (inputPaths, outputPath, progressGid = '', extra = {}) {
    return new Promise((resolvePromise, reject) => {
      const inputs = (Array.isArray(inputPaths) ? inputPaths : [inputPaths]).filter(Boolean)
      if (!inputs.length) {
        reject(new Error('mux 没有任何输入文件'))
        return
      }
      const muxCfg = getPreferenceConfig() || {}
      const jobId = newMediaEngineJobId('mux')
      let lastBytes = 0
      let lastAt = Date.now()
      let settled = false
      let idleTimer = null
      let hardTimer = null
      activeMuxJobs.add(jobId)

      const cancel = () => {
        ipcRenderer.invoke(MEDIA_ENGINE_IPC.CANCEL, { jobId }).catch(() => {})
      }
      const finish = (fn, value) => {
        if (settled) return
        settled = true
        clearTimeout(idleTimer)
        clearTimeout(hardTimer)
        activeMuxJobs.delete(jobId)
        progressHandlers.delete(jobId)
        fn(value)
      }
      const armIdle = () => {
        clearTimeout(idleTimer)
        idleTimer = setTimeout(() => {
          cancel()
          finish(reject, new Error(
            `mux 超过 ${Math.round(MUX_IDLE_TIMEOUT_MS / 1000)} 秒没有任何进度输出，已终止`
          ))
        }, MUX_IDLE_TIMEOUT_MS)
      }
      const onProgress = (payload) => {
        armIdle()
        const parsed = progressFromEngineEvent(payload.type, payload.data)
        if (!parsed || !progressGid) return
        const now = Date.now()
        const elapsed = Math.max(1, now - lastAt)
        // 引擎的进度按"已写字节 / 输入总字节"算，所以这里的差值就是**写入速率**
        const speed = Math.max(0, (parsed.totalSize - lastBytes) * 1000 / elapsed)
        lastBytes = parsed.totalSize
        lastAt = now
        if (setMergeProgress) {
          setMergeProgress({
            gid: progressGid,
            progress: { percent: parsed.percent, totalSize: parsed.totalSize, speed }
          })
        }
      }
      progressHandlers.set(jobId, onProgress)

      hardTimer = setTimeout(() => {
        cancel()
        finish(reject, new Error(
          `mux 超过 ${Math.round(MUX_HARD_TIMEOUT_MS / 60000)} 分钟仍未结束，已终止`
        ))
      }, MUX_HARD_TIMEOUT_MS)
      armIdle()

      const request = {
        jobId,
        output: outputPath,
        inputs,
        fragmentMs: Number(muxCfg.mergeFragmentMs || 0)
      }
      // 旁挂 ASS 字幕（弹幕）：引擎在同一次 mux 里写出字幕轨，进度仍是同一份
      if (extra && extra.subtitle) {
        request.subtitle = `${extra.subtitle}`
      }
      invokeMediaEngine(MEDIA_ENGINE_IPC.MUX, request).then(() => finish(resolvePromise, true))
        .catch((error) => finish(reject, error))
    })
  }

  /**
   * 换容器（API `remux`）；超时通过 IPC 取消，失败返回 false。
   *
   * `extra` 目前只用于片段裁剪（`clipStart` / `clipEnd`，秒）。裁剪比换容器
   * 慢得多（要解复用整段），所以超时按有没有裁剪分开算。
   */
  async function remuxToFile (inputPath, outputPath, extra = {}) {
    const jobId = newMediaEngineJobId('remux')
    activeMuxJobs.add(jobId)
    const clip = extra && (Number.isFinite(Number(extra.clipStart)) || Number.isFinite(Number(extra.clipEnd)))
    const timeoutMs = clip ? 30 * 60 * 1000 : 60000
    const timer = setTimeout(() => {
      ipcRenderer.invoke(MEDIA_ENGINE_IPC.CANCEL, { jobId }).catch(() => {})
    }, timeoutMs)
    try {
      await invokeMediaEngine(MEDIA_ENGINE_IPC.REMUX, {
        jobId,
        input: inputPath,
        output: outputPath,
        ...extra
      })
      return true
    } catch (_) {
      return false
    } finally {
      clearTimeout(timer)
      activeMuxJobs.delete(jobId)
    }
  }

  /**
   * 校验合并产物**确实同时含视频与音频**。
   *
   * 合并最坏的形态不是报错，而是"产出了一个只有画面的文件"却被判成完成。
   * 用引擎自己的 `probe`，判据与引擎完全一致（`kind` 0=视频 / 1=音频）。
   */
  async function validateMergeOutput (outputPath) {
    if (!outputPath || !existsSync(outputPath)) {
      return false
    }
    try {
      const result = await withTimeout(
        invokeMediaEngine(MEDIA_ENGINE_IPC.PROBE, { input: outputPath }),
        30000,
        'probe'
      )
      return probeHasVideoAndAudio({ ok: true, result })
    } catch (_) {
      return false
    }
  }

  async function mergeDashToOutput (inputPaths, outputPath, progressGid = '', extra = {}) {
    // ⚠️ 临时文件的扩展名**必须与目标一致**：引擎就是按输出扩展名选封装器的。
    // 这里以前写死 `.mp4`，于是「选了 MKV」的任务其实是封装成 mp4、再被改名成
    // `.mkv`（mkv 后缀的 mp4）；之后想换成真正的 mkv 又会因为解封装/时间戳
    // 交织不满足而失败，最终留下隐藏的 `.lerxu-merging-xxx.mkv`（用户报的形态）。
    const outExtMatch = `${outputPath}`.match(/\.[^.\\/]+$/)
    const outExt = outExtMatch ? outExtMatch[0].toLowerCase() : '.mp4'
    const tempPath = resolve(
      dirname(outputPath),
      `.lerxu-merging-${Date.now()}-${Math.random().toString(16).slice(2)}${outExt}`
    )
    try {
      await runEngineMux(inputPaths, tempPath, progressGid, extra)
      if (!await validateMergeOutput(tempPath)) {
        throw new Error('Merged output does not contain both video and audio streams')
      }
      if (existsSync(outputPath)) {
        throw new Error(`merge output already exists: ${outputPath}`)
      }
      renameSync(tempPath, outputPath)
      return true
    } finally {
      try {
        if (existsSync(tempPath)) unlinkSync(tempPath)
      } catch (_) {}
    }
  }

  return { runEngineMux, remuxToFile, validateMergeOutput, mergeDashToOutput }
}
