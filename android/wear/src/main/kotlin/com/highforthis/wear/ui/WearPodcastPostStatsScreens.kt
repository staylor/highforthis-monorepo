package com.highforthis.wear.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Article
import androidx.compose.material.icons.automirrored.filled.VolumeOff
import androidx.compose.material.icons.filled.Podcasts
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.platform.LocalLocale
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.wear.compose.foundation.lazy.items
import androidx.wear.compose.material3.Text
import androidx.wear.compose.material3.TextDefaults
import com.highforthis.api.PodcastQuery
import com.highforthis.api.PostQuery
import com.highforthis.api.ShowStatsQuery
import com.highforthis.core.R
import com.highforthis.core.api.Feeds
import com.highforthis.core.api.HighForThisClient
import com.highforthis.core.api.Unfiltered
import com.highforthis.core.model.ApiDates
import com.highforthis.core.model.ListBlock
import com.highforthis.core.model.LocaleFormats
import com.highforthis.core.model.PodcastEpisode
import com.highforthis.core.model.PostBlock
import com.highforthis.core.model.PostContent
import com.highforthis.core.model.QueryState
import com.highforthis.core.model.StatsBoard
import com.highforthis.core.model.StatsEntity
import com.highforthis.core.model.StatsSubject
import com.highforthis.core.playback.PodcastPlayer
import java.util.Locale
import kotlinx.coroutines.launch

@Composable
fun WearPodcastsScreen(
    client: HighForThisClient,
    freshnessGeneration: Int,
    onNavigate: (WearRoute) -> Unit,
    modifier: Modifier = Modifier,
) {
    val feed = rememberWearRouteState("podcasts-feed") { Feeds.podcasts(client) }
    val snapshot by feed.state.collectAsStateWithLifecycle()
    val scope = rememberCoroutineScope()
    val locale = LocalLocale.current.platformLocale

    LaunchedEffect(freshnessGeneration) {
        feed.load(Unfiltered, generation = freshnessGeneration)
    }

    when {
        !snapshot.hasLoaded && snapshot.error == null -> {
            WearLoadingView(modifier = modifier)
        }

        !snapshot.hasLoaded && snapshot.error != null -> {
            WearLoadFailedView(
                error = snapshot.error!!,
                onRetry = { scope.launch { feed.retry() } },
                modifier = modifier,
            )
        }

        else -> {
            WearScreenList(modifier = modifier) {
                item(key = "title") {
                    WearScreenTitle(title = stringResource(R.string.podcast))
                }
                if (snapshot.hasLoaded && snapshot.error != null && !snapshot.hasNextPage) {
                    item(key = "refresh-error") {
                        WearRetryCard(
                            error = snapshot.error!!,
                            onRetry = { scope.launch { feed.retry() } },
                        )
                    }
                }
                if (snapshot.items.isEmpty()) {
                    item(key = "empty") {
                        WearEmptyMessage(
                            icon = Icons.Default.Podcasts,
                            message = stringResource(R.string.no_podcast_episodes),
                        )
                    }
                } else {
                    items(items = snapshot.items, key = { it.id }) { podcast ->
                        val date = remember(podcast.date, locale) { ApiDates.postedDate(podcast.date, locale) }
                        val length =
                            remember(podcast.audio?.duration, locale) {
                                PodcastEpisode.formatDuration(podcast.audio?.duration, wide = false, locale = locale)
                            }
                        val eyebrow =
                            when {
                                date != null && length != null -> stringResource(R.string.date_and_duration, date, length)
                                date != null -> date
                                else -> length
                            }
                        WearRowCard(
                            eyebrow = eyebrow,
                            title = podcast.title,
                            onClick = { onNavigate(WearRoute.PodcastDetail(podcast.id, podcast.title)) },
                            modifier = Modifier.testTag("podcast-${podcast.id}"),
                        )
                    }
                }
                if (snapshot.hasLoaded && snapshot.error != null && snapshot.hasNextPage) {
                    item(key = "load-more-error") {
                        WearRetryCard(
                            error = snapshot.error!!,
                            onRetry = { scope.launch { feed.retry() } },
                        )
                    }
                }
                if (snapshot.hasNextPage) {
                    item(key = "load-more") {
                        WearLoadMoreButton(
                            isLoading = snapshot.isLoadingMore,
                            enabled = !snapshot.isLoading && snapshot.error == null,
                            onLoadMore = { scope.launch { feed.loadMore() } },
                        )
                    }
                }
            }
        }
    }
}

@Composable
fun WearPodcastDetailScreen(
    client: HighForThisClient,
    player: PodcastPlayer,
    podcastId: String,
    freshnessGeneration: Int,
    modifier: Modifier = Modifier,
) {
    val queryState =
        rememberWearRouteState("podcast-detail", podcastId) {
            QueryState<String, PodcastQuery.Data> { id, policy ->
                client.data(PodcastQuery(id = id), cachePolicy = policy)
            }
        }
    val snapshot by queryState.state.collectAsStateWithLifecycle()
    val scope = rememberCoroutineScope()
    val locale = LocalLocale.current.platformLocale

    LaunchedEffect(podcastId, freshnessGeneration) {
        queryState.load(podcastId, generation = freshnessGeneration)
    }

    val podcast = snapshot.data?.podcast
    when {
        snapshot.data == null && snapshot.visibleError == null -> {
            WearLoadingView(modifier = modifier)
        }

        snapshot.data == null && snapshot.visibleError != null -> {
            WearLoadFailedView(
                error = snapshot.visibleError!!,
                onRetry = { scope.launch { queryState.load(podcastId, refresh = true) } },
                modifier = modifier,
            )
        }

        snapshot.data != null && podcast == null -> {
            WearNotFoundView(modifier = modifier)
        }

        podcast != null -> {
            val date = remember(podcast.date, locale) { ApiDates.postedDay(podcast.date, locale) }
            val length =
                remember(podcast.audio?.duration, locale) {
                    PodcastEpisode.formatDuration(podcast.audio?.duration, wide = false, locale = locale)
                }
            val eyebrow =
                when {
                    date != null && length != null -> stringResource(R.string.date_and_duration, date, length)
                    date != null -> date
                    else -> length
                }
            val playable = remember(podcast) { PodcastEpisode.playable(podcast) }

            WearScreenList(modifier = modifier) {
                item(key = "header") {
                    Column(
                        modifier =
                            Modifier
                                .fillMaxWidth()
                                .testTag("detail-header")
                                .minimumVerticalContentPadding(
                                    TextDefaults.minimumTopListContentPadding,
                                    TextDefaults.minimumBottomListContentPadding,
                                ).padding(horizontal = 4.dp),
                        verticalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        if (!eyebrow.isNullOrBlank()) {
                            Text(
                                text = eyebrow,
                                fontSize = 11.sp,
                                color = WearColors.Accent,
                                textAlign = TextAlign.Center,
                                // The top of a round screen is narrow, and a date is long in some languages
                                modifier = Modifier.fillMaxWidth().padding(horizontal = 20.dp),
                            )
                        }
                        Text(
                            text = podcast.title,
                            fontSize = 15.sp,
                            fontWeight = FontWeight.Bold,
                            color = WearColors.OnSurface,
                            textAlign = TextAlign.Center,
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }
                }

                snapshot.visibleError?.let { refreshError ->
                    item(key = "refresh-error") {
                        WearRetryCard(
                            error = refreshError,
                            onRetry = { scope.launch { queryState.load(podcastId, refresh = true) } },
                        )
                    }
                }

                item(key = "controls") {
                    if (playable != null) {
                        WearPlaybackControls(episode = playable, player = player)
                    } else {
                        WearEmptyMessage(
                            icon = Icons.AutoMirrored.Filled.VolumeOff,
                            message = stringResource(R.string.audio_unavailable),
                        )
                    }
                }

                if (podcast.description.isNotBlank()) {
                    item(key = "description") {
                        Text(
                            text = podcast.description,
                            fontSize = 13.sp,
                            lineHeight = 18.sp,
                            color = WearColors.OnSurface,
                            modifier =
                                Modifier
                                    .fillMaxWidth()
                                    .testTag("episode-description")
                                    .minimumVerticalContentPadding(
                                        TextDefaults.minimumTopListContentPadding,
                                        TextDefaults.minimumBottomListContentPadding,
                                    ).padding(horizontal = 4.dp),
                        )
                    }
                }
            }
        }
    }
}

@Composable
fun WearNowPlayingScreen(
    player: PodcastPlayer,
    onStopped: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val episode = player.episodeChanges.collectAsStateWithLifecycle(initialValue = player.currentEpisode).value
    if (episode == null) {
        LaunchedEffect(Unit) { onStopped() }
        return
    }
    WearScreenList(modifier = modifier) {
        item(key = "header") {
            WearScreenTitle(title = stringResource(R.string.now_playing))
        }
        item(key = "title") {
            Text(
                text = episode.title,
                fontSize = 14.sp,
                fontWeight = FontWeight.SemiBold,
                color = WearColors.OnSurface,
                textAlign = TextAlign.Center,
                modifier = Modifier.fillMaxWidth().padding(horizontal = 4.dp),
            )
        }
        item(key = "controls") {
            WearPlaybackControls(episode = episode, player = player)
        }
        item(key = "stop") {
            WearDestructiveButton(
                text = stringResource(R.string.stop_playback),
                onClick = {
                    player.stop()
                    onStopped()
                },
                modifier = Modifier.testTag("stop-playback"),
            )
        }
    }
}

@Composable
fun WearPostsScreen(
    client: HighForThisClient,
    freshnessGeneration: Int,
    onNavigate: (WearRoute) -> Unit,
    modifier: Modifier = Modifier,
) {
    val feed = rememberWearRouteState("posts-feed") { Feeds.posts(client) }
    val snapshot by feed.state.collectAsStateWithLifecycle()
    val scope = rememberCoroutineScope()
    val locale = LocalLocale.current.platformLocale

    LaunchedEffect(freshnessGeneration) {
        feed.load(Unfiltered, generation = freshnessGeneration)
    }

    when {
        !snapshot.hasLoaded && snapshot.error == null -> {
            WearLoadingView(modifier = modifier)
        }

        !snapshot.hasLoaded && snapshot.error != null -> {
            WearLoadFailedView(
                error = snapshot.error!!,
                onRetry = { scope.launch { feed.retry() } },
                modifier = modifier,
            )
        }

        else -> {
            WearScreenList(modifier = modifier) {
                item(key = "title") {
                    WearScreenTitle(title = stringResource(R.string.posts))
                }
                if (snapshot.hasLoaded && snapshot.error != null && !snapshot.hasNextPage) {
                    item(key = "refresh-error") {
                        WearRetryCard(
                            error = snapshot.error!!,
                            onRetry = { scope.launch { feed.retry() } },
                        )
                    }
                }
                if (snapshot.items.isEmpty()) {
                    item(key = "empty") {
                        WearEmptyMessage(
                            icon = Icons.AutoMirrored.Filled.Article,
                            message = stringResource(R.string.no_posts),
                        )
                    }
                } else {
                    items(items = snapshot.items, key = { it.id }) { post ->
                        val date = remember(post.date, locale) { ApiDates.postedDate(post.date, locale) }
                        WearRowCard(
                            eyebrow = date,
                            title = post.title,
                            onClick = { onNavigate(WearRoute.PostDetail(post.slug, post.title)) },
                            modifier = Modifier.testTag("post-${post.slug}"),
                        )
                    }
                }
                if (snapshot.hasLoaded && snapshot.error != null && snapshot.hasNextPage) {
                    item(key = "load-more-error") {
                        WearRetryCard(
                            error = snapshot.error!!,
                            onRetry = { scope.launch { feed.retry() } },
                        )
                    }
                }
                if (snapshot.hasNextPage) {
                    item(key = "load-more") {
                        WearLoadMoreButton(
                            isLoading = snapshot.isLoadingMore,
                            enabled = !snapshot.isLoading && snapshot.error == null,
                            onLoadMore = { scope.launch { feed.loadMore() } },
                        )
                    }
                }
            }
        }
    }
}

@Composable
fun WearPostDetailScreen(
    client: HighForThisClient,
    slug: String,
    freshnessGeneration: Int,
    modifier: Modifier = Modifier,
) {
    val queryState =
        rememberWearRouteState("post-detail", slug) {
            QueryState<String, PostQuery.Data> { postSlug, policy ->
                client.data(PostQuery(slug = postSlug), cachePolicy = policy)
            }
        }
    val snapshot by queryState.state.collectAsStateWithLifecycle()
    val scope = rememberCoroutineScope()
    val locale = LocalLocale.current.platformLocale

    LaunchedEffect(slug, freshnessGeneration) {
        queryState.load(slug, generation = freshnessGeneration)
    }

    val post = snapshot.data?.post
    when {
        snapshot.data == null && snapshot.visibleError == null -> {
            WearLoadingView(modifier = modifier)
        }

        snapshot.data == null && snapshot.visibleError != null -> {
            WearLoadFailedView(
                error = snapshot.visibleError!!,
                onRetry = { scope.launch { queryState.load(slug, refresh = true) } },
                modifier = modifier,
            )
        }

        snapshot.data != null && post == null -> {
            WearNotFoundView(modifier = modifier)
        }

        post != null -> {
            val date = remember(post.date, locale) { ApiDates.postedDay(post.date, locale) }
            val visibleBlocks =
                remember(post) {
                    PostContent
                        .blocks(post)
                        .withIndex()
                        .filterNot { (_, block) -> block is PostBlock.Image && block.image.altText.isBlank() }
                }

            WearScreenList(modifier = modifier) {
                item(key = "header") {
                    Column(
                        modifier =
                            Modifier
                                .fillMaxWidth()
                                .testTag("detail-header")
                                .minimumVerticalContentPadding(
                                    TextDefaults.minimumTopListContentPadding,
                                    TextDefaults.minimumBottomListContentPadding,
                                ).padding(horizontal = 4.dp),
                        verticalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        if (!date.isNullOrBlank()) {
                            Text(
                                text = date,
                                fontSize = 11.sp,
                                color = WearColors.Accent,
                                textAlign = TextAlign.Center,
                                // The top of a round screen is narrow, and a date is long in some languages
                                modifier = Modifier.fillMaxWidth().padding(horizontal = 20.dp),
                            )
                        }
                        Text(
                            text = post.title,
                            fontSize = 15.sp,
                            fontWeight = FontWeight.Bold,
                            color = WearColors.OnSurface,
                            textAlign = TextAlign.Center,
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }
                }

                snapshot.visibleError?.let { refreshError ->
                    item(key = "refresh-error") {
                        WearRetryCard(
                            error = refreshError,
                            onRetry = { scope.launch { queryState.load(slug, refresh = true) } },
                        )
                    }
                }

                items(items = visibleBlocks, key = { "block-${it.index}" }) { indexedBlock ->
                    WearPostBlockView(
                        block = indexedBlock.value,
                        modifier =
                            Modifier
                                .testTag("post-block-${indexedBlock.index}")
                                .minimumVerticalContentPadding(
                                    TextDefaults.minimumTopListContentPadding,
                                    TextDefaults.minimumBottomListContentPadding,
                                ),
                    )
                }
            }
        }
    }
}

@Composable
private fun WearPostBlockView(
    block: PostBlock,
    modifier: Modifier = Modifier,
) {
    when (block) {
        is PostBlock.Heading -> {
            Text(
                text = buildWearLexicalText(block.runs),
                fontSize = if (block.level <= 2) 15.sp else 14.sp,
                fontWeight = FontWeight.Bold,
                color = WearColors.Accent,
                modifier = modifier.fillMaxWidth().padding(horizontal = 4.dp).semantics { heading() },
            )
        }

        is PostBlock.Paragraph -> {
            Text(
                text = buildWearLexicalText(block.runs),
                fontSize = 13.sp,
                lineHeight = 18.sp,
                color = WearColors.OnSurface,
                modifier = modifier.fillMaxWidth().padding(horizontal = 4.dp),
            )
        }

        is PostBlock.Quote -> {
            Text(
                text = buildWearLexicalText(block.runs),
                fontSize = 13.sp,
                lineHeight = 18.sp,
                fontStyle = FontStyle.Italic,
                color = WearColors.OnSurfaceVariant,
                modifier =
                    modifier
                        .fillMaxWidth()
                        .drawBehind {
                            drawLine(
                                color = WearColors.Accent,
                                start = Offset(0f, 0f),
                                end = Offset(0f, size.height),
                                strokeWidth = 2.dp.toPx(),
                            )
                        }.padding(start = 8.dp, end = 4.dp),
            )
        }

        is PostBlock.Code -> {
            Text(
                text = block.plainText,
                fontSize = 12.sp,
                fontFamily = FontFamily.Monospace,
                color = WearColors.OnSurface,
                modifier =
                    modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(8.dp))
                        .background(WearColors.Surface)
                        .padding(8.dp),
            )
        }

        is PostBlock.BulletOrNumberList -> {
            WearListBlockView(list = block.list, depth = 0, modifier = modifier)
        }

        is PostBlock.Image -> {
            block.image.altText.takeIf { it.isNotBlank() }?.let { caption ->
                Text(
                    text = caption,
                    fontSize = 12.sp,
                    color = WearColors.OnSurfaceVariant,
                    modifier = modifier.fillMaxWidth().padding(horizontal = 4.dp),
                )
            }
        }

        is PostBlock.Album -> {
            val album = block.album
            Column(
                modifier =
                    modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(12.dp))
                        .background(WearColors.Surface)
                        .padding(10.dp),
                verticalArrangement = Arrangement.spacedBy(2.dp),
            ) {
                Text(
                    text = album.albumName?.takeIf { it.isNotBlank() } ?: album.plainTitle ?: stringResource(R.string.album),
                    fontSize = 13.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = WearColors.OnSurface,
                )
                album.artistName?.takeIf { it.isNotBlank() }?.let { artistName ->
                    Text(
                        text = artistName,
                        fontSize = 12.sp,
                        color = WearColors.OnSurfaceVariant,
                    )
                }
            }
        }

        is PostBlock.Video -> {
            Text(
                text = block.video.title.takeIf { it.isNotBlank() } ?: stringResource(R.string.video_label),
                fontSize = 12.sp,
                color = WearColors.OnSurfaceVariant,
                modifier =
                    modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(10.dp))
                        .background(WearColors.Surface)
                        .padding(8.dp),
            )
        }
    }
}

@Composable
private fun WearListBlockView(
    list: ListBlock,
    depth: Int,
    modifier: Modifier = Modifier,
) {
    Column(
        modifier = modifier.fillMaxWidth().padding(start = (depth * 10 + 4).dp, end = 4.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        list.items.forEachIndexed { idx, item ->
            val marker = if (list.numbered) "${list.start + idx}." else "\u2022"
            if (item.runs.isNotEmpty()) {
                Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text(
                        text = marker,
                        fontSize = 13.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = WearColors.Accent,
                    )
                    Text(
                        text = buildWearLexicalText(item.runs),
                        fontSize = 13.sp,
                        lineHeight = 18.sp,
                        color = WearColors.OnSurface,
                        modifier = Modifier.weight(1f),
                    )
                }
            }
            for (nested in item.lists) {
                WearListBlockView(list = nested, depth = depth + 1)
            }
        }
    }
}

@Composable
fun WearStatsScreen(
    client: HighForThisClient,
    freshnessGeneration: Int,
    onNavigate: (WearRoute) -> Unit,
    modifier: Modifier = Modifier,
) {
    val queryState =
        rememberWearRouteState("stats") {
            QueryState<Int, ShowStatsQuery.Data> { limit, policy ->
                client.data(ShowStatsQuery(leaders = limit), cachePolicy = policy)
            }
        }
    val snapshot by queryState.state.collectAsStateWithLifecycle()
    val scope = rememberCoroutineScope()
    val locale = LocalLocale.current.platformLocale
    var subject by rememberSaveable { mutableStateOf(StatsSubject.ARTISTS) }

    LaunchedEffect(freshnessGeneration) {
        queryState.load(StatsBoard.DEFAULT_LEADER_LIMIT, generation = freshnessGeneration)
    }

    val data = snapshot.data
    when {
        data == null && snapshot.visibleError == null -> {
            WearLoadingView(modifier = modifier)
        }

        data == null && snapshot.visibleError != null -> {
            WearLoadFailedView(
                error = snapshot.visibleError!!,
                onRetry = { scope.launch { queryState.load(StatsBoard.DEFAULT_LEADER_LIMIT, refresh = true) } },
                modifier = modifier,
            )
        }

        data != null -> {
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
            val navigateEntity: (StatsEntity) -> Unit = { entity ->
                when (entity.subject) {
                    StatsSubject.ARTISTS -> onNavigate(WearRoute.ArtistDetail(entity.slug, entity.name))
                    StatsSubject.VENUES -> onNavigate(WearRoute.VenueDetail(entity.slug, entity.name))
                }
            }

            WearScreenList(modifier = modifier) {
                item(key = "title") {
                    WearScreenTitle(title = stringResource(R.string.stats))
                }

                snapshot.visibleError?.let { refreshError ->
                    item(key = "refresh-error") {
                        WearRetryCard(
                            error = refreshError,
                            onRetry = { scope.launch { queryState.load(StatsBoard.DEFAULT_LEADER_LIMIT, refresh = true) } },
                        )
                    }
                }

                item(key = "totals") {
                    Column(
                        modifier =
                            Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(14.dp))
                                .background(WearColors.Surface)
                                .padding(horizontal = 12.dp, vertical = 8.dp),
                        verticalArrangement = Arrangement.spacedBy(2.dp),
                    ) {
                        WearTotalRow(stringResource(R.string.shows), data.showTotals.shows, locale)
                        WearTotalRow(stringResource(R.string.artists), data.showTotals.artists, locale)
                        WearTotalRow(stringResource(R.string.venues), data.showTotals.venues, locale)
                    }
                }

                item(key = "subject-toggle") {
                    val subjectLabel =
                        stringResource(
                            if (subject == StatsSubject.ARTISTS) R.string.artists else R.string.venues,
                        )
                    WearListButton(
                        onClick = {
                            subject =
                                if (subject == StatsSubject.ARTISTS) {
                                    StatsSubject.VENUES
                                } else {
                                    StatsSubject.ARTISTS
                                }
                        },
                        title = stringResource(R.string.titled_value, stringResource(R.string.stats_for), subjectLabel),
                        modifier = Modifier.testTag("stats-subject"),
                    )
                }

                if (board.leaders.isEmpty() && board.tiers.isEmpty()) {
                    item(key = "empty") {
                        WearEmptyMessage(message = stringResource(R.string.no_stats))
                    }
                } else {
                    if (board.leaders.isNotEmpty()) {
                        item(key = "leaders-header") {
                            WearSectionLabel(
                                title =
                                    stringResource(
                                        if (subject == StatsSubject.ARTISTS) R.string.most_seen else R.string.most_visited,
                                    ),
                            )
                        }
                        items(items = board.leaders, key = { "leader-${it.entity.slug}" }) { leader ->
                            WearRowCard(
                                eyebrow = stringResource(R.string.rank_format, leader.rank),
                                title = leader.entity.name,
                                detail = pluralStringResource(R.plurals.show_count, leader.count, leader.count),
                                onClick = { navigateEntity(leader.entity) },
                                modifier = Modifier.testTag("stats-${leader.entity.slug}"),
                            )
                        }
                    }

                    for (tier in board.tiers) {
                        item(key = "tier-${tier.count}") {
                            WearSectionLabel(
                                title = pluralStringResource(R.plurals.show_count, tier.count, tier.count),
                            )
                        }
                        items(items = tier.entries, key = { "tier-${tier.count}-${it.entity.slug}" }) { entry ->
                            WearListButton(
                                onClick = { navigateEntity(entry.entity) },
                                title = entry.entity.name,
                                modifier = Modifier.testTag("stats-${entry.entity.slug}"),
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun WearTotalRow(
    label: String,
    value: Int,
    locale: Locale,
    modifier: Modifier = Modifier,
) {
    val formatted = remember(value, locale) { LocaleFormats.integerFormat(locale).format(value) }
    Row(
        modifier = modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(text = label, fontSize = 12.sp, color = WearColors.OnSurfaceVariant)
        Text(
            text = formatted,
            fontSize = 13.sp,
            fontWeight = FontWeight.Bold,
            fontFamily = FontFamily.Monospace,
            color = WearColors.OnSurface,
        )
    }
}
