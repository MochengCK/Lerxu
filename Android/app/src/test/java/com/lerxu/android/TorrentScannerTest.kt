package com.lerxu.android

import com.lerxu.android.data.TorrentScanner
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File

class TorrentScannerTest {

    @get:Rule
    val temp = TemporaryFolder()

    @Test
    fun scansNestedTorrentFilesAndSkipsHiddenAndroidDirs() {
        val root = temp.newFolder("storage")
        val downloads = File(root, "Download").apply { mkdirs() }
        val nested = File(root, "Movies/Collection").apply { mkdirs() }
        val hidden = File(root, ".hidden").apply { mkdirs() }
        val android = File(root, "Android/data").apply { mkdirs() }

        File(downloads, "ubuntu.torrent").writeBytes(ByteArray(64))
        File(nested, "Movie.TORRENT").writeBytes(ByteArray(32))
        File(hidden, "secret.torrent").writeBytes(ByteArray(8))
        File(android, "private.torrent").writeBytes(ByteArray(8))
        File(downloads, "readme.txt").writeText("not a torrent")
        File(downloads, ".hidden.torrent").writeBytes(ByteArray(8))
        File(downloads, "empty.torrent").writeBytes(ByteArray(0))

        val results = TorrentScanner.scanRoots(listOf(root))

        assertEquals(listOf("Movie.TORRENT", "ubuntu.torrent"), results.map { it.name })
        assertEquals(32L, results.first { it.name == "Movie.TORRENT" }.size)
    }

    @Test
    fun honorsCancellationAndResultLimit() {
        val root = temp.newFolder("storage2")
        for (i in 0 until 5) {
            File(root, "file$i.torrent").writeBytes(ByteArray(16))
        }
        val limited = TorrentScanner.scanRoots(listOf(root), maxResults = 3)
        assertEquals(3, limited.size)

        val canceled = TorrentScanner.scanRoots(listOf(root), isActive = { false })
        assertEquals(0, canceled.size)
    }
}