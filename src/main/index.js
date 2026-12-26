import { join } from 'node:path'
import { app } from 'electron'
import is from '@shared/platform'

import Launcher from './Launcher'

process.env.ELECTRON_DISABLE_SECURITY_WARNINGS = 'true'

// TEMP-DEBUG: 调试用远程调试端口，排查后删除
// 可用 LERXU_DEBUG_PORT 覆盖：本机已运行打包版（占用 9222）时，
// dev 实例需用别的端口才能挂 CDP。
app.commandLine.appendSwitch('remote-debugging-port', process.env.LERXU_DEBUG_PORT || '9222')

// ===== 运行时资源优化（必须在 app ready 之前设置）=====
// 1) 把 Chromium 的 GPU 进程并入浏览器进程：Chromium 官方跨平台开关（content 层
//    gpu_process_host.cc 对 Windows / macOS / Linux 走同一套 InProcessGpuThread，
//    源码说明："Saves some memory by moving GPU process into a browser process thread"）。
//    Windows 实测：整应用工作集约 -80MB、私有内存约 -38MB、进程数 -1，
//    仍保留硬件加速（不走软件渲染，播放器/动画不受影响）；macOS / Linux 同一机制。
//    可用 LERXU_GPU_MODE=separate 回到独立 GPU 进程（排障/GPU 驱动异常时），
//    LERXU_GPU_MODE=software 则改用软件渲染（更省内存、视频软解）。
// 2) 暴露 gc()：ResourceGovernor 在应用退到后台时主动触发主进程/渲染进程 GC。
const LERXU_GPU_MODE = `${process.env.LERXU_GPU_MODE || ''}`.toLowerCase()
if (LERXU_GPU_MODE !== 'separate' && LERXU_GPU_MODE !== 'software') {
  app.commandLine.appendSwitch('in-process-gpu')
}
if (LERXU_GPU_MODE === 'software') {
  app.disableHardwareAcceleration()
}
app.commandLine.appendSwitch('js-flags', '--expose-gc')

/**
 * 兼容旧 electron-vue 的 __static 全局（TrayManager / TouchBarManager /
 * WindowManager 以 join(__static, ...) 引用静态资源）。
 * dev：工作区 static/（__dirname = dist/electron）；
 * 打包后：bundle 同目录（vite publicDir 会把 static/ 拷到 dist/electron/）。
 */
global.__static = app.isPackaged ? __dirname : join(__dirname, '../../static')

/**
 * 渲染进程的持久化目录：**在创建任何窗口之前**写进环境变量，渲染进程作为
 * 子进程会继承。这样渲染层的 JsonStore（任务历史 / 待选文件）不必再通过
 * @electron/remote 同步取一次路径（实测每次 ~3ms 的同步 IPC）。
 */
try {
  process.env.LERXU_USER_DATA = app.getPath('userData')
  process.env.LERXU_EXE = app.getPath('exe')
  process.env.LERXU_APP_PATH = app.getAppPath()
} catch (_) { }

/**
 * Fix Windows notification func
 * appId 定义见 electron-builder.json（迁移到 vite 后 webpack 全局常量不再存在，
 * 此处以字面量对齐 "appId": "app.lerxu.native"）
 */
if (is.windows()) {
  app.setAppUserModelId('app.lerxu.native')
}

global.launcher = new Launcher()
