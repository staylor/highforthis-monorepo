package com.highforthis.ui.theme

import android.content.Context
import androidx.core.content.edit
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

/** Whether the app is light or dark: as the device is, or as the reader chose. */
enum class Appearance {
    SYSTEM,
    LIGHT,
    DARK,
}

/** The reader's choice of appearance, which the theme and the settings menu both watch. */
class AppearanceStore(
    context: Context,
) {
    private val preferences = context.getSharedPreferences("settings", Context.MODE_PRIVATE)
    private val state =
        MutableStateFlow(
            Appearance.entries.firstOrNull { it.name == preferences.getString(KEY, null) } ?: Appearance.SYSTEM,
        )

    val chosen: StateFlow<Appearance> = state.asStateFlow()

    fun choose(appearance: Appearance) {
        preferences.edit { putString(KEY, appearance.name) }
        state.value = appearance
    }

    private companion object {
        const val KEY = "appearance"
    }
}
