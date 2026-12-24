package com.lerxu.android.ui.screen

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.lerxu.android.R
import com.lerxu.android.model.FileCategories
import com.lerxu.android.model.FileCategoryRule
import com.lerxu.android.ui.LerxuIcons
import com.lerxu.android.ui.theme.AppCorner

/**
 * 自动分类规则编辑弹窗（对应桌面端「偏好设置 → 文件分类 → 编辑规则」）：
 * - 每条规则可改文件夹名与扩展名（逗号/空格分隔，自动去点转小写）
 * - 除兜底分类 `others` 外都可删除；可新增分类、一键恢复默认
 * - 保存后由父组件写入偏好并通过引擎 changeOptions 立即生效
 */
@Composable
fun FileCategoriesDialog(
    initial: List<FileCategoryRule>,
    onDismiss: () -> Unit,
    onConfirm: (List<FileCategoryRule>) -> Unit
) {
    val colorScheme = MaterialTheme.colorScheme
    var rules by remember { mutableStateOf(initial.map { it.copy(extensions = it.extensions.toList()) }) }
    var extensionsText by remember {
        mutableStateOf(initial.associate { it.key to FileCategories.extensionsText(it) })
    }
    var errorRes by remember { mutableStateOf<Int?>(null) }
    val newCategoryName = stringResource(R.string.file_categories_new_name)

    BottomConfirmDialog(
        title = stringResource(R.string.file_categories_rules),
        subtitle = stringResource(R.string.file_categories_dialog_desc),
        confirmLabel = stringResource(R.string.save),
        confirmContainerColor = colorScheme.primary,
        confirmContentColor = colorScheme.onPrimary,
        onConfirm = {
            val validated = validateRules(rules)
            if (validated != null) {
                errorRes = validated
            } else {
                errorRes = null
                onConfirm(
                    rules.map { rule ->
                        rule.copy(
                            name = rule.name.trim(),
                            extensions = FileCategories.normalizeExtensions(extensionsText[rule.key].orEmpty())
                        )
                    }
                )
            }
        },
        onDismiss = onDismiss,
        content = {
            Spacer(Modifier.height(8.dp))
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(max = 360.dp)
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
                rules.forEachIndexed { index, rule ->
                    key(rule.key) {
                        val isOthers = rule.key == FileCategories.OTHERS_KEY
                        Surface(
                            shape = RoundedCornerShape(AppCorner),
                            color = colorScheme.surfaceContainerHighest,
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(bottom = 8.dp)
                        ) {
                            Column(Modifier.padding(start = 10.dp, end = 4.dp, top = 8.dp, bottom = 10.dp)) {
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    OutlinedTextField(
                                        value = rule.name,
                                        onValueChange = { text ->
                                            rules = rules.toMutableList().also {
                                                it[index] = it[index].copy(name = text)
                                            }
                                            errorRes = null
                                        },
                                        label = { Text(stringResource(R.string.file_categories_folder_name)) },
                                        singleLine = true,
                                        modifier = Modifier.weight(1f)
                                    )
                                    IconButton(
                                        onClick = {
                                            if (!isOthers) {
                                                rules = rules.filterNot { it.key == rule.key }
                                                extensionsText = extensionsText - rule.key
                                                errorRes = null
                                            }
                                        },
                                        enabled = !isOthers,
                                        modifier = Modifier.size(40.dp)
                                    ) {
                                        Icon(
                                            LerxuIcons.Delete,
                                            contentDescription = stringResource(R.string.delete),
                                            modifier = Modifier.size(18.dp),
                                            tint = if (isOthers) colorScheme.onSurfaceVariant.copy(alpha = 0.35f)
                                            else colorScheme.onSurfaceVariant
                                        )
                                    }
                                }
                                Spacer(Modifier.height(6.dp))
                                OutlinedTextField(
                                    value = extensionsText[rule.key].orEmpty(),
                                    onValueChange = { text ->
                                        extensionsText = extensionsText + (rule.key to text)
                                        errorRes = null
                                    },
                                    label = {
                                        Text(
                                            stringResource(
                                                if (isOthers) R.string.file_categories_other_locked
                                                else R.string.file_categories_extensions
                                            )
                                        )
                                    },
                                    placeholder = {
                                        if (!isOthers) Text(stringResource(R.string.file_categories_extensions_hint))
                                    },
                                    enabled = !isOthers,
                                    singleLine = true,
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .padding(end = 6.dp)
                                )
                            }
                        }
                    }
                }
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    TextButton(onClick = {
                        val used = rules.map { it.key }.toMutableSet()
                        var newKey = "custom_${System.currentTimeMillis()}"
                        var suffix = 1
                        while (!used.add(newKey)) {
                            newKey = "custom_${System.currentTimeMillis()}_${suffix++}"
                        }
                        rules = rules + FileCategoryRule(newKey, newCategoryName, emptyList())
                        extensionsText = extensionsText + (newKey to "")
                        errorRes = null
                    }) {
                        Icon(
                            LerxuIcons.Add,
                            contentDescription = null,
                            modifier = Modifier.size(16.dp)
                        )
                        Spacer(Modifier.size(4.dp))
                        Text(stringResource(R.string.file_categories_add))
                    }
                    TextButton(onClick = {
                        val restored = FileCategories.defaultsCopy()
                        rules = restored
                        extensionsText = restored.associate { it.key to FileCategories.extensionsText(it) }
                        errorRes = null
                    }) {
                        Text(stringResource(R.string.file_categories_reset))
                    }
                }
            }
        }
    )
}

private fun validateRules(rules: List<FileCategoryRule>): Int? {
    if (rules.isEmpty()) return R.string.file_categories_name_required
    val names = mutableSetOf<String>()
    for (rule in rules) {
        val name = rule.name.trim()
        if (name.isEmpty()) return R.string.file_categories_name_required
        if (name == "." || name == ".." || name.contains('/') || name.contains('\\')) {
            return R.string.file_categories_name_invalid
        }
        if (!names.add(name.lowercase())) return R.string.file_categories_name_duplicate
    }
    return null
}
