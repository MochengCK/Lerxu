package com.lerxu.android.ui.screen

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.lerxu.android.R
import com.lerxu.android.model.AdvancedOptionError
import com.lerxu.android.model.TaskAdvancedOptions
import com.lerxu.android.ui.theme.AppCorner

/**
 * 新建任务「高级选项」二级弹窗：展示引擎 task.add 可接收的任务级高级选项。
 *
 * 只影响本次新建的任务，留空表示跟随引擎全局设置：
 * - 请求头（User-Agent / Referer / Cookie / Authorization）—— 仅 HTTP(S) 任务有意义
 * - HLS（清晰度 / 落盘方式 / 分片并发 / 分片重试 / 分片探测）—— 仅输入含 HLS 清单时出现
 * - 代理（all-proxy）
 * - 单任务限速（max-download-limit / max-upload-limit）
 */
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

    BottomConfirmDialog(
        title = stringResource(R.string.advanced_options_title),
        subtitle = stringResource(R.string.advanced_options_desc),
        confirmLabel = stringResource(R.string.confirm),
        confirmContainerColor = colorScheme.primary,
        confirmContentColor = colorScheme.onPrimary,
        onConfirm = {
            when (options.validate()) {
                null -> {
                    errorRes = null
                    onConfirm(
                        options.copy(
                            userAgent = options.userAgent.trim(),
                            referer = options.referer.trim(),
                            cookie = options.cookie.trim(),
                            authorization = options.authorization.trim(),
                            allProxy = options.allProxy.trim(),
                            hlsConcurrency = options.hlsConcurrency.trim(),
                            hlsSegmentRetries = options.hlsSegmentRetries.trim(),
                            maxDownloadLimit = options.maxDownloadLimit.trim(),
                            maxUploadLimit = options.maxUploadLimit.trim()
                        )
                    )
                }
                AdvancedOptionError.HLS_CONCURRENCY -> errorRes = R.string.advanced_hls_concurrency_invalid
                AdvancedOptionError.HLS_RETRIES -> errorRes = R.string.advanced_hls_retries_invalid
                AdvancedOptionError.RATE_LIMIT -> errorRes = R.string.advanced_rate_limit_invalid
            }
        },
        onDismiss = onDismiss,
        content = {
            Spacer(Modifier.height(8.dp))
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(max = 340.dp)
                    .verticalScroll(rememberScrollState())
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

                AdvSectionTitle(stringResource(R.string.advanced_section_limits))
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    AdvTextField(
                        value = options.maxDownloadLimit,
                        onValueChange = {
                            options = options.copy(maxDownloadLimit = it)
                            errorRes = null
                        },
                        label = stringResource(R.string.speed_limit_download),
                        placeholder = stringResource(R.string.speed_limit_unlimited),
                        modifier = Modifier.weight(1f)
                    )
                    AdvTextField(
                        value = options.maxUploadLimit,
                        onValueChange = {
                            options = options.copy(maxUploadLimit = it)
                            errorRes = null
                        },
                        label = stringResource(R.string.speed_limit_upload),
                        placeholder = stringResource(R.string.speed_limit_unlimited),
                        modifier = Modifier.weight(1f)
                    )
                }
                Text(
                    stringResource(R.string.speed_limit_hint),
                    style = MaterialTheme.typography.bodySmall,
                    color = colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(top = 4.dp, bottom = 4.dp)
                )
            }
        }
    )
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
