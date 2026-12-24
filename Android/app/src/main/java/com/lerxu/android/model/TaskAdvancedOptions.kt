package com.lerxu.android.model

import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonPrimitive

/**
 * 新建任务弹窗「高级选项」二级弹窗里收集的任务级选项。
 *
 * 引擎 `task.add` 会把这些键原样收进任务选项（见 XferRust manager.rs 的
 * `collect_task_options` / `parse_task_headers`），只作用于本次新建的任务：
 * - 请求头：User-Agent / Referer / Cookie / Authorization（走 `header` 行）
 * - 代理：`all-proxy`
 * - HLS：`hls-variant` / `hls-write-mode` / `hls-concurrency` /
 *   `hls-segment-retries` / `hls-probe-size`
 * - 单任务限速：`max-download-limit` / `max-upload-limit`
 */
data class TaskAdvancedOptions(
    val userAgent: String = "",
    val referer: String = "",
    val cookie: String = "",
    val authorization: String = "",
    val allProxy: String = "",
    /** "" = 最高码率（默认），"worst" = 最低码率 */
    val hlsVariant: String = "",
    /** "" = 乱序落盘（默认），"ordered" = 顺序写入 */
    val hlsWriteMode: String = "",
    /** 空 = 自动（按全局 split / 每服务器连接数推导），否则 1..64 */
    val hlsConcurrency: String = "",
    /** 空 = 引擎默认（3 次），否则 1..10 */
    val hlsSegmentRetries: String = "",
    /** 默认开启分片大小探测；关闭时下发 `hls-probe-size=false` */
    val hlsProbeSize: Boolean = true,
    /** 空 = 跟随全局限速；支持 500K / 2M / 字节数 */
    val maxDownloadLimit: String = "",
    /** 空 = 跟随全局限速；支持 500K / 2M / 字节数 */
    val maxUploadLimit: String = ""
) {
    val hasAny: Boolean
        get() = userAgent.isNotBlank() || referer.isNotBlank() || cookie.isNotBlank() ||
            authorization.isNotBlank() || allProxy.isNotBlank() ||
            hlsVariant.isNotBlank() || hlsWriteMode.isNotBlank() ||
            hlsConcurrency.isNotBlank() || hlsSegmentRetries.isNotBlank() || !hlsProbeSize ||
            maxDownloadLimit.isNotBlank() || maxUploadLimit.isNotBlank()

    /** 请求头行：沿用桌面端 buildHeader 的格式 `Name: value`，空值不下发。 */
    fun headerLines(): List<String> = buildList {
        if (userAgent.isNotBlank()) add("User-Agent: ${userAgent.trim()}")
        if (referer.isNotBlank()) add("Referer: ${referer.trim()}")
        if (cookie.isNotBlank()) add("Cookie: ${cookie.trim()}")
        if (authorization.isNotBlank()) add("Authorization: ${authorization.trim()}")
    }

    /** 供 EngineRpcClient 合并进 task.add 参数的额外任务级选项。 */
    fun extraOptions(): Map<String, JsonElement> = buildMap {
        if (allProxy.isNotBlank()) put("all-proxy", JsonPrimitive(allProxy.trim()))
        if (hlsVariant.isNotBlank()) put("hls-variant", JsonPrimitive(hlsVariant))
        if (hlsWriteMode.isNotBlank()) put("hls-write-mode", JsonPrimitive(hlsWriteMode))
        if (hlsConcurrency.isNotBlank()) put("hls-concurrency", JsonPrimitive(hlsConcurrency.trim()))
        if (hlsSegmentRetries.isNotBlank()) put("hls-segment-retries", JsonPrimitive(hlsSegmentRetries.trim()))
        if (!hlsProbeSize) put("hls-probe-size", JsonPrimitive(false))
        if (maxDownloadLimit.isNotBlank()) put("max-download-limit", JsonPrimitive(maxDownloadLimit.trim()))
        if (maxUploadLimit.isNotBlank()) put("max-upload-limit", JsonPrimitive(maxUploadLimit.trim()))
    }

    /**
     * 校验数值型选项；返回 null 表示通过，否则返回错误类型，由弹窗映射成文案。
     */
    fun validate(): AdvancedOptionError? {
        val concurrency = hlsConcurrency.trim()
        if (concurrency.isNotEmpty()) {
            val n = concurrency.toIntOrNull()
            if (n == null || n !in 1..64) return AdvancedOptionError.HLS_CONCURRENCY
        }
        val retries = hlsSegmentRetries.trim()
        if (retries.isNotEmpty()) {
            val n = retries.toIntOrNull()
            if (n == null || n !in 1..10) return AdvancedOptionError.HLS_RETRIES
        }
        val limitRegex = Regex("^\\d+(?:\\.\\d+)?\\s*[kKmMgG]?$")
        if (maxDownloadLimit.isNotBlank() && !limitRegex.matches(maxDownloadLimit.trim())) {
            return AdvancedOptionError.RATE_LIMIT
        }
        if (maxUploadLimit.isNotBlank() && !limitRegex.matches(maxUploadLimit.trim())) {
            return AdvancedOptionError.RATE_LIMIT
        }
        return null
    }
}

enum class AdvancedOptionError {
    HLS_CONCURRENCY,
    HLS_RETRIES,
    RATE_LIMIT
}
