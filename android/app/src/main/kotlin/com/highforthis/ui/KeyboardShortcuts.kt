package com.highforthis.ui

import android.content.Context
import android.view.KeyEvent
import android.view.KeyboardShortcutGroup
import android.view.KeyboardShortcutInfo
import androidx.compose.ui.unit.dp
import com.highforthis.core.R

/** What a keyboard can do from anywhere in the app. */
internal sealed interface KeyboardCommand {
    sealed interface Navigation : KeyboardCommand

    data class SelectTab(
        val tab: TopTab,
    ) : Navigation

    data object Search : Navigation

    data object Refresh : KeyboardCommand
}

private data class KeyboardShortcut(
    val command: KeyboardCommand,
    val label: Int,
    val keyCode: Int,
    val modifiers: Int,
)

/**
 * Ctrl and a number for each tab the window shows, in order, Ctrl+F for the search in any window, and Ctrl+R or F5 to
 * load what's open again.
 */
private fun shortcuts(context: Context): List<KeyboardShortcut> =
    buildList {
        val window = context.resources.configuration
        tabsIn(window.screenWidthDp.dp, window.screenHeightDp.dp).forEachIndexed { index, tab ->
            add(
                KeyboardShortcut(
                    command = KeyboardCommand.SelectTab(tab),
                    label = tab.labelRes(),
                    keyCode = KeyEvent.KEYCODE_1 + index,
                    modifiers = KeyEvent.META_CTRL_ON,
                ),
            )
        }
        add(KeyboardShortcut(KeyboardCommand.Search, R.string.search, KeyEvent.KEYCODE_F, KeyEvent.META_CTRL_ON))
        add(KeyboardShortcut(KeyboardCommand.Refresh, R.string.refresh, KeyEvent.KEYCODE_R, KeyEvent.META_CTRL_ON))
        add(KeyboardShortcut(KeyboardCommand.Refresh, R.string.refresh, KeyEvent.KEYCODE_F5, modifiers = 0))
    }

/** The command for a key that nothing on the screen had a use for, or null. Holding the key down doesn't repeat it. */
internal fun keyboardCommand(
    context: Context,
    event: KeyEvent,
): KeyboardCommand? {
    if (event.action != KeyEvent.ACTION_DOWN || event.repeatCount > 0) return null
    return shortcuts(context)
        .firstOrNull { it.keyCode == event.keyCode && event.hasModifiers(it.modifiers) }
        ?.command
}

/** The same shortcuts for the system's list of them, which Meta+/ opens. */
internal fun keyboardShortcutGroup(context: Context): KeyboardShortcutGroup =
    KeyboardShortcutGroup(
        context.getString(R.string.app_name),
        shortcuts(context).map { KeyboardShortcutInfo(context.getString(it.label), it.keyCode, it.modifiers) },
    )
