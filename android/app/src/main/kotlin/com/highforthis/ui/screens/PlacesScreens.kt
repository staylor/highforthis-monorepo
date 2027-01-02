package com.highforthis.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ArrowDropDown
import androidx.compose.material.icons.filled.Place
import androidx.compose.material3.Button
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SegmentedButton
import androidx.compose.material3.SegmentedButtonDefaults
import androidx.compose.material3.SheetValue
import androidx.compose.material3.SingleChoiceSegmentedButtonRow
import androidx.compose.material3.SuggestionChip
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.material3.rememberBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.LocalPinnableContainer
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLocale
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.intl.LocaleList
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.min
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.highforthis.core.R
import com.highforthis.core.api.PlacesState
import com.highforthis.core.api.Unfiltered
import com.highforthis.core.config.WebUrls
import com.highforthis.core.model.Establishment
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
import com.highforthis.ui.Route
import com.highforthis.ui.components.BackButton
import com.highforthis.ui.components.ClickableListRow
import com.highforthis.ui.components.DetailHeader
import com.highforthis.ui.components.DetailLinks
import com.highforthis.ui.components.EmojiPicture
import com.highforthis.ui.components.EmptyStateView
import com.highforthis.ui.components.ExternalLinks
import com.highforthis.ui.components.LoadFailedView
import com.highforthis.ui.components.LoadingStateView
import com.highforthis.ui.components.MapCredits
import com.highforthis.ui.components.RetryBanner
import com.highforthis.ui.components.RowLabel
import com.highforthis.ui.components.SectionBarTitle
import com.highforthis.ui.components.SectionHeading
import com.highforthis.ui.components.TabActions
import com.highforthis.ui.components.WebsiteButton
import com.highforthis.ui.components.isLargeText
import com.highforthis.ui.components.withoutBottom
import java.text.NumberFormat
import kotlinx.coroutines.launch

/** The restaurants and bars we like: a map of them, and the cuisines and neighborhoods to browse them by. */
@Composable
fun PlacesScreen(
    state: PlacesState,
    kind: PlaceKind,
    onSelectKind: (PlaceKind) -> Unit,
    linkedPlace: String?,
    onLinkOpened: () -> Unit,
    freshnessGeneration: Int,
    onNavigate: (Route) -> Unit,
    modifier: Modifier = Modifier,
    onSearch: (() -> Unit)? = null,
) {
    val locale = LocalLocale.current.platformLocale
    LoadedPlaces(
        state = state,
        title = stringResource(R.string.places),
        freshnessGeneration = freshnessGeneration,
        actions = { TabActions(onSearch) },
        linkedPlace = linkedPlace,
        onLinkOpened = onLinkOpened,
        modifier = modifier,
    ) { all, retryKey, bottomPadding, onOpenPlaces ->
        val places = remember(all, kind) { all.ofKind(kind) }
        val browsing =
            remember(places, locale) {
                PlaceTermKind.entries.map { it to places.termCounts(it, locale) }.filter { (_, terms) -> terms.isNotEmpty() }
            }
        val groups = remember(places, locale) { places.byNeighborhood(locale) }
        ListWithMap(places, retryKey, bottomPadding, onOpenPlaces, top = { PlaceKindPicker(kind, onSelectKind) }) {
            if (places.isEmpty()) {
                noPlaces(R.string.no_places)
            } else if (browsing.isEmpty()) {
                placeGroups(groups, onOpenPlaces)
            } else {
                items(items = browsing, key = { (term, _) -> term.name }, contentType = { "terms" }) { (termKind, terms) ->
                    PlaceTerms(
                        kind = termKind,
                        terms = terms,
                        onOpen = { slug ->
                            onNavigate(Route.PlaceList(kind = kind, filters = PlaceFilters().with(termKind, slug)))
                        },
                    )
                }
                item(key = "view-all", contentType = "view-all") {
                    Button(
                        onClick = { onNavigate(Route.PlaceList(kind = kind)) },
                        modifier = Modifier.padding(horizontal = 16.dp, vertical = 24.dp).testTag("view-all-places"),
                    ) {
                        Text(pluralStringResource(R.plurals.view_all_places, places.size, places.size))
                    }
                }
            }
        }
    }
}

/** The places of a cuisine, a neighborhood or both, or every one of them by its neighborhood. */
@Composable
fun PlaceListScreen(
    state: PlacesState,
    kind: PlaceKind,
    initialFilters: PlaceFilters,
    freshnessGeneration: Int,
    onBack: (() -> Unit)?,
    modifier: Modifier = Modifier,
) {
    var cuisine by rememberSaveable { mutableStateOf(initialFilters.cuisine) }
    var neighborhood by rememberSaveable { mutableStateOf(initialFilters.neighborhood) }
    val locale = LocalLocale.current.platformLocale

    fun choose(filters: PlaceFilters) {
        cuisine = filters.cuisine
        neighborhood = filters.neighborhood
    }

    LoadedPlaces(
        state = state,
        title = stringResource(if (kind == PlaceKind.ALL) R.string.places else kind.labelRes()),
        freshnessGeneration = freshnessGeneration,
        onBack = onBack,
        modifier = modifier,
    ) { all, retryKey, bottomPadding, onOpenPlaces ->
        val places = remember(all, kind) { all.ofKind(kind) }
        val filters = remember(places, cuisine, neighborhood) { PlaceFilters(cuisine, neighborhood).knownIn(places) }
        val shown = remember(places, filters) { places.matching(filters) }
        val groups = remember(places, locale) { places.byNeighborhood(locale) }
        ListWithMap(
            places = shown,
            retryKey = retryKey,
            bottomPadding = bottomPadding,
            onOpenPlaces = onOpenPlaces,
            top = { PlaceFilterMenus(places = places, filters = filters, onChoose = ::choose) },
        ) {
            when {
                places.isEmpty() -> {
                    noPlaces(R.string.no_places)
                }

                filters.isEmpty -> {
                    placeGroups(groups, onOpenPlaces)
                }

                shown.isEmpty() -> {
                    noPlaces(R.string.no_matching_places)
                }

                else -> {
                    item(key = "count", contentType = "count") {
                        Text(
                            text = pluralStringResource(R.plurals.place_count, shown.size, shown.size),
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.padding(start = 16.dp, end = 16.dp, top = 16.dp),
                        )
                    }
                    placeRows(shown, onOpenPlaces)
                }
            }
        }
    }
}

/**
 * The frame of both screens: the places are loading, they failed, or [content], and a sheet with what's open. That's first
 * [linkedPlace], by its slug, if a link asked for one.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun LoadedPlaces(
    state: PlacesState,
    title: String,
    freshnessGeneration: Int,
    modifier: Modifier = Modifier,
    onBack: (() -> Unit)? = null,
    actions: @Composable () -> Unit = {},
    linkedPlace: String? = null,
    onLinkOpened: () -> Unit = {},
    content: @Composable (
        places: List<Establishment>,
        retryKey: Any,
        bottomPadding: Dp,
        onOpenPlaces: (List<Establishment>) -> Unit,
    ) -> Unit,
) {
    val snapshot by state.state.collectAsStateWithLifecycle()
    val scope = rememberCoroutineScope()
    var openIds by rememberSaveable { mutableStateOf(emptyList<String>()) }
    var mapRetries by remember { mutableIntStateOf(0) }
    val refresh: () -> Unit = {
        mapRetries++
        scope.launch { state.load(Unfiltered, refresh = true) }
    }

    Scaffold(
        modifier = modifier,
        topBar = {
            TopAppBar(
                title = { SectionBarTitle(title = title) },
                navigationIcon = { if (onBack != null) BackButton(onBack) },
                actions = { actions() },
            )
        },
    ) { innerPadding ->
        val bottomInset = innerPadding.calculateBottomPadding()
        val places = snapshot.data
        val error = snapshot.visibleError
        PullToRefreshBox(
            isRefreshing = snapshot.isLoading && places != null,
            onRefresh = refresh,
            modifier = Modifier.fillMaxSize().padding(innerPadding.withoutBottom()),
        ) {
            when {
                places != null -> {
                    content(
                        places,
                        freshnessGeneration to mapRetries,
                        bottomInset + if (error != null) 88.dp else 24.dp,
                    ) { opened -> openIds = opened.map { it.id } }
                }

                error != null -> {
                    LoadFailedView(error = error, onRetry = refresh, modifier = Modifier.align(Alignment.Center))
                }

                else -> {
                    LoadingStateView(modifier = Modifier.align(Alignment.Center))
                }
            }
            if (places != null && error != null) {
                RetryBanner(
                    error = error,
                    onRetry = refresh,
                    modifier = Modifier.align(Alignment.BottomCenter).padding(bottom = bottomInset),
                )
            }
        }
        val open =
            remember(places, openIds) {
                val ids = openIds.toSet()
                places.orEmpty().filter { it.id in ids }
            }
        val hasLoaded = places != null
        LaunchedEffect(linkedPlace, hasLoaded) {
            if (linkedPlace == null || !hasLoaded) return@LaunchedEffect

            fun linked() = state.data?.firstOrNull { it.slug == linkedPlace }
            // The places may have loaded before this one was added. One that has gone since leaves the screen as it is.
            if (linked() == null) state.load(Unfiltered, refresh = true)
            linked()?.let { openIds = listOf(it.id) }
            onLinkOpened()
        }
        // One that a refresh took away doesn't open again if another brings it back. It looks at the ids as they are now,
        // as a link may have set them since [open] was worked out.
        LaunchedEffect(places, open) { if (places != null && places.none { it.id in openIds }) openIds = emptyList() }
        if (open.isNotEmpty()) {
            PlaceSheet(places = open, onChoose = { openIds = listOf(it.id) }, onDismiss = { openIds = emptyList() })
        }
    }
}

/** [top], the map of [places], and then [rows]. */
@Composable
private fun ListWithMap(
    places: List<Establishment>,
    retryKey: Any,
    bottomPadding: Dp,
    onOpenPlaces: (List<Establishment>) -> Unit,
    top: @Composable () -> Unit,
    modifier: Modifier = Modifier,
    rows: LazyListScope.() -> Unit,
) {
    LazyColumn(modifier = modifier.fillMaxSize(), contentPadding = PaddingValues(bottom = bottomPadding)) {
        item(key = "top", contentType = "top") {
            Box(modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp)) { top() }
        }
        item(key = "map", contentType = "map") {
            // A map takes a moment to start, so it stays when the list scrolls past it.
            val container = LocalPinnableContainer.current
            DisposableEffect(container) {
                val pin = container?.pin()
                onDispose { pin?.release() }
            }
            PlacesMap(
                places = places,
                credits = { MapCredits() },
                failureMessage = stringResource(R.string.places_map_failed),
                height = mapHeight(),
                onOpenPlaces = onOpenPlaces,
                retryKey = retryKey,
                modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp),
            )
        }
        rows()
    }
}

/** Short enough that there's always some of the list beside it to scroll with. */
@Composable
private fun mapHeight(): Dp = min(LocalWindowInfo.current.containerDpSize.height * 0.45f, 400.dp)

private fun PlaceKind.labelRes(): Int =
    when (this) {
        PlaceKind.ALL -> R.string.all
        PlaceKind.EATS -> R.string.eats
        PlaceKind.DRINKS -> R.string.drinks
    }

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun PlaceKindPicker(
    kind: PlaceKind,
    onSelect: (PlaceKind) -> Unit,
    modifier: Modifier = Modifier,
) {
    val label = stringResource(R.string.places)
    SingleChoiceSegmentedButtonRow(
        modifier = modifier.fillMaxWidth().testTag("place-kind").semantics { contentDescription = label },
    ) {
        PlaceKind.entries.forEachIndexed { index, each ->
            SegmentedButton(
                selected = each == kind,
                onClick = { onSelect(each) },
                shape = SegmentedButtonDefaults.itemShape(index = index, count = PlaceKind.entries.size),
                modifier = Modifier.testTag("place-kind-${each.name.lowercase()}"),
            ) {
                Text(text = stringResource(each.labelRes()))
            }
        }
    }
}

/** The cuisines or the neighborhoods, each with how many places it has. */
@Composable
private fun PlaceTerms(
    kind: PlaceTermKind,
    terms: List<PlaceTermCount>,
    onOpen: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    val locale = LocalLocale.current.platformLocale
    val numbers = remember(locale) { NumberFormat.getIntegerInstance(locale) }
    Column(
        modifier = modifier.padding(start = 16.dp, end = 16.dp, top = 20.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        SectionHeading(
            title =
                stringResource(
                    when (kind) {
                        PlaceTermKind.CUISINE -> R.string.cuisines
                        PlaceTermKind.NEIGHBORHOOD -> R.string.neighborhoods
                    },
                ),
        )
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            for ((term, count) in terms) {
                val spoken = "${term.name}, ${pluralStringResource(R.plurals.place_count, count, count)}"
                SuggestionChip(
                    onClick = { onOpen(term.slug) },
                    label = {
                        Text(
                            text = listOfNotNull(term.emoji, term.name, numbers.format(count)).joinToString(" "),
                            modifier = Modifier.semantics { contentDescription = spoken },
                        )
                    },
                    modifier = Modifier.testTag("${kind.name.lowercase()}-${term.slug}"),
                )
            }
        }
    }
}

/** A menu for each of the filters, with only what the other one leaves, and a button that clears both. */
@Composable
private fun PlaceFilterMenus(
    places: List<Establishment>,
    filters: PlaceFilters,
    onChoose: (PlaceFilters) -> Unit,
    modifier: Modifier = Modifier,
) {
    val locale = LocalLocale.current.platformLocale
    FlowRow(modifier = modifier, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        for (kind in PlaceTermKind.entries) {
            val choices = remember(places, filters, kind, locale) { places.choices(kind, filters, locale) }
            if (choices.isNotEmpty()) {
                PlaceFilterMenu(
                    kind = kind,
                    choices = choices,
                    selected = filters[kind],
                    onSelect = { onChoose(filters.with(kind, it)) },
                )
            }
        }
        if (!filters.isEmpty) {
            TextButton(onClick = { onChoose(PlaceFilters()) }, modifier = Modifier.testTag("clear-filters")) {
                Text(text = stringResource(R.string.clear_filters))
            }
        }
    }
}

@Composable
private fun PlaceFilterMenu(
    kind: PlaceTermKind,
    choices: List<PlaceTerm>,
    selected: String?,
    onSelect: (String?) -> Unit,
    modifier: Modifier = Modifier,
) {
    var expanded by remember { mutableStateOf(false) }
    val (label, all) =
        when (kind) {
            PlaceTermKind.CUISINE -> stringResource(R.string.cuisine) to stringResource(R.string.all_cuisines)
            PlaceTermKind.NEIGHBORHOOD -> stringResource(R.string.neighborhood) to stringResource(R.string.all_neighborhoods)
        }
    val chosen = choices.firstOrNull { it.slug == selected }?.name ?: all
    val choose: (String?) -> Unit = {
        expanded = false
        onSelect(it)
    }
    Box(modifier = modifier) {
        FilterChip(
            selected = selected != null,
            onClick = { expanded = true },
            label = { Text(text = chosen, modifier = Modifier.semantics { contentDescription = "$label, $chosen" }) },
            trailingIcon = { Icon(imageVector = Icons.Default.ArrowDropDown, contentDescription = null) },
            modifier = Modifier.testTag("filter-${kind.name.lowercase()}"),
        )
        DropdownMenu(expanded = expanded, onDismissRequest = { expanded = false }) {
            DropdownMenuItem(text = { Text(all) }, onClick = { choose(null) })
            for (choice in choices) {
                DropdownMenuItem(
                    text = { Text(choice.name) },
                    onClick = { choose(choice.slug) },
                    modifier = Modifier.testTag("choose-${choice.slug}"),
                )
            }
        }
    }
}

private fun LazyListScope.noPlaces(message: Int) {
    item(key = "empty", contentType = "empty") {
        EmptyStateView(
            icon = Icons.Default.Place,
            message = stringResource(message),
            modifier = Modifier.padding(top = 32.dp),
        )
    }
}

/** Every place under its neighborhood. Without any neighborhoods there's only the list. */
private fun LazyListScope.placeGroups(
    groups: List<PlaceGroup>,
    onOpenPlaces: (List<Establishment>) -> Unit,
) {
    val hasHeadings = groups.any { it.neighborhood != null }
    for (group in groups) {
        if (hasHeadings) {
            item(key = "neighborhood-${group.neighborhood?.slug.orEmpty()}", contentType = "neighborhood") {
                SectionHeading(
                    title = group.neighborhood?.name ?: stringResource(R.string.elsewhere),
                    note = pluralStringResource(R.plurals.place_count, group.places.size, group.places.size),
                    modifier = Modifier.padding(start = 16.dp, end = 16.dp, top = 24.dp, bottom = 4.dp),
                )
            }
        }
        placeRows(group.places, onOpenPlaces)
    }
}

private fun LazyListScope.placeRows(
    places: List<Establishment>,
    onOpenPlaces: (List<Establishment>) -> Unit,
) {
    items(items = places, key = { "place-${it.id}" }, contentType = { "place" }) { place ->
        ClickableListRow(onClick = { onOpenPlaces(listOf(place)) }, modifier = Modifier.testTag("place-${place.slug}")) {
            PlaceLabel(place)
        }
    }
}

/** What a place serves, and its words. At large text sizes its picture goes above them, as an artist's does. */
@Composable
internal fun PlaceLabel(
    place: Establishment,
    modifier: Modifier = Modifier,
) {
    val words: @Composable () -> Unit = {
        RowLabel(
            eyebrow = place.about(),
            title = place.title,
            detail = place.address?.lines()?.joinToString(", "),
        )
    }
    if (isLargeText()) {
        Column(modifier = modifier, verticalArrangement = Arrangement.spacedBy(8.dp)) {
            EmojiPicture(emoji = place.emoji, size = 64.dp)
            words()
        }
    } else {
        Row(
            modifier = modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            EmojiPicture(emoji = place.emoji, size = 44.dp)
            Box(modifier = Modifier.weight(1f)) { words() }
        }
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

/** What a row or a pin opened: a place, or the ones at the same spot to choose from. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun PlaceSheet(
    places: List<Establishment>,
    onChoose: (Establishment) -> Unit,
    onDismiss: () -> Unit,
    modifier: Modifier = Modifier,
) {
    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState =
            rememberBottomSheetState(
                initialValue = SheetValue.Hidden,
                enabledValues = setOf(SheetValue.Hidden, SheetValue.Expanded),
            ),
        modifier = modifier,
    ) {
        val place = places.singleOrNull()
        if (place != null) {
            PlaceDetail(place)
        } else {
            LazyColumn(modifier = Modifier.testTag("places-together")) {
                item(key = "heading", contentType = "sheet-heading") {
                    SectionHeading(
                        title = pluralStringResource(R.plurals.place_count, places.size, places.size),
                        modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp),
                    )
                }
                placeRows(places) { onChoose(it.first()) }
                item(key = "bottom-inset", contentType = "sheet-spacer") { Box(modifier = Modifier.navigationBarsPadding()) }
            }
        }
    }
}

/** All there is to say about a place. */
@Composable
private fun PlaceDetail(
    place: Establishment,
    modifier: Modifier = Modifier,
) {
    val context = LocalContext.current
    val website = remember(place.website) { WebUrls.parseWebUrl(place.website) }
    Column(
        modifier =
            modifier
                .verticalScroll(rememberScrollState())
                .navigationBarsPadding()
                .padding(start = 24.dp, end = 24.dp, bottom = 24.dp)
                .testTag("place-sheet"),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        EmojiPicture(emoji = place.emoji, size = 64.dp)
        DetailHeader(
            eyebrow = place.about(),
            title = place.title,
            details = {
                place.description?.let {
                    // It's in English whatever language the app is in, and read out in it.
                    Text(text = it, style = MaterialTheme.typography.bodyLarge.copy(localeList = LocaleList("en")))
                }
                place.address?.let {
                    Text(text = it, style = MaterialTheme.typography.bodyLarge, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            },
            links = {
                DetailLinks {
                    if (place.address != null || place.point != null) {
                        OutlinedButton(
                            onClick = {
                                ExternalLinks.openVenueInMaps(
                                    context = context,
                                    venueName = place.title,
                                    address = place.address,
                                    latitude = place.point?.latitude,
                                    longitude = place.point?.longitude,
                                )
                            },
                            modifier = Modifier.testTag("place-open-in-maps"),
                        ) {
                            Text(text = stringResource(R.string.open_in_maps))
                        }
                    }
                    if (website != null) {
                        WebsiteButton(label = stringResource(R.string.website), url = website, testTag = "place-website")
                    }
                }
            },
        )
    }
}
