import Icon from '@/components/Icons/Icon'

// BT 任务文件夹：双层文件夹轮廓 + 居中磁力（BitTorrent / 种子）符号。
// 用淡填充强化文件夹体块，磁铁双极和 U 形弧线在 14px 下仍能辨认。
Icon.register({
  'bt-folder': {
    'width': 24,
    'height': 24,
    'raw': `<g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      <path d="M3.2 7.4A2.4 2.4 0 0 1 5.6 5h3.2c.66 0 1.3.26 1.77.73l.83.83c.47.47 1.1.73 1.77.73h5.23a2.4 2.4 0 0 1 2.4 2.4v7.71a2.4 2.4 0 0 1-2.4 2.4H5.6a2.4 2.4 0 0 1-2.4-2.4z" fill="currentColor" fill-opacity="0.14" stroke-width="1.9"/>
      <path d="M3.6 9.4h16.8" stroke-width="1.6" opacity="0.42"/>
      <rect x="8" y="10.5" width="2.8" height="2.4" rx="0.9" fill="currentColor" stroke="none"/>
      <rect x="13.2" y="10.5" width="2.8" height="2.4" rx="0.9" fill="currentColor" stroke="none"/>
      <path d="M9.4 12.7v1.4a2.6 2.6 0 0 0 5.2 0v-1.4" stroke-width="2.1"/>
    </g>`
  }
})