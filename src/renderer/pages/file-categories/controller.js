import { reactive } from 'vue'
import { createWindowEnv } from '../shared/windowEnv.js'

const { ipcRenderer } = globalThis.require('electron')
const windowEnv = createWindowEnv()

export const env = windowEnv.env
export const t = windowEnv.t

// 默认分类配置
const defaultCategories = {
  images: { name: 'image-files', extensions: ['jpg', 'jpeg', 'png', 'gif', 'bmp', 'webp', 'svg'] },
  documents: { name: 'document-files', extensions: ['pdf', 'doc', 'docx', 'txt', 'rtf', 'xls', 'xlsx', 'ppt', 'pptx'] },
  audio: { name: 'audio-files', extensions: ['mp3', 'wav', 'flac', 'aac', 'ogg', 'wma'] },
  video: { name: 'video-files', extensions: ['mp4', 'avi', 'mkv', 'mov', 'wmv', 'flv', 'webm'] },
  archives: { name: 'archive-files', extensions: ['zip', 'rar', '7z', 'tar', 'gz'] },
  programs: { name: 'program-files', extensions: ['exe', 'msi', 'dmg', 'pkg', 'deb', 'rpm'] },
  others: { name: 'other-files', extensions: [] }
}

export const ui = reactive({
  categories: {},
  confirm: { open: false, title: '', message: '' }
})

let originalSnapshot = '{}'
let confirmCallback = null

function normalizeExtensions (extString) {
  if (!extString) return []
  const parts = `${extString}`.split(/[,\s]+/)
  const extList = []
  parts.forEach((part) => {
    if (!part) return
    const cleaned = part.replace(/\./g, '').trim().toLowerCase()
    if (!cleaned) return
    if (!extList.includes(cleaned)) {
      extList.push(cleaned)
    }
  })
  return extList
}

function extensionsToString (extensions) {
  if (Array.isArray(extensions)) {
    return extensions.join(',')
  }
  return ''
}

function normalizeSource (source) {
  const next = {}
  Object.keys(source || {}).forEach((key) => {
    const category = source[key] || {}
    const extensions = Array.isArray(category.extensions)
      ? normalizeExtensions(category.extensions.join(','))
      : normalizeExtensions(category.extensions)
    next[key] = {
      nameText: `${category.name || ''}`,
      extensions,
      extensionsText: extensionsToString(extensions)
    }
  })
  return next
}

/** 当前表单对应的保存结构（只包含 name + extensions 数组）。 */
function snapshotCategories () {
  const out = {}
  Object.keys(ui.categories).forEach((key) => {
    const category = ui.categories[key]
    out[key] = {
      name: `${category.nameText || ''}`.trim(),
      extensions: Array.isArray(category.extensions) ? [...category.extensions] : []
    }
  })
  return out
}

function applySource (source, markOriginal) {
  ui.categories = normalizeSource(source)
  if (markOriginal) {
    originalSnapshot = JSON.stringify(snapshotCategories())
  }
}

function loadSettings () {
  try {
    ipcRenderer.invoke('get-file-categories-config').then((mainConfig) => {
      applySource(mainConfig || defaultCategories, true)
    }).catch(() => {
      applySource(defaultCategories, true)
    })
  } catch (_) {
    applySource(defaultCategories, true)
  }
}

function saveSettings () {
  try {
    ipcRenderer.send('file-categories-settings-updated', snapshotCategories())
    return true
  } catch (_) {
    return false
  }
}

function hasChanges () {
  return JSON.stringify(snapshotCategories()) !== originalSnapshot
}

export function onNameInput (key, value) {
  const category = ui.categories[key]
  if (!category) return
  category.nameText = value
}

export function onExtensionsInput (key, value) {
  const category = ui.categories[key]
  if (!category) return
  category.extensionsText = value
  category.extensions = normalizeExtensions(value)
}

export function deleteCategory (key) {
  if (!key || key === 'others') return
  showConfirm(
    t('file-categories-remove-title', '删除分类'),
    t('file-categories-remove-confirm', '确定要删除此分类吗？'),
    () => {
      delete ui.categories[key]
    }
  )
}

export function showConfirm (title, message, onConfirm) {
  ui.confirm.title = title
  ui.confirm.message = message
  ui.confirm.open = true
  confirmCallback = onConfirm
}

export function hideConfirm () {
  ui.confirm.open = false
  confirmCallback = null
}

export function confirmOk () {
  if (confirmCallback) {
    const callback = confirmCallback
    confirmCallback = null
    callback()
  }
  ui.confirm.open = false
}

export function addNewCategory () {
  const newKey = 'new_category_' + Date.now()
  ui.categories[newKey] = {
    nameText: t('file-categories-new-folder-name', '新分类'),
    extensions: [],
    extensionsText: ''
  }
}

export function resetToDefault () {
  showConfirm(
    t('file-categories-reset-title', '恢复默认'),
    t('file-categories-reset-confirm', '确定要恢复默认分类设置吗？当前设置将丢失。'),
    () => {
      applySource(defaultCategories, false)
    }
  )
}

function validateCategories () {
  for (const key of Object.keys(ui.categories)) {
    const category = ui.categories[key]
    if (!category.nameText || category.nameText.trim() === '') {
      alert(t('file-categories-name-required', '分类名称不能为空'))
      return false
    }
  }
  return true
}

function closeCurrentWindow () {
  try {
    ipcRenderer.invoke('native:window-action', 'close').catch(() => {
      try { window.close() } catch (_) {}
    })
  } catch (_) {
    try { window.close() } catch (_) {}
  }
}

export function minimizeWindow () {
  try {
    ipcRenderer.invoke('native:window-action', 'minimize').catch(() => {})
  } catch (_) {}
}

export function onSave () {
  if (!validateCategories()) return
  if (saveSettings()) {
    originalSnapshot = JSON.stringify(snapshotCategories())
    alert(t('file-categories-save-success', '保存成功'))
    closeCurrentWindow()
  } else {
    alert(t('file-categories-save-failed', '保存失败'))
  }
}

export function onCloseClick () {
  if (hasChanges()) {
    showConfirm(
      t('file-categories-close-title', '关闭确认'),
      t('file-categories-close-confirm', '有未保存的更改，确定要关闭吗？'),
      () => {
        closeCurrentWindow()
      }
    )
  } else {
    closeCurrentWindow()
  }
}

export function start () {
  windowEnv.start()
  loadSettings()
}

export function stop () {
  windowEnv.stop()
}
