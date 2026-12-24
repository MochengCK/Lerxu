// Extracted from Main.vue to avoid Vue SFC compiler issues with HTML in template literals
import { getFileNameFromFile } from '@shared/utils'

export function buildCompletedTaskWindowHtml (task, useCustomFrame, isMac, t, getThemeColors, formatBytes, escapeHtml, displayName = '') {
 {
        // Get task name from files or bittorrent info
        let taskName = 'Unknown'
        // 调用方按 pairId 解析出来的最终产物名（合并完成 / 折叠记录的产物名），优先级最高
        const resolvedName = `${displayName || ''}`.trim()
        // 「一对音视频」折叠记录显示的是合并产物名（扩展名取用户选择的合并格式），
        // 不能退回成员零件名 `xxx_video.mp4`，否则选了 MKV 也会显示成 MP4。
        // 合并已确定不会发生（mergeSkipped）时磁盘上仍是成员文件，按真实名字显示。
        const pairName = task && task.pairDisplayName && task.mergeSkipped !== true && Number(task.pairCount) >= 2
          ? `${task.pairDisplayName}`.trim()
          : ''
        const files = Array.isArray(task.files) ? task.files : []
        const { bittorrent } = task
        if (resolvedName) {
          taskName = resolvedName
        } else if (pairName) {
          taskName = pairName
        } else if (bittorrent && bittorrent.info && bittorrent.info.name) {
          taskName = bittorrent.info.name
        } else if (files.length === 1) {
          // 复用任务列表同一套文件名提取：同时识别 Windows 的 \ 与 Unix 的 / 分隔符，
          // 并去掉 URL 查询串/片段。原先这里只按 / 截取，Windows 的完整路径会被原样显示。
          const fileName = getFileNameFromFile(files[0])
          if (fileName) taskName = fileName
        } else if (files.length > 1) {
          taskName = `${files.length} files`
        }

        const totalLength = task.totalLength || task.completedLength || 0
        const formattedSize = formatBytes(totalLength)

        // Get full file path for opening folder
        let filePath = ''
        if (files.length > 0) {
          const file = files[0]
          filePath = file.path || ''
          if (!filePath && file.uris && file.uris.length > 0) {
            const uri = decodeURI(file.uris[0].uri)
            // Convert file:// URL to path
            if (uri.startsWith('file://')) {
              filePath = uri.substring(7)
            } else {
              filePath = uri
            }
          }
        }
        // If still no path, use task.dir + taskName
        if (!filePath && task.dir && taskName) {
          filePath = task.dir + '/' + taskName
        }

        const gid = task.gid || ''
        const tc2 = getThemeColors()
        const bgColor = tc2.bodyBg
        const textColor = tc2.textColor
        const secondaryTextColor = tc2.secondaryTextColor
        const successColor = tc2.successColor
        const buttonBg = tc2.buttonBg
        const buttonHoverBg = tc2.buttonHoverBg

        const showTitleBar = useCustomFrame || isMac
        const titleLabel = t('task.task-completed-title') || '下载完成'
        const minIcon = '<svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" aria-hidden="true"><path d="M1 6h10"/></svg>'
        const closeIcon = '<svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" aria-hidden="true"><path d="M1.5 1.5l9 9M10.5 1.5l-9 9"/></svg>'

        const titleBarHtml = showTitleBar
          ? '<' + 'div class="title-bar">' +
            '<' + 'span class="title-text">' + titleLabel + '<' + '/span>' +
            '<' + 'div class="title-actions">' +
            '<button class="title-btn" id="minimizeBtn" type="button" aria-label="Minimize">' + minIcon + '</button>' +
            '<button class="title-btn title-btn--close" id="titleCloseBtn" type="button" aria-label="Close">' + closeIcon + '</button>' +
            '<' + '/div>' +
            '<' + '/div>'
          : ''

        const titleBarCss = showTitleBar
          ? `
          .title-bar {
            position: fixed;
            top: 0;
            left: 0;
            right: 0;
            height: ${isMac ? '32px' : '40px'};
            display: flex;
            align-items: center;
            gap: 8px;
            padding: 0 8px 0 12px;
            background-color: ${bgColor};
            -webkit-app-region: drag;
            z-index: 1000;
            user-select: none;
          }
          .title-text {
            flex: 1;
            min-width: 0;
            font-size: 13px;
            font-weight: 600;
            letter-spacing: .01em;
            line-height: 1.25;
            color: ${textColor};
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
            -webkit-app-region: drag;
          }
          .title-actions {
            display: flex;
            align-items: center;
            gap: 6px;
            flex: 0 0 auto;
            -webkit-app-region: no-drag;
          }
          .title-btn {
            width: 28px;
            height: 28px;
            border-radius: 8px;
            border: none;
            background: transparent;
            color: ${textColor};
            opacity: .72;
            cursor: pointer;
            display: flex;
            align-items: center;
            justify-content: center;
            padding: 0;
            transition: background-color .16s ease, color .16s ease, opacity .16s ease;
          }
          .title-btn svg {
            display: block;
            width: 12px;
            height: 12px;
          }
          .title-btn:hover {
            background-color: ${tc2.titleBtnHoverBg};
            color: ${textColor};
            opacity: 1;
          }
          .title-btn.title-btn--close:hover {
            background-color: #fd0007;
            color: #fff;
          }
          ${
            isMac
              ? `
          .title-bar {
            justify-content: flex-end;
            gap: 0;
            padding: 4px 16px 0 78px;
          }
          .title-actions {
            display: none;
          }
          .title-text {
            flex: 0 1 auto;
            font-weight: 500;
            letter-spacing: 0;
          }
          `
              : ''
          }
        `
          : ''

        const containerPadding = showTitleBar
          ? (isMac ? '40px 16px 16px 16px' : '48px 16px 16px 16px')
          : '16px'
        const scriptEnd = '</' + 'script>'

        return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <style>
    * {
      margin: 0;
      padding: 0;
      box-sizing: border-box;
    }
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', 'Helvetica Neue', Helvetica, Arial, sans-serif;
      font-size: 14px;
      background: ${bgColor};
      color: ${textColor};
      overflow: hidden;
    }
    ${titleBarCss}
    .container {
      padding: ${containerPadding};
      padding-bottom: 0;
      display: flex;
      flex-direction: column;
      /* 固定为窗口高度：内容再多也不把底部按钮顶出窗口 */
      height: 100vh;
      min-height: 0;
      overflow: hidden;
    }
    .content-wrapper {
      flex: 1 1 auto;
      min-height: 0;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      width: 100%;
      overflow: hidden;
    }
    .icon-wrapper {
      width: 48px;
      height: 48px;
      flex: 0 0 auto;
      border-radius: 50%;
      background: ${successColor}20;
      display: flex;
      align-items: center;
      justify-content: center;
      margin-bottom: 10px;
    }
    .icon {
      width: 28px;
      height: 28px;
      color: ${successColor};
    }
    .task-name {
      font-size: 15px;
      font-weight: 500;
      line-height: 1.35;
      color: ${textColor};
      text-align: center;
      margin-bottom: 4px;
      max-width: 100%;
      padding: 0 8px;
      /* 过长文件名最多两行、超出省略（完整名在 title 悬停提示里），
         不能无限换行把下方按钮挤出窗口 */
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow: hidden;
      word-break: break-all;
    }
    .task-info {
      flex: 0 0 auto;
      font-size: 13px;
      color: ${secondaryTextColor};
      text-align: center;
      margin-bottom: 10px;
    }
    .buttons {
      flex: 0 0 auto;
      margin-top: auto;
      padding-bottom: 16px;
      display: flex;
      gap: 8px;
      width: 100%;
    }
    .btn {
      flex: 1;
      min-width: 0;
      padding: 8px 16px;
      border: none;
      border-radius: 4px;
      background: ${buttonBg};
      color: #ffffff;
      font-size: 13px;
      cursor: pointer;
      transition: all 0.3s;
      text-align: center;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .btn:hover {
      background: ${buttonHoverBg};
    }
  </style>
</head>
<body>
  ${titleBarHtml}
  <div class="container">
    <div class="content-wrapper">
      <div class="task-name" title="${escapeHtml(taskName)}">${escapeHtml(taskName)}</div>
      <div class="task-info">${formattedSize}</div>
    </div>
    <div class="buttons">
      <button class="btn" id="openFileBtn">${t('task.open-file') || '打开文件'}</button>
      <button class="btn" id="openFolderBtn">${t('task.open-folder') || '打开文件夹'}</button>
      <button class="btn" id="closeBtn">${t('task.close') || '关闭'}</button>
    </div>
  </div>
  <script>
    const { ipcRenderer } = require('electron')
    const gid = '${gid}'
    const filePath = ${JSON.stringify(filePath)}

    document.getElementById('closeBtn').addEventListener('click', () => {
      ipcRenderer.send('close-completed-task-window', gid)
    })

    const titleCloseBtn = document.getElementById('titleCloseBtn')
    if (titleCloseBtn) {
      titleCloseBtn.addEventListener('click', () => {
        ipcRenderer.send('close-completed-task-window', gid)
      })
    }

    const minimizeBtn = document.getElementById('minimizeBtn')
    if (minimizeBtn) {
      minimizeBtn.addEventListener('click', () => {
        ipcRenderer.send('minimize-completed-task-window', gid)
      })
    }

    document.getElementById('openFolderBtn').addEventListener('click', () => {
      ipcRenderer.send('open-completed-task-folder', { gid, filePath })
    })

    document.getElementById('openFileBtn').addEventListener('click', () => {
      ipcRenderer.send('open-completed-task-file', { gid, filePath })
    })

    // Listen for theme changes from main window
    ipcRenderer.on('theme-changed', (event, theme) => {
      const isDark = theme === 'dark'
      document.body.classList.toggle('dark', isDark)
      document.body.classList.toggle('light', !isDark)
    })
    ${scriptEnd}
</body>
</html>
`
      }
}
