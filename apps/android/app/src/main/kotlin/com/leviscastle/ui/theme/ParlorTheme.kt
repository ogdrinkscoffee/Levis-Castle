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
 * Semantic parlor tokens synced 1:1 with `design-tokens.tokens.json` (W3C 2025.10).
 *
 * - Default theme: `ParlorDark` (warm espresso, walnut, brushed brass).
 * - Accessible light theme: `ParlorLight` (parchment, alabaster, darkened brass).
 * - `borderControl` is strictly WCAG 2.2 SC 1.4.11 non-text UI border chrome (`4.19:1` dark /
 *   `4.38:1` light) and must never be used as foreground text. All text tokens verify >= 5.76:1.
 * - Zero Google Fonts CDN calls; system fallbacks remain active while binary font files are
 *   `Blocked (Manual)` per Phase 2 Q37.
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
    statusInfoFg = Color(0xFF1E5278),
    statusSuccessFg = Color(0xFF1F5D3A),
    statusWarnFg = Color(0xFF7A4F0A),
    statusDangerFg = Color(0xFF8F271E),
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

enum class ParlorThemeMode {
    Dark,
    Light;

    fun toggle(): ParlorThemeMode = if (this == Dark) Light else Dark
}

private val ParlorDarkScheme: ColorScheme = darkColorScheme(
    primary = ParlorDarkColors.accentPrimary,
    onPrimary = ParlorDarkColors.fgOnAccent,
    secondary = ParlorDarkColors.statusInfoFg,
    background = ParlorDarkColors.bgCanvas,
    onBackground = ParlorDarkColors.fgPrimary,
    surface = ParlorDarkColors.bgSurface,
    onSurface = ParlorDarkColors.fgPrimary,
    surfaceVariant = ParlorDarkColors.bgSurfaceRaised,
    onSurfaceVariant = ParlorDarkColors.fgSecondary,
    outline = ParlorDarkColors.borderControl,
    outlineVariant = ParlorDarkColors.borderSubtle,
    error = ParlorDarkColors.statusDangerFg,
)

private val ParlorLightScheme: ColorScheme = lightColorScheme(
    primary = ParlorLightColors.accentPrimary,
    onPrimary = ParlorLightColors.fgOnAccent,
    secondary = ParlorLightColors.statusInfoFg,
    background = ParlorLightColors.bgCanvas,
    onBackground = ParlorLightColors.fgPrimary,
    surface = ParlorLightColors.bgSurface,
    onSurface = ParlorLightColors.fgPrimary,
    surfaceVariant = ParlorLightColors.bgSurfaceRaised,
    onSurfaceVariant = ParlorLightColors.fgSecondary,
    outline = ParlorLightColors.borderControl,
    outlineVariant = ParlorLightColors.borderSubtle,
    error = ParlorLightColors.statusDangerFg,
)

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
    content: @Composable () -> Unit,
) {
    val colors = if (mode == ParlorThemeMode.Dark) ParlorDarkColors else ParlorLightColors
    val scheme = if (mode == ParlorThemeMode.Dark) ParlorDarkScheme else ParlorLightScheme
    CompositionLocalProvider(LocalParlorColors provides colors) {
        MaterialTheme(
            colorScheme = scheme,
            typography = ParlorTypography,
            shapes = ParlorShapes,
            content = content,
        )
    }
}
