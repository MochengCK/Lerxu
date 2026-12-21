import { ipcRenderer } from 'electron'
import { isEmpty, clone } from '@shared/utils/object'
import is from '@shared/platform'

import IpcEngineClient from './IpcEngineClient'
import { buildAddUriCalls, collectExistingTaskNames } from './addTaskHelpers'
import { enrichProgressFromControlFiles } from './controlFileProgress'
import {
  ensureUniqueOut,
  isHiddenDashPart,
  isHistoryStoppedStatus,
  isStoppedCategoryStatus,
  isTransientMagnetTask,
  looksLikeBilibiliDashPart,
  normalizeBtEncryptionForEngine
} from './taskHelpers'
import { mergeHistoryToTasks } from './historyMerge'
import {
  separateConfig,
  compactUndefined,
  formatOptionsForEngine,
  mergeTaskResult,
  changeKeysToCamelCase,
  changeKeysToKebabCase
} from '@shared/utils'
import { deduplicateTrackerString } from '@shared/utils/tracker'
import { ENGINE_RPC_HOST, TASK_STATUS } from '@shared/constants'
import taskHistory from './TaskHistory'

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
    const { uris, outs, options, optionsList, dirs, priorities } = params
    const existingNames = await collectExistingTaskNames(this.client, taskHistory.getHistory())
    const tasks = buildAddUriCalls(uris, { outs, options, optionsList, dirs, priorities }, existingNames)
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

    const existingNames = await collectExistingTaskNames(this.client, taskHistory.getHistory())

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
    return mergeHistoryToTasks(tasks, taskHistory.getHistory())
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
        result = await enrichProgressFromControlFiles(result)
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
      .then(data => enrichProgressFromControlFiles(data))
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

  /**
   * 停止做种（BT 做种中 → 任务转 complete）。
   * 原生协议专有方法 task.stopSeed：与 pause 不同，结束后任务不会再恢复做种。
   */
  stopSeed (params = {}) {
    const { gid } = params
    const args = compactUndefined([gid])
    return this.client.call('stopSeed', ...args)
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
