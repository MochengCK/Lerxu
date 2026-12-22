import Icon from '@/components/Icons/Icon'

Icon.register({
  'win-minimize': {
    'width': 12,
    'height': 12,
    // 与最大化方框同宽同线重，视觉居中于 12×12 画布
    'raw': `<line x1="2" y1="6" x2="10" y2="6" fill="none" stroke-linecap="round"/>`,
    'g': {
      'stroke': 'currentColor',
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
      'stroke-width': '1.25'
    }
  }
})
