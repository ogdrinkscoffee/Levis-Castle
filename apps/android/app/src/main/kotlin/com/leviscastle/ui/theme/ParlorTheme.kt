package com.leviscastle.ui.theme

import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.ColorScheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/**
 * Semantic parlor tokens synced 1:1 with `design-tokens.tokens.json` (W3C 2025.10)
 * plus cohesive theme -> board -> piece triad definitions.
 *
 * - Default theme: `ParlorDarkColors` (warm espresso, walnut, brushed brass).
 * - Accessible light theme: `ParlorLightColors` (parchment, alabaster, darkened brass).
 * - Cohesive triads: `ParlorAmoledColors` (Midnight), `ParlorTournamentColors`, `ParlorSlateColors` (Nordic Slate).
 * - `borderControl` is strictly WCAG 2.2 SC 1.4.11 non-text UI border chrome and must never be
 *   used as foreground text.
 */
@Immutable
data class ParlorColors(
    val bgCanvas: Color,
    val bgSurface: Color,
    val bgSurfaceRaised: Color,
    val bgRecessed: Color,
    val fgPrimary: Color,
    val fgSecondary: Color,
    val fgOnAccent: Color,
    val borderSubtle: Color,
    /** SC 1.4.11 non-text chrome border ONLY — never use as text foreground. */
    val borderControl: Color,
    val accentPrimary: Color,
    val accentHover: Color,
    val focusRing: Color,
    val boardLight: Color,
    val boardDark: Color,
    val boardFrame: Color,
    val boardBrassPin: Color,
    val boardLastLight: Color,
    val boardLastDark: Color,
    val boardSelectedLight: Color,
    val boardSelectedDark: Color,
    val boardLegalDotLight: Color,
    val boardLegalDotDark: Color,
    val pieceWhiteFill: Color,
    val pieceWhiteStroke: Color,
    val pieceWhiteDetail: Color,
    val pieceBlackFill: Color,
    val pieceBlackStroke: Color,
    val pieceBlackDetail: Color,
    val statusInfoFg: Color,
    val statusSuccessFg: Color,
    val statusWarnFg: Color,
    val statusDangerFg: Color,
)

val ParlorDarkColors = ParlorColors(
    bgCanvas = Color(0xFF120D0A),
    bgSurface = Color(0xFF1B1410),
    bgSurfaceRaised = Color(0xFF271E18),
    bgRecessed = Color(0xFF0D0907),
    fgPrimary = Color(0xFFF4ECDF),
    fgSecondary = Color(0xFFC4B5A2),
    fgOnAccent = Color(0xFF120D0A),
    borderSubtle = Color(0xFF382B23),
    borderControl = Color(0xFF8C7563),
    accentPrimary = Color(0xFFD4A857),
    accentHover = Color(0xFFE3BE73),
    focusRing = Color(0xFFE3BE73),
    boardLight = Color(0xFFE8DCC8),
    boardDark = Color(0xFF7A543A),
    boardFrame = Color(0xFF5E3F2C),
    boardBrassPin = Color(0xFFD4A857),
    boardLastLight = Color(0xFFE9DB9A),
    boardLastDark = Color(0xFFA67B3E),
    boardSelectedLight = Color(0xFFF0E199),
    boardSelectedDark = Color(0xFFB38840),
    boardLegalDotLight = Color(0x883A281A),
    boardLegalDotDark = Color(0xB8F5E5C0),
    pieceWhiteFill = Color(0xFFF6EFE2),
    pieceWhiteStroke = Color(0xFF1B1410),
    pieceWhiteDetail = Color(0xFF8C6F52),
    pieceBlackFill = Color(0xFF261E19),
    pieceBlackStroke = Color(0xFFE8DCC8),
    pieceBlackDetail = Color(0xFFC4A789),
    statusInfoFg = Color(0xFF7DB4DA),
    statusSuccessFg = Color(0xFF6FBF8D),
    statusWarnFg = Color(0xFFE6B450),
    statusDangerFg = Color(0xFFE57A6D),
)

val ParlorLightColors = ParlorColors(
    bgCanvas = Color(0xFFFAF6EF),
    bgSurface = Color(0xFFF4ECDF),
    bgSurfaceRaised = Color(0xFFFFFFFF),
    bgRecessed = Color(0xFFE8DCC8),
    fgPrimary = Color(0xFF1B1410),
    fgSecondary = Color(0xFF594A3E),
    fgOnAccent = Color(0xFFFAF6EF),
    borderSubtle = Color(0xFFD8C6AB),
    borderControl = Color(0xFF7D6A5B),
    accentPrimary = Color(0xFF7D5B1C),
    accentHover = Color(0xFF634714),
    focusRing = Color(0xFF7D5B1C),
    boardLight = Color(0xFFF4ECDF),
    boardDark = Color(0xFF7A543A),
    boardFrame = Color(0xFF5E3F2C),
    boardBrassPin = Color(0xFFD4A857),
    boardLastLight = Color(0xFFE9DB9A),
    boardLastDark = Color(0xFFA67B3E),
    boardSelectedLight = Color(0xFFF0E199),
    boardSelectedDark = Color(0xFFB38840),
    boardLegalDotLight = Color(0x883A281A),
    boardLegalDotDark = Color(0xB8F5E5C0),
    pieceWhiteFill = Color(0xFFFCF7EE),
    pieceWhiteStroke = Color(0xFF1B1410),
    pieceWhiteDetail = Color(0xFF8C6F52),
    pieceBlackFill = Color(0xFF261E19),
    pieceBlackStroke = Color(0xFFE8DCC8),
    pieceBlackDetail = Color(0xFFC4A789),
    statusInfoFg = Color(0xFF1E5278),
    statusSuccessFg = Color(0xFF1F5D3A),
    statusWarnFg = Color(0xFF7A4F0A),
    statusDangerFg = Color(0xFF8F271E),
)

val ParlorAmoledColors = ParlorColors(
    bgCanvas = Color(0xFF000000),
    bgSurface = Color(0xFF090B10),
    bgSurfaceRaised = Color(0xFF121620),
    bgRecessed = Color(0xFF040508),
    fgPrimary = Color(0xFFEEF2F9),
    fgSecondary = Color(0xFFA6B1C4),
    fgOnAccent = Color(0xFF04070D),
    borderSubtle = Color(0xFF1F2636),
    borderControl = Color(0xFF6B7B96),
    accentPrimary = Color(0xFF8FB3EC),
    accentHover = Color(0xFFA9C4F5),
    focusRing = Color(0xFFA9C4F5),
    boardLight = Color(0xFFC5C8D4),
    boardDark = Color(0xFF3B3F52),
    boardFrame = Color(0xFF181A24),
    boardBrassPin = Color(0xFF8FB3EC),
    boardLastLight = Color(0xFF9EB9E3),
    boardLastDark = Color(0xFF526B96),
    boardSelectedLight = Color(0xFF8CAEE3),
    boardSelectedDark = Color(0xFF607CAE),
    boardLegalDotLight = Color(0x90182236),
    boardLegalDotDark = Color(0xC2DCE7FA),
    pieceWhiteFill = Color(0xFFECEFF4),
    pieceWhiteStroke = Color(0xFF232735),
    pieceWhiteDetail = Color(0xFF8C96AD),
    pieceBlackFill = Color(0xFF1B1F2B),
    pieceBlackStroke = Color(0xFFA4AEC4),
    pieceBlackDetail = Color(0xFF6F7A94),
    statusInfoFg = Color(0xFF8FB3EC),
    statusSuccessFg = Color(0xFF6FC799),
    statusWarnFg = Color(0xFFE5BA66),
    statusDangerFg = Color(0xFFEB8175),
)

val ParlorTournamentColors = ParlorColors(
    bgCanvas = Color(0xFF0D1611),
    bgSurface = Color(0xFF132119),
    bgSurfaceRaised = Color(0xFF1B2D23),
    bgRecessed = Color(0xFF09110D),
    fgPrimary = Color(0xFFF1EFE6),
    fgSecondary = Color(0xFFB0BEB3),
    fgOnAccent = Color(0xFF0D1611),
    borderSubtle = Color(0xFF293F32),
    borderControl = Color(0xFF6C8575),
    accentPrimary = Color(0xFFD1AE59),
    accentHover = Color(0xFFE2C273),
    focusRing = Color(0xFFE2C273),
    boardLight = Color(0xFFEDEBD7),
    boardDark = Color(0xFF4E744B),
    boardFrame = Color(0xFF273E26),
    boardBrassPin = Color(0xFFD1AE59),
    boardLastLight = Color(0xFFDDE39A),
    boardLastDark = Color(0xFF729848),
    boardSelectedLight = Color(0xFFE7E290),
    boardSelectedDark = Color(0xFF83A44B),
    boardLegalDotLight = Color(0x881B331E),
    boardLegalDotDark = Color(0xBFECECD4),
    pieceWhiteFill = Color(0xFFFAF5E0),
    pieceWhiteStroke = Color(0xFF24281D),
    pieceWhiteDetail = Color(0xFF877E5B),
    pieceBlackFill = Color(0xFF232C24),
    pieceBlackStroke = Color(0xFFDCD8C4),
    pieceBlackDetail = Color(0xFF6B7E6E),
    statusInfoFg = Color(0xFF7DB4DA),
    statusSuccessFg = Color(0xFF77C997),
    statusWarnFg = Color(0xFFE6B75A),
    statusDangerFg = Color(0xFFE88376),
)

val ParlorSlateColors = ParlorColors(
    bgCanvas = Color(0xFFEFF3F7),
    bgSurface = Color(0xFFE4EAF1),
    bgSurfaceRaised = Color(0xFFFFFFFF),
    bgRecessed = Color(0xFFD5DFEA),
    fgPrimary = Color(0xFF131C26),
    fgSecondary = Color(0xFF485668),
    fgOnAccent = Color(0xFFF6F9FC),
    borderSubtle = Color(0xFFC2CEDB),
    borderControl = Color(0xFF5D6F85),
    accentPrimary = Color(0xFF2A5B91),
    accentHover = Color(0xFF1F4773),
    focusRing = Color(0xFF2A5B91),
    boardLight = Color(0xFFDEE4EC),
    boardDark = Color(0xFF566A7E),
    boardFrame = Color(0xFF2B3644),
    boardBrassPin = Color(0xFF8FA7C4),
    boardLastLight = Color(0xFFB7CDE4),
    boardLastDark = Color(0xFF5C7FA5),
    boardSelectedLight = Color(0xFFA8C5E3),
    boardSelectedDark = Color(0xFF4F78A3),
    boardLegalDotLight = Color(0x881D2B3A),
    boardLegalDotDark = Color(0xBEE6EEF8),
    pieceWhiteFill = Color(0xFFF8FAFD),
    pieceWhiteStroke = Color(0xFF1E2733),
    pieceWhiteDetail = Color(0xFF6F8095),
    pieceBlackFill = Color(0xFF222B36),
    pieceBlackStroke = Color(0xFFDCE3EC),
    pieceBlackDetail = Color(0xFF6A7B8F),
    statusInfoFg = Color(0xFF1E5278),
    statusSuccessFg = Color(0xFF1D5C3B),
    statusWarnFg = Color(0xFF7A4F0A),
    statusDangerFg = Color(0xFF912720),
)

/** Colorblind-safe move-tier colors — ALWAYS paired with symbol + plain-language label. */
object MoveTierColors {
    val Brilliant = Color(0xFF26C2A3)
    val Great = Color(0xFF5C9CE6)
    val Best = Color(0xFF78B857)
    val Excellent = Color(0xFF96C46A)
    val Good = Color(0xFFB8A98E)
    val Book = Color(0xFFC49A6C)
    val Inaccuracy = Color(0xFFE6B450)
    val Mistake = Color(0xFFE8834A)
    val Blunder = Color(0xFFDC5449)
}

enum class ParlorThemeMode(
    val displayName: String,
    val storageKey: String,
) {
    Dark("Parlor Dark", "dark"),
    Light("Parlor Light", "light"),
    Amoled("Midnight", "amoled"),
    Tournament("Tournament", "tournament"),
    Slate("Nordic Slate", "slate");

    val isDark: Boolean
        get() = this == Dark || this == Amoled || this == Tournament

    fun defaultBoard(): BoardPaletteChoice = when (this) {
        Dark, Light -> BoardPaletteChoice.Walnut
        Amoled -> BoardPaletteChoice.Midnight
        Tournament -> BoardPaletteChoice.Tournament
        Slate -> BoardPaletteChoice.Slate
    }

    fun toggle(): ParlorThemeMode = when (this) {
        Dark -> Light
        Light -> Amoled
        Amoled -> Tournament
        Tournament -> Slate
        Slate -> Dark
    }

    companion object {
        fun fromStorageKey(raw: String?): ParlorThemeMode {
            val norm = raw?.trim()?.lowercase() ?: return Dark
            return when (norm) {
                "light" -> Light
                "amoled", "midnight" -> Amoled
                "tournament" -> Tournament
                "slate", "nordic_slate", "nordic slate" -> Slate
                else -> Dark
            }
        }
    }
}

enum class BoardPaletteChoice(
    val displayName: String,
    val storageKey: String,
) {
    MatchTheme("Match theme", "match"),
    Walnut("Walnut", "walnut"),
    Slate("Slate", "slate"),
    Tournament("Tournament", "tournament"),
    Emerald("Emerald", "emerald"),
    Ocean("Ocean", "ocean"),
    Midnight("Midnight", "midnight");

    companion object {
        fun fromStorageKey(raw: String?): BoardPaletteChoice {
            val norm = raw?.trim()?.lowercase() ?: return MatchTheme
            return entries.firstOrNull {
                it.storageKey == norm || it.name.equals(norm, ignoreCase = true)
            } ?: MatchTheme
        }
    }
}

fun resolveParlorColors(
    mode: ParlorThemeMode,
    boardChoice: BoardPaletteChoice = BoardPaletteChoice.MatchTheme,
): ParlorColors {
    val base = when (mode) {
        ParlorThemeMode.Dark -> ParlorDarkColors
        ParlorThemeMode.Light -> ParlorLightColors
        ParlorThemeMode.Amoled -> ParlorAmoledColors
        ParlorThemeMode.Tournament -> ParlorTournamentColors
        ParlorThemeMode.Slate -> ParlorSlateColors
    }
    val effectiveBoard = if (boardChoice == BoardPaletteChoice.MatchTheme) {
        mode.defaultBoard()
    } else {
        boardChoice
    }

    return when (effectiveBoard) {
        BoardPaletteChoice.MatchTheme, BoardPaletteChoice.Walnut -> base.copy(
            boardLight = if (mode == ParlorThemeMode.Light) Color(0xFFF4ECDF) else Color(0xFFE8DCC8),
            boardDark = Color(0xFF7A543A),
            boardFrame = Color(0xFF5E3F2C),
            boardBrassPin = Color(0xFFD4A857),
            boardLastLight = Color(0xFFE9DB9A),
            boardLastDark = Color(0xFFA67B3E),
            boardSelectedLight = Color(0xFFF0E199),
            boardSelectedDark = Color(0xFFB38840),
            boardLegalDotLight = Color(0x883A281A),
            boardLegalDotDark = Color(0xB8F5E5C0),
        )
        BoardPaletteChoice.Slate -> base.copy(
            boardLight = Color(0xFFDEE4EC),
            boardDark = Color(0xFF566A7E),
            boardFrame = Color(0xFF2B3644),
            boardBrassPin = Color(0xFF8FA7C4),
            boardLastLight = Color(0xFFB7CDE4),
            boardLastDark = Color(0xFF5C7FA5),
            boardSelectedLight = Color(0xFFA8C5E3),
            boardSelectedDark = Color(0xFF4F78A3),
            boardLegalDotLight = Color(0x881D2B3A),
            boardLegalDotDark = Color(0xBEE6EEF8),
        )
        BoardPaletteChoice.Tournament -> base.copy(
            boardLight = Color(0xFFEDEBD7),
            boardDark = Color(0xFF4E744B),
            boardFrame = Color(0xFF273E26),
            boardBrassPin = Color(0xFFD1AE59),
            boardLastLight = Color(0xFFDDE39A),
            boardLastDark = Color(0xFF729848),
            boardSelectedLight = Color(0xFFE7E290),
            boardSelectedDark = Color(0xFF83A44B),
            boardLegalDotLight = Color(0x881B331E),
            boardLegalDotDark = Color(0xBFECECD4),
        )
        BoardPaletteChoice.Emerald -> base.copy(
            boardLight = Color(0xFFE8EDE7),
            boardDark = Color(0xFF2F6F5E),
            boardFrame = Color(0xFF1A3A31),
            boardBrassPin = Color(0xFFC9B472),
            boardLastLight = Color(0xFFCDE6CA),
            boardLastDark = Color(0xFF478F72),
            boardSelectedLight = Color(0xFFDDE29E),
            boardSelectedDark = Color(0xFF5B996B),
            boardLegalDotLight = Color(0x8814332A),
            boardLegalDotDark = Color(0xBFF0F5EC),
        )
        BoardPaletteChoice.Ocean -> base.copy(
            boardLight = Color(0xFFE2E8EF),
            boardDark = Color(0xFF436584),
            boardFrame = Color(0xFF1E3247),
            boardBrassPin = Color(0xFF8AB5DB),
            boardLastLight = Color(0xFFBDD5EE),
            boardLastDark = Color(0xFF5281AA),
            boardSelectedLight = Color(0xFFB3CFEC),
            boardSelectedDark = Color(0xFF5B8EBC),
            boardLegalDotLight = Color(0x88182C40),
            boardLegalDotDark = Color(0xBEEAF2FA),
        )
        BoardPaletteChoice.Midnight -> base.copy(
            boardLight = Color(0xFFC5C8D4),
            boardDark = Color(0xFF3B3F52),
            boardFrame = Color(0xFF181A24),
            boardBrassPin = Color(0xFF8FB3EC),
            boardLastLight = Color(0xFF9EB9E3),
            boardLastDark = Color(0xFF526B96),
            boardSelectedLight = Color(0xFF8CAEE3),
            boardSelectedDark = Color(0xFF607CAE),
            boardLegalDotLight = Color(0x90182236),
            boardLegalDotDark = Color(0xC2DCE7FA),
        )
    }
}

private fun materialSchemeFor(colors: ParlorColors, isDark: Boolean): ColorScheme =
    if (isDark) {
        darkColorScheme(
            primary = colors.accentPrimary,
            onPrimary = colors.fgOnAccent,
            secondary = colors.statusInfoFg,
            background = colors.bgCanvas,
            onBackground = colors.fgPrimary,
            surface = colors.bgSurface,
            onSurface = colors.fgPrimary,
            surfaceVariant = colors.bgSurfaceRaised,
            onSurfaceVariant = colors.fgSecondary,
            outline = colors.borderControl,
            outlineVariant = colors.borderSubtle,
            error = colors.statusDangerFg,
        )
    } else {
        lightColorScheme(
            primary = colors.accentPrimary,
            onPrimary = colors.fgOnAccent,
            secondary = colors.statusInfoFg,
            background = colors.bgCanvas,
            onBackground = colors.fgPrimary,
            surface = colors.bgSurface,
            onSurface = colors.fgPrimary,
            surfaceVariant = colors.bgSurfaceRaised,
            onSurfaceVariant = colors.fgSecondary,
            outline = colors.borderControl,
            outlineVariant = colors.borderSubtle,
            error = colors.statusDangerFg,
        )
    }

/** Offline typography scale using platform stacks until font binaries arrive (`Q37`). */
private val ParlorTypography = Typography(
    titleLarge = TextStyle(
        fontFamily = FontFamily.Serif,
        fontWeight = FontWeight.SemiBold,
        fontSize = 22.sp,
        lineHeight = 28.sp,
    ),
    titleMedium = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.SemiBold,
        fontSize = 16.sp,
        lineHeight = 22.sp,
    ),
    bodyMedium = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Normal,
        fontSize = 14.sp,
        lineHeight = 20.sp,
    ),
    labelMedium = TextStyle(
        fontFamily = FontFamily.Monospace,
        fontWeight = FontWeight.Medium,
        fontSize = 12.sp,
        lineHeight = 16.sp,
        fontFeatureSettings = "tnum",
    ),
)

private val ParlorShapes = Shapes(
    extraSmall = RoundedCornerShape(4.dp),
    small = RoundedCornerShape(6.dp),
    medium = RoundedCornerShape(10.dp),
    large = RoundedCornerShape(14.dp),
)

val LocalParlorColors = staticCompositionLocalOf { ParlorDarkColors }

@Composable
fun LevisCastleTheme(
    mode: ParlorThemeMode = ParlorThemeMode.Dark,
    boardPalette: BoardPaletteChoice = BoardPaletteChoice.MatchTheme,
    content: @Composable () -> Unit,
) {
    val colors = resolveParlorColors(mode, boardPalette)
    val scheme = materialSchemeFor(colors, mode.isDark)
    CompositionLocalProvider(LocalParlorColors provides colors) {
        MaterialTheme(
            colorScheme = scheme,
            typography = ParlorTypography,
            shapes = ParlorShapes,
            content = content,
        )
    }
}
