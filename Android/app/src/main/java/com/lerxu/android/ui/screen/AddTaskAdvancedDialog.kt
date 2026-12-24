package com.lerxu.android.ui.screen

import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.lerxu.android.R
import com.lerxu.android.model.AdvancedOptionError
import com.lerxu.android.model.TaskAdvancedOptions
import com.lerxu.android.ui.theme.AppCorner
import com.lerxu.android.ui.theme.SheetShape
import kotlinx.coroutines.launch

/**
 * 新建任务「高级选项」二级弹窗：展示引擎 task.add 可接收的任务级高级选项。
 *
 * 与设置弹窗同一套底部贴边外壳（[ModalBottomSheet] + [SheetPanel] + [SettingsSheetHeader]）：
 * 全宽贴底、底部直角、顶部圆角，不再是一张悬浮圆角卡片。
 *
 * 只影响本次新建的任务，留空表示跟随引擎全局设置：
 * - 请求头（User-Agent / Referer / Cookie / Authorization）—— 仅 HTTP(S) 任务有意义
 * - HLS（清晰度 / 落盘方式 / 分片并发 / 分片重试 / 分片探测）—— 仅输入含 HLS 清单时出现
 * - 代理（all-proxy）
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun AddTaskAdvancedDialog(
    initial: TaskAdvancedOptions,
    showHttpOptions: Boolean,
    showHlsOptions: Boolean,
    onDismiss: () -> Unit,
    onConfirm: (TaskAdvancedOptions) -> Unit
) {
    val colorScheme = MaterialTheme.colorScheme
    var options by remember { mutableStateOf(initial) }
    var errorRes by remember { mutableStateOf<Int?>(null) }
    var hasInputFocus by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    val sheetState = rememberSheetStateFirmDismiss()
    val sheetTopGap = rememberSheetTopGap()
    val focusManager = LocalFocusManager.current
    val keyboard = LocalSoftwareKeyboardController.current
    val currentHasFocus = rememberUpdatedState(hasInputFocus)
    val dismissAnimated: () -> Unit = {
        focusManager.clearFocus()
        keyboard?.hide()
        scope.launch { sheetState.hide() }.invokeOnCompletion { onDismiss() }
    }
    val submit: () -> Unit = {
        when (options.validate()) {
            null -> {
                errorRes = null
                val updated = options.copy(
                    userAgent = options.userAgent.trim(),
                    referer = options.referer.trim(),
                    cookie = options.cookie.trim(),
                    authorization = options.authorization.trim(),
                    allProxy = options.allProxy.trim(),
                    hlsConcurrency = options.hlsConcurrency.trim(),
                    hlsSegmentRetries = options.hlsSegmentRetries.trim()
                )
                scope.launch { sheetState.hide() }.invokeOnCompletion { onConfirm(updated) }
            }
            AdvancedOptionError.HLS_CONCURRENCY -> errorRes = R.string.advanced_hls_concurrency_invalid
            AdvancedOptionError.HLS_RETRIES -> errorRes = R.string.advanced_hls_retries_invalid
        }
    }

    ModalBottomSheet(
        onDismissRequest = {
            focusManager.clearFocus()
            keyboard?.hide()
            onDismiss()
        },
        sheetState = sheetState,
        containerColor = colorScheme.surfaceContainerLow,
        shape = SheetShape,
        dragHandle = null,
        contentWindowInsets = { WindowInsets(0) }
    ) {
        SheetPanel(topGap = sheetTopGap) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .weight(1f)
                    .imePadding()
                    .onFocusChanged { hasInputFocus = it.hasFocus }
                    .pointerInput(Unit) {
                        detectTapGestures(onTap = {
                            if (currentHasFocus.value) {
                                focusManager.clearFocus()
                                keyboard?.hide()
                            } else {
                                dismissAnimated()
                            }
                        })
                    }
            ) {
                SettingsSheetHeader(
                    title = stringResource(R.string.advanced_options_title),
                    onBack = dismissAnimated
                )
                Text(
                    stringResource(R.string.advanced_options_desc),
                    style = MaterialTheme.typography.bodySmall,
                    color = colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(start = 20.dp, end = 20.dp, bottom = 8.dp)
                )
                Column(
                    modifier = Modifier
                        .weight(1f)
                        .fillMaxWidth()
                        .verticalScroll(rememberScrollState())
                        .padding(horizontal = 20.dp)
                ) {
                    errorRes?.let { res ->
                        Text(
                            stringResource(res),
                            style = MaterialTheme.typography.bodySmall,
                            color = colorScheme.error,
                            modifier = Modifier.padding(bottom = 8.dp)
                        )
                    }

                    if (showHttpOptions) {
                        AdvSectionTitle(stringResource(R.string.advanced_section_headers))
                        AdvTextField(
                            value = options.userAgent,
                            onValueChange = { options = options.copy(userAgent = it) },
                            label = stringResource(R.string.advanced_user_agent),
                            placeholder = stringResource(R.string.advanced_user_agent_hint)
                        )
                        AdvTextField(
                            value = options.referer,
                            onValueChange = { options = options.copy(referer = it) },
                            label = stringResource(R.string.advanced_referer),
                            placeholder = stringResource(R.string.advanced_referer_hint)
                        )
                        AdvTextField(
                            value = options.cookie,
                            onValueChange = { options = options.copy(cookie = it) },
                            label = stringResource(R.string.advanced_cookie),
                            placeholder = stringResource(R.string.advanced_cookie_hint)
                        )
                        AdvTextField(
                            value = options.authorization,
                            onValueChange = { options = options.copy(authorization = it) },
                            label = stringResource(R.string.advanced_authorization),
                            placeholder = stringResource(R.string.advanced_authorization_hint)
                        )
                    }

                    if (showHttpOptions && showHlsOptions) {
                        AdvSectionTitle(stringResource(R.string.advanced_section_hls))
                        AdvChoiceField(
                            label = stringResource(R.string.advanced_hls_variant),
                            selected = options.hlsVariant,
                            choices = listOf(
                                "" to stringResource(R.string.advanced_hls_variant_highest),
                                "worst" to stringResource(R.string.advanced_hls_variant_lowest)
                            ),
                            onSelect = { options = options.copy(hlsVariant = it) }
                        )
                        AdvChoiceField(
                            label = stringResource(R.string.advanced_hls_write_mode),
                            selected = options.hlsWriteMode,
                            choices = listOf(
                                "" to stringResource(R.string.advanced_hls_write_unordered),
                                "ordered" to stringResource(R.string.advanced_hls_write_ordered)
                            ),
                            onSelect = { options = options.copy(hlsWriteMode = it) }
                        )
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            AdvTextField(
                                value = options.hlsConcurrency,
                                onValueChange = { text ->
                                    options = options.copy(hlsConcurrency = text.filter { it.isDigit() }.take(2))
                                    errorRes = null
                                },
                                label = stringResource(R.string.advanced_hls_concurrency),
                                placeholder = stringResource(R.string.advanced_hls_concurrency_hint),
                                keyboardType = KeyboardType.Number,
                                modifier = Modifier.weight(1f)
                            )
                            AdvTextField(
                                value = options.hlsSegmentRetries,
                                onValueChange = { text ->
                                    options = options.copy(hlsSegmentRetries = text.filter { it.isDigit() }.take(2))
                                    errorRes = null
                                },
                                label = stringResource(R.string.advanced_hls_retries),
                                placeholder = stringResource(R.string.advanced_hls_retries_hint),
                                keyboardType = KeyboardType.Number,
                                modifier = Modifier.weight(1f)
                            )
                        }
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(top = 2.dp, bottom = 4.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Column(Modifier.weight(1f)) {
                                Text(
                                    stringResource(R.string.advanced_hls_probe),
                                    style = MaterialTheme.typography.bodyMedium,
                                    fontWeight = FontWeight.Medium
                                )
                                Text(
                                    stringResource(R.string.advanced_hls_probe_desc),
                                    style = MaterialTheme.typography.bodySmall,
                                    color = colorScheme.onSurfaceVariant
                                )
                            }
                            Switch(
                                checked = options.hlsProbeSize,
                                onCheckedChange = { options = options.copy(hlsProbeSize = it) },
                                colors = lerxuSwitchColors()
                            )
                        }
                    }

                    if (showHttpOptions) {
                        AdvSectionTitle(stringResource(R.string.advanced_section_proxy))
                        AdvTextField(
                            value = options.allProxy,
                            onValueChange = {
                                options = options.copy(allProxy = it)
                                errorRes = null
                            },
                            label = stringResource(R.string.advanced_all_proxy),
                            placeholder = stringResource(R.string.advanced_all_proxy_hint)
                        )
                    }
                    Spacer(Modifier.height(8.dp))
                }
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(
                            start = 20.dp,
                            end = 20.dp,
                            top = 10.dp,
                            bottom = sheetBottomGap(12.dp)
                        ),
                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Button(
                        onClick = dismissAnimated,
                        modifier = Modifier
                            .weight(1f)
                            .height(46.dp),
                        shape = RoundedCornerShape(AppCorner),
                        colors = ButtonDefaults.buttonColors(
                            containerColor = colorScheme.surfaceContainerHighest,
                            contentColor = colorScheme.onSurface
                        ),
                        elevation = ButtonDefaults.buttonElevation(defaultElevation = 0.dp)
                    ) {
                        Text(stringResource(R.string.cancel), fontWeight = FontWeight.Medium)
                    }
                    Button(
                        onClick = submit,
                        modifier = Modifier
                            .weight(1f)
                            .height(46.dp),
                        shape = RoundedCornerShape(AppCorner),
                        colors = ButtonDefaults.buttonColors(
                            containerColor = colorScheme.primary,
                            contentColor = colorScheme.onPrimary
                        ),
                        elevation = ButtonDefaults.buttonElevation(defaultElevation = 0.dp)
                    ) {
                        Text(stringResource(R.string.confirm), fontWeight = FontWeight.SemiBold)
                    }
                }
            }
        }
    }
}

@Composable
private fun AdvSectionTitle(text: String) {
    Text(
        text = text,
        style = MaterialTheme.typography.labelLarge,
        fontWeight = FontWeight.SemiBold,
        color = MaterialTheme.colorScheme.primary,
        modifier = Modifier.padding(top = 8.dp, bottom = 6.dp)
    )
}

@Composable
private fun AdvTextField(
    value: String,
    onValueChange: (String) -> Unit,
    label: String,
    placeholder: String,
    modifier: Modifier = Modifier,
    keyboardType: KeyboardType = KeyboardType.Text
) {
    OutlinedTextField(
        value = value,
        onValueChange = onValueChange,
        label = { Text(label) },
        placeholder = { Text(placeholder) },
        singleLine = true,
        keyboardOptions = KeyboardOptions(keyboardType = keyboardType),
        modifier = modifier
            .fillMaxWidth()
            .padding(bottom = 6.dp)
    )
}

@Composable
private fun AdvChoiceField(
    label: String,
    selected: String,
    choices: List<Pair<String, String>>,
    onSelect: (String) -> Unit
) {
    val colorScheme = MaterialTheme.colorScheme
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(bottom = 8.dp)
    ) {
        Text(
            label,
            style = MaterialTheme.typography.labelMedium,
            color = colorScheme.onSurfaceVariant
        )
        Spacer(Modifier.height(5.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            choices.forEach { (value, text) ->
                val active = selected == value
                Surface(
                    shape = RoundedCornerShape(AppCorner),
                    color = if (active) colorScheme.primary else colorScheme.surfaceVariant,
                    modifier = Modifier.clickable { onSelect(value) }
                ) {
                    Text(
                        text = text,
                        style = MaterialTheme.typography.bodySmall,
                        color = if (active) colorScheme.onPrimary else colorScheme.onSurfaceVariant,
                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 7.dp)
                    )
                }
            }
        }
    }
}
