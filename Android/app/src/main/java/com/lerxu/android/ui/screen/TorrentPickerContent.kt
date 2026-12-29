package com.lerxu.android.ui.screen

import androidx.compose.foundation.clickable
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
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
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
        selectedName.ifBlank { stringResource(R.string.select_torrent_file) }
    } else {
        stringResource(R.string.select_torrent_file)
    }

    Column(modifier = Modifier.fillMaxSize()) {
        SettingsSheetHeader(
            title = headerTitle,
            onBack = if (inPreview) onBackToList else onBack
        )
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .weight(1f)
                .navigationBarsPadding()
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
                        .padding(horizontal = 20.dp)
                ) {
                    Text(
                        text = selectedName.ifBlank { stringResource(R.string.select_torrent_file) },
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.SemiBold,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis
                    )
                    Spacer(Modifier.height(4.dp))
                    Text(
                        text = stringResource(R.string.select_files_hint),
                        style = MaterialTheme.typography.labelSmall,
                        color = colorScheme.onSurfaceVariant
                    )
                    Spacer(Modifier.height(12.dp))
                    TorrentFileList(
                        files = previewFiles,
                        selection = selection,
                        onToggle = onToggleFile,
                        modifier = Modifier
                            .fillMaxWidth()
                            .weight(1f),
                        fillHeight = true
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
                    Spacer(Modifier.height(6.dp))
                    Text(
                        text = stringResource(R.string.browse_torrent_file),
                        style = MaterialTheme.typography.labelLarge,
                        color = colorScheme.primary,
                        modifier = Modifier
                            .clip(RoundedCornerShape(AppCorner))
                            .clickable(onClick = onBrowseFile)
                            .padding(horizontal = 12.dp, vertical = 8.dp)
                    )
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
                        .padding(horizontal = 20.dp)
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(top = 2.dp, bottom = 8.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(
                            text = if (scanError != null) {
                                scanError
                            } else {
                                stringResource(R.string.torrent_scan_found, candidates.size)
                            },
                            style = MaterialTheme.typography.labelMedium,
                            color = if (scanError != null) colorScheme.error else colorScheme.onSurfaceVariant,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier.weight(1f)
                        )
                        Text(
                            text = stringResource(R.string.rescan_torrents),
                            style = MaterialTheme.typography.labelLarge,
                            color = colorScheme.primary,
                            modifier = Modifier
                                .clip(RoundedCornerShape(AppCorner))
                                .clickable(onClick = onRescan)
                                .padding(horizontal = 8.dp, vertical = 6.dp)
                        )
                        Text(
                            text = stringResource(R.string.browse_torrent_file),
                            style = MaterialTheme.typography.labelLarge,
                            color = colorScheme.primary,
                            modifier = Modifier
                                .clip(RoundedCornerShape(AppCorner))
                                .clickable(onClick = onBrowseFile)
                                .padding(horizontal = 8.dp, vertical = 6.dp)
                        )
                    }
                    if (candidates.isEmpty()) {
                        CenteredHint(modifier = Modifier.weight(1f)) {
                            Icon(
                                LerxuIcons.TorrentFile,
                                contentDescription = null,
                                modifier = Modifier.size(44.dp),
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
                            Spacer(Modifier.height(16.dp))
                            Button(
                                onClick = onBrowseFile,
                                shape = RoundedCornerShape(AppCorner),
                                modifier = Modifier.height(44.dp)
                            ) {
                                Text(stringResource(R.string.browse_torrent_file))
                            }
                        }
                    } else {
                        LazyColumn(
                            modifier = Modifier
                                .fillMaxWidth()
                                .weight(1f),
                            verticalArrangement = Arrangement.spacedBy(8.dp),
                            contentPadding = PaddingValues(bottom = 12.dp)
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
private fun TorrentCandidateRow(
    candidate: TorrentScanner.Candidate,
    onClick: () -> Unit
) {
    val colorScheme = MaterialTheme.colorScheme
    Surface(
        shape = RoundedCornerShape(AppCorner),
        color = colorScheme.surfaceContainerHigh,
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(AppCorner))
            .clickable(onClick = onClick)
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 14.dp, vertical = 11.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Icon(
                LerxuIcons.TorrentFile,
                contentDescription = null,
                modifier = Modifier.size(22.dp),
                tint = colorScheme.primary
            )
            Spacer(Modifier.width(12.dp))
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = candidate.name,
                    style = MaterialTheme.typography.bodyMedium,
                    fontWeight = FontWeight.Medium,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
                Spacer(Modifier.height(2.dp))
                Text(
                    text = candidate.path,
                    style = MaterialTheme.typography.labelSmall,
                    color = colorScheme.onSurfaceVariant,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
            }
            Spacer(Modifier.width(10.dp))
            Column(horizontalAlignment = Alignment.End) {
                Text(
                    text = formatBytes(candidate.size),
                    style = MaterialTheme.typography.labelSmall,
                    color = colorScheme.onSurfaceVariant
                )
                val time = rememberFormattedTime(candidate.lastModified)
                if (time.isNotEmpty()) {
                    Spacer(Modifier.height(2.dp))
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
    fillHeight: Boolean = false
) {
    val colorScheme = MaterialTheme.colorScheme
    Surface(
        shape = RoundedCornerShape(AppCorner),
        color = colorScheme.surfaceContainerHigh,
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
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clickable { onToggle(i) }
                        .padding(horizontal = 14.dp, vertical = 9.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Icon(
                        if (checked) LerxuIcons.CheckCircle else LerxuIcons.Circle,
                        contentDescription = null,
                        modifier = Modifier.size(18.dp),
                        tint = if (checked) colorScheme.primary else colorScheme.outline
                    )
                    Spacer(Modifier.width(10.dp))
                    val normalized = file.path.replace('\\', '/')
                    val fileName = normalized.substringAfterLast('/')
                        .ifEmpty { stringResource(R.string.file_index, file.index) }
                    val parent = normalized.substringBeforeLast('/', "")
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = fileName,
                            style = MaterialTheme.typography.bodySmall,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                        if (fillHeight && parent.isNotEmpty()) {
                            Text(
                                text = parent,
                                style = MaterialTheme.typography.labelSmall,
                                color = colorScheme.onSurfaceVariant,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis
                            )
                        }
                    }
                    Spacer(Modifier.width(8.dp))
                    Text(
                        text = formatBytes(file.length),
                        style = MaterialTheme.typography.labelSmall,
                        color = colorScheme.onSurfaceVariant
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