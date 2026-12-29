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
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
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
 * 种子文件选择器的全屏贴边面板内容（与设置/历史弹窗同一套 SheetPanel 外壳）：
 * 自动扫描结果 -> 勾选要下载的文件 -> 只有点「开始下载」才真正创建任务。
 */
@Composable
internal fun TorrentPickerSheetContent(
    selectedName: String,
    selectedPath: String?,
    needsPermission: Boolean,
    scanning: Boolean,
    candidates: List<TorrentScanner.Candidate>,
    scanError: String?,
    previewLoading: Boolean,
    previewError: String?,
    previewFiles: List<TaskFile>,
    selection: Set<Int>,
    submitting: Boolean,
    submitError: String?,
    onBack: () -> Unit,
    onBackToList: () -> Unit,
    onRequestPermission: () -> Unit,
    onRescan: () -> Unit,
    onBrowseFile: () -> Unit,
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
                    Spacer(Modifier.height(10.dp))
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 4.dp)
                            .height(1.dp)
                            .background(colorScheme.outlineVariant.copy(alpha = 0.55f))
                    )
                    Spacer(Modifier.height(8.dp))
                    TorrentFileList(
                        files = previewFiles,
                        selection = selection,
                        onToggle = onToggleFile,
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
                        modifier = Modifier.padding(top = 10.dp, bottom = 12.dp)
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
                    icon = LerxuIcons.Refresh,
                    onClick = onRescan,
                    modifier = Modifier.weight(1f)
                )
                TorrentBrowserActionButton(
                    text = stringResource(R.string.browse_torrent_file),
                    icon = LerxuIcons.Add,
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
    icon: ImageVector,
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
            Icon(
                icon,
                contentDescription = null,
                modifier = Modifier.size(18.dp),
                tint = colorScheme.onSurface
            )
            Spacer(Modifier.width(7.dp))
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
        Icon(
            LerxuIcons.TorrentFile,
            contentDescription = null,
            modifier = Modifier.size(34.dp),
            tint = colorScheme.primary
        )
        Spacer(Modifier.width(14.dp))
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
        Icon(
            LerxuIcons.TorrentFile,
            contentDescription = null,
            modifier = Modifier.size(34.dp),
            tint = colorScheme.primary
        )
        Spacer(Modifier.width(14.dp))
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
                val parent = normalized.trimEnd('/').substringBeforeLast('/', "")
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
                    Icon(
                        if (isDirectory) LerxuIcons.Folder else LerxuIcons.File,
                        contentDescription = null,
                        modifier = Modifier.size(34.dp),
                        tint = colorScheme.primary
                    )
                    Spacer(Modifier.width(14.dp))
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
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text(
                                text = formatBytes(file.length),
                                style = MaterialTheme.typography.labelSmall,
                                color = colorScheme.onSurfaceVariant
                            )
                            if (fillHeight && parent.isNotEmpty()) {
                                Spacer(Modifier.width(8.dp))
                                Text(
                                    text = parent,
                                    style = MaterialTheme.typography.labelSmall,
                                    color = colorScheme.onSurfaceVariant.copy(alpha = 0.75f),
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis
                                )
                            }
                        }
                    }
                    Spacer(Modifier.width(10.dp))
                    Icon(
                        if (checked) LerxuIcons.CheckCircle else LerxuIcons.Circle,
                        contentDescription = null,
                        modifier = Modifier.size(20.dp),
                        tint = if (checked) colorScheme.primary else colorScheme.outline
                    )
                }
            }
        }
    }
}

@Composable
internal fun TorrentSelectionActions(
    total: Int,
    selectedCount: Int,
    submitting: Boolean,
    onToggleAll: () -> Unit,
    onConfirm: () -> Unit,
    modifier: Modifier = Modifier
) {
    Column(modifier = modifier.fillMaxWidth()) {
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
                text = stringResource(
                    if (selectedCount == total) R.string.select_none else R.string.select_all
                ),
                style = MaterialTheme.typography.labelLarge,
                color = MaterialTheme.colorScheme.primary,
                modifier = Modifier
                    .clip(RoundedCornerShape(AppCorner))
                    .clickable(enabled = !submitting, onClick = onToggleAll)
                    .padding(horizontal = 10.dp, vertical = 6.dp)
            )
        }
        Spacer(Modifier.height(8.dp))
        Button(
            onClick = onConfirm,
            enabled = !submitting,
            shape = RoundedCornerShape(AppCorner),
            modifier = Modifier
                .fillMaxWidth()
                .height(48.dp)
        ) {
            if (submitting) {
                CircularProgressIndicator(
                    modifier = Modifier.size(18.dp),
                    strokeWidth = 2.dp,
                    color = MaterialTheme.colorScheme.onPrimary
                )
                Spacer(Modifier.width(8.dp))
                Text(stringResource(R.string.creating_task), fontWeight = FontWeight.SemiBold)
            } else {
                Icon(LerxuIcons.Download, contentDescription = null, modifier = Modifier.size(18.dp))
                Spacer(Modifier.width(6.dp))
                Text(stringResource(R.string.start_download), fontWeight = FontWeight.SemiBold)
            }
        }
    }
}