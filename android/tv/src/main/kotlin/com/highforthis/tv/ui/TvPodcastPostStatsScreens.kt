package com.highforthis.tv.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Article
import androidx.compose.material.icons.automirrored.filled.VolumeOff
import androidx.compose.material.icons.filled.GraphicEq
import androidx.compose.material.icons.filled.Podcasts
import androidx.compose.material3.HorizontalDivider
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.retain.retain
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.focusRestorer
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalLocale
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.tv.material3.Button
import androidx.tv.material3.ButtonDefaults
import androidx.tv.material3.Icon
import androidx.tv.material3.Text
import coil3.compose.AsyncImage
import com.highforthis.api.PodcastQuery
import com.highforthis.api.PostQuery
import com.highforthis.api.ShowStatsQuery
import com.highforthis.core.R
import com.highforthis.core.api.Feeds
import com.highforthis.core.api.HighForThisClient
import com.highforthis.core.api.PodcastFeed
import com.highforthis.core.api.PostFeed
import com.highforthis.core.api.Unfiltered
import com.highforthis.core.model.ApiDates
import com.highforthis.core.model.ListBlock
import com.highforthis.core.model.LocaleFormats
import com.highforthis.core.model.PodcastEpisode
import com.highforthis.core.model.PostArtwork
import com.highforthis.core.model.PostBlock
import com.highforthis.core.model.PostContent
import com.highforthis.core.model.QueryState
import com.highforthis.core.model.StatsBoard
import com.highforthis.core.model.StatsEntity
import com.highforthis.core.model.StatsSubject
import com.highforthis.core.model.StatsTotals
import com.highforthis.core.model.Videos
import com.highforthis.core.playback.PodcastPlayer
import java.util.UUID
import kotlinx.coroutines.launch

@Composable
fun TvPodcastsScreen(
    client: HighForThisClient,
    freshnessGeneration: Int,
    onNavigate: (TvRoute) -> Unit,
    modifier: Modifier = Modifier,
    retainedFeed: PodcastFeed? = null,
) {
    val feed = retainedFeed ?: retain(client) { Feeds.podcasts(client) }
    val snapshot by feed.state.collectAsStateWithLifecycle()
    val scope = rememberCoroutineScope()
    val listState = rememberLazyListState()
    val focus = rememberTvScreenFocus()
    val locale = LocalLocale.current.platformLocale

    LaunchedEffect(freshnessGeneration) {
        feed.load(Unfiltered, generation = freshnessGeneration)
    }

    Column(modifier = modifier.fillMaxSize()) {
        Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
            when {
                !snapshot.hasLoaded && snapshot.error != null -> {
                    TvLoadFailedView(
                        error = snapshot.error!!,
                        onRetry = { scope.launch { feed.retry() } },
                        modifier = Modifier.align(Alignment.Center),
                    )
                }

                !snapshot.hasLoaded -> {
                    TvLoadingView(Modifier.align(Alignment.Center))
                }

                else -> {
                    LazyColumn(
                        state = listState,
                        modifier = Modifier.fillMaxSize().tvFocusList(focus).focusRestorer(),
                        contentPadding = PaddingValues(horizontal = 48.dp, vertical = 20.dp),
                        verticalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        if (snapshot.items.isEmpty()) {
                            item(key = "empty") {
                                TvFocusableReadingBlock {
                                    TvEmptyView(Icons.Default.Podcasts, stringResource(R.string.no_podcast_episodes))
                                }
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
                                val preview = remember(podcast.description) { PodcastEpisode.preview(podcast.description) }
                                TvPlatter(
                                    onClick = {
                                        focus.leaveFrom(podcast.id)
                                        onNavigate(TvRoute.PodcastDetail(podcast.id, podcast.title))
                                    },
                                    modifier = Modifier.tvFocusRow(focus, podcast.id).testTag("podcast-${podcast.id}"),
                                ) {
                                    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                        if (!eyebrow.isNullOrBlank()) {
                                            TvEyebrow(text = eyebrow)
                                        }
                                        Text(text = podcast.title, fontSize = 20.sp, fontWeight = FontWeight.SemiBold)
                                        if (!preview.isNullOrBlank()) {
                                            Text(
                                                text = preview,
                                                fontSize = 15.sp,
                                                color = TvColors.OnSurfaceVariant,
                                                maxLines = 2,
                                                overflow = TextOverflow.Ellipsis,
                                            )
                                        }
                                    }
                                }
                            }
                        }

                        if (snapshot.hasNextPage) {
                            item(key = "load-more") {
                                TvLoadMorePlatter(
                                    snapshot = snapshot,
                                    focus = focus,
                                    onLoadMore = { scope.launch { focus.loadMore(feed) { it.id } } },
                                )
                            }
                        }
                    }
                }
            }
        }

        if (snapshot.hasLoaded && snapshot.error != null && !snapshot.nextPageFailed) {
            TvRetryBanner(
                error = snapshot.error!!,
                onRetry = { scope.launch { feed.retry() } },
                modifier = Modifier.padding(horizontal = 48.dp, vertical = 12.dp),
            )
        }
    }
}

@Composable
fun TvPodcastDetailScreen(
    client: HighForThisClient,
    player: PodcastPlayer,
    podcastId: String,
    freshnessGeneration: Int,
    modifier: Modifier = Modifier,
) {
    val queryState =
        retain(client) {
            QueryState<String, PodcastQuery.Data> { id, policy ->
                client.data(PodcastQuery(id = id), cachePolicy = policy)
            }
        }
    val snapshot by queryState.state.collectAsStateWithLifecycle()
    val scope = rememberCoroutineScope()
    val listState = rememberLazyListState()
    val locale = LocalLocale.current.platformLocale

    // An episode starts on Play, or on its title if there's nothing to play.
    val focus = rememberTvScreenFocus(start = "start")

    LaunchedEffect(podcastId, freshnessGeneration) {
        queryState.load(podcastId, generation = freshnessGeneration)
    }

    val podcast = snapshot.data?.podcast
    Column(modifier = modifier.fillMaxSize()) {
        Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
            when {
                snapshot.data == null && snapshot.visibleError != null -> {
                    TvLoadFailedView(
                        error = snapshot.visibleError!!,
                        onRetry = { scope.launch { queryState.load(podcastId, refresh = true) } },
                        modifier = Modifier.align(Alignment.Center),
                        takesFocus = true,
                    )
                }

                snapshot.data == null -> {
                    TvLoadingView(Modifier.align(Alignment.Center))
                }

                snapshot.data != null && podcast == null -> {
                    TvNotFoundView(Modifier.align(Alignment.Center))
                }

                podcast != null -> {
                    val date = remember(podcast.date, locale) { ApiDates.postedDay(podcast.date, locale) }
                    val length =
                        remember(podcast.audio?.duration, locale) {
                            PodcastEpisode.formatDuration(podcast.audio?.duration, wide = true, locale = locale)
                        }
                    val eyebrow =
                        when {
                            date != null && length != null -> stringResource(R.string.date_and_duration, date, length)
                            date != null -> date
                            length != null -> length
                            else -> stringResource(R.string.podcast)
                        }
                    val playable = remember(podcast) { PodcastEpisode.playable(podcast) }
                    val paragraphs =
                        remember(podcast.description) {
                            podcast.description
                                .trim()
                                .split(Regex("""\n\s*\n"""))
                                .map { it.trim() }
                                .filter { it.isNotEmpty() }
                        }

                    LazyColumn(
                        state = listState,
                        modifier = Modifier.fillMaxSize().tvFocusList(focus),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        contentPadding = PaddingValues(horizontal = 48.dp, vertical = 24.dp),
                        verticalArrangement = Arrangement.spacedBy(20.dp),
                    ) {
                        item(key = "header") {
                            TvFocusableReadingBlock(
                                modifier =
                                    Modifier
                                        .then(if (playable == null) Modifier.tvFocusRow(focus, "start") else Modifier)
                                        .widthIn(max = 960.dp),
                            ) {
                                TvDetailHeader(
                                    eyebrow = eyebrow,
                                    title = podcast.title,
                                )
                            }
                        }

                        item(key = "controls") {
                            Box(modifier = Modifier.widthIn(max = 960.dp).fillMaxWidth()) {
                                if (playable != null) {
                                    TvPlaybackControls(
                                        episode = playable,
                                        player = player,
                                        playModifier = Modifier.tvFocusRow(focus, "start"),
                                    )
                                } else {
                                    TvFocusableReadingBlock {
                                        Row(
                                            horizontalArrangement = Arrangement.spacedBy(12.dp),
                                            verticalAlignment = Alignment.CenterVertically,
                                        ) {
                                            Icon(
                                                imageVector = Icons.AutoMirrored.Filled.VolumeOff,
                                                contentDescription = null,
                                                tint = TvColors.OnSurfaceVariant,
                                            )
                                            Text(
                                                text = stringResource(R.string.audio_unavailable),
                                                fontSize = 18.sp,
                                                color = TvColors.OnSurfaceVariant,
                                            )
                                        }
                                    }
                                }
                            }
                        }

                        itemsIndexed(items = paragraphs, key = { idx, _ -> "description-$idx" }) { _, paragraph ->
                            TvFocusableReadingBlock(modifier = Modifier.widthIn(max = 960.dp)) {
                                Text(
                                    text = paragraph,
                                    fontSize = 20.sp,
                                    lineHeight = 30.sp,
                                    color = TvColors.OnSurface,
                                )
                            }
                        }
                    }
                }
            }
        }

        if (snapshot.data != null && snapshot.visibleError != null) {
            TvRetryBanner(
                error = snapshot.visibleError!!,
                onRetry = { scope.launch { queryState.load(podcastId, refresh = true) } },
                modifier = Modifier.padding(horizontal = 48.dp, vertical = 12.dp),
            )
        }
    }
}

@Composable
fun TvNowPlayingScreen(
    player: PodcastPlayer,
    onStopped: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val episode = player.episodeChanges.collectAsStateWithLifecycle(initialValue = player.currentEpisode).value ?: return
    val playRequester = remember { FocusRequester() }
    Box(
        modifier = modifier.fillMaxSize(),
        contentAlignment = Alignment.Center,
    ) {
        Column(
            // Down from the tab bar goes to Play: the nearest button can be Stop, which scrolls past the rest.
            modifier =
                Modifier
                    .focusRestorer(playRequester)
                    .verticalScroll(rememberScrollState())
                    .padding(48.dp)
                    .widthIn(max = 720.dp)
                    .fillMaxWidth(),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(24.dp),
        ) {
            Icon(
                imageVector = Icons.Default.GraphicEq,
                contentDescription = null,
                tint = TvColors.Accent,
                modifier = Modifier.size(64.dp),
            )
            Text(
                text = episode.title,
                fontSize = 28.sp,
                lineHeight = 36.sp,
                fontWeight = FontWeight.Bold,
                textAlign = TextAlign.Center,
            )
            TvPlaybackControls(
                episode = episode,
                player = player,
                playModifier = Modifier.focusRequester(playRequester),
            )
            Button(
                onClick = {
                    player.stop()
                    onStopped()
                },
                colors =
                    ButtonDefaults.colors(
                        containerColor = TvColors.ErrorContainer,
                        contentColor = TvColors.OnSurface,
                        focusedContainerColor = TvColors.Error,
                        focusedContentColor = Color.Black,
                    ),
                modifier = Modifier.testTag("stop-playback"),
            ) {
                Text(text = stringResource(R.string.stop_playback), fontWeight = FontWeight.Bold)
            }
        }
    }
}

@Composable
fun TvPostsScreen(
    client: HighForThisClient,
    freshnessGeneration: Int,
    onNavigate: (TvRoute) -> Unit,
    modifier: Modifier = Modifier,
    retainedFeed: PostFeed? = null,
) {
    val feed = retainedFeed ?: retain(client) { Feeds.posts(client) }
    val snapshot by feed.state.collectAsStateWithLifecycle()
    val scope = rememberCoroutineScope()
    val listState = rememberLazyListState()
    val focus = rememberTvScreenFocus()
    val locale = LocalLocale.current.platformLocale
    val artworkSeed = rememberSaveable { UUID.randomUUID().toString() }

    LaunchedEffect(freshnessGeneration) {
        feed.load(Unfiltered, generation = freshnessGeneration)
    }

    Column(modifier = modifier.fillMaxSize()) {
        Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
            when {
                !snapshot.hasLoaded && snapshot.error != null -> {
                    TvLoadFailedView(
                        error = snapshot.error!!,
                        onRetry = { scope.launch { feed.retry() } },
                        modifier = Modifier.align(Alignment.Center),
                    )
                }

                !snapshot.hasLoaded -> {
                    TvLoadingView(Modifier.align(Alignment.Center))
                }

                else -> {
                    LazyColumn(
                        state = listState,
                        modifier = Modifier.fillMaxSize().tvFocusList(focus).focusRestorer(),
                        contentPadding = PaddingValues(horizontal = 48.dp, vertical = 20.dp),
                        verticalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        if (snapshot.items.isEmpty()) {
                            item(key = "empty") {
                                TvFocusableReadingBlock {
                                    TvEmptyView(Icons.AutoMirrored.Filled.Article, stringResource(R.string.no_posts))
                                }
                            }
                        } else {
                            items(items = snapshot.items, key = { it.id }) { post ->
                                val date = remember(post.date, locale) { ApiDates.postedDate(post.date, locale) }
                                val collage =
                                    remember(post, artworkSeed) {
                                        PostArtwork.select(post, width = PostArtwork.DEFAULT_WIDTH, seed = artworkSeed)
                                    }
                                TvPlatter(
                                    onClick = {
                                        focus.leaveFrom(post.id)
                                        onNavigate(TvRoute.PostDetail(post.slug, post.title))
                                    },
                                    modifier = Modifier.tvFocusRow(focus, post.id).testTag("post-${post.slug}"),
                                ) {
                                    Row(
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(20.dp),
                                    ) {
                                        if (collage.isNotEmpty()) {
                                            TvPostArtworkCollage(
                                                images = collage,
                                                modifier = Modifier.width(160.dp),
                                            )
                                        }
                                        Column(
                                            modifier = Modifier.weight(1f),
                                            verticalArrangement = Arrangement.spacedBy(4.dp),
                                        ) {
                                            if (date != null) TvEyebrow(text = date)
                                            Text(text = post.title, fontSize = 20.sp, fontWeight = FontWeight.SemiBold)
                                        }
                                    }
                                }
                            }
                        }

                        if (snapshot.hasNextPage) {
                            item(key = "load-more") {
                                TvLoadMorePlatter(
                                    snapshot = snapshot,
                                    focus = focus,
                                    onLoadMore = { scope.launch { focus.loadMore(feed) { it.id } } },
                                )
                            }
                        }
                    }
                }
            }
        }

        if (snapshot.hasLoaded && snapshot.error != null && !snapshot.nextPageFailed) {
            TvRetryBanner(
                error = snapshot.error!!,
                onRetry = { scope.launch { feed.retry() } },
                modifier = Modifier.padding(horizontal = 48.dp, vertical = 12.dp),
            )
        }
    }
}

@Composable
fun TvPostDetailScreen(
    client: HighForThisClient,
    slug: String,
    freshnessGeneration: Int,
    modifier: Modifier = Modifier,
) {
    val queryState =
        retain(client) {
            QueryState<String, PostQuery.Data> { postSlug, policy ->
                client.data(PostQuery(slug = postSlug), cachePolicy = policy)
            }
        }
    val snapshot by queryState.state.collectAsStateWithLifecycle()
    val scope = rememberCoroutineScope()
    val listState = rememberLazyListState()
    val focus = rememberTvScreenFocus(start = "post-header")
    val locale = LocalLocale.current.platformLocale

    LaunchedEffect(slug, freshnessGeneration) {
        queryState.load(slug, generation = freshnessGeneration)
    }

    val post = snapshot.data?.post
    val blocks = remember(post) { post?.let { PostContent.blocks(it) }.orEmpty() }
    Column(modifier = modifier.fillMaxSize()) {
        Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
            when {
                snapshot.data == null && snapshot.visibleError != null -> {
                    TvLoadFailedView(
                        error = snapshot.visibleError!!,
                        onRetry = { scope.launch { queryState.load(slug, refresh = true) } },
                        modifier = Modifier.align(Alignment.Center),
                        takesFocus = true,
                    )
                }

                snapshot.data == null -> {
                    TvLoadingView(Modifier.align(Alignment.Center))
                }

                snapshot.data != null && post == null -> {
                    TvNotFoundView(Modifier.align(Alignment.Center))
                }

                post != null -> {
                    val date = remember(post.date, locale) { ApiDates.postedDay(post.date, locale) }
                    LazyColumn(
                        state = listState,
                        modifier = Modifier.fillMaxSize().tvFocusList(focus),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        contentPadding = PaddingValues(horizontal = 48.dp, vertical = 24.dp),
                        verticalArrangement = Arrangement.spacedBy(16.dp),
                    ) {
                        item(key = "post-header") {
                            TvFocusableReadingBlock(
                                modifier = Modifier.tvFocusRow(focus, "post-header").widthIn(max = 1040.dp),
                            ) {
                                TvDetailHeader(
                                    eyebrow = date ?: stringResource(R.string.posts),
                                    title = post.title,
                                )
                            }
                        }

                        itemsIndexed(items = blocks, key = { idx, _ -> "post-block-$idx" }) { index, block ->
                            Column(modifier = Modifier.widthIn(max = 1040.dp).fillMaxWidth()) {
                                if (block.extraTopSpacingDp > 0) {
                                    Spacer(modifier = Modifier.height(block.extraTopSpacingDp.dp))
                                }
                                TvFocusableReadingBlock(modifier = Modifier.testTag("post-block-$index")) {
                                    TvPostBlockContent(block = block)
                                }
                            }
                        }
                    }
                }
            }
        }

        if (snapshot.data != null && snapshot.visibleError != null) {
            TvRetryBanner(
                error = snapshot.visibleError!!,
                onRetry = { scope.launch { queryState.load(slug, refresh = true) } },
                modifier = Modifier.padding(horizontal = 48.dp, vertical = 12.dp),
            )
        }
    }
}

/** A TV's screen is 540dp high, and the D-pad moves from one block to the next: a taller image is never seen whole. */
private val POST_IMAGE_MAX_HEIGHT = 440.dp

@Composable
private fun TvPostBlockContent(
    block: PostBlock,
    modifier: Modifier = Modifier,
) {
    Box(modifier = modifier) {
        when (block) {
            is PostBlock.Heading -> {
                val annotated = buildTvLexicalText(block.runs)
                if (block.level == 3) {
                    TvRuledTitle(text = annotated)
                } else {
                    Text(
                        text = annotated,
                        fontSize = if (block.level <= 2) 28.sp else 22.sp,
                        fontWeight = FontWeight.Bold,
                        color = TvColors.OnSurface,
                        modifier = Modifier.semantics { heading() },
                    )
                }
            }

            is PostBlock.Paragraph -> {
                Text(
                    text = buildTvLexicalText(block.runs),
                    fontSize = 20.sp,
                    lineHeight = 30.sp,
                    color = TvColors.OnSurface,
                )
            }

            is PostBlock.Quote -> {
                Box(
                    modifier =
                        Modifier
                            .fillMaxWidth()
                            .drawBehind {
                                drawLine(
                                    color = TvColors.Accent,
                                    start = Offset(2.dp.toPx(), 0f),
                                    end = Offset(2.dp.toPx(), size.height),
                                    strokeWidth = 4.dp.toPx(),
                                )
                            }.padding(start = 20.dp),
                ) {
                    Text(
                        text = buildTvLexicalText(block.runs),
                        fontSize = 20.sp,
                        lineHeight = 30.sp,
                        fontStyle = FontStyle.Italic,
                        color = TvColors.OnSurfaceVariant,
                    )
                }
            }

            // TV wraps code blocks rather than scrolling sideways (matching tvOS).
            is PostBlock.Code -> {
                Box(
                    modifier =
                        Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(10.dp))
                            .background(TvColors.Surface)
                            .padding(16.dp),
                ) {
                    Text(
                        text = block.plainText,
                        fontSize = 18.sp,
                        fontFamily = FontFamily.Monospace,
                        color = TvColors.OnSurface,
                    )
                }
            }

            is PostBlock.BulletOrNumberList -> {
                TvNestedListView(list = block.list, depth = 0)
            }

            // TV omits external Apple Music links.
            is PostBlock.Album -> {
                val album = block.album
                Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    val titleAnnotated =
                        if (album.hasTitledHeader) {
                            buildAnnotatedString {
                                append("${album.artistName} \u2013 ")
                                withStyle(SpanStyle(fontStyle = FontStyle.Italic)) {
                                    append(album.albumName.orEmpty())
                                }
                            }
                        } else {
                            buildAnnotatedString { append(stringResource(R.string.album_on_apple_music)) }
                        }
                    TvRuledTitle(text = titleAnnotated)
                    if (album.coverUrl != null) {
                        AsyncImage(
                            model = album.coverUrl,
                            contentDescription = album.plainTitle ?: stringResource(R.string.album_on_apple_music),
                            contentScale = ContentScale.Crop,
                            modifier =
                                Modifier
                                    .size(320.dp)
                                    .clip(RoundedCornerShape(10.dp))
                                    .background(TvColors.Surface),
                        )
                    }
                }
            }

            is PostBlock.Image -> {
                val ratio =
                    block.image.aspectRatio
                        .toFloat()
                        .coerceIn(0.4f, 2.5f)
                AsyncImage(
                    model = block.image.url,
                    contentDescription = block.image.altText.takeIf { it.isNotBlank() },
                    contentScale = ContentScale.Crop,
                    modifier =
                        Modifier
                            .widthIn(max = minOf(720.dp, POST_IMAGE_MAX_HEIGHT * ratio))
                            .fillMaxWidth()
                            .aspectRatio(ratio)
                            .clip(RoundedCornerShape(10.dp))
                            .background(TvColors.Surface),
                )
            }

            // TV cannot open YouTube: thumbnail without play badge, non-clickable.
            is PostBlock.Video -> {
                val thumbUrl = remember(block.video) { Videos.bestThumbnailUrl(block.video) }
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Box(
                        modifier =
                            Modifier
                                .widthIn(max = 520.dp)
                                .fillMaxWidth()
                                .aspectRatio(16f / 9f)
                                .clip(RoundedCornerShape(10.dp))
                                .background(TvColors.Surface),
                    ) {
                        if (thumbUrl != null) {
                            AsyncImage(
                                model = thumbUrl,
                                contentDescription = null,
                                contentScale = ContentScale.Crop,
                                modifier = Modifier.fillMaxSize(),
                            )
                        }
                    }
                    Text(text = block.video.title, fontSize = 18.sp, fontWeight = FontWeight.SemiBold)
                }
            }
        }
    }
}

@Composable
private fun TvNestedListView(
    list: ListBlock,
    depth: Int,
    modifier: Modifier = Modifier,
) {
    Column(
        modifier = modifier.fillMaxWidth().padding(start = if (depth == 0) 0.dp else 24.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        list.items.forEachIndexed { index, item ->
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                if (item.runs.isNotEmpty()) {
                    val prefix = if (list.numbered) "${list.start + index}. " else "\u2022 "
                    val formatted = buildTvLexicalText(item.runs)
                    Text(
                        text =
                            buildAnnotatedString {
                                append(prefix)
                                append(formatted)
                            },
                        fontSize = 20.sp,
                        lineHeight = 28.sp,
                        color = TvColors.OnSurface,
                    )
                }
                for (nested in item.lists) {
                    TvNestedListView(list = nested, depth = depth + 1)
                }
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun TvStatsScreen(
    client: HighForThisClient,
    freshnessGeneration: Int,
    onNavigate: (TvRoute) -> Unit,
    modifier: Modifier = Modifier,
    retainedQueryState: QueryState<Int, ShowStatsQuery.Data>? = null,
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
    val listState = rememberLazyListState()
    val focus = rememberTvScreenFocus()
    var subject by rememberSaveable { mutableStateOf(StatsSubject.ARTISTS) }

    LaunchedEffect(freshnessGeneration) {
        queryState.load(StatsBoard.DEFAULT_LEADER_LIMIT, generation = freshnessGeneration)
    }

    val data = snapshot.data
    Column(modifier = modifier.fillMaxSize()) {
        Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
            when {
                data == null && snapshot.visibleError != null -> {
                    TvLoadFailedView(
                        error = snapshot.visibleError!!,
                        onRetry = { scope.launch { queryState.load(StatsBoard.DEFAULT_LEADER_LIMIT, refresh = true) } },
                        modifier = Modifier.align(Alignment.Center),
                    )
                }

                data == null -> {
                    TvLoadingView(Modifier.align(Alignment.Center))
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
                    val locale = LocalLocale.current.platformLocale
                    val numberFormat = remember(locale) { LocaleFormats.integerFormat(locale) }

                    LazyColumn(
                        state = listState,
                        modifier = Modifier.fillMaxSize().tvFocusList(focus).focusRestorer(),
                        contentPadding = PaddingValues(horizontal = 48.dp, vertical = 20.dp),
                        verticalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        item(key = "header") {
                            TvFocusableReadingBlock {
                                TvDetailHeader(
                                    eyebrow = stringResource(R.string.stats_eyebrow),
                                    title = stringResource(R.string.show_stats_title),
                                )
                            }
                        }
                        item(key = "subject-picker") {
                            Row(
                                horizontalArrangement = Arrangement.spacedBy(14.dp),
                                modifier = Modifier.testTag("stats-subject"),
                            ) {
                                Button(
                                    onClick = { subject = StatsSubject.ARTISTS },
                                    colors =
                                        ButtonDefaults.colors(
                                            containerColor = if (subject == StatsSubject.ARTISTS) TvColors.Accent else TvColors.Surface,
                                            contentColor = if (subject == StatsSubject.ARTISTS) Color.Black else TvColors.OnSurface,
                                            focusedContainerColor = Color.White,
                                            focusedContentColor = Color.Black,
                                        ),
                                    modifier = Modifier.testTag("stats-artists-btn"),
                                ) {
                                    Text(text = stringResource(R.string.artists), fontWeight = FontWeight.Bold)
                                }
                                Button(
                                    onClick = { subject = StatsSubject.VENUES },
                                    colors =
                                        ButtonDefaults.colors(
                                            containerColor = if (subject == StatsSubject.VENUES) TvColors.Accent else TvColors.Surface,
                                            contentColor = if (subject == StatsSubject.VENUES) Color.Black else TvColors.OnSurface,
                                            focusedContainerColor = Color.White,
                                            focusedContentColor = Color.Black,
                                        ),
                                    modifier = Modifier.testTag("stats-venues-btn"),
                                ) {
                                    Text(text = stringResource(R.string.venues), fontWeight = FontWeight.Bold)
                                }
                            }
                        }

                        item(key = "totals") {
                            val tiles =
                                buildList {
                                    add(stringResource(R.string.shows) to numberFormat.format(totals.shows))
                                    add(stringResource(R.string.artists) to numberFormat.format(totals.artists))
                                    add(stringResource(R.string.venues) to numberFormat.format(totals.venues))
                                    totals.firstYear?.let { add(stringResource(R.string.since) to it.toString()) }
                                }
                            TvFocusableReadingBlock {
                                Row(
                                    modifier = Modifier.fillMaxWidth().padding(vertical = 8.dp),
                                    horizontalArrangement = Arrangement.spacedBy(16.dp),
                                ) {
                                    for ((label, value) in tiles) {
                                        Column(
                                            modifier =
                                                Modifier
                                                    .weight(1f)
                                                    .clip(RoundedCornerShape(16.dp))
                                                    .background(TvColors.Surface)
                                                    .padding(20.dp),
                                            verticalArrangement = Arrangement.spacedBy(6.dp),
                                        ) {
                                            Text(
                                                text = label.uppercase(locale),
                                                style = TvTypography.Eyebrow,
                                                color = TvColors.OnSurfaceVariant,
                                            )
                                            Text(
                                                text = value,
                                                fontSize = 32.sp,
                                                fontWeight = FontWeight.Black,
                                                fontFamily = FontFamily.Monospace,
                                            )
                                        }
                                    }
                                }
                            }
                        }

                        if (board.leaders.isNotEmpty()) {
                            item(key = "leaders-heading") {
                                TvSectionHeading(
                                    title =
                                        stringResource(
                                            if (subject == StatsSubject.ARTISTS) R.string.most_seen else R.string.most_visited,
                                        ),
                                )
                            }
                            items(items = board.leaders, key = { "leader-${it.entity.slug}" }) { leader ->
                                val rankDescription = stringResource(R.string.rank, leader.rank)
                                val countDescription = pluralStringResource(R.plurals.show_count, leader.count, leader.count)
                                val detailText =
                                    if (leader.place != null && leader.yearsText != null) {
                                        stringResource(R.string.place_and_years, leader.place!!, leader.yearsText!!)
                                    } else {
                                        leader.place ?: leader.yearsText
                                    }
                                val fraction =
                                    if (board.maxCount > 0) {
                                        (leader.count.toFloat() / board.maxCount.toFloat()).coerceIn(0.05f, 1f)
                                    } else {
                                        0f
                                    }
                                TvPlatter(
                                    onClick = {
                                        focus.leaveFrom(leader.entity.slug)
                                        onNavigate(leader.entity.toTvRoute())
                                    },
                                    modifier =
                                        Modifier
                                            .tvFocusRow(focus, leader.entity.slug)
                                            .testTag("stats-${leader.entity.slug}"),
                                ) {
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(16.dp),
                                    ) {
                                        Text(
                                            text = leader.rank.toString(),
                                            fontSize = 22.sp,
                                            fontWeight = FontWeight.Black,
                                            fontFamily = FontFamily.Monospace,
                                            color = if (leader.isPodium) TvColors.Accent else TvColors.OnSurfaceVariant,
                                            modifier =
                                                Modifier
                                                    .width(36.dp)
                                                    .semantics { contentDescription = rankDescription },
                                        )
                                        TvArtistAvatar(
                                            artwork = leader.artworkTemplate,
                                            size = if (leader.isPodium) 60.dp else 44.dp,
                                            fallbackText = if (subject == StatsSubject.VENUES) leader.entity.initials else null,
                                        )
                                        Column(
                                            modifier = Modifier.weight(1f),
                                            verticalArrangement = Arrangement.spacedBy(6.dp),
                                        ) {
                                            Text(
                                                text = leader.entity.name,
                                                fontSize = 20.sp,
                                                fontWeight = FontWeight.Bold,
                                            )
                                            detailText?.let { detail ->
                                                Text(text = detail, fontSize = 14.sp, color = TvColors.OnSurfaceVariant)
                                            }
                                            Box(
                                                modifier =
                                                    Modifier
                                                        .fillMaxWidth()
                                                        .height(6.dp)
                                                        .clip(RoundedCornerShape(999.dp))
                                                        .background(TvColors.Accent.copy(alpha = 0.2f)),
                                            ) {
                                                Box(
                                                    modifier =
                                                        Modifier
                                                            .fillMaxWidth(fraction)
                                                            .height(6.dp)
                                                            .clip(RoundedCornerShape(999.dp))
                                                            .background(TvColors.Accent),
                                                )
                                            }
                                        }
                                        Text(
                                            text = numberFormat.format(leader.count),
                                            fontSize = 24.sp,
                                            fontWeight = FontWeight.Black,
                                            fontFamily = FontFamily.Monospace,
                                            modifier = Modifier.semantics { contentDescription = countDescription },
                                        )
                                    }
                                }
                            }
                        }

                        if (board.tiers.isNotEmpty()) {
                            item(key = "tiers-heading") {
                                TvSectionHeading(
                                    title =
                                        stringResource(
                                            if (subject == StatsSubject.ARTISTS) {
                                                R.string.also_on_the_bill
                                            } else {
                                                R.string.everywhere_else
                                            },
                                        ),
                                )
                            }
                            items(items = board.tiers, key = { "tier-${it.count}" }) { tier ->
                                val tierLabel =
                                    when (tier.count) {
                                        1 -> stringResource(R.string.once)
                                        2 -> stringResource(R.string.twice)
                                        else -> pluralStringResource(R.plurals.times_count, tier.count, tier.count)
                                    }
                                val tierFontSize =
                                    when {
                                        tier.count >= 4 -> 22.sp
                                        tier.count == 3 -> 19.sp
                                        tier.count == 2 -> 17.sp
                                        else -> 15.sp
                                    }
                                Column(
                                    modifier =
                                        Modifier
                                            .fillMaxWidth()
                                            .clip(RoundedCornerShape(20.dp))
                                            .background(TvColors.Surface)
                                            .padding(20.dp),
                                    verticalArrangement = Arrangement.spacedBy(14.dp),
                                    horizontalAlignment = Alignment.CenterHorizontally,
                                ) {
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                                    ) {
                                        HorizontalDivider(modifier = Modifier.weight(1f), color = TvColors.SurfaceFocused)
                                        Text(
                                            text = tierLabel.uppercase(locale),
                                            style = TvTypography.StatsTier,
                                            color = TvColors.Accent,
                                        )
                                        HorizontalDivider(modifier = Modifier.weight(1f), color = TvColors.SurfaceFocused)
                                    }
                                    FlowRow(
                                        horizontalArrangement = Arrangement.spacedBy(12.dp, Alignment.CenterHorizontally),
                                        verticalArrangement = Arrangement.spacedBy(10.dp),
                                    ) {
                                        for (entry in tier.entries) {
                                            Button(
                                                onClick = {
                                                    focus.leaveFrom(entry.entity.slug)
                                                    onNavigate(entry.entity.toTvRoute())
                                                },
                                                modifier =
                                                    Modifier
                                                        .tvFocusRow(focus, entry.entity.slug)
                                                        .testTag("stats-${entry.entity.slug}")
                                                        .semantics { contentDescription = entry.entity.name },
                                            ) {
                                                Text(
                                                    text = entry.entity.name.uppercase(locale),
                                                    fontSize = tierFontSize,
                                                    fontWeight = FontWeight.Black,
                                                )
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }

        if (data != null && snapshot.visibleError != null) {
            TvRetryBanner(
                error = snapshot.visibleError!!,
                onRetry = { scope.launch { queryState.load(StatsBoard.DEFAULT_LEADER_LIMIT, refresh = true) } },
                modifier = Modifier.padding(horizontal = 48.dp, vertical = 12.dp),
            )
        }
    }
}

private fun StatsEntity.toTvRoute(): TvRoute =
    when (subject) {
        StatsSubject.ARTISTS -> TvRoute.ArtistDetail(slug = slug, name = name)
        StatsSubject.VENUES -> TvRoute.VenueDetail(slug = slug, name = name)
    }
