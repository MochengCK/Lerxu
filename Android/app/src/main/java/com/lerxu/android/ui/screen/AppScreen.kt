package com.lerxu.android.ui.screen




import com.lerxu.android.ui.LerxuIcons
import com.lerxu.android.ui.theme.AppCorner
import com.lerxu.android.ui.theme.lerxuExtraColors
import com.lerxu.android.ui.theme.SheetShape
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.os.Build
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.SizeTransform
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.Easing
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.LinearOutSlowInEasing
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.slideOutVertically
import androidx.compose.animation.togetherWith
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.AnimationVector1D
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.Image
import androidx.compose.foundation.LocalIndication
import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.border
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.gestures.detectVerticalDragGestures
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.PressInteraction
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.input.setTextAndPlaceCursorAtEnd
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalWindowInfo
import kotlin.math.abs
import kotlin.math.exp
import kotlin.math.roundToInt
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.SolidColor
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.ui.draw.alpha
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.wrapContentWidth
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.SnackbarDuration
import androidx.compose.material3.SnackbarData
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.SnackbarResult
import androidx.compose.runtime.SideEffect
import com.lerxu.android.browser.BrowserController
import com.lerxu.android.browser.DockFollow
import com.lerxu.android.browser.DownloadHandoff
import com.lerxu.android.browser.SearchEngine
import com.lerxu.android.browser.SearchEngineDetector
import com.lerxu.android.browser.SearchEngines
import com.lerxu.android.browser.SniffedResource
import com.lerxu.android.browser.VideoSniffer
import com.lerxu.android.ui.player.NativePlayerOverlay
import com.lerxu.android.ui.player.PlayerDownload
import com.lerxu.android.engine.EngineManager
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CheckboxDefaults
import androidx.compose.material3.ColorScheme
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.material3.Scaffold
import androidx.compose.material3.ScaffoldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.derivedStateOf
import dev.chrisbanes.haze.HazeInputScale
import dev.chrisbanes.haze.HazeState
import com.lerxu.android.ui.rememberLiquidLens
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.snapshotFlow
import androidx.compose.runtime.withFrameNanos
import androidx.compose.runtime.setValue
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.boundsInParent
import androidx.compose.ui.layout.boundsInWindow
import androidx.compose.ui.layout.layout
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.draw.BlurredEdgeTreatment
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.BlendMode
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.CompositingStrategy
import androidx.compose.foundation.Canvas
import androidx.compose.ui.graphics.TransformOrigin
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.RoundRect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.ClipOp
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.addOutline
import androidx.compose.ui.draw.drawWithCache
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.foundation.layout.ime
import androidx.compose.foundation.layout.imePadding
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.DpOffset
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import dev.chrisbanes.haze.HazeTint
import dev.chrisbanes.haze.hazeEffect
import dev.chrisbanes.haze.hazeSource
import dev.chrisbanes.haze.rememberHazeState
import com.lerxu.android.ui.glassRimBrush
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.TextStyle
import com.lerxu.android.R
import com.lerxu.android.data.EngineRepository
import com.lerxu.android.model.TaskInfo
import com.lerxu.android.ui.RoundedProgressBar
import com.lerxu.android.ui.SelectDot
import com.lerxu.android.ui.TaskViewModel
import com.lerxu.android.ui.UpdateNoticeCard
import com.lerxu.android.ui.formatBytes
import com.lerxu.android.ui.formatRemainingTime
import com.lerxu.android.ui.formatFinishedTime
import com.lerxu.android.ui.formatShareRatio
import com.lerxu.android.ui.formatSpeed
import com.lerxu.android.ui.taskShareRatio
import com.lerxu.android.ui.statusColor
import com.lerxu.android.update.UpdateManager
import com.lerxu.android.util.PasswordAuthHelper
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.merge
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull

/** 本地播放的一路：系统选择器给的 content URI + 展示名。 */
private data class LocalPlayback(val uri: android.net.Uri, val title: String)

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun AppScreen(
    viewModel: TaskViewModel,
    initialIntentData: String? = null,
    /** 外部链接的序号：同一个地址连着进来两次也要各处理一次（见下面的 LaunchedEffect）。 */
    intentTick: Int = 0,
    themePref: String = "system",
    onThemeChange: (String) -> Unit = {},
    /**
     * 语言选了哪一档（设置里那个语言弹窗）。**不重建 Activity**（见 `AppLocale`）：
     * 调用方只是把偏好写下去 + 推一下全局状态，整棵树当帧换语言。
     */
    onLanguageChange: (String) -> Unit = {}
) {
    val context = androidx.compose.ui.platform.LocalContext.current
    // 窗口根 View 与密度：首页面板要按"像素"算让位高度（网页里的 CSS px ≈ dp），
    // 需要窗口的实际高度来换算
    val rootView = androidx.compose.ui.platform.LocalView.current
    val density = LocalDensity.current
    val state by viewModel.uiState.collectAsStateWithLifecycle()
    var showAddTask by remember { mutableStateOf(false) }
    var selectedTaskGid by remember { mutableStateOf<String?>(null) }
    // "待选择文件"任务点击 → 重开文件选择弹窗（区别于普通详情）
    var selectionTaskGid by remember { mutableStateOf<String?>(null) }
    var currentScope by remember { mutableStateOf("all") }
    var selectionMode by remember { mutableStateOf(false) }
    val selectedGids = remember { mutableStateListOf<String>() }
    // 控制栏删除确认态：栏内向上扩展为确认内容，不另弹窗
    var deleteConfirming by remember { mutableStateOf(false) }
    // 任务列表底部预留：普通 0 / 编辑模式 62 / 确认态控制栏更高，平滑过渡
    val listBottomExtra by animateDpAsState(
        targetValue = when {
            deleteConfirming -> 236.dp
            selectionMode -> 62.dp
            // 悬浮坞的高度 + 留白：最后一条任务不能被它压住（坞不占布局高度）
            else -> 62.dp
        },
        animationSpec = tween(220, easing = FastOutSlowInEasing),
        label = "listBottomExtra"
    )
    // 底部导航：任务 / 浏览器 / 设置。浏览器是一等页面，随时可切走再切回
    // （WebView 由 BrowserController 在 Compose 之外持有，切页不重载）。
    // **首次落地页**由「默认入口」决定（引导里选、设置里改）：`rememberSaveable`
    // 只在首次组装时取这个初值 —— 转屏 / 换语言不会把用户从他正在看的页面踢走。
    var page by rememberSaveable {
        mutableStateOf(StartPagePrefs.toAppPage(StartPagePrefs.read(context)))
    }
    /**
     * 设置**以底部弹窗呈现**（用户点名：不再是一页）。
     *
     * 用一个开关控制显隐：弹窗里自带返回 / 下滑关闭，关掉就回到原来那一页 ——
     * 因此不再需要"记住用户是从下载器还是浏览器进来的"那套页面状态：
     * 设置压根没有把用户从当前页面上带走，浏览器里正放着的网页 / 视频原地还在。
     */
    var settingsOpen by remember { mutableStateOf(false) }
    /**
     * 历史记录**也是底部弹窗**（用户点名："从更多设置进入的历史记录面板要跟现在的设置面板
     * 一样由底部弹出"）—— 同一个理由：它盖在当前页面之上，关掉即回到原处。
     *
     * 于是它不再走"切回浏览器页 + 把首页那层落到历史界面"那条路（`openHistoryPage`）：
     * 那条路会把用户正在看的网页**换成自家首页**，只是为了让历史有地方显示。
     */
    var historyOpen by remember { mutableStateOf(false) }

    /**
     * 书签弹窗（「更多功能」宫格里的第一枚书签键）。与历史那张同一个理由：底部弹窗盖在
     * 当前页面之上，关掉就回到原处 —— 不切页、不把用户正在看的网页换成别的东西。
     */
    var bookmarksOpen by remember { mutableStateOf(false) }
    // 搜索引擎：首次进入按当前网络自动挑一次，之后一律以用户选择为准
    var searchEngineKey by remember { mutableStateOf(SearchEngineDetector.currentKey(context)) }
    val searchEngine = remember(searchEngineKey) { SearchEngines.byKey(searchEngineKey) }
    val snackbarHostState = remember { SnackbarHostState() }
    // 当前这条提示是**成功还是失败**。SnackbarData 里读不出来（只有文案与动作），
    // 而这两者要的图标 / 用色不同，所以在 showSnackbar 之前把它记下来给提示条用
    var snackbarOk by remember { mutableStateOf(true) }
    val uiScope = rememberCoroutineScope()

    LaunchedEffect(Unit) {
        val auto = SearchEngineDetector.ensureInitialized(context)
        if (auto != searchEngineKey) searchEngineKey = auto
    }

    /** 交给下载引擎（嗅探条目与下载链接共用）；回执走底部提示条。 */
    fun submitDownload(handoff: DownloadHandoff) {
        uiScope.launch {
            val gid = viewModel.addBrowserDownload(
                uri = handoff.url,
                dir = EngineManager.getDownloadDirSafe(),
                out = handoff.fileName,
                headers = handoff.headers,
                // 分离流：画面下完由 DashMerge 取回音轨并合成（见 DownloadHandoff.audioUrl）
                audioUrl = handoff.audioUrl
            )
            val ok = !gid.isNullOrBlank()
            snackbarOk = ok
            val result = snackbarHostState.showSnackbar(
                message = context.getString(
                    if (ok) R.string.browser_download_sent else R.string.browser_download_failed
                ),
                actionLabel = if (ok) context.getString(R.string.browser_view_tasks) else null,
                // 带 actionLabel 时 showSnackbar 的默认时长是 **Indefinite**：
                // 提示会一直挂在屏幕上，非得点一下"查看任务"才消失（用户点名）。
                // 这里明确给 Short 自动收起，并补一个关闭按钮 —— 想手动关也有路
                withDismissAction = true,
                duration = SnackbarDuration.Short
            )
            if (result == SnackbarResult.ActionPerformed) page = AppPage.Tasks
        }
    }

    /**
     * 原生播放器里点了「下载」：把这一路 **M3U8** 交给下载引擎。
     *
     * 与浏览器那条路同一个出口（[submitDownload]）：引擎自己认 HLS 清单，抓分片拼成一个
     * 文件；文件名用弹窗里那个（可改过的）名字，请求头照旧带 Referer / UA / Cookie。
     */
    fun submitPlayerDownload(req: PlayerDownload) {
        uiScope.launch {
            val gid = viewModel.addBrowserDownload(
                uri = req.url,
                dir = EngineManager.getDownloadDirSafe(),
                out = req.fileName,
                headers = req.headers.map { (k, v) -> "$k: $v" },
                // 分离流（DASH）：音轨由 DashMerge 在画面下完后取回并合成，
                // 用户拿到的就是**一个有声的 MP4**，不是一个没声音的画面文件
                audioUrl = req.audioUrl
            )
            val ok = !gid.isNullOrBlank()
            snackbarOk = ok
            val result = snackbarHostState.showSnackbar(
                message = context.getString(
                    if (ok) R.string.browser_download_sent else R.string.browser_download_failed
                ),
                actionLabel = if (ok) context.getString(R.string.browser_view_tasks) else null,
                withDismissAction = true,
                duration = SnackbarDuration.Short
            )
            if (result == SnackbarResult.ActionPerformed) page = AppPage.Tasks
        }
    }

    // 添加任务失败：`repository` 只把原因塞进 `state.error`，而界面原来**只在引擎没连上**
    // 时才读这个字段（全屏错误页）。引擎正常、只是这一条添加失败时，用户点完"添加"什么都
    // 看不到（用户 2026-12-03："添加任务失败后不显示"）。这里补一个出口：弹提示条 + 清错误。
    LaunchedEffect(state.error, state.connected) {
        val message = state.error
        if (message != null && state.connected) {
            snackbarOk = false
            snackbarHostState.showSnackbar(
                message = context.getString(R.string.add_task_failed, message),
                withDismissAction = true,
                duration = SnackbarDuration.Long
            )
            // 用完就清：否则同一条错误会在下次重组时又弹一次，全屏错误页也会被它顶住
            viewModel.clearError()
        }
    }

    // 浏览器回调发生在 Compose 之外，用 ref 把最新闭包递进去
    val submitRef = remember { mutableStateOf<(DownloadHandoff) -> Unit>({}) }
    val browserController = remember {
        BrowserController(context) { handoff -> submitRef.value(handoff) }
    }
    SideEffect { submitRef.value = { submitDownload(it) } }

    /**
     * 搜索页快捷条最右侧的无痕模式快捷按钮。
     *
     * 与标签网格里的窗口模式切换走同一套认证：进入无痕前需要指纹 / 面容或锁屏密码；
     * 已经在无痕窗口里时再点一下直接退出（退出不需要认证）。
     */
    fun toggleIncognitoQuick() {
        if (browserController.incognitoMode) {
            browserController.exitIncognito()
            return
        }
        val activity = context.findFragmentActivity()
        if (activity == null) {
            browserController.enterIncognito()
            return
        }
        PasswordAuthHelper.showPasswordDialog(
            activity = activity,
            onSuccess = { browserController.enterIncognito() },
            onError = { message ->
                android.widget.Toast.makeText(
                    context,
                    context.getString(R.string.browser_auth_failed, message),
                    android.widget.Toast.LENGTH_SHORT
                ).show()
            },
            onCanceled = { /* 取消：保持当前窗口 */ }
        )
    }

    // WebView 只在页面真正离开时（Activity 销毁）释放
    DisposableEffect(Unit) {
        onDispose { browserController.onDestroy() }
    }

    // 退到后台补落一次盘（用户点名："为什么重进应用，普通标签页就没了"）：
    // 标签页此前只在显式动作（新建 / 切换 / 关页）与**页面加载完**时落盘 ——
    // 用户点开一页、还没加载完就切走 / 进程随后被系统回收时，最新那份就没进去。
    // 切后台这一刻补一次，代价只有一次 prefs 写入 + 几张缩略图编码（都很小）。
    val lifecycleOwner = androidx.lifecycle.compose.LocalLifecycleOwner.current
    DisposableEffect(lifecycleOwner) {
        val observer = androidx.lifecycle.LifecycleEventObserver { _, event ->
            if (event == androidx.lifecycle.Lifecycle.Event.ON_STOP) {
                browserController.persistTabs()
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose { lifecycleOwner.lifecycle.removeObserver(observer) }
    }

    // 不在任务页时，系统返回键先回任务页。
    // 设置已是底部弹窗（它自己处理返回 / 下滑关闭），这里只剩浏览器 ⇄ 任务这一条。
    BackHandler(enabled = page != AppPage.Tasks) {
        page = AppPage.Tasks
    }

    // 底部坞里的地址栏：文本与焦点状态（坞在页面之外常驻，状态也放这里）
    var addressInput by remember { mutableStateOf("") }
    var addressFocused by remember { mutableStateOf(false) }
    // 快捷前缀点击需要读输入框里的实时文本（受控值可能晚一帧），由 DockAddressContent 注册动作。
    val quickPrefixAppender = remember { QuickPrefixAppender() }
    // 坞上的引擎选择框 / 更多面板是否展开（由 BrowserDock 上报）：
    // 搜索界面的快捷前缀条要跟着让位，并且坞的键盘抬升量也要同步收回。
    var browserDockPanelsOpen by remember { mutableStateOf(false) }
    // 这一次聚焦是否已经为"点输入框从网页跳搜索页"动过页面（跳一次就够，见下面那个效果）
    var jumpedFromWeb by remember { mutableStateOf(false) }
    // 框里那串字是不是「从网页带过来的当前地址」（不是用户要搜的词）。
    // 只用来决定面板要不要拿它当过滤词，见下面推给首页的 query。
    // **只在用户真的改了字**（onAddressChange）时才解除 —— 不跟着失焦解除：
    // 按住列表向下拖只会收起输入框、面板还开着，这时它仍然是"带过来的地址"
    var addressCarried by remember { mutableStateOf(false) }
    // 底部控制栏只保留**传统**形态（用户点名剔除悬浮模式）：贴边、贴底、方角整条，
    // 滚动收起 / 展开由坞自己按 dockProgress 做。旧的「现代 / 传统」偏好不再读取。
    val dockModern = false
    // 自动拦截广告：**默认开**（用户点名）。持久化，改了下发给控制器立即生效 ——
    // 同一个开关同时管"拦请求"与"藏广告位"（见 AdBlocker）
    var adBlock by remember {
        mutableStateOf(
            context.getSharedPreferences("lerxu_prefs", android.content.Context.MODE_PRIVATE)
                .getBoolean("ad_block", true)
        )
    }
    fun setAdBlock(value: Boolean) {
        adBlock = value
        context.getSharedPreferences("lerxu_prefs", android.content.Context.MODE_PRIVATE)
            .edit().putBoolean("ad_block", value).apply()
    }
    val dockUiScope = rememberCoroutineScope()
    // 底部嗅探面板是否展开（只在浏览器页有效）
    var sniffOpen by remember { mutableStateOf(false) }
    /**
     * 「更多功能」弹窗是否展开。
     *
     * 2026-12-04 15:1x（用户："在浏览页面的右上角新增一个更多功能弹窗的打开按钮"）——
     * 这份状态原来在 `BrowserDock` 内部（只有坞上那枚 ⋮ 能拨动），但右上角那枚按钮在
     * 坞**外面**（挂在页面层），两层必须共用同一个开关，否则会出现"两个弹窗各开各的"。
     * 提到这里之后，坞上那枚 ⋮ 和右上角那枚走的是同一个 `setMoreOpen`。
     */
    var browserMoreOpen by remember { mutableStateOf(false) }
    // 原生播放器当前在播的那条资源（null = 没在播）。点「本页资源」里的一条就设它，
    // 播放页盖在整个界面之上（见文件末尾）
    var playing by remember { mutableStateOf<SniffedResource?>(null) }
    // 本地播放（顶栏「更多功能」→ 本地播放）：与网页那一路共用同一只播放器覆盖层
    var localPlaying by remember { mutableStateOf<LocalPlayback?>(null) }
    // 系统文件选择器：2026-12-03 从「添加任务」弹窗搬到「更多功能」里
    // （用户："将本地播放移到右上角的更多功能弹窗里"）。选完直接起播，不再经过弹窗。
    val localMediaPicker = rememberLauncherForActivityResult(
        ActivityResultContracts.OpenDocument()
    ) { uri: android.net.Uri? ->
        if (uri != null) {
            val title = queryFileName(context, uri) ?: context.getString(R.string.local_playback)
            playing = null
            localPlaying = LocalPlayback(uri, title)
        }
    }
    // 这一路要不要**自动播**：页面里那个播放器本来就停着时（站点自己的封面 / 大播放按钮）
    // 我们只换成自己的播放器、不替用户按下播放（见 BrowserController.nativePlayPaused）
    var playingStartPaused by remember { mutableStateOf(false) }

    // 网页里**开始播视频** → App 接管：直接开原生播放器（见 PageVideoDetector）。
    // 这是"换成我们的播放器"那条路的主入口 —— 用户不必先点「本页资源」。
    // 请求是一次性的，消费完立刻清掉，否则下一次起播会被误判成"已在接管"
    LaunchedEffect(browserController.nativePlayRequest) {
        browserController.nativePlayRequest?.let { item ->
            playing = item
            playingStartPaused = browserController.nativePlayPaused
            sniffOpen = false
            browserController.clearNativePlayRequest()
        }
    }
    val addressFocusRequester = remember { FocusRequester() }
    val keyboard = androidx.compose.ui.platform.LocalSoftwareKeyboardController.current
    val focusManager = androidx.compose.ui.platform.LocalFocusManager.current
    val isDarkTheme = when (themePref) {
        "dark" -> true
        "light" -> false
        else -> androidx.compose.foundation.isSystemInDarkTheme()
    }

    // 地址栏跟随页面；正在输入时不打断。首页在**搜索页收起后**才清空 ——
    // 搜索页还开着时（比如按住列表向下拖把输入框收起来了）要留着那串字，
    // 不然列表按输入过滤、框里却空了
    //
    // 框里显示的是**处理过的地址**，不是原始 URL（用户点名）：去掉协议、去掉开头的
    // `www.`、去掉末尾斜杠 —— 与标签卡副标题同一套规则（见 TabNaming.subtitle）。
    // 坞里输入框只有那么宽，原始链接一长就被截掉尾巴，读不出"这是哪个站"。
    // 它仍然是一条能开回来的地址：按回车时 BrowserUrl.toUrl 会把裸域名补回 `https://`
    //（这两条必须一直成立，BrowserRulesTest 里有对拍）
    LaunchedEffect(
        browserController.currentUrl,
        browserController.isHomePage,
        addressFocused,
        browserController.homePanelsOpen
    ) {
        if (!addressFocused && !browserController.homePanelsOpen) {
            addressInput = if (browserController.isHomePage) {
                ""
            } else {
                // "原始内容"：搜索来的显示搜索词、导航来的显示页面地址（见控制器
                // addressEditText）—— 展示态看到的是网页名，这串字是点开编辑时用的
                browserController.addressEditText
            }
        }
    }

    // 底部地址栏聚焦 = 进入「搜索页」（搜索建议 + 历史）。
    // **浏览网页时点输入框也一样**（用户点名）：先把自家首页载进当前标签。
    // 这一趟首页是"过路"的（keepHistory）—— 不清历史，用户正看的那页留着，
    // 系统返回键 / 左滑返回都能退回它，不丢上下文。
    // 首页载完 `isHomePage` 翻真，本效果会再跑一次，那时才真正把面板推下去。
    // **只在聚焦时打开** —— 搜索页的关闭归左上角返回键 / 导航 / 离开浏览器页管，
    // 否则"按住列表向下拖收起输入框"会连带把搜索页关掉（用户要的是留着）
    LaunchedEffect(browserController.isHomePage, addressFocused) {
        if (!addressFocused) {
            // 松手就复位：下一次聚焦又是全新一次"进搜索页"
            jumpedFromWeb = false
            return@LaunchedEffect
        }
        if (!browserController.isHomePage && !jumpedFromWeb) {
            // 标记**这一次聚焦已经跳过了**：返回上一页时 `isHomePage` 会翻假，
            // 本效果跟着重跑 —— 不设这道闸就会立刻又被弹回搜索页，用户再也退不出去
            jumpedFromWeb = true
            // 框里那串字**留着**（用户点名）：在网页上点一下地址栏，手上这页的地址
            // 应该还摆在那儿等着被改，而不是先被清空。
            //
            // 它同时被标成"带过来的" —— 面板此时**不拿它当输入去过滤**（见下面推
            // query 那一段）：否则"最近访问""搜索历史"被这串地址一筛就只剩它自己，
            // 用户要的"搜索页"就空掉了。用户动了字才算数
            addressCarried = true
            // 框里那串字换成"原始内容"：**搜索来的显示搜索词**（用户点名：在搜索结果页
            // 点输入框，要看到自己搜的那串内容）、导航来的显示这页的地址简写。
            // 这里**直接覆盖**（不再只在空的时候填）：搜索后框里本来摆着结果页的 URL，
            // 不换的话点开还是那串搜索结果地址，用户根本认不出自己在搜什么。
            // 顺带兜住"页面加载完之前就点了输入框"那一下空档
            addressInput = browserController.addressEditText
            browserController.loadHome(keepHistory = true)
        }
        browserController.setHomePanels(true)
    }
    // 离开搜索页（返回上一页 / 点了建议去结果页）就把输入框收起来：
    // 焦点留着的话键盘会压在新页面上，而且要再想搜一次就得先手点一次空白处收键盘
    LaunchedEffect(browserController.isHomePage) {
        if (!browserController.isHomePage) {
            // 面板只属于自家首页，离开就一起收掉。这一步不是多余的：后退若命中
            // WebView 的后退缓存，`onPageStarted` 可能根本不触发，收尾只剩这里
            browserController.closeHomePanels()
            if (addressFocused) {
                addressFocused = false
                focusManager.clearFocus()
                keyboard?.hide()
            }
        }
    }
    // 框里的输入推给首页当过滤词。**从网页带过来的那串地址不算输入** ——
    // 它只是"手上这页的地址"，拿去过滤只会把两条列表筛空（用户要的是搜索建议 + 历史）。
    // `addressCarried` 也当 key：它是在同一帧里由上面那个效果翻真的，
    // 不当 key 就得指望效果之间的执行顺序，写进来才是确定的一遍
    LaunchedEffect(addressInput, addressFocused, addressCarried) {
        if (addressFocused) {
            browserController.setHomeQuery(if (addressCarried) "" else addressInput)
        }
    }
    // 面板里点了建议 / 历史：网页已经接管这次导航，地址栏该收起来了
    //（不然键盘一直压着新页面，框里还留着上一串输入）
    LaunchedEffect(browserController.addressBlurTick) {
        if (browserController.addressBlurTick > 0) {
            addressFocused = false
            focusManager.clearFocus()
            keyboard?.hide()
        }
    }

    // 用户**手动**收起系统输入法（返回键 / 返回手势）时，输入框本身还持着焦点 ——
    // 于是输入框下方那条「常用前缀」一直挂在那里，得再点一次空背景才收（用户点名）。
    // 这里把"输入法正在收起"直接当成一次「收起输入框」：清焦点，前缀条与让位的
    // 左右按钮随之回位，与拖拽收起（HomeBridge.collapseInput）同一条语义。
    //
    // 判据是"**变矮**"而不是"归零"：`ime` 内边距是跟着键盘动画逐帧变的，等它回到 0
    // 已经是动画末尾 —— 前缀条要再等两三百毫秒才动，读起来就是"延迟一会才消失"。
    // 一发现明显矮于刚才的高度就动手，收起动作与键盘同步。
    //
    // 用 0.5 这个比例而不是"任意下降"：键盘弹出过程本身可能有小幅回弹，切到
    // 单手键盘也会矮掉一截 —— 挑一个"只可能是收起"的落差（矮到不足一半）才不会被误判。
    // 收起动画走到一半就命中，前缀条与键盘同步收回，不再"延迟一会才消失"
    //
    // 比例之外还要看**方向**：只有"键盘正在长高时"到过的高度才算证据（见下面 peak）。
    // 少了这一条，快速连点输入框会把上一轮键盘的收尾动画误判成"用户收起键盘"，
    // 刚弹出来的键盘立刻又被关掉（用户点名）
    //
    // `WindowInsets.ime` 是 @Composable 取值，进不了 snapshotFlow 的 lambda，
    // 所以每帧先在组合里量出来、装进 rememberUpdatedState 供那个常驻协程读
    val imeBottomNow = androidx.compose.runtime.rememberUpdatedState(
        WindowInsets.ime.asPaddingValues().calculateBottomPadding().value
    )
    LaunchedEffect(Unit) {
        // `peak` = "键盘确实打开过"的证据高度，**只在键盘正在长高时记录**；
        // `last` = 上一帧的高度，用来判方向
        var peak = 0f
        var last = -1f
        snapshotFlow { addressFocused to imeBottomNow.value }.collect { (focused, h) ->
            if (!focused) {
                peak = 0f
                last = -1f
                return@collect
            }
            // 只在"键盘正在长高"时记峰值。**快速连点就会踩到这里**：上一次键盘还在
            // 收起动画里（h 从高位往下走）时又点了一下输入框，若把那种高度记成峰值，
            // 等这轮收尾动画走到一半就会被判成"用户在收起键盘" —— 于是刚弹出来的
            // 键盘立刻被清焦点关掉（用户点名的现象）。往下走的高度只说明"上一轮还没收完"，
            // 不是"键盘已经打开"，不该作数
            if (h > last) peak = h
            last = h
            // 从"明显打开过"的高度掉到不足一半：这才是用户把键盘收起来了。
            // 与键盘同步动手，不等它归零（归零已是动画末尾，前缀条要晚两三百毫秒才收）
            if (peak > 0f && h < peak * 0.5f) {
                peak = 0f
                last = -1f
                addressFocused = false
                focusManager.clearFocus()
            }
        }
    }

    // 首页脚本要用的引擎 / 主题 / 语言（含 WebView 底色），以及标签点选的回调，
    // 每次重组同步一次 —— 值没变时控制器内部不会重复推送
    val themeBackgroundArgb = MaterialTheme.colorScheme.background.toArgb()
    // 首页色板：把应用主题色按 browser-home.html 的 CSS 变量顺序注入页面，
    // 让搜索首页跟随应用主题（含自定义主色 / 动态取色），不再是固定配色
    val homeColors = with(MaterialTheme.colorScheme) {
        listOf(background, surfaceContainerHigh, outlineVariant, onSurface, onSurfaceVariant, primary)
            .joinToString(",") { "#%06X".format(it.toArgb() and 0xFFFFFF) }
    }
    /**
     * 浏览器页的网页上边距 = **系统栏（状态栏）那一截**，且必须与"当前在哪一页"无关。
     *
     * 不能读 Scaffold 的 contentPadding：它是按"当前有没有顶栏"算的 —— 顶栏一消失
     * 就从"顶栏高度"缩回系统栏高度。正在滑出的浏览器页读到的就是缩回后的值，
     * WebView 的顶边被推下去 64dp、高度同时变矮，首页里居中的 logo 于是猛地一跳
     *（用户点名："返回下载器时 logo 来回跳"）。这里直接读 Scaffold 在**没有顶栏时**
     * 用的那套内边距，页面切换期间恒定不变。
     */
    val windowTopInset = ScaffoldDefaults.contentWindowInsets
        .asPaddingValues().calculateTopPadding()
    /**
     * 首页字标（logo）中心线：**从网页顶边算的绝对位置**（CSS px）。
     *
     * 首页那张搜索卡片浮在**屏幕**中线（见 BrowserDock 的 `cardTopHome`），而网页只占
     * 屏幕上的一部分：顶边让出状态栏、底下让出控制栏。所以页面正中比屏幕中线高出一大截，
     * 字标按 `50vh` 摆就会离搜索框空出七十多 dp（用户点名"和搜索框之间的间距减少一点"）。
     *
     * 这里按卡片位置直接算给它：卡片顶边 − 间距 − 状态栏那一截 = 页面坐标。
     * 值走 [com.lerxu.android.browser.BrowserController.setHomeBrandCenter]，页面首帧就在
     * 这条线上 —— 不再有"先居中、再上移一档"的进场动画（用户点名）。
     */
    val homeBrandCss = run {
        val windowPx = LocalWindowInfo.current.containerSize.height
        val windowHeight = with(LocalDensity.current) {
            if (windowPx > 0) windowPx.toDp() else LocalConfiguration.current.screenHeightDp.dp
        }
        val cardTop = windowHeight / 2 - SEARCH_BOX_HEIGHT / 2
        ((cardTop - HOME_BRAND_GAP - windowTopInset).value.roundToInt()).coerceAtLeast(0)
    }
    SideEffect {
        browserController.setHomeBrandCenter(homeBrandCss)
    }
    SideEffect {
        browserController.engine = searchEngine
        browserController.homeDark = isDarkTheme
        browserController.themeBackground = themeBackgroundArgb
        browserController.homeColors = homeColors
        // 首页的语言：跟着**应用语言**（不是系统语言）—— 切了语言首页那句提示也该跟着换
        browserController.homeLang =
            if (com.lerxu.android.ui.AppLocale.localeOf(com.lerxu.android.ui.AppLocale.current)
                    .language == "en"
            ) "en" else "zh"
        browserController.dockModern = dockModern
        browserController.adBlockEnabled = adBlock
        // 聚焦态同步给控制器：网页滚动回传要据此闭嘴（见 DockBridge.scroll），
        // 同时把网页的"触摸抢焦点"关掉 —— 否则快速连点时第二下落在网页上，
        // 焦点被抢走、键盘刚弹出来就被关掉（见 setDockInputFocused）
        browserController.setDockInputFocused(addressFocused)
        // 关掉最后一个标签页 = 退出浏览器
        browserController.onAllTabsClosed = { page = AppPage.Tasks }
    }

    // 离开浏览器页就解除收起态：回到任务页/设置页时坞必须完整。
    // 同时把"坞在不在场上"关掉 —— 设置页压根不渲染坞，而这个标记是网页那边
    // 决定要不要跟手收起的依据（网页即使没显示也可能在自动滚动）
    LaunchedEffect(page) {
        browserController.dockEngaged = page == AppPage.Browser
        if (page != AppPage.Browser) {
            browserDockPanelsOpen = false
            browserController.expandDock()
        }
    }

    // 「本页资源」弹窗依附当前标签页，并且依赖那枚资源按钮当锚点：
    // 离开浏览器页、换标签、或地址栏被聚焦（按钮随之让位）时都收起
    LaunchedEffect(page, browserController.activeId, addressFocused) {
        if (page != AppPage.Browser || addressFocused) sniffOpen = false
    }

    // 本页一条资源都没有时（还没嗅到 / 换页被清空 / 用户点了清空）：弹窗自己收起来。
    // 没有内容还留一块空面板、还占着按钮位，没有意义（用户点名）
    LaunchedEffect(browserController.activeId, browserController.sniffed.size) {
        if (browserController.sniffed.isEmpty()) sniffOpen = false
    }

    // 离开浏览器页时清掉地址栏聚焦态：坞换成按钮形态后不再有失焦回调，
    // 这个状态得手动归位，否则回来时「返回下载器」与侧按钮都起不来
    LaunchedEffect(page) {
        if (page != AppPage.Browser) {
            addressFocused = false
            // 首页面板是"聚焦才有"的东西，离开浏览器就一起收掉
            browserController.closeHomePanels()
        }
    }

    // 首页那张搜索卡片浮在屏幕中部：字标在网页里的落位由界面实测下发
    //（见上面的 homeBrandCss / BrowserController.setHomeBrandCenter）——
    // 页面自己拿 50vh 算会偏高一大截：网页顶边让出状态栏、底下让出控制栏

    // 进浏览器页：**开一张新标签**（不落在上次恢复出来、没有历史的那一页上，
    // 否则"返回"根本退不了 —— 用户点名），再把首页备好。**不自动聚焦地址栏、
    // 不弹键盘**：用户大多接着看网页，凭空弹键盘会挡掉大半屏（用户点名）。
    // 开新标签每次进程只做一次，且当前就是空白页/首页时会复用（见控制器）。
    LaunchedEffect(page) {
        if (page == AppPage.Browser) {
            browserController.openNewTabOnBrowserEntry()
            browserController.ensureHomeLoaded()
        }
    }
    // 排序方式：持久化到偏好，格式 "<字段>_<方向>"，如 "finished_at_desc"；旧版本 key 自动回退默认
    var sortBy by remember {
        val validKeys = listOf("finished_at", "remaining", "speed", "size")
            .flatMap { listOf("${it}_asc", "${it}_desc") }.toSet()
        val stored = context.getSharedPreferences("lerxu_prefs", android.content.Context.MODE_PRIVATE)
            .getString("sort_order", null)
        mutableStateOf(if (stored != null && stored in validKeys) stored else "finished_at_desc")
    }
    var pendingDeleteGids by remember { mutableStateOf<List<String>?>(null) }
    var searchQuery by remember { mutableStateOf("") }
    // 搜索框从 2026-12-03 起**常驻在任务底板顶部**（不再有展开/收起），所以这里既不需要
    // `searchExpanded` 也不需要跟踪焦点：底栏不再为它让位，也没有"点空白收起搜索"那套拦截。

    // 应用内更新提示：UpdateManager 发现新版本时发到 availableUpdate，
    // 这里以底部悬浮卡片展示（系统通知同时保留，互为补充）
    val availableUpdate by UpdateManager.availableUpdate.collectAsStateWithLifecycle()
    val updateDownloadState by UpdateManager.downloadState.collectAsStateWithLifecycle()

    // 列表按所选方式排序；完成时间未知（0）的任务始终沉底
    val displayTasks = remember(state.tasks, sortBy, searchQuery) {
        val (field, ascending) = sortBy.split("_asc", "_desc").let { parts ->
            parts[0] to sortBy.endsWith("_asc")
        }
        val key: (TaskInfo) -> Long = when (field) {
            "finished_at" -> { t -> t.finishedAt }
            "remaining" -> { t -> t.remainingSeconds.let { if (it < 0) Long.MAX_VALUE else it } }
            "speed" -> { t -> t.downloadSpeed }
            "size" -> { t -> t.totalLength }
            else -> { t -> t.finishedAt }
        }
        val sorted = if (ascending) {
            state.tasks.sortedBy(key)
        } else {
            state.tasks.sortedByDescending(key)
        }
        // 实时搜索：每输入一个字符即按任务名过滤（不区分大小写）
        val searched = if (searchQuery.isBlank()) sorted
        else sorted.filter { it.fileName.contains(searchQuery.trim(), ignoreCase = true) }
        if (field == "finished_at") {
            // finishedAt == 0 表示未知完成时间，无论升降序都排到最后
            searched.partition { it.finishedAt > 0 }.let { (known, unknown) -> known + unknown }
        } else searched
    }

    // 处理外部 Intent 带来的链接：**先分清是哪种链接**（用户点名）。
    //  · 下载链接（magnet / ed2k / 迅雷 / 扩展名在白名单里）→ 交给下载器（预填添加任务）
    //  · 网页链接 → 直接用浏览器打开（新标签），不再一律弹"添加任务"对话框
    //
    // key 里带上 [intentTick]：应用已经活着时从别的 App 分享进来，地址可能与上一次
    // 完全相同 —— 只按值做 key 的话那次分享不会重启这个副作用，读起来就是"没反应"
    LaunchedEffect(initialIntentData, intentTick) {
        val data = initialIntentData?.takeIf { it.isNotBlank() } ?: return@LaunchedEffect
        if (com.lerxu.android.browser.VideoSniffer.isDownloadLink(data)) {
            if (state.connected) showAddTask = true
        } else {
            browserController.openExternal(data)
            page = AppPage.Browser
        }
    }

    // 坞：设置已改为底部弹窗（不再是"要让位"的一页），所以它在任何页面都常驻。
    // 另一种"要让位"的情况：浏览器页展开标签网格（网格要盖满整屏）、
    // 任务页进入编辑模式（底部那条选择控制栏在坞下面，现在是悬浮层会压住它）、
    // 以及**首页正在搜索**（用户点名：底部导航栏只在搜索时消失）
    /**
     * 磨砂玻璃的"取景源"。
     *
     * 底部导航栏要糊住身后的内容，就得先把页面这一树**录成一层**（见 `FrostedGlass.kt`
     * 里的 `hazeSource`），玻璃那边再把这一层模糊画出来。
     * 状态放在这里是因为源（页面内容）与玻璃（底部导航）是两棵兄弟子树。
     */
    val backdrop = rememberHazeState()
    /**
     * 取景源。**低版本不挂**：`RenderEffect` 是 Android 12 才有的，API < 31 上 Haze 拿到
     * null 只会把内容原样画一遍（真机实测：胶囊只有 tint、完全没有模糊）。既然糊不出来，
     * 这枚"每帧把整页录进图层"的节点就纯属开销 —— 老机器上还正好是最贵的那一项。
     */
    val backdropModifier = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        Modifier.hazeSource(backdrop)
    } else {
        Modifier
    }
    // 搜索框常驻在底板顶部之后，任务页的底栏**不再为它让位**：只有浏览器标签网格、
    // 任务页的编辑态 / 删除确认态才把坞收走（否则搜索时坞一走，列表高度就会跳一截）。
    val dockPresent = true
    val dockOpaque = !(page == AppPage.Browser && browserController.tabsOpen) &&
        !(page == AppPage.Tasks && (selectionMode || deleteConfirming))
    // 底部导航栏：两个「首页」都有（下载器首页 / 浏览器首页）——
    // 浏览器首页那枚搜索框浮在屏幕中部，底下这一行照旧（用户点名：首页底部导航栏不该消失）；
    // 搜索页与普通网页不显示，进出走上下滑动动画
    val navVisible = dockOpaque && (
        page == AppPage.Tasks ||
            (page == AppPage.Browser && browserController.isOnHomePage &&
                !addressFocused && !browserController.homePanelsOpen)
        )

    /**
     * 底部导航栏**占的那块空间**（与"它现在画不画"分开）。
     *
     * 展开标签网格时导航栏是"整条滑走"（视觉），但**空间不能跟着塌**：这一截同时是
     * ⓐ 网页让出的底边（`bottomInset` → WebView 的底部内边距）和 ⓑ 坞自己的底边内边距
     * （`bottomPadding`）。`tabsOpen` 一翻转这两处就同时变，于是 —— 网页在形变途中被
     * **改高一次**（重排、内容跟着动），坞的布局也往下跳一截、连累浮在屏幕中的搜索卡片
     * 与首页缩略图（用户 2026-11-30 点名："底部控制栏原本占了底部一部分空间，进入后
     * 消失了，导致缩略图里的画面跳一下"）。
     *
     * 所以判据里**排掉 `tabsOpen`**：网格开着时按"它还在"算，视觉上照旧滑走。
     * 只有"本来就不显示"的那几档（搜索页 / 普通网页 / 任务页编辑态）才真的是 0。
     */
    val navSpace = navVisible || (
        page == AppPage.Browser && browserController.tabsOpen &&
            browserController.isOnHomePage &&
            !addressFocused && !browserController.homePanelsOpen
        )

    /**
     * 底部「添加任务」圆片的不透明度。
     *
     * 它和导航胶囊同属一条**居中**的 Row。退出时（去搜索页 / 普通网页 / 标签网格 /
     * 任务页编辑态）如果把节点直接拔掉，Row 会当场缩窄（胶囊 + 间距 + 圆片 → 只剩胶囊），
     * 居中的胶囊就会在滑出动画里往右横跳半格。所以节点一直留着，只把不透明度淡下去；
     * 退出动画结束时整条内容本来就不再组合，占位也一并消失。
     *
     * 160ms 比胶囊的 200ms 滑出略快一点：玻璃先"化掉"，然后整条一起走，读起来是一次
     * 动作而不是两个。
     */
    val addFabAlpha by animateFloatAsState(
        targetValue = if (navVisible) 1f else 0f,
        animationSpec = tween(160),
        label = "addFabAlpha"
    )

    // 离开任务页时把搜索词清掉：回来看到的是干净列表（搜索框本身是常驻的，不需要收起）
    LaunchedEffect(page) {
        if (page != AppPage.Tasks) searchQuery = ""
    }

    /**
     * 顶栏的**实测高度**（含它自带的状态栏内边距）。
     *
     * 顶栏只在非浏览器页存在，但这个值必须**跨页面切换保持住**：Scaffold 的
     * contentPadding 是按"当前有没有顶栏"算的 —— 顶栏一消失就缩回系统栏高度，
     * 正在滑出的那一侧会被连带跳一下。记住实测值，切换期间两边的上边距都不再变。
     *（浏览器页那个"居中的 logo 来回跳"就是同一根因的另一半，见下面 windowTopInset。）
     */
    var topBarInset by remember { mutableStateOf(0.dp) }

    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
        snackbarHost = {
            // 坞是悬浮的：提示条要抬到它上面，别被压住
            SnackbarHost(
                snackbarHostState,
                modifier = Modifier.padding(
                    bottom = if (dockPresent && dockOpaque) 64.dp else 0.dp
                )
            ) { data -> LerxuSnackbar(data, snackbarOk) }
        },
        topBar = {
            // 浏览器页自带地址栏，不共用顶栏
            if (page != AppPage.Browser) {
                // 量一次高度记下来（见 topBarInset 的说明）：顶栏消失之后任务 /
                // 设置页仍要用这个值，不能让 contentPadding 缩回去
                val density = LocalDensity.current
                Box(
                    modifier = Modifier.onGloballyPositioned { coords ->
                        val h = with(density) { coords.size.height.toDp() }
                        if (h > 0.dp) topBarInset = h
                    }
                ) {
                    LerxuTopBar(
                        state = state,
                        connected = state.connected,
                        onOpenSettings = {
                            // 进设置前退出编辑模式，避免残留选中状态
                            selectionMode = false
                            selectedGids.clear()
                            // 设置是**底部弹窗**：打开它不换页，关掉就回到任务页
                            settingsOpen = true
                        },
                        sortBy = sortBy,
                        onSelectSort = { key ->
                            sortBy = key
                            context.getSharedPreferences("lerxu_prefs", android.content.Context.MODE_PRIVATE)
                                .edit().putString("sort_order", key).apply()
                        },
                        // 全部开始 / 全部暂停：批量走 Repository（末尾只发一次列表）
                        onResumeAll = { viewModel.resumeAllTasks() },
                        onPauseAll = { viewModel.pauseAllTasks() },
                        // 本地播放（2026-12-03 从添加任务弹窗搬来）：直接拉起系统
                        // 文件选择器，选完由上面的 localMediaPicker 起播
                        onPlayLocal = {
                            localMediaPicker.launch(arrayOf("video/*", "audio/*"))
                        }
                    )
                }
            }
        },
    ) { padding ->
        // 内容一直铺到屏幕底：底部不预留空间，坞与渐变是悬浮在内容之上的
        Box(modifier = Modifier.fillMaxSize()) {
        val navBottom = WindowInsets.navigationBars.asPaddingValues()
            .calculateBottomPadding()
        // 系统输入法高度（整段屏幕底 → 键盘上沿）。搜索界的快捷前缀条要直接贴着
        // 它的上沿，坞本身按同一份高度让位，两者共用这一帧的实测值，不各算各的。
        val imeBottom = WindowInsets.ime.asPaddingValues().calculateBottomPadding()
        // 搜索界面（首页 / 搜索页）里聚焦且面板没占位时，快捷前缀条挂在键盘正上方。
        val searchQuickBarVisible = page == AppPage.Browser &&
            browserController.isOnHomePage &&
            addressFocused &&
            !browserDockPanelsOpen &&
            !browserMoreOpen &&
            !browserController.tabsOpen &&
            !settingsOpen && !historyOpen && !bookmarksOpen
        // 快捷前缀条的显隐进度：展开引擎选择等面板时不再瞬间消失，而是顺着键盘上沿
        // 向下滑出并淡出；坞的上移让位也跟这条进度走，避免卡片先瞬移一截。
        val searchQuickBarProgress by animateFloatAsState(
            targetValue = if (searchQuickBarVisible) 1f else 0f,
            animationSpec = tween(220, easing = FastOutSlowInEasing),
            label = "searchQuickBarProgress"
        )
        /**
         * 任务 / 设置页反过来要的是**顶栏高度**，同样得是个定值：否则切去浏览器时
         * 顶栏消失，正在滑出的任务列表会整体往上一跳（同一个根因的另一半）。
         * 顶栏还没量到（首帧）才退回 Scaffold 的当前值。
         */
        val topInsetWithBar = if (topBarInset > 0.dp) topBarInset else padding.calculateTopPadding()
        // 底栏的按压 / 片子位置：**必须放在 AnimatedContent 之外**。
        // 放在底栏内部 `remember` 的话，切页会把它们连同动画一起销毁（见 `HomeNavBar`
        // 参数区的长注释）。
        val navLift = remember { Animatable(0f) }
        val navPill = remember { Animatable(0f) }
        val navAnimationScope = rememberCoroutineScope()
        /**
         * 任务页搜索框：**点任意处收键盘**（用户 2026-12-03："聚焦后，点击任意处无法取消聚焦"）。
         *
         * 做法：页面根节点在 `Initial` 这一趟（父 → 子，早于所有子节点）看每一次按下，
         * 只要不在搜索框自己的矩形里就 `clearFocus()` —— **不消费事件**，所以卡片、chip、
         * 按钮照旧能点。用 `Final` 那一趟按"有没有被消费"判断是不行的：那样点在卡片上就不
         * 算取消聚焦了，而那时候用户正是想让键盘收起来。
         *
         * 两个矩形都要**窗口坐标**：`position` 是页面根的局部坐标，加根原点才对得上
         * `boundsInWindow`；混用两套坐标会在状态栏那一截上一直判成"点在里面"。
         */
        val tasksFocus = LocalFocusManager.current
        var tasksOrigin by remember { mutableStateOf(Offset.Zero) }
        var searchFieldWin by remember { mutableStateOf(Rect.Zero) }
        AnimatedContent(
            targetState = page,
            // 容器**不给顶部内边距**：让出状态栏这件事由各个页面自己带 ——
            // 浏览器页内部只让网页内容让位、标签网格照样铺到顶；任务页 / 设置页
            // 在各自分支里加。写在容器上的话，page 一切换这个值就瞬间跳变，
            // 正在滑出 / 滑入的内容会被连带闪跳一下（用户点名的"来回跳"）。
            // 页面切换只走底部导航按钮，屏幕滑动不再切换
            //
            // 取景源**不能挂在 AnimatedContent 上**：底部导航栏是它的子孙节点，
            // 源里会把这枚玻璃自己录进去，玻璃再画这张图层就是"图层画自己" —— 实测
            // 什么都不画（2026-12-02 踩过）。源挂在**页面内容**上，见下面两个分支。
            modifier = Modifier.fillMaxSize(),
            transitionSpec = {
                // 横向滑动：去浏览器 → 新页自右侧进、旧页向左出；回下载器反向
                val forward = targetState == AppPage.Browser
                val slideSpec = tween<IntOffset>(320, easing = FastOutSlowInEasing)
                val fadeSpec = tween<Float>(200, easing = FastOutSlowInEasing)
                if (forward) {
                    (slideInHorizontally(slideSpec) { it } + fadeIn(fadeSpec)) togetherWith
                        (slideOutHorizontally(slideSpec) { -it } + fadeOut(fadeSpec))
                } else {
                    (slideInHorizontally(slideSpec) { -it } + fadeIn(fadeSpec)) togetherWith
                        (slideOutHorizontally(slideSpec) { it } + fadeOut(fadeSpec))
                }
            },
            label = "appPageSwitch"
        ) { current ->
            when (current) {
                AppPage.Browser -> Box(
                    // 浏览器首页的取景源：玻璃要采的是**网页 / 首页那一层**
                    modifier = Modifier.fillMaxSize().then(backdropModifier)
                ) {
                    BrowserScreen(
                        controller = browserController,
                        onExitBrowser = { page = AppPage.Tasks },
                        onHandoff = { handoff -> submitDownload(handoff) },
                        // 网页底边：现代模式铺到屏幕底（这个值用不到），传统模式**正好落在
                        // 控制栏上沿** —— 控制栏自己是贴底的一整条（高 `TRADITIONAL_DOCK_HEIGHT`
                        // + 导航条那一截），网页再多留 10dp 只会在两者之间露出一条空白底色
                        //（用户：可显示范围有点少、控制栏上方有一条缝隙）
                        bottomInset = navBottom + if (dockModern) {
                            DOCK_HEIGHT + 10.dp + (if (navSpace) NAV_HEIGHT + 8.dp else 0.dp)
                        } else {
                            // 传统模式：展开时让出整条控制栏，收起时让出收起后的细栏，
                            // 网页都不能铺进控制栏内部；收起状态由阈值判定，避免每帧改 WebView 高度
                            (if (browserController.dockCollapsed) COLLAPSED_BAR_HEIGHT
                                else TRADITIONAL_DOCK_HEIGHT) +
                                (if (navSpace) NAV_HEIGHT + 4.dp else 0.dp)
                        },
                        modern = dockModern,
                        topInset = windowTopInset
                    )
                }

                AppPage.Tasks -> Column(
                    modifier = Modifier
                        .fillMaxSize()
                        .padding(top = topInsetWithBar)
                        // 取景源：**只录页面内容**，不含底部导航（导航是它的兄弟）
                        .then(backdropModifier)
                        .onGloballyPositioned { tasksOrigin = it.boundsInWindow().topLeft }
                        // 点任意处收键盘（见 tasksFocus 的说明）：Initial 趟**不消费**
                        .pointerInput(Unit) {
                            awaitPointerEventScope {
                                while (true) {
                                    val e = awaitPointerEvent(PointerEventPass.Initial)
                                    val c = e.changes.firstOrNull() ?: continue
                                    if (!c.pressed || c.previousPressed) continue
                                    // 点在搜索框自己身上不算"点外面"（否则键盘一抬就被自己关掉）
                                    if (searchFieldWin.contains(c.position + tasksOrigin)) continue
                                    tasksFocus.clearFocus()
                                }
                            }
                        }
                ) {
            // 分类行**常驻**（用户 2026-12-10："为什么顶部的任务分类……还是默认不显示？"）——
            // 原来挂在 `state.connected` 上，引擎没连上的那几秒整行消失，看着像界面缺了一块。
            // 计数还没回来时按 0 显示即可。
            ScopeFilterRow(
                currentScope = currentScope,
                counts = state.scopeCounts,
                onSelect = {
                    currentScope = it
                    viewModel.setScope(it)
                }
            )

            Box(modifier = Modifier.fillMaxSize()) {
                // 任务列表这一块「表格背景」：2026-12-10 起**与页面同色**（用户："将任务表格
                // 的背景改为跟应用背景统一，而不再是单独背景色"）—— 原来这里是
                // `surfaceContainerLow`（浅色纯白 / 深色 #262A31），压在页面底上是一块
                // 明显的独立底板；现在直接用 `background`，整页连成一片。
                //
                // 搜索框、列表仍在这同一个 Column 里（搜索框常在、不随列表滚走）：
                //
                //   底板（background，上两角圆）
                //     ├ 搜索框：常在，不随列表滚走
                //     └ 列表：LazyColumn（条目之间带分割线）
                //
                // ⚠️ `clip` 只能挂这一层：编辑模式那条滑入控制栏是它的**兄弟**（下面的
                // `SelectionBarOverlay`），挂到父 Box 上会把它一起裁掉（底栏那轮刚踩过）。
                Column(
                    modifier = Modifier
                        .matchParentSize()
                        .padding(top = TASK_SHEET_GAP)
                        .clip(TASK_SHEET_SHAPE)
                        .background(MaterialTheme.colorScheme.background)
                ) {
                    // 引擎没起来时**不再用整页错误页顶掉界面**（用户："UI 应该默认就出来，
                    // 跟引擎启没启动没关系。没启动的话，给个报错提示就行了"）：
                    // 顶部一条横幅说明原因 + 重试，下面照常是搜索框 / 列表 / 空状态。
                    if (state.error != null && !state.connected) {
                        EngineErrorBanner(
                            error = state.error!!,
                            onRetry = { viewModel.clearErrorAndRetry() }
                        )
                    }
                    // 搜索框同样常驻：它属于这个页面的骨架，不该跟着引擎连接状态一起消失
                    // （用户："为什么顶部的任务分类和左上角的速度显示还是默认不显示？"）
                    SearchField(
                        query = searchQuery,
                        onQueryChange = { searchQuery = it },
                        onClear = { searchQuery = "" },
                        modifier = Modifier
                            .fillMaxWidth()
                            // 上间距 8 → 10 → **14dp**（用户 2026-12-03 两轮："搜索框的上间距
                            // 增加一点点" → "上间距应该增加呀"）：框本身收到 28dp 之后贴得
                            // 太近，10dp 那一点在高密度屏上几乎看不出差别，14dp 才读得出
                            // "框浮在板上"。下间距仍 4dp —— 下面紧接列表，多留会把框推到
                            // 视觉重心之外。
                            .padding(start = 16.dp, end = 16.dp, top = 14.dp, bottom = 4.dp)
                            .height(TASK_SEARCH_HEIGHT)
                            // 收键盘那一档要判断"点的是不是它自己"（见 tasksFocus）
                            .onGloballyPositioned { searchFieldWin = it.boundsInWindow() }
                    )
                    Box(modifier = Modifier.weight(1f)) {
                        when {
                            // 没有"启动中"这一档：引擎起没起来都直接画正常界面
                            // （用户 2026-12-10："不应该显示什么正在启动引擎，应该直接显示 UI"）。
                            // 有任务、但一条都没匹配上：这是"搜索无结果"，不是"还没下过东西"。
                            // 2026-12-03 20:46 用户："任务列表，当搜索不到结果时，应该有空状态
                            // 图标和提示" —— 之前这里直接进 TaskList，画出来是一片空白。
                            //
                            // ⚠️ 2026-12-04 03:03 用户："我没有进行搜索，只是切换分类，弹出的
                            // 却是没有搜索结果？不应该直接弹空状态吗" —— 这里的"空"有两个来源：
                            // 搜索词过滤（该说"没有搜索结果"）和分类过滤（引擎侧按 scope 过滤，
                            // 该说"暂无任务"）。之前不分青红皂白一律画 SearchEmptyState，
                            // 切到"已完成"这种空分类就会被告知"没有匹配的任务"。
                            // 判据只看搜索框有没有字：有字才叫"搜不到"。
                            // 也不再看 `state.loading`：首次同步那几秒照样先画空状态，
                            // 任务回来自然换成列表 —— 不再拿"加载中"把界面挡住。
                            displayTasks.isEmpty() -> {
                                if (searchQuery.isNotBlank()) {
                                    SearchEmptyState(
                                        query = searchQuery,
                                        onClear = { searchQuery = "" }
                                    )
                                } else {
                                    EmptyState()
                                }
                            }
                            else -> {
                                val navBottom = WindowInsets.navigationBars.asPaddingValues()

                                TaskList(
                                    tasks = displayTasks,
                                    selectionMode = selectionMode,
                                    selectedGids = selectedGids,
                                    onTaskClick = { gid ->
                                        val t = state.tasks.find { it.gid == gid }
                                        if (t?.awaitingSelection == true) selectionTaskGid = gid
                                        else selectedTaskGid = gid
                                    },
                                    onToggleStatus = { gid ->
                                        state.tasks.find { it.gid == gid }?.let { task ->
                                            when (task.status) {
                                                "complete" -> openTaskFile(context, task)
                                                "active", "waiting", "seeding" -> viewModel.pauseTask(gid)
                                                "paused" -> viewModel.resumeTask(gid)
                                            }
                                        }
                                    },
                                    onToggleSelect = { gid ->
                                        if (selectedGids.contains(gid)) selectedGids.remove(gid)
                                        else selectedGids.add(gid)
                                    },
                                    onDeleteTask = { gid -> pendingDeleteGids = listOf(gid) },
                                    onEnterSelection = { gid ->
                                        selectionMode = true
                                        selectedGids.add(gid)
                                    },
                                    bottomPadding = navBottom.calculateBottomPadding() + 12.dp +
                                        listBottomExtra
                                )
                            }
                        }
                    }
                }
            }
                }
            }
        }

            // ── 浏览器右上角：**只在首页**显示那排图标（新建标签 / 标签页 / 更多）──
            //
            // 2026-12-04 15:1x（用户："在浏览页面的右上角新增一个更多功能弹窗的打开
            // 按钮。我指的是浏览器页面的更多功能弹窗"）—— 这个弹窗原来只能从坞上那枚 ⋮
            // 打开，而**首页那一屏坞里只有一枚搜索框、根本没有 ⋮**，所以首页上它完全够不着。
            //
            // 2026-12-04 16:5x（用户："浏览网页时，右上角会有三个点按钮，不应该有移除，
            // 应该只在首页显示"）—— 上一版在**普通网页**上也留着「更多」（还垫了圆底）。
            // 网页里坞上本来就有那枚 ⋮，两个入口指着同一个弹窗，纯属重复；而且盖在别人
            // 页面上多一块浮件。现在整个入口**只在首页出现**，网页里只剩坞上那枚。
            //  - 进标签网格 / 地址栏聚焦（键盘抬起）/ 首页搜索面板展开时一并淡出。
            AnimatedVisibility(
                visible = page == AppPage.Browser &&
                    browserController.isOnHomePage &&
                    !browserController.tabsOpen &&
                    !addressFocused &&
                    !browserController.homePanelsOpen,
                modifier = Modifier
                    .align(Alignment.TopEnd)
                    .padding(top = windowTopInset + 6.dp, end = 10.dp),
                enter = fadeIn(tween(200)) + scaleIn(tween(220), initialScale = 0.86f),
                exit = fadeOut(tween(140)) + scaleOut(tween(160), targetScale = 0.86f)
            ) {
                Row(horizontalArrangement = Arrangement.spacedBy(2.dp)) {
                    HomeTopIcon(LerxuIcons.AddBox, stringResource(R.string.browser_new_tab)) {
                        browserController.newTab()
                    }
                    HomeTopIcon(
                        icon = LerxuIcons.Tab,
                        label = stringResource(R.string.browser_tabs),
                        // 数字长在图标右下角的缺口里（用户给的参考图，见 TabCountIcon）
                        count = browserController.tabCount
                    ) {
                        browserController.openTabs()
                    }
                    HomeTopIcon(
                        icon = LerxuIcons.MoreHoriz,
                        label = stringResource(R.string.browser_dock_more),
                        // 与坞上那枚 ⋮ 是**同一个**弹窗、同一个开关
                        onClick = { browserMoreOpen = true }
                    )
                }
            }

            // ── 底部不再垫任何底色 / 渐变 ──
            //
            // 2026-12-01 用户点名："底部区域的那个渐变效果删掉，因为已经换成液态玻璃的
            // 导航栏了"。原来这里铺一条 `navBottom + 62dp` 的竖向渐变，把内容淡出到
            // 背景色，好让坞那块实心区域跟页面接得上。现在底部是**折射型玻璃**：
            // ① 玻璃的意义就在于"身后有东西"——垫一条渐变等于先把内容抹平再让玻璃去
            //    模糊它，结果只剩一片**均匀的底色**，读起来就是"模糊不够"；
            // ② 坞自己也已经是悬浮的一枚（不再贴底铺满），不需要一条同色带托着。
            // 所以这一层整个删掉，让内容一直铺到屏幕底、从玻璃后面穿过去。
            // 若要给玻璃更"实"的观感，去调 `HomeNavBar` 的 optics / tint，**别把这条
            // 渐变加回来** —— 加了就是把模糊的原料先擦掉。

            // ── 编辑模式：底部悬浮控制栏 ──
            //
            // 2026-12-04 13:52（用户："**我要的是跟底部导航栏背景一样的效果。**"）——
            // 这里**必须和坞站在同一层**，原因不是排版而是 Haze 的一条硬约束：
            // 坞的玻璃采的是 [backdrop]（源 = 页面内容那一树），而这条控制栏原先写在
            // 任务页内部 —— 也就是 [backdrop] 的**源子树里**。Haze 遇到"效果节点在源里"
            // 会跳过绘制（否则等于图层画自己），于是当时给它另开了一个 `selectionBackdrop`
            // （源 = 内层任务底板）。实测那条链路**根本没糊**：放大真机截图，玻璃后面的
            // 文件名 / 进度条是**清晰笔画**，不是 14dp 该有的糊影 —— 玻璃只剩 tint，
            // 所以它读起来"比坞透明一大截"（我还一度用一层底衬去补，那是把病遮住）。
            //
            // 现在搬到根 `Box`（坞的兄弟）：同一个 [backdrop]、同一个 `liquidGlass`、
            // 同一档 tint / 半径 / 反光 / 投影 —— 与坞逐像素同源，不再有第二条取景链路。
            // 位置仍用坞那套让位算式（见 `SelectionBar`），进出仍是自底滑入。
            //
            // ⚠️ 判据要带上 `page`：搬到根层之后它不再随页面子树一起消失，切页时必须自己收。
            run {
                val selectableCount = state.tasks.size
                val selectedCount = selectedGids.size
                val allSelected = selectableCount > 0 && selectedCount >= selectableCount
                // 开始 / 暂停只作用于**勾选的那些**，所以可用性也得从它们身上算：
                //  - 开始 = 选中项里至少有一条 `paused`（`waiting` 本来就排着队，
                //    `error` 要去详情页处理，都不吃 resume）；
                //  - 暂停 = 选中项里至少有一条 `active` / `waiting`（`seeding` 属于
                //    "已完成"那一档，点它是打开文件，批量口径见 EngineRepository）。
                val selectedTasks = state.tasks.filter { selectedGids.contains(it.gid) }
                val canStart = selectedTasks.any { it.status == "paused" }
                val canPause = selectedTasks.any {
                    it.status == "active" || it.status == "waiting"
                }
                Box(modifier = Modifier.align(Alignment.BottomCenter)) {
                    SelectionBarOverlay(
                        visible = selectionMode && page == AppPage.Tasks,
                        count = selectedCount,
                        allSelected = allSelected,
                        canStart = canStart,
                        canPause = canPause,
                        confirming = deleteConfirming,
                        deleteFilesApplicable = selectedGids.isNotEmpty(),
                        // 与坞**同一个**取景源：这就是"一样的效果"的全部含义
                        backdrop = backdrop,
                        onClose = {
                            selectionMode = false
                            selectedGids.clear()
                            deleteConfirming = false
                        },
                        onToggleSelectAll = {
                            if (allSelected) {
                                selectedGids.clear()
                            } else {
                                selectedGids.clear()
                                selectedGids.addAll(state.tasks.map { it.gid })
                            }
                        },
                        // 开始 / 暂停：**不动选中集**（不退出编辑态、不清空勾选），
                        // 用户点完还能立刻反向操作或继续删。
                        onStart = { viewModel.resumeTasks(selectedGids.toList()) },
                        onPause = { viewModel.pauseTasks(selectedGids.toList()) },
                        // 删除：不弹窗，控制栏自身向上扩展为确认内容
                        onRequestConfirm = {
                            if (selectedCount > 0) deleteConfirming = true
                        },
                        onCancelConfirm = { deleteConfirming = false },
                        onConfirmDelete = { deleteFiles ->
                            selectedGids.toList().forEach { viewModel.removeTask(it, deleteFiles) }
                            deleteConfirming = false
                            selectionMode = false
                            selectedGids.clear()
                        }
                    )
                }
            }

            // ── 底部坞 + 本页资源弹窗 ──
            // 弹窗**浮在坞的上方**（排在坞之前），坞原地不动 —— 上一版是"面板在坞
            // 下方、把坞顶上去"的底部抽屉，用户改成局部弹窗后这条路不再需要
            if (dockPresent) {
                val shelfOpen = page == AppPage.Browser && sniffOpen && dockOpaque
                // 坞始终让出导航条：它一直是贴底的那一层（弹窗不再占用底部）
                val dockBottom = navBottom + 4.dp
                // 键盘**只在地址栏聚焦时**把坞顶起来：网页里的输入框、首页搜索框
                // 弹出的输入法不该连带把控制栏抬走。
                // 首页那枚搜索卡片浮在**屏幕中部**（见 BrowserDock 的 homeLift），
                // 键盘抬起时它本来就在键盘上方：再顶一段会跑到上半屏去（用户点名
                // "首页时它应该在中间"）。只有贴着底边的那条控制栏才需要让键盘。
                //
                // ⚠️ **搜索页不算**：那一屏卡片已经回到底边（BrowserDock 的 floatAmount），
                // 键盘一抬就把卡片整个盖住了（用户点名"输入框收起后它没有跟着向下移动"
                // —— 反过来就是这一档没让位）。所以判据要排掉 **首页面板展开**。
                val homeCard = page == AppPage.Browser &&
                    browserController.isOnHomePage && !browserController.homePanelsOpen
                // **聚焦期间不加动画**：`WindowInsets.ime` 本身就跟着输入法逐帧变化，
                // 再叠一层补间只会让坞慢半拍地"追"键盘（`tween(0)` = 原样跟手）。
                //
                // 但**归零必须补间**（2026-12-02 深夜）：用户："**浏览器界面的搜索界面，
                // 那个搜索框处于聚焦状态时，关闭它那个动画会先向下，移一下再触发动画。**"
                // 关闭搜索页时 `homeCard` 一下子变 true，这个值**瞬间**从"一个键盘那么高"
                // 掉到 0 —— 坞先瞬移到底边，`floatAmount` 那条 300ms 的上浮才开始，于是
                // 先向下跳一下、再往上走。补间之后两段位移同速相消（键盘高 ≈ 浮到中线的
                // 距离），坞直接落位，返回动画只留在卡片内容和结果列表上。
                val imeLiftTarget = if (addressFocused && !homeCard) {
                    // 搜索界面：快捷前缀条已经挪到键盘上沿，坞要再让出这一条的高度，
                    // 否则卡片会压在快捷条上。其它形态没有这条，照旧只让键盘。
                    // 让位量跟快捷条的显隐进度走：面板展开时快捷条做退场动画，卡片同步平滑下移。
                    val quickBarLift = SEARCH_QUICK_BAR_HEIGHT * searchQuickBarProgress
                    (imeBottom - navBottom).coerceAtLeast(0.dp) + quickBarLift
                } else {
                    0.dp
                }
                val imeLift by animateDpAsState(
                    targetValue = imeLiftTarget,
                    animationSpec = if (addressFocused) {
                        tween(0)
                    } else {
                        tween(300, easing = FastOutSlowInEasing)
                    },
                    label = "dockImeLift"
                )
                Column(
                    modifier = Modifier
                        .align(Alignment.BottomCenter)
                        .fillMaxWidth()
                        .padding(bottom = imeLift)
                ) {
                    // 「本页资源」弹窗**排在坞之前**：这一列是贴底对齐的，面板因此长在
                    // 坞的上方，坞原地不动（用户点名：不再把控制栏顶上去）。
                    // 它自己那套"从资源按钮向上移动放大 / 收起缩回按钮"的动效在 SniffPopup 内
                    SniffPopup(
                        open = shelfOpen,
                        items = browserController.sniffed,
                        onPlay = { item ->
                            // 交给 App 自己的播放器（见 PlayerScreen）：控件、全屏、
                            // 手势都归我们，不再受 WebView 怎么合成页面的影响。
                            // 这是用户自己点的播放，**当然要自动播**
                            playingStartPaused = false
                            playing = item
                            sniffOpen = false
                        },
                        onDownload = { item ->
                            browserController.handoff(item)
                            browserController.dismiss(item.url)
                        },
                        onDismissItem = { item -> browserController.dismiss(item.url) },
                        onClear = { browserController.clearSniffed() }
                    )
                    // 浏览器页：地址栏控制栏在上，底部导航栏在最下面。
                    // 跟着页面一起**从右侧滑入 / 向右滑出**，不再直接出现 / 消失
                    AnimatedVisibility(
                        visible = page == AppPage.Browser,
                        enter = slideInHorizontally(tween(320, easing = FastOutSlowInEasing)) { it } +
                            fadeIn(tween(240)),
                        exit = slideOutHorizontally(tween(320, easing = FastOutSlowInEasing)) { it } +
                            fadeOut(tween(240))
                    ) {
                    BrowserDock(
                        mode = DockMode.Address,
                        navBelow = navSpace,
                        visible = dockOpaque,
                        addressFocused = addressFocused,
                        modern = dockModern,
                        darkTheme = isDarkTheme,
                        onThemeChange = onThemeChange,
                        adBlock = adBlock,
                        onAdBlockChange = { setAdBlock(it) },
                        onBounds = { occlusionTop, panelTop ->
                            // 坞悬浮在网页之上：抓标签页缩略图时这一段要排掉
                            //（不排，卡片上会烙一条控制栏），见 captureThumbnail
                            browserController.dockOcclusionTopPx = occlusionTop
                            // 首页面板的底部让位 = **网页可视底边到坞顶**的距离，
                            // 两端都实测：坞顶会随聚焦、展开引擎框、键盘抬起而变，
                            // 所以量出来而不是写死常量。首页那枚卡片浮在屏幕中部，
                            // 坞的布局位置仍在底边 —— 真实顶边由 BrowserDock 一起报上来。
                            //
                            // 网页底边按"首页那一档"算（见 BrowserScreen 的
                            // webBottomInset）：首页的输入框在坞里、页面内没有输入框，
                            // 网页**不为输入法缩高** —— 键盘抬起时坞自己上移，网页底边
                            // 没动，再减一次键盘高度会把整条列表顶到半屏以上。
                            // 单位：这里算出来的是 dp，而首页页面里的 1px 就是 1dp
                            //（WebView 初始缩放为 1、devicePixelRatio = 屏幕密度），
                            // 所以直接下发，不要再 roundToPx（那是设备像素，会放大
                            // 一个密度倍数，同样把列表顶飞）。
                            if (panelTop > 0.dp) {
                                val winHeight = with(density) { rootView.height.toDp() }
                                val pageBottomInset = if (dockModern) {
                                    0.dp
                                } else {
                                    navBottom + TRADITIONAL_DOCK_HEIGHT
                                }
                                val reserve = (winHeight - pageBottomInset - panelTop)
                                    .coerceAtLeast(0.dp)
                                browserController.setHomePanelBottom(reserve.value.roundToInt())
                            }
                        },
                        onAddressCopied = {
                            dockUiScope.launch {
                                snackbarHostState.showSnackbar(
                                    context.getString(R.string.browser_link_copied)
                                )
                            }
                        },
                        controller = browserController,
                        addressValue = addressInput,
                        onAddressChange = {
                            // 来自输入框的回传 = 用户改了字（或双击清空），
                            // "带过来的地址"这个身份到此为止，它现在是真输入了
                            addressCarried = false
                            addressInput = it
                        },
                        onAddressFocusChange = { addressFocused = it },
                        focusRequester = addressFocusRequester,
                        // 底部导航栏占了下半截：控制栏贴着它上方（4dp 呼吸）；
                        // 搜索页里导航让位，控制栏回到屏幕底
                        bottomPadding = if (navSpace) 4.dp else dockBottom,
                        onLaunch = { page = AppPage.Browser },
                        // 长按返回键 = 直接回下载器（退出浏览器）；标签页留着，再进还在
                        onExitBrowser = { page = AppPage.Tasks },
                        onHistory = {
                            // 「更多功能」里的"历史"：**开一张底部弹窗**（用户点名，与设置同款），
                            // 不再切页、也不再把当前网页换成自家首页 —— 关掉就回到原处。
                            // 这里**不碰焦点**：地址栏不聚焦，键盘就不会自己弹起来
                            sniffOpen = false
                            historyOpen = true
                        },
                        onBookmarks = {
                            // 书签列表：与历史同一张壳（底部弹窗，不切页）
                            sniffOpen = false
                            bookmarksOpen = true
                        },
                        onAddBookmark = {
                            // 「加入书签」：**一个键两档** —— 已经收过就取消收藏。
                            // 三种结局各给一句提示（收下 / 取消 / 这页收不了），
                            // 否则点完没有任何回执，用户不知道到底进没进去
                            val messageRes = when {
                                browserController.isCurrentBookmarked -> {
                                    browserController.removeCurrentBookmark()
                                    R.string.bookmark_removed
                                }
                                browserController.addCurrentBookmark() -> R.string.bookmark_added
                                else -> R.string.bookmark_unavailable
                            }
                            snackbarOk = messageRes != R.string.bookmark_unavailable
                            dockUiScope.launch {
                                snackbarHostState.showSnackbar(context.getString(messageRes))
                            }
                        },
                        onTabs = {
                            sniffOpen = false
                            browserController.openTabs()
                        },
                        onOpenSettings = {
                            sniffOpen = false
                            // 设置是底部弹窗：关掉就回到当前那个网页，用户不算被带走
                            settingsOpen = true
                        },
                        // 「更多功能」弹窗的开关由 AppScreen 持有：页面右上角那枚按钮
                        // 与坞上的 ⋮ 拨的是同一个开关（见 browserMoreOpen）
                        moreOpen = browserMoreOpen,
                        onMoreOpenChange = { browserMoreOpen = it },
                        onPanelsOpenChange = { browserDockPanelsOpen = it },
                        quickPrefixAppender = quickPrefixAppender,
                        onEnginePick = { key ->
                            SearchEngineDetector.setEngine(context, key, pinned = true)
                            searchEngineKey = key
                            // 若正停在旧引擎的搜索结果页：带同样的关键词换新引擎重搜
                            browserController.pickEngine(key)
                        }
                    )
                    }

                    // 底部导航：两个首页共用的最底下一行。
                    // 进入搜索页 / 普通网页时向下滑出，回来时向上滑入。
                    AnimatedVisibility(
                        visible = navVisible,
                        // 向下滑出的同时收起占位：上方地址栏跟着**连续下移**，
                        // 不会在动画结束时才"啪"地掉一截
                        enter = slideInVertically(tween(220)) { it } +
                            expandVertically(tween(220)) +
                            fadeIn(tween(180)),
                        exit = slideOutVertically(tween(200)) { it } +
                            shrinkVertically(tween(200)) +
                            fadeOut(tween(160))
                    ) {
                        Box(
                            modifier = Modifier
                                .fillMaxWidth()
                                // 再向下移一档后又回调一点：略高于手势条，不贴死底边
                                .padding(bottom = (navBottom - 4.dp).coerceAtLeast(0.dp)),
                            contentAlignment = Alignment.Center
                        ) {
                            // 底栏这一组（导航胶囊 + 添加按钮）**整组居中**：
                            // 用户 2026-12-03："底部导航加上新建任务按钮应该是居中的，而不是
                            // 新建任务按钮不在居中范围内" —— 上一版把按钮 align(CenterEnd)
                            // 贴在屏幕右缘，胶囊自己居中，读起来是"胶囊偏左、按钮另挂一枚"。
                            // 现在两者同属一条 Row，Row 自己居中，胶囊随整组左移一点点。
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                HomeNavBar(
                                    selected = page,
                                    onSelect = { page = it },
                                    backdrop = backdrop,
                                    lift = navLift,
                                    pill = navPill,
                                    animationScope = navAnimationScope,
                                    // **不再铺满整行**（用户 2026-12-01："没必要一定要把
                                    // 底部空间占满，刚刚好就行了"）：胶囊按内容宽度居中
                                    modifier = Modifier.height(NAV_HEIGHT)
                                )
                                // 「添加任务」（2026-12-03 从顶栏搬下来）：独立的一枚液态玻璃圆片，
                                // 与胶囊之间隔 [NAV_FAB_GAP]。
                                //
                                // **两个首页都画这枚按钮**（2026-12-03 用户："添加任务按钮，
                                // 即使切换到浏览器页面，在首页时也应该显示"）。早先只在任务页，
                                // 切到浏览器首页它就没了，同一个位置空出一个缺口。
                                //
                                // 这里**不再判页面**：能进到这个 AnimatedVisibility 的内容里，
                                // 就说明 [navVisible] 为真 —— 也就是正停在任务页 / 浏览器首页，
                                // 或者它们正在滑出（此时靠 [addFabAlpha] 淡出）。
                                //
                                // 外面这层 Box 不是为了布局，而是为了**中线对齐**：胶囊在
                                // [NAV_HEIGHT] 里让掉底部 [NAV_BOTTOM_GAP] 的呼吸，可视高 62dp；
                                // 圆按钮若直接放进 Row 会按 68dp 居中，比胶囊中线高 3dp。
                                // 这层裁成 62dp 再把圆片居中，两枚玻璃的中心就在同一条线上。
                                Spacer(Modifier.width(NAV_FAB_GAP))
                                Box(
                                    modifier = Modifier
                                        .height(NAV_HEIGHT)
                                        .padding(bottom = NAV_BOTTOM_GAP),
                                    contentAlignment = Alignment.Center
                                ) {
                                    LiquidGlassCircleButton(
                                        backdrop = backdrop,
                                        onClick = { showAddTask = true },
                                        enabled = state.connected,
                                        modifier = Modifier
                                            .size(ADD_FAB_SIZE)
                                            // 未连接时整枚再淡一档（弹窗里也加不了任务，灰掉比
                                            // "点了没反应"诚实）。只到 0.6：0.45 那档实测把
                                            // 玻璃压得只剩一圈边的轮廓，读起来是"这枚按钮坏了"。
                                            // 与 [addFabAlpha] 相乘：页面切换的淡出 / 连接态的
                                            // 变灰互不覆盖。
                                            .alpha(addFabAlpha * if (state.connected) 1f else 0.6f)
                                    ) {
                                        Icon(
                                            LerxuIcons.Add,
                                            contentDescription = stringResource(R.string.add_task),
                                            tint = MaterialTheme.colorScheme.onSurface,
                                            modifier = Modifier.size(24.dp)
                                        )
                                    }
                                }
                            }
                        }
                    }
                }
            }
        // 搜索界面的快捷前缀条：挪到系统输入法正上方，自身带背景并直接贴住键盘上沿。
        // 放在根 Box 里而不是坞内部，锚点是 IME 的实际高度（坞已经额外抬高一条让位）。
        // 退场动画期间仍保留在树上，顺着键盘上沿向下滑出并淡出。
        if (searchQuickBarVisible || searchQuickBarProgress > 0.001f) {
            val quickBarHeightPx = with(LocalDensity.current) {
                SEARCH_QUICK_BAR_HEIGHT.toPx()
            }
            SearchQuickPrefixBar(
                modifier = Modifier
                    .align(Alignment.BottomCenter)
                    .fillMaxWidth()
                    .padding(bottom = imeBottom)
                    .graphicsLayer {
                        val p = searchQuickBarProgress.coerceIn(0f, 1f)
                        alpha = p
                        translationY = (1f - p) * quickBarHeightPx
                    },
                enabled = searchQuickBarVisible,
                incognitoActive = browserController.incognitoMode,
                onIncognitoClick = { toggleIncognitoQuick() },
                onPrefixClick = { prefix ->
                    quickPrefixAppender.append?.invoke(prefix)
                }
            )
        }
        }
    }

    // 设置：底部弹窗（用户点名——左返回、中标题；首页只列一级分类，点进去才是具体设置项）。
    // 它盖在任何页面之上，关掉即回到原处，浏览器里正放着的网页 / 视频原地不动。
    if (settingsOpen) {
        SettingsScreen(
            viewModel = viewModel,
            engineVersion = state.engineVersion,
            themePref = themePref,
            onThemeChange = onThemeChange,
            searchEngineKey = searchEngineKey,
            onSearchEngineChange = { key -> searchEngineKey = key },
            adBlock = adBlock,
            onAdBlockChange = { setAdBlock(it) },
            // 语言：当前档位直接读全局状态（改完立刻反映到勾选与整棵树）
            currentLanguage = com.lerxu.android.ui.AppLocale.current,
            onLanguageChange = onLanguageChange,
            onDismiss = { settingsOpen = false }
        )
    }

    // 历史记录：同样是一张底部弹窗，盖在当前页面之上（见 historyOpen 的说明）。
    // 点某一行＝去那个地址：**先关弹窗再导航**，否则动画会和页面加载抢同一拍；
    // 路由交给控制器（openFromUi：与首页面板里点一条历史走同一条路），界面只负责切到浏览器页
    if (historyOpen) {
        BrowserHistorySheet(
            entries = browserController.history,
            onOpen = { url ->
                historyOpen = false
                page = AppPage.Browser
                browserController.openFromUi(url)
            },
            // 移除模式里按下「删除」：记录是全局一份（控制器持有 + 落盘），
            // 删完这份 entries 自己就变了，弹窗里的列表跟着更新
            onDelete = { urls -> browserController.removeHistory(urls) },
            onDismiss = { historyOpen = false }
        )
    }

    // 书签：与历史同一套壳（底部弹窗）。点某一行同样**先关弹窗再导航** ——
    // 否则收起动画会和页面加载抢同一拍
    if (bookmarksOpen) {
        BrowserBookmarksSheet(
            bookmarks = browserController.bookmarks,
            onOpen = { url ->
                bookmarksOpen = false
                page = AppPage.Browser
                browserController.openFromUi(url)
            },
            onDelete = { urls -> browserController.removeBookmarks(urls) },
            onDismiss = { bookmarksOpen = false }
        )
    }

    // 添加任务对话框
    if (showAddTask) {
        AddTaskDialog(
            viewModel = viewModel,
            initialUrl = initialIntentData,
            onDismiss = { showAddTask = false }
        )
    }

    // "待选择文件"任务：点击重开文件选择弹窗
    if (selectionTaskGid != null) {
        TaskFileSelectionSheet(
            gid = selectionTaskGid!!,
            viewModel = viewModel,
            onDismiss = { selectionTaskGid = null }
        )
    }

    // 任务详情：从实时状态取任务，进度随引擎刷新
    if (selectedTaskGid != null && !selectionMode) {
        val task = state.tasks.find { it.gid == selectedTaskGid }
            ?: viewModel.getTaskByGid(selectedTaskGid!!)
        if (task != null) {
            TaskDetailSheet(
                task = task,
                viewModel = viewModel,
                onDismiss = { selectedTaskGid = null },
                onDeleteRequest = {
                    pendingDeleteGids = listOf(task.gid)
                    selectedTaskGid = null
                }
            )
        } else {
            // 任务已被删除，自动关闭详情
            selectedTaskGid = null
        }
    }

    // 删除任务二次确认
    val deleteTargets = pendingDeleteGids
    if (deleteTargets != null) {
        DeleteConfirmDialog(
            count = deleteTargets.size,
            deleteFilesApplicable = deleteTargets.isNotEmpty(),
            onConfirm = { deleteFiles ->
                deleteTargets.forEach { viewModel.removeTask(it, deleteFiles) }
                pendingDeleteGids = null
            },
            onDismiss = {
                pendingDeleteGids = null
            }
        )
    }

    // ── 原生播放器：贴在网页里那个播放器的位置上 ──
    // 它**不在这棵 Compose 树里**：一块加在 decorView 上的原生覆盖层（见
    // NativePlayerOverlay，跟网页全屏视频用的那套一模一样）。这里只负责三件事：
    // 开/关、把页面报回来的位置喂给它、以及随界面一起退场。
    // 请求头按当前标签页的 Referer / UA / Cookie 拼（影视站的流几乎都校验防盗链）
    //
    // 开着的时候还要让网页那边"别再全屏"：影视站的播放按钮常在 `play()` 的同一拍里
    // `requestFullscreen()`，那次请求晚到一步就会盖住我们的播放器（见
    // BrowserController.setNativePlayerActive）
    LaunchedEffect(playing != null, localPlaying != null) {
        // 本地播放时也让网页那一路保持接管态：否则从网页视频切去本地播放，
        // 页面自己的播放器会被放出来，和本地声音叠在一起
        browserController.setNativePlayerActive(playing != null || localPlaying != null)
    }
    // 播放器里点「下载」的回调发生在 Compose 之外，用 ref 把最新闭包递进去
    // （与浏览器那条 submitRef 同一个套路）
    val playerDownloadRef = remember { mutableStateOf<(PlayerDownload) -> Unit>({}) }
    val playerOverlay = remember {
        (context as? android.app.Activity)?.let { act ->
            NativePlayerOverlay(
                activity = act,
                onClosed = {
                    playing = null
                    localPlaying = null
                },
                onDownload = { req -> playerDownloadRef.value(req) },
                // 贴在网页里的那一档按返回键：该**网页后退**，而不是先关播放器
                //（用户点名："回退网页时首先关掉的是原生播放器，这是不应该的"）——
                // 能退就退，页面一换播放器自己就收摊了（见 BrowserController.onHostPageNavigated）
                onBackToPage = { browserController.backInPageIfPossible() }
            )
        }
    }
    SideEffect {
        playerDownloadRef.value = { req ->
            // 提交那一刻**再配一次音轨**：播放器打开时音轨可能还没进列表（B 站的音轨
            // 常晚一两只请求），只认打开那一拍的话，下下来就是个没声音的 `.m4s`
            val audio = req.audioUrl.ifBlank {
                playing?.let { browserController.audioPartner(it)?.url }.orEmpty()
            }
            val name = if (audio.isNotBlank()) {
                // 有了音轨，产物就是合成后的 MP4 —— 名字跟着改，别给用户一个 `.m4s`
                req.fileName.replace(Regex("\\.m4s$", RegexOption.IGNORE_CASE), ".mp4")
            } else {
                req.fileName
            }
            submitPlayerDownload(req.copy(audioUrl = audio, fileName = name))
        }
    }
    LaunchedEffect(playerOverlay, playing, localPlaying) {
        val overlay = playerOverlay ?: return@LaunchedEffect
        val local = localPlaying
        if (local != null) {
            overlay.openLocal(local.uri, local.title)
            return@LaunchedEffect
        }
        val item = playing
        if (item == null) {
            overlay.close(notify = false)
        } else {
            // DASH 分离流（B 站那种）：画面与声音是两条地址，把配套的那条音轨找出来
            // 一起交给播放器 —— 只给它画面，用户听到的就是"另一路"的声音甚至没声音
            val audio = browserController.audioPartner(item)
            overlay.open(
                url = item.url,
                title = item.title.ifBlank { item.pageUrl },
                headers = browserController.playbackHeaders(item.url),
                audioUrl = audio?.url.orEmpty(),
                audioHeaders = audio?.let { browserController.playbackHeaders(it.url) }
                    ?: emptyMap(),
                // M3U8 才给下载入口（用户口径：播放 m3u8 内容时右上角显示下载）
                isHls = VideoSniffer.isHlsManifest(item.url, item.mime),
                // 嗅探到的 MIME 一并带上：播前探测拿它当"这是什么容器"的第一手线索
                mime = item.mime,
                // 页面里那个播放器本来就停着 → 我们只换壳、不替他按播放
                startPaused = playingStartPaused
            )
        }
    }
    /**
     * 把播放器此刻该有的状态推给覆盖层。
     *
     * [browserPage] = 现在停在浏览器页。**必须把它一起算进去**：覆盖层是挂在 `decorView`
     * 上的一层，不属于任何 Compose 页面 —— 光看"宿主标签页在台前"判断不出用户已经回
     * 下载器 / 去设置页了，播放器就会一直悬浮在别的页面上（用户点名："返回到下载页或者
     * 切换到设置页，原生视频容器它还不会消失，还是悬浮的"）。
     */
    fun pushPlayerState(browserPage: Boolean) {
        playerOverlay?.update(
            frame = browserController.playerFrame,
            // "真有东西在放"才显示：我们的播放器（[playing]）或网页自己那个播放器
            //（`playerOnScreen`，页面起播时自动接管的那一路）。
            //
            // `playing != null` 那一路**还要加一道"宿主页在台前"**（`playerHostInFront`）：
            // 切到别的标签页之后我们自己的播放器仍在放（声音继续是有意的），但那一层不能
            // 跟着飘到新页面上（用户点名："原生播放器切换页面后，它仍显示"）。
            // `playerOnScreen` 自己已经含了这条，所以不必再套。
            visible = browserPage && (
                browserController.playerOnScreen ||
                    (playing != null && browserController.playerHostInFront)
                ),
            morph = browserController.pageGridMorph,
            target = browserController.pageGridClip,
            alpha = browserController.pageGridAlpha,
            gridProgress = browserController.pageGridProgress
        )
    }
    // 位置走**直连**（页面每报一次位置就当场摆）：不经过 Compose 状态与重组，
    // 滚动时不会慢半拍 —— 用户点名"滚动的时候有轻微偏移"就是这个半拍
    DisposableEffect(playerOverlay) {
        browserController.frameSink = { frame, visible ->
            playerOverlay?.update(
                frame = frame,
                // 与 [pushPlayerState] 同一套判据：切走之后**宿主页不在台前**就不画 ——
                // 后台那一页偶尔还会报一次位置（心跳 / 慢一拍的回调），这里要是只认
                // `playing != null`，那层就会随着这些报告一亮一灭（用户点名的"不断闪烁"）
                visible = page == AppPage.Browser && (
                    visible || (playing != null && browserController.playerHostInFront)
                    ),
                morph = browserController.pageGridMorph,
                target = browserController.pageGridClip,
                alpha = browserController.pageGridAlpha,
                gridProgress = browserController.pageGridProgress
            )
        }
        // 挂上时先把当前状态摆一次（播放器可能已经开着、位置也早就报上来了）
        pushPlayerState(page == AppPage.Browser)
        playerOverlay?.setOnStage(page == AppPage.Browser && browserController.playerHostInFront)
        onDispose {
            browserController.frameSink = null
            playerOverlay?.release()
        }
    }
    // 切 App 页面时**立刻**重推一次：位置是网页主动报上来的，切页面这一下不一定有新位置，
    // 不重推就会停在上一页的状态（播放器留在屏幕上不消失）
    LaunchedEffect(page) {
        pushPlayerState(page == AppPage.Browser)
        playerOverlay?.setOnStage(page == AppPage.Browser && browserController.playerHostInFront)
    }
    // 切**标签页**同理（用户点名："原生播放器切换页面后，它仍显示"）：承载播放器的那一页
    // 被切到后台时这一层要收起来，切回来再出现 —— 光等 [page] 那一次推不到这里
    LaunchedEffect(browserController.activeId) {
        pushPlayerState(page == AppPage.Browser)
        playerOverlay?.setOnStage(page == AppPage.Browser && browserController.playerHostInFront)
    }
    // 原生播放器**后台不播**（用户点名）：应用退到后台 / 回到前台时各推一次
    val playerLifecycleOwner = androidx.lifecycle.compose.LocalLifecycleOwner.current
    DisposableEffect(playerLifecycleOwner) {
        val observer = androidx.lifecycle.LifecycleEventObserver { _, event ->
            when (event) {
                androidx.lifecycle.Lifecycle.Event.ON_PAUSE -> playerOverlay?.setOnStage(false)
                androidx.lifecycle.Lifecycle.Event.ON_RESUME -> playerOverlay?.setOnStage(
                    page == AppPage.Browser && browserController.playerHostInFront
                )
                else -> Unit
            }
        }
        playerLifecycleOwner.lifecycle.addObserver(observer)
        onDispose { playerLifecycleOwner.lifecycle.removeObserver(observer) }
    }

    // 承载播放器的那一页走了（导航走了 / 标签页被关）：播放器跟着结束
    LaunchedEffect(browserController.nativePlayStop) {
        if (browserController.nativePlayStop) {
            playing = null
            browserController.clearNativePlayStop()
        }
    }

    // 发现新版本：底部悬浮卡片（圆角、四周留白不贴边）。
    // 点击「立即更新」→ 按钮原地变为进度条（下载 APK）→ 完成后调起系统安装器。
    val pendingUpdate = availableUpdate
    if (pendingUpdate != null) {
        UpdateNoticeCard(
            update = pendingUpdate,
            downloadState = updateDownloadState,
            onUpdate = { UpdateManager.downloadAndInstall(context) },
            onDismiss = { UpdateManager.dismiss() }
        )
    }
}

// ─── 底部坞：任务页是浏览器按钮，进浏览器后原地变成控制栏 ───

/** 底部坞的两种形态。 */
private enum class DockMode { Launch, Address }

/** 坞的高度：两种形态共用一个高度，形变时不会上下跳。 */
private val DOCK_HEIGHT = 46.dp

/**
 * 底部导航栏（下载器 / 浏览器）**外槽**的高度：网页让位与坞的呼吸都按它算。
 *
 * 2026-12-01 从 56 放到 68（用户点名"液态玻璃导航栏应该放大一点"）：玻璃的折射与
 * 边缘高光需要有**厚度**才读得出来，56dp 里再让掉 6dp 呼吸只剩 50dp，光带挤在一条
 * 窄条上；68dp 之后胶囊的上下弧面才成型，图标（24dp）+ 间距 + 文字（15sp）那一摞
 * 才有上下各 5dp 的呼吸。改这个数会连带把坞与网页让位一起顶高，那是**应有**的联动
 * （外槽就是这个用途），不要为了保持原样去别处补负数。
 */
private val NAV_HEIGHT = 68.dp

/**
 * 底栏右侧那枚独立玻璃按钮（添加任务）的直径。
 *
 * 只比导航栏的**可视高度**（[NAV_HEIGHT] 减掉底部 [NAV_BOTTOM_GAP] = 62dp）小一档：
 * 同高会读成"导航栏的第三格"，再小就成了一枚飘着的附件。56 是 Material 的 FAB 标准径；
 * 与胶囊组成一组（见 [NAV_FAB_GAP]）之后整组 274dp，360dp 的窄屏两边还各剩 43dp。
 */
private val ADD_FAB_SIZE = 56.dp

/**
 * 添加按钮与导航胶囊之间的距离（2026-12-03：两者合成一组居中）。
 *
 * 不能再小：两枚玻璃各有自己的投影，10dp 以下投影会连成一片、读成"一条长栏中间
 * 有个缺口"；也不能大：36dp 屏上整组（208 + 10 + 56 = 274dp）两边只剩 43dp，
 * 再加就从"居中的一组"变成"被推满的两端"。
 */
private val NAV_FAB_GAP = 10.dp

/**
 * 胶囊里每个格子（下载器 / 浏览器）的宽度：整条 = 2 × 它，刚刚好包住内容。
 *
 * 与 [NAV_HEIGHT] 一起放大（88 → 104）：格子宽高比保持不变，图标与文字的呼吸才不变
 * 形。两格合计 208dp，在 360dp 宽的机器上左右还各留 76dp。
 */
private val NAV_ITEM_WIDTH = 104.dp

/**
 * 胶囊与屏幕底（手势条）之间的呼吸：外槽仍是 [NAV_HEIGHT]，这 6dp 从里面让。
 *
 * 历史记录那条多选栏的定位也要用（用户 2026-12-04："让它的位置也保持一致"），
 * 所以不能是 private。
 */
internal val NAV_BOTTOM_GAP = 6.dp

/**
 * 传统模式的工具栏高度：比悬浮坞高一档（46 → 52dp）。
 *
 * 传统浏览器底部控制栏（Chrome 底部栏那种）本来就比"悬浮胶囊"厚实，
 * 46dp 满宽铺开会显得扁；52dp 下 38dp 的地址框上下各留 7dp，读起来是一条工具栏。
 */
private val TRADITIONAL_DOCK_HEIGHT = 52.dp

/** 坞的圆角。 */
private val DOCK_CORNER = AppCorner

/**
 * 首页 / 搜索页那枚**悬浮搜索框**的圆角。
 *
 * 直接对齐「添加任务」那张卡片的 18dp（用户点名："样式就跟添加任务的输入框差不多"）——
 * 它比坞的 23dp 小一档，所以是一枚有直边的圆角矩形，而不是两端全弧的胶囊。
 *
 * ⚠️ 这几个量（圆角 / 高度 / 左右外边距 / 字标间距）**标签网格的首页预览也读**
 *（`BrowserScreen.HomePreview` 要把这张卡片照原样画进缩略图），所以必须是
 * `internal` 而不是 `private` —— 改一个数字两边一起走，不会出现"预览里的卡片
 * 与真卡片差一档"。
 */
internal val SEARCH_BOX_CORNER = AppCorner

/**
 * 首页 / 搜索页悬浮搜索框的高度（含两侧 14dp 外边距那张"卡片"的内高）。
 *
 * 用户 2026-11-29 点名"输入框的大小减少一点"，从 54 收到 50 —— 与「添加任务」
 * 输入行那档 54 相比略薄，但仍是这两屏里最厚的一块（网页态输入框是 38，不许跟着收）。
 *
 * `internal`：首页标签预览也读它（见 [SEARCH_BOX_CORNER] 的说明）。
 */
internal val SEARCH_BOX_HEIGHT = 50.dp

/**
 * 首页 / 搜索页那枚悬浮搜索框的**纯圆角**（只在这一档用，网页态仍是 [AppCorner]）。
 *
 * 2026-12-04 01:19 用户要求"改为纯圆角"，当时取 `SEARCH_BOX_HEIGHT / 2` = 25dp，
 * 两端正好是半圆；03:03 用户："搜索框圆角也减少一点" —— 25 → **20dp**。
 * 50dp 高的框配 20dp 半径就不再是胶囊了：两侧留出 5dp 的直边，
 * 读起来是"很圆的矩形"，而不是一枚药丸。
 */
internal val SEARCH_BOX_PLAIN_CORNER = 20.dp

/**
 * 首页字标（logo）中心线到搜索卡片**顶边**的距离。
 *
 * 字标是 `browser-home.html` 里那张 80dp 高的图（`--brand-h`），但可见字迹只有
 * 41dp、在图片里正好居中 —— 图片盒上下各留着约 20dp 透明留白。所以这里写 55dp
 * 换来的**视觉间距**是约 34dp（55 − 20.5）。用户 2026-11-30 点名"和搜索框之间的
 * 间距减少一点"：原来按页面正中定位，实际空出 72dp。
 *
 * ⚠️ 它是**中心线**到卡顶，不是图片盒底到卡顶（差着半个图高 40dp）——上面那段算式
 * 也是按中心线算的（55 − 20.5 = 34.5）。首页标签预览反过来用这条式子找卡顶位置
 *（`brandY + HOME_BRAND_GAP`，见 BrowserScreen.HomePreview），换成别的口径两边就会错开。
 *
 * `internal`：标签网格的首页预览读它。
 */
internal val HOME_BRAND_GAP = 55.dp

/** 悬浮卡片离屏幕左右 / 底边的手感（与添加任务那张卡片同一档）。 */
internal val SEARCH_BOX_SIDE_PAD = 14.dp
private val SEARCH_BOX_BOTTOM_GAP = 4.dp

/**
 * 收起态工具栏的高度：整条栏**向下收紧**的终点尺寸（用户点名：不要缩成悬浮胶囊，
 * 而是栏自己往下收、只留一条显示链接）。
 */
private val COLLAPSED_BAR_HEIGHT = 30.dp

/**
 * 网页底部固定元素的让位带分几档下发。
 *
 * 跟手收起时这条带子每帧都在变，而下发给网页是跨进程的 `evaluateJavascript`，
 * 每帧一次太贵；而且页面侧收到之后要**遍历整页**（`querySelectorAll('body *')`）
 * 才能算出谁该让位 —— 那个开销不能压在滚动的那几帧上。
 * 所以量化成这几档，档与档之间由网页自己的 300ms 过渡补平。
 */
private const val DOCK_AVOID_STEPS = 3f

/** 两个 dp 之间按进度取值（收起进度是 0..1 的连续量，尺寸都靠它推出来）。 */
private fun lerpDp(from: Dp, to: Dp, t: Float): Dp =
    (from.value + (to.value - from.value) * t.coerceIn(0f, 1f)).dp

/**
 * 坞容器的材质层：整块面板的填充都在这里画，容器自身透明。
 *
 * 轮廓**永远贴着容器本身**：收起是容器自己变矮（见 BrowserDock 的 barHeightNow），
 * 材质跟着裁短，不再缩成一枚悬浮胶囊（用户点名：不要复用悬浮底部导航那一套）。
 * 圆角上限按高度的一半收，避免半径大过高度被画成方角。
 */
private fun Modifier.dockSurfaceMaterial(
    amount: Float,
    cornerTop: Dp,
    cornerBottom: Dp,
    base: Color,
): Modifier = drawWithCache {
    val a = amount.coerceIn(0f, 1f)
    val h = size.height
    // 上下两排圆角**分开给**：传统模式两排都是 0（方角整条），
    // 聚焦态是"上圆下方"（贴边那张形态），平时是四角同圆的悬浮胶囊
    val rTop = minOf(cornerTop.toPx(), h / 2f).coerceAtLeast(0f)
    val rBottom = minOf(cornerBottom.toPx(), h / 2f).coerceAtLeast(0f)
    val path = Path().apply {
        addRoundRect(
            RoundRect(
                Rect(Offset.Zero, size),
                CornerRadius(rTop), CornerRadius(rTop),
                CornerRadius(rBottom), CornerRadius(rBottom)
            )
        )
    }
    onDrawBehind {
        drawPath(path, base.copy(alpha = a))
    }
}

/**
 * 坞本体（那条栏）的填充色：传统模式 / 现代模式共用同一档。
 *
 * 浅色主题要往**更灰**的方向压一档：白色底的控制栏跟大量白色网页糊在一起
 *（用户点名"容易跟背景融为一体"），压到近浅灰才分得开；深色主题的
 * `surfaceContainerHighest` 与页面底色差得足够多，保持不变。
 *
 * [DockAddressContent] 里的输入框**收起时也读它**：那枚输入框在收起过程中会被
 * 两侧让位的按钮一路撑到整行宽，填充必须朝这条栏的颜色走（而不是淡成透明），
 * 否则就是"一个半透明白色大方块铺开盖住链接"。
 */
private fun dockSolidColor(cs: ColorScheme): Color =
    if (cs.background.luminance() > 0.5f) {
        lerp(cs.surfaceContainerHighest, Color.Black, 0.08f)
    } else {
        cs.surfaceContainerHighest
    }

/** 底部导航栏形态的宽度占比（两格：下载器 / 浏览器，留出左右呼吸）。 */
private const val DOCK_LAUNCH_WIDTH = 0.72f

/**
 * 底部常驻的坞（**悬浮**在内容之上，不占布局高度）。
 *
 * 「浏览器按钮 → 控制栏」是**同一个容器在连续变形**：宽窄、底色、内容各走
 * 各自的动画但共用一条时间线，所以看起来是它自己长成了控制栏，而不是一个
 * 控件换成另一个控件。
 *
 * 它挂在页面之外，不随页面切换重建；[visible] 为 false（展开标签网格、
 * 任务页进入编辑模式）时**向下滑走**并淡出，让位给网格 / 底部控制栏。
 */
@Composable
private fun BrowserDock(
    mode: DockMode,
    visible: Boolean,
    /** 底部导航栏在坞下方时，传统模式不再自己垫导航条（避免双重留白）。 */
    navBelow: Boolean = false,
    addressFocused: Boolean,
    modern: Boolean,
    /** 当前是不是深色主题（「更多功能」右上角那枚快捷开关读它）。 */
    darkTheme: Boolean,
    /** 换主题偏好（`light` / `dark`）：与设置里那一档是同一个出口。 */
    onThemeChange: (String) -> Unit,
    /** 广告拦截开关（与设置页那一项共用同一个状态）：快捷条上那枚盾牌读它。 */
    adBlock: Boolean,
    onAdBlockChange: (Boolean) -> Unit,
    /** 坞的实测位置：① 用于排掉标签页缩略图的那一段（**布局位置**，底边那条）；
     *  ② 坞**视觉上的顶边**（首页那枚卡片浮在屏幕中部，和布局位置不是一回事）。 */
    onBounds: (occlusionTopPx: Int, panelTop: Dp) -> Unit,
    onAddressCopied: () -> Unit,
    controller: BrowserController,
    addressValue: String,
    onAddressChange: (String) -> Unit,
    onAddressFocusChange: (Boolean) -> Unit,
    focusRequester: FocusRequester,
    bottomPadding: Dp,
    onLaunch: () -> Unit,
    /** 长按左侧返回键：直接回下载器（退出浏览器）。 */
    onExitBrowser: () -> Unit,
    /** 「更多功能」弹窗里的"历史"：开一张底部弹窗（不切页）。 */
    onHistory: () -> Unit,
    /** 「更多功能」弹窗里的"书签"：开书签弹窗（不切页）。 */
    onBookmarks: () -> Unit,
    /** 「更多功能」弹窗里的"加入书签"：把当前页收进 / 移出书签（由 AppScreen 给提示条）。 */
    onAddBookmark: () -> Unit,
    onTabs: () -> Unit,
    /** 「更多功能」弹窗里的"设置"：切到设置页（这个状态在 AppScreen 手里）。 */
    onOpenSettings: () -> Unit,
    /** 「更多功能」弹窗的开关：状态在 AppScreen（右上角那枚按钮是第二个入口）。 */
    moreOpen: Boolean,
    onMoreOpenChange: (Boolean) -> Unit,
    /** 引擎选择框 / 更多面板是否展开：供 AppScreen 的键盘上沿快捷条让位。 */
    onPanelsOpenChange: (Boolean) -> Unit = {},
    /** 让根部的键盘上沿快捷条能向输入框追加前缀（读实时输入文本）。 */
    quickPrefixAppender: QuickPrefixAppender,
    onEnginePick: (String) -> Unit,
    modifier: Modifier = Modifier
) {
    val colorScheme = MaterialTheme.colorScheme
    val address = mode == DockMode.Address
    // 窗口坐标 / 位移都要 dp ⇄ px：布局回调不是组合上下文，先把密度取出来
    val density = LocalDensity.current

    // 引擎选择框：点地址行左侧的引擎图标展开，坞向上长高（地址行钉在底部）
    var enginePickerOpen by remember { mutableStateOf(false) }
    // 「更多功能」弹窗（用户点名：右侧那枚标签按钮换成"更多"，点开就是它）。
    // **不再是坞里长出来的一块**，而是与播放器设置同款的独立弹窗 —— 与另外两个
    // 面板互斥，同一条"向上长出来"的位置只站一个人。
    // 开关本身在 AppScreen 手里（见 browserMoreOpen）：右上角还有第二个入口。
    // 顶部面板（引擎选择）展开期间不进入收起态：向上长出的面板会被收进屏幕，
    // 用户正在选的东西凭空消失；更多功能虽是弹窗，开着时也一并让坞别收起
    val panelsOpen = enginePickerOpen || moreOpen
    LaunchedEffect(panelsOpen) {
        controller.dockPanelsOpen = panelsOpen
        onPanelsOpenChange(panelsOpen)
    }
    // 收起进度：**单一真相在控制器**（网页滚动逐帧写、坞上拖动写、停下后吸附），
    // 界面只读它、不自己补间 —— 补间会去"追"一个还在动的目标，跟手立刻慢半拍。
    // 各种"不该收起"的场合也不在这里拦（拦了就是一帧硬切，反而跳），
    // 都由下面的 LaunchedEffect 调 expandDock() 让进度**自己补间回 0**
    val collapse = controller.dockProgress
    // 搜索页开着时输入框**始终是展开态**（哪怕键盘已收、焦点已不在）：那是"正在搜索"
    // 的界面，输入框缩成小胶囊会读成"已经退出搜索"（用户点名）。所以收起态在
    // 搜索页里不成立 —— 它由左上角返回键 / 导航来收场。
    val searchOpen = controller.homePanelsOpen

    // ── 首页 / 搜索页：底部只留一枚悬浮搜索框 ──
    // 用户点名：这两屏的"控制栏"只显示搜索框，其他东西（整条栏的材质、回退 / 更多、
    // 引擎徽标 / 刷新）一律不显示；搜索框要圆角悬浮、不贴边，样子跟「添加任务」的
    // 输入框同一档。搜索页（面板展开 / 键盘抬起）仍是这一屏，只是搜索框下面多一条
    // 快捷输入 —— 所以判据只看"是不是首页"，不看焦点。
    //
    // **普通网页（预览态）完全不受影响**：那里 plain 恒为 false，还是原来那条
    // 贴边贴底的整条控制栏（用户点名"预览网页时的底部控制栏不变"）。
    //
    // **不把 visible / tabsOpen 收进判据**：标签网格打开时坞是"整条滑走"，
    // 那一趟若把形态切回工具栏，滑出去的过程中会看见一条灰栏从卡片里长出来。
    // 形态只认"这一屏是不是首页"，回下载器那一趟由代码自己管（mode 变成 Launch）。
    val plain = address && controller.isOnHomePage
    // 0..1 的形态进度：材质淡出、两端按钮收掉、栏高度换成搜索框那一档都走它，
    // 首页 ⇄ 网页之间是连续形变，不是"两个组件切换"
    //
    // **300ms，与坞的其它形态量（宽度 / 边距 / 高度 / 圆角）完全同一条时间线**：
    // 之前这里走 320，材质另走 340 —— 三条错开，回网页时看着像"卡片淡出、
    // 栏又淡入"（用户点名"像是两个组件在来回交替"）。现在只有一个进度源
    val plainLift by animateFloatAsState(
        targetValue = if (plain) 1f else 0f,
        animationSpec = tween(300, easing = FastOutSlowInEasing),
        label = "dockPlainLift"
    )

    /**
     * 网页里那层**贴底整宽**的弹窗（全宽操作条 / 半屏弹窗 / 登录罩）。
     *
     * 这种元素由注入脚本判定后**不再上移**（抬起来必定在下方留一条空隙 —— 用户
     * 点名的问题），改成让坞自己让位：
     * - **网页自己的底部导航**（矮的）→ **坞原地不动**（用户点名："悬浮控制栏应该仍在
     *   底部"）：脚本把那条栏**向上延伸**（转 content-box + 补底部内边距），背景铺到底、
     *   内容抬到坞之上，坞就装在这条栏里。这一档**不报高度**，所以这里算出来的抬升是 0，
     *   界面只用 `bottomBarPresent` 收掉那条压暗渐变；
     * - **高一些的整宽条**（底部操作条 / 半屏卡）→ 坞整体**抬到它上面**去；
     * - 整屏覆盖的 → 坞**滑走藏起来**，别去盖人家的按钮（见下面的 progress）。
     *
     * **只在现代模式生效**：传统模式的网页本来就预留了底边（见 `bottomInset`），
     * 工具栏贴底不透明、不需要让位。这一层的判定不能只看上报值 —— 脚本是跟着
     * 页面活的，从现代切回传统后它还会把弹窗报上来（用户点名：传统浏览器触发了
     * 底部全覆盖弹窗的避让）。控制器里那份上报值在切方案时已作废（见
     * `BrowserController.updateDockAvoid`），这里再按方案兜一道。
     */
    // `address` 也进判据：让位只在**浏览器页的地址形态**下成立。网页上报值挂在当前
    // 标签上，离开浏览器页（下载器那侧的"浏览器"按钮 = Launch 形态）它并不会清零 ——
    // 抬起来的坞会在按钮下方留出一条空白（用户点名）
    val overlayPx = if (modern && address) controller.bottomOverlayPx else 0
    val overlayAll = if (modern && address) controller.bottomOverlayAll else false
    // 抬多少：让坞的**底边正好落在弹窗上沿**。坞本身已经离屏底 `bottomPadding`
    //（导航条 + 4dp），所以只需补上差额；矮于这段间距的弹窗不用抬
    val overlayLift by animateDpAsState(
        targetValue = when {
            overlayAll -> 0.dp
            else -> (overlayPx - bottomPadding.value).coerceAtLeast(0f).dp
        },
        animationSpec = tween(260, easing = FastOutSlowInEasing),
        label = "dockOverlayLift"
    )
    LaunchedEffect(mode, visible) {
        if (!visible || mode != DockMode.Address) {
            enginePickerOpen = false
            // 离开地址形态时一并收起更多功能弹窗：它是盖住整屏的独立弹窗，
            // 留在场上会挡住切换后的界面
            onMoreOpenChange(false)
        }
    }
    // 浏览器按钮形态 / 坞不在场 / 搜索页开着 / 首页那枚悬浮搜索框：这几种场合收起态都不成立。
    // 同时把"坞在不在场上"同步给控制器 —— 只靠界面拦是不够的：跟手是网页那边
    // **主动**推上来的，页面自己的自动滚动也会推（见 dockEngaged）。
    // 首页 / 搜索页里**不让网页推收起**：那两屏只有一枚卡片，缩起来没有意义。
    LaunchedEffect(address, visible, searchOpen, plain) {
        controller.dockEngaged = address && visible && !plain
        if (!address || !visible || searchOpen || plain) controller.expandDock()
    }
    // 首页 / 搜索页里引擎选择框不该留在场上：搜索框上没有那枚按钮（见 DockAddressContent
    // 的 engineHide），留着弹窗只会盖住搜索结果。
    //
    // ⚠️ 「更多功能」**不在这里关**：2026-12-04 15:1x 起页面右上角多了一枚入口
    //（见 AppScreen 的 HomeTopIcon 那一排），首页上也能开它。原来这条把 `moreOpen`
    // 一并清掉，会变成"点了右上角按钮、弹窗闪一下就没了"。
    LaunchedEffect(plain) {
        if (plain) {
            enginePickerOpen = false
        }
    }
    // 聚焦的那一刻把收起态归位：网页里上一次滑动留下的进度若不抹掉，等会儿
    // 一失焦就会**凭空**缩成胶囊（收起动作该由下一次滑动决定）。
    // 地址栏聚焦期间输入法还压着、正在输入，坞缩成小胶囊会读成"样式错乱"
    LaunchedEffect(addressFocused) {
        if (addressFocused) controller.expandDock()
    }
    // 回到自家首页（含系统返回手势从网页退回）也要归位：首页没有"滚动让位"的语义，
    // 退回来时坞还缩着一枚胶囊就不对了（用户点名）。只在 isHomePage **变化**时归位，
    // 所以不影响"在首页把坞拖下去"这个手势
    LaunchedEffect(controller.isHomePage) {
        if (controller.isHomePage) controller.expandDock()
    }
    // 系统手势条那一截（导航条 inset）：现代模式网页铺到屏幕底，网页自己的
    // 贴底底部导航会有一截落进小横条区域 —— 下发给脚本让它向上延伸
    val navBottom = WindowInsets.navigationBars.asPaddingValues().calculateBottomPadding()
    /**
     * 引擎选择框展开时，控制栏**向上长高**多少（一行两个引擎）。
     *
     * 两种形态共用这一档高度，只是"谁变高"不同：
     * - 普通页：坞自己变高，选择框占据长出来的上半截（地址行仍钉在下面）；
     * - 首页 / 搜索页：**卡片自己变高**，选择框在卡片内部、输入行上方 ——
     *   用户本轮点名"应该还是输入框向上扩展，而不是额外出现一个组件"。
     *
     * 坞的高度算式两种形态都加这一截（卡片在坞里，卡片高了坞就得跟着给位置），
     * 所以不再区分 plain / 非 plain。
     */
    val pickerHeight by animateDpAsState(
        targetValue = if (enginePickerOpen) ENGINE_PICKER_HEIGHT else 0.dp,
        animationSpec = tween(300, easing = FastOutSlowInEasing),
        label = "enginePickerHeight"
    )
    // 聚焦时向下长出「常用前缀」条：坞整体跟着长高（地址行上移、前缀条占住原来的位置）。
    // **普通网页面板（引擎选择框）展开时不再为它留高度** —— 面板一开前缀条就收了，
    // 继续留着高度只会变成地址行下方的一段空白。
    // 搜索界面（plain）这一截是**功能按钮区**：只要搜索页还开着（含输入框向下拖收起、
    // 键盘已收的状态）就常驻，不跟着聚焦状态一起收起；但引擎选择等面板展开时先收起，
    // 把空间让给向上展开的选择面板，面板关闭后再回来。
    val prefixExtra by animateDpAsState(
        targetValue = if (address) {
            if (plain) {
                if ((searchOpen || addressFocused) && !panelsOpen) {
                    SEARCH_ACTION_HEIGHT
                } else {
                    0.dp
                }
            } else if (addressFocused && !panelsOpen) {
                DOCK_PREFIX_HEIGHT
            } else {
                0.dp
            }
        } else {
            0.dp
        },
        animationSpec = tween(300, easing = FastOutSlowInEasing),
        label = "dockPrefixExtra"
    )

    // 三条同源的过渡：宽度、底色、内容 —— 合成一次形变
    val morphSpec = tween<Float>(340, easing = FastOutSlowInEasing)
    val widthFraction by animateFloatAsState(
        targetValue = if (address) 1f else DOCK_LAUNCH_WIDTH,
        animationSpec = morphSpec,
        label = "dockWidth"
    )
    // 控制栏形态：靠**色板明暗差**表达悬浮层级（不带描边、不带阴影）。
    // 浅色主题要往**更灰**的方向压一档：白色底的控制栏跟大量白色网页
    // 糊在一起（用户点名"容易跟背景融为一体"），压到近浅灰才分得开；
    // 深色主题的 surfaceContainerHighest 与页面底色差得足够多，保持不变。
    val solidColor = dockSolidColor(colorScheme)
    // 坞本体：传统/现代都是纯色不透明。填充由**常驻绘制层**承担
    //（见 dockSurfaceMaterial）：材质不再条件式挂载 —— 收起/展开时整块材质向胶囊
    // 收缩/长回、同时淡出/淡入，和坞的形变共用一条 300ms 时间线，
    // 不再是"瞬间消失 + 瞬间出现"
    val progress by animateFloatAsState(
        // 整屏覆盖的弹窗（登录罩）在场时干脆让开：全屏弹窗的底部按钮不该被坞盖住
        targetValue = if (visible && !overlayAll) 1f else 0f,
        animationSpec = tween(260, easing = FastOutSlowInEasing),
        label = "dockVisibility"
    )
    // 材质整体显隐：**只有地址形态有填充** —— 任务页的底部导航栏是纯图标 + 文字，
    // 不带背景（用户点名）。
    //
    // **首页 / 搜索页不画**（用户点名：那两屏只显示搜索框）：整条栏的材质随
    // [plainLift] 淡掉，屏幕上只剩那枚悬浮搜索框（它自己带底色与投影，见
    // DockAddressContent）；回网页时材质再淡回来。
    //
    // **引擎选择框展开时不补色**：首页 / 搜索页里它是**卡片自己向上长出来的一截**
    // （同一张卡，见 DockAddressContent 里 Surface 的高度）；普通页里它长在控制栏
    // 内部、坞自己的材质照常画着 —— 两种形态都不需要额外补一层
    // **直接由 [plainLift] 推，不再套第二层补间**：之前这里是
    // animateFloatAsState(target = 1 - plainLift)，等于让材质再去追一条**已经在动**
    // 的曲线 —— 相位永远慢半拍：回网页时先看到卡片落到底，随后一条灰栏才淡入，
    // 读起来就是"两个组件在来回交替"（用户本轮点名）。现在两者同源、同一帧到位
    val materialAmount = if (address) 1f - plainLift else 0f
    // 浏览器按钮形态整体下沉一点：更贴底部（按钮无背景，位移不会带动控制栏）
    val launchDrop by animateDpAsState(
        targetValue = if (address) 0.dp else 6.dp,
        animationSpec = tween(340, easing = FastOutSlowInEasing),
        label = "dockLaunchDrop"
    )

    /**
     * 传统模式（非现代）的浏览器控制栏：**贴边、贴底、方角的一整条工具栏** ——
     * 就是传统浏览器底部那条形态。
     *
     * 现代模式是"悬浮的一块玻璃"，传统模式则应该像网页的一部分：16dp 外边距、
     * 6dp 顶部留空、23dp 圆角、悬浮 4dp 这些悬浮特征**全部归零**，换成
     * ① 满宽贴边、② 底边贴住屏幕底（导航条那一截用同色垫出来，不是露底色）、
     * ③ 方角 + 顶部一条发丝分割线。这些量都走动画，切换模式时是连续形变。
     *
     * **首页 / 搜索页不算这一档**（[plain]）：那两屏没有"整条工具栏"，
     * 只有一枚悬浮的搜索框 —— 贴边 / 贴底 / 方角全部反着来，见下面各处 plain 分支。
     */
    val docked = address && !modern && !plain
    // 聚焦态（现代模式）：坞**左右贴边、下面两个角变直角**，上面两个角保持圆角 ——
    // 读起来是从底部升起来的一层，而不是一枚悬浮胶囊（用户点名）。
    //
    // 只动左右与圆角，**不动底部留白**：坞与键盘之间那一截（导航条那点高度）留着，
    // 免得键盘没弹出时坞一头扎到屏幕最底、盖住小横条
    val flush = address && modern && addressFocused
    val dockSidePadBase by animateDpAsState(
        // 与网页上的坞**同一档**（用户点名：搜索页的坞左右间距要和网页上一致）：
        // 16dp；聚焦贴边那一档是 0。
        //
        // **首页 / 搜索页相反**：搜索框是一枚浮起来的小卡片，左右各留
        // [SEARCH_BOX_SIDE_PAD]（与添加任务那张卡片同一档），"不贴边"正是用户点名的
        targetValue = when {
            plain -> SEARCH_BOX_SIDE_PAD
            docked || flush -> 0.dp
            else -> 16.dp
        },
        animationSpec = tween(300, easing = FastOutSlowInEasing),
        label = "dockSidePad"
    )
    // 收起态左右再收到 4dp（用户点名：收起状态下输入框两侧的间距还要减少）。
    // **跟手直算、不套补间** —— 与其它跟手量同源，补间会让它慢半拍；
    // 用 lerpDp 按进度插值，两档（首页 8 / 其它页 16）都平滑地往 4dp 收
    val dockSidePad = if (docked || flush || plain) {
        dockSidePadBase
    } else {
        lerpDp(dockSidePadBase, 4.dp, collapse)
    }
    val dockTopPad by animateDpAsState(
        targetValue = if (docked || plain) 0.dp else 6.dp,
        animationSpec = tween(300, easing = FastOutSlowInEasing),
        label = "dockTopPad"
    )
    // 上面两个角：传统模式 0（方角整条）；首页那张卡片的材质（只在引擎选择框展开时
    // 出现）跟卡片同一个圆角，两块才是同一张卡；其余是悬浮胶囊的 23dp
    val dockCorner by animateDpAsState(
        targetValue = when {
            docked -> 0.dp
            plain -> SEARCH_BOX_CORNER
            else -> DOCK_CORNER
        },
        animationSpec = tween(300, easing = FastOutSlowInEasing),
        label = "dockCorner"
    )
    // 下面两个角：聚焦态也收成直角（与"贴边"配套，见 flush）
    val dockCornerBottom by animateDpAsState(
        targetValue = when {
            docked || flush -> 0.dp
            plain -> SEARCH_BOX_CORNER
            else -> DOCK_CORNER
        },
        animationSpec = tween(300, easing = FastOutSlowInEasing),
        label = "dockCornerBottom"
    )
    // 传统模式：导航条那一截由工具栏自己垫（背景同色、内容不进去），
    // 所以外层不再留 bottomPadding、也不做"抬到弹窗上面"那套（传统模式网页本来就预留了底边）
    // 聚焦展开时坞也**贴到屏幕底**（与左右贴边配套 —— 用户点名：聚焦后它和底部的
    // 系统组件之间不应该有间距）。导航条那一截改由坞内部垫出来（同传统模式），
    // 内容与系统横条仍然互不侵犯。
    //
    // 两段都**走补间**、与左右/圆角同一条 300ms 时间线：之前是布尔直算，聚焦那一下
    // 底边"啪"地贴到底（用户点名：底部延展是直接跳的，应该有动画）
    val dockBottomPad by animateDpAsState(
        // 首页 / 搜索页：卡片浮在导航条上方一点，不是贴死屏幕底
        targetValue = if (plain) {
            bottomPadding + SEARCH_BOX_BOTTOM_GAP
        } else if (docked || flush) {
            0.dp
        } else {
            bottomPadding + overlayLift
        },
        animationSpec = tween(300, easing = FastOutSlowInEasing),
        label = "dockBottomPad"
    )
    val dockNavStrip by animateDpAsState(
        targetValue = when {
            // 底部导航栏在坞下方：传统模式的导航条由导航栏自己让出
            docked && navBelow -> 0.dp
            docked || flush -> navBottom
            else -> 0.dp
        },
        animationSpec = tween(300, easing = FastOutSlowInEasing),
        label = "dockNavStrip"
    )
    // 顶部那条发丝分割线的厚度（也要算进高度里，内容区高度才稳定）。
    // **只有传统工具栏有**：首页那枚搜索框是独立的悬浮卡片，它上方的网页不该被
    // 一条线切开（用户点名：那两屏只显示搜索框）
    val dockDivider = if (docked) 1.dp else 0.dp
    // 整条栏的高度：传统工具栏更厚实一档；首页 / 搜索页换成搜索框那一档（54dp）；
    // 高度也走动画，切换形态时是连续长高而不是跳变
    val dockBarHeight by animateDpAsState(
        targetValue = when {
            plain -> SEARCH_BOX_HEIGHT
            docked -> TRADITIONAL_DOCK_HEIGHT
            else -> DOCK_HEIGHT
        },
        animationSpec = tween(300, easing = FastOutSlowInEasing),
        label = "dockBarHeight"
    )

    /**
     * 当前工具栏的实际高度：**跟手连续**地向下收紧到 [COLLAPSED_BAR_HEIGHT]。
     *
     * 不再把整块材质缩成胶囊（用户点名：不要复用悬浮底部导航那一套）——
     * 收的是栏本身：底边贴着屏幕底不动，顶边一路往下压，最后只留一条显示链接。
     * 直接用跟手进度插值，不套补间，滚动时与手指严丝合缝。
     *
     * 首页 / 搜索页恒为展开（收起态在那两屏不成立，见下面的 expandDock），
     * 所以这里的 collapse 恒为 0，高度就是 [SEARCH_BOX_HEIGHT]。
     */
    val barHeightNow = lerpDp(dockBarHeight, COLLAPSED_BAR_HEIGHT, collapse)

    /**
     * 首页那枚搜索卡片：**从控制栏的位置平移到屏幕中部**（用户点名："在首页时它
     * 应该在中间"）。
     *
     * 只搬**内容**、不搬布局：外面的 Box 留在控制栏的位置（缩略图要排掉的那一段、
     * 面板让位的基准都按它算），里面的 Column 整块上移。卡片的**顶边钉在屏幕中线上**：
     * 点开之后只有下沿往下长（快捷输入 / 搜索按钮），搜索框本身不会被顶上去 ——
     * 用户点名"默认只显示搜索框，点击后向下扩展出控制按钮的区域"。
     */
    val screenHeight = with(density) {
        // 窗口的真实高度（含系统栏）：卡片要落在**屏幕中线**上，不能用
        // Configuration 的可用高度 —— 那份减掉了状态栏 / 导航条，居中的位置会偏高
        val px = LocalWindowInfo.current.containerSize.height
        if (px > 0) px.toDp() else LocalConfiguration.current.screenHeightDp.dp
    }
    val cardHeight = barHeightNow + prefixExtra
    /**
     * 坞**没浮起时**的内容底边（px）。
     *
     * 由下面根 Box 的 `onGloballyPositioned` 写回 —— 它夹在两层 padding 之间
     *（`dockBottomPad` 之后、浮起位移之前），所以量到的是"坞内容在底边那一条"
     * 的坐标，**不含浮起位移**，拿它算 [homeLift] 不会自激。
     *
     * 不能拿 `窗口高 − dockBottomPad` 反推：坞下面还压着**底部导航栏**（Downloader /
     * Browser 那一条），那一截不在坞的内边距里、而在坞的父容器上 —— 反推会整整
     * 少掉一条导航栏（本机实测 198px / 72dp），首页那枚卡片于是浮到中线以上
     *（用户点名"应该在中间"）。
     */
    var anchorFootPx by remember { mutableStateOf(0f) }
    val cardBottomFree = if (anchorFootPx > 0f) {
        with(density) { anchorFootPx.toDp() }
    } else {
        // 首帧还没有实测值：先按"坞底 = 窗口底 − 系统横条"估一档，差的那条导航栏
        // 等实测回来再补（一帧的事，看不见）
        screenHeight - navBottom - dockBottomPad
    }
    val cardTopHere = cardBottomFree - cardHeight
    val cardTopHome = screenHeight / 2 - barHeightNow / 2
    val homeLift = (cardTopHere - cardTopHome).coerceAtLeast(0.dp)
    /**
     * "浮到屏幕中线"这件事**只在真正的首页成立**：搜索页（首页面板展开）里卡片要
     * 回到底边 —— 那一屏下面还有一整屏搜索结果，卡片浮在中间会挡着列表；而且键盘
     * 收起时它读成"没有落回底部"（用户点名两个现象）。
     *
     * ⚠️ **必须是这一条独立、单调的补间**，不能写 `plainLift * (1 - searchLift)`：
     * 从**搜索页**点搜索结果进网页时，`plainLift` 与 `searchLift` 同时从 1 落到 0，
     * 两个系数相乘会先升后降（t·(1−t)，峰值 0.25）—— 坞先向上弹起四分之一行程再
     * 落回去，就是用户点名的"切换到网页时会向上跳一下"。
     * 这里只认"该不该浮"这一个布尔，动画本身是单调的，任何方向切换都不会回弹。
     */
    val floatAmount by animateFloatAsState(
        targetValue = if (plain && !searchOpen) 1f else 0f,
        animationSpec = tween(300, easing = FastOutSlowInEasing),
        label = "dockFloatAmount"
    )

    /**
     * 整页形变正在飞（见 `BrowserController.pageMorphMap`）：**首页那枚卡片跟着网页一起
     * 缩进标签卡**，这一档要接管它的位移与透明度。
     *
     * 用 `derivedStateOf` 只订阅"在不在飞"这个布尔 —— 映射本身每帧都在换，直接在组合里
     * 读它会让整个坞每帧重组一次；真正的数值在 `graphicsLayer` 里（绘制阶段）读。
     */
    val morphActive by remember { derivedStateOf { controller.pageMorphMap != null } }

    /**
     * 坞内容**没形变时**的窗口矩形（px）。
     *
     * 形变映射是"窗口坐标 → 窗口坐标"，而 `graphicsLayer` 的平移是相对**布局位置**的，
     * 所以要拿它当基准：`translation = mapped(rest) − rest`。
     *
     * ⚠️ 量它的那一层**不能带形变**（形变挂在它的子节点上，见下面那个 Box）：
     * 带形变的节点，`boundsInWindow()` 返回的就是映射后的矩形，拿它当基准会自激
     * ——下一帧又按它算，卡片会一路滑回布局位置。
     */
    var dockRestWin by remember { mutableStateOf(Rect.Zero) }

    // ── 让位带：下发给网页，网页里的底部固定元素按它让位 ──
    //
    // 坞收起 / 展开时实时跟着变（收起只剩一枚小胶囊：68px；展开是整条控制栏：88px）。
    // 收起那一档不能再按"整条控制栏"的量算 —— 胶囊又矮又靠下，让位带跟着收一点，
    // 否则悬浮按钮离胶囊太远（用户点名：收起状态下上移的距离要少一点）。
    // 坞被抬到整宽弹窗上面时再叠加那段高度：否则悬浮按钮正好落在抬起来的坞下面。
    // `enabled` = 现代方案：传统模式**要主动把脚本停掉**，不能只下发 0 ——
    // 网页本来就预留了底边，可脚本（含它的 MutationObserver）是跟着页面活的，
    // 留着它传统工具栏仍会按弹窗让位/藏起来（用户点名的 bug）。
    // !address 那档（坞还是"浏览器按钮"形态）保持脚本活着、让位带给 0：
    // 不然进了地址形态还得等下一次注入。
    //
    // **跟手时这个量每帧都在变，但下发给网页是跨进程的 evaluateJavascript** ——
    // 每帧发一次太贵（每个标签页都要发）。所以量化成 DOCK_AVOID_STEPS 档，
    // 只在跨档时下发；网页那边对位移本身挂了 300ms 过渡，档与档之间是平滑补上的
    val avoidStep = (collapse * DOCK_AVOID_STEPS).roundToInt()
    // 坞**可见顶边**离屏幕底的距离（dp；网页里 1 CSS px = 1 dp）：网页那条贴底整宽的
    // **底部导航**要往上延伸多少，答案就是它。
    //
    // 为什么由这边实测下发、而不是让页面照"88 / 68"猜：那个让位带是按某台设备凑出来的
    // 数，换台设备（导航条 0 / 24 / 48dp）、坞收起或展开，它就跟坞的真实位置错开了 ——
    // 错开的方向正是用户看到的那条缝（"底部导航栏离底部控制栏太远，间距应该减少"）。
    // 让位带按**当前实际高度**算：收起时栏只有一条（顶部跟着往下走），
    // 再按整条控制栏的高去算，网页里的悬浮按钮就会离得太远。
    // 材质不再居中收缩（见 dockSurfaceMaterial），所以顶边 = 底边 + 整条高度
    val dockSurfaceHeight = barHeightNow + pickerHeight + prefixExtra +
        dockNavStrip + dockDivider
    val dockVisibleTop = (dockBottomPad + dockSurfaceHeight).value
    // 量化到 4dp 一档（同 DOCK_AVOID_STEPS 的理由：跨进程调用不能每帧一次）
    val barPadPx = if (!address) 0 else (dockVisibleTop / 4f).roundToInt() * 4
    LaunchedEffect(avoidStep, barPadPx, overlayPx, modern, address, navBottom) {
        controller.updateDockAvoid(
            padPx = if (!address) 0 else
                (88f - 20f * avoidStep / DOCK_AVOID_STEPS).roundToInt() + overlayPx,
            enabled = modern,
            gesturePx = navBottom.value.toInt(),
            barPx = barPadPx
        )
    }

    Box(
        modifier = modifier
            .fillMaxWidth()
            .padding(
                start = dockSidePad,
                end = dockSidePad,
                top = dockTopPad,
                bottom = dockBottomPad
            )
            // 坞内容"没浮起时"的底边：夹在两层 padding 之间量（这是**布局位置**，
            // 不含下面那层上移），首页卡片的浮起量以它为准（见 [cardBottomFree]）
            .onGloballyPositioned {
                val b = it.boundsInWindow()
                if (b.bottom > 0f) anchorFootPx = b.bottom
            }
            // 首页那枚卡片"浮到屏幕中线"用**布局位移**（padding）实现，
            // 不用 graphicsLayer：绘制层上的平移不参与指针命中，卡片会
            // "看得见、点不动"（本机实测：点屏幕中部那枚卡片毫无反应，
            // 手指落到它身后的网页上）。padding 让布局位置与视觉位置一致，
            // 触摸区自然跟着走；缩略图让位、面板基准也一并正确。
            .padding(bottom = homeLift * floatAmount),
        contentAlignment = Alignment.Center
    ) {
        // progress 到 0 就整个撤掉：不可见时不再抢触摸事件。
        //
        // **但正在跟手拖网格时不能撤**：网格一开（`tabsOpen`）坞就往下滑走，
        // `progress` 落到 0 时这个节点会被整块移出组合 —— 而手指**还按在输入框上**，
        // 节点一没，正在进行的拖拽手势就被取消，取消分支里的 `settleGrid()` 于是
        // 在手指未松开时先吸附一次：拖到一半停一下，它就自己进去了 / 退出来了
        //（用户点名："拖拽过程中停顿的话，它就自动进入或者退出了，不应该是松开
        // 才触发吸附吗"）。跟手期间把它留在树里（alpha 已是 0、什么都不画），
        // 抬手那一刻 settleGrid 清掉 gridFollow，节点才真正退场。
        //
        // **首页那张卡片在形变期间同样不能撤**：那时它不"滑走"，而是跟网页一起
        // 飞进标签卡（见下面 `pageMorph` 那一档）。撤了就等于半路消失。
        if (progress > 0f || controller.gridFollowing || (plain && morphActive)) {
            // **不用 Surface**：它在链尾带 clip(shape)，首页那枚搜索框往上滑时
            // 会被容器裁掉（只能整块坞一起抬，又变回"两个组件切换"）。
            // 这里换成普通 Box，底色由 dockSurfaceMaterial 自己画整条矩形/圆角，
            // 子内容允许越出栏顶 —— 首页那张卡片、搜索页的快捷输入因此不会被裁掉。
            Box(
                modifier = Modifier
                    .fillMaxWidth(widthFraction)
                    .height(
                        barHeightNow + pickerHeight + prefixExtra +
                            dockNavStrip + dockDivider
                    )
                    // 位移/透明度层放在材质**外面**（链上更靠前）：材质画在这一层里，
                    // 坞滑走/淡出时和它一起动 —— 此前材质挂在层外，
                    // 滑走时只有内容在动、材质留在原地
                    .graphicsLayer {
                        // 形变期间**归零**：首页那张卡片的位移/透明度由里层接管
                        // （跟着整页飞）。外层保持原样，才好在下面量到"没形变时的矩形"
                        if (plain && morphActive) {
                            alpha = 1f
                            translationY = 0f
                            return@graphicsLayer
                        }
                        alpha = progress
                        // 向下滑走（滑出自身高度之外），不是原地缩小
                        translationY = (1f - progress) * 96.dp.toPx() + launchDrop.toPx()
                    }
                    // 坞自己的窗口坐标：抓标签页缩略图时要排掉这一段（见 captureThumbnail）。
                    // 上移走的是 padding，所以这个 Box 的**布局位置就是视觉位置** ——
                    // b.top 直接就是坞的视觉顶边，面板让位按它算（首页那张卡片浮在
                    // 屏幕中部时也准）
                    .onGloballyPositioned {
                        val b = it.boundsInWindow()
                        onBounds(
                            b.top.roundToInt(),
                            with(density) { b.top.toDp() }
                        )
                        // 形变映射的基准矩形（见 dockRestWin）。
                        // **只在"卡片就是那枚搜索框"的静止形态下记**：搜索页（卡片已落回
                        // 底边、下面还挂着快捷输入）与展开引擎框那一档，卡片的矩形都不是
                        // 首页那枚框 —— 拿它当基准会让整块内容在被映射时偏掉一截。
                        // 那一档本就极少能从网格入口进来，退化成"照旧滑走"也无妨。
                        //
                        // 形变期间照样记：真正的缩放/平移挂在**里层**（上面那个 Box），
                        // 所以这里量到的始终是"没被映射过"的位置，不会自激。
                        if (b.width > 0f && plain && !searchOpen &&
                            pickerHeight <= 0.dp && prefixExtra <= 0.dp
                        ) {
                            dockRestWin = b
                        }
                    }
                    // 现代模式：在坞上纵向拖动 = 收起 / 恢复。**同样是跟手的** ——
                    // 往下拖它跟着缩、往上拖跟着长，松手按"过没过一半"吸附
                    //（与网页滚动那一路共用同一套进度与同一个判据）。
                    // 搜索页开着时这段手势整个不挂：那时输入框必须留在展开态；
                    // 地址栏聚焦期间同理 —— 正在输入，不该顺手把坞拖成胶囊。
                    // **首页 / 搜索页也不挂**：那一屏只有一枚卡片，没有"收起成一条"这回事。
                    .pointerInput(modern, address, searchOpen, addressFocused, plain) {
                        if (!modern || !address || searchOpen || addressFocused || plain) {
                            return@pointerInput
                        }
                        // 往下拖满这一段 = 从全展到全收（与网页滚动那一档是两个输入，
                        // 常量都放在 DockFollow 里）
                        val travel = DockFollow.DRAG_TRAVEL_DP.dp.toPx()
                        detectVerticalDragGestures(
                            onDragEnd = { controller.settleDock() },
                            onDragCancel = { controller.settleDock() }
                        ) { _, dragAmount ->
                            // 指尖**还按着**：中间的停顿不算"停手"，吸附留到抬手那一下
                            controller.followDock(dragAmount, travel, settleAfterIdle = false)
                        }
                    }
                    // 收起态下点坞任意处恢复完整形态。
                    // **不要涟漪**：收起后整条坞只有 30dp 高，默认涟漪会沿着
                    // 这一整条铺开一大块高亮，看着像"又一个框盖在链接上"（用户
                    // 点名"出现一个很大的边框盖住链接"）。展开动画本身就够说明了
                    .clickable(
                        enabled = collapse >= DockFollow.SNAP_AT,
                        interactionSource = remember { MutableInteractionSource() },
                        indication = null
                    ) {
                        controller.expandDock()
                    }
            ) {
                // **整体已经由外层 padding 上移**（首页那张卡片浮到屏幕中部）：
                // 这里不再自己叠加位移 —— graphicsLayer 的平移不参与命中测试，
                // 会造成"卡片看得见、手指点不到"。
                //
                // ── 但这层**形变**是例外：它只在标签网格开合的那 380ms 里生效 ──
                //
                // 首页那枚搜索卡片是原生浮层（不在 WebView 里），网页缩进标签卡时它必须
                // 跟着一起缩、一起飞：否则就是用户点名的"搜索框跟首页不是一个图层"
                // ——网页飞走了、搜索框还留在原地，最后缩略图上再冒出一个画出来的框。
                // 用 `BrowserScreen` 同一帧算出的仿射映射搬它，落位那一刻与缩略图上
                // 画的那枚框像素重合，交接读作"同一个组件"。
                Box(
                    modifier = Modifier
                        .fillMaxSize()
                        .graphicsLayer {
                            val map = controller.pageMorphMap
                            if (map == null || !plain || dockRestWin.width <= 0f) {
                                // 不在这一档（或是普通网页、基准还没测到）：
                                // **显式复位** —— 图形层会保留上一帧的值，漏掉这一步
                                // 就会把上一次首页形变的缩放带到别处去
                                scaleX = 1f
                                scaleY = 1f
                                translationX = 0f
                                translationY = 0f
                                alpha = 1f
                                return@graphicsLayer
                            }
                            // 等比缩放 + 平移：基准取本层**没形变时**的窗口左上角，
                            // 目标是它被映射到的地方（见 BrowserController.pageMorphMap）
                            transformOrigin = TransformOrigin(0f, 0f)
                            scaleX = map.scale
                            scaleY = map.scale
                            translationX = map.scale * dockRestWin.left + map.dx - dockRestWin.left
                            translationY = map.scale * dockRestWin.top + map.dy - dockRestWin.top
                            // 透明度跟网页**同一个值**：网页淡完，卡片正好接上
                            alpha = controller.pageGridAlpha
                        }
                ) {
                    // 材质画在**这一层里**（不是外面那个 Box）：它是坞内容的一部分，
                    // 跟着同一个布局位置走
                    Column(
                        modifier = Modifier
                            .fillMaxSize()
                            .then(
                                if (materialAmount > 0f) {
                                    Modifier.dockSurfaceMaterial(
                                        amount = materialAmount,
                                        cornerTop = dockCorner,
                                        cornerBottom = dockCornerBottom,
                                        // 首页那一档要和卡片**同色**（卡片是 surface）：
                                        // 引擎选择框展开时两者上下相接，色差会出现一条分割线
                                        base = lerp(solidColor, colorScheme.surface, plainLift)
                                    )
                                } else {
                                    Modifier
                                }
                            )
                    ) {
                        // 传统模式：顶部一条发丝分割线，把工具栏和网页分开（传统底部栏的标配）
                        if (dockDivider > 0.dp) {
                            Box(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .height(dockDivider)
                                    // 也是"一条横杠"，跟全应用同一个色
                                    .background(lerxuExtraColors.dialogDivider)
                            )
                        }
                        // 普通页：引擎选择框占据长出来的上半截（地址行仍钉在下面）。
                        // 长出来的这一截属于**控制栏**，地址行仍钉在下面 ——
                        // 上一版是链接输入框自己向上长（高到把坞的背景整个盖住），
                        // 读起来像"输入框变成了选择框"，而该长高的是控制栏（用户点名）
                        if (!plain && pickerHeight > 0.dp) {
                            Column(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .height(pickerHeight)
                                    .clipToBounds()
                                    .graphicsLayer {
                                        alpha = (pickerHeight / ENGINE_PICKER_HEIGHT).coerceIn(0f, 1f)
                                    }
                            ) {
                                Box(modifier = Modifier.weight(1f)) {
                                    EnginePicker(
                                        currentKey = controller.engine.key,
                                        onPick = { key ->
                                            onEnginePick(key)
                                            enginePickerOpen = false
                                        }
                                    )
                                }
                            }
                        }
                        Box(modifier = Modifier.fillMaxWidth().weight(1f)) {
                            AnimatedContent(
                                targetState = mode,
                                transitionSpec = {
                                    // 只做交叉淡入淡出：容器本身在连续变形，内容再各自缩放会抖。
                                    // **必须 clip = false**：首页那枚搜索框要先滑出栏顶、
                                    // 到屏幕中间去 —— 默认的 SizeTransform 会把它裁在栏里
                                    (fadeIn(tween(220)) togetherWith fadeOut(tween(160)))
                                        .using(SizeTransform(clip = false))
                                },
                                label = "dockMode"
                            ) { current ->
                                when (current) {
                                    DockMode.Launch -> DockLaunchContent(onLaunch)
                                    DockMode.Address -> DockAddressContent(
                                        controller = controller,
                                        value = addressValue,
                                        onValueChange = onAddressChange,
                                        quickPrefixAppender = quickPrefixAppender,
                                        onFocusChange = { focused ->
                                            // 一开始打字就把选择框收起来，让位给输入
                                            if (focused) enginePickerOpen = false
                                            onAddressFocusChange(focused)
                                        },
                                        focusRequester = focusRequester,
                                        onEngineIcon = {
                                            // 收起态下先恢复完整控制栏，再谈引擎选择。
                                            // **展开之后照样要开面板**：早前是 if/else 二选一，
                                            // 收起判定一旦为真，点多少下都只展开、面板永远出不来
                                            if (controller.dockCollapsed) controller.expandDock()
                                            enginePickerOpen = !enginePickerOpen
                                        },
                                        pickerOpen = enginePickerOpen,
                                        panelOpen = panelsOpen,
                                        searchOpen = searchOpen,
                                        flush = flush,
                                        collapse = collapse,
                                        onMore = {
                                            onMoreOpenChange(!moreOpen)
                                            if (moreOpen) enginePickerOpen = false
                                        },
                                        onCopied = onAddressCopied,
                                        onCollapsedRestore = { controller.expandDock() },
                                        onExitBrowser = onExitBrowser,
                                        docked = docked,
                                        // 首页 / 搜索页：这一枚输入框就是那枚**悬浮搜索框**
                                        // （圆角、卡片底色、投影都按它切换，见 DockAddressContent）
                                        plain = plain,
                                        // 引擎选择框那一截：plain 时卡片自己向上长这么高
                                        pickerHeight = pickerHeight,
                                        // 卡片内的选择框选完：切引擎 + 收起面板
                                        onEnginePick = { key ->
                                            onEnginePick(key)
                                            enginePickerOpen = false
                                        }
                                    )
                                }
                            }
                        }
                        // 传统模式：底边一直贴到屏幕底 —— 导航条那一截用同色垫出来，
                        // 内容不进这一带（所以看着是一条"落到底"的工具栏，而不是悬浮块）
                        if (dockNavStrip > 0.dp) {
                            Spacer(Modifier.height(dockNavStrip))
                        }
                    }
                }
            }
        }
    }

    // 「更多功能」独立弹窗（用户点名：不再从坞里向上长出来，改成与播放器设置同款的
    // 底部弹窗）。关闭由弹窗自己负责（滑动/点遮罩走 onDismiss，每一行点击后也先收起）
    if (moreOpen) {
        DockMoreSheet(
            tabCount = controller.tabCount,
            desktopMode = controller.desktopMode,
            onDesktopMode = { controller.setDesktop(it) },
            darkTheme = darkTheme,
            onToggleTheme = { onThemeChange(if (darkTheme) "light" else "dark") },
            adBlock = adBlock,
            onToggleAdBlock = { onAdBlockChange(!adBlock) },
            onDismiss = { onMoreOpenChange(false) },
            onTabs = { onMoreOpenChange(false); onTabs() },
            onNewTab = { onMoreOpenChange(false); controller.newTab() },
            onHome = { onMoreOpenChange(false); controller.loadHome() },
            onHistory = { onMoreOpenChange(false); onHistory() },
            bookmarked = controller.isCurrentBookmarked,
            canBookmark = controller.canBookmarkCurrent,
            onBookmarks = { onMoreOpenChange(false); onBookmarks() },
            onAddBookmark = { onMoreOpenChange(false); onAddBookmark() },
            onDownloads = { onMoreOpenChange(false); onExitBrowser() },
            onSettings = { onMoreOpenChange(false); onOpenSettings() }
        )
    }
}

/**
 * 搜索界面的快捷前缀条：紧贴系统输入法上沿的整宽背景条。
 *
 * 选项本身不带底色（只是文字）；按住时在选项内部画一圈**圆角且不贴边**的高亮，
 * 松手立即收回。整条挂在键盘正上方，由调用方按 IME 高度定位。
 */
@Composable
private fun SearchQuickPrefixBar(
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    incognitoActive: Boolean = false,
    onIncognitoClick: () -> Unit = {},
    onPrefixClick: (String) -> Unit
) {
    val colorScheme = MaterialTheme.colorScheme
    Row(
        modifier = modifier
            .height(SEARCH_QUICK_BAR_HEIGHT)
            .clip(
                RoundedCornerShape(
                    topStart = SEARCH_QUICK_BAR_CORNER,
                    topEnd = SEARCH_QUICK_BAR_CORNER
                )
            )
            .background(colorScheme.surfaceContainerHigh)
            .padding(horizontal = 6.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Row(
            modifier = Modifier.weight(1f),
            horizontalArrangement = Arrangement.SpaceEvenly,
            verticalAlignment = Alignment.CenterVertically
        ) {
            ADDRESS_PREFIXES.forEach { prefix ->
                QuickPrefixOption(
                    prefix = prefix,
                    enabled = enabled,
                    onClick = { onPrefixClick(prefix) }
                )
            }
        }
        // 最右侧：无痕模式快捷按钮（与左侧前缀选项同高同圆角高亮风格）
        QuickIncognitoOption(
            active = incognitoActive,
            enabled = enabled,
            onClick = onIncognitoClick
        )
    }
}

@Composable
private fun QuickIncognitoOption(
    active: Boolean,
    enabled: Boolean,
    onClick: () -> Unit
) {
    val colorScheme = MaterialTheme.colorScheme
    val interaction = remember { MutableInteractionSource() }
    val pressed by interaction.collectIsPressedAsState()
    val highlight by animateColorAsState(
        targetValue = if (pressed && enabled) colorScheme.onSurface.copy(alpha = 0.09f) else Color.Transparent,
        animationSpec = tween(80),
        label = "quickIncognitoHighlight"
    )
    val tint by animateColorAsState(
        targetValue = if (active) colorScheme.primary else colorScheme.onSurfaceVariant,
        animationSpec = tween(120),
        label = "quickIncognitoTint"
    )
    Box(
        modifier = Modifier
            .size(34.dp)
            .clip(RoundedCornerShape(10.dp))
            .clickable(
                enabled = enabled,
                interactionSource = interaction,
                indication = null,
                onClick = onClick
            ),
        contentAlignment = Alignment.Center
    ) {
        Box(
            modifier = Modifier
                .matchParentSize()
                .padding(2.dp)
                .clip(RoundedCornerShape(8.dp))
                .background(highlight)
        )
        Icon(
            LerxuIcons.Incognito,
            contentDescription = stringResource(R.string.incognito_window),
            modifier = Modifier.size(18.dp),
            tint = tint
        )
    }
}

@Composable
private fun QuickPrefixOption(prefix: String, enabled: Boolean, onClick: () -> Unit) {
    val colorScheme = MaterialTheme.colorScheme
    val interaction = remember { MutableInteractionSource() }
    val pressed by interaction.collectIsPressedAsState()
    val highlight by animateColorAsState(
        targetValue = if (pressed && enabled) colorScheme.onSurface.copy(alpha = 0.09f) else Color.Transparent,
        animationSpec = tween(80),
        label = "quickPrefixHighlight"
    )
    val optionHeight = 34.dp
    val highlightInset = 2.dp
    // 高亮块里文字四周的留白保持一致：先按实际行高算出高亮块上下的留白，
    // 再让横向留白等于同一个值（而不是固定横向 10dp 让上下显得更松）。
    val lineHeightDp = with(LocalDensity.current) { 13.sp.toDp() }
    val verticalInset = (
        (optionHeight - highlightInset * 2f - lineHeightDp) / 2f
    ).coerceAtLeast(0.dp)
    val horizontalTextPadding = highlightInset + verticalInset
    Box(
        modifier = Modifier
            .height(optionHeight)
            .clip(RoundedCornerShape(10.dp))
            .clickable(
                enabled = enabled,
                interactionSource = interaction,
                indication = null,
                onClick = onClick
            ),
        contentAlignment = Alignment.Center
    ) {
        // 高亮层四边各内缩 2dp 并裁成圆角，按住时不会铺满/贴住选项边缘。
        Box(
            modifier = Modifier
                .matchParentSize()
                .padding(highlightInset)
                .clip(RoundedCornerShape(8.dp))
                .background(highlight)
        )
        Text(
            prefix,
            style = MaterialTheme.typography.labelSmall,
            fontSize = 11.sp,
            lineHeight = 13.sp,
            fontWeight = FontWeight.Medium,
            color = colorScheme.onSurfaceVariant,
            maxLines = 1,
            modifier = Modifier.padding(horizontal = horizontalTextPadding)
        )
    }
}

/**
 * 任务页形态：底部导航栏（下载器 / 浏览器）。
 *
 * 用户点名：两个分类一左一右、点击直接切换、图标在上文字在下；
 * **不要底色、不要按压高亮**，选中态只靠图标 + 文字高亮表达。
 */
@Composable
private fun DockLaunchContent(onOpenBrowser: () -> Unit) {
    // 坞的"浏览器按钮"那一档（当前入口只用 Address 形态，这里是兜底）：
    // 这一档没有 haze 源，玻璃会退化成一层染色胶囊 —— 形态仍是同一枚
    Box(contentAlignment = Alignment.Center) {
        HomeNavBar(
            selected = AppPage.Tasks,
            onSelect = { target ->
                if (target == AppPage.Browser) onOpenBrowser()
            },
            backdrop = rememberHazeState(),
            lift = remember { Animatable(0f) },
            pill = remember { Animatable(0f) },
            animationScope = rememberCoroutineScope(),
            modifier = Modifier.height(NAV_HEIGHT)
        )
    }
}

/**
 * 底部导航栏（下载器 / 浏览器）：**悬浮的磨砂玻璃胶囊**（自研，见 `FrostedGlass.kt`）。
 *
 * 口径（用户 2026-12-01 起，多轮）：
 * ① **纯圆角**——两端全圆的胶囊，按 50% 圆角算，**不吃 `AppCorner`**（全局 12dp 在这里
 *    读起来是一块卡片）。这里交给 `RoundedCornerShape(50)`。
 * ② **不必占满**——按内容宽度居中（两个 [NAV_ITEM_WIDTH] 的格子 = 208dp），自己不再
 *    撑满：调用方把它放进居中的容器里，多出来的宽度就是左右留白；离手势条
 *    [NAV_BOTTOM_GAP]。
 * ③ **磨砂玻璃**——走 Haze（`hazeSource` + `hazeEffect`）：把 [backdrop] 采到的
 *    身后内容**高斯模糊 + 按胶囊裁出来**，再压一层**平涂**色，最后补一圈反光。
 *
 *    ⚠️ 2026-12-03：中间试过"自研捕获 + 自己挂 RenderEffect"，五稿全部无效 —— 详见
 *    `FrostedGlass.kt` / 当天的记忆。RenderEffect 作用不到"嵌套图层"的绘制上，而
 *    `rememberGraphicsLayer()` 那枚图层上的 `renderEffect` 干脆完全不生效（半径从
 *    34dp 改到 400px，截图逐像素相同）。接回 Haze 后一次就正确。
 * ④ 选中格是一枚**会滑动的片子**：0/1 两档 320ms，与坞同一条时间线；
 *    **按住能拖着走**（用户 2026-12-01："就跟苹果的那个底部导航栏一样"，见下面的手势块），
 *    拖动中**只有被片子盖住的那部分高亮**（2026-12-02：不按整格切换，边界跟着手指走）。
 *    **轻轻点另一格时，片子按下就走**（2026-12-02 追加），不等抬手：切页仍发生在抬手。
 *    **按住不再放大**（2026-12-02 第三次："恢复大小吧"）：放大那一版在真机上读作
 *    "鼓出胶囊的一坨"，尺寸回到格子里规规矩矩的一枚。
 * ⑤ **不要光晕、不要上下渐变**——边只有外面的投影，玻璃里面是纯平涂。
 */
@Composable
private fun HomeNavBar(
    selected: AppPage,
    onSelect: (AppPage) -> Unit,
    backdrop: HazeState,
    // ── 按压 / 片子位置**由调用方持有**（不在这里 `remember`）──
    //
    // 用户 2026-12-03："**如果直接点击选项的话，它放大后会卡一下再触发动画。**"
    //
    // 根因不在动画本身：底栏挂在 `AnimatedContent` 的**每个页面分支**里，切页那一刻
    // 旧分支整棵树被销毁 —— `remember` 的 `lift` / `pill` 和 `rememberCoroutineScope()`
    // 一起没了，按下去的那条动画（`LiftRun` 的 job）当场被 cancel。日志抓到的现场就是
    // 只有 `press` / `release`，后面 `complete done` / `down start` 一条都没有。
    //
    // 新分支的底栏是**全新实例**：`lift` 从 0、`pill` 从 0 重新开始 —— 于是屏幕上看到的
    // 是"浮起一点点 → 卡住 → 新底栏从平躺状态重来"。
    //
    // 修法：这三样提到 `AppScreen` 层（`AnimatedContent` 之外），两棵树的底栏共用同一枚
    // `Animatable` 和同一个 scope。切页时动画照跑，新实例第一帧就是"已经浮起、片子已在
    // 目标格"。
    lift: Animatable<Float, AnimationVector1D>,
    pill: Animatable<Float, AnimationVector1D>,
    animationScope: CoroutineScope,
    modifier: Modifier = Modifier
) {
    val colorScheme = MaterialTheme.colorScheme
    val dark = colorScheme.background.luminance() < 0.5f
    // 高亮片的位置**自己走**（`Animatable`），不再用 animateFloatAsState：
    // 拖动结束后要从**手指松开的位置**接着滑到目标格，用"目标值驱动"的动画会先跳回旧格
    // 再滑过去（见下面 onDragEnd 的注释）。
    val density = LocalDensity.current
    val haptic = LocalHapticFeedback.current
    val scope = rememberCoroutineScope()
    val itemPx = with(density) { NAV_ITEM_WIDTH.toPx() }
    val padPx = with(density) { NAV_PILL_PAD.toPx() }

    // 拖动中的实时偏移（px，片子左缘相对胶囊起点）；null = 没在拖
    var dragPx by remember { mutableStateOf<Float?>(null) }
    // ── 果冻形变（用户 2026-12-02 深夜："高亮状态按住后拖拽，它应该有那种果冻感"）──
    //
    // 拖拽时片子沿运动方向被**拉长**：前缘伸长得多、后缘只伸三成，同时上下各收一点
    // —— 拉长就变薄，读起来是一团有体积的液体，而不是一个被 `scaleX` 拉过的矩形。
    // 手指停住时形变按帧指数衰减回中（否则按着不动就永久是个长条）；松手再交给一条
    // 低阻尼 spring，它会冲过 0 再荡回来 —— 那两下摆动就是"果冻"。
    //
    // `jellyAmt` 是**有符号**的：正 = 沿 `jellyDir` 拉伸，负 = 横向内收（spring 过冲
    // 时自然出现），两个方向都读得出来。
    var jellyAmt by remember { mutableFloatStateOf(0f) }
    var jellyDir by remember { mutableFloatStateOf(1f) }
    val jellySettle = remember { Animatable(0f) }
    val jelly = if (dragPx != null) jellyAmt else jellySettle.value
    // 逐帧衰减：比"在拖动回调里衰减"可靠 —— 手指停下就不再回调了，但帧还在走
    LaunchedEffect(dragPx != null) {
        if (dragPx == null) return@LaunchedEffect
        var last = 0L
        while (true) {
            withFrameNanos { now ->
                val dt = if (last == 0L) 16f else ((now - last) / 1_000_000f).coerceIn(4f, 40f)
                last = now
                jellyAmt *= exp(-dt / 110f)
                if (abs(jellyAmt) < 0.004f) jellyAmt = 0f
            }
        }
    }
    // 松手后有一小段"交班"期：片子已经交给 `Animatable`，但接手的那条动画是本函数
    // 自己起的，不能同时让下面那个 LaunchedEffect 也去推它（两条动画抢同一个 Animatable
    // 会在中途互相取消，读起来就是抖一下）
    var handingOff by remember { mutableStateOf(false) }
    val currentIndex = if (selected == AppPage.Browser) 1 else 0
    // 手势闭包活的时间比一次重组长（pointerInput 只按 itemPx 重启），选中态要走
    // rememberUpdatedState 读最新值，不能直接闭包捕获
    val liveSelected by rememberUpdatedState(selected)
    val liveIndexState by rememberUpdatedState(currentIndex)

    // 按下的格子（按下就走），**不放大**（2026-12-02 用户："恢复大小吧"）。
    //
    // 取格子 `clickable` 的按压态而不是"拖动已开始"：`detectHorizontalDragGestures` 要越过
    // 触摸斜率才回调 onDragStart，那样"按下去不动"片子是不会动的。按压态在手指落下的
    // 第一帧就为 true。拖动中那条路由手势块自己管。
    //
    // 按压源是**每格一个**：
    // 用户："如果没按住高亮状态，直接按另一个选项，那高亮状态应该划过去，而不是等我
    // 点击了再划过去" —— "按下就走"要求父级知道**按下的是哪一格**，而共享源只给得出
    // 一个布尔，分不出左右。（顶层 `onClick = null` 不挂 `clickable`，发不出按压事件，
    // 所以只有底层的两个 `clickable` 会往源里写，一格一个就够。）
    val tasksPress = remember { MutableInteractionSource() }
    val browserPress = remember { MutableInteractionSource() }
    val tasksPressed by tasksPress.collectIsPressedAsState()
    val browserPressed by browserPress.collectIsPressedAsState()
    val pressIndex = when {
        tasksPressed -> 0
        browserPressed -> 1
        else -> null
    }
    // ── 按住整条放大（用户 2026-12-02 傍晚）──
    //
    // 原话："**按住高亮状态，它应该放大。然后底部导航栏也应该放大，然后高亮状态放大至跟
    // 底部导航栏一样大。底部导航栏放大的同时应该更亮一点。**"
    //
    // 三件事其实是同一件事的三个面，由一个 [lift] 驱动（0 = 常态，1 = 按住）：
    // ① 外壳整体放大 [LIFT_SCALE]（`graphicsLayer` 缩放，不动布局 —— 动布局会让整页重排）；
    // ② 高亮片的 `pad` 收到近 0，于是它**撑到胶囊的边**，视觉上和导航栏一样高；
    // ③ 外壳再叠一层极淡的白，按住时更亮。
    //
    // ⚠️ 上一版删掉放大是因为当时片子会"鼓出胶囊"（用户："恢复大小吧"）。这次口径变了：
    // 片子不是超出外壳，而是**长到外壳那么大**；放大的量给外壳本身。两者一起长才不像
    // 一坨贴上去的色块。
    // ── 浮起 / 退下：由**交互事件**驱动，不是由重组后的布尔驱动 ──
    //
    // 用户原话（2026-12-02 深夜两轮）："**就算直接点击某个选项，高亮状态，它应该也触发
    // 按住动画，而不是直接划过去。**" → 一版之后："**直接点击选项，它并没有触发动画，
    // 而是卡一下，然后直接划过去。**"
    //
    // 第二句不是"太快看不清"，是**动画压根没启动**。日志抓到了现场：
    //
    //     I/LERXU_LIFT: up end started=0 heldMs=0 lift=0.0
    //
    // `started == 0` 说明 `LaunchedEffect(engaged)` 的启动分支**一次都没跑过**。根因在
    // `collectIsPressedAsState`：按下与抬起**落在同一个输入批次里**（`input tap` 如此，
    // 真人最快的一次轻点也常常如此），`pressed` 先后被写成 true 和 false，而重组只在
    // 批次结束时取一次"最新值" —— 组合永远读不到那个 true，`engaged` 从头到尾是 false。
    // 屏幕上于是只剩片子那条 320ms 的滑动，读起来就是"卡一下、直接划过去"。
    //
    // 修法：绕开"状态"，直接收 `InteractionSource` 的**事件流**。`PressInteraction.Press`
    // 是一条事件，进了 buffer 就一定会被投递、不会被合并；哪怕它后面紧跟一条 `Release`，
    // 按下那一刻动画也已经起起来了，随后的 `Release` 走"补满再退" —— 这正是用户要的
    // "点一下也走完整遍按压"。拖动由 `snapshotFlow { dragPx != null }` 并联进来，两个
    // 信号共用同一枚 [lift]，靠 [LiftRun] 里的 job 互斥，不会互相抢。
    //
    // 时长（[LIFT_UP_MS] / [LIFT_COMPLETE_MS] / [LIFT_DOWN_MS]）比上一版明显放宽：
    // 用户"**不够自然，有点太快了**"。放宽还有第二个作用 —— 缩放的进度按**真实时间**
    // 推进，切页那一下主线程被卡住时，动画越短越容易被整段卡顿吃完。
    val liftRun = remember { LiftRun(animationScope, lift) }
    LaunchedEffect(tasksPress, browserPress) {
        // `merge` 而不是 two collectors：两条事件流按**发生顺序**进同一条队列，
        // 左右两格同时被按这种怪事也不会出现两条动画并行。
        merge(tasksPress.interactions, browserPress.interactions).collect { ev ->
            when (ev) {
                is PressInteraction.Press -> liftRun.press()
                is PressInteraction.Release, is PressInteraction.Cancel ->
                    // 拖动接管时不能收：手指还按着，玻璃得一直鼓着
                    if (dragPx == null) liftRun.release() else liftRun.holdUp()
                else -> Unit
            }
        }
    }
    LaunchedEffect(Unit) {
        snapshotFlow { dragPx != null }.collect { dragging ->
            if (dragging) liftRun.holdUp() else liftRun.runDown()
        }
    }

    // ── 片子是**一枚透镜**：只放大它自己盖住的那一块（用户 2026-12-02 晚）──
    //
    // 原话："**高亮状态边缘的折射效果不应该是这样的呀。我看其他应用是只有高亮状态内的
    // 那个部分是会放大，然后弯曲的，外面部分没有动过。**"
    //
    // 上一版做反了：让片子**外面**那一格跟着长（旧 `itemGrow`，按"片子中心离哪格近"给
    // 倍率）—— 读起来是"整条导航栏在缩放"，而不是"高亮块是一块玻璃"。真正的液态玻璃是
    // 反过来的：被片子**盖住**的那部分内容放大（所以像被透镜掰弯了），片子**外面**的一切
    // 纹丝不动。
    //
    // 做法：倍率只加在**第 ③ 层**上 —— 那一层本来就 `clipPath(片子)` 裁过，再绕片子中心
    // `scale` 一下，就是"片子里的字被放大、到片子边上被裁断"。第 ② 层（外面那份）不缩放，
    // 所以外面完全不动；两层在同一位置，放大后的彩色版把底下那份灰版整个盖住（倍率 > 1，
    // 覆盖面只会更大，不会露出重影）。
    //
    // 只按"按住 / 拖动时"放大（`× lift`）：常态下大一号的图标会读成"选中态更大"，
    // 那是另一种设计，用户要的是**手上那一下**。

    // 片子该在哪儿 = **按下的格子**（按下就动）→ 没有按就退回**已选中的格子**。
    //
    // 用户 2026-12-02："如果没按住高亮状态，直接按另一个选项，那高亮状态应该划过去，
    // 而不是等我点击了再划过去。" 之前这里只绑 `currentIndex`，而切页是 `clickable` 在
    // **抬手**时才发 onClick 的 —— 于是手指压下去到抬起来这整段时间片子一动不动，
    // 观感上就是"等点完才滑"。现在按下的那一刻就开始滑：手指还按着，片子已经到了；
    // 抬手如果没落成点击（手指滑出去取消、或者拖成了拖拽手势），目标退回 `currentIndex`，
    // 片子自己滑回原位。
    //
    // key 用**派生出来的格子序号**而不是 `pressIndex`：按下 B 之后抬手，pressIndex 从 1
    // 变 null、currentIndex 从 0 变 1，两者一抵消目标值没变 —— 若拿 pressIndex 当 key，
    // 动画会在滑到一半时被重起一次 320ms 的 tween（速度掉下去、像卡了一下）。
    val slideTarget = (pressIndex ?: currentIndex).toFloat()
    LaunchedEffect(slideTarget, itemPx, handingOff) {
        // 交班期 / 拖拽期由手势块自己推 `pill`，这里不能抢
        if (handingOff || dragPx != null) return@LaunchedEffect
        val targetValue = slideTarget * itemPx
        // 已经在目标上（例如拖拽刚落位）就别重起一条动画
        if (abs(pill.value - targetValue) < 0.5f) return@LaunchedEffect
        // 帧驱动（见 [animateFrameStepped]）：切页那一下主线程会被建 WebView 卡住，
        // 时间驱动的 tween 恢复后第一帧就跳到终点，读起来是"片子瞬移过去"。
        pill.animateFrameStepped(targetValue, 320, FastOutSlowInEasing)
    }

    // 玻璃的蒙层颜色，**都是平涂**（2026-12-02 用户："它不应该有那个上下渐变的效果"）。
    // 具体色值与配比见 [liquidGlassTint]（三处玻璃共用一档），下面留的是这一档的来历。
    //
    // 改成自研（`FrostedGlass.kt`）之后，"磨砂感"由高斯模糊负责，颜色只剩一件任务：
    // 让这块玻璃在**纯色背景**上也有实体。所以给一层淡蒙 ——
    // 深色下靠白（把近黑背景提亮成一块灰玻璃），浅色下靠浅灰白（白蒙白底等于没蒙，
    // 玻璃会变成一片看不见的塑料）。这一层**不带渐变**：上亮下暗那种"厚度"读起来
    // 就是一枚渐变按钮，不是一块玻璃。
    //
    // 2026-12-02 傍晚（用户："感觉是有一点点模糊的，但是不够模糊，应该是磨砂质感"）：
    // 从 0.66/0.16 抬到 0.72/0.19 —— 只靠加大模糊解决不了"磨砂"，磨砂是"糊 + 一层奶"，
    // 蒙层太薄时那片模糊读起来仍是"清玻璃上面盖了点色"。
    // 2026-12-02 深夜（用户："**底部导航栏的背景没有任何变化**"）：0.72/0.19 那一版
    // 已经把身后糊成一片均匀的奶白 —— 糊得再狠也读不出"背景变没变"，因为**七成以上
    // 的颜色来自蒙层，不来自身后**。磨砂的正确配比是"糊得很狠 + 蒙得很薄"：
    // 形状被彻底打散（看不出是什么），明暗还留得下来（看得出在动）。
    //
    // 浅色这边还有第二个坑：**白蒙白底等于没蒙**。页面底色是 `#F0F4F8` 左右，蒙一层
    // `#F3F5F9@0.55` 算出来 `(241,245,249)` —— 和底色只差 1 个色阶，整条玻璃**消失**，
    // 实测截图里胶囊内外是同一个数：那就是用户说的"没有任何变化"。所以浅色不用白，
    // 用一点**冷灰**（`#DCE2EC@0.50`）：比底色暗 10 个色阶，玻璃才有体积；剩下那 50%
    // 的透过率留给身后的内容。深色那边本来就靠"比底色亮"成立，白 0.14 够用。
    // 色值与蒙层配比统一收在 [liquidGlassTint]（三处玻璃共用一档）。这一档的来历：
    //
    // 2026-12-02 睡前（用户："**底部导航栏的颜色在深色模式下不应该是浅色的，应该符合
    // 深色才对**"）：原来是 `White@0.14` —— 深色页底 `#1E2228` 上叠一层白，算出来是
    // 中灰（约 `#3E4247`），在近黑的界面里整条读成"一块浅色塑料"。深色下的玻璃应该
    // 是**比底略亮一点的深色**，透过去的是暗的背景，不是把背景提亮。
    // 深夜（用户："**之前那个方案行不通，换一种方案……看看能不能让它变得模糊一点**"）：
    // 蒙层 0.60 → 0.46 —— 六成颜色来自这层平涂时，身后糊成什么样都只有四成能透出来，
    // 那正是"看不出模糊"的直接原因；颜色同时抬到 `#2A3038`，薄蒙层才不会让深色玻璃
    // 塌回页底的颜色。2026-12-03 下午（"底部导航背景的透明度增加"）0.46 → 0.34，
    // 同日 15:10（"透明度减少一点"）0.34 → **0.44**：薄到 0.34 时胶囊和页底糊成一片、
    // 边界读不出来，加回一成正好够立住形状，又还没回到"一块实心塑料"。
    // 高亮片只压一层**中性色**：底下就是胶囊的磨砂，再叠渐变只会跟"不要渐变"打架。
    //
    // 2026-12-02 睡前（用户："**高亮状态的颜色应该是普通颜色，而不是蓝色**"）：原来是
    // `primary@0.30/0.42`（品牌蓝），深色下更明显 —— 一整块蓝压在中性灰玻璃上，读起来
    // 是"一枚彩色按钮"，不是"一块被照亮的玻璃"。改成白色系：
    //
    // 浅色下只能到 **0.50**（叠在玻璃上约 `(238,...)`）—— 不能再白。0.78 实测是一枚
    // 纯白卡片：高光 255 只比片子亮 7 个色阶，整条边读不出来，"光泽"也就没了。留着这
    // 二十来级的余量，顶边的白线和底边的暗线才立得住（见 `drawPillChrome`）。
    // 深色下 0.10 只留一层淡淡的提亮（深色里再白就成浅色块了）。
    // 选中与否的"颜色差"改由字色表达（见 `DockNavItem`：highlighted 用 `onSurface`）。
    //
    // 2026-12-02 深夜（用户："**高亮状态按住后应该变得通透一点**"）：常态保持上面这一档，
    // **按住时往下掉一档**（浅 0.50→0.33、深 0.10→0.04）。片子底下就是刚改薄的磨砂玻璃
    // —— 它自己带模糊，蒙层一让开，那层质感就从片子里透出来，读作"手指把一块
    // 玻璃压得更薄更亮"，而不是"按下去反而变成一块实心白卡"。回落由绘制阶段的
    // `lift` 驱动（见下面的 `drawJellyPill`），不参与重组。
    val pillTint = if (dark) {
        Color.White.copy(alpha = 0.10f)
    } else {
        Color.White.copy(alpha = 0.50f)
    }
    // 按住时往下掉多少（alpha）。深色只掉 0.06：那一片本来就只有 0.10，掉太多就整个消失。
    val pillDrop = if (dark) 0.07f else 0.28f
    // 片子里的"液态透镜"（见 `LiquidLens.kt`）：内容录进这枚图层，挂上径向衰减的放大率
    // 再画出来 —— 中心鼓、边缘回到原样，所以边界和外面那份内容天然对齐。
    val lens = rememberLiquidLens()
    // 整条宽度 = 两个格子（**按内容**，不铺满）：这样"胶囊"才刚好包住内容
    val barW = NAV_ITEM_WIDTH * 2
    Box(
        modifier = modifier
            .width(barW)
            // 离手势条一道呼吸（外槽仍是 NAV_HEIGHT，让位算式不动）
            .padding(bottom = NAV_BOTTOM_GAP)
            // 按住时整条放大 —— **必须挂在玻璃 / 阴影之前**。
            //
            // ⚠️ 上一版把这句放在**链尾**，结果只有里面的高亮片和图标长了，玻璃背景
            // 一点没动（用户 2026-12-02 晚："**底部导航栏的背景也应该放大呀**"）。
            // 原因是 `graphicsLayer` 只作用于**它内侧**（链条后面）的绘制：写在链尾，
            // `shadow` / `frostedGlass` / 提亮层这些**写在它前面**的修饰符全在图层外面，
            // 自然不跟着缩放。挪到 padding 之后、shadow 之前，整条（阴影 + 磨砂 + 提亮 +
            // 片子 + 图标）就在同一枚图层里，一起长。
            //
            // 仍然只改绘制变换、不动布局：动布局会让整页重新测量，底栏下面的列表会跟着
            // 抖一下。缩放中心是导航栏自己的盒子（padding 之后），不包含底部那道留白。
            .graphicsLayer {
                val s = 1f + LIFT_SCALE * lift.value
                scaleX = s
                scaleY = s
            }
            // 抬起来：玻璃浮在内容之上要有柔和投影。玻璃自己的边只靠外面这一圈阴影
            // 交代（用户 2026-12-02："边框没必要有那种光晕效果"）。
            .glassShadow(RoundedCornerShape(50))
            // ⚠️ 这里**不能挂 `clip`**（2026-12-03 用户："**为什么高亮状态被限制在底部
            // 导航里面，不应该**"）。`Modifier.clip` 裁的是**整棵子树**：接上 Haze 时把
            // `clip(胶囊)` 写在这个链上，高亮片 / 果冻 / 折射就全被夹在胶囊里了 ——
            // 而它们本该能舔出玻璃外沿（见下面 ① 层的注释）。裁切挪进了独立的玻璃层
            // （本 Box 的第一个子节点），只裁玻璃自己。
            // ── 按住高亮片横向拖（iOS 底部栏的手感）──
            //
            // 三条行为约定：
            // ① **按位移跟手**，不做"跳到手指底下"：从哪一格按下去，片子就从哪儿接着走
            //    （起点取 `pill.value`，连动画进行中也接得上），按下那一刻永远不跳。
            // ② 拖到哪儿，那一片就亮到哪儿（高亮层按片子的覆盖范围裁，见下面的 ③ 层）；
            //    **松手才真正切页** —— 拖到一半就切页会让页面在指下滑走，那不是 iOS 的行为。
            // ③ 越过两格中线给一次轻震：iOS 的"段落感"有一半来自这个 tick。
            //
            // 用 `detectHorizontalDragGestures`（不是 `detectDragGestures`）：竖滑不抢，
            // 列表在导航栏旁边滚动时不会被这条手势截胡。子项的 `clickable` 只有在没越过
            // 触摸斜率时才会收到 up，所以点按照常。
            .pointerInput(itemPx) {
                var startPx = 0f      // 起手时手指的 x
                var startOffset = 0f  // 起手时片子的左缘（接住正在进行的动画）
                var side = 0          // 上次所在的一侧：1 右 / -1 左，用来判"跨中线"
                detectHorizontalDragGestures(
                    onDragStart = { pos ->
                        startPx = pos.x
                        startOffset = pill.value.coerceIn(0f, itemPx)
                        dragPx = startOffset
                        side = if (startOffset > itemPx / 2f) 1 else -1
                        jellyAmt = 0f
                        scope.launch { jellySettle.snapTo(0f) }
                    },
                    onDragCancel = {
                        // 取消（被别的容器抢走 / 手势中断）：片子回原位，不切页
                        val back = if (liveIndexState == 1) itemPx else 0f
                        scope.launch {
                            // 形变**先交班再清拖拽**：顺序反了会先按 0 画一帧（闪一下原尺寸）
                            jellySettle.snapTo(jellyAmt)
                            dragPx = null
                            jellyAmt = 0f
                            launch {
                                jellySettle.animateTo(
                                    0f,
                                    spring(dampingRatio = 0.26f, stiffness = Spring.StiffnessMediumLow)
                                )
                            }
                            pill.animateFrameStepped(back, 220, FastOutSlowInEasing)
                        }
                    },
                    onDragEnd = {
                        val x = (dragPx ?: startOffset).coerceIn(0f, itemPx)
                        val target = if (x > itemPx / 2f) AppPage.Browser else AppPage.Tasks
                        val targetPx = if (target == AppPage.Browser) itemPx else 0f
                        // **先接上再交给动画**：`snapTo(x)` 让 Animatable 的值等于手指
                        // 停下的位置，然后才清 `dragPx`。顺序反了的话，清掉的那一刻会先
                        // 用旧值画一帧 —— 读起来是"松手时片子闪回原格、再滑过去"。
                        handingOff = true
                        scope.launch {
                            pill.snapTo(x)
                            // 形变的交班与片子同理：先 snap 到当前拉伸量，再把 `dragPx`
                            // 清掉，最后让 spring 从"拉到最长"荡回 0
                            jellySettle.snapTo(jellyAmt)
                            dragPx = null
                            jellyAmt = 0f
                            launch {
                                jellySettle.animateTo(
                                    0f,
                                    spring(dampingRatio = 0.26f, stiffness = Spring.StiffnessMediumLow)
                                )
                            }
                            pill.animateFrameStepped(targetPx, 320, FastOutSlowInEasing)
                            handingOff = false
                        }
                        if (target != liveSelected) onSelect(target)
                    }
                ) { change, dragAmount ->
                    // 用**绝对位置**算而不是累加 delta：中间少一帧也不会欠账
                    val raw = startOffset + (change.position.x - startPx)
                    val clamped = raw.coerceIn(0f, itemPx)
                    // 果冻：这一帧走得多就拉得长（约 80px 的位移量到满档），方向决定
                    // 哪一头是"前缘"
                    if (dragAmount != 0f) {
                        jellyDir = if (dragAmount > 0f) 1f else -1f
                        jellyAmt = (jellyAmt + abs(dragAmount) / 80f).coerceAtMost(1f)
                    }
                    val nowSide = if (clamped > itemPx / 2f) 1 else -1
                    if (nowSide != side) {
                        side = nowSide
                        haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                    }
                    dragPx = clamped
                    change.consume()
                }
            }
    ) {
        // ⓪ 玻璃本身：**独立一层**，只有它被胶囊裁 + 走 Haze。
        //
        // 2026-12-03 重构：上一版把 `clip` / `hazeEffect` / `drawWithContent` 直接挂在
        // 外层 Box 的修饰符链上，等于把**高亮片也一起裁了** —— 用户当场看出问题
        //（"高亮状态被限制在底部导航里面，不应该"）。玻璃和内容分开之后，玻璃照旧
        // 是"一枚贴边裁干净的胶囊"，片子 / 果冻 / 折射仍然可以溢出到玻璃外。
        //
        // `matchParentSize()`：不参与父级测量（尺寸仍由下面两个 Row 决定），只跟着铺满，
        // 所以挪出来不会让整条导航栏的宽高变一分。
        //
        // 磨砂 / 蒙层 / 反光的口径**全在 [liquidGlass] 里**：三处玻璃共用一份，
        // 别再在这里自己写 `hazeEffect`（编辑态控制栏那轮就是各抄一份抄歪的）。
        Box(
            modifier = Modifier
                .matchParentSize()
                .liquidGlass(backdrop, RoundedCornerShape(50), lift = lift.value)
        )
        // ① 高亮片本体：一枚比外壳小 [NAV_PILL_PAD] 的胶囊。
        //
        // `offset` 用 lambda 版（px）：拖动时每帧都在变，走 layout 阶段比带 Dp 的重组便宜。
        //
        // 2026-12-02 第三轮：**不再放大、不再渐变**（用户："恢复大小吧"、
        // "它不应该有那个上下渐变的效果"）。放大那一版在真机上读作"鼓出胶囊的一坨"，
        // 尺寸回到格子里规规矩矩的一枚；颜色只剩一层平涂主色，压在胶囊的磨砂之上。
        Box(
            modifier = Modifier
                .offset { IntOffset((dragPx ?: pill.value).roundToInt(), 0) }
                .width(NAV_ITEM_WIDTH)
                .fillMaxHeight()
                // 不再用 `background` + `clip`：果冻要把**前缘拉长、后缘少拉**，一个矩形
                // 做不出这种不对称，得自己画路径（见 drawJellyPill）
                .drawBehind {
                    // ⚠️ **不裁进胶囊**（2026-12-02 晚用户："高亮状态它应该可以显示到，
                    // 导航栏背景之外，而不是被限制在里面"）。上一版用 `clipPath(胶囊)`
                    // 把果冻探出去的部分兜住，读起来是"色块被玻璃夹住"；现在直接放开：
                    // 拖着走的时候片子可以舔出胶囊外沿，溢出到页面上去 —— 玻璃片的边缘
                    // 本来就该压在外面，而不是永远待在玻璃里面。
                    drawJellyPill(
                        // 按住时蒙层收薄 → 底下的磨砂透出来（"通透"），见 pillDrop
                        color = pillTint.copy(
                            alpha = (pillTint.alpha - pillDrop * lift.value).coerceAtLeast(0f)
                        ),
                        // 按住时 pad 收到近 0 再收成**负数**：片子长到胶囊的边，还要探出去
                        // 一点点（用户 2026-12-02 睡前："高亮状态，它应该在按住时，比底部
                        // 导航栏的背景大一点点"）。
                        padPx = pillPadPx(padPx, lift.value),
                        amount = jelly.coerceIn(-0.45f, 1f),
                        dir = jellyDir,
                        // 边框只在按住时出现（用户："高亮状态在没按住时，它不应该有边框。
                        // 按住后，它应该有边框"），亮度跟着 `lift` 一起长出来。
                        gloss = lift.value,
                        dark = dark
                    )
                }
        )
        // ② 底层：两个格子都按**未高亮**画，并且这一层负责全部点击 / 按压态。
        //
        // 片子盖住的那一小块**挖掉不画**（`ClipOp.Difference`）：第 ③ 层会在同一位置
        // 画一份**放大过的**同名内容 —— 两份大小不同的字叠在一起，放大那份每边只多出
        // 十来个像素，字的上缘就会露出下面那套小字，读起来是重影（2026-12-02 晚实测：
        // `Downloader` 顶部一圈灰边）。挖洞 = 只留一份，洞口就是片子的轮廓，正好也是
        // "透镜边界"该有的那道切线。
        Row(
            modifier = Modifier
                .fillMaxSize()
                .drawWithContent {
                    val path = jellyPillPath(
                        itemLeft = dragPx ?: pill.value,
                        itemWidth = itemPx,
                        padPx = pillPadPx(padPx, lift.value),
                        amount = jelly.coerceIn(-0.45f, 1f),
                        dir = jellyDir
                    )
                    // 常态（没放大、没形变）时两份内容逐像素相同，③ 层直接盖住 ② 层就行，
                    // 不必做区域差集 —— `ClipOp.Difference` 是每帧一次的路径运算，点击那
                    // 300ms 里省掉它，正好补一点"点击卡顿"（2026-12-02 晚）。
                    val flat = lift.value < 0.01f && jelly == 0f
                    if (path == null || flat) {
                        this@drawWithContent.drawContent()
                        return@drawWithContent
                    }
                    clipPath(path, ClipOp.Difference) {
                        this@drawWithContent.drawContent()
                    }
                }
        ) {
            DockNavItem(
                icon = LerxuIcons.Download,
                label = stringResource(R.string.nav_download),
                highlighted = false,
                interactionSource = tasksPress,
                onClick = { onSelect(AppPage.Tasks) },
                modifier = Modifier
                    .width(NAV_ITEM_WIDTH)
                    .fillMaxHeight()
                    // **这一层不缩放**：外面那份要一点不动（用户 2026-12-02 晚："外面部分
                    // 没有动过"）。放大只发生在第 ③ 层的片子范围里。
            )
            DockNavItem(
                icon = LerxuIcons.Language,
                label = stringResource(R.string.nav_browse),
                highlighted = false,
                interactionSource = browserPress,
                onClick = { onSelect(AppPage.Browser) },
                modifier = Modifier
                    .width(NAV_ITEM_WIDTH)
                    .fillMaxHeight()
            )
        }
        // ③ 高亮层：同一份内容再画一遍（主色），但**只画在片子覆盖到的范围内**。        //
        // 用户 2026-12-02："被高亮状态覆盖的那个区域，那个选项被覆盖的区域高亮，
        // 而不是一定区域就全部高亮" —— 所以这一层不按"格子"判断，而是拿片子的实际像素
        // 范围去 `clipRect`：拖到两格之间时，左边那格靠右的一半亮、右边那格靠左的一半亮，
        // 明暗的边界跟着手指走，而不是啪地整格翻转。
        //
        // 两层必须逐像素对齐（同一个 Row、同样的宽度、**同样的字重**）—— 否则裁剪边一过，
        // 文字会错位一下。所以 `DockNavItem` 的字重恒定，选中感只由颜色表达。
        Row(
            modifier = Modifier
                .fillMaxSize()
                // ── ① 先记住片子的轮廓，等**折射画完**再切一刀 ──
                //
                // 2026-12-02 睡前（用户："**为什么折射效果显示到高亮状态外面了**"）：
                // 折射的做法是"按位移去采样" —— 片子贴边那一圈去读**里面**的像素，同理
                // 轮廓**外**那一两像素也会去读里面，于是把片子里最亮的笔画"抹"到了轮廓
                // 之外。上一版把 `clipPath` 写在 `graphicsLayer` **里面**（先裁内容、
                // 再顶着色器），着色器仍然能在裁过的贴图上把内容往外抹。
                //
                // 顺序反过来：裁剪写在图层的**外面** —— 着色器随便采样，出片前再切一刀。
                // 片子的轮廓因此是硬边界，外面一个像素都不留。
                .drawWithContent {
                    val path = jellyPillPath(
                        itemLeft = dragPx ?: pill.value,
                        itemWidth = itemPx,
                        padPx = pillPadPx(padPx, lift.value),
                        amount = jelly.coerceIn(-0.45f, 1f),
                        dir = jellyDir
                    )
                    if (path == null) return@drawWithContent
                    clipPath(path) { this@drawWithContent.drawContent() }
                }
                // ── ② 透镜：**只放大片子里这一份内容**，片子外面那份（② 层）纹丝不动 ──
                //
                // 玻璃不是"整块等比放大"，是**渐变的**：片子正中放得最多，越靠边越少，
                // 到片子轮廓上正好回到 1。所以边界处和外面那份内容天然对齐（看不见缝），
                // 中间鼓起来 —— 直的笔画在中间被掰弯，就是用户说的"放大 + 弯曲"
                // （2026-12-02 晚："只有高亮状态内的那个部分是会放大，然后弯曲的，
                // 外面部分没有动过"）。
                //
                // 衰减曲线只能用运行时着色器表达（[LiquidLens]）。**必须挂在
                // `graphicsLayer` 上**：同一枚效果挂到"自己 record 再 drawLayer"的
                // 图层上时，属性存得进却不生效（实测连纯红 AGSL 都不出一个红点）。
                .graphicsLayer {
                    val lensOn = lift.value > 0.004f
                    val bounds = jellyPillRect(
                        itemLeft = dragPx ?: pill.value,
                        itemWidth = itemPx,
                        padPx = pillPadPx(padPx, lift.value),
                        amount = jelly.coerceIn(-0.45f, 1f),
                        dir = jellyDir,
                        height = size.height.toFloat(),
                        leadPx = JELLY_LEAD.toPx(),
                        squashPx = JELLY_SQUASH.toPx()
                    )
                    if (lens != null && lensOn && bounds != null) {
                        renderEffect = lens.effectFor(
                            left = bounds.left,
                            top = bounds.top,
                            width = bounds.width,
                            height = bounds.height,
                            // 折射带**不能盖到内容**：片子里图标顶到上缘只有 7.5dp，带宽一旦
                            // 超过它，图标和文字就整块落在带里被纵向挪开（2026-12-03 用户：
                            // "按住高亮状态后，处于中心区选项的，上下两边就会被拉长"）。
                            // 这里再按片高封一道：矮片子上带会自动收窄。
                            band = minOf(LENS_BAND.toPx(), bounds.height * 0.12f),
                            amount = LENS_SHIFT.toPx() * lift.value,
                            // 色散跟着按下进度淡入：常态为 0（连那条带都不做光谱采样），
                            // 按住到满档才给 [LENS_DISPERSION]
                            dispersion = LENS_DISPERSION * lift.value,
                            maxShift = LENS_MAX_SHIFT.toPx() * lift.value,
                            dispersionMax = LENS_DISPERSION_MAX.toPx() * lift.value
                        )

                    } else {
                        renderEffect = null
                    }
                }
                // ── ③ 内容本体（不再自己裁：上面那一刀统一负责）──
                .drawWithContent {
                    if (lens == null) {
                        // API 33 以下没有运行时着色器：退回**均匀**放大。整排都吹大，
                        // 外层那一刀把它裁回片子形状；边界处会有一道台阶，糙但能用。
                        //
                        // ⚠️ 必须**等比**（x/y 同一个数）。上一版 y 只给了 0.55 倍，读起来
                        // 是"选项被上下拉长"（2026-12-03 用户）。等比放大不会改变字形比例。
                        val x = dragPx ?: pill.value
                        val rr = size.height / 2f
                        val zoom = 1f + LENS_FALLBACK_ZOOM * lift.value
                        scale(zoom, zoom, pivot = Offset(x + itemPx / 2f, rr)) {
                            this@drawWithContent.drawContent()
                        }
                    } else {
                        this@drawWithContent.drawContent()
                    }
                }
        ) {
            DockNavItem(
                icon = LerxuIcons.Download,
                label = stringResource(R.string.nav_download),
                highlighted = true,
                interactionSource = tasksPress,
                onClick = null,
                modifier = Modifier
                    .width(NAV_ITEM_WIDTH)
                    .fillMaxHeight()
            )
            DockNavItem(
                icon = LerxuIcons.Language,
                label = stringResource(R.string.nav_browse),
                highlighted = true,
                interactionSource = browserPress,
                onClick = null,
                modifier = Modifier
                    .width(NAV_ITEM_WIDTH)
                    .fillMaxHeight()
            )
        }
    }
}

/**
 * 底部右下角那枚**独立的液态玻璃圆按钮**（2026-12-03：添加任务从顶栏搬到这里）。
 *
 * 用户原话："将右上角的添加任务按钮移到右下角，底部导航栏的右侧，使用单独的液态玻璃
 * 组件放着"——所以它**不是**导航栏的一部分：自己一枚圆胶囊、自己一层玻璃、自己的投影，
 * 也不参与导航栏的按压放大 / 高亮片那套（那些是"同一条栏"的概念，硬塞进来会读成
 * 导航栏长出个角）。
 *
 * 玻璃口径与 [HomeNavBar] 完全同源（同一枚 `backdrop` 取景源、同一档 tint、同一条反光）：
 *  - API ≥ 31：`hazeEffect` 真模糊；
 *  - API < 31：`RenderEffect` 拿不到，Haze 只会把源原样画一遍 —— 直接换近不透明的平涂
 *    （见 `HomeNavBar` 里那段长注释）。
 *
 * 投影挂在 `clip` **之外**（`clip = false`）：裁了再画阴影，阴影会被自己的形状切掉。
 */
@Composable
private fun LiquidGlassCircleButton(
    backdrop: HazeState,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    content: @Composable () -> Unit
) {
    // 蒙层 / 反光的具体口径见 [liquidGlassTint] / [liquidGlassBody]（与导航栏同一档：
    // 两枚玻璃贴在同一行上，色差一眼就能看出"这一枚是另贴的"）。
    Box(
        modifier = modifier
            .glassShadow(CircleShape)
            .clip(CircleShape)
            // 涟漪裁在圆里（clip 在 clickable 之前）。未连接时不可点，见调用处。
            .clickable(enabled = enabled, onClick = onClick)
            // 磨砂 / 蒙层 / 反光走三处玻璃共用的 [liquidGlassBody]（这里自己裁过了，
            // 而且顺序要保住：`clickable` 在玻璃之前，涟漪才压在反光下面）。
            .liquidGlassBody(backdrop, CircleShape),
        contentAlignment = Alignment.Center
    ) {
        content()
    }
}

/**
 * 画高亮片，带**果冻形变**（用户 2026-12-02："高亮状态按住后拖拽，它应该有那种果冻感"）。
 *
 * [amount] > 0：沿 [dir] 方向被拉长 —— **前缘**伸 [JELLY_LEAD]、**后缘**只伸三成，
 * 上下各收 [JELLY_SQUASH]。为什么前缘比后缘多：液体被拖着走时，前面在"顶"、后面在
 * "跟"，两头等长就成了一个普通的长条，读不出方向。收纵向是体积守恒的暗示（拉长就变薄）。
 * [amount] < 0（spring 过冲）时整体横向内收，是那一下回弹。
 *
 * 边缘见 [drawPillChrome]：**只在按住时出现**（[gloss] = `lift`）—— 一片玻璃被手指压住
 * 时才会显出厚度，常态下那圈线会把"轻飘飘的一片"读成"贴了个描边框"（用户 2026-12-02
 * 睡前："**高亮状态在没按住时，它不应该有边框。按住后，它应该有边框**"）。
 */
private fun DrawScope.drawJellyPill(
    color: Color,
    padPx: Float,
    amount: Float,
    dir: Float,
    gloss: Float,
    dark: Boolean
) {
    val path = jellyPillPath(0f, size.width, padPx, amount, dir) ?: return
    drawPath(path, color)
    drawPillChrome(path, gloss, dark)
}

/**
 * 按住时那圈"边框"：**不是一条均匀的描边**，是一圈**有光源的斜角**。
 *
 * 用户 2026-12-02 睡前："**按住后，它应该有边框。边框应该有那种真实的光泽效果。**"
 * 均匀描一圈只会读成"贴了个 1px 边框"（塑料贴纸感）。真实玻璃片的边是三件事叠出来的：
 *
 * ① **一圈斜角**：同一条线，顶边是白（被光照亮）、底边是黑（背光落影），中间过渡到透明，
 *    描在轮廓正中（半内半外），所以线条脆、不是一条糊开的光；
 * ② **下缘体积阴影**：底部 18% 铺一层 0→0.05 的黑。胶囊是圆的，下半圈本来就背光 ——
 *    比再描一道硬线更像"有厚度的玻璃"；
 * ③ **镜面高光**：上缘中段一道很窄的白，两端淡出。玻璃压住时顶面正对光源的那一小段会
 *    反出一条"窗光"，位置居中、越往两头越淡 —— "光泽"主要靠它。
 *
 * 色散**不在这里**。用户 2026-12-03 凌晨否掉了"沿轮廓描一圈彩边"：
 * "**那个色散好像是跟随弯曲的、折射的，好像是那个选项的文字和图标造成的**" ——
 * 所以它是采样的事，落在 [com.lerxu.android.ui.LiquidLens] 里（三通道取样倍率不同），
 * 彩边只长在被折射的图标和字自己的边上。
 *
 * [strength] 从 0 到 1 起亮：按下时才长出来，抬手时跟着 `lift` 一起退掉。
 */
private fun DrawScope.drawPillChrome(path: Path, strength: Float, dark: Boolean) {
    if (strength <= 0.01f) return
    val w = 1.dp.toPx()

    // ── 深浅两套强度 ──
    //
    // 用户 2026-12-02 深夜："**深色模式的高亮状态的边框有点太偏浅色了。深色应该暗一点，
    // 现在这个太亮了。**"
    //
    // 浅色那套（白 0.98 / 高光 0.95）是按"片子是半透明白、要靠一条脆白线勾出轮廓"定的；
    // 深色下片子只是 `White@0.10`（叠完比页底亮三五级），同样一条 0.98 的白线压上去就
    // 是一道**发光的白边**，读作"贴了个浅色描边框"，跟"一片暗玻璃被压出厚度"完全相反。
    // 真实情况是：深色玻璃顶面的环境光本来就弱，反光只有浅色的三分之一左右；而下缘
    // 落影在暗背景上反而更明显。所以白乘 [hiK]、黑乘 [loK]，两个方向一起改。
    val hiK = if (dark) 0.34f else 1f
    val loK = if (dark) 1.9f else 1f

    // ① 边框 = **一圈斜角**：同一条线，顶边是白（被光照亮）、底边是黑（背光落影），
    //    中间过渡到透明。描在轮廓正中（半内半外），线条才**脆**，不是一条糊开的光。
    //
    // 为什么不是"白线 + 另一条黑线"：两道线分别描会重叠成一条灰；一条线走明暗，
    // 才是斜面上"同一个面在不同角度"的读法 —— 这就是"真实光泽"和"描边"的区别。
    drawPath(
        path,
        Brush.verticalGradient(
            0.00f to Color.White.copy(alpha = 0.98f * hiK * strength),
            0.05f to Color.White.copy(alpha = 0.72f * hiK * strength),
            0.15f to Color.White.copy(alpha = 0.16f * hiK * strength),
            0.45f to Color.Transparent,
            0.86f to Color.Black.copy(alpha = 0.05f * loK * strength),
            1.00f to Color.Black.copy(alpha = 0.16f * loK * strength)
        ),
        style = Stroke(w * 1.1f)
    )

    clipPath(path) {
        // ② 下缘的体积阴影：胶囊是圆的，下半圈本来就是背光的 —— 铺一条很淡的暗带
        //    （底部 18% 内 0 → 0.05），比再描一道硬线更像"有厚度的玻璃"。
        //
        // ⚠️ `startY` / `endY` 必须**显式给**：不写的话渐变按整个 DrawScope 的高度算，
        // 这条只占 18% 的暗带会得到一个恒定的 ~0.05 黑 —— 上缘直接跳 12 个色阶，
        // 读起来是"片子下半截蒙了一层灰"（2026-12-02 睡前实测）。
        drawRect(
            brush = Brush.verticalGradient(
                0.00f to Color.Transparent,
                1.00f to Color.Black.copy(alpha = 0.05f * loK * strength),
                startY = size.height * 0.82f,
                endY = size.height
            ),
            topLeft = Offset(0f, size.height * 0.82f),
            size = Size(size.width, size.height * 0.18f)
        )
        // ③ 镜面高光：上缘中段一道很窄的白，两端淡出。圆角把两头切掉，只剩顶面那一小段，
        //    读起来是正对光源的一小条反光 —— "光泽"主要靠它。它必须比片子**亮**才看得见，
        //    所以片子本身只能到半透明白（不透明白会把高光顶到没有余量）。
        drawRect(
            brush = Brush.horizontalGradient(
                0.00f to Color.Transparent,
                0.16f to Color.White.copy(alpha = 0.22f * hiK * strength),
                0.44f to Color.White.copy(alpha = 0.95f * hiK * strength),
                0.56f to Color.White.copy(alpha = 0.95f * hiK * strength),
                0.84f to Color.White.copy(alpha = 0.22f * hiK * strength),
                1.00f to Color.Transparent
            ),
            topLeft = Offset(w * 1.2f, w * 0.8f),
            size = Size(size.width - w * 2.4f, 1.2.dp.toPx())
        )
    }
}

/**
 * 果冻胶囊的路径（**片子和高亮层的裁剪必须共用这一份**：差了 1px，片子的边就会
 * 露出半圈没被染色的图标 / 文字）。
 *
 * [itemLeft] / [itemWidth] 是这一格在**当前 DrawScope 坐标**里的位置：片子自己画时是
 * `0 / size.width`，高亮层（一整排）要传片子的实时 x。
 */
private fun DrawScope.jellyPillPath(
    itemLeft: Float,
    itemWidth: Float,
    padPx: Float,
    amount: Float,
    dir: Float
): Path? {
    val r = jellyPillRect(
        itemLeft = itemLeft,
        itemWidth = itemWidth,
        padPx = padPx,
        amount = amount,
        dir = dir,
        height = size.height,
        leadPx = JELLY_LEAD.toPx(),
        squashPx = JELLY_SQUASH.toPx()
    ) ?: return null
    val radius = (r.bottom - r.top) / 2f
    return Path().apply {
        addRoundRect(RoundRect(r.left, r.top, r.right, r.bottom, CornerRadius(radius, radius)))
    }
}

/**
 * 果冻胶囊的**几何本体**（纯函数，不依赖 `DrawScope`）。
 *
 * 片子的路径、高亮层的裁剪、以及透镜的中心 / 半径都从这一份算出来 —— 三处只要有一处
 * 自己算，透镜中心就会和片子差几个像素，鼓包立刻读成"错位"。
 *
 * [leadPx] / [squashPx] 由调用方用 `Dp.toPx()` 换算好传进来（`GraphicsLayerScope` 和
 * `DrawScope` 都是 `Density`，但两者没有共同的父类型）。
 */
private fun jellyPillRect(
    itemLeft: Float,
    itemWidth: Float,
    padPx: Float,
    amount: Float,
    dir: Float,
    height: Float,
    leadPx: Float,
    squashPx: Float
): Rect? {
    val lead = leadPx * amount
    val trail = lead * 0.3f
    val squash = squashPx * amount
    val forward = dir >= 0f
    val left = itemLeft + padPx - if (forward) trail else lead
    val right = itemLeft + itemWidth - padPx + if (forward) lead else trail
    // 纵向**不许溢出**：`padPx` 按住时会收成负数（横向要探出玻璃一点点），如果纵向也吃
    // 这个负值，片子就会比玻璃高，上下两端顶出去一截 —— 读起来是"高亮片上下被拉长"
    // （2026-12-03 用户："按住高亮状态后……上下两边就会被拉长，不应该"）。横向的
    // "压住时比玻璃大一点点"是用户 12-02 明确要的，保留；纵向夹到 0 为止。
    val vPad = padPx.coerceAtLeast(0f)
    val top = vPad + squash
    val bottom = height - vPad - squash
    if (right - left < 2f || bottom - top < 2f) return null
    return Rect(left, top, right, bottom)
}

/** 按住时整条导航栏放大多少（1 + 这个值）。只放大绘制，不动布局。 */
private val LIFT_SCALE = 0.06f

/**
 * 按住时高亮片**越过**玻璃轮廓多少（dp，满档）。
 *
 * 用户 2026-12-02 睡前："**高亮状态，它应该在按住时，比底部导航栏的背景大一点点。**"
 * 上一版只把 pad 收到 0.65dp —— 正好**贴住**胶囊的边，读起来是"色块刚好填满玻璃"，
 * 没有"被按出来一点点"的那层体积。现在收成负数（0.65 - 2.5 ≈ -1.85dp ≈ 5px @2.75x）：
 * 片子四边各探出玻璃外一点点，压住玻璃的轮廓线。
 *
 * ⚠️ 别超过 3dp。再大外套那圈投影（`shadow` 挂在缩放后的整条上）就接不住片子了，
 * 读起来是"一片贴纸浮在导航栏前面"，不是"从玻璃里鼓出来"。
 */
private val PILL_OVERHANG = 2.5.dp

/**
 * 按住时高亮片撑满胶囊的程度：`pad = NAV_PILL_PAD × (1 - 这个值) - PILL_OVERHANG × lift`。
 *
 * 只收到 0.65dp 时片子正好贴边；越过轮廓的那一点点由 [PILL_OVERHANG] 给，两者分开
 * 是因为"贴边"和"溢出"是两件事 —— 一个决定片子能不能盖住胶囊的内缘，
 * 一个决定它探出去多少。
 */
private const val PILL_FILL = 0.87f

/**
 * 片子到轮廓的内边距（px），随 [lift] 从 [NAV_PILL_PAD] 收到负数。
 *
 * **四处必须共用这一个算式**：片子路径、② 层的挖洞、③ 层的裁剪、透镜的中心与半径
 * （2026-12-02 睡前重构）。差 1px 就会露出半圈没被染色的图标 / 文字，或者透镜的边
 * 和片子的边错开。
 */
private fun Density.pillPadPx(basePx: Float, lift: Float): Float =
    basePx * (1f - PILL_FILL * lift) - PILL_OVERHANG.toPx() * lift


/**
 * 按住时叠在玻璃上的提亮（白色平面，`0.06` 大约是 6 个色阶）。
 *
 * 2026-12-02 深夜从 `0.10` 收到 `0.06`：这一层是**整条**铺上去的，包括高亮片自己 ——
 * 片子刚为了"通透"把蒙层收薄，再叠一层 10 级的白，等于把让开的那一档又补回来，按住
 * 反而比常态更白。提亮只该交代"玻璃整体被抬起来了一点"，不该参与片子的透明度。
 */
private const val LIFT_BRIGHTEN = 0.06f

/**
 * 按下后浮起到满档的时长（毫秒）。
 *
 * 原来这里是个 `LIFT_DELAY = 90L`（按不够久就不浮）—— 用户 2026-12-02 深夜否掉了：
 * "**就算直接点击某个选项，高亮状态，它应该也触发按住动画，而不是直接划过去。**"
 *
 * 之后为了避掉帧压到 130ms，用户 2026-12-02 深夜又否了："**按住后的那个动画不够自然，
 * 有点太快了。**" 130ms 中途还会被抬手打断（一次轻点只走到六成），实际读起来是"闪一下"。
 *
 * 现在放宽到 200ms，并且换 [LinearOutSlowInEasing]（先快后慢）：按下的**第一帧就有反应**
 * （手指一压玻璃就动，这点不能慢），尾巴慢慢收住 —— 这是按压手感的关键，用
 * [FastOutSlowInEasing] 会"起步肉、结束急"，读起来像被系统弹了一下。
 *
 * 放宽还有第二个作用：主线程被切页卡住时，`Animatable` 的进度是**按真实时间**推进的，
 * 动画越短越容易被一整段卡顿整条吃完（表现为"按下去没反应，直接滑过去"）。200ms 里
 * 就算被吃掉 100ms，前面那截也已经在屏幕上留下了。
 */
private const val LIFT_UP_MS = 200

/**
 * 抬手时把没浮完的部分补满的时长（毫秒）。
 *
 * 一次轻点只有 ~100ms，按 200ms 的浮起曲线算，抬手时 `lift` 大约到 0.7 —— 直接退回
 * 读起来是"鼓到一半泄了"，没有"按下去"的意思。补满这一段就是用户要的那一下。
 */
private const val LIFT_COMPLETE_MS = 140

/**
 * 从满档退回常态的时长（毫秒）。比浮起明显长：收得慢才像"玻璃自己弹回去"，
 * 快了像被弹开（130/190 那版就是"啪"一下没了）。
 */
private const val LIFT_DOWN_MS = 300

/**
 * 单帧最多记入多少毫秒（约两帧 60Hz）。
 *
 * 见 [animateFrameStepped]：主线程卡住时，这一帧的"真实耗时"可能有好几百毫秒；把它封顶，
 * 卡顿就只会让动画**慢一点**，不会把剩下的进度整个吃掉。
 */
private const val MAX_FRAME_MS = 32f

/**
 * 帧驱动的补间：按**帧**推进进度，并且单帧最多记 [MAX_FRAME_MS]。
 *
 * 为什么不用 `Animatable.animateTo(tween(...))`：tween 的进度按**真实时间**算，主线程被
 * 切页 / 建 WebView 卡住时，恢复后的第一帧就发现"时间早就过了"，直接落到终点 —— 屏幕上
 * 就是"按下去没反应，卡一下，然后直接划过去"（用户 2026-12-02 深夜原话）。
 * 模拟器实测：一条 `want=300` 的退下动画实际耗时 733ms，中间那一段全被卡顿吃掉，
 * 播出来的只有首尾两帧。
 *
 * 换成一帧一步之后，卡顿期间动画**停在原处**（画面也不动，符合"卡一下"的真实体感），
 * 恢复后从停下的地方接着走完剩下的帧。手感因此与设备卡不卡基本脱钩。
 *
 * ⚠️ 用 `snapTo` 而不是 `animateTo`：每帧只写一个值、不重建动画，也不吃
 * `Animatable` 的互斥锁（外层已经用 `job.cancel()` 保证同一时刻只有一条在跑）。
 */
private suspend fun Animatable<Float, AnimationVector1D>.animateFrameStepped(
    target: Float,
    durationMs: Int,
    easing: Easing
) {
    val start = value
    if (abs(target - start) < 0.0005f) {
        snapTo(target)
        return
    }
    var lastFrame = 0L
    var elapsed = 0f
    while (true) {
        val now = withFrameNanos { it }
        // 第一帧只对时，不计进度：否则会把"按下到下一帧"这段空转算进去
        if (lastFrame != 0L) {
            elapsed += ((now - lastFrame) / 1_000_000f).coerceIn(0f, MAX_FRAME_MS)
        }
        lastFrame = now
        val t = (elapsed / durationMs).coerceIn(0f, 1f)
        snapTo(start + (target - start) * easing.transform(t))
        if (t >= 1f) return
    }
}

/**
 * "浮起"这件事的唯一驱动：把 [lift]（0 = 常态，1 = 按住）的**四个动作**收成一个小状态机。
 *
 * 为什么不散着写几个 `LaunchedEffect`：`lift` 只有一个自由度，两条协程同时推同一个
 * `Animatable`（哪怕一条只是慢半拍地起）会互相取消，屏幕上就是"抖一下"—— 这里踩过。
 * 所以每个动作都先 `cancel` 上一个，**永远只有一条动画在跑**。
 *
 * 为什么不在 `LaunchedEffect(engaged)` 里写：见 `HomeNavBar` 里那段注释 —— 一次点击的
 * 按下与抬起会落进**同一个输入批次**，组合读不到中间那个 `true`，动画一次都不会启动
 * （日志实测 `started=0`）。改成吃 `InteractionSource` 的事件就不存在这个问题。
 *
 * 所有动作都走 [animateFrameStepped]：`lift` 驱动的缩放要重录背景 + 重算高斯，掉帧是常态，
 * 用时间驱动的 tween 会被卡顿整段吞掉（这一轮用户报的就是这个）。
 */
private class LiftRun(
    private val scope: CoroutineScope,
    private val lift: Animatable<Float, AnimationVector1D>
) {
    private var job: Job? = null
    private var pressedAt = 0L

    /** 按下：立刻起一条浮起。第一帧就到 0.1 上下，手指一压玻璃就在动。 */
    fun press() {
        pressedAt = System.nanoTime()
        go(1f, LIFT_UP_MS, LinearOutSlowInEasing)
    }

    /**
     * 抬起：**没浮满的先补满**再退 —— 那一下"补"就是"点一下也有按压感"的全部内容。
     *
     * 判据用按住时长而不是 `lift.value`：`go()` 可能刚起步就被 `press()` 之后紧跟着的
     * 这条 `release()` 取消（同一个输入批次，实测 `held=16ms`、`lift=0.0`），用值当门槛
     * 会把轻点判成"没必要补"，读起来就是点完毫无反应。
     */
    fun release() {
        val held = if (pressedAt == 0L) Long.MAX_VALUE
        else (System.nanoTime() - pressedAt) / 1_000_000
        pressedAt = 0L
        job?.cancel()
        job = scope.launch {
            if (held < LIFT_UP_MS) {
                lift.animateFrameStepped(1f, LIFT_COMPLETE_MS, LinearOutSlowInEasing)
            }
            // 收得比浮起慢，而且用 [FastOutSlowInEasing]（两头都慢）：退下去不该是"掉下去"
            lift.animateFrameStepped(0f, LIFT_DOWN_MS, FastOutSlowInEasing)
        }
    }

    /** 拖拽接管：手指还按着，鼓着别动。 */
    fun holdUp() {
        pressedAt = 0L
        go(1f, 120, LinearOutSlowInEasing)
    }

    /** 拖拽结束 / 松手：退下去。 */
    fun runDown() {
        pressedAt = 0L
        go(0f, LIFT_DOWN_MS, FastOutSlowInEasing)
    }

    private fun go(target: Float, ms: Int, easing: Easing) {
        job?.cancel()
        job = scope.launch { lift.animateFrameStepped(target, ms, easing) }
    }
}

/**
 * **边缘折射带**：从左右轮廓往里这么宽的一条带子上有折射，带子以里（含全部图标文字）
 * 一个像素都不动。
 *
 * 口径演进（同一晚改了三回，别退回去）：
 * 1. "整块等比放大" → 边界与外面差一整档，读作"字被切成两半"；
 * 2. "中心放得最多、越靠边越小" → 图标文字整块变肥、笔画被掰斜，读作"被拉伸"；
 * 3. **"只有边缘折射才对，中间应该没有"** ← 现在这版。正面是平的，只有侧面那一圈
 *    把内容折开。
 *
 * 14dp ≈ 38px（2.75x）。片子高约 144px，这条带只盖住左右两端的端头。
 *
 * 2026-12-02 睡前从 12dp 加到 14dp：折射原先"显示到片子外面"（着色器把内容往外抹，
 * 裁剪又在效果里面，抹出去的那部分没人管）—— 外面那圈被抹开的笔画其实占了"折射感"
 * 的一大半。现在外面一刀切干净了，只靠里面这一圈，得把带宽和位移补一点回来。
 *
 * 2026-12-03 换成上游算法（SDF + 矢高衰减）后重估成 26dp —— **这是一次错判**。26dp 的带
 * 在 58dp 高的片子里：上缘 26 + 下缘 26 = 52dp，几乎盖满整片，图标（24dp）和文字全落在
 * 带里，被 `d·grad` 纵向拽开七八个 dp。用户当天下午的原话："**按住高亮状态后，处于中心区
 * 选项的，上下两边就会被拉长**" —— 那不是动画，是带宽吃掉了内容。
 *
 * 现在的口径：**带只允许占据轮廓内侧那一圈空白**。片子里内容距上下缘各 7.5dp
 *（24 + 4 + 15 = 43dp 居中于 58dp），所以带封在 7dp、再按片高 12% 兜一道 —— 内容一个
 * 像素都不在带里，折射和色散只发生在玻璃自己的侧壁上。
 */
private val LENS_BAND = 7.dp

/**
 * 带内轮廓处内容被拉动的距离（按住 / 拖动时满档，且被 [LENS_MAX_SHIFT] 封顶）。
 *
 * 这是**位移**不是倍率：倍率乘上半宽（约 130px）会算出三十几像素，一条竖笔画被抹成
 * 一大片锯齿（2026-12-02 深夜实测）。
 *
 * 26dp 带时代的 12dp 作废（带宽缩到 7dp 后，12dp 的取样点已经越到带外的内容上了，底缘会把
 * 那排字整行"吸"进侧壁）。现在 6dp：取样点仍落在内容下方那道空白里。
 */
private val LENS_SHIFT = 6.dp

/**
 * 色散强度（按住满档时）。**只在弯曲的端头 + 最外侧那圈**出现，直边和带内都没有。
 *
 * 算式来自 Kyant0/AndroidLiquidGlass（见 `LiquidLens.kt`）：`ca · 曲率 · rim`。上游传的是
 * 1.0，但那是配"内容贴边"的胶囊用的（它那枚片子只有大图标，没有字）。我们这枚片子里装着
 * 图标 + 两三个汉字，1.5 会把笔画拆成七层光谱。用户 2026-12-03："**其他应用虽然有色散，
 * 但不会导致那个选项被色散弄的看不清什么东西**" —— 收到 0.8，且偏移另有绝对值封顶。
 */
private const val LENS_DISPERSION = 0.8f

/**
 * 位移封顶（满档）：轮廓上再陡也不超过这么多像素。见 `LiquidLens` 里的 `maxShift`。
 *
 * 矢高曲线在轮廓处导数为 ∞，不封顶时贴边那一两像素会算出 40 多像素的位移，把片子底缘
 * 那排字整片"拉"进带里 —— 实测是两团糊掉的角（2026-12-03）。跟着 7dp 的带收到 3dp。
 */
private val LENS_MAX_SHIFT = 3.dp

/**
 * 色散偏移的**绝对值**上限（满档，px）。7 次光谱采样里最外层那两道最多只能偏出这么多。
 *
 * 光靠 `ca · 位移` 不够：位移本身被 `maxShift` 封在 3dp，乘上 0.8 仍有 7px 左右 —— 一个
 * 汉字的笔画宽度也就 6~8px，偏出这个数就散架了。1.2dp ≈ 3.6px：一道能看出来的彩边。
 */
private val LENS_DISPERSION_MAX = 1.2.dp

/** API 33 以下没有运行时着色器时的退路：均匀放大的倍率（会有一道台阶，糙但能用）。 */
private const val LENS_FALLBACK_ZOOM = 0.06f

/** 果冻：前缘最多伸出多少（满档）。 */
private val JELLY_LEAD = 12.dp

/** 果冻：纵向压缩量（满档，上下各收这么多）—— 拉长就变薄。 */
private val JELLY_SQUASH = 2.6.dp

/**
 * 导航栏玻璃的**高斯模糊半径**（Haze 的 `blurRadius`，喂进去就是最终半径，没有别的系数）。
 *
 * 历史：2026-12-01 首版 40/36（Haze + 深度打折）；12-02 换成自研后按"最终半径"重估成
 * 18/15，用户嫌不够糊，一路抬到 24/22。
 *
 * ⚠️ **12-02 那段"加大半径一像素都不变、HWUI 早就饱和"的实测结论作废**：那套自研
 * （`rememberGraphicsLayer` + `renderEffect`）在 Compose 1.13 上从头到尾就没糊过
 * （34dp 与 400px 的截图逐像素相同，max diff = 0），所以"加半径没变化"是管线没生效，
 * 不是平台饱和。12-03 接回 Haze 1.6.10 之后才真的糊起来。
 *
 * 2026-12-03 15:30（用户："**底部导航栏的模糊度降低一点**"）：24/22 → 20/18。
 * 同日 15:41 又要求"**再减少**"：20/18 → **14/12**。除了观感，这一档也是**闪动的解药**：
 * Haze 官方在 issue #732 里说明，滚动列表时玻璃"一闪一闪"是平台模糊的采样假象
 * （同一份快照逐帧微动，模糊图案就跟着跳），半径越大跳动幅度越大 —— 半径压下来，
 * 闪烁随之收窄。另外这里把 `inputScale` 固定成 `None`（见下面的 `hazeEffect`），
 * 不额外降分辨率，避免"先缩小再放大"自己再造一层抖动。
 */
private val navGlassBlur = 14.dp
private val navGlassBlurLight = 12.dp

/** 高亮片的内边距：片子比格子小这两圈，读作"浮在格子里的一枚小胶囊"。 */
private val NAV_PILL_PAD = 5.dp

// ───────────── 液态玻璃：三处玻璃**唯一**的一份口径 ─────────────

/**
 * 玻璃的**可视高度**：外槽 [NAV_HEIGHT] 里让掉底部 [NAV_BOTTOM_GAP] 的呼吸。
 *
 * 编辑态那条控制栏也用它 —— 用户 2026-12-04："**同时让它的上下高度和位置也保持一致**"。
 * 历史记录的多选栏（[HistorySheet] 的 `HistorySelectionBar`）也用它 —— 用户 2026-12-04
 * 15:14："将历史记录界面的多选项**也**改为液态玻璃，纯圆角"：两块浮栏必须是同一块玻璃。
 */
internal val NAV_GLASS_HEIGHT = NAV_HEIGHT - NAV_BOTTOM_GAP

/** 玻璃浮起来的高度。三处（导航胶囊 / 添加按钮 / 编辑态控制栏）必须是同一档。 */
private val GLASS_ELEVATION = 8.dp

/** 反光强度：顶边被光照亮、底边背光落影。深浅两套差得远，不能共用一组数。 */
private const val GLASS_RIM_TOP_DARK = 0.16f
private const val GLASS_RIM_TOP_LIGHT = 0.50f
private const val GLASS_RIM_BOTTOM_DARK = 0.04f
private const val GLASS_RIM_BOTTOM_LIGHT = 0.10f

/**
 * 玻璃的平涂蒙层。
 *
 * 磨砂的配比是"糊得很狠 + 蒙得很薄"：形状被彻底打散，明暗还留得下来。所以两档都只到
 * 四成上下 —— 颜色一半来自蒙层、一半来自身后那片被糊开的背景。
 *
 * 浅色**不能用白**：白蒙白底等于没蒙（页面底色本来就是纯白，算出来差 1 个色阶，整条玻璃
 * 直接消失）。所以浅色用一点冷灰 `#CBD6E6`，比底色暗十几级，体积才立得住。
 * 深色那边靠"比底色略亮"成立，`#2A3038` 压上去是一片暗玻璃，不是一块浅色塑料。
 */
private fun liquidGlassTint(dark: Boolean): Color = if (dark) {
    Color(0xFF2A3038).copy(alpha = 0.44f)
} else {
    Color(0xFFCBD6E6).copy(alpha = 0.40f)
}

/**
 * ⚠️ 这里曾经有一层 `backgroundColor` 底衬（`#3B434F@0.55`），用来给"看起来透明的控制栏"
 * 补体积 —— **已删除，别再往回加**。那条控制栏真正的问题是**它压根没糊**（另有取景源，
 * 那条链路在真机上一张图层都没录到，玻璃只剩 tint），加底衬只是拿一块实板把病遮住，
 * 恰好把"跟坞不是同一块玻璃"变成"跟坞不是同一个颜色"。根因修在 `SelectionBarOverlay`
 * 的挂载位置上（搬到根 `Box`、与坞共用 [backdrop]），这里就该干干净净：三处玻璃
 * **只有** tint + 磨砂 + 反光，一模一样。
 */

/**
 * API < 31 的兜底：`RenderEffect` 拿不到，Haze 只会把源图层**原样**画一遍再叠 tint ——
 * 那就是"玻璃一点没糊、后面的字清清楚楚透出来"。既然糊不出来就别假装有磨砂，
 * 换一块接近不透明的玻璃：实心但干净，比"漏字的灰片"强。
 */
private fun liquidGlassFallback(dark: Boolean): Color = if (dark) {
    Color(0xFF2A3038).copy(alpha = 0.92f)
} else {
    Color(0xFFCBD6E6).copy(alpha = 0.96f)
}

/**
 * 玻璃浮在内容之上那圈柔和投影。
 *
 * ⚠️ 必须挂在 `clip` **之前**：裁完再画阴影，阴影会被自己的形状切掉。
 * 深度三处同档 —— 用户 2026-12-04 一眼看出控制栏"跟导航栏不是一块玻璃"，
 * 起因之一就是它自己写了个 10dp。
 */
@Composable
internal fun Modifier.glassShadow(shape: Shape): Modifier {
    val dark = MaterialTheme.colorScheme.background.luminance() < 0.5f
    return shadow(
        elevation = GLASS_ELEVATION,
        shape = shape,
        clip = false,
        ambientColor = Color.Black.copy(alpha = if (dark) 0.26f else 0.13f),
        spotColor = Color.Black.copy(alpha = if (dark) 0.30f else 0.20f)
    )
}

/**
 * 液态玻璃的**唯一**一份画法：`clip` + 磨砂 + 一圈反光。
 *
 * 2026-12-04 用户："**液态玻璃的效果为什么跟底部导航栏的不一样？应该保持一致。**"
 * 根因是这层玻璃被抄了三份（导航胶囊、右下角添加按钮、编辑态控制栏各写一遍
 * `clip` + `hazeEffect` + `drawGlassRim`）。抄出来的偏差肉眼一看就不是同一块玻璃：
 * 控制栏那份投影写成 10dp（导航 8dp）、形状写成 `RoundedCornerShape(27.dp)` 死值
 * （导航是 50% 胶囊）—— 同样的 tint 压在不同高度、不同投影上，读起来就厚一档。
 * 现在三处都走这里，改口径只改这一个函数。
 *
 * ⚠️ **模糊在这台机器上根本画不出来**（2026-12-03 真机截图定位）：Haze 的模糊走
 * `android.graphics.RenderEffect`，而 Compose 那条 `createRenderEffect` 在
 * `SDK_INT < 31` 时**直接返回 null**。所以低版本连源都不录（见 [backdropModifier]），
 * 这里也不挂 `hazeEffect`，直接走 [liquidGlassFallback]。
 *
 * 半径压到 14/12 除了观感，也是"闪动"的解药：Haze 官方在 issue #732 里说明，滚动列表时
 * 玻璃一闪一闪是平台模糊的采样假象（同一份快照逐帧微动，模糊图案跟着跳），半径越大
 * 跳动幅度越大。`inputScale = None` 是同一件事的另一半 —— 不额外降分辨率，
 * 避免"先缩小再放大"自己再造一层抖动。
 *
 * [lift] 只有导航栏那条会传（按住时整条更亮一点），其余两处恒为 0。
 */
@Composable
internal fun Modifier.liquidGlass(
    backdrop: HazeState,
    shape: Shape,
    lift: Float = 0f
): Modifier = clip(shape).liquidGlassBody(backdrop, shape, lift)

/**
 * 同 [liquidGlass]，但**不裁** —— 给那些需要自己安排 `clip` 与内容顺序的调用方
 *（添加按钮要把涟漪夹在 `clickable` 里、控制栏要裁在 `AnimatedContent` 外层）。
 */
@Composable
private fun Modifier.liquidGlassBody(
    backdrop: HazeState,
    shape: Shape,
    lift: Float = 0f
): Modifier {
    val dark = MaterialTheme.colorScheme.background.luminance() < 0.5f
    val blurSupported = Build.VERSION.SDK_INT >= Build.VERSION_CODES.S
    // 反光渐变的画笔**只跟主题有关**，建一次复用（它每帧都会被重画一次，见下）。
    val rimBrush = remember(dark) {
        glassRimBrush(
            topAlpha = if (dark) GLASS_RIM_TOP_DARK else GLASS_RIM_TOP_LIGHT,
            bottomAlpha = if (dark) GLASS_RIM_BOTTOM_DARK else GLASS_RIM_BOTTOM_LIGHT
        )
    }
    return this
        .then(
            if (blurSupported) {
                Modifier.hazeEffect(state = backdrop) {
                    blurRadius = if (dark) navGlassBlur else navGlassBlurLight
                    tints = listOf(HazeTint(liquidGlassTint(dark)))
                    // 颗粒关掉（用户 2026-12-03："磨砂质感移除"）—— 只留模糊 + 平涂。
                    noiseFactor = 0f
                    // CLAMP：边缘外扩而不是淡出，四条边才不会发黑。
                    blurredEdgeTreatment = BlurredEdgeTreatment.Rectangle
                    // ── 性能（2026-12-04）──
                    //
                    // 这里原本写死 `None`（= 按全分辨率糊），理由是 12-03 那阵在治"滑动时
                    // 一闪一闪"，怕"先缩小再放大"自己再造一层抖动。后来把半径压到 14/12 之
                    // 后，闪动的真正来源已经收窄了，而 `None` 的代价是**每个像素都要糊**：
                    // 1080×2400 的取景层，14dp 半径、多趟采样，中端机上单这一项就能吃掉
                    // 五到十毫秒 —— 列表一滚就掉帧。
                    //
                    // 换成 `Auto` 之后 Haze 按 1/3 分辨率算（`calculateInputScaleFactor`：
                    // 半径 ≥ 7dp 且没有 progressive / mask 时返回 0.3334f），**像素数降到
                    // 九分之一**。关键是**观感不变**：Haze 会把半径一起乘上这个系数
                    // （`createRenderEffect`：`blurRadius * scale`，`contentSize * scale`），
                    // 也就是"在三分之一大的图上糊三分之一小的半径"，放大回来是同一条曲线；
                    // 糊本来就是低频，丢掉的那点高频分辨率肉眼看不出来。
                    inputScale = HazeInputScale.Auto
                }
            } else {
                Modifier.background(liquidGlassFallback(dark))
            }
        )
        // 提亮 + 一圈反光：Haze 只负责"身后那份内容糊成什么样"，玻璃的"厚度"仍然是
        // 自己的事（靠 tint 堆不出一条亮边）。
        //
        // ⚠️ 用 `drawWithCache`（不是 `drawBehind`）：玻璃**每帧**都会被 Haze 失效重画
        // 一次（它身后的列表一滚，取景层就变），而形状路径只跟尺寸有关 —— 用 `drawBehind`
        // 等于每帧新建一个 `Path`、再做一次 `Shape.createOutline`。缓存块只在尺寸 / 形状
        // 变化时重算，稳态下这两件事都归零。
        .drawWithCache {
            val path = Path()
            path.addOutline(shape.createOutline(size, layoutDirection, this@drawWithCache))
            val rimWidth = 1.dp.toPx()
            onDrawBehind {
                // 按住时更亮一点（用户："底部导航栏放大的同时应该更亮一点"）。
                // 深色下减半：这一层是**白**，深色玻璃上叠 10 个色阶会把刚改暗的底色提回灰的。
                //
                // ⚠️ `lift` 只能在 `onDrawBehind` 里读：读在缓存块里会把整块缓存按帧作废。
                val brighten = lift * (if (dark) LIFT_BRIGHTEN * 0.5f else LIFT_BRIGHTEN)
                if (brighten > 0.01f) {
                    drawPath(path, Color.White.copy(alpha = brighten))
                }
                // 与 [drawGlassRim] 同一套口径（Stroke ×2 再裁掉外半边），只是画笔换了
                // 缓存的这一枚、路径直接用上面算好的。
                clipPath(path) {
                    drawPath(path, rimBrush, style = Stroke(rimWidth * 2f))
                }
            }
        }
}


/**
 * 底部导航的一项：图标在上、文字在下；无背景、无按压高亮。
 *
 * 一个格子要在导航栏里被画**两遍**（见 [HomeNavBar] 的 ②③ 层）：底层是未高亮的灰版、
 * 顶层是主色的高亮版，顶层再按高亮片的像素范围裁出来。所以这里用 [highlighted] 而不是
 * `selected` —— 它只决定**颜色**，不参与"选中/不选中"这种二值判断。
 *
 * 由此约束：**字重必须恒定**。两层字重不同就会宽度不同，裁剪边一过文字会错位一下。
 *
 * [onClick] 为 null 时不挂 `clickable`（顶层专用）：触摸要能穿透到底层去，否则
 * 上层会把点击吞掉。
 */
@Composable
private fun DockNavItem(
    icon: ImageVector,
    label: String,
    highlighted: Boolean,
    interactionSource: MutableInteractionSource,
    onClick: (() -> Unit)?,
    modifier: Modifier = Modifier
) {
    val colorScheme = MaterialTheme.colorScheme
    // 选中态用**普通文字色**（`onSurface`），不再是品牌蓝（用户 2026-12-02 睡前：
    // "高亮状态的颜色应该是普通颜色，而不是蓝色"）。片子本身也已经是中性白，蓝字配白片
    // 会读成"一枚蓝色按钮"；现在选中感只由"更深的字 + 底下那枚被照亮的玻璃片"表达。
    val tint = if (highlighted) colorScheme.onSurface else colorScheme.onSurfaceVariant
    // 点按只能落在底层，所以才把每格自己的按压源传进来：父级靠它判断"按的是哪一格"，
    // 决定片子往哪边滑。
    val click = onClick
    Column(
        modifier = modifier
            .fillMaxHeight()
            .then(
                if (click == null) {
                    Modifier
                    // 顶层是同一份内容的重绘，不该被无障碍重复朗读一遍
                        .clearAndSetSemantics { }
                } else {
                    Modifier.clickable(
                        interactionSource = interactionSource,
                        indication = null,
                        onClick = click
                    )
                }
            ),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center
    ) {
        Icon(
            icon,
            contentDescription = null,
            // 22 → 24：导航栏整体放大一档（68dp / 104dp），图标不跟着长会显得空
            modifier = Modifier.size(24.dp),
            tint = tint
        )
        Spacer(Modifier.height(4.dp))
        Text(
            label,
            fontSize = 12.sp,
            lineHeight = 15.sp,
            // 恒定 Medium：理由见上面的 KDoc（两层要对齐）
            fontWeight = FontWeight.Medium,
            color = tint,
            // 德语 / 俄语这类长词在 104dp 的格子里也放不下：溢出就省略，
            // 别让它顶到隔壁格、或者把图标挤得上下不齐
            maxLines = 1,
            overflow = TextOverflow.Ellipsis
        )
    }
}

/** 引擎选择框展开时坞长出多高（一行两个引擎）。 */
private val ENGINE_PICKER_HEIGHT = 66.dp

/**
 * 按住链接输入框往上拖：手指移出这么多（dp）才开始**跟手**推网格。
 *
 * 只是"起手死区"（防点一下时的手指抖动把网格带出来），不是触发阈值 —— 越过它之后
 * 网格进度就完全跟着手指走（用户点名："应该做成跟手的……而不是固定的动画"）。
 * 比点击容差略大一点：现在**不等长按**就能起手，抖动余地要留够。
 */
private val TAB_DRAG_SLOP = 10.dp

/**
 * 从"网格全关"拖到"全开"要走多少：**屏高的这个比例**（不是固定 dp）。
 *
 * 为什么按屏高而不是给个固定值：网格是**全屏**的形态切换，行程给短了就会"刚拖一点
 * 就整块开"（用户点名："目前我刚就拖一点，就自动进入标签模式"）。按屏高走，手指走
 * 多少、网格就跟着长多少，抬手时"过没过一半"也才有意义 —— 与坞那条（收起只是缩一小截，
 * 所以行程 72dp）不同，它换掉的是整屏。
 */
private const val TAB_DRAG_TRAVEL_RATIO = 0.42f

/**
 * 普通网页地址栏聚焦时，输入框下方长出的「快捷输入」条高度（保持原样）。
 */
private val DOCK_PREFIX_HEIGHT = 34.dp

/** 搜索界面：输入框向下展开的「功能按钮区」高度（搜索按钮放在这一区里）。 */
private val SEARCH_ACTION_HEIGHT = 42.dp

/** 功能按钮区里搜索按钮的高度。 */
private val SEARCH_SUBMIT_HEIGHT = 30.dp

/** 搜索界面：紧贴系统输入法上沿的快捷前缀条高度。 */
private val SEARCH_QUICK_BAR_HEIGHT = 42.dp

/** 快捷前缀条顶部圆角（底边贴住系统输入法，保持直角）。 */
private val SEARCH_QUICK_BAR_CORNER = 16.dp

/**
 * 根部的快捷前缀条与坞内输入框之间的「追加前缀」桥：
 * 点击时读输入框此刻的文本（受控值可能晚一帧，不能直接拿 addressInput 拼）。
 */
private class QuickPrefixAppender {
    var append: ((String) -> Unit)? = null
}

/** 地址栏常用前缀：点一下直接追加到输入里，省得翻键盘符号。 */
private val ADDRESS_PREFIXES = listOf("https://", "http://", "www.", ".com", ".cn")

/** 各引擎的品牌色（徽标底色），取自各家标志的主色。 */
private val ENGINE_BRAND_COLORS = mapOf(
    SearchEngines.KEY_GOOGLE to Color(0xFF4285F4),
    SearchEngines.KEY_BING to Color(0xFF008373)
)

/**
 * 引擎真实图标：官方站点的 128px 高清图（构建期取回、白底已抠除、随 APK 内置）。
 * 不依赖运行时网络，目录里没登记的引擎回退为品牌色圆底 + 首字母。
 */
internal val ENGINE_ICON_RES = mapOf(
    SearchEngines.KEY_BING to R.drawable.engine_bing,
    SearchEngines.KEY_GOOGLE to R.drawable.engine_google
)

@Composable
private fun EngineIcon(key: String, size: Dp) {
    val icon = ENGINE_ICON_RES[key]
    if (icon != null) {
        Image(
            painter = painterResource(icon),
            contentDescription = SearchEngines.byKey(key).name,
            modifier = Modifier.size(size)
        )
    } else {
        // 回退徽标：品牌色圆底 + 引擎名首字母（不内置商标图）
        Box(
            modifier = Modifier
                .size(size)
                .clip(CircleShape)
                .background(ENGINE_BRAND_COLORS[key] ?: MaterialTheme.colorScheme.surfaceVariant),
            contentAlignment = Alignment.Center
        ) {
            Text(
                SearchEngines.byKey(key).name.trim().take(1).uppercase(),
                color = Color.White,
                fontSize = (size.value * 0.58f).sp,
                fontWeight = FontWeight.Bold
            )
        }
    }
}

/**
 * 引擎选择框：直接遍历 SearchEngines 目录（单一来源，不存在清单漂移），
 * 居中一行；当前引擎高亮。点选即持久化并收起。
 */
@Composable
private fun EnginePicker(currentKey: String, onPick: (String) -> Unit) {
    val colorScheme = MaterialTheme.colorScheme
    Row(
        modifier = Modifier
            .fillMaxSize()
            .padding(horizontal = 10.dp, vertical = 10.dp),
        horizontalArrangement = Arrangement.spacedBy(10.dp, Alignment.CenterHorizontally),
        verticalAlignment = Alignment.CenterVertically
    ) {
        SearchEngines.all.forEach { engine ->
            val selected = engine.key == currentKey
            Column(
                modifier = Modifier
                    .width(96.dp)
                    .fillMaxHeight()
                    .clip(RoundedCornerShape(AppCorner))
                    .background(
                        if (selected) colorScheme.primaryContainer else Color.Transparent
                    )
                    .clickable { onPick(engine.key) },
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.Center
            ) {
                EngineIcon(key = engine.key, size = 26.dp)
                Spacer(Modifier.height(3.dp))
                Text(
                    engine.name,
                    style = MaterialTheme.typography.labelSmall,
                    fontSize = 10.sp,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    color = if (selected) colorScheme.onPrimaryContainer
                    else colorScheme.onSurfaceVariant
                )
            }
        }
    }
}

/**
 * 底部提示条（用户点名：从浏览器端直接交给引擎下载的那条回执要更好看、更像本应用）。
 *
 * Material 默认的 Snackbar 是"深底 + 白字"的一枚实心条，与本应用"浅色卡片 + 主色"
 * 的语言并不同源；下载回执又几乎是唯一一类会走到这里的提示，值得按自家口径画一遍：
 * 圆角卡片、左侧一枚**带色底的圆形状态图标**（成功对勾 / 失败感叹号，色与图标一一对应），
 * 右侧"查看任务"是与卡片同源的文字按钮。不用阴影：这层的存在感来自色块与留白，
 * 加投影反而会在坞的边缘上叠出第二道边。
 *
 * [ok] 由调用方在 `showSnackbar` 之前记下（见 `snackbarOk`）：[SnackbarData] 里只有
 * 文案与动作，读不出成败。
 */
@Composable
private fun LerxuSnackbar(data: SnackbarData, ok: Boolean) {
    val colorScheme = MaterialTheme.colorScheme
    val accent = if (ok) colorScheme.primary else colorScheme.error
    Surface(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 16.dp, vertical = 8.dp),
        shape = RoundedCornerShape(AppCorner),
        color = colorScheme.surfaceContainerHigh,
        contentColor = colorScheme.onSurface
    ) {
        Row(
            modifier = Modifier.padding(start = 14.dp, end = 8.dp, top = 10.dp, bottom = 10.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Box(
                modifier = Modifier
                    .size(28.dp)
                    .clip(CircleShape)
                    .background(accent.copy(alpha = 0.14f)),
                contentAlignment = Alignment.Center
            ) {
                Icon(
                    imageVector = if (ok) LerxuIcons.CheckCircle else LerxuIcons.ErrorOutline,
                    contentDescription = null,
                    tint = accent,
                    modifier = Modifier.size(17.dp)
                )
            }
            Spacer(Modifier.width(12.dp))
            Text(
                data.visuals.message,
                modifier = Modifier.weight(1f),
                fontSize = 14.sp,
                lineHeight = 19.sp,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis
            )
            data.visuals.actionLabel?.let { label ->
                Spacer(Modifier.width(6.dp))
                Text(
                    label,
                    modifier = Modifier
                        .clip(RoundedCornerShape(AppCorner))
                        .clickable { data.performAction() }
                        .padding(horizontal = 12.dp, vertical = 7.dp),
                    color = accent,
                    fontSize = 14.sp,
                    fontWeight = FontWeight.SemiBold
                )
            }
            // 关闭按钮跟着 `withDismissAction` 走（material3 1.3 的 SnackbarVisuals 里
            // 没有独立的 dismiss 文案字段）：调用方开了它就画一枚叉
            if (data.visuals.withDismissAction) {
                IconButton(onClick = { data.dismiss() }, modifier = Modifier.size(34.dp)) {
                    Icon(
                        LerxuIcons.Close,
                        contentDescription = stringResource(R.string.close),
                        tint = colorScheme.onSurfaceVariant,
                        modifier = Modifier.size(16.dp)
                    )
                }
            }
        }
    }
}

/**
 * 「更多功能」弹窗（用户点名：底部功能栏右侧那枚标签按钮换成"更多"，点开就是这一屏）。
 *
 * **独立弹窗，样式照播放器设置弹窗来**（用户点名）：同一个 [ModalBottomSheet]，同一套
 * 内边距；不再从坞里向上长出来 —— 那块"长高"的地方只留给坞自己的设置面板（见
 * BrowserDock）。用户后来点名**删掉左上角那行"更多功能"标题**：六枚图标各自的文字
 * （标签页 / 新建标签 / 主页……）已经把每一格是什么说清了，标题只是白占一档高度。
 *
 * **右上角是两块控件**（用户点名，2026-11-09 多轮）：左边一枚**只有图标的两段滑块**
 * （手机版 ⇄ 电脑版），右边一枚**容器**（设置 + 浅色⇄深色，图标自己没有底色）。
 * 为此「设置」**从宫格里搬了出来**：同一个动作不该在一张弹窗里出现两次。
 *
 * 宫格是 **4 × 2 八枚**：标签页／新建标签／主页／历史 · 书签／加入书签／下载页／广告拦截。
 * 两枚是**开关**，颜色即状态：
 * - **加入书签**（用户点名新加）—— 收下了变绿、文字改成"已加入书签"，再点一下取消；
 *   这页收不了（首页 / about:）时退回灰，点它给一句提示条；
 * - **广告拦截**（用户点名："拦截的开和关应该是在下面的那一行"）—— 开着是盾牌 + 对勾 + 蓝，
 *   关掉是盾牌 + 斜杠 + 灰，点一下就地切换，状态与设置页那一项共用。
 *
 * 列数从 3 改到 4 是为了整除：8 枚排 3 列的话最后一行只剩两枚、被 `weight(1f)` 拉成半宽，
 * 与上面几行**列对不齐**，看着像"少了一个按钮"（见 [DOCK_MORE_COLUMNS]）。
 *
 * 每项是一块**等宽的整块**、图标自己带色（见 [dockMoreColors]），宫格本身有了可扫的
 * "面"，一次点到的面积也大得多。用普通 [Row] 而不是 LazyVerticalGrid ——
 * 弹窗里再嵌一层可滚动网格会和底部弹窗自己的下拉收起抢手势，固定几项也不值得为它引入懒加载。
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun DockMoreSheet(
    tabCount: Int,
    /** 网页当前是不是「电脑模式」（那枚滑块的滑块位置读它）。 */
    desktopMode: Boolean,
    onDesktopMode: (Boolean) -> Unit,
    darkTheme: Boolean,
    onToggleTheme: () -> Unit,
    /** 广告拦截当前开没开（快捷容器里那枚盾牌读它：开着 = 对勾 + 主色）。 */
    adBlock: Boolean,
    onToggleAdBlock: () -> Unit,
    onTabs: () -> Unit,
    onNewTab: () -> Unit,
    onHome: () -> Unit,
    onHistory: () -> Unit,
    /** 当前这一页**已经在书签里**（「加入书签」那枚读它：图标换成"已收藏"的样式）。 */
    bookmarked: Boolean,
    /** 当前这一页能不能收藏（内部页 / 空白页不能）。 */
    canBookmark: Boolean,
    onBookmarks: () -> Unit,
    onAddBookmark: () -> Unit,
    onDownloads: () -> Unit,
    onSettings: () -> Unit,
    onDismiss: () -> Unit
) {
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    // 宫格**统一一个中性色**（用户 2026-12-04："更多功能弹窗里的按钮不应该是五颜六色的，
    // 统一颜色。白色或者黑色"）：浅色底上是黑、深色底上是白，靠形状与文字区分，不再靠颜色。
    val itemColor = MaterialTheme.colorScheme.onSurface
    // 两枚开关仍要读得出开 / 关，但不用颜色：关掉 / 这一页收不了的那一档降到 38% 不透明度。
    val dimColor = itemColor.copy(alpha = 0.38f)
    // 动作清单在组合里排好再切行：宫格的形状与配色只有一处真相
    val actions = listOf(
        DockMoreAction(LerxuIcons.Tab, itemColor, stringResource(R.string.browser_dock_more_tabs), tabCount, onTabs),
        DockMoreAction(LerxuIcons.AddBox, itemColor, stringResource(R.string.browser_dock_more_new_tab), null, onNewTab),
        DockMoreAction(LerxuIcons.Home, itemColor, stringResource(R.string.browser_dock_more_home), null, onHome),
        DockMoreAction(LerxuIcons.History, itemColor, stringResource(R.string.browser_dock_more_history), null, onHistory),
        // 书签列表：与历史同一类（"去看看我攒了什么"），所以紧挨着历史
        DockMoreAction(
            icon = null,
            tint = itemColor,
            label = stringResource(R.string.browser_dock_more_bookmarks),
            count = null,
            onClick = onBookmarks,
            glyph = QuickGlyph.Bookmark
        ),
        // 加入书签：**一个键两档** —— 收下了文字改成"已加入书签"，再点一下取消；
        // 这页收不了（首页 / about:）时整枚压暗，点它会给一句"这页收不了"的提示条
        DockMoreAction(
            icon = null,
            tint = if (canBookmark) itemColor else dimColor,
            label = stringResource(
                if (bookmarked) R.string.browser_dock_more_bookmarked
                else R.string.browser_dock_more_add_bookmark
            ),
            count = null,
            onClick = onAddBookmark,
            glyph = QuickGlyph.BookmarkAdd
        ),
        DockMoreAction(LerxuIcons.Download, itemColor, stringResource(R.string.browser_dock_more_downloads), null, onDownloads),
        // 第八格 = 广告拦截（用户点名："拦截开和关应该是在下面的那一行"）。
        // 它与右上角那几枚不同：**自己就是开关**，所以用自绘盾牌 —— 开着是对勾，
        // 关掉是一道斜杠 + 整枚压暗，点一下就地切换（与设置页那一项同一个状态）
        DockMoreAction(
            icon = null,
            tint = if (adBlock) itemColor else dimColor,
            label = stringResource(R.string.browser_ad_block),
            count = null,
            onClick = onToggleAdBlock,
            glyph = QuickGlyph.Shield,
            slashed = !adBlock
        )
    )
    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        // 顶部圆角：**显式传 [SheetShape]（28dp）**。
        // 2026-12-04 用户："为什么更多功能弹窗在浅色模式下会有直角" ——
        // 不发这一行的话，M3 1.5 的默认档会去读 `MaterialTheme.shapes.extraLarge`，
        // 而本项目把五个槽位全指到了 AppCorner(16dp)，浅色白卡上那几乎就是直角。
        shape = SheetShape,
        // 顶部那枚拖动条**不画**（用户点名："可以拖动，但不应该额外占位置"）。
        // 它是 Material 默认给的一枚把手加它自带的上下留白，而这一屏本来就不宽裕 ——
        // 把手既不传达信息，又把弹窗白顶高一截。拖拽本身不靠它：整张弹窗（内容区也算）
        // 都能往下拽（sheetGesturesEnabled 默认开着），所以去掉只影响那一条视觉留白。
        dragHandle = null,
        // 只让**导航条**那一截：Material 默认给的是"竖方向全部系统栏"，而这张弹窗
        // 只有半屏高、根本够不到状态栏 —— 那份顶部内边距会原样变成图标上方的一块空白
        //（与去掉把手、删掉标题是同一个诉求：不该额外占位置）。底部那一截要留着，
        // 否则内容会压到手势条上。
        contentWindowInsets = { WindowInsets.navigationBars }
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                // 没有标题了（用户点名删掉左上角那行"更多功能"）。顶端这一档留白是**唯一的**
                // 呼吸位：用户点名"顶部间距应该增加，让顶部留白多一点"，10 → 18。
                //
                // 左右：16 → 12 → 8 → 4 → 0（用户连问四次减）→ **8**（用户又说"增加一点"）。
                // 0 那一版是贴边的，宫格铺满整宽确实太满；8dp 只把格子两端各让回一点，
                // 26dp 的图标本身仍然居中在格心（离屏幕边还有约 50dp）—— 让的是空白，不是图标。
                .padding(start = 8.dp, end = 8.dp, top = 18.dp, bottom = 20.dp)
        ) {
            // 右上角那组快捷开关：右对齐，并**往里收一点**，好让最右那枚（主题）落到
            // 下方宫格**最后一列**的中心上（用户点名"只对齐最右一枚"）。
            //
            // 算式：最后一列中心 = 格宽/2（离右沿）；而容器右沿到它最后一枚图标的中心是
            // 内边距 + 半格 —— 所以要收 (格宽/2 − 那个值)。
            // 用 BoxWithConstraints 现算，换屏幕宽度 / 换列数 / 换语言都不用改常量。
            BoxWithConstraints(modifier = Modifier.fillMaxWidth()) {
                val columnWidth =
                    (maxWidth - DOCK_MORE_GRID_GAP * (DOCK_MORE_COLUMNS - 1)) / DOCK_MORE_COLUMNS
                // 容器右沿 → 它最后一枚图标的中心 = 内边距 + 半格
                val lastIconInset = QUICK_BAR_INSET + QUICK_ICON_CELL_WIDTH / 2
                val endInset = (columnWidth / 2 - lastIconInset).coerceAtLeast(0.dp)
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(end = endInset),
                    horizontalArrangement = Arrangement.End,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    DockMoreQuickBar(
                        desktopMode = desktopMode,
                        onDesktopMode = onDesktopMode,
                        darkTheme = darkTheme,
                        onToggleTheme = onToggleTheme,
                        onSettings = onSettings
                    )
                }
            }
            Spacer(Modifier.height(2.dp))
            actions.chunked(DOCK_MORE_COLUMNS).forEach { row ->
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(DOCK_MORE_GRID_GAP)
                ) {
                    row.forEach { action ->
                        DockMoreItem(
                            icon = action.icon,
                            tint = action.tint,
                            label = action.label,
                            count = action.count,
                            onClick = action.onClick,
                            modifier = Modifier.weight(1f),
                            glyph = action.glyph,
                            slashed = action.slashed
                        )
                    }
                }
            }
        }
    }
}

/** 快捷条外框高度（用户点名"上下高度应该减少"：40 → 36，两块控件一起收）。 */
private val QUICK_BAR_HEIGHT = 36.dp

/** 外框内边距：滑块与图标都在里面，留 2dp 让主色滑块不顶着边。 */
private val QUICK_BAR_INSET = 2.dp

/** 内格高度（= 36 − 3×2）。 */
private val QUICK_INNER_HEIGHT = QUICK_BAR_HEIGHT - QUICK_BAR_INSET * 2

/**
 * 快捷条的图标尺寸：**与宫格那几枚一致**（用户点名："图标大小改为跟下方的按钮图标一致"）。
 *
 * 宫格是 26dp，这里也 26dp —— 一排看下来是同一种"墨量"，上面那排不会显得轻。
 * 模式滑块的两格、右边容器里两枚都用它（同一尺寸才谈得上"对齐"）。
 */
private val QUICK_ICON_SIZE = 26.dp

/** 外框圆角（用户点名"圆角应该减少"：原来是整条胶囊 18，现在收到 10）。 */
private val QUICK_CORNER = AppCorner

/** 里面那格 / 滑块的圆角：比外框小一圈内边距（10 − 3 = 7），看着才是"嵌在里面"。 */
private val QUICK_CELL_CORNER = AppCorner

/**
 * 模式两段的格宽（高 = [QUICK_INNER_HEIGHT] = 32）。
 *
 * 用户两轮口径叠起来：**高度要矮**（外框 36）、**但不能把内容挤在里面**（"它们长度
 * 应该增加呀"）。所以方块从 32×32 放宽到 40×32 —— 26dp 的图标左右各有 7dp 呼吸位、
 * 上下各 3dp；滑块跟着变成 40×32，仍是圆角小方块，不会变成长条。
 */
private val QUICK_MODE_CELL_WIDTH = 40.dp

/** 模式两枚方块之间的缝（也让滑块有地方滑）。 */
private val QUICK_MODE_GAP = 2.dp

/** 容器里每一格的内宽（与模式那两段等宽，一排看过去是同一个节奏）。 */
private val QUICK_ICON_CELL_WIDTH = 40.dp

/** 左右两块控件之间的间隙（用户点名"顶部两个按钮的左右间距增加一点"：8 → 14）。 */
private val QUICK_GAP = 14.dp

/** 宫格列间距（用户点名"下方按钮的左右间距减少一点"：8 → 4）。 */
private val DOCK_MORE_GRID_GAP = 4.dp

/**
 * 宫格一行放几枚。
 *
 * 3 → 4（2026-11-09 加了两枚书签键，凑成 8 枚 = 4 × 2）：3 列的话最后一行只剩两枚，
 * 它们各占 `weight(1f)` 会被拉成半宽、与上面两行**列对不齐**，看起来像"少了一个按钮"。
 * 4 × 2 是整除，每行都满，顺带把用户嫌宽的左右留白也吃掉了。
 *
 * 顶部快捷条"最右一枚对齐最后一列"的算式也读它 —— 列数只有这一个真相。
 */
private const val DOCK_MORE_COLUMNS = 4

/**
 * 「更多功能」右上角那组快捷开关（用户点名，2026-11-09 第三轮）。
 *
 * 两块控件、同一套语言：同高 36dp、同底色 `surfaceContainerHighest`、**圆角收到 10**
 * （原来是整条胶囊，用户嫌太圆）：
 * - 左边 [DockModeSwitch]：手机版 / 电脑版，**只有图标**的滑块；
 * - 右边 [DockQuickCluster]：设置 / 广告拦截 / 浅色深色**同处一个底色容器**，
 *   图标自己**没有底色**（用户原话："图标本身没有背景，是在一个容器内"）。
 *
 * 右对齐，宽度按内容走。
 */
@Composable
private fun DockMoreQuickBar(
    desktopMode: Boolean,
    onDesktopMode: (Boolean) -> Unit,
    darkTheme: Boolean,
    onToggleTheme: () -> Unit,
    onSettings: () -> Unit
) {
    Row(
        horizontalArrangement = Arrangement.spacedBy(QUICK_GAP),
        verticalAlignment = Alignment.CenterVertically
    ) {
        DockModeSwitch(desktopMode = desktopMode, onDesktopMode = onDesktopMode)
        DockQuickCluster(
            darkTheme = darkTheme,
            onToggleTheme = onToggleTheme,
            onSettings = onSettings
        )
    }
}

/**
 * 手机版 ⇄ 电脑版：**两枚正方形按钮**，只有图标。
 *
 * 用户改过三次口径，这一版按最后一条定：
 * - **不要外框 / 轨道**：之前那版是一枚 74×40 的灰底长条，读起来就是"一根长方形"；
 *   现在两枚各自 40×40 的方块，只有选中那枚有主色底，另一枚是裸图标 ——
 *   **一枚按钮 = 一个正方形**，整条不再有"长条"这个形状；
 * - 滑动仍保留：主色方块在两位之间平移（带过冲的 spring），图标颜色同时补间；
 * - 只有图标（用户："改为不显示名称，只显示图标"）。
 */
@Composable
private fun DockModeSwitch(
    desktopMode: Boolean,
    onDesktopMode: (Boolean) -> Unit
) {
    val colorScheme = MaterialTheme.colorScheme
    val thumbOffset by animateDpAsState(
        targetValue = if (desktopMode) QUICK_MODE_CELL_WIDTH + QUICK_MODE_GAP else 0.dp,
        animationSpec = spring(dampingRatio = 0.55f, stiffness = 520f),
        label = "dockModeThumb"
    )
    // 一条比原来矮一档的轨道（36）+ 里面两枚 32×32 的方块：底色在、方块仍是正方形
    Surface(shape = RoundedCornerShape(QUICK_CORNER), color = colorScheme.surfaceContainerHighest) {
        Box(modifier = Modifier.padding(QUICK_BAR_INSET)) {
            // 选中方块先画（在图标下面）：它只在两位之间横移，不参与点击
            Box(
                modifier = Modifier
                    .offset(x = thumbOffset)
                    .width(QUICK_MODE_CELL_WIDTH)
                    .height(QUICK_INNER_HEIGHT)
                    .clip(RoundedCornerShape(QUICK_CELL_CORNER))
                    .background(colorScheme.primary)
            )
            Row(horizontalArrangement = Arrangement.spacedBy(QUICK_MODE_GAP)) {
                DockModeSegment(
                    glyph = QuickGlyph.Phone,
                    contentDescription = stringResource(R.string.browser_mode_mobile),
                    selected = !desktopMode,
                    onClick = { onDesktopMode(false) }
                )
                DockModeSegment(
                    glyph = QuickGlyph.Desktop,
                    contentDescription = stringResource(R.string.browser_mode_desktop),
                    selected = desktopMode,
                    onClick = { onDesktopMode(true) }
                )
            }
        }
    }
}

/** 模式滑块里的一段：只有图标，点一下把滑块挪到自己这格。 */
@Composable
private fun DockModeSegment(
    glyph: QuickGlyph,
    contentDescription: String,
    selected: Boolean,
    onClick: () -> Unit
) {
    val colorScheme = MaterialTheme.colorScheme
    val tint by animateColorAsState(
        targetValue = if (selected) colorScheme.onPrimary else colorScheme.onSurfaceVariant,
        animationSpec = tween(180),
        label = "dockModeTint"
    )
    Box(
        modifier = Modifier
            .width(QUICK_MODE_CELL_WIDTH)
            .height(QUICK_INNER_HEIGHT)
            .clip(RoundedCornerShape(QUICK_CELL_CORNER))
            .clickable(
                interactionSource = remember { MutableInteractionSource() },
                indication = null,
                onClick = onClick
            ),
        contentAlignment = Alignment.Center
    ) {
        QuickGlyphIcon(glyph = glyph, tint = tint, description = contentDescription)
    }
}

/**
 * 设置 + 广告拦截 + 浅色/深色：**同一块底色容器里的三枚图标**（用户原话："设置和深色浅色
 * 切换按钮是在同一背景下，图标本身没有背景，是在一个容器内"）。
 *
 * 容器就是这里唯一的"面"（与左边那枚模式滑块同底色、同圆角）；三枚键本身**不裁底、
 * 不描边**，按下去只有自己那一格缩一下。格子之间不留缝（相邻），于是读起来是
 * "一个容器里的三枚图标"，而不是三块并排的按钮。
 *
 * 广告拦截是**开关**：开着时盾牌里是对勾、用主色（像一枚点亮的指示），关掉时盾牌上
 * 划一道斜杠、退回灰 —— 一眼能看出现在是拦不拦。
 */
@Composable
private fun DockQuickCluster(
    darkTheme: Boolean,
    onToggleTheme: () -> Unit,
    onSettings: () -> Unit
) {
    val colorScheme = MaterialTheme.colorScheme
    Surface(
        shape = RoundedCornerShape(QUICK_CORNER),
        color = colorScheme.surfaceContainerHighest
    ) {
        Row(modifier = Modifier.padding(QUICK_BAR_INSET)) {
            DockQuickIcon(
                glyph = QuickGlyph.Gear,
                contentDescription = stringResource(R.string.browser_dock_more_settings),
                onClick = onSettings
            )
            DockQuickIcon(
                // 画的是**当前**那一档：深色时是月亮，点一下换另一档
                glyph = if (darkTheme) QuickGlyph.Moon else QuickGlyph.Sun,
                contentDescription = stringResource(
                    if (darkTheme) R.string.browser_theme_to_light else R.string.browser_theme_to_dark
                ),
                onClick = onToggleTheme
            )
        }
    }
}

/**
 * 容器里的一枚图标键：**没有自己的底色**（容器已经给了），只有按下的缩放反馈。
 *
 * 反馈与宫格 / 播放器同一套手感：`indication = null`，按下去缩到 0.88 再弹回。
 */
@Composable
private fun DockQuickIcon(
    glyph: QuickGlyph,
    contentDescription: String,
    onClick: () -> Unit,
    tint: Color? = null,
    slashed: Boolean = false
) {
    val colorScheme = MaterialTheme.colorScheme
    val interaction = remember { MutableInteractionSource() }
    val pressed by interaction.collectIsPressedAsState()
    val scale by animateFloatAsState(
        targetValue = if (pressed) 0.88f else 1f,
        animationSpec = spring(dampingRatio = 0.45f, stiffness = 900f),
        label = "dockQuickPress"
    )
    Box(
        modifier = Modifier
            .width(QUICK_ICON_CELL_WIDTH)
            .height(QUICK_INNER_HEIGHT)
            .clip(RoundedCornerShape(QUICK_CELL_CORNER))
            .clickable(interactionSource = interaction, indication = null, onClick = onClick)
            .graphicsLayer {
                scaleX = scale
                scaleY = scale
            },
        contentAlignment = Alignment.Center
    ) {
        QuickGlyphIcon(
            glyph = glyph,
            tint = tint ?: colorScheme.onSurfaceVariant,
            iconSize = QUICK_ICON_SIZE,
            slashed = slashed,
            description = contentDescription
        )
    }
}

/**
 * 快捷条上那几枚图标。
 *
 * 现在整机只有一套图标（[LerxuIcons]：24×24 视口、1.8 描边、圆头圆角），这里只是把
 * 快捷条要用的那几枚**点名**出来 —— 以前这里是另一套 Canvas 自绘（1.9 描边、几何中心
 * 各算各的），与别处的图标摆在一排时笔法对不上（用户点名"图标全都重新设计一下，
 * 让它们更美观、更精致"）。
 */
private enum class QuickGlyph(val vector: ImageVector) {
    /** 手机（当前是手机版） */
    Phone(LerxuIcons.Phone),

    /** 桌面显示器（当前是电脑版） */
    Desktop(LerxuIcons.Computer),

    /** 齿轮（设置） */
    Gear(LerxuIcons.Settings),

    /** 盾牌（广告拦截）：里面再加对勾 / 叉 */
    Shield(LerxuIcons.Shield),

    /** 书签（书签列表）：实心书签带 */
    Bookmark(LerxuIcons.Bookmark),

    /** 加入书签：线描书签带 + 右上角一枚加号 */
    BookmarkAdd(LerxuIcons.BookmarkAdd),

    /** 太阳（当前是浅色） */
    Sun(LerxuIcons.LightMode),

    /** 月亮（当前是深色） */
    Moon(LerxuIcons.DarkMode)
}

/**
 * 画一枚 [QuickGlyph]（统一图标库里那一枚）。
 *
 * [slashed] 只对 [QuickGlyph.Shield] 有意义：true = 盾牌里换成叉（拦截已关闭）。
 */
@Composable
private fun QuickGlyphIcon(
    glyph: QuickGlyph,
    tint: Color,
    modifier: Modifier = Modifier,
    /** 图标边长。 */
    iconSize: Dp = QUICK_ICON_SIZE,
    slashed: Boolean = false,
    description: String? = null
) {
    Icon(
        imageVector = if (glyph == QuickGlyph.Shield && slashed) {
            LerxuIcons.ShieldOff
        } else {
            glyph.vector
        },
        contentDescription = description,
        tint = tint,
        modifier = modifier.size(iconSize)
    )
}

/** 宫格里的一个动作。排好清单再切行，见 [DockMoreSheet]。 */
private data class DockMoreAction(
    /** 统一图标库（[LerxuIcons]）里的一枚；给了 [glyph] 时可以留空。 */
    val icon: ImageVector?,
    val tint: Color,
    val label: String,
    /** 要写进图标里的数字（目前只有"标签页"用），null = 这枚图标不带数字。 */
    val count: Int?,
    val onClick: () -> Unit,
    /** 快捷条那几枚（见 [QuickGlyph]），null = 用 [icon]。 */
    val glyph: QuickGlyph? = null,
    /** 只对盾牌有意义：true = 划一道斜杠（拦截已关闭）。 */
    val slashed: Boolean = false
)

/**
 * 宫格里的一项：图标在上、名称在下，整块**等宽**（由调用方给 weight）。
 *
 * **没有容器、也没有底色**（用户点名三连）："点击后应该只是图标有反馈，不应该出现一个
 * 背景""它们本身也不应该被装在一个容器内"。所以这里
 * ① 不裁圆角、不画底色、不摆白图标（早先那版是主色圆角方底里放一枚白图标，六个色块
 *    摊开像一组按钮）；图标靠**形状**区分，颜色统一由调用方给（见 [DockMoreSheet]）；
 * ② `indication = null` —— 连 Material 的水波纹都不要，按下去的反馈**只有图标自己**
 *    那一下缩放（与播放器上那几枚 `PlayerIconButton` 同一套手感）；
 * ③ 命中区靠 [Modifier.padding] 撑开：那是点击区，不是容器，视觉上什么都没有画。
 *
 * [count] 不为空时（目前只有"标签页"用）数字**长在图标里**：圆角方框里居中写着数量 ——
 * 框和字同色同笔画，读起来是"这一叠标签页共 N 张"，而不是旁边挂了个牌子
 * （见 [TabCountIcon]）。
 */
@Composable
private fun DockMoreItem(
    icon: ImageVector?,
    tint: Color,
    label: String,
    count: Int?,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    glyph: QuickGlyph? = null,
    slashed: Boolean = false
) {
    val colorScheme = MaterialTheme.colorScheme
    val interaction = remember { MutableInteractionSource() }
    val pressed by interaction.collectIsPressedAsState()
    val scale by animateFloatAsState(
        targetValue = if (pressed) 0.86f else 1f,
        animationSpec = spring(dampingRatio = 0.45f, stiffness = 900f),
        label = "dockMorePress"
    )
    Column(
        modifier = modifier
            .clickable(interactionSource = interaction, indication = null, onClick = onClick)
            .padding(vertical = 12.dp),
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        Box(
            modifier = Modifier
                .size(28.dp)
                .graphicsLayer {
                    scaleX = scale
                    scaleY = scale
                },
            contentAlignment = Alignment.Center
        ) {
            when {
                // 「标签页」带数量：数字写在框里（见 TabCountIcon）
                count != null -> TabCountIcon(
                    count = count,
                    tint = tint,
                    iconSize = 26.dp
                )
                glyph != null -> QuickGlyphIcon(
                    glyph = glyph,
                    tint = tint,
                    iconSize = 26.dp,
                    slashed = slashed
                )
                icon != null -> Icon(
                    icon,
                    contentDescription = null,
                    modifier = Modifier.size(26.dp),
                    tint = tint
                )
            }
        }
        Spacer(Modifier.height(9.dp))
        Text(
            label,
            fontSize = 12.sp,
            textAlign = TextAlign.Center,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            color = colorScheme.onSurfaceVariant
        )
    }
}

/**
 * 「标签页」那枚图标：**数量就长在图标里** —— 圆角方框的右下角开口，数字写进缺口里。
 *
 * 全部由 [LerxuIcons.tabCount] 用矢量路径画出来（数字不走字体），这里只负责按标签数量
 * 取对应的那枚并着色 —— 框和字在同一张矢量图里，任何尺寸都锁死在一起。
 */
@Composable
private fun TabCountIcon(
    count: Int,
    tint: Color,
    modifier: Modifier = Modifier,
    iconSize: Dp = 24.dp
) {
    val vector = remember(count) { LerxuIcons.tabCount(count) }
    Icon(
        imageVector = vector,
        contentDescription = null,
        tint = tint,
        modifier = modifier.size(iconSize)
    )
}

/**
 * 首页右上角那三枚只显示图标的动作（新建标签 / 标签页 / 更多）。
 *
 * 没有底板、没有常驻背景：按下时图标轻微缩小并压暗，松手弹回 —— 与播放器图标按钮
 * 同一套手感，压在首页底色上也不会多出三块色板。
 *
 * 2026-12-04 16:5x：**只在首页用**了（网页里整排入口都撤掉，见调用处），所以原来那枚
 * "网页里垫一圈近乎不透明圆底"的 `scrim` 参数一并删掉 —— 没有地方再需要它。
 */
@Composable
private fun HomeTopIcon(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    label: String,
    /** 「标签页」那枚会传标签数量，数字直接长在图标里（见 [TabCountIcon]）。 */
    count: Int? = null,
    onClick: () -> Unit
) {
    val colorScheme = MaterialTheme.colorScheme
    var pressed by remember { mutableStateOf(false) }
    val scale by animateFloatAsState(
        targetValue = if (pressed) 0.86f else 1f,
        animationSpec = spring(dampingRatio = 0.45f, stiffness = 900f),
        label = "homeTopIconPress"
    )
    Box(
        modifier = Modifier
            .size(44.dp)
            .semantics { contentDescription = label }
            .pointerInput(Unit) {
                detectTapGestures(
                    onPress = {
                        pressed = true
                        tryAwaitRelease()
                        pressed = false
                    },
                    onTap = { onClick() }
                )
            },
        contentAlignment = Alignment.Center
    ) {
        Box(
            modifier = Modifier
                .size(24.dp)
                .graphicsLayer {
                    scaleX = scale
                    scaleY = scale
                    alpha = if (pressed) 0.7f else 1f
                }
        ) {
            if (count != null) {
                TabCountIcon(
                    count = count,
                    tint = colorScheme.onSurface
                )
            } else {
                Icon(
                    icon,
                    contentDescription = null,
                    tint = colorScheme.onSurface,
                    modifier = Modifier.fillMaxSize()
                )
            }
        }
    }
}

/**
 * 浏览器页形态：回退 / 链接输入框 / 资源嗅探 / 标签页。
 *
 * 从左到右：**最左侧是回退**（已经退到头时置灰）、中间是链接输入框（刷新与停止
 * 收在输入框右侧，不占外面的按钮位）、随后是嗅探圆点（圆点里是资源数量）、
 * 最右是标签页入口（图标里带数量）。
 *
 * 输入框**只会沿横向变化**：左右按钮让位时宽度长开、收起态缩成小胶囊；
 * 纵向长高的永远是**外面的控制栏**（引擎选择框 / 设置面板 / 前缀条都长在坞里，
 * 见 BrowserDock），输入框自己的高度只在收起态缩一档。
 *
 * 容器用面板色（见 BrowserDock），与页面底色区分但不投影、不描边。
 */
@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun DockAddressContent(
    controller: BrowserController,
    value: String,
    onValueChange: (String) -> Unit,
    quickPrefixAppender: QuickPrefixAppender,
    onFocusChange: (Boolean) -> Unit,
    focusRequester: FocusRequester,
    onEngineIcon: () -> Unit,
    pickerOpen: Boolean,
    /** 引擎选择框 / 设置面板是否占着坞的上半截（两者都与前缀条互斥）。 */
    panelOpen: Boolean,
    /** 首页搜索页是否开着：开着时输入框保持**展开态**（左右按钮让位），哪怕已失焦。 */
    searchOpen: Boolean,
    /**
     * 聚焦态：坞已经**贴到屏幕左右边**（见 BrowserDock 的 flush）。此时内容不能跟着
     * 一起贴边，得自己让出呼吸位 —— 否则文字离屏幕边只有 2dp。
     */
    flush: Boolean,
    /**
     * 收起进度 0..1：**跟手**量 —— 网页滚多少就收多少，停下后由控制器吸附到 0 / 1。
     *
     * 这一档**不再是布尔**：宽度、高度、圆角、两侧按钮与图标、URL 与网页名的交叉
     * 淡入淡出**全部由它连续推出来**，所以观感是"整条控制栏在跟着手指缩"，
     * 而不是"到某一档就整块换成另一个形态"（用户点名）。
     */
    collapse: Float,
    /** 「更多功能」按钮：点开坞里向上长出来的功能面板。 */
    onMore: () -> Unit,
    onCopied: () -> Unit,
    onCollapsedRestore: () -> Unit,
    /** 长按返回键：直接回下载器（退出浏览器）。 */
    onExitBrowser: () -> Unit,
    /** 传统模式：贴边整条的工具栏，内边距与横向放开量都按它调（见 BrowserDock）。 */
    docked: Boolean,
    /**
     * 首页 / 搜索页：这枚输入框就是底部那枚**悬浮搜索框**。
     *
     * 用户点名：这两屏"只显示搜索框，其他东西不显示" —— 所以
     * ① 整条栏的材质不画、两端回退 / 更多收掉（在 BrowserDock 里）；
     * ② 引擎徽标留着（左侧那一枚要能换引擎）、刷新键收掉（见 refreshHide）；
     * ③ 输入框换成一张独立卡片：54dp 高、18dp 圆角、白底 + 细边框 + 投影，
     *    左右各留 14dp（"圆角悬浮不贴边"，样式与「添加任务」那张卡片同一档）。
     *
     * 搜索页（面板展开 / 键盘抬起）仍然成立 —— 同一枚搜索框，下面多一条快捷输入。
     */
    plain: Boolean,
    /**
     * 引擎选择框此刻的高度（0..[ENGINE_PICKER_HEIGHT]，与坞共用同一条补间）。
     *
     * 首页 / 搜索页里它决定**卡片自己向上长多高** —— 卡片高度 = 输入行 + 这一截，
     * 选择框就画在卡片内部的顶部（用户本轮点名"应该还是输入框向上扩展，
     * 而不是额外出现一个组件"）。普通页里卡片不含它（那一截在坞的上半截）。
     */
    pickerHeight: Dp,
    /** 选中某个搜索引擎：上层切引擎并收起选择框（见 BrowserDock 的调用处）。 */
    onEnginePick: (String) -> Unit
) {
    val colorScheme = MaterialTheme.colorScheme
    val keyboard = androidx.compose.ui.platform.LocalSoftwareKeyboardController.current
    val focusManager = androidx.compose.ui.platform.LocalFocusManager.current
    val clipboard = androidx.compose.ui.platform.LocalClipboardManager.current
    val canGoBack = controller.canGoBack
    // 文本与光标由这份受控状态托管：触摸被手势层接管后输入框自己收不到点击，
    // 光标位置只能拿文本布局反查来设
    val fieldState = remember { androidx.compose.foundation.text.input.TextFieldState(value) }
    var textLayout by remember { mutableStateOf<TextLayoutResult?>(null) }
    // 布局回调签名是 (Density, () -> TextLayoutResult?)：单独声明避免解析歧义
    val captureLayout: (androidx.compose.ui.unit.Density, (() -> TextLayoutResult?)) -> Unit =
        { _, get -> textLayout = get() }
    val latestOnValueChange by androidx.compose.runtime.rememberUpdatedState(onValueChange)
    // 供根部贴在键盘上沿的快捷前缀条追加文本：读 fieldState 当前内容，避免受控值滞后一帧。
    SideEffect {
        quickPrefixAppender.append = { prefix ->
            latestOnValueChange(fieldState.text.toString() + prefix)
        }
    }
    // 外部改写（URL 同步 / 点前缀追加 / 双击清空）同步进状态（打字回传两边一致，不重置光标）
    run {
        val external = value
        if (fieldState.text.toString() != external) {
            fieldState.setTextAndPlaceCursorAtEnd(external)
        }
    }
    // 状态里的输入回传给上层
    LaunchedEffect(fieldState) {
        snapshotFlow { fieldState.text.toString() }
            .collect { latestOnValueChange(it) }
    }
    // 聚焦状态本地也持有一份：它现在只推**形态**（圆角长成胶囊），不再让图标让位
    var focused by remember { mutableStateOf(false) }
    /**
     * 提交当前输入：加载 / 搜索 + 收键盘 + 失焦。
     *
     * 输入法的"前往"与首页卡片右下角那枚搜索按钮**共用这一条** —— 两条路本来就该
     * 是同一件事，分开写迟早会出现"按钮搜的和回车搜的不一样"。
     */
    val submit = {
        // 框里的显示值是**去掉协议的简写**（见 TabNaming.subtitle）：用户没动过这串字、
        // 直接提交时不能拿简写去解析 —— 裸域名会被补成 `https://`（原本 http 的站被升级）、
        // `www.` 与末尾斜杠也回不来。显示态与当前页一致就走真实地址，其余照常解析
        val typed = fieldState.text.toString()
        val real = controller.currentUrl
        if (typed.isNotBlank() &&
            typed == com.lerxu.android.browser.TabNaming.subtitle(real)
        ) {
            controller.loadUrl(real)
        } else {
            controller.load(typed, controller.engine)
        }
        keyboard?.hide()
        focusManager.clearFocus()
    }
    // 长按之后"往上拖进标签页"的两个量（dp → px 只算一次，手势块里直接用）：
    // 起手死区 + 从全关拖到全开的行程（行程按屏高取比例，见 TAB_DRAG_TRAVEL_RATIO）
    val tabDragSlopPx = with(LocalDensity.current) { TAB_DRAG_SLOP.toPx() }
    val screenHeightDp = LocalConfiguration.current.screenHeightDp
    val tabDragTravelPx = with(LocalDensity.current) {
        (screenHeightDp * TAB_DRAG_TRAVEL_RATIO).dp.toPx()
    }
    /**
     * 编辑态（聚焦）0..1：展示层（网页名）与编辑层（原始内容）的交叉淡入。
     *
     * 展示态一律显示**网页名** —— 与收起态同一个读法（用户点名：输入框改为只显示
     * 网页名 + 右侧搜索引擎）；点开编辑才换成"原始内容"：搜索来的显示搜索词、
     * 导航来的显示页面地址（见 controller.addressEditText）。
     */
    val editLift by animateFloatAsState(
        targetValue = if (focused) 1f else 0f,
        animationSpec = tween(180, easing = FastOutSlowInEasing),
        label = "addressEditLift"
    )
    /**
     * 输入框"展开"（聚焦 / 引擎选择框 / 搜索页）推的**两端外部按钮**让位 0..1。
     *
     * 它推的是坞两端的外部按钮（左侧回退、右侧标签）—— 输入框展开后它们该整个
     * 让出整行（用户点名：展开后不该还显示着左侧的回退按钮和右侧的标签按钮）。
     *
     * 输入框**内部**的引擎徽标 / 刷新 / 嗅探不跟它走：那几枚此前被用户点名
     * "必须留着"，只跟跟手的收起进度（见 hide）。
     */
    val edgeLift by animateFloatAsState(
        targetValue = if (focused || pickerOpen || searchOpen) 1f else 0f,
        animationSpec = tween(300, easing = FastOutSlowInEasing),
        label = "addressEdgeLift"
    )
    /**
     * 输入框**内部**元素的让位程度 0..1：只由跟手的收起进度驱动。
     *
     * 引擎徽标、刷新键、嗅探键的宽度与透明度由它推，所以收起过程里它们是
     * **跟着一起缩**的，而不是到某一档才整块消失。
     */
    val hide = collapse.coerceIn(0f, 1f)
    /**
     * 首页 / 搜索页那张卡片的形态进度 0..1（与 BrowserDock 的 `plainLift` 同一条时长）。
     *
     * 它一个人推三件事：刷新键的让位、卡片的外形（54dp 高、18dp 圆角、白底 + 细边框 +
     * 投影）、两端按钮的让位。**引擎徽标不跟它**：用户点名"左侧可以选择搜索引擎"，
     * 那一枚在首页也要留着（只跟收起进度让位，见 [hide]）。
     */
    val plainLift by animateFloatAsState(
        targetValue = if (plain) 1f else 0f,
        animationSpec = tween(320, easing = FastOutSlowInEasing),
        label = "addressPlainLift"
    )
    /** 引擎徽标的让位：**只跟跟手收起**（首页那一档它要在场）。 */
    val engineHide = hide
    /** 刷新键的让位：收起与首页卡片都收掉 —— 搜索页上没有"刷新当前网页"这回事。 */
    val refreshHide = maxOf(hide, plainLift)
    /**
     * 坞**两端外部按钮**（回退 / 更多）的让位程度：输入框展开（聚焦 / 引擎框 / 搜索页）、
     * 跟手收起、以及首页那张卡片。
     *
     * 与下面的 [edgeLift] 一起进 [edgeHide]：首页那一档要**整枚收掉**（宽度归零），
     * 搜索框才能真正吃满卡片那一行的宽度 —— 光淡掉会在两侧留出两条空带。
     */
    val edgeHide = maxOf(hide, edgeLift, plainLift)
    // 收起判定（点它是恢复展开、胶囊里只报网页名）：与吸附用**同一个阈值**
    val collapsedNow = collapse >= DockFollow.SNAP_AT
    val sideButtonWidth = (38f * (1f - edgeHide)).dp
    // 淡得比缩得快一档：缩小到一半时图标已经看不见了，不会出现"压扁的图标"
    val sideButtonAlpha = (1f - edgeHide * 2f).coerceIn(0f, 1f)
    // 输入框高度：栏里 38dp；收起时跟着整条栏一起压到 30dp（跟手）；
    // 首页 / 搜索页换成卡片那一档（50dp）—— 三条都用连续量推，没有跳档。
    //
    // ⚠️ **网页态这一档不许动**（用户 2026-11-29 第二次点名："网页输入框的大小
    // 不应该动"）。上一轮把"输入框大小减少一点"错读成三处一起收（38→36、坞高
    // 46→44），那说的是首页 / 搜索页那张卡片 —— 网页态是传统工具栏 52dp 里嵌
    // 38dp 的地址框（上下各 7dp），这是 Chrome 底部栏的比例，收薄了栏里空一块。
    val surfaceHeight = lerpDp(
        lerpDp(38.dp, COLLAPSED_BAR_HEIGHT, collapse),
        SEARCH_BOX_HEIGHT,
        plainLift
    )
    // 聚焦时输入框下方长出的附加区（与坞长高共用一条时间线）：
    // · 搜索界面（plain）：卡片向下展开的「功能按钮区」，里面放搜索按钮；
    // · 普通网页：地址栏下方那条快捷前缀条（保持原样）。
    // 搜索界面的功能按钮区只要搜索页还开着（含输入框拖收起、键盘已收）就保留，
    // 但引擎选择等面板展开时收起；普通网页的前缀条仍然只跟聚焦、且面板展开时让位。
    val extraHeight by animateDpAsState(
        targetValue = if (plain) {
            if ((searchOpen || focused) && !panelOpen) SEARCH_ACTION_HEIGHT else 0.dp
        } else if (focused && !panelOpen) {
            DOCK_PREFIX_HEIGHT
        } else {
            0.dp
        },
        animationSpec = tween(280, easing = FastOutSlowInEasing),
        label = "addressExtraHeight"
    )
    // 圆角：网页态仍是全应用统一的 [AppCorner]；**首页 / 搜索页改成纯圆角**。
    //
    // 2026-12-04 01:19 用户："浏览器页面的输入框……应该改为……将它改为纯圆角"；
    // 03:03 又点名"搜索框圆角也减少一点" —— 半径从"高度一半"的 25dp 收到
    // [SEARCH_BOX_PLAIN_CORNER] = 20dp，两端不再是正圆，留出一点直边。
    // **不随高度算**：引擎选择框展开时卡片会向上撑高一截，那时若还按"高度一半"取半径，
    // 会变成一个大圆头把选择框啃掉；所以半径只看"是不是卡片这一档"。
    // 走补间：网页 ⇄ 首页那一趟圆角跟着连续变，不再是 16 → 20 的跳档。
    val surfaceCorner by animateDpAsState(
        targetValue = if (plain) SEARCH_BOX_PLAIN_CORNER else AppCorner,
        animationSpec = tween(300, easing = FastOutSlowInEasing),
        label = "addressSurfaceCorner"
    )
    // 左右内边距：**聚焦 / 选择框展开 / 收起**这三档统一 —— 它们都是"左右按钮让位、
    // 输入框吃满宽度"的状态，边距必须一致，否则聚焦时左右各多出 2dp（用户：聚焦后
    // 左右流出的间距应该和引擎选择框展开时一致）。传统模式与聚焦贴边那档给 6dp 呼吸位。
    //
    // **必须走动画**：这个值就是"输入框可用宽度"的输入（见下面 BoxWithConstraints 里的
    // available），跳变会让输入框长度在一帧里突然变长/变短 —— 用户点名的"点一下输入框
    // 长度会突然跳一下"。补间之后，它是跟着坞一起**向左右展开**的
    val rowPad by animateDpAsState(
        targetValue = when {
            // 首页 / 搜索页：卡片左右的 14dp 由 BrowserDock 的 dockSidePad 给，
            // 里面这枚搜索框吃满卡片宽度
            plain -> 0.dp
            // 聚焦展开：坞已经贴到屏幕边，输入框跟着吃满宽度，只留 2dp 呼吸位
            //（用户："展开后，左右间距再减少一点点，就一点点" —— 上一轮是 3dp，
            // 这一轮再收 1dp；与下面 pillFlushPad 的一半相加 = 离屏幕边 4dp）
            flush -> 2.dp
            // 传统模式那一整条工具栏：内边距与聚焦档本来就是同一个 6dp
            docked -> 6.dp
            // 搜索界面（首页面板展开、还没聚焦）：**坞还是首页那一枚**（外边距
            // 16dp 由 dockSidePad 管），这里只管坞**里面**这枚输入框 —— 它的
            // 左右按聚焦档收边，所以用户在两种状态下读到的输入框留白一致，
            // 点进去不会横跳（用户点名）
            searchOpen -> 2.dp
            hide >= 0.5f -> 2.dp
            else -> 4.dp
        },
        animationSpec = tween(300, easing = FastOutSlowInEasing),
        label = "addressRowPad"
    )
    val rowPadStart = rowPad
    val rowPadEnd = rowPad
    // 输入行左右内边距：普通页是 8 / 2（紧着图标与刷新）；
    // 首页那张卡片两侧图标都收掉了，换成 14dp 的卡片内边距。
    // 提前到输入框宽度 / 居中补偿计算之前，居中用的是同一份动画值。
    val rowStartPad by animateDpAsState(
        targetValue = if (plain) 14.dp else 8.dp,
        animationSpec = tween(300, easing = FastOutSlowInEasing),
        label = "addressRowStartPad"
    )
    val rowEndPad by animateDpAsState(
        targetValue = if (plain) 14.dp else 2.dp,
        animationSpec = tween(300, easing = FastOutSlowInEasing),
        label = "addressRowEndPad"
    )
    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(start = rowPadStart, end = rowPadEnd)
    ) {
        BoxWithConstraints(
            modifier = Modifier
                .fillMaxWidth()
                .weight(1f)
        ) {
            val available = maxWidth
            // 收起态宽度按网页名估算、展开态占满剩余空间：**同一个宽度值在动画**，
            // 因此观感是一枚胶囊在连续缩放，而不是两个组件切换
            // 展示层的内容：网页名（没标题退域名）。**自家首页给空状态提示** ——
            // 首页本来就没有名字，但输入框也不该是全空（用户点名：应该显示提示）
            val homeHint = stringResource(R.string.browser_address_hint)
            // 搜索结果页的"名字"就是**搜索词**：结果页的页面标题自带引擎名
            //（"天气 - Bing"），直接摆出来就是"网页名 + 引擎名"（用户点名不要）
            val searchWord = controller.currentSearchQuery
            // 用户在框里敲过、还没提交的内容：**收起 / 失焦之后也要看得见**
            //（用户点名：搜索页输入的内容在输入框收起后消失了）。判据必须带上
            // "与原始内容不同" —— 只看非空的话，普通页面浏览时框里本来就摆着
            // 地址，会把网页名顶掉
            val typed = fieldState.text.toString()
            val hasUserInput = typed.isNotEmpty() && typed != controller.addressEditText
            val nameText = when {
                hasUserInput -> typed
                controller.isHomePage -> homeHint
                else -> searchWord ?: controller.pageTitle.ifBlank {
                    com.lerxu.android.browser.TabNaming.host(controller.currentUrl)
                }
            }
            // 提示是次级信息，用次级色（与编辑层里那句提示同色）；网页名/搜索词/
            // 用户输入的内容用正文色
            val nameColor = if (controller.isHomePage && !hasUserInput) {
                colorScheme.onSurfaceVariant
            } else {
                colorScheme.onSurface
            }
            // 搜索框（首页 / 搜索页）里的内容保持左对齐；只有浏览网页时底部控制栏里
            // 的网页名 / 搜索词居中。居中时因引擎徽标与刷新键宽度不一定相等，给较窄
            // 的一侧补上差值 padding，让文字可用区相对胶囊中心对称，长标题也不会压到图标。
            val contentAlign = if (plain) TextAlign.Start else TextAlign.Center
            val leftInset = rowStartPad + (34f * (1f - engineHide)).dp
            val rightInset = rowEndPad + (30f * (1f - refreshHide)).dp
            val insetDelta = leftInset - rightInset
            val textInsetStart = if (insetDelta > 0.dp) 0.dp else -insetDelta
            val textInsetEnd = if (insetDelta > 0.dp) insetDelta else 0.dp
            val contentInsetStart = if (plain) 0.dp else textInsetStart
            val contentInsetEnd = if (plain) 0.dp else textInsetEnd
            // 手势闭包要读**最新**的内边距：pointerInput 的 key 是 collapsedNow，
            // 这个值变化时块不会重启，直接捕获会一直用旧值（点击落点反查就会错）
            val latestTextInsetStart by rememberUpdatedState(contentInsetStart)
            // 收起进度直接用传入的跟手进度（0 = 吃满整条控制栏，1 = 收起成小胶囊）：
            // **不再套一层补间** —— 补间会让宽度去追一个还在动的目标（跟手就慢半拍），
            // 而吸附那一段补间已经在控制器里做完了
            // 输入框宽度**不再自己补间**，而是直接由当前实测宽推出来。
            //
            // 这里是"控制栏都出来了、链接输入框才开始动"（用户点名的不同步）的根因：
            // 容器正在形变（34% → 100%，340ms），`available` 每一帧都在变；再给宽度
            // 套一层 300ms 的 animateDpAsState，它每帧都在追一个还在移动的目标 ——
            // 容器 340ms 长完，输入框还要再追约 300ms 才到位，读起来就是"控制栏出现
            // 之后输入框才动"。直接推就没有第二次补间：输入框贴着容器走，同一帧起跑。
            //
            // 两侧按钮让出的宽度取**同一个量**（同一条 `hide` 驱动按钮与输入框，
            // 两边严丝合缝、不会互相追）。收起成胶囊那一档也是同一个量推的：
            // 收起时容器宽度不变，展开时它恒为 0，两者不打架。
            //
            // 嗅探按钮已经挪进胶囊内部（刷新按钮右侧），所以**不再从整行里让位** ——
            // 它只挤占输入框内部的文字宽度（那里本来就是 weight(1f)）。
            val sideTake = sideButtonWidth * 2
            // 输入框能占的**最大**宽度 = 整行减去两侧按钮与留白。
            //
            // 这里**不能再兜一个 120dp 的下限**（原来有）：容器还在形变时它只有 58% 宽
            // （≈190dp），而"两侧按钮 76 + 下限 120"已经 196dp —— 撑不下就
            // 溢出整行，多出来的部分被 Surface 按圆角裁掉，右侧那颗按钮先遭殃：
            // 读起来就是"展开期间右侧被遮住"（用户点名）。按钮那一侧内容更多，
            // 所以裁掉的观感偏在右边。
            //
            // 让输入框**只吃当下真正给得出的宽度**：容器长多宽、它就多宽，永远不溢出。
            // 留白取 `pillFlushPad`：左右各一半 + 容器自身的 rowPad —— 两档（聚焦 /
            // 引擎选择框展开）共用这一个值，所以两边的间距天然一致
            //（这两档的 rowPad 也相同，见上面的 rowPad）
            //
            // 聚焦展开时这一档**再收一点**（6dp → 4dp，用户："展开后左右间距再减少
            // 一点点，就一点点"）：加上 rowPad 的 2dp，离屏幕边总共 4dp。
            // 搜索界面取同一档（用户点名：坞里那枚输入框的左右留白与聚焦一致；
            // 坞本身的外边距仍走首页那一档，见 dockSidePad）
            // 必须走补间 —— 它直接进可用宽度算式，跳变会让输入框在一帧里突然变长/变短。
            // 首页 / 搜索页取 0：卡片左右的 14dp 已经由 BrowserDock 给足，里面不再收边
            val pillFlushPad by animateDpAsState(
                targetValue = if (plain) 0.dp else if (flush || searchOpen) 4.dp else 6.dp,
                animationSpec = tween(300, easing = FastOutSlowInEasing),
                label = "addressPillFlushPad"
            )
            val maxPill = (available - sideTake - pillFlushPad).coerceAtLeast(0.dp)
            // 输入框**不再按收起进度缩成一枚小胶囊**：收起是外面那条栏自己变矮
            //（见 BrowserDock 的 barHeightNow），输入框跟着变矮、宽度吃满当前这一行
            //（用户点名：不要复用悬浮底部导航那一套）
            val pillWidth = maxPill
            // 内容交叉淡入：展示态 = 网页名（收起态与展开态同一个读法），
            // 编辑态（聚焦）= 原始内容（搜索词 / 地址）—— 两层由 editLift 交接。
            // **不再由收起进度推**：收起态显示的就是网页名，两者没有交接可言；
            // 会换层的只有"有没有在编辑"
            val editAlpha = editLift
            val nameAlpha = 1f - editLift
            // 文本样式：
            // 首页那张卡片用**正文字号**（14sp，与「添加任务」的输入框同一档）——
            // 54dp 的卡片里摆 12sp 会读成一条说明文字；地址栏形态仍按 12sp
            val nameStyle = if (plain) {
                MaterialTheme.typography.bodyMedium
            } else {
                MaterialTheme.typography.bodySmall
            }
        Row(
            modifier = Modifier.fillMaxSize(),
            horizontalArrangement = Arrangement.Center,
            verticalAlignment = Alignment.CenterVertically
        ) {
        // 最左侧：**始终是后退**，没有历史可退时置灰。
        // 它不再兼职"退出浏览器"（同一个位置换图标换动作太容易误解）——
        // 但**长按**它可以直接回下载器的（用户点名要的手势），退出也还可以走系统返回键
        // 或标签页网格左上角那个写明「下载页」的按钮。
        // 输入框展开（聚焦 / 选择框 / 搜索页）或跟手收起时宽度动画到 0，
        // 把位置整个让给输入框（两条来源见 edgeHide）。
        if (sideButtonWidth > 0.dp) {
            val backEnabled = canGoBack || !controller.isHomePage
            Box(
                modifier = Modifier
                    .size(sideButtonWidth)
                    .graphicsLayer { alpha = sideButtonAlpha }
            ) {
                Box(
                    modifier = Modifier
                        .fillMaxSize()
                        // 单击 = 后退（只走网页历史，没有上一页就什么都不做）；
                        // 长按 = 退出浏览器。用 combinedClickable 而不是 IconButton：
                        // IconButton 没有长按。
                        .clip(CircleShape)
                        .combinedClickable(
                            enabled = backEnabled && sideButtonAlpha > 0.5f,
                            onClick = { controller.goBack() },
                            onLongClick = onExitBrowser
                        ),
                    contentAlignment = Alignment.Center
                ) {
                    Icon(
                        LerxuIcons.ArrowBack,
                        contentDescription = stringResource(R.string.browser_back),
                        modifier = Modifier.size(18.dp),
                        tint = if (backEnabled) androidx.compose.material3.LocalContentColor.current
                        else colorScheme.onSurface.copy(alpha = 0.38f)
                    )
                }
            }
        }
        // 输入条底色：**首页 / 搜索页 / 网页态用同一张卡**（用户本轮点名
        // "把网页里搜索框的样式统一一下，不然看着像是两个搜索框"）——
        // 三种形态都是 surface 底 + [AppCorner] 圆角 + 一圈细边框，
        // 切换时只有位置与宽度在动，不再是"白卡换成灰块"。
        /**
         * 收起过程中输入框的**填充色**：从白（卡片）一路 lerp 到栏底色。
         *
         * 不能"淡成透明"：收起时两侧按钮在让位（`sideButtonWidth → 0`），这枚输入框
         * 的宽度会被一路撑到整行 —— 半透明的白色大圆角块铺在浅灰栏上，读起来就是
         * "凭空冒出一个巨大的方框盖住链接"（用户 2026-11-29 两次点名）。改成朝栏
         * 底色收敛：宽度怎么长都看不出边界，最后和栏融成一体，一颗像素都不跳。
         */
        val pillFill = lerp(
            colorScheme.surface,
            dockSolidColor(colorScheme),
            collapse.coerceIn(0f, 1f)
        )
        /**
         * 描边 / 投影的透明度：**只属于"卡片浮在栏上"那一档，收起一开始就退场**。
         *
         * 它俩不能跟着收起进度慢慢淡（上一轮就是平方衰减，还是被点名"巨大的边框"）。
         * 原因在几何上：这枚输入框是**吃满整行**的，而收起时栏从 52dp 一路压到 30dp
         * —— 框的宽度一点没变、高度也才差 8dp，所以只要那圈 1dp 描边还在，看到的
         * 就是一个铺满整栏的圆角大框**套住链接文字**；投影同理，是一条沿整宽浮起来
         * 的暗边。
         *
         * 底色可以连续变（它在表达"这块地方是什么颜色"），描边和阴影不行 ——
         * 它们是"这里浮着一张卡"的证据，而收起态根本没有卡片，只有那条栏本身。
         * 行程前 8%（约 1.8dp 位移）内淡完，肉眼读起来就是"一滚就没了"。
         */
        val pillChromeAlpha = (1f - collapse / 0.08f).coerceIn(0f, 1f)
        // 投影：卡片那一档 10dp；网页态给 4dp（同样浮在坞条上，只是没那么高）。
        // **直接由 plainLift 插值**，不另起一条补间 —— 与形变共用同一条时间线，
        // 这样"卡片 ⇄ 栏里的输入框"是一段连续过程，不会看着像两个组件交替。
        //
        // ⚠️ 衰减量用 [pillChromeAlpha]（已 clamp），不能用 `1f - collapse`：
        // 收起进度只要溢出 1 一点点，这里就会算出**负的 elevation**，负阴影在部分
        // 渲染器上会画成一块比栏底更暗的矩形，位置大小正好是这枚输入框。
        val boxElevation = if (pillChromeAlpha > 0.02f) {
            ((4f + 6f * plainLift) * pillChromeAlpha).dp
        } else {
            0.dp
        }
        // 首页 / 搜索页：卡片与它**下方那一行**快捷输入都归这一列管，宽度统一。
        // 卡片自己**不含快捷输入** —— 用户点名：快捷输入应该在输入框**外面**的下方
        Column(modifier = Modifier.width(pillWidth)) {
        Surface(
            modifier = Modifier
                .fillMaxWidth()
                // 首页 / 搜索页：**引擎选择框展开时卡片自己向上长**（用户本轮点名
                // "应该还是输入框向上扩展，而不是额外出现一个组件"）——
                // 卡片底边不动、顶边往上长这一截，选择框就在卡片内部、输入行上方。
                // 输入框聚焦时还向下长出一截功能按钮区（搜索按钮放在里面），
                // 坞的高度算式也加了同一档（见 BrowserDock 的 pickerHeight / prefixExtra），
                // 否则这一截会被父约束压回去
                .height(
                    surfaceHeight + if (plain) {
                        pickerHeight + extraHeight
                    } else {
                        0.dp
                    }
                ),
            shape = RoundedCornerShape(surfaceCorner),
            color = pillFill,
            shadowElevation = boxElevation,
            // 一圈细边框：**三种形态统一**（首页那张卡、搜索页、网页态的输入框）
            // —— 用户本轮点名"把网页里搜索框的样式统一一下，不然看着像是两个搜索框"。
            // 收起方向由 [pillChromeAlpha] 提前退场（见上面：这圈框吃满整行，
            // 跟着慢慢淡会被读成"一个巨大的边框套住链接"）
            border = if (pillChromeAlpha > 0.03f) {
                BorderStroke(
                    1.dp,
                    colorScheme.outlineVariant.copy(alpha = pillChromeAlpha)
                )
            } else {
                null
            }
        ) {
            // 收起 / 展开共用**同一棵结构**：尺寸（宽高圆角）由动画连续变化，
            // 文字内容交叉淡入（URL ⇄ 网页名），不存在"两个组件交替"的割裂
            Column(modifier = Modifier.fillMaxSize()) {
                // ── 引擎选择框：卡片**自己向上长出来**的这一截 ──
                // 普通页里它长在坞的上半截（控制栏向上扩展，见 BrowserDock 那个
                // `!plain` 分支）；首页 / 搜索页里它长在**这张卡片内部**、输入行上方，
                // 与输入行同底同色 —— 读起来就是"输入框整体向上扩展了一截"，
                // 而不是旁边多出一个独立组件（用户本轮点名）。卡片高度已经含了
                // 这一档（见上面 Surface 的 height），所以这里只按 pickerHeight 摆
                if (plain && pickerHeight > 0.dp) {
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(pickerHeight)
                            .clipToBounds()
                            .graphicsLayer {
                                alpha = (pickerHeight / ENGINE_PICKER_HEIGHT).coerceIn(0f, 1f)
                            }
                    ) {
                        EnginePicker(
                            currentKey = controller.engine.key,
                            // 选完由上层一并收面板（`onEnginePick` 的 lambda 里做）
                            onPick = onEnginePick
                        )
                    }
                }
                // 输入行左右内边距在 DockAddressContent 顶部统一算好（居中补偿也用同一份值）
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        // 输入行高度跟着输入框走（收起 / 卡片两档都由连续量推出来）
                        .height(surfaceHeight)
                        .padding(start = rowStartPad, end = rowEndPad),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                // 当前搜索引擎的徽标：**在输入框最左侧**（用户确认过位置 —— 放到右侧
                // 试过一版，读起来不对）。点开引擎选择框（**控制栏**向上长高一截）。
                // 选择框开着期间徽标底**常亮**，给出「现在是选择态」的锚点；
                // 收起时整个图标跟着进度让位（宽度连续收到 0），胶囊里只留网页名
                val iconHalo by animateColorAsState(
                    targetValue = if (pickerOpen) colorScheme.primaryContainer else Color.Transparent,
                    animationSpec = tween(200, easing = FastOutSlowInEasing),
                    label = "engineIconHalo"
                )
                val engineIconWidth = (34f * (1f - engineHide)).dp
                if (engineIconWidth > 0.dp) {
                    Box(
                        modifier = Modifier
                            .width(engineIconWidth)
                            .clipToBounds()
                            .graphicsLayer {
                                alpha = (engineIconWidth / 34.dp).coerceIn(0f, 1f)
                            }
                    ) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Box(
                                modifier = Modifier
                                    .size(28.dp)
                                    .clip(CircleShape)
                                    .background(iconHalo, CircleShape)
                                    // 缩到只剩零头时别再吃点击（圆本身还是 28dp，
                                    // 点击判定比看到的宽得多）
                                    .clickable(enabled = engineHide < 0.4f, onClick = onEngineIcon),
                                contentAlignment = Alignment.Center
                            ) {
                                EngineIcon(key = controller.engine.key, size = 20.dp)
                            }
                            Spacer(Modifier.width(6.dp))
                        }
                    }
                }
                // 输入区的手势由这层接管（在 Initial pass 先于 BasicTextField 观察并吞掉，
                // 否则长按会被输入框解释成"聚焦/选词"，根本轮不到复制）：
                // 单击 = **立即**聚焦并弹键盘（不等双击判定，杜绝"过一会才响应"）；
                // 双击 = 清空当前内容；长按 = 复制整条链接（Snackbar 回执）
                Box(
                    modifier = Modifier
                        .weight(1f)
                        // key 用**跟手进度的离散档**（不是地址文本）：key 一变这个块会被
                        // **重启**，正在处理的那一次点击就被取消了 —— 页面加载中地址文本
                        // 一直在变，用文本当 key 会让"加载时点输入框"时灵时不灵（用户点名的
                        // "有时点不动"）；而用连续的进度当 key 则每帧都重启，手势根本活不过
                        // 一帧。收起与否才是这个手势真正依赖的状态
                        .pointerInput(collapsedNow, plain) {
                            val longMs = android.view.ViewConfiguration.getLongPressTimeout().toLong()
                            val doubleMs = android.view.ViewConfiguration.getDoubleTapTimeout().toLong()
                            // **整个手势循环必须兜住异常**：pointerInput 的块一旦抛出去，
                            // 这个块就被彻底终止、不会再被调用 —— 表现就是"输入框从此
                            // 点不动了"（用户点名的"有时会变成无法点击"）。
                            // 取消异常必须原样抛出（吞掉它会让协程带着已取消的状态空转）
                            try {
                            awaitEachGesture {
                                val down = awaitFirstDown(requireUnconsumed = false)
                                down.consume()
                                // 这个手势有**三种结局**，谁先到算谁：
                                // 1. 手指往上移过起手死区 → **立刻**跟手推网格。不等长按：
                                //    要按住 500ms 才动，读起来就是"固定阈值、不跟手"
                                //   （用户点名："它并不跟手，还是固定阀值"）；
                                // 2. 一直不动、等到长按超时 → 长按态：原地抬手 = 复制完整链接；
                                // 3. 没到长按就抬手 → 点一下（收起态恢复 / 展开态聚焦）。
                                //
                                // 跟手的做法与坞那一路同一套（见 DockFollow）：这里只把手指的
                                // **纵向增量**逐帧交给控制器，进度由控制器累加并夹在 0..1；
                                // 抬手那一下才由它按"过没过一半"吸附。
                                var dragging = false
                                var longPressed = false
                                var lastY = down.position.y
                                val longPressAt = down.uptimeMillis + longMs
                                var released = false
                                // 抬手那一点：点一下的"点哪儿光标落哪儿"要用它
                                var releasePos = down.position
                                while (!released) {
                                    // 还没进跟手、也还没到长按：这一段**带超时地等**，
                                // 超时就转成长按态；已经进跟手/长按之后就一直等事件
                                    val remaining =
                                        longPressAt - android.os.SystemClock.uptimeMillis()
                                    val event = if (!dragging && !longPressed && remaining > 0L) {
                                        withTimeoutOrNull(remaining) {
                                            awaitPointerEvent(PointerEventPass.Initial)
                                        } ?: run {
                                            longPressed = true
                                            null
                                        }
                                    } else {
                                        awaitPointerEvent(PointerEventPass.Initial)
                                    }
                                    if (event == null) continue
                                    event.changes.forEach { it.consume() }
                                    val change = event.changes.firstOrNull() ?: continue
                                    if (!change.pressed) {
                                        releasePos = change.position
                                        released = true
                                        break
                                    }
                                    val dy = change.position.y - lastY
                                    lastY = change.position.y
                                    // **首页 / 搜索页不许"上滑开标签网格"**（用户 2026-12-04 01:19）。
                                    // 那一屏底部只有一枚搜索卡片，手指压在它上面往上搓的多半是
                                    // "想滚一下页面"或"手滑"，却会整屏飞成标签缩略图；而且那两屏
                                    // 的卡片本身已经开始承担"点开引擎选择框 / 聚焦搜索"的语义，
                                    // 再挂一个换屏手势只会互相误触。网页态（!plain）照旧。
                                    if (!plain && !dragging &&
                                        change.position.y - down.position.y < -tabDragSlopPx
                                    ) {
                                        dragging = true
                                    }
                                    if (dragging) controller.followGrid(dy, tabDragTravelPx)
                                }
                                if (dragging) {
                                    // 抬手吸附：过半就开，没过半收回（从当前进度接着补间）
                                    controller.settleGrid()
                                } else if (longPressed) {
                                    // 原地长按抬手 = 复制**完整链接**
                                    // 展示态框里显示的是网页名、编辑层摆的是搜索词或
                                    // 去掉协议的简写，照抄过去都不是一条能打开的地址。
                                    // "用户改过没有"拿**原始内容**（addressEditText）当基准：
                                    // 没动过就复制当前页的真实 URL；真改过（比如改成新
                                    // 网址要访问）才复制他改出来的内容
                                    val shown = fieldState.text.toString()
                                    val real = controller.currentUrl
                                    val copy = if (shown.isNotBlank() &&
                                        shown == controller.addressEditText
                                    ) real else shown
                                    if (copy.isNotBlank()) {
                                        clipboard.setText(
                                            androidx.compose.ui.text.AnnotatedString(copy)
                                        )
                                        onCopied()
                                    }
                                } else {
                                    // 收起态：单击 = 恢复完整控制栏（不聚焦、不弹键盘）；
                                    // 展开态：抬手即聚焦 + 弹键盘（不等双击判定）
                                    if (collapsedNow) {
                                        onCollapsedRestore()
                                    } else {
                                        // 点哪儿光标就落到哪儿：用文本布局把触点反查成偏移。
                                        // 编辑层左右有补齐用内边距，触点要先减去左侧起点才落
                                        // 到正确的字符上（不减的话居中的那档会点错位置）
                                        textLayout?.let { layout ->
                                            val shiftPx = latestTextInsetStart.toPx()
                                            val offset = layout.getOffsetForPosition(
                                                releasePos - Offset(shiftPx, 0f)
                                            )
                                            fieldState.edit { selection = TextRange(offset) }
                                        }
                                        // requestFocus 在"还没挂到可聚焦节点上"时会抛
                                        // IllegalStateException（典型触发：坞正在形态切换、
                                        // 同一个 FocusRequester 短暂挂了两份）—— 不让它
                                        // 把整个手势块带走
                                        runCatching { focusRequester.requestFocus() }
                                        runCatching { keyboard?.show() }
                                        val second = withTimeoutOrNull(doubleMs) {
                                            awaitFirstDown(
                                                requireUnconsumed = false,
                                                pass = PointerEventPass.Initial
                                            )
                                        }
                                        if (second != null) {
                                            second.consume()
                                            if (fieldState.text.isNotEmpty()) onValueChange("")
                                            while (true) {
                                                val event = awaitPointerEvent(PointerEventPass.Initial)
                                                event.changes.forEach { it.consume() }
                                                if (event.changes.none { it.pressed }) break
                                            }
                                        }
                                    }
                                }
                            }
                            } catch (e: kotlinx.coroutines.CancellationException) {
                                // 块被重组/换 key 取消：原样抛出，别当成错误吞掉。
                                // 但**先把手上的跟手收尾**：不然网格会卡在"跟着手指的那一档"
                                // 再也不动（跟手进度是我们自己拿着的，取消不会替我们吸附）
                                controller.settleGrid()
                                throw e
                            } catch (t: Throwable) {
                                // 单次手势出错：吞掉这一次，下一轮 awaitEachGesture 照常接管
                                // —— 不这么做的话输入框会永久失去点击能力。同样要收尾跟手
                                controller.settleGrid()
                            }
                        }
                ) {
                    // 编辑态的主角：链接输入框（点开编辑才出现 —— 展示态看到的是
                    // 网页名）。淡入与网页名的淡出是同一根进度推的，不会出现
                    // "字先换、层再动"的两段式。
                    //
                    // 搜索框内（含空状态提示、输入内容）保持左对齐；网页底部控制栏
                    // 里的展示文字与编辑层用同一套居中内边距，位置一致不横跳
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .graphicsLayer { alpha = editAlpha }
                    ) {
                        if (fieldState.text.isEmpty()) {
                            Text(
                                stringResource(R.string.browser_address_hint),
                                style = nameStyle,
                                color = colorScheme.onSurfaceVariant,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                                textAlign = contentAlign,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(start = contentInsetStart, end = contentInsetEnd)
                            )
                        }
                        BasicTextField(
                        state = fieldState,
                        onTextLayout = captureLayout,
                        lineLimits = androidx.compose.foundation.text.input.TextFieldLineLimits.SingleLine,
                        textStyle = TextStyle(
                            color = colorScheme.onSurface,
                            fontSize = nameStyle.fontSize,
                            // 与展示层同一套对齐：搜索框居左，网页底部控制栏居中
                            textAlign = contentAlign
                        ),
                        cursorBrush = SolidColor(colorScheme.primary),
                        keyboardOptions = KeyboardOptions(
                            keyboardType = KeyboardType.Uri,
                            imeAction = ImeAction.Go
                        ),
                        onKeyboardAction = androidx.compose.foundation.text.input.KeyboardActionHandler {
                            // 输入法回发的任何提交动作都走同一条路（与卡片右下角那枚
                            // 搜索按钮共用）：加载 + 收键盘 + 失焦，见上面的 submit
                            submit()
                        },
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(start = contentInsetStart, end = contentInsetEnd)
                            .focusRequester(focusRequester)
                            .onFocusChanged {
                                focused = it.isFocused
                                onFocusChange(it.isFocused)
                            }
                    )
                    }
                    // 展示态的主角：网页名（收起态与展开态都显示它 —— 用户点名
                    // "输入框改为只显示网页名称"）。**与上面那层同处一枚胶囊、
                    // 同时在场**，各自带透明度交叉淡入，而不是两个组件交替
                    //（用户点名过"不要两个组件来回换"）；没有标题时退到域名
                    // 搜索框里的内容左对齐；网页底部控制栏里的名字居中，并与编辑层
                    // 使用同一套居中内边距，长标题不会压到引擎徽标或刷新键
                    if (nameAlpha > 0.01f && nameText.isNotEmpty()) {
                        Text(
                            text = nameText,
                            style = nameStyle,
                            color = nameColor,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            textAlign = contentAlign,
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(start = contentInsetStart, end = contentInsetEnd)
                                .graphicsLayer { alpha = nameAlpha }
                        )
                    }
                }
                // 刷新 / 停止：收在输入框右侧；收起时跟着进度让位（宽度连续收到 0）
                val refreshWidth = (30f * (1f - refreshHide)).dp
                if (refreshWidth > 0.dp) {
                    Box(
                        modifier = Modifier
                            .size(refreshWidth)
                            .graphicsLayer {
                                alpha = (refreshWidth / 30.dp).coerceIn(0f, 1f)
                            }
                    ) {
                        IconButton(
                            onClick = {
                                if (controller.loading) controller.stopLoading() else controller.reload()
                            },
                            modifier = Modifier.fillMaxSize()
                        ) {
                            if (controller.loading) {
                                CircularProgressIndicator(
                                    modifier = Modifier.size(13.dp),
                                    strokeWidth = 2.dp
                                )
                            } else {
                                Icon(
                                    LerxuIcons.Refresh,
                                    contentDescription = stringResource(R.string.refresh),
                                    modifier = Modifier.size(16.dp),
                                    tint = colorScheme.onSurfaceVariant
                                )
                            }
                        }
                    }
                }
                }
                // 搜索界面：输入框向下扩展出的「功能按钮区」—— 搜索按钮放进里面。
                // 高度由 extraHeight 驱动，面板展开时随卡片一起收回去。
                if (plain && extraHeight > 0.dp) {
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(extraHeight)
                            .clipToBounds()
                            .graphicsLayer {
                                alpha = (extraHeight / SEARCH_ACTION_HEIGHT).coerceIn(0f, 1f)
                            }
                            // 按钮高 30dp、区高 42dp：右侧与下方各留 8dp（上方留 4dp）
                            .padding(start = 12.dp, end = 8.dp, top = 4.dp, bottom = 8.dp),
                        contentAlignment = Alignment.CenterEnd
                    ) {
                        val canSubmit = fieldState.text.isNotBlank()
                        val submitFill = if (canSubmit) colorScheme.primary
                        else colorScheme.surfaceContainerHighest
                        val submitInk = if (canSubmit) colorScheme.onPrimary
                        else colorScheme.onSurfaceVariant
                        Surface(
                            shape = RoundedCornerShape(SEARCH_BOX_CORNER),
                            color = submitFill
                        ) {
                            Box(
                                modifier = Modifier
                                    .size(SEARCH_SUBMIT_HEIGHT)
                                    .clip(RoundedCornerShape(SEARCH_BOX_CORNER))
                                    .clickable(enabled = canSubmit) { submit() },
                                contentAlignment = Alignment.Center
                            ) {
                                Icon(
                                    LerxuIcons.ArrowForward,
                                    contentDescription = stringResource(R.string.search),
                                    modifier = Modifier.size(16.dp),
                                    tint = submitInk
                                )
                            }
                        }
                    }
                }
            }
        }
        }
        // 最右：**更多功能**（用户点名：原来是标签页入口，换成它）。
        // 标签页并没有消失 —— 它挪进了这个弹窗，外加"新建标签 / 主页 / 下载页 / 设置"；
        // 另外**按住链接输入框往上拖**也能直接进标签页（见输入区那段手势）
        if (sideButtonWidth > 0.dp) {
            Box(
                modifier = Modifier
                    .size(sideButtonWidth)
                    .graphicsLayer { alpha = sideButtonAlpha }
            ) {
                // 点按开「更多功能」弹窗
                Box(
                    modifier = Modifier
                        .fillMaxSize()
                        .clip(CircleShape)
                        .clickable(
                            enabled = sideButtonAlpha > 0.5f,
                            onClick = onMore
                        ),
                    contentAlignment = Alignment.Center
                ) {
                    Icon(
                        LerxuIcons.MoreHoriz,
                        contentDescription = stringResource(R.string.browser_dock_more),
                        modifier = Modifier.size(22.dp),
                        tint = colorScheme.onSurfaceVariant
                    )
                }
            }
        }
        }
        }
        // 聚焦时由**容器**向下长出的常用前缀条：纯文字、统一间距，
        // 点一下追加到当前输入末尾（输入框本身不长高，长高的是外面的坞）。
        // **只在非首页成立**：搜索界面那一套已经改为贴在键盘上沿的独立快捷条，
        // 这里保持网页里那条控制栏原样（用户点名：预览网页时不变）
        if (!plain && extraHeight > 0.dp) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(extraHeight)
                    .clipToBounds()
                    .graphicsLayer {
                        alpha = (extraHeight / DOCK_PREFIX_HEIGHT).coerceIn(0f, 1f)
                    },
                horizontalArrangement = Arrangement.spacedBy(26.dp, Alignment.CenterHorizontally),
                verticalAlignment = Alignment.CenterVertically
            ) {
                ADDRESS_PREFIXES.forEach { prefix ->
                    Text(
                        prefix,
                        fontSize = 11.sp,
                        fontWeight = FontWeight.Medium,
                        color = colorScheme.onSurfaceVariant,
                        maxLines = 1,
                        modifier = Modifier
                            .clip(RoundedCornerShape(AppCorner))
                            // 追加用的是**输入框里此刻的文本**，不是外面那份受控值：
                            // 后者是异步回传过来的，刚敲完字立刻点前缀时可能还滞后一帧，
                            // 用它会把刚敲进去的字符回退掉
                            .clickable { onValueChange(fieldState.text.toString() + prefix) }
                            .padding(horizontal = 2.dp, vertical = 2.dp)
                    )
                }
            }
        }
    }
}

// ─── 顶栏：左上角速度信息，右上角批量操作 / 排序 / 设置 ───

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun LerxuTopBar(
    state: EngineRepository.UiState,
    connected: Boolean,
    onOpenSettings: () -> Unit,
    sortBy: String,
    onSelectSort: (String) -> Unit,
    onResumeAll: () -> Unit,
    onPauseAll: () -> Unit,
    onPlayLocal: () -> Unit
) {
    val colorScheme = MaterialTheme.colorScheme
    // 这条顶栏现在只在任务页出现（设置已是底部弹窗、不再是页；浏览器页有自己的地址栏）。
    // 左侧速度信息 + 右侧「全部开始 / 全部暂停 / 排序 / 设置」；未连接时不显示速度。
    //
    // 「添加任务」2026-12-03 搬到右下角（底部导航栏右侧的独立玻璃按钮）—— 顶栏这四枚
    // 已经吃掉大半宽度，再挤一枚速度文字就放不下了。
    //
    // 两枚批量按钮的可用性按**当前列表里有没有可操作的任务**算，不只看连接状态：
    // 全是已完成时「全部暂停」按下去什么也不会发生，灰掉比"点了没反应"诚实。
    val canPauseAll = connected && state.tasks.any { it.status == "active" || it.status == "waiting" }
    val canResumeAll = connected && state.tasks.any { it.status == "paused" }
    TopAppBar(
        // 左侧不放入口：浏览器入口在底部坞
        navigationIcon = { Spacer(Modifier.width(0.dp)) },
        title = {
            // 速度读数**常驻**（用户 2026-12-10："为什么……左上角的速度显示还是默认不显示？"）：
            // 原来整块挂在 `connected` 上，引擎还没连上的那几秒左上角是空的。
            // 现在没数据就是 0 B/s，读数一直在，连上之后原地跳成真实速度。
            Row(verticalAlignment = Alignment.CenterVertically) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Icon(
                        LerxuIcons.ArrowDown,
                        contentDescription = stringResource(R.string.download_speed),
                        modifier = Modifier.size(15.dp),
                        tint = colorScheme.primary
                    )
                    Spacer(Modifier.width(4.dp))
                    Text(
                        formatSpeed(state.globalStat.downloadSpeed),
                        style = MaterialTheme.typography.labelLarge,
                        fontWeight = FontWeight.SemiBold,
                        color = colorScheme.onSurface
                    )
                }
                Spacer(Modifier.width(16.dp))
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Icon(
                        LerxuIcons.ArrowUp,
                        contentDescription = stringResource(R.string.upload_speed),
                        modifier = Modifier.size(15.dp),
                        tint = colorScheme.onSurfaceVariant
                    )
                    Spacer(Modifier.width(4.dp))
                    Text(
                        formatSpeed(state.globalStat.uploadSpeed),
                        style = MaterialTheme.typography.labelLarge,
                        fontWeight = FontWeight.SemiBold,
                        color = colorScheme.onSurface
                    )
                }
            }
        },
        actions = {
            // 设置入口：齿轮常驻。
            // 设置打开的是底部弹窗（不换页），所以这里不需要在"齿轮 ⇄ 返回箭头"之间做形变。
            IconButton(onClick = onOpenSettings) {
                Icon(LerxuIcons.Settings, contentDescription = stringResource(R.string.settings))
            }
            // ── 更多功能（2026-12-03 18:56）──
            //
            // 用户："将全部开始、全部暂停和排序收进一个弹窗里，右上角新增更多功能按钮，
            // 点击后打开局部弹窗，将全部开始、全部暂停和排序都放进去。"
            //
            // 顶栏因此从"排序 → 设置 → ⏸ → ▶"四枚收成"设置 → ⋯"两枚：那四枚把左侧的
            // 速度读数挤到只剩一半宽度，收进去之后读数重新有了余地。
            // 批量两枚的可用性照旧按"列表里有没有可操作的任务"算，只是判据搬进了弹窗。
            TaskMoreMenu(
                connected = connected,
                canResumeAll = canResumeAll,
                canPauseAll = canPauseAll,
                sortBy = sortBy,
                onSelectSort = onSelectSort,
                onResumeAll = onResumeAll,
                onPauseAll = onPauseAll,
                onPlayLocal = onPlayLocal
            )
        },
        colors = TopAppBarDefaults.topAppBarColors(
            containerColor = MaterialTheme.colorScheme.background
        )
    )
}

// ─── 顶栏右上角：更多功能（批量操作 + 排序）───

/**
 * 「更多功能」弹窗里**那张卡片**的宽度。
 *
 * 固定而不是随内容撑开：里面每一行都是"左侧文字 / 右侧图标"，让宽度自己长的话，
 * 右边那枚方向三角会跟着最长的那一行跑，四行的图标不在同一条竖线上。
 * 196dp 刚好装下「全部开始」+ 三角；再窄「完成时间」这类五字字段就要换行。
 *（2026-12-03 19:21「弹窗的大小缩小一点点」228 → 212；
 *  19:44「左右宽度减少一点」212 → 196。）
 */
private val MORE_MENU_WIDTH = 196.dp

/**
 * 卡片自己的上下内边距。
 *
 * M3 的 DropdownMenu 把内容区的上下内边距写死成 8dp（1.5.0 没有 contentPadding 参数），
 * 所以外面那层只画成透明的、真正的卡片由里面的 Surface 承担，这一档才能自己定。
 *（用户 19:21："选项底部间距、顶部间距应该减少一点" —— 8 → 4。）
 *
 * 2026-12-04 11:2x：卡片改由 DropdownMenu 自己那层 Surface 画（见 [TaskMoreMenu] 的注释），
 * 那 8dp 于是变成**卡片的内边距**。这里归零，总内边距仍是 8dp —— 再多一档卡片就白胖一圈。
 */
private val MORE_MENU_V_PAD = 0.dp

/**
 * 弹窗里每一行的高度 —— 与设置里的行同一档观感，比 M3 默认的 48dp 略紧凑。
 *（19:21 随"缩小一点点"一起收：44 → 40，行内文字仍然居中，上下各留 10dp。）
 */
private val MORE_MENU_ROW_HEIGHT = 40.dp

/**
 * 「更多功能」卡片的描边色 —— 固定值，不跟着 `colorScheme` 走。
 *
 * 卡片要"浮"起来，靠的是**这一圈线**：浅色下面板是纯白，而任务页底板也是纯白
 * （`surfaceContainerLow`），只靠投影在深色屏上几乎看不出边界（用户 19:44：
 * "弹窗在浅色模式下有点融入背景了"，随后 20:07："直接给弹窗添加一个固定的边框吧"）。
 * 深色下面板 #363B44 压在本就发黑的页面上，也需要一条比面板亮半档的线才读得出边。
 *
 * 两档都是写死的实色而不是主题槽位：`outline` 在深色主题下是 #4A4F58（跟面板同亮度，
 * 等于没画），`outlineVariant` 更浅；这里各取一个"刚好比底色深/亮一档"的值。
 */
private val MORE_MENU_BORDER_LIGHT = androidx.compose.ui.graphics.Color(0xFFD3DDE6)
private val MORE_MENU_BORDER_DARK = androidx.compose.ui.graphics.Color(0xFF4E5666)

/**
 * 顶栏右上角的「更多功能」局部弹窗（2026-12-03 18:56）。
 *
 * 用户："将全部开始、全部暂停和排序收进一个弹窗里，右上角新增更多功能按钮，点击后打开
 * 局部弹窗，将全部开始、全部暂停和排序都放进去。并且这个新的弹窗要符合现在应用的风格。"
 *
 * 风格对齐现有弹窗（不是另起一套）：
 * - 壳子与原来的排序菜单同源 —— `DropdownMenu` + [AppCorner] 圆角 + `surfaceContainerHigh`
 *   底色 + 8dp 投影，锚在按钮右下方，点外面即关。
 * - 分组标题用设置页那套：`labelMedium` + `onSurfaceVariant`，左缩进对齐行内文字。
 * - 分隔线是 0.5dp 的 `outlineVariant`，与任务列表条目之间那条同宽。
 * - 选中项 = 主色 + SemiBold + 右侧方向三角（与桌面端同源：点同项切方向，点新字段升序）。
 *
 * 上面一组是"动手"（▶ 全部开始 / ⏸ 全部暂停），下面一组是"调理"（排序字段），中间用
 * 一条线隔开：两件事性质不同，混在一起会让人误以为排序也是一次性动作。
 */
@Composable
private fun TaskMoreMenu(
    connected: Boolean,
    canResumeAll: Boolean,
    canPauseAll: Boolean,
    sortBy: String,
    onSelectSort: (String) -> Unit,
    onResumeAll: () -> Unit,
    onPauseAll: () -> Unit,
    onPlayLocal: () -> Unit
) {
    val colorScheme = MaterialTheme.colorScheme
    // 深色下 `outlineVariant` 压在 `surfaceContainerHigh` 上几乎同色（用户 19:21：
    // "这个分割条在深色模式下不明显"）。判据沿用设置页那套看背景亮度，不用
    // isSystemInDarkTheme —— 主题可以在设置里手动切。
    val darkSurface = colorScheme.background.luminance() <= 0.5f
    var expanded by remember { mutableStateOf(false) }
    Box {
        IconButton(onClick = { expanded = true }) {
            Icon(
                LerxuIcons.MoreVert,
                contentDescription = stringResource(R.string.browser_dock_more)
            )
        }
        DropdownMenu(
            expanded = expanded,
            onDismissRequest = { expanded = false },
            // 卡片**就是弹窗自己那层 Surface**（2026-12-04 11:2x 用户："它的边框是有直角的，
            // 修复"）。上一版是"透明外壳 + 里面再套一张卡片"：外壳用 `Color.Transparent` +
            // `shadowElevation = 0` 把 M3 那层让掉，真正的卡片由里面那层 Surface 画。
            // 问题就出在这层壳上 —— M3 1.5 的 `DropdownMenu` 给内容写死了上下各 8dp 内边距
            //（`DropdownMenuVerticalPadding`），这 8dp 落在**壳和卡片之间**：卡片被缩在壳里，
            // 它自己的圆角与投影都被壳的矩形边界吃掉，看上去就是一张四角笔直的白卡。
            // 现在把 shape / 底色 / 描边 / 投影全部交给 DropdownMenu 自己那层 Surface，
            // 它按 shape 画背景和描边，圆角不会再对不上。
            //
            // 代价：那 8dp 从"壳的内边距"变成"卡片的内边距"（内容离卡片边 8dp，原来 4dp），
            // 所以 [MORE_MENU_V_PAD] 归零，卡片不会白胖一圈。
            //
            // offset 随之改口径：卡片顶端就是弹窗顶端，2dp 让它离按钮下沿还是原来那个缝。
            offset = DpOffset(0.dp, 2.dp),
            shape = RoundedCornerShape(AppCorner),
            // 浅色下**不能用 surfaceContainerHigh**（#F2F5F9）：它压在同样浅的
            // 页面底（#F0F4F8）或白色底板上只差一两个色阶，整张卡片会"融"进背景
            //（用户 19:44："弹窗在浅色模式下有点融入背景了"）。改成纯白 + 一圈
            // 描边 —— 白底比任何一档浅灰都跳，描边再把边界钉死，投影加厚一档兜底。
            // 深色下仍是 surfaceContainerHigh（#363B44）：那里它是"比页面亮一档的
            // 面板"，本来就清楚，换白反而刺眼。
            containerColor = if (darkSurface) colorScheme.surfaceContainerHigh else colorScheme.surface,
            // 描边两档都画（用户 20:07："直接给弹窗添加一个固定的边框吧"）：
            // 白卡片压在白色底板上只有这一圈线能定边界，深色下同样需要一条比面板
            // 亮半档的线。颜色写死在 [MORE_MENU_BORDER_LIGHT] / [MORE_MENU_BORDER_DARK]。
            border = BorderStroke(
                1.dp,
                if (darkSurface) MORE_MENU_BORDER_DARK else MORE_MENU_BORDER_LIGHT
            ),
            tonalElevation = 0.dp,
            shadowElevation = if (darkSurface) 8.dp else 12.dp,
            modifier = Modifier.width(MORE_MENU_WIDTH)
        ) {
                Column(modifier = Modifier.padding(vertical = MORE_MENU_V_PAD)) {
                    // ── 本地播放（2026-12-03 20:46 从添加任务弹窗搬进来）──
                    // 与下载任务无关、也不需要引擎连接：选完文件直接进原生播放器。
                    // 放在最上面一行，因为它是这扇弹窗里唯一"立刻能做完"的动作。
                    MoreMenuItem(
                        icon = LerxuIcons.PlayCircle,
                        label = stringResource(R.string.local_playback),
                        enabled = true
                    ) {
                        expanded = false
                        onPlayLocal()
                    }
                    HorizontalDivider(
                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 5.dp),
                        thickness = 0.8.dp,
                        // 统一横杠色（见 LerxuExtraColors.dialogDivider 的注释）
                        color = lerxuExtraColors.dialogDivider
                    )

                    // ── 批量操作 ──
                    // 竖排里也照横向那个顺序：⏸ 在上、▶ 在下 —— 用户在顶栏那版点过两次
                    // 同一件事（"开始要排在暂停右边"），换到列表里就是把"开始"放在最后一行收尾。
                    MoreMenuItem(
                        icon = LerxuIcons.Pause,
                        label = stringResource(R.string.pause_all),
                        enabled = canPauseAll
                    ) {
                        onPauseAll()
                        expanded = false
                    }
                    MoreMenuItem(
                        icon = LerxuIcons.Play,
                        label = stringResource(R.string.resume_all),
                        enabled = canResumeAll
                    ) {
                        onResumeAll()
                        expanded = false
                    }

                    HorizontalDivider(
                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 5.dp),
                        // 两档都**不用 outlineVariant**（浅 #E2E8F0 / 深 #33363D）：浅色下它
                        // 压在白卡片上几乎看不见（用户 19:44："那条横杠在浅色模式下又不易见"），
                        // 深色下它比面板还深、划出一条黑缝。统一改成"内容色压低透明度的
                        // 一档线"，两边都恰好比底色深半档：粗细也统一到 0.8dp，
                        // 0.5dp 在 xxxhdpi 上会被抗锯齿摊成一条虚影。
                        thickness = 0.8.dp,
                        // 统一横杠色（见 LerxuExtraColors.dialogDivider 的注释）
                        color = lerxuExtraColors.dialogDivider
                    )

                    // ── 排序 ──
                    Text(
                        stringResource(R.string.sort),
                        style = MaterialTheme.typography.labelMedium,
                        color = colorScheme.onSurfaceVariant,
                        // 18dp = 行的 4dp 外缩进 + 14dp 内缩进：标题和字段名左对齐
                        modifier = Modifier.padding(start = 18.dp, top = 0.dp, bottom = 3.dp)
                    )
                    sortOptions().forEach { option ->
                        val fieldSelected = sortBy.startsWith("${option.key}_")
                        val ascending = sortBy == "${option.key}_asc"
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(horizontal = 4.dp)
                                .clip(RoundedCornerShape(12.dp))
                                .clickable(enabled = connected) {
                                    // 与桌面端一致：点同一项 → 切换方向；点新字段 → 默认升序
                                    onSelectSort(
                                        if (fieldSelected) {
                                            "${option.key}_${if (ascending) "desc" else "asc"}"
                                        } else {
                                            "${option.key}_asc"
                                        }
                                    )
                                    expanded = false
                                }
                                .height(MORE_MENU_ROW_HEIGHT)
                                .padding(horizontal = 14.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text(
                                stringResource(option.label),
                                style = MaterialTheme.typography.bodyMedium,
                                fontWeight = if (fieldSelected) FontWeight.SemiBold else FontWeight.Normal,
                                color = when {
                                    !connected -> colorScheme.onSurface.copy(alpha = 0.38f)
                                    fieldSelected -> colorScheme.primary
                                    else -> colorScheme.onSurface
                                },
                                modifier = Modifier.weight(1f)
                            )
                            // 仅选中项右侧显示方向三角（未选中的连位置都不占，靠 weight 让
                            // 文字自己撑）。未连接时它和文字一起压灰 —— 单留一枚满不透明的
                            // 蓝色箭头，会读成"这一项还能点"。
                            if (fieldSelected) {
                                Icon(
                                    if (ascending) LerxuIcons.ArrowUp else LerxuIcons.ArrowDown,
                                    contentDescription = null,
                                    tint = if (connected) {
                                        colorScheme.primary
                                    } else {
                                        colorScheme.onSurface.copy(alpha = 0.38f)
                                    },
                                    modifier = Modifier.size(15.dp)
                                )
                            }
                        }
                    }
                }

        }
    }
}

/**
 * 「更多功能」里的一枚动作行：左侧图标 + 文字，整行可点。
 *
 * 禁用时**图标和文字一起**降到 38%（Material 的 disabled 档）：只把文字变灰、图标仍然
 * 满不透明的话，这一行读起来像"图标坏了"而不是"现在不能按"。
 */
@Composable
private fun MoreMenuItem(
    icon: ImageVector,
    label: String,
    enabled: Boolean,
    onClick: () -> Unit
) {
    val colorScheme = MaterialTheme.colorScheme
    val contentColor = if (enabled) colorScheme.onSurface else colorScheme.onSurface.copy(alpha = 0.38f)
    Row(
        modifier = Modifier
            .fillMaxWidth()
            // 4dp 外缩进：涟漪和按下底色不贴弹窗边缘，留出一点"浮在里面"的余量
            .padding(horizontal = 4.dp)
            .clip(RoundedCornerShape(12.dp))
            .clickable(enabled = enabled, onClick = onClick)
            .height(MORE_MENU_ROW_HEIGHT)
            .padding(horizontal = 14.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Icon(
            icon,
            contentDescription = null,
            modifier = Modifier.size(17.dp),
            tint = contentColor
        )
        Spacer(Modifier.width(10.dp))
        Text(
            label,
            style = MaterialTheme.typography.bodyMedium,
            color = contentColor,
            maxLines = 1
        )
    }
}

// ─── 编辑模式：底部悬浮控制栏 ───

@Composable
private fun SelectionBarOverlay(
    visible: Boolean,
    count: Int,
    allSelected: Boolean,
    canStart: Boolean,
    canPause: Boolean,
    confirming: Boolean,
    deleteFilesApplicable: Boolean,
    backdrop: HazeState,
    onClose: () -> Unit,
    onToggleSelectAll: () -> Unit,
    onStart: () -> Unit,
    onPause: () -> Unit,
    onRequestConfirm: () -> Unit,
    onCancelConfirm: () -> Unit,
    onConfirmDelete: (deleteFiles: Boolean) -> Unit
) {
    AnimatedVisibility(
        visible = visible,
        enter = slideInVertically(
            initialOffsetY = { it },
            animationSpec = tween(260, easing = FastOutSlowInEasing)
        ) + fadeIn(),
        exit = slideOutVertically(
            targetOffsetY = { it },
            animationSpec = tween(220, easing = FastOutSlowInEasing)
        ) + fadeOut()
    ) {
        SelectionBar(
            count = count,
            allSelected = allSelected,
            canStart = canStart,
            canPause = canPause,
            confirming = confirming,
            deleteFilesApplicable = deleteFilesApplicable,
            backdrop = backdrop,
            onClose = onClose,
            onToggleSelectAll = onToggleSelectAll,
            onStart = onStart,
            onPause = onPause,
            onRequestConfirm = onRequestConfirm,
            onCancelConfirm = onCancelConfirm,
            onConfirmDelete = onConfirmDelete
        )
    }
}

@Composable
private fun SelectionBar(
    count: Int,
    allSelected: Boolean,
    canStart: Boolean,
    canPause: Boolean,
    confirming: Boolean,
    deleteFilesApplicable: Boolean,
    backdrop: HazeState,
    onClose: () -> Unit,
    onToggleSelectAll: () -> Unit,
    onStart: () -> Unit,
    onPause: () -> Unit,
    onRequestConfirm: () -> Unit,
    onCancelConfirm: () -> Unit,
    onConfirmDelete: (deleteFiles: Boolean) -> Unit
) {
    val colorScheme = MaterialTheme.colorScheme
    // 底部要让开**手势条 / 导航条**（用户点名："下载器页面的底部移除控制栏，它底部间距应该
    // 增加"）：这一栏原来是"离屏幕底 12dp"，而手势条正好压在它下沿上（应用是 edge-to-edge，
    // 导航条区域没有系统垫底）。任务列表那条路是自己加 insets 的（见 TaskList 的
    // bottomPadding），所以这里也得自己加 —— 不然就是"贴屏幕底"，手势条跟按钮叠在一起
    val navBottom = WindowInsets.navigationBars.asPaddingValues().calculateBottomPadding()

    // ── 纯圆角 + 液态玻璃（2026-12-04 11:21 用户："底部删除控制栏改为纯圆角，并且液态玻璃"）──
    //
    // 2026-12-04 12:39（用户："**液态玻璃的效果为什么跟底部导航栏的不一样？应该保持一致。
    // 同时让它的上下高度和位置也保持一致。**"）—— 上一版这里是**另抄的一份**玻璃，四样
    // 都跟导航栏差一点，叠在一起就不是同一块玻璃了：投影 10dp（导航 8dp）、形状
    // `RoundedCornerShape(27.dp)` 死值（导航是 50% 胶囊）、高度 54dp（导航可视 62dp）、
    // 离屏底 12dp + 手势条（导航是手势条上方 2dp）。现在四样全部对齐：
    //  - 玻璃（`clip` / 磨砂 / 蒙层 / 反光）→ 统一走 [liquidGlass]，不再自己写 `hazeEffect`；
    //  - 投影 → [glassShadow]（同一档 8dp）；
    //  - 高度 → [NAV_GLASS_HEIGHT]（62dp），与导航胶囊的可视高度逐像素相同；
    //  - 位置 → 与导航栏同一套让位算式，玻璃下沿离屏底 = `(navBottom - 4dp) + NAV_BOTTOM_GAP`。
    //
    // 形状仍是**两端全圆的胶囊**，但半径**钉死半高（[NAV_GLASS_HEIGHT] / 2），不用 50%**：
    // 50% 是"按高度算"的 —— 普通态 62dp 正好是胶囊，点「删除」展开成确认态后高度翻三倍，
    // 同一个 50% 会变成一个大弧，**把标题的第一个字啃掉**（实测："Delete task?" 只剩
    // "elete task?"）。半高在普通态就是完整胶囊，确认态是一块圆得很足的卡片。
    //
    // ⚠️ 投影必须挂在 `clip` **之外**（[glassShadow] 里已带 `clip = false`）：裁了再画
    // 阴影，阴影会被自己的形状切掉。
    val bottomGap = (navBottom - 4.dp).coerceAtLeast(0.dp) + NAV_BOTTOM_GAP
    val glassShape = RoundedCornerShape(NAV_GLASS_HEIGHT / 2)
    Box(
        modifier = Modifier
            .padding(start = 16.dp, end = 16.dp, top = 12.dp, bottom = bottomGap)
            .fillMaxWidth()
            .glassShadow(glassShape)
            .liquidGlass(backdrop, glassShape)
    ) {
        // 原来是 Surface 提供的 `contentColor`；换成玻璃之后没有 Surface 了，
        // 这里显式接上，免得内容里那些没写 color 的 Text 落回默认的黑。
        CompositionLocalProvider(
            androidx.compose.material3.LocalContentColor provides colorScheme.onSurface
        ) {
            // 双态内容交叉切换：普通态 ⇄ 删除确认态（面板高度平滑扩展/收缩）
            AnimatedContent(
                targetState = confirming,
                transitionSpec = {
                    (fadeIn(animationSpec = tween(220, easing = FastOutSlowInEasing)) togetherWith
                        fadeOut(animationSpec = tween(160)))
                        .using(SizeTransform(clip = false))
                },
                label = "selectionBarState"
            ) { confirm ->
                if (confirm) {
                    ConfirmDeleteContent(count, deleteFilesApplicable, onConfirmDelete, onCancelConfirm)
                } else {
                    SelectionBarNormalContent(
                        count = count,
                        allSelected = allSelected,
                        canStart = canStart,
                        canPause = canPause,
                        onClose = onClose,
                        onToggleSelectAll = onToggleSelectAll,
                        onStart = onStart,
                        onPause = onPause,
                        onDelete = onRequestConfirm
                    )
                }
            }
        }
    }
}

// ─── 控制栏普通态：全选 / 已选数量 / 开始 / 暂停 / 删除 / 退出 ───
//
// 2026-12-04 14:50（用户："删除控制栏，多维化一下，新添加开始、暂停按钮…… 并且删除文字按钮，
// 改为只显示图标。新添加的暂停开始按钮也是显示图标。"）—— 这条栏原来是**只干删除**的
// （一颗「Delete」文字按钮），现在扩成四档动作：删除、暂停、开始、退出，**全部只画图标**。
// 唯一保留的文字是中间那个「已选 N 项」——它不是按钮，是"现在点了会作用在谁身上"的唯一
// 交代，删掉之后用户只能数卡片上的勾。
//
// 图标口径与左滑操作条（`SwipeActionCard`）一致：开始 = PlayArrow、暂停 = Pause、
// 删除 = Delete。同一件事在两个入口长同一个样子，不需要认第二种写法。
@Composable
private fun SelectionBarNormalContent(
    count: Int,
    allSelected: Boolean,
    canStart: Boolean,
    canPause: Boolean,
    onClose: () -> Unit,
    onToggleSelectAll: () -> Unit,
    onStart: () -> Unit,
    onPause: () -> Unit,
    onDelete: () -> Unit
) {
    val colorScheme = MaterialTheme.colorScheme
    Row(
        modifier = Modifier
            // 高度**钉死成导航胶囊的可视高度**（用户 2026-12-04："同时让它的上下高度和位置
            // 也保持一致"）：两条玻璃在编辑态进出的瞬间才不会读成"换了一块更薄的"。
            .fillMaxWidth()
            .height(NAV_GLASS_HEIGHT)
            // 左右内边距收紧到 6dp：五个 44dp 的触摸目标 + 中间那段文字，是这条栏在
            // 360dp 屏上的极限宽度（44×5=220，栏内可用 ~316，文字还剩 ~96）。
            .padding(start = 6.dp, end = 6.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        // 勾选图标 = 全选/取消全选切换按钮。
        //
        // 2026-12-04 用户："底部移除控制栏勾选框的样式……改为跟历史记录里的勾选框样式
        // 一致" —— 原来这里是 `CheckCircle / Circle` 图标对 + 选中时整枚变主色，现在换成
        // 与列表里每一行**同一枚** [SelectDot]：未选细环、选中环里长出实心点。
        val toggleAllLabel = stringResource(
            if (allSelected) R.string.select_none else R.string.select_all
        )
        Box(
            modifier = Modifier
                .size(44.dp)
                .clip(CircleShape)
                .clickable(onClick = onToggleSelectAll)
                .semantics { contentDescription = toggleAllLabel },
            contentAlignment = Alignment.Center
        ) {
            SelectDot(selected = allSelected)
        }
        Text(
            stringResource(R.string.selected_count, count),
            style = MaterialTheme.typography.titleSmall,
            fontWeight = FontWeight.SemiBold,
            maxLines = 1,
            // 五个 44dp 触摸目标之后，这段文字只剩 ~96dp：英文 "Selected 12" 正好卡在
            // 边上，三位数的激活数就会顶出去。省略号收尾，别让它压到播放键上。
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier
                .weight(1f)
                .padding(start = 2.dp)
        )
        // 动作区顺序（2026-12-04 14:56 用户："把开始放到右侧，暂停放到开始左侧，删除放到
        // 暂停左侧。关闭按钮保持在最右侧。"）：删除 → 暂停 → 开始，关闭钉在最右。
        // 越靠右越"轻"（开始是恢复播放，撞错代价最小），删除在最左、离关闭最远 —— 手指
        // 从右边收回时不会顺着摸到红色那颗。
        SelectionBarIcon(
            icon = LerxuIcons.Delete,
            contentDescription = stringResource(R.string.delete),
            tint = colorScheme.error,
            enabled = count > 0,
            onClick = onDelete
        )
        SelectionBarIcon(
            icon = LerxuIcons.Pause,
            contentDescription = stringResource(R.string.pause),
            tint = colorScheme.onSurface,
            enabled = canPause,
            onClick = onPause
        )
        SelectionBarIcon(
            icon = LerxuIcons.Play,
            contentDescription = stringResource(R.string.resume),
            tint = colorScheme.onSurface,
            // 选中项里没有 `paused` 的时候按下去什么都不会发生：置灰，别让用户点了以为坏了
            enabled = canStart,
            onClick = onStart
        )
        SelectionBarIcon(
            icon = LerxuIcons.Close,
            contentDescription = stringResource(R.string.exit_edit_mode),
            tint = colorScheme.onSurfaceVariant,
            enabled = true,
            onClick = onClose
        )
    }
}

/**
 * 控制栏里的一枚图标按钮：44dp 触摸目标（Material 的最小可点区），图标 20dp。
 *
 * 不用 `IconButton`：它自带 48dp 的最小尺寸和一圈内边距，五个排起来在 360dp 屏上会把
 * 中间那段文字挤没。禁用态只降图标透明度 —— 不变灰底，否则整条玻璃上会浮出四块小方块。
 */
@Composable
private fun SelectionBarIcon(
    icon: ImageVector,
    contentDescription: String,
    tint: Color,
    enabled: Boolean,
    onClick: () -> Unit
) {
    Box(
        modifier = Modifier
            .size(44.dp)
            .clip(CircleShape)
            .clickable(enabled = enabled, onClick = onClick),
        contentAlignment = Alignment.Center
    ) {
        Icon(
            imageVector = icon,
            contentDescription = contentDescription,
            tint = if (enabled) tint else tint.copy(alpha = 0.32f),
            modifier = Modifier.size(20.dp)
        )
    }
}

// ─── 控制栏删除确认态：栏内展开确认内容，不另弹窗 ───

@Composable
private fun ConfirmDeleteContent(
    count: Int,
    deleteFilesApplicable: Boolean,
    onConfirmDelete: (deleteFiles: Boolean) -> Unit,
    onCancel: () -> Unit
) {
    val colorScheme = MaterialTheme.colorScheme
    var deleteFiles by remember { mutableStateOf(false) }

    Column(Modifier.padding(start = 18.dp, end = 18.dp, top = 14.dp, bottom = 14.dp)) {
        Text(
            text = if (count > 1) stringResource(R.string.delete_multiple_tasks, count)
            else stringResource(R.string.delete_one_task),
            style = MaterialTheme.typography.titleMedium,
            fontWeight = FontWeight.SemiBold
        )
        Spacer(Modifier.height(6.dp))
        Text(
            text = if (deleteFilesApplicable && deleteFiles) stringResource(R.string.delete_with_files_msg)
            else stringResource(R.string.delete_record_only_msg),
            style = MaterialTheme.typography.bodySmall,
            color = colorScheme.onSurfaceVariant
        )
        if (deleteFilesApplicable) {
            Spacer(Modifier.height(4.dp))
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clickable { deleteFiles = !deleteFiles },
                verticalAlignment = Alignment.CenterVertically
            ) {
                Checkbox(
                    checked = deleteFiles,
                    onCheckedChange = { deleteFiles = it },
                    colors = CheckboxDefaults.colors(checkedColor = colorScheme.primary)
                )
                Spacer(Modifier.width(4.dp))
                Text(
                    stringResource(R.string.delete_local_files),
                    style = MaterialTheme.typography.bodyMedium,
                    fontWeight = FontWeight.Medium
                )
            }
        }
        Spacer(Modifier.height(10.dp))
        Row(Modifier.fillMaxWidth()) {
            Button(
                onClick = onCancel,
                modifier = Modifier
                    .weight(1f)
                    .height(46.dp),
                shape = RoundedCornerShape(AppCorner),
                colors = ButtonDefaults.buttonColors(
                    containerColor = colorScheme.surfaceContainerHighest,
                    contentColor = colorScheme.onSurface
                ),
                elevation = ButtonDefaults.buttonElevation(defaultElevation = 0.dp)
            ) {
                Text(stringResource(R.string.cancel), fontWeight = FontWeight.Medium)
            }
            Spacer(Modifier.width(10.dp))
            Button(
                onClick = { onConfirmDelete(deleteFilesApplicable && deleteFiles) },
                modifier = Modifier
                    .weight(1f)
                    .height(46.dp),
                shape = RoundedCornerShape(AppCorner),
                colors = ButtonDefaults.buttonColors(
                    containerColor = colorScheme.error,
                    contentColor = colorScheme.onError
                ),
                elevation = ButtonDefaults.buttonElevation(defaultElevation = 0.dp)
            ) {
                Text(stringResource(R.string.delete), fontWeight = FontWeight.SemiBold)
            }
        }
    }
}

// ─── 设置页右滑返回：跟手位移，松手过阈值滑出、否则弹回 ───

@Composable
private fun SwipeBackBox(onBack: () -> Unit, content: @Composable () -> Unit) {
    val scope = rememberCoroutineScope()
    val offsetX = remember { Animatable(0f) }
    Box(
        modifier = Modifier
            .fillMaxSize()
            .graphicsLayer { translationX = offsetX.value }
            .pointerInput(Unit) {
                detectHorizontalDragGestures(
                    onDragEnd = {
                        val w = size.width.toFloat()
                        scope.launch {
                            if (offsetX.value > w * 0.3f) {
                                // 越过阈值：滑出屏幕后返回（滑出态保留到退出动画结束，页面不回跳）
                                offsetX.animateTo(w, tween(240, easing = FastOutSlowInEasing))
                                onBack()
                            } else {
                                offsetX.animateTo(0f, tween(260, easing = FastOutSlowInEasing))
                            }
                        }
                    },
                    onDragCancel = {
                        scope.launch {
                            offsetX.animateTo(0f, tween(260, easing = FastOutSlowInEasing))
                        }
                    }
                ) { change, dragAmount ->
                    change.consume()
                    scope.launch {
                        offsetX.snapTo((offsetX.value + dragAmount).coerceAtLeast(0f))
                    }
                }
            }
    ) {
        content()
    }
}

// ─── 状态筛选 ───

private data class Scope(val key: String, val label: String)

/**
 * 分类行（横向可滚的 chip）＋ 那一块滑动的选中指示器。
 *
 * 2026-12-03：**搜索框从这里搬走了**（用户："将搜索框改为始终展开，然后移进任务列表里的
 * 背景，始终置于最上方"）。原来这一行是"chip + 一枚会向右展开成整行的搜索按钮"
 * （progress 0→1、展开时 chip 淡出、返回键先收起搜索），那套状态与动画现在整段删掉，
 * 这里回到纯粹的 chip 行。
 */
@Composable
private fun ScopeFilterRow(
    currentScope: String,
    counts: Map<String, Int>,
    onSelect: (String) -> Unit
) {
    Box(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 16.dp)
            .height(32.dp)
    ) {
        val scopes = listOf(
            Scope("all", stringResource(R.string.scope_all)),
            Scope("active", stringResource(R.string.scope_active)),
            Scope("seeding", stringResource(R.string.scope_seeding)),
            Scope("waiting", stringResource(R.string.scope_waiting)),
            Scope("paused", stringResource(R.string.scope_paused)),
            Scope("stopped", stringResource(R.string.scope_stopped))
        )

        // 分类列表：与搜索同处一个组件，随展开淡出、位置让行。
        //
        // 选中态是**一整块滑动的背景**（用户：切换分类后背景要有丝滑无缝的动画）：
        // chip 自己不带底色，底色由 Row 的 drawBehind 按"选中格此刻的矩形"画出来 ——
        // 换分类 = **同一块背景平移 + 变宽**，不是两个 chip 各自淡入淡出。
        // 矩形记在 Row 的**内容坐标**里：横向滚动时内容坐标不变，所以它天然跟着走，
        // 不需要补偿滚动量（用 root 坐标的话滚动时背景会"追"着跑）。
        val scopeBounds = remember { mutableStateMapOf<String, Rect>() }
        val pillRect = scopeBounds[currentScope]
        // 选中底色的取法（2026-12-04 10:57 用户："浅色模式下，顶部分类切换的高亮状态
        // 不够明显"）：浅色的 `primaryContainer` 是 #E8F2FC，压在页面底 #F0F4F8 上
        // 只差 **8 个色阶** —— 那点蓝几乎看不见，选中与未选中读起来是一样的。
        // 浅色改用品牌色 14% 叠在底色上（等效 #D2E4F5），与底色拉开约 30 个色阶，
        // 一眼就能看出"选中在哪一格"，又没重到像一枚实心按钮。
        // 深色不动：`primaryContainer`(#2A3849) 压在 #1E2228 上本来就够。
        val darkSurface = MaterialTheme.colorScheme.background.luminance() <= 0.5f
        val pillColor = if (darkSurface) MaterialTheme.colorScheme.primaryContainer
        else MaterialTheme.colorScheme.primary.copy(alpha = 0.14f)
        val pillLeft by animateFloatAsState(
            targetValue = pillRect?.left ?: 0f,
            animationSpec = tween(300, easing = FastOutSlowInEasing),
            label = "scopePillLeft"
        )
        val pillWidth by animateFloatAsState(
            targetValue = pillRect?.width ?: 0f,
            animationSpec = tween(300, easing = FastOutSlowInEasing),
            label = "scopePillWidth"
        )
        val pillHeight by animateFloatAsState(
            targetValue = pillRect?.height ?: 0f,
            animationSpec = tween(300, easing = FastOutSlowInEasing),
            label = "scopePillHeight"
        )
        // 首帧还没量到矩形：先不画（量到后 200ms 淡入），不然会从左上角"窜"过去
        val pillAlpha by animateFloatAsState(
            targetValue = if (pillRect == null) 0f else 1f,
            animationSpec = tween(200, easing = FastOutSlowInEasing),
            label = "scopePillAlpha"
        )

        // ── 分类行两端的渐隐遮罩 ──
        //
        // 这一行是横向可滚的，内容被裁在视口边上 —— 最右边那个 chip 常被"切一半"，
        // 硬邦邦一道直边（用户 2026-11-29 点名："右侧的分类切换改为左侧右侧都有那种
        // 渐变效果，让它不会那么生硬"）。
        //
        // 两端各盖一层渐隐：**滚到头的那一侧自动收掉**（滚到最左时左边不该还留一条
        // 淡边，那反而变成新的硬边）。宽度做补间，滚到底时是"渐渐消失"而不是啪一下。
        val chipsScroll = rememberScrollState()
        val fadeEdge = 26.dp
        val fadeStart by animateDpAsState(
            targetValue = if (chipsScroll.canScrollBackward) fadeEdge else 0.dp,
            animationSpec = tween(220, easing = FastOutSlowInEasing),
            label = "scopeFadeStart"
        )
        val fadeEnd by animateDpAsState(
            targetValue = if (chipsScroll.canScrollForward) fadeEdge else 0.dp,
            animationSpec = tween(220, easing = FastOutSlowInEasing),
            label = "scopeFadeEnd"
        )

        Row(
            modifier = Modifier
                .fillMaxSize()
                // 遮罩必须画在**视口坐标**里：这两个修饰符要放在 horizontalScroll
                // **之前**，否则遮罩跟着内容一起滚，等于没遮。
                // DstIn 是拿"源"的 alpha 去乘"目标"，得有独立图层 —— 不加 Offscreen
                // 会连底下的页面背景一起擦掉，变成两条白带。
                .graphicsLayer { compositingStrategy = CompositingStrategy.Offscreen }
                .drawWithContent {
                    drawContent()
                    if (size.width <= 0f) return@drawWithContent
                    val l = (fadeStart.toPx() / size.width).coerceIn(0f, 0.5f)
                    val r = (fadeEnd.toPx() / size.width).coerceIn(0f, 0.5f)
                    if (l <= 0.001f && r <= 0.001f) return@drawWithContent
                    val solid = Color.Black
                    val clear = Color.Black.copy(alpha = 0f)
                    val stops = ArrayList<Pair<Float, Color>>(4)
                    stops.add(0f to if (l > 0.001f) clear else solid)
                    if (l > 0.001f) stops.add(l to solid)
                    if (r > 0.001f) stops.add((1f - r) to solid)
                    stops.add(1f to if (r > 0.001f) clear else solid)
                    drawRect(
                        brush = Brush.horizontalGradient(*stops.toTypedArray()),
                        blendMode = BlendMode.DstIn
                    )
                }
                // 放在 horizontalScroll **之后**：这样它画在内容坐标系里，跟着一起滚
                .horizontalScroll(chipsScroll)
                .drawBehind {
                    if (pillWidth <= 0.5f) return@drawBehind
                    drawRoundRect(
                        color = pillColor,
                        topLeft = Offset(pillLeft, (size.height - pillHeight) / 2f),
                        size = Size(pillWidth, pillHeight),
                        cornerRadius = CornerRadius(pillHeight / 2f),
                        alpha = pillAlpha
                    )
                },
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            scopes.forEach { scope ->
                ScopeChip(
                    label = scope.label,
                    count = counts[scope.key] ?: 0,
                    selected = currentScope == scope.key,
                    onClick = { onSelect(scope.key) },
                    onBounds = { rect -> scopeBounds[scope.key] = rect }
                )
            }
        }
    }
}

/**
 * 分类 chip：**自己不带底色** —— 底色是整行共享的那一块滑动指示器（见 [ScopeFilterRow]）。
 * 它只负责文字与数字，并把自己当前的矩形报到内容坐标里。
 *
 * 文字/数字的颜色跟着指示器一起过渡（[animateColorAsState]）：背景还在滑过去的路上时，
 * 颜色已经在对的路上，收尾不会"啪"地跳一下。
 */
@Composable
private fun ScopeChip(
    label: String,
    count: Int,
    selected: Boolean,
    onClick: () -> Unit,
    onBounds: (Rect) -> Unit
) {
    val colorScheme = MaterialTheme.colorScheme
    val labelColor by animateColorAsState(
        targetValue = if (selected) colorScheme.onPrimaryContainer else colorScheme.onSurfaceVariant,
        animationSpec = tween(220, easing = FastOutSlowInEasing),
        label = "scopeLabelColor"
    )
    val countColor by animateColorAsState(
        targetValue = if (selected) {
            colorScheme.onPrimaryContainer.copy(alpha = 0.65f)
        } else {
            colorScheme.onSurfaceVariant
        },
        animationSpec = tween(220, easing = FastOutSlowInEasing),
        label = "scopeCountColor"
    )
    Row(
        modifier = Modifier
            .height(28.dp)
            .clip(CircleShape)
            .clickable(onClick = onClick)
            .onGloballyPositioned { coords ->
                // boundsInParent = Row 的**内容坐标**（不含横向滚动位移），
                // 所以指示器天然跟着内容滚，不用补偿
                onBounds(coords.boundsInParent())
            }
            .padding(horizontal = 12.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Text(label, style = MaterialTheme.typography.labelMedium, color = labelColor)
        Spacer(Modifier.width(4.dp))
        Text("$count", style = MaterialTheme.typography.labelMedium, color = countColor)
    }
}

// ─── 搜索框：始终展开，钉在任务底板最上方 ───

/**
 * 任务搜索框。
 *
 * 用户 2026-12-03："将搜索框改为**始终展开**，然后移进任务列表里的背景，**始终置于最上方**"。
 *
 * 它以前是分类行右端那枚会向右展开的圆角按钮（progress 0→1、展开时 chip 淡出、键盘返回先
 * 收起）。现在没有"收起态"了，那套 `progress` / `FocusRequester` / 展开动画整段删掉 ——
 * 留着只会多一条没人走的分支，还可能把焦点抢来抢去。
 *
 * 底色：浅色用 [androidx.compose.material3.ColorScheme.surfaceContainerHighest]（它
 * 的父级任务底板现在是页面底 `background`，浅色 #F0F4F8 上放 #E8EEF5 —— 不换一档就
 * "看不出是输入框"）。深色下 `surfaceContainerHighest`(#3D424D) 压在本就发灰的底板(#262A31)上
 * 反而**偏亮**、像贴了一块高亮条（用户 2026-12-03："搜索框的颜色应该暗一点，在深色
 * 模式下"），所以暗色改走低一档的 `surfaceContainerHigh`。
 */
@Composable
private fun SearchField(
    query: String,
    onQueryChange: (String) -> Unit,
    onClear: () -> Unit,
    modifier: Modifier = Modifier
) {
    val colorScheme = MaterialTheme.colorScheme
    // 暗色压一档（见上方注释）。判据用 background 亮度而不是 isSystemInDarkTheme：
    // 主题可在设置里手动切成深色，此时系统不一定在暗色模式。
    val fill = if (colorScheme.background.luminance() > 0.5f) {
        colorScheme.surfaceContainerHighest
    } else {
        colorScheme.surfaceContainerHigh
    }
    val searchInteraction = remember { MutableInteractionSource() }
    Row(
        modifier = modifier
            .clip(RoundedCornerShape(AppCorner))
            .background(fill),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Icon(
            LerxuIcons.Search,
            contentDescription = null,
            modifier = Modifier
                .padding(start = 12.dp)
                .size(16.dp),
            tint = colorScheme.onSurfaceVariant
        )
        Spacer(Modifier.width(8.dp))
        BasicTextField(
            value = query,
            onValueChange = onQueryChange,
            singleLine = true,
            textStyle = MaterialTheme.typography.bodyMedium.copy(color = colorScheme.onSurface),
            cursorBrush = SolidColor(colorScheme.primary),
            interactionSource = searchInteraction,
            modifier = Modifier.weight(1f),
            decorationBox = { inner ->
                Box {
                    if (query.isEmpty()) {
                        Text(
                            stringResource(R.string.search_hint),
                            style = MaterialTheme.typography.bodyMedium,
                            color = colorScheme.onSurfaceVariant
                        )
                    }
                    inner()
                }
            }
        )
        // 有内容才出现 ✕（只清词，不再"收起搜索框"—— 它收不起来了）
        if (query.isNotEmpty()) {
            IconButton(
                onClick = onClear,
                // 与搜索框同档收小（32 → 26）：框高只有 30dp 时，32dp 的按钮会被
                // 父约束压满、看着顶到上下边
                modifier = Modifier.size(26.dp).padding(end = 4.dp)
            ) {
                Icon(
                    LerxuIcons.Close,
                    contentDescription = stringResource(R.string.close),
                    modifier = Modifier.size(16.dp),
                    tint = colorScheme.onSurfaceVariant
                )
            }
        } else {
            Spacer(Modifier.width(12.dp))
        }
    }
}

// ─── 任务列表 ───

/**
 * 任务列表底板与上方分类选择行之间的空隙。
 *
 * 用户 2026-12-03："任务显示表格添加一个单独的背景……**不覆盖到顶部的分类选择**" ——
 * 底板顶边落在 chip 下沿之下，中间留一道能看见页底的空隙，两者才读成两层。
 */
private val TASK_SHEET_GAP = 10.dp

/**
 * 任务底板的形状：上两角圆、下两角直（下缘一直铺到屏幕底，圆角只会被 dock 挡掉一半）。
 *
 * ⚠️ 底板、搜索框、列表现在装在**同一个 Column** 里（见 `AppPage.Tasks` 分支），这个
 * 形状就是那一层的 `clip` —— 2026-12-03 之前列表是另一棵子树，得自己再裁一次；
 * 合并成一层之后不要再给 `TaskList` 挂 `clip`，否则白多一个图层（列表滚动时每帧都走）。
 */
private val TASK_SHEET_SHAPE = RoundedCornerShape(topStart = AppCorner, topEnd = AppCorner)

/**
 * 任务底板顶部那枚搜索框的高度。
 *
 * 用户 2026-12-03："上下高度有点大了，缩小一点" —— 34 → 30dp；紧接着"再减少一点点"
 * —— 30 → **28dp**。28 正好与分类 chip 同高，是一枚"薄"输入框的极限：16sp 文字配
 * 16dp 图标，上下各剩 6dp 呼吸，再薄就该压到文字上了。
 */
private val TASK_SEARCH_HEIGHT = 28.dp

/**
 * 列表顶部那条渐隐的高度。
 *
 * 18dp ≈ 一条卡片的高度三分之一：再短读不出"渐"，再长会把正在滑过的卡片整块吃掉。
 * 它只在列表**离开顶部**时出现，所以最顶上那条卡片不会平白少一截。
 */
private val TASK_LIST_FADE = 18.dp

@Composable
private fun TaskList(
    tasks: List<TaskInfo>,
    selectionMode: Boolean,
    selectedGids: List<String>,
    onTaskClick: (String) -> Unit,
    onToggleStatus: (String) -> Unit,
    onToggleSelect: (String) -> Unit,
    onEnterSelection: (String) -> Unit,
    onDeleteTask: (String) -> Unit,
    bottomPadding: Dp
) {
    // ── 顶部渐隐（用户 2026-12-03："任务列表向上滑动时，搜索框下方应该有渐变效果，
    //    不然显得很生硬"）──
    //
    // 做法：在列表顶上压一条**从底板色到透明**的竖向渐变，列表滚上去的内容从这条带子里
    // 淡出，而不是在一条硬边（搜索框下沿）上被切断。
    //
    // ① 只在"已经离开顶部"（`canScrollBackward`）时才浮出：停在最顶上时不遮第一行的
    //    上沿；往下翻 180ms 淡入，回顶淡出。用 `derivedStateOf` 包一层，避免每次滚动
    //    偏移变化都重组一次。
    // ② 颜色必须与底板**同一个**（`background`，2026-12-10 起底板与页面同色）——
    //    底板是那层 Column 的 `.background()`，这里差一档就会在列表顶上看见一条浅色带子。
    // ③ 渐变的停靠点给到 0.5（半程就掉到六成）：纯线性读起来是"一条灰带"，前实后虚
    //    才像"内容钻进搜索框下面"。
    val listState = rememberLazyListState()
    val scrolled by remember { derivedStateOf { listState.canScrollBackward } }
    val fadeAlpha by animateFloatAsState(
        targetValue = if (scrolled) 1f else 0f,
        animationSpec = tween(180, easing = FastOutSlowInEasing),
        label = "taskListTopFade"
    )
    val sheetColor = MaterialTheme.colorScheme.background
    Box(modifier = Modifier.fillMaxSize()) {
        LazyColumn(
            // 可显示区域由外面的列（底板那一层）统一裁，这里只负责铺满剩下的高度。
            state = listState,
            modifier = Modifier.fillMaxSize(),
            // 条目之间的**额外**间距（2026-12-04 10:10 用户："任务列表里各任务之间的间距
            // 增加一点"）。原来只有卡片自己上下各 9dp 的内边距（= 18dp 的缝），扫一屏
            // 六七条时太挤；这里补 6dp，缝变成 24dp。
            // 用 `spacedBy` 而不是把它们的内边距加大：`spacedBy` 只加在**条目之间**，
            // 列表首尾不会跟着多出一截，`animateItem()` 的位移动画也照旧。
            verticalArrangement = Arrangement.spacedBy(6.dp),
            contentPadding = PaddingValues(
                start = 0.dp, end = 0.dp, top = 4.dp, bottom = bottomPadding
            )
        ) {
            // 条目之间的分割横杠：2026-12-03 早先按用户要求删过（"各选项底部的分割横线删掉"），
            // 当天 15:12 又要回来（"各选项之间的分割横杠加回来吧"）。**放回原位**：就在卡片
            // 之下、同一 item 内，左右各留 16dp；最后一条不再画，否则列表底部会吊着一条孤线。
            items(tasks, key = { task -> task.gid }) { task ->
                Column(modifier = Modifier.animateItem()) {
                    SwipeActionCard(
                        task = task,
                        enabled = !selectionMode,
                        onToggleStatus = { onToggleStatus(task.gid) },
                        onDelete = { onDeleteTask(task.gid) }
                    ) {
                        TaskCard(
                            task = task,
                            selectionMode = selectionMode,
                            selected = selectedGids.contains(task.gid),
                            onClick = { onTaskClick(task.gid) },
                            onToggleStatus = { onToggleStatus(task.gid) },
                            onToggleSelect = { onToggleSelect(task.gid) },
                            onEnterSelection = { onEnterSelection(task.gid) }
                        )
                    }
                    if (task.gid != tasks.last().gid) {
                        // 条目之间的分隔横线：2026-12-04 03:03 用户要求**整条删掉**。
                        // 卡片本身有自己的底色与圆角，条目之间那 8dp 的缝已经把它们分开了，
                        // 再加一条线只是在替读者画格子。这里刻意留一个空分支占位，
                        // 免得以后有人以为"漏了分隔线"又加回来。
                    }
                }
            }
        }
        // 盖在列表之上（子节点顺序在后 = 后绘制）。没有点击修饰符，不拦触摸。
        Box(
            modifier = Modifier
                .align(Alignment.TopCenter)
                .fillMaxWidth()
                .height(TASK_LIST_FADE)
                .alpha(fadeAlpha)
                .background(
                    Brush.verticalGradient(
                        0.00f to sheetColor,
                        0.50f to sheetColor.copy(alpha = 0.60f),
                        1.00f to Color.Transparent
                    )
                )
        )
    }
}

/**
 * 任务卡片左滑操作容器：
 * 向左滑动卡片，右侧操作按钮（暂停/恢复、删除）随滑动进度渐显；
 * 中途松手未过阈值自动弹回；点击按钮执行动作并自动归位。
 */
@Composable
private fun SwipeActionCard(
    task: TaskInfo,
    enabled: Boolean,
    onToggleStatus: () -> Unit,
    onDelete: () -> Unit,
    modifier: Modifier = Modifier,
    content: @Composable () -> Unit
) {
    val colorScheme = MaterialTheme.colorScheme
    val density = LocalDensity.current
    val scope = rememberCoroutineScope()
    val offsetX = remember { Animatable(0f) }
    // 打开位：两个操作按钮的宽度（暂停/恢复 46 + 间距 8 + 删除 46 + 右缘 14）
    val openWidthPx = with(density) { 114.dp.toPx() }
    val canPause = task.status == "active" || task.status == "waiting" || task.status == "seeding"
    val isPaused = task.status == "paused"

    // 拖动被禁用（进入编辑模式）时，打开中的卡片自动归位
    LaunchedEffect(enabled) {
        if (!enabled && offsetX.value != 0f) {
            offsetX.animateTo(0f, tween(240, easing = FastOutSlowInEasing))
        }
    }

    Box(modifier = modifier.fillMaxWidth()) {
        // 背景操作按钮层（右对齐）：随滑动进度渐显 + 轻微右移入场
        val progress = (-offsetX.value / openWidthPx).coerceIn(0f, 1f)
        Row(
            modifier = Modifier
                .matchParentSize()
                .graphicsLayer {
                    alpha = progress
                    translationX = (1f - progress) * 36f
                },
            horizontalArrangement = Arrangement.End,
            verticalAlignment = Alignment.CenterVertically
        ) {
            // 暂停 / 恢复
            Box(
                modifier = Modifier
                    .size(46.dp)
                    .clip(CircleShape)
                    .background(if (canPause) colorScheme.primary else colorScheme.surfaceContainerHighest)
                    .clickable(enabled = canPause || isPaused) {
                        if (canPause || isPaused) {
                            onToggleStatus()
                            scope.launch {
                                offsetX.animateTo(0f, tween(220, easing = FastOutSlowInEasing))
                            }
                        }
                    },
                contentAlignment = Alignment.Center
            ) {
                Icon(
                    if (canPause) LerxuIcons.Pause else LerxuIcons.Play,
                    contentDescription = stringResource(if (canPause) R.string.pause else R.string.resume),
                    tint = if (canPause) colorScheme.onPrimary else colorScheme.onSurfaceVariant,
                    modifier = Modifier.size(19.dp)
                )
            }
            Spacer(Modifier.width(8.dp))
            // 删除（点击后卡片归位并弹出删除确认）
            Box(
                modifier = Modifier
                    .size(46.dp)
                    .clip(CircleShape)
                    .background(colorScheme.error)
                    .clickable {
                        onDelete()
                        scope.launch {
                            offsetX.animateTo(0f, tween(220, easing = FastOutSlowInEasing))
                        }
                    },
                contentAlignment = Alignment.Center
            ) {
                Icon(
                    LerxuIcons.Delete,
                    contentDescription = stringResource(R.string.delete),
                    tint = colorScheme.onError,
                    modifier = Modifier.size(19.dp)
                )
            }
            Spacer(Modifier.width(14.dp))
        }

        // 前景卡片：跟随手指水平位移
        Box(
            modifier = Modifier
                .offset { IntOffset(offsetX.value.roundToInt(), 0) }
                .pointerInput(enabled) {
                    if (!enabled) return@pointerInput
                    detectHorizontalDragGestures(
                        onDragStart = { scope.launch { offsetX.stop() } },
                        onHorizontalDrag = { change, dragAmount ->
                            change.consume()
                            val target = (offsetX.value + dragAmount).coerceIn(-openWidthPx, 0f)
                            scope.launch { offsetX.snapTo(target) }
                        },
                        onDragEnd = {
                            scope.launch {
                                if (offsetX.value < -openWidthPx * 0.5f) {
                                    offsetX.animateTo(-openWidthPx, tween(220, easing = FastOutSlowInEasing))
                                } else {
                                    offsetX.animateTo(0f, tween(240, easing = FastOutSlowInEasing))
                                }
                            }
                        },
                        onDragCancel = {
                            scope.launch {
                                offsetX.animateTo(0f, tween(240, easing = FastOutSlowInEasing))
                            }
                        }
                    )
                }
        ) {
            content()
        }
    }
}

@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun TaskCard(
    task: TaskInfo,
    selectionMode: Boolean,
    selected: Boolean,
    onClick: () -> Unit,
    onToggleStatus: () -> Unit,
    onToggleSelect: () -> Unit,
    onEnterSelection: () -> Unit,
    modifier: Modifier = Modifier
) {
    val context = androidx.compose.ui.platform.LocalContext.current
    val statusColor = Color(statusColor(task.status))
    val colorScheme = MaterialTheme.colorScheme
    val isActive = task.status == "active"
    val isError = task.status == "error"
    val interactionSource = remember { MutableInteractionSource() }
    // 标题起始缩进：编辑模式给左上角勾选按钮让位。只改水平位置，不参与卡片高度计算
    val titleStartPadding by animateDpAsState(
        targetValue = if (selectionMode) 28.dp else 0.dp,
        animationSpec = tween(200, easing = FastOutSlowInEasing),
        label = "taskTitleStart"
    )

    Box(
        modifier = modifier
            .fillMaxWidth()
            .combinedClickable(
                interactionSource = interactionSource,
                indication = LocalIndication.current,
                onClick = {
                    if (selectionMode) onToggleSelect() else onClick()
                },
                onDoubleClick = {
                    if (!selectionMode) onToggleStatus()
                },
                onLongClick = {
                    if (selectionMode) onToggleSelect() else onEnterSelection()
                }
            )
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp, vertical = 9.dp)
        ) {
        // 标题行：选中与否只看左上角那枚勾选按钮（不再高亮整卡背景）
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(
                text = task.fileName,
                style = MaterialTheme.typography.titleSmall,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier
                    .weight(1f)
                    .padding(start = titleStartPadding)
            )
        }

        Spacer(Modifier.height(7.dp))

        // 连接中（active 但尚无速度、无进度）：滑动小段加载动画；
        // 与服务器建立连接后（速度>0 或有进度）自动消失，显示真实进度。
        // 磁力解析中（总大小未知）同样播放该动画。
        val indeterminate = task.status == "active" && task.downloadSpeed <= 0L &&
            task.completedLength <= 0L &&
            task.status != "complete" && task.status != "error"
        // 做种中（下载已满、只在上传）进度条用主题蓝色，不再沿用完成的绿色
        val progressColor = if (task.status == "seeding") colorScheme.primary else statusColor
        RoundedProgressBar(
            progress = task.progress,
            color = progressColor,
            // 轨道与任务详情页一致：状态色 18% 淡底（错误=淡红）；0% 时靠 fillMaxWidth 完整显示
            trackColor = progressColor.copy(alpha = 0.18f),
            height = 5.dp,
            indeterminate = indeterminate
        )

        Spacer(Modifier.height(6.dp))

        // 底部信息行：左下角「已下载/总大小 ｜ 百分比」，右下角速度与剩余/完成/错误时间。
        //
        // 失败的任务（用户 2026-12-03："左下角不显示已下载大小和总大小，改为显示错误信息"）：
        // 左下角整块换成引擎给的那句原因 —— 失败时"0 B / 0 B ｜ 0%"什么都没交代，
        // 有用的信息是 errorMessage（连不上、403、磁盘满……）。这句话可能很长，所以它是
        // 这一行**唯一**带 weight 的子项：占满剩余宽度再省略，右边那组（"错误于 HH:mm"）
        // 先被量出自身宽度，不会被挤掉。
        Row(verticalAlignment = Alignment.CenterVertically) {
            if (isError) {
                // ⚠️ 这里**只能有一个带 weight 的子项**。原来写成「错误文字 weight(1f,fill=false)
                // + 后面那枚 Spacer(weight(1f))」—— 两个 1f 的权重会平分剩余空间，文字只拿到
                // 一半就在半路省略了，右边明明还空着一大片（用户 2026-12-03："右侧明明还有
                // 很大的空间，却直接省略了"）。
                Text(
                    text = task.errorMessage.ifBlank { stringResource(R.string.status_error) },
                    style = MaterialTheme.typography.labelSmall,
                    color = colorScheme.error,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f)
                )
                // 与右侧「错误于 HH:mm」之间留一口气，别贴在一起
                Spacer(Modifier.width(8.dp))
            } else {
                Text(
                    text = "${formatBytes(task.completedLength)} / ${formatBytes(task.totalLength)}",
                    style = MaterialTheme.typography.labelSmall,
                    color = colorScheme.onSurfaceVariant,
                    maxLines = 1
                )
                Spacer(Modifier.width(7.dp))
                Box(
                    // 2026-12-04 03:03 用户："任务左下角的已下载大小、总大小和右侧的百分比
                    // 的那条竖直的横杆改为小圆点"。
                    //
                    // 1×14dp 的竖线在 11sp 的两串数字之间像一根柱子，把"大小 / 百分比"
                    // 读成两栏；换成 3dp 的圆点后它只是一个停顿，视线仍是一行读过去。
                    // 颜色也不再走 dialogDivider —— 那套是"分隔线"的口径，
                    // 圆点用正文色半透明，跟两侧文字同源。
                    modifier = Modifier
                        .size(3.dp)
                        .clip(CircleShape)
                        .background(colorScheme.onSurfaceVariant.copy(alpha = 0.45f))
                )
                Spacer(Modifier.width(7.dp))
                Text(
                    text = "${task.percent}%",
                    style = MaterialTheme.typography.labelSmall,
                    fontWeight = FontWeight.SemiBold,
                    color = when {
                        isActive -> colorScheme.primary
                        else -> colorScheme.onSurfaceVariant
                    }
                )
                // 常态：左组靠左、右组靠右（这一枚 weight 就是中间那口气）
                Spacer(Modifier.weight(1f))
            }
            when {
                task.status == "active" -> {
                    // BT 任务右下角同时显示上传速度（桌面端同口径：先上传后下载）。
                    // 尚未建立连接（上下行都为 0）时不显示，保留「连接中」提示。
                    if (task.isBT && (task.downloadSpeed > 0 || task.uploadSpeed > 0)) {
                        Icon(
                            LerxuIcons.ArrowUp,
                            contentDescription = stringResource(R.string.upload_speed),
                            modifier = Modifier.size(11.dp),
                            tint = colorScheme.onSurfaceVariant
                        )
                        Spacer(Modifier.width(2.dp))
                        Text(
                            formatSpeed(task.uploadSpeed),
                            style = MaterialTheme.typography.labelSmall,
                            color = colorScheme.onSurfaceVariant
                        )
                        Spacer(Modifier.width(7.dp))
                    }
                    if (task.downloadSpeed > 0) {
                        Text(
                            formatSpeed(task.downloadSpeed),
                            style = MaterialTheme.typography.labelSmall,
                            color = colorScheme.primary
                        )
                        if (task.remainingSeconds > 0) Spacer(Modifier.width(8.dp))
                    } else if (task.uploadSpeed <= 0) {
                        // 尚未与服务器建立连接：明确提示连接中，而非空白
                        Text(
                            stringResource(R.string.connecting),
                            style = MaterialTheme.typography.labelSmall,
                            color = colorScheme.onSurfaceVariant
                        )
                    }
                    if (task.remainingSeconds > 0) {
                        Text(
                            formatRemainingTime(context, task.remainingSeconds),
                            style = MaterialTheme.typography.labelSmall,
                            color = colorScheme.onSurfaceVariant
                        )
                    }
                }
                task.status == "seeding" -> {
                    Icon(
                        LerxuIcons.ArrowUp,
                        contentDescription = stringResource(R.string.upload_speed),
                        modifier = Modifier.size(11.dp),
                        tint = colorScheme.onSurfaceVariant
                    )
                    Spacer(Modifier.width(2.dp))
                    Text(
                        formatSpeed(task.uploadSpeed),
                        style = MaterialTheme.typography.labelSmall,
                        color = colorScheme.onSurfaceVariant
                    )
                    Spacer(Modifier.width(7.dp))
                    Text(
                        "${stringResource(R.string.detail_seed_ratio)} ${formatShareRatio(taskShareRatio(task))}",
                        style = MaterialTheme.typography.labelSmall,
                        color = colorScheme.onSurfaceVariant
                    )
                }
                task.status == "paused" -> {
                    Text(
                        stringResource(R.string.status_paused),
                        style = MaterialTheme.typography.labelSmall,
                        color = colorScheme.onSurfaceVariant
                    )
                }
                task.status == "complete" && task.finishedAt > 0 -> {
                    Text(
                        stringResource(R.string.completed_at, formatFinishedTime(context, task.finishedAt)),
                        style = MaterialTheme.typography.labelSmall,
                        color = colorScheme.onSurfaceVariant
                    )
                }
                task.status == "error" && task.finishedAt > 0 -> {
                    Text(
                        stringResource(R.string.error_at, formatFinishedTime(context, task.finishedAt)),
                        style = MaterialTheme.typography.labelSmall,
                        color = colorScheme.onSurfaceVariant
                    )
                }
            }
        }
        }
        // 勾选按钮浮在卡片左上角：不参与标题行测量，因此不会把卡片撑高。
        //
        // 2026-12-04 用户："下载器页面长按任务时出现的那个勾选框的样式……改为跟历史记录里
        // 的勾选框样式一致" —— 原来是 `CheckCircle / Circle` 图标对整枚换掉（还带
        // AnimatedContent 的淡入缩放），现在换成全应用共用的 [SelectDot]：未选细环、
        // 选中环里长出一枚实心点，两种状态外径完全相同。
        val selectLabel = stringResource(
            if (selected) R.string.task_deselect else R.string.task_select
        )
        AnimatedVisibility(
            visible = selectionMode,
            modifier = Modifier
                .align(Alignment.TopStart)
                // top 比内容内边距再少 2dp：文字视觉重心比行盒略高，勾选按钮要跟着上提
                .padding(start = 16.dp, top = 7.dp),
            enter = fadeIn(tween(160)) + scaleIn(initialScale = 0.7f, animationSpec = tween(180)),
            exit = fadeOut(tween(120)) + scaleOut(targetScale = 0.7f, animationSpec = tween(140))
        ) {
            Box(
                modifier = Modifier
                    .size(20.dp)
                    .clickable { onToggleSelect() }
                    .semantics { contentDescription = selectLabel },
                contentAlignment = Alignment.Center
            ) {
                SelectDot(selected = selected)
            }
        }
    }
}

// ─── 引擎状态：横幅 + 启动中 ───

/**
 * 引擎没起来时的**横幅**，取代原来的整页错误页。
 *
 * 用户 2026-12-10："UI 应该默认就出来，跟引擎启没启动没关系。没启动的话，给个报错提示
 * 就行了，UI 不要不显示。" 所以错误只占顶部一条：图标 + 标题 + 一行原因 + 重试，
 * 底下的搜索框 / 列表 / 空状态照常渲染，用户仍然能浏览界面、进设置。
 */
@Composable
private fun EngineErrorBanner(error: String, onRetry: () -> Unit) {
    val colorScheme = MaterialTheme.colorScheme
    Surface(
        color = colorScheme.errorContainer.copy(alpha = 0.55f),
        shape = RoundedCornerShape(AppCorner),
        modifier = Modifier
            .fillMaxWidth()
            .padding(start = 16.dp, end = 16.dp, top = 10.dp)
    ) {
        Row(
            modifier = Modifier.padding(start = 12.dp, end = 4.dp, top = 8.dp, bottom = 8.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Icon(
                LerxuIcons.ErrorOutline,
                contentDescription = null,
                modifier = Modifier.size(18.dp),
                tint = colorScheme.error
            )
            Spacer(Modifier.width(10.dp))
            Column(Modifier.weight(1f)) {
                Text(
                    stringResource(R.string.engine_start_failed),
                    style = MaterialTheme.typography.titleSmall,
                    fontWeight = FontWeight.SemiBold,
                    color = colorScheme.onErrorContainer
                )
                Text(
                    error,
                    style = MaterialTheme.typography.bodySmall,
                    color = colorScheme.onErrorContainer.copy(alpha = 0.8f),
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis
                )
            }
            TextButton(onClick = onRetry) {
                Text(
                    stringResource(R.string.retry),
                    fontWeight = FontWeight.SemiBold,
                    color = colorScheme.error
                )
            }
        }
    }
}

// ─── 空状态：复用桌面端图片 ───

@Composable
private fun EmptyState() {
    val colorScheme = MaterialTheme.colorScheme
    Box(
        modifier = Modifier.fillMaxSize(),
        contentAlignment = Alignment.Center
    ) {
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            Icon(
                painter = painterResource(R.drawable.no_task),
                contentDescription = null,
                // 插画本身不带颜色（同一支笔画），深浅色主题各取各的墨色
                tint = colorScheme.onSurfaceVariant.copy(alpha = 0.42f),
                modifier = Modifier.size(150.dp)
            )
            Spacer(Modifier.height(10.dp))
            Text(
                stringResource(R.string.no_tasks),
                style = MaterialTheme.typography.titleSmall,
                color = colorScheme.onSurfaceVariant
            )
        }
    }
}

/**
 * 搜索无结果的空态（2026-12-03 20:46 新增）。
 *
 * 与 [EmptyState]（"暂无任务"）分开：那边是"还没有任何任务"，这边是"有任务，
 * 只是这串关键词一条都没命中"。用同一张插图但缩到 96dp、少一层重量，配上
 * 关键词回显（用户能立刻看出自己搜的是什么）和一枚"清除搜索"。
 */
@Composable
private fun SearchEmptyState(query: String, onClear: () -> Unit) {
    val colorScheme = MaterialTheme.colorScheme
    Box(
        modifier = Modifier.fillMaxSize(),
        contentAlignment = Alignment.Center
    ) {
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            Icon(
                painter = painterResource(R.drawable.no_task),
                contentDescription = null,
                tint = colorScheme.onSurfaceVariant.copy(alpha = 0.42f),
                // 比 EmptyState 的 150dp 小一档：这只是一个"过滤后为空"的提示，
                // 不该占掉整块底板的分量
                modifier = Modifier.size(96.dp).alpha(0.75f)
            )
            Spacer(Modifier.height(4.dp))
            Text(
                stringResource(R.string.search_empty_title),
                style = MaterialTheme.typography.titleSmall,
                color = colorScheme.onSurface
            )
            Spacer(Modifier.height(4.dp))
            Text(
                text = if (query.isBlank()) stringResource(R.string.search_empty_hint)
                else "“${query.trim()}” · " + stringResource(R.string.search_empty_hint),
                style = MaterialTheme.typography.bodySmall,
                color = colorScheme.onSurfaceVariant,
                textAlign = TextAlign.Center,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.padding(horizontal = 40.dp)
            )
            Spacer(Modifier.height(12.dp))
            Text(
                stringResource(R.string.search_clear),
                style = MaterialTheme.typography.labelLarge,
                fontWeight = FontWeight.SemiBold,
                color = colorScheme.primary,
                modifier = Modifier
                    .clip(RoundedCornerShape(AppCorner))
                    .clickable(onClick = onClear)
                    .padding(horizontal = 16.dp, vertical = 8.dp)
            )
        }
    }
}

// ─── 打开已下载的文件 ───

private fun openTaskFile(context: android.content.Context, task: com.lerxu.android.model.TaskInfo) {
    // 路径解析：优先 files[0]（引擎会话新任务均有）；
    // 回退「目录 + 任务名」——旧版本引擎会话恢复的任务 files 可能为空。
    // 回退结果是目录（多文件 BT 种子名 = 数据目录）时，取目录内最大的
    // 常规文件打开，避免只会弹"无法确定位置"。
    var filePath = task.filePath
    if (filePath.isEmpty() && task.fileName.isNotBlank() && task.dir.isNotBlank()) {
        filePath = java.io.File(task.dir, task.fileName).absolutePath
    }
    if (filePath.isEmpty()) {
        android.widget.Toast.makeText(context, context.getString(R.string.toast_file_location_unknown), android.widget.Toast.LENGTH_SHORT).show()
        return
    }
    var file = java.io.File(filePath)
    if (file.isDirectory) {
        val inner = file.listFiles()
            ?.filter { it.isFile }
            ?.maxByOrNull { it.length() }
        if (inner != null && inner.exists()) {
            file = inner
        } else {
            android.widget.Toast.makeText(context, context.getString(R.string.toast_is_directory), android.widget.Toast.LENGTH_SHORT).show()
            return
        }
    }
    openLocalFile(context, file)
}

/** 用系统查看器打开一个本地文件（局域网接收完成的文件也走这里）。 */
private fun openLocalFile(context: android.content.Context, file: java.io.File) {
    try {
        if (!file.exists()) {
            android.widget.Toast.makeText(context, context.getString(R.string.toast_file_not_exist), android.widget.Toast.LENGTH_SHORT).show()
            return
        }
        val uri = androidx.core.content.FileProvider.getUriForFile(
            context, "${context.packageName}.fileprovider", file
        )
        val mime = context.contentResolver.getType(uri)
            ?: android.webkit.MimeTypeMap.getSingleton()
                .getMimeTypeFromExtension(file.extension.lowercase())
            ?: "application/octet-stream"
        val intent = Intent(Intent.ACTION_VIEW).apply {
            setDataAndType(uri, mime)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        context.startActivity(intent)
    } catch (_: ActivityNotFoundException) {
        android.widget.Toast.makeText(
            context, context.getString(R.string.toast_no_app_to_open), android.widget.Toast.LENGTH_SHORT
        ).show()
    } catch (e: Exception) {
        android.widget.Toast.makeText(
            context, context.getString(R.string.toast_open_failed, e.message ?: ""), android.widget.Toast.LENGTH_SHORT
        ).show()
    }
}

