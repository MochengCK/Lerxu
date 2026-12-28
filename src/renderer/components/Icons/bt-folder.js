import Icon from '@/components/Icons/Icon'

// BT 任务文件夹：文件夹主体里放一个向上箭头（做种 / 分享），与普通文件夹区分。
Icon.register({
  'bt-folder': {
    'width': 24,
    'height': 24,
    'raw': `<g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      <path d="M3 8V6.5A2.5 2.5 0 0 1 5.5 4h3.2c.7 0 1.4.3 1.9.8l1 .9c.5.5 1.2.8 1.9.8h4.2A2.3 2.3 0 0 1 20 8.8v8.7a2.5 2.5 0 0 1-2.5 2.5h-12A2.5 2.5 0 0 1 3 17.5z"/>
      <path d="M11.5 16.6v-6.4"/>
      <path d="m8.6 13.1 2.9-2.9 2.9 2.9"/>
      <path d="M8.3 16.6h6.4"/>
    </g>`
  }
})