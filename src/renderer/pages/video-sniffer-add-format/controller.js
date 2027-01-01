import { reactive } from 'vue'
import { createWindowEnv } from '../shared/windowEnv.js'

const { ipcRenderer } = globalThis.require('electron')
const windowEnv = createWindowEnv()

export const env = windowEnv.env
export const t = windowEnv.t
export const ui = reactive({
  format: ''
})

function closeWindow () {
  try {
    ipcRenderer.invoke('native:window-action', 'close').catch(() => {
      try { window.close() } catch (_) {}
    })
  } catch (_) {
    try { window.close() } catch (_) {}
  }
}

export function confirmFormat () {
  const format = ui.format.trim().toLowerCase()
  if (format) {
    try {
      // 结果回传给父窗口（主进程按 event.sender 的 parent 转发）
      ipcRenderer.send('native:to-parent', 'video-sniffer-format-added', format)
    } catch (_) {}
  }
  closeWindow()
}

export function cancel () {
  closeWindow()
}

export { closeWindow }

export function start () {
  windowEnv.start()
}

export function stop () {
  windowEnv.stop()
}
