package com.highforthis.tv.ui

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.Saver
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import com.highforthis.core.model.CursorFeed

/**
 * The row of a screen that takes the D-pad's focus when the screen appears: the one it starts on, and after Back the
 * one that the viewer opened.
 *
 * Only the top screen is composed, so focus is lost with the screen that another replaces, and Compose focuses nothing
 * in its place until a key is pressed.
 */
@Stable
class TvScreenFocus internal constructor(
    awaited: String?,
) {
    /** The key of the row to focus as soon as it's on screen. */
    internal var awaited by mutableStateOf(awaited)
        private set

    private var opened: String? = null

    internal var isOnLoadMore = false

    /** Call when the row named [key] opens another screen. */
    fun leaveFrom(key: String) {
        opened = key
    }

    /** Moves focus to the row named [key], for a button that goes when it's selected. */
    fun moveTo(key: String) {
        awaited = key
    }

    internal fun found() {
        awaited = null
    }

    /**
     * Loads the next page of [feed]. Focus moves from the button to the first new row, since the rows push the button down
     * and the last page removes it.
     */
    suspend fun <Item> loadMore(
        feed: CursorFeed<*, Item>,
        keyOf: (Item) -> String,
    ) {
        val count = feed.items.size
        feed.loadMore()
        if (isOnLoadMore) {
            val row = feed.items.getOrNull(count) ?: feed.items.lastOrNull().takeUnless { feed.hasNextPage }
            awaited = row?.let(keyOf)
        }
    }

    internal companion object {
        val Saver: Saver<TvScreenFocus, String> =
            Saver(save = { it.opened ?: it.awaited }, restore = { TvScreenFocus(it) })
    }
}

/** [start] names the row that a new screen starts on. A tab's first screen has none: focus stays on the tab bar. */
@Composable
fun rememberTvScreenFocus(start: String? = null): TvScreenFocus = rememberSaveable(saver = TvScreenFocus.Saver) { TvScreenFocus(start) }

/** Names a focusable row of the screen, so that it can take [focus]. */
@Composable
fun Modifier.tvFocusRow(
    focus: TvScreenFocus,
    key: String,
): Modifier {
    val requester = remember { FocusRequester() }
    if (focus.awaited == key) {
        LaunchedEffect(requester) {
            // From outside the list, focusRestorer sends a request to the row that focus last left the list from. The
            // second is from inside it.
            if (requester.requestFocus() && requester.requestFocus()) focus.found()
        }
    }
    return focusRequester(requester)
}

/** For the list that holds the rows: takes [focus] itself if the awaited row is no longer in it. */
@Composable
fun Modifier.tvFocusList(focus: TvScreenFocus): Modifier {
    val requester = remember { FocusRequester() }
    LaunchedEffect(requester) {
        // The rows on screen have taken focus by the next frame.
        withFrameNanos {}
        if (focus.awaited != null) {
            focus.found()
            requester.requestFocus()
        }
    }
    return focusRequester(requester)
}
