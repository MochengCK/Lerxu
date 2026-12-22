import Icon from '@/components/Icons/Icon'

Icon.register({
  'win-maximize': {
    'width': 12,
    'height': 12,
    // 圆角方框与最小化的横线同一宽度、线重与视觉中心
    'raw': `<rect x="2" y="2" width="8" height="8" rx="1.6" fill="none"/>`,
    'g': {
      'stroke': 'currentColor',
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
      'stroke-width': '1.25'
    }
  }
})
