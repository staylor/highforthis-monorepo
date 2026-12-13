package com.highforthis.wear.ui

import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.wear.compose.material3.ColorScheme
import androidx.wear.compose.material3.MaterialTheme

object WearColors {
    val Background = Color(0xFF000000)
    val Surface = Color(0xFF1A1A1E)
    val SurfaceElevated = Color(0xFF26262C)
    val Accent = Color(0xFFFF70B7)
    val OnSurface = Color(0xFFF5F5F7)
    val OnSurfaceVariant = Color(0xFFA1A1AA)
    val Error = Color(0xFFF2B8B5)
    val ErrorContainer = Color(0xFF5A1E24)
}

private val WearColorScheme =
    ColorScheme(
        primary = WearColors.Accent,
        primaryDim = Color(0xFFE50082),
        onPrimary = Color.Black,
        primaryContainer = Color(0xFF4A1230),
        onPrimaryContainer = Color(0xFFFFD8E8),
        secondary = Color(0xFFD6B9C7),
        onSecondary = Color.Black,
        secondaryContainer = WearColors.SurfaceElevated,
        onSecondaryContainer = WearColors.OnSurface,
        background = WearColors.Background,
        onBackground = WearColors.OnSurface,
        surfaceContainerLow = Color(0xFF141418),
        surfaceContainer = WearColors.Surface,
        surfaceContainerHigh = WearColors.SurfaceElevated,
        onSurface = WearColors.OnSurface,
        onSurfaceVariant = WearColors.OnSurfaceVariant,
        outline = Color(0xFF3A3A42),
        outlineVariant = Color(0xFF28282E),
        error = WearColors.Error,
        onError = Color.Black,
        errorContainer = WearColors.ErrorContainer,
        onErrorContainer = WearColors.OnSurface,
    )

@Composable
fun HighForThisWearTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = WearColorScheme,
        content = content,
    )
}
