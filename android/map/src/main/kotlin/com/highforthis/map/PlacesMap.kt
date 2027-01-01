package com.highforthis.map

import android.annotation.SuppressLint
import android.content.ComponentCallbacks2
import android.content.Context
import android.content.res.Configuration
import android.graphics.RectF
import android.view.MotionEvent
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.LifecycleOwner
import androidx.lifecycle.compose.LocalLifecycleOwner
import com.highforthis.core.R
import com.highforthis.core.fixtures.UITestFixtures
import com.highforthis.core.model.Establishment
import com.highforthis.core.model.MapBounds
import com.highforthis.core.model.MapCamera
import org.maplibre.android.MapLibre
import org.maplibre.android.camera.CameraPosition
import org.maplibre.android.camera.CameraUpdateFactory
import org.maplibre.android.geometry.LatLng
import org.maplibre.android.maps.MapLibreMap
import org.maplibre.android.maps.MapLibreMapOptions
import org.maplibre.android.maps.MapView
import org.maplibre.android.maps.Style
import org.maplibre.android.style.expressions.Expression
import org.maplibre.android.style.layers.CircleLayer
import org.maplibre.android.style.layers.PropertyFactory
import org.maplibre.android.style.layers.SymbolLayer
import org.maplibre.android.style.sources.GeoJsonOptions
import org.maplibre.android.style.sources.GeoJsonSource
import org.maplibre.geojson.Feature
import org.maplibre.geojson.FeatureCollection
import org.maplibre.geojson.Point

/**
 * A map of the places, each a pin that opens it. Those at one spot are always one pin, which opens them all. Nothing is
 * drawn when none of them is on the map. A screen reader gets the map's name alone: the list has the same places.
 *
 * Without [onOpenPlaces] the map can't be moved and never has focus, for a TV, whose remote would have to go through it
 * to leave it. Without a [height] it's as tall as it can be. It opens no closer than [maxZoom], and says whose streets
 * are on it with [credits], in a corner.
 *
 * [retryKey] is anything that changes when the places are loaded again, which gives a map that failed another go.
 */
@Composable
fun PlacesMap(
    places: List<Establishment>,
    credits: @Composable () -> Unit,
    failureMessage: String,
    modifier: Modifier = Modifier,
    height: Dp? = null,
    onOpenPlaces: ((List<Establishment>) -> Unit)? = null,
    maxZoom: Double = MapCamera.MAX_ZOOM,
    retryKey: Any? = null,
) {
    val located = remember(places) { places.filter { it.point != null } }
    val isStill = onOpenPlaces == null
    val bounds =
        remember(located, isStill) {
            val points = located.mapNotNull { it.point }
            if (isStill) MapBounds.enclosing(points) else MapBounds.around(points)
        } ?: return
    val dark = MaterialTheme.colorScheme.surface.luminance() < 0.5f
    var failed by remember(dark, retryKey) { mutableStateOf(false) }

    if (failed) {
        Text(
            text = failureMessage,
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = modifier.testTag("places-map-failed"),
        )
        return
    }

    val shape = RoundedCornerShape(16.dp)
    Box(
        modifier =
            modifier
                .fillMaxWidth()
                .then(if (height == null) Modifier.fillMaxHeight() else Modifier.height(height))
                .clip(shape)
                .background(MaterialTheme.colorScheme.surfaceContainer)
                .border(1.dp, MaterialTheme.colorScheme.outlineVariant, shape),
    ) {
        BoxWithConstraints(modifier = Modifier.fillMaxSize()) {
            MapPins(
                places = located,
                start =
                    remember(
                        bounds,
                        maxWidth,
                        maxHeight,
                        maxZoom,
                    ) { MapCamera.showing(bounds, maxWidth.value.toDouble(), maxHeight.value.toDouble(), maxZoom) },
                dark = dark,
                onOpenPlaces = onOpenPlaces,
                onFail = { failed = true },
                modifier = Modifier.fillMaxSize().padding(1.dp).testTag("places-map"),
            )
        }
        Box(modifier = Modifier.align(Alignment.BottomEnd)) { credits() }
    }
}

@Composable
private fun MapPins(
    places: List<Establishment>,
    start: MapCamera,
    dark: Boolean,
    onOpenPlaces: ((List<Establishment>) -> Unit)?,
    onFail: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val context = LocalContext.current
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    val label = stringResource(R.string.places_map)
    val ids = remember(places) { places.map { it.id } }
    val isStill = onOpenPlaces == null

    // Where the reader left the map, for when the screen comes back. Other places start somewhere else.
    var left by rememberSaveable(ids) { mutableStateOf<CameraPosition?>(null) }
    val map = remember(context, lifecycle, isStill) { PinnedMap(context, left ?: start.toPosition(), isStill) }

    SideEffect {
        map.view.contentDescription = label
        map.onOpen = { opened -> places.filter { it.id in opened }.takeIf { it.isNotEmpty() }?.let { onOpenPlaces?.invoke(it) } }
        map.onFail = onFail
        map.onMove = { left = it }
        map.setDark(dark)
        map.show(places, ids, left ?: start.toPosition())
    }
    DisposableEffect(map, lifecycle) {
        // An observer is told of everything that has happened to the screen so far.
        lifecycle.addObserver(map)
        context.registerComponentCallbacks(map)
        onDispose {
            context.unregisterComponentCallbacks(map)
            lifecycle.removeObserver(map)
            map.close()
        }
    }
    // Another map brings another view.
    key(map) { AndroidView(factory = { map.view }, modifier = modifier) }
}

private fun MapCamera.toPosition(): CameraPosition =
    CameraPosition
        .Builder()
        .target(LatLng(center.latitude, center.longitude))
        .zoom(zoom)
        .build()

/** MapLibre's view with the places as pins, which the screen it is on starts and stops. */
private class PinnedMap(
    context: Context,
    start: CameraPosition,
    private val isStill: Boolean,
) : LifecycleEventObserver,
    ComponentCallbacks2 {
    var onOpen: (Set<String>) -> Unit = {}
    var onFail: () -> Unit = {}
    var onMove: (CameraPosition) -> Unit = {}

    val view: MapView

    private var map: MapLibreMap? = null
    private var style: Style? = null
    private var dark: Boolean? = null
    private var shownPlaces: List<Establishment>? = null
    private var shownIds: List<String>? = null
    private var lastCamera = start
    private var pendingCamera: CameraPosition? = null
    private var pins = FeatureCollection.fromFeatures(emptyList())
    private var isStarted = false
    private var isResumed = false
    private var isClosed = false

    init {
        MapLibre.getInstance(context.applicationContext)
        // The UI tests make no requests. Null leaves it to the device.
        MapLibre.setConnected(if (UITestFixtures.isEnabled) false else null)
        val options =
            MapLibreMapOptions
                .createFromAttributes(context)
                .camera(start)
                .maxZoomPreference(MAX_ZOOM)
                // A surface of its own wouldn't be clipped, or slide and fade with the screen.
                .textureMode(true)
                .scrollGesturesEnabled(!isStill)
                .zoomGesturesEnabled(!isStill)
                .rotateGesturesEnabled(false)
                .tiltGesturesEnabled(false)
                .compassEnabled(false)
                .logoEnabled(false)
                // PlacesMap has the credits in words.
                .attributionEnabled(false)
        view = if (isStill) StillMapView(context, options) else TouchableMapView(context, options)
        view.onCreate(null)
        view.addOnDidFailLoadingMapListener { if (!isClosed && style == null) onFail() }
        view.getMapAsync { ready ->
            if (isClosed) return@getMapAsync
            map = ready
            pendingCamera?.let {
                ready.moveCamera(CameraUpdateFactory.newCameraPosition(it))
                pendingCamera = null
            }
            if (!isStill) {
                ready.addOnMapClickListener(::open)
                ready.addOnCameraIdleListener { if (!isClosed) onMove(ready.cameraPosition) }
            }
            loadStyle()
        }
    }

    fun setDark(isDark: Boolean) {
        if (dark == isDark) return
        dark = isDark
        loadStyle()
    }

    /** A fixed map follows its bounds. On a movable map, keep the reader’s camera until the list changes. */
    fun show(
        places: List<Establishment>,
        ids: List<String>,
        from: CameraPosition,
    ) {
        val move = if (isStill) lastCamera != from else shownIds != null && shownIds != ids
        if (move) {
            lastCamera = from
            val ready = map
            if (ready != null) {
                ready.moveCamera(CameraUpdateFactory.newCameraPosition(from))
            } else {
                pendingCamera = from
            }
        }
        if (shownPlaces == places) return
        shownPlaces = places
        shownIds = ids
        pins =
            FeatureCollection.fromFeatures(
                places.mapNotNull { place ->
                    place.point?.let { point ->
                        Feature.fromGeometry(Point.fromLngLat(point.longitude, point.latitude)).apply {
                            addStringProperty(ID, place.id)
                            addStringProperty(NAME, place.title)
                        }
                    }
                },
            )
        style?.getSourceAs<GeoJsonSource>(SOURCE)?.setGeoJson(pins)
    }

    private fun loadStyle() {
        val map = map ?: return
        val isDark = dark ?: return
        style = null
        val builder =
            if (UITestFixtures.isEnabled) {
                Style.Builder().fromJson(EMPTY_STYLE)
            } else {
                Style.Builder().fromUri("$STYLES/${if (isDark) "dark" else "positron"}")
            }
        map.setStyle(builder) { loaded ->
            if (isClosed) return@setStyle
            style = loaded
            addPins(loaded, isDark)
        }
    }

    /** The website's pins (shared/src/shows-map.ts). A style brings its own layers, so they go on after each. */
    private fun addPins(
        style: Style,
        isDark: Boolean,
    ) {
        style.addSource(
            GeoJsonSource(
                SOURCE,
                pins,
                GeoJsonOptions()
                    .withCluster(true)
                    .withClusterRadius(CLUSTER_RADIUS)
                    .withClusterMaxZoom(CLUSTER_MAX_ZOOM)
                    .withMaxZoom(CLUSTER_MAX_ZOOM + 1),
            ),
        )
        val count = Expression.coalesce(Expression.get(COUNT), Expression.literal(1))
        val edge = if (isDark) "#0a0a0a" else "#ffffff"
        style.addLayer(
            CircleLayer(PINS, SOURCE).withProperties(
                PropertyFactory.circleColor(PINK),
                PropertyFactory.circleRadius(
                    Expression.interpolate(
                        Expression.linear(),
                        Expression.sqrt(count),
                        Expression.stop(1, PIN_RADIUS),
                        Expression.stop(10, 28),
                    ),
                ),
                PropertyFactory.circleStrokeColor(edge),
                PropertyFactory.circleStrokeWidth(2f),
            ),
        )
        // The UI tests' style has no letters to write with.
        if (UITestFixtures.isEnabled) return
        style.addLayer(
            SymbolLayer("place-names", SOURCE)
                .withFilter(Expression.not(Expression.has(COUNT)))
                .withProperties(
                    PropertyFactory.textField(Expression.get(NAME)),
                    PropertyFactory.textFont(arrayOf(FONT)),
                    PropertyFactory.textSize(12f),
                    PropertyFactory.textAnchor("top"),
                    PropertyFactory.textOffset(arrayOf(0f, 1.5f)),
                    PropertyFactory.textMaxWidth(7f),
                    PropertyFactory.textColor(if (isDark) "#ffffff" else "#171717"),
                    PropertyFactory.textHaloColor(edge),
                    PropertyFactory.textHaloWidth(1.5f),
                ),
        )
        style.addLayer(
            SymbolLayer("place-counts", SOURCE)
                .withFilter(Expression.has(COUNT))
                .withProperties(
                    PropertyFactory.textField(Expression.toString(Expression.get(COUNT))),
                    PropertyFactory.textFont(arrayOf(FONT)),
                    PropertyFactory.textSize(13f),
                    PropertyFactory.textAllowOverlap(true),
                    PropertyFactory.textColor("#ffffff"),
                ),
        )
    }

    /** Opens the pin under a finger, or goes closer to one that is several places if that takes them apart. */
    private fun open(at: LatLng): Boolean {
        val map = map ?: return false
        val touch = map.projection.toScreenLocation(at)
        val slop = TOUCH_SLOP * view.resources.displayMetrics.density
        val area = RectF(touch.x - slop, touch.y - slop, touch.x + slop, touch.y + slop)
        val (pin, center) =
            map
                .queryRenderedFeatures(area, PINS)
                .mapNotNull { pin -> (pin.geometry() as? Point)?.let { pin to LatLng(it.latitude(), it.longitude()) } }
                .minByOrNull { (_, center) -> center.distanceTo(at) }
                ?: return false
        if (pin.hasProperty(COUNT)) {
            val source = style?.getSourceAs<GeoJsonSource>(SOURCE) ?: return false
            val zoom = source.getClusterExpansionZoom(pin)
            if (zoom <= CLUSTER_MAX_ZOOM) {
                map.animateCamera(CameraUpdateFactory.newLatLngZoom(center, zoom + 0.5))
            } else {
                val count = pin.getNumberProperty(COUNT)?.toLong() ?: return false
                val together = source.getClusterLeaves(pin, count, 0)
                onOpen(
                    together
                        .features()
                        .orEmpty()
                        .mapNotNull { it.getStringProperty(ID) }
                        .toSet(),
                )
            }
        } else {
            val id = pin.getStringProperty(ID) ?: return false
            onOpen(setOf(id))
        }
        return true
    }

    override fun onStateChanged(
        source: LifecycleOwner,
        event: Lifecycle.Event,
    ) {
        when (event) {
            Lifecycle.Event.ON_START -> start()
            Lifecycle.Event.ON_RESUME -> resume()
            Lifecycle.Event.ON_PAUSE -> pause()
            Lifecycle.Event.ON_STOP -> stop()
            else -> Unit
        }
    }

    private fun start() {
        if (isStarted) return
        isStarted = true
        view.onStart()
    }

    private fun resume() {
        if (isResumed) return
        isResumed = true
        view.onResume()
    }

    private fun pause() {
        if (!isResumed) return
        isResumed = false
        view.onPause()
    }

    private fun stop() {
        if (!isStarted) return
        isStarted = false
        view.onStop()
    }

    /** Ends the map. A screen can leave without having been stopped, so whatever hasn't happened yet does now. */
    fun close() {
        if (isClosed) return
        isClosed = true
        pause()
        stop()
        view.onDestroy()
        map = null
        style = null
    }

    override fun onTrimMemory(level: Int) {
        if (level >= ComponentCallbacks2.TRIM_MEMORY_BACKGROUND && !isClosed) view.onLowMemory()
    }

    override fun onConfigurationChanged(newConfig: Configuration) = Unit

    @Deprecated("Android calls onTrimMemory instead")
    override fun onLowMemory() = Unit

    private companion object {
        const val STYLES = "https://tiles.openfreemap.org/styles"
        const val EMPTY_STYLE =
            """{"version":8,"sources":{},"layers":[{"id":"background","type":"background","paint":{"background-color":"#d9cfd5"}}]}"""
        const val SOURCE = "places"
        const val PINS = "place-pins"
        const val ID = "id"
        const val NAME = "name"

        /** How many places are in a pin, which MapLibre gives to those that are several. */
        const val COUNT = "point_count"
        const val FONT = "Noto Sans Bold"
        const val PINK = "#c20070"
        const val PIN_RADIUS = 13
        const val CLUSTER_RADIUS = 40

        /** Pins that overlap are one however close the map is, since some places are at the same spot. */
        const val CLUSTER_MAX_ZOOM = 18
        const val MAX_ZOOM = CLUSTER_MAX_ZOOM + 0.9

        /** What a finger can miss the middle of a pin by, in dp: half of a button's 48. */
        const val TOUCH_SLOP = 24 - PIN_RADIUS
    }
}

/** Keeps the list that the map is in from taking a finger that moves the map. */
@SuppressLint("ViewConstructor")
private class TouchableMapView(
    context: Context,
    options: MapLibreMapOptions,
) : MapView(context, options) {
    override fun dispatchTouchEvent(event: MotionEvent): Boolean {
        if (event.actionMasked == MotionEvent.ACTION_DOWN) parent?.requestDisallowInterceptTouchEvent(true)
        return super.dispatchTouchEvent(event)
    }
}

/**
 * Never takes focus, clicks, or touch/motion events, which MapLibre's view otherwise enables as it starts so it can be
 * moved with a D-pad or pointer.
 */
@SuppressLint("ViewConstructor")
private class StillMapView(
    context: Context,
    options: MapLibreMapOptions,
) : MapView(context, options) {
    init {
        descendantFocusability = FOCUS_BLOCK_DESCENDANTS
    }

    override fun setFocusable(focusable: Int) = super.setFocusable(NOT_FOCUSABLE)

    override fun setFocusableInTouchMode(focusableInTouchMode: Boolean) = super.setFocusableInTouchMode(false)

    override fun setClickable(clickable: Boolean) = super.setClickable(false)

    override fun setLongClickable(longClickable: Boolean) = super.setLongClickable(false)

    override fun dispatchTouchEvent(event: MotionEvent): Boolean = false

    override fun onGenericMotionEvent(event: MotionEvent): Boolean = false
}
