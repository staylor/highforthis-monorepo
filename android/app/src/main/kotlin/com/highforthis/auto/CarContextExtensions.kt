package com.highforthis.auto

import android.content.Intent
import androidx.annotation.StringRes
import androidx.car.app.CarContext
import androidx.car.app.CarToast
import androidx.car.app.constraints.ConstraintManager
import androidx.car.app.model.Row
import androidx.core.net.toUri
import com.highforthis.core.R
import com.highforthis.core.model.userMessage

private const val MIN_LIST_ITEMS = 6
private const val MAX_LIST_TEMPLATE_ITEMS = 100

/** How many rows the car shows in a list. */
internal fun CarContext.listRowLimit(): Int {
    val reported =
        try {
            getCarService(ConstraintManager::class.java).getContentLimit(ConstraintManager.CONTENT_LIMIT_TYPE_LIST)
        } catch (_: Exception) {
            MIN_LIST_ITEMS
        }
    return reported.coerceIn(MIN_LIST_ITEMS, MAX_LIST_TEMPLATE_ITEMS)
}

/** Says that a list couldn't load, or load again, and tries once more when tapped. */
internal fun CarContext.tryAgainRow(
    error: Throwable,
    onRetry: () -> Unit,
): Row =
    Row
        .Builder()
        .setTitle(getString(R.string.try_again))
        .addText(error.userMessage(resources) ?: getString(R.string.could_not_load))
        .setOnClickListener(onRetry)
        .build()

/** Opens driving directions in the car's navigation app, or says [failure] when it can't. */
internal fun CarContext.openDirections(
    navUri: String,
    @StringRes failure: Int,
) {
    try {
        startCarApp(Intent(CarContext.ACTION_NAVIGATE, navUri.toUri()))
    } catch (_: Throwable) {
        CarToast.makeText(this, getString(failure), CarToast.LENGTH_SHORT).show()
    }
}
