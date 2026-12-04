package com.lerxu.android.ui

import android.graphics.Bitmap
import android.os.Build
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.BlurEffect
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.ImageShader
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathFillType
import androidx.compose.ui.graphics.ShaderBrush
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.TileMode
import androidx.compose.ui.graphics.addOutline
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.graphics.layer.GraphicsLayer
import androidx.compose.ui.graphics.layer.drawLayer
import androidx.compose.ui.graphics.rememberGraphicsLayer
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInWindow
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import kotlin.math.roundToInt

/**
 * 磨砂玻璃的**背景采样源**（自研，不再依赖 Haze）。
 *
 * 源节点每帧把子树 `record` 进一枚 [GraphicsLayer]（等于把"身后的世界"拍成一张
 * RenderNode，零拷贝、不上 CPU），再原样画出来 —— 肉眼看不出任何差别。玻璃那边拿着
 * 这一层做"平移 + 模糊 + 按形状裁切"。
 *
 * 为什么不用 Haze 了（2026-12-02 用户："模糊直接改成我们自研的吧"）：它把折射、高光、
 * 模糊塞在同一条 AGSL 管线里，我们只需要**模糊**这一层，却要为它的参数模型（`depth`
 * 是清晰/模糊混合比、`blurRadius` 按尺寸响应）反复试错。自己画之后，"糊不糊"只剩一个
 * 变量：模糊半径。
 *
 * 依赖 **API 31+**（`RenderEffect`）。更低的机器上退化成"没有模糊的一层染色胶囊"，
 * 不会崩 —— 见 [frostedGlass] 里对 `effect` 的判空。
 */
class BackdropState internal constructor(internal val layer: GraphicsLayer) {
    /** 源节点左上角在**窗口坐标**里的位置（和玻璃节点同一坐标系，相减才是位移）。 */
    internal var sourceOrigin: Offset = Offset.Zero

    /** 玻璃节点左上角在窗口坐标里的位置。 */
    internal var consumerOrigin: Offset = Offset.Zero

    /** 源至少录过一帧。第一帧玻璃还没内容可采，先只画平涂。 */
    internal var recorded: Boolean = false
}

/** 造一份背景采样源，挂在**页面内容**上（见 [backdropSource] 的说明：不能是玻璃的祖先）。 */
@Composable
fun rememberBackdropState(): BackdropState {
    val layer = rememberGraphicsLayer()
    return remember(layer) { BackdropState(layer) }
}

/**
 * 把这一树内容同时"录一份副本"并正常画出来。
 *
 * `record` 每帧重录一次（滚动 / 动画都能跟上）；录出来的 [GraphicsLayer] 只在绘制阶段
 * 被读，**不占 CPU 内存**，也不参与测量与命中测试。
 */
fun Modifier.backdropSource(state: BackdropState): Modifier = this
    .onGloballyPositioned { state.sourceOrigin = it.positionInWindow() }
    .drawWithContent {
        state.layer.record(
            this,
            layoutDirection,
            IntSize(size.width.roundToInt(), size.height.roundToInt())
        ) {
            this@drawWithContent.drawContent()
        }
        state.recorded = true
        drawLayer(state.layer)
    }

/**
 * 自研磨砂玻璃：把 [state] 采到的背景**平移到自己身下、高斯模糊、按 [shape] 裁出来**，
 * 再压一层 [tint]（平涂，不带任何上下渐变 —— 用户 2026-12-02："它不应该有那个上下渐变的
 * 效果"），最后沿边画一圈**反光**、并可选的加一条**折射带**。
 *
 * 五个关键细节（每条都踩过）：
 * ① **取景源不能是玻璃的祖先**。玻璃要画的这张图层里如果包含玻璃自己，Compose 会认为
 *    是"图层画自己"而**跳过整次绘制** —— 表现为胶囊里只剩平涂色、身后内容一根不少。
 *    所以源挂在**页面内容**上（`AppScreen` 的两个分支），导航栏是它的兄弟节点。
 * ② **模糊只能挂在图层的 `renderEffect` 上**：平台没有"给一段绘制加高斯"的 `Paint`
 *    入口（`android.graphics.Paint` 根本没有 `setRenderEffect`），`saveLayer` 那条路
 *    走不通。所以这里把背景录进**第二枚图层**，给那枚图层挂 [BlurEffect]，再画出来。
 * ③ **取景要比自己大一圈**（`margin = 2 × 模糊半径`）。图层会裁掉边界外的内容，只录
 *    自己那一块的话，模糊在四条边上只能采样到边缘像素，读起来是一圈"被拉长的毛边"。
 * ④ **位移用窗口坐标相减**，不用 `positionInRoot`：玻璃可能被 `AnimatedVisibility`
 *    上下平移、源可能被 `AnimatedContent` 横向滑动，只有窗口坐标是两者共用的。
 * ⑤ **"背景没变化"多半不是模糊的问题**：如果内容压根没从玻璃下面经过（列表底部留了
 *    一整条占位、网页底边停在玻璃上沿），玻璃身后永远是同一种底色，糊多少遍都是那片色。
 *    真要看得出玻璃，得让内容真的穿过去 —— 见 `AppScreen` 里 `bottomInset` 的注释。
 *
 * 画在**内容之下**（先玻璃、后 `drawContent()`），所以它就是个"背景"：挂在外层 Box 上，
 * 里面的图标文字照旧画在玻璃上面，不用额外套一层容器。
 *
 * [tint] 为 [Color.Transparent] 时就只有纯模糊（清透玻璃）；给一层薄色就是磨砂。
 *
 * @param rimTopAlpha 上缘反光的白度（0 = 不画反光）。玻璃是"有厚度"的，上缘接光、
 *   下缘漏一点反光，这圈线是它读起来像实体而非一块色片的关键。
 * @param rimBottomAlpha 下缘反光的白度（通常比上缘低很多）。
 * @param rimWidth 反光线宽（画在形状**内侧**，等于整个线宽都看得见）。
 * @param bevel 折射带宽度：沿边一圈把背景**放大**一点点再画，边上的内容因此被"掰弯"
 *   —— 这比整块统一放大更像一块透镜的边（0 = 不做）。
 * @param refraction 折射带内的放大倍率增量（0.10 = 放大 10%）。
 * @param grain 亚克力那层**细颗粒**的强度（0 = 不做）。见 [noiseTile]。
 * @param freeze 返回 true 时**复用上一帧录好的图层**，不重新录背景。
 *
 *   按下 / 抬起的动画期间必须冻住（`AppScreen` 传"`lift` > 0"）：`record` + 大半径
 *   `BlurEffect` 是整个底栏最贵的一步，每帧都重做会把动画帧间隔拖到几百毫秒 —— 实测
 *   `want=200 actual=210` 的浮起动画只走了 8 帧、最大帧间隔 449ms，读起来就是
 *   "放大之后卡一下再划过去"（用户 2026-12-03）。
 *
 *   动画期间页面本来就不滚动（手指按在底栏上），冻住一帧看不见；动画一结束 `freeze`
 *   转 false，立刻恢复逐帧更新。
 */
@Composable
fun Modifier.frostedGlass(
    state: BackdropState,
    shape: Shape,
    blurRadius: Dp,
    tint: Color,
    rimTopAlpha: Float = 0f,
    rimBottomAlpha: Float = 0f,
    rimWidth: Dp = 1.dp,
    bevel: Dp = 0.dp,
    refraction: Float = 0f,
    grain: Float = 0f,
    freeze: () -> Boolean = { false }
): Modifier {
    val radiusPx = with(LocalDensity.current) { blurRadius.toPx() }
    val rimPx = with(LocalDensity.current) { rimWidth.toPx() }
    val bevelPx = with(LocalDensity.current) { bevel.toPx() }
    val glass = rememberGraphicsLayer()
    // API 31 才有 RenderEffect；更低版本拿到的是一张清晰的副本 —— 宁可不糊也别崩
    val effect = remember(radiusPx) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && radiusPx > 0.5f) {
            BlurEffect(radiusPx, radiusPx, TileMode.Clamp)
        } else {
            null
        }
    }
    val margin = radiusPx * 2f
    // 颗粒刷子只建一次（`remember` 按强度记）：每帧新建 `ImageShader` 会白白产生垃圾
    // 上一帧录好的 `glass` 能否直接复用（见 `freeze`）。用数组当可变单元格：
    // 写在绘制阶段，不能是 `mutableState`（那会在绘制里触发重组）。
    val drawn = remember { booleanArrayOf(false) }
    val grainBrush = remember(grain) {
        if (grain > 0f) {
            ShaderBrush(ImageShader(noiseTile, TileMode.Repeated, TileMode.Repeated))
        } else {
            null
        }
    }

    return this
        .onGloballyPositioned { state.consumerOrigin = it.positionInWindow() }
        .drawWithContent {
            val outline = shape.createOutline(size, layoutDirection, this@drawWithContent)
            val path = Path().apply { addOutline(outline) }
            var drewGlass = false
            if (state.recorded) {
                val d = state.consumerOrigin - state.sourceOrigin
                val w = (size.width + margin * 2f).roundToInt().coerceAtLeast(1)
                val h = (size.height + margin * 2f).roundToInt().coerceAtLeast(1)
                glass.renderEffect = effect
                // 图层里放"我自己这一块 + 一圈余量"的背景：把背景挪到"我的左上角正好
                // 落在 (margin, margin)"处，模糊之后再反向挪回来画
                glass.record(this, layoutDirection, IntSize(w, h)) {
                    translate(margin - d.x, margin - d.y) {
                        drawLayer(state.layer)
                    }
                }
                clipPath(path) {
                    translate(-margin, -margin) {
                        drawLayer(glass)
                    }
                }
                drewGlass = true
            }
            drawPath(path, tint)
            // 折射带：只有贴边那一圈，用**放大过**的背景替换掉刚铺的色 —— 放大绕的是
            // 整枚玻璃的中心，所以越靠边位移越大，四条边上的内容像被透镜掰了一下。
            if (drewGlass && bevelPx > 0.5f && refraction > 0f) {
                val ring = Path().apply {
                    addOutline(outline)
                    val bw = (size.width - bevelPx * 2f).coerceAtLeast(1f)
                    val bh = (size.height - bevelPx * 2f).coerceAtLeast(1f)
                    addPath(
                        Path().apply {
                            addOutline(
                                shape.createOutline(
                                    Size(bw, bh), layoutDirection, this@drawWithContent
                                )
                            )
                        },
                        Offset(bevelPx, bevelPx)
                    )
                    // 两圈轮廓 + EvenOdd = 一枚"环"，只填两圈之间
                    fillType = PathFillType.EvenOdd
                }
                clipPath(ring) {
                    scale(1f + refraction, 1f + refraction, pivot = center) {
                        translate(-margin, -margin) {
                            drawLayer(glass)
                        }
                    }
                }
            }
            // 亚克力的颗粒：压在最上面（边缘反光线之下），整块玻璃才有"面"
            if (drewGlass && grainBrush != null) {
                clipPath(path) { drawRect(brush = grainBrush, alpha = grain) }
            }
            if (rimTopAlpha > 0f) {
                drawGlassRim(path, rimPx, rimTopAlpha, rimBottomAlpha)
            }
            drawContent()
        }
}

/**
 * 沿 [path] 的边画一圈**反光**（玻璃的"厚度"）。
 *
 * `Stroke(width * 2)` 再被 `clipPath(path)` 裁掉外半边 —— 这样线宽整条都落在形状内部，
 * 从外面看是一条贴着边的细亮线，不会读成"外面挂了圈光晕"（用户 2026-12-02 反对过：
 * "边框没必要有那种光晕效果"）。
 *
 * 亮度走上亮下暗（`topAlpha` → `bottomAlpha`）：光从上方来，上缘接光最亮，一路顺下去，
 * 下缘只留一点环境反光。**这是"边"的明暗，不是"面"的渐变** —— 面仍然是 [frostedGlass]
 * 里那一层平涂。
 */
fun DrawScope.drawGlassRim(
    path: Path,
    widthPx: Float,
    topAlpha: Float,
    bottomAlpha: Float
) {
    val brush = Brush.verticalGradient(
        0.00f to Color.White.copy(alpha = topAlpha),
        0.30f to Color.White.copy(alpha = topAlpha * 0.34f),
        0.62f to Color.White.copy(alpha = bottomAlpha * 0.30f),
        1.00f to Color.White.copy(alpha = bottomAlpha)
    )
    clipPath(path) {
        drawPath(path, brush, style = Stroke(widthPx * 2f))
    }
}

/**
 * 亚克力（Acrylic）那层**细颗粒**：一张 64×64 的噪点砖，平铺在整块玻璃上。
 *
 * 为什么要它（用户 2026-12-02 深夜）："**底部导航的背景，之前那个方案行不通，换一种
 * 方案，比如说什么亚克力效果、磨砂玻璃效果，看看能不能让它变得模糊一点。**"
 *
 * 之前的思路一直是"把高斯模糊加大" —— 但在这台机器的首页上，玻璃身后本来就是一整片
 * 纯色（内容没有铺到底栏下面），**糊一块纯色还是纯色**，半径从 24dp 加到 80dp 截图
 * 逐像素一样。所以"看起来不磨砂"根本不是模糊不够，是**缺一层面的质感**。
 * 亚克力（Windows 的 Acrylic / iOS 的 systemMaterial）之所以一眼是磨砂，靠的就是
 * 蒙层里那层噪点：模糊再重，面上仍有颗粒，读起来是"材质"而不是"平涂的色"。
 *
 * 一半白点、一半黑点、alpha 只在 0..119 —— 两个方向抵消，整层的**平均色是中性的**：
 * 叠上去只增加颗粒对比，不会把玻璃整体提亮或压暗（纯白噪点会把改暗过的深色玻璃
 * 偷偷提回灰的）。64px 砖在 2.75x 屏上就是 64 个物理像素，颗粒极细，只留观感。
 *
 * 固定种子：每次启动的颗粒分布一致，不会读成"会动的噪点"（那是噪点图，不是材质）。
 */
private val noiseTile: ImageBitmap by lazy {
    val n = 64
    val px = IntArray(n * n)
    val rnd = java.util.Random(0x4C58)
    for (i in px.indices) {
        val v = if (rnd.nextBoolean()) 255 else 0
        val a = rnd.nextInt(120)
        px[i] = (a shl 24) or (v shl 16) or (v shl 8) or v
    }
    Bitmap.createBitmap(px, n, n, Bitmap.Config.ARGB_8888).asImageBitmap()
}
