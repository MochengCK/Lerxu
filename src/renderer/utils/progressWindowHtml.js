// Extracted from Main.vue to avoid Vue SFC compiler issues with HTML in template literals
// 进度条动画参数与任务卡片共用（唯一实现），注入到窗口脚本里
import { buildProgressWindowStyles } from './progressWindowStyles'
import { buildProgressWindowScript } from './progressWindowScript'

export function buildProgressWindowHtml (useCustomFrame, isMac, getThemeColors) {
 {
        const tc = getThemeColors()
        const styles = buildProgressWindowStyles(tc, { isMac, useCustomFrame })
        const minIcon = '<svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" aria-hidden="true"><path d="M1 6h10"/></svg>'
        const closeIcon = '<svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" aria-hidden="true"><path d="M1.5 1.5l9 9M10.5 1.5l-9 9"/></svg>'
        const html = [
          '<!DOCTYPE html>',
          '<html>',
          '<head>',
          '<meta charset="utf-8" />',
          '<title>Task Progress</title>',
          `<style>${styles}</style>`,
          '<style id="dynamic-theme-style"></style>',
          '</head>',
          '<body>',
          '<div class="title-bar">',
          '<div class="title-text" id="window-title"></div>',
          '<div class="title-actions">',
          `<button class="title-btn" id="min-btn" type="button" aria-label="Minimize">${minIcon}</button>`,
          `<button class="title-btn title-btn--close" id="close-btn" type="button" aria-label="Close">${closeIcon}</button>`,
          '</div>',
          '</div>',
          '<div class="content">',
          '<div class="tab-content active" id="contentInfo">',
          '<div class="meta">',
          '<div class="meta-line" id="size"></div>',
          '<div class="meta-line" id="speed"></div>',
          '<div class="meta-line" id="avgSpeed"></div>',
          '<div class="meta-line" id="connections"></div>',
          '<div class="meta-line" id="remaining"></div>',
          // 断点续传结论（支持 / 不支持）。
          // ⚠️ id 不能叫 "resume"：下方控制条里的「开始」按钮已经用了这个 id，
          // getElementById 只会返回文档里第一个，按钮永远拿不到点击事件
          // —— 表现就是"暂停有反应、开始点了没反应"（2026-12-13 定位）。
          '<div class="meta-line" id="resumeSupport"></div>',
          '</div>',
          '</div>',
          '<div class="connections-panel" id="connectionsPanel" style="display:none;">',
          '<div class="conn-summary" id="connSummary">',
          '<div class="conn-summary-item"><div class="conn-summary-label" id="connTotalLabel"></div><div class="conn-summary-value" id="connTotalValue">0</div></div>',
          '<div class="conn-summary-item"><div class="conn-summary-label" id="connActiveLabel"></div><div class="conn-summary-value" id="connActiveValue">0</div></div>',
          '<div class="conn-summary-item"><div class="conn-summary-label" id="connSpeedLabel"></div><div class="conn-summary-value" id="connSpeedValue">0 B/s</div></div>',
          '</div>',
          '<div class="conn-table-wrap" id="connTableWrap">',
          '<table class="conn-table" id="connTable">',
          '<thead><tr><th id="connThHost"></th><th id="connThDownloaded"></th><th id="connThSpeed"></th><th id="connThStatus"></th></tr></thead>',
          '<tbody id="connTableBody"></tbody>',
          '</table>',
          '</div>',
          '<div class="conn-empty" id="connEmpty" style="display:none;"></div>',
          '</div>',
          '<div class="tab-content" id="contentPieces">',
          '<div class="pieces-scroll-wrap">',
          '<div class="pieces-scroll-box" id="piecesScrollBox">',
          '<div class="pieces-bar" id="piecesBar"></div>',
          '</div>',
          '<div class="pieces-empty" id="piecesEmpty" style="display:none;"></div>',
          '<div class="pieces-fade pieces-fade--top" id="piecesFadeTop" style="display:none;"></div>',
          '<div class="pieces-fade pieces-fade--bottom" id="piecesFadeBottom" style="display:none;"></div>',
          '</div>',
          '</div>',
          '<div class="tab-content" id="contentSettings">',
          '<div class="settings-panel" id="settingsPanel">',
          // 单任务限速开关：勾选 = 启用（限速值立即生效），取消 = 关闭（恢复不限速）。
          // 默认未勾选；任务本身已有非 0 限速时由 loadTaskSettings 勾上。
          '<label class="settings-check" id="rowLimitToggle">',
          '<input type="checkbox" id="checkLimitToggle" />',
          '<span id="labelLimitToggle"></span>',
          '</label>',
          '<div class="settings-row" id="rowDownloadLimit">',
          '<span class="settings-label" id="labelDownloadLimit"></span>',
          '<div class="settings-number">',
          '<input class="settings-number-input" id="inputDownloadLimit" type="number" min="1" step="1" />',
          '<div class="settings-number-ctrls">',
          '<button type="button" class="num-btn" data-target="inputDownloadLimit" data-delta="1" tabindex="-1"><span class="tri-up"></span></button>',
          '<button type="button" class="num-btn" data-target="inputDownloadLimit" data-delta="-1" tabindex="-1"><span class="tri-down"></span></button>',
          '</div>',
          '</div>',
          '<select class="settings-select" id="unitDownloadLimit"><option value="K">KB/s</option><option value="M">MB/s</option></select>',
          '</div>',
          '<div class="settings-row" id="rowUploadLimit" style="display:none;">',
          '<span class="settings-label" id="labelUploadLimit"></span>',
          '<div class="settings-number">',
          '<input class="settings-number-input" id="inputUploadLimit" type="number" min="1" step="1" />',
          '<div class="settings-number-ctrls">',
          '<button type="button" class="num-btn" data-target="inputUploadLimit" data-delta="1" tabindex="-1"><span class="tri-up"></span></button>',
          '<button type="button" class="num-btn" data-target="inputUploadLimit" data-delta="-1" tabindex="-1"><span class="tri-down"></span></button>',
          '</div>',
          '</div>',
          '<select class="settings-select" id="unitUploadLimit"><option value="K">KB/s</option><option value="M">MB/s</option></select>',
          '</div>',
          '<label class="settings-check" id="rowCompletePopup">',
          '<input type="checkbox" id="checkCompletePopup" />',
          '<span id="labelCompletePopup"></span>',
          '</label>',
          // 只在输入非法时显示提示；平时的"0 表示不限速"不再占位
          '<div class="settings-row" id="settingsTipRow" style="display:none;">',
          '<span class="settings-tip" id="unlimitedTip"></span>',
          '</div>',
          '</div>',
          '</div>',
          '</div>',
          // 进度条两层，与主窗口任务卡片 (TaskProgress.vue) 同一套语言：
          //   #bar      底条（下载进度 → 满格黄底"可以合并了" → 满格绿底"已完成"）
          //   #barCover 绿色覆盖层（合并进度，从 0 平滑盖到 100%）
          // 两层都是**常驻**元素，颜色/宽度只走 CSS 过渡，因此
          // "下载条 → 黄底 → 合并绿盖 → 绿底"全程平滑，不会瞬间跳。
          '<div class="bar-fixed"><div class="bar-inner" id="bar"></div><div class="bar-inner bar-inner--cover" id="barCover"></div></div>',
          '<div class="controls">',
          '<div class="controls-left">',
          '<button id="connToggle" class="controls-btn" title="连接详情"><span class="controls-btn-icon icon-connections"></span></button>',
          '<button id="pinBtn" class="controls-btn" title="固定窗口"><svg class="icon-pin-svg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 14 14" width="14" height="14" fill="none"><path d="M 8.5 0.5 L 13.5 5.5 L 10.5 8.5 L 10 10.5 L 7.5 8 L 3.5 12 L 2.5 11 L 6.5 7 L 4 4.5 L 6 4 Z" fill="currentColor"/><circle cx="11" cy="3" r="1" fill="currentColor" opacity="0.35"/></svg></button>',
          '</div>',
          // 分段切换（信息/分片/设置）是**页签**：与左侧那组放在一起（相邻 8px，
          // 和右侧那组内部的间距一致）。放在最右侧的播放控制旁会让"页签 ↔ 左侧控件"
          // 之间出现一段可变的空白（窗口越窄越明显），看起来像间距不一致。
          '<div id="piecesToggle" class="pieces-toggle-group" style="display:none;">',
          '<div class="pieces-toggle-indicator" id="piecesToggleIndicator"></div>',
          '<button id="piecesTabInfo" class="pieces-toggle-tab active"></button>',
          '<button id="piecesTabPieces" class="pieces-toggle-tab"></button>',
          '<button id="piecesTabSettings" class="pieces-toggle-tab"></button>',
          '</div>',
          '<div class="controls-inner">',
          '<div class="pause-resume-group">',
          '<div class="pause-resume-indicator" id="pauseResumeIndicator"></div>',
          '<button id="pause" class="controls-btn" title="暂停"><span class="controls-btn-icon icon-pause"></span></button>',
          '<button id="resume" class="controls-btn" title="继续"><span class="controls-btn-icon icon-resume"></span></button>',
          '</div>',
          '<button id="cancel" class="controls-btn"><span class="controls-btn-icon icon-cancel"></span></button>',
          '</div>',
          '</div>',
          '<div id="hostTooltip" class="host-tooltip"></div>',
          '<script>',
          buildProgressWindowScript(tc),
          '</scr' + 'ipt>',
          '</body>',
          '</html>'
        ].join('')
        return html
      }
}
