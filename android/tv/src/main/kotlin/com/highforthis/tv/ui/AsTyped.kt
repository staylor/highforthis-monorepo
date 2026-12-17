package com.highforthis.tv.ui

import android.text.InputType
import androidx.compose.runtime.Composable
import androidx.compose.ui.ExperimentalComposeUiApi
import androidx.compose.ui.platform.InterceptPlatformTextInput
import androidx.compose.ui.platform.PlatformTextInputInterceptor

/**
 * Has the keyboard leave what's typed into [content]'s text field alone, as a band's name is rarely a word that it
 * knows. Without this it still corrects a field whose `autoCorrectEnabled` is false: "teh" is "the" after a space.
 */
@OptIn(ExperimentalComposeUiApi::class)
@Composable
internal fun AsTyped(content: @Composable () -> Unit) {
    InterceptPlatformTextInput(interceptor = NoSuggestions, content = content)
}

@OptIn(ExperimentalComposeUiApi::class)
private val NoSuggestions =
    PlatformTextInputInterceptor { request, next ->
        next.startInputMethod { attributes ->
            request.createInputConnection(attributes).also {
                attributes.inputType = attributes.inputType or InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS
            }
        }
    }
