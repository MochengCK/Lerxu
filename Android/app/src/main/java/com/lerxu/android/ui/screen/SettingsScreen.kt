package com.lerxu.android.ui.screen




import com.lerxu.android.ui.LerxuIcons
import com.lerxu.android.ui.theme.lerxuExtraColors
import com.lerxu.android.ui.theme.AppCorner
import android.content.Context
import android.content.Intent
import android.os.Build
import android.net.Uri
import android.widget.Toast
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.runtime.DisposableEffect
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchColors
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.getValue
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.PlatformTextStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.sp
import com.lerxu.android.BuildConfig
import com.lerxu.android.R
import com.lerxu.android.browser.SearchEngineDetector
import com.lerxu.android.browser.SearchEnginePick
import com.lerxu.android.browser.SearchEngines
import com.lerxu.android.engine.DownloadKeepAlive
import com.lerxu.android.engine.EngineManager
import com.lerxu.android.model.AntiLeechConfig
import com.lerxu.android.model.AntiLeechDimensions
import com.lerxu.android.model.AntiLeechRule
import com.lerxu.android.model.AntiLeechSource
import com.lerxu.android.model.BtSubscription
import com.lerxu.android.model.EngineVersion
import com.lerxu.android.model.FileCategories
import com.lerxu.android.model.FileCategoryRule
import com.lerxu.android.ui.AppLocale
import com.lerxu.android.ui.MainActivity
import com.lerxu.android.ui.SelectDot
import com.lerxu.android.ui.TaskViewModel
import com.lerxu.android.ui.formatBytes
import com.lerxu.android.update.ReleaseChannel
import com.lerxu.android.update.UpdateManager
import com.lerxu.android.ui.theme.SheetShape
import com.lerxu.android.ui.theme.DarkThemeSurface
import com.lerxu.android.ui.theme.LightThemeSurface
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.util.Locale

// ── 设置项取值范围与限速预设 ──

private val SPLIT_RANGE = 1..32
private val PER_SERVER_RANGE = 1..32
private val BT_PEERS_RANGE = 10..200

/** BT 加密模式取值（引擎侧校验：adaptive/force/plain） */
private val ENCRYPTION_VALUES = listOf("adaptive", "force", "plain")

/** BT 传输协议取值（引擎侧校验：tcp+utp/tcp/utp） */
private val PROTOCOL_VALUES = listOf("tcp+utp", "tcp", "utp")

/** 停止做种分享率预设（0 = 不限，持续做种到手动停止） */
private val SEED_RATIOS = listOf(0.0, 0.5, 1.0, 2.0, 3.0)

/** 把引擎返回的限速字节值映射到档位：预设命中则选中，否则落到"自定义"槽 */
private fun applyLimitIndex(bytes: Long, setIndex: (Int) -> Unit, setCustom: (Long?) -> Unit) {
    val presetIndex = DL_LIMIT_BYTES.indexOfFirst { it == bytes }
    if (presetIndex >= 0) {
        setIndex(presetIndex)
        setCustom(null)
    } else {
        setIndex(DL_LIMIT_BYTES.size)
        setCustom(bytes)
    }
}

/**
 * 解析手动输入的限速值：支持 K/M 后缀（如 500K、2M、1.5M），
 * 无后缀默认 KB/s；0 为不限速。返回字节/秒，格式非法返回 null。
 */
private fun parseLimitInput(raw: String): Long? {
    val t = raw.trim().lowercase().removeSuffix("bps").removeSuffix("b")
    val m = Regex("^([0-9]+(?:\\.[0-9]+)?)\\s*([km]?)$").find(t) ?: return null
    val n = m.groupValues[1].toDoubleOrNull() ?: return null
    val mult = when (m.groupValues[2]) {
        "m" -> 1_048_576.0
        else -> 1_024.0
    }
    return (n * mult).toLong().coerceIn(0L, 2_000_000_000L)
}

/** 全局下载限速预设（引擎要求字节/秒的非负整数，0 = 不限速） */
private data class DlLimitPreset(val label: String, val bytesPerSec: Long)

/** 限速预设的字节值（不含 UI 文案，供非 Composable 上下文使用）；末尾为"自定义"槽 */
private val DL_LIMIT_BYTES = listOf(0L, 512_000L, 1_048_576L, 5_242_880L, 10_485_760L, 52_428_800L)

@Composable
private fun dlLimitPresets(): List<DlLimitPreset> = listOf(
    DlLimitPreset(stringResource(R.string.dl_unlimited), 0L),
    DlLimitPreset("500 KB/s", 512_000L),
    DlLimitPreset("1 MB/s", 1_048_576L),
    DlLimitPreset("5 MB/s", 5_242_880L),
    DlLimitPreset("10 MB/s", 10_485_760L),
    DlLimitPreset("50 MB/s", 52_428_800L)
)

/**
 * 设置 —— 以**底部弹窗**呈现（用户点名：左返回 / 中标题）。
 * 首页只列一级分类，点进去才显示该类下的具体设置项；不再默认把所有项全铺出来。
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun SettingsScreen(
    viewModel: TaskViewModel,
    engineVersion: EngineVersion?,
    themePref: String = "system",
    onThemeChange: (String) -> Unit = {},
    searchEngineKey: String = "bing",
    onSearchEngineChange: (String) -> Unit = {},
    adBlock: Boolean = true,
    onAdBlockChange: (Boolean) -> Unit = {},
    /** 当前语言档位（`""` = 跟随系统）。放在上层状态里，改完勾选立刻跟上。 */
    currentLanguage: String = "",
    /** 选了某一档语言：写偏好 + 换全局状态（**不重建 Activity**，见 `AppLocale`）。 */
    onLanguageChange: (String) -> Unit = {},
    /** 关闭弹窗（下滑 / 点遮罩 / 头部返回都会走到这里） */
    onDismiss: () -> Unit = {}
) {
    val context = LocalContext.current
    val colorScheme = MaterialTheme.colorScheme
    val clipboard = LocalClipboardManager.current

    val prefs = remember { context.getSharedPreferences("lerxu_prefs", Context.MODE_PRIVATE) }
    var maxConcurrent by remember {
        mutableIntStateOf(prefs.getInt("max_concurrent", EngineManager.DEFAULT_MAX_CONCURRENT))
    }
    // 保存目录：设置里可直接改并持久化（EngineManager 读同一个偏好 key）
    var downloadDir by remember { mutableStateOf(EngineManager.getDownloadDirSafe()) }
    // 自动分类规则：与桌面端同款的「文件夹名 + 扩展名」可编辑列表
    var fileCategories by remember { mutableStateOf(FileCategories.load(prefs)) }
    var showFileCategories by remember { mutableStateOf(false) }
    val dirPicker = rememberLauncherForActivityResult(
        ActivityResultContracts.OpenDocumentTree()
    ) { uri: Uri? ->
        if (uri != null) {
            val path = treeUriToPath(uri)
            when {
                path == null -> Toast.makeText(
                    context,
                    context.getString(R.string.select_local_directory),
                    Toast.LENGTH_SHORT
                ).show()
                !File(path).canWrite() -> Toast.makeText(
                    context,
                    context.getString(R.string.directory_not_writable),
                    Toast.LENGTH_SHORT
                ).show()
                else -> {
                    downloadDir = path
                    viewModel.setDownloadDir(path)
                }
            }
        }
    }

    // ── 引擎实时选项：进入设置时读取（引擎会把改动落盘到会话，重启后自动恢复） ──
    // 默认值与 EngineManager 启动参数保持一致：split/per-server 32、BT 节点 100
    var split by remember { mutableIntStateOf(32) }
    var maxConnPerServer by remember { mutableIntStateOf(32) }
    var btMaxPeers by remember { mutableIntStateOf(100) }
    var dlLimitIndex by remember { mutableIntStateOf(0) }
    var ulLimitIndex by remember { mutableIntStateOf(0) }
    // 自定义限速：index == DL_LIMIT_BYTES.size 表示停在"自定义"档，customBytes 存实际值
    var dlCustomBytes by remember { mutableStateOf<Long?>(null) }
    var ulCustomBytes by remember { mutableStateOf<Long?>(null) }
    var showDlLimitDialog by remember { mutableStateOf(false) }
    var showUlLimitDialog by remember { mutableStateOf(false) }
    var btEncryptionIndex by remember { mutableIntStateOf(0) }
    var btProtocolIndex by remember { mutableIntStateOf(0) }
    var btAdaptive by remember { mutableStateOf(true) }
    var btSeedMode by remember {
        mutableStateOf(prefs.getBoolean(EngineManager.PREF_BT_SEED_MODE, true))
    }
    var btSeedRatioIndex by remember {
        val savedRatio = prefs.getFloat(EngineManager.PREF_BT_SEED_RATIO, 0f).toDouble()
        mutableIntStateOf(SEED_RATIOS.indexOfFirst { it == savedRatio }.takeIf { it >= 0 } ?: 0)
    }
    var stopSeedingAction by remember {
        mutableStateOf(prefs.getString(EngineManager.PREF_STOP_SEEDING_ACTION, "pause") ?: "pause")
    }
    // 监听端口：0 = 随机分配；对话框按需弹出
    var btListenPort by remember { mutableIntStateOf(0) }
    var dhtListenPort by remember { mutableIntStateOf(0) }
    var showBtPortDialog by remember { mutableStateOf(false) }
    var showDhtPortDialog by remember { mutableStateOf(false) }
    var btEnableLpd by remember { mutableStateOf(true) }
    var btPortMapping by remember { mutableStateOf(true) }
    // 下载完成后自动分类（默认关闭；引擎全局选项 auto-categorize-files）
    var autoCategorizeFiles by remember { mutableStateOf(false) }
    // GitHub 加速（默认开启；引擎全局选项 use-github-mirror + github-mirror-urls）
    var githubMirror by remember {
        mutableStateOf(prefs.getBoolean(EngineManager.PREF_GITHUB_MIRROR, true))
    }
    var githubMirrors by remember { mutableStateOf(EngineManager.getGithubMirrors(prefs)) }
    var showAddGithubMirror by remember { mutableStateOf(false) }
    val mirrorProbeStates = remember { mutableStateMapOf<String, MirrorProbeState>() }
    val mirrorProbeScope = rememberCoroutineScope()
    fun applyGithubMirrors(next: List<String>) {
        githubMirrors = next
        EngineManager.saveGithubMirrors(prefs, next)
        viewModel.setGithubMirrors(next)
    }
    fun testGithubMirror(host: String) {
        mirrorProbeStates[host] = MirrorProbeState.Testing
        mirrorProbeScope.launch {
            val result = probeGithubMirror(host)
            if (mirrorProbeStates.containsKey(host)) {
                mirrorProbeStates[host] = result
            }
        }
    }
    LaunchedEffect(githubMirrors) {
        val current = githubMirrors.toSet()
        mirrorProbeStates.keys.retainAll(current)
        githubMirrors.filter { it !in mirrorProbeStates }.forEach { testGithubMirror(it) }
    }
    LaunchedEffect(Unit) {
        viewModel.fetchEngineOptions()?.let { opts ->
            split = opts.split.coerceIn(SPLIT_RANGE.first, SPLIT_RANGE.last)
            autoCategorizeFiles = opts.autoCategorizeFiles
            githubMirror = opts.useGithubMirror
            maxConnPerServer = opts.maxConnectionPerServer.coerceIn(PER_SERVER_RANGE.first, PER_SERVER_RANGE.last)
            btMaxPeers = opts.btMaxPeers.coerceIn(BT_PEERS_RANGE.first, BT_PEERS_RANGE.last)
            val dl = opts.maxOverallDownloadLimit.toLongOrNull() ?: 0L
            applyLimitIndex(
                bytes = dl,
                setIndex = { dlLimitIndex = it },
                setCustom = { dlCustomBytes = it }
            )
            val ul = opts.maxOverallUploadLimit.toLongOrNull() ?: 0L
            applyLimitIndex(
                bytes = ul,
                setIndex = { ulLimitIndex = it },
                setCustom = { ulCustomBytes = it }
            )
            btEncryptionIndex = ENCRYPTION_VALUES.indexOf(opts.btEncryption)
                .takeIf { it >= 0 } ?: 0
            btProtocolIndex = PROTOCOL_VALUES.indexOf(opts.btProtocol)
                .takeIf { it >= 0 } ?: 0
            btAdaptive = opts.btAdaptive
            btSeedMode = opts.btSeedMode
            btSeedRatioIndex = SEED_RATIOS.indexOfFirst { it == opts.btSeedRatio }
                .takeIf { it >= 0 } ?: 0
            btListenPort = opts.btListenPort.coerceIn(0, 65535)
            dhtListenPort = opts.dhtListenPort.coerceIn(0, 65535)
            btEnableLpd = opts.btEnableLpd
            btPortMapping = opts.btPortMapping
        }
    }

    // ── 清除任务记录：二次确认 ──
    var showPurgeConfirm by remember { mutableStateOf(false) }

    // ── 语言切换 ──
    // 档位由上层状态给（`AppLocale.current`），选完立刻生效、**不重建 Activity**；
    // 语言已经是一级分类，点进分类直接选，不再走弹窗（见 LanguagePicker）。

    // ── 应用更新检测 ──
    var autoUpdateCheck by remember {
        mutableStateOf(prefs.getBoolean("auto_update_check", true))
    }
    var checkingUpdate by remember { mutableStateOf(false) }
    LaunchedEffect(checkingUpdate) {
        if (checkingUpdate) {
            UpdateManager.checkNow(context)
            checkingUpdate = false
        }
    }

    // ── 更新渠道：stable（正式版）/ beta（测试版）/ all（含内测），与桌面端同一套语义 ──
    var updateChannel by remember {
        mutableStateOf(ReleaseChannel.fromKey(prefs.getString(UpdateManager.KEY_CHANNEL, null)))
    }

    // ── 启动默认入口（引导里选过，这里可改；下次打开 App 生效）──
    var startPage by remember { mutableStateOf(StartPagePrefs.read(context)) }

    // ── 权限：引导里跳过或拒绝授予后，仍可在这里补授（用户点名）──
    var hasStoragePermission by remember { mutableStateOf(storageGranted(context)) }
    var hasNotificationPermission by remember { mutableStateOf(notificationsGranted(context)) }
    // 电池优化白名单：灭屏继续下载的最后一道闸（见 DownloadKeepAlive）
    var hasBatteryExemption by remember {
        mutableStateOf(DownloadKeepAlive.isIgnoringBatteryOptimizations(context))
    }
    // 系统授权页没有回调：回到前台重读一次
    val permissionLifecycleOwner = androidx.lifecycle.compose.LocalLifecycleOwner.current
    DisposableEffect(permissionLifecycleOwner) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_RESUME) {
                hasStoragePermission = storageGranted(context)
                hasNotificationPermission = notificationsGranted(context)
                hasBatteryExemption = DownloadKeepAlive.isIgnoringBatteryOptimizations(context)
            }
        }
        permissionLifecycleOwner.lifecycle.addObserver(observer)
        onDispose { permissionLifecycleOwner.lifecycle.removeObserver(observer) }
    }
    // API < R 的存储权限是运行时权限；R+ 走「所有文件访问」系统页
    val storagePermissionLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { granted ->
        hasStoragePermission = granted
        if (!granted) openAllFilesAccessPage(context)
    }

    // ── 主题切换：走外观里的二级页（见 SettingsSubPage.Theme），不再弹对话框 ──
    // 跟随网络自动选择是否仍生效（用户手动选过就不再自动改）
    var enginePinned by remember {
        mutableStateOf(
            prefs.getBoolean(SearchEngineDetector.PREF_PINNED, false)
        )
    }
    val engineScope = rememberCoroutineScope()

    // ── BT tracker 订阅源 ──
    val scope = rememberCoroutineScope()
    var subscriptions by remember { mutableStateOf<List<BtSubscription>>(emptyList()) }
    var autoUpdateTrackers by remember { mutableStateOf(true) }
    var showAddSubscription by remember { mutableStateOf(false) }
    var refreshingAll by remember { mutableStateOf(false) }
    // 移除订阅源：二次确认后再真正删除
    var pendingRemoveSub by remember { mutableStateOf<BtSubscription?>(null) }

    fun reloadSubscriptions() {
        scope.launch { subscriptions = viewModel.fetchSubscriptions() }
    }
    LaunchedEffect(Unit) {
        autoUpdateTrackers = viewModel.fetchAutoUpdateTrackers()
        subscriptions = viewModel.fetchSubscriptions()
    }

    // ── BT 反吸血（配置由引擎持有：总开关 / 刷新周期 / IP 来源 / 客户端规则） ──
    // null = 引擎未连接或版本过旧（界面整块禁用并提示）
    var antiLeech by remember { mutableStateOf<AntiLeechConfig?>(null) }
    var antiLeechUnsupported by remember { mutableStateOf(false) }
    var showAddAntiLeechRule by remember { mutableStateOf(false) }
    var pendingRemoveAntiLeechRule by remember { mutableStateOf<AntiLeechRule?>(null) }

    fun reloadAntiLeech() {
        scope.launch {
            val cfg = viewModel.fetchAntiLeech()
            if (cfg == null) {
                antiLeechUnsupported = true
            } else {
                antiLeechUnsupported = false
                antiLeech = cfg
            }
        }
    }
    LaunchedEffect(Unit) { reloadAntiLeech() }

    /** 通用保存出口：成功后用引擎返回的完整配置刷新界面，失败提示并回读。 */
    fun applyAntiLeechResult(cfg: AntiLeechConfig?) {
        if (cfg != null) {
            antiLeech = cfg
        } else {
            Toast.makeText(context, context.getString(R.string.antileech_save_failed), Toast.LENGTH_SHORT).show()
            reloadAntiLeech()
        }
    }

    fun saveAntiLeechRules(rules: List<AntiLeechRule>) {
        scope.launch { applyAntiLeechResult(viewModel.saveAntiLeechRules(rules)) }
    }

    fun saveAntiLeechDimensions(dims: AntiLeechDimensions) {
        scope.launch { applyAntiLeechResult(viewModel.saveAntiLeechDimensions(dims)) }
    }

    fun saveAntiLeechToggle(enabled: Boolean) {
        scope.launch { applyAntiLeechResult(viewModel.saveAntiLeechToggle(enabled)) }
    }

    // ── 底部弹窗外壳：左返回 / 中标题；首页只列一级分类，点进去才显示该类设置项 ──
    // 下滑关闭照旧开着，只是阈值抬高了（见 [rememberSheetStateFirmDismiss]）——
    // 早先这一张被整段关掉过（"内容区不参与往下拽"），结果是"设置弹窗无法通过下移关闭"
    //（用户点名）。阈值那一套现在与历史弹窗**同一处出处**，不会再各写一份对不上。
    val sheetState = rememberSheetStateFirmDismiss()
    // 状态栏高度必须在弹窗外层取（弹窗内部读到的是被自身偏移扣过的值）
    val sheetTopGap = rememberSheetTopGap()
    // 当前展开的分类；null = 停在分类首页
    var category by remember { mutableStateOf<SettingsCategory?>(null) }
    // 先收起再回调关闭：直接置 false 会让弹窗"啪"地消失，没有下滑动画
    val dismissAnimated: () -> Unit = {
        scope.launch { sheetState.hide() }.invokeOnCompletion { onDismiss() }
    }

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        // 与顶部渐变遮罩同色：两者必须是同一个值，否则渐变起手处会露出色差。
        containerColor = MaterialTheme.colorScheme.surfaceContainerLow,
        // 弹窗顶部圆角：**必须显式传**（默认那档会跟着 theme.shapes 走成 16dp，
        // 在浅色下读成直角），见 [SheetShape] 的注释
        shape = SheetShape,
        // 顶部不画那条小横杆：标题行自带返回按钮，视觉更整
        dragHandle = null,
        // 顶部状态栏空间由 [SheetPanel] 统一预留；这里不再吃系统栏 inset，
        // 否则会把状态栏高度留两次。底部仍由内容末尾自己让开手势条（见 sheetBottomGap）。
        contentWindowInsets = { WindowInsets(0) }
    ) {
        SheetPanel(topGap = sheetTopGap) {
            // 顶栏浮在滚动内容之上：内容从下方滚过时，由一层**从面板色到透明的
            // 竖向渐变**柔和收掉，而不是在一条实心色带的硬边上被切断。
            // 滚动内容自己用 top padding 让出标题栏高度，停住时首项仍在标题栏下方。
            Box(modifier = Modifier.weight(1f)) {
                // 一级 ↔ 二级之间用横向滑动 + 淡入淡出过渡，而不是直接"跳"
                AnimatedContent(
                    targetState = category,
                    transitionSpec = {
                        // 进二级：新页自右滑入；回一级：新页自左滑入
                        val dir = if (targetState != null) 1 else -1
                        (slideInHorizontally(tween(260)) { w -> dir * w / 3 } + fadeIn(tween(260))) togetherWith
                            (slideOutHorizontally(tween(260)) { w -> -dir * w / 3 } + fadeOut(tween(180)))
                    },
                    label = "settings_category",
                    modifier = Modifier.fillMaxSize()
                ) { cat ->
                Column(
                    modifier = Modifier
                        .fillMaxSize()
                        .verticalScroll(rememberScrollState())
                        .padding(horizontal = 16.dp)
                        .padding(top = SettingsSheetHeaderHeight)
                ) {
                    if (cat == null) {
                        SettingsCategoryHome(
                            onPick = { category = it }
                        )
                        Spacer(Modifier.height(sheetBottomGap(12.dp)))
                    } else {
                        Spacer(Modifier.height(6.dp))

                        // ── 下载 ──
                        if (cat == SettingsCategory.Download) SettingsSection(stringResource(R.string.settings_download)) {
            // 保存目录：点击行选择新的持久保存目录；尾部保留复制按钮
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clickable {
                        val failure = try {
                            dirPicker.launch(downloadDirTreeUri(downloadDir))
                            null
                        } catch (e: Exception) {
                            e
                        }
                        if (failure != null) {
                            Toast.makeText(
                                context,
                                context.getString(
                                    R.string.file_picker_failed,
                                    failure.message ?: failure.javaClass.simpleName
                                ),
                                Toast.LENGTH_SHORT
                            ).show()
                        }
                    }
                    .padding(start = 16.dp, end = 6.dp, top = 9.dp, bottom = 9.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column(Modifier.weight(1f)) {
                    Text(
                        stringResource(R.string.settings_save_dir),
                        style = MaterialTheme.typography.bodyMedium,
                        fontWeight = FontWeight.Medium
                    )
                    Spacer(Modifier.height(3.dp))
                    Text(
                        downloadDir,
                        style = MaterialTheme.typography.bodySmall,
                        color = colorScheme.onSurfaceVariant,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }
                Spacer(Modifier.width(6.dp))
                IconButton(
                    onClick = {
                        clipboard.setText(AnnotatedString(downloadDir))
                        Toast.makeText(context, context.getString(R.string.copied_save_dir), Toast.LENGTH_SHORT).show()
                    },
                    modifier = Modifier.size(34.dp)
                ) {
                    Icon(
                        LerxuIcons.ContentCopy,
                        contentDescription = stringResource(R.string.copy),
                        modifier = Modifier.size(15.dp),
                        tint = colorScheme.onSurfaceVariant
                    )
                }
                Icon(
                    LerxuIcons.ChevronRight,
                    contentDescription = null,
                    modifier = Modifier.size(18.dp),
                    tint = colorScheme.onSurfaceVariant.copy(alpha = 0.6f)
                )
            }

            SettingsRowDivider()
            // 同时下载任务数：步进调节，运行中的引擎立即生效
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp, vertical = 9.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column(Modifier.weight(1f)) {
                    Text(
                        stringResource(R.string.max_concurrent),
                        style = MaterialTheme.typography.bodyMedium,
                        fontWeight = FontWeight.Medium
                    )
                    Text(
                        stringResource(R.string.max_concurrent_desc),
                        style = MaterialTheme.typography.bodySmall,
                        color = colorScheme.onSurfaceVariant,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }
                Stepper(
                    value = maxConcurrent,
                    onValueChange = {
                        maxConcurrent = it
                        prefs.edit().putInt("max_concurrent", it).apply()
                        viewModel.setMaxConcurrent(it)
                    }
                )
            }

            SettingsRowDivider()
            // 下载完成后自动分类：默认关闭，由引擎在任务完成收尾时按后缀移动文件
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp, vertical = 6.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column(Modifier.weight(1f)) {
                    Text(
                        stringResource(R.string.auto_categorize_files),
                        style = MaterialTheme.typography.bodyMedium,
                        fontWeight = FontWeight.Medium
                    )
                    Text(
                        stringResource(R.string.auto_categorize_files_desc),
                        style = MaterialTheme.typography.bodySmall,
                        color = colorScheme.onSurfaceVariant,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis
                    )
                }
                Switch(
                    checked = autoCategorizeFiles,
                    onCheckedChange = {
                        autoCategorizeFiles = it
                        viewModel.setAutoCategorizeFiles(it)
                    },
                    colors = lerxuSwitchColors()
                )
            }

            SettingsRowDivider()
            // 文件分类规则：与桌面端同款可编辑（文件夹名 + 扩展名），保存后立即下发给引擎
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clickable { showFileCategories = true }
                    .padding(horizontal = 16.dp, vertical = 11.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column(Modifier.weight(1f)) {
                    Text(
                        stringResource(R.string.file_categories_rules),
                        style = MaterialTheme.typography.bodyMedium,
                        fontWeight = FontWeight.Medium
                    )
                    Text(
                        stringResource(R.string.file_categories_count, fileCategories.size),
                        style = MaterialTheme.typography.bodySmall,
                        color = colorScheme.onSurfaceVariant,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }
                Icon(
                    LerxuIcons.ChevronRight,
                    contentDescription = null,
                    modifier = Modifier.size(18.dp),
                    tint = colorScheme.onSurfaceVariant.copy(alpha = 0.6f)
                )
            }

            SettingsRowDivider()
            // GitHub 加速：通过引擎内置镜像多源加速 GitHub 文件下载（默认开启）
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp, vertical = 6.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column(Modifier.weight(1f)) {
                    Text(
                        stringResource(R.string.settings_github_mirror),
                        style = MaterialTheme.typography.bodyMedium,
                        fontWeight = FontWeight.Medium
                    )
                    Text(
                        stringResource(R.string.settings_github_mirror_desc),
                        style = MaterialTheme.typography.bodySmall,
                        color = colorScheme.onSurfaceVariant,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis
                    )
                }
                Switch(
                    checked = githubMirror,
                    onCheckedChange = {
                        githubMirror = it
                        viewModel.setGithubMirror(it)
                    },
                    colors = lerxuSwitchColors()
                )
            }

            // GitHub 镜像站列表：与 BT 服务器一样支持增删，保存后立即下发给引擎
            SettingsRowDivider()
            Text(
                stringResource(R.string.settings_github_mirror_section),
                style = MaterialTheme.typography.labelMedium,
                color = colorScheme.onSurfaceVariant,
                modifier = Modifier.padding(start = 16.dp, top = 8.dp, bottom = 2.dp)
            )
            if (githubMirrors.isEmpty()) {
                Text(
                    stringResource(R.string.settings_github_mirror_empty),
                    style = MaterialTheme.typography.bodySmall,
                    color = colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp)
                )
            } else {
                githubMirrors.forEach { mirror ->
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(start = 16.dp, end = 4.dp, top = 4.dp, bottom = 4.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column(Modifier.weight(1f)) {
                            Text(
                                mirror,
                                style = MaterialTheme.typography.bodyMedium,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis
                            )
                            val (statusText, statusColor) = mirrorProbeStatusText(mirrorProbeStates[mirror])
                            Text(
                                statusText,
                                style = MaterialTheme.typography.bodySmall,
                                color = statusColor
                            )
                        }
                        TextButton(
                            onClick = { testGithubMirror(mirror) },
                            contentPadding = PaddingValues(horizontal = 8.dp, vertical = 0.dp)
                        ) {
                            Text(
                                stringResource(R.string.settings_github_mirror_test),
                                style = MaterialTheme.typography.labelMedium
                            )
                        }
                        IconButton(
                            onClick = {
                                applyGithubMirrors(githubMirrors.filterNot { it == mirror })
                                Toast.makeText(
                                    context,
                                    context.getString(R.string.settings_github_mirror_removed),
                                    Toast.LENGTH_SHORT
                                ).show()
                            },
                            modifier = Modifier.size(34.dp)
                        ) {
                            Icon(
                                LerxuIcons.Close,
                                contentDescription = stringResource(R.string.settings_github_mirror_remove),
                                modifier = Modifier.size(16.dp),
                                tint = colorScheme.onSurfaceVariant
                            )
                        }
                    }
                }
            }
            SettingsRowDivider()
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clickable { showAddGithubMirror = true }
                    .padding(horizontal = 16.dp, vertical = 11.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Icon(
                    LerxuIcons.Add,
                    contentDescription = null,
                    modifier = Modifier.size(18.dp),
                    tint = colorScheme.primary
                )
                Spacer(Modifier.width(8.dp))
                Text(
                    stringResource(R.string.settings_github_mirror_add),
                    style = MaterialTheme.typography.bodyMedium,
                    fontWeight = FontWeight.Medium,
                    color = colorScheme.primary
                )
            }

            SettingsRowDivider()
            // 单任务连接数：HTTP 分片参数，下载时生效
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp, vertical = 9.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column(Modifier.weight(1f)) {
                    Text(
                        stringResource(R.string.split_count),
                        style = MaterialTheme.typography.bodyMedium,
                        fontWeight = FontWeight.Medium
                    )
                    Text(
                        stringResource(R.string.split_count_desc),
                        style = MaterialTheme.typography.bodySmall,
                        color = colorScheme.onSurfaceVariant,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }
                Stepper(
                    value = split,
                    range = SPLIT_RANGE,
                    onValueChange = {
                        split = it
                        viewModel.setSplitConnections(it)
                    }
                )
            }

            SettingsRowDivider()
            // 单服务器连接数：与单任务连接数取较小值作为 HTTP 实际连接上限
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp, vertical = 9.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column(Modifier.weight(1f)) {
                    Text(
                        stringResource(R.string.per_server_connections),
                        style = MaterialTheme.typography.bodyMedium,
                        fontWeight = FontWeight.Medium
                    )
                    Text(
                        stringResource(R.string.per_server_connections_desc),
                        style = MaterialTheme.typography.bodySmall,
                        color = colorScheme.onSurfaceVariant,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }
                Stepper(
                    value = maxConnPerServer,
                    range = PER_SERVER_RANGE,
                    onValueChange = {
                        maxConnPerServer = it
                        viewModel.setMaxConnPerServer(it)
                    }
                )
            }

            SettingsRowDivider()
            // 全局下载限速：预设档位 + 末档"自定义"（点档位数值或选中自定义弹输入框），立即生效
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp, vertical = 9.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column(Modifier.weight(1f)) {
                    Text(
                        stringResource(R.string.dl_limit),
                        style = MaterialTheme.typography.bodyMedium,
                        fontWeight = FontWeight.Medium
                    )
                    Text(
                        stringResource(R.string.dl_limit_desc),
                        style = MaterialTheme.typography.bodySmall,
                        color = colorScheme.onSurfaceVariant,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }
                val dlPresets = dlLimitPresets()
                PresetCycler(
                    index = dlLimitIndex,
                    labels = dlPresets.map { it.label } + listOf(
                        dlCustomBytes?.let { formatBytes(it) + "/s" }
                            ?: stringResource(R.string.custom_value)
                    ),
                    onChange = {
                        if (it == DL_LIMIT_BYTES.size) {
                            showDlLimitDialog = true
                        } else {
                            dlLimitIndex = it
                            dlCustomBytes = null
                            viewModel.setOverallDownloadLimit(DL_LIMIT_BYTES[it])
                        }
                    },
                    onEdit = { showDlLimitDialog = true }
                )
            }

            SettingsRowDivider()
            // 全局上传限速：主要影响 BT 做种上传，立即生效
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp, vertical = 9.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column(Modifier.weight(1f)) {
                    Text(
                        stringResource(R.string.ul_limit),
                        style = MaterialTheme.typography.bodyMedium,
                        fontWeight = FontWeight.Medium
                    )
                    Text(
                        stringResource(R.string.ul_limit_desc),
                        style = MaterialTheme.typography.bodySmall,
                        color = colorScheme.onSurfaceVariant,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }
                val ulPresets = dlLimitPresets()
                PresetCycler(
                    index = ulLimitIndex,
                    labels = ulPresets.map { it.label } + listOf(
                        ulCustomBytes?.let { formatBytes(it) + "/s" }
                            ?: stringResource(R.string.custom_value)
                    ),
                    onChange = {
                        if (it == DL_LIMIT_BYTES.size) {
                            showUlLimitDialog = true
                        } else {
                            ulLimitIndex = it
                            ulCustomBytes = null
                            viewModel.setOverallUploadLimit(DL_LIMIT_BYTES[it])
                        }
                    },
                    onEdit = { showUlLimitDialog = true }
                )
            }
        }

        // ── BitTorrent ──
        if (cat == SettingsCategory.Bt) SettingsSection(stringResource(R.string.settings_bt_section)) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp, vertical = 9.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column(Modifier.weight(1f)) {
                    Text(
                        stringResource(R.string.bt_max_peers),
                        style = MaterialTheme.typography.bodyMedium,
                        fontWeight = FontWeight.Medium
                    )
                    Text(
                        stringResource(R.string.bt_max_peers_desc),
                        style = MaterialTheme.typography.bodySmall,
                        color = colorScheme.onSurfaceVariant,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }
                Stepper(
                    value = btMaxPeers,
                    range = BT_PEERS_RANGE,
                    step = 5,
                    onValueChange = {
                        btMaxPeers = it
                        viewModel.setBtMaxPeers(it)
                    }
                )
            }

            SettingsRowDivider()
            // 智能连接调度：按吞吐边际收益动态增减节点连接
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp, vertical = 6.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column(Modifier.weight(1f)) {
                    Text(
                        stringResource(R.string.bt_adaptive),
                        style = MaterialTheme.typography.bodyMedium,
                        fontWeight = FontWeight.Medium
                    )
                    Text(
                        stringResource(R.string.bt_adaptive_desc),
                        style = MaterialTheme.typography.bodySmall,
                        color = colorScheme.onSurfaceVariant,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }
                Switch(
                    checked = btAdaptive,
                    onCheckedChange = {
                        btAdaptive = it
                        viewModel.setBtAdaptive(it)
                    },
                    colors = lerxuSwitchColors()
                )
            }

            SettingsRowDivider()
            // BT 加密：立即热下发到活动 BT 引擎
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp, vertical = 9.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column(Modifier.weight(1f)) {
                    Text(
                        stringResource(R.string.bt_encryption),
                        style = MaterialTheme.typography.bodyMedium,
                        fontWeight = FontWeight.Medium
                    )
                    Text(
                        stringResource(R.string.bt_encryption_desc),
                        style = MaterialTheme.typography.bodySmall,
                        color = colorScheme.onSurfaceVariant,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }
                PresetCycler(
                    index = btEncryptionIndex,
                    labels = listOf(
                        stringResource(R.string.bt_encryption_adaptive),
                        stringResource(R.string.bt_encryption_force),
                        stringResource(R.string.bt_encryption_plain)
                    ),
                    onChange = {
                        btEncryptionIndex = it
                        viewModel.setBtEncryption(ENCRYPTION_VALUES[it])
                    }
                )
            }

            SettingsRowDivider()
            // 传输协议：立即热下发到活动 BT 引擎
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp, vertical = 9.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column(Modifier.weight(1f)) {
                    Text(
                        stringResource(R.string.bt_protocol),
                        style = MaterialTheme.typography.bodyMedium,
                        fontWeight = FontWeight.Medium
                    )
                    Text(
                        stringResource(R.string.bt_protocol_desc),
                        style = MaterialTheme.typography.bodySmall,
                        color = colorScheme.onSurfaceVariant,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }
                PresetCycler(
                    index = btProtocolIndex,
                    labels = listOf(
                        stringResource(R.string.bt_protocol_tcp_utp),
                        stringResource(R.string.bt_protocol_tcp),
                        stringResource(R.string.bt_protocol_utp)
                    ),
                    onChange = {
                        btProtocolIndex = it
                        viewModel.setBtProtocol(PROTOCOL_VALUES[it])
                    }
                )
            }

            SettingsRowDivider()
            // 完成后自动做种
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp, vertical = 6.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column(Modifier.weight(1f)) {
                    Text(
                        stringResource(R.string.bt_seed_mode),
                        style = MaterialTheme.typography.bodyMedium,
                        fontWeight = FontWeight.Medium
                    )
                    Text(
                        stringResource(R.string.bt_seed_mode_desc),
                        style = MaterialTheme.typography.bodySmall,
                        color = colorScheme.onSurfaceVariant,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }
                Switch(
                    checked = btSeedMode,
                    onCheckedChange = {
                        btSeedMode = it
                        viewModel.setBtSeedMode(it)
                    },
                    colors = lerxuSwitchColors()
                )
            }

            SettingsRowDivider()
            // 停止做种分享率（0 = 不限）
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp, vertical = 9.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column(Modifier.weight(1f)) {
                    Text(
                        stringResource(R.string.bt_seed_ratio),
                        style = MaterialTheme.typography.bodyMedium,
                        fontWeight = FontWeight.Medium
                    )
                    Text(
                        stringResource(R.string.bt_seed_ratio_desc),
                        style = MaterialTheme.typography.bodySmall,
                        color = colorScheme.onSurfaceVariant,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }
                PresetCycler(
                    index = btSeedRatioIndex,
                    labels = listOf(
                        stringResource(R.string.seed_ratio_unlimited),
                        "0.5×", "1.0×", "2.0×", "3.0×"
                    ),
                    onChange = {
                        btSeedRatioIndex = it
                        viewModel.setBtSeedRatio(SEED_RATIOS[it])
                    }
                )
            }

            SettingsRowDivider()
            // 暂停/停止做种后的行为（与桌面端 stop-seeding-action 对齐）
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp, vertical = 9.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column(Modifier.weight(1f)) {
                    Text(
                        stringResource(R.string.stop_seeding_action),
                        style = MaterialTheme.typography.bodyMedium,
                        fontWeight = FontWeight.Medium
                    )
                    Text(
                        stringResource(R.string.stop_seeding_action_desc),
                        style = MaterialTheme.typography.bodySmall,
                        color = colorScheme.onSurfaceVariant,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }
                PresetCycler(
                    index = if (stopSeedingAction == "complete") 1 else 0,
                    labels = listOf(
                        stringResource(R.string.stop_seeding_action_pause),
                        stringResource(R.string.stop_seeding_action_complete)
                    ),
                    onChange = {
                        val next = if (it == 1) "complete" else "pause"
                        stopSeedingAction = next
                        viewModel.setStopSeedingAction(next)
                    }
                )
            }

            SettingsRowDivider()
            // BT 监听端口：点击弹输入对话框；新建 BT 任务时生效
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clickable { showBtPortDialog = true }
                    .padding(horizontal = 16.dp, vertical = 9.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column(Modifier.weight(1f)) {
                    Text(
                        stringResource(R.string.bt_listen_port),
                        style = MaterialTheme.typography.bodyMedium,
                        fontWeight = FontWeight.Medium
                    )
                    Text(
                        stringResource(R.string.bt_listen_port_desc),
                        style = MaterialTheme.typography.bodySmall,
                        color = colorScheme.onSurfaceVariant,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }
                Text(
                    text = if (btListenPort == 0) stringResource(R.string.port_random) else btListenPort.toString(),
                    style = MaterialTheme.typography.bodyMedium,
                    color = colorScheme.onSurfaceVariant
                )
            }

            SettingsRowDivider()
            // DHT 监听端口：点击弹输入对话框
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clickable { showDhtPortDialog = true }
                    .padding(horizontal = 16.dp, vertical = 9.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column(Modifier.weight(1f)) {
                    Text(
                        stringResource(R.string.dht_listen_port),
                        style = MaterialTheme.typography.bodyMedium,
                        fontWeight = FontWeight.Medium
                    )
                    Text(
                        stringResource(R.string.dht_listen_port_desc),
                        style = MaterialTheme.typography.bodySmall,
                        color = colorScheme.onSurfaceVariant,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }
                Text(
                    text = if (dhtListenPort == 0) stringResource(R.string.port_random) else dhtListenPort.toString(),
                    style = MaterialTheme.typography.bodyMedium,
                    color = colorScheme.onSurfaceVariant
                )
            }

            SettingsRowDivider()
            // 本地节点发现（LSD 组播）：无需 tracker 即可发现同一局域网内的节点
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp, vertical = 6.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column(Modifier.weight(1f)) {
                    Text(
                        stringResource(R.string.bt_enable_lpd),
                        style = MaterialTheme.typography.bodyMedium,
                        fontWeight = FontWeight.Medium
                    )
                    Text(
                        stringResource(R.string.bt_enable_lpd_desc),
                        style = MaterialTheme.typography.bodySmall,
                        color = colorScheme.onSurfaceVariant,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }
                Switch(
                    checked = btEnableLpd,
                    onCheckedChange = {
                        btEnableLpd = it
                        viewModel.setBtEnableLpd(it)
                    },
                    colors = lerxuSwitchColors()
                )
            }

            SettingsRowDivider()
            // 端口映射（UPnP/NAT-PMP）：自动在路由器上建立映射以提升可连接性
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp, vertical = 6.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column(Modifier.weight(1f)) {
                    Text(
                        stringResource(R.string.bt_port_mapping),
                        style = MaterialTheme.typography.bodyMedium,
                        fontWeight = FontWeight.Medium
                    )
                    Text(
                        stringResource(R.string.bt_port_mapping_desc),
                        style = MaterialTheme.typography.bodySmall,
                        color = colorScheme.onSurfaceVariant,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }
                Switch(
                    checked = btPortMapping,
                    onCheckedChange = {
                        btPortMapping = it
                        viewModel.setBtPortMapping(it)
                    },
                    colors = lerxuSwitchColors()
                )
            }
        }

        // ── BT 服务器（tracker 订阅源） ──
        if (cat == SettingsCategory.Bt) SettingsSection(stringResource(R.string.settings_bt_servers)) {
            // 自动更新开关
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp, vertical = 6.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column(Modifier.weight(1f)) {
                    Text(
                        stringResource(R.string.auto_update_subscriptions),
                        style = MaterialTheme.typography.bodyMedium,
                        fontWeight = FontWeight.Medium
                    )
                    Text(
                        stringResource(R.string.auto_update_subscriptions_desc),
                        style = MaterialTheme.typography.bodySmall,
                        color = colorScheme.onSurfaceVariant,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }
                Switch(
                    checked = autoUpdateTrackers,
                    onCheckedChange = {
                        autoUpdateTrackers = it
                        scope.launch { viewModel.setAutoUpdateTrackers(it) }
                    },
                    colors = lerxuSwitchColors()
                )
            }

            SettingsRowDivider()
            // 全部刷新
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp, vertical = 6.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column(Modifier.weight(1f)) {
                    Text(
                        stringResource(R.string.refresh_all_subscriptions),
                        style = MaterialTheme.typography.bodyMedium,
                        fontWeight = FontWeight.Medium
                    )
                    Text(
                        if (refreshingAll) stringResource(R.string.refreshing_subscriptions) else stringResource(R.string.refresh_subscriptions_desc),
                        style = MaterialTheme.typography.bodySmall,
                        color = colorScheme.onSurfaceVariant,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }
                TextButton(
                    onClick = {
                        refreshingAll = true
                        scope.launch {
                            val n = viewModel.refreshAllSubscriptions()
                            reloadSubscriptions()
                            refreshingAll = false
                            Toast.makeText(
                                context,
                                if (n != null) context.getString(R.string.trackers_updated, n) else context.getString(R.string.refresh_failed),
                                Toast.LENGTH_SHORT
                            ).show()
                        }
                    },
                    enabled = !refreshingAll
                ) {
                    Text(stringResource(R.string.refresh), color = colorScheme.primary)
                }
            }

            // 订阅源列表
            subscriptions.forEach { sub ->
                SubscriptionRow(
                    sub = sub,
                    onToggle = {
                        // 先乐观更新 UI，再同步引擎
                        subscriptions = subscriptions.map {
                            if (it.id == sub.id) it.copy(enabled = !sub.enabled) else it
                        }
                        scope.launch { viewModel.toggleSubscription(sub.id) }
                    },
                    onRefresh = {
                        scope.launch {
                            viewModel.refreshSubscription(sub.id)
                            reloadSubscriptions()
                        }
                    },
                    onRemove = {
                        // 先弹移除确认，不直接删
                        pendingRemoveSub = sub
                    }
                )
            }

            SettingsRowDivider()
            // 添加订阅源
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clickable { showAddSubscription = true }
                    .padding(horizontal = 16.dp, vertical = 11.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Icon(
                    LerxuIcons.Add,
                    contentDescription = null,
                    modifier = Modifier.size(18.dp),
                    tint = colorScheme.primary
                )
                Spacer(Modifier.width(8.dp))
                Text(
                    stringResource(R.string.add_subscription),
                    style = MaterialTheme.typography.bodyMedium,
                    fontWeight = FontWeight.Medium,
                    color = colorScheme.primary
                )
            }
        }

        // ── BT 反吸血：**实时行为检测**，命中即封（2026-12-13 起没有 IP 订阅源） ──
        // 原来的「订阅 IP 区间 + 客户端规则」整块删掉：预设名单会把整段正常 IP 一起
        // 拒掉（用户实测 13MB/s → 2MB/s）。现在只按这一轮观测到的行为判四个维度，
        // 每个维度独立开关，引擎每 15s 扫一次，命中直接封禁并在节点表里给出原因。
        if (cat == SettingsCategory.Bt) SettingsSection(stringResource(R.string.settings_antileech)) {
            val cfg = antiLeech
            if (antiLeechUnsupported || cfg == null) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 16.dp, vertical = 11.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text(
                        stringResource(R.string.antileech_unsupported),
                        style = MaterialTheme.typography.bodySmall,
                        color = colorScheme.onSurfaceVariant,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }
            } else {
                @Composable
                fun SwitchRow(
                    title: String,
                    desc: String,
                    checked: Boolean,
                    onCheckedChange: (Boolean) -> Unit
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 16.dp, vertical = 6.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column(Modifier.weight(1f)) {
                            Text(
                                title,
                                style = MaterialTheme.typography.bodyMedium,
                                fontWeight = FontWeight.Medium
                            )
                            Text(
                                desc,
                                style = MaterialTheme.typography.bodySmall,
                                color = colorScheme.onSurfaceVariant,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis
                            )
                        }
                        Switch(
                            checked = checked,
                            onCheckedChange = onCheckedChange,
                            colors = lerxuSwitchColors()
                        )
                    }
                }

                val dims = cfg.dimensions
                SwitchRow(
                    title = stringResource(R.string.antileech_dim_leech),
                    desc = stringResource(R.string.antileech_dim_leech_desc),
                    checked = dims.leech
                ) { saveAntiLeechDimensions(dims.copy(leech = it)) }
                SettingsRowDivider()
                SwitchRow(
                    title = stringResource(R.string.antileech_dim_dead),
                    desc = stringResource(R.string.antileech_dim_dead_desc),
                    checked = dims.dead
                ) { saveAntiLeechDimensions(dims.copy(dead = it)) }
                SettingsRowDivider()
                SwitchRow(
                    title = stringResource(R.string.antileech_dim_flood),
                    desc = stringResource(R.string.antileech_dim_flood_desc),
                    checked = dims.flood
                ) { saveAntiLeechDimensions(dims.copy(flood = it)) }
                SettingsRowDivider()
                SwitchRow(
                    title = stringResource(R.string.antileech_dim_dial),
                    desc = stringResource(R.string.antileech_dim_dial_desc),
                    checked = dims.dial
                ) { saveAntiLeechDimensions(dims.copy(dial = it)) }

                // ── 客户端规则：**默认一条都没有**，用户自己加了才拦截 ──
                SettingsRowDivider()
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 16.dp, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Column(Modifier.weight(1f)) {
                        Text(
                            stringResource(R.string.antileech_rules),
                            style = MaterialTheme.typography.bodyMedium,
                            fontWeight = FontWeight.Medium
                        )
                        Text(
                            stringResource(R.string.antileech_rules_desc),
                            style = MaterialTheme.typography.bodySmall,
                            color = colorScheme.onSurfaceVariant,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                    }
                }
                if (cfg.rules.isEmpty()) {
                    Text(
                        stringResource(R.string.antileech_rules_empty),
                        style = MaterialTheme.typography.bodySmall,
                        color = colorScheme.onSurfaceVariant,
                        modifier = Modifier.padding(horizontal = 16.dp, vertical = 4.dp)
                    )
                }
                cfg.rules.forEach { rule ->
                    AntiLeechRuleRow(
                        rule = rule,
                        onToggle = {
                            saveAntiLeechRules(
                                cfg.rules.map {
                                    if (it.target == rule.target && it.pattern == rule.pattern) {
                                        it.copy(enabled = !it.enabled)
                                    } else {
                                        it
                                    }
                                }
                            )
                        },
                        onRemove = { pendingRemoveAntiLeechRule = rule }
                    )
                }
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clickable { showAddAntiLeechRule = true }
                        .padding(horizontal = 16.dp, vertical = 10.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Icon(
                        LerxuIcons.Add,
                        contentDescription = null,
                        modifier = Modifier.size(18.dp),
                        tint = colorScheme.primary
                    )
                    Spacer(Modifier.width(8.dp))
                    Text(
                        stringResource(R.string.antileech_add_rule),
                        style = MaterialTheme.typography.bodyMedium,
                        fontWeight = FontWeight.Medium,
                        color = colorScheme.primary
                    )
                }
            }
        }

        // ── 权限：引导时未授予也能在这里补授 ──
        if (cat == SettingsCategory.General) SettingsSection(stringResource(R.string.settings_permissions)) {
            PermissionSettingsRow(
                title = stringResource(R.string.onboarding_permission_storage_title),
                granted = hasStoragePermission,
                onClick = {
                    runCatching {
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                            openAllFilesAccessPage(context)
                        } else {
                            storagePermissionLauncher.launch(
                                android.Manifest.permission.WRITE_EXTERNAL_STORAGE
                            )
                        }
                    }
                }
            )
            SettingsRowDivider()
            // 通知权限是 API 33+ 才有的运行时权限；更早的系统默认有权限，不显示这一行
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                PermissionSettingsRow(
                    title = stringResource(R.string.onboarding_permission_notification_title),
                    granted = hasNotificationPermission,
                    onClick = { openNotificationSettingsPage(context) }
                )
            }
            SettingsRowDivider()
            // 灭屏继续下载：前台服务 + CPU/Wi-Fi 锁已经覆盖常规场景，但 Doze 会把这两把锁
            // 一起挂起，只有进了电池优化白名单的应用才不受限。这一条只能用户去系统里点头。
            PermissionSettingsRow(
                title = stringResource(R.string.settings_keep_download_title),
                granted = hasBatteryExemption,
                grantedText = stringResource(R.string.settings_keep_download_granted),
                notGrantedText = stringResource(R.string.settings_keep_download_not_granted),
                onClick = { DownloadKeepAlive.requestIgnoreBatteryOptimizations(context) }
            )
        }

        // ── 启动：默认入口（下载器 / 浏览器）直接铺开选 ──
        // 原来是"点一行 → 弹二级弹窗选"，用户 2026-12-10 要求全部改成个性外观里主题那样：
        // 展开、直接选中，只是左侧不带图标。
        if (cat == SettingsCategory.General) SettingsSection(stringResource(R.string.settings_section_start)) {
            StartPage.entries.forEachIndexed { index, page ->
                if (index > 0) SettingsRowDivider(start = 16.dp)
                PickerRow(
                    selected = page == startPage,
                    onClick = {
                        if (page != startPage) {
                            startPage = page
                            StartPagePrefs.write(context, page)
                        }
                    },
                    title = startPageLabel(page)
                )
            }
        }

        // ── 浏览器 ──
        if (cat == SettingsCategory.Browser) SettingsSection(stringResource(R.string.settings_browser)) {
            // 自动拦截广告：**默认开**。开关只改这一件事——拦网络 + 隐藏广告位
            //（见 AdBlocker），不碰页面自己的内容
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp, vertical = 6.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column(Modifier.weight(1f)) {
                    Text(
                        stringResource(R.string.settings_ad_block),
                        style = MaterialTheme.typography.bodyMedium,
                        fontWeight = FontWeight.Medium
                    )
                    Text(
                        stringResource(R.string.settings_ad_block_desc),
                        style = MaterialTheme.typography.bodySmall,
                        color = colorScheme.onSurfaceVariant,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }
                Switch(
                    checked = adBlock,
                    onCheckedChange = onAdBlockChange,
                    colors = lerxuSwitchColors()
                )
            }
        }

        // ── 外观：主题 / 语言都**默认铺开**，点一行即生效 ──
        // 用户点名："它们俩应该在默认就是展开的状态，可以直接选择，而不是再点击一下才进入选择"。
        if (cat == SettingsCategory.Appearance) {
            SettingsSection(stringResource(R.string.theme)) {
                THEME_OPTIONS.forEachIndexed { index, option ->
                    // 分隔线让开图标那一列：16 行内边距 + 26 色块 + 16 间隙 = 58
                    if (index > 0) SettingsRowDivider(start = 58.dp)
                    PickerRow(
                        selected = option.key == themePref,
                        onClick = { if (option.key != themePref) onThemeChange(option.key) },
                        leading = { ThemeSwatch(option.key) },
                        title = themeLabel(option.key)
                    )
                }
            }
            SettingsSection(stringResource(R.string.settings_language)) {
                LANGUAGE_OPTIONS.forEachIndexed { index, option ->
                    if (index > 0) SettingsRowDivider(start = 58.dp)
                    PickerRow(
                        selected = option.tag == currentLanguage ||
                            (currentLanguage.isEmpty() && option.tag == "system"),
                        onClick = {
                            val tag = if (option.tag == "system") "" else option.tag
                            if (tag != currentLanguage) onLanguageChange(tag)
                        },
                        leading = { LanguageBadge(option.glyph) },
                        title = if (option.tag == "system") {
                            stringResource(R.string.language_follow_system)
                        } else {
                            option.name
                        },
                        subtitle = languageDisplayName(option.tag)
                    )
                }
            }
        }

        // ── 浏览器：搜索引擎直接铺开（跟随网络自动 / 各引擎） ──
        // 原来点一行弹二级弹窗，现按"主题"那套展开直选，左侧不带图标（用户 2026-12-10）。
        if (cat == SettingsCategory.Browser) SettingsSection(stringResource(R.string.browser_engine_title)) {
            // 「跟随网络自动选择」是一个可选项：选它即清掉手动标记并按当前网络重选一次
            PickerRow(
                selected = !enginePinned,
                onClick = {
                    if (enginePinned) {
                        SearchEngineDetector.clearPinned(context)
                        enginePinned = false
                        engineScope.launch {
                            onSearchEngineChange(SearchEngineDetector.ensureInitialized(context))
                        }
                    }
                },
                title = stringResource(R.string.browser_engine_auto),
                // 跟随网络时把"当前落到哪一家"写在副标题里（原来弹窗里那一行说明）
                subtitle = if (!enginePinned) {
                    stringResource(
                        R.string.browser_engine_auto_on,
                        SearchEngines.byKey(searchEngineKey).name
                    )
                } else {
                    null
                }
            )
            SearchEngines.all.forEach { engine ->
                SettingsRowDivider(start = 16.dp)
                PickerRow(
                    selected = enginePinned && engine.key == searchEngineKey,
                    onClick = {
                        if (!(enginePinned && engine.key == searchEngineKey)) {
                            SearchEngineDetector.setEngine(context, engine.key, pinned = true)
                            enginePinned = true
                            onSearchEngineChange(engine.key)
                        }
                    },
                    title = engine.name
                )
            }
        }

        // ── 维护 ──
        if (cat == SettingsCategory.General) SettingsSection(stringResource(R.string.settings_maintenance)) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clickable { showPurgeConfirm = true }
                    .padding(horizontal = 16.dp, vertical = 11.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column(Modifier.weight(1f)) {
                    Text(
                        stringResource(R.string.purge_task_records),
                        style = MaterialTheme.typography.bodyMedium,
                        fontWeight = FontWeight.Medium
                    )
                    Text(
                        stringResource(R.string.purge_task_records_desc),
                        style = MaterialTheme.typography.bodySmall,
                        color = colorScheme.onSurfaceVariant,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }
                Icon(
                    LerxuIcons.ChevronRight,
                    contentDescription = null,
                    modifier = Modifier.size(18.dp),
                    tint = colorScheme.onSurfaceVariant.copy(alpha = 0.6f)
                )
            }
        }

        // ── 更新渠道：直接铺开选（稳定 / 测试 / 全部） ──
        // 原来点一行弹二级弹窗，现按"主题"那套展开直选，左侧不带图标（用户 2026-12-10）。
        // 切换后立即按新渠道重新检查（与桌面端一致）。
        if (cat == SettingsCategory.About) SettingsSection(
            title = stringResource(R.string.update_channel)
            // 不再挂副标题（用户 2026-12-10："更新渠道就没必要显示副标题了"）
        ) {
            val channels = listOf(
                ReleaseChannel.STABLE,
                ReleaseChannel.BETA,
                ReleaseChannel.ALL
            )
            channels.forEachIndexed { index, channel ->
                if (index > 0) SettingsRowDivider(start = 16.dp)
                PickerRow(
                    selected = channel == updateChannel,
                    onClick = {
                        if (channel != updateChannel) {
                            updateChannel = channel
                            UpdateManager.setChannel(context, channel)
                        }
                    },
                    title = channelLabel(channel)
                )
            }
        }

        // ── 关于 ──
        if (cat == SettingsCategory.About) SettingsSection(stringResource(R.string.settings_about)) {
            // 自动检测更新开关（启动时检查 GitHub Releases）
            //
            // 上 8 / 下 6 是**故意不对称**的（用户 2026-12-04："关于卡片首个选项，它的上间距
            // 没有跟下间距统一"）：带 Switch 的行一律 6dp（开关自带 48dp 的触摸盒，两侧本来
            // 就有视觉余量，写 11 会把这行撑得比邻居高出一截）；但这一行是**卡片首行**，
            // 6dp 会让它贴着卡片顶边，而同一张卡片最后一行是 11dp —— 卡片上下的留白一头紧
            // 一头松。
            //
            // 8dp 是**量出来的**，不是拍的：末行那 11dp 里约有 3dp 被 12sp 的行高吃掉
            //（字身顶不到行盒顶），所以它在卡片底边留下的可见空白只有 8dp 左右；
            // 首行按 bodyMedium 的 20dp 行高、字身几乎顶到行盒顶，写 8dp 之后
            // 卡片顶边的可见空白与底边相等（截图逐像素量过：29px ⇄ 21px → 21px ⇄ 21px）。
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(start = 16.dp, end = 16.dp, top = 8.dp, bottom = 6.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column(Modifier.weight(1f)) {
                    Text(
                        stringResource(R.string.auto_update_check),
                        style = MaterialTheme.typography.bodyMedium,
                        fontWeight = FontWeight.Medium
                    )
                    Text(
                        stringResource(R.string.auto_update_check_desc),
                        style = MaterialTheme.typography.bodySmall,
                        color = colorScheme.onSurfaceVariant,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }
                Switch(
                    checked = autoUpdateCheck,
                    onCheckedChange = {
                        autoUpdateCheck = it
                        prefs.edit().putBoolean("auto_update_check", it).apply()
                    },
                    colors = lerxuSwitchColors()
                )
            }

            SettingsRowDivider()
            // ── 设为默认浏览器 ──
            // 默认关闭：开关状态**直接读系统**（我们现在是不是默认浏览器），不另存偏好 ——
            // 存一份自己的布尔值只会在用户在系统设置里改动后与事实不一致。
            // 角色机制是 API 29+ 才有的；更低的系统上这行不出现。
            val roleManager = remember {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    context.getSystemService(android.app.role.RoleManager::class.java)
                } else {
                    null
                }
            }
            val roleAvailable =
                roleManager?.isRoleAvailable(android.app.role.RoleManager.ROLE_BROWSER) == true
            var isDefaultBrowser by remember { mutableStateOf(isDefaultBrowserApp(context)) }
            // 回到前台重读：用户可能在系统"默认应用"里改过（应用内撤销不了这个角色）
            val lifecycleOwner = androidx.lifecycle.compose.LocalLifecycleOwner.current
            DisposableEffect(lifecycleOwner) {
                val observer = LifecycleEventObserver { _, event ->
                    if (event == Lifecycle.Event.ON_RESUME) {
                        isDefaultBrowser = isDefaultBrowserApp(context)
                    }
                }
                lifecycleOwner.lifecycle.addObserver(observer)
                onDispose { lifecycleOwner.lifecycle.removeObserver(observer) }
            }
            val roleLauncher = rememberLauncherForActivityResult(
                ActivityResultContracts.StartActivityForResult()
            ) { isDefaultBrowser = isDefaultBrowserApp(context) }
            if (roleAvailable) {
                // 整行可点 = 和开关同一个动作：只让那枚小开关可点的话，用户点文字
                // 会"没反应"（用户点名的现象）
                fun requestDefaultBrowser(want: Boolean) {
                    if (want) {
                        // 交给系统弹它自己的确认框（这是唯一的授予途径）。
                        // 拉不起来（个别系统没有这个界面 / 被裁剪）时退回系统设置页 ——
                        // 至少让用户看到"去了某个地方"，而不是点了毫无动静
                        val launched = runCatching {
                            roleLauncher.launch(
                                roleManager!!.createRequestRoleIntent(
                                    android.app.role.RoleManager.ROLE_BROWSER
                                )
                            )
                        }.isSuccess
                        if (!launched) openDefaultAppsSettings(context)
                    } else {
                        // 角色只能由系统收回：把用户送到"默认应用"页面自己改
                        openDefaultAppsSettings(context)
                    }
                }
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clickable { requestDefaultBrowser(!isDefaultBrowser) }
                        .padding(horizontal = 16.dp, vertical = 6.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Column(Modifier.weight(1f)) {
                        Text(
                            stringResource(R.string.default_browser_title),
                            style = MaterialTheme.typography.bodyMedium,
                            fontWeight = FontWeight.Medium
                        )
                        Text(
                            stringResource(R.string.default_browser_desc),
                            style = MaterialTheme.typography.bodySmall,
                            color = colorScheme.onSurfaceVariant,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                    }
                    Switch(
                        checked = isDefaultBrowser,
                        onCheckedChange = { want -> requestDefaultBrowser(want) },
                        colors = lerxuSwitchColors()
                    )
                }

            }
            SettingsRowDivider()
            // 手动检查更新
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clickable(enabled = !checkingUpdate) { checkingUpdate = true }
                    .padding(horizontal = 16.dp, vertical = 11.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column(Modifier.weight(1f)) {
                    Text(
                        stringResource(R.string.check_update_now),
                        style = MaterialTheme.typography.bodyMedium,
                        fontWeight = FontWeight.Medium
                    )
                    Text(
                        if (checkingUpdate) stringResource(R.string.update_checking)
                        else stringResource(R.string.check_update_now_desc),
                        style = MaterialTheme.typography.bodySmall,
                        color = colorScheme.onSurfaceVariant,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }
                Icon(
                    LerxuIcons.ChevronRight,
                    contentDescription = null,
                    modifier = Modifier.size(18.dp),
                    tint = colorScheme.onSurfaceVariant.copy(alpha = 0.6f)
                )
            }

        }

        // ── 版本信息：独立分组，不再混在「关于」设置里 ──
        if (cat == SettingsCategory.About) SettingsSection(stringResource(R.string.settings_version_info)) {
            SettingsInfoRow(stringResource(R.string.about_version), BuildConfig.VERSION_NAME)
            SettingsRowDivider()
            SettingsInfoRow(
                stringResource(R.string.about_engine),
                engineVersion?.let { "${it.name} v${it.version}" } ?: "—"
            )
        }

                        Spacer(Modifier.height(sheetBottomGap(12.dp)))
                    }
                }
                }

                // 顶栏渐变遮罩：与弹窗容器同色起手，到底部淡成透明；只画不拦触摸。
                val sheetContainer = MaterialTheme.colorScheme.surfaceContainerLow
                Box(
                    modifier = Modifier
                        .align(Alignment.TopCenter)
                        .fillMaxWidth()
                        .height(SettingsSheetHeaderHeight)
                        .background(
                            Brush.verticalGradient(
                                0.00f to sheetContainer,
                                0.62f to sheetContainer,
                                1.00f to Color.Transparent
                            )
                        )
                )
                SettingsSheetHeader(
                    title = category?.let { stringResource(it.titleRes) } ?: stringResource(R.string.settings),
                    onBack = {
                        // 分类里：返回上一级（回分类首页）；首页：关闭弹窗
                        if (category != null) category = null else dismissAnimated()
                    }
                )
            }
        }
    }

    // 自动分类规则编辑弹窗
    if (showFileCategories) {
        FileCategoriesDialog(
            initial = fileCategories,
            onDismiss = { showFileCategories = false },
            onConfirm = { rules: List<FileCategoryRule> ->
                fileCategories = rules
                showFileCategories = false
                viewModel.setFileCategories(rules)
                Toast.makeText(context, context.getString(R.string.file_categories_saved), Toast.LENGTH_SHORT).show()
            }
        )
    }

    // 清除任务记录：二次确认
    if (showPurgeConfirm) {
        SimpleConfirmDialog(
            title = stringResource(R.string.purge_confirm_title),
            message = stringResource(R.string.purge_confirm_msg),
            confirmLabel = stringResource(R.string.purge_confirm_label),
            onConfirm = {
                showPurgeConfirm = false
                viewModel.purgeResults()
                Toast.makeText(context, context.getString(R.string.purge_done), Toast.LENGTH_SHORT).show()
            },
            onDismiss = { showPurgeConfirm = false }
        )
    }

    // 移除订阅源：二次确认
    pendingRemoveSub?.let { sub ->
        SimpleConfirmDialog(
            title = stringResource(R.string.remove_sub_confirm_title),
            message = stringResource(R.string.remove_sub_confirm_msg, sub.name.ifBlank { stringResource(R.string.subscription_default_name) }),
            confirmLabel = stringResource(R.string.remove_subscription),
            onConfirm = {
                pendingRemoveSub = null
                subscriptions = subscriptions.filterNot { it.id == sub.id }
                scope.launch { viewModel.removeSubscription(sub.id) }
            },
            onDismiss = { pendingRemoveSub = null }
        )
    }

    // 自定义下载限速：确认后如命中预设则回到预设档，否则停在自定义档
    if (showDlLimitDialog) {
        LimitInputDialog(
            initialBytes = dlCustomBytes ?: DL_LIMIT_BYTES.getOrElse(dlLimitIndex) { 0L },
            onConfirm = { bytes ->
                showDlLimitDialog = false
                val preset = DL_LIMIT_BYTES.indexOf(bytes)
                if (preset >= 0) {
                    dlLimitIndex = preset
                    dlCustomBytes = null
                } else {
                    dlLimitIndex = DL_LIMIT_BYTES.size
                    dlCustomBytes = bytes
                }
                viewModel.setOverallDownloadLimit(bytes)
            },
            onDismiss = { showDlLimitDialog = false }
        )
    }

    // 自定义上传限速
    if (showUlLimitDialog) {
        LimitInputDialog(
            initialBytes = ulCustomBytes ?: DL_LIMIT_BYTES.getOrElse(ulLimitIndex) { 0L },
            onConfirm = { bytes ->
                showUlLimitDialog = false
                val preset = DL_LIMIT_BYTES.indexOf(bytes)
                if (preset >= 0) {
                    ulLimitIndex = preset
                    ulCustomBytes = null
                } else {
                    ulLimitIndex = DL_LIMIT_BYTES.size
                    ulCustomBytes = bytes
                }
                viewModel.setOverallUploadLimit(bytes)
            },
            onDismiss = { showUlLimitDialog = false }
        )
    }

    // BT/DHT 监听端口输入
    if (showBtPortDialog) {
        PortInputDialog(
            title = stringResource(R.string.bt_listen_port),
            initialPort = btListenPort,
            onConfirm = {
                showBtPortDialog = false
                btListenPort = it
                viewModel.setBtListenPort(it)
            },
            onDismiss = { showBtPortDialog = false }
        )
    }
    if (showDhtPortDialog) {
        PortInputDialog(
            title = stringResource(R.string.dht_listen_port),
            initialPort = dhtListenPort,
            onConfirm = {
                showDhtPortDialog = false
                dhtListenPort = it
                viewModel.setDhtListenPort(it)
            },
            onDismiss = { showDhtPortDialog = false }
        )
    }

    // 添加订阅源
    if (showAddSubscription) {
        AddSubscriptionDialog(
            onConfirm = { name, url ->
                showAddSubscription = false
                scope.launch {
                    val sub = viewModel.addSubscription(name, url)
                    reloadSubscriptions()
                    Toast.makeText(
                        context,
                        when {
                            sub == null -> context.getString(R.string.add_sub_failed)
                            sub.lastError.isNotEmpty() -> context.getString(R.string.add_sub_partial, sub.lastError)
                            else -> context.getString(R.string.add_sub_success, sub.lastCount)
                        },
                        Toast.LENGTH_LONG
                    ).show()
                }
            },
            onDismiss = { showAddSubscription = false }
        )
    }

    // 添加 GitHub 镜像
    if (showAddGithubMirror) {
        AddGithubMirrorDialog(
            existing = githubMirrors,
            onConfirm = { mirror ->
                showAddGithubMirror = false
                applyGithubMirrors(githubMirrors + mirror)
                Toast.makeText(
                    context,
                    context.getString(R.string.settings_github_mirror_added),
                    Toast.LENGTH_SHORT
                ).show()
            },
            onDismiss = { showAddGithubMirror = false }
        )
    }

    // ── 反吸血：添加客户端规则 ──
    if (showAddAntiLeechRule) {
        AddAntiLeechRuleDialog(
            onConfirm = { target, pattern ->
                showAddAntiLeechRule = false
                val current = antiLeech?.rules ?: emptyList()
                saveAntiLeechRules(
                    current + AntiLeechRule(target = target, pattern = pattern, enabled = true)
                )
            },
            onDismiss = { showAddAntiLeechRule = false }
        )
    }

    // ── 反吸血：删除客户端规则（二次确认） ──
    pendingRemoveAntiLeechRule?.let { target ->
        SimpleConfirmDialog(
            title = stringResource(R.string.antileech_remove_rule_title),
            message = target.label.ifBlank { target.pattern },
            confirmLabel = stringResource(R.string.delete),
            onConfirm = {
                pendingRemoveAntiLeechRule = null
                val current = antiLeech?.rules ?: emptyList()
                saveAntiLeechRules(
                    current.filter { !(it.target == target.target && it.pattern == target.pattern) }
                )
            },
            onDismiss = { pendingRemoveAntiLeechRule = null }
        )
    }
}

// ─── 反吸血：客户端规则行 ───

@Composable
private fun AntiLeechRuleRow(
    rule: AntiLeechRule,
    onToggle: () -> Unit,
    onRemove: () -> Unit
) {
    val colorScheme = MaterialTheme.colorScheme
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 16.dp, vertical = 9.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Column(Modifier.weight(1f)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(
                    rule.label.ifBlank { rule.pattern },
                    style = MaterialTheme.typography.bodyMedium,
                    fontWeight = FontWeight.Medium,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
                if (rule.builtin) {
                    Spacer(Modifier.width(6.dp))
                    Text(
                        stringResource(R.string.antileech_builtin),
                        style = MaterialTheme.typography.labelSmall,
                        color = colorScheme.onSurfaceVariant
                    )
                }
            }
            Text(
                "${
                    if (rule.target == "peer_id") {
                        stringResource(R.string.antileech_target_peer_id)
                    } else {
                        stringResource(R.string.antileech_target_client_name)
                    }
                } · ${rule.pattern}",
                style = MaterialTheme.typography.bodySmall,
                color = colorScheme.onSurfaceVariant,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
        }
        IconButton(onClick = onRemove, modifier = Modifier.size(34.dp)) {
            Icon(
                LerxuIcons.Close,
                contentDescription = stringResource(R.string.delete),
                modifier = Modifier.size(16.dp),
                tint = colorScheme.onSurfaceVariant
            )
        }
        Switch(
            checked = rule.enabled,
            onCheckedChange = { onToggle() },
            colors = lerxuSwitchColors()
        )
    }
}

@Composable
private fun AddAntiLeechRuleDialog(
    onConfirm: (target: String, pattern: String) -> Unit,
    onDismiss: () -> Unit
) {
    val colorScheme = MaterialTheme.colorScheme
    var target by remember { mutableStateOf("client_name") }
    var pattern by remember { mutableStateOf("") }

    BottomConfirmDialog(
        title = stringResource(R.string.antileech_add_rule),
        subtitle = stringResource(R.string.antileech_add_rule_desc),
        confirmLabel = stringResource(R.string.add),
        confirmEnabled = pattern.isNotBlank(),
        confirmContainerColor = colorScheme.primary,
        confirmContentColor = colorScheme.onPrimary,
        onConfirm = { onConfirm(target, pattern.trim()) },
        onDismiss = onDismiss,
        content = {
            Spacer(Modifier.height(12.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                listOf("peer_id" to R.string.antileech_target_peer_id, "client_name" to R.string.antileech_target_client_name)
                    .forEach { (value, labelRes) ->
                        val selected = target == value
                        Surface(
                            shape = RoundedCornerShape(AppCorner),
                            color = if (selected) colorScheme.primary else colorScheme.surfaceVariant,
                            modifier = Modifier.clickable { target = value }
                        ) {
                            Text(
                                stringResource(labelRes),
                                style = MaterialTheme.typography.bodySmall,
                                color = if (selected) colorScheme.onPrimary else colorScheme.onSurfaceVariant,
                                modifier = Modifier.padding(horizontal = 12.dp, vertical = 7.dp)
                            )
                        }
                    }
            }
            Spacer(Modifier.height(10.dp))
            OutlinedTextField(
                value = pattern,
                onValueChange = { pattern = it },
                label = { Text(stringResource(R.string.antileech_pattern)) },
                singleLine = true,
                modifier = Modifier.fillMaxWidth()
            )
        }
    )
}

// ─── 单个订阅源行 ───

@Composable
private fun SubscriptionRow(
    sub: BtSubscription,
    onToggle: () -> Unit,
    onRefresh: () -> Unit,
    onRemove: () -> Unit
) {
    val colorScheme = MaterialTheme.colorScheme
    val context = LocalContext.current
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 16.dp, vertical = 9.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Column(Modifier.weight(1f)) {
            Text(
                sub.name.ifBlank { stringResource(R.string.subscription_default_name) },
                style = MaterialTheme.typography.bodyMedium,
                fontWeight = FontWeight.Medium,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
            Text(
                sub.url,
                style = MaterialTheme.typography.bodySmall,
                color = colorScheme.onSurfaceVariant,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
            Text(
                text = when {
                    sub.lastError.isNotEmpty() -> stringResource(R.string.subscription_last_error, sub.lastError)
                    sub.lastUpdated > 0 -> stringResource(R.string.subscription_tracker_count, sub.lastCount, formatSubTime(context, sub.lastUpdated))
                    else -> stringResource(R.string.subscription_not_fetched)
                },
                style = MaterialTheme.typography.bodySmall,
                color = if (sub.lastError.isNotEmpty()) colorScheme.error else colorScheme.onSurfaceVariant,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
        }
        IconButton(onClick = onRefresh, modifier = Modifier.size(34.dp)) {
            Icon(
                LerxuIcons.Refresh,
                contentDescription = stringResource(R.string.refresh_subscription),
                modifier = Modifier.size(16.dp),
                tint = colorScheme.onSurfaceVariant
            )
        }
        IconButton(onClick = onRemove, modifier = Modifier.size(34.dp)) {
            Icon(
                LerxuIcons.Close,
                contentDescription = stringResource(R.string.remove_subscription),
                modifier = Modifier.size(16.dp),
                tint = colorScheme.onSurfaceVariant
            )
        }
        Switch(
            checked = sub.enabled,
            onCheckedChange = { onToggle() },
            colors = lerxuSwitchColors()
        )
    }
}

/**
 * 我们现在是不是系统默认浏览器。
 *
 * 走 API 29+ 的「浏览器角色」；更低的系统没有这套机制，一律 false（设置里那行也不出现）。
 */
private fun isDefaultBrowserApp(context: Context): Boolean =
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
        context.getSystemService(android.app.role.RoleManager::class.java)
            ?.isRoleHeld(android.app.role.RoleManager.ROLE_BROWSER) == true
    } else {
        false
    }

/** 送到系统的「默认应用」页面 —— 浏览器角色只能由系统收回，应用内撤不掉。 */
private fun openDefaultAppsSettings(context: Context) {
    val intent = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
        Intent(android.provider.Settings.ACTION_MANAGE_DEFAULT_APPS_SETTINGS)
    } else {
        Intent(android.provider.Settings.ACTION_SETTINGS)
    }
    runCatching { context.startActivity(intent) }
}

/**
 * 开关（Switch）的统一配色 —— **必须显式给，不能用 Material3 默认**。
 *
 * 默认未选中态是拿 `outline` 画圆点与描边、`surfaceContainerHighest` 画轨道的，
 * 而本应用的色板里这两个**在深色下就是同一个颜色**（都是 #3D424D）：关闭时圆点
 * 完全糊进轨道，整条开关看起来是一块实心色板；浅色下两者也只差一档（#D3DDE6 /
 * #E8EEF5），圆点几乎看不见（用户点名：「关闭后代表选项的圆点直接跟背景融为一体」）。
 *
 * 这里按"三档都要分得开"重给：
 *  · 轨道用 `surfaceVariant` —— 比它所在的卡片底**深一档**，读作一条凹槽；
 *  · 圆点用 `onSurfaceVariant` —— 轨道上的一枚明确色点，关闭时也看得清；
 *  · 描边保留 `outline`（只作收边，不承担辨识）。
 * 打开态沿用主色 + onPrimary，与其他控件一致。
 */
@Composable
fun lerxuSwitchColors(): SwitchColors = SwitchDefaults.colors(
    checkedThumbColor = MaterialTheme.colorScheme.onPrimary,
    checkedTrackColor = MaterialTheme.colorScheme.primary,
    uncheckedThumbColor = MaterialTheme.colorScheme.onSurfaceVariant,
    uncheckedTrackColor = MaterialTheme.colorScheme.surfaceVariant,
    uncheckedBorderColor = MaterialTheme.colorScheme.outline
)

/** 订阅更新时间的简短展示：今天 HH:mm，否则 M月d日 */
private fun formatSubTime(context: Context, unixSeconds: Long): String {
    if (unixSeconds <= 0) return ""
    val cal = java.util.Calendar.getInstance().apply { timeInMillis = unixSeconds * 1000 }
    val now = java.util.Calendar.getInstance()
    val hm = "%02d:%02d".format(cal.get(java.util.Calendar.HOUR_OF_DAY), cal.get(java.util.Calendar.MINUTE))
    return if (now.get(java.util.Calendar.DAY_OF_YEAR) == cal.get(java.util.Calendar.DAY_OF_YEAR) &&
        now.get(java.util.Calendar.YEAR) == cal.get(java.util.Calendar.YEAR)
    ) {
        context.getString(R.string.today, hm)
    } else {
        context.getString(R.string.month_day, cal.get(java.util.Calendar.MONTH) + 1, cal.get(java.util.Calendar.DAY_OF_MONTH), hm)
    }
}

// ─── GitHub 镜像可达性 / 延迟测试 ───

private const val GITHUB_MIRROR_PROBE_URL =
    "https://raw.githubusercontent.com/github/explore/main/README.md"

private sealed interface MirrorProbeState {
    data object Testing : MirrorProbeState
    data class Reachable(val latencyMs: Long) : MirrorProbeState
    data class Blocked(val statusCode: Int) : MirrorProbeState
    data object Unreachable : MirrorProbeState
}

/** 与桌面端同口径：经镜像站拉取 raw.githubusercontent.com 的普通文件，8 秒超时。 */
private suspend fun probeGithubMirror(host: String): MirrorProbeState = withContext(Dispatchers.IO) {
    val start = System.nanoTime()
    try {
        val conn = (URL("https://$host/$GITHUB_MIRROR_PROBE_URL").openConnection() as HttpURLConnection).apply {
            connectTimeout = 8000
            readTimeout = 8000
            instanceFollowRedirects = true
            requestMethod = "GET"
            setRequestProperty("User-Agent", "Lerxu-Android/${BuildConfig.VERSION_NAME}")
            setRequestProperty("Accept", "*/*")
        }
        try {
            val code = conn.responseCode
            val elapsedMs = (System.nanoTime() - start) / 1_000_000
            if (code in 200..299) MirrorProbeState.Reachable(elapsedMs)
            else MirrorProbeState.Blocked(code)
        } finally {
            conn.disconnect()
        }
    } catch (_: Exception) {
        MirrorProbeState.Unreachable
    }
}

@Composable
private fun mirrorProbeStatusText(state: MirrorProbeState?): Pair<String, Color> {
    val colorScheme = MaterialTheme.colorScheme
    val extra = lerxuExtraColors
    return when (state) {
        null, MirrorProbeState.Testing ->
            stringResource(R.string.settings_github_mirror_testing) to colorScheme.onSurfaceVariant
        is MirrorProbeState.Reachable -> {
            val latency = if (state.latencyMs < 1000) "${state.latencyMs}ms"
            else String.format(Locale.US, "%.2fs", state.latencyMs / 1000.0)
            stringResource(R.string.settings_github_mirror_reachable, latency) to extra.success
        }
        is MirrorProbeState.Blocked ->
            stringResource(R.string.settings_github_mirror_blocked, state.statusCode) to extra.warning
        MirrorProbeState.Unreachable ->
            stringResource(R.string.settings_github_mirror_unreachable) to extra.danger
    }
}

// ─── 添加 GitHub 镜像对话框（通用底部弹窗样式） ───

@Composable
private fun AddGithubMirrorDialog(
    existing: List<String>,
    onConfirm: (String) -> Unit,
    onDismiss: () -> Unit
) {
    val colorScheme = MaterialTheme.colorScheme
    var input by remember { mutableStateOf("") }
    val normalized = EngineManager.normalizeGithubMirror(input)
    val duplicate = normalized.isNotEmpty() && existing.any { it.equals(normalized, ignoreCase = true) }
    val valid = normalized.isNotEmpty() && !duplicate &&
        normalized.none { it.isWhitespace() || it == '/' }

    BottomConfirmDialog(
        title = stringResource(R.string.settings_github_mirror_dialog_title),
        subtitle = stringResource(R.string.settings_github_mirror_dialog_desc),
        confirmLabel = stringResource(R.string.add),
        confirmEnabled = valid,
        confirmContainerColor = colorScheme.primary,
        confirmContentColor = colorScheme.onPrimary,
        onConfirm = { onConfirm(normalized) },
        onDismiss = onDismiss,
        content = {
            Spacer(Modifier.height(12.dp))
            OutlinedTextField(
                value = input,
                onValueChange = { input = it },
                label = { Text(stringResource(R.string.settings_github_mirror_input_label)) },
                placeholder = { Text(stringResource(R.string.settings_github_mirror_input_hint)) },
                singleLine = true,
                isError = input.isNotBlank() && !valid,
                supportingText = if (input.isNotBlank() && !valid) {
                    {
                        Text(
                            stringResource(
                                if (duplicate) R.string.settings_github_mirror_exists
                                else R.string.settings_github_mirror_invalid
                            )
                        )
                    }
                } else null,
                modifier = Modifier.fillMaxWidth()
            )
        }
    )
}

// ─── 添加订阅源对话框（通用底部弹窗样式） ───

@Composable
private fun AddSubscriptionDialog(
    onConfirm: (name: String, url: String) -> Unit,
    onDismiss: () -> Unit
) {
    val colorScheme = MaterialTheme.colorScheme
    var name by remember { mutableStateOf("") }
    var url by remember { mutableStateOf("") }
    val urlValid = url.startsWith("http://") || url.startsWith("https://")

    BottomConfirmDialog(
        title = stringResource(R.string.add_subscription_dialog_title),
        subtitle = stringResource(R.string.add_subscription_dialog_desc),
        confirmLabel = stringResource(R.string.add),
        confirmEnabled = urlValid,
        confirmContainerColor = colorScheme.primary,
        confirmContentColor = colorScheme.onPrimary,
        onConfirm = { onConfirm(name.trim(), url.trim()) },
        onDismiss = onDismiss,
        content = {
            Spacer(Modifier.height(12.dp))
            OutlinedTextField(
                value = name,
                onValueChange = { name = it },
                label = { Text(stringResource(R.string.subscription_name_optional)) },
                singleLine = true,
                modifier = Modifier.fillMaxWidth()
            )
            Spacer(Modifier.height(8.dp))
            OutlinedTextField(
                value = url,
                onValueChange = { url = it },
                label = { Text(stringResource(R.string.subscription_url)) },
                singleLine = true,
                isError = url.isNotEmpty() && !urlValid,
                supportingText = if (url.isNotEmpty() && !urlValid) {
                    { Text(stringResource(R.string.subscription_url_hint)) }
                } else null,
                modifier = Modifier.fillMaxWidth()
            )
        }
    )
}

// ─── 设置弹窗：头部与一级分类首页 ───

/**
 * 设置的一级分类（用户点名：首页只放这些，点进去才是具体设置项）。
 * `titleRes` 供头部标题与首页条目共用；`icon` 是首页每行左侧那枚图标。
 */
private enum class SettingsCategory(
    val titleRes: Int,
    val icon: ImageVector
) {
    Download(R.string.settings_category_download, LerxuIcons.Download),
    Bt(R.string.settings_category_bt, LerxuIcons.SwapVert),
    Browser(R.string.settings_category_browser, LerxuIcons.Tab),
    Appearance(R.string.settings_category_appearance, LerxuIcons.Palette),
    General(R.string.settings_category_general, LerxuIcons.Tune),
    About(R.string.settings_category_about, LerxuIcons.Info)
}

/**
 * 弹窗头部：返回按钮在左、标题居中（用户点名）。
 * 返回箭头复用项目统一重绘的那枚（与标签页底部栏同款），不是系统默认样式。
 *
 * `internal` 是为了让历史弹窗（`HistorySheet.kt`）用同一颗头 —— 两张底部弹窗的头部
 * 高度、返回键位置、标题居中方式本来就该完全一样（用户对历史弹窗的要求就是
 * "跟现在的设置面板一样由底部弹出"）。
 */
/** 设置/历史弹窗共用的标题栏高度：设置页的滚动内容与渐变遮罩也按它让位。 */
internal val SettingsSheetHeaderHeight = 52.dp

@Composable
internal fun SettingsSheetHeader(title: String, onBack: () -> Unit) {
    Box(
        modifier = Modifier
            .fillMaxWidth()
            .height(SettingsSheetHeaderHeight)
            .padding(horizontal = 4.dp),
        contentAlignment = Alignment.Center
    ) {
        IconButton(
            onClick = onBack,
            modifier = Modifier.align(Alignment.CenterStart)
        ) {
            Icon(
                LerxuIcons.ArrowBack,
                contentDescription = stringResource(R.string.back)
            )
        }
        Text(
            title,
            style = MaterialTheme.typography.titleMedium,
            fontWeight = FontWeight.SemiBold,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis
        )
    }
}

/** 一级分类的分组：首页按用途把分类分块（用户点名"一级分类也应该进行划分"）。 */
private enum class SettingsCategoryGroup(
    val titleRes: Int,
    val categories: List<SettingsCategory>
) {
    Transfer(
        R.string.settings_group_transfer,
        listOf(SettingsCategory.Download, SettingsCategory.Bt)
    ),
    Browsing(R.string.settings_group_browsing, listOf(SettingsCategory.Browser, SettingsCategory.Appearance)),
    System(R.string.settings_group_system, listOf(SettingsCategory.General, SettingsCategory.About))
}

/**
 * 分类首页：按用途分组，每组一张卡片。
 * 卡片用 surfaceContainerHigh——弹窗容器自身是 surfaceContainerLow，同色会导致"看不见背景"；
 * 条目之间不再画横杠，靠分组标题与卡片间距区分。
 */
@Composable
private fun SettingsCategoryHome(
    onPick: (SettingsCategory) -> Unit
) {
    val colorScheme = MaterialTheme.colorScheme
    Column(modifier = Modifier.padding(top = 12.dp)) {
        SettingsCategoryGroup.entries.forEach { group ->
            val categories = group.categories
            Text(
                stringResource(group.titleRes),
                style = MaterialTheme.typography.labelMedium,
                color = colorScheme.onSurfaceVariant,
                modifier = Modifier.padding(start = 6.dp, bottom = 6.dp)
            )
            Surface(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(AppCorner),
                color = colorScheme.surfaceContainerHigh
            ) {
                Column {
                    categories.forEachIndexed { index, cat ->
                        // 同一张卡里的两个分类之间补一条内缩横杠（用户："从背景右边缘
                        // 向左延伸，只延伸到第一个字的最左边，不覆盖图标"）：
                        // 54dp = 行内边距 16 + 图标 24 + 间隙 14 —— 正好落在字的左边缘。
                        if (index > 0) {
                            SettingsRowDivider(start = 54.dp)
                        }
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clickable { onPick(cat) }
                                .padding(horizontal = 16.dp, vertical = 14.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Icon(
                                cat.icon,
                                contentDescription = null,
                                // 24dp：与 bodyLarge 的行高对齐（用户："左侧图标放大一点"），
                                // 20dp 时相对标题明显偏小。
                                modifier = Modifier.size(24.dp),
                                // 普通前景色（浅色=黑 / 深色=白）：一级分类的图标不再走主题蓝，
                                // 用户点名"左侧的图标从蓝色改为普通颜色"。
                                tint = colorScheme.onSurface
                            )
                            Spacer(Modifier.width(14.dp))
                            Text(
                                stringResource(cat.titleRes),
                                style = MaterialTheme.typography.bodyLarge,
                                modifier = Modifier.weight(1f)
                            )
                            Icon(
                                LerxuIcons.ChevronRight,
                                contentDescription = null,
                                modifier = Modifier.size(18.dp),
                                tint = colorScheme.onSurfaceVariant.copy(alpha = 0.6f)
                            )
                        }
                    }
                }
            }
            Spacer(Modifier.height(14.dp))
        }
    }
}

// ─── 分区卡片 ───

/**
 * 设置里两条选项之间的那道横杠（2026-12-03 深夜用户点名）。
 *
 * 用户："设置弹窗各选项，新增一个从背景右边缘向左延伸的横杠，只延伸到第一个字
 * 的最左边，不覆盖图标。"
 *
 * 几何只有一句话：**线从卡片右边缘一路向左，到第一个字的左边缘就停**。
 * 所以：
 *  - 右端**不加内缩**（卡片 Column 没有内边距，行自己带 16dp），一直画到卡边；
 *  - 左端传 `start`：带图标的分类首页是 54dp（16 行内边距 + 24 图标 + 14 间隙），
 *    纯文字的分区是 16dp。图标那一列永远是干净的，线不会从图标底下穿过。
 *
 * 颜色走全应用统一的 [lerxuExtraColors.dialogDivider]；粗细 1dp —— 0.5dp 在
 * xxxhdpi 上会被抗锯齿摊成一条灰影（用户上一轮刚说过"不够明显"）。
 */
@Composable
private fun SettingsRowDivider(start: Dp = 16.dp) {
    HorizontalDivider(
        modifier = Modifier.padding(start = start),
        thickness = 1.dp,
        color = lerxuExtraColors.dialogDivider
    )
}

@Composable
private fun SettingsSection(
    title: String,
    /** 标题下面那行小字说明（可以不传）。 */
    caption: String? = null,
    content: @Composable ColumnScope.() -> Unit
) {
    Column {
        Text(
            title,
            style = MaterialTheme.typography.labelMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.padding(start = 6.dp, bottom = 6.dp)
        )
        if (caption != null) {
            Text(
                caption,
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.padding(start = 6.dp, bottom = 6.dp)
            )
        }
        Surface(
            shape = RoundedCornerShape(AppCorner),
            color = MaterialTheme.colorScheme.surfaceContainerHigh,
            modifier = Modifier.fillMaxWidth()
        ) {
            Column(content = content)
        }
    }
    Spacer(Modifier.height(14.dp))
}

/**
 * 权限行：标题 + 授权状态，整行可点前往系统授权入口。
 *
 * [grantedText] / [notGrantedText] 不传就用通用的"已授权 / 未授权，点击去授权"；
 * 电池优化那一行传自己的口径 —— "未授权"对"允许后台运行"读起来太生硬。
 */
@Composable
private fun PermissionSettingsRow(
    title: String,
    granted: Boolean,
    onClick: () -> Unit,
    grantedText: String? = null,
    notGrantedText: String? = null
) {
    val colorScheme = MaterialTheme.colorScheme
    val statusText = if (granted) {
        grantedText ?: stringResource(R.string.onboarding_permission_granted)
    } else {
        notGrantedText ?: stringResource(R.string.settings_permission_not_granted)
    }
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onClick)
            .padding(horizontal = 16.dp, vertical = 11.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Column(Modifier.weight(1f)) {
            Text(
                title,
                style = MaterialTheme.typography.bodyMedium,
                fontWeight = FontWeight.Medium
            )
            Text(
                statusText,
                style = MaterialTheme.typography.bodySmall,
                color = if (granted) colorScheme.tertiary else colorScheme.primary,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
        }
        Icon(
            LerxuIcons.ChevronRight,
            contentDescription = null,
            modifier = Modifier.size(18.dp),
            tint = colorScheme.onSurfaceVariant.copy(alpha = 0.6f)
        )
    }
}

@Composable
private fun SettingsInfoRow(label: String, value: String) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            // 与选择行同一个固定行高（用户 2026-12-10："版本信息为什么还是不一样？"）：
            // 这组原来是 20dp 字高 + 上下 11dp = 42dp，夹在 56dp 的「更新渠道」下面明显矮一截。
            .heightIn(min = PickerRowHeight)
            .padding(horizontal = 16.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Text(
            label,
            style = MaterialTheme.typography.bodyMedium,
            fontWeight = FontWeight.Medium,
            modifier = Modifier.weight(1f)
        )
        Text(
            value,
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            // 引擎名可能很长：单行省略，别把这一行撑得比别人高
            maxLines = 1,
            overflow = TextOverflow.Ellipsis
        )
    }
}

// ─── 步进器：− 数值 + ───

@Composable
private fun Stepper(
    value: Int,
    onValueChange: (Int) -> Unit,
    range: IntRange = 1..10,
    step: Int = 1
) {
    val colorScheme = MaterialTheme.colorScheme
    Surface(
        shape = RoundedCornerShape(AppCorner),
        color = colorScheme.surfaceVariant
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            IconButton(
                onClick = { onValueChange((value - step).coerceAtLeast(range.first)) },
                enabled = value - step >= range.first,
                modifier = Modifier.size(36.dp)
            ) {
                Icon(
                    LerxuIcons.Remove,
                    contentDescription = stringResource(R.string.decrease),
                    modifier = Modifier.size(15.dp)
                )
            }
            Text(
                "$value",
                style = MaterialTheme.typography.titleSmall,
                fontWeight = FontWeight.SemiBold,
                textAlign = TextAlign.Center,
                color = colorScheme.onSurface,
                modifier = Modifier.widthIn(min = 26.dp)
            )
            IconButton(
                onClick = { onValueChange((value + step).coerceAtMost(range.last)) },
                enabled = value + step <= range.last,
                modifier = Modifier.size(36.dp)
            ) {
                Icon(
                    LerxuIcons.Add,
                    contentDescription = stringResource(R.string.increase),
                    modifier = Modifier.size(15.dp)
                )
            }
        }
    }
}

// ─── 预设档位切换：‹ 档位 › ───

@Composable
private fun PresetCycler(
    index: Int,
    labels: List<String>,
    onChange: (Int) -> Unit,
    onEdit: (() -> Unit)? = null
) {
    val colorScheme = MaterialTheme.colorScheme
    Surface(
        shape = RoundedCornerShape(AppCorner),
        color = colorScheme.surfaceVariant
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            IconButton(
                onClick = { if (index > 0) onChange(index - 1) },
                enabled = index > 0,
                modifier = Modifier.size(36.dp)
            ) {
                Icon(
                    LerxuIcons.ChevronLeft,
                    contentDescription = stringResource(R.string.prev_preset),
                    modifier = Modifier.size(16.dp)
                )
            }
            // 档位数值：传入 onEdit 时可点击弹出自定义输入
            Text(
                labels.getOrElse(index) { "—" },
                style = MaterialTheme.typography.titleSmall,
                fontWeight = FontWeight.SemiBold,
                textAlign = TextAlign.Center,
                color = if (onEdit != null) colorScheme.primary else colorScheme.onSurface,
                modifier = Modifier
                    .widthIn(min = 64.dp)
                    .then(
                        if (onEdit != null) Modifier.clickable { onEdit() } else Modifier
                    )
            )
            IconButton(
                onClick = { if (index < labels.lastIndex) onChange(index + 1) },
                enabled = index < labels.lastIndex,
                modifier = Modifier.size(36.dp)
            ) {
                Icon(
                    LerxuIcons.ChevronRight,
                    contentDescription = stringResource(R.string.next_preset),
                    modifier = Modifier.size(16.dp)
                )
            }
        }
    }
}

// ─── 自定义限速输入弹窗（底部悬浮样式） ───

@Composable
private fun LimitInputDialog(
    initialBytes: Long,
    onConfirm: (Long) -> Unit,
    onDismiss: () -> Unit
) {
    val colorScheme = MaterialTheme.colorScheme
    var text by remember { mutableStateOf(formatLimitPreset(initialBytes)) }
    var invalid by remember { mutableStateOf(false) }

    BottomConfirmDialog(
        title = stringResource(R.string.custom_limit_title),
        subtitle = stringResource(R.string.custom_limit_desc),
        confirmLabel = stringResource(R.string.confirm),
        confirmContainerColor = colorScheme.primary,
        confirmContentColor = colorScheme.onPrimary,
        onConfirm = {
            val bytes = parseLimitInput(text)
            if (bytes == null) {
                invalid = true
            } else {
                onConfirm(bytes)
            }
        },
        onDismiss = onDismiss,
        content = {
            Spacer(Modifier.height(12.dp))
            OutlinedTextField(
                value = text,
                onValueChange = {
                    text = it
                    invalid = false
                },
                label = { Text(stringResource(R.string.custom_limit_hint)) },
                isError = invalid,
                supportingText = if (invalid) {
                    { Text(stringResource(R.string.custom_limit_invalid)) }
                } else null,
                singleLine = true,
                modifier = Modifier.fillMaxWidth()
            )
        }
    )
}

/** 端口输入对话框：0–65535，0 = 随机分配（通用底部弹窗样式） */
@Composable
private fun PortInputDialog(
    title: String,
    initialPort: Int,
    onConfirm: (Int) -> Unit,
    onDismiss: () -> Unit
) {
    val colorScheme = MaterialTheme.colorScheme
    var text by remember { mutableStateOf(if (initialPort in 1..65535) initialPort.toString() else "0") }
    var invalid by remember { mutableStateOf(false) }

    BottomConfirmDialog(
        title = title,
        subtitle = stringResource(R.string.port_dialog_desc),
        confirmLabel = stringResource(R.string.confirm),
        confirmContainerColor = colorScheme.primary,
        confirmContentColor = colorScheme.onPrimary,
        onConfirm = {
            val port = text.toIntOrNull()
            if (port == null || port !in 0..65535) {
                invalid = true
            } else {
                onConfirm(port)
            }
        },
        onDismiss = onDismiss,
        content = {
            Spacer(Modifier.height(12.dp))
            OutlinedTextField(
                value = text,
                onValueChange = {
                    text = it.filter { ch -> ch.isDigit() }.take(5)
                    invalid = false
                },
                label = { Text(stringResource(R.string.port_dialog_hint)) },
                isError = invalid,
                supportingText = if (invalid) {
                    { Text(stringResource(R.string.port_dialog_invalid)) }
                } else null,
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                singleLine = true,
                modifier = Modifier.fillMaxWidth()
            )
        }
    )
}

/** 把字节值格式化成输入框预填文本（优先 K/M，整除才显示） */
private fun formatLimitPreset(bytes: Long): String = when {
    bytes <= 0L -> "0"
    bytes % 1_048_576L == 0L -> "${bytes / 1_048_576L}m"
    bytes % 1_024L == 0L -> "${bytes / 1_024L}k"
    else -> String.format("%.0fk", bytes / 1024.0)
}

// ─── 语言：选项与文字徽标 ───

/**
 * 语言选项：tag 为存储值，name 用各语言的自称展示，[glyph] 是该语言自己的文字
 * （左侧徽标那一个字）。
 */
private data class LanguageOption(val tag: String, val name: String, val glyph: String)

private val LANGUAGE_OPTIONS = listOf(
    // 「跟随系统」不是一个国家/语言，用「系」代表"由系统决定"
    LanguageOption("system", "Auto", "系"),
    LanguageOption("en", "English", "A"),
    LanguageOption("zh-CN", "简体中文", "简"),
    LanguageOption("zh-TW", "繁體中文", "繁")
)

/**
 * 选择行：左侧（可选）图标 / 色块 + 右侧名称（可选副标题），选中只打勾、**名称不高亮**。
 *
 * [leading] 不传就是"没有图标"的纯文字行 —— 设置里那些原来要点开二级弹窗选的选项，
 * 现在都按"主题"那一套直接铺开，只是左侧不带图标（用户 2026-12-10）。
 *
 * 行高是**固定值** [PickerRowHeight]：选项有没有副标题都占同一格，切换时整块不会上下跳。
 *
 * 52dp（原 56dp）—— 用户 2026-12-10："各卡片最低上下高度减少一点"。两行文字 20 + 16 = 36dp，
 * 上下各余 8dp，仍然不裁内容。
 */
private val PickerRowHeight = 52.dp

@Composable
private fun PickerRow(
    selected: Boolean,
    onClick: () -> Unit,
    title: String,
    subtitle: String? = null,
    leading: (@Composable () -> Unit)? = null
) {
    val colorScheme = MaterialTheme.colorScheme
    Row(
        modifier = Modifier
            .fillMaxWidth()
            // **固定行高**（用户 2026-12-10："各选项的大小都不一样……应该添加一个固定的大小，
            // 让它始终保持那个上下高度"）：带副标题的行是"20+16"两行、不带的是单行，
            // 不钉高度就会一高一矮。56dp = 两行文字 + 上下各 10dp，单行行内容居中。
            // 用 heightIn(min) 而不是 height()：正常字号下每一行都是 56dp，
            // 但系统字号调到超大时允许内容把行撑开，不会把副标题裁掉。
            .heightIn(min = PickerRowHeight)
            .clickable(onClick = onClick)
            .padding(horizontal = 16.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        if (leading != null) {
            leading()
            Spacer(Modifier.width(16.dp))
        }
        Column(Modifier.weight(1f)) {
            Text(
                title,
                style = MaterialTheme.typography.bodyMedium,
                fontWeight = FontWeight.Medium,
                color = colorScheme.onSurface
            )
            if (subtitle != null) {
                Text(
                    subtitle,
                    style = MaterialTheme.typography.bodySmall,
                    color = colorScheme.onSurfaceVariant,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
            }
        }
        // 勾选符号与**历史记录多选栏**是同一枚 [SelectDot]（用户："改为勾选框，样式就跟
        // 浏览器界面历史记录里的那个多选控制栏里面的勾选框一样"）：
        // 未选是一圈细环、选中是环 + 实心点，两种状态外径一致，整行不会"抖"。
        SelectDot(selected = selected)
    }
}

/** 语言在**当前界面语言**下的名字（"跟随系统"取系统语言实际落到的那一档）。 */
@Composable
private fun languageDisplayName(tag: String): String {
    val effective = if (tag == "system") AppLocale.systemLocale.toLanguageTag() else tag
    return when {
        effective.startsWith("zh", ignoreCase = true) &&
            (effective.contains("TW", true) || effective.contains("HK", true) || effective.contains("Hant", true)) ->
            stringResource(R.string.language_name_zh_tw)
        effective.startsWith("zh", ignoreCase = true) -> stringResource(R.string.language_name_zh_cn)
        effective.startsWith("en", ignoreCase = true) -> stringResource(R.string.language_name_en)
        else -> Locale.forLanguageTag(effective).getDisplayName(AppLocale.localeOf(AppLocale.current))
    }
}

/**
 * 语言行左侧的文字徽标：**只显示一个字**，不加圆圈底（用户："没必要用一个圆圈背景包着，
 * 不然看着很奇怪"）。
 *
 * 这个字用该语言自己的文字（英文 A、简体 简、繁体 繁、跟随系统 系）——用户："各选项左侧的
 * 图标改为显示一个字，这个字代表的是该语言下的文字"。
 *
 * 字体走**衬线族**（中文落到宋体、拉丁落到 Serif）而不是界面默认的无衬线：同样是"一个字"，
 * 衬线体的起收笔更像一枚字形标志，不是正文里掉出来的字（用户："图标的字体能不能更有
 * 设计感一点"）。占位仍按 26dp 算，与上面的主题色块左对齐。
 *
 * 垂直居中要**关掉字体自带的上下留白**（`includeFontPadding = false`）并让行高等于字号：
 * 否则 Compose 按"行盒"居中，而宋体的 ascent/descent 留白偏下，汉字看着比拉丁字母低一截
 * （用户："为什么感觉中文的都向下偏移了一点"）。行高 = 字号后，行盒就是字身框，字才真正居中。
 */
@Composable
private fun LanguageBadge(glyph: String, diameter: Dp = 26.dp) {
    // 汉字字身框的 ascent 比 descent 富余（宋体尤其明显），按行盒居中时整体会低约 0.12em：
    // 实测 21sp 下低 8px（2.75x 屏，约 2.9dp）。这里只把汉字抬回去，拉丁字母不动。
    val isCjk = glyph.any { it.code > 0x2E80 }
    Box(
        modifier = Modifier.size(diameter),
        contentAlignment = Alignment.Center
    ) {
        Text(
            glyph,
            modifier = if (isCjk) Modifier.offset(y = (-2.5).dp) else Modifier,
            style = TextStyle(
                fontFamily = FontFamily.Serif,
                fontWeight = FontWeight.Medium,
                // 21sp：占满 26dp 那一列的高度，读成"图标"而不是正文（用户："文字图标应该放大一点"）
                fontSize = 21.sp,
                lineHeight = 21.sp,
                platformStyle = PlatformTextStyle(includeFontPadding = false)
            ),
            color = MaterialTheme.colorScheme.onSurface
        )
    }
}

// ─── 主题：分类里的二级页 ───

private data class ThemeOption(val key: String)

private val THEME_OPTIONS = listOf(ThemeOption("system"), ThemeOption("light"), ThemeOption("dark"))

@Composable
private fun themeLabel(key: String): String = when (key) {
    "light" -> stringResource(R.string.theme_light)
    "dark" -> stringResource(R.string.theme_dark)
    else -> stringResource(R.string.theme_follow_system)
}

// ─── 默认入口（下载器 / 浏览器） ───

@Composable
private fun startPageLabel(page: StartPage): String = stringResource(
    if (page == StartPage.Browser) R.string.start_page_browser else R.string.start_page_downloader
)

/**
 * 主题色块：**直接显示该主题下的实际颜色**，不再是日 / 月图标
 * （用户："应该是颜色，而不是显示图标，显示该主题设下的颜色"；
 * 后又纠正："那个颜色应该代表的是该主题下的实际颜色，而不是不一致"）。
 *
 * 取的是两套主题的 `surface`（弹窗 / 卡片所在的面板色）——色块就长在设置弹窗里，
 * 与旁边的面板同色才不会读成"对不上"；用页面底（background）会整体暗一档。
 * 「跟随系统」左浅右深各一半；1dp 描边保证浅色块压在浅色卡片上仍看得出边界。
 */
@Composable
private fun ThemeSwatch(key: String, diameter: Dp = 26.dp) {
    val colorScheme = MaterialTheme.colorScheme
    Canvas(modifier = Modifier.size(diameter).clip(CircleShape)) {
        val s = size.minDimension
        when (key) {
            "light" -> drawRect(LightThemeSurface)
            "dark" -> drawRect(DarkThemeSurface)
            else -> {
                // 跟随系统：左半浅色 + 右半深色（0° 在 3 点钟方向，270° 起画 180° 即右半圆）
                drawRect(LightThemeSurface)
                drawArc(
                    color = DarkThemeSurface,
                    startAngle = 270f,
                    sweepAngle = 180f,
                    useCenter = true
                )
            }
        }
        drawCircle(
            // 白块压在浅色卡片上只剩轮廓可辨，所以描边走 onSurface 的透明度而不是浅色 outline
            color = colorScheme.onSurface.copy(alpha = 0.22f),
            radius = s / 2f - 0.5.dp.toPx(),
            style = Stroke(width = 1.dp.toPx())
        )
    }
}

// ─── 更新渠道切换弹窗 ───

/** 渠道展示名（与桌面端 preferences.update-channel-* 文案一致） */
@Composable
private fun channelLabel(channel: ReleaseChannel): String = when (channel) {
    ReleaseChannel.STABLE -> stringResource(R.string.update_channel_stable)
    ReleaseChannel.BETA -> stringResource(R.string.update_channel_beta)
    ReleaseChannel.ALL -> stringResource(R.string.update_channel_all)
}

/**
 * 更新渠道选择：稳定版 / 测试版 / 全部版本。
 * 三档语义与桌面端严格一致 —— 稳定版只看正式版，测试版只看预发布，
 * 全部版本取版本最高者（含预发布）。
 */
