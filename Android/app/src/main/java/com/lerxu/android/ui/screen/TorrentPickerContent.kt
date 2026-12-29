package com.lerxu.android.ui.screen

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.dp
import com.lerxu.android.R
import com.lerxu.android.data.TorrentScanner
import com.lerxu.android.model.TaskFile
import com.lerxu.android.ui.LerxuIcons
import com.lerxu.android.ui.formatBytes
import com.lerxu.android.ui.theme.AppCorner
import java.io.File
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * 种子已有数据校验的单文件展示状态（选择要下载的文件列表右下角）。
 * 由 `task.previewBt` 的 verifying/done 响应映射而来；
 * [exists] 为 false（磁盘上不存在）时列表不显示任何校验信息。
 */
internal data class TorrentFileVerifyState(
    val exists: Boolean = true,
    val verifying: Boolean = false,
    val verifiedLength: Long = 0L,
    val percent: Int = 0
)

/**
 * 种子文件选择器的全屏贴边面板内容（与设置/历史弹窗同一套 SheetPanel 外壳）：
 * 自动扫描结果 -> 勾选要下载的文件 -> 只有点「开始下载」才真正创建任务。
 */
@Composable
internal fun TorrentPickerSheetContent(
    selectedName: String,
    selectedPath: String?,
    dirLabel: String,
    needsPermission: Boolean,
    scanning: Boolean,
    candidates: List<TorrentScanner.Candidate>,
    scanError: String?,
    previewLoading: Boolean,
    previewError: String?,
    previewFiles: List<TaskFile>,
    selection: Set<Int>,
    verifyStates: Map<Int, TorrentFileVerifyState> = emptyMap(),
    submitting: Boolean,
    submitError: String?,
    onBack: () -> Unit,
    onBackToList: () -> Unit,
    onRequestPermission: () -> Unit,
    onRescan: () -> Unit,
    onBrowseFile: () -> Unit,
    onPickDir: () -> Unit,
    onPickCandidate: (TorrentScanner.Candidate) -> Unit,
    onToggleFile: (Int) -> Unit,
    onSetSelection: (Set<Int>) -> Unit,
    onConfirm: () -> Unit
) {
    val colorScheme = MaterialTheme.colorScheme
    val inPreview = previewLoading || previewError != null || previewFiles.isNotEmpty()
    val headerTitle = if (inPreview) {
        stringResource(R.string.select_files_title)
    } else {
        stringResource(R.string.select_torrent_file)
    }
    val showBottomActions = !inPreview && !scanning

    Column(
        modifier = Modifier
            .fillMaxSize()
            .navigationBarsPadding()
    ) {
        SettingsSheetHeader(
            title = headerTitle,
            onBack = if (inPreview) onBackToList else onBack
        )
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .weight(1f)
        ) {
            when {
                previewLoading -> CenteredHint {
                    CircularProgressIndicator(
                        modifier = Modifier.size(32.dp),
                        strokeWidth = 3.dp,
                        color = colorScheme.primary
                    )
                    Spacer(Modifier.height(14.dp))
                    Text(
                        stringResource(R.string.previewing_torrent),
                        style = MaterialTheme.typography.bodyMedium,
                        color = colorScheme.onSurfaceVariant
                    )
                }

                previewFiles.isNotEmpty() -> Column(
                    modifier = Modifier
                        .fillMaxSize()
                        .padding(horizontal = 12.dp)
                ) {
                    Spacer(Modifier.height(6.dp))
                    TorrentSeedInfoRow(
                        selectedName = selectedName,
                        selectedPath = selectedPath
                    )
                    Spacer(Modifier.height(2.dp))
                    TorrentPreviewSummaryRow(
                        files = previewFiles,
                        selection = selection,
                        onToggleAll = {
                            onSetSelection(
                                if (previewFiles.isNotEmpty() && selection.size == previewFiles.size) {
                                    emptySet()
                                } else {
                                    previewFiles.indices.toSet()
                                }
                            )
                        }
                    )
                    Spacer(Modifier.height(8.dp))
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 4.dp)
                            .height(1.dp)
                            .background(colorScheme.onSurfaceVariant.copy(alpha = 0.25f))
                    )
                    Spacer(Modifier.height(8.dp))
                    TorrentFileList(
                        files = previewFiles,
                        selection = selection,
                        onToggle = onToggleFile,
                        verifyStates = verifyStates,
                        modifier = Modifier
                            .fillMaxWidth()
                            .weight(1f),
                        fillHeight = true,
                        showBackground = false
                    )
                    submitError?.let { message ->
                        Text(
                            text = message,
                            style = MaterialTheme.typography.bodySmall,
                            color = colorScheme.error,
                            modifier = Modifier.padding(top = 8.dp)
                        )
                    }
                    TorrentSelectionActions(
                        total = previewFiles.size,
                        selectedCount = selection.size,
                        submitting = submitting,
                        onToggleAll = {
                            onSetSelection(
                                if (selection.size == previewFiles.size) emptySet()
                                else previewFiles.indices.toSet()
                            )
                        },
                        onConfirm = onConfirm,
                        modifier = Modifier.padding(start = 8.dp, end = 8.dp, top = 6.dp, bottom = 12.dp),
                        showSelectionSummary = false,
                        dirLabel = dirLabel,
                        onPickDir = onPickDir
                    )
                }

                previewError != null -> CenteredHint {
                    Icon(
                        LerxuIcons.ErrorOutline,
                        contentDescription = null,
                        modifier = Modifier.size(40.dp),
                        tint = colorScheme.error
                    )
                    Spacer(Modifier.height(12.dp))
                    Text(
                        text = stringResource(R.string.preview_torrent_failed, previewError),
                        style = MaterialTheme.typography.bodyMedium,
                        color = colorScheme.onSurfaceVariant,
                        textAlign = TextAlign.Center
                    )
                    Spacer(Modifier.height(18.dp))
                    Row(
                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(
                            text = stringResource(R.string.back_to_torrent_list),
                            style = MaterialTheme.typography.labelLarge,
                            color = colorScheme.primary,
                            modifier = Modifier
                                .clip(RoundedCornerShape(AppCorner))
                                .clickable(onClick = onBackToList)
                                .padding(horizontal = 10.dp, vertical = 8.dp)
                        )
                        Text(
                            text = stringResource(R.string.browse_torrent_file),
                            style = MaterialTheme.typography.labelLarge,
                            color = colorScheme.primary,
                            modifier = Modifier
                                .clip(RoundedCornerShape(AppCorner))
                                .clickable(onClick = onBrowseFile)
                                .padding(horizontal = 10.dp, vertical = 8.dp)
                        )
                    }
                }

                needsPermission -> CenteredHint {
                    Icon(
                        LerxuIcons.Folder,
                        contentDescription = null,
                        modifier = Modifier.size(42.dp),
                        tint = colorScheme.onSurfaceVariant
                    )
                    Spacer(Modifier.height(12.dp))
                    Text(
                        text = stringResource(R.string.torrent_storage_permission_needed),
                        style = MaterialTheme.typography.bodyMedium,
                        color = colorScheme.onSurfaceVariant,
                        textAlign = TextAlign.Center
                    )
                    Spacer(Modifier.height(16.dp))
                    Button(
                        onClick = onRequestPermission,
                        shape = RoundedCornerShape(AppCorner),
                        modifier = Modifier.height(44.dp)
                    ) {
                        Text(stringResource(R.string.grant_storage_permission))
                    }
                }

                scanning -> CenteredHint {
                    CircularProgressIndicator(
                        modifier = Modifier.size(32.dp),
                        strokeWidth = 3.dp,
                        color = colorScheme.primary
                    )
                    Spacer(Modifier.height(14.dp))
                    Text(
                        stringResource(R.string.scanning_torrents),
                        style = MaterialTheme.typography.bodyMedium,
                        color = colorScheme.onSurfaceVariant
                    )
                }

                else -> Column(
                    modifier = Modifier
                        .fillMaxSize()
                        .padding(horizontal = 12.dp)
                ) {
                    if (scanError != null) {
                        Text(
                            text = scanError,
                            style = MaterialTheme.typography.labelMedium,
                            color = colorScheme.error,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier.padding(top = 2.dp, bottom = 8.dp)
                        )
                    }
                    if (candidates.isEmpty()) {
                        CenteredHint(modifier = Modifier.weight(1f)) {
                            Icon(
                                LerxuIcons.TorrentFile,
                                contentDescription = null,
                                modifier = Modifier.size(46.dp),
                                tint = colorScheme.onSurfaceVariant.copy(alpha = 0.7f)
                            )
                            Spacer(Modifier.height(12.dp))
                            Text(
                                stringResource(R.string.no_torrents_found),
                                style = MaterialTheme.typography.titleSmall,
                                fontWeight = FontWeight.SemiBold
                            )
                            Spacer(Modifier.height(6.dp))
                            Text(
                                stringResource(R.string.no_torrents_hint),
                                style = MaterialTheme.typography.bodySmall,
                                color = colorScheme.onSurfaceVariant,
                                textAlign = TextAlign.Center,
                                modifier = Modifier.padding(horizontal = 24.dp)
                            )
                        }
                    } else {
                        LazyColumn(
                            modifier = Modifier
                                .fillMaxWidth()
                                .weight(1f),
                            verticalArrangement = Arrangement.spacedBy(2.dp),
                            contentPadding = PaddingValues(bottom = 8.dp)
                        ) {
                            items(candidates, key = { it.path }) { candidate ->
                                TorrentCandidateRow(
                                    candidate = candidate,
                                    onClick = { onPickCandidate(candidate) }
                                )
                            }
                        }
                    }
                }
            }
        }

        if (showBottomActions) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(start = 20.dp, end = 20.dp, top = 6.dp, bottom = 12.dp),
                horizontalArrangement = Arrangement.spacedBy(12.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                TorrentBrowserActionButton(
                    text = stringResource(R.string.rescan_torrents),
                    onClick = onRescan,
                    modifier = Modifier.weight(1f)
                )
                TorrentBrowserActionButton(
                    text = stringResource(R.string.browse_torrent_file),
                    onClick = onBrowseFile,
                    modifier = Modifier.weight(1f)
                )
            }
        }
    }
}

@Composable
private fun TorrentBrowserActionButton(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier
) {
    val shape = RoundedCornerShape(AppCorner)
    val colorScheme = MaterialTheme.colorScheme
    Surface(
        shape = shape,
        color = colorScheme.surfaceContainerHigh,
        modifier = modifier
            .height(46.dp)
            .clip(shape)
            .clickable(onClick = onClick)
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 12.dp),
            horizontalArrangement = Arrangement.Center,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Text(
                text = text,
                style = MaterialTheme.typography.labelLarge,
                fontWeight = FontWeight.Medium,
                color = colorScheme.onSurface,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
        }
    }
}

@Composable
private fun CenteredHint(
    modifier: Modifier = Modifier,
    content: @Composable () -> Unit
) {
    Column(
        modifier = modifier
            .fillMaxWidth()
            .padding(horizontal = 20.dp, vertical = 24.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center
    ) {
        content()
    }
}

@Composable
private fun TorrentSeedInfoRow(
    selectedName: String,
    selectedPath: String?
) {
    val colorScheme = MaterialTheme.colorScheme
    val seedFile = rememberTorrentSeedFile(selectedPath)
    val name = seedFile?.name?.takeIf { it.isNotBlank() }
        ?: selectedName.ifBlank { stringResource(R.string.select_torrent_file) }
    val size = seedFile?.let { if (it.exists()) it.length() else 0L } ?: 0L
    val time = rememberFormattedTime(seedFile?.let { if (it.exists()) it.lastModified() else 0L } ?: 0L)
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 4.dp, vertical = 4.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        TorrentLeadingIcon(LerxuIcons.TorrentFile)
        Spacer(Modifier.width(8.dp))
        Column(modifier = Modifier.weight(1f)) {
            Text(
                text = name,
                style = MaterialTheme.typography.bodyMedium,
                fontWeight = FontWeight.Medium,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
            Spacer(Modifier.height(3.dp))
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    text = formatBytes(size),
                    style = MaterialTheme.typography.labelSmall,
                    color = colorScheme.onSurfaceVariant
                )
                if (time.isNotEmpty()) {
                    Text(
                        text = time,
                        style = MaterialTheme.typography.labelSmall,
                        color = colorScheme.onSurfaceVariant.copy(alpha = 0.75f)
                    )
                }
            }
        }
    }
}

/**
 * 种子/文件列表统一的 34dp 图标容器：占位宽 24dp 只用于收拢图文间距，
 * 图标本身固定按 34dp 原始尺寸测量（不缩小）；自定义布局明确控制落点，
 * 让图标可见左缘落在分隔线/返回按钮左缘右侧一点点（不越界）。右侧文字间距各列表统一 8dp。
 */
@Composable
private fun TorrentLeadingIcon(
    icon: ImageVector,
    isDirectory: Boolean = false
) {
    val density = LocalDensity.current
    val containerWidth = with(density) { 24.dp.roundToPx() }
    val iconSize = with(density) { 34.dp.roundToPx() }
    val shiftX = with(density) {
        (if (isDirectory) (-3).dp else (-5.5).dp).roundToPx()
    }
    Layout(
        content = {
            Icon(
                icon,
                contentDescription = null,
                modifier = Modifier.size(34.dp),
                tint = MaterialTheme.colorScheme.primary
            )
        }
    ) { measurables, _ ->
        val placeable = measurables.first().measure(Constraints.fixed(iconSize, iconSize))
        layout(containerWidth, iconSize) {
            placeable.placeRelative(shiftX, 0)
        }
    }
}

@Composable
private fun TorrentPreviewSummaryRow(
    files: List<TaskFile>,
    selection: Set<Int>,
    onToggleAll: () -> Unit
) {
    val colorScheme = MaterialTheme.colorScheme
    val total = files.size
    val selectedCount = selection.size
    val allSelected = total > 0 && selectedCount == total
    val selectedBytes = selection.sumOf { index ->
        files.getOrNull(index)?.length ?: 0L
    }
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 4.dp),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(
                text = "$selectedCount/$total",
                style = MaterialTheme.typography.labelMedium,
                color = colorScheme.onSurfaceVariant
            )
            Spacer(Modifier.width(10.dp))
            Text(
                text = "·",
                style = MaterialTheme.typography.labelMedium,
                color = colorScheme.onSurfaceVariant.copy(alpha = 0.6f)
            )
            Spacer(Modifier.width(10.dp))
            Text(
                text = formatBytes(selectedBytes),
                style = MaterialTheme.typography.labelMedium,
                color = colorScheme.onSurfaceVariant
            )
        }
        Row(
            modifier = Modifier
                .clip(RoundedCornerShape(AppCorner))
                .clickable(
                    interactionSource = remember { MutableInteractionSource() },
                    indication = null,
                    onClick = onToggleAll
                )
                .padding(start = 8.dp, top = 4.dp, bottom = 4.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Text(
                text = stringResource(R.string.select_all),
                style = MaterialTheme.typography.labelMedium,
                color = colorScheme.onSurfaceVariant
            )
            Spacer(Modifier.width(8.dp))
            Icon(
                if (allSelected) LerxuIcons.CheckCircle else LerxuIcons.Circle,
                contentDescription = null,
                modifier = Modifier.size(20.dp),
                tint = if (allSelected) colorScheme.onSurface else colorScheme.outline
            )
        }
    }
}

@Composable
private fun rememberTorrentSeedFile(path: String?): File? {
    return androidx.compose.runtime.remember(path) {
        path?.takeIf { it.isNotBlank() }?.let(::File)
    }
}

@Composable
private fun TorrentCandidateRow(
    candidate: TorrentScanner.Candidate,
    onClick: () -> Unit
) {
    val colorScheme = MaterialTheme.colorScheme
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(
                interactionSource = remember { MutableInteractionSource() },
                indication = null,
                onClick = onClick
            )
            .padding(horizontal = 4.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        TorrentLeadingIcon(LerxuIcons.TorrentFile)
        Spacer(Modifier.width(8.dp))
        Column(modifier = Modifier.weight(1f)) {
            Text(
                text = candidate.name,
                style = MaterialTheme.typography.bodyMedium,
                fontWeight = FontWeight.Medium,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
            Spacer(Modifier.height(3.dp))
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    text = formatBytes(candidate.size),
                    style = MaterialTheme.typography.labelSmall,
                    color = colorScheme.onSurfaceVariant
                )
                val time = rememberFormattedTime(candidate.lastModified)
                if (time.isNotEmpty()) {
                    Text(
                        text = time,
                        style = MaterialTheme.typography.labelSmall,
                        color = colorScheme.onSurfaceVariant.copy(alpha = 0.75f)
                    )
                }
            }
        }
    }
}

@Composable
private fun rememberFormattedTime(timestamp: Long): String {
    return androidx.compose.runtime.remember(timestamp) {
        if (timestamp <= 0L) ""
        else SimpleDateFormat("MM-dd HH:mm", Locale.getDefault()).format(Date(timestamp))
    }
}

/** 文件勾选列表：种子全屏面板里撑满剩余高度，磁力贴边面板里限高 300dp。 */
@Composable
internal fun TorrentFileList(
    files: List<TaskFile>,
    selection: Set<Int>,
    onToggle: (Int) -> Unit,
    modifier: Modifier = Modifier,
    verifyStates: Map<Int, TorrentFileVerifyState> = emptyMap(),
    fillHeight: Boolean = false,
    showBackground: Boolean = true
) {
    val colorScheme = MaterialTheme.colorScheme
    Surface(
        shape = RoundedCornerShape(AppCorner),
        color = if (showBackground) {
            colorScheme.surfaceContainerHigh
        } else {
            androidx.compose.ui.graphics.Color.Transparent
        },
        modifier = modifier
    ) {
        LazyColumn(
            modifier = if (fillHeight) {
                Modifier
                    .fillMaxWidth()
                    .fillMaxHeight()
            } else {
                Modifier
                    .fillMaxWidth()
                    .heightIn(max = 300.dp)
            },
            contentPadding = PaddingValues(vertical = 4.dp)
        ) {
            items(files.size) { i ->
                val file = files[i]
                val checked = i in selection
                val normalized = file.path.replace('\\', '/')
                val isDirectory = normalized.endsWith("/")
                val fileName = normalized.trimEnd('/').substringAfterLast('/')
                    .ifEmpty { stringResource(R.string.file_index, file.index) }
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clickable(
                            interactionSource = remember { MutableInteractionSource() },
                            indication = null
                        ) { onToggle(i) }
                        .padding(horizontal = 4.dp, vertical = 9.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    // 图标墨迹左缘统一对齐分隔线/返回按钮左缘，图标与文字间距三处一致
                    TorrentLeadingIcon(
                        torrentFileIcon(fileName, isDirectory),
                        isDirectory = isDirectory
                    )
                    Spacer(Modifier.width(8.dp))
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = fileName,
                            style = MaterialTheme.typography.bodyMedium,
                            fontWeight = FontWeight.Medium,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                        Spacer(Modifier.height(3.dp))
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text(
                                text = formatBytes(file.length),
                                style = MaterialTheme.typography.labelSmall,
                                color = colorScheme.onSurfaceVariant
                            )
                            // 选项右下角：已有数据校验进度 / 校验大小；文件不存在不显示
                            val verify = verifyStates[i]
                            if (verify != null && verify.exists) {
                                Spacer(Modifier.width(8.dp))
                                val verifyText = if (verify.verifying) {
                                    stringResource(
                                        R.string.verify_progress_format,
                                        verify.percent,
                                        formatBytes(verify.verifiedLength)
                                    )
                                } else {
                                    stringResource(
                                        R.string.verify_size_format,
                                        formatBytes(verify.verifiedLength)
                                    )
                                }
                                Text(
                                    text = verifyText,
                                    style = MaterialTheme.typography.labelSmall,
                                    color = colorScheme.onSurfaceVariant.copy(alpha = 0.75f),
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                    textAlign = TextAlign.End,
                                    modifier = Modifier.weight(1f)
                                )
                            }
                        }
                    }
                    Spacer(Modifier.width(10.dp))
                    Icon(
                        if (checked) LerxuIcons.CheckCircle else LerxuIcons.Circle,
                        contentDescription = null,
                        modifier = Modifier.size(20.dp),
                        tint = if (checked) colorScheme.onSurface else colorScheme.outline
                    )
                }
            }
        }
    }
}

private fun torrentFileIcon(fileName: String, isDirectory: Boolean): ImageVector {
    if (isDirectory) return LerxuIcons.Folder
    val ext = fileName.substringAfterLast('.', "").lowercase(Locale.ROOT)
    if (ext.isEmpty()) return LerxuIcons.FileGeneric
    return when (ext) {
        in TORRENT_VIDEO_EXTS -> LerxuIcons.FileVideo
        in TORRENT_AUDIO_EXTS -> LerxuIcons.FileAudio
        in TORRENT_IMAGE_EXTS -> LerxuIcons.FileImage
        "pdf" -> LerxuIcons.FilePdf
        in TORRENT_DOCUMENT_EXTS -> LerxuIcons.FileDocument
        in TORRENT_SPREADSHEET_EXTS -> LerxuIcons.FileSpreadsheet
        in TORRENT_PRESENTATION_EXTS -> LerxuIcons.FilePresentation
        in TORRENT_ARCHIVE_EXTS -> LerxuIcons.FileArchive
        in TORRENT_PROGRAM_EXTS -> LerxuIcons.FileProgram
        in TORRENT_APK_EXTS -> LerxuIcons.FileApk
        in TORRENT_SUBTITLE_EXTS -> LerxuIcons.FileSubtitle
        in TORRENT_CODE_EXTS -> LerxuIcons.FileCode
        in TORRENT_DISC_EXTS -> LerxuIcons.FileDisc
        in TORRENT_FONT_EXTS -> LerxuIcons.FileFont
        "torrent" -> LerxuIcons.TorrentFile
        else -> LerxuIcons.FileGeneric
    }
}

private val TORRENT_VIDEO_EXTS = setOf(
    "mp4", "mkv", "avi", "mov", "wmv", "flv", "webm", "m4v", "mpg", "mpeg",
    "ts", "m2ts", "mts", "3gp", "rm", "rmvb", "vob", "ogv", "asf", "divx", "f4v"
)
private val TORRENT_AUDIO_EXTS = setOf(
    "mp3", "wav", "flac", "aac", "ogg", "wma", "m4a", "mka", "opus", "ape",
    "alac", "aiff", "aif", "ac3", "dts", "mid", "midi"
)
private val TORRENT_IMAGE_EXTS = setOf(
    "jpg", "jpeg", "png", "gif", "bmp", "webp", "svg", "tif", "tiff", "heic",
    "heif", "avif", "ico", "psd", "raw", "cr2", "nef", "arw", "dng", "ai"
)
private val TORRENT_DOCUMENT_EXTS = setOf(
    "doc", "docx", "txt", "rtf", "md", "odt", "wps", "pages", "epub", "mobi",
    "azw3", "tex"
)
private val TORRENT_SPREADSHEET_EXTS = setOf("xls", "xlsx", "csv", "tsv", "ods", "numbers")
private val TORRENT_PRESENTATION_EXTS = setOf("ppt", "pptx", "key", "odp")
private val TORRENT_ARCHIVE_EXTS = setOf(
    "zip", "rar", "7z", "tar", "gz", "tgz", "bz2", "xz", "zst", "lz", "lz4",
    "cab", "r00", "r01", "arj", "lzh"
)
private val TORRENT_PROGRAM_EXTS = setOf(
    "exe", "msi", "dmg", "pkg", "deb", "rpm", "appimage", "bat", "cmd", "com",
    "jar", "run", "sh"
)
private val TORRENT_APK_EXTS = setOf("apk", "xapk", "apks")
private val TORRENT_SUBTITLE_EXTS = setOf("srt", "ass", "ssa", "vtt", "sub", "idx", "sup", "smi")
private val TORRENT_CODE_EXTS = setOf(
    "kt", "java", "js", "mjs", "cjs", "tsx", "jsx", "py", "c", "cpp", "cc", "h",
    "hpp", "cs", "go", "rs", "rb", "php", "swift", "m", "mm", "html", "htm",
    "css", "scss", "sass", "less", "json", "xml", "yaml", "yml", "toml", "ini",
    "conf", "sql", "vue", "dart", "lua", "pl", "r", "scala", "gradle", "properties", "mdx"
)
private val TORRENT_DISC_EXTS = setOf("iso", "img", "bin", "mdf", "nrg", "cue", "ccd")
private val TORRENT_FONT_EXTS = setOf("ttf", "otf", "woff", "woff2", "ttc", "eot")

@Composable
internal fun TorrentSelectionActions(
    total: Int,
    selectedCount: Int,
    submitting: Boolean,
    onToggleAll: () -> Unit,
    onConfirm: () -> Unit,
    modifier: Modifier = Modifier,
    showSelectionSummary: Boolean = true,
    dirLabel: String? = null,
    onPickDir: (() -> Unit)? = null
) {
    Column(modifier = modifier.fillMaxWidth()) {
        if (showSelectionSummary) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    text = "$selectedCount/$total",
                    style = MaterialTheme.typography.labelMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
                Text(
                    text = stringResource(R.string.select_all),
                    style = MaterialTheme.typography.labelLarge,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier
                        .clip(RoundedCornerShape(AppCorner))
                        .clickable(enabled = !submitting, onClick = onToggleAll)
                        .padding(horizontal = 10.dp, vertical = 6.dp)
                )
            }
            Spacer(Modifier.height(8.dp))
        }
        if (dirLabel != null && onPickDir != null) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(12.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                TorrentDirSelector(
                    dirLabel = dirLabel,
                    onClick = onPickDir,
                    modifier = Modifier
                        .weight(1f)
                        .height(46.dp)
                )
                TorrentConfirmButton(
                    submitting = submitting,
                    onConfirm = onConfirm,
                    modifier = Modifier
                        .weight(1f)
                        .height(46.dp)
                )
            }
        } else {
            TorrentConfirmButton(
                submitting = submitting,
                onConfirm = onConfirm,
                modifier = Modifier
                    .fillMaxWidth()
                    .height(48.dp)
            )
        }
    }
}

@Composable
private fun TorrentDirSelector(
    dirLabel: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier
) {
    val colorScheme = MaterialTheme.colorScheme
    val shape = RoundedCornerShape(AppCorner)
    Surface(
        shape = shape,
        color = colorScheme.surfaceContainerHigh,
        modifier = modifier
            .clip(shape)
            .clickable(
                interactionSource = remember { MutableInteractionSource() },
                indication = null,
                onClick = onClick
            )
    ) {
        Row(
            modifier = Modifier
                .fillMaxSize()
                .padding(horizontal = 12.dp),
            horizontalArrangement = Arrangement.Center,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Icon(
                LerxuIcons.Folder,
                contentDescription = null,
                modifier = Modifier.size(18.dp),
                tint = colorScheme.onSurfaceVariant
            )
            Spacer(Modifier.width(7.dp))
            Text(
                text = dirLabel,
                style = MaterialTheme.typography.labelLarge,
                fontWeight = FontWeight.Medium,
                color = colorScheme.onSurface,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
        }
    }
}

@Composable
private fun TorrentConfirmButton(
    submitting: Boolean,
    onConfirm: () -> Unit,
    modifier: Modifier = Modifier
) {
    Button(
        onClick = onConfirm,
        enabled = !submitting,
        shape = RoundedCornerShape(AppCorner),
        contentPadding = PaddingValues(horizontal = 12.dp),
        modifier = modifier
    ) {
        if (submitting) {
            CircularProgressIndicator(
                modifier = Modifier.size(18.dp),
                strokeWidth = 2.dp,
                color = MaterialTheme.colorScheme.onPrimary
            )
            Spacer(Modifier.width(8.dp))
            Text(
                stringResource(R.string.creating_task),
                fontWeight = FontWeight.SemiBold,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
        } else {
            Text(
                stringResource(R.string.start_download),
                fontWeight = FontWeight.SemiBold,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
        }
    }
}