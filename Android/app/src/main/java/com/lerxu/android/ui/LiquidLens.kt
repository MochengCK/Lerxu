package com.lerxu.android.ui

import android.graphics.RenderEffect
import android.graphics.RuntimeShader
import android.os.Build
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.graphics.RenderEffect as ComposeRenderEffect
import androidx.compose.ui.graphics.asComposeRenderEffect
import kotlin.math.min

/**
 * 高亮片内部的**液态透镜**：贴边那一圈折射（+ 色散），中间平坦不动。
 *
 * 着色器直接取自 **Kyant0/AndroidLiquidGlass**（Apache-2.0，`backdrop/internal/Shaders.kt`
 * 的 `RoundedRectRefractionWithDispersionShaderString`），只把 `cornerRadii: float4` 收成
 * 一个 `cornerRadius`（我们这里永远是胶囊，四角半径一致），其余算式逐行保留。
 *
 * 为什么换掉自己写的那一版（2026-12-03）：
 * 上一版只沿**横向**算距离、用线性衰减、色散是"R/B 各偏 ±0.42dp"，结果一是色散只出现在
 * 左右两端、看着像贴了一圈彩边，二是偏出来的三层笔画读作"重影"。上游这套对这两点都有
 * 明确答案：
 *
 * ① **衰减用圆的矢高** `1 - sqrt(1 - t²)`。`t = 1` 在轮廓上、`t = 0` 在折射带内缘：
 *    轮廓处导数为 ∞（压成一条几乎看不出厚度的细带），内缘导数为 0（平滑归零，接缝
 *    不可见）。线性衰减做不到这一点 —— 轮廓上会留下一道"突然开始弯曲"的折痕。
 *    位移量 `d = circleMap(...) * refractionAmount`，**只在 `refractionHeight` 那条带里
 *    非零**，带以里 `content.eval(coord)` 原样返回（中间的字一个像素都不动）。
 *
 * ② **色散不是"R/B 各偏几个像素"，是沿折射方向做光谱采样**：`dispersionIntensity =
 *    ca * (x·y)/(halfW·halfH)` —— 两个方向中心线上为 0、**四个角处最大**，符号还随象限
 *    翻转（所以色散只在弯曲的端头出现，直边上没有）；偏移量 `d·grad·intensity` 乘的是
 *    同一个衰减 `d`，因此内缘同样归零。再按红→橙→黄→绿→青→蓝→紫取 7 次、每色只取自己
 *    那个通道加权合成 —— 这是 Abbe 色散的样子（一道光谱渐变），不是三层错位的字。
 *
 * ③ **法线用 SDF 梯度**（`gradSdRoundedRect`），再用 `depthEffect` 混一点径向分量，
 *    于是折射自动跟随轮廓的弯曲，果冻形变时也跟着变，不用另算。
 *
 * ④ **位移要封顶**（`maxShift`）。矢高在轮廓处导数为 ∞，不封的时候贴边那一两像素能算出
 *    四十多像素的位移，把片子底缘那排字整片卷进带里 —— 实测两团糊掉的角。
 *
 * ⚠️ 这块 UI 的固有限制（2026-12-03 实测，别再当成 bug 找）：片子里**内容离轮廓很远**
 * （字底距下缘约 42px，而带 26dp≈71px 的中段只剩四分之一的位移量），所以色散只会落在
 * 那排字的**两端**和轮廓附近，字本身不会整块重影。想让它更明显只有两条路：把片子做矮
 * （内容贴近轮廓），或者把位移放大（轮廓处会开始涂抹）。上游之所以一眼就看见彩边，是
 * 因为它那枚胶囊里塞满了一个大图标，边缘直接压着内容。
 *
 * ⚠️ 这个效果**只能挂在 `Modifier.graphicsLayer { renderEffect = … }` 上**（实测：同一套
 * `RenderEffect` 挂到「自己 `record` 出来的 `GraphicsLayer` 再 `drawLayer`」上时会静默
 * 不生效）。调用方把内容包进修饰符，不要走 `drawLayer`。
 *
 * **API 33 以下返回 null**（`RuntimeShader` 是 33 才有的）：调用方退回"均匀放大 + 裁切"。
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
 * 一枚"只在轮廓内侧一圈折射 + 色散"的透镜。着色器只建一次，每帧重建 `RenderEffect`（见下）。
 */
class LiquidLens internal constructor() {

    private val shader = RuntimeShader(LENS_AGSL)

    /**
     * 上一次建出来的效果，以及它**建成时**那组几何。
     *
     * 2026-12-04（性能）：`effectFor` 是在 `graphicsLayer` 的绘制块里调的 —— 按住那 300ms
     * 里每帧都会喊一次。而每喊一次就得新建一枚 `RenderEffect`（uniform 在建的时候被快照
     * 住了，改不动，见 [effectFor] 的说明），那就是每帧一个 native 对象 + 一条新的着色
     * 管线。抬手之后参数就不变了，却在同一组数上反复重建。
     *
     * 所以拿"参数有没有变"挡一下：几何差不到 0.05px 就复用上一枚（0.05px 在屏幕上连
     * 半个物理像素都不到，肉眼看不出）。稳态下重建次数归零，只有真的在动的那几帧才建。
     */
    private var cachedParams: FloatArray? = null
    private var cachedEffect: ComposeRenderEffect? = null

    /**
     * 按当前几何算出一枚可用的效果。
     *
     * ⚠️ **每次都要重新建**：`RenderEffect` 在创建时就把 `RuntimeShader` 的 uniform 变成了
     * 自己的快照，之后再 `setFloatUniform` 它不跟着变（实测：只建一次、后续只改 uniform
     * 的话，着色器永远读到 `amount = 0`，画面和没挂效果一模一样）。建一个只是一层 native
     * 包装，按住这几百毫秒里每帧一枚可以接受。
     *
     * 坐标约定：图层上的 `RenderEffect`，输入取样器的坐标就是**图层自己的像素坐标**。
     * 所以 [left] / [top] 是片子在这个图层里的左上角，[width] / [height] 是片子尺寸 ——
     * 图层是整个导航栏时，靠这两个值把片子的 SDF 摆到正确位置。
     *
     * @param band 折射带有多宽（px）：从轮廓往里这么深以里完全不动。
     * @param amount 带内轮廓处内容被拉动的**像素数**。
     * @param dispersion 色散强度（0 = 不做，0.5 已足够"隐约一道彩边"）。
     */
    fun effectFor(
        left: Float,
        top: Float,
        width: Float,
        height: Float,
        band: Float,
        amount: Float,
        dispersion: Float,
        maxShift: Float,
        dispersionMax: Float
    ): ComposeRenderEffect {
        val params = floatArrayOf(
            left, top, width, height, band, amount, dispersion, maxShift, dispersionMax
        )
        cachedEffect?.let { hit ->
            val prev = cachedParams
            if (prev != null) {
                var same = true
                for (i in params.indices) {
                    if (kotlin.math.abs(params[i] - prev[i]) > 0.05f) {
                        same = false
                        break
                    }
                }
                if (same) return hit
            }
        }

        shader.setFloatUniform("size", width.coerceAtLeast(1f), height.coerceAtLeast(1f))
        shader.setFloatUniform("offset", -left, -top)
        shader.setFloatUniform("cornerRadius", min(width, height) / 2f)
        shader.setFloatUniform("refractionHeight", band.coerceAtLeast(1f))
        // 负号 = 取样点往**里**让，于是带内的内容被"推"向轮廓（厚玻璃侧壁的读法）
        shader.setFloatUniform("refractionAmount", -amount)
        shader.setFloatUniform("depthEffect", 1f)
        shader.setFloatUniform("chromaticAberration", dispersion.coerceIn(0f, 2f))
        shader.setFloatUniform("maxShift", maxShift)
        shader.setFloatUniform("dispersionMax", dispersionMax.coerceAtLeast(0f))
        return RenderEffect
            .createRuntimeShaderEffect(shader, "content")
            .asComposeRenderEffect()
            .also { created ->
                cachedParams = params
                cachedEffect = created
            }
    }
}

/**
 * 上游原文（Apache-2.0，Kyant0/AndroidLiquidGlass）去掉 `radiusAt` 之后的版本。
 *
 * `coord` 是**输出**像素的位置，`content.eval(...)` 是它该去取样的输入位置。
 */
private const val LENS_AGSL = """
uniform shader content;
uniform float2 size;
uniform float2 offset;
uniform float cornerRadius;
uniform float refractionHeight;
uniform float refractionAmount;
uniform float depthEffect;
uniform float chromaticAberration;
uniform float maxShift;
uniform float dispersionMax;

float sdRoundedRect(float2 coord, float2 halfSize, float radius) {
    float2 cornerCoord = abs(coord) - (halfSize - float2(radius));
    float outside = length(max(cornerCoord, 0.0)) - radius;
    float inside = min(max(cornerCoord.x, cornerCoord.y), 0.0);
    return outside + inside;
}

float2 gradSdRoundedRect(float2 coord, float2 halfSize, float radius) {
    float2 cornerCoord = abs(coord) - (halfSize - float2(radius));
    if (cornerCoord.x >= 0.0 || cornerCoord.y >= 0.0) {
        return sign(coord) * normalize(max(cornerCoord, 0.0));
    } else {
        float gradX = step(cornerCoord.y, cornerCoord.x);
        return sign(coord) * float2(gradX, 1.0 - gradX);
    }
}

float circleMap(float x) {
    return 1.0 - sqrt(1.0 - x * x);
}

half4 main(float2 coord) {
    float2 halfSize = size * 0.5;
    float2 centeredCoord = (coord + offset) - halfSize;
    float sd = sdRoundedRect(centeredCoord, halfSize, cornerRadius);
    // 带以里：原样返回 —— 中间的字、图标一个像素都不动
    if (-sd >= refractionHeight) {
        return content.eval(coord);
    }
    sd = min(sd, 0.0);
    float d = circleMap(1.0 - -sd / refractionHeight) * refractionAmount;
    // 位移封顶：矢高曲线在轮廓上导数无穷，紧贴轮廓那一两像素会算出很大的位移，把
    // 片子底部两个端头的内容整片"拉"进来（实测是一团糊掉的角）。封顶之后轮廓处也
    // 只是轻轻折一下，色散幅度随之收敛到几像素 —— 这才是"隐约一道彩边"。
    d = clamp(d, -maxShift, 0.0);
    float gradRadius = min(cornerRadius * 1.5, min(halfSize.x, halfSize.y));
    float2 grad = normalize(
        gradSdRoundedRect(centeredCoord, halfSize, gradRadius) + depthEffect * normalize(centeredCoord)
    );
    float2 refractedCoord = coord + d * grad;
    // 胶囊没有"四个角"，上游的 x·y 门控在这里会把色散全压成 0（端头赤道 y≈0、直边 x≈0）。
    // 改成按**曲率**门控：只有两端那段半圆（|x| 超过直段）才散，直边上一律不散 ——
    // 这跟物理一致（平面侧壁不偏折，曲面侧壁才偏折），也正好对上"色散跟着弯曲走"。
    float flatHalf = max(halfSize.x - cornerRadius, 0.0);
    float curvature = clamp((abs(centeredCoord.x) - flatHalf) / max(cornerRadius, 1.0), 0.0, 1.0);
    // 色散只允许落在**最外侧那一段**：玻璃边缘的折射率差本来就集中在极薄的一圈，
    // 往里越深越弱。2026-12-03 用户："**其他应用虽然有色散，但不会导致那个选项被色散
    // 弄的看不清什么东西**" —— 上一版把色散乘到整条带上（带内每一层都取 7 次样），
    // 文字被抹成一团。现在 `rim` 在最外侧 45% 的带内线性衰减到 0。
    float rim = clamp(1.0 - (-sd) / max(refractionHeight * 0.45, 1.0), 0.0, 1.0);
    float dispersionIntensity = chromaticAberration * curvature * rim;
    // 色散强度为 0 时（直边上的整条带、以及没按住时的常态），七个采样点的坐标**完全
    // 相同** —— 七次取样和一次取样是同一张图。这里直接短路掉那六次多余取样：胶囊的
    // 长边是直段（curvature = 0），那一片恰好是带内面积最大的地方，省下来的就是它。
    if (dispersionIntensity < 0.002) {
        return content.eval(refractedCoord);
    }
    // 纵向压掉大半：胶囊的长边（上下两条）法线朝上/下，全量位移会把图标和字**纵向拽长**
    // （用户 2026-12-03："按住高亮状态后……上下两边就会被拉长"）。
    float2 dispDir = float2(grad.x, grad.y * 0.45);
    float2 dispersedCoord = d * dispDir * dispersionIntensity;
    // 色散偏移再封一道绝对值：7 次采样里最外面那一层可能偏出一个字的宽度。
    dispersedCoord = clamp(dispersedCoord, -dispersionMax, dispersionMax);
    half4 color = half4(0.0);
    half4 red = content.eval(refractedCoord + dispersedCoord);
    color.r += red.r / 3.5;
    color.a += red.a / 7.0;
    half4 orange = content.eval(refractedCoord + dispersedCoord * (2.0 / 3.0));
    color.r += orange.r / 3.5;
    color.g += orange.g / 7.0;
    color.a += orange.a / 7.0;
    half4 yellow = content.eval(refractedCoord + dispersedCoord * (1.0 / 3.0));
    color.r += yellow.r / 3.5;
    color.g += yellow.g / 3.5;
    color.a += yellow.a / 7.0;
    half4 green = content.eval(refractedCoord);
    color.g += green.g / 3.5;
    color.a += green.a / 7.0;
    half4 cyan = content.eval(refractedCoord - dispersedCoord * (1.0 / 3.0));
    color.g += cyan.g / 3.5;
    color.b += cyan.b / 3.0;
    color.a += cyan.a / 7.0;
    half4 blue = content.eval(refractedCoord - dispersedCoord * (2.0 / 3.0));
    color.b += blue.b / 3.0;
    color.a += blue.a / 7.0;
    half4 purple = content.eval(refractedCoord - dispersedCoord);
    color.r += purple.r / 7.0;
    color.b += purple.b / 3.0;
    color.a += purple.a / 7.0;
    return color;
}
"""
