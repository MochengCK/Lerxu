import { reactive } from 'vue'

/**
 * 表格文本溢出检测：key 统一为 `${rowId}:${field}`。
 * 组件只负责传入根节点，具体选择器由调用方决定。
 */
export function createTextOverflowState (selector) {
  const overflowState = reactive({})

  function getOverflow (row, field) {
    if (!row || !row.id) return false
    return !!overflowState[`${row.id}:${field}`]
  }

  function setOverflow (rowId, field, overflow) {
    const prop = `${rowId}:${field}`
    if (overflowState[prop] !== overflow) {
      overflowState[prop] = overflow
    }
  }

  function handleTextOverflow (event, row, key) {
    try {
      const el = event && event.currentTarget
      if (!el || !row || !row.id) return
      setOverflow(row.id, key, el.scrollWidth > el.clientWidth + 1)
    } catch (e) {}
  }

  function checkAllOverflow (root) {
    try {
      if (!root) return
      const spans = root.querySelectorAll(selector)
      spans.forEach(span => {
        const field = span.dataset.field
        const rowId = span.dataset.rowId
        if (!field || !rowId) return
        // 隐藏（v-show / 抽屉未展开）或尚未完成布局时量不到真实宽度，
        // 统一按未溢出处理，避免残留旧的 is-truncated 渐隐状态
        if (!span.getClientRects().length || span.clientWidth <= 0) {
          setOverflow(rowId, field, false)
          return
        }
        setOverflow(rowId, field, span.scrollWidth > span.clientWidth + 1)
      })
    } catch (e) {}
  }

  return { overflowState, getOverflow, handleTextOverflow, checkAllOverflow }
}
