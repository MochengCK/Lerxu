import Icon from '@/components/Icons/Icon'

// 任务详情抽屉专属的“收起”图标：
// 圆角面板的右侧轮廓打开并淡出，一支稍粗的箭头从面板中向右滑出，
// 表达“收起详情抽屉”而不是关闭窗口；与窗口控制按钮的纯 X 明显区分。
Icon.register({
  'task-detail-close': {
    'width': 16,
    'height': 16,
    'raw': `<g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">
      <path d="M10.3 2.5H4.7A2.7 2.7 0 0 0 2 5.2v5.6a2.7 2.7 0 0 0 2.7 2.7h5.6" stroke-width="1.4"/>
      <path d="M10.3 2.5h.7a2.7 2.7 0 0 1 2.7 2.7v.6M13.7 10.2v.6a2.7 2.7 0 0 1-2.7 2.7h-.7" stroke-width="1.2" opacity=".5"/>
      <path d="M8.5 8h5.3" stroke-width="1.5"/>
      <path d="M11.8 5.9 13.9 8l-2.1 2.1" stroke-width="1.5"/>
    </g>`
  }
})