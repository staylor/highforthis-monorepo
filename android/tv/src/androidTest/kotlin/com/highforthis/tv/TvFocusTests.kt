package com.highforthis.tv

import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.test.assertIsFocused
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.unit.dp
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.tv.material3.Text
import com.highforthis.tv.ui.TvPlatter
import com.highforthis.tv.ui.rememberTvScreenFocus
import com.highforthis.tv.ui.tvFocusList
import com.highforthis.tv.ui.tvFocusRow
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class TvFocusTests {
    @get:Rule
    val composeRule = createComposeRule()

    private fun showRows(start: String) {
        composeRule.setContent {
            val focus = rememberTvScreenFocus(start = start)
            LazyColumn(modifier = Modifier.size(400.dp).tvFocusList(focus)) {
                items(items = listOf("one", "two", "three"), key = { it }) { row ->
                    TvPlatter(onClick = {}, modifier = Modifier.tvFocusRow(focus, row).testTag(row)) {
                        Text(text = row)
                    }
                }
            }
        }
    }

    @Test
    fun theAwaitedRowTakesFocus() {
        showRows(start = "two")
        composeRule.onNodeWithTag("two").assertIsFocused()
    }

    /** As after a list that was saved with the app comes back with its first page alone. */
    @Test
    fun theListTakesFocusWhenTheAwaitedRowIsGone() {
        showRows(start = "gone")
        composeRule.onNodeWithTag("one").assertIsFocused()
    }
}
