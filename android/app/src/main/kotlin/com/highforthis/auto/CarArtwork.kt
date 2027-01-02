package com.highforthis.auto

import android.graphics.Bitmap
import androidx.car.app.CarContext
import androidx.car.app.model.CarIcon
import androidx.core.graphics.drawable.IconCompat
import coil3.SingletonImageLoader
import coil3.request.ImageRequest
import coil3.request.SuccessResult
import coil3.request.allowHardware
import coil3.request.transformations
import coil3.size.Scale
import coil3.toBitmap
import coil3.transform.CircleCropTransformation
import com.highforthis.R as AppR
import com.highforthis.core.model.ArtworkTemplate
import kotlin.math.roundToInt

/**
 * Artists' pictures for the car's rows, drawn as circles, as the app's show rows have them. They're kept by address, so
 * every row with the same artist gets the picture as soon as it has loaded once. Use it on the main thread.
 */
internal class CarArtwork(
    private val carContext: CarContext,
    private val fetch: suspend (String) -> Bitmap? = { url -> carContext.circlePicture(url) },
) {
    private val icons = mutableMapOf<String, CarIcon>()
    private val loading = mutableSetOf<String>()

    /** A microphone in a grey circle, for an artist whose picture hasn't loaded or who has none. */
    val placeholder: CarIcon =
        CarIcon.Builder(IconCompat.createWithResource(carContext, AppR.drawable.ic_car_artist)).build()

    fun icon(artwork: ArtworkTemplate?): CarIcon = icons[url(artwork)] ?: placeholder

    /** Loads a picture unless it has loaded or is loading, and says whether there's a new one to show. */
    suspend fun load(artwork: ArtworkTemplate?): Boolean {
        val url = url(artwork) ?: return false
        if (url in icons || !loading.add(url)) return false
        try {
            val picture = fetch(url) ?: return false
            icons[url] = CarIcon.Builder(IconCompat.createWithBitmap(picture)).build()
            return true
        } finally {
            loading.remove(url)
        }
    }

    private fun url(artwork: ArtworkTemplate?): String? =
        artwork?.fillingSquare(ROW_IMAGE_DP.toFloat(), carContext.resources.displayMetrics.density)
}

internal fun CarContext.rowImageSizePx(): Int = (ROW_IMAGE_DP * resources.displayMetrics.density).roundToInt().coerceAtLeast(1)

private suspend fun CarContext.circlePicture(url: String): Bitmap? {
    val sizePx = rowImageSizePx()
    val request =
        ImageRequest
            .Builder(this)
            .data(url)
            .size(sizePx, sizePx)
            .scale(Scale.FILL)
            // The car's host is another app, which draws the picture itself.
            .allowHardware(false)
            .transformations(CircleCropTransformation())
            .build()
    return SingletonImageLoader
        .get(this)
        .execute(request)
        .takeIf { it is SuccessResult }
        ?.image
        ?.toBitmap()
}
