package com.lerxu.android.ui.screen




import com.lerxu.android.ui.LerxuIcons
import com.lerxu.android.ui.theme.AppCorner
import com.lerxu.android.ui.theme.lerxuExtraColors
import android.Manifest
import android.content.ClipboardManager
import android.content.Context
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.DocumentsContract
import android.widget.Toast
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.SizeTransform
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.animateDp
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.updateTransition
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.ime
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.path
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.layout
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntRect
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.zIndex
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.compose.ui.window.Popup
import androidx.compose.ui.window.PopupPositionProvider
import androidx.compose.ui.window.PopupProperties
import com.lerxu.android.R
import com.lerxu.android.data.TorrentScanner
import com.lerxu.android.engine.EngineManager
import com.lerxu.android.model.BtPreview
import com.lerxu.android.model.TaskAdvancedOptions
import com.lerxu.android.model.TaskFile
import com.lerxu.android.ui.TaskViewModel
import com.lerxu.android.ui.formatBytes
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.JsonPrimitive
import java.io.File

/**
 * 添加任务 —— 底部**悬浮卡片**。
 *
 * 形态（2026-10-18 重做，用户点名）：一张四周不贴边的圆角卡片从底部浮起
 * （左右 14dp、底部 = 导航条 + 12dp，软键盘弹出时整体抬到键盘之上）。
 * **整张卡片就是那个输入框**：输入区与功能条共用同一个底色，没有任何色块差异、
 * 分隔线或横杠；输入框里只有文字本身（左侧无图标、两侧都不显示链接类型）。
 * 输入卡片**上方悬浮**一枚「链接 / 本地播放 / 文件传输」滑块（独立组件、圆角、
 * 左右不贴边、无阴影）；切到本地播放后，卡片里只留一个「选择文件」入口，选完直接起播；
 * 切到文件传输后，卡片里是同局域网设备、已选文件与传输进度。
 * 功能条一行三段：左「📁 目录」、中「选种子文件」、右「＋ 添加」—— 元素只有图标
 * 与文字，不带任何底色/描边；目录这一行点按也不出现背景高亮。目录 / 种子文件 /
 * 本地播放的文件选择都走系统选择器。
 *
 * 链接类型由内部自动判断（磁力 → 元数据解析流程；其余直链直接建任务），
 * 不在界面上显示。剪贴板里有可用链接时，输入框右侧会出现一枚「粘贴」图标。
 *
 * 三阶段流程不变：
 * 0 输入：链接 / 磁力 / 种子文件 / 本地播放；
 * 1 解析：磁力/种子以 bt-file-selection 添加，轮询元数据（就绪后引擎自动暂停）；
 * 2 勾选：文件表格（默认全选），确认后 select-file + 恢复下载；
 *   未确认即退出则任务保留，状态"待选择文件"，点击任务可重开选择。
 * 直链（http/https/ftp）不经勾选流程，直接添加。
 */
@Composable
fun AddTaskDialog(
    viewModel: TaskViewModel,
    initialUrl: String? = null,
    onDismiss: () -> Unit
) {
    val context = LocalContext.current
    val colorScheme = MaterialTheme.colorScheme
    val scope = rememberCoroutineScope()
    val keyboard = LocalSoftwareKeyboardController.current
    val focusManager = LocalFocusManager.current
    val urlFocus = remember { FocusRequester() }

    // ── 入场/退场动画 ──
    // 退出时先播滑出动画再真正拆掉这扇 Dialog（与 BottomConfirmDialog 同一套路），
    // 否则点遮罩会"啪"地消失。
    var visible by remember { mutableStateOf(false) }
    var exiting by remember { mutableStateOf(false) }
    LaunchedEffect(Unit) { visible = true }
    LaunchedEffect(exiting) {
        if (exiting) {
            delay(220)
            onDismiss()
        }
    }
    val dismissAnimated: () -> Unit = {
        if (visible && !exiting) {
            exiting = true
            visible = false
        }
    }

    var phase by remember { mutableIntStateOf(0) }
    var url by remember { mutableStateOf(initialUrl ?: "") }
    var downloadDir by remember { mutableStateOf(EngineManager.getDownloadDirSafe()) }
    // 新建任务「高级选项」（二级弹窗收集，只作用于本次任务）
    val prefs = remember { context.getSharedPreferences("lerxu_prefs", Context.MODE_PRIVATE) }
    var advancedOptions by remember { mutableStateOf(TaskAdvancedOptions()) }
    var showAdvancedOptions by remember { mutableStateOf(false) }
    // 「稍后下载」按钮的首次说明气泡：只在首次打开新建任务弹窗时出现，关闭后不再弹
    var laterTipVisible by remember {
        mutableStateOf(!prefs.getBoolean(PREF_DOWNLOAD_LATER_TIP_SHOWN, false))
    }
    val dismissLaterTip: () -> Unit = {
        if (laterTipVisible) {
            laterTipVisible = false
            prefs.edit().putBoolean(PREF_DOWNLOAD_LATER_TIP_SHOWN, true).apply()
        }
    }
    LaunchedEffect(exiting) {
        if (exiting) dismissLaterTip()
    }
    LaunchedEffect(phase) {
        if (phase != 0) dismissLaterTip()
    }
    var torrentName by remember { mutableStateOf("") }
    var error by remember { mutableStateOf<String?>(null) }
    var clipboardSuggestion by remember { mutableStateOf<String?>(null) }
    // 自动聚焦只发生在**刚打开这一下**：从目录 / 种子选择器回来时不再抢焦点
    var autoFocusPending by remember { mutableStateOf(true) }

    var pendingGid by remember { mutableStateOf<String?>(null) }
    var pendingName by remember { mutableStateOf("") }
    var pendingFiles by remember { mutableStateOf<List<TaskFile>>(emptyList()) }
    var selection by remember { mutableStateOf<Set<Int>>(emptySet()) }
    // 「稍后下载」进入磁力/种子勾选流程：确认勾选后保持暂停，等用户手动继续
    var selectionStartPaused by remember { mutableStateOf(false) }

    // ── 种子文件：贴边全覆盖扫描选择器（先预览勾选，确认后才创建任务） ──
    var torrentScanGeneration by remember { mutableIntStateOf(0) }
    var torrentScanning by remember { mutableStateOf(false) }
    var torrentScanDone by remember { mutableStateOf(false) }
    var torrentCandidates by remember { mutableStateOf<List<TorrentScanner.Candidate>>(emptyList()) }
    var torrentNeedsPermission by remember { mutableStateOf(false) }
    var torrentScanError by remember { mutableStateOf<String?>(null) }
    var selectedTorrentPath by remember { mutableStateOf<String?>(null) }
    var selectedTorrentBase64 by remember { mutableStateOf<String?>(null) }
    var selectedTorrentName by remember { mutableStateOf("") }
    var torrentPreviewFiles by remember { mutableStateOf<List<TaskFile>>(emptyList()) }
    var torrentPreviewSelection by remember { mutableStateOf<Set<Int>>(emptySet()) }
    var torrentPreviewLoading by remember { mutableStateOf(false) }
    var torrentPreviewError by remember { mutableStateOf<String?>(null) }
    var torrentVerifyStates by remember { mutableStateOf<Map<Int, TorrentFileVerifyState>>(emptyMap()) }
    var torrentVerifyGeneration by remember { mutableIntStateOf(0) }
    var torrentPreviewLoadGeneration by remember { mutableIntStateOf(0) }
    var torrentSubmitting by remember { mutableStateOf(false) }
    var torrentSubmitError by remember { mutableStateOf<String?>(null) }
    val inTorrentPreview = torrentPreviewLoading || torrentPreviewError != null ||
        torrentPreviewFiles.isNotEmpty()

    val clearTorrentPreview: () -> Unit = {
        torrentPreviewLoadGeneration++
        torrentVerifyGeneration++
        selectedTorrentPath = null
        selectedTorrentBase64 = null
        selectedTorrentName = ""
        torrentPreviewFiles = emptyList()
        torrentPreviewSelection = emptySet()
        torrentPreviewLoading = false
        torrentPreviewError = null
        torrentVerifyStates = emptyMap()
        torrentSubmitError = null
    }
    val leaveTorrentSheet: () -> Unit = {
        clearTorrentPreview()
        phase = 0
    }

    val abortPending: (backToInput: Boolean) -> Unit = { back ->
        pendingGid?.let { gid ->
            scope.launch {
                try { viewModel.getRpcClient().removeTask(gid) } catch (_: Exception) {}
            }
        }
        pendingGid = null
        pendingFiles = emptyList()
        selectionStartPaused = false
        if (back) {
            phase = 0
            torrentName = ""
        }
    }

    val startSelectionFlow: (add: suspend () -> String) -> Unit = { add ->
        keyboard?.hide()
        scope.launch {
            val gid = try {
                add()
            } catch (e: Exception) {
                error = context.getString(R.string.add_task_failed, e.message ?: "")
                return@launch
            }
            pendingGid = gid
            phase = 1
            error = null
            val deadline = System.currentTimeMillis() + 120_000L
            while (isActive && System.currentTimeMillis() < deadline) {
                delay(1000)
                val t = try {
                    viewModel.getRpcClient().tellStatus(gid)
                } catch (_: Exception) {
                    continue
                }
                if (t.files.isNotEmpty()) {
                    pendingName = t.fileName
                    pendingFiles = t.files
                    selection = (0 until t.files.size).toSet()
                    phase = 2
                    return@launch
                }
                if (t.status == "error") {
                    error = context.getString(R.string.metadata_parse_failed)
                    abortPending(true)
                    return@launch
                }
            }
            pendingGid = null
            error = context.getString(R.string.metadata_parse_failed)
            phase = 0
            torrentName = ""
        }
    }

    val confirmSelection: () -> Unit = {
        scope.launch {
            val gid = pendingGid ?: return@launch
            val sel = selection.map { it + 1 }
            if (sel.isEmpty()) {
                Toast.makeText(context, context.getString(R.string.select_at_least_one), Toast.LENGTH_SHORT).show()
                return@launch
            }
            val ok = try {
                viewModel.getRpcClient().changeTaskOption(
                    gid, mapOf("select-file" to kotlinx.serialization.json.JsonPrimitive(sel.joinToString(",")))
                )
            } catch (_: Exception) { false }
            if (ok) {
                // 稍后下载：勾完文件也保持暂停，交给用户手动开始
                if (!selectionStartPaused) {
                    try { viewModel.getRpcClient().resumeTask(gid) } catch (_: Exception) {}
                }
                selectionStartPaused = false
                pendingGid = null
                dismissAnimated()
            } else {
                Toast.makeText(context, context.getString(R.string.selection_failed), Toast.LENGTH_SHORT).show()
            }
        }
    }

    /**
     * 提交。输入是**一行一个链接**：
     * - 只有一行：磁力走元数据→勾选流程，其余直链直接建任务（原行为）；
     * - 多行：逐行建任务。磁力以「待选择文件」状态挂起（**不自动全选下载**），
     *   关窗后在任务列表点它再挑文件 —— 批量粘贴时不该替用户把所有文件都勾上。
     */
    val submit: (Boolean) -> Unit = { startPaused ->
        val lines = url.split('\n').map { it.trim() }.filter { it.isNotEmpty() }
        if (lines.isNotEmpty()) {
            keyboard?.hide()
            val extras = advancedOptions.extraOptions()
            val headers = advancedOptions.headerLines()
            if (lines.size == 1) {
                val target = lines.first()
                if (target.startsWith("magnet:")) {
                    selectionStartPaused = startPaused
                    startSelectionFlow {
                        viewModel.getRpcClient().addMagnet(
                            target, downloadDir, awaitSelection = true, extraOptions = extras
                        )
                    }
                } else {
                    viewModel.addUriTask(target, downloadDir, "", startPaused, headers, extras)
                    dismissAnimated()
                }
            } else {
                lines.forEach { line ->
                    if (line.startsWith("magnet:")) {
                        viewModel.addMagnetTask(
                            line, downloadDir, awaitSelection = true, extraOptions = extras
                        )
                    } else {
                        viewModel.addUriTask(line, downloadDir, "", startPaused, headers, extras)
                    }
                }
                dismissAnimated()
            }
        }
    }

    LaunchedEffect(Unit) {
        if (initialUrl == null && url.isEmpty()) {
            try {
                val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
                val text = cm?.primaryClip?.getItemAt(0)?.text?.toString()
                if (!text.isNullOrBlank() &&
                    (text.startsWith("http://") || text.startsWith("https://") || text.startsWith("magnet:") || text.startsWith("ftp://"))
                ) {
                    clipboardSuggestion = text
                }
            } catch (_: Exception) {
            }
        }
    }

    /**
     * 拉起系统选择器前统一收键盘、清焦点。
     *
     * 用户点名：从「选择目录 / 选择文件」退出来时输入框会**重新聚焦**。根子就是
     * 离开应用时输入框一直拿着焦点、窗口回来又把它顶出来。这里在跳出去之前显式
     * 放掉焦点；回来时也不会再自动要一次（自动聚焦只在弹窗刚打开时）。
     */
    val closeInputFocus: () -> Unit = {
        // 顺手取消还没执行的自动聚焦：否则刚打开就点选择器时，
        // 那一拍仍可能把键盘拉起来
        autoFocusPending = false
        focusManager.clearFocus()
        keyboard?.hide()
        error = null
    }

    // ── 种子已有数据校验：选中种子后对当前保存目录轮询 task.previewBt ──
    // 引擎对存在已有数据的种子先返回 state=verifying，需要每 500ms 用同一参数
    // 轮询到 state=done；files[].exists=false 的文件表示磁盘上不存在，不显示校验信息。
    val startTorrentVerification: (String, String) -> Unit = { base64, dir ->
        val generation = ++torrentVerifyGeneration
        scope.launch {
            try {
                while (isActive) {
                    val preview = withContext(Dispatchers.IO) {
                        viewModel.previewTorrent(base64, dir)
                    }
                    if (torrentVerifyGeneration != generation) return@launch
                    val currentFiles = torrentPreviewFiles
                    if (currentFiles.isNotEmpty()) {
                        torrentVerifyStates = buildTorrentVerifyStates(preview, currentFiles)
                    }
                    if (preview.state != "verifying") break
                    delay(500)
                }
            } catch (e: Exception) {
                if (torrentVerifyGeneration == generation && torrentPreviewFiles.isNotEmpty()) {
                    // 校验 RPC 失败：停在已有结果，不把文件列表打成错误态
                    torrentVerifyStates = torrentVerifyStates.mapValues { (_, state) ->
                        state.copy(verifying = false)
                    }
                }
            }
        }
    }

    // ── 种子文件：先预览文件清单，确认后才真正创建任务 ──
    val loadTorrentPreview: (String, String, String?) -> Unit = { path, displayName, knownBase64 ->
        val loadGeneration = ++torrentPreviewLoadGeneration
        torrentVerifyGeneration++
        selectedTorrentPath = path
        selectedTorrentName = displayName
        selectedTorrentBase64 = knownBase64
        torrentPreviewFiles = emptyList()
        torrentPreviewSelection = emptySet()
        torrentVerifyStates = emptyMap()
        torrentPreviewLoading = true
        torrentPreviewError = null
        torrentSubmitError = null
        scope.launch {
            try {
                val base64 = knownBase64 ?: withContext(Dispatchers.IO) {
                    val bytes = File(path).readBytes()
                    android.util.Base64.encodeToString(bytes, android.util.Base64.NO_WRAP)
                }
                if (selectedTorrentPath != path || torrentPreviewLoadGeneration != loadGeneration) return@launch
                selectedTorrentBase64 = base64
                // 先用空目录只解析种子元数据（立即拿到文件清单），
                // 再用真实保存目录做已有数据校验，避免大文件哈希期间列表空白。
                val previewDir = File(context.cacheDir, "torrent_preview_empty").apply {
                    deleteRecursively()
                    mkdirs()
                }
                val preview = withContext(Dispatchers.IO) {
                    viewModel.previewTorrent(base64, previewDir.absolutePath)
                }
                if (selectedTorrentPath != path || torrentPreviewLoadGeneration != loadGeneration) return@launch
                val files = preview.files.map {
                    TaskFile(index = it.index, path = it.path, length = it.length, selected = true)
                }
                if (files.isEmpty()) {
                    torrentPreviewError = context.getString(R.string.metadata_parse_failed)
                } else {
                    torrentPreviewFiles = files
                    torrentPreviewSelection = files.indices.toSet()
                    if (preview.name.isNotBlank()) selectedTorrentName = preview.name
                    startTorrentVerification(base64, downloadDir)
                }
            } catch (e: Exception) {
                if (selectedTorrentPath == path && torrentPreviewLoadGeneration == loadGeneration) {
                    torrentPreviewError = e.message ?: e.javaClass.simpleName
                }
            } finally {
                if (selectedTorrentPath == path && torrentPreviewLoadGeneration == loadGeneration) {
                    torrentPreviewLoading = false
                }
            }
        }
    }

    val loadTorrentFromUri: (Uri) -> Unit = { uri ->
        scope.launch {
            try {
                val (dest, name, base64) = withContext(Dispatchers.IO) {
                    val rawName = queryFileName(context, uri) ?: "task.torrent"
                    val safeName = rawName.substringAfterLast('/').substringAfterLast('\\')
                        .ifBlank { "task.torrent" }
                    val dest = File(context.cacheDir, "torrent_$safeName")
                    context.contentResolver.openInputStream(uri)?.use { input ->
                        dest.outputStream().use { input.copyTo(it) }
                    } ?: error("empty input stream")
                    val b64 = android.util.Base64.encodeToString(dest.readBytes(), android.util.Base64.NO_WRAP)
                    Triple(dest, safeName, b64)
                }
                if (phase != 3) return@launch
                loadTorrentPreview(dest.absolutePath, name, base64)
            } catch (e: Exception) {
                if (phase == 3) {
                    torrentPreviewLoadGeneration++
                    torrentVerifyGeneration++
                    selectedTorrentPath = null
                    selectedTorrentBase64 = null
                    selectedTorrentName = ""
                    torrentPreviewFiles = emptyList()
                    torrentPreviewSelection = emptySet()
                    torrentVerifyStates = emptyMap()
                    torrentPreviewLoading = false
                    torrentPreviewError = context.getString(R.string.read_torrent_failed, e.message ?: "")
                } else {
                    error = context.getString(R.string.read_torrent_failed, e.message ?: "")
                }
            }
        }
    }

    // ── 种子文件：系统文件选择器（仅作为自动扫描之外的兜底入口） ──
    val torrentPicker = rememberLauncherForActivityResult(
        ActivityResultContracts.GetContent()
    ) { uri: Uri? ->
        if (uri != null) loadTorrentFromUri(uri)
    }

    val browseTorrentFile: () -> Unit = {
        closeInputFocus()
        val first = tryLaunch { torrentPicker.launch("application/x-bittorrent") }
        if (first != null) {
            val second = tryLaunch { torrentPicker.launch("*/*") }
            if (second != null) {
                val msg = context.getString(
                    R.string.file_picker_failed,
                    second.message ?: second.javaClass.simpleName
                )
                if (phase == 3) torrentPreviewError = msg else error = msg
            }
        }
    }

    // 自动扫描手机存储中的 .torrent 文件（仅在进入种子全屏面板后执行）
    LaunchedEffect(torrentScanGeneration) {
        if (torrentScanGeneration == 0) return@LaunchedEffect
        if (!storageGranted(context)) {
            torrentNeedsPermission = true
            torrentScanning = false
            torrentScanDone = true
            torrentCandidates = emptyList()
            torrentScanError = null
            return@LaunchedEffect
        }
        torrentNeedsPermission = false
        torrentScanning = true
        torrentScanDone = false
        torrentScanError = null
        try {
            torrentCandidates = withContext(Dispatchers.IO) {
                TorrentScanner.scanDevice(context) { isActive }
            }
        } catch (e: Exception) {
            torrentScanError = e.message ?: e.javaClass.simpleName
        } finally {
            torrentScanning = false
            torrentScanDone = true
        }
    }

    // 从系统「所有文件访问」授权页返回后重新扫描
    val lifecycleOwner = context as? androidx.lifecycle.LifecycleOwner
    DisposableEffect(lifecycleOwner, phase, torrentNeedsPermission) {
        if (lifecycleOwner == null || phase != 3 || !torrentNeedsPermission) {
            return@DisposableEffect onDispose { }
        }
        val observer = androidx.lifecycle.LifecycleEventObserver { _, event ->
            if (event == androidx.lifecycle.Lifecycle.Event.ON_RESUME && storageGranted(context)) {
                torrentNeedsPermission = false
                torrentScanDone = false
                torrentScanGeneration++
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose { lifecycleOwner.lifecycle.removeObserver(observer) }
    }

    val legacyStoragePermission = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { granted ->
        if (granted) {
            torrentNeedsPermission = false
            torrentScanDone = false
            torrentScanGeneration++
        }
    }
    val requestTorrentPermission: () -> Unit = {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            openAllFilesAccessPage(context)
        } else {
            legacyStoragePermission.launch(Manifest.permission.WRITE_EXTERNAL_STORAGE)
        }
    }

    val pickTorrent: () -> Unit = {
        closeInputFocus()
        clearTorrentPreview()
        phase = 3
        if (!torrentScanDone && !torrentScanning) {
            torrentScanDone = false
            torrentScanGeneration++
        }
    }

    val confirmTorrentSelection: () -> Unit = confirm@{
        if (torrentSubmitting) return@confirm
        val path = selectedTorrentPath
        val sel = torrentPreviewSelection.map { it + 1 }
        when {
            path == null -> Unit
            sel.isEmpty() -> Toast.makeText(
                context,
                context.getString(R.string.select_at_least_one),
                Toast.LENGTH_SHORT
            ).show()
            else -> scope.launch {
                torrentSubmitting = true
                torrentSubmitError = null
                val extras = advancedOptions.extraOptions() + (
                    "select-file" to JsonPrimitive(sel.joinToString(","))
                )
                val result = viewModel.createTorrentTask(path, downloadDir, extras)
                torrentSubmitting = false
                result.onSuccess {
                    torrentScanDone = false
                    clearTorrentPreview()
                    dismissAnimated()
                }.onFailure { e ->
                    torrentSubmitError = context.getString(
                        R.string.add_task_failed,
                        e.message ?: e.javaClass.simpleName
                    )
                }
            }
        }
    }

    // ── 保存目录：系统文件夹选择器（SAF 树 URI → 真实路径） ──
    val dirPicker = rememberLauncherForActivityResult(
        ActivityResultContracts.OpenDocumentTree()
    ) { uri: Uri? ->
        if (uri != null) {
            val path = treeUriToPath(uri)
            when {
                path == null -> Toast.makeText(
                    context,
                    context.getString(R.string.select_local_directory),
                    Toast.LENGTH_SHORT
                ).show()
                !File(path).canWrite() -> Toast.makeText(
                    context,
                    context.getString(R.string.directory_not_writable),
                    Toast.LENGTH_SHORT
                ).show()
                else -> {
                    val changed = downloadDir != path
                    downloadDir = path
                    // 选择要下载的文件页里改保存目录：已有数据校验对象变了，重新校验
                    if (changed && phase == 3) {
                        val b64 = selectedTorrentBase64
                        if (b64 != null && torrentPreviewFiles.isNotEmpty()) {
                            torrentVerifyStates = emptyMap()
                            startTorrentVerification(b64, path)
                        }
                    }
                }
            }
        }
    }

    val pickDirectory: () -> Unit = {
        closeInputFocus()
        val failure = tryLaunch { dirPicker.launch(downloadDirTreeUri(downloadDir)) }
        if (failure != null) {
            error = context.getString(
                R.string.file_picker_failed,
                failure.message ?: failure.javaClass.simpleName
            )
        }
    }

    // 高级选项里哪些区段对当前输入有意义：纯磁力没有 HTTP 请求头 / HLS / 代理；
    // 只有输入里出现 HLS 清单地址时才展示 HLS 选流与分片参数。
    val urlLinesForAdvanced = remember(url) {
        url.split('\n').map { it.trim() }.filter { it.isNotEmpty() }
    }
    val showHttpAdvanced = urlLinesForAdvanced.isEmpty() ||
        urlLinesForAdvanced.any { !it.startsWith("magnet:", ignoreCase = true) }
    val hasHlsLink = urlLinesForAdvanced.any {
        HLS_LINK_REGEX.containsMatchIn(it)
    }

    // 键盘 pop 出来时 inset 是**跳变量** —— 直接吃进去卡片会"啪"地跳上去。
    // 这里把「IME / 导航条取较大者」换算成 dp 再补一段 tween，
    // 让卡片跟键盘一起滑上来（键盘动画约 250ms，取 240ms 基本同步）。
    val density = LocalDensity.current
    val imeBottomPx = WindowInsets.ime.getBottom(density)
    val navBottomPx = WindowInsets.navigationBars.getBottom(density)
    val targetBottom = with(density) { maxOf(imeBottomPx, navBottomPx).toDp() }
    val animatedBottom by animateDpAsState(
        targetValue = targetBottom,
        animationSpec = tween(durationMillis = 240, easing = FastOutSlowInEasing),
        label = "bottomInset"
    )
    val sheetTopGap = rememberSheetTopGap()

    Dialog(
        // 返回键按层级退：勾选阶段先退回"待选择文件"，最后才关整扇弹窗 ——
        // 一按返回就把用户挑了一半的东西全丢掉不是好手感
        onDismissRequest = {
            if (phase != 0) {
                abortPending(false)
                dismissAnimated()
            } else {
                dismissAnimated()
            }
        },
        // 自绘弹窗：窗口铺满整屏（遮罩才盖得住手势条那一带，inset 也才是真的）
        properties = DialogProperties(
            usePlatformDefaultWidth = false,
            decorFitsSystemWindows = false
        )
    ) {
        DialogWindowChrome()
        BoxWithConstraints(
            modifier = Modifier
                .fillMaxSize()
                .pointerInput(Unit) {
                    detectTapGestures {
                        if (phase != 0) abortPending(false)
                        dismissAnimated()
                    }
                },
            contentAlignment = Alignment.BottomCenter
        ) {
            val sheetHeight = (maxHeight - sheetTopGap).coerceAtLeast(0.dp)
            val sheetTransition = updateTransition(targetState = phase, label = "sheetMorph")
            val sheetSpec = tween<androidx.compose.ui.unit.Dp>(360, easing = FastOutSlowInEasing)
            val horizontalPad by sheetTransition.animateDp(
                transitionSpec = { sheetSpec },
                label = "sheetHorizontalPad"
            ) { p -> if (p >= 2) 0.dp else 14.dp }
            val bottomPad by sheetTransition.animateDp(
                transitionSpec = { sheetSpec },
                label = "sheetBottomPad"
            ) { p -> if (p >= 2) 0.dp else animatedBottom + 12.dp }
            val topPad by sheetTransition.animateDp(
                transitionSpec = { sheetSpec },
                label = "sheetTopPad"
            ) { p -> if (p == 3) sheetTopGap else 0.dp }
            val topCorner by sheetTransition.animateDp(
                transitionSpec = { sheetSpec },
                label = "sheetTopCorner"
            ) { p -> if (p == 0) CARD_RADIUS else if (p == 1) AppCorner else 28.dp }
            val bottomCorner by sheetTransition.animateDp(
                transitionSpec = { sheetSpec },
                label = "sheetBottomCorner"
            ) { p -> if (p >= 2) 0.dp else if (p == 0) CARD_RADIUS else AppCorner }

            // 遮罩
            AnimatedVisibility(
                visible = visible,
                enter = fadeIn(tween(200)),
                exit = fadeOut(tween(200))
            ) {
                Box(
                    Modifier
                        .fillMaxSize()
                        .background(Color.Black.copy(alpha = 0.35f))
                )
            }

            // 悬浮输入卡片 / 贴边文件选择弹窗：同一个 Surface 平滑变形并自底部滑入滑出
            AnimatedVisibility(
                visible = visible,
                enter = slideInVertically(
                    initialOffsetY = { it },
                    animationSpec = tween(260, easing = FastOutSlowInEasing)
                ) + fadeIn(tween(200)),
                exit = slideOutVertically(
                    targetOffsetY = { it },
                    animationSpec = tween(220, easing = FastOutSlowInEasing)
                ) + fadeOut(tween(160))
            ) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(top = topPad, start = horizontalPad, end = horizontalPad, bottom = bottomPad)
                ) {
                    Surface(
                        modifier = Modifier
                            .fillMaxWidth()
                            // 吞掉卡片内的点击，避免穿透到遮罩上误关；点到卡片空白处同时收起输入状态
                            .clickable(
                                interactionSource = remember { MutableInteractionSource() },
                                indication = null
                            ) {
                                focusManager.clearFocus()
                                keyboard?.hide()
                            },
                        shape = RoundedCornerShape(
                            topStart = topCorner,
                            topEnd = topCorner,
                            bottomStart = bottomCorner,
                            bottomEnd = bottomCorner
                        ),
                        color = colorScheme.surface
                    ) {
                        AnimatedContent(
                            targetState = phase,
                            transitionSpec = {
                                (
                                    (fadeIn(tween(220)) + slideInVertically(tween(220)) { it / 10 }) togetherWith
                                        (fadeOut(tween(150)) + slideOutVertically(tween(150)) { -it / 10 })
                                    ).using(
                                    SizeTransform(clip = false) { _, _ ->
                                        tween(360, easing = FastOutSlowInEasing)
                                    }
                                )
                            },
                            label = "phaseTransition"
                        ) { p ->
                            when (p) {
                                // ── 阶段 1：解析中 ──
                                1 -> Column(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .heightIn(min = 150.dp)
                                        .padding(vertical = 24.dp),
                                    horizontalAlignment = Alignment.CenterHorizontally,
                                    verticalArrangement = Arrangement.Center
                                ) {
                                    CircularProgressIndicator(
                                        modifier = Modifier.size(32.dp),
                                        strokeWidth = 3.dp,
                                        color = colorScheme.primary
                                    )
                                    Spacer(Modifier.height(14.dp))
                                    Text(
                                        stringResource(R.string.magnet_parsing),
                                        style = MaterialTheme.typography.bodyMedium,
                                        color = colorScheme.onSurfaceVariant
                                    )
                                    if (torrentName.isNotEmpty()) {
                                        Spacer(Modifier.height(4.dp))
                                        Text(
                                            torrentName,
                                            style = MaterialTheme.typography.labelSmall,
                                            color = colorScheme.onSurfaceVariant,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis,
                                            modifier = Modifier.padding(horizontal = 24.dp)
                                        )
                                    }
                                    Spacer(Modifier.height(8.dp))
                                    Text(
                                        stringResource(R.string.cancel),
                                        style = MaterialTheme.typography.labelLarge,
                                        color = colorScheme.onSurfaceVariant,
                                        modifier = Modifier
                                            .clip(CircleShape)
                                            .clickable { abortPending(true) }
                                            .padding(horizontal = 18.dp, vertical = 8.dp)
                                    )
                                }

                                // ── 阶段 2：磁力任务文件勾选（贴边底部弹窗，不再是悬浮卡片） ──
                                2 -> Column(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .padding(horizontal = 20.dp)
                                        .padding(top = 16.dp)
                                        .navigationBarsPadding()
                                        .padding(bottom = 16.dp),
                                    verticalArrangement = Arrangement.spacedBy(10.dp)
                                ) {
                                    Row(verticalAlignment = Alignment.CenterVertically) {
                                        Text(
                                            stringResource(R.string.select_files_hint),
                                            style = MaterialTheme.typography.titleMedium,
                                            fontWeight = FontWeight.SemiBold,
                                            modifier = Modifier.weight(1f)
                                        )
                                        Box(
                                            modifier = Modifier
                                                .size(30.dp)
                                                .clip(CircleShape)
                                                .clickable {
                                                    // 勾选中退出：保留任务为"待选择文件"
                                                    pendingGid = null
                                                    pendingFiles = emptyList()
                                                    dismissAnimated()
                                                },
                                            contentAlignment = Alignment.Center
                                        ) {
                                            Icon(
                                                LerxuIcons.Close,
                                                contentDescription = stringResource(R.string.close),
                                                modifier = Modifier.size(18.dp),
                                                tint = colorScheme.onSurfaceVariant
                                            )
                                        }
                                    }
                                    if (pendingName.isNotEmpty()) {
                                        Text(
                                            pendingName,
                                            style = MaterialTheme.typography.labelSmall,
                                            color = colorScheme.onSurfaceVariant,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis
                                        )
                                    }
                                    TorrentFileList(
                                        files = pendingFiles,
                                        selection = selection,
                                        onToggle = { i ->
                                            selection = if (i in selection) selection - i else selection + i
                                        },
                                        modifier = Modifier.fillMaxWidth(),
                                        fillHeight = false
                                    )
                                    TorrentSelectionActions(
                                        total = pendingFiles.size,
                                        selectedCount = selection.size,
                                        submitting = false,
                                        onToggleAll = {
                                            selection = if (selection.size == pendingFiles.size) {
                                                emptySet()
                                            } else {
                                                pendingFiles.indices.toSet()
                                            }
                                        },
                                        onConfirm = confirmSelection
                                    )
                                }

                                // ── 阶段 3：种子文件贴边全覆盖选择器 ──
                                3 -> Box(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .height(sheetHeight)
                                ) {
                                    TorrentPickerSheetContent(
                                        selectedName = selectedTorrentName,
                                        selectedPath = selectedTorrentPath,
                                        dirLabel = shortDir(downloadDir),
                                        needsPermission = torrentNeedsPermission,
                                        scanning = torrentScanning,
                                        candidates = torrentCandidates,
                                        scanError = torrentScanError,
                                        previewLoading = torrentPreviewLoading,
                                        previewError = torrentPreviewError,
                                        previewFiles = torrentPreviewFiles,
                                        selection = torrentPreviewSelection,
                                        verifyStates = torrentVerifyStates,
                                        submitting = torrentSubmitting,
                                        submitError = torrentSubmitError,
                                        onBack = leaveTorrentSheet,
                                        onBackToList = clearTorrentPreview,
                                        onRequestPermission = requestTorrentPermission,
                                        onRescan = {
                                            torrentScanDone = false
                                            torrentScanGeneration++
                                        },
                                        onBrowseFile = browseTorrentFile,
                                        onPickDir = pickDirectory,
                                        onPickCandidate = { candidate ->
                                            loadTorrentPreview(candidate.path, candidate.name, null)
                                        },
                                        onToggleFile = { i ->
                                            torrentPreviewSelection = if (i in torrentPreviewSelection) {
                                                torrentPreviewSelection - i
                                            } else {
                                                torrentPreviewSelection + i
                                            }
                                        },
                                        onSetSelection = { torrentPreviewSelection = it },
                                        onConfirm = confirmTorrentSelection
                                    )
                                }

                                // ── 阶段 0：输入链接 ──
                                // 本地播放已经从这扇弹窗搬走（2026-12-03 20:46 用户：
                                // "将本地播放移到右上角的更多功能弹窗里"），所以这里不再有
                                // 模式分支，也没有顶部那枚「链接 / 本地播放」滑块。
                                else -> {
                                    // 2026-12-03 22:06 用户："把输入框给我恢复成全覆盖……之前那个弹窗，
                                    // 它应该跟输入框的背景色是一样的"——卡片**本身就是输入框**：
                                    // 不再套一层浅底 Surface（那层会让卡片分成上下两个色块），
                                    // 文字直接铺到卡片边缘，背景自然同色。
                                    // 输入框内部向下延伸出背景，容纳选择磁力文件 / 选择文件夹 / 高级选项。
                                    Column(modifier = Modifier.fillMaxWidth()) {
                                        // 输入框里只有文字本身：**不显示链接类型、也没有左侧图标**
                                        // （类型判断仍在内部做 —— 磁力走元数据→勾选，其余直接建任务）。
                                        AddUrlField(
                                            value = url,
                                            // 允许手动换行：一行一个链接（多行时逐行建任务）
                                            onValueChange = { url = it; error = null },
                                            placeholder = stringResource(R.string.url_placeholder),
                                            focusRequester = urlFocus,
                                            autoFocus = autoFocusPending,
                                            onAutoFocused = { autoFocusPending = false }
                                        )

                                        error?.let {
                                            Text(
                                                it,
                                                style = MaterialTheme.typography.bodySmall,
                                                color = colorScheme.error,
                                                modifier = Modifier.padding(start = 20.dp, end = 16.dp, bottom = 4.dp)
                                            )
                                        }

                                        // ── 添加任务按钮：**留在卡片里、靠右下角** ──
                                        // 2026-12-04 09:54 用户："为什么要把添加任务按钮也移出来？
                                        // 不应该。" —— 上一版把它跟左侧控制条一起挪到了卡片外面
                                        // （两枚浮件分居一行两端），那是读错了上一条指令：要搬出去的
                                        // **只有左侧那两个选择按钮**，添加按钮本来就该在弹窗右下角。
                                        //
                                        // 现在它在卡片自己的 `surface` 上，所以**不带投影** —— 一压阴影
                                        // 就变成"贴在卡片上的一张纸"。左端空出来的那一块正好让下面那条
                                        // 悬浮控制条接着，两块读成"同一行里的两端"。
                                        Row(
                                            modifier = Modifier
                                                .fillMaxWidth()
                                                .padding(start = 12.dp, end = 12.dp, bottom = 12.dp),
                                            horizontalArrangement = Arrangement.SpaceBetween,
                                            verticalAlignment = Alignment.CenterVertically
                                        ) {
                                            // 左下角粘贴入口：有可粘贴链接时显示「粘贴图标 + 将粘贴的链接」
                                            val pasteText = clipboardSuggestion
                                            if (pasteText != null && url.isEmpty()) {
                                                Row(
                                                    modifier = Modifier
                                                        .weight(1f)
                                                        .clip(RoundedCornerShape(AppCorner))
                                                        .clickable {
                                                            url = pasteText
                                                            clipboardSuggestion = null
                                                            error = null
                                                        }
                                                        .padding(horizontal = 6.dp, vertical = 8.dp),
                                                    verticalAlignment = Alignment.CenterVertically
                                                ) {
                                                    Icon(
                                                        LerxuIcons.Paste,
                                                        contentDescription = stringResource(R.string.paste_link),
                                                        modifier = Modifier.size(18.dp),
                                                        tint = colorScheme.primary
                                                    )
                                                    Spacer(Modifier.width(6.dp))
                                                    Text(
                                                        text = pasteText,
                                                        style = MaterialTheme.typography.labelMedium,
                                                        color = colorScheme.primary,
                                                        maxLines = 1,
                                                        overflow = TextOverflow.Ellipsis,
                                                        modifier = Modifier.weight(1f, fill = false)
                                                    )
                                                }
                                            } else {
                                                Spacer(Modifier.weight(1f))
                                            }
                                            Row(
                                                modifier = Modifier.padding(start = 8.dp),
                                                verticalAlignment = Alignment.CenterVertically
                                            ) {
                                                SendButton(
                                                    enabled = url.isNotBlank(),
                                                    onClick = { submit(false) }
                                                )
                                                Spacer(Modifier.width(8.dp))
                                                Box {
                                                    DownloadLaterButton(
                                                        enabled = url.isNotBlank(),
                                                        onClick = { submit(true) }
                                                    )
                                                    if (laterTipVisible && visible && !exiting) {
                                                        val tipGapPx = with(LocalDensity.current) { 10.dp.roundToPx() }
                                                        val tipMarginPx = with(LocalDensity.current) { 16.dp.roundToPx() }
                                                        Popup(
                                                            popupPositionProvider = AboveEndPopupPositionProvider(tipGapPx, tipMarginPx),
                                                            properties = PopupProperties(
                                                                focusable = false,
                                                                dismissOnBackPress = false,
                                                                dismissOnClickOutside = false
                                                            )
                                                        ) {
                                                            DownloadLaterTipBubble(onDismiss = dismissLaterTip)
                                                        }
                                                    }
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }

                    // ── 独立的下延组件：被输入框盖在下面，上方延伸进输入框内部 ──
                    // 上两角直角、下两角圆角，颜色与输入框不同；负 zIndex 让它绘制在输入框之后。
                    if (phase == 0) {
                        InputExtensionPanel(
                            showAdvanced = showHttpAdvanced,
                            dirLabel = shortDir(downloadDir),
                            onPickTorrent = pickTorrent,
                            onPickDir = pickDirectory,
                            hasAdvanced = advancedOptions.hasAny,
                            onOpenAdvanced = { showAdvancedOptions = true },
                            modifier = Modifier
                                .fillMaxWidth()
                                .zIndex(-1f)
                                .layout { measurable, constraints ->
                                    val placeable = measurable.measure(constraints)
                                    val overlapPx = EXTENSION_OVERLAP.roundToPx()
                                    layout(placeable.width, (placeable.height - overlapPx).coerceAtLeast(0)) {
                                        placeable.place(0, -overlapPx)
                                    }
                                }
                        )
                    }
                }
            }
        }
    }

    // 高级选项二级弹窗：展示引擎可设置的任务级高级选项
    if (showAdvancedOptions) {
        AddTaskAdvancedDialog(
            initial = advancedOptions,
            showHttpOptions = showHttpAdvanced,
            showHlsOptions = hasHlsLink,
            onDismiss = { showAdvancedOptions = false },
            onConfirm = { updated ->
                advancedOptions = updated
                showAdvancedOptions = false
            }
        )
    }
}

// ─── 输入框 ───

/**
 * 输入行：只有文字本身 —— **没有左侧图标、也不在两侧显示链接类型**
 * （卡片本身就是输入框，底色与下方功能条一致）。
 * [autoFocus] 只在弹窗刚打开时为真：第一帧就把光标送进来（用户点名"不要延迟一会"）；
 * 从系统选择器 / 本地播放回来时不再抢焦点。
 */
@Composable
private fun AddUrlField(
    value: String,
    onValueChange: (String) -> Unit,
    placeholder: String,
    focusRequester: FocusRequester,
    autoFocus: Boolean,
    onAutoFocused: () -> Unit,
    modifier: Modifier = Modifier
) {
    val colorScheme = MaterialTheme.colorScheme
    val interactionSource = remember { MutableInteractionSource() }
    val keyboard = LocalSoftwareKeyboardController.current
    // 等这一帧的工夫里用户可能已经切走了：执行前再读一次最新值，
    // 不在输入框已经被替换掉时还把键盘拉起来
    val autoFocusNow by rememberUpdatedState(autoFocus)

    LaunchedEffect(Unit) {
        if (autoFocusNow) {
            withFrameNanos { }
            if (!autoFocusNow) return@LaunchedEffect
            runCatching { focusRequester.requestFocus() }
            withFrameNanos { }
            if (!autoFocusNow) return@LaunchedEffect
            keyboard?.show()
            onAutoFocused()
        }
    }

    Row(
        modifier = modifier
            .fillMaxWidth()
            // 字离胶囊边留够一个圆角（用户 22:37 改成纯圆角后，14dp 会压到弧线里）：
            // 左右 20/16、上下 12，最小高度跟着放到 60dp —— 胶囊的半径是高度的一半，
            // 视线从圆头切进来，字再往里收就显得局促。
            .heightIn(min = 60.dp)
            .padding(start = 20.dp, end = 16.dp, top = 12.dp, bottom = 12.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Box(Modifier.weight(1f)) {
            if (value.isEmpty()) {
                Text(
                    text = placeholder,
                    style = MaterialTheme.typography.bodyMedium,
                    color = colorScheme.onSurfaceVariant,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis
                )
            }
            BasicTextField(
                value = value,
                onValueChange = onValueChange,
                // 一行一个链接：回车手动换行，最多 6 行（再多就内部滚动，避免卡片顶到屏幕外）
                singleLine = false,
                maxLines = 6,
                textStyle = MaterialTheme.typography.bodyMedium.copy(color = colorScheme.onSurface),
                cursorBrush = SolidColor(colorScheme.primary),
                interactionSource = interactionSource,
                modifier = Modifier
                    .fillMaxWidth()
                    .focusRequester(focusRequester)
            )
        }
    }
}

/**
 * 「稍后下载」首次说明气泡：浮在按钮正上方、右缘与按钮对齐，
 * 底部小三角指向按钮；点气泡即关闭并记住不再显示。
 */
@Composable
private fun DownloadLaterTipBubble(onDismiss: () -> Unit) {
    val colorScheme = MaterialTheme.colorScheme
    val bg = colorScheme.inverseSurface
    val fg = colorScheme.inverseOnSurface
    val interaction = remember { MutableInteractionSource() }
    Column(
        modifier = Modifier
            .widthIn(max = 256.dp)
            .clip(RoundedCornerShape(10.dp))
            .clickable(
                interactionSource = interaction,
                indication = null,
                onClick = onDismiss
            ),
        horizontalAlignment = Alignment.End
    ) {
        Surface(
            color = bg,
            shape = RoundedCornerShape(10.dp),
            shadowElevation = 8.dp
        ) {
            Column(Modifier.padding(horizontal = 12.dp, vertical = 9.dp)) {
                Text(
                    stringResource(R.string.download_later),
                    style = MaterialTheme.typography.labelLarge,
                    fontWeight = FontWeight.SemiBold,
                    color = fg
                )
                Spacer(Modifier.height(2.dp))
                Text(
                    stringResource(R.string.download_later_tip_desc),
                    style = MaterialTheme.typography.bodySmall,
                    color = fg.copy(alpha = 0.88f)
                )
            }
        }
        Canvas(
            modifier = Modifier
                .padding(end = 10.dp)
                .size(width = 14.dp, height = 7.dp)
        ) {
            val triangle = Path().apply {
                moveTo(0f, 0f)
                lineTo(size.width, 0f)
                lineTo(size.width / 2f, size.height)
                close()
            }
            drawPath(triangle, color = bg)
        }
    }
}

/** 把提示气泡放在锚点（稍后下载按钮）正上方，右缘对齐锚点右缘，并夹在窗口边距内。 */
private class AboveEndPopupPositionProvider(
    private val gapPx: Int,
    private val marginPx: Int
) : PopupPositionProvider {
    override fun calculatePosition(
        anchorBounds: IntRect,
        windowSize: IntSize,
        layoutDirection: LayoutDirection,
        popupContentSize: IntSize
    ): IntOffset {
        val maxLeft = (windowSize.width - popupContentSize.width - marginPx).coerceAtLeast(marginPx)
        val x = (anchorBounds.right - popupContentSize.width).coerceIn(marginPx, maxLeft)
        val y = (anchorBounds.top - popupContentSize.height - gapPx).coerceAtLeast(marginPx)
        return IntOffset(x, y)
    }
}

/**
 * 添加任务按钮：卡片右下角那枚**带名字的小胶囊**。
 *
 * 2026-12-04 03:03 用户在一句里点了三处：
 *  - "图标换成一个加号" —— 原来是向上箭头（那是聊天软件的"发出去"，
 *    这里的动作是"往列表里加一条"，加号才是对的读法）；
 *  - "右侧新增显示名称" —— 图标右边跟一行「添加任务」，它不再是一枚无字圆钮；
 *  - "按钮缩小一点" —— 42dp 的实心圆 → [SEND_HEIGHT] = 34dp 高的胶囊。
 *
 * 位置：**在卡片里面**（2026-12-04 09:54 用户："为什么要把添加任务按钮也移出来？
 * 不应该。"）—— 它贴在卡片自己的 `surface` 上，所以**不带投影**，一压阴影就变成
 * "贴在卡片上的一张纸"。搬出去悬浮的是左边那条控制条，不是它。
 *
 * 颜色仍只有两档（用户 22:07）：可用 = `primary`、不可用 = 一层不透明中性灰。
 * 没有玻璃、没有渐变、没有反光边 —— 它就是"提交"这一个动作。
 */
@Composable
private fun SendButton(
    enabled: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier
) {
    val colorScheme = MaterialTheme.colorScheme
    val pill = RoundedCornerShape(50)
    val content = if (enabled) colorScheme.onPrimary
    else colorScheme.onSurfaceVariant.copy(alpha = 0.55f)
    Surface(
        modifier = modifier
            .clip(pill)
            .clickable(enabled = enabled, onClick = onClick),
        shape = pill,
        // 不可用态用**不透明**的容器色，而不是半透明黑：它下面那张卡片已经是一片白/深灰，
        // 再半透明会让这枚胶囊跟卡片糊成一块，看不出"还没法点"。
        color = if (enabled) colorScheme.primary else colorScheme.surfaceContainerHighest
    ) {
        Row(
            modifier = Modifier
                .height(SEND_HEIGHT)
                .padding(horizontal = 11.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Icon(
                LerxuIcons.Add,
                contentDescription = null,
                modifier = Modifier.size(16.dp),
                tint = content
            )
            Spacer(Modifier.width(4.dp))
            Text(
                stringResource(R.string.download_now),
                style = MaterialTheme.typography.labelMedium,
                fontWeight = FontWeight.SemiBold,
                color = content,
                maxLines = 1
            )
        }
    }
}

/**
 * 稍后下载：只显示一枚时钟图标，点击后任务照常创建但立即暂停，
 * 需要用户在任务列表手动点继续才开始下载。
 */
@Composable
private fun DownloadLaterButton(
    enabled: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier
) {
    val colorScheme = MaterialTheme.colorScheme
    val pill = RoundedCornerShape(50)
    val content = if (enabled) colorScheme.onPrimary
    else colorScheme.onSurfaceVariant.copy(alpha = 0.55f)
    Surface(
        modifier = modifier
            .clip(pill)
            .clickable(enabled = enabled, onClick = onClick),
        shape = pill,
        color = if (enabled) colorScheme.primary else colorScheme.surfaceContainerHighest
    ) {
        Box(
            modifier = Modifier.size(SEND_HEIGHT),
            contentAlignment = Alignment.Center
        ) {
            Icon(
                LerxuIcons.Schedule,
                contentDescription = stringResource(R.string.download_later),
                modifier = Modifier.size(17.dp),
                tint = content
            )
        }
    }
}

private val SEND_HEIGHT = 34.dp

private const val PREF_DOWNLOAD_LATER_TIP_SHOWN = "download_later_tip_shown"

private val HLS_LINK_REGEX = Regex("(?i)(\\.m3u8?(?:$|[?#])|format=hls)")

/**
 * 阶段 0 那张"输入框"卡片的圆角半径。
 *
 * 它原来写的是 `RoundedCornerShape(50)` —— 百分比圆角 = 短边的一半，卡片只有一行
 * 文字（60dp）时正好是一枚**胶囊**（半径 30dp）。
 *
 * 2026-12-04 01:17 控制按钮区搬进卡片后卡片高了一倍多，同一个 50% 会算成约 60dp 的弧：
 * 首行文字的起笔被弧线啃掉、右下角那枚发送按钮也会被切。所以**钉死成 30dp** ——
 * 顶部两枚弧与改版前逐个像素一致，底部同半径收口，整块仍读成一枚圆头的输入框。
 *
 * 2026-12-04 03:03 用户："添加任务弹窗的圆角减少一点"：30 → **24dp**。
 * 2026-12-04 09:54 添加按钮回到卡片内，卡片重新有"输入 + 按钮"两行（约 106dp 高），
 * 24dp 在这块高度上是"圆得很足的矩形"，不是胶囊 —— 沿用不动。
 */
private val CARD_RADIUS = 24.dp

/** 下延组件向上延伸进输入框内部、被输入框盖住的深度（正好等于输入框底部圆角半径）。 */
private val EXTENSION_OVERLAP = CARD_RADIUS

/**
 * 被输入框盖在下面的独立下延组件：
 * 上两角直角、下两角圆角，颜色与输入框不同；顶部 [EXTENSION_OVERLAP] 延伸进输入框内部
 * 并被输入框遮挡，可见部分从输入框底部向下展开。
 * 内部依次是选择磁力文件 / 选择文件夹 / 竖直分隔线 / 高级选项。
 */
@Composable
private fun InputExtensionPanel(
    showAdvanced: Boolean,
    dirLabel: String,
    onPickTorrent: () -> Unit,
    onPickDir: () -> Unit,
    hasAdvanced: Boolean,
    onOpenAdvanced: () -> Unit,
    modifier: Modifier = Modifier
) {
    val colorScheme = MaterialTheme.colorScheme
    val focusManager = LocalFocusManager.current
    val keyboard = LocalSoftwareKeyboardController.current
    Surface(
        modifier = modifier,
        shape = RoundedCornerShape(
            topStart = 0.dp,
            topEnd = 0.dp,
            bottomStart = CARD_RADIUS,
            bottomEnd = CARD_RADIUS
        ),
        color = colorScheme.surfaceContainerHigh
    ) {
        Column(Modifier.fillMaxWidth()) {
            Spacer(Modifier.height(EXTENSION_OVERLAP))
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(42.dp)
                    .clickable(
                        interactionSource = remember { MutableInteractionSource() },
                        indication = null
                    ) {
                        focusManager.clearFocus()
                        keyboard?.hide()
                    }
                    .padding(horizontal = 3.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                BarSegment(
                    icon = LerxuIcons.TorrentFile,
                    label = stringResource(R.string.select_torrent_file),
                    onClick = onPickTorrent
                )
                BarSegment(
                    icon = LerxuIcons.Folder,
                    label = dirLabel,
                    onClick = onPickDir,
                    modifier = Modifier.weight(1f)
                )
                if (showAdvanced) {
                    Box(
                        modifier = Modifier
                            .padding(horizontal = 5.dp)
                            .width(1.dp)
                            .height(18.dp)
                            .background(lerxuExtraColors.dialogDivider)
                    )
                    BarSegment(
                        icon = LerxuIcons.Tune,
                        label = stringResource(R.string.advanced_options_title),
                        onClick = onOpenAdvanced,
                        showDot = hasAdvanced
                    )
                }
            }
        }
    }
}

/**
 * 输入框延伸组件里的一段：图标 + 文字，整段可点，没有自己的底色（底色归整块）。
 *
 * 图标 15 → **17dp**（2026-12-04 02:11 用户："它们两个的图标应该大小增加一点"）。
 * 只加图标、不加行高：42dp 的行里 17dp 仍有 12.5dp 的上下余量，两段的可点面积不变；
 * 文字仍是 12sp 的 labelMedium，图标比字高一点正好压住这排的"重量"。
 *
 * 横向内边距 9 → 7dp、图标与字之间 6 → 5dp（03:03 控制条搬出卡片后一行里还要塞下
 * 右边的添加按钮，392dp 的屏上原本只剩 2px 的缝）；文字本身带 `weight(fill = false)`，
 * 空间不够时省略而不是把邻居挤出去。
 */
@Composable
private fun BarSegment(
    icon: ImageVector,
    label: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    showDot: Boolean = false
) {
    val colorScheme = MaterialTheme.colorScheme
    val interaction = remember { MutableInteractionSource() }
    val pressed by interaction.collectIsPressedAsState()
    Row(
        modifier = modifier
            .fillMaxHeight()
            .clickable(
                interactionSource = interaction,
                indication = null,
                onClick = onClick
            )
            // 按压高亮留出内边距：圆角块不贴控制条边缘
            .padding(horizontal = 2.dp, vertical = 4.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Row(
            modifier = Modifier
                .fillMaxHeight()
                .clip(RoundedCornerShape(50))
                .background(
                    if (pressed) colorScheme.onSurface.copy(alpha = 0.08f)
                    else Color.Transparent
                )
                .padding(horizontal = 7.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Icon(
                icon,
                contentDescription = null,
                modifier = Modifier.size(17.dp),
                tint = colorScheme.onSurfaceVariant
            )
            Spacer(Modifier.width(5.dp))
            Text(
                text = label,
                style = MaterialTheme.typography.labelMedium,
                color = colorScheme.onSurface,
                maxLines = 1,
                overflow = TextOverflow.StartEllipsis,
                // `fill = false`：有地方就按内容宽，没地方才收到剩余宽度并省略 ——
                // 不能写死 `widthIn(max = 132.dp)`，那是个固定上限，窄屏上照样溢出。
                modifier = Modifier.weight(1f, fill = false)
            )
            if (showDot) {
                Spacer(Modifier.width(4.dp))
                Box(
                    modifier = Modifier
                        .size(5.dp)
                        .clip(CircleShape)
                        .background(colorScheme.primary)
                )
            }
        }
    }
}


/** 功能条上的图标按钮：40dp 触摸区、只画图标，没有底色与描边 */
@Composable
private fun ActionIcon(
    icon: ImageVector,
    contentDescription: String,
    tint: Color,
    enabled: Boolean = true,
    onClick: () -> Unit
) {
    Box(
        modifier = Modifier
            .size(40.dp)
            .clip(CircleShape)
            .clickable(enabled = enabled, onClick = onClick),
        contentAlignment = Alignment.Center
    ) {
        Icon(
            icon,
            contentDescription = contentDescription,
            modifier = Modifier.size(21.dp),
            tint = tint
        )
    }
}


/** 目录只显示末尾两段（`/storage/emulated/0/Download/Lerxu` → `Download/Lerxu`）；完整路径在设置页可见 */
private fun shortDir(path: String): String {
    val parts = path.trimEnd('/').split('/').filter { it.isNotEmpty() }
    return parts.takeLast(2).joinToString("/").ifEmpty { path }
}

private const val EXTERNAL_STORAGE_AUTHORITY = "com.android.externalstorage.documents"

/**
 * 系统文件夹选择器返回的 SAF 树 URI → 真实文件系统路径。
 *
 * 引擎只认 `/storage/...` 这种真实路径（SAF URI 交给它没有意义），所以这里把
 * ExternalStorageProvider 的卷标还原出来：
 * - `primary:Download/Lerxu` → `/storage/emulated/0/Download/Lerxu`；
 * - `1A2B-3C4D:Movies` → `/storage/1A2B-3C4D/Movies`（可移动存储）。
 * 网盘、媒体库等没有真实路径的提供方返回 null，交给调用方提示用户。
 */
internal fun treeUriToPath(uri: Uri): String? = try {
    when (uri.authority) {
        EXTERNAL_STORAGE_AUTHORITY -> {
            val docId = DocumentsContract.getTreeDocumentId(uri)
            val volume = docId.substringBefore(':', missingDelimiterValue = "")
            val relative = docId.substringAfter(':', missingDelimiterValue = "").trim('/')
            val root = when {
                volume.equals("primary", ignoreCase = true) -> Environment.getExternalStorageDirectory()
                volume.isEmpty() -> null
                else -> File("/storage/$volume")
            }
            root?.let { if (relative.isEmpty()) it.absolutePath else File(it, relative).absolutePath }
        }
        // 系统「下载」提供方：要么是逻辑上的 downloads，要么是 raw:/storage/... 真实路径
        "com.android.providers.downloads.documents" -> {
            val docId = DocumentsContract.getTreeDocumentId(uri)
            when {
                docId == "downloads" -> Environment.getExternalStoragePublicDirectory(
                    Environment.DIRECTORY_DOWNLOADS
                ).absolutePath
                docId.startsWith("raw:") -> docId.removePrefix("raw:")
                else -> null
            }
        }
        else -> null
    }
} catch (_: Exception) {
    null
}

/**
 * 当前保存目录 → 文件夹选择器的初始位置（打开时就停在这儿）。
 *
 * 只对主存储里的目录有意义：`Android/data`、`Android/obb` 在系统选择器里
 * 本来就不显示，给初始位置反而会让选择器跳错地方，所以直接不给。
 */
internal fun downloadDirTreeUri(path: String): Uri? {
    val root = Environment.getExternalStorageDirectory().absolutePath.trimEnd('/')
    val normalized = path.trim().trimEnd('/')
    if (normalized != root && !normalized.startsWith("$root/")) return null
    val relative = normalized.removePrefix(root).trimStart('/')
    if (relative.startsWith("Android/data") || relative.startsWith("Android/obb")) return null
    val docId = if (relative.isEmpty()) "primary:" else "primary:$relative"
    return DocumentsContract.buildDocumentUri(EXTERNAL_STORAGE_AUTHORITY, docId)
}

/**
 * 拉起一个外部选择器，**不让异常逃出去**（从点击回调里逃出去会直接终止进程）。
 * 返回 null 表示拉起来了；否则返回那个异常，交给调用方决定怎么处理 / 怎么报。
 */
private fun tryLaunch(launch: () -> Unit): Exception? = try {
    launch()
    null
} catch (e: Exception) {
    e
}

internal fun queryFileName(context: Context, uri: Uri): String? {
    return try {
        context.contentResolver.query(uri, null, null, null, null)?.use { cursor ->
            val idx = cursor.getColumnIndex(android.provider.OpenableColumns.DISPLAY_NAME)
            if (idx >= 0 && cursor.moveToFirst()) cursor.getString(idx) else null
        }
    } catch (_: Exception) {
        null
    }
}

/**
 * 把引擎 task.previewBt 的响应映射成选择下载文件列表逐行的校验展示状态：
 * - verifying：按 files[].verifiedLength / length 计算百分比；响应里暂时没有对应文件时
 *   沿用桌面端口径按存在处理（0%），等 done 后再按 exists 精确收敛；
 * - done：exists=false 的行隐藏校验信息；存在的行显示最终校验大小。
 */
private fun buildTorrentVerifyStates(
    preview: BtPreview,
    files: List<TaskFile>
): Map<Int, TorrentFileVerifyState> {
    val byIndex = preview.files.associateBy { it.index }
    val verifying = preview.state == "verifying"
    val done = preview.state == "done"
    return files.mapIndexed { i, file ->
        val fp = byIndex[file.index] ?: preview.files.getOrNull(i)
        val exists = when {
            fp?.exists == false -> false
            done && fp == null -> false
            else -> true
        }
        if (!exists) {
            i to TorrentFileVerifyState(exists = false)
        } else {
            val length = fp?.length?.takeIf { it > 0L } ?: file.length
            val verified = fp?.verifiedLength ?: 0L
            val percent = if (verifying) {
                if (length > 0L) {
                    ((verified.toDouble() / length.toDouble()) * 100.0).toInt().coerceIn(0, 100)
                } else 0
            } else 100
            i to TorrentFileVerifyState(
                exists = true,
                verifying = verifying,
                verifiedLength = verified,
                percent = percent
            )
        }
    }.toMap()
}
