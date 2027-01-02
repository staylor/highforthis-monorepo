package com.highforthis.tv.ui

import androidx.compose.foundation.gestures.animateScrollBy
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Place
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.focusRestorer
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.platform.LocalLocale
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.intl.LocaleList
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.tv.material3.Button
import androidx.tv.material3.ButtonDefaults
import androidx.tv.material3.LocalTextStyle
import androidx.tv.material3.Text
import com.highforthis.core.R
import com.highforthis.core.api.PlacesState
import com.highforthis.core.model.Establishment
import com.highforthis.core.model.LocaleFormats
import com.highforthis.core.model.PlaceFilters
import com.highforthis.core.model.PlaceGroup
import com.highforthis.core.model.PlaceKind
import com.highforthis.core.model.PlaceTerm
import com.highforthis.core.model.PlaceTermCount
import com.highforthis.core.model.PlaceTermKind
import com.highforthis.core.model.byNeighborhood
import com.highforthis.core.model.choices
import com.highforthis.core.model.matching
import com.highforthis.core.model.ofKind
import com.highforthis.core.model.termCounts
import com.highforthis.map.PlacesMap
import kotlinx.coroutines.launch

/** As close as the map of a single place is: the streets around it. */
private const val PLACE_ZOOM = 15.0

/** The restaurants and bars we like: a map of them, and the cuisines and neighborhoods to browse them by. */
@Composable
fun TvPlacesScreen(
    state: PlacesState,
    freshnessGeneration: Int,
    onRetry: () -> Unit,
    onNavigate: (TvRoute) -> Unit,
    modifier: Modifier = Modifier,
) {
    var kind by rememberSaveable { mutableStateOf(PlaceKind.ALL) }
    val focus = rememberTvScreenFocus()
    val locale = LocalLocale.current.platformLocale

    TvLoadedPlaces(
        state = state,
        freshnessGeneration = freshnessGeneration,
        onRetry = onRetry,
        select = { it },
        modifier = modifier,
    ) { all, retryKey ->
        val hasMap = remember(all) { all.any { it.point != null } }
        val places = remember(all, kind) { all.ofKind(kind) }
        val browsing =
            remember(places, locale) {
                PlaceTermKind.entries.map { it to places.termCounts(it, locale) }.filter { (_, terms) -> terms.isNotEmpty() }
            }
        val groups = remember(places, locale) { places.byNeighborhood(locale) }

        TvListBesideMap(places = places, hasMap = hasMap, focus = focus, retryKey = retryKey) {
            item(key = "kinds") {
                TvPlaceKindPicker(kind = kind, onSelect = { kind = it })
            }
            if (places.isEmpty()) {
                noPlaces(R.string.no_places)
            } else if (browsing.isEmpty()) {
                placeGroups(groups, focus, onNavigate)
            } else {
                // Ahead of the terms, which the D-pad goes through a line at a time.
                item(key = "view-all") {
                    Button(
                        onClick = {
                            focus.leaveFrom("view-all")
                            onNavigate(TvRoute.PlaceList(kind = kind))
                        },
                        modifier = Modifier.tvFocusRow(focus, "view-all").testTag("view-all-places"),
                    ) {
                        Text(
                            text = pluralStringResource(R.plurals.view_all_places, places.size, places.size),
                            fontWeight = FontWeight.Bold,
                        )
                    }
                }
                items(items = browsing, key = { (termKind, _) -> termKind.name }) { (termKind, terms) ->
                    TvPlaceTerms(
                        kind = termKind,
                        terms = terms,
                        focus = focus,
                        onOpen = { slug ->
                            onNavigate(TvRoute.PlaceList(kind = kind, filters = PlaceFilters().with(termKind, slug)))
                        },
                    )
                }
            }
        }
    }
}

/** The places of a cuisine, a neighborhood or both, or every one of them by its neighborhood. */
@Composable
fun TvPlaceListScreen(
    state: PlacesState,
    kind: PlaceKind,
    initialFilters: PlaceFilters,
    freshnessGeneration: Int,
    onRetry: () -> Unit,
    onNavigate: (TvRoute) -> Unit,
    modifier: Modifier = Modifier,
) {
    var cuisine by rememberSaveable { mutableStateOf(initialFilters.cuisine) }
    var neighborhood by rememberSaveable { mutableStateOf(initialFilters.neighborhood) }
    var choosing by remember { mutableStateOf<PlaceTermKind?>(null) }
    val focus = rememberTvScreenFocus(start = "header")
    val locale = LocalLocale.current.platformLocale

    fun choose(filters: PlaceFilters) {
        cuisine = filters.cuisine
        neighborhood = filters.neighborhood
    }

    TvLoadedPlaces(
        state = state,
        freshnessGeneration = freshnessGeneration,
        onRetry = onRetry,
        select = { it },
        modifier = modifier,
        takesFocus = true,
    ) { all, retryKey ->
        val places = remember(all, kind) { all.ofKind(kind) }
        val hasMap = remember(places) { places.any { it.point != null } }
        val filters = remember(places, cuisine, neighborhood) { PlaceFilters(cuisine, neighborhood).knownIn(places) }
        val shown = remember(places, filters) { places.matching(filters) }
        val groups = remember(places, locale) { places.byNeighborhood(locale) }
        // Each menu has only what the other one leaves.
        val menus =
            remember(places, filters, locale) {
                PlaceTermKind.entries.map { it to places.choices(it, filters, locale) }.filter { (_, choices) -> choices.isNotEmpty() }
            }

        TvListBesideMap(places = shown, hasMap = hasMap, focus = focus, retryKey = retryKey) {
            item(key = "header") {
                TvFocusableReadingBlock(modifier = Modifier.tvFocusRow(focus, "header")) {
                    TvDetailHeader(
                        eyebrow = pluralStringResource(R.plurals.place_count, shown.size, shown.size),
                        title = stringResource(if (kind == PlaceKind.ALL) R.string.places else kind.labelRes()),
                    )
                }
            }
            items(items = menus, key = { (termKind, _) -> termKind.focusKey() }) { (termKind, choices) ->
                val chosen = choices.firstOrNull { it.slug == filters[termKind] }?.name ?: stringResource(termKind.allRes())
                TvPlatter(
                    onClick = { choosing = termKind },
                    modifier = Modifier.tvFocusRow(focus, termKind.focusKey()).testTag(termKind.focusKey()),
                ) {
                    Text(text = "${stringResource(termKind.labelRes())}: $chosen", fontSize = 18.sp, fontWeight = FontWeight.SemiBold)
                }
            }
            if (!filters.isEmpty) {
                item(key = "clear-filters") {
                    Button(
                        onClick = {
                            choose(PlaceFilters())
                            // This button goes, and would take focus with it.
                            focus.moveTo(menus.firstOrNull()?.first?.focusKey() ?: "header")
                        },
                        modifier = Modifier.testTag("clear-filters"),
                    ) {
                        Text(text = stringResource(R.string.clear_filters), fontWeight = FontWeight.Bold)
                    }
                }
            }
            when {
                places.isEmpty() -> noPlaces(R.string.no_places)
                shown.isEmpty() -> noPlaces(R.string.no_matching_places)
                filters.isEmpty -> placeGroups(groups, focus, onNavigate)
                else -> placeRows(shown, focus, onNavigate)
            }
        }

        choosing?.let { termKind ->
            val choices = menus.firstOrNull { it.first == termKind }?.second.orEmpty()
            TvChoiceDialog<PlaceTerm?>(
                title = stringResource(termKind.labelRes()),
                choices = remember(choices) { listOf(null) + choices },
                chosen = choices.firstOrNull { it.slug == filters[termKind] },
                tagOf = { "choose-${it?.slug.orEmpty()}" },
                labelOf = { it?.name ?: stringResource(termKind.allRes()) },
                onChoose = {
                    choose(filters.with(termKind, it?.slug))
                    choosing = null
                },
                onDismiss = { choosing = null },
            )
        }
    }
}

/** All there is to say about a place. There's no link to its website or to Maps, which a TV can't open. */
@Composable
fun TvPlaceDetailScreen(
    state: PlacesState,
    placeId: String,
    freshnessGeneration: Int,
    onRetry: () -> Unit,
    modifier: Modifier = Modifier,
    found: Establishment? = null,
) {
    val scroll = rememberScrollState()
    val scope = rememberCoroutineScope()
    val focus = rememberTvScreenFocus(start = "intro")
    TvLoadedPlaces(
        state = state,
        freshnessGeneration = freshnessGeneration,
        onRetry = onRetry,
        // The list's own, so a refresh changes what's open.
        select = { places -> places.firstOrNull { it.id == placeId } },
        fallback = found,
        modifier = modifier,
        takesFocus = true,
    ) { place, retryKey ->
        // There is no next focus target to scroll a long description into view. Page through
        // it with some overlap, leaving Up at the top free to reach a retry banner.
        Box(
            modifier =
                Modifier
                    .fillMaxSize()
                    .tvFocusList(focus)
                    .onPreviewKeyEvent { event ->
                        if (event.type != KeyEventType.KeyDown) return@onPreviewKeyEvent false
                        val page = scroll.viewportSize * 0.75f
                        val distance =
                            when {
                                event.key == Key.DirectionDown && scroll.canScrollForward -> page
                                event.key == Key.DirectionUp && scroll.canScrollBackward -> -page
                                else -> return@onPreviewKeyEvent false
                            }
                        scope.launch { scroll.animateScrollBy(distance) }
                        true
                    }.verticalScroll(scroll)
                    .padding(horizontal = 48.dp, vertical = 24.dp),
        ) {
            TvFocusableReadingBlock(modifier = Modifier.tvFocusRow(focus, "intro").testTag("place-detail")) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(28.dp),
                    verticalAlignment = Alignment.Top,
                ) {
                    PlacesMap(
                        places = remember(place) { listOf(place) },
                        credits = { TvMapCredits() },
                        failureMessage = stringResource(R.string.places_map_failed),
                        modifier = Modifier.width(280.dp),
                        height = 280.dp,
                        maxZoom = PLACE_ZOOM,
                        retryKey = retryKey,
                    )
                    Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(16.dp)) {
                        TvEmojiPicture(emoji = place.emoji, size = 64.dp)
                        TvDetailHeader(
                            eyebrow = place.about(),
                            title = place.title,
                            details = {
                                place.description?.let {
                                    // It's in English whatever language the app is in, and read out in it.
                                    Text(
                                        text = it,
                                        fontSize = 18.sp,
                                        style = LocalTextStyle.current.copy(localeList = LocaleList("en")),
                                    )
                                }
                                place.address?.let {
                                    Text(text = it, fontSize = 18.sp, color = TvColors.OnSurfaceVariant)
                                }
                            },
                        )
                    }
                }
            }
        }
    }
}

/** The frame of the places' screens: what [select] picks from them, once they've loaded, or else [fallback]. */
@Composable
private fun <Value : Any> TvLoadedPlaces(
    state: PlacesState,
    freshnessGeneration: Int,
    onRetry: () -> Unit,
    select: (List<Establishment>) -> Value?,
    modifier: Modifier = Modifier,
    takesFocus: Boolean = false,
    fallback: Value? = null,
    content: @Composable (Value, retryKey: Any) -> Unit,
) {
    val snapshot by state.state.collectAsStateWithLifecycle()
    var mapRetries by remember { mutableIntStateOf(0) }
    TvLoadedScreen(
        value = snapshot.data?.let(select) ?: fallback,
        isLoaded = snapshot.data != null,
        isLoading = snapshot.isLoading,
        error = snapshot.error,
        onRetry = {
            mapRetries++
            onRetry()
        },
        modifier = modifier,
        takesFocus = takesFocus,
    ) { value ->
        content(value, freshnessGeneration to mapRetries)
    }
}

/**
 * The map of [places] beside the list of them. The D-pad scrolls by moving focus, so over the list the map would be gone
 * at the first few rows, and here it stays in view.
 */
@Composable
private fun TvListBesideMap(
    places: List<Establishment>,
    hasMap: Boolean,
    focus: TvScreenFocus,
    retryKey: Any,
    modifier: Modifier = Modifier,
    rows: LazyListScope.() -> Unit,
) {
    val listState = rememberLazyListState()
    Row(modifier = modifier.fillMaxSize()) {
        if (hasMap) {
            // Keep the map's column in place when a filter leaves nothing on it, so the list doesn't jump across the screen.
            Box(
                modifier =
                    Modifier
                        .weight(1f)
                        .fillMaxHeight()
                        .padding(start = 48.dp, top = 20.dp, bottom = 28.dp),
            ) {
                PlacesMap(
                    places = places,
                    credits = { TvMapCredits() },
                    failureMessage = stringResource(R.string.places_map_failed),
                    modifier = Modifier.fillMaxSize(),
                    retryKey = retryKey,
                )
            }
        }
        LazyColumn(
            state = listState,
            modifier =
                Modifier
                    .weight(1f)
                    .fillMaxHeight()
                    .tvFocusList(focus)
                    .focusRestorer(),
            contentPadding =
                PaddingValues(
                    start = if (hasMap) 32.dp else 48.dp,
                    top = 20.dp,
                    end = 48.dp,
                    bottom = 28.dp,
                ),
            verticalArrangement = Arrangement.spacedBy(12.dp),
            content = rows,
        )
    }
}

@Composable
private fun TvPlaceKindPicker(
    kind: PlaceKind,
    onSelect: (PlaceKind) -> Unit,
    modifier: Modifier = Modifier,
) {
    Row(
        modifier = modifier.testTag("place-kind"),
        horizontalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        for (each in PlaceKind.entries) {
            val isChosen = each == kind
            Button(
                onClick = { onSelect(each) },
                colors =
                    ButtonDefaults.colors(
                        containerColor = if (isChosen) TvColors.Accent else TvColors.Surface,
                        contentColor = if (isChosen) Color.Black else TvColors.OnSurface,
                        focusedContainerColor = Color.White,
                        focusedContentColor = Color.Black,
                    ),
                modifier = Modifier.testTag("place-kind-${each.name.lowercase()}").semantics { selected = isChosen },
            ) {
                Text(text = stringResource(each.labelRes()), fontWeight = FontWeight.Bold)
            }
        }
    }
}

/** The cuisines or the neighborhoods, each with how many places it has. */
@Composable
private fun TvPlaceTerms(
    kind: PlaceTermKind,
    terms: List<PlaceTermCount>,
    focus: TvScreenFocus,
    onOpen: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    val locale = LocalLocale.current.platformLocale
    val numbers = remember(locale) { LocaleFormats.integerFormat(locale) }
    Column(modifier = modifier) {
        TvSectionHeading(
            title =
                stringResource(
                    when (kind) {
                        PlaceTermKind.CUISINE -> R.string.cuisines
                        PlaceTermKind.NEIGHBORHOOD -> R.string.neighborhoods
                    },
                ),
        )
        FlowRow(
            horizontalArrangement = Arrangement.spacedBy(12.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            for ((term, count) in terms) {
                val key = "${kind.name.lowercase()}-${term.slug}"
                val spoken = "${term.name}, ${pluralStringResource(R.plurals.place_count, count, count)}"
                Button(
                    onClick = {
                        focus.leaveFrom(key)
                        onOpen(term.slug)
                    },
                    modifier =
                        Modifier
                            .tvFocusRow(focus, key)
                            .testTag(key)
                            .semantics { contentDescription = spoken },
                ) {
                    Text(text = listOfNotNull(term.emoji, term.name, numbers.format(count)).joinToString(" "))
                }
            }
        }
    }
}

private fun LazyListScope.noPlaces(message: Int) {
    item(key = "empty") {
        TvFocusableReadingBlock {
            TvEmptyView(icon = Icons.Default.Place, message = stringResource(message))
        }
    }
}

/** Every place under its neighborhood. Without any neighborhoods there's only the list. */
private fun LazyListScope.placeGroups(
    groups: List<PlaceGroup>,
    focus: TvScreenFocus,
    onNavigate: (TvRoute) -> Unit,
) {
    val hasHeadings = groups.any { it.neighborhood != null }
    for (group in groups) {
        if (hasHeadings) {
            item(key = "neighborhood-${group.neighborhood?.slug.orEmpty()}") {
                TvSectionHeading(
                    title = group.neighborhood?.name ?: stringResource(R.string.elsewhere),
                    note = pluralStringResource(R.plurals.place_count, group.places.size, group.places.size),
                )
            }
        }
        placeRows(group.places, focus, onNavigate)
    }
}

private fun LazyListScope.placeRows(
    places: List<Establishment>,
    focus: TvScreenFocus,
    onNavigate: (TvRoute) -> Unit,
) {
    items(items = places, key = { "place-${it.id}" }) { place ->
        val key = "place-${place.id}"
        TvPlatter(
            onClick = {
                focus.leaveFrom(key)
                onNavigate(TvRoute.PlaceDetail(id = place.id))
            },
            modifier = Modifier.tvFocusRow(focus, key).testTag("place-${place.slug}"),
        ) {
            TvPlaceLabel(place)
        }
    }
}

/** What a place serves, and its words. */
@Composable
internal fun TvPlaceLabel(
    place: Establishment,
    modifier: Modifier = Modifier,
) {
    Row(
        modifier = modifier.fillMaxWidth(),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        TvEmojiPicture(emoji = place.emoji, size = 54.dp)
        TvRowWords(
            title = place.title,
            modifier = Modifier.weight(1f),
            eyebrow = place.about(),
            detail = place.address?.lines()?.joinToString(", "),
        )
    }
}

/** What a place is, and where: "Restaurant · Pizza · Williamsburg". */
@Composable
private fun Establishment.about(): String =
    listOfNotNull(
        stringResource(if (isBar) R.string.bar else R.string.restaurant),
        cuisine?.name,
        neighborhood?.name,
    ).joinToString(" · ")

private fun PlaceKind.labelRes(): Int =
    when (this) {
        PlaceKind.ALL -> R.string.all
        PlaceKind.EATS -> R.string.eats
        PlaceKind.DRINKS -> R.string.drinks
    }

private fun PlaceTermKind.labelRes(): Int =
    when (this) {
        PlaceTermKind.CUISINE -> R.string.cuisine
        PlaceTermKind.NEIGHBORHOOD -> R.string.neighborhood
    }

private fun PlaceTermKind.allRes(): Int =
    when (this) {
        PlaceTermKind.CUISINE -> R.string.all_cuisines
        PlaceTermKind.NEIGHBORHOOD -> R.string.all_neighborhoods
    }

private fun PlaceTermKind.focusKey(): String = "filter-${name.lowercase()}"
