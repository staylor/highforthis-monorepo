package com.highforthis.ui.screens

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SegmentedButton
import androidx.compose.material3.SegmentedButtonDefaults
import androidx.compose.material3.SingleChoiceSegmentedButtonRow
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.retain.retain
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalLocale
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.highforthis.api.ShowStatsQuery
import com.highforthis.core.R
import com.highforthis.core.api.HighForThisClient
import com.highforthis.core.model.LocaleFormats
import com.highforthis.core.model.QueryState
import com.highforthis.core.model.StatsBoard
import com.highforthis.core.model.StatsEntity
import com.highforthis.core.model.StatsLeader
import com.highforthis.core.model.StatsSubject
import com.highforthis.core.model.StatsTier
import com.highforthis.core.model.StatsTotals
import com.highforthis.ui.Route
import com.highforthis.ui.components.ArtistAvatar
import com.highforthis.ui.components.DetailHeader
import com.highforthis.ui.components.LoadFailedView
import com.highforthis.ui.components.LoadingStateView
import com.highforthis.ui.components.RetryBanner
import com.highforthis.ui.components.SectionHeading
import com.highforthis.ui.components.SettingsMenu
import com.highforthis.ui.components.isLargeText
import com.highforthis.ui.components.withoutBottom
import com.highforthis.ui.theme.EditorialTypography
import kotlinx.coroutines.launch

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun StatsScreen(
    client: HighForThisClient,
    freshnessGeneration: Int,
    subject: StatsSubject,
    onSelectSubject: (StatsSubject) -> Unit,
    onNavigate: (Route) -> Unit,
    modifier: Modifier = Modifier,
    retainedQueryState: QueryState<Int, ShowStatsQuery.Data>? = null,
    onBack: (() -> Unit)? = null,
) {
    val queryState =
        retainedQueryState
            ?: retain(client) {
                QueryState<Int, ShowStatsQuery.Data> { leaders, policy ->
                    client.data(ShowStatsQuery(leaders = leaders), cachePolicy = policy)
                }
            }
    val snapshot by queryState.state.collectAsStateWithLifecycle()
    val scope = rememberCoroutineScope()
    val scrollState = rememberScrollState()

    LaunchedEffect(freshnessGeneration) {
        queryState.load(StatsBoard.DEFAULT_LEADER_LIMIT, generation = freshnessGeneration)
    }

    val title = stringResource(R.string.show_stats_title)
    val showBarTitle by remember(snapshot.data) {
        derivedStateOf { snapshot.data == null || scrollState.value > 160 }
    }
    val barTitleAlpha by animateFloatAsState(
        targetValue = if (showBarTitle) 1f else 0f,
        label = "stats-bar-title",
    )

    Scaffold(
        modifier = modifier,
        topBar = {
            TopAppBar(
                title = {
                    Text(
                        text = title,
                        modifier = Modifier.graphicsLayer { alpha = barTitleAlpha },
                    )
                },
                navigationIcon = {
                    if (onBack != null) {
                        IconButton(onClick = onBack, modifier = Modifier.testTag("back-button")) {
                            Icon(
                                imageVector = Icons.AutoMirrored.Filled.ArrowBack,
                                contentDescription = stringResource(R.string.navigate_back),
                            )
                        }
                    }
                },
                actions = {
                    if (onBack == null) {
                        SettingsMenu()
                    }
                },
            )
        },
    ) { innerPadding ->
        val bottomInset = innerPadding.calculateBottomPadding()
        PullToRefreshBox(
            isRefreshing = snapshot.isLoading && snapshot.data != null,
            onRefresh = {
                scope.launch { queryState.load(StatsBoard.DEFAULT_LEADER_LIMIT, refresh = true) }
            },
            modifier =
                Modifier
                    .fillMaxSize()
                    .padding(innerPadding.withoutBottom()),
        ) {
            Box(modifier = Modifier.fillMaxSize()) {
                val data = snapshot.data
                when {
                    data == null && snapshot.visibleError != null -> {
                        LoadFailedView(
                            error = snapshot.visibleError!!,
                            onRetry = {
                                scope.launch {
                                    queryState.load(StatsBoard.DEFAULT_LEADER_LIMIT, refresh = true)
                                }
                            },
                            modifier = Modifier.align(Alignment.Center),
                        )
                    }

                    data == null -> {
                        LoadingStateView(modifier = Modifier.align(Alignment.Center))
                    }

                    else -> {
                        val totals = remember(data.showTotals) { StatsTotals.from(data.showTotals) }
                        val board =
                            remember(data, subject) {
                                when (subject) {
                                    StatsSubject.ARTISTS -> {
                                        StatsBoard.build(
                                            subject = StatsSubject.ARTISTS,
                                            leaderStats = data.artistLeaders.map { it.statsLeader_stat },
                                            everyoneStats = data.artists.map { it.statsLineup_stat },
                                        )
                                    }

                                    StatsSubject.VENUES -> {
                                        StatsBoard.build(
                                            subject = StatsSubject.VENUES,
                                            leaderStats = data.venueLeaders.map { it.statsLeader_stat },
                                            everyoneStats = data.venues.map { it.statsLineup_stat },
                                        )
                                    }
                                }
                            }

                        Box(
                            modifier =
                                Modifier
                                    .fillMaxSize()
                                    .verticalScroll(scrollState)
                                    .padding(horizontal = 16.dp, vertical = 12.dp)
                                    .padding(bottom = bottomInset + if (snapshot.visibleError != null) 72.dp else 24.dp),
                            contentAlignment = Alignment.TopCenter,
                        ) {
                            Column(
                                modifier =
                                    Modifier
                                        .widthIn(max = 760.dp)
                                        .fillMaxWidth(),
                                verticalArrangement = Arrangement.spacedBy(32.dp),
                            ) {
                                Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
                                    DetailHeader(
                                        eyebrow = stringResource(R.string.stats_eyebrow),
                                        title = title,
                                    )
                                    StatsSubjectPicker(
                                        subject = subject,
                                        onSelect = onSelectSubject,
                                    )
                                }

                                StatsTotalsGrid(totals = totals)

                                if (board.leaders.isNotEmpty()) {
                                    StatsLeaderboard(
                                        board = board,
                                        onEntityClick = { entity -> onNavigate(entity.toRoute()) },
                                    )
                                }

                                if (board.tiers.isNotEmpty()) {
                                    StatsFestivalLineup(
                                        subject = subject,
                                        tiers = board.tiers,
                                        onEntityClick = { entity -> onNavigate(entity.toRoute()) },
                                    )
                                }
                            }
                        }
                    }
                }

                if (snapshot.data != null && snapshot.visibleError != null) {
                    RetryBanner(
                        error = snapshot.visibleError!!,
                        onRetry = {
                            scope.launch {
                                queryState.load(StatsBoard.DEFAULT_LEADER_LIMIT, refresh = true)
                            }
                        },
                        modifier = Modifier.align(Alignment.BottomCenter).padding(bottom = bottomInset),
                    )
                }
            }
        }
    }
}

@Composable
private fun StatsSubjectPicker(
    subject: StatsSubject,
    onSelect: (StatsSubject) -> Unit,
    modifier: Modifier = Modifier,
) {
    val description = stringResource(R.string.stats_for)
    SingleChoiceSegmentedButtonRow(
        modifier =
            modifier
                .fillMaxWidth()
                .testTag("stats-subject")
                .semantics { contentDescription = description },
    ) {
        SegmentedButton(
            selected = subject == StatsSubject.ARTISTS,
            onClick = { onSelect(StatsSubject.ARTISTS) },
            shape = SegmentedButtonDefaults.itemShape(index = 0, count = 2),
        ) {
            Text(text = stringResource(R.string.artists))
        }
        SegmentedButton(
            selected = subject == StatsSubject.VENUES,
            onClick = { onSelect(StatsSubject.VENUES) },
            shape = SegmentedButtonDefaults.itemShape(index = 1, count = 2),
        ) {
            Text(text = stringResource(R.string.venues))
        }
    }
}

@Composable
private fun StatsTotalsGrid(
    totals: StatsTotals,
    modifier: Modifier = Modifier,
) {
    val locale = LocalLocale.current.platformLocale
    val numberFormat = remember(locale) { LocaleFormats.integerFormat(locale) }
    val tiles =
        buildList {
            add(stringResource(R.string.shows) to numberFormat.format(totals.shows))
            add(stringResource(R.string.artists) to numberFormat.format(totals.artists))
            add(stringResource(R.string.venues) to numberFormat.format(totals.venues))
            if (totals.firstYear != null) {
                add(stringResource(R.string.since) to totals.firstYear.toString())
            }
        }
    val largeText = isLargeText()
    BoxWithConstraints(modifier = modifier.fillMaxWidth()) {
        val columns =
            when {
                largeText || maxWidth < 300.dp -> 1
                maxWidth >= 560.dp -> tiles.size
                else -> 2
            }
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            for (rowTiles in tiles.chunked(columns)) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    for ((label, value) in rowTiles) {
                        StatsTotalTile(
                            label = label,
                            value = value,
                            modifier = Modifier.weight(1f),
                        )
                    }
                    repeat(columns - rowTiles.size) {
                        Spacer(modifier = Modifier.weight(1f))
                    }
                }
            }
        }
    }
}

@Composable
private fun StatsTotalTile(
    label: String,
    value: String,
    modifier: Modifier = Modifier,
) {
    Surface(
        modifier = modifier,
        shape = RoundedCornerShape(16.dp),
        color = MaterialTheme.colorScheme.surfaceContainer,
    ) {
        Column(
            modifier = Modifier.padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            Text(
                text = label.uppercase(LocalLocale.current.platformLocale),
                style = EditorialTypography.Eyebrow,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            Text(
                text = value,
                style =
                    MaterialTheme.typography.headlineMedium.copy(
                        fontWeight = FontWeight.Black,
                        fontFamily = FontFamily.Monospace,
                    ),
                color = MaterialTheme.colorScheme.onSurface,
            )
        }
    }
}

@Composable
private fun StatsLeaderboard(
    board: StatsBoard,
    onEntityClick: (StatsEntity) -> Unit,
    modifier: Modifier = Modifier,
) {
    val heading =
        stringResource(
            if (board.subject == StatsSubject.ARTISTS) R.string.most_seen else R.string.most_visited,
        )
    Column(modifier = modifier, verticalArrangement = Arrangement.spacedBy(14.dp)) {
        SectionHeading(title = heading)
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            for (leader in board.leaders) {
                StatsLeaderRow(
                    leader = leader,
                    maxCount = board.maxCount,
                    onClick = { onEntityClick(leader.entity) },
                )
            }
        }
    }
}

@Composable
private fun StatsLeaderRow(
    leader: StatsLeader,
    maxCount: Int,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val largeText = isLargeText()
    val locale = LocalLocale.current.platformLocale
    val formattedCount = remember(leader.count, locale) { LocaleFormats.integerFormat(locale).format(leader.count) }
    val rankDescription = stringResource(R.string.rank, leader.rank)
    val countDescription = pluralStringResource(R.plurals.show_count, leader.count, leader.count)
    val detailText =
        if (leader.place != null && leader.yearsText != null) {
            stringResource(R.string.place_and_years, leader.place!!, leader.yearsText!!)
        } else {
            leader.place ?: leader.yearsText
        }
    val fraction = if (maxCount > 0) (leader.count.toFloat() / maxCount.toFloat()).coerceIn(0.05f, 1f) else 0f
    val avatarSize = if (leader.isPodium) 56.dp else 40.dp
    val fallbackInitials = if (leader.entity.subject == StatsSubject.VENUES) leader.entity.initials else null
    val rankColor = if (leader.isPodium) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant

    Column(
        modifier =
            modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(12.dp))
                .clickable(onClick = onClick)
                .testTag("stats-${leader.entity.slug}")
                .padding(vertical = 6.dp, horizontal = 4.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        if (largeText) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Text(
                    text = leader.rank.toString(),
                    style =
                        MaterialTheme.typography.titleMedium.copy(
                            fontWeight = FontWeight.Black,
                            fontFamily = FontFamily.Monospace,
                        ),
                    color = rankColor,
                    modifier = Modifier.semantics { contentDescription = rankDescription },
                )
                ArtistAvatar(
                    artwork = leader.artworkTemplate,
                    size = avatarSize,
                    fallbackText = fallbackInitials,
                )
                Text(
                    text = formattedCount,
                    style =
                        MaterialTheme.typography.titleLarge.copy(
                            fontWeight = FontWeight.Black,
                            fontFamily = FontFamily.Monospace,
                        ),
                    color = MaterialTheme.colorScheme.onSurface,
                    modifier = Modifier.semantics { contentDescription = countDescription },
                )
            }
            Text(
                text = leader.entity.name,
                style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.Bold),
            )
            if (detailText != null) {
                Text(
                    text = detailText,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
            ProportionalBar(fraction = fraction)
        } else {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Text(
                    text = leader.rank.toString(),
                    style =
                        MaterialTheme.typography.titleMedium.copy(
                            fontWeight = FontWeight.Black,
                            fontFamily = FontFamily.Monospace,
                        ),
                    color = rankColor,
                    modifier =
                        Modifier
                            .width(28.dp)
                            .semantics { contentDescription = rankDescription },
                )
                Box(
                    modifier = Modifier.width(56.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    ArtistAvatar(
                        artwork = leader.artworkTemplate,
                        size = avatarSize,
                        fallbackText = fallbackInitials,
                    )
                }
                Column(
                    modifier = Modifier.weight(1f),
                    verticalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    Text(
                        text = leader.entity.name,
                        style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.Bold),
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                    )
                    if (detailText != null) {
                        Text(
                            text = detailText,
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                    ProportionalBar(fraction = fraction)
                }
                Text(
                    text = formattedCount,
                    style =
                        MaterialTheme.typography.titleLarge.copy(
                            fontWeight = FontWeight.Black,
                            fontFamily = FontFamily.Monospace,
                        ),
                    color = MaterialTheme.colorScheme.onSurface,
                    modifier = Modifier.semantics { contentDescription = countDescription },
                )
            }
        }
    }
}

@Composable
private fun ProportionalBar(
    fraction: Float,
    modifier: Modifier = Modifier,
) {
    val accent = MaterialTheme.colorScheme.primary
    Box(
        modifier =
            modifier
                .fillMaxWidth()
                .height(6.dp)
                .clip(RoundedCornerShape(999.dp))
                .background(accent.copy(alpha = 0.15f)),
    ) {
        Box(
            modifier =
                Modifier
                    .fillMaxWidth(fraction)
                    .height(6.dp)
                    .clip(RoundedCornerShape(999.dp))
                    .background(accent),
        )
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun StatsFestivalLineup(
    subject: StatsSubject,
    tiers: List<StatsTier>,
    onEntityClick: (StatsEntity) -> Unit,
    modifier: Modifier = Modifier,
) {
    val heading =
        stringResource(
            if (subject == StatsSubject.ARTISTS) R.string.also_on_the_bill else R.string.everywhere_else,
        )
    Column(modifier = modifier, verticalArrangement = Arrangement.spacedBy(14.dp)) {
        SectionHeading(title = heading)
        Surface(
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(24.dp),
            color = MaterialTheme.colorScheme.surfaceContainerLow,
        ) {
            Column(
                modifier = Modifier.padding(horizontal = 20.dp, vertical = 24.dp),
                verticalArrangement = Arrangement.spacedBy(24.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                for (tier in tiers) {
                    val tierLabel =
                        when (tier.count) {
                            1 -> stringResource(R.string.once)
                            2 -> stringResource(R.string.twice)
                            else -> pluralStringResource(R.plurals.times_count, tier.count, tier.count)
                        }
                    val fontSize =
                        when {
                            tier.count >= 4 -> 22.sp
                            tier.count == 3 -> 19.sp
                            tier.count == 2 -> 16.sp
                            else -> 14.sp
                        }
                    Column(
                        modifier = Modifier.fillMaxWidth(),
                        verticalArrangement = Arrangement.spacedBy(12.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                    ) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(12.dp),
                        ) {
                            HorizontalDivider(modifier = Modifier.weight(1f))
                            Text(
                                text = tierLabel.uppercase(LocalLocale.current.platformLocale),
                                style = EditorialTypography.StatsTier,
                                color = MaterialTheme.colorScheme.primary,
                            )
                            HorizontalDivider(modifier = Modifier.weight(1f))
                        }

                        FlowRow(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(10.dp, Alignment.CenterHorizontally),
                            verticalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            tier.entries.forEachIndexed { index, entry ->
                                if (index > 0) {
                                    Text(
                                        text = "\u2605",
                                        fontSize = fontSize,
                                        color = MaterialTheme.colorScheme.primary,
                                    )
                                }
                                Text(
                                    text = entry.entity.name.uppercase(LocalLocale.current.platformLocale),
                                    fontSize = fontSize,
                                    fontWeight = FontWeight.Black,
                                    color = MaterialTheme.colorScheme.onSurface,
                                    modifier =
                                        Modifier
                                            .clip(RoundedCornerShape(6.dp))
                                            .clickable { onEntityClick(entry.entity) }
                                            .padding(horizontal = 2.dp)
                                            .testTag("stats-${entry.entity.slug}")
                                            .semantics { contentDescription = entry.entity.name },
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}

private fun StatsEntity.toRoute(): Route =
    when (subject) {
        StatsSubject.ARTISTS -> Route.ArtistDetail(slug = slug, name = name)
        StatsSubject.VENUES -> Route.VenueDetail(slug = slug, name = name)
    }
