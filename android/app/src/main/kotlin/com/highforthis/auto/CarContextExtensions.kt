package com.highforthis.auto

import android.content.Intent
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Rect
import androidx.annotation.StringRes
import androidx.car.app.CarContext
import androidx.car.app.CarToast
import androidx.car.app.constraints.ConstraintManager
import androidx.car.app.model.CarIcon
import androidx.car.app.model.Row
import androidx.core.graphics.createBitmap
import androidx.core.graphics.drawable.IconCompat
import androidx.core.net.toUri
import com.highforthis.core.R
import com.highforthis.core.model.PLATE_EMOJI
import com.highforthis.core.model.userMessage
import kotlin.math.roundToInt

private const val MIN_LIST_ITEMS = 6
private const val MAX_LIST_TEMPLATE_ITEMS = 100

/** The size that the car library asks for in a row's small image. */
internal const val ROW_IMAGE_DP = 88

/** Translucent, so that it suits the car's light and dark styles. */
private const val ROW_IMAGE_FILL = 0x5C787880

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

/** The images of a screen's rows, by emoji, each drawn once. */
internal class EmojiIcons(
    private val carContext: CarContext,
) {
    private val icons = mutableMapOf<String, CarIcon>()

    operator fun get(emoji: String): CarIcon = icons.getOrPut(emoji) { carContext.emojiIcon(emoji) }
}

/** An emoji in a grey circle, for a row's image. A phone without that emoji draws a plate. */
private fun CarContext.emojiIcon(emoji: String): CarIcon {
    val size = (ROW_IMAGE_DP * resources.displayMetrics.density).roundToInt()
    val bitmap = createBitmap(size, size)
    val center = size / 2f
    val paint = Paint(Paint.ANTI_ALIAS_FLAG)
    val canvas = Canvas(bitmap)
    paint.color = ROW_IMAGE_FILL
    canvas.drawCircle(center, center, center, paint)
    // Opaque again, since a color emoji takes its paint's alpha.
    paint.color = Color.BLACK
    paint.textSize = size * 0.55f
    val text = if (paint.hasGlyph(emoji)) emoji else PLATE_EMOJI
    val bounds = Rect()
    paint.getTextBounds(text, 0, text.length, bounds)
    canvas.drawText(text, center - bounds.exactCenterX(), center - bounds.exactCenterY(), paint)
    return CarIcon.Builder(IconCompat.createWithBitmap(bitmap)).build()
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
