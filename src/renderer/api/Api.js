import { ipcRenderer } from 'electron'
import { isEmpty, clone } from '@shared/utils/object'
import is from '@shared/platform'

import { existsSync } from 'fs'
import { basename, dirname, resolve, isAbsolute, sep } from 'path'
import IpcEngineClient from './IpcEngineClient'
import {
  separateConfig,
  compactUndefined,
  formatOptionsForEngine,
  mergeTaskResult,
  changeKeysToCamelCase,
  changeKeysToKebabCase,
  generateUniqueTaskName,
  checkTaskIsBT,
  checkTaskIsSeeder
} from '@shared/utils'
import { deduplicateTrackerString } from '@shared/utils/tracker'
import { ENGINE_RPC_HOST, TASK_STATUS } from '@shared/constants'
import taskHistory from './TaskHistory'

// existsSync 结果缓存：该判断在高频轮询中对每个 stopped 任务执行，
// 用 path 做 key 缓存，避免每秒重复同步 fs 调用
const dashPartExistsCache = new Map()
const DASH_PART_CACHE_LIMIT = 500

// .aria2 控制文件解析结果缓存（gid -> {totalLength, completedLength}）：
// 重启后 paused/waiting 任务每轮轮询都会命中，避免反复同步读盘
const aria2ControlCache = new Map()
const ARIA2_CONTROL_CACHE_LIMIT = 500

const looksLikeBilibiliDashPart = (task) => {  try {
    if (!task || typeof task !== 'object') {
      return false
    }
    const status = `${task.status || ''}`
    const { COMPLETE, ERROR, REMOVED } = TASK_STATUS
    if (![COMPLETE, ERROR, REMOVED].includes(status)) {
      return false
    }
    const files = Array.isArray(task.files) ? task.files : []
    if (!files.length) {
      return false
    }
    const first = files[0] || {}
    const rawPath = first && first.path ? `${first.path}` : ''
    if (!rawPath) {
      return false
    }
    const base = basename(rawPath)
    const lower = base.toLowerCase()
    const looksLikePart = lower.endsWith('_video.mp4') ||
      lower.endsWith('_audio.m4a') ||
      /\.m4s$/i.test(base)
    if (!looksLikePart) {
      return false
    }
    const taskDir = task && task.dir ? `${task.dir}` : ''
    let absolutePath = rawPath
    try {
      if (!isAbsolute(rawPath) && taskDir) {
        absolutePath = resolve(taskDir, rawPath)
      }
    } catch (_) {
      absolutePath = rawPath
    }
    let missing = false
    if (dashPartExistsCache.has(absolutePath)) {
      missing = !dashPartExistsCache.get(absolutePath)
    } else {
      let exists = false
      try {
        exists = existsSync(absolutePath)
      } catch (_) {}
      if (dashPartExistsCache.size >= DASH_PART_CACHE_LIMIT) {
        dashPartExistsCache.clear()
      }
      dashPartExistsCache.set(absolutePath, exists)
      missing = !exists
    }
    return missing
  } catch (_) {
    return false
  }
}

/**
 * 「一对音视频」的源文件（扩展带 `pairId` 发来的画面流 / 声音流）在**合并完成前
 * 不能按"DASH 分片"隐藏掉**。
 *
 * 隐藏规则（`looksLikeBilibiliDashPart`）是按**文件名**判断的：`_video.mp4` /
 * `_audio.m4a` / `.m4s`。一对音视频的两条流正好长这样 —— 于是**某条流一下完
 * 就从列表里消失**，折叠记录的成员数掉到 1：
 *   · 进度条"待合并"（黄）的判据 `memberCount >= 2` 失效 → 100% 了还是绿的；
 *   · 两条都下完时整条记录会**从列表里整个消失** → 合并那几秒根本没有卡片，
 *     合并进度看不到，等合并结束、记录重新出现（产物名）时"一下子跳出来"。
 * 合并成功后 `afterBilibiliMerge` 会把源任务收拢成一条产物记录
 * （`dashMerged: true`）并删掉源条目，所以这里只对"还没合并的配对源"放行。
 */
const isUnmergedPairSource = (task) => {
  try {
    if (!task || typeof task !== 'object') {
      return false
    }
    if (task.dashMerged === true) {
      return false
    }
    const pairId = task.pairId || (task.pair && task.pair.id) || ''
    if (!`${pairId}`) {
      return false
    }
    // 源文件**还在盘上**才算"还没合并的配对源"：文件已经被清理掉（合并过的残留、
    // 用户自己删的）就照旧隐藏，别让一条已经没文件的记录占着列表。
    // （`looksLikeBilibiliDashPart` 的判据也是"文件缺失"，这里与它对齐。）
    const files = Array.isArray(task.files) ? task.files : []
    const first = files[0] || {}
    const raw = first && first.path ? `${first.path}` : ''
    if (!raw) {
      return false
    }
    const taskDir = task && task.dir ? `${task.dir}` : ''
    let absolutePath = raw
    try {
      if (!isAbsolute(raw) && taskDir) {
        absolutePath = resolve(taskDir, raw)
      }
    } catch (_) {
      absolutePath = raw
    }
    return existsSync(absolutePath)
  } catch (_) {
    return false
  }
}

/** 真正该从列表里隐藏的 DASH 分片（未合并的配对源不算）。 */
const isHiddenDashPart = (task) => looksLikeBilibiliDashPart(task) && !isUnmergedPairSource(task)

const isStoppedCategoryStatus = (status) => {
  const s = `${status || ''}`
  return s === TASK_STATUS.PAUSED ||
    s === TASK_STATUS.COMPLETE ||
    s === TASK_STATUS.ERROR ||
    s === TASK_STATUS.REMOVED
}

const isHistoryStoppedStatus = (status) => {
  const s = `${status || ''}`
  return s === TASK_STATUS.COMPLETE ||
    s === TASK_STATUS.ERROR ||
    s === TASK_STATUS.REMOVED
}

const isTransientMagnetTask = (task) => {
  if (!task || typeof task !== 'object') {
    return false
  }
  const bt = task.bittorrent
  return !!(bt && !bt.info)
}

const isNonEmptyString = (value) => {
  return typeof value === 'string' && value.trim() !== ''
}

/**
 * 将应用层的 BT 加密选项（bt-encryption-mode / bt-force-encryption）
 * 规范化为 aria2 原生键（bt-require-crypto / bt-min-crypto-level）。
 * @param {Object} options 原始选项
 * @param {Object} [opts]
 * @param {boolean} [opts.keepAppKeys=false] 为 true 时保留应用层键（持久化需要），
 *        否则删除，避免把 aria2 不认识的键通过 RPC 传给引擎
 */
const normalizeBtEncryptionForEngine = (options, { keepAppKeys = false } = {}) => {
  const normalized = { ...options }
  if (normalized['bt-encryption-mode'] !== undefined) {
    const mode = normalized['bt-encryption-mode']
    if (mode === 'force') {
      normalized['bt-require-crypto'] = true
      normalized['bt-min-crypto-level'] = 'arc4'
    } else if (mode === 'none') {
      normalized['bt-require-crypto'] = false
      normalized['bt-min-crypto-level'] = 'plain'
    } else {
      normalized['bt-require-crypto'] = false
      normalized['bt-min-crypto-level'] = 'arc4'
    }
    if (!keepAppKeys) {
      delete normalized['bt-encryption-mode']
    }
    delete normalized['bt-force-encryption']
  } else if (normalized['bt-force-encryption'] !== undefined) {
    const forceEncryption = normalized['bt-force-encryption'] === true || normalized['bt-force-encryption'] === 'true'
    normalized['bt-require-crypto'] = forceEncryption
    normalized['bt-min-crypto-level'] = forceEncryption ? 'arc4' : 'plain'
    if (!keepAppKeys) {
      delete normalized['bt-force-encryption']
    }
  }
  return normalized
}

const cloneTaskFiles = (files) => {
  if (!Array.isArray(files)) {
    return files
  }
  return files.map((file) => {
    if (!file || typeof file !== 'object') {
      return file
    }
    const next = { ...file }
    if (Array.isArray(file.uris)) {
      next.uris = file.uris.map((u) => {
        if (!u || typeof u !== 'object') {
          return u
        }
        return { ...u }
      })
    }
    return next
  })
}

const cloneBittorrent = (bt) => {
  if (!bt || typeof bt !== 'object') {
    return bt
  }
  const next = { ...bt }
  if (bt.info && typeof bt.info === 'object') {
    next.info = { ...bt.info }
  }
  return next
}

const ensureUniqueOut = (out, dir, existingNames) => {
  const name = out ? `${out}` : ''
  if (!name) {
    return out
  }
  const names = existingNames instanceof Set ? existingNames : new Set()
  const normalizedDir = dir ? `${dir}` : ''
  const resolveOut = (candidate) => {
    const c = candidate ? `${candidate}` : ''
    if (!c) return ''
    if (isAbsolute(c)) return resolve(c)
    if (!normalizedDir) return ''
    return resolve(normalizedDir, c)
  }

  const baseUnique = generateUniqueTaskName(name, names)
  const basePath = resolveOut(baseUnique)
  if (basePath && !existsSync(basePath)) {
    return baseUnique
  }

  const lastDotIndex = name.lastIndexOf('.')
  const nameWithoutExt = lastDotIndex > 0 ? name.substring(0, lastDotIndex) : name
  const ext = lastDotIndex > 0 ? name.substring(lastDotIndex) : ''

  for (let counter = 1; counter < 1000; counter++) {
    const candidate = `${nameWithoutExt} (${counter})${ext}`
    if (names.has(candidate)) {
      continue
    }
    const p = resolveOut(candidate)
    if (!p) {
      return candidate
    }
    if (!existsSync(p)) {
      return candidate
    }
  }

  return baseUnique
}

const shouldAdoptHistoryFiles = (task, historyTask) => {
  const liveFiles = Array.isArray(task && task.files) ? task.files : []
  const historyFiles = Array.isArray(historyTask && historyTask.files) ? historyTask.files : []
  if (historyFiles.length === 0) {
    return false
  }
  if (liveFiles.length === 0) {
    return true
  }

  const liveFirst = liveFiles[0] || {}
  const livePath = isNonEmptyString(liveFirst.path) ? liveFirst.path : ''
  const liveUris = Array.isArray(liveFirst.uris) ? liveFirst.uris : []
  const liveUri0 = liveUris[0] && isNonEmptyString(liveUris[0].uri) ? liveUris[0].uri : ''
  if (isNonEmptyString(`${livePath}`) || isNonEmptyString(`${liveUri0}`)) {
    return false
  }

  const histFirst = historyFiles[0] || {}
  const histPath = isNonEmptyString(histFirst.path) ? histFirst.path : ''
  const histUris = Array.isArray(histFirst.uris) ? histFirst.uris : []
  const histUri0 = histUris[0] && isNonEmptyString(histUris[0].uri) ? histUris[0].uri : ''
  return isNonEmptyString(`${histPath}`) || isNonEmptyString(`${histUri0}`)
}

export default class Api {
  constructor (options = {}) {
    this.options = options

    this.init()
  }

  async init () {
    this.config = await this.loadConfig()

    this.client = this.initClient()
    this.client.open()
  }

  loadConfigFromLocalStorage () {
    // TODO
    const result = {}
    return result
  }

  async loadConfigFromNativeStore () {
    const result = await ipcRenderer.invoke('get-app-config')
    return result
  }

  async loadConfig () {
    let result = is.renderer()
      ? await this.loadConfigFromNativeStore()
      : this.loadConfigFromLocalStorage()

    result = changeKeysToCamelCase(result)
    return result
  }

  initClient () {
    const {
      rpcListenPort: port,
      rpcSecret: secret
    } = this.config
    const host = ENGINE_RPC_HOST
    // 渲染进程经 IPC 桥接调用引擎 RPC（主进程持有 WebSocket 长连接），
    // 避免 Chromium 走系统代理导致本地 16800 端口被拒
    return new IpcEngineClient({
      host,
      port,
      secret
    })
  }

  closeClient () {
    this.client.close()
      .then(() => {
        this.client = null
      })
      .catch(err => {
        console.log('engine client close fail', err)
      })
  }

  async fetchPreference () {
    this.config = await this.loadConfig()
    return this.config
  }

  savePreference (params = {}) {
    const kebabParams = changeKeysToKebabCase(params)
    if (is.renderer()) {
      return this.savePreferenceToNativeStore(kebabParams)
    } else {
      return this.savePreferenceToLocalStorage(kebabParams)
    }
  }

  savePreferenceToLocalStorage () {
    // TODO
  }

  savePreferenceToNativeStore (params = {}) {
    // 深拷贝去除 Vue 响应式 Proxy 包装，IPC 序列化要求纯原生对象
    const plainParams = JSON.parse(JSON.stringify(params))
    const normalizedParams = normalizeBtEncryptionForEngine(plainParams, { keepAppKeys: true })
    const { user, system, others } = separateConfig(normalizedParams)
    const config = {}

    if (!isEmpty(user)) {
      console.info('[Lerxu] save user config: ', user)
      config.user = user
    }

    if (!isEmpty(system)) {
      console.info('[Lerxu] save system config: ', system)
      config.system = system
      this.updateActiveTaskOption(system)
    }

    if (!isEmpty(others)) {
      console.info('[Lerxu] save config found illegal key: ', others)
    }

    ipcRenderer.send('command', 'application:save-preference', config)
  }

  getVersion () {
    return this.client.call('getVersion')
  }

  changeGlobalOption (options) {
    const normalizedOptions = normalizeBtEncryptionForEngine(options)
    // Deduplicate bt-tracker URLs before sending to the engine so it
    // never wastes announce cycles on duplicate trackers.
    if (normalizedOptions['bt-tracker'] !== undefined && normalizedOptions['bt-tracker']) {
      normalizedOptions['bt-tracker'] = deduplicateTrackerString(normalizedOptions['bt-tracker'])
    }
    const args = formatOptionsForEngine(normalizedOptions)

    return this.client.call('changeGlobalOption', args)
  }

  getGlobalOption () {
    return this.client.call('getGlobalOption')
      .then((data) => changeKeysToCamelCase(data))
  }

  getOption (params = {}) {
    const { gid } = params
    const args = compactUndefined([gid])

    return this.client.call('getOption', ...args)
      .then((data) => changeKeysToCamelCase(data))
  }

  updateActiveTaskOption (options) {
    // 复制 options 对象，避免修改原始对象
    const activeTaskOptions = { ...options }
    // 排除 dir 选项，确保正在下载的任务的下载路径不会被更改
    // 这是因为更改正在下载任务的下载路径会导致任务重新开始下载
    delete activeTaskOptions.dir

    // 如果没有剩余选项，直接返回
    if (isEmpty(activeTaskOptions)) {
      return
    }

    this.fetchTaskList({ type: 'active' })
      .then((data) => {
        if (isEmpty(data)) {
          return
        }

        const gids = data.map((task) => task.gid)
        this.batchChangeOption({ gids, options: activeTaskOptions })
      })
  }

  changeOption (params = {}) {
    const { gid, options = {} } = params

    const normalizedOptions = normalizeBtEncryptionForEngine(options)
    const engineOptions = formatOptionsForEngine(normalizedOptions)
    const args = compactUndefined([gid, engineOptions])

    return this.client.call('changeOption', ...args)
  }

  /**
   * 任务文件校验（引擎侧执行：存在性/大小/哈希）。
   * @param {string} gid 任务 gid
   * @param {string} algorithm 'size' | 'md5' | 'sha1' | 'sha256' | 'sha512'
   * @returns {Promise<{status:string,count:number,missing:string[],mismatched:string[],hashes:{path:string,digest:string}[]}>}
   */
  verifyTaskFiles (gid, algorithm = 'sha256') {
    return this.client.call('verifyFiles', gid, algorithm)
  }

  /**
   * 添加任务前预览 BT 已有数据（引擎异步校验，轮询同一参数取结果）。
   * @param {{ torrent?: string, magnet?: string, dir?: string }} params
   * @returns {Promise<{state:string, hasMetadata:boolean, hasExistingData?:boolean, totalLength?:number, verifiedLength?:number, files?:Array}>}
   */
  previewBt (params = {}) {
    return this.client.call('previewBt', params)
  }

  getGlobalStat () {
    return this.client.call('getGlobalStat')
  }

  async addUri (params) {
    const {
      uris,
      outs,
      options,
      optionsList,
      dirs
    } = params

    const historyTasks = taskHistory.getHistory()
    const allTasks = []

    try {
      const [active, waiting, stopped] = await Promise.all([
        this.client.call('tellActive'),
        this.client.call('tellWaiting', 0, 1000),
        this.client.call('tellStopped', 0, 10000)
      ])
      allTasks.push(...(active || []), ...(waiting || []), ...(stopped || []))
    } catch (error) {
      console.error('[Duplicate Check] Error fetching tasks:', error)
    }

    allTasks.push(...historyTasks)

    const existingNames = new Set()
    allTasks.forEach(task => {
      const taskName = task.bittorrent?.info?.name ||
                       (task.files?.[0]?.path ? task.files[0].path.split(/[\\/]/).pop() : '')
      if (taskName) {
        existingNames.add(taskName)
      }
    })

    const tasks = uris.map((uri, index) => {
      const perOptions = {
        ...options,
        ...(Array.isArray(optionsList) && optionsList[index] ? optionsList[index] : {})
      }
      if (Array.isArray(dirs) && dirs[index]) {
        perOptions.dir = dirs[index]
      }
      const engineOptions = formatOptionsForEngine(perOptions)

      const out = outs && outs[index] ? outs[index] : undefined
      if (out) {
        const uniqueOut = ensureUniqueOut(out, engineOptions.dir, existingNames)
        engineOptions.out = uniqueOut
        existingNames.add(uniqueOut)
      }

      // uri 可能是单个 URL 字符串，也可能是 URL 数组（用于 GitHub 镜像故障转移）
      const uriArray = Array.isArray(uri) ? uri : [uri]
      const args = compactUndefined([uriArray, engineOptions])
      return ['aria2.addUri', ...args]
    })
    return this.client.multicall(tasks)
  }

  addUriRaw (params = {}) {
    const { uri, uris, options = {}, position } = params
    const list = Array.isArray(uris) ? uris : (uri ? [uri] : [])
    const engineOptions = formatOptionsForEngine(options)
    const args = compactUndefined([list, engineOptions, position])
    return this.client.call('addUri', ...args)
  }

  async addTorrent (params) {
    const {
      torrent,
      options
    } = params

    const historyTasks = taskHistory.getHistory()
    const allTasks = []

    try {
      const [active, waiting, stopped] = await Promise.all([
        this.client.call('tellActive'),
        this.client.call('tellWaiting', 0, 1000),
        this.client.call('tellStopped', 0, 10000)
      ])
      allTasks.push(...(active || []), ...(waiting || []), ...(stopped || []))
    } catch (error) {
      console.error('[Duplicate Check] Error fetching tasks:', error)
    }

    allTasks.push(...historyTasks)

    const existingNames = new Set()
    allTasks.forEach(task => {
      const taskName = task.bittorrent?.info?.name ||
                       (task.files?.[0]?.path ? task.files[0].path.split(/[\\/]/).pop() : '')
      if (taskName) {
        existingNames.add(taskName)
      }
    })

    const engineOptions = formatOptionsForEngine(options)

    if (engineOptions.out) {
      const uniqueOut = ensureUniqueOut(engineOptions.out, engineOptions.dir, existingNames)
      engineOptions.out = uniqueOut
      existingNames.add(uniqueOut)
    }

    const args = compactUndefined([torrent, [], engineOptions])
    return this.client.call('addTorrent', ...args)
  }

  addMetalink (params) {
    const {
      metalink,
      options
    } = params
    const engineOptions = formatOptionsForEngine(options)
    const args = compactUndefined([metalink, engineOptions])
    return this.client.call('addMetalink', ...args)
  }

  _mergeHistoryToTasks (tasks) {
    const historyTasks = taskHistory.getHistory()
    if (historyTasks.length === 0) {
      return tasks
    }

    const historyMap = new Map(historyTasks
      .filter(task => task && task.gid)
      .map(task => [task.gid, task]))
    const activeStatuses = new Set([TASK_STATUS.ACTIVE, TASK_STATUS.WAITING, TASK_STATUS.PAUSED])
    const stoppedStatuses = new Set([TASK_STATUS.COMPLETE, TASK_STATUS.ERROR, TASK_STATUS.REMOVED])
    return tasks.map(task => {
      const historyTask = historyMap.get(task.gid)
      if (historyTask) {
        const { savedAt, startedAt, createdAt, averageDownloadSpeed, averageSpeedSampleCount } = historyTask
        const mergedFields = {}
        if (!isNonEmptyString(`${task && task.dir ? task.dir : ''}`) && isNonEmptyString(`${historyTask.dir || ''}`)) {
          mergedFields.dir = historyTask.dir
        }
        if (!isNonEmptyString(`${task && task.uri ? task.uri : ''}`) && isNonEmptyString(`${historyTask.uri || ''}`)) {
          mergedFields.uri = historyTask.uri
        }
        if (!isNonEmptyString(`${task && task.name ? task.name : ''}`) && isNonEmptyString(`${historyTask.name || ''}`)) {
          mergedFields.name = historyTask.name
        }
        if (shouldAdoptHistoryFiles(task, historyTask)) {
          mergedFields.files = cloneTaskFiles(historyTask.files)
        }

        // 「一对音视频」的配对信息（扩展发来时带的 pairId / pairRole）只存在
        // **任务历史**里 —— 引擎侧没有这个概念。列表要按它把画面流与声音流
        // 折叠成一条记录（见 @/utils/taskPair），所以必须透传到任务对象上；
        // 否则下载中的两条流会各自成卡片，用户看到的就是两个任务。
        const historyPairId = historyTask.pairId != null ? `${historyTask.pairId}` : ''
        if (historyPairId) {
          mergedFields.pairId = historyPairId
          mergedFields.pairRole = historyTask.pairRole != null ? `${historyTask.pairRole}` : ''
        }
        if (historyTask.fromBrowserExtension) {
          mergedFields.fromBrowserExtension = true
        }

        const liveBtName = task && task.bittorrent && task.bittorrent.info && task.bittorrent.info.name
          ? `${task.bittorrent.info.name}`
          : ''
        const histBtName = historyTask && historyTask.bittorrent && historyTask.bittorrent.info && historyTask.bittorrent.info.name
          ? `${historyTask.bittorrent.info.name}`
          : ''
        if (!isNonEmptyString(liveBtName) && isNonEmptyString(histBtName)) {
          mergedFields.bittorrent = cloneBittorrent(historyTask.bittorrent)
        }

        const liveStatus = `${task.status || ''}`
        const historyStatus = `${historyTask.status || ''}`
        const total = Number(task.totalLength || historyTask.totalLength || 0)
        const completed = Number(task.completedLength || historyTask.completedLength || 0)
        // Do not coerce active BT tasks to stopped history status when they are
        // seeding (or ready-to-seed right after app restart).
        const isBtTask = checkTaskIsBT(task) || checkTaskIsBT(historyTask)
        const isSeeding = checkTaskIsSeeder(task) || checkTaskIsSeeder(historyTask)
        const isBtCompletedActive = isBtTask &&
          activeStatuses.has(liveStatus) &&
          Number.isFinite(total) &&
          total > 0 &&
          Number.isFinite(completed) &&
          completed >= total
        const shouldCoerceToHistoryStatus =
          !(isSeeding || isBtCompletedActive || (isBtTask && activeStatuses.has(liveStatus))) &&
          activeStatuses.has(liveStatus) &&
          stoppedStatuses.has(historyStatus) &&
          Number.isFinite(total) && total > 0 &&
          Number.isFinite(completed) && completed >= total
        // 应用重启后引擎会从会话文件恢复已失败的任务并重新加入等待队列（重新下载）。
        // 若历史记录为 error 且任务并未实际下载完成，恢复为 error 显示，
        // 配合 fixResumedErroredTasks 在轮询中把引擎里的下载移除。
        const shouldCoerceErroredStatus =
          !(isSeeding || isBtCompletedActive || (isBtTask && activeStatuses.has(liveStatus))) &&
          activeStatuses.has(liveStatus) &&
          historyStatus === TASK_STATUS.ERROR &&
          !(Number.isFinite(total) && total > 0 &&
            Number.isFinite(completed) && completed >= total)
        const shouldUseMergedHistory = !!historyTask.dashMerged && historyStatus === TASK_STATUS.COMPLETE
        return {
          ...task,
          ...mergedFields,
          ...(shouldUseMergedHistory
            ? {
              ...historyTask,
              status: TASK_STATUS.COMPLETE,
              statusHint: '',
              engineStatus: '',
              downloadSpeed: '0',
              uploadSpeed: '0'
            }
            : {}),
          ...((shouldCoerceToHistoryStatus || shouldCoerceErroredStatus) ? { status: historyStatus } : {}),
          ...(savedAt ? { savedAt } : {}),
          ...(startedAt ? { startedAt } : {}),
          ...(createdAt ? { createdAt } : {}),
          ...(averageDownloadSpeed != null ? { averageDownloadSpeed } : {}),
          ...(averageSpeedSampleCount != null ? { averageSpeedSampleCount } : {})
        }
      }
      return task
    })
  }

  // 候选控制文件路径：单文件为 <file>.aria2；多文件 BT 位于 dir/<种子根目录>.aria2
  _buildControlFileCandidates (task) {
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
  // 这里读取 .aria2 控制文件（aria2 暂停时自己落盘的真实断点）回填显示，
  // 数值与用户点击「开始」后引擎上报的进度一致，不存在"记录值≠实际值"。
  async _enrichProgressFromControlFiles (tasks = []) {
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
        if (aria2ControlCache.has(gid)) {
          byGid.set(gid, aria2ControlCache.get(gid))
          return
        }
        const cands = this._buildControlFileCandidates(t)
        if (!cands.length) {
          return
        }
        pending.push({ gid, cands })
      })
      if (pending.length) {
        const results = await ipcRenderer.invoke('aria2-control:progress', { candidates: pending.map(p => p.cands) }).catch(() => null)
        if (Array.isArray(results)) {
          pending.forEach((p, i) => {
            const r = results[i]
            if (r && Number(r.completedLength) > 0) {
              if (aria2ControlCache.size > ARIA2_CONTROL_CACHE_LIMIT) {
                aria2ControlCache.clear()
              }
              aria2ControlCache.set(p.gid, r)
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

  fetchDownloadingTaskList (params = {}) {
    const { offset = 0, num = 20, keys } = params
    const activeArgs = compactUndefined([keys])
    const waitingArgs = compactUndefined([offset, num, keys])
    return new Promise((resolve, reject) => {
      this.client.multicall([
        ['aria2.tellActive', ...activeArgs],
        ['aria2.tellWaiting', ...waitingArgs]
      ]).then(async (data) => {
        console.log('[Lerxu] fetch downloading task list data:', data)
        let result = mergeTaskResult(data)
        result = this._mergeHistoryToTasks(result)
        result = await this._enrichProgressFromControlFiles(result)
        result = result.filter(task => {
          const status = `${task && task.status ? task.status : ''}`
          return status === TASK_STATUS.ACTIVE || status === TASK_STATUS.WAITING
        })
        resolve(result)
      }).catch((err) => {
        console.log('[Lerxu] fetch downloading task list fail:', err)
        reject(err)
      })
    })
  }

  fetchWaitingTaskList (params = {}) {
    const { offset = 0, num = 20, keys } = params
    const args = compactUndefined([offset, num, keys])
    return this.client.call('tellWaiting', ...args)
      .then(data => this._mergeHistoryToTasks(data))
      .then(data => this._enrichProgressFromControlFiles(data))
  }

  fetchStoppedTaskList (params = {}) {
    const { offset = 0, num = 10000, keys } = params
    const args = compactUndefined([offset, num, keys])
    return this.client.call('tellStopped', ...args)
  }

  fetchActiveTaskList (params = {}) {
    const { keys } = params
    const args = compactUndefined([keys])
    return this.client.call('tellActive', ...args)
  }

  fetchTaskList (params = {}) {
    const { type } = params
    switch (type) {
    case 'all': {
      const { offset = 0, keys } = params
      const activeArgs = compactUndefined([keys])
      const waitingArgs = compactUndefined([offset, 1000, keys])
      const stoppedArgs = compactUndefined([offset, 10000, keys])
      return this.client.multicall([
        ['aria2.tellActive', ...activeArgs],
        ['aria2.tellWaiting', ...waitingArgs],
        ['aria2.tellStopped', ...stoppedArgs]
      ]).then(async (data) => {
        let result = mergeTaskResult(data)

        const stoppedTasks = result.filter(task => {
          const { status } = task
          const isMetadataTask = task.name && task.name.startsWith('[METADATA]')
          if (isMetadataTask || looksLikeBilibiliDashPart(task)) {
            return false
          }
          return [TASK_STATUS.COMPLETE, TASK_STATUS.ERROR].includes(status)
        })
        taskHistory.saveStoppedTasks(stoppedTasks)

        result = this._mergeHistoryToTasks(result)
        // 移除已停止状态下的临时磁力任务，避免出现无效重复记录
        result = result.filter(task => !(isTransientMagnetTask(task) && isHistoryStoppedStatus(task && task.status)))

        // 获取历史记录并合并到结果中
        const historyTasks = taskHistory.getHistory()
        if (historyTasks.length > 0) {
          // 合并历史任务，避免重复，仅展示真正已停止的记录
          const currentGids = new Set(result.map(task => task.gid))
          const newHistoryTasks = historyTasks
            .filter(task => isHistoryStoppedStatus(task && task.status))
            .filter(task => !isTransientMagnetTask(task))
            .filter(task => !currentGids.has(task.gid))
          result = [...result, ...newHistoryTasks]
        }

        // 过滤已删除的任务（黑名单），防止删除后 aria2 重新上报导致任务复活
        const deletedGids = new Set(taskHistory.getDeletedGids().map(gid => `${gid}`))
        if (deletedGids.size > 0) {
          result = result.filter(task => task && task.gid && !deletedGids.has(`${task.gid}`))
        }

        // 只隐藏真正的 DASH 分片；未合并的「一对音视频」源要留着
        // （否则成员一下完就从列表消失 → 记录退化成单成员、合并期间整个不见）
        result = result.filter(task => !isHiddenDashPart(task))

        return result
      }).catch((err) => {
        console.log('[Lerxu] fetch all task list fail:', err)
        throw err
      })
    }
    case 'active':
      return this.fetchDownloadingTaskList(params)
    case 'waiting':
      return this.fetchWaitingTaskList(params)
    case 'seeding':
      // 做种任务可能出现在 active（上传中）或 waiting 列表里，统一从全量
      // 列表按状态筛，避免漏掉引擎不同版本的分桶差异。
      return this.fetchTaskList({ ...params, type: 'all' })
        .then(list => list.filter(task => `${(task && task.status) || ''}` === TASK_STATUS.SEEDING))
    case 'stopped':
      return this.fetchStoppedTaskList(params)
        .then(stoppedTasks => {
          // 获取历史记录中的任务
          const historyTasks = taskHistory.getHistory()
          const historyStoppedTasks = historyTasks
            .filter(task => isHistoryStoppedStatus(task && task.status))
            .filter(task => !isTransientMagnetTask(task))

          // 如果没有从Aria2获取到已停止的任务，直接返回历史记录
          if (stoppedTasks.length === 0) {
            return historyStoppedTasks
              .filter(task => !isHiddenDashPart(task))
          }

          // 保存从Aria2获取到的已停止任务到历史记录
          const savableStoppedTasks = stoppedTasks.filter(task => !looksLikeBilibiliDashPart(task))
          taskHistory.saveStoppedTasks(savableStoppedTasks)

          stoppedTasks = this._mergeHistoryToTasks(stoppedTasks)
          // 移除已停止状态下的临时磁力任务，避免出现无效重复记录
          stoppedTasks = stoppedTasks.filter(task => !(isTransientMagnetTask(task) && isHistoryStoppedStatus(task && task.status)))

          // 合并Aria2任务和历史记录任务，避免重复
          const currentGids = new Set(stoppedTasks.map(task => task.gid))
          const newHistoryTasks = historyStoppedTasks
            .filter(task => !currentGids.has(task.gid))
            .filter(task => isHistoryStoppedStatus(task && task.status))
          stoppedTasks = stoppedTasks.filter(task => isStoppedCategoryStatus(task && task.status))

          let merged = [...stoppedTasks, ...newHistoryTasks]
          // 过滤已删除的任务（黑名单），防止删除后 aria2 重新上报导致任务复活
          const deletedGids = new Set(taskHistory.getDeletedGids().map(gid => `${gid}`))
          if (deletedGids.size > 0) {
            merged = merged.filter(task => task && task.gid && !deletedGids.has(`${task.gid}`))
          }

          return merged.filter(task => !isHiddenDashPart(task))
        })
        .catch(err => {
          console.log('[Lerxu] fetch stopped task list fail, fallback to history:', err)
          const history = taskHistory.getHistory()
          return history
            .filter(task => isHistoryStoppedStatus(task && task.status))
            .filter(task => !isTransientMagnetTask(task))
            .filter(task => !isHiddenDashPart(task))
        })
    default:
      return this.fetchDownloadingTaskList(params)
    }
  }

  fetchTaskItem (params = {}) {
    const { gid, keys } = params
    const args = compactUndefined([gid, keys])
    return this.client.call('tellStatus', ...args)
      .catch((error) => {
        console.log('[Lerxu] fetchTaskItem fail:', error.message)
        // 返回一个空对象或者重新抛出错误，让上层调用者处理
        return Promise.reject(error)
      })
  }

  fetchTaskItemWithPeers (params = {}) {
    const { gid, keys } = params
    const statusArgs = compactUndefined([gid, keys])
    const peersArgs = compactUndefined([gid])
    return new Promise((resolve, reject) => {
      this.client.multicall([
        ['aria2.tellStatus', ...statusArgs],
        ['aria2.getPeers', ...peersArgs]
      ]).then((data) => {
        // multicall 返回 [tellStatus结果, getPeers结果]。
        // getPeers 形态分两种：
        // - 适配层 groupPeers 变换后：{connected, attempting, banned, disconnected} 分组对象
        // - 未变换的扁平 peer 数组（旧形态兜底）：TaskPeers 会视作 connected
        // 注意不能取 data[1][0]：那是把数组首元素当结果（旧 multicall
        // 包装语义残留），会导致 peers 永远是单个对象、表格整表空白。
        let result, peers

        if (Array.isArray(data) && data.length >= 2) {
          // 提取第一个结果（tellStatus）
          result = Array.isArray(data[0]) ? data[0][0] : data[0]
          const raw = Array.isArray(data[1]) ? data[1] : data[1]
          if (Array.isArray(raw) && raw.length === 1 && raw[0] &&
              typeof raw[0] === 'object' && 'connected' in raw[0]) {
            // 旧 system.multicall 包装残留：[[分组对象]] → 解包
            peers = raw[0]
          } else if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
            // 分组对象（当前适配层形态）
            peers = raw
          } else {
            // 扁平 peer 数组 / 空：原样传递（TaskPeers 兼容数组形态）
            peers = Array.isArray(raw) ? raw : { connected: [], attempting: [], banned: [], disconnected: [] }
          }
        }

        // 确保result存在再设置peers
        if (result) {
          result.peers = peers || { connected: [], attempting: [], banned: [], disconnected: [] }
          resolve(result)
        } else {
          reject(new Error('No task data returned'))
        }
      }).catch((err) => {
        console.log('[Lerxu] fetchTaskItemWithPeers fail:', err.message)
        reject(err)
      })
    })
  }

  fetchTaskItemPeers (params = {}) {
    const { gid, keys } = params
    const args = compactUndefined([gid, keys])
    return this.client.call('getPeers', ...args)
  }

  banPeer (params = {}) {
    const { gid, ip, duration } = params
    console.log('[Lerxu API] banPeer called with:', { gid, ip, duration, types: { gid: typeof gid, ip: typeof ip, duration: typeof duration } })

    // Ensure all parameters are the correct type
    const gidStr = String(gid)
    const ipStr = String(ip)
    const durationInt = Number(duration)

    console.log('[Lerxu API] banPeer converted:', { gidStr, ipStr, durationInt })

    return this.client.call('aria2.banPeer', gidStr, ipStr, durationInt)
  }

  unbanPeer (params = {}) {
    const { gid, ip } = params
    console.log('[Lerxu API] unbanPeer called with:', { gid, ip, types: { gid: typeof gid, ip: typeof ip } })

    // Ensure all parameters are the correct type
    const gidStr = String(gid)
    const ipStr = String(ip)

    console.log('[Lerxu API] unbanPeer converted:', { gidStr, ipStr })

    return this.client.call('aria2.unbanPeer', gidStr, ipStr)
  }

  // 获取任务的服务器/连接详细信息
  fetchTaskServers (params = {}) {
    const { gid } = params
    const args = compactUndefined([gid])
    return this.client.call('getServers', ...args)
      .catch((error) => {
        console.log('[Lerxu] fetchTaskServers fail:', error.message)
        return []
      })
  }

  // 获取BT任务的追踪器统计信息
  fetchTaskTrackers (params = {}) {
    const { gid } = params
    const args = compactUndefined([gid])
    return this.client.call('getTrackers', ...args)
      .catch((error) => {
        console.log('[Lerxu] fetchTaskTrackers fail:', error.message)
        return []
      })
  }

  pauseTask (params = {}) {
    const { gid } = params
    const args = compactUndefined([gid])
    return this.client.call('pause', ...args)
  }

  pauseAllTask (params = {}) {
    return this.client.call('pauseAll')
  }

  forcePauseTask (params = {}) {
    const { gid } = params
    const args = compactUndefined([gid])
    return this.client.call('forcePause', ...args)
  }

  forcePauseAllTask (params = {}) {
    return this.client.call('forcePauseAll')
  }

  resumeTask (params = {}) {
    const { gid } = params
    const args = compactUndefined([gid])
    return this.client.call('unpause', ...args)
  }

  resumeAllTask (params = {}) {
    return this.client.call('unpauseAll')
  }

  changeUri (params = {}) {
    const { gid, fileIndex = 1, delUris = [], addUris = [], position } = params
    const idx = Number(fileIndex) || 1
    const del = Array.isArray(delUris) ? delUris : []
    const add = Array.isArray(addUris) ? addUris : []
    const args = compactUndefined([gid, idx, del, add, position])
    return this.client.call('changeUri', ...args)
  }

  removeTask (params = {}) {
    const { gid } = params
    const args = compactUndefined([gid])

    return this.client.call('remove', ...args)
      .catch((error) => {
        if (error && error.code === 1) {
          return gid
        }
        throw error
      })
      .then((result) => this.client.call('removeDownloadResult', ...args)
        // removeDownloadResult 失败不阻断本地清理：
        // 任务可能已从 active 移除但结果残留，此时必须同步清理
        // 本地历史与黑名单，否则任务会持续显示在停止分类中
        .catch(() => {})
        .then(() => {
          taskHistory.removeTask(gid)
          return result
        }))
  }

  forceRemoveTask (params = {}) {
    const { gid } = params
    const args = compactUndefined([gid])

    return this.client.call('forceRemove', ...args)
      .catch((error) => {
        if (error && error.code === 1) {
          return gid
        }
        throw error
      })
      .then((result) => this.client.call('removeDownloadResult', ...args)
        .catch(() => {})
        .then(() => {
          taskHistory.removeTask(gid)
          return result
        }))
  }

  saveSession (params = {}) {
    return this.client.call('saveSession')
  }

  purgeTaskRecord (params = {}) {
    return this.client.call('purgeDownloadResult')
      .then(() => {
        // 清空任务历史记录
        taskHistory.clearHistory()
      })
  }

  removeTaskRecord (params = {}) {
    const { gid } = params
    const args = compactUndefined([gid])

    return this.client.call('removeDownloadResult', ...args)
      // removeDownloadResult 失败不阻断本地清理（任务可能已不在 aria2 中）
      .catch(() => {})
      .then(() => {
        taskHistory.removeTask(gid)
      })
  }

  removeDownloadResult (params = {}) {
    const { gid } = params
    const args = compactUndefined([gid])
    return this.client.call('removeDownloadResult', ...args)
  }

  multicall (method, params = {}) {
    let { gids, options = {} } = params
    if (!Array.isArray(gids) || gids.length === 0) {
      return Promise.resolve([])
    }
    const normalizedOptions = normalizeBtEncryptionForEngine(options)
    options = formatOptionsForEngine(normalizedOptions)

    const data = gids.map((gid, index) => {
      const _options = clone(options)
      const args = compactUndefined([gid, _options])
      return [method, ...args]
    })
    return this.client.multicall(data)
  }

  batchChangeOption (params = {}) {
    return this.multicall('aria2.changeOption', params)
  }

  batchRemoveTask (params = {}) {
    const { gids } = params
    const list = Array.isArray(gids) ? gids.filter(Boolean) : []

    return this.multicall('aria2.remove', params)
      .catch((error) => {
        if (error && error.code === 1) {
          return []
        }
        throw error
      })
      .then(() => Promise.all(list.map(gid => {
        const args = compactUndefined([gid])
        return this.client.call('removeDownloadResult', ...args)
          .catch(() => {})
      })))
      .then((result) => {
        list.forEach(gid => taskHistory.removeTask(gid))
        return result
      })
  }

  batchResumeTask (params = {}) {
    return this.multicall('aria2.unpause', params)
  }

  batchPauseTask (params = {}) {
    return this.multicall('aria2.pause', params)
  }

  batchForcePauseTask (params = {}) {
    return this.multicall('aria2.forcePause', params)
  }

  // 优先级管理相关方法
  getPriorityStatus () {
    return ipcRenderer.invoke('priority:status').catch(err => {
      console.warn('[Lerxu] getPriorityStatus failed:', err.message)
      return { success: false, error: err.message }
    })
  }

  // 触发优先级重新平衡（当用户修改任务优先级后调用）
  rebalancePriority () {
    return ipcRenderer.invoke('priority:rebalance').catch(err => {
      console.warn('[Lerxu] rebalancePriority failed:', err.message)
      return { success: false, error: err.message }
    })
  }
}
