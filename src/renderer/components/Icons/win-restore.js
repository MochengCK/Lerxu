import Icon from '@/components/Icons/Icon'

Icon.register({
  'win-restore': {
    'width': 12,
    'height': 12,
    // 两个错位圆角方框：前方完整、后方只露上/右/底可见边，与放大方框同线重
    'raw': `<rect x="1.75" y="4.25" width="6" height="6" rx="1.35" fill="none"/>
      <path d="M4.25 4.25V3.1A1.35 1.35 0 0 1 5.6 1.75H8.9A1.35 1.35 0 0 1 10.25 3.1V6.4A1.35 1.35 0 0 1 8.9 7.75H8.25" fill="none"/>`,
    'g': {
      'stroke': 'currentColor',
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
      'stroke-width': '1.25'
    }
  }
})
