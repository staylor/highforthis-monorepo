package com.highforthis.core.model

import android.content.res.Resources
import com.highforthis.core.R
import com.highforthis.core.api.MissingDataException

/** Unknown failures use the screen's translated fallback. Server messages are for diagnostics. */
internal fun Throwable.messageResource(): Int? =
    when (this) {
        is PaginationException -> R.string.could_not_load_next_page
        is MissingDataException -> R.string.missing_data
        else -> null
    }

fun Throwable.userMessage(resources: Resources): String? = messageResource()?.let(resources::getString)
