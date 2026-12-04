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
