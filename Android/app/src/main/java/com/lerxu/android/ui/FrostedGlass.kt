package com.lerxu.android.ui

import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipPath

/**
 * 沿 [path] 的边画一圈**反光**（玻璃的"厚度"）。
 *
 * `Stroke(width * 2)` 再被 `clipPath(path)` 裁掉外半边 —— 这样线宽整条都落在形状内部，
 * 从外面看是一条贴着边的细亮线，不会读成"外面挂了圈光晕"（用户 2026-12-02 反对过：
 * "边框没必要有那种光晕效果"）。
 *
 * 亮度走上亮下暗（`topAlpha` → `bottomAlpha`）：光从上方来，上缘接光最亮，一路顺下去，
 * 下缘只留一点环境反光。**这是"边"的明暗，不是"面"的渐变**。
 *
 * 背景的模糊 / 平涂已经交给 Haze（`Modifier.hazeEffect`），这里只补它不画的那一层：
 * 一条贴着轮廓的亮边。
 */
fun DrawScope.drawGlassRim(
    path: Path,
    widthPx: Float,
    topAlpha: Float,
    bottomAlpha: Float
) {
    clipPath(path) {
        drawPath(path, glassRimBrush(topAlpha, bottomAlpha), style = Stroke(widthPx * 2f))
    }
}

/**
 * 反光那圈渐变的**画笔本身**，单独拎出来是为了能被缓存。
 *
 * 2026-12-04（性能）：玻璃每帧都会被 Haze 失效重画一次（列表在它身后滚，取景层一变就
 * 重绘），而 `Brush.verticalGradient` 每次都会造一个新的 Skia shader —— 60fps 下就是
 * 每秒六十个。**这组 alpha 只跟深浅主题走、跟动画无关**，所以调用方用
 * `remember` / `drawWithCache` 建一次就够。
 *
 * `endY` 走默认的无穷大：由绘制时的实际尺寸解析，同一枚 brush 可以喂给不同大小的玻璃。
 */
fun glassRimBrush(topAlpha: Float, bottomAlpha: Float): Brush = Brush.verticalGradient(
    0.00f to Color.White.copy(alpha = topAlpha),
    0.30f to Color.White.copy(alpha = topAlpha * 0.34f),
    0.62f to Color.White.copy(alpha = bottomAlpha * 0.30f),
    1.00f to Color.White.copy(alpha = bottomAlpha)
)
