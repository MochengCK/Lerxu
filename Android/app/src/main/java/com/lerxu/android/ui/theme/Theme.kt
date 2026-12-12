package com.lerxu.android.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

// ─── 颜色方案 ───
//
// 取值与桌面端**同一套 token**（桌面单一来源：src/renderer/components/Theme/Tokens.scss
// 的 :root / .theme-dark）。桌面 token 名写在每个槽位后面，改桌面配色时照着同步即可。
// 转换规则：桌面里以 rgba 表达的分层（primary-light、border-light 等）在 Compose 里
// 换算成「该色叠加在对应底色上」的等效实色。

/**
 * 两套主题的**面板底色**（`surface`，即弹窗 / 卡片所在的那一层）。
 *
 * 设置里的「主题」色块直接显示这一档颜色（用户："那个颜色应该代表的是该主题下的实际颜色"）
 * —— 色块就长在设置弹窗里，跟旁边的面板是同一个面，取 `surface` 才和眼睛看到的一致；
 * 取更深的页面底（`background`）会比弹窗暗一档，读成"色块和界面对不上"。
 * 所以这里作为唯一来源，[LightColorScheme] / [DarkColorScheme] 的 surface 引用它。
 */
val LightThemeSurface = Color(0xFFFFFFFF)
val DarkThemeSurface = Color(0xFF262A31)

private val LightColorScheme = lightColorScheme(
    // 品牌色 = --lc-color-primary
    primary = Color(0xFF1A7FE0),
    onPrimary = Color(0xFFFFFFFF),
    // --lc-color-primary-lighter = rgba(26,127,224,0.1) 叠在白底上的等效色
    primaryContainer = Color(0xFFE8F2FC),
    onPrimaryContainer = Color(0xFF14406E),
    // 桌面没有 secondary 语义，取文字层级色（--lc-text-regular）
    secondary = Color(0xFF3D4D5C),
    onSecondary = Color(0xFFFFFFFF),
    secondaryContainer = Color(0xFFEEF2F7),
    onSecondaryContainer = Color(0xFF2C3E50),
    // 功能色 = --lc-color-success
    tertiary = Color(0xFF67C23A),
    onTertiary = Color(0xFFFFFFFF),
    tertiaryContainer = Color(0xFFEDF8E6),
    onTertiaryContainer = Color(0xFF2F5A18),
    // 层级：页面底 = --lc-bg-main，卡片/面板 = --lc-bg-panel（纯白），与桌面同关系
    background = Color(0xFFF0F4F8),
    onBackground = Color(0xFF2C3E50),
    surface = LightThemeSurface,
    onSurface = Color(0xFF2C3E50),
    // --lc-bg-subnav-three-column
    surfaceVariant = Color(0xFFE3EAF2),
    onSurfaceVariant = Color(0xFF5A6C7D),
    surfaceContainerLowest = Color(0xFFFFFFFF),
    surfaceContainerLow = Color(0xFFFFFFFF),
    // --lc-bg-dialog-footer
    surfaceContainer = Color(0xFFF7F9FC),
    // --lc-preference-card
    surfaceContainerHigh = Color(0xFFF2F5F9),
    // --lc-preference-inset
    surfaceContainerHighest = Color(0xFFE8EEF5),
    error = Color(0xFFF56C6C),
    onError = Color(0xFFFFFFFF),
    errorContainer = Color(0xFFFDECEA),
    onErrorContainer = Color(0xFF8C1D18),
    // --lc-border-base / --lc-border-light
    outline = Color(0xFFD3DDE6),
    outlineVariant = Color(0xFFE2E8F0)
)

private val DarkColorScheme = darkColorScheme(
    // 品牌色 = .theme-dark 的 --lc-color-primary
    primary = Color(0xFF4A9EFF),
    onPrimary = Color(0xFFFFFFFF),
    // --lc-color-primary-light = rgba(74,158,255,0.12) 叠在面板底上的等效色
    primaryContainer = Color(0xFF2A3849),
    onPrimaryContainer = Color(0xFFD6E8FF),
    secondary = Color(0xFFC4CAD3),
    onSecondary = Color(0xFF1E2228),
    secondaryContainer = Color(0xFF363B44),
    onSecondaryContainer = Color(0xFFDFE3E8),
    // 功能色在暗色下与桌面一致（不另做一套）
    tertiary = Color(0xFF67C23A),
    onTertiary = Color(0xFF14290A),
    tertiaryContainer = Color(0xFF304233),
    onTertiaryContainer = Color(0xFFD7F0C9),
    // 层级：--lc-bg-main / --lc-bg-panel / --lc-bg-dropdown / --lc-bg-button
    background = Color(0xFF1E2228),
    onBackground = Color(0xFFDFE3E8),
    surface = DarkThemeSurface,
    onSurface = Color(0xFFDFE3E8),
    // --lc-bg-input
    surfaceVariant = Color(0xFF2A2E35),
    onSurfaceVariant = Color(0xFF8B95A3),
    surfaceContainerLowest = Color(0xFF1E2228),
    surfaceContainerLow = Color(0xFF262A31),
    // --lc-bg-dropdown
    surfaceContainer = Color(0xFF2E333B),
    // --lc-bg-button / --lc-bg-hover
    surfaceContainerHigh = Color(0xFF363B44),
    // --lc-border-base（标签/输入等最深一档）
    surfaceContainerHighest = Color(0xFF3D424D),
    error = Color(0xFFF56C6C),
    onError = Color(0xFF2E0F0F),
    errorContainer = Color(0xFF4B363C),
    onErrorContainer = Color(0xFFFFD9D6),
    // --lc-border-base / --lc-border-light（rgba(255,255,255,0.06) 的等效实色）
    outline = Color(0xFF3D424D),
    outlineVariant = Color(0xFF33363D)
)

// ─── 额外语义色（Material 槽位装不下的桌面 token） ───
//
// 分片网格与追踪器状态点用的是桌面 --lc-graphic-atom-* 与功能色，
// Material3 的槽位里没有对应位置，用 CompositionLocal 按主题注入——
// 在这些组件里写死颜色会导致深色模式与桌面不同步。

data class LerxuExtraColors(
    /** --lc-graphic-atom-4：已完成分片 */
    val pieceDone: Color,
    /** --lc-graphic-atom-0：未下载分片（比面板更深一档，呈凹陷感） */
    val pieceEmpty: Color,
    /** --lc-graphic-atom-5：未选择（不参与下载）的分片 */
    val pieceUnwanted: Color,
    /** --lc-color-success / -warning / -danger（暗色下取值同桌面，不另做一套） */
    val success: Color,
    val warning: Color,
    val danger: Color,
    /**
     * **应用内所有横杠**的统一色（2026-12-03 深夜：用户"统一应用内所有横杠的颜色"）。
     *
     * 名字还叫 dialogDivider（历史原因），但它的职责已经是全应用的分隔线口径：
     * 弹窗里选项之间的线、任务列表条目之间的线、任务卡"大小 ｜ 百分比"之间那道
     * 竖杠、浏览器坞顶边的发丝线……**全部用它**，不再各写各的 `outlineVariant`。
     *
     * 为什么不能用 Material 的 `outlineVariant`：
     *  - 深色下它是 0xFF33363D，比面板底色（surfaceContainerHigh 0xFF363B44）还深，
     *    划出来是一条"看不见的线"（用户点名过两次）；
     *  - 浅色下它是 0xFFE2E8F0，压在白卡片上几乎就是一片白（用户："不够明显"）。
     * 所以两边都按"底色上再叠一档"另取实色。
     *
     * **2026-12-04 01:17 回撤一档**（用户："横杠有点太明显了，减少一点可见度"）：
     * 上一版为了"更明显"一步跨到了 slate-300（#CBD5E1）/ 面板 +18% 白（#565C66），
     * 实际看下来整屏都是线，读成表格了。所以两边各往底色退半步 —— 不是退回
     * `outlineVariant`（那两档已经被否证两轮），而是取"能被看见"和"不抢内容"的中点：
     *  - 浅色 0xFFD6DEE8：#CBD5E1 与 #E2E8F0 的中点，白卡上仍有一道淡线；
     *  - 深色 0xFF51565F：#4C515A（面板 +12% 白）与 #565C66（+18%）的中点。
     *
     * **2026-12-04 03:03 再退一档**（用户："我发现那个分隔横杆的可见度还是太高了"）：
     * 上一档的中点仍然偏"能数出来"——列表扫一眼，先看到的是线不是字。这次直接退到
     * 贴着 `outlineVariant` 的那一侧，但**没有**真的用它（深色下它比面板还深，
     * 那条线会彻底消失）：
     *  - 浅色 0xFFE0E6EF：白卡上只剩一道淡淡的痕，1dp 的粗细保证它还"在"；
     *  - 深色 0xFF4A4F58：面板 +9% 白，只在近处看得出，远看是一块整面。
     */
    val dialogDivider: Color
)

private val LightExtraColors = LerxuExtraColors(
    pieceDone = Color(0xFF39D353),
    pieceEmpty = Color(0xFFEBEDF0),
    pieceUnwanted = Color(0xFFB9C4D2),
    success = Color(0xFF67C23A),
    warning = Color(0xFFE6A23C),
    danger = Color(0xFFF56C6C),
    // 浅色：再退一档（用户 03:03："可见度还是太高了"）。#D6DEE8 → #E0E6EF：
    // 压在白卡上只剩一道淡痕，但仍比 outlineVariant 的 #E2E8F0 实一点。
    dialogDivider = Color(0xFFE0E6EF)
)

private val DarkExtraColors = LerxuExtraColors(
    pieceDone = Color(0xFF39D353),
    pieceEmpty = Color(0xFF161B22),
    pieceUnwanted = Color(0xFF4A5766),
    success = Color(0xFF67C23A),
    warning = Color(0xFFE6A23C),
    danger = Color(0xFFF56C6C),
    // 面板色 0xFF363B44 上叠约 9% 白：远看是一块整面，只在近处看得出有一道线
    dialogDivider = Color(0xFF4A4F58)
)

val LocalLerxuExtraColors = staticCompositionLocalOf { LightExtraColors }

/** 当前主题的额外语义色（分片网格 / 追踪器状态点用）。 */
val lerxuExtraColors: LerxuExtraColors
    @Composable get() = LocalLerxuExtraColors.current

// ─── 字体 ───

val LerxuTypography = Typography(
    headlineSmall = TextStyle(fontSize = 26.sp, fontWeight = FontWeight.Bold, lineHeight = 34.sp),
    titleLarge = TextStyle(fontSize = 20.sp, fontWeight = FontWeight.SemiBold, lineHeight = 28.sp),
    titleMedium = TextStyle(fontSize = 16.sp, fontWeight = FontWeight.SemiBold, lineHeight = 22.sp),
    titleSmall = TextStyle(fontSize = 14.sp, fontWeight = FontWeight.Medium, lineHeight = 20.sp),
    bodyLarge = TextStyle(fontSize = 16.sp, lineHeight = 24.sp),
    bodyMedium = TextStyle(fontSize = 14.sp, lineHeight = 20.sp),
    bodySmall = TextStyle(fontSize = 12.sp, lineHeight = 16.sp),
    labelLarge = TextStyle(fontSize = 13.sp, fontWeight = FontWeight.Medium, lineHeight = 18.sp),
    labelMedium = TextStyle(fontSize = 12.sp, fontWeight = FontWeight.Medium, lineHeight = 16.sp),
    labelSmall = TextStyle(fontSize = 11.sp, lineHeight = 14.sp)
)

// ─── 形状 ───

/**
 * 全应用统一的容器圆角（用户 2026-11-29 点名"统一一下整个应用的圆角，
 * 统一跟任务详情里的圆角一致"，随后又点名"圆角增加一点"）。
 *
 * 第一版收敛到任务详情原来那档 7dp，实际看下来偏锐（尤其搜索框与底部控制栏），
 * 于是整体提到 10dp，再提到 12dp —— **仍然是同一个常量**，所有卡片 / 弹窗 / 输入框 /
 * 控制栏 / 面板 / 缩略图跟着一起变，别再各自写 16 / 18 / 20 / 24 —— 新代码一律引用本常量。
 *
 * 2026-12-02 深夜（用户："**全局圆角增加**"）：12 → 16。一档跳 4dp 是因为 1dp 的差别在
 * 2.75x 屏上读不出来（此前 10 → 12 就被说"没变化"）；16dp 正好是 Material 3 "大容器"
 * 那一档，卡片 / 弹窗 / 输入框一起变圆，不会出现某一类还停在旧档的断层。
 * 例外只有语义上必须是圆的：圆形图标按钮（`CircleShape`）、
 * 高度一半的胶囊（如"新建标签"格子 `TAB_NEW_TAB_HEIGHT / 2`）、2~3dp 的细装饰条。
 */
val AppCorner = 16.dp

val LerxuShapes = Shapes(
    extraSmall = RoundedCornerShape(AppCorner),
    small = RoundedCornerShape(AppCorner),
    medium = RoundedCornerShape(AppCorner),
    large = RoundedCornerShape(AppCorner),
    extraLarge = RoundedCornerShape(AppCorner)
)

/**
 * 底部弹窗（`ModalBottomSheet`）的圆角：**只圆上面两枚，28dp**。所有弹窗必须显式传它。
 *
 * 2026-12-04 01:17 用户："为什么更多功能弹窗在浅色模式下会有直角"。根子不在那个弹窗，
 * 在**整包的形状覆盖**：
 *
 *  - M3 1.5（本项目锁的 compose-bom 提供的就是它）把
 *    `BottomSheetDefaults.ExpandedShape` 从"写死 28dp"改成了
 *    `SheetBottomTokens.Shape = ShapeKeyTokens.CornerExtraLargeTop`，而这一档在运行时是
 *    `ShapesKt.getValue(...)` → `MaterialTheme.shapes` →`fromToken(...)` 取出来的
 *    （已反编译 material3-android-1.5.0 的 `BottomSheetDefaults` / `ShapesKt` 确认）；
 *  - 本项目为了让卡片 / 弹窗 / 输入框统一，把 [LerxuShapes] 的**五个槽位全指到了
 *    [AppCorner]（16dp）**，于是所有没显式传 `shape` 的底部弹窗顶部悄悄变成了 16dp ——
 *    浅色下白卡压在暗遮罩上，16dp 的弧几乎读成直角（深色下同理，只是没那么扎眼）。
 *
 * 所以给弹窗单开一档：顶部 28dp（M3 "大容器"那一档），底部不圆（弹窗本来就贴屏幕底）。
 * **别把它并进 [AppCorner]**：16dp 对一张整宽的弹窗来说不够，28dp 对卡片又太圆。
 */
val SheetShape = RoundedCornerShape(topStart = 28.dp, topEnd = 28.dp)

@Composable
fun LerxuTheme(
    darkTheme: Boolean = isSystemInDarkTheme(),
    content: @Composable () -> Unit
) {
    val colorScheme = if (darkTheme) DarkColorScheme else LightColorScheme
    CompositionLocalProvider(
        LocalLerxuExtraColors provides if (darkTheme) DarkExtraColors else LightExtraColors
    ) {
        MaterialTheme(
            colorScheme = colorScheme,
            typography = LerxuTypography,
            shapes = LerxuShapes,
            content = content
        )
    }
}
