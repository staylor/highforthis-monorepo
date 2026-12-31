package com.highforthis.auto

import android.content.Intent
import androidx.annotation.StringRes
import androidx.car.app.CarContext
import androidx.car.app.CarToast
import androidx.car.app.constraints.ConstraintManager
import androidx.core.net.toUri

private const val MIN_LIST_ITEMS = 6
private const val MAX_LIST_TEMPLATE_ITEMS = 100

/** How many rows the car shows in a list. */
internal fun CarContext.listRowLimit(): Int {
    val reported =
        try {
            getCarService(ConstraintManager::class.java).getContentLimit(ConstraintManager.CONTENT_LIMIT_TYPE_LIST)
        } catch (_: Throwable) {
            MAX_LIST_TEMPLATE_ITEMS
        }
    return reported.coerceIn(MIN_LIST_ITEMS, MAX_LIST_TEMPLATE_ITEMS)
}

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
