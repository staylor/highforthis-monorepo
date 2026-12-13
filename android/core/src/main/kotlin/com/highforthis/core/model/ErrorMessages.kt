package com.highforthis.core.model

import android.content.res.Resources
import com.highforthis.core.R
import com.highforthis.core.api.MissingDataException

/**
 * What to tell someone about this error: one of the app's strings for an error the app raises
 * itself, and otherwise what the error says about itself, if anything.
 */
fun Throwable.userMessage(resources: Resources): String? =
    when (this) {
        is PaginationException -> resources.getString(R.string.could_not_load_next_page)
        is MissingDataException -> resources.getString(R.string.missing_data)
        else -> localizedMessage?.takeIf { it.isNotBlank() }
    }
