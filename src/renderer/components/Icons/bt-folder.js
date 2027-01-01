import Icon from '@/components/Icons/Icon'

// BT / 磁力任务文件夹：与普通文件夹用同一套轮廓（同家族图标），淡填充做出体块，
// 内部只留一枚实心 U 形磁铁 —— 14px 的表格里也能一眼认出，不再用分隔线加细碎小部件。
Icon.register({
  'bt-folder': {
    'width': 24,
    'height': 24,
    'raw': `<g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">
      <path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2z" stroke-width="1.9" fill="currentColor" fill-opacity="0.1"/>
      <path d="M8.2 10.3a.5.5 0 0 1 .5-.5h1.4a.5.5 0 0 1 .5.5v2.5a1.4 1.4 0 0 0 2.8 0v-2.5a.5.5 0 0 1 .5-.5h1.4a.5.5 0 0 1 .5.5v2.5a3.8 3.8 0 0 1-7.6 0z" fill="currentColor" stroke="none"/>
    </g>`
  }
})
