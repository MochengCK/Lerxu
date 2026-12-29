package com.lerxu.android.ui

import android.content.Context
import com.lerxu.android.R
import com.lerxu.android.model.TaskInfo

/**
 * 工具函数 —— 格式化文件大小、速度、时间等
 */

/**
 * 1024 进制（与常见下载工具、浏览器的显示口径一致）：
 * 同一个 164,626,432 字节的文件，按 1000 进制会读成 164.6 MB，
 * 而其他下载工具显示 157.0 MB —— 对不上，所以这里按 1024 换算。
 */
fun formatBytes(bytes: Long): String {
    if (bytes <= 0) return "0 B"
    val sizes = arrayOf("B", "KB", "MB", "GB", "TB")
    var value = bytes.toDouble()
    var index = 0
    while (value >= 1024 && index < sizes.lastIndex) {
        value /= 1024
        index++
    }
    return if (index == 0) "$bytes B" else String.format("%.1f %s", value, sizes[index])
}

fun formatSpeed(bytesPerSec: Long): String {
    if (bytesPerSec <= 0) return "0 B/s"
    return formatBytes(bytesPerSec) + "/s"
}

/** BT 分享率：优先按上传量 / 总大小计算，缺失时回退引擎给出的 seedRatio */
fun taskShareRatio(task: TaskInfo): Double {
    if (task.totalLength > 0 && task.uploadLength > 0) {
        return task.uploadLength.toDouble() / task.totalLength.toDouble()
    }
    return if (task.seedRatio > 0) task.seedRatio else 0.0
}

/** 分享率统一显示两位小数（0.00 起步，与详情页口径一致） */
fun formatShareRatio(ratio: Double): String =
    String.format(java.util.Locale.US, "%.2f", if (ratio.isFinite() && ratio > 0) ratio else 0.0)

fun formatDuration(seconds: Long): String {
    if (seconds < 0) return "—"
    if (seconds == 0L) return "—"
    val h = seconds / 3600
    val m = (seconds % 3600) / 60
    val s = seconds % 60
    return when {
        h > 0 -> "${h}h ${m}m"
        m > 0 -> "${m}m ${s}s"
        else -> "${s}s"
    }
}

/**
 * 任务卡片右下角的剩余时间，格式与桌面端 timeFormat 保持一致：
 * 「剩余 1时 2分 3秒」/「剩余 超过一天」。
 */
fun formatRemainingTime(context: Context, seconds: Long): String {
    if (seconds <= 0) return ""
    if (seconds > 86400) {
        return context.getString(R.string.remaining, context.getString(R.string.duration_gt1d))
    }
    var secs = seconds
    val result = StringBuilder()
    if (secs > 3600) {
        result.append(secs / 3600)
            .append(context.getString(R.string.duration_hour))
            .append(' ')
        secs %= 3600
    }
    if (secs > 60) {
        result.append(secs / 60)
            .append(context.getString(R.string.duration_minute))
            .append(' ')
        secs %= 60
    }
    result.append(secs).append(context.getString(R.string.duration_second))
    return context.getString(R.string.remaining, result.toString())
}

fun formatProgress(task: TaskInfo): String {
    return "${task.percent}% (${formatBytes(task.completedLength)} / ${formatBytes(task.totalLength)})"
}

/** 完成/错误时间的展示格式：当天 HH:mm，昨天加前缀，同年「M月d日」，跨年带年份 */
fun formatFinishedTime(context: Context, timestamp: Long): String {
    if (timestamp <= 0) return ""
    val cal = java.util.Calendar.getInstance().apply { timeInMillis = timestamp }
    val now = java.util.Calendar.getInstance()
    fun pad(v: Int) = v.toString().padStart(2, '0')
    val hm = "${pad(cal.get(java.util.Calendar.HOUR_OF_DAY))}:${pad(cal.get(java.util.Calendar.MINUTE))}"
    val yesterday = java.util.Calendar.getInstance().apply {
        add(java.util.Calendar.DAY_OF_YEAR, -1)
    }
    val sameYear = now.get(java.util.Calendar.YEAR) == cal.get(java.util.Calendar.YEAR)
    return when {
        now.get(java.util.Calendar.YEAR) == cal.get(java.util.Calendar.YEAR) &&
            now.get(java.util.Calendar.DAY_OF_YEAR) == cal.get(java.util.Calendar.DAY_OF_YEAR) -> hm
        yesterday.get(java.util.Calendar.YEAR) == cal.get(java.util.Calendar.YEAR) &&
            yesterday.get(java.util.Calendar.DAY_OF_YEAR) == cal.get(java.util.Calendar.DAY_OF_YEAR) -> context.getString(R.string.yesterday, hm)
        sameYear -> context.getString(R.string.month_day, cal.get(java.util.Calendar.MONTH) + 1, cal.get(java.util.Calendar.DAY_OF_MONTH), hm)
        else -> "${cal.get(java.util.Calendar.YEAR)}/${cal.get(java.util.Calendar.MONTH) + 1}/${cal.get(java.util.Calendar.DAY_OF_MONTH)} $hm"
    }
}

/**
 * 任务状态色：与桌面端共用同一套取值（桌面来源 `src/shared/colors.json`，
 * 主列表状态点与进度条都读它），两种主题下都不变——桌面就是这么做的。
 * `awaiting_selection` 是安卓特有的「待勾选文件」状态，对应桌面
 * TaskProgress 的 pendingSelection 色 `#f0ad4e`。
 */
fun statusColor(status: String): Long = when (status) {
    "active" -> 0xFF1A7FE0  // --lc-color-primary（下载中）
    "seeding" -> 0xFF2ACB42 // complete 同色（做种中）
    "waiting" -> 0xFF737373
    "awaiting_selection" -> 0xFFF0AD4E // pendingSelection
    "paused" -> 0xFF737373
    "complete" -> 0xFF2ACB42
    "error" -> 0xFFFF6157
    "removed" -> 0xFF737373
    else -> 0xFF737373
}

fun statusText(context: Context, status: String): String = when (status) {
    "active" -> context.getString(R.string.status_active)
    "seeding" -> context.getString(R.string.status_seeding)
    "waiting" -> context.getString(R.string.status_waiting)
    "awaiting_selection" -> context.getString(R.string.status_awaiting_selection)
    "paused" -> context.getString(R.string.status_paused)
    "complete" -> context.getString(R.string.status_complete)
    "error" -> context.getString(R.string.status_error)
    "removed" -> context.getString(R.string.status_removed)
    else -> status
}
