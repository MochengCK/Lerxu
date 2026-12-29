package com.lerxu.android.data

import android.content.Context
import android.os.Environment
import java.io.File

/**
 * 手机存储中的 .torrent 文件扫描器。
 *
 * 只做只读遍历：跳过隐藏目录和 Android 私有目录，按修改时间倒序返回，
 * 避免在初始化弹窗时被大量历史文件或不可访问目录拖慢。
 */
object TorrentScanner {

    data class Candidate(
        val name: String,
        val path: String,
        val size: Long,
        val lastModified: Long
    )

    private const val MAX_SCAN_DEPTH = 14
    private const val MAX_VISITED_DIRS = 24_000
    private val SKIP_DIRS = setOf(
        "android",
        "lost.dir",
        "\$recycle.bin",
        "system volume information"
    )

    fun scanDevice(
        context: Context,
        maxResults: Int = 200,
        isActive: () -> Boolean = { true }
    ): List<Candidate> {
        val roots = LinkedHashSet<File>()
        runCatching { Environment.getExternalStorageDirectory() }
            .getOrNull()
            ?.let { roots.add(it) }
        runCatching { context.getExternalFilesDirs(null) }
            .getOrNull()
            ?.forEach { dir ->
                // .../Android/data/<pkg>/files -> 上溯 4 层到共享存储根目录
                var p: File? = dir
                repeat(4) { p = p?.parentFile }
                if (p != null) roots.add(p)
            }
        return scanRoots(roots.toList(), maxResults = maxResults, isActive = isActive)
    }

    fun scanRoots(
        roots: List<File>,
        maxResults: Int = 200,
        isActive: () -> Boolean = { true }
    ): List<Candidate> {
        val queue = ArrayDeque<Pair<File, Int>>()
        val seen = HashSet<String>()
        roots.mapNotNull { runCatching { it.canonicalFile }.getOrNull() }
            .filter { it.isDirectory }
            .distinctBy { runCatching { it.canonicalPath }.getOrDefault(it.absolutePath) }
            .forEach { queue.add(it to 0) }

        val found = ArrayList<Candidate>()
        var visitedDirs = 0
        while (queue.isNotEmpty() && visitedDirs < MAX_VISITED_DIRS && found.size < maxResults) {
            if (!isActive()) break
            val (dir, depth) = queue.removeFirst()
            val canonical = runCatching { dir.canonicalPath }.getOrDefault(dir.absolutePath)
            if (!seen.add(canonical)) continue
            visitedDirs++
            val children = runCatching { dir.listFiles() }.getOrNull() ?: continue
            for (entry in children) {
                if (!isActive()) break
                val name = entry.name
                if (entry.isDirectory) {
                    if (depth + 1 > MAX_SCAN_DEPTH) continue
                    if (name.startsWith(".") || name.lowercase() in SKIP_DIRS) continue
                    queue.add(entry to depth + 1)
                } else if (name.endsWith(".torrent", ignoreCase = true) &&
                    !name.startsWith(".") &&
                    entry.isFile
                ) {
                    val size = runCatching { entry.length() }.getOrDefault(0L)
                    if (size > 0L && found.size < maxResults) {
                        found.add(
                            Candidate(
                                name = name,
                                path = entry.absolutePath,
                                size = size,
                                lastModified = runCatching { entry.lastModified() }.getOrDefault(0L)
                            )
                        )
                    }
                }
            }
        }
        return found.sortedWith(
            compareByDescending<Candidate> { it.lastModified }
                .thenBy { it.name.lowercase() }
        )
    }
}