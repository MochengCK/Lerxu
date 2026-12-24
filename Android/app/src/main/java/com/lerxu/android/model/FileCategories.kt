package com.lerxu.android.model

import android.content.SharedPreferences
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonArray

/**
 * 下载完成后自动分类的一条规则（与桌面端「文件分类规则」同一份数据结构）。
 *
 * [key] 只在本地做稳定标识（引擎不关心，但 JSON 对象需要唯一键）；
 * [name] 是下载目录下要移入的文件夹名；[extensions] 不带点、小写。
 * `others` 是兜底分类：不配置扩展名，未命中任何规则的文件都会落到它的文件夹。
 */
data class FileCategoryRule(
    val key: String,
    val name: String,
    val extensions: List<String>
)

object FileCategories {
    const val PREF_KEY = "file_categories"
    const val OTHERS_KEY = "others"

    val defaults: List<FileCategoryRule> = listOf(
        FileCategoryRule("images", "image-files", listOf("jpg", "jpeg", "png", "gif", "bmp", "webp", "svg")),
        FileCategoryRule("documents", "document-files", listOf("pdf", "doc", "docx", "txt", "rtf", "xls", "xlsx", "ppt", "pptx")),
        FileCategoryRule("audio", "audio-files", listOf("mp3", "wav", "flac", "aac", "ogg", "wma")),
        FileCategoryRule("video", "video-files", listOf("mp4", "avi", "mkv", "mov", "wmv", "flv", "webm")),
        FileCategoryRule("archives", "archive-files", listOf("zip", "rar", "7z", "tar", "gz")),
        FileCategoryRule("programs", "program-files", listOf("exe", "msi", "dmg", "pkg", "deb", "rpm")),
        FileCategoryRule(OTHERS_KEY, "other-files", emptyList())
    )

    fun defaultsCopy(): List<FileCategoryRule> = defaults.map { it.copy(extensions = it.extensions.toList()) }

    /** 从偏好读出规则；没保存过或内容损坏时回退桌面端同款默认规则。 */
    fun load(prefs: SharedPreferences): List<FileCategoryRule> {
        val raw = prefs.getString(PREF_KEY, null)?.trim().orEmpty()
        if (raw.isEmpty()) return defaultsCopy()
        return parse(raw) ?: defaultsCopy()
    }

    fun save(prefs: SharedPreferences, rules: List<FileCategoryRule>) {
        prefs.edit().putString(PREF_KEY, toJson(rules)).apply()
    }

    /**
     * 序列化成引擎 `file-categories` 全局选项要求的 JSON：
     * `{ key: { name: "文件夹名", extensions: ["jpg", ...] } }`。
     */
    fun toJson(rules: List<FileCategoryRule>): String {
        val obj = buildJsonObject {
            rules.forEachIndexed { index, rule ->
                val key = rule.key.trim().ifEmpty { "category_$index" }
                put(key, buildJsonObject {
                    put("name", rule.name.trim())
                    putJsonArray("extensions") {
                        rule.extensions.forEach { add(JsonPrimitive(it)) }
                    }
                })
            }
        }
        return obj.toString()
    }

    private fun parse(raw: String): List<FileCategoryRule>? {
        val obj = runCatching { Json.parseToJsonElement(raw) as? JsonObject }.getOrNull() ?: return null
        val list = obj.mapNotNull { (key, element) ->
            val item = element as? JsonObject ?: return@mapNotNull null
            val name = (item["name"] as? JsonPrimitive)?.contentOrNull?.trim().orEmpty().ifEmpty { key }
            val exts = (item["extensions"] as? JsonArray)
                ?.mapNotNull { (it as? JsonPrimitive)?.contentOrNull?.trim()?.trimStart('.')?.lowercase()?.takeIf { s -> s.isNotEmpty() } }
                ?: emptyList()
            FileCategoryRule(key, name, exts)
        }
        return list.ifEmpty { null }
    }

    /** 把「jpg, .png；gif」这类输入整理成去重、无点、小写的扩展名列表。 */
    fun normalizeExtensions(raw: String): List<String> =
        raw.split(Regex("[,;，；\\s]+"))
            .map { it.trim().trimStart('.').lowercase() }
            .filter { it.isNotEmpty() }
            .distinct()

    fun extensionsText(rule: FileCategoryRule): String = rule.extensions.joinToString(",")
}
