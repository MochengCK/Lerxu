package com.lerxu.android.ui.screen

import com.lerxu.android.ui.theme.AppCorner
import android.content.Context
import androidx.activity.compose.BackHandler
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.togetherWith
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.tween
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import android.graphics.BitmapFactory
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.ime
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.gestures.scrollBy
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntSize
import kotlin.math.roundToInt
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyGridState
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.itemsIndexed
import androidx.compose.foundation.lazy.grid.rememberLazyGridState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.automirrored.outlined.ArrowForward
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Download
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.CloudOff
import androidx.compose.material.icons.outlined.DeleteOutline
import androidx.compose.material.icons.outlined.Home
import androidx.compose.material.icons.outlined.Language
import androidx.compose.material.icons.outlined.Lock
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Tab
import androidx.compose.material3.AlertDialog
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.withFrameNanos
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.SideEffect
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.RoundRect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.graphics.Outline
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.drawIntoCanvas
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.graphics.drawscope.clipRect
import androidx.compose.ui.graphics.TransformOrigin
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.addPathNodes
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.layout.boundsInWindow
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.fragment.app.FragmentActivity
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.zIndex
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.view.WindowCompat
import com.lerxu.android.R
import com.lerxu.android.browser.BrowserController
import com.lerxu.android.browser.DownloadHandoff
import com.lerxu.android.browser.PageMorphMap
import com.lerxu.android.browser.PullRefreshGlyph
import com.lerxu.android.browser.TabNaming
import com.lerxu.android.util.PasswordAuthHelper
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlin.math.abs
import kotlin.math.sign
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.spring
import androidx.compose.foundation.gestures.Orientation
import androidx.compose.foundation.gestures.draggable
import androidx.compose.foundation.gestures.rememberDraggableState
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.RepeatMode
import androidx.compose.ui.graphics.ImageBitmap

/** 标签卡片的宽高比与圆角：普通标签页与「新建标签」用同一套，尺寸完全一致。 */
private val TAB_CARD_RATIO = 0.68f
private val TAB_CARD_CORNER = AppCorner

/**
 * 滑动关闭的判定：拖过卡片宽度的这个比例，或甩动速度超过 [SWIPE_CLOSE_VELOCITY]
 *（px/s）就关。两个条件是"或" —— 慢慢拖够远、或快速一甩都能关掉，不用拖到底。
 */
private const val SWIPE_CLOSE_RATIO = 0.34f
private const val SWIPE_CLOSE_VELOCITY = 1200f

/**
 * 网格顶部那枚窗口模式滑块占头部宽度的比例。
 *
 * 它"始终占满顶部的空间"就是因为没给宽度（内部 `Row(fillMaxSize)` 会撑满）——
 * 现在钉死成一条居中的短条，左右留下大间距；文字保持正常字号。
 */
private const val WINDOW_SWITCH_WIDTH = 0.52f

/**
 * 网格的排版常量（列数 / 内边距 / 间距 / 头部高度）。
 *
 * 这几条**同时**被两处读：网格自己（`TabGrid` 的 LazyVerticalGrid 参数）与
 * 整页形变的锚点计算（[gridCardRect]）。卡片在网格里的位置因此可以**直接算出来**
 * —— 不再依赖「逐张卡片上报自己的位置」那种回调：回调要等布局完成才有值，
 * 拿到之前形变只能退化成「原地缩小」，看起来就是没有无缝动画。
 */
private const val TAB_GRID_COLUMNS = 2
private val TAB_GRID_PAD_H = 16.dp
private val TAB_GRID_PAD_TOP = 6.dp
private val TAB_GRID_GAP = 12.dp

/**
 * 顶部浮条（窗口模式滑块 + 关闭按钮那一行）：**圆角悬浮、不贴边**，
 * 高度写死是为了让锚点算式（[gridCardRect]）成立。
 */
private val TAB_GRID_HEADER = 58.dp
private val TAB_GRID_HEADER_GAP = 8.dp
private val TAB_GRID_HEADER_SIDE = 12.dp

/**
 * 网格里第 [index] 张卡片的矩形（页面局部坐标）。
 *
 * 卡片的横坐标完全由常量推出（等宽两列）；纵坐标以**第一个可见卡片**为基准
 * 按行距外推 —— 这样网格滚动过也能算准，且不需要额外测量。
 * 网格自己铺满是含顶部浮条那一带的，[firstVisibleRowOffsetY] 里已经带了
 * contentPadding，所以算式**不再另加头部高度**（加了就会整体偏下）。
 */
private fun Density.gridCardRect(
    index: Int,
    gridWidth: Float,
    firstVisibleRow: Int,
    firstVisibleRowOffsetY: Float
): Rect {
    val padH = TAB_GRID_PAD_H.toPx()
    val gap = TAB_GRID_GAP.toPx()
    val cellW = ((gridWidth - padH * 2f - gap * (TAB_GRID_COLUMNS - 1)) / TAB_GRID_COLUMNS)
        .coerceAtLeast(1f)
    val cellH = cellW / TAB_CARD_RATIO
    val row = index / TAB_GRID_COLUMNS
    val col = index % TAB_GRID_COLUMNS
    val left = padH + col * (cellW + gap)
    val top = firstVisibleRowOffsetY + (row - firstVisibleRow) * (cellH + gap)
    return Rect(left, top, left + cellW, top + cellH)
}

/**
 * 形变锚点那张卡片在**窗口坐标**里的矩形 —— 网页形变与播放器形变**共用这一个入口**。
 *
 * 为什么必须共用：播放器是另一棵 View 树（窗口级覆盖层），它那份落点只能在这里算好
 * 喂过去。两边只要一个用"实测卡片"、另一个用"按常量外推"，差的那些帧就会被读成
 * "先偏到一边、再归位"（用户点名）。
 *
 * 顺序：**实测优先**（[measured]，`boundsInWindow`，与播放器的 `getLocationInWindow`
 * 是同一套坐标系）；还没收到实测值（形变最头上一两帧）才按常量外推 ——
 * [Density.gridCardRect] 给的是页面局部坐标，这里按 [pageOrigin] 换到窗口坐标。
 * 返回 null = 连外推都算不出来（页面尺寸还没测到 / 锚点无效）。
 */
private fun anchorCardRect(
    index: Int,
    measured: Rect?,
    gridWidth: Float,
    gridHeight: Float,
    pageOrigin: Offset,
    topInset: Dp,
    gridState: LazyGridState,
    density: Density
): Rect? {
    if (index < 0) return null
    if (measured != null && measured.width > 0f) return measured
    if (gridWidth <= 0f || gridHeight <= 0f) return null
    val contentTop = with(density) {
        (topInset + TAB_GRID_HEADER_GAP + TAB_GRID_HEADER + TAB_GRID_PAD_TOP).toPx()
    }
    val firstVisible = gridState.layoutInfo.visibleItemsInfo.firstOrNull()
    val local = with(density) {
        gridCardRect(
            index = index,
            gridWidth = gridWidth,
            firstVisibleRow = (firstVisible?.index ?: 0) / TAB_GRID_COLUMNS,
            firstVisibleRowOffsetY = firstVisible?.offset?.y?.toFloat() ?: contentTop
        )
    }
    return Rect(
        local.left + pageOrigin.x,
        local.top + pageOrigin.y,
        local.right + pageOrigin.x,
        local.bottom + pageOrigin.y
    )
}

/**
 * 卡片"落位"判据的**释放**阈值（见 BrowserScreen 里的 `gridSettled`）。
 *
 * 到顶（1.0）才算落位、掉到这个值以下才取消落位 —— 中间这 3% 是迟滞带。
 */
private const val GRID_SETTLE_RELEASE = 0.97f

/**
 * 整页 ⇄ 卡片形变用的裁剪形状：窗口与半径逐帧更新（半路圆角、落位正圆角）。
 * **每帧新建**（见调用处）—— 复用实例会让图形层以为形状没变，轮廓不再重算。
 *
 * 注意裁剪发生在缩放**之前**：圆角半径是"局部坐标"里的值，屏幕上看到的
 * 半径 = 局部半径 × 缩放比 —— 调用方负责把局部半径先除以缩放比。
 */
private class MorphClipShape : Shape {
    var window: Rect = Rect.Zero
    var radius: Float = 0f

    override fun createOutline(size: Size, layoutDirection: LayoutDirection, density: Density): Outline =
        Outline.Rounded(RoundRect(window, CornerRadius(radius)))
}

/**
 * 整页 ⇄ 卡片形变的**一帧**：缩放 [scale]、页面局部坐标下的平移 [translation]、
 * 以及可视窗口 [window]（局部坐标；缩放前裁剪用它）。
 */
private class PageMorphFrame(val scale: Float, val translation: Offset, val window: Rect)

/**
 * 整页形变的**唯一算式**（覆盖式缩放 + 窗口裁剪）。
 *
 * 两个读者必须用它同一份结果，否则"网页"和"浮在网页上的原生东西"会各走各的：
 * ① 页面那层 `graphicsLayer`（视觉上的形变本体）；
 * ② [BrowserScreen] 的 `publishPlayerMorph` —— 原生播放器与**首页那枚搜索卡片**
 *    都在页面之外，只能拿这套参数去摆自己。
 *
 * @param cardWin 锚点卡片（**窗口坐标**）；null = 算不出来（调用方走兜底）
 * @param pageOrigin 页面 Box 在窗口里的位置（图形层在自己的局部坐标里动，要换算掉它）
 * @param pageSize **网页那块的真实尺寸**（`WebView` 的宽 × 高）—— 不是整个页面 Box 的尺寸：
 *   ⚠️ 底部留白（传统模式下控制栏 + 导航栏那一截）会让 WebView 比 Box 矮一截，而缩略图
 *   抓的就是**WebView 这块**（见 `captureThumbnail`）。形变若按 Box 尺寸算，"整页"就比
 *   缩略图高、窗口取景跟着偏，落位那一刻画面会**整体错位一次**（用户 2026-11-30 点名：
 *   "缩小动画播放完成后，标签页里的网页画面会向下跳一下"）。
 * @param topInsetPx 网页顶边在页面局部坐标里的位置（状态栏那一截）
 */
private fun pageMorphFrame(
    progress: Float,
    cardWin: Rect?,
    pageSize: Size,
    pageOrigin: Offset,
    topInsetPx: Float
): PageMorphFrame? {
    if (cardWin == null) return null
    if (pageSize.width <= 0f || pageSize.height <= 0f) return null
    // 图形层在自己的局部坐标里动，所以换算掉"根在窗口里的位置"
    val card = Rect(
        cardWin.left - pageOrigin.x,
        cardWin.top - pageOrigin.y,
        cardWin.right - pageOrigin.x,
        cardWin.bottom - pageOrigin.y
    )
    // 形变的"整页"= **网页那一块**（顶部让给状态栏的那一截不算）：
    // 缩略图拍的就是这块，两边同源，落位才对得齐。
    // 高度用 pageSize（= WebView 的真实高度），**不能拿整个 Box 的高度** ——
    // 否则窗口取景会比缩略图的 Crop 高一截，落位瞬间整体错位
    val full = Rect(0f, topInsetPx, pageSize.width, topInsetPx + pageSize.height)
    // 覆盖式缩放：卡片 0.68 宽高比、整页更瘦长，取 max 比例，
    // 多出来的部分靠窗口裁剪 —— 与卡片缩略图的 Crop 同一裁法，
    // 落位瞬间与卡片像素对齐
    val cover = maxOf(card.width / full.width, card.height / full.height)
    val s = 1f + (cover - 1f) * progress
    // 目标矩形：整页 ⇄ 卡片矩形；可视窗口 = 目标矩形 ÷ 缩放并居中
    // —— 缩放后窗口恰好落在目标矩形上，内容不偏心
    val targetW = full.width + (card.width - full.width) * progress
    val targetH = full.height + (card.height - full.height) * progress
    val winW = targetW / s
    val winH = targetH / s
    val window = Rect(
        Offset(full.center.x - winW / 2f, full.center.y - winH / 2f),
        Size(winW, winH)
    )
    // 目标矩形左上角：full ⇄ card 的线性插值（full.left = 0）
    val tx = card.left * progress - s * window.left
    val ty = (full.top + (card.top - full.top) * progress) - s * window.top
    return PageMorphFrame(s, Offset(tx, ty), window)
}

/**
 * 把 [pageMorphFrame] 的结果折成**窗口坐标**的仿射映射：`x' = scale·x + dx`。
 *
 * 图形层拿到的是"局部坐标里的平移"，而原生浮层按窗口坐标摆自己 —— 两者差着
 * "页面 Box 在窗口里的位置"这一项：`window = origin + translation + s·(local)`
 * 且 `local = window₀ − origin`，整理后就是 `window = s·window₀ + (origin + translation − s·origin)`。
 */
private fun PageMorphFrame.toWindowMap(origin: Offset): PageMorphMap = PageMorphMap(
    scale = scale,
    dx = origin.x + translation.x - scale * origin.x,
    dy = origin.y + translation.y - scale * origin.y
)

/**
 * 内置浏览器页。
 *
 * 这一页**只有内容**：地址栏、回退、标签页入口与资源嗅探入口都住在底部
 * 那条常驻的坞里（见 AppScreen 的 BrowserDock），坞是**悬浮**在内容之上的
 * —— 界面始终传入 [bottomInset] > 0，内容（含网页）收在坞上方，
 * 底部不会被控制栏遮住。
 *
 * WebView 由 [BrowserController] 在 Compose 之外持有（每个标签页一个）：
 * 离开这一页只是把它从界面上摘下来，回来重新挂载，页面不会重载。
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun BrowserScreen(
    controller: BrowserController,
    onExitBrowser: () -> Unit,
    onHandoff: (DownloadHandoff) -> Unit,
    bottomInset: Dp = 0.dp,
    modern: Boolean = false,
    /** 顶部系统信息栏的高度：**只有网页内容**要让出它，标签网格铺到顶。 */
    topInset: Dp = 0.dp
) {
    // 返回键优先级：网格开着 → 收网格；页面可后退 → 退网页；否则交给外层（回任务页）
    BackHandler(enabled = controller.tabsOpen) { controller.closeTabs() }
    BackHandler(enabled = !controller.tabsOpen && controller.canGoBack) { controller.goBack() }
    // 历史查看页是搜索页里**最上面的一层**：系统返回先退这一层（与页面左上角
    // 返回键同一个动作）。放在前两条之后注册 —— 注册晚的优先，
    // 这一层才不会被"退网页"抢走
    BackHandler(enabled = !controller.tabsOpen && controller.homeHistoryView) {
        controller.closeHomeHistory()
    }

    // 网格开合进度。**跟手期间手指就是真相**（见 controller.gridFollow）：补间时长为 0，
    // 拖到哪儿网格就停在哪儿；抬手后 gridFollow 清掉，进度从**当前值**接着走 380ms 的
    // 补间 —— 不会先跳回 0 或 1（用户点名要"跟手，而不是固定的动画"）。
    val gridFollowing = controller.gridFollowing
    val gridProgress by animateFloatAsState(
        targetValue = if (gridFollowing) controller.gridFollow
        else if (controller.tabsOpen) 1f else 0f,
        animationSpec = if (gridFollowing) tween(0) else tween(380, easing = FastOutSlowInEasing),
        label = "tabGrid"
    )

    // 首页 ⇄ 普通页面：底部留白丝滑过渡，不会跳变
    val animatedBottomInset by animateDpAsState(
        targetValue = bottomInset,
        animationSpec = tween(300, easing = FastOutSlowInEasing),
        label = "browserBottomInset"
    )

    // 网页里的输入框弹出输入法时，WebView 要跟着键盘缩进：Chromium 只有在
    // **自身可视高度变化**时才会把聚焦的输入框滚动到键盘之上（edge-to-edge
    // 下 adjustResize 不生效，只能自己让出 IME 的高度）
    val imeBottom = WindowInsets.ime.asPaddingValues().calculateBottomPadding()
    // 现代模式：网页**一直铺到屏幕底**，坞与底部阴影悬浮在其上（Chrome 同款）。
    // 不铺到底的话，阴影带后面垫的是应用纯色底，"半透明"根本透不出内容，
    // 看上去就还是一块实心色板 —— 阴影要成立，必须先让内容穿到它身后。
    //
    // **自家首页例外**：它的输入框在坞里、页面内一个输入框都没有，网页没有理由
    // 为键盘缩高。缩了反而出事：页面高度一变，`.brand` 的 `top: 50%` 就瞬间挪位，
    // 于是同一个字标的位移同时有"布局跳"和"transform 滑"两条路 —— 读起来就是
    // "两个 logo 在交替"（用户点名）。高度恒定之后，全程只剩那一条 transform 动画。
    val webBottomInset = when {
        controller.isHomePage -> if (modern) 0.dp else animatedBottomInset
        imeBottom > animatedBottomInset -> imeBottom
        modern -> 0.dp
        else -> animatedBottomInset
    }

    // 自家加载动画的显隐：**等 260ms 才显形** —— 秒开的页面（缓存命中、站内跳转）
    // 根本不闪这一下，真在等的页面才看得到
    var showPageLoading by remember { mutableStateOf(false) }
    /**
     * 刚失败的那一页地址（null = 没有）。
     *
     * 失败页在场时，底下压着的是 Chromium 自带的错误页（不是"上一页"）：这一跳再等
     * 260ms 才盖，等于把那张原始错误页又露一次（用户点名要自家失败页）。所以**重发
     * 同一个地址**时立刻盖上加载动画。
     *
     * 判据必须是"地址还是刚才失败的那个"，不能只记一个布尔：早先只要失败过就置真、
     * 一直留到下一次加载为止 —— 于是失败后**退回上一页**（或退回首页）也会立刻盖上
     * 加载动画，把本来就在内存里的那一页整个盖住。用户点名："点击一个链接，它没加载
     * 出来，我回退到首页，那首页就会又变成加载状态"。
     */
    var failedUrl by remember { mutableStateOf<String?>(null) }
    // 切标签归零：这个标记跟着标签走
    LaunchedEffect(controller.activeId) { failedUrl = null }
    LaunchedEffect(controller.loadError) {
        if (controller.loadError != null) failedUrl = controller.active.url
    }
    LaunchedEffect(controller.loading, controller.activeId, controller.active.generation) {
        if (controller.loading) {
            // 这一趟是不是"重发刚才失败的那一页"
            val retry = failedUrl != null && controller.active.url == failedUrl
            // 认过就作废：无论这一趟是不是重发，标记都只服务一次
            failedUrl = null
            if (controller.isOnHomePage) {
                // 自家首页是本地页面、秒开，而且**它自己就长这个样子**（一枚字标 +
                // 页面底色）—— 盖上加载动画读起来就是"首页又变成加载状态"（用户点名）。
                // 这一屏永远不需要加载层
                showPageLoading = false
            } else if (retry) {
                showPageLoading = true
            } else {
                delay(260)
                if (controller.loading) showPageLoading = true
            }
        } else {
            showPageLoading = false
        }
    }

    val context = LocalContext.current
    /** 页面尺寸 / 矩形与原生覆盖层之间换算要用（播放器是另一个 View 树）。 */
    val pxDensity = LocalDensity.current

    /**
     * 切窗口模式。
     *
     * 切到无痕要先过认证：**指纹 / 面容，或锁屏密码**（[PasswordAuthHelper] 已允许
     * 设备密码，取消不会放行）。退出无痕不需要认证，直接生效并清痕。
     */
    fun switchWindowMode(incognito: Boolean) {
        if (!incognito) {
            controller.exitIncognito()
            return
        }
        if (controller.incognitoMode) return
        val activity = context.findFragmentActivity()
        if (activity == null) {
            // 理论上不会发生（宿主就是 MainActivity）；兜底不卡住用户
            controller.enterIncognito()
            return
        }
        PasswordAuthHelper.showPasswordDialog(
            activity = activity,
            onSuccess = { controller.enterIncognito() },
            onError = { message ->
                android.widget.Toast.makeText(
                    context,
                    context.getString(R.string.browser_auth_failed, message),
                    android.widget.Toast.LENGTH_SHORT
                ).show()
            },
            onCanceled = { /* 取消：保持普通窗口 */ }
        )
    }

    // 容器内的页切换（切标签 / 渲染进程被重建）后，把当前页摆到台前。
    // 所有标签页的 WebView 都常驻同一个容器里，切页只是改可见性 ——
    // 不再把 WebView 从视图树上摘下来再挂上去（那是崩溃与白屏的高发点）。
    LaunchedEffect(controller.activeId, controller.active.generation, controller.tabs.size) {
        controller.syncActiveView()
    }

    // 网格的滚动位置：整页形变要按它算出「当前卡片现在在哪儿」
    // （网格滚动过之后卡片位置会整体上移，锚点必须跟着走）
    val gridState = rememberLazyGridState()
    /**
     * 收起网格时被点中的那一格（**索引**，-1 = 没点卡片）。
     *
     * 用索引而不是标签 id：新建标签那条路径的落点是「新建卡」占的那一格
     *（索引 = 点之前的标签数），那一刻它还没有 id。
     *
     * 打开网格时清零 —— 打开方向永远落向**当前标签**的卡片，与上次点过谁无关
     *（否则"切到新标签 → 再开网格"会飞向上一轮那张卡的位置）。
     */
    var closeFromIndex by remember { mutableStateOf(-1) }
    LaunchedEffect(controller.tabsOpen) {
        if (controller.tabsOpen) closeFromIndex = -1
    }
    val activeTabIndex = controller.tabs.indexOfFirst { it.id == controller.activeId }
    // 形变锚点：开网格 = 当前页那张卡；收网格 = 被点中的那张卡（没点就是当前页）
    val anchorIndex = when {
        controller.tabsOpen -> activeTabIndex
        closeFromIndex >= 0 -> closeFromIndex
        else -> activeTabIndex
    }
    // 收起时被点中的卡片 id（让那张卡直接隐去，避免与放大中的网页重叠）
    val sourceCardId = if (!controller.tabsOpen && closeFromIndex >= 0) {
        controller.tabs.getOrNull(closeFromIndex)?.id ?: 0L
    } else {
        0L
    }
    // 卡片上报的**实测**矩形（根坐标）：整页形变的落点以它为准。
    // 只按常量推算的话，差一点点都会在落位那一瞬间"跳"到正确位置（用户点名）。
    val cardRects = remember { mutableStateMapOf<Long, Rect>() }

    // 本页根容器在根坐标里的位置（把实测矩形换算成页面层的局部坐标用）
    val rootPos = remember { mutableStateOf(Offset.Zero) }
    // 形变用的裁剪窗口（逐帧新建，见 MorphClipShape 的说明）
    // **形变期间卡片完全不显形**（用户点名："看起来还是两个组件在来回交替，
    // 我只想要一个组件的无缝动画"）：网页一路不透明地飞进卡片位，落位之后
    // 才把卡片淡进来（120ms）——那一下仅仅是为了抹掉"实时网页 → 卡片缩略图"
    // 的清晰度差，肉眼读到的自始至终是同一个组件（网页自己）在形变。
    //
    // 为什么必须**等形变完全走完**再淡、而不是在最后几个百分点就淡：缓动
    // （FastOutSlowIn）会把末尾进度摊得很长，最后 8% 进度对应网页还差
    // 约 20% 没缩到位，交叉淡入的两张图比例不同，用户读到的就是
    // "快到位时突然跳一下、大小直接变成标签的大小"（用户点名）。
    // 收起时立刻归零：放大回整页的主角同样只剩网页一个。
    //
    // **判据带迟滞**（见 [gridSettled]）：跟手拖动时手指在顶端附近来回几像素，进度会在
    // 1.0 上下反复跨线，两条补间被反复重启 —— 整页与卡片的透明度来回抖，读起来就是
    // "播放器不断闪烁"（用户点名）。迟滞让这条边界只认一次。
    var gridSettled by remember { mutableStateOf(false) }
    LaunchedEffect(controller.tabsOpen, gridProgress) {
        if (!controller.tabsOpen) gridSettled = false
        else if (gridProgress >= 1f) gridSettled = true
        else if (gridProgress < GRID_SETTLE_RELEASE) gridSettled = false
    }
    val cardReveal by animateFloatAsState(
        targetValue = if (gridSettled) 1f else 0f,
        animationSpec = tween(120, easing = FastOutSlowInEasing),
        label = "tabCardReveal"
    )
    // 卡片**内容**（标题 / 域名 / 关闭按钮 / 边框）**与卡片本体同时出现**
    //（用户点名：不能等缩小完成后再冒出来）—— 图片用 120ms 快速交接，
    // 内容用 240ms 淡入 + 上浮，两者**同一帧起跑**，读作"缩小成标签的同时
    // UI 一起浮出来"。再早不行：整页还在缩、卡片被压在下面，提前交叉淡入
    // 会把"尺寸还没缩到位"暴露出来（就是之前修过的"落位跳一下"）。
    val cardChrome by animateFloatAsState(
        targetValue = if (gridSettled) 1f else 0f,
        animationSpec = tween(240, easing = FastOutSlowInEasing),
        label = "tabCardChrome"
    )

    // 页面那块 Box 的尺寸（形变映射要用）。取自根容器 —— 两者同为 fillMaxSize。
    val pageBoxSize = remember { mutableStateOf(IntSize.Zero) }
    /**
     * 把"播放器这一帧该落在哪儿"推给覆盖层（窗口级 View 树，读不到 Compose 状态）。
     *
     * 为什么落点要在 Compose 这边算：网页那套形变是"覆盖式缩放 + 窗口裁剪"
     *（见下面 graphicsLayer 里的注释），视频只是页面里的一块 —— 网页缩到卡片时，
     * 视频只占卡片的一部分、比例也跟着一起缩。播放器是另一个 View 树，拿不到那套
     * 参数，只能在这里算好喂过去。
     *
     * **形变的"起点"必须是播放器此刻真正在的那块**（页面报回来的那条，含"吸附在顶部"
     * 那条），而不是页面里那个 `<video>` 的原始矩形：页面滚上去之后播放器是**钉在顶上**的，
     * 用原始矩形当起点会让它一进网格就先跳到屏幕外的旧位置、然后消失（用户点名：
     * "它会先悬浮在标签上方再消失"）。同一个纯函数、同一份输入，两边算出来的就是同一块。
     *
     * 发布走 **SideEffect**（每次重组一次，形变动画期间逐帧都有重组）。**不要**改挂到
     * 绘制阶段：那里的调用会在绘制中途改 View 树（`layoutParams` → requestLayout），
     * 实测表现是画面闪烁、形变时有时无。
     */
    fun publishPlayerMorph() {
        controller.pageGridProgress = gridProgress
        // 播放器的不透明度**跟网页同一个值**：网页什么时候淡、播放器就什么时候淡。
        // 早先这里是"进度过半就淡完"，于是网格还在收集/展开时播放器先没了，
        // 页面里那个播放器就露出来了（用户点名）。
        controller.pageGridAlpha = if (controller.tabsOpen) 1f - cardReveal else 1f
        val origin = rootPos.value
        val size = pageBoxSize.value
        val density = pxDensity.density
        val base = controller.playerFrame
        // 播放器此刻**真正**摆在哪儿（窗口 px）：页面报回来的就是最终位置（"越过站点顶栏
        // 就钉在它下面"那条吸附规则已经在页面里算完，见 PageVideoDetector.playerTop），
        // 这里只把它折成窗口 px —— 与覆盖层**同一份输入、同一个换算**，不会各算各的
        val box = base?.let {
            Rect(
                it.left * density,
                it.top * density,
                it.right * density,
                it.bottom * density
            )
        }
        // 锚点卡片与网页形变**用同一份解析**（见 anchorCardRect）：实测优先、常量外推兜底。
        // 三个矩形**全部在窗口坐标里**（卡片取 `boundsInWindow`，播放器本来就是
        // `getLocationInWindow` 报上来的）：混用"根坐标"与"窗口坐标"会在形变时整体
        // 偏掉一个"Compose 根在窗口里的位置"。
        val anchorId = controller.tabs.getOrNull(anchorIndex)?.id ?: -1L
        val card = anchorCardRect(
            index = anchorIndex,
            measured = cardRects[anchorId],
            gridWidth = size.width.toFloat(),
            gridHeight = size.height.toFloat(),
            pageOrigin = origin,
            topInset = topInset,
            gridState = gridState,
            density = pxDensity
        )
        val morph = if (box != null && card != null) {
            morphPlayerInPage(
                progress = gridProgress,
                pageTop = with(pxDensity) { topInset.toPx() },
                gridWidth = size.width.toFloat(),
                // 页框的底边 = **WebView 的底边**（传统模式下控制栏那一截不算）：
                // 与整页形变、缩略图的裁法同一份，否则播放器会比网页偏一截
                gridHeight = size.height.toFloat() - with(pxDensity) { webBottomInset.toPx() },
                pageOrigin = origin,
                card = card,
                video = box
            )
        } else {
            null
        }
        controller.pageGridMorph = morph?.first?.toAndroidRect()
        controller.pageGridClip = morph?.second?.toAndroidRect()
        // ── 整页形变的那张映射：**原生浮层**靠它跟着网页一起飞 ──
        //
        // 首页那枚搜索卡片是 Compose 画的、不在 WebView 里（见 BrowserDock 的 plain 档）。
        // 网页缩进标签卡时它若照旧"整条坞向下滑走"，画面就读成两个图层：网页飞走了、
        // 搜索框还留在原地，最后缩略图上再冒出一个画出来的框（用户 2026-11-30 点名）。
        // 这里把同一帧的形变折成窗口坐标的仿射映射交给它（见 PageMorphMap），
        // 它就能与网页里的字标同速同缩比地落进卡片，交接处像素重合。
        //
        // **只在"真的在动"的这段时间里给值**：settle 之后（网页已淡完、卡片已亮）置 null，
        // 坞那一层才会照常退出组合 —— 留着它等于在卡片上压一层看不见的挡板，
        // 网格里点当前那张卡会被吃掉（alpha=0 并不阻止命中测试）。
        val flying = gridProgress > 0f && !(gridProgress >= 1f && cardReveal >= 1f)
        val pageMorph = if (flying) {
            val pageTopPx = with(pxDensity) { topInset.toPx() }
            pageMorphFrame(
                progress = gridProgress,
                cardWin = card,
                // 与图形层**同一份**尺寸：WebView 那块（不含底部让位）
                pageSize = Size(
                    size.width.toFloat(),
                    (size.height - pageTopPx - with(pxDensity) { webBottomInset.toPx() })
                        .coerceAtLeast(1f)
                ),
                pageOrigin = origin,
                topInsetPx = pageTopPx
            )?.toWindowMap(origin)
        } else {
            null
        }
        controller.pageMorphMap = pageMorph
        // 同一帧把新落点交给覆盖层（写值的这一步跑在绘制遍历里，覆盖层随后就按新位置摆）
        controller.publishPlayerFrame()
    }

    SideEffect { publishPlayerMorph() }

    // 页面叠层：加载动画 / 失败页 / 什么都不盖。
    //
    // 两者必须在**同一块叠层里交叉**：以前失败页在加载层下面，它的进场
    // 动画被不透明的加载层整段盖住，等加载层淡出时它早就"就位"了 ——
    // 看起来就是硬跳（用户点名：加载转失败要有无缝衔接）。现在
    // 加载 → 失败、失败点重试 → 加载，都是同中心的一淡一显。
    // 失败页优先：出错时 loading 已是 false
    //
    // 在**根容器之前**算：顶部那一截系统栏的底色也要读它（见 stripColor）
    val pageOverlay: PageOverlayState = when {
        controller.loadError != null -> PageOverlayState.Error(controller.loadError!!)
        showPageLoading -> PageOverlayState.Loading
        else -> PageOverlayState.None
    }

    val colorScheme = MaterialTheme.colorScheme
    // ── 顶部那一截系统栏（网页让位让出来的那条）：底色**跟着网页走** ──
    // 用户点名：它原来是固定的应用底色，深色网页顶上就顶着一条浅色带子，
    // 像页面被裁掉了头。现在取当前页报上来的网页底色
    //（见 BrowserController.pageBackgroundArgb —— 页面侧量的 body/html 画布色，
    // 页面自己换肤会实时再报）；量不出来（自家首页、画布透明的页面）就退回
    // 应用底色，那正是 WebView 露在页面后面的那一层，本来就该同色。
    //
    // 自家加载 / 失败叠层在场时也回应用底色：那两块整屏就是应用底色画的，
    // 带子不跟着回，顶上就留一条颜色不同的边。
    // 换色走补间：跳转 / 站点切换深浅色时是"染过去"，不是闪一下
    val stripColor by animateColorAsState(
        targetValue = if (pageOverlay == PageOverlayState.None &&
            controller.pageBackgroundArgb >= 0
        ) {
            Color(0xFF000000.toInt() or controller.pageBackgroundArgb)
        } else {
            colorScheme.background
        },
        animationSpec = tween(240, easing = FastOutSlowInEasing),
        label = "pageTopStrip"
    )
    // 系统栏图标的明暗**跟着带子走**：深色带子上留着深色图标等于看不见
    //（本应用的窗口主题固定是浅色那套，图标默认就是深色）。两种情况算"带子不在场"、
    // 交回应用默认：带子被加载 / 失败叠层顶掉（上面 stripColor 已经回应用底色），
    // 以及**标签网格盖上来**（那一层的底色是应用自己的另一档，浅色网格配浅色
    // 图标同样看不见）。只在浏览器页在场期间接管，离开这一页时还原 —— 别的页面
    // 没有这条带子
    val stripsDark = stripColor.luminance() < 0.5f && gridProgress < 0.5f
    DisposableEffect(stripsDark) {
        val bars = context.findFragmentActivity()?.window
            ?.let { WindowCompat.getInsetsController(it, it.decorView) }
        bars?.isAppearanceLightStatusBars = !stripsDark
        onDispose { bars?.isAppearanceLightStatusBars = true }
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .onGloballyPositioned {
                rootPos.value = it.boundsInWindow().topLeft
                pageBoxSize.value = it.size
            }
    ) {
        // 顶上那条带子：画在**最底层**（网页那一层随后盖上来，它自己让出了这一截，
        // 所以只在没有网页内容的地方露出来），标签网格上来时跟着一起退
        if (topInset > 0.dp) {
            Box(
                modifier = Modifier
                    .align(Alignment.TopCenter)
                    .fillMaxWidth()
                    .height(topInset)
                    .graphicsLayer { alpha = 1f - gridProgress }
                    .background(stripColor)
            )
        }
        // ── 网页内容：铺满整页（底部坞悬浮其上，不占布局高度）──
        // 展开网格时，整页**形变**成网格里当前页那张卡片：可视窗口、缩放、
        // 圆角（0 → 卡片圆角）沿 380ms 同一条时间线插值；落位后卡片 UI 才淡入，
        // 网页在同一刻淡出，交接处像素一致。点卡片收网格时反向播放（那张卡片
        // 放大回整页）。形变期间整页盖在网格**之上**（zIndex）——它是飞向卡片
        // 的实体，不是被网格压暗的背景。
        Box(
            modifier = Modifier
                .fillMaxSize()
                // 抬到网格之上，直到**整页彻底淡完**才落回：落早了会被网格背景
                // 瞬间盖掉（"快到位时跳一下"的另一半原因）。两个稳态都不抬 ——
                // 网格全开时整页是隐形的，抬上去会抢走卡片的点击。
                .zIndex(
                    if (gridProgress > 0f && (gridProgress < 1f || cardReveal < 1f)) 1f else 0f
                )
                .graphicsLayer {
                    val p = gridProgress
                    if (p <= 0f) {
                        // 网格已收起：显式复位（图形层会保留上一帧的值）
                        clip = false
                        scaleX = 1f
                        scaleY = 1f
                        translationX = 0f
                        translationY = 0f
                        alpha = 1f
                        return@graphicsLayer
                    }
                    val index = anchorIndex
                    val origin = rootPos.value
                    val anchorId = controller.tabs.getOrNull(index)?.id ?: -1L
                    // 锚点卡片（**窗口坐标**）：实测优先、常量外推兜底 —— 与喂给播放器
                    // 的那一份**同一个入口**（见 anchorCardRect），两边不会各算各的
                    val cardWin = anchorCardRect(
                        index = index,
                        measured = cardRects[anchorId],
                        gridWidth = size.width,
                        gridHeight = size.height,
                        pageOrigin = origin,
                        topInset = topInset,
                        gridState = gridState,
                        density = this
                    )
                    if (cardWin == null) {
                        // 找不到来源标签页 / 页面尺寸还没测到（理论上不会发生）：原地缩小淡出兜底
                        clip = false
                        transformOrigin = TransformOrigin(0.5f, 0.2f)
                        val sc = 1f - 0.38f * p
                        scaleX = sc
                        scaleY = sc
                        translationX = 0f
                        translationY = size.height * 0.06f * p
                        alpha = if (controller.tabsOpen) (1f - 1.15f * p).coerceIn(0f, 1f) else 1f
                        return@graphicsLayer
                    }
                    // 形变的"整页"= **网页那一块**（顶部让给状态栏的那一截不算）：
                    // 缩略图拍的就是这块，两边同源，落位才对得齐
                    val pageTop = topInset.toPx()
                    // 算式只有一份（见 pageMorphFrame）：原生播放器与首页那枚搜索卡片
                    // 读的也是它，谁也不会"各算各的"
                    val frame = pageMorphFrame(
                        progress = p,
                        cardWin = cardWin,
                        // 网页那块**真实**的尺寸：底部让给控制栏的那一截不算
                        //（缩略图抓的就是这块，见 captureThumbnail）
                        pageSize = Size(
                            size.width,
                            (size.height - pageTop - webBottomInset.toPx())
                                .coerceAtLeast(1f)
                        ),
                        pageOrigin = origin,
                        topInsetPx = pageTop
                    ) ?: return@graphicsLayer
                    val s = frame.scale
                    val window = frame.window
                    // 裁剪形状**每帧新建实例**：图形层判断"要不要重算轮廓"看的是
                    // shape 实例有没有换 —— 复用同一个实例再改它的窗口/半径，
                    // 裁剪会永远停在第一帧的尺寸上（形变看着就像"没动"）。
                    shape = MorphClipShape().apply {
                        this.window = window
                        // 裁剪在缩放之前：局部半径除以 s，屏幕上才是正圆角
                        radius = TAB_CARD_CORNER.toPx() * p / s
                    }
                    clip = true
                    scaleX = s
                    scaleY = s
                    transformOrigin = TransformOrigin(0f, 0f)
                    translationX = frame.translation.x
                    translationY = frame.translation.y
                    // 展开：落位后整页淡出，把同一像素位置的卡片让出来；
                    // 收起：整页就是正在放大的主体，从第一帧起全亮
                    alpha = if (controller.tabsOpen) 1f - cardReveal else 1f
                }
        ) {
            // 顶部进度条的显隐（比 `controller.loading` **晚一拍**，见下面那处说明）
            var showLoadBar by remember { mutableStateOf(false) }
            LaunchedEffect(controller.loading, controller.activeId, controller.active.url) {
                // 自家首页不画进度条：本地页面秒开，这一下只会闪一道线（同"加载层"那条规则）
                if (controller.loading && !controller.isOnHomePage) {
                    delay(LoadBarDelayMs)
                    showLoadBar = true
                } else {
                    showLoadBar = false
                }
            }
            Column(modifier = Modifier.fillMaxSize()) {
                // weight(1f)：只占剩余高度（用 fillMaxSize 会按整列高度撑开，
                // 把内容顶出可视区）。[animatedBottomInset] 作为底部留白，
                // 网页内容收在控制栏上方，不被坞遮住。
                // 网页内容让出顶部状态栏（标签网格则铺到顶，见上面的 Grid）
                //
                // **加载进度条不在这列里**：它叠在网页最上沿（见下面那个 Box 里），
                // 占 2dp 高度会把整个 WebView 往下推 2dp，而播放器的吸附位置是按
                // WebView 的窗口位置算出来的 —— 顶上就会裂出一道 2dp 的缝
                //（用户点名："收起展开都有一两个像素的缝隙"）。
                Box(modifier = Modifier.fillMaxWidth().weight(1f).padding(top = topInset)) {
                    // 只挂容器本身（不随切换重建）：容器里放着所有标签页的
                    // WebView，当前页 VISIBLE、其余 GONE。
                    AndroidView(
                        factory = { controller.takeHost() },
                        modifier = Modifier
                            .fillMaxSize()
                            .padding(bottom = webBottomInset)
                    )

                    // 加载进度：**叠在网页最上沿**（正好落在状态栏那条带子下面），
                    // 不占布局高度 —— 这样 WebView 的窗口顶边就等于"状态栏带子的下沿"，
                    // 播放器按它算出来的吸附位置不会在顶上留缝
                    //
                    // **晚一拍才出现**（用户点名："为什么有时候回退网页会进入加载界面"）：
                    // `loading` 在 `onPageStarted` 就翻真，而回退这一趟常常是**瞬间**完成的
                    // （WebView 自己那份缓存命中 / 页面本来就还在）—— 立刻画的话，
                    // 用户看到的就是"顶上闪一下进度条"，读起来像"又加载了一遍"。
                    // Chrome 也是这么做的：加载超过一小会儿才把进度条淡进来。
                    // 真慢的加载照样看得见（延迟只有 [LoadBarDelayMs]）。
                    if (showLoadBar) {
                        LinearProgressIndicator(
                            progress = { controller.progress / 100f },
                            modifier = Modifier
                                .align(Alignment.TopCenter)
                                .fillMaxWidth()
                                .height(2.dp),
                            strokeCap = StrokeCap.Butt
                        )
                    }

                    // 滑动手势的实时提示（边缘箭头 / 顶部刷新圈）
                    SwipeHints(controller)

                    // 无痕标记：**只在无痕模式且停在自家首页时**出现。
                    // 浏览任意网页时不再常驻 —— 它属于首页的一部分（用户点名），
                    // 网页里飘一个标记既挡内容、也让人以为每个页面都挂着这个提示
                    if (controller.incognitoMode && controller.isHomePage) {
                        IncognitoBadge(
                            modifier = Modifier
                                .align(Alignment.TopCenter)
                                .padding(top = 8.dp)
                        )
                    }

                    // 页面叠层：加载动画 / 失败页 / 什么都不盖（定义在根容器之前，
                    // 顶带子也要读它 —— 见 stripColor）。
                    // 主文档加载失败：**整页换成自家的失败页**（铺满整块网页区域、
                    // 用不透明底色盖住 WebView，见 PageErrorView）
                    AnimatedContent(
                        targetState = pageOverlay,
                        modifier = Modifier.fillMaxSize(),
                        transitionSpec = {
                            // 只做交叉淡入淡出、两态都铺满同色底：交叉区看不到底色突变，
                            // 读起来是"弧消散、失败页浮现"
                            fadeIn(tween(280)) togetherWith fadeOut(tween(200))
                        },
                        label = "pageOverlay"
                    ) { state ->
                        when (state) {
                            PageOverlayState.Loading -> PageLoadingGlyph()
                            is PageOverlayState.Error -> PageErrorView(
                                message = state.message,
                                onRetry = { controller.reload() },
                                onHome = { controller.loadHome() }
                            )
                            PageOverlayState.None -> Spacer(Modifier.fillMaxSize())
                        }
                    }
                }
            }
        }

        // ── 标签页网格（覆盖在网页之上；网格开着时底部坞会淡出）──
        if (gridProgress > 0f) {
            TabGrid(
                controller = controller,
                onExitBrowser = onExitBrowser,
                onWindowModeChange = { incognito -> switchWindowMode(incognito) },
                progress = gridProgress,
                reveal = cardReveal,
                chrome = cardChrome,
                topInset = topInset,
                pageBottomInset = webBottomInset,
                gridState = gridState,
                // 收起网格时被点中的那张卡：整页正从它的位置放大，卡片直接隐去
                sourceCardId = sourceCardId,
                onSelectTab = { id ->
                    // 记住点中的是哪一格：关闭动画从它的位置放大回整页
                    closeFromIndex = controller.tabs.indexOfFirst { it.id == id }
                    controller.selectTab(id)
                    controller.closeTabs()
                },
                onNewTab = {
                    // 新建按钮不再是网格里的一格，形变就落在"新标签页自己那张卡"
                    // 的位置上（closeFromIndex 留空 → 锚点自动取当前页那张卡）
                    controller.newTab()
                    controller.closeTabs()
                },
                onCardBounds = { id, rect -> cardRects[id] = rect },
                modifier = Modifier.fillMaxSize()
            )
        }
    }
}

// ─── 滑动手势提示 ───

/**
 * 手势进行中的实时反馈（状态由 [SwipeHost] 写在控制器上）：
 * - 横向滑动：手指去向一侧出现圆形箭头徽标 + 边缘渐变色带，进度控制出现程度；
 * - 下拉：顶部滑出刷新指示器（见 [PullRefreshIndicator]），满环表示「松手重载」。
 *
 * 抬手后控制器把进度清零，这里的动画负责把提示丝滑收回（方向缓存到完全淡出，
 * 不会在回落动画播完前突然换边）。
 */
@Composable
private fun SwipeHints(controller: BrowserController) {
    val colorScheme = MaterialTheme.colorScheme
    val navProgress by animateFloatAsState(
        targetValue = controller.swipeNavProgress,
        animationSpec = tween(160, easing = FastOutSlowInEasing),
        label = "swipeNavHint"
    )
    var navDir by remember { mutableStateOf(BrowserController.SwipeNav.None) }
    if (controller.swipeNav != BrowserController.SwipeNav.None) navDir = controller.swipeNav
    Box(modifier = Modifier.fillMaxSize()) {
        if (navProgress > 0.01f && navDir != BrowserController.SwipeNav.None) {
            // 提示贴在**新页面滑来的那一侧**（与系统返回手势同直觉）：
            // 向左滑 = 前进，页面从右滑入 → 提示在右缘；向右滑 = 后退 → 左缘。
            val forward = navDir == BrowserController.SwipeNav.Forward
            val edge = if (forward) Alignment.CenterEnd else Alignment.CenterStart
            val bandColors = if (forward) {
                listOf(Color.Transparent, colorScheme.primary.copy(alpha = 0.22f))
            } else {
                listOf(colorScheme.primary.copy(alpha = 0.22f), Color.Transparent)
            }
            Box(
                modifier = Modifier
                    .matchParentSize()
                    .graphicsLayer { alpha = navProgress }
            ) {
                Box(
                    modifier = Modifier
                        .align(edge)
                        .fillMaxHeight()
                        .width(72.dp)
                        .background(Brush.horizontalGradient(bandColors))
                )
                Surface(
                    modifier = Modifier
                        .align(edge)
                        .padding(horizontal = 26.dp)
                        .size(46.dp)
                        .graphicsLayer {
                            val s = 0.7f + 0.3f * navProgress
                            scaleX = s
                            scaleY = s
                        },
                    shape = CircleShape,
                    color = colorScheme.surfaceContainerHigh.copy(alpha = 0.96f),
                    border = BorderStroke(1.dp, colorScheme.outlineVariant),
                    shadowElevation = 0.dp
                ) {
                    Box(contentAlignment = Alignment.Center) {
                        Icon(
                            if (forward) Icons.AutoMirrored.Outlined.ArrowForward
                            else Icons.AutoMirrored.Outlined.ArrowBack,
                            contentDescription = null,
                            modifier = Modifier.size(21.dp),
                            tint = colorScheme.onSurface
                        )
                    }
                }
            }
        }

        // 下拉刷新指示器：**常驻在场**（空闲时整块 alpha 为 0）。
        // 由外部 if 决定生死的话，退场动画会在第一帧就被抹掉 ——
        // 「松手 → 旋转 → 收尾」必须是一条连续动画。
        PullRefreshIndicator(
            pull = controller.pullProgress,
            refreshing = controller.pullRefreshing,
            modifier = Modifier
                .align(Alignment.TopCenter)
                .padding(top = 10.dp)
                .size(44.dp)
        )
    }
}

// ─── 下拉刷新指示器 ───

/**
 * 下拉刷新指示器。
 *
 * 全程由**同一个量**（[deploy]）驱动，所以不存在「换图标」这件事：
 *
 *  1. 跟手下拉：弧从右上角逆时针「长」出来，长满（[PullRefreshGlyph.RING_DONE]）之后
 *     弧尾的箭头从零尺寸展开；
 *  2. 松开到位：整枚图标匀速旋转，直到页面加载结束；
 *  3. 收尾：弧收回 + 上移 + 淡出，全程都在场，不会被硬切。
 *
 * 上一版是在 `pull >= 0.99` 时整块**换成**一个静态的 `Icons.Refresh`，
 * 弧与箭头在两帧之间交接 —— 这就是「突然变成刷新图标」的来源。
 */
@Composable
private fun PullRefreshIndicator(
    pull: Float,
    refreshing: Boolean,
    modifier: Modifier = Modifier
) {
    val colorScheme = MaterialTheme.colorScheme

    // 形变进度：下拉时跟随手指（短 tween 只做平滑），刷新期间钉在 1（环不缩回去）
    val deploy by animateFloatAsState(
        targetValue = if (refreshing) 1f else pull.coerceIn(0f, 1f),
        animationSpec = tween(
            durationMillis = if (refreshing) 200 else 120,
            easing = FastOutSlowInEasing
        ),
        label = "pullDeploy"
    )
    // 到位才染主色，但颜色随进度**连续**过渡（不是到点才跳过去）
    val accent = if (refreshing) 1f else PullRefreshGlyph.accent(deploy)

    // 刷新中匀速旋转。它比 refreshing **多活一拍**：刷新结束的那一刻指示器
    // 还在淡出，此刻立即停转会在 alpha 还满的那一帧看到角度回跳。
    var spinning by remember { mutableStateOf(false) }
    LaunchedEffect(refreshing) {
        if (refreshing) {
            spinning = true
        } else if (spinning) {
            delay(240)
            spinning = false
        }
    }
    // 只有真正在转的时候才建这条无限动画：常驻的话，指示器整块 alpha 为 0 时
    // 也每帧都在转 —— 应用从此进不了空闲（性能）
    val spin = if (spinning) {
        rememberInfiniteTransition(label = "pullSpin").animateFloat(
            initialValue = 0f,
            targetValue = 360f,
            animationSpec = infiniteRepeatable(tween(900, easing = LinearEasing)),
            label = "pullSpinAngle"
        )
    } else {
        null
    }

    Surface(
        modifier = modifier.graphicsLayer {
            // 空闲时整块隐去；下拉过程中随进度淡入，并从上方落到本位
            alpha = if (refreshing) 1f else PullRefreshGlyph.alpha(deploy)
            translationY = (deploy - 1f) * 30.dp.toPx()
            val s = 0.88f + 0.12f * (deploy * 2f).coerceIn(0f, 1f)
            scaleX = s
            scaleY = s
        },
        shape = CircleShape,
        color = colorScheme.surfaceContainerHigh.copy(alpha = 0.96f),
        border = BorderStroke(
            1.dp,
            lerp(
                colorScheme.outlineVariant,
                colorScheme.primary.copy(alpha = 0.55f),
                accent
            )
        ),
        shadowElevation = 0.dp
    ) {
        Canvas(
            modifier = Modifier
                .fillMaxSize()
                .padding(12.dp)
                // 旋转只作用在图形上（下面那圈容器是对称的，转不转一样）
                .graphicsLayer { if (spinning) rotationZ = spin?.value ?: 0f }
        ) {
            val strokePx = 2.6.dp.toPx()
            val radius = size.minDimension / 2f - strokePx / 2f
            val center = Offset(size.width / 2f, size.height / 2f)
            val tint = lerp(colorScheme.outlineVariant, colorScheme.primary, accent)

            // 弧：尾端钉在右上，随进度向逆时针长出来
            val arc = PullRefreshGlyph.arc(deploy)
            if (arc.sweepDeg > 0.6f) {
                drawArc(
                    color = tint,
                    startAngle = arc.startDeg,
                    sweepAngle = arc.sweepDeg,
                    useCenter = false,
                    topLeft = Offset(center.x - radius, center.y - radius),
                    size = Size(radius * 2f, radius * 2f),
                    style = Stroke(width = strokePx, cap = StrokeCap.Round)
                )
            }

            // 弧尾的箭头：尺寸从 0 长大的三角 —— 是「展开」，不是「换上一个图标」
            PullRefreshGlyph.head(deploy, radius)?.let { head ->
                val apex = Offset(center.x + head.apex.x, center.y + head.apex.y)
                val baseA = Offset(center.x + head.baseA.x, center.y + head.baseA.y)
                val baseB = Offset(center.x + head.baseB.x, center.y + head.baseB.y)
                drawPath(
                    path = Path().apply {
                        moveTo(apex.x, apex.y)
                        lineTo(baseA.x, baseA.y)
                        lineTo(baseB.x, baseB.y)
                        close()
                    },
                    color = tint
                )
            }
        }
    }
}

// ─── 标签页网格 ───

/**
 * 标签页网格。
 *
 * 卡片是 2 列网格；**「新建标签」永远排在最后一个标签页之后**，用虚线边框
 * 与普通卡片区分，但尺寸与圆角完全一致。
 *
 * 入场：**当前页那张卡片不参与滑入** —— 整页形变（见 BrowserScreen 的
 * graphicsLayer）落到它的位置后它才淡入（[reveal]）；其他标签页从四面八方
 * （不同方向的偏移）滑入就位，错开一点时间读起来更有层次感。
 */
@Composable
private fun TabGrid(
    controller: BrowserController,
    onExitBrowser: () -> Unit,
    onWindowModeChange: (Boolean) -> Unit,
    progress: Float,
    reveal: Float,
    /** 卡片内容的出现进度（比图片晚半步，见 BrowserScreen 的 cardChrome）。 */
    chrome: Float,
    /** 顶部状态栏高度：网格铺到顶，顶部渐变要盖过这一截。 */
    topInset: Dp,
    /**
     * 网页**底部让出**的那一截（传统模式下控制栏 + 导航栏；现代 / 首页是 0）。
     *
     * 首页那张卡的预览要按"网页真实尺寸"排一遍：漏掉它，预览的取景会比缩略图的
     * `ContentScale.Crop` 高一截，落位瞬间画面会整体错位一次
     *（用户 2026-11-30："缩小动画播放完成后，标签页里的网页画面会向下跳一下"）。
     */
    pageBottomInset: Dp,
    gridState: LazyGridState,
    sourceCardId: Long,
    onSelectTab: (Long) -> Unit,
    onNewTab: () -> Unit,
    /** 卡片上报的**实测**矩形（根坐标）：整页形变的落点以它为准。 */
    onCardBounds: (Long, Rect) -> Unit,
    modifier: Modifier
) {
    val colorScheme = MaterialTheme.colorScheme
    val navBottom = WindowInsets.navigationBars.asPaddingValues().calculateBottomPadding()
    val lightTheme = colorScheme.background.luminance() > 0.5f
    // 网格底色比页面底色**再深一档**：标签栏和网页是两个层次，同色会糊成
    // 一片（用户点名）。向黑压一档、保留主题色相 —— 深色主题压得重一些，
    // 浅色主题轻一些（浅色下压太多会显脏）。
    // **无痕模式**再换一档偏紫的"夜深"色：一眼看出这不是普通窗口（用户点名）。
    val backdrop = if (controller.incognitoMode) {
        // 无痕：往**深靛**方向压，不往粉紫方向走 —— 浅色主题下压得太浅会泛粉红
        //（用户报的"进入标签页就泛红"）
        lerp(
            colorScheme.background,
            INCOGNITO_TINT,
            if (lightTheme) 0.34f else 0.45f
        )
    } else {
        lerp(colorScheme.background, Color.Black, if (lightTheme) 0.10f else 0.28f)
    }
    // 顶部浮条的位置：状态栏下沿留 [TAB_GRID_HEADER_GAP]，下面才是网格的起排线
    val headerTop = topInset + TAB_GRID_HEADER_GAP
    val contentTop = headerTop + TAB_GRID_HEADER
    // 「全部删除」的**两段式**展开态（第一次点先长开、露文字；第二次点才真删）。
    // 提到这一层是因为它还有一个**外部读者**：网格里任何一处按下都把它收回一级
    //（用户点名："点击后，然后用户没选择点击，点击了其他区域它应该恢复为一级状态"）。
    var wipeArmed by remember { mutableStateOf(false) }
    LaunchedEffect(controller.tabsOpen) { if (!controller.tabsOpen) wipeArmed = false }
    /** 「全部删除」那一段在**窗口坐标**里的位置：按下时用它判断这一下是不是点在它自己身上。 */
    var wipeSlot by remember { mutableStateOf<Rect?>(null) }
    /** 整个网格在窗口坐标里的原点（把手指位置换算到窗口坐标去比 [wipeSlot]）。 */
    var gridOrigin by remember { mutableStateOf(Offset.Zero) }
    // 需要知道自己铺了多大：首页那张卡要按"整页"的尺寸重画一遍预览
    //（见 HomePreview —— 与整页形变用同一套缩放裁法，落位那一刻才对得齐）
    BoxWithConstraints(
        modifier = modifier
            .graphicsLayer { alpha = progress }
            .background(backdrop)
            .onGloballyPositioned { gridOrigin = it.boundsInWindow().topLeft }
            // 网格里**任何一处按下**（除了「全部删除」自己）都把它的展开态收回去。
            //
            // 为什么挂在根上、且走 `Initial` 这一趟：`Initial` 是**从父到子**先过一遍，
            // 所以这里能在卡片/按钮拿到这一下**之前**把状态复位 —— 而它**不消费**事件，
            // 卡片照样能选中、别处的按钮照样能按。只有「全部删除」自己那一下要放过：
            // 那一枚的两种状态共用同一次点击（第二次点才真删），收回去就永远删不掉。
            .pointerInput(Unit) {
                awaitPointerEventScope {
                    while (true) {
                        val event = awaitPointerEvent(PointerEventPass.Initial)
                        val change = event.changes.firstOrNull() ?: continue
                        if (!change.pressed || change.previousPressed) continue
                        val slot = wipeSlot ?: continue
                        if (!slot.contains(change.position + gridOrigin)) wipeArmed = false
                    }
                }
            }
    ) {
        val pageWidth = maxWidth
        // 预览要按**网页那一块**（WebView）的真实尺寸排：底部让位不算
        val pageHeight = (maxHeight - topInset - pageBottomInset).coerceAtLeast(1.dp)

        // 进来时把**当前标签**那张卡完整露出来。
        //
        // 标签多起来之后当前页可能排在视口下方（"要往下滚才能看全"），不滚一下
        // 用户就看不到自己正在看的那一页（用户点名）。
        //
        // 用**瞬时**滚动而不是动画：这一刻网格还在淡入（progress 从 0 起），位移
        // 根本看不见；而整页形变正要落到这张卡上 —— 卡片自己还在滑的话，落点
        // 会一路追着跑。先把位置摆定，形变再落上去。
        LaunchedEffect(controller.tabsOpen) {
            if (!controller.tabsOpen) return@LaunchedEffect
            val index = controller.tabs.indexOfFirst { it.id == controller.activeId }
            if (index < 0) return@LaunchedEffect
            // 等一帧：这个副作用跑在"网格刚开始组合"的那一帧上，布局还没跑，
            // 此刻读 layoutInfo 拿到的是上一轮的量法
            withFrameNanos { }
            val info = gridState.layoutInfo
            if (info.totalItemsCount == 0) return@LaunchedEffect
            val item = info.visibleItemsInfo.firstOrNull { it.index == index }
            if (item == null) {
                // 整张卡都在视口外（没被组合出来）：滚到它，让它完整落进视口
                gridState.scrollToItem(index)
            } else {
                // 已经在视口里、只是被下缘切掉一截：只补被切掉的那点，别整屏跳。
                // viewportEndOffset 已经把底部留白（新建按钮那一带）算在外了
                val overflow = item.offset.y + item.size.height - info.viewportEndOffset
                if (overflow > 0) gridState.scrollBy(overflow.toFloat())
            }
        }
        // 网格**铺满整块**（含状态栏那一截）：卡片能滚到状态栏底下，顶部有落影
        // 渐变收边；滑块与关闭按钮浮在它上面（见下面的浮条），不伸进状态栏
        LazyVerticalGrid(
            columns = GridCells.Fixed(TAB_GRID_COLUMNS),
            state = gridState,
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(
                start = TAB_GRID_PAD_H,
                end = TAB_GRID_PAD_H,
                // 顶上给浮条让位（浮条本身 + 一点呼吸）
                top = contentTop + TAB_GRID_PAD_TOP,
                // 底部多让一截：新建按钮悬浮在这一带
                bottom = navBottom + TAB_NEW_TAB_RESERVE
            ),
            horizontalArrangement = Arrangement.spacedBy(TAB_GRID_GAP),
            verticalArrangement = Arrangement.spacedBy(TAB_GRID_GAP)
        ) {
            itemsIndexed(controller.tabs, key = { _, tab -> tab.id }) { index, tab ->
                TabCard(
                    tab = tab,
                    index = index,
                    active = tab.id == controller.activeId,
                    reveal = reveal,
                    hidden = tab.id == sourceCardId,
                    gridProgress = progress,
                    entering = controller.tabsOpen,
                    chrome = chrome,
                    onBounds = { rect -> onCardBounds(tab.id, rect) },
                    onSelect = { onSelectTab(tab.id) },
                    onClose = { controller.closeTab(tab.id) },
                    // 增删标签的动画：新卡片淡入、被删的卡片淡出、其余卡片
                    // **平滑挪到新位置**（用户点名：不加的话剩下的一起"跳"）
                    pageWidth = pageWidth,
                    pageHeight = pageHeight,
                    // 首页那张卡里的搜索框：真卡片的版式要画谁的那枚引擎徽标
                    engineKey = controller.engine.key,
                    // 首页字标在页面里的中心线（App 实测下发的 CSS px，见
                    // BrowserController.setHomeBrandCenter）。没下发时按同一条式子反推：
                    // 卡片顶边 = 屏幕中线 − 半卡高，屏幕中线折成页面坐标要减半个状态栏
                    //（网页顶边在状态栏下沿）—— 预览必须与真页面落在同一条线上，
                    // 否则形变落位那一刻会"跳一下"
                    brandY = if (controller.homeBrandCenterCss > 0) {
                        controller.homeBrandCenterCss.dp
                    } else {
                        (pageHeight / 2 - topInset / 2 -
                            SEARCH_BOX_HEIGHT / 2 - HOME_BRAND_GAP).coerceAtLeast(0.dp)
                    },
                    modifier = Modifier.animateItem(
                        fadeInSpec = tween(220, easing = FastOutSlowInEasing),
                        placementSpec = tween(260, easing = FastOutSlowInEasing),
                        fadeOutSpec = tween(160, easing = FastOutSlowInEasing)
                    )
                )
            }
        }

        // 顶部：状态栏一带的落影渐变（网格铺到顶之后，内容从状态栏底下透出来
        // 时有自然的收边，状态栏图标也压得住）。
        // **向下扩得更远、也更重**（用户点名）：中段就压到接近全实，卡片滚到
        // 状态栏底下时有一个明确的层次，而不是薄薄一层就没了。
        //
        // 画在**浮条之前**（见下面的顺序）：浮条与关闭按钮要压在影之上 —— 反过来
        // 的话这一条会盖住它们，滑块和关闭按钮就"蒙了一层灰"（用户点名）。
        // 网格 → 上下落影 → 浮条 → 新建按钮，就是这一屏的层次
        Box(
            modifier = Modifier
                .align(Alignment.TopCenter)
                .fillMaxWidth()
                .height(topInset + TAB_GRID_TOP_SHADE)
                .background(
                    Brush.verticalGradient(
                        0f to backdrop,
                        0.34f to backdrop.copy(alpha = 0.88f),
                        0.66f to backdrop.copy(alpha = 0.48f),
                        1f to Color.Transparent
                    )
                )
        )

        // 底部：**从底向上延伸**的渐变（卡片滚到底部时淡出在它下面；
        // 新建按钮也坐落在这一条更实的底上）。
        //
        // 上一版从 0 直接跳到 0.78，等于在起始处划了一条"边"——看着像一条色带
        // 而不是影。现在把起手放平缓（0.28 → 0.55），再往后才收实（用户：
        // 让上下两条影看起来更自然一些）。
        Box(
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .fillMaxWidth()
                .height(navBottom + TAB_NEW_TAB_RESERVE + TAB_GRID_BOTTOM_SHADE)
                .background(
                    Brush.verticalGradient(
                        0f to Color.Transparent,
                        0.30f to backdrop.copy(alpha = 0.55f),
                        0.68f to backdrop.copy(alpha = 0.90f),
                        1f to backdrop
                    )
                )
        )

        // 顶部浮条（窗口模式滑块）：画在落影**之后**，因此始终压在影之上
        //（影只压网格）。这一行本身不带底色 —— 滑块自己那层外壳保留；
        // 左右留边 + 下移的状态栏间距保留：不贴边、不伸进状态栏。
        //
        // **右上角那枚 ✕ 已挪走**（用户点名）：返回（收起网格）挪到底部那一排、
        // 「新建标签」的左侧，与"全部删除"同排 —— 网格的两件收尾动作都在手边。
        Box(
            modifier = Modifier
                .align(Alignment.TopCenter)
                .padding(horizontal = TAB_GRID_HEADER_SIDE)
                .padding(top = headerTop)
                .fillMaxWidth()
                .height(TAB_GRID_HEADER)
        ) {
            // 窗口模式滑块：居中
            WindowModeSwitch(
                incognito = controller.incognitoMode,
                onSelect = onWindowModeChange,
                modifier = Modifier.align(Alignment.Center)
            )
        }

        // ── 底部那一排：返回 · 新建标签 · 全部删除 ──
        // 用户口径（这一版）：返回 / 全部删除**只留图标**——不铺底色、不裁胶囊、
        // 连水波纹也不要，按下去只看得见**图标自己那一下缩放**；两枚不再贴屏幕最边，
        // 而是**居中在左右两侧**——底部一排按左右等宽三段（左·中·右）排布，
        // 每枚按钮都居中在自己那一段里，与中间「新建标签」拉开距离（用户点名：
        // 左右间距加大、居中在两侧、别靠边）。两枚图标也一并放大（用户点名）。
        // 「新建标签」保持原样：它是这一排唯一一枚"按钮"，仍是带渐变底的圆角胶囊。
        // 「全部删除」仍是**两段式**：第一次点先横向长开、露出文字（防误触），
        // 再点一次才真删；删光之后**仍留在标签页**。
        //
        // 出场**与底部控制栏的消失同一条时间线**：坞滑走的这两百多毫秒里
        // 它们就从下方浮上来（不是等卡片内容那一拍才出现）。
        val newTabAppear = (progress / 0.55f).coerceIn(0f, 1f)
        // 全部删除的"展开"状态（`wipeArmed`）在 [TabGrid] 顶上声明：网格里点别处要把它收回一级
        val wipeExtra by animateDpAsState(
            targetValue = if (wipeArmed) TAB_GRID_WIPE_EXPAND else 0.dp,
            animationSpec = tween(240, easing = FastOutSlowInEasing),
            label = "tabGridWipeWidth"
        )
        Box(
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .padding(horizontal = TAB_GRID_PAD_H)
                .padding(bottom = navBottom + 6.dp)
                .fillMaxWidth()
                .graphicsLayer {
                    alpha = newTabAppear
                    translationY = (1f - newTabAppear) * 18.dp.toPx()
                }
        ) {
            // 左右等宽三段（左 · 中 · 右）：每枚按钮都**居中在自己那一段里**——
            // 返回居左段正中、新建标签居中段正中、全部删除居右段正中。这样两枚
            // 幽灵按钮既不贴屏幕最边（左右间距自然加大），又严格左右对称。
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically
            ) {
                // 返回：收起网格（同系统返回键 / 点卡片之外的那一下），居左段正中
                Box(Modifier.weight(1f), contentAlignment = Alignment.Center) {
                    TabGridGhostButton(
                        contentDescription = stringResource(R.string.browser_tabs_back),
                        onClick = { controller.closeTabs() }
                    ) {
                        // 重新画过的那枚返回箭头（见 [LerxuBackArrow]）
                        Icon(
                            LerxuBackArrow,
                            contentDescription = null,
                            modifier = Modifier.size(26.dp),
                            tint = colorScheme.onSurface
                        )
                    }
                }
                // 新建标签：居中段正中。图标比 Material 自带的 Add 粗一档、也大一点（用户点名）
                Box(Modifier.weight(1f), contentAlignment = Alignment.Center) {
                    TabGridBarButton(
                        contentDescription = stringResource(R.string.browser_new_tab),
                        width = TAB_GRID_NEW_TAB_WIDTH,
                        onClick = onNewTab
                    ) {
                        BoldPlus(
                            size = 22.dp,
                            stroke = 2.8.dp,
                            color = colorScheme.onSurface
                        )
                    }
                }
                // 全部删除：两段式（先展开、再执行），居右段正中
                Box(Modifier.weight(1f), contentAlignment = Alignment.Center) {
                    TabGridGhostButton(
                        contentDescription = stringResource(R.string.browser_tabs_close_all),
                        width = TAB_GRID_WIPE_WIDTH + wipeExtra,
                        // 把这一枚的**实测位置**报上去（窗口坐标）：网格里那只看门狗靠它
                        // 区分"点在它自己身上"与"点了别处"（见 [TabGrid] 根上那个 pointerInput）
                        modifier = Modifier.onGloballyPositioned {
                            wipeSlot = it.boundsInWindow()
                        },
                        onClick = {
                            if (wipeArmed) {
                                wipeArmed = false
                                controller.closeAllTabs()
                            } else {
                                wipeArmed = true
                            }
                        }
                    ) {
                        Icon(
                            Icons.Outlined.DeleteOutline,
                            contentDescription = null,
                            modifier = Modifier.size(24.dp),
                            tint = colorScheme.onSurface
                        )
                        // 展开出来的文字：**与宽度同一条 240ms 时间线**淡入（宽度归零时
                        // 它已经贴到 0，不会在没长开的时候露出来）
                        if (wipeExtra > 0.dp) {
                            Spacer(Modifier.width(6.dp))
                            Text(
                                stringResource(R.string.browser_tabs_close_all),
                                fontSize = 13.sp,
                                fontWeight = FontWeight.Medium,
                                maxLines = 1,
                                color = colorScheme.onSurface,
                                modifier = Modifier.graphicsLayer {
                                    alpha = (wipeExtra / TAB_GRID_WIPE_EXPAND).coerceIn(0f, 1f)
                                }
                            )
                        }
                    }
                }
            }
        }
    }
}

/**
 * 标签网格底部那一排里的一枚按钮：与「新建标签」同一套用料（`TAB_NEW_TAB_HEIGHT`
 * 高的圆角胶囊 + 自下而上淡出的渐变底）。宽度固定（[width] 给了就按它），内容
 * 居中 —— 「全部删除」的展开就是这个宽度在 240ms 里连续长出来。
 */
@Composable
private fun TabGridBarButton(
    contentDescription: String,
    onClick: () -> Unit,
    width: Dp = TAB_GRID_BAR_BUTTON,
    modifier: Modifier = Modifier,
    content: @Composable () -> Unit
) {
    val colorScheme = MaterialTheme.colorScheme
    Row(
        modifier = modifier
            .width(width)
            .height(TAB_NEW_TAB_HEIGHT)
            .clip(RoundedCornerShape(TAB_NEW_TAB_HEIGHT / 2))
            // 渐变但**不留全透明的头**：上一版从全透明起，按钮上半截像被
            // 渐变糊掉了一样（用户报"被渐变遮挡"）。现在是一枚实心的圆角
            // 渐变胶囊：上浅下深，与下载器底部那条渐变的用料一致。
            .background(
                Brush.verticalGradient(
                    0f to colorScheme.background.copy(alpha = 0.78f),
                    1f to colorScheme.background
                )
            )
            .clickable(onClick = onClick)
            .semantics { this.contentDescription = contentDescription },
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.Center
    ) {
        content()
    }
}

/**
 * 底部那一排里的**幽灵按钮**（返回 / 全部删除，用户点名："只显示图标，不应该显示背景，
 * 点击后也只是图标反馈、也不应该有背景"）。
 *
 * 所以这一枚身上**什么都不画**：不裁胶囊、不铺底色、连 Material 的水波纹都不要
 * （`indication = null`）—— 按下去的反馈只有**图标自己那一下缩放**（与播放器上那几枚
 * `PlayerIconButton`、「更多功能」宫格同一套手感）。命中区仍是 [width] × `TAB_NEW_TAB_HEIGHT`
 * 的一整块（那是点击区，不是容器）：比图标本身大一圈，点得到、又看不出来。
 *
 * 「全部删除」的展开复用同一枚：宽度在 240ms 里连续长出来，图标与文字始终居中 ——
 * 长开的只是一段**空白**，正好把两端的按钮留在原处不互相挤。
 */
@Composable
private fun TabGridGhostButton(
    contentDescription: String,
    onClick: () -> Unit,
    width: Dp = TAB_GRID_BAR_BUTTON,
    modifier: Modifier = Modifier,
    content: @Composable () -> Unit
) {
    val interaction = remember { MutableInteractionSource() }
    val pressed by interaction.collectIsPressedAsState()
    val scale by animateFloatAsState(
        targetValue = if (pressed) 0.84f else 1f,
        animationSpec = spring(dampingRatio = 0.45f, stiffness = 900f),
        label = "tabGridGhostPress"
    )
    Row(
        modifier = modifier
            .width(width)
            .height(TAB_NEW_TAB_HEIGHT)
            .clickable(interactionSource = interaction, indication = null, onClick = onClick)
            .semantics { this.contentDescription = contentDescription },
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.Center
    ) {
        Row(
            modifier = Modifier.graphicsLayer {
                scaleX = scale
                scaleY = scale
            },
            verticalAlignment = Alignment.CenterVertically
        ) {
            content()
        }
    }
}

/**
 * 标签网格底部那枚**返回**图标：**重新画过**，不再用 Material 那枚实心 `ArrowBack`。
 *
 * 设计取"细杆 + 圆头 + 收一点的箭羽"这一版：24 格画布、箭杆从 19.4 拉到 5.0、
 * 箭羽在左侧合成尖，张开约 **78°**（Material 是 90°，收一点读起来更利落），
 * 描边 2.1 圆头圆角 —— 与整机其它自绘图标（播放器那几枚、坞里的加号）同一条笔法，
 * 着色交给 `Icon(tint = …)` 统一给（透明度之外的 RGB 全部替换）。
 *
 * 设置弹窗左上角那枚返回也用它：同一个"退回去"的符号，整机只有一种画法。
 */
internal val LerxuBackArrow: ImageVector by lazy {
    ImageVector.Builder(
        name = "LerxuBackArrow",
        defaultWidth = 24.dp,
        defaultHeight = 24.dp,
        viewportWidth = 24f,
        viewportHeight = 24f
    ).apply {
        addPath(
            pathData = addPathNodes(
                "M19.4 12 H5.0 M11.5 5.5 L5.0 12 L11.5 18.5"
            ),
            stroke = SolidColor(Color.Black),
            strokeLineWidth = 2.1f,
            strokeLineCap = StrokeCap.Round,
            strokeLineJoin = StrokeJoin.Round
        )
    }.build()
}

/** 无痕模式的网格底色：**深靛**（不是粉紫 —— 浅色主题下粉紫会读成"泛红"）。 */
private val INCOGNITO_TINT = Color(0xFF3B3552)

/** 底部那一排（返回 · 新建标签 · 全部删除）的尺寸与网格底部的让位。 */
private val TAB_GRID_BAR_BUTTON = 44.dp
private val TAB_GRID_NEW_TAB_WIDTH = 96.dp
private val TAB_GRID_WIPE_WIDTH = 44.dp
/** 「全部删除」展开出来的那一段宽度（图标右侧给文字腾的位置）。 */
private val TAB_GRID_WIPE_EXPAND = 68.dp
private val TAB_NEW_TAB_HEIGHT = 40.dp

/**
 * 顶部 / 底部落影的**向下 / 向上延伸量**（叠在状态栏与新建按钮那一带之上）。
 *
 * 上一版顶 16dp / 底 18dp 都太薄：卡片滚到边上时收得不明显，看着像"刚好在
 * 那儿被切掉"而不是被一层影压住（用户点名：阴影要更重、向下扩得更远）。
 * 顶部加长到 56dp —— 它同时承担"状态栏图标压得住"这件事；
 * 底部则收回到 26dp：上一版 38dp 伸得太高，把卡片区吃掉了一截（用户点名）。
 */
private val TAB_GRID_TOP_SHADE = 56.dp
private val TAB_GRID_BOTTOM_SHADE = 26.dp
private val TAB_NEW_TAB_RESERVE = 64.dp

/** 更粗的加号：Material 自带的 Add 描边偏细，这里自己画两根圆头长条。 */
@Composable
private fun BoldPlus(size: Dp, stroke: Dp, color: Color) {
    Canvas(modifier = Modifier.size(size)) {
        val w = stroke.toPx()
        val center = this.size.minDimension / 2f
        val arm = this.size.minDimension - w
        drawLine(
            color, Offset(center - arm / 2f, center), Offset(center + arm / 2f, center),
            strokeWidth = w, cap = StrokeCap.Round
        )
        drawLine(
            color, Offset(center, center - arm / 2f), Offset(center, center + arm / 2f),
            strokeWidth = w, cap = StrokeCap.Round
        )
    }
}

/**
 * 非当前页卡片的入场进度。
 *
 * **由网格开合进度直接映射**，不是一次性的 delay 动画：后者开 / 合走的是两条
 * 互不相干的时间线（关的时候卡片根本不参与，只是跟着整层透明度消失），
 * 快速开关还会卡在半路。这里错开量从进度里"扣"出来 —— 第 [index] 张要多走
 * `index * TAB_CARD_STAGGER` 才起步，所以整段进度可正可反，来回拖都连贯。
 */
internal fun tabCardProgress(open: Float, index: Int, entering: Boolean): Float =
    if (entering) {
        // 入场：按索引错开起步（后面的稍晚一点），错开量封顶
        val delay = (index * TAB_CARD_STAGGER).coerceAtMost(TAB_CARD_MAX_DELAY)
        val span = (1f - delay).coerceAtLeast(0.2f)
        ((open - delay) / span).coerceIn(0f, 1f)
    } else {
        // 退场：**不错开、走得更快** —— 收网格时整页正从卡片位放大回来，
        // 卡片们要在前半程就利落地一起退走（按错开顺序一个个消失会让
        // "回到网页"这件事平白慢半拍）
        (open / TAB_CARD_EXIT_SPAN).coerceIn(0f, 1f)
    }

/** 相邻卡片的入场错开量（占总进度的比例）与单张最多错开多少。 */
private const val TAB_CARD_STAGGER = 0.055f
private const val TAB_CARD_MAX_DELAY = 0.33f

/** 退场占的进度比例：进度掉到这个值以下卡片就退干净了。 */
private const val TAB_CARD_EXIT_SPAN = 0.45f

/**
 * 一个标签页卡片：优先展示**页面快照**（缩略图铺满卡片，底部压一层暗色
 * 渐变托住标题与域名）；还没抓到快照时回退为图标 + 标题 + 域名。
 * 右上角关闭；**左右滑动也能关**（见下面的 `swipeToClose`）。
 *
 * 快照由控制器在页面加载完成 / 打开网格 / 切走标签页时对这些页**还可见**的
 * 那一刻抓（BrowserController.captureThumbnail）；隐藏的 WebView 画不出内容，
 * 与其软件绘制出一张灰板子，不如退回占位样式。
 *
 * 入场：当前页那张卡片**落位后才淡入**（[reveal]，整页形变到它身上）；
 * 收起时被点中的那张（[hidden]）直接隐去 —— 整页正从它的位置放大出来，
 * 两个组件不会同时在动。其他标签页的显隐由 [gridProgress] 直接驱动
 * （见 [tabCardProgress]）：轻微上浮 + 缩放 + 错开起步，**开与合是同一条
 * 时间线**，来回拖不会卡在半路。
 */
@Composable
private fun TabCard(
    tab: BrowserController.Tab,
    index: Int,
    active: Boolean,
    reveal: Float,
    hidden: Boolean,
    gridProgress: Float,
    /** 网格正在展开（true）还是收起（false）：出入场用不同的节奏。 */
    entering: Boolean,
    /** 卡片内容的出现进度（比图片晚半步，见 BrowserScreen 的 cardChrome）。 */
    chrome: Float,
    /** 上报卡片的**实测**矩形（根坐标）：整页形变落位以它为准，落位才严丝合缝。 */
    onBounds: (Rect) -> Unit,
    onSelect: () -> Unit,
    onClose: () -> Unit,
    /** "整页"的尺寸（宽 = 屏宽，高 = 屏高 − 状态栏）：首页预览要按它重画。 */
    pageWidth: Dp,
    pageHeight: Dp,
    /** 首页字标中心线在页面里的位置（CSS px）：与真页面同一条线，见 HomePreview。 */
    brandY: Dp,
    /** 首页那张卡里的搜索框要画哪枚引擎徽标（与坞里那张卡同一个 key）。 */
    engineKey: String = "",
    /** 网格项自己的动画（`animateItem`）：增删时的淡入淡出与挪位。 */
    modifier: Modifier = Modifier
) {
    val colorScheme = MaterialTheme.colorScheme
    val isCurrent = active
    val thumb = tab.thumbnail
    // 首页那张卡**不用快照**，自己画（见 [HomePreview]）；其余页照旧用快照。
    // 底色/文字取色按"有没有画面"分档，首页预览也是一张画面。
    //
    // 判定不只看 isHomePage：它由 `onPageStarted` / 恢复时写入，某些路径（新建标签
    // 后紧接着开网格）可能还没落值 —— 地址就是首页的话也算，免得漏判成一张空白卡
    val isHome = tab.isHomePage || tab.url.startsWith(BrowserController.HOME_URL)
    val hasPicture = isHome || thumb != null
    val cardShape = RoundedCornerShape(TAB_CARD_CORNER)
    val appear =
        if (isCurrent || hidden) 1f
        else tabCardProgress(gridProgress, index, entering)
    // 内容（标题 / 域名 / 关闭按钮 / 边框）的出现进度：当前页卡片跟着"落位后"
    // 的节奏浮出，其他卡片在自己入场的后半段浮出 —— 都不跟图片同一下出现
    val chromeIn = when {
        hidden -> 0f
        isCurrent -> chrome
        else -> ((appear - 0.45f) / 0.55f).coerceIn(0f, 1f)
    }

    // ── 滑动关闭 ──
    val scope = rememberCoroutineScope()
    val swipe = remember { Animatable(0f) }
    var cardWidth by remember { mutableStateOf(1f) }
    val swipeRatio = (abs(swipe.value) / cardWidth).coerceIn(0f, 1f)

    Box(
        modifier = modifier
            .aspectRatio(TAB_CARD_RATIO)
            .onGloballyPositioned {
                cardWidth = it.size.width.toFloat().coerceAtLeast(1f)
                onBounds(it.boundsInWindow())
            }
    ) {
        // 卡片底下那层"松手即关"的提示：随位移渐显（滑得越远越明确）。
        // **没在滑就整层不放**（连背景一起）—— 这是最后一道保险：只要 swipeRatio
        // 是 0，红色就绝无可能露出来（用户报过两次"标签泛红"）。
        if (swipeRatio > 0.001f) {
            Box(
                modifier = Modifier
                    .matchParentSize()
                    .clip(cardShape)
                    .background(colorScheme.errorContainer.copy(alpha = swipeRatio)),
                contentAlignment = Alignment.Center
            ) {
                Icon(
                    Icons.Outlined.Close,
                    contentDescription = null,
                    modifier = Modifier
                        .size(26.dp)
                        .graphicsLayer { alpha = swipeRatio },
                    tint = colorScheme.onErrorContainer
                )
            }
        }
        Surface(
            onClick = onSelect,
            modifier = Modifier
                .matchParentSize()
                .draggable(
                    orientation = Orientation.Horizontal,
                    state = rememberDraggableState { delta ->
                        scope.launch { swipe.snapTo(swipe.value + delta) }
                    },
                    onDragStopped = { velocity ->
                        val far = abs(swipe.value) > cardWidth * SWIPE_CLOSE_RATIO
                        val fling = abs(velocity) > SWIPE_CLOSE_VELOCITY
                        if (far || fling) {
                            val dir = if (swipe.value != 0f) sign(swipe.value)
                            else if (velocity >= 0f) 1f else -1f
                            swipe.animateTo(dir * cardWidth * 1.4f, tween(190, easing = FastOutSlowInEasing))
                            onClose()
                        } else {
                            swipe.animateTo(
                                0f,
                                spring(dampingRatio = 0.6f, stiffness = 260f)
                            )
                        }
                    }
                )
                .graphicsLayer {
                    translationX = swipe.value
                    when {
                        // 当前页卡片：整页形变落位后淡入（网页在同一刻淡出）
                        isCurrent -> alpha = reveal
                        // 收起网格时被点中的那张：整页正从它放大，直接隐去并避免背景闪动
                        hidden -> {
                            alpha = 0f
                            scaleY = 1f
                            scaleX = 1f
                        }
                        else -> {
                            // 其他标签页：入场错开（淡入 + 从下方轻浮上来 + 轻微放大），
                            // 退场不错开、更快（见 tabCardProgress）。
                            // 滑动关闭时随位移收一点，给底下的红色提示让出层次。
                            alpha = appear * (1f - 0.6f * swipeRatio)
                            val scale = 0.92f + 0.08f * appear - 0.05f * swipeRatio
                            scaleX = scale
                            scaleY = scale
                            translationY = (1f - appear) * 18.dp.toPx()
                        }
                    }
                },
            shape = cardShape,
            color = colorScheme.surfaceContainerHigh,
            contentColor = colorScheme.onSurface,
            // 选中边框也随内容浮出（不然它是整张卡上唯一"提前"出现的东西）
            border = if (active) {
                BorderStroke(2.dp, colorScheme.primary.copy(alpha = chromeIn))
            } else {
                null
            }
        ) {
        Box(modifier = Modifier.fillMaxSize()) {
            if (isHome) {
                HomePreview(
                    pageWidth = pageWidth,
                    pageHeight = pageHeight,
                    brandY = brandY,
                    engineKey = engineKey,
                    modifier = Modifier.matchParentSize()
                )
            } else if (thumb != null) {
                Image(
                    bitmap = thumb.asImageBitmap(),
                    contentDescription = null,
                    contentScale = ContentScale.Crop,
                    modifier = Modifier.matchParentSize()
                )
            } else {
                // 无缩略图时填充纯色背景，避免闪屏
                Box(
                    modifier = Modifier
                        .matchParentSize()
                        .background(colorScheme.surfaceContainerHighest)
                )
            }
            if (hasPicture) {
                // 底部压一层暗色渐变：标题在亮色画面（首页预览就是亮底）上也读得清。
                // 它属于"内容"的一部分 —— 跟标题一起浮出（图层要写在 background
                // **前面**，链上排在后面的图层管不到已经画完的底色）
                Box(
                    modifier = Modifier
                        .matchParentSize()
                        .graphicsLayer { alpha = chromeIn }
                        .background(
                            Brush.verticalGradient(
                                0.5f to Color.Transparent,
                                1f to Color.Black.copy(alpha = 0.55f)
                            )
                        )
                )
            }
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(start = 12.dp, end = 12.dp, top = 12.dp, bottom = 10.dp)
                    .graphicsLayer {
                        // 标题 / 域名：淡入 + 从下方轻浮上来
                        alpha = chromeIn
                        translationY = (1f - chromeIn) * 10.dp.toPx()
                    }
            ) {
                if (!hasPicture) {
                    Icon(
                        Icons.Outlined.Language,
                        contentDescription = null,
                        modifier = Modifier.size(18.dp),
                        tint = colorScheme.primary
                    )
                }
                Spacer(Modifier.weight(1f))
                Text(
                    TabNaming.title(
                        tab.title,
                        tab.url,
                        stringResource(R.string.browser_tab_untitled)
                    ),
                    style = MaterialTheme.typography.bodySmall,
                    fontWeight = FontWeight.Medium,
                    color = if (hasPicture) Color.White else colorScheme.onSurface,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis
                )
                val subtitle = TabNaming.subtitle(tab.url)
                if (subtitle.isNotEmpty()) {
                    Spacer(Modifier.height(2.dp))
                    Text(
                        subtitle,
                        style = MaterialTheme.typography.labelSmall,
                        color = if (hasPicture) Color.White.copy(alpha = 0.75f)
                        else colorScheme.onSurfaceVariant,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }
            }

            // 关闭：右上角、贴住顶端但不压边（原来贴在右下角偏里，很难找）
            Surface(
                onClick = onClose,
                modifier = Modifier
                    .align(Alignment.TopEnd)
                    // 再往下让一点（用户：标签卡右上角的关闭按钮向下移一点点）——
                    // 原来贴得太靠近卡片顶边，圆角处显得挤
                    .padding(top = 9.dp, end = 10.dp)
                    .size(28.dp)
                    .graphicsLayer {
                        // 关闭按钮同样随内容浮出：淡入 + 轻微放大就位
                        alpha = chromeIn
                        val pop = 0.82f + 0.18f * chromeIn
                        scaleX = pop
                        scaleY = pop
                    },
                shape = CircleShape,
                color = if (thumb != null) Color.Black.copy(alpha = 0.6f) else MaterialTheme.colorScheme.surfaceContainerHigh,
                contentColor = if (thumb != null) Color.White else MaterialTheme.colorScheme.onSurface
            ) {
                Box(contentAlignment = Alignment.Center) {
                    Icon(
                        Icons.Outlined.Close,
                        contentDescription = stringResource(R.string.browser_close_tab),
                        modifier = Modifier.size(16.dp)
                    )
                }
            }
            }
        }
    }
}

/**
 * 自家首页的卡片预览：**按首页真实版式画一张缩略图**。
 *
 * 首页是本地页面（`file:///android_asset/browser-home.html`），它的快照抓不到 ——
 * 进标签页网格时当前页的缩略图恰好缺席，那张卡就只剩一块空面板（用户点名：
 * 「在自定义首页进入标签页，首页那张标签是空白的」）。抓图这条路走不通：
 * 首页在网格形变期间正是飞向卡片的那一层，抓到的只会是形变中的画面。
 *
 * 所以这里**不抓图，直接画**：先按"整页"的尺寸（[pageWidth] × [pageHeight]）
 * 把首页排一遍，再用**与整页形变完全相同**的缩放裁法（Cover 缩放 + 居中裁剪）
 * 缩进卡片。
 *
 * 为什么非得先排后缩、而不是直接把字标画到卡片中间：形变结束的那一刻，卡片是
 * 拿这张预览顶上去接住"还在卡位上的整页"的 —— 两边尺寸对不齐，落位瞬间内容
 * 就会**突然变小 / 跳一下**（用户点名）。按页排布 + 同一套裁法，两边天然同源。
 *
 * 页面版式取自 browser-home.html：`.wrap` 是整屏、`.brand` 定位在 `--brand-y` 这条
 * 中心线上（首页由 App 按"搜索卡片顶边 − 间距"实测下发，见 [brandY]），水平居中。
 * 那两处常量若在 HTML 里改了，这里要跟着改。
 *
 * 另外还要画**那枚搜索卡片**：它不在网页里（是原生浮层，见 BrowserDock 的 plain 档），
 * 抓不到也排不出来，但用户看首页时它就在正中间 —— 少了它，这张预览读起来是"一张只有
 * 一枚 logo 的空白页"（用户 2026-11-30 点名）。它与字标共用同一条线推位置
 *（卡顶 = [brandY] + [HOME_BRAND_GAP]），尺寸 / 圆角 / 边距直接读 `AppScreen` 里那份
 * 常量（`internal`，见 SEARCH_BOX_CORNER 的说明），所以真卡片改了这里自动跟着走。
 *
 * 位置 / 尺寸算的是"真卡片该在哪、多大"，**画面本身也得是那枚卡片**：
 * 用户 2026-11-30 追问"为什么最后还是会变为只绘的，而不是原本那个"——早先那个
 * "圆点 + 灰条"的占位框位置再准，描边 / 徽标 / 提示文字都换了样子，落位交接一眼
 * 就看出"换了张脸"。所以这里按**真卡片的画法**重画一遍：同一档底色 / 描边 / 投影、
 * 真的引擎图标（同一个资源）、真的提示文字（真的排版再整体缩到 [cover]）。
 *
 * 为什么还是"画"而不是把卡片本身贴上来：标签卡是一张缩略图，原生浮层不在网页里、
 * 快照抓不到；把坞里那层卡片的 RenderNode 抓成位图试过（`GraphicsLayer.toImageBitmap`），
 * 本机拿到的是**全透明的硬件位图**，靠不住。这里的口径是"位置同源 + 画法同源"，
 * 落位那一刻看不出交接。
 */
@Composable
private fun HomePreview(
    pageWidth: Dp,
    pageHeight: Dp,
    /** 字标中心线在页面里的位置（CSS px）：与真页面 `--brand-y` 同一个值。 */
    brandY: Dp,
    /** 卡片左侧那枚引擎徽标画谁（与坞里那张卡同一个 key）。 */
    engineKey: String,
    modifier: Modifier = Modifier
) {
    val colorScheme = MaterialTheme.colorScheme
    val logoImage = rememberLerxuLogo()
    val ratio = if (logoImage != null && logoImage.height > 0) {
        logoImage.width.toFloat() / logoImage.height.toFloat()
    } else {
        1f
    }
    // 深色底下原标的深藏青会糊进背景 —— 与首页同读法：把它提亮
    val tint = if (colorScheme.background.luminance() < 0.5f) {
        ColorFilter.tint(colorScheme.onSurface)
    } else {
        null
    }
    // ── 卡片那一块要用的"真材实料" ──
    // 提示语与引擎徽标都是**真的**（同一份文案、同一张图标），只是画的时候整体按
    // [cover] 缩下去 —— 早先那句"0.4 倍下字看不清"的顾虑实测不成立：6sp 的字缩略图里
    // 本来就该是这种颗粒度，画成灰条反而一眼看出是假的
    val hint = stringResource(R.string.browser_address_hint)
    val textMeasurer = rememberTextMeasurer()
    val enginePainter = ENGINE_ICON_RES[engineKey]?.let { painterResource(it) }
    Box(
        modifier = modifier
            // 首页底色跟应用底一致（首页的 --bg 就是这个值，见 refreshHomeConfig 下发的色板）
            .background(colorScheme.background)
            // 直接算屏幕矩形再画，**不走布局/图形层**。
            //
            // 上一版是"造一个整页大小的盒子、再靠 graphicsLayer 缩放平移"：一个比
            // 卡片还大的子节点 + requiredSize + transformOrigin，链上任何一环没按
            // 预期生效，画出来就是一片空白或者只有一角有东西（用户报的正是这个）。
            // 这里改成一个坐标系里手算：形变怎么映射，这里就怎么映射，没有中间环节
            .drawBehind {
                val viewW = size.width
                val viewH = size.height
                val pageW = pageWidth.toPx()
                val pageH = pageHeight.toPx()
                if (pageW <= 0f || pageH <= 0f) return@drawBehind
                // 覆盖式缩放 + 居中取窗：与整页形变的 `cover` / `window` 同一个算式
                val cover = maxOf(viewW / pageW, viewH / pageH)
                val tx = (viewW - pageW * cover) / 2f
                val ty = (viewH - pageH * cover) / 2f
                // 字标在"页面"里的位置：水平居中，纵向落在 `--brand-y` 这条线上
                // （首页由 App 按卡片位置下发，见 [brandY]）。早先按页面正中画，
                // 而真页面的字标早就不在正中了 —— 落位那一刻卡片上的字标与还在
                // 卡位上的整页字标差着一大截，交叉淡入读起来就是"两个 logo 在交替"
                if (logoImage != null) {
                    val h = HOME_BRAND_HEIGHT.toPx() * cover
                    val w = h * ratio
                    val cx = pageW / 2f * cover + tx
                    val cy = brandY.toPx() * cover + ty
                    drawImage(
                        image = logoImage,
                        dstOffset = IntOffset(
                            (cx - w / 2f).roundToInt(),
                            (cy - h / 2f).roundToInt()
                        ),
                        dstSize = IntSize(
                            w.roundToInt().coerceAtLeast(1),
                            h.roundToInt().coerceAtLeast(1)
                        ),
                        colorFilter = tint
                    )
                }
                // ── 首页那枚搜索卡片 ──
                //
                // 它是**原生浮层**（Compose 画的，不在网页里），所以缩略图不会自己
                // 带上它 —— 少了这一块，首页那张卡就读成"只有一枚 logo 的空白页"
                //（用户点名："预览应该把搜索框也算进去，而不是让搜索框消失"）。
                //
                // 位置从字标那条线**反推**：卡顶 = 字标中心线 + [HOME_BRAND_GAP]。
                // App 下发 `--brand-y` 时正是反过来减这一条的（见 AppScreen 的
                // homeBrandCss），所以两边天然同源，不存在"预览里偏一截"。
                // 画在字标**之后**：真实层次里这枚卡片浮在页面之上。
                val side = SEARCH_BOX_SIDE_PAD.toPx()
                val boxW = (pageW - side * 2f) * cover
                val boxH = SEARCH_BOX_HEIGHT.toPx() * cover
                val boxL = side * cover + tx
                val boxT = (brandY + HOME_BRAND_GAP).toPx() * cover + ty
                // 圆角上限按半高收，避免半径大过高度时被画成方角
                val boxR = minOf(SEARCH_BOX_CORNER.toPx() * cover, boxH / 2f)
                // 页面被 cover 裁窗，卡片可能有一部分落在视野之外：**裁一下**再画，
                // 否则会在卡片边缘外露出一条（drawBehind 本身不裁子范围）
                clipRect(0f, 0f, viewW, viewH) {
                    // 底色 + 投影：与真卡片同一档（surface + 10dp 投影，按 cover 缩）。
                    // 走一次 native canvas 是为了那层投影 —— DrawScope 里没有阴影
                    val fill = colorScheme.surface
                    drawIntoCanvas { canvas ->
                        val paint = android.graphics.Paint().apply {
                            isAntiAlias = true
                            color = fill.toArgb()
                            // 真卡片是 10dp 投影、下移 4dp；缩略图里等比缩
                            setShadowLayer(
                                (10.dp.toPx() * cover).coerceAtLeast(1f),
                                0f,
                                4.dp.toPx() * cover,
                                android.graphics.Color.argb(
                                    60,
                                    0,
                                    0,
                                    0
                                )
                            )
                        }
                        canvas.nativeCanvas.drawRoundRect(
                            boxL, boxT, boxL + boxW, boxT + boxH, boxR, boxR, paint
                        )
                    }
                    // 一圈 outlineVariant 细边（浅色主题下 surface 与页面底色几乎同色，
                    // **是这圈边**把卡片读出来的）
                    drawRoundRect(
                        color = colorScheme.outlineVariant,
                        topLeft = Offset(boxL, boxT),
                        size = Size(boxW, boxH),
                        cornerRadius = CornerRadius(boxR),
                        // 描边随整页缩放：1dp 缩到 0.4 倍只剩半个像素，给个下限免得消失
                        style = Stroke((1.dp.toPx() * cover).coerceAtLeast(0.6f))
                    )
                    // 卡片内部：左边一枚引擎徽标（首页这一档**不收起**它，见
                    // DockAddressContent 的 engineHide），右边一句提示 —— 都是真的
                    val pad = 14.dp.toPx() * cover
                    val badge = 28.dp.toPx() * cover
                    val gap = 6.dp.toPx() * cover
                    val iconCx = boxL + pad + badge / 2f
                    val iconCy = boxT + boxH / 2f
                    if (enginePainter != null) {
                        translate(iconCx - badge / 2f, iconCy - badge / 2f) {
                            with(enginePainter) { draw(size = Size(badge, badge)) }
                        }
                    } else {
                        // 没有内置图标的引擎（回退徽标）：与真卡片一样画圆底 + 首字母太碎，
                        // 缩略图里给一枚正色圆点即可
                        drawCircle(
                            color = colorScheme.primary.copy(alpha = 0.9f),
                            radius = badge / 2f,
                            center = Offset(iconCx, iconCy)
                        )
                    }
                    // 提示文字：真的排版、整体按 cover 缩
                    val textLeft = boxL + pad + badge + gap
                    val textRight = boxL + boxW - pad
                    val textMaxW = (textRight - textLeft).coerceAtLeast(1f)
                    val style = TextStyle(
                        color = colorScheme.onSurfaceVariant,
                        fontSize = (14f * cover).sp
                    )
                    val layout = textMeasurer.measure(
                        text = hint,
                        style = style,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        constraints = androidx.compose.ui.unit.Constraints(
                            maxWidth = textMaxW.roundToInt()
                        )
                    )
                    drawText(
                        textLayoutResult = layout,
                        topLeft = Offset(
                            textLeft,
                            boxT + (boxH - layout.size.height) / 2f
                        )
                    )
                }
            }
    )
}

/** 首页品牌区的高度（与 browser-home.html 里 `.brand img` 的 80px 一致）。 */
private val HOME_BRAND_HEIGHT = 80.dp

/**
 * 自家的网页加载失败页面。
 *
 * **铺满整块网页区域**、用不透明的页面底色盖住 WebView：Chromium 在主文档失败时
 * 会画一张自己的错误页，只浮一张小卡的话它照样透出来 —— 那正是用户说的
 * "用的还是原始网页"。所以这里做成一个真正的**页面**，而不是浮层卡片。
 *
 * 版式：大号断线图标（呼吸）+ 标题 + 具体失败原因 + 「重试 / 回到首页」两个出口。
 * 换一条失败原因会重播一次进场（内容从下方 10dp 浮现）；整页的淡入由外层叠层的
 * 交叉负责（见 PageOverlayState），这里不再自己做。
 */
@Composable
private fun PageErrorView(
    message: String,
    onRetry: () -> Unit,
    onHome: () -> Unit,
    modifier: Modifier = Modifier
) {
    val colorScheme = MaterialTheme.colorScheme
    var shown by remember(message) { mutableStateOf(false) }
    LaunchedEffect(message) { shown = true }
    val appear by animateFloatAsState(
        targetValue = if (shown) 1f else 0f,
        animationSpec = tween(280, easing = FastOutSlowInEasing),
        label = "pageErrorAppear"
    )
    val pulse = rememberInfiniteTransition(label = "pageErrorPulse").animateFloat(
        initialValue = 0.92f,
        targetValue = 1.06f,
        animationSpec = infiniteRepeatable(
            tween(1100, easing = FastOutSlowInEasing),
            RepeatMode.Reverse
        ),
        label = "pageErrorPulseScale"
    )

    Box(
        modifier = modifier
            .fillMaxSize()
            .background(colorScheme.background)
            // 整页是自家的错误页：**吞掉没被控件用掉的触摸**。不吞的话事件会落到
            // 下面那张 Chromium 自带的错误页上 —— 长按选中的是原始页面的文字，
            // 复制出来是"ERR_..."那一套，而不是我们写的失败原因（用户点名）。
            // 子节点（按钮 / 可选文本）在 Main 阶段先拿到事件，处理过就不重复消费
            .pointerInput(Unit) {
                awaitPointerEventScope {
                    while (true) {
                        awaitPointerEvent().changes.forEach { it.consume() }
                    }
                }
            },
        contentAlignment = Alignment.Center
    ) {
        // 失败原因要能**长按选中、复制**：包一层选择容器，选中与复制都走我们自己的
        // 文本（下面那张原始错误页已经不参与手势了）。
        //
        // 进场只做**内容上浮**（10dp → 0）：整页的淡入交给外层叠层的交叉 —— 两层
        // 各自淡入会叠成"双淡入"，交叉区发灰（而且底色本该第一帧就铺满，
        // 免得露出下面 WebView 的空白）
        SelectionContainer {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 36.dp)
                    .graphicsLayer { translationY = (1f - appear) * 10.dp.toPx() },
                horizontalAlignment = Alignment.CenterHorizontally
            ) {
                Box(
                    modifier = Modifier
                        .size(84.dp)
                        .clip(CircleShape)
                        .background(colorScheme.errorContainer.copy(alpha = 0.5f)),
                    contentAlignment = Alignment.Center
                ) {
                    Icon(
                        Icons.Outlined.CloudOff,
                        contentDescription = null,
                        modifier = Modifier
                            .size(38.dp)
                            .graphicsLayer {
                                scaleX = pulse.value
                                scaleY = pulse.value
                            },
                        tint = colorScheme.error
                    )
                }
                Spacer(Modifier.height(20.dp))
                Text(
                    stringResource(R.string.browser_error_title),
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = FontWeight.SemiBold
                )
                Spacer(Modifier.height(8.dp))
                Text(
                    message,
                    style = MaterialTheme.typography.bodyMedium,
                    color = colorScheme.onSurfaceVariant,
                    textAlign = TextAlign.Center,
                    maxLines = 3,
                    overflow = TextOverflow.Ellipsis
                )
                Spacer(Modifier.height(24.dp))
                Button(
                    onClick = onRetry,
                    shape = RoundedCornerShape(AppCorner),
                    contentPadding = PaddingValues(horizontal = 28.dp, vertical = 10.dp)
                ) {
                    Text(stringResource(R.string.browser_retry))
                }
                Spacer(Modifier.height(4.dp))
                TextButton(onClick = onHome) {
                    Text(stringResource(R.string.browser_error_home))
                }
            }
        }
    }
}

/**
 * 覆盖在网页之上的那层状态（加载动画 / 失败页 / 都不盖）。
 *
 * 用 sealed 而不是两个布尔：交叉过渡一次只该有**一个**当前态，
 * 两份布尔必然打架（失败时 loading 也是 false，谁优先只能靠书写顺序保证）。
 */
private sealed interface PageOverlayState {
    /** 自家加载动画在场（页面还没画出内容）。 */
    data object Loading : PageOverlayState

    /** 主文档加载失败，整页换成失败页。 */
    data class Error(val message: String) : PageOverlayState

    /** 什么都不盖，直接看网页。 */
    data object None : PageOverlayState
}

/**
 * 加载动画本体（品牌渐变弧 + 轻呼吸的字标）。只在覆盖层可见期间存在。
 *
 * 弧取 Material 圆环进度的成熟做法（旋转 + 弧长呼吸两条动画叠加），但刷的是
 * **品牌渐变拖尾**：尾端近透明、头端实色，转起来自带拖尾（用户要"有设计感"）。
 * 只有旋转的话是一根固定弧在转，读起来像"卡住了"；弧长呼吸才是"在忙"的观感。
 */
@Composable
private fun PageLoadingGlyph() {
    val colorScheme = MaterialTheme.colorScheme
    val logo = rememberLerxuLogo()
    // 旋转：匀速转圈（时间基准）。略慢于弧长呼吸，两条叠加时相位持续错开，
    // 观感不会陷入机械循环
    val spin = rememberInfiniteTransition(label = "pageLoadSpin").animateFloat(
        initialValue = 0f,
        targetValue = 360f,
        animationSpec = infiniteRepeatable(tween(1150, easing = LinearEasing)),
        label = "pageLoadSpinAngle"
    )
    // 弧长呼吸：68° ⇄ 288°，与旋转叠加出"扫"的动感
    val sweep = rememberInfiniteTransition(label = "pageLoadSweep").animateFloat(
        initialValue = PAGE_LOAD_SWEEP_MIN,
        targetValue = PAGE_LOAD_SWEEP_MAX,
        animationSpec = infiniteRepeatable(
            tween(1080, easing = FastOutSlowInEasing),
            RepeatMode.Reverse
        ),
        label = "pageLoadSweepAngle"
    )
    // 字标呼吸：只做**透明度**（不缩放 —— 缩放在字标上显得廉价），
    // 节奏比弧慢一档，两者不同频才不会读成"整块在抖"
    val logoBreath = rememberInfiniteTransition(label = "pageLoadBreath").animateFloat(
        initialValue = 0.72f,
        targetValue = 1f,
        animationSpec = infiniteRepeatable(
            tween(1500, easing = FastOutSlowInEasing),
            RepeatMode.Reverse
        ),
        label = "pageLoadLogoAlpha"
    )
    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(colorScheme.background),
        contentAlignment = Alignment.Center
    ) {
        Box(modifier = Modifier.size(46.dp), contentAlignment = Alignment.Center) {
            Canvas(
                modifier = Modifier
                    .fillMaxSize()
                    .graphicsLayer { rotationZ = spin.value }
            ) {
                val stroke = 2.6.dp.toPx()
                val radius = size.minDimension / 2f - stroke / 2f
                // 拖尾：把弧切成若干段、透明度从尾（淡）到头（实）递增。
                // **不用 sweepGradient** —— 渐变的颜色停靠点钉死在整圈上，弧长呼吸时
                // 既会露硬边、拖尾也跟着失效；分段画与弧长无关，怎么呼吸都对
                val sweepDeg = sweep.value
                val segments = 26
                for (i in 0 until segments) {
                    val f = i / (segments - 1f)
                    // 二次曲线：尾端掉得更快，头部保持实色
                    val alpha = 0.08f + 0.92f * f * f
                    drawArc(
                        color = colorScheme.primary.copy(alpha = alpha),
                        startAngle = -90f + sweepDeg * (i / segments.toFloat()),
                        sweepAngle = sweepDeg / segments + 1.2f,
                        useCenter = false,
                        topLeft = Offset(stroke / 2f, stroke / 2f),
                        size = Size(radius * 2f, radius * 2f),
                        style = Stroke(width = stroke, cap = StrokeCap.Butt)
                    )
                }
                // 头端补一枚圆点：段与段用 Butt 衔接（圆头会互相叠出一串"珠子"），
                // 整条弧的圆角只在头部给
                val headRad = Math.toRadians((-90f + sweepDeg).toDouble())
                drawCircle(
                    color = colorScheme.primary,
                    radius = stroke / 2f,
                    center = Offset(
                        size.width / 2f + radius * Math.cos(headRad).toFloat(),
                        size.height / 2f + radius * Math.sin(headRad).toFloat()
                    )
                )
            }
            if (logo != null) {
                Image(
                    bitmap = logo,
                    contentDescription = null,
                    modifier = Modifier
                        .height(13.dp)
                        .aspectRatio(logo.width.toFloat() / logo.height.coerceAtLeast(1))
                        .graphicsLayer { alpha = logoBreath.value },
                    // 深色底上原标的深藏青会糊进背景：与首页同读法，把它提亮
                    colorFilter = if (colorScheme.background.luminance() < 0.5f) {
                        ColorFilter.tint(colorScheme.onSurface)
                    } else {
                        null
                    }
                )
            }
        }
    }
}

/** 加载弧弧长呼吸的上下限（度）。上限留出缺口，读起来是"在扫"而不是一条闭合圆环。 */
private const val PAGE_LOAD_SWEEP_MIN = 68f
private const val PAGE_LOAD_SWEEP_MAX = 288f

/**
 * 顶部进度条**晚多久才出现**（毫秒）。
 *
 * 为什么不是"`loading` 一翻真就画"（用户点名："为什么有时候回退网页会进入加载界面，
 * 谷歌不都是秒回退的吗"）：`loading` 在 `onPageStarted` 就翻真，而回退这一趟常常是
 * **瞬间**完成的（WebView 自己那份缓存命中 / 页面本来就还在内存里）—— 立刻画的话，
 * 用户看到的就是"顶上闪一下进度条"，读起来像"又加载了一遍"。Chrome 也是这么做的：
 * 只有加载超过一小会儿才把进度条淡进来。
 *
 * 200ms 起步：比一帧长得多（不会因为抖动闪进来），又远短于人能感知的"卡住了"
 * （真慢的加载照样看得见）。
 */
private const val LoadBarDelayMs = 200L

/** 首页字标（assets 里那张）解一次记住：卡片预览与页面加载动画共用。 */
@Composable
private fun rememberLerxuLogo(): ImageBitmap? {
    val context = LocalContext.current
    val logo = remember {
        runCatching {
            context.assets.open("lerxu-logo.png").use { BitmapFactory.decodeStream(it) }
        }.getOrNull()
    }
    return remember(logo) { logo?.asImageBitmap() }
}

/**
 * 窗口模式滑块：普通窗口 ⇄ 无痕窗口。
 *
 * 圆角、悬浮（带一点投影）、左右不贴边，靠一个滑动的指示块表达当前模式 ——
 * 不再是"点按钮弹选择框"。切到无痕需要先过认证（见 [switchWindowMode]）。
 */
@Composable
private fun WindowModeSwitch(
    incognito: Boolean,
    onSelect: (Boolean) -> Unit,
    modifier: Modifier = Modifier
) {
    val colorScheme = MaterialTheme.colorScheme
    val slide by animateFloatAsState(
        targetValue = if (incognito) 1f else 0f,
        animationSpec = tween(240, easing = FastOutSlowInEasing),
        label = "windowModeSlide"
    )
    // 高亮块的颜色**不随窗口模式变**：原来切到无痕会换成 tertiary（绿），
    // 读起来像"另一个控件的状态"（用户点名）。无痕的身份由边框表达。
    val accent = colorScheme.primary
    val onAccent = colorScheme.onPrimary

    Surface(
        modifier = modifier,
        shape = RoundedCornerShape(AppCorner),
        // 滑块**自己的容器保留底色**（要清除的是外面那条包着它的浮条，见 TabGrid）
        color = colorScheme.surfaceContainerHigh,
        // 无痕模式改用边框（去掉阴影）：这是"另一类窗口"的标识。
        // 描边要克制（用户："有点太明显了"）—— 只给一点点色，够看出边界就行
        border = if (incognito) {
            BorderStroke(1.dp, colorScheme.primary.copy(alpha = 0.32f))
        } else {
            null
        },
        shadowElevation = if (incognito) 0.dp else 6.dp,
        tonalElevation = 0.dp
    ) {
        // **长度**由这里定：只占头部宽度的 52%，左右各留约四分之一（用户：
        // "应该只占中间那一块区域，左右间距应该增加"）。之前这里只给了高度，
        // 内部的 `Row(fillMaxSize)` 把宽度撑到了整条头部 —— 于是它"始终占满顶部的
        // 空间"，缩字号也看不出变化（用户："是长度缩小，不是文字缩小"）。
        BoxWithConstraints(
            modifier = Modifier
                .height(34.dp)
                .fillMaxWidth(WINDOW_SWITCH_WIDTH)
        ) {
            val segment = maxWidth / 2
            // 高亮块的水平留边：3dp → 4dp（用户："就一点点"）。宽度与位移都
            // 从这里推导，改一处两边自动对齐
            val insetX = 4.dp
            Box(
                modifier = Modifier
                    .padding(horizontal = insetX, vertical = 3.dp)
                    .width(segment - insetX)
                    .fillMaxHeight()
                    .offset(x = (segment - insetX) * slide)
                    .clip(RoundedCornerShape(AppCorner))
                    .background(accent)
            )
            Row(modifier = Modifier.fillMaxSize()) {
                WindowModeSegment(
                    label = stringResource(R.string.window_normal_short),
                    icon = Icons.Outlined.Home,
                    selected = !incognito,
                    selectedColor = if (!incognito) onAccent else colorScheme.onSurfaceVariant,
                    onClick = { onSelect(false) },
                    modifier = Modifier.weight(1f)
                )
                WindowModeSegment(
                    label = stringResource(R.string.window_incognito_short),
                    icon = Icons.Outlined.Lock,
                    selected = incognito,
                    selectedColor = if (incognito) onAccent else colorScheme.onSurfaceVariant,
                    onClick = { onSelect(true) },
                    modifier = Modifier.weight(1f)
                )
            }
        }
    }
}

@Composable
private fun WindowModeSegment(
    label: String,
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    selected: Boolean,
    selectedColor: Color,
    onClick: () -> Unit,
    modifier: Modifier = Modifier
) {
    Row(
        modifier = modifier
            .fillMaxHeight()
            .clip(RoundedCornerShape(AppCorner))
            .clickable(onClick = onClick),
        horizontalArrangement = Arrangement.Center,
        verticalAlignment = Alignment.CenterVertically
    ) {
        Icon(
            icon,
            contentDescription = null,
            modifier = Modifier.size(14.dp),
            tint = if (selected) selectedColor else MaterialTheme.colorScheme.onSurfaceVariant
        )
        Spacer(Modifier.width(5.dp))
        Text(
            label,
            style = MaterialTheme.typography.labelMedium,
            fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            color = if (selected) selectedColor else MaterialTheme.colorScheme.onSurfaceVariant
        )
    }
}

/** 无痕标记：只在无痕模式**且停在自家首页**时浮在网页顶部（见调用处）。 */
@Composable
private fun IncognitoBadge(modifier: Modifier = Modifier) {
    Surface(
        modifier = modifier,
        shape = RoundedCornerShape(AppCorner),
        color = MaterialTheme.colorScheme.tertiaryContainer,
        contentColor = MaterialTheme.colorScheme.onTertiaryContainer,
        shadowElevation = 4.dp
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 12.dp, vertical = 5.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Icon(Icons.Outlined.Lock, contentDescription = null, modifier = Modifier.size(13.dp))
            Spacer(Modifier.width(5.dp))
            Text(
                stringResource(R.string.incognito_window),
                style = MaterialTheme.typography.labelSmall,
                fontWeight = FontWeight.Medium
            )
        }
    }
}

/** 从 Compose 的 Context 里剥出宿主 Activity（Compose 给的常是包装过的 Context）。 */
private fun Context.findFragmentActivity(): androidx.fragment.app.FragmentActivity? {
    var ctx: Context? = this
    while (ctx != null) {
        if (ctx is androidx.fragment.app.FragmentActivity) return ctx
        ctx = (ctx as? android.content.ContextWrapper)?.baseContext
    }
    return null
}

/** Compose 的浮点 Rect → 原生覆盖层那边的整型 px（`android.graphics.Rect`）。 */
private fun Rect.toAndroidRect(): android.graphics.Rect =
    android.graphics.Rect(
        left.roundToInt(),
        top.roundToInt(),
        right.roundToInt(),
        bottom.roundToInt()
    )

/**
 * 网格形变期间播放器该落在哪儿 —— 把页面里那个 `<video>` 的矩形，用**网页形变那一套
 * 完全相同的映射**折算一遍。
 *
 * 网页那套（见 BrowserScreen 里那个 `graphicsLayer`）是"覆盖式缩放 + 窗口裁剪"：
 * 1. 缩放 `s` 从 1 插值到 `cover`（`cover` = 卡片宽高比下"盖满卡片"所需的缩放）；
 * 2. 可视窗口在页面局部坐标里居中、大小为 `目标矩形 / s`，随进度从"整页"变成"卡片"；
 * 3. 于是页面里任意一点 `p` 落在屏幕上 = `目标矩形左上角 + (p - 窗口左上角) * s`。
 *
 * 播放器是另一个 View 树（不吃 Compose 的图形层），所以在这里把视频矩形按同一套映射
 * 折出来喂给它：网页缩到哪儿、缩成多大，播放器就跟到哪儿、缩成多大，比例也一致 ——
 * 而不是"简单地插值到整张卡片"（那样落位时播放器会比网页里那块大一圈、比例也不对）。
 *
 * **三个矩形必须处在同一个坐标系**：这里统一用**窗口坐标**（卡片与页框都取
 * `boundsInWindow`，播放器那个矩形本来就是 `getLocationInWindow` 报上来的）。
 * 早先卡片用"根坐标"、播放器用"窗口坐标"，两者差着"Compose 根在窗口里的位置"
 * （状态栏那一截），于是形变整段都偏一个固定的量、落位那一刻才归位 ——
 * 用户看到的就是"先向右下偏移，然后再定位到中间"。
 *
 * 返回 (播放器矩形, 可见窗口矩形)：可见窗口矩形用来**裁剪**（视频会被窗口裁掉一部分，
 * 跟网页里一模一样，不裁的话播放器会画到卡片外面去）。两者都是窗口坐标 px。
 * 没有形变（进度为 0 / 尺寸还没测到）时返回 null。
 */
private fun morphPlayerInPage(
    progress: Float,
    pageTop: Float,
    gridWidth: Float,
    gridHeight: Float,
    pageOrigin: Offset,
    card: Rect,
    video: Rect
): Pair<Rect, Rect>? {
    if (progress <= 0f || gridWidth <= 0f || gridHeight <= 0f) return null
    // 页框（网页内容那一块）在窗口里的位置：顶部让给状态栏的那一截不算
    val full = Rect(
        pageOrigin.x,
        pageOrigin.y + pageTop,
        pageOrigin.x + gridWidth,
        pageOrigin.y + gridHeight
    )
    if (full.width <= 0f || full.height <= 0f) return null
    val cover = maxOf(card.width / full.width, card.height / full.height)
    val s = 1f + (cover - 1f) * progress
    val targetW = full.width + (card.width - full.width) * progress
    val targetH = full.height + (card.height - full.height) * progress
    if (s <= 0f || targetW <= 0f || targetH <= 0f) return null
    val winW = targetW / s
    val winH = targetH / s
    val winLeft = full.center.x - winW / 2f
    val winTop = full.center.y - winH / 2f
    val targetLeft = full.left + (card.left - full.left) * progress
    val targetTop = full.top + (card.top - full.top) * progress
    val target = Rect(targetLeft, targetTop, targetLeft + targetW, targetTop + targetH)
    val mapped = Rect(
        targetLeft + (video.left - winLeft) * s,
        targetTop + (video.top - winTop) * s,
        targetLeft + (video.right - winLeft) * s,
        targetTop + (video.bottom - winTop) * s
    )
    return mapped to target
}
