package com.highforthis.auto

import android.content.Intent
import android.content.pm.ApplicationInfo
import androidx.car.app.CarAppService
import androidx.car.app.CarContext
import androidx.car.app.CarToast
import androidx.car.app.Screen
import androidx.car.app.Session
import androidx.car.app.model.Action
import androidx.car.app.model.CarIcon
import androidx.car.app.model.ItemList
import androidx.car.app.model.ListTemplate
import androidx.car.app.model.Row
import androidx.car.app.model.SectionedItemList
import androidx.car.app.model.Tab
import androidx.car.app.model.TabContents
import androidx.car.app.model.TabTemplate
import androidx.car.app.model.Template
import androidx.car.app.validation.HostValidator
import androidx.core.graphics.drawable.IconCompat
import androidx.lifecycle.DefaultLifecycleObserver
import androidx.lifecycle.LifecycleOwner
import com.highforthis.HighForThisApplication
import com.highforthis.R as AppR
import com.highforthis.api.PodcastQuery
import com.highforthis.api.fragment.ShowList_show
import com.highforthis.core.R
import com.highforthis.core.api.Feeds
import com.highforthis.core.api.HighForThisClient
import com.highforthis.core.api.ShowFilter
import com.highforthis.core.api.ShowKind
import com.highforthis.core.api.Unfiltered
import com.highforthis.core.api.placesState
import com.highforthis.core.model.ApiDates
import com.highforthis.core.model.Directions
import com.highforthis.core.model.PlaceFilters
import com.highforthis.core.model.PlaceTermKind
import com.highforthis.core.model.PodcastEpisode
import com.highforthis.core.model.ShowDay
import com.highforthis.core.model.carTerms
import com.highforthis.core.model.headline
import com.highforthis.core.model.headlinerArtworkTemplate
import com.highforthis.core.model.venueDay
import com.highforthis.core.playback.PodcastPlayerRegistry
import java.util.Locale
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

class HighForThisCarAppService : CarAppService() {
    override fun createHostValidator(): HostValidator =
        if ((applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE) != 0) {
            HostValidator.ALLOW_ALL_HOSTS_VALIDATOR
        } else {
            HostValidator
                .Builder(applicationContext)
                .addAllowedHosts(AppR.array.car_hosts_allowlist)
                .build()
        }

    override fun onCreateSession(): Session = HighForThisCarSession()
}

private class HighForThisCarSession : Session() {
    override fun onCreateScreen(intent: Intent): Screen = CarHomeScreen(carContext)
}

internal class CarHomeScreen(
    carContext: CarContext,
    private val client: HighForThisClient = HighForThisClient.shared,
    private val artwork: CarArtwork = CarArtwork(carContext),
    private val artworkBatchDelayMs: Long = ARTWORK_BATCH_DELAY_MS,
) : Screen(carContext) {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private val player = PodcastPlayerRegistry.shared(carContext)
    private val showsFeed = Feeds.shows(client)
    private val podcastsFeed = Feeds.podcasts(client)
    private val allPlaces = placesState(client)
    private val pictures = EmojiIcons(carContext)

    private var activeTabId: String = TAB_SHOWS
    private var episodeLoadJob: Job? = null
    private var artworkInvalidateJob: Job? = null

    // The host can redraw for any tab's updates. Only a new shows list or returning to Shows
    // should retry failed URLs, but a larger row limit can reveal new ones on any redraw.
    private val requestedArtwork = mutableSetOf<String>()
    private var hadPlaybackError: Boolean = player.status.value.error != null

    private val locale: Locale
        get() = carContext.resources.configuration.locales[0]

    init {
        lifecycle.addObserver(
            object : DefaultLifecycleObserver {
                override fun onCreate(owner: LifecycleOwner) {
                    scope.launch {
                        showsFeed.state.collect {
                            artworkInvalidateJob?.cancel()
                            artworkInvalidateJob = null
                            requestedArtwork.clear()
                            invalidate()
                        }
                    }
                    scope.launch {
                        podcastsFeed.state.collect { invalidate() }
                    }
                    scope.launch {
                        allPlaces.state.collect { invalidate() }
                    }
                    scope.launch {
                        player.status.collect { status ->
                            val hasError = status.error != null
                            if (hasError && !hadPlaybackError) {
                                CarToast
                                    .makeText(
                                        carContext,
                                        carContext.getString(R.string.playback_unavailable),
                                        CarToast.LENGTH_SHORT,
                                    ).show()
                            }
                            hadPlaybackError = hasError
                            invalidate()
                        }
                    }
                    val app = carContext.applicationContext as? HighForThisApplication
                    if (app != null) {
                        var lastGeneration = app.freshnessPolicy.generation.value
                        scope.launch {
                            app.freshnessPolicy.generation.collect { generation ->
                                if (generation != lastGeneration) {
                                    lastGeneration = generation
                                    launch { showsFeed.load(ShowFilter(kind = ShowKind.UPCOMING), refresh = true) }
                                    launch { podcastsFeed.load(Unfiltered, refresh = true) }
                                    launch { allPlaces.load(Unfiltered, refresh = true) }
                                }
                            }
                        }
                    }
                    scope.launch {
                        showsFeed.load(ShowFilter(kind = ShowKind.UPCOMING), refresh = true)
                    }
                    scope.launch {
                        podcastsFeed.load(Unfiltered, refresh = true)
                    }
                    scope.launch {
                        allPlaces.load(Unfiltered, refresh = true)
                    }
                }

                override fun onDestroy(owner: LifecycleOwner) {
                    episodeLoadJob?.cancel()
                    artworkInvalidateJob?.cancel()
                    scope.cancel()
                }
            },
        )
    }

    override fun onGetTemplate(): Template {
        val listTemplate =
            when (activeTabId) {
                TAB_PLACES -> buildPlacesListTemplate()
                TAB_PODCAST -> buildPodcastsListTemplate()
                else -> buildShowsListTemplate()
            }

        val showsTab =
            Tab
                .Builder()
                .setContentId(TAB_SHOWS)
                .setTitle(carContext.getString(R.string.shows))
                .setIcon(CarIcon.Builder(IconCompat.createWithResource(carContext, AppR.drawable.ic_car_shows)).build())
                .build()

        val podcastTab =
            Tab
                .Builder()
                .setContentId(TAB_PODCAST)
                .setTitle(carContext.getString(R.string.podcast))
                .setIcon(CarIcon.Builder(IconCompat.createWithResource(carContext, AppR.drawable.ic_car_podcast)).build())
                .build()

        val placesTab =
            Tab
                .Builder()
                .setContentId(TAB_PLACES)
                .setTitle(carContext.getString(R.string.places))
                .setIcon(CarIcon.Builder(IconCompat.createWithResource(carContext, AppR.drawable.ic_car_places)).build())
                .build()

        return TabTemplate
            .Builder(
                object : TabTemplate.TabCallback {
                    override fun onTabSelected(tabContentId: String) {
                        activeTabId = tabContentId
                        if (tabContentId != TAB_SHOWS) {
                            artworkInvalidateJob?.cancel()
                            artworkInvalidateJob = null
                            requestedArtwork.clear()
                        }
                        invalidate()
                    }
                },
            ).setHeaderAction(Action.APP_ICON)
            .addTab(showsTab)
            .addTab(podcastTab)
            .addTab(placesTab)
            .setActiveTabContentId(activeTabId)
            .setTabContents(TabContents.Builder(listTemplate).build())
            .build()
    }

    private fun buildShowsListTemplate(): ListTemplate {
        val snapshot = showsFeed.state.value
        val builder = ListTemplate.Builder()
        if (!snapshot.hasLoaded && snapshot.error == null) {
            return builder.setLoading(true).build()
        }

        val rowLimit = carContext.listRowLimit()
        val canLoadMore = loadMoreAddsRows(snapshot.hasNextPage, snapshot.items.size, rowLimit)
        val hasFooter = canLoadMore || snapshot.error != null
        val maxContentItems = (rowLimit - if (hasFooter) 1 else 0).coerceAtLeast(1)
        val visibleItems = snapshot.items.take(maxContentItems)
        loadShowsArtwork(visibleItems)
        val days = ShowDay.group(visibleItems, locale)
        val maxDaySections = MAX_CAR_SECTIONS - if (hasFooter) 1 else 0

        if (days.isEmpty() && snapshot.error == null) {
            builder.setSingleList(
                ItemList
                    .Builder()
                    .setNoItemsMessage(carContext.getString(R.string.no_recommended_shows))
                    .build(),
            )
            return builder.build()
        }

        if (days.size <= maxDaySections && days.isNotEmpty()) {
            for (day in days) {
                val sectionList = ItemList.Builder()
                for (show in day.shows) {
                    val row =
                        Row
                            .Builder()
                            .setTitle(show.headline)
                            .addText(show.venue.name)
                            .setImage(artwork.icon(show.headlinerArtworkTemplate()), Row.IMAGE_TYPE_SMALL)
                    val navUri = Directions.drivingDirectionsUri(show.venue.address)
                    if (navUri != null) {
                        row.setOnClickListener { carContext.openDirections(navUri, R.string.directions_unavailable) }
                    }
                    sectionList.addItem(row.build())
                }
                builder.addSectionedList(
                    SectionedItemList.create(sectionList.build(), day.day.fullDate(locale)),
                )
            }
            if (hasFooter) {
                val footerList = ItemList.Builder()
                appendFooterRow(
                    listBuilder = footerList,
                    isLoadingMore = snapshot.isLoadingMore,
                    hasNextPage = canLoadMore,
                    error = snapshot.error,
                    onLoadMore = { scope.launch { showsFeed.loadMore() } },
                    onRetry = { scope.launch { showsFeed.retry() } },
                )
                builder.addSectionedList(
                    SectionedItemList.create(footerList.build(), carContext.getString(R.string.recommended_shows)),
                )
            }
        } else {
            val flatList = ItemList.Builder()
            for (show in visibleItems) {
                val dayLabel = show.venueDay?.fullDate(locale)
                val detail =
                    if (dayLabel != null) {
                        carContext.getString(R.string.date_and_venue, dayLabel, show.venue.name)
                    } else {
                        show.venue.name
                    }
                val row =
                    Row
                        .Builder()
                        .setTitle(show.headline)
                        .addText(detail)
                        .setImage(artwork.icon(show.headlinerArtworkTemplate()), Row.IMAGE_TYPE_SMALL)
                val navUri = Directions.drivingDirectionsUri(show.venue.address)
                if (navUri != null) {
                    row.setOnClickListener { carContext.openDirections(navUri, R.string.directions_unavailable) }
                }
                flatList.addItem(row.build())
            }
            appendFooterRow(
                listBuilder = flatList,
                isLoadingMore = snapshot.isLoadingMore,
                hasNextPage = canLoadMore,
                error = snapshot.error,
                onLoadMore = { scope.launch { showsFeed.loadMore() } },
                onRetry = { scope.launch { showsFeed.retry() } },
            )
            builder.setSingleList(flatList.build())
        }

        return builder.build()
    }

    private fun buildPodcastsListTemplate(): ListTemplate {
        val snapshot = podcastsFeed.state.value
        val playback = player.status.value
        val builder = ListTemplate.Builder()
        if (!snapshot.hasLoaded && snapshot.error == null) {
            return builder.setLoading(true).build()
        }

        val listBuilder =
            ItemList
                .Builder()
                .setNoItemsMessage(carContext.getString(R.string.no_podcast_episodes))

        val hasNowPlaying = playback.episode != null
        val rowLimit = carContext.listRowLimit() - if (hasNowPlaying) 1 else 0
        val canLoadMore = loadMoreAddsRows(snapshot.hasNextPage, snapshot.items.size, rowLimit)
        val hasFooter = canLoadMore || snapshot.error != null
        val maxEpisodes = (rowLimit - if (hasFooter) 1 else 0).coerceAtLeast(1)

        playback.episode?.let { current ->
            val status =
                when {
                    playback.error != null -> carContext.getString(R.string.playback_unavailable)
                    playback.isPlaying -> carContext.getString(R.string.pause)
                    else -> carContext.getString(R.string.play)
                }
            listBuilder.addItem(
                Row
                    .Builder()
                    .setTitle(
                        carContext.getString(
                            R.string.titled_value,
                            carContext.getString(R.string.now_playing),
                            current.title,
                        ),
                    ).addText(status)
                    .setOnClickListener { player.togglePlayback() }
                    .build(),
            )
        }

        for (episode in snapshot.items.take(maxEpisodes)) {
            val date = ApiDates.postedDate(episode.date, locale)
            val duration = PodcastEpisode.formatDuration(episode.audio?.duration, wide = false, locale = locale)
            val subtitle =
                when {
                    date != null && duration != null -> carContext.getString(R.string.date_and_duration, date, duration)
                    date != null -> date
                    else -> duration.orEmpty()
                }
            val row =
                Row
                    .Builder()
                    .setTitle(episode.title)
                    .setOnClickListener { playEpisode(episode.id) }
            if (subtitle.isNotEmpty()) {
                row.addText(subtitle)
            }
            listBuilder.addItem(row.build())
        }

        appendFooterRow(
            listBuilder = listBuilder,
            isLoadingMore = snapshot.isLoadingMore,
            hasNextPage = canLoadMore,
            error = snapshot.error,
            onLoadMore = { scope.launch { podcastsFeed.loadMore() } },
            onRetry = { scope.launch { podcastsFeed.retry() } },
        )

        return builder.setSingleList(listBuilder.build()).build()
    }

    /**
     * The neighborhoods and the cuisines, those with the most places first, each of which opens the list of its places.
     * They end with a row for every place, so that those the car has no room for can still be found.
     */
    private fun buildPlacesListTemplate(): ListTemplate {
        val snapshot = allPlaces.state.value
        val places = snapshot.data.orEmpty()
        val error = snapshot.visibleError
        val builder = ListTemplate.Builder()
        if (snapshot.data == null && error == null) {
            return builder.setLoading(true).build()
        }
        if (places.isEmpty() && error == null) {
            return builder
                .setSingleList(ItemList.Builder().setNoItemsMessage(carContext.getString(R.string.no_places)).build())
                .build()
        }

        val footerRows = (if (places.isEmpty()) 0 else 1) + (if (error == null) 0 else 1)
        val terms = places.carTerms(limit = carContext.listRowLimit() - footerRows, locale = locale)
        val sections =
            listOf(
                Triple(PlaceTermKind.NEIGHBORHOOD, R.string.neighborhoods, terms.neighborhoods),
                Triple(PlaceTermKind.CUISINE, R.string.cuisines, terms.cuisines),
            )
        for ((kind, heading, counts) in sections) {
            if (counts.isEmpty()) continue
            val list = ItemList.Builder()
            for ((term, count) in counts) {
                val row =
                    Row
                        .Builder()
                        .setTitle(term.name)
                        .addText(carContext.resources.getQuantityString(R.plurals.place_count, count, count))
                        .setBrowsable(true)
                        .setOnClickListener {
                            openPlaces(term.name, kind, PlaceFilters().with(kind, term.slug))
                        }
                term.emoji?.let { row.setImage(pictures[it], Row.IMAGE_TYPE_SMALL) }
                list.addItem(row.build())
            }
            builder.addSectionedList(SectionedItemList.create(list.build(), carContext.getString(heading)))
        }

        val footer = ItemList.Builder()
        if (places.isNotEmpty()) {
            footer.addItem(
                Row
                    .Builder()
                    .setTitle(carContext.resources.getQuantityString(R.plurals.view_all_places, places.size, places.size))
                    .setBrowsable(true)
                    .setOnClickListener { openPlaces(carContext.getString(R.string.places)) }
                    .build(),
            )
        }
        appendFooterRow(
            listBuilder = footer,
            isLoadingMore = false,
            hasNextPage = false,
            error = error,
            onLoadMore = {},
            onRetry = { scope.launch { allPlaces.load(Unfiltered, refresh = true) } },
        )
        builder.addSectionedList(SectionedItemList.create(footer.build(), carContext.getString(R.string.places)))
        return builder.build()
    }

    private fun openPlaces(
        title: String,
        shared: PlaceTermKind? = null,
        filters: PlaceFilters = PlaceFilters(),
    ) {
        if (activeTabId == TAB_PLACES && screenManager.top === this) {
            screenManager.push(CarPlacesScreen(carContext, title, allPlaces, shared, filters, pictures))
        }
    }

    private fun loadShowsArtwork(shows: List<ShowList_show>) {
        for (show in shows) {
            val template = show.headlinerArtworkTemplate() ?: continue
            val url = artwork.url(template) ?: continue
            if (!requestedArtwork.add(url)) continue
            scope.launch {
                if (artwork.load(template)) {
                    scheduleArtworkInvalidate()
                }
            }
        }
    }

    private fun scheduleArtworkInvalidate() {
        if (activeTabId != TAB_SHOWS || artworkInvalidateJob?.isActive == true) return
        artworkInvalidateJob =
            scope.launch {
                delay(artworkBatchDelayMs)
                artworkInvalidateJob = null
                if (activeTabId == TAB_SHOWS) {
                    invalidate()
                }
            }
    }

    /**
     * Whether Load More could add a row. A host shows only so many rows, and the lists start with
     * the soonest shows and the newest episodes, so once a list fills them another page would
     * only load rows the host can't show.
     */
    private fun loadMoreAddsRows(
        hasNextPage: Boolean,
        loadedItems: Int,
        rowLimit: Int,
    ): Boolean = hasNextPage && loadedItems < rowLimit

    private fun appendFooterRow(
        listBuilder: ItemList.Builder,
        isLoadingMore: Boolean,
        hasNextPage: Boolean,
        error: Throwable?,
        onLoadMore: () -> Unit,
        onRetry: () -> Unit,
    ) {
        if (error != null) {
            listBuilder.addItem(carContext.tryAgainRow(error, onRetry))
        } else if (hasNextPage) {
            val title = carContext.getString(if (isLoadingMore) R.string.loading else R.string.load_more)
            val row = Row.Builder().setTitle(title)
            if (!isLoadingMore) {
                row.setOnClickListener(onLoadMore)
            }
            listBuilder.addItem(row.build())
        }
    }

    private fun playEpisode(id: String) {
        episodeLoadJob?.cancel()
        episodeLoadJob =
            scope.launch {
                try {
                    val podcast = client.data(PodcastQuery(id = id)).podcast
                    if (podcast == null) {
                        CarToast.makeText(carContext, carContext.getString(R.string.not_found), CarToast.LENGTH_SHORT).show()
                        return@launch
                    }
                    val playable = PodcastEpisode.playable(podcast)
                    if (playable == null) {
                        CarToast
                            .makeText(carContext, carContext.getString(R.string.audio_unavailable), CarToast.LENGTH_SHORT)
                            .show()
                        return@launch
                    }
                    player.play(playable)
                } catch (ce: CancellationException) {
                    throw ce
                } catch (_: Throwable) {
                    CarToast
                        .makeText(carContext, carContext.getString(R.string.playback_unavailable), CarToast.LENGTH_SHORT)
                        .show()
                }
            }
    }

    companion object {
        private const val TAB_SHOWS = "shows"
        private const val TAB_PODCAST = "podcast"
        private const val TAB_PLACES = "places"
        private const val MAX_CAR_SECTIONS = 6
        private const val ARTWORK_BATCH_DELAY_MS = 500L
    }
}
