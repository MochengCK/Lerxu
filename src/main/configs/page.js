import is from '@shared/platform'
import path from 'path'

/* 主进程经 vite 构建后，dev 与 prod 的 __dirname 恒为 dist/electron，
   独立 HTML 页面（pages/）与之同级。旧代码 dev 分支用 ../pages 指向
   dist/pages（不存在），导致编辑规则/视频嗅探等窗口在 dev 下加载失败、
   打开后空白。pages 目录由 vite.config.js 的 copyMainPages 插件同步。 */
const getPageUrl = (file) => {
  return `file://${path.join(__dirname, 'pages', file).replace(/\\/g, '/')}`
}

const getVideoSnifferUrl = () => getPageUrl('video-sniffer.html')

/* 已迁移到独立 Vue 入口的页面：dev 走 Vite 多页入口，prod 走构建到
   dist/electron 根目录的 HTML（与主窗口 index.html 同级）。 */
const getRendererPageUrl = (file) => {
  return is.dev()
    ? `http://localhost:9080/${file}`
    : `file://${path.join(__dirname, file).replace(/\\/g, '/')}`
}

const getVideoSnifferAddFormatUrl = () => getRendererPageUrl('video-sniffer-add-format.html')

const getFileCategoriesUrl = () => getRendererPageUrl('file-categories.html')

const getBiliResourceUrl = () => getRendererPageUrl('bili-resource.html')

const getPlayerUrl = () => getRendererPageUrl('player.html')

/* 新建任务独立窗口：复用主窗口的 index.html 渲染入口，
   带 ?window=add-task 时走轻量的 AddTaskWindow 分支。
   不能用 hash 区分：vue-router 的 hash history 初始化时会把 #add-task 归一成 #/。 */
const getAddTaskUrl = () => {
  return is.dev()
    ? 'http://localhost:9080/?window=add-task'
    : `file://${path.join(__dirname, 'index.html').replace(/\\/g, '/')}?window=add-task`
}

/* 偏好设置已内嵌在主窗口 SPA 中（/preference 路由），
   不再打开独立窗口，因此没有对应的 page 配置。 */

export default {
  index: {
    attrs: {
      title: 'Lerxu',
      width: 1100,
      height: 750,
      minWidth: 480,
      minHeight: 420
      // macOS 透明由 vibrancy + backgroundColor 透明处理，
      // 不使用 transparent: true（会导致窗口在内容渲染前完全透明）
    },
    bindCloseToHide: true,
    openDevTools: is.dev(),
    url: is.dev() ? 'http://localhost:9080' : `file://${path.join(__dirname, 'index.html').replace(/\\/g, '/')}`
  },
  /* 新建任务独立窗口：不再是主窗口里的模态弹窗，窗口尺寸在
     WindowManager.openAddTaskWindow 中会结合小屏缩放后应用。 */
  'add-task': {
    attrs: {
      title: '新建任务',
      width: 680,
      // 高度由页面按内容实时量出后经 add-task:resize 调整；
      // 初始只给一个很小的值，避免窗口出现时先闪一下 680px 的大块空白。
      height: 200,
      resizable: false,
      maximizable: false,
      minimizable: true,
      useContentSize: true
    },
    bindCloseToHide: false,
    openDevTools: is.dev(),
    url: getAddTaskUrl()
  },
  'video-detection-settings': {
    attrs: {
      title: '视频嗅探设置',
      width: 500,
      height: 450,
      minHeight: 399,
      resizable: false,
      maximizable: false,
      minimizable: true
    },
    bindCloseToHide: false,
    openDevTools: is.dev(),
    url: getVideoSnifferUrl()
  },
  'video-sniffer-add-format': {
    attrs: {
      title: '添加格式',
      width: 400,
      height: 220,
      resizable: false,
      maximizable: false,
      minimizable: false
    },
    bindCloseToHide: false,
    openDevTools: is.dev(),
    url: getVideoSnifferAddFormatUrl()
  },
  'file-categories-settings': {
    attrs: {
      title: '文件分类设置',
      width: 700,
      height: 550,
      minHeight: 400,
      resizable: true,
      maximizable: false,
      minimizable: true
    },
    bindCloseToHide: false,
    openDevTools: is.dev(),
    url: getFileCategoriesUrl()
  },
  /* B 站资源弹窗：独立窗口，固定尺寸（与任务进度窗一样不可缩放）。 */
  'bili-resource': {
    attrs: {
      title: '下载视频',
      width: 480,
      height: 440,
      resizable: false,
      maximizable: false,
      minimizable: true,
      useContentSize: true
    },
    bindCloseToHide: false,
    openDevTools: is.dev(),
    url: getBiliResourceUrl()
  },
  /* 独立播放器窗口：视频与音频共用一套界面（按媒体类型切布局）。
     数据不走 file://，而是由主进程的本地媒体流服务以支持 Range 的 HTTP 流提供，
     这样**正在下载的 BT 文件也能边下边播**。

     窗口装饰**不在这里分平台**：WindowManager 的默认值已经是对的
     （macOS 是 `hiddenInset`，系统给红绿灯；其它平台是原生标题栏），
     而用户开"隐藏应用菜单"时 getPageOptions 会统一把窗口变成 frameless。
     页面按 `app:frame-mode` 回报的实际形态决定要不要自己画按钮与拖拽条。 */
  player: {
    attrs: {
      title: '播放器',
      // 这只是**兜底尺寸**：真正的客户区尺寸由主进程按视频比例设（见 Application 的
      // applyVideoAspect）。兜底按 **16:9** 取（消费级视频绝大多数是这个比例），
      // 这样万一窗口在"尺寸还没定下来"时就露了面，也不至于平白多出一条黑边。
      width: 1000,
      height: 563,
      minWidth: 460,
      minHeight: 320,
      backgroundColor: '#101114'
    },
    bindCloseToHide: false,
    openDevTools: is.dev(),
    url: getPlayerUrl()
  }
}
