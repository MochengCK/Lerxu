import Icon from '@/components/Icons/Icon'

// 做种中 = 向上供种：与「下载中」（箭头落入托盘）成对，箭头从托盘里向上送出，
// 一眼能和「下载中」「已完成」区分开。
Icon.register({
  'subnav-seeding': {
    'width': 24,
    'height': 24,
    'raw': `<g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      <path d="M12 15V3"/>
      <path d="m7 8 5-5 5 5"/>
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
    </g>`
  }
})
