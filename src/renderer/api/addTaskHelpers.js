import { compactUndefined, formatOptionsForEngine } from '@shared/utils'
import { ensureUniqueOut } from './taskHelpers'

/** 汇总引擎与历史里已有的任务名，供新增任务时自动避让重名。 */
export async function collectExistingTaskNames (client, historyTasks = []) {
  const allTasks = []
  try {
    const [active, waiting, stopped] = await Promise.all([
      client.call('tellActive'),
      client.call('tellWaiting', 0, 1000),
      client.call('tellStopped', 0, 10000)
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
  return existingNames
}

/** 生成批量 addUri 的 multicall 参数；out 重名时自动追加序号。 */
export function buildAddUriCalls (uris, { outs, options, optionsList, dirs }, existingNames) {
  return uris.map((uri, index) => {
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
}
