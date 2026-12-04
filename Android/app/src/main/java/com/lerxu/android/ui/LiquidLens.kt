package com.lerxu.android.ui

import android.graphics.RenderEffect
import android.graphics.RuntimeShader
import android.os.Build
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.graphics.RenderEffect as ComposeRenderEffect
import androidx.compose.ui.graphics.asComposeRenderEffect

/**
 * 高亮片内部的**液态透镜**：**只有贴边那一圈折射，中间平坦不动**。
 *
 * 用户 2026-12-02 的口径改过两次，最终是："**应该是只有高亮状态的边缘折射才对，中间应该
 * 没有。**"（前两版分别是"整块等比放大"和"中心放得最多"，都不对 —— 中间一鼓，图标和
 * 文字就整块变肥、笔画被掰斜，那读起来是"被拉伸"，不是玻璃。）
 *
 * 真实玻璃片的读法：正面（正对着眼睛的那块平面）是平的，看过去 1:1 不变形；只有**侧面
 * 圆角那一圈**因为法线转了角度，把背景折进来 —— 所以折射只出现在紧贴轮廓的一条环带上，
 * 环带以里全是原样。
 *
 * 环带怎么算：拿**圆角矩形 SDF** 求"到轮廓的距离"，`u = dist / band`，
 * `w = 4u(1-u)` —— `u = 0`（轮廓上）为 0、`u = 0.5`（环带正中）最强、`u ≥ 1`（环带以里）
 * 归零。两头都是 0 意味着：**轮廓处与片子外的内容严格重合**（看不见接缝），**中间一个
 * 像素都不动**（图标文字清晰如前）。
 *
 * ⚠️ 这个效果**只能挂在 `Modifier.graphicsLayer { renderEffect = … }` 上**。同一套
 * `RenderEffect` 挂到「自己 `record` 出来的 `GraphicsLayer` 再 `drawLayer`」上时，
 * 属性存得进去（getter 读得回来）、但**就是不生效** —— 2026-12-02 晚实测：换成
 * `BlurEffect(14f)` 整块一个像素都不糊，换成恒返回纯红的 AGSL 更是一个红点都没有；
 * 同样的 `renderEffect` 挂在 `Modifier.graphicsLayer` 上则立刻见效（整条糊成一片）。
 * 所以调用方要用修饰符把内容包起来，**不要**走 `drawLayer`。
 *
 * 坐标约定：图层上的 `RenderEffect`，输入取样器的坐标就是**图层自己的像素坐标**，
 * 所以中心 / 尺寸 / 环宽都传 px。
 *
 * **API 33 以下返回 null**（`RuntimeShader` 是 33 才有的）：调用方退回"均匀放大 + 裁切"，
 * 效果糙一点但不会崩。
 */
@Composable
fun rememberLiquidLens(): LiquidLens? = remember {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        runCatching { LiquidLens() }.getOrNull()
    } else {
        null
    }
}

/**
 * 一枚"只在轮廓内侧一圈折射"的透镜。着色器只建一次，每帧重建 `RenderEffect`（见下）。
 */
class LiquidLens internal constructor() {

    private val shader = RuntimeShader(LENS_AGSL)

    /**
     * 按当前几何算出一枚可用的效果。
     *
     * ⚠️ **每次都要重新建**：`RenderEffect` 在创建时就把 `RuntimeShader` 的 uniform
     * 变成了自己的快照，之后再 `setFloatUniform` 它不会跟着变（实测：只建一次、后续只改
     * uniform 的话，着色器永远读到 `amount = 0`，画面和没挂效果一模一样 —— 这也是先怀疑
     * "效果不生效"的那一版真正踩到的坑）。
     *
     * 建一个 `RenderEffect` 只是一层 native 包装，按住 / 拖动这几百毫秒里每帧一枚可以接受。
     *
     * @param centerX / @param centerY 片子中心（图层像素坐标）
     * @param halfW / @param halfH 片子的半宽 / 半高（px）
     * @param band 折射带有多宽（px）：从左右轮廓往里这么深以里完全不动。
     * @param shift 带内中点处内容被推出的**像素数**（不是倍率）。
     */
    fun effectFor(
        centerX: Float,
        centerY: Float,
        halfW: Float,
        halfH: Float,
        band: Float,
        shift: Float
    ): ComposeRenderEffect {
        shader.setFloatUniform("center", centerX, centerY)
        shader.setFloatUniform("halfSize", halfW.coerceAtLeast(1f), halfH.coerceAtLeast(1f))
        shader.setFloatUniform("band", band.coerceAtLeast(1f))
        shader.setFloatUniform("shift", shift)
        return RenderEffect
            .createRuntimeShaderEffect(shader, "content")
            .asComposeRenderEffect()
    }
}

/**
 * `p` 是**输出**像素的位置，`src` 是它该去取样的**输入**位置。
 *
 * **只看横向**：`u = (半宽 - |dx|) / band`，再取 `4u(1-u)` 做钟形 —— 左右两端轮廓上 0、
 * 带内正中 1、往里归零；中间一大片（含全部图标文字）位移为 0、取样点原封不动。
 *
 * 位移用**像素**而不是倍率：`d / (1 + m)` 那种写法里位移 = `d·m`，`d` 在边缘有 130px，
 * `m = 0.24` 就是三十几像素 —— 一条竖笔画会被拉成一大片涂抹。
 *
 * 为什么不做成沿整圈轮廓（SDF）：试过，上下那两条长直边也会挂上环带，而 `Downloader`
 * 的下缘离片子底边只有几个像素 —— 字被卷出两个"勾"（2026-12-02 深夜实测）。何况胶囊
 * 的上下边是直的，直边上的折射本来几乎看不见，真正会被拖动的只有**左右两个端头**。
 */
private const val LENS_AGSL = """
uniform shader content;
uniform float2 center;
uniform float2 halfSize;
uniform float band;
uniform float shift;

half4 main(float2 p) {
    float2 d = p - center;
    // 到左右轮廓的距离：轮廓上 0、往内 band 像素到 1
    float u = clamp((halfSize.x - abs(d.x)) / band, 0.0, 1.0);
    // 单调衰减：轮廓处 1、往里线性归零。不用钟形 —— 钟形是"中间压得最狠、两头都不动"，
    // 一个字被从中间挤扁（实测字母 o 直接糊成一坨）；单调才是玻璃侧壁的样子：越贴边
    // 折得越多，往里飞快恢复原样。
    float w = 1.0 - u;
    // 取样点朝中心让开 shift 像素 —— 于是带内的内容被"推"向轮廓。
    // 用**固定像素位移**而不是倍率：倍率乘以半宽（约 130px）会算出二十几像素的位移，
    // 一条笔画被拉成一米长的涂抹（2026-12-02 深夜实测，边缘脏得像锯齿）。
    float dir = d.x >= 0.0 ? 1.0 : -1.0;
    float2 src = float2(p.x - dir * shift * w, p.y);

    return content.eval(src);
}
"""
