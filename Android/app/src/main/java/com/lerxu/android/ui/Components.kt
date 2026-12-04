package com.lerxu.android.ui

import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.snap
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp

/**
 * 共享 UI 组件 —— 状态图标、状态徽章、圆角进度条
 */

fun statusIcon(status: String): ImageVector = when (status) {    "active" -> LerxuIcons.Download
    "waiting" -> LerxuIcons.Schedule
    "paused" -> LerxuIcons.PauseCircle
    "complete" -> LerxuIcons.CheckCircle
    "error" -> LerxuIcons.ErrorOutline
    "removed" -> LerxuIcons.RemoveCircle
    else -> LerxuIcons.Download
}

/** 状态徽章 —— 彩色小胶囊，含图标与状态文案 */
@Composable
fun StatusPill(status: String, modifier: Modifier = Modifier) {
    val context = androidx.compose.ui.platform.LocalContext.current
    val color = Color(statusColor(status))
    Surface(
        color = color.copy(alpha = 0.14f),
        shape = CircleShape,
        modifier = modifier
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Icon(
                statusIcon(status),
                contentDescription = null,
                modifier = Modifier.size(11.dp),
                tint = color
            )
            Spacer(Modifier.width(4.dp))
            Text(
                statusText(context, status),
                style = MaterialTheme.typography.labelSmall,
                color = color
            )
        }
    }
}

/** 圆角进度条 —— 平滑动画、全圆角端点；indeterminate 用于总大小未知（如磁力解析中）的任务 */
@Composable
fun RoundedProgressBar(
    progress: Float,
    color: Color,
    trackColor: Color,
    modifier: Modifier = Modifier,
    height: Dp = 6.dp,
    shape: androidx.compose.ui.graphics.Shape = CircleShape,
    animate: Boolean = true,
    indeterminate: Boolean = false
) {
    if (indeterminate) {
        val transition = rememberInfiniteTransition(label = "indeterminateBar")
        val shift by transition.animateFloat(
            initialValue = -0.4f,
            targetValue = 1f,
            animationSpec = infiniteRepeatable(
                tween(1300, easing = LinearEasing),
                RepeatMode.Restart
            ),
            label = "segmentShift"
        )
        Box(
            modifier
                .fillMaxWidth()
                .height(height)
                .clip(shape)
                .background(trackColor)
        ) {
            // 一段 40% 宽的小条沿轨道循环滑动，表达"进行中但进度未知"
            BoxWithConstraints(Modifier.fillMaxSize()) {
                val trackWidth = maxWidth
                Box(
                    Modifier
                        .offset(x = trackWidth * shift)
                        .width(trackWidth * 0.4f)
                        .fillMaxHeight()
                        .clip(shape)
                        .background(color)
                )
            }
        }
        return
    }
    val p by animateFloatAsState(
        targetValue = progress.coerceIn(0f, 1f),
        animationSpec = if (animate) tween(350, easing = FastOutSlowInEasing) else snap(),
        label = "progress"
    )
    // 外层轨道必须占满整行：否则宽度由进度填充撑出，0% 时整个条宽度为 0，轨道不可见
    Box(
        modifier
            .fillMaxWidth()
            .height(height)
            .clip(shape)
            .background(trackColor)
    ) {
        Box(
            Modifier
                .fillMaxHeight()
                .fillMaxWidth(p)
                .clip(shape)
                .background(color)
        )
    }
}

/**
 * 全应用**唯一**的一枚「选中圆点」：未选 = 一圈细环，选中 = 环 + 实心圆点。
 *
 * 历史记录（行内 + 多选栏）、下载器任务卡、下载器移除控制栏三处共用这一枚 ——
 * 2026-12-04 用户："勾选框的样式……都改为跟历史记录里的勾选框样式一致。"
 *
 * 用画而不是 `LerxuIcons.CheckCircle / Circle`：图标字号 18dp 时描边会跟着缩到
 * 1dp 以下，深色下几乎看不见；这里固定 1.5dp 环，选中态再补一枚 8dp 的实心点，
 * 两种状态的外径完全一致（不会"选中了整行像抖了一下"）。
 */
@Composable
fun SelectDot(
    selected: Boolean,
    modifier: Modifier = Modifier
) {
    val colorScheme = MaterialTheme.colorScheme
    val ring by animateColorAsState(
        targetValue = if (selected) {
            colorScheme.primary
        } else {
            colorScheme.onSurfaceVariant.copy(alpha = 0.55f)
        },
        animationSpec = tween(160),
        label = "selectDotRing"
    )
    val dotScale by animateFloatAsState(
        targetValue = if (selected) 1f else 0f,
        animationSpec = spring(dampingRatio = 0.6f, stiffness = 900f),
        label = "selectDotFill"
    )
    Box(
        modifier = modifier.size(18.dp),
        contentAlignment = Alignment.Center
    ) {
        Box(
            modifier = Modifier
                .size(18.dp)
                .clip(CircleShape)
                .border(1.5.dp, ring, CircleShape)
        )
        Box(
            modifier = Modifier
                .size(8.dp)
                .graphicsLayer {
                    scaleX = dotScale
                    scaleY = dotScale
                }
                .clip(CircleShape)
                .background(colorScheme.primary)
        )
    }
}
