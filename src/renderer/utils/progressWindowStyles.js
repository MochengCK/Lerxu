// 进度窗口主题样式：把主题色注入到静态 CSS 模板，供进度窗口与「下载完成」窗口共用。
// 从 progressWindowHtml 抽出，纯字符串拼接，不依赖 DOM。
import { PROGRESS_BAR_CSS_TRANSITION } from '@shared/utils/progress-easing'

export function buildProgressWindowStyles (tc, { isMac, useCustomFrame }) {
    const bodyBg = tc.bodyBg
    const textColor = tc.textColor
    const statusColor = tc.statusColor
    const metaColor = tc.metaColor
    const barBg = tc.barBg
    const controlsBg = tc.controlsBg
    const controlsBorder = tc.controlsBorder
    const controlsDivider = tc.controlsDivider
    const controlsItemColor = tc.controlsItemColor
    const controlsItemHoverBg = tc.controlsItemHoverBg
    const titleBtnHoverBg = tc.titleBtnHoverBg
    const indicatorBg = tc.indicatorBg
    const primaryColor = tc.primaryColor
    // 下方控制区所有控件的圆角（按钮/分段组/滑块指示块/输入框/保存键）。
    // 整排是同一套"圆角方块"（不是圆形）。要统一调大/调小只改这一处。
    const controlRadius = '10px'
    // macOS 标题栏右侧留白。**与「下载完成」弹窗各自独立**：那个窗口的标题
    // 右间距是它自己的事，改它不该带到这个窗口来（用户点名过）。这里保持原值。
    const titleRightInset = '8px'
    const showTitleBar = useCustomFrame || isMac
    const useTaskWindowBar = showTitleBar && !isMac
    const titleBarHeight = useTaskWindowBar ? 40 : 26
    // 桌面自定义标题栏（Windows/Linux）：标题在左、窗口控制按钮在右，
    // 与主窗口同一套按钮尺寸（28×28、8px 圆角、6px 间距）；
    // 顶栏不另加底纹或分隔线，和窗口内容共用同一背景色。
    const titleBarStyle = useTaskWindowBar
      ? [
        '.title-bar{box-sizing:border-box;height:40px;display:flex;align-items:center;gap:8px;padding:0 8px 0 12px;background-color:VAR_BODY_BG;-webkit-app-region:drag;user-select:none;-webkit-user-select:none;}',
        '.title-text{flex:1;min-width:0;margin-right:0;font-size:13px;font-weight:600;letter-spacing:.01em;line-height:1.25;opacity:.96;color:inherit;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}',
        '.title-actions{display:flex;align-items:center;gap:6px;flex:0 0 auto;-webkit-app-region:no-drag;}',
        '.title-btn{width:28px;height:28px;border-radius:8px;border:none;background:transparent;color:VAR_TEXT_COLOR;opacity:.72;cursor:pointer;padding:0;display:inline-flex;align-items:center;justify-content:center;transition:background-color .16s ease,color .16s ease,opacity .16s ease;}',
        '.title-btn svg{display:block;width:12px;height:12px;}',
        '.title-btn:hover{background-color:VAR_TITLE_BTN_HOVER_BG;opacity:1;}',
        '.title-btn.title-btn--close:hover{background-color:#fd0007;color:#fff !important;}'
      ].join('')
      : showTitleBar
        ? `.title-bar{height:26px;display:flex;align-items:center;justify-content:space-between;padding:0 16px;padding-left:${isMac ? '78px' : '16px'};-webkit-app-region:drag;background-color:VAR_BODY_BG;}`
        : '.title-bar{display:none;}'
    const contentStyle = showTitleBar
      ? `.content{box-sizing:border-box;padding:0 12px 12px 12px;height:calc(100vh - ${titleBarHeight}px);overflow-y:auto;}`
      : '.content{box-sizing:border-box;padding:0 12px 12px 12px;height:100vh;overflow-y:auto;}'
    const legacyTitleControlsStyles = useTaskWindowBar
      ? ''
      : [
        '.title-text{font-size:12px;opacity:0.85;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-right:8px;}',
        '.title-actions{display:flex;gap:6px;-webkit-app-region:no-drag;}',
        '.title-btn{width:28px;height:28px;border-radius:3px;border:none;background:transparent;color:VAR_TEXT_COLOR;cursor:pointer;padding:0;font-size:14px;line-height:28px;}',
        '.title-btn:hover{background-color:VAR_TITLE_BTN_HOVER_BG;}'
      ].join('')
    const styles = [
      'body{margin:0;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;font-size:12px;color:VAR_TEXT_COLOR;background-color:VAR_BODY_BG;overflow:hidden;}',
      '::-webkit-scrollbar{width:8px;height:8px;}',
      '::-webkit-scrollbar-thumb{border-radius:8px;background-color:rgba(0,0,0,0.4);}',
      '::-webkit-scrollbar-thumb:window-inactive{background-color:rgba(0,0,0,0.25);}',
      '::-webkit-scrollbar-corner{background:transparent;}',
      titleBarStyle,
      contentStyle,
      legacyTitleControlsStyles,
      ...(isMac
        ? [
          `.title-bar{justify-content:flex-end !important;padding-top:6px;padding-right:${titleRightInset};}`,
          '.title-actions{display:none !important;}'
        ]
        : []),
      '.tab-content{display:none;}',
      '.tab-content.active{display:block;}',
      '.bar{height:6px;background:VAR_BAR_BG;border-radius:3px;overflow:hidden;margin-bottom:8px;}',
      '.bar-fixed{position:fixed;top:160px;left:12px;right:12px;height:6px;background:VAR_BAR_BG;border-radius:3px;overflow:hidden;z-index:999;transition:background-color .35s ease;}',
      /* 与主窗口任务卡片进度条 (TaskProgress.vue + Theme/Default.scss) 一致：
         内条两端圆角（右侧不再是直角），过渡曲线/时长也来自
         @shared/utils/progress-easing 的同一个常量。
         两层都是绝对定位铺满轨道，宽度/颜色/透明度都走过渡 —— 这样
         "下载 → 待合并（黄） → 合并（绿盖） → 已完成（绿底）"没有一处瞬变。 */
      `.bar-inner{position:absolute;left:0;top:0;height:100%;background:#1a7fe0;width:0;border-radius:3px;transition:${PROGRESS_BAR_CSS_TRANSITION}, background-color .4s ease, opacity .4s ease;}`,
      '.bar-inner--cover{z-index:1;background:#2ACB42;}',
      /* 直播三态（与任务卡片 TaskProgress.vue 的 .is-live 同一套）：录制中 =
         红系柔光带从左向右循环流动（相位由 JS 推进，见 recStep）；停住 = 光带
         减速并交叉淡化到"暂停灰"；完成 = 光带淡出、绿色内条铺满。
         光带是**固定像素周期的平铺渐变**（周期 160px = REC_ROLL_PERIOD，
         与 JS 相位取模一致 → 循环无缝），两端完全透明，被轨道边缘裁切时取值
         随时间连续变化，不会闪出"断面"（故无需 mask）。 */
      '.bar.is-live,.bar-fixed.is-live{position:relative;}',
      '.bar.is-live::before,.bar.is-live::after,.bar-fixed.is-live::before,.bar-fixed.is-live::after{content:"";position:absolute;inset:0;border-radius:inherit;background-repeat:repeat-x;background-size:160px 100%;background-position:var(--lc-rec-phase,0px) 0;transition:opacity .45s ease;pointer-events:none;}',
      '.bar.is-live::before,.bar-fixed.is-live::before{background-image:linear-gradient(90deg,rgba(245,108,108,0) 0px,rgba(245,108,108,0.12) 34px,rgba(245,108,108,0.66) 80px,rgba(245,108,108,0.12) 126px,rgba(245,108,108,0) 160px);opacity:1;}',
      '.bar.is-live::after,.bar-fixed.is-live::after{background-image:linear-gradient(90deg,rgba(115,115,115,0) 0px,rgba(115,115,115,0.12) 34px,rgba(115,115,115,0.6) 80px,rgba(115,115,115,0.12) 126px,rgba(115,115,115,0) 160px);opacity:0;}',
      '.bar.is-rec-stopped::before,.bar-fixed.is-rec-stopped::before{opacity:0;}',
      '.bar.is-rec-stopped::after,.bar-fixed.is-rec-stopped::after{opacity:1;}',
      '.bar.is-rec-done::before,.bar.is-rec-done::after,.bar-fixed.is-rec-done::before,.bar-fixed.is-rec-done::after{opacity:0;}',
      '.meta{color:VAR_META_COLOR;font-size:12px;margin-bottom:8px;}',          '.meta-line{margin-bottom:2px;}',
      '.pieces-scroll-wrap{position:relative;margin-bottom:8px;}',
      '.pieces-empty{padding:28px 0;text-align:center;font-size:12px;color:VAR_META_COLOR;user-select:none;}',
      '.pieces-scroll-box{max-height:120px;overflow-y:auto;overflow-x:hidden;cursor:grab;user-select:none;-webkit-user-select:none;scrollbar-width:thin;scrollbar-color:rgba(0,0,0,0.15) transparent;}',
      '.pieces-scroll-box.is-dragging{cursor:grabbing;}',
      '.pieces-scroll-box::-webkit-scrollbar{width:6px;}',
      '.pieces-scroll-box::-webkit-scrollbar-track{background:transparent;}',
      '.pieces-scroll-box::-webkit-scrollbar-thumb{background:rgba(0,0,0,0.15);border-radius:3px;}',
      '.pieces-bar{display:flex;flex-wrap:wrap;gap:3px;}',
      '.piece{width:10px;height:10px;border-radius:4px;}',
      '.piece.s0{background:VAR_PIECE_COLOR_0;}',
      '.piece.s1{background:VAR_PIECE_COLOR_1;}',
      '.piece.s2{background:VAR_PIECE_COLOR_2;}',
      '.piece.s3{background:VAR_PIECE_COLOR_3;}',
      '.piece.s4{background:VAR_PIECE_COLOR_4;}',
      /* s5 = 未选择（该格分片属于未勾选的文件，不会下载） */
      '.piece.s5{background:VAR_PIECE_COLOR_5;}',
      '.pieces-fade{position:absolute;left:0;right:0;height:16px;pointer-events:none;z-index:2;}',
      '.pieces-fade--top{top:0;background:linear-gradient(to bottom,VAR_BODY_BG 0%,transparent 100%);}',
      '.pieces-fade--bottom{bottom:0;background:linear-gradient(to top,VAR_BODY_BG 0%,transparent 100%);}',
      '.conn-summary{display:flex;gap:16px;margin-bottom:10px;padding:8px;background:VAR_BAR_BG;border-radius:0;}',
      '.conn-summary-item{text-align:center;flex:1;min-width:0;}',
      '.conn-summary-label{font-size:11px;color:VAR_META_COLOR;margin-bottom:2px;white-space:nowrap;}',
      '.conn-summary-value{font-size:14px;font-weight:600;white-space:nowrap;}',
      '.conn-table-wrap{-webkit-app-region:no-drag;max-height:120px;overflow-y:auto;overflow-x:hidden;}',
      '.conn-table{width:100%;border-collapse:collapse;font-size:11px;background:transparent;table-layout:fixed;}',
      '.conn-table th,.conn-table td{padding:4px 6px;text-align:left;border:none;white-space:nowrap;}',
      // 表头是 sticky 的：必须给**实心**背景（等于面板底色），否则往上滚时
      // 行文字会透过来压在「主机/已下载/速度/状态」上，糊成一片（用户点名过）。
      // transparent 是历史写法 —— 那时候表头不吸顶、不重叠所以看不出来。
      '.conn-table th{background-color:VAR_BODY_BG;font-weight:500;position:sticky;top:0;z-index:1;color:VAR_TEXT_COLOR;}',
      '.conn-table td{color:VAR_META_COLOR;background:transparent;}',
      '.conn-table .speed-active{color:#67c23a;font-weight:500;}',
      '.conn-table td:nth-child(2),.conn-table th:nth-child(2){width:76px;text-align:right;}',
      '.conn-table td:nth-child(3),.conn-table th:nth-child(3){width:78px;text-align:right;}',
      '.conn-table td:nth-child(4),.conn-table th:nth-child(4){width:60px;text-align:right;}',
      '.conn-host{display:block;max-width:100%;white-space:nowrap;overflow:hidden;text-overflow:clip;-webkit-mask-image:linear-gradient(to right,rgba(0,0,0,1) 0%,rgba(0,0,0,1) calc(100% - 18px),rgba(0,0,0,0) 100%);mask-image:linear-gradient(to right,rgba(0,0,0,1) 0%,rgba(0,0,0,1) calc(100% - 18px),rgba(0,0,0,0) 100%);}',
      '.host-tooltip{position:fixed;left:0;top:0;display:none;max-width:420px;white-space:normal;word-break:break-all;padding:6px 8px;border-radius:6px;background:rgba(0,0,0,0.78);color:#fff;font-size:12px;line-height:1.25;pointer-events:none;z-index:3000;box-shadow:0 6px 18px rgba(0,0,0,0.25);}',
      '.conn-empty{text-align:center;padding:20px;color:VAR_META_COLOR;}',
      // 下内边距为 0：窗口底边就是面板底边（见 progressWindowScript 的
      // syncPanelHeight），保留 12px 会在表格下方留一条与背景同色的空带。
      // 上内边距 12px 保留 —— 那是控制行与汇总块之间的间距。
      '.connections-panel{position:fixed;top:220px;left:0;right:0;padding:12px 0 0;background-color:VAR_BODY_BG;box-sizing:border-box;}',
      // 左侧那组固定贴住窗口左边缘（与上方进度条的 left:12px 对齐）；右侧那组
      // 用 margin-left:auto 顶到右边缘。两组之间用 flex gap 8px —— 这样相邻
      // 控件的间距和组内间距**一致**（原来是 space-between，余量全塞进中间，
      // 窗口窄时中间那段看起来比其它间距大）。
      '.controls{position:fixed;top:170px;left:12px;right:12px;display:flex;align-items:center;gap:8px;padding:8px 0;background-color:VAR_BODY_BG;pointer-events:none;z-index:1000;}',
      '.controls-left{display:flex;pointer-events:auto;}',
      '.controls-left .controls-btn{position:relative;}',
      // 展开面板按钮与"固定窗口"按钮**各自独立** hover：整组一起高亮会让人分不清
      // 自己悬停的是哪一个（2026-12-08 用户明确要求，早先"整组高亮"的写法作废）。
      // 展开态必须**自己**留下高亮：否则鼠标一移开就和"没展开"一模一样
      // （点开时鼠标正好在按钮上，hover 遮住了差异，移开才发现状态看不出来）。
      // 只作用于连接按钮 —— pinBtn 的 active 走的是图标变主题色那套，别改。
      '#connToggle.active{background-image:linear-gradient(VAR_CONTROLS_ITEM_HOVER_BG,VAR_CONTROLS_ITEM_HOVER_BG);}',
      '#connToggle.active .controls-btn-icon{color:VAR_PRIMARY_COLOR;}',
      // 分段切换**吃掉左右两组之间的余量**（flex-grow:1）：只有这样它的
      // 左右两侧才恒等于 flex gap 的 8px。以前它是内容宽度、余量由
      // `.controls-inner{margin-left:auto}` 全塞到它右侧 —— 窗口固定 360px，
      // 内容宽度随 tab 文案/数量变化，那 4~50px 的余量就全变成了"分类切换右边
      // 多出来的间距"（用户两次点名）。宽度由它自己吸收后，无论 2 个还是 3 个
      // tab、无论哪种语言，相邻间距都是 8px。
      '.pieces-toggle-group{display:none;background-color:VAR_CONTROLS_BG;border-radius:VAR_CTRL_RADIUS;box-shadow:0 2px 8px rgba(0,0,0,0.15);border:1px solid VAR_CONTROLS_BORDER;overflow:hidden;position:relative;pointer-events:auto;-webkit-app-region:no-drag;flex:1 1 auto;min-width:0;}',
      '.pieces-toggle-indicator{position:absolute;height:32px;top:2px;left:0;width:0;background-color:VAR_PRIMARY_COLOR;border-radius:VAR_CTRL_RADIUS;transition:transform 0.25s cubic-bezier(0.4,0,0.2,1),width 0.25s ease;z-index:0;}',
      // 内边距必须**左右对称**（曾为 `0 12px 0 8px`）：不对称时整组右侧
      // 的留白比左侧多 4px，看上去就是"分类切换右侧间距多了"。
      // flex:1 让各 tab 均分整组宽度，文字自带居中 → 左右留白永远相等。
      '.pieces-toggle-tab{border:none;box-shadow:none;margin:0;background-color:transparent;height:36px;padding:0 8px;font-size:12px;color:VAR_CONTROLS_ITEM_COLOR;cursor:pointer;position:relative;z-index:1;transition:color 0.2s ease;white-space:nowrap;flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;}',
      '.pieces-toggle-tab:hover:not(.active){color:VAR_PRIMARY_COLOR;}',
      '.pieces-toggle-tab.active{color:#fff;}',
      '#pinBtn{margin-left:-18px;z-index:1;border-radius:0 VAR_CTRL_RADIUS VAR_CTRL_RADIUS 0;width:46px;background-color:VAR_CONTROLS_BG;}',
      '#connToggle{z-index:2;}',
      '.controls-inner{display:flex;align-items:center;justify-content:flex-end;gap:8px;pointer-events:auto;margin-left:auto;}',
      '.controls-divider{display:none;}',
      // 设置页顶部与其他页签（信息/分片）对齐：两者都从内容区 y=0 开始排版，
      // 不额外加面板上内边距；首个勾选行去掉上外边距（其余行仍用 margin:8px 0 分隔）
      '.settings-panel{padding:0 2px 4px 2px;}',
      '.settings-panel>.settings-check:first-child{margin-top:0;}',
      '.settings-row{display:flex;align-items:center;gap:8px;margin-bottom:8px;}',
      '.settings-label{font-size:12px;color:VAR_META_COLOR;min-width:64px;white-space:nowrap;}',
      '.settings-select{height:26px;box-sizing:border-box;border:1px solid VAR_CONTROLS_BORDER;border-radius:VAR_CTRL_RADIUS;background-color:VAR_CONTROLS_BG;color:VAR_TEXT_COLOR;font-size:12px;padding:0 4px;outline:none;width:100px;cursor:pointer;}',
      '.settings-select:focus{border-color:VAR_PRIMARY_COLOR;}',
      '/* 与偏好设置页 el-input-number (controls-position=right) 一致的数字输入 */',
      '.settings-number{display:flex;align-items:stretch;height:26px;box-sizing:border-box;border:1px solid VAR_CONTROLS_BORDER;border-radius:VAR_CTRL_RADIUS;background-color:VAR_CONTROLS_BG;overflow:hidden;width:122px;}',
      '.settings-number-input{flex:1;min-width:0;border:none;background:transparent;color:VAR_TEXT_COLOR;font-size:12px;padding:0 6px;outline:none;text-align:center;}',
      '.settings-number-input::-webkit-outer-spin-button,.settings-number-input::-webkit-inner-spin-button{-webkit-appearance:none;margin:0;}',
      '.settings-number-ctrls{display:flex;flex-direction:column;width:22px;border-left:1px solid VAR_CONTROLS_BORDER;}',
      '.num-btn{flex:1;display:flex;align-items:center;justify-content:center;border:none;background:transparent;cursor:pointer;padding:0;margin:0;}',
      '.num-btn:hover:not(:disabled){background-color:rgba(128,128,128,0.2);}',
      '.num-btn:active:not(:disabled){background-color:rgba(128,128,128,0.35);}',
      '.tri-up{width:0;height:0;border-left:3.5px solid transparent;border-right:3.5px solid transparent;border-bottom:4px solid VAR_META_COLOR;}',
      '.tri-down{width:0;height:0;border-left:3.5px solid transparent;border-right:3.5px solid transparent;border-top:4px solid VAR_META_COLOR;}',
      '.settings-check{display:flex;align-items:center;gap:8px;margin:8px 0 8px 0;cursor:pointer;user-select:none;-webkit-user-select:none;}',
      '.settings-check input{width:14px;height:14px;accent-color:VAR_PRIMARY_COLOR;cursor:pointer;margin:0;}',
      '.settings-check span{font-size:12px;color:VAR_TEXT_COLOR;}',
      /* 单任务限速关闭时整行变淡（输入框/步进按钮同时 disabled） */
      '.settings-row.settings-disabled{opacity:0.45;}',
      '.settings-row.settings-disabled .settings-number,.settings-row.settings-disabled .settings-select{cursor:not-allowed;}',
      '.num-btn:disabled{cursor:not-allowed;}',
      '.settings-tip{font-size:11px;color:VAR_META_COLOR;}',
      '.pause-resume-group{display:flex;background-color:VAR_CONTROLS_BG;border-radius:VAR_CTRL_RADIUS;box-shadow:0 2px 8px rgba(0,0,0,0.15);border:1px solid VAR_CONTROLS_BORDER;overflow:hidden;position:relative;}',
      '.pause-resume-indicator{position:absolute;width:32px;height:32px;background-color:VAR_INDICATOR_BG;border-radius:VAR_CTRL_RADIUS;top:2px;left:2px;transition:transform 0.25s cubic-bezier(0.4, 0, 0.2, 1);z-index:0;box-shadow:inset 0 1px 3px rgba(0,0,0,0.1);}',
      '.pause-resume-indicator.right{transform:translateX(36px);}',
      '.pause-resume-group .controls-btn{border-radius:0;border:none;box-shadow:none;margin:0;background-color:transparent;width:36px;height:36px;position:relative;z-index:1;}',
      '.pause-resume-group .controls-btn:first-child{border-radius:VAR_CTRL_RADIUS 0 0 VAR_CTRL_RADIUS;}',
      '.pause-resume-group .controls-btn:last-child{border-radius:0 VAR_CTRL_RADIUS VAR_CTRL_RADIUS 0;}',
      '.controls-btn{width:36px;height:36px;border-radius:VAR_CTRL_RADIUS;border:none;background-color:VAR_CONTROLS_BG;background-image:none;cursor:pointer;display:flex;align-items:center;justify-content:center;padding:0;color:VAR_CONTROLS_ITEM_COLOR;transition:background-color .2s ease,opacity .2s ease;box-shadow:0 2px 8px rgba(0,0,0,0.15);border:1px solid VAR_CONTROLS_BORDER;}',
      // hover / active 的高亮色用 background-image 叠在基色**上面**：
      // 深色主题的 controlsItemHoverBg 是 rgba(255,255,255,.08)，直接当
      // background-color 会替换掉 #363b44 的底色 → 悬停反而更暗（用户报过）。
      '.controls-btn:hover:not(:disabled){background-image:linear-gradient(VAR_CONTROLS_ITEM_HOVER_BG,VAR_CONTROLS_ITEM_HOVER_BG);}',
      '.pause-resume-group .controls-btn:hover:not(:disabled){background-image:none;}',
      '.pause-resume-group .controls-btn:hover:not(:disabled){background-color:transparent;color:VAR_PRIMARY_COLOR;}',
      '.controls-btn:disabled{cursor:not-allowed;opacity:0.4;}',
      '.controls-btn-icon{width:14px;height:14px;display:block;position:relative;}',
      '.icon-pause::before,.icon-pause::after{content:"";position:absolute;top:1px;bottom:1px;width:3px;border-radius:1px;background:currentColor;}',
      '.icon-pause::before{left:2px;}',
      '.icon-pause::after{right:2px;}',
      '.icon-resume::before{content:"";position:absolute;top:1px;bottom:1px;left:3px;border-style:solid;border-width:6px 0 6px 9px;border-color:transparent transparent transparent currentColor;}',
      '.icon-cancel::before,.icon-cancel::after{content:"";position:absolute;top:1px;bottom:1px;left:50%;width:2px;border-radius:1px;background:currentColor;transform-origin:center;}',
      '.icon-cancel::before{transform:translateX(-50%) rotate(45deg);}',
      '.icon-cancel::after{transform:translateX(-50%) rotate(-45deg);}',
      '.icon-connections{display:inline-block;width:14px;height:14px;position:relative;transition:transform .2s ease;}',
      '.icon-connections::before{content:"";position:absolute;width:0;height:0;border-style:solid;border-width:5px 5px 0 5px;border-color:currentColor transparent transparent transparent;left:2px;top:7px;}',
      '.icon-connections::after{content:"";position:absolute;width:2px;height:8px;background:currentColor;left:6px;top:3px;}',
      '.controls-btn.active .icon-connections{transform:rotate(180deg);}',
      '.icon-pin-svg{display:inline-block;width:14px;height:14px;transition:all .2s ease;margin-left:8px;}',
      '.controls-btn.active .icon-pin-svg{color:VAR_PRIMARY_COLOR;}'
    ].join('').replace(/VAR_BODY_BG/g, bodyBg)
      .replace(/VAR_TEXT_COLOR/g, textColor)
      .replace(/VAR_STATUS_COLOR/g, statusColor)
      .replace(/VAR_META_COLOR/g, metaColor)
      .replace(/VAR_BAR_BG/g, barBg)
      .replace(/VAR_CONTROLS_BG/g, controlsBg)
      .replace(/VAR_CONTROLS_BORDER/g, controlsBorder)
      .replace(/VAR_CONTROLS_DIVIDER/g, controlsDivider)
      .replace(/VAR_CONTROLS_ITEM_COLOR/g, controlsItemColor)
      .replace(/VAR_CONTROLS_ITEM_HOVER_BG/g, controlsItemHoverBg)
      .replace(/VAR_TITLE_BTN_HOVER_BG/g, titleBtnHoverBg)
      .replace(/VAR_INDICATOR_BG/g, indicatorBg)
      .replace(/VAR_CTRL_RADIUS/g, controlRadius)
      .replace(/VAR_PIECE_COLOR_0/g, tc.pieceColors[0])
      .replace(/VAR_PIECE_COLOR_1/g, tc.pieceColors[1])
      .replace(/VAR_PIECE_COLOR_2/g, tc.pieceColors[2])
      .replace(/VAR_PIECE_COLOR_3/g, tc.pieceColors[3])
      .replace(/VAR_PIECE_COLOR_4/g, tc.pieceColors[4])
      .replace(/VAR_PIECE_COLOR_5/g, tc.pieceColors[5] || tc.pieceColors[0])
      .replace(/VAR_TAB_BORDER/g, tc.tabBorder)
      .replace(/VAR_TAB_BG/g, tc.tabBg)
      .replace(/VAR_TAB_COLOR/g, tc.tabColor)
      .replace(/VAR_TAB_HOVER_BG/g, tc.tabHoverBg)
      .replace(/VAR_TAB_ACTIVE_BG/g, tc.tabActiveBg)
      .replace(/VAR_TAB_ACTIVE_COLOR/g, tc.tabActiveColor)
      .replace(/VAR_SUCCESS_COLOR/g, tc.successColor)
      .replace(/VAR_PRIMARY_COLOR/g, primaryColor)
  return styles
}
