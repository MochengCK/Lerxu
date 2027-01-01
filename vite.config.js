import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import electron from 'vite-plugin-electron'
import renderer from 'vite-plugin-electron-renderer'
import AutoImport from 'unplugin-auto-import/vite'
import Components from 'unplugin-vue-components/vite'
import { ElementPlusResolver } from 'unplugin-vue-components/resolvers'
import { resolve } from 'node:path'
import { builtinModules } from 'node:module'
import { cpSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { brotliCompressSync, constants as zlibConstants } from 'node:zlib'

/* 主进程直接 file:// 加载的独立 HTML 页面与多语言文件不经打包器处理，
   每次构建/启动 dev 时同步到 dist/electron（与主进程产物同目录），
   供 page.js 以 path.join(__dirname, 'pages/...') 解析加载。
   ip2region xdb 原始体积约 11MB 且高度可压缩，以 brotli（q9）落盘可减至约 3.5MB
   （gzip 只能到约 5MB），运行时由 shared/utils/ip2region.js 透明解压 */
/* 随包发布的 ip2region 数据库：v4 给 IPv4 对端、v6 给 IPv6 对端在"对端列表"里
   显示归属地。v4 源文件 10.6MB → brotli 约 3.5MB，v6 源文件 35.5MB → brotli 约 4.5MB。 */
const SHIPPED_XDB_FILES = new Set(['ip2region_v4.xdb', 'ip2region_v6.xdb'])
/* cpSync 只覆盖同名文件、不会删掉源目录里已不存在的产物：
   删了一个 locale / 页面脚本后，dist 里仍留着上一轮的旧文件，打包时会一起带上。
   这里在复制之后按源目录修剪 —— 先复制再删，运行中的应用不会遇到"目录瞬间为空"。 */
const pruneMirror = (srcDir, destDir) => {
  let entries = []
  try {
    entries = readdirSync(destDir)
  } catch {
    return
  }
  for (const name of entries) {
    const src = resolve(srcDir, name)
    const dest = resolve(destDir, name)
    let srcStat = null
    try {
      srcStat = statSync(src)
    } catch {
      // 源里没有 → 目标里的就是上一轮的残留
      rmSync(dest, { recursive: true, force: true })
      continue
    }
    try {
      if (srcStat.isDirectory() && statSync(dest).isDirectory()) {
        pruneMirror(src, dest)
      }
    } catch {
      // 单个条目失败不影响构建
    }
  }
}

/* 开发模式下把 src/main/pages 的独立脚本（播放器 Worker 等）映射到 /pages/*，
   与生产构建时 copyMainAssets 拷贝到 dist/electron/pages/* 的相对路径保持一致。 */
const serveMainPageAssets = () => ({
  name: 'serve-main-page-assets',
  apply: 'serve',
  configureServer (server) {
    const root = resolve('src/main/pages')
    server.middlewares.use((req, res, next) => {
      const pathname = decodeURIComponent((req.url || '').split('?')[0])
      if (!pathname.startsWith('/pages/')) return next()
      const rel = pathname.slice('/pages/'.length).replace(/^\/+/, '')
      if (!rel || rel.includes('..')) return next()
      const file = resolve(root, rel)
      let st
      try {
        st = statSync(file)
      } catch {
        return next()
      }
      if (!st.isFile()) return next()
      const ext = file.slice(file.lastIndexOf('.')).toLowerCase()
      res.setHeader('Content-Type', ext === '.json' ? 'application/json; charset=utf-8' : 'application/javascript; charset=utf-8')
      res.setHeader('Cache-Control', 'no-store')
      res.end(readFileSync(file))
    })
  }
})

const copyMainAssets = () => ({
  name: 'copy-main-assets',
  buildStart () {
    const outDir = resolve('dist/electron')
    // L.icns 只在 electron-builder 打 mac 包时用（mac.icon 已指向 build/icon.icns），
    // 运行时不需要；以前它随 publicDir=static 被拷进产物，这里清掉旧构建的残留
    rmSync(resolve(outDir, 'L.icns'), { force: true })
    const pagesSrc = resolve('src/main/pages')
    const pagesOut = resolve(outDir, 'pages')
    cpSync(pagesSrc, pagesOut, { recursive: true })
    pruneMirror(pagesSrc, pagesOut)
    // PLAYBACK API 的频道名：宿主侧（EnginePlayer/主进程）与 src/main/pages 下的独立 Worker 共用一份
    cpSync(
      resolve('src/shared/playback-channels.json'),
      resolve(outDir, 'pages', 'playback-channels.json')
    )
    const localesSrc = resolve('src/shared/locales')
    const localesOut = resolve(outDir, 'shared/locales')
    cpSync(localesSrc, localesOut, { recursive: true })
    pruneMirror(localesSrc, localesOut)
    const dataSrcDir = resolve('src/shared/data')
    const dataOutDir = resolve(outDir, 'shared/data')
    mkdirSync(dataOutDir, { recursive: true })
    // 直接覆盖同名 .br（临时文件 + rename 原子替换），不在构建期清空目录：
    // 运行中的应用（生产模式读 dist/electron）需要随时能读到 ip2region 数据，
    // 先清空再写入会让它在构建期间取不到数据。
    const expected = new Set()
    for (const file of readdirSync(dataSrcDir)) {
      if (!file.endsWith('.xdb') || !SHIPPED_XDB_FILES.has(file)) continue
      const outName = `${file}.br`
      expected.add(outName)
      const target = resolve(dataOutDir, outName)
      const source = resolve(dataSrcDir, file)
      // 内容没变就别再压一遍：v4 xdb 约 10.6MB，brotli 压缩一次要十几秒，
      // 而每次 `npm run dev` 启动 / 每次构建都会走到这里。只按 mtime 判断，
      // 源文件更新后会重新压缩。用 q9 而不是 q11：q11 只能再省约 0.7MB，
      // 但压缩耗时从十几秒涨到一分钟以上，每次干净构建 / 首次 dev 都要白等。
      try {
        if (statSync(target).size > 0 && statSync(target).mtimeMs >= statSync(source).mtimeMs) {
          continue
        }
      } catch {
        // 目标不存在/不可读 → 继续压缩
      }
      const raw = readFileSync(source)
      const compressed = brotliCompressSync(raw, {
        params: {
          [zlibConstants.BROTLI_PARAM_QUALITY]: 9,
          [zlibConstants.BROTLI_PARAM_SIZE_HINT]: raw.length
        }
      })
      const tmp = `${target}.tmp`
      writeFileSync(tmp, compressed)
      renameSync(tmp, target)
    }
    // 写入完成后清理遗留（含历史版本的 .gz / 明文 .xdb 残留）
    for (const file of readdirSync(dataOutDir)) {
      if (!expected.has(file)) {
        rmSync(resolve(dataOutDir, file), { force: true })
      }
    }
  }
})

/* 渲染层产物（带内容哈希）与主进程产物共用 dist/electron，emptyOutDir 必须为 false
   以免误删主进程文件；因此需要单独清理上一次构建遗留的哈希文件，避免无限累积。

   注意：清理必须发生在**构建完成之后**，不能在 buildStart 就删除——
   Electron 生产模式直接读取 dist/electron（index.html + assets/*.js|css），
   若构建一开始就清空 assets，正在运行的应用（以及构建期间刷新的页面）会持续
   报 `Failed to load resource: net::ERR_FILE_NOT_FOUND`，直到新产物写完。
   实测：原先的 buildStart 清空会让 assets 在约 50 秒内始终为 0 个文件。

   判定方式：本次生成/覆盖的文件 mtime ≥ 构建开始时刻，只删除更早的文件，
   因此既不会误删本次产物，也能清掉上一轮的遗留（含已不再生成的旧 chunk）。 */
const cleanRendererOutput = () => {
  const outDir = resolve('dist/electron')
  const assetsDir = resolve(outDir, 'assets')
  // 上一代构建时间戳：用于「保留最近两代」的清理判定
  const stampFile = resolve(outDir, '.last-build.json')
  let startedAt = 0
  let previousBuildAt = 0
  return {
    name: 'clean-renderer-output',
    apply: 'build',
    buildStart () {
      // 仅记录起始时刻，不做删除：构建期间保持既有产物可用
      if (!startedAt) startedAt = Date.now()
    },
    closeBundle () {
      if (!startedAt) return

      try {
        previousBuildAt = JSON.parse(readFileSync(stampFile, 'utf8')).startedAt || 0
      } catch {
        previousBuildAt = 0
      }

      let entries = []
      try {
        entries = readdirSync(assetsDir)
      } catch {
        return
      }

      // 只清理「比上一代还旧」的产物，保留当前代 + 上一代。
      // 原因：渲染层的 CSS/JS 是懒加载的（如偏好设置的 PreferenceDialog-*.css
      // 在打开弹窗时才请求）。若构建后立刻删掉上一代，正在运行的应用去加载
      // 旧 chunk 就会 404，表现为「某个界面没有样式」。
      // 保留一代的成本约为几 MB，远低于把界面搞坏。
      let removed = 0
      for (const file of entries) {
        const target = resolve(assetsDir, file)
        try {
          if (statSync(target).mtimeMs < previousBuildAt) {
            rmSync(target, { force: true })
            removed++
          }
        } catch {
          // 单文件清理失败不影响构建
        }
      }
      if (removed > 0) {
        console.log(`    cleaned ${removed} stale renderer asset(s); kept current + previous generation`)
      }

      try {
        writeFileSync(stampFile, JSON.stringify({ startedAt, at: new Date().toISOString() }, null, 2))
      } catch {
        // 时间戳写入失败只影响下一次清理的精度，不影响构建
      }
    }
  }
}

/* vite-plugin-electron-renderer 1.0.0 会把静态 import 改写成 require()，但 Rolldown
   生成 ESM 产物时又会把「外置模块」的 require() 提回 import —— 渲染层是 Chromium，
   不认 electron / node:* 这类裸说明符，启动即报
   `Failed to resolve module specifier "electron"`。

   这里在它之后再走一道：把这些外置模块的 require(...) 调成 globalThis.require(...)。
   渲染层开着 nodeIntegration，`globalThis.require` 就是 Node 的 require；同时
   Rolldown 也不会再把这一句当成模块依赖，原样留到运行时。 */
const keepExternalRequire = () => {
  const external = new Set([
    'electron',
    'electron/main',
    'electron/renderer',
    'electron/common',
    'electron/utility',
    ...builtinModules,
    ...builtinModules.map(name => `node:${name}`)
  ])
  return {
    name: 'lerxu-keep-external-require',
    transform: {
      order: 'post',
      handler (code, id) {
        // 只看脚本：样式块里也有 `@import`，交给 this.parse 会直接抛解析错误
        if (id.includes('type=style') || !/\.(?:[cm]?[jt]sx?|vue)(?:[?#]|$)/.test(id)) return null
        const hasImport = code.includes('import')
        const hasRequire = code.includes('require(')
        if (!hasImport && !hasRequire) return null
        let next = code
        let changed = false

        // ① 还没被改写的静态 import（.vue 的编译产物不在 renderer() 的 id 过滤范围内）
        if (hasImport) {
          const edits = []
          let index = 0
          for (const node of this.parse(code).body) {
            if (node.type !== 'ImportDeclaration') continue
            if (!external.has(node.source.value)) continue
            const binding = `__lerxu_ext_${index++}__`
            const lines = [`const ${binding} = globalThis.require(${JSON.stringify(node.source.value)});`]
            for (const specifier of node.specifiers) {
              if (specifier.type === 'ImportDefaultSpecifier') {
                lines.push(`const ${specifier.local.name} = ${binding} && ${binding}.default !== undefined ? ${binding}.default : ${binding};`)
              } else if (specifier.type === 'ImportNamespaceSpecifier') {
                lines.push(`const ${specifier.local.name} = ${binding};`)
              } else if (specifier.type === 'ImportSpecifier') {
                const imported = specifier.imported.name || specifier.imported.value
                lines.push(`const ${specifier.local.name} = ${binding}[${JSON.stringify(imported)}];`)
              }
            }
            edits.push({ start: node.start, end: node.end, replacement: lines.join(' ') })
          }
          if (edits.length > 0) {
            changed = true
            let output = ''
            let last = 0
            for (const edit of edits) {
              output += code.slice(last, edit.start) + edit.replacement
              last = edit.end
            }
            next = output + code.slice(last)
          }
        }

        // ② renderer() 改写出来的 require()（不能写成裸 require：Rolldown 会把它提回 import）
        if (next.includes('require(')) {
          next = next.replace(
            /(?<![.\w])require\(\s*(["'])([^"']+)\1\s*\)/g,
            (matched, quote, source) => {
              if (!external.has(source)) return matched
              changed = true
              return `globalThis.require(${quote}${source}${quote})`
            }
          )
        }

        return changed ? { code: next, map: null } : null
      }
    }
  }
}

/* flag-icons 的 CSS 给每个国家/地区写了两条规则：4x3（.fi-xx）与 1x1（.fi-xx.fis）。
   应用只用 <span class="fi fi-xx"> 的 4x3 版本（peerInsights.js 的 getPeerCountryClass），
   1x1 那套 73 个 SVG 约 1.9MB 永远用不到。在 Vite 解析 CSS 的 url() 之前把 .fis
   规则剪掉，Vite 就不会再把这些 1x1 SVG 产出到 assets/ 里。 */
const pruneFlagIconsCss = () => ({
  name: 'prune-flag-icons-css',
  enforce: 'pre',
  load (id) {
    const file = id.split('?')[0].replace(/\\/g, '/')
    if (!file.endsWith('/flag-icons/css/flag-icons.min.css')) return null
    return readFileSync(file, 'utf8').replace(/\.fi-[a-z0-9-]+\.fis\{[^}]*\}/g, '')
  }
})

/* Element Plus 的组件与样式由 unplugin 自动导入在 transform 阶段注入，依赖扫描阶段看不到：
   它们在首次渲染或切到新页面时才被 Vite 发现，触发二次预构建 —— 会重建并清空
   node_modules/.vite/deps（并强制页面 reload，旧缓存删除失败时还会打断 dev server）。
   这里在启动前扫描渲染层源码，把实际用到的 element-plus 组件样式预先放进
   optimizeDeps.include，让依赖一次性预构建完成。 */
const collectElementPlusStyleIncludes = () => {
  const include = new Set(['element-plus/es', 'element-plus/es/components/base/style/css'])
  const componentDirs = new Set()
  // <el-input-number> / <ElConfigProvider> → input-number / config-provider
  const toDir = (name) => name
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/([A-Z])([A-Z][a-z])/g, '$1-$2')
    .toLowerCase()
  // 模板标签：<el-xxx>，自定义元素前缀固定 el-
  const tagRE = /<(?:El|el)-([a-z][a-z0-9]*(?:-[a-z0-9]+)*)/g
  // 自动导入的函数式组件：ElMessage / ElMessageBox / ElLoading / ElNotification ...
  const fnRE = /\bEl([A-Z][A-Za-z0-9]*)\b/g
  const apply = (code) => {
    for (const re of [tagRE, fnRE]) {
      re.lastIndex = 0
      let m
      while ((m = re.exec(code))) componentDirs.add(toDir(m[1]))
    }
  }
  const walk = (dir) => {
    let entries = []
    try {
      entries = readdirSync(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      const full = resolve(dir, entry.name)
      if (entry.isDirectory()) {
        walk(full)
      } else if (/\.(?:vue|[cm]?[jt]sx?)$/.test(entry.name)) {
        let code = ''
        try {
          code = readFileSync(full, 'utf8')
        } catch {
          continue
        }
        apply(code)
      }
    }
  }
  walk(resolve('src/renderer'))
  for (const dir of componentDirs) {
    // 只收录 element-plus 真实存在的样式入口，避免拼错标签让预构建报解析错误
    try {
      if (statSync(resolve(`node_modules/element-plus/es/components/${dir}/style/css.mjs`)).isFile()) {
        include.add(`element-plus/es/components/${dir}/style/css`)
      }
    } catch {
      // 忽略：不是 element-plus 组件（例如自定义的 el- 前缀标签）
    }
  }
  return [...include]
}

export default defineConfig(({ command }) => {
  const isServe = command === 'serve'

  return {
    root: resolve('src/renderer'),
    // 把工作区 static/ 作为公共资源目录：构建时拷贝到 dist/electron/，
    // 与主进程 global.__static（打包后 = __dirname）的引用路径对齐
    publicDir: resolve('static'),
    resolve: {
      alias: {
        '@': resolve('src/renderer'),
        '@shared': resolve('src/shared')
      },
      extensions: ['.mjs', '.js', '.ts', '.jsx', '.tsx', '.json', '.vue']
    },
    plugins: [
      vue(),
      serveMainPageAssets(),
      pruneFlagIconsCss(),
      copyMainAssets(),
      cleanRendererOutput(),
      AutoImport({
        imports: ['vue', 'vue-router', 'pinia'],
        resolvers: [ElementPlusResolver()],
        dts: false
      }),
      Components({
        resolvers: [ElementPlusResolver({ importStyle: 'css' })],
        dts: false
      }),
      electron([
        {
          entry: resolve('src/main/index.js'),
          vite: {
            resolve: {
              alias: {
                '@': resolve('src/renderer'),
                '@shared': resolve('src/shared')
              }
            },
            build: {
              outDir: resolve('dist/electron'),
              rollupOptions: {
                external: ['electron', ...Object.keys(require('./package.json').dependencies)]
              }
            }
          },
          onstart(args) {
            if (isServe) {
              // 宿主终端的语言 shim 会向 node 进程注入 ELECTRON_RUN_AS_NODE=1
              // 与 NODE_OPTIONS（--require shim），二者被 Electron 子进程继承后
              // 会使 electron.exe 降级为纯 Node 模式运行（require('electron')
              // 落盘解析，主进程抛 "Cannot read properties of undefined
              // (reading 'getVersion')"）。启动 Electron 前必须剥除这些变量。
              const {
                ELECTRON_RUN_AS_NODE: _ern,
                NODE_OPTIONS: _no,
                ...electronEnv
              } = process.env
              // vite-plugin-electron 1.2 以 Vite root（src/renderer）作为子进程
              // 工作目录，`electron .` 会在那里找 package.json 并弹
              // "Error launching app"。这里显式传项目根目录的绝对路径。
              args.startup([resolve('.'), '--no-sandbox'], { env: electronEnv })
            }
          }
        },
        {
          entry: resolve('src/renderer/workers/tray.worker.js'),
          vite: {
            resolve: {
              alias: {
                '@': resolve('src/renderer'),
                '@shared': resolve('src/shared')
              }
            }
          },
          onstart(args) {
            args.reload()
          }
        },
        {
          entry: resolve('src/renderer/workers/dock.worker.js'),
          vite: {
            resolve: {
              alias: {
                '@': resolve('src/renderer'),
                '@shared': resolve('src/shared')
              }
            }
          },
          onstart(args) {
            args.reload()
          }
        }
      ]),
      renderer(),
      keepExternalRequire()
    ],
    css: {
      preprocessorOptions: {
        scss: {
          additionalData: `@import "${resolve('src/renderer/components/Theme/Variables.scss').replace(/\\/g, '/')}";`,
          // 静音主题变量文件的大量 Sass 弃用告警（@import / mix() 全局函数 /
          // legacy JS API），待主题系统迁移到 @use 后可移除
          silenceDeprecations: ['legacy-js-api', 'import', 'global-builtin', 'color-functions']
        }
      }
    },
    build: {
      outDir: resolve('dist/electron'),
      emptyOutDir: false,
      rollupOptions: {
        // 主窗口完整 SPA + 四个独立 Vue 入口（弹窗/小窗口）：
        //   · 播放器窗口（player.html）
        //   · B 站/YouTube“下载视频”资源弹窗（bili-resource.html）
        //   · 文件分类设置窗口（file-categories.html）
        //   · 嗅探添加格式小窗口（video-sniffer-add-format.html）
        // 其余未迁移的独立页（视频嗅探设置）仍在 src/main/pages 下走原生页面。
        input: {
          index: resolve('src/renderer/index.html'),
          player: resolve('src/renderer/player.html'),
          'bili-resource': resolve('src/renderer/bili-resource.html'),
          'video-sniffer-add-format': resolve('src/renderer/video-sniffer-add-format.html'),
          'file-categories': resolve('src/renderer/file-categories.html')
        }
      },
      minify: 'terser',
      terserOptions: {
        compress: {
          drop_console: true,
          drop_debugger: true
        }
      }
    },
    optimizeDeps: isServe
      ? { include: collectElementPlusStyleIncludes() }
      : {},
    server: {
      port: 9080
    }
  }
})
