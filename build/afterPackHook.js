//  Forked from https://github.com/samuelmeuli/mini-diary/blob/master/scripts/after-pack.js

/**
 * Source: https://github.com/patrikx3/redis-ui/blob/master/src/build/after-pack.js
 *
 * Copyright (c) 2019 Patrik Laszlo / P3X / Corifeus and contributors.
 *
 * MIT License
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */

// TODO: Remove script once https://github.com/electron/electron/issues/17972 is solved by
// `electron-builder`

const fs = require('node:fs')
const { spawn, spawnSync } = require('node:child_process')
const { join } = require('node:path')
const { chdir } = require('node:process')

const pkg = require('../package.json')
const binName = `${pkg.name}`.toLowerCase()

const copyDirRecursiveSync = (srcDir, destDir) => {
  if (!fs.existsSync(srcDir)) return
  if (!fs.existsSync(destDir)) {
    fs.mkdirSync(destDir, { recursive: true })
  }
  const entries = fs.readdirSync(srcDir, { withFileTypes: true })
  for (const e of entries) {
    const src = join(srcDir, e.name)
    const dest = join(destDir, e.name)
    if (e.isDirectory()) {
      copyDirRecursiveSync(src, dest)
      continue
    }
    if (e.isFile()) {
      fs.copyFileSync(src, dest)
    }
  }
}


const exec = async function exec (cmd, args = []) {
  const child = spawn(cmd, args, { shell: true })
  redirectOutputFor(child)
  await waitFor(child)
}

const redirectOutputFor = child => {
  const printStdout = data => {
    process.stdout.write(data.toString())
  }
  const printStderr = data => {
    process.stderr.write(data.toString())
  }
  child.stdout.on('data', printStdout)
  child.stderr.on('data', printStderr)

  child.once('close', () => {
    child.stdout.off('data', printStdout)
    child.stderr.off('data', printStderr)
  })
}

const waitFor = async function (child) {
  return new Promise(resolve => {
    child.once('close', () => resolve())
  })
}

const linuxTargets = [
  'AppImage',
  'deb',
  'rpm',
  'snap'
]

// ---------------------------------------------------------------------------
// 引擎二进制：让"进了包且能用"成为打包的硬约束
// ---------------------------------------------------------------------------

/** 两个引擎都要在包里。名字按平台带后缀。 */
const engineNamesFor = (platform) =>
  platform === 'win32'
    ? ['xferrust.exe', 'zuvrust.exe']
    : ['xferrust', 'zuvrust']

/**
 * 引擎文件大小的下限，用来挡住"空壳/被截断的文件"。
 *
 * 实测最小的是 linux-arm64 的 zuvrust（约 4.1 MB），下限取 1 MB 有足够余量，
 * 同时又能挡住 0 字节、几 KB 的占位文件 —— 后者不会让任何东西报错，
 * 只会在运行到这步时给一个莫名其妙的 "Exec format error"。
 */
const MIN_ENGINE_BYTES = 1 << 20

/**
 * electron-builder 的 Arch 枚举（`builder-util/out/arch.js`）。
 * 这里写死数字而不是 require 它：那是 app-builder-lib 的传递依赖，直接引会很脆。
 */
const ARCH_NAME = { 0: 'ia32', 1: 'x64', 2: 'armv7l', 3: 'arm64', 4: 'universal' }

/**
 * 从二进制文件的头部读出它的架构：`'x64'` / `'arm64'`，认不出来返回 `null`。
 *
 * 三种格式各读一个字段（都在文件头几百字节内，不用加载整个文件）：
 *   · Mach-O 64：magic `0xFEEDFACF`，cputype 在偏移 4（0x01000007 / 0x0100000C）
 *   · ELF：`\x7fELF`，e_machine 在偏移 18（0x3E / 0xB7）
 *   · PE：`MZ`，PE 头偏移在 0x3C，machine 在 PE 头 +4（0x8664 / 0xAA64）
 *
 * 返回 `null` 的情形（胖二进制、脚本、认不出的格式）**不算失败** ——
 * 胖二进制在两种架构上都能跑，判成错误会误伤。
 */
const readBinaryArch = (file) => {
  let fd
  try {
    fd = fs.openSync(file, 'r')
    const head = Buffer.alloc(64)
    if (fs.readSync(fd, head, 0, 64, 0) < 20) return null

    if (head.readUInt32LE(0) === 0xfeedfacf) {
      const cputype = head.readUInt32LE(4)
      if (cputype === 0x01000007) return 'x64'
      if (cputype === 0x0100000c) return 'arm64'
      return null
    }
    if (head[0] === 0x7f && head[1] === 0x45 && head[2] === 0x4c && head[3] === 0x46) {
      const machine = head.readUInt16LE(18)
      if (machine === 0x3e) return 'x64'
      if (machine === 0xb7) return 'arm64'
      return null
    }
    if (head[0] === 0x4d && head[1] === 0x5a) {
      const peOffset = head.readUInt32LE(0x3c)
      const sig = Buffer.alloc(6)
      if (fs.readSync(fd, sig, 0, 6, peOffset + 4) < 6) return null
      const machine = sig.readUInt16LE(0)
      if (machine === 0x8664) return 'x64'
      if (machine === 0xaa64) return 'arm64'
      return null
    }
    return null
  } catch (_) {
    return null
  } finally {
    if (fd !== undefined) {
      try { fs.closeSync(fd) } catch (_) { /* 忽略 */ }
    }
  }
}

/** 打包产物里 `Resources` 的绝对路径（macOS 在 `.app` 里，另外两个平台直接一层）。 */
const resourceDirOf = (context) => {
  const { appOutDir, electronPlatformName, packager } = context
  if (electronPlatformName === 'darwin') {
    const appName = packager.appInfo.productFilename
    return join(appOutDir, `${appName}.app`, 'Contents', 'Resources')
  }
  return join(appOutDir, 'resources')
}

/**
 * 确认两个引擎**真的在包里，而且这个包里的引擎是能跑的**。
 *
 * ## 为什么必须在打包时失败，而不是等运行
 *
 * 漏引擎、装错架构，**构建都不会有任何提示**：应用照常打包成功，用户装完、
 * 点到"合并分片 / 边下边播"时才失败 —— 拿到的是一个"装好才发现坏"的包。
 * 引擎是按 `extra/<平台>/${arch}/` 回填的，so 少填一个目录、或者把 x64 的
 * 拷进 arm64 目录，全程静默。
 *
 * 2026-10-05 实测就是这么回事：`extra/{darwin/arm64,linux/x64,linux/arm64,win32/x64}/engine/`
 * 里**根本没有** `zuvrust`（只有 `darwin/x64` 有），**四个平台的包都会缺媒体引擎**，
 * 而打包全绿。所以这项检查不是"多余的保险"，是当时唯一能拦住它的东西。
 *
 * 检查四项，任何一项不过就抛错中断打包：
 *   ① 存在        ② 不是空壳/截断（≥ 1 MB）
 *   ③ 有可执行位（非 Windows）④ 架构与本包目标一致
 * 第 ④ 项尤其针对 macOS：一次构建同时出 x64 与 arm64 两个包，填错目录只会
 * 在其中一台上表现为 "Bad CPU type in executable"。
 */
const ensureEnginesUsable = (context) => {
  const platform = context.electronPlatformName
  const resourceDir = resourceDirOf(context)
  const engineDir = join(resourceDir, 'engine')
  const wantArch = ARCH_NAME[context.arch] || String(context.arch)
  const problems = []

  if (!fs.existsSync(engineDir)) {
    throw new Error(
      `[afterPack] 包里没有 engine 目录：${engineDir}\n` +
      '  说明 extraResources 没生效，或 extra/' + platform + '/<arch>/ 整个目录是空的。'
    )
  }

  // ① 先修：补上可执行位（下载来的产物常常是 644，electron-builder 照拷不误）。
  //    这一步是**修**不是**验** —— 所以下面还要再回头看它到底成没成。
  if (platform !== 'win32') {
    for (const name of engineNamesFor(platform)) {
      const file = join(engineDir, name)
      if (fs.existsSync(file)) {
        try { fs.chmodSync(file, 0o755) } catch (_) { /* 下面会报出来 */ }
      }
    }
  }

  // ② 再验：四项都过才允许出包。
  for (const name of engineNamesFor(platform)) {
    const file = join(engineDir, name)

    if (!fs.existsSync(file)) {
      const sibling = fs.existsSync(engineDir)
        ? fs.readdirSync(engineDir).join(', ') || '(空目录)'
        : '(目录不存在)'
      problems.push(`${name}：**不存在**（engine/ 里现有：${sibling}）`)
      continue
    }

    const st = fs.statSync(file)
    if (st.size < MIN_ENGINE_BYTES) {
      problems.push(
        `${name}：只有 ${st.size} 字节（下限 ${MIN_ENGINE_BYTES}）——` +
        '像是空壳或被截断的产物'
      )
    }

    // 非 Windows 必须可执行。上面刚 chmod 过，所以这里是在验"修补真的生效了"
    // （只读介质、从挂载的镜像里打包等情况下会失败）。Windows 上 Node 报的
    // mode 位是合成的，判它没意义。
    if (platform !== 'win32' && (st.mode & 0o111) === 0) {
      problems.push(`${name}：补过可执行位仍然不可执行（mode ${(st.mode & 0o777).toString(8)}）`)
    }

    const gotArch = readBinaryArch(file)
    // 胖二进制（universal）在两种架构上都跑得起来 ⇒ 读不出具体架构时不判错。
    if (gotArch && wantArch !== 'universal' && gotArch !== wantArch) {
      problems.push(
        `${name}：架构是 ${gotArch}，但本包是 ${wantArch} —— ` +
        `这就是"装错目录"，在这一台上会报 Bad CPU type / Exec format error`
      )
    }
  }

  if (problems.length) {
    throw new Error(
      '[afterPack] 包里的引擎不可用，已中断打包：\n  · ' + problems.join('\n  · ') +
      '\n  这份引擎来自 extra/' + platform + '/<arch>/engine/。' +
      '\n  把对应平台的产物补进去（或换掉错的架构）再重新打包。'
    )
  }

  console.log(`[afterPackHook] 引擎就绪（${wantArch}）：${engineNamesFor(platform).join(', ')}`)
}

// ---------------------------------------------------------------------------
// Chromium 语言包：只留应用真正提供的语言
// ---------------------------------------------------------------------------

/**
 * Chromium 自带 ~220 个语言包，没理由全带上。应用 UI 的文案来自
 * `src/shared/locales`（en-US / zh-CN / zh-TW 都有，`app.getLocale()` 取系统语言，
 * 与 Chromium 语言包无关）；这里裁剪的只是 Chromium 自身界面（DevTools、内置页等）
 * 用的字符串。为控制安装体积只保留应用提供的 en-US、zh-CN 与 zh-TW 三种。
 *
 * **不要改用 electron-builder 的 `electronLanguages`**：它的 mac 实现删的是
 * `.app/Contents/Resources/*.lproj`（Electron 44 里那 55 个是**空壳**，0 字节），
 * 真正的 `locale.pak` 已经挪进 `Electron Framework.framework/Versions/A/Resources/<lang>.lproj`，
 * 一个都剪不到 —— 2026-10-25 实测正是这 49 MB 一直随包发布。
 *
 * 判据精确到具体语言（不再按 en/zh 前缀，否则会多留用不到的语言）：
 * Windows/Linux 是 `zh-CN.pak`，mac 是 `zh_CN.lproj`（英文在 mac 上只叫
 * `en.lproj`，没有地区后缀），统一小写并把分隔符归一成 `-` 再比对。
 */
const KEEP_LANGUAGES = new Set(['en', 'en-us', 'zh-cn', 'zh-tw'])

const dirSizeSync = (dir) => {
  let total = 0
  let entries
  try { entries = fs.readdirSync(dir, { withFileTypes: true }) } catch (_) { return 0 }
  for (const e of entries) {
    const p = join(dir, e.name)
    if (e.isDirectory()) total += dirSizeSync(p)
    else {
      try { total += fs.statSync(p).size } catch (_) { /* 忽略 */ }
    }
  }
  return total
}

const shouldKeepLocale = (fileName, ext) => {
  const name = fileName.slice(0, -ext.length).toLowerCase().replace(/_/g, '-')
  return KEEP_LANGUAGES.has(name)
}

const pruneChromiumLocales = (context) => {
  let removed = 0
  let saved = 0

  if (context.electronPlatformName === 'darwin') {
    const appName = context.packager.appInfo.productFilename
    const versionsDir = join(
      context.appOutDir, `${appName}.app`, 'Contents', 'Frameworks',
      'Electron Framework.framework', 'Versions'
    )
    if (!fs.existsSync(versionsDir)) {
      console.warn('[afterPackHook] 没找到 Electron Framework 的 Versions 目录，跳过语言包裁剪')
      return
    }
    for (const v of fs.readdirSync(versionsDir)) {
      // `Versions/Current` 是指向 A 的软链：只认真实目录，否则同一份会被剪两遍
      let st
      try { st = fs.lstatSync(join(versionsDir, v)) } catch (_) { continue }
      if (!st.isDirectory()) continue
      const resDir = join(versionsDir, v, 'Resources')
      if (!fs.existsSync(resDir)) continue
      for (const entry of fs.readdirSync(resDir)) {
        if (!entry.endsWith('.lproj')) continue
        if (shouldKeepLocale(entry, '.lproj')) continue
        const target = join(resDir, entry)
        saved += dirSizeSync(target)
        fs.rmSync(target, { recursive: true, force: true })
        removed++
      }
    }
  } else {
    // Windows / Linux：<appOutDir>/locales/<lang>.pak
    const localesDir = join(context.appOutDir, 'locales')
    if (!fs.existsSync(localesDir)) return
    for (const entry of fs.readdirSync(localesDir)) {
      if (!entry.endsWith('.pak')) continue
      if (shouldKeepLocale(entry, '.pak')) continue
      const target = join(localesDir, entry)
      try {
        saved += fs.statSync(target).size
        fs.unlinkSync(target)
        removed++
      } catch (_) { /* 忽略 */ }
    }
  }

  if (removed) {
    console.log(
      `[afterPackHook] 裁掉 ${removed} 个 Chromium 语言包，省 ${(saved / 1048576).toFixed(1)} MB`
    )
  }
}

// ---------------------------------------------------------------------------
// 各平台：Electron 发行包里本应用用不到的运行时文件
// ---------------------------------------------------------------------------

/**
 * Electron 的发行包为通用场景塞了一堆可选组件，本应用用不到的直接裁剪：
 *
 * Windows：
 *  · dxcompiler.dll / dxil.dll —— WebGPU（Dawn D3D12）编译着色器用的 DXC。
 *    应用只用 WebGL（播放器上屏）和 2D canvas，不用 WebGPU。
 *  · vk_swiftshader.dll / vk_swiftshader_icd.json / vulkan-1.dll —— 软件 Vulkan
 *    （SwiftShader）兜底。普通桌面走 ANGLE D3D11 硬件渲染；无显卡/禁用 GPU 的环境
 *    实测（打包版 `--disable-gpu`）Chromium 会走系统自带的 ANGLE D3D11 WARP
 *    （D3D10Warp.dll + 系统 D3DCompiler_47.dll），WebGL 仍可用，不依赖这几个文件。
 *  · d3dcompiler_47.dll —— ANGLE 编译 HLSL 用。Windows 10/11 的 System32 自带同名
 *    DLL，实测删掉包内副本后 GPU 进程自动加载 `C:\Windows\System32\D3DCompiler_47.dll`，
 *    WebGL 正常。
 *  · electron_wer.dll —— Windows 错误报告（WER）接入，只影响崩溃上报。
 *  · chrome_200_percent.pak —— Chromium 自带界面（DevTools 等）的 2x 位图资源；
 *    实测 `--force-device-scale-factor=2` 启动与页面渲染正常（缺省回落到 100% 资源），
 *    网页内容本身不受影响。
 *
 * macOS：
 *  · Electron Framework 里的 libvk_swiftshader.dylib / vk_swiftshader_icd.json ——
 *    同样是软件 Vulkan（SwiftShader）兜底；常规渲染走 ANGLE Metal。macOS 上的
 *    兜底行为与 Windows 不同，删掉后的启动/播放/渲染由用户在真机验证。
 *  · Electron Framework 里的 chrome_200_percent.pak —— 同 Windows 项。
 *
 * Linux：
 *  · chrome_200_percent.pak —— 同 Windows 项。
 *  · 不删 libvk_swiftshader.so / libvulkan.so.1：Linux 的显卡/驱动环境更杂，
 *    软件渲染兜底风险更高。
 *
 * 不要删 libffmpeg（ffmpeg.dll / libffmpeg.so / libffmpeg.dylib）：它不只是播放器
 * 解码用，而是 Electron 可执行文件的**加载期动态依赖**（macOS Electron Framework
 * 的 LC_LOAD_DYLIB `@rpath/libffmpeg.dylib`、Linux electron 的 DT_NEEDED
 * `libffmpeg.so`）—— 即使当前视频播放功能禁用、以后改用自研媒体引擎解码，
 * 删掉它也会导致应用启动时直接因缺少动态库而失败，只有自定义 Electron 构建
 * 才能彻底去掉。
 *
 * 任何一项在某个 Electron 版本里不存在都只是跳过，不报错。
 * 以后如果应用要用 WebGPU / 软件 WebGL 兜底，把对应文件从列表里去掉即可。
 */
const WIN_OPTIONAL_FILES = [
  'dxcompiler.dll',
  'dxil.dll',
  'vk_swiftshader.dll',
  'vk_swiftshader_icd.json',
  'vulkan-1.dll',
  'd3dcompiler_47.dll',
  'electron_wer.dll',
  'chrome_200_percent.pak'
]

/** macOS：相对 Electron Framework.framework/Versions/<ver>/ 的路径。 */
const MAC_FRAMEWORK_OPTIONAL_FILES = [
  join('Libraries', 'libvk_swiftshader.dylib'),
  join('Libraries', 'vk_swiftshader_icd.json'),
  join('Resources', 'chrome_200_percent.pak')
]

/** Linux：相对 appOutDir 的文件名。 */
const LINUX_OPTIONAL_FILES = [
  'chrome_200_percent.pak'
]

const pruneOptionalRuntime = (context) => {
  const platform = context.electronPlatformName
  if (platform !== 'win32' && platform !== 'darwin' && platform !== 'linux') return

  let removed = 0
  let saved = 0
  const removeFile = (target) => {
    try {
      if (!fs.existsSync(target)) return
      const st = fs.lstatSync(target)
      if (!st.isFile() && !st.isSymbolicLink()) return
      const size = st.size
      fs.unlinkSync(target)
      saved += size
      removed++
    } catch (_) { /* 单个文件删不掉不影响打包 */ }
  }

  if (platform === 'win32') {
    for (const name of WIN_OPTIONAL_FILES) {
      removeFile(join(context.appOutDir, name))
    }
  } else if (platform === 'darwin') {
    const appName = context.packager.appInfo.productFilename
    const versionsDir = join(
      context.appOutDir, `${appName}.app`, 'Contents', 'Frameworks',
      'Electron Framework.framework', 'Versions'
    )
    let versions = []
    try { versions = fs.readdirSync(versionsDir) } catch (_) { /* 没有就算了 */ }
    for (const v of versions) {
      const versionDir = join(versionsDir, v)
      let st
      try { st = fs.lstatSync(versionDir) } catch (_) { continue }
      // `Versions/Current` 是指向 A 的软链：只认真实目录，避免重复处理
      if (!st.isDirectory()) continue
      for (const rel of MAC_FRAMEWORK_OPTIONAL_FILES) {
        removeFile(join(versionDir, rel))
      }
    }
  } else if (platform === 'linux') {
    for (const name of LINUX_OPTIONAL_FILES) {
      removeFile(join(context.appOutDir, name))
    }
  }

  if (removed) {
    console.log(
      `[afterPackHook] 裁掉 ${removed} 个可选运行时文件，省 ${(saved / 1048576).toFixed(1)} MB`
    )
  }
}

/**
 * Chromium 的许可证正文 `LICENSES.chromium.html` 有 5.45 MB，gzip 后约 0.66 MB。
 * 它只是随包分发的法律文本，运行时没有任何进程会读它 —— 压缩成 `.gz` 后内容完整
 * 保留在安装目录里（解压即可查看），文件名也仍然可辨认。
 */
const gzipChromiumLicense = (context) => {
  let dir = context.appOutDir
  if (context.electronPlatformName === 'darwin') {
    const appName = context.packager.appInfo.productFilename
    dir = join(context.appOutDir, `${appName}.app`, 'Contents', 'Resources')
  }
  const target = join(dir, 'LICENSES.chromium.html')
  const gzPath = `${target}.gz`
  try {
    if (!fs.existsSync(target)) return
    const raw = fs.readFileSync(target)
    fs.writeFileSync(gzPath, require('node:zlib').gzipSync(raw, { level: 9 }))
    fs.unlinkSync(target)
    const saved = raw.length - fs.statSync(gzPath).size
    console.log(
      `[afterPackHook] LICENSES.chromium.html gzip 后省 ${(saved / 1048576).toFixed(1)} MB`
    )
  } catch (e) {
    console.warn('[afterPackHook] 压缩 LICENSES.chromium.html 失败（忽略）：', e && e.message)
  }
}

// ---------------------------------------------------------------------------
// macOS：包里必须有一个「代码身份」
// ---------------------------------------------------------------------------

/**
 * 给 macOS 包做 ad-hoc 签名（`codesign --sign -`）；已经有签名就原样放过。
 *
 * **为什么非签不可**：macOS 15 起「本地网络」是一项独立隐私权限，而系统是靠
 * **代码签名**追踪一个程序的身份（Apple TN3179）。此前我们发出去的包**完全没签名**，
 * 于是出现用户报的那个现象：
 *  - 系统设置里那条「本地网络」看着是开的 —— 但那是**上一个构建**记下的身份，
 *    跟手上这份二进制对不上，系统按"没授权"处理，出站连局域网地址当场被内核
 *    打回 `EHOSTUNREACH`（SYN 根本没出网卡）；
 *  - 所以「手机能发给电脑（入站连接不受限），电脑发不出去（出站被拦）」；
 *  - 而开发者模式一直是通的：从终端启动的程序**连同它派生的子进程**被 macOS
 *    自动放行（同为 TN3179 的明文规定），dev 压根没走那条授权。
 *
 * ad-hoc 不是终点：Apple 明说"要**可靠**追踪身份，请用 Apple 签发的证书签名"。
 * ad-hoc 的 designated requirement 是 `cdhash H"…"`，**每次构建都会变**，所以每次
 * 更新后用户还得重新授权一次（macOS 15.x 没有重置单个程序本地网络权限的入口，
 * 那条 +/- 按钮是 27.2 才有的）。真实分发要配 Developer ID：CI 里给
 * `CSC_LINK` / `CSC_KEY_PASSWORD`，electron-builder 自己会签，这里就会跳过。
 *
 * 同时这也是**修掉"完全没签名"**这一档的最低要求：没有签名，系统连"这是哪个程序"
 * 都记不住，用户想把开关打开也没有可打开的对象。
 */
const signMacAppAdHoc = (context) => {
  if (context.electronPlatformName !== 'darwin') return
  const appPath = join(
    context.appOutDir,
    `${context.packager.appInfo.productFilename}.app`
  )
  if (!fs.existsSync(appPath)) return

  const signed = spawnSync('codesign', ['-dv', appPath], { encoding: 'utf8' })
  if (signed.status === 0) {
    console.warn('[afterPackHook] macOS 包已有签名，跳过 ad-hoc 签名')
    return
  }

  // 带扩展属性的包直接签名会报 "resource fork, Finder information, or similar
  // detritus not allowed"：先把 xattr 清干净（构建产物常带 com.apple.* 属性）
  spawnSync('xattr', ['-cr', appPath])

  const res = spawnSync(
    'codesign',
    ['--force', '--deep', '--sign', '-', '--timestamp=none', appPath],
    { encoding: 'utf8' }
  )
  if (res.status !== 0) {
    throw new Error(
      `[afterPackHook] macOS ad-hoc 签名失败（rc=${res.status}）：` +
      `${res.stderr || res.stdout || ''}`.trim()
    )
  }
  const verify = spawnSync(
    'codesign',
    ['--verify', '--deep', '--strict', appPath],
    { encoding: 'utf8' }
  )
  if (verify.status !== 0) {
    throw new Error(
      `[afterPackHook] macOS 签名校验没通过（rc=${verify.status}）：` +
      `${verify.stderr || verify.stdout || ''}`.trim()
    )
  }
  console.warn('[afterPackHook] macOS 包已 ad-hoc 签名（本地网络权限需要一个代码身份）')
}

module.exports = async function (context) {
  console.warn('after build; disable sandbox')
  const originalDir = process.cwd()
  const dirname = context.appOutDir
  chdir(dirname)

  pruneChromiumLocales(context)
  pruneOptionalRuntime(context)
  gzipChromiumLicense(context)
  // ffmpeg 不再预先打包，改为运行时按需下载

  if (context.electronPlatformName === 'linux') {
    const wrapperPath = join(dirname, binName)
    const realBinPath = join(dirname, `${binName}.bin`)

    if (fs.existsSync(wrapperPath) && !fs.existsSync(realBinPath)) {
      fs.renameSync(wrapperPath, realBinPath)
    }
    const wrapperScript = `#!/usr/bin/env bash
SOURCE="${'${BASH_SOURCE[0]}'}"
while [ -h "$SOURCE" ]; do
  DIR="$(cd -P "$(dirname "$SOURCE")" >/dev/null 2>&1 && pwd)"
  SOURCE="$(readlink "$SOURCE")"
  [[ "$SOURCE" != /* ]] && SOURCE="$DIR/$SOURCE"
done
DIR="$(cd -P "$(dirname "$SOURCE")" >/dev/null 2>&1 && pwd)"
export LD_LIBRARY_PATH="$DIR/resources/engine/lib:$DIR/resources/lib:\${LD_LIBRARY_PATH:-}"
"$DIR"/${binName}.bin --no-sandbox "$@"
`
    fs.writeFileSync(wrapperPath, wrapperScript)
    try {
      fs.chmodSync(wrapperPath, 0o755)
    } catch (e) {}
  }

  // 引擎校验放在最后：上面每一步都跑完了，再判断这个包能不能发。
  // 放在这里也覆盖了三个平台（原先只有 Linux 会碰引擎，另外两个平台连
  // "引擎在不在"都没人看）。
  ensureEnginesUsable(context)

  // 签名必须是**最后一步**：上面 chmod 引擎、裁语言包都会改动包内容，
  // 签完再动就把封条弄坏了（codesign --verify 立刻报 resource envelope 变了）
  signMacAppAdHoc(context)

  chdir(originalDir)
}

// 暴露内部函数给单测用（打包流程不使用）—— 这些检查本身也要被验证，
// 否则它们只是装饰。见 `test/packaging/run.mjs`。
module.exports._test = {
  readBinaryArch,
  engineNamesFor,
  resourceDirOf,
  ensureEnginesUsable,
  signMacAppAdHoc,
  pruneOptionalRuntime,
  pruneWindowsRuntime: pruneOptionalRuntime,
  gzipChromiumLicense,
  WIN_OPTIONAL_FILES,
  MAC_FRAMEWORK_OPTIONAL_FILES,
  LINUX_OPTIONAL_FILES,
  ARCH_NAME,
  MIN_ENGINE_BYTES
}
