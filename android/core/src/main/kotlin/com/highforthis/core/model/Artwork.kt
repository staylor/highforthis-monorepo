package com.highforthis.core.model

import com.highforthis.api.fragment.Artwork_artwork
import com.highforthis.core.config.WebUrls
import kotlin.math.ceil
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

object Artwork {
    const val LARGEST_WIDTH = 1500

    fun sizedUrl(
        artwork: Artwork_artwork?,
        maximumWidth: Int = LARGEST_WIDTH,
    ): String? {
        if (artwork == null) return null
        return sizedUrl(
            template = artwork.url,
            width = artwork.width,
            height = artwork.height,
            maximumWidth = maximumWidth,
        )
    }

    fun sizedUrl(
        template: String?,
        width: Int?,
        height: Int?,
        maximumWidth: Int = LARGEST_WIDTH,
    ): String? {
        if (template.isNullOrEmpty() || width == null || height == null) return null
        if (width <= 0 || height <= 0 || maximumWidth <= 0) return null
        val boundedMax = min(maximumWidth, LARGEST_WIDTH)
        val longestSide = max(width, height)
        val scale = min(1.0, boundedMax.toDouble() / longestSide.toDouble())
        val scaledWidth = max(1, (width * scale).roundToInt())
        val scaledHeight = max(1, (height * scale).roundToInt())
        val resolved =
            template
                .replace("{w}", scaledWidth.toString())
                .replace("{h}", scaledHeight.toString())
        return WebUrls.parseWebUrl(resolved)
    }

    fun aspectRatio(artwork: Artwork_artwork?): Double? {
        val width = artwork?.width ?: return null
        val height = artwork.height ?: return null
        if (width <= 0 || height <= 0) return null
        return width.toDouble() / height.toDouble()
    }
}

data class ArtworkTemplate(
    val url: String,
    val width: Int,
    val height: Int,
) {
    val aspectRatio: Double
        get() = width.toDouble() / height.toDouble()

    fun fillingSquare(
        sideDp: Float,
        density: Float,
    ): String? {
        if (!sideDp.isFinite() || !density.isFinite() || sideDp <= 0f || density <= 0f || width <= 0 || height <= 0) {
            return null
        }
        val longerSide = sideDp.toDouble() * max(aspectRatio, 1.0 / aspectRatio)
        val pixels = min(ceil(longerSide * density.toDouble()).toInt(), Artwork.LARGEST_WIDTH)
        return Artwork.sizedUrl(url, width, height, maximumWidth = max(1, pixels))
    }

    fun fittingHeight(
        maxHeightDp: Float,
        density: Float,
    ): String? {
        if (!maxHeightDp.isFinite() || !density.isFinite() || maxHeightDp <= 0f || density <= 0f || width <= 0 || height <= 0) {
            return null
        }
        val longerSide = maxHeightDp.toDouble() * max(aspectRatio, 1.0)
        val pixels = min(ceil(longerSide * density.toDouble()).toInt(), Artwork.LARGEST_WIDTH)
        return Artwork.sizedUrl(url, width, height, maximumWidth = max(1, pixels))
    }

    companion object {
        fun from(artwork: Artwork_artwork?): ArtworkTemplate? {
            val url = artwork?.url?.takeIf { it.isNotEmpty() } ?: return null
            val width = artwork.width ?: return null
            val height = artwork.height ?: return null
            if (width <= 0 || height <= 0) return null
            return ArtworkTemplate(url = url, width = width, height = height)
        }
    }
}

object ImageRendition {
    /**
     * Picks the smallest rendition with `width >= targetWidth` (ignoring non-positive widths),
     * or falls back to the widest available rendition.
     */
    fun <T> best(
        items: List<T>,
        targetWidth: Int,
        widthOf: (T) -> Int,
    ): T? {
        val valid = items.filter { widthOf(it) > 0 }
        if (valid.isEmpty()) return null
        val largeEnough = valid.filter { widthOf(it) >= targetWidth }
        return if (largeEnough.isNotEmpty()) {
            largeEnough.minByOrNull(widthOf)
        } else {
            valid.maxByOrNull(widthOf)
        }
    }
}
