plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.plugin.compose")
    id("org.jetbrains.kotlin.plugin.serialization")
}

// ---------------------------------------------------------------------------
// 版本号单一来源：仓库根目录的 package.json
//
// 桌面端由 Electron 的 app.getVersion() 直接读该字段（设置页展示、更新比较都用它），
// release 工作流的 release tag 也取自同一字段。Android 在这里读同一个文件，
// 保证「手机端版本 == 桌面端版本」，不再出现两边各写一份导致漂移
// （历史问题：package.json 已是 v3.2.0-Beta1，APK 还停在 1.0.0）。
//
// 解析失败让配置阶段直接失败——静默回退默认值正是版本漂移的根源。
// ---------------------------------------------------------------------------
val packageJson = rootProject.file("../package.json")
require(packageJson.isFile) {
    "找不到 ${packageJson.path}：Android 版本号以仓库根 package.json 为唯一来源"
}

// versionName 逐字符等于 package.json 的 version（含前导 v），与桌面端展示完全一致
val appVersionName: String = Regex("\"version\"\\s*:\\s*\"([^\"]+)\"")
    .find(packageJson.readText())
    ?.groupValues?.get(1)
    ?.takeIf { it.isNotBlank() }
    ?: throw GradleException("${packageJson.path} 中找不到可用的 \"version\" 字段")

// versionName → versionCode：Android 要求 versionCode 是单调递增的整数。
//   code = major*10^7 + minor*10^5 + patch*10^3 + rank*100 + 预发布序号
//   rank: alpha=1 < beta=2 < rc=3 < 正式版=9
//   于是 3.2.0-Beta1 < 3.2.0-Beta2 < 3.2.0 < 3.2.1-Beta1，且每次发版必然递增
val appVersionCode: Int = run {
    val m = Regex("^[vV]?(\\d+)\\.(\\d+)\\.(\\d+)(?:-([0-9A-Za-z.]+))?")
        .find(appVersionName)
        ?: throw GradleException("版本号 $appVersionName 不是 major.minor.patch[-预发布] 形式")
    val major = m.groupValues[1].toInt()
    val minor = m.groupValues[2].toInt()
    val patch = m.groupValues[3].toInt()
    require(minor < 100 && patch < 100) { "版本号 $appVersionName 的 minor/patch 必须小于 100" }

    val pre = m.groupValues.getOrNull(4)?.lowercase().orEmpty()
    val rank = when {
        pre.isEmpty() -> 9
        pre.startsWith("alpha") -> 1
        pre.startsWith("beta") -> 2
        pre.startsWith("rc") -> 3
        else -> 1
    }
    val preNum = Regex("\\d+").find(pre)?.value?.toInt()?.coerceAtMost(99) ?: 0
    major * 10_000_000 + minor * 100_000 + patch * 1_000 + rank * 100 + preNum
}

logger.lifecycle("Lerxu Android 版本：versionName=$appVersionName versionCode=$appVersionCode（取自 package.json）")

android {
    namespace = "com.lerxu.android"
    compileSdk = 37
    compileSdkMinor = 1

    defaultConfig {
        applicationId = "com.lerxu.android"
        minSdk = 26
        targetSdk = 37
        versionCode = appVersionCode
        versionName = appVersionName

        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"

        ndk {
            abiFilters += "arm64-v8a"
        }

        // 确保原生库被解压到文件系统
        packaging {
            jniLibs {
                useLegacyPackaging = true
            }
        }
    }

    // 可选正式签名：CI / 本地通过环境变量注入 keystore 时生成已签名 release APK，
    // 未配置时保持未签名（app-release-unsigned.apk），由使用者自行签名。
    //   ANDROID_KEYSTORE_PATH      keystore 文件路径
    //   ANDROID_KEYSTORE_PASSWORD  keystore 口令
    //   ANDROID_KEY_ALIAS          密钥别名
    //   ANDROID_KEY_PASSWORD       密钥口令
    val keystorePath: String? = System.getenv("ANDROID_KEYSTORE_PATH")
    val hasReleaseKeystore = !keystorePath.isNullOrBlank()

    signingConfigs {
        if (hasReleaseKeystore) {
            create("release") {
                storeFile = file(keystorePath!!)
                storePassword = System.getenv("ANDROID_KEYSTORE_PASSWORD")
                keyAlias = System.getenv("ANDROID_KEY_ALIAS")
                keyPassword = System.getenv("ANDROID_KEY_PASSWORD")
            }
        }
    }

    buildTypes {
        release {
            // 2026-12-03：开 R8 + 资源收缩。
            //
            // 体积构成（未开之前）：classes*.dex 合计 ~85MB（未压缩），其中绝大部分是
            // `material-icons-extended` 那几千枚图标和 Compose 里没走到的路径 —— 实际
            // 用到的图标只有 79 个。R8 会把它们整片删掉，资源收缩再把没人引用的
            // drawable/mipmap 清掉。
            //
            // 引擎二进制（assets/xferrust + jniLibs/libxferrust.so，各 11MB）是同一个
            // 文件的两份，**都不能删**：jniLibs 那份供安装时提取执行，assets 那份是
            // EngineManager 的兜底（CI 的发布校验也要求两者都在）。
            isMinifyEnabled = true
            isShrinkResources = true
            if (hasReleaseKeystore) {
                signingConfig = signingConfigs.getByName("release")
            }
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    // AGP 9 起 Kotlin 由 AGP 内置，不再有 kotlinOptions 块
    kotlin {
        compilerOptions {
            jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17)
        }
    }

    buildFeatures {
        compose = true
        buildConfig = true
    }

    // AGP 9 的新 lint 规则对历史代码报了 92 条错误（多为 API 29+ 已有运行时判断、
    // Compose LocalContext 配置读取等）。用 baseline 固化这批存量问题，
    // 之后新增的 lint 错误仍会让 lintDebug 失败。
    lint {
        baseline = file("lint-baseline.xml")
    }

    packaging {
        resources {
            excludes += "/META-INF/{AL2.0,LGPL2.1}"
            excludes += "/META-INF/DEPENDENCIES"
        }
        // 确保 .so 文件从 APK 中解压到文件系统，这样可以在 nativeLibraryDir 中直接执行
        jniLibs {
            useLegacyPackaging = true
        }
    }

    sourceSets {
        getByName("main") {
            assets {
                srcDirs("src/main/assets")
            }
            // 将引擎二进制作为 JNI 库打包（伪装成 .so）
            // Android 会在安装时将其提取到 nativeLibraryDir，该目录有 execute 权限
            jniLibs {
                srcDirs("src/main/jniLibs")
            }
        }
    }
}

dependencies {
    // Compose BOM 2026.11.01：material3 1.4+ 提供
    // `ModalBottomSheet(sheetGesturesEnabled = …)` 这个开关，用来关掉底部弹窗
    // "往下拖 = 关掉"那条容易误触的手势；ui / foundation 等版本统一由 BOM 管理。
    val composeBom = platform("androidx.compose:compose-bom:2026.11.01")
    implementation(composeBom)

    // AndroidX Core
    implementation("androidx.core:core-ktx:1.19.1")
    implementation("androidx.lifecycle:lifecycle-runtime-ktx:2.11.1")
    implementation("androidx.lifecycle:lifecycle-viewmodel-compose:2.11.1")
    implementation("androidx.activity:activity-compose:1.13.0")
    
    // Biometric for password authentication
    implementation("androidx.biometric:biometric:1.1.0")
    // 显式提一档 fragment：biometric 1.1.0 传递进来的是 fragment 1.2.5，那一版的
    // `FragmentActivity.startActivityForResult` 会把**高 16 位非零**的 requestCode
    // 判为非法（"Can only use lower 16 bits for requestCode"），而 androidx.activity
    // 1.9 的 ActivityResultRegistry 生成的 requestCode 必然带高 16 位 ——
    // 于是所有走 startActivityForResult 的契约（选文件、请求系统角色）一调用就抛
    // IllegalArgumentException，表现为"点一下闪退"或"点了没反应"。
    // Gradle 默认取最高版本，这里声明一下即可把 1.2.5 顶掉。
    implementation("androidx.fragment:fragment:1.9.1")

    // Compose UI
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.ui:ui-graphics")
    implementation("androidx.compose.ui:ui-tooling-preview")
    implementation("androidx.compose.foundation:foundation")
    implementation("androidx.compose.animation:animation")
    implementation("androidx.compose.material3:material3")
    // 不再依赖 `material-icons-extended`：整机图标已全部换成自绘的 `LerxuIcons`
    // （见 ui/LerxuIcons.kt），那几千枚 Material 图标一枚都用不上 —— 留着只会让
    // debug APK 多背十几 MB、release 靠 R8 硬删。material3 自己会带 `material-icons-core`，
    // 组件内部要用到的少数几枚不受影响。

    // 底部导航栏的磨砂玻璃：**Haze**（2026-12-03 接回）。
    // 中间试过自研（自己录图层 + 挂 `BlurEffect`），五稿全是白做 —— 手动建的
    // `GraphicsLayer` 上挂 `renderEffect` 是空操作（34dp 与 400px 截图逐像素相同），
    // 而 RenderEffect 也作用不到"嵌套图层"的绘制上。Haze 一次就对。
    // 只用它的 `hazeSource` + `hazeEffect`（模糊 + tint），折射/高光仍自己画。
    implementation("dev.chrisbanes.haze:haze:1.6.10")

    // Navigation
    implementation("androidx.navigation:navigation-compose:2.10.2")

    // Coroutines
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.11.0")

    // Serialization
    implementation("org.jetbrains.kotlinx:kotlinx-serialization-json:1.13.0")

    // OkHttp for WebSocket
    implementation("com.squareup.okhttp3:okhttp:5.5.1")

    // DataStore for preferences
    implementation("androidx.datastore:datastore-preferences:1.3.0")

    // WorkManager for background service
    implementation("androidx.work:work-runtime-ktx:2.12.0")
    implementation("androidx.lifecycle:lifecycle-service:2.11.1")

    // WebView 兼容库：算法变暗（深色主题下把浅色网页渲染成深色）
    implementation("androidx.webkit:webkit:1.18.0")

    // ── 原生播放器（Media3 / ExoPlayer）──
    // 网页里注入控件那条路走不通（WebView 的原生全屏只合成视频画面，DOM 覆盖层不参与
    // 合成），改成把嗅探到的流地址交给 App 自己播：控件、全屏、手势全归我们。
    // hls / dash 各单独一个包：影视站的流几乎都是 m3u8，少数站点用 mpd；
    // 播放前会先探一次容器（见 MediaProbe），探到哪种就走哪种数据源
    implementation("androidx.media3:media3-exoplayer:1.11.1")
    implementation("androidx.media3:media3-exoplayer-hls:1.11.1")
    implementation("androidx.media3:media3-exoplayer-dash:1.11.1")
    implementation("androidx.media3:media3-ui:1.11.1")

    // Debugging
    debugImplementation("androidx.compose.ui:ui-tooling")

    // Unit tests (JVM)：引擎二进制完整性 + 展示层纯函数
    testImplementation("junit:junit:4.13.2")
}
