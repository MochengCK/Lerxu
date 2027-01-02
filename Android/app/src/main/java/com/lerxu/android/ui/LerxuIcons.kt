package com.lerxu.android.ui

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.addPathNodes
import androidx.compose.ui.graphics.vector.group
import androidx.compose.ui.unit.dp
import kotlin.math.roundToInt

/**
 * 全应用唯一的一套图标：从零画起，全部走同一支笔。
 *
 * 规范：
 *  - 24×24 视口、**1.8 描边**、圆头（Round）+ 圆角（Round）—— 任何尺寸下都是同一支笔画；
 *  - 呼吸位：主体落在 2.6 ~ 21.4 之间，圆形族统一 r = 8.8；
 *  - 外轮廓圆角 2.6 ~ 2.8，细节圆角 1.2 ~ 1.6；
 *  - 箭头两翼 45°、尖角（chevron）两臂 42°；点状元素统一实心圆 r = 1.15；
 *  - 颜色一律不写死（`SolidColor(White)`），由 `Icon(tint = …)` 统一着色。
 *
 * 以前这里是 Material Outlined / Rounded 混排 + 几处自绘，笔法不统一；
 * 现在整套只有这一支笔，混排看不出接缝。
 */
object LerxuIcons {

    /** 统一描边宽度。 */
    private const val STROKE = 1.8f

    private fun icon(name: String, block: ImageVector.Builder.() -> Unit): ImageVector =
        ImageVector.Builder(
            name = name,
            defaultWidth = 24.dp,
            defaultHeight = 24.dp,
            viewportWidth = 24f,
            viewportHeight = 24f
        ).apply(block).build()

    /** 描边层：统一 1.8、圆头圆角（个别图标里的次级笔画可以传自己的粗细）。 */
    private fun ImageVector.Builder.stroke(d: String, width: Float = STROKE) = addPath(
        pathData = addPathNodes(d),
        stroke = SolidColor(Color.White),
        strokeLineWidth = width,
        strokeLineCap = StrokeCap.Round,
        strokeLineJoin = StrokeJoin.Round
    )

    /** 实心层：点、实心块。 */
    private fun ImageVector.Builder.fill(d: String) = addPath(
        pathData = addPathNodes(d),
        fill = SolidColor(Color.White)
    )

    val ArrowBack: ImageVector by lazy {
        icon("ArrowBack") { stroke("M19.6 12H4.4M10.6 5.8L4.4 12L10.6 18.2") }
    }

    val ArrowForward: ImageVector by lazy {
        icon("ArrowForward") { stroke("M4.4 12H19.6M13.4 5.8L19.6 12L13.4 18.2") }
    }

    val ArrowUp: ImageVector by lazy {
        icon("ArrowUp") { stroke("M12 19.6V4.4M5.8 10.6L12 4.4L18.2 10.6") }
    }

    val ArrowDown: ImageVector by lazy {
        icon("ArrowDown") { stroke("M12 4.4V19.6M5.8 13.4L12 19.6L18.2 13.4") }
    }

    val ChevronRight: ImageVector by lazy {
        icon("ChevronRight") { stroke("M9.4 5.4L16.6 12L9.4 18.6") }
    }

    val ChevronLeft: ImageVector by lazy {
        icon("ChevronLeft") { stroke("M14.6 5.4L7.4 12L14.6 18.6") }
    }

    /** 与 [ChevronLeft] 同形。 */
    val ExitFullscreen: ImageVector get() = ChevronLeft

    val Close: ImageVector by lazy {
        icon("Close") { stroke("M6.6 6.6L17.4 17.4M17.4 6.6L6.6 17.4") }
    }

    val Add: ImageVector by lazy {
        icon("Add") { stroke("M12 4.6V19.4M4.6 12H19.4") }
    }

    val Remove: ImageVector by lazy {
        icon("Remove") { stroke("M4.6 12H19.4") }
    }

    val Check: ImageVector by lazy {
        icon("Check") { stroke("M4.8 12.4L9.8 17.4L19.2 6.6") }
    }

    val MoreHoriz: ImageVector by lazy {
        icon("MoreHoriz") { fill("M3.9 12A1.5 1.5 0 1 0 6.9 12A1.5 1.5 0 1 0 3.9 12ZM10.5 12A1.5 1.5 0 1 0 13.5 12A1.5 1.5 0 1 0 10.5 12ZM17.1 12A1.5 1.5 0 1 0 20.1 12A1.5 1.5 0 1 0 17.1 12Z") }
    }

    val MoreVert: ImageVector by lazy {
        icon("MoreVert") { fill("M10.5 5.4A1.5 1.5 0 1 0 13.5 5.4A1.5 1.5 0 1 0 10.5 5.4ZM10.5 12A1.5 1.5 0 1 0 13.5 12A1.5 1.5 0 1 0 10.5 12ZM10.5 18.6A1.5 1.5 0 1 0 13.5 18.6A1.5 1.5 0 1 0 10.5 18.6Z") }
    }

    val Circle: ImageVector by lazy {
        icon("Circle") { stroke("M3.2 12A8.8 8.8 0 1 0 20.8 12A8.8 8.8 0 1 0 3.2 12Z") }
    }

    val CheckCircle: ImageVector by lazy {
        icon("CheckCircle") { stroke("M3.2 12A8.8 8.8 0 1 0 20.8 12A8.8 8.8 0 1 0 3.2 12Z"); stroke("M8.4 12.2L11.2 15L15.8 9.4") }
    }

    val ErrorOutline: ImageVector by lazy {
        icon("ErrorOutline") { stroke("M3.2 12A8.8 8.8 0 1 0 20.8 12A8.8 8.8 0 1 0 3.2 12Z"); stroke("M12 7.4V12.6"); fill("M10.85 16.3A1.15 1.15 0 1 0 13.15 16.3A1.15 1.15 0 1 0 10.85 16.3Z") }
    }

    val PauseCircle: ImageVector by lazy {
        icon("PauseCircle") { stroke("M3.2 12A8.8 8.8 0 1 0 20.8 12A8.8 8.8 0 1 0 3.2 12Z"); stroke("M10.1 8.8V15.2M13.9 8.8V15.2") }
    }

    val RemoveCircle: ImageVector by lazy {
        icon("RemoveCircle") { stroke("M3.2 12A8.8 8.8 0 1 0 20.8 12A8.8 8.8 0 1 0 3.2 12Z"); stroke("M8.2 12H15.8") }
    }

    val PlayCircle: ImageVector by lazy {
        icon("PlayCircle") { stroke("M3.2 12A8.8 8.8 0 1 0 20.8 12A8.8 8.8 0 1 0 3.2 12Z"); stroke("M10.4 8.6L15.8 12L10.4 15.4Z") }
    }

    val Info: ImageVector by lazy {
        icon("Info") { stroke("M3.2 12A8.8 8.8 0 1 0 20.8 12A8.8 8.8 0 1 0 3.2 12Z"); stroke("M12 11.2V16.2"); fill("M10.85 8.1A1.15 1.15 0 1 0 13.15 8.1A1.15 1.15 0 1 0 10.85 8.1Z") }
    }

    val Block: ImageVector by lazy {
        icon("Block") { stroke("M3.2 12A8.8 8.8 0 1 0 20.8 12A8.8 8.8 0 1 0 3.2 12Z"); stroke("M5.9 5.9L18.1 18.1") }
    }

    val Schedule: ImageVector by lazy {
        icon("Schedule") { stroke("M3.2 12A8.8 8.8 0 1 0 20.8 12A8.8 8.8 0 1 0 3.2 12Z"); stroke("M12 7.2V12L15.2 14.4") }
    }

    val Download: ImageVector by lazy {
        icon("Download") { stroke("M12 3.6V13.6M7.8 9.4L12 13.6L16.2 9.4"); stroke("M4.6 15.4V17.6A2.6 2.6 0 0 0 7.2 20.2H16.8A2.6 2.6 0 0 0 19.4 17.6V15.4") }
    }

    val Upload: ImageVector by lazy {
        icon("Upload") { stroke("M12 13.6V3.6M7.8 7.8L12 3.6L16.2 7.8"); stroke("M4.6 15.4V17.6A2.6 2.6 0 0 0 7.2 20.2H16.8A2.6 2.6 0 0 0 19.4 17.6V15.4") }
    }

    val Send: ImageVector by lazy {
        icon("Send") { stroke("M20.4 3.6L10.6 13.4M20.4 3.6L13.6 20.4L10.6 13.4L3.6 10.4Z") }
    }

    val Folder: ImageVector by lazy {
        icon("Folder") { stroke("M3.4 7.4A2.4 2.4 0 0 1 5.8 5H9.2L11 7.2H18.2A2.4 2.4 0 0 1 20.6 9.6V16.8A2.4 2.4 0 0 1 18.2 19.2H5.8A2.4 2.4 0 0 1 3.4 16.8Z") }
    }

    val File: ImageVector by lazy {
        icon("File") { stroke("M13.6 3.2H7.6A2.4 2.4 0 0 0 5.2 5.6V18.4A2.4 2.4 0 0 0 7.6 20.8H16.4A2.4 2.4 0 0 0 18.8 18.4V8.4Z"); stroke("M13.6 3.2V8.4H18.8"); fill("M10.4 11.4L15.2 14L10.4 16.6Z") }
    }

    val TorrentFile: ImageVector by lazy {
        icon("TorrentFile") {
            stroke("M13.6 3.2H7.6A2.4 2.4 0 0 0 5.2 5.6V18.4A2.4 2.4 0 0 0 7.6 20.8H16.4A2.4 2.4 0 0 0 18.8 18.4V8.4Z")
            stroke("M13.6 3.2V8.4H18.8")
            stroke("M8.5 11.4V16.6M8.5 11.4H10.1A1.3 1.3 0 0 1 10.1 14H8.5M8.5 14H10.4A1.3 1.3 0 0 1 10.4 16.6H8.5", width = 1.5f)
            stroke("M12.7 11.4H15.9M14.3 11.4V16.6", width = 1.5f)
        }
    }

    val FileDownload: ImageVector by lazy {
        icon("FileDownload") { stroke("M13.6 3.2H7.6A2.4 2.4 0 0 0 5.2 5.6V18.4A2.4 2.4 0 0 0 7.6 20.8H16.4A2.4 2.4 0 0 0 18.8 18.4V8.4Z"); stroke("M13.6 3.2V8.4H18.8"); stroke("M12 10.4V15.6M9.6 13.2L12 15.6L14.4 13.2") }
    }

    // ─── 文件格式图标族 ───
    // 统一沿用「折角文档」轮廓，在文档内换不同的图形符号区分格式类型，
    // 这样列表里一眼能区分视频 / 音频 / 图片 / 文档 / 压缩包等文件。

    private const val FILE_OUTLINE_D =
        "M13.6 3.2H7.6A2.4 2.4 0 0 0 5.2 5.6V18.4A2.4 2.4 0 0 0 7.6 20.8H16.4A2.4 2.4 0 0 0 18.8 18.4V8.4Z"
    private const val FILE_FOLD_D = "M13.6 3.2V8.4H18.8"

    /** 未知格式文件的兜底图标：空白折角文档。 */
    val FileGeneric: ImageVector by lazy {
        icon("FileGeneric") {
            stroke(FILE_OUTLINE_D)
            stroke(FILE_FOLD_D)
        }
    }

    /** 视频文件（播放三角）。 */
    val FileVideo: ImageVector get() = File

    /** 音频文件（双八分音符）。 */
    val FileAudio: ImageVector by lazy {
        icon("FileAudio") {
            stroke(FILE_OUTLINE_D)
            stroke(FILE_FOLD_D)
            stroke("M10.4 16.6V11.4L15.4 10.2V15.4", width = 1.5f)
            fill("M9.2 16.6A1.2 1.2 0 1 0 11.6 16.6A1.2 1.2 0 1 0 9.2 16.6Z")
            fill("M14.2 15.4A1.2 1.2 0 1 0 16.6 15.4A1.2 1.2 0 1 0 14.2 15.4Z")
        }
    }

    /** 图片文件（相框 + 太阳 + 山峰）。 */
    val FileImage: ImageVector by lazy {
        icon("FileImage") {
            stroke(FILE_OUTLINE_D)
            stroke(FILE_FOLD_D)
            stroke("M8.2 11.2H15.8V17H8.2Z", width = 1.5f)
            fill("M9.7 12.9A0.85 0.85 0 1 0 11.4 12.9A0.85 0.85 0 1 0 9.7 12.9Z")
            stroke("M8.8 16.4L11.1 14.1L12.7 15.7L13.9 14.5L15.2 15.8", width = 1.3f)
        }
    }

    /** PDF 文档（字母 P）。 */
    val FilePdf: ImageVector by lazy {
        icon("FilePdf") {
            stroke(FILE_OUTLINE_D)
            stroke(FILE_FOLD_D)
            stroke("M9.6 16.8V11.2H11.4A1.7 1.7 0 0 1 11.4 14.6H9.6", width = 1.5f)
        }
    }

    /** 普通文档（文字横线）。 */
    val FileDocument: ImageVector by lazy {
        icon("FileDocument") {
            stroke(FILE_OUTLINE_D)
            stroke(FILE_FOLD_D)
            stroke("M8.8 11.4H15.2M8.8 14H15.2M8.8 16.6H12.8", width = 1.5f)
        }
    }

    /** 表格文件（网格）。 */
    val FileSpreadsheet: ImageVector by lazy {
        icon("FileSpreadsheet") {
            stroke(FILE_OUTLINE_D)
            stroke(FILE_FOLD_D)
            stroke("M8.2 11.2H15.8V17H8.2Z", width = 1.4f)
            stroke("M8.2 14.1H15.8M12 11.2V17", width = 1.3f)
        }
    }

    /** 演示文稿文件（柱状图）。 */
    val FilePresentation: ImageVector by lazy {
        icon("FilePresentation") {
            stroke(FILE_OUTLINE_D)
            stroke(FILE_FOLD_D)
            stroke("M8.8 16.8V14.4M12 16.8V11.2M15.2 16.8V13.2", width = 1.7f)
            stroke("M8.4 17.2H15.6", width = 1.4f)
        }
    }

    /** 压缩包（拉链）。 */
    val FileArchive: ImageVector by lazy {
        icon("FileArchive") {
            stroke(FILE_OUTLINE_D)
            stroke(FILE_FOLD_D)
            stroke("M12 9.6V16.8", width = 1.3f)
            stroke("M10.4 10.4H13.6M10.4 12.2H13.6M10.4 14H13.6M10.4 15.8H13.6", width = 1.2f)
        }
    }

    /** 可执行程序（终端窗口）。 */
    val FileProgram: ImageVector by lazy {
        icon("FileProgram") {
            stroke(FILE_OUTLINE_D)
            stroke(FILE_FOLD_D)
            stroke("M8.3 11.1H15.7V17H8.3Z", width = 1.4f)
            stroke("M9.9 12.6L11.5 13.9L9.9 15.2", width = 1.3f)
            stroke("M12.4 15.3H14.3", width = 1.3f)
        }
    }

    /** 安卓安装包（安卓机器人头像）。 */
    val FileApk: ImageVector by lazy {
        icon("FileApk") {
            stroke(FILE_OUTLINE_D)
            stroke(FILE_FOLD_D)
            stroke("M9.4 14.7A2.6 2.6 0 0 1 14.6 14.7V17H9.4Z", width = 1.4f)
            stroke("M10.3 12.4L9.7 11.4M13.7 12.4L14.3 11.4", width = 1.2f)
            fill("M10.1 14.4A0.65 0.65 0 1 0 11.4 14.4A0.65 0.65 0 1 0 10.1 14.4Z")
            fill("M12.6 14.4A0.65 0.65 0 1 0 13.9 14.4A0.65 0.65 0 1 0 12.6 14.4Z")
        }
    }

    /** 字幕文件（字幕框）。 */
    val FileSubtitle: ImageVector by lazy {
        icon("FileSubtitle") {
            stroke(FILE_OUTLINE_D)
            stroke(FILE_FOLD_D)
            stroke("M8.2 11.1H15.8V17H8.2Z", width = 1.4f)
            stroke("M9.7 12.9H11.3M12.5 12.9H14.3M9.7 14.8H12.3M13.4 14.8H14.5", width = 1.3f)
        }
    }

    /** 代码文件（尖括号与斜杠）。 */
    val FileCode: ImageVector by lazy {
        icon("FileCode") {
            stroke(FILE_OUTLINE_D)
            stroke(FILE_FOLD_D)
            stroke("M10.3 11.4L8.1 14L10.3 16.6M13.7 11.4L15.9 14L13.7 16.6M12.8 10.7L11.2 17.3", width = 1.4f)
        }
    }

    /** 光盘镜像文件（光盘 + 中心孔）。 */
    val FileDisc: ImageVector by lazy {
        icon("FileDisc") {
            stroke(FILE_OUTLINE_D)
            stroke(FILE_FOLD_D)
            stroke("M8.8 14A3.2 3.2 0 1 0 15.2 14A3.2 3.2 0 1 0 8.8 14Z", width = 1.4f)
            fill("M11.35 14A0.65 0.65 0 1 0 12.65 14A0.65 0.65 0 1 0 11.35 14Z")
        }
    }

    /** 字体文件（字母 A）。 */
    val FileFont: ImageVector by lazy {
        icon("FileFont") {
            stroke(FILE_OUTLINE_D)
            stroke(FILE_FOLD_D)
            stroke("M9.3 16.8L12 11.2L14.7 16.8M10.2 14.6H13.8", width = 1.5f)
        }
    }

    val Delete: ImageVector by lazy {
        icon("Delete") { stroke("M4.4 6.6H19.6"); stroke("M9.2 6.6V5A1.8 1.8 0 0 1 11 3.2H13A1.8 1.8 0 0 1 14.8 5V6.6"); stroke("M6.4 6.6L7.2 18.4A2.2 2.2 0 0 0 9.4 20.4H14.6A2.2 2.2 0 0 0 16.8 18.4L17.6 6.6"); stroke("M10.3 10.6V16.2M13.7 10.6V16.2") }
    }

    val ContentCopy: ImageVector by lazy {
        icon("ContentCopy") { stroke("M10.4 8.6H18A2.2 2.2 0 0 1 20.2 10.8V18A2.2 2.2 0 0 1 18 20.2H10.4A2.2 2.2 0 0 1 8.2 18V10.8A2.2 2.2 0 0 1 10.4 8.6Z"); stroke("M15.8 8.6V6A2.2 2.2 0 0 0 13.6 3.8H6A2.2 2.2 0 0 0 3.8 6V13.6A2.2 2.2 0 0 0 6 15.8H8.2") }
    }

    val Paste: ImageVector by lazy {
        icon("Paste") { stroke("M9.4 4.6H7.4A2.2 2.2 0 0 0 5.2 6.8V18.4A2.2 2.2 0 0 0 7.4 20.6H16.6A2.2 2.2 0 0 0 18.8 18.4V6.8A2.2 2.2 0 0 0 16.6 4.6H14.6"); stroke("M9.4 3H14.6A1.2 1.2 0 0 1 15.8 4.2V5.6A1.2 1.2 0 0 1 14.6 6.8H9.4A1.2 1.2 0 0 1 8.2 5.6V4.2A1.2 1.2 0 0 1 9.4 3Z") }
    }

    val Tab: ImageVector by lazy {
        icon("Tab") { stroke("M6.2 4.4H17.8A2.8 2.8 0 0 1 20.6 7.2V16.8A2.8 2.8 0 0 1 17.8 19.6H6.2A2.8 2.8 0 0 1 3.4 16.8V7.2A2.8 2.8 0 0 1 6.2 4.4Z"); stroke("M3.4 9.6H20.6"); stroke("M9.4 4.4V9.6") }
    }

    // ── 「标签页」带数量 ──
    //
    // 形态：圆角方框的**右下角开口**，数字写进缺口里。
    // 数字不走字体（不叠 Text、不量文字）：0..9 与「+」都是从零画的路径，与整套图标同一支笔。

    /** 框的固定部分：圆角方框（中心线 3.2 ~ 20.8、圆角 3.4），左、上两边与两个上圆角。 */
    private const val TAB_FRAME_TAIL = "20.8H6.6A3.4 3.4 0 0 1 3.2 17.4V6.6A3.4 3.4 0 0 1 6.6 3.2H17.4A3.4 3.4 0 0 1 20.8 6.6V"

    /** 数字的描边：比框细一档，数字才不糊在缺口里。 */
    private const val TAB_DIGIT_STROKE = 1.6f

    /** 数字的字高：本地坐标 y = 0 是字顶、y = 7.8 是基线。 */
    private const val TAB_DIGIT_H = 7.8f

    /** 数字墨迹的右沿 / 底沿：贴着框的外沿（21.7）往里收一点，不顶出图标。 */
    private const val TAB_INK = 21.2f

    /** 相邻两个字形**墨迹**之间的留白。 */
    private const val TAB_GAP = 0.8f

    /** 框的断口圆头到数字墨迹的间距：每一个数字、两个断口都是这个值。 */
    private const val TAB_CLEAR = 1.3f

    /** 缺口最多能让多宽（数字右沿到"贴底墨迹"左沿）：再宽底边就只剩一条弧（只有「99+」会碰到）。 */
    private const val TAB_MAX_SPAN = 10.4f

    /**
     * 「标签页」图标里的一个字形：路径画在本地坐标里（y = 0 字顶、y = 7.8 基线）。
     *
     * [minX] / [maxX] 是它中心线包围盒的左右沿（排版用）；[baseMinX] 是它**贴底那一截**
     * （会落进框底边那一行里）的左沿、[topY] 是它**靠右那一列**（会落进框右边那一列里）
     * 的最高点 —— 框的两个断口就按这两个值留间距，所以不管哪个数字，缺口到墨迹的距离都一样。
     */
    private class TabGlyph(
        val d: String,
        val minX: Float,
        val maxX: Float,
        val baseMinX: Float,
        val topY: Float
    )

    private val tabGlyphs: Map<Char, TabGlyph> = mapOf(
        '0' to TabGlyph("M2.4 0A2.4 2.4 0 0 1 4.8 2.4V5.4A2.4 2.4 0 0 1 0 5.4V2.4A2.4 2.4 0 0 1 2.4 0Z", 0f, 4.8f, 0.27f, 0.27f),
        '1' to TabGlyph("M0.8 2.1L2.7 0V7.8", 0.8f, 2.7f, 2.7f, 0f),
        '2' to TabGlyph("M0.2 2.2A2.2 2.2 0 0 1 4.6 2.2L0.2 7.8H4.7", 0.2f, 4.7f, 0.2f, 0.24f),
        '3' to TabGlyph("M0.45 1.95A1.95 1.95 0 1 1 2.4 3.9H1.8M2.4 3.9A1.95 1.95 0 1 1 0.45 5.85", 0.45f, 4.35f, 0.56f, 0.11f),
        '4' to TabGlyph("M3.7 7.8V0L0.2 5.3H4.8", 0.2f, 4.8f, 3.7f, 0f),
        '5' to TabGlyph("M4.5 0H1.1L0.98 4.13A2.15 2.15 0 1 1 0.64 6.73", 0.64f, 4.65f, 0.53f, 0f),
        '6' to TabGlyph("M4.1 0C2.3 0.9 0.65 3.3 0.3 5.7A2.1 2.1 0 1 0 4.5 5.7A2.1 2.1 0 1 0 0.3 5.7", 0.3f, 4.5f, 0.46f, 0f),
        '7' to TabGlyph("M0.3 0H4.7L1.9 7.8", 0.3f, 4.7f, 1.9f, 0f),
        '8' to TabGlyph("M2.4 0A1.8 1.8 0 1 1 2.4 3.6A1.8 1.8 0 1 1 2.4 0M2.4 3.6A2.1 2.1 0 1 1 2.4 7.8A2.1 2.1 0 1 1 2.4 3.6", 0.3f, 4.5f, 0.46f, 0.19f),
        '9' to TabGlyph("M4.5 2.1A2.1 2.1 0 1 0 0.3 2.1A2.1 2.1 0 1 0 4.5 2.1C4.35 4.5 2.8 6.9 0.9 7.8", 0.3f, 4.5f, 0.9f, 0.16f),
        // 「+」悬在字高正中，够不到基线那一行，所以贴底左沿给个够大的值（不参与缺口计算）
        '+' to TabGlyph("M0 3.9H3M1.5 2.4V5.4", 0f, 3f, 99f, 2.4f)
    )

    /** 路径里的小数：留两位，去掉浮点尾巴。 */
    private fun tabNum(v: Float): String = ((v * 100f).roundToInt() / 100f).toString()

    /** 框：底边画到 [bottomStop]、右边画到 [rightStop]，右下角那一段留给数字。 */
    private fun tabFrame(bottomStop: Float, rightStop: Float): String =
        "M${tabNum(bottomStop)} $TAB_FRAME_TAIL${tabNum(rightStop)}"

    /**
     * 「标签页」带数量：一圈圆角方框，**右下角开口**，数字写进缺口里。
     *
     * 数字**不走字体**（不叠 `Text`、不量文字）：0..9 与「+」都是从零画的路径，与整套图标
     * 同一支笔（圆头 + 圆角），所以框和字在任何尺寸下都锁死在一起，也不会跟着系统
     * "字体大小"设置变形。
     *
     * 缺口**跟着实际字宽走、间距恒定**：每个字形都记了它贴底那一截的左沿与靠右那一列的最高点，
     * 框的底边 / 右边断口按这两个值留 [TAB_CLEAR] —— 不管是 1 还是 8、个位还是两位数，
     * 断口圆头到数字墨迹的距离都一样（早先按整字包围盒算，1 的缺口会比 2 宽出一大截）。
     * 支持两位数（10 ~ 99），100 张起显示「99+」并整体缩小到能放进缺口。
     */
    fun tabCount(count: Int): ImageVector {
        val label = if (count > 99) "99+" else count.coerceAtLeast(0).toString()
        // 逐个字形往右排：相邻两个的**墨迹**之间留 [TAB_GAP]
        val placed = ArrayList<Pair<TabGlyph, Float>>(label.length)
        var cursor = 0f
        var maxX = 0f
        var baseMinX = Float.MAX_VALUE
        label.forEachIndexed { i, c ->
            val g = tabGlyphs.getValue(c)
            val x = if (i == 0) 0f else cursor - g.minX
            placed += g to x
            cursor = x + g.maxX + TAB_DIGIT_STROKE + TAB_GAP
            maxX = maxOf(maxX, x + g.maxX)
            baseMinX = minOf(baseMinX, x + g.baseMinX)
        }
        // 整组超出预算（只有「99+」会）就整体缩小，描边按 1 / k 补回来保持视觉粗细
        val k = minOf(1f, TAB_MAX_SPAN / (maxX - baseMinX))
        val tx = TAB_INK - TAB_DIGIT_STROKE / 2f - k * maxX
        val ty = TAB_INK - TAB_DIGIT_STROKE / 2f - k * TAB_DIGIT_H
        // 两个断口都按**实际墨迹**留 [TAB_CLEAR]：底边看贴底那一截的左沿、右边看靠右那一列的最高点
        val bottomStop = tx + k * baseMinX - TAB_DIGIT_STROKE / 2f - STROKE / 2f - TAB_CLEAR
        val rightStop = ty + k * placed.last().first.topY - TAB_DIGIT_STROKE / 2f - STROKE / 2f - TAB_CLEAR
        return icon("TabCount$label") {
            stroke(tabFrame(bottomStop, rightStop))
            group(translationX = tx, translationY = ty) {
                group(scaleX = k, scaleY = k) {
                    placed.forEach { (g, x) ->
                        group(translationX = x) { stroke(g.d, TAB_DIGIT_STROKE / k) }
                    }
                }
            }
        }
    }

    val AddBox: ImageVector by lazy {
        icon("AddBox") { stroke("M6.6 3.8H17.4A2.8 2.8 0 0 1 20.2 6.6V17.4A2.8 2.8 0 0 1 17.4 20.2H6.6A2.8 2.8 0 0 1 3.8 17.4V6.6A2.8 2.8 0 0 1 6.6 3.8Z"); stroke("M12 8.4V15.6M8.4 12H15.6") }
    }

    val Play: ImageVector by lazy {
        icon("Play") { stroke("M8.8 5.6L18.6 12L8.8 18.4Z") }
    }

    val Pause: ImageVector by lazy {
        icon("Pause") { stroke("M9.2 5.4V18.6M14.8 5.4V18.6") }
    }

    val FastForward: ImageVector by lazy {
        icon("FastForward") { stroke("M3.6 6.2L11.4 12L3.6 17.8Z"); stroke("M12.6 6.2L20.4 12L12.6 17.8Z") }
    }

    val FastRewind: ImageVector by lazy {
        icon("FastRewind") { stroke("M20.4 6.2L12.6 12L20.4 17.8Z"); stroke("M11.4 6.2L3.6 12L11.4 17.8Z") }
    }

    val Fullscreen: ImageVector by lazy {
        icon("Fullscreen") { stroke("M4.2 9.4V6.4A2.2 2.2 0 0 1 6.4 4.2H9.4M14.6 4.2H17.6A2.2 2.2 0 0 1 19.8 6.4V9.4M19.8 14.6V17.6A2.2 2.2 0 0 1 17.6 19.8H14.6M9.4 19.8H6.4A2.2 2.2 0 0 1 4.2 17.6V14.6") }
    }

    val Replay10: ImageVector by lazy {
        icon("Replay10") { stroke("M4.05 7.77A9 9 0 1 1 4.37 16.77"); stroke("M7.4 6.75L4.05 7.77L3.03 4.43"); stroke("M8.4 11.3L9.4 10.4V14.4"); stroke("M13.4 10.4A1.7 2 0 0 1 13.4 14.4A1.7 2 0 0 1 13.4 10.4Z") }
    }

    val Lock: ImageVector by lazy {
        icon("Lock") { stroke("M6.6 10.4H17.4A2 2 0 0 1 19.4 12.4V18.6A2 2 0 0 1 17.4 20.6H6.6A2 2 0 0 1 4.6 18.6V12.4A2 2 0 0 1 6.6 10.4Z"); stroke("M8.2 10.4V7.8A3.8 3.8 0 0 1 15.8 7.8V10.4"); stroke("M12 14.4V16.6") }
    }

    val LockOpen: ImageVector by lazy {
        icon("LockOpen") { stroke("M6.6 10.4H17.4A2 2 0 0 1 19.4 12.4V18.6A2 2 0 0 1 17.4 20.6H6.6A2 2 0 0 1 4.6 18.6V12.4A2 2 0 0 1 6.6 10.4Z"); stroke("M8.2 10.4V7.8A3.8 3.8 0 0 1 15.8 7.8"); stroke("M12 14.4V16.6") }
    }

    /** 无痕模式：礼帽 + 眼镜。 */
    val Incognito: ImageVector by lazy {
        icon("Incognito") {
            stroke("M3.4 10.76C5.7 9.5 8.63 8.86 12 8.86C15.37 8.86 18.3 9.5 20.6 10.76")
            stroke("M7.5 9.2L8.52 5.55C8.67 5.09 9.09 4.78 9.57 4.78H14.43C14.91 4.78 15.33 5.09 15.48 5.55L16.5 9.2")
            stroke("M5.34 15.08A2.66 2.66 0 1 0 10.66 15.08A2.66 2.66 0 1 0 5.34 15.08Z")
            stroke("M13.34 15.08A2.66 2.66 0 1 0 18.66 15.08A2.66 2.66 0 1 0 13.34 15.08Z")
            stroke("M10.66 14.92C11.27 14.32 12.73 14.32 13.34 14.92")
        }
    }

    val Edit: ImageVector by lazy {
        icon("Edit") { stroke("M4.6 19.4L5.4 15.6L15.8 5.2A2.3 2.3 0 0 1 19 8.4L8.6 18.8L4.6 19.4Z"); stroke("M14.2 6.8L17.4 10") }
    }

    val Settings: ImageVector by lazy {
        icon("Settings") { stroke("M9.83 5.13L10.34 3.05L13.66 3.05L14.17 5.13L15.32 5.61L17.15 4.5L19.5 6.85L18.39 8.68L18.87 9.83L20.95 10.34L20.95 13.66L18.87 14.17L18.39 15.32L19.5 17.15L17.15 19.5L15.32 18.39L14.17 18.87L13.66 20.95L10.34 20.95L9.83 18.87L8.68 18.39L6.85 19.5L4.5 17.15L5.61 15.32L5.13 14.17L3.05 13.66L3.05 10.34L5.13 9.83L5.61 8.68L4.5 6.85L6.85 4.5L8.68 5.61Z"); stroke("M8.9 12A3.1 3.1 0 1 0 15.1 12A3.1 3.1 0 1 0 8.9 12Z") }
    }

    val Search: ImageVector by lazy {
        icon("Search") { stroke("M4.2 10.8A6.6 6.6 0 1 0 17.4 10.8A6.6 6.6 0 1 0 4.2 10.8Z"); stroke("M15.6 15.6L20.4 20.4") }
    }

    val SearchOff: ImageVector by lazy {
        icon("SearchOff") { stroke("M4.2 10.8A6.6 6.6 0 1 0 17.4 10.8A6.6 6.6 0 1 0 4.2 10.8Z"); stroke("M15.6 15.6L20.4 20.4"); stroke("M8.5 8.5L13.1 13.1M13.1 8.5L8.5 13.1") }
    }

    val Home: ImageVector by lazy {
        icon("Home") { stroke("M3.8 11.4L12 4.2L20.2 11.4"); stroke("M5.6 9.8V18A1.8 1.8 0 0 0 7.4 19.8H16.6A1.8 1.8 0 0 0 18.4 18V9.8"); stroke("M9.8 19.8V14.6H14.2V19.8") }
    }

    val History: ImageVector by lazy {
        icon("History") { stroke("M4.21 8.37A8.6 8.6 0 1 1 4.96 16.93"); stroke("M7.49 7.17L4.21 8.37L3.01 5.08"); stroke("M12 7.6V12L14.8 14.4") }
    }

    val Refresh: ImageVector by lazy {
        icon("Refresh") { stroke("M19.92 10.48A8.2 8.2 0 1 1 14.12 4.68"); stroke("M12.52 1.91L14.12 4.68L11.35 6.28") }
    }

    val Globe: ImageVector by lazy {
        icon("Globe") { stroke("M3.2 12A8.8 8.8 0 1 0 20.8 12A8.8 8.8 0 1 0 3.2 12Z"); stroke("M3.2 12H20.8"); stroke("M12 3.2A3.7 8.8 0 0 1 12 20.8A3.7 8.8 0 0 1 12 3.2Z") }
    }

    /** 与 [Globe] 同形。 */
    val Language: ImageVector get() = Globe

    /** 与 [Globe] 同形。 */
    val Public: ImageVector get() = Globe

    val Link: ImageVector by lazy {
        icon("Link") { stroke("M10 13A5 5 0 0 0 17.54 13.54L20.54 10.54A5 5 0 0 0 13.47 3.47L11.75 5.18"); stroke("M14 11A5 5 0 0 0 6.46 10.46L3.46 13.46A5 5 0 0 0 10.53 20.53L12.25 18.82") }
    }

    val CloudDownload: ImageVector by lazy {
        icon("CloudDownload") { stroke("M7.6 18.6A4.2 4.2 0 0 1 7.4 10.2A5 5 0 1 1 17.35 11.08A3.8 3.8 0 0 1 16.6 18.6Z"); stroke("M12 11.2V16.4M9.6 14L12 16.4L14.4 14") }
    }

    val CloudOff: ImageVector by lazy {
        icon("CloudOff") { stroke("M7.6 18.6A4.2 4.2 0 0 1 7.4 10.2A5 5 0 1 1 17.35 11.08A3.8 3.8 0 0 1 16.6 18.6Z"); stroke("M5.4 5.4L18.6 18.6") }
    }

    val Notifications: ImageVector by lazy {
        icon("Notifications") { stroke("M6.4 16.4V11.4A5.6 5.6 0 0 1 17.6 11.4V16.4L19.6 18.4H4.4Z"); stroke("M10.4 18.4A1.6 1.6 0 0 0 13.6 18.4") }
    }

    val Palette: ImageVector by lazy {
        icon("Palette") { stroke("M12 3.4C7.25 3.4 3.4 7.25 3.4 12C3.4 16.75 7.25 20.6 12 20.6C13 20.6 13.8 19.8 13.8 18.8C13.8 18.3 13.6 17.9 13.3 17.6C13 17.3 12.9 16.9 12.9 16.5C12.9 15.6 13.7 14.8 14.6 14.8H16.2C18.8 14.8 20.9 12.7 20.9 10.1C20.9 6.5 16.9 3.4 12 3.4Z"); fill("M7.25 12.4A1.15 1.15 0 1 0 9.55 12.4A1.15 1.15 0 1 0 7.25 12.4ZM9.85 8.2A1.15 1.15 0 1 0 12.15 8.2A1.15 1.15 0 1 0 9.85 8.2ZM14.25 8.6A1.15 1.15 0 1 0 16.55 8.6A1.15 1.15 0 1 0 14.25 8.6Z") }
    }

    val LightMode: ImageVector by lazy {
        icon("LightMode") { stroke("M8.1 12A3.9 3.9 0 1 0 15.9 12A3.9 3.9 0 1 0 8.1 12Z"); stroke("M12 5.5L12 3.1M16.6 7.4L18.29 5.71M18.5 12L20.9 12M16.6 16.6L18.29 18.29M12 18.5L12 20.9M7.4 16.6L5.71 18.29M5.5 12L3.1 12M7.4 7.4L5.71 5.71") }
    }

    val DarkMode: ImageVector by lazy {
        icon("DarkMode") { stroke("M10.49 3.53A8.6 8.6 0 1 0 20.47 13.51A7.3 7.3 0 0 1 10.49 3.53Z") }
    }

    val BrightnessAuto: ImageVector by lazy {
        icon("BrightnessAuto") { stroke("M3.2 12A8.8 8.8 0 1 0 20.8 12A8.8 8.8 0 1 0 3.2 12Z"); stroke("M9.3 15.4L12 8.4L14.7 15.4M10.3 13.2H13.7") }
    }

    val Phone: ImageVector by lazy {
        icon("Phone") { stroke("M7.6 2.8H16.4A2.4 2.4 0 0 1 18.8 5.2V18.8A2.4 2.4 0 0 1 16.4 21.2H7.6A2.4 2.4 0 0 1 5.2 18.8V5.2A2.4 2.4 0 0 1 7.6 2.8Z"); stroke("M10.6 18.2H13.4") }
    }

    val Computer: ImageVector by lazy {
        icon("Computer") { stroke("M5.6 4.4H18.4A2.4 2.4 0 0 1 20.8 6.8V14.8A2.4 2.4 0 0 1 18.4 17.2H5.6A2.4 2.4 0 0 1 3.2 14.8V6.8A2.4 2.4 0 0 1 5.6 4.4Z"); stroke("M12 17.2V20.2"); stroke("M8.4 20.4H15.6") }
    }

    val Devices: ImageVector by lazy {
        icon("Devices") { stroke("M5.4 3.4H10.6A2 2 0 0 1 12.6 5.4V18.6A2 2 0 0 1 10.6 20.6H5.4A2 2 0 0 1 3.4 18.6V5.4A2 2 0 0 1 5.4 3.4Z"); stroke("M7.6 17.4H9.6"); stroke("M16.2 7.4H18.8A2 2 0 0 1 20.8 9.4V18.6A2 2 0 0 1 18.8 20.6H16.2A2 2 0 0 1 14.2 18.6V9.4A2 2 0 0 1 16.2 7.4Z"); stroke("M16.4 17.4H18.6") }
    }

    val Speed: ImageVector by lazy {
        icon("Speed") { stroke("M4.55 17.9A8.6 8.6 0 1 1 19.45 17.9"); stroke("M12 13.6L15.6 10") }
    }

    val Tune: ImageVector by lazy {
        icon("Tune") { stroke("M4.4 8H8.6M13.4 8H19.6"); stroke("M8.6 8A2.4 2.4 0 1 0 13.4 8A2.4 2.4 0 1 0 8.6 8Z"); stroke("M4.4 16H10.6M15.4 16H19.6"); stroke("M10.6 16A2.4 2.4 0 1 0 15.4 16A2.4 2.4 0 1 0 10.6 16Z") }
    }

    val SwapVert: ImageVector by lazy {
        icon("SwapVert") { stroke("M7.4 4.6V19.4M3.8 15.8L7.4 19.4L11 15.8"); stroke("M16.6 19.4V4.6M13 8.2L16.6 4.6L20.2 8.2") }
    }

    val Hub: ImageVector by lazy {
        icon("Hub") { stroke("M9.6 12.4A2.4 2.4 0 1 0 14.4 12.4A2.4 2.4 0 1 0 9.6 12.4Z"); stroke("M3.2 6.2A2.2 2.2 0 1 0 7.6 6.2A2.2 2.2 0 1 0 3.2 6.2Z"); stroke("M16.4 6.2A2.2 2.2 0 1 0 20.8 6.2A2.2 2.2 0 1 0 16.4 6.2Z"); stroke("M9.8 19.8A2.2 2.2 0 1 0 14.2 19.8A2.2 2.2 0 1 0 9.8 19.8Z"); stroke("M10.3 10.8L7.1 7.8M13.7 10.8L16.9 7.8M12 14.8V17.6") }
    }

    val RocketLaunch: ImageVector by lazy {
        icon("RocketLaunch") { stroke("M12 3.2C14.8 5.6 16.2 8.8 16.2 12.6V16.2H7.8V12.6C7.8 8.8 9.2 5.6 12 3.2Z"); stroke("M10.3 9.8A1.7 1.7 0 1 0 13.7 9.8A1.7 1.7 0 1 0 10.3 9.8Z"); stroke("M7.8 12.8L4.8 15.6V19L7.8 17.4M16.2 12.8L19.2 15.6V19L16.2 17.4"); stroke("M10.2 19L12 21.4L13.8 19") }
    }

    val Bookmark: ImageVector by lazy {
        icon("Bookmark") { fill("M6.6 3.8H17.4A1.4 1.4 0 0 1 18.8 5.2V20.4L12 16.2L5.2 20.4V5.2A1.4 1.4 0 0 1 6.6 3.8Z") }
    }

    val BookmarkAdd: ImageVector by lazy {
        icon("BookmarkAdd") { stroke("M5.6 3.8H13.4A1.4 1.4 0 0 1 14.8 5.2V20.4L9.6 16.4L4.4 20.4V5.2A1.4 1.4 0 0 1 5.6 3.8Z"); stroke("M18.4 5.6V11.2M15.6 8.4H21.2") }
    }

    val BookmarkRemove: ImageVector by lazy {
        icon("BookmarkRemove") { stroke("M5.6 3.8H13.4A1.4 1.4 0 0 1 14.8 5.2V20.4L9.6 16.4L4.4 20.4V5.2A1.4 1.4 0 0 1 5.6 3.8Z"); stroke("M15.6 8.4H21.2") }
    }

    val Shield: ImageVector by lazy {
        icon("Shield") { stroke("M12 3.4L19.4 6.2V11.6C19.4 16 16.4 19.6 12 20.8C7.6 19.6 4.6 16 4.6 11.6V6.2Z"); stroke("M8.8 11.8L11.2 14.2L15.4 9.8") }
    }

    val ShieldOff: ImageVector by lazy {
        icon("ShieldOff") { stroke("M12 3.4L19.4 6.2V11.6C19.4 16 16.4 19.6 12 20.8C7.6 19.6 4.6 16 4.6 11.6V6.2Z"); stroke("M9.4 9.4L14.6 14.6M14.6 9.4L9.4 14.6") }
    }

    val Battery: ImageVector by lazy {
        icon("Battery") {
            stroke("M3.4 9.4C3.4 8.3 4.3 7.4 5.4 7.4H15.8C16.9 7.4 17.8 8.3 17.8 9.4V14.6C17.8 15.7 16.9 16.6 15.8 16.6H5.4C4.3 16.6 3.4 15.7 3.4 14.6Z")
            stroke("M20.6 10.4V13.6")
            fill("M12.5 8.6L9.2 12.7H11.6L10.9 15.4L14.3 11.2H11.9Z")
        }
    }

    val Wifi: ImageVector by lazy {
        icon("Wifi") { stroke("M8.89 15.69A4.4 4.4 0 0 1 15.11 15.69"); stroke("M6.2 13A8.2 8.2 0 0 1 17.8 13"); stroke("M3.51 10.31A12 12 0 0 1 20.49 10.31"); fill("M10.65 18.8A1.35 1.35 0 1 0 13.35 18.8A1.35 1.35 0 1 0 10.65 18.8Z") }
    }

    val Cellular: ImageVector by lazy {
        icon("Cellular") { fill("M5.95 15H6.35C6.96 15 7.45 15.49 7.45 16.1V18.3C7.45 18.91 6.96 19.4 6.35 19.4H5.95C5.34 19.4 4.85 18.91 4.85 18.3V16.1C4.85 15.49 5.34 15 5.95 15Z"); fill("M9.85 12H10.25C10.86 12 11.35 12.49 11.35 13.1V18.3C11.35 18.91 10.86 19.4 10.25 19.4H9.85C9.24 19.4 8.75 18.91 8.75 18.3V13.1C8.75 12.49 9.24 12 9.85 12Z"); fill("M13.75 9H14.15C14.76 9 15.25 9.49 15.25 10.1V18.3C15.25 18.91 14.76 19.4 14.15 19.4H13.75C13.14 19.4 12.65 18.91 12.65 18.3V10.1C12.65 9.49 13.14 9 13.75 9Z"); fill("M17.65 6H18.05C18.66 6 19.15 6.49 19.15 7.1V18.3C19.15 18.91 18.66 19.4 18.05 19.4H17.65C17.04 19.4 16.55 18.91 16.55 18.3V7.1C16.55 6.49 17.04 6 17.65 6Z") }
    }

    val RotateToPortrait: ImageVector by lazy {
        icon("RotateToPortrait") { stroke("M6.8 3.2H10.8C12.24 3.2 13.4 4.36 13.4 5.8V18.2C13.4 19.64 12.24 20.8 10.8 20.8H6.8C5.36 20.8 4.2 19.64 4.2 18.2V5.8C4.2 4.36 5.36 3.2 6.8 3.2Z"); stroke("M7.4 18.4H10.2"); stroke("M17.2 5.4A7.6 7.6 0 0 1 17.2 18.6"); stroke("M20.67 19.55L17.2 18.6L18.15 15.13") }
    }

    val RotateToLandscape: ImageVector by lazy {
        icon("RotateToLandscape") {
            group(rotate = 90f, pivotX = 12f, pivotY = 12f) {
                stroke("M6.8 3.2H10.8C12.24 3.2 13.4 4.36 13.4 5.8V18.2C13.4 19.64 12.24 20.8 10.8 20.8H6.8C5.36 20.8 4.2 19.64 4.2 18.2V5.8C4.2 4.36 5.36 3.2 6.8 3.2Z")
                stroke("M7.4 18.4H10.2")
                stroke("M17.2 5.4A7.6 7.6 0 0 1 17.2 18.6")
                stroke("M20.67 19.55L17.2 18.6L18.15 15.13")
            }
        }
    }

}
