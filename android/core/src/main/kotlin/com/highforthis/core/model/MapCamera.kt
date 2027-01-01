package com.highforthis.core.model

import kotlin.math.PI
import kotlin.math.atan
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.ln
import kotlin.math.log2
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.sin
import kotlin.math.sinh

// Where a map opens, worked out as the website's does (shared/src/areas.ts).

/** Somewhere on a map. */
data class MapPoint(
    val latitude: Double,
    val longitude: Double,
) {
    companion object {
        fun of(
            latitude: Double?,
            longitude: Double?,
        ): MapPoint? =
            if (latitude != null && longitude != null && Directions.hasValidCoordinates(latitude, longitude)) {
                MapPoint(latitude, longitude)
            } else {
                null
            }
    }
}

data class MapBounds(
    val west: Double,
    val south: Double,
    val east: Double,
    val north: Double,
) {
    companion object {
        /** How much is in view at first, in kilometers each way: a city, not all around it. */
        private const val IN_VIEW = 25.0
        private const val KM_PER_DEGREE = 111.0

        /**
         * The bounds of the points around the one with the most others near it. A single point far from the rest
         * would otherwise have the map so far out that all the others are one pin.
         */
        fun around(points: List<MapPoint>): MapBounds? {
            val busiest =
                points
                    .map { point -> points.filter { distance(point, it) <= IN_VIEW } }
                    .maxByOrNull { it.size }
                    ?: return null
            return enclosing(busiest)
        }

        /** A fixed map needs all its points in the frame, even a lone place far from the others. */
        fun enclosing(points: List<MapPoint>): MapBounds? {
            if (points.isEmpty()) return null
            return MapBounds(
                west = points.minOf { it.longitude },
                south = points.minOf { it.latitude },
                east = points.maxOf { it.longitude },
                north = points.maxOf { it.latitude },
            )
        }

        /** How far apart two points are, near enough: the ground is flat at this distance. */
        private fun distance(
            a: MapPoint,
            b: MapPoint,
        ): Double {
            val middle = Math.toRadians((a.latitude + b.latitude) / 2)
            return KM_PER_DEGREE * hypot(a.latitude - b.latitude, (a.longitude - b.longitude) * cos(middle))
        }
    }
}

/** Where a map is looked at from. [zoom] is MapLibre's, which has the world 512 dp wide at 0. */
data class MapCamera(
    val center: MapPoint,
    val zoom: Double,
) {
    companion object {
        private const val WORLD = 512.0

        /** As close as a map of many places opens. */
        const val MAX_ZOOM = 13.0

        /**
         * Room around the middles of the pins: at the sides for half of a place's name, above for half of a pin, and
         * below for a name and the map's credits.
         */
        private const val MARGIN_SIDE = 44.0
        private const val MARGIN_TOP = 40.0
        private const val MARGIN_BOTTOM = 72.0

        /** Where to look from to have all of [bounds] in a map of this size, in dp, and no closer than [maxZoom]. */
        fun showing(
            bounds: MapBounds,
            width: Double,
            height: Double,
            maxZoom: Double = MAX_ZOOM,
        ): MapCamera {
            val top = mercatorY(bounds.north)
            val bottom = mercatorY(bounds.south)
            // Dividing by the nothing between a single place's edges leaves it to the furthest zoom in.
            val zoom =
                minOf(
                    maxZoom,
                    zoomToFit(maxZoom, room = width - MARGIN_SIDE * 2, share = (bounds.east - bounds.west) / 360),
                    zoomToFit(maxZoom, room = height - MARGIN_TOP - MARGIN_BOTTOM, share = bottom - top),
                )
            val lower = (MARGIN_BOTTOM - MARGIN_TOP) / 2 / (WORLD * 2.0.pow(zoom))
            return MapCamera(
                center =
                    MapPoint(
                        latitude = latitudeAt((top + bottom) / 2 + lower),
                        longitude = (bounds.west + bounds.east) / 2,
                    ),
                zoom = zoom,
            )
        }

        /** The zoom at which a [share] of the world takes up all the [room], however little there is. */
        private fun zoomToFit(
            maxZoom: Double,
            room: Double,
            share: Double,
        ): Double = max(0.0, min(maxZoom, log2(max(1.0, room) / (share * WORLD))))

        /** How far down the world a latitude is, from 0 to 1. */
        private fun mercatorY(latitude: Double): Double {
            val sin = sin(Math.toRadians(latitude.coerceIn(-MAX_MERCATOR_LATITUDE, MAX_MERCATOR_LATITUDE)))
            return 0.5 - ln((1 + sin) / (1 - sin)) / (4 * PI)
        }

        private const val MAX_MERCATOR_LATITUDE = 85.05112878

        private fun latitudeAt(y: Double): Double = Math.toDegrees(atan(sinh(PI * (1 - 2 * y))))
    }
}
