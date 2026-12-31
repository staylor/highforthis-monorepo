package com.highforthis.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import com.highforthis.core.R

object HighForThisColors {
    val AccentLight = Color(0xFFE50082)
    val AccentDark = Color(0xFFFF70B7)
    val VideoPlayBadge = Color(0xE6E50082)
}

private val LightColorScheme =
    lightColorScheme(
        primary = HighForThisColors.AccentLight,
        onPrimary = Color.White,
        primaryContainer = Color(0xFFFFD9E7),
        onPrimaryContainer = Color(0xFF3E001F),
        secondary = Color(0xFF6B5760),
        onSecondary = Color.White,
        secondaryContainer = Color(0xFFF5DCE6),
        onSecondaryContainer = Color(0xFF25161D),
        background = Color(0xFFFFFFFF),
        onBackground = Color(0xFF141214),
        surface = Color(0xFFFFFFFF),
        onSurface = Color(0xFF141214),
        surfaceVariant = Color(0xFFF3EFF2),
        onSurfaceVariant = Color(0xFF564F54),
        surfaceContainerLowest = Color(0xFFFFFFFF),
        surfaceContainerLow = Color(0xFFF8F5F7),
        surfaceContainer = Color(0xFFF3EFF2),
        surfaceContainerHigh = Color(0xFFEDE8EC),
        surfaceContainerHighest = Color(0xFFE7E1E6),
        outline = Color(0xFF83787E),
        outlineVariant = Color(0xFFD9CFD5),
        error = Color(0xFFB3261E),
        onError = Color.White,
    )

private val DarkColorScheme =
    darkColorScheme(
        primary = HighForThisColors.AccentDark,
        onPrimary = Color.Black,
        primaryContainer = Color(0xFF630037),
        onPrimaryContainer = Color(0xFFFFD9E7),
        secondary = Color(0xFFD8BFC9),
        onSecondary = Color(0xFF3B2B32),
        secondaryContainer = Color(0xFF524049),
        onSecondaryContainer = Color(0xFFF5DCE6),
        background = Color(0xFF0E0D0F),
        onBackground = Color(0xFFF2EDF0),
        surface = Color(0xFF0E0D0F),
        onSurface = Color(0xFFF2EDF0),
        surfaceVariant = Color(0xFF221F22),
        onSurfaceVariant = Color(0xFFC9BFC5),
        surfaceContainerLowest = Color(0xFF0A090B),
        surfaceContainerLow = Color(0xFF161417),
        surfaceContainer = Color(0xFF1C1A1D),
        surfaceContainerHigh = Color(0xFF262327),
        surfaceContainerHighest = Color(0xFF312D32),
        outline = Color(0xFF93888F),
        outlineVariant = Color(0xFF3E383C),
        error = Color(0xFFF2B8B5),
        onError = Color(0xFF601410),
    )

/** The website's title type. It's drawn in capitals alone, so its text needs none made for it. */
private val BungeeShade = FontFamily(Font(R.font.bungee_shade))

object EditorialTypography {
    /** The title a section opens with, as on the website. A bar's gets smaller where it doesn't fit. */
    val DisplayTitle =
        TextStyle(
            fontFamily = BungeeShade,
            fontSize = 26.sp,
            lineHeight = 1.em,
        )

    val Eyebrow =
        TextStyle(
            fontSize = 12.sp,
            lineHeight = 16.sp,
            fontWeight = FontWeight.Bold,
            letterSpacing = 1.sp,
        )

    val DetailTitle =
        TextStyle(
            fontSize = 28.sp,
            lineHeight = 32.sp,
            fontWeight = FontWeight.Black,
            letterSpacing = (-0.25).sp,
        )

    val SectionHeading =
        TextStyle(
            fontSize = 20.sp,
            lineHeight = 24.sp,
            fontWeight = FontWeight.Black,
        )

    val RuledTitle =
        TextStyle(
            fontSize = 22.sp,
            lineHeight = 28.sp,
            fontWeight = FontWeight.Bold,
        )

    val StatsTier =
        TextStyle(
            fontSize = 12.sp,
            lineHeight = 16.sp,
            fontWeight = FontWeight.Black,
            letterSpacing = 3.sp,
        )
}

@Composable
fun HighForThisTheme(
    darkTheme: Boolean = isSystemInDarkTheme(),
    content: @Composable () -> Unit,
) {
    val colorScheme = if (darkTheme) DarkColorScheme else LightColorScheme
    MaterialTheme(
        colorScheme = colorScheme,
        typography = Typography(),
        content = content,
    )
}
