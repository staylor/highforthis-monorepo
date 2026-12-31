package com.highforthis.tv.ui

import androidx.compose.material3.MaterialTheme as M3MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import androidx.tv.material3.LocalContentColor
import androidx.tv.material3.MaterialTheme as TvMaterialTheme
import androidx.tv.material3.darkColorScheme as tvDarkColorScheme
import com.highforthis.core.R

object TvColors {
    val Accent = Color(0xFFFF70B7)
    val Background = Color(0xFF0E0D0F)
    val Surface = Color(0xFF18161A)
    val SurfaceFocused = Color(0xFF2B252C)
    val OnSurface = Color(0xFFF2EDF0)
    val OnSurfaceVariant = Color(0xFFC9BFC5)
    val Error = Color(0xFFF2B8B5)
    val ErrorContainer = Color(0xFF5C1513)
}

/** The website's title type. It's drawn in capitals alone, so its text needs none made for it. */
private val BungeeShade = FontFamily(Font(R.font.bungee_shade))

object TvTypography {
    /** The title a section opens with, as on the website. */
    val DisplayTitle =
        TextStyle(
            fontFamily = BungeeShade,
            fontSize = 40.sp,
            lineHeight = 1.em,
        )

    val Eyebrow =
        TextStyle(
            fontSize = 14.sp,
            lineHeight = 18.sp,
            fontWeight = FontWeight.Bold,
            letterSpacing = 1.2.sp,
        )

    val DetailTitle =
        TextStyle(
            fontSize = 36.sp,
            lineHeight = 42.sp,
            fontWeight = FontWeight.Black,
        )

    val SectionHeading =
        TextStyle(
            fontSize = 24.sp,
            lineHeight = 28.sp,
            fontWeight = FontWeight.Black,
        )

    val RuledTitle =
        TextStyle(
            fontSize = 26.sp,
            lineHeight = 32.sp,
            fontWeight = FontWeight.Bold,
        )

    val StatsTier =
        TextStyle(
            fontSize = 14.sp,
            lineHeight = 18.sp,
            fontWeight = FontWeight.Black,
            letterSpacing = 3.sp,
        )
}

private val M3TvDarkScheme =
    darkColorScheme(
        primary = TvColors.Accent,
        onPrimary = Color.Black,
        background = TvColors.Background,
        onBackground = TvColors.OnSurface,
        surface = TvColors.Background,
        onSurface = TvColors.OnSurface,
        surfaceVariant = TvColors.Surface,
        onSurfaceVariant = TvColors.OnSurfaceVariant,
        surfaceContainer = TvColors.Surface,
        surfaceContainerHigh = TvColors.SurfaceFocused,
        error = TvColors.Error,
        errorContainer = TvColors.ErrorContainer,
        onErrorContainer = TvColors.OnSurface,
    )

private val TvDarkScheme =
    tvDarkColorScheme(
        primary = TvColors.Accent,
        onPrimary = Color.Black,
        background = TvColors.Background,
        onBackground = TvColors.OnSurface,
        surface = TvColors.Surface,
        onSurface = TvColors.OnSurface,
        surfaceVariant = TvColors.SurfaceFocused,
        onSurfaceVariant = TvColors.OnSurfaceVariant,
        error = TvColors.Error,
    )

@Composable
fun HighForThisTvTheme(content: @Composable () -> Unit) {
    M3MaterialTheme(colorScheme = M3TvDarkScheme) {
        TvMaterialTheme(colorScheme = TvDarkScheme) {
            // Text that isn't in a button, a row or a tab is black until something gives it a color.
            CompositionLocalProvider(LocalContentColor provides TvColors.OnSurface, content = content)
        }
    }
}
