package com.highforthis.ui.screens

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.Article
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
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
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLocale
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import coil3.compose.AsyncImage
import com.highforthis.api.PostQuery
import com.highforthis.core.R
import com.highforthis.core.api.Feeds
import com.highforthis.core.api.HighForThisClient
import com.highforthis.core.api.PostFeed
import com.highforthis.core.api.Unfiltered
import com.highforthis.core.model.ApiDates
import com.highforthis.core.model.ListBlock
import com.highforthis.core.model.PostArtwork
import com.highforthis.core.model.PostBlock
import com.highforthis.core.model.PostContent
import com.highforthis.core.model.QueryState
import com.highforthis.core.model.Videos
import com.highforthis.ui.Route
import com.highforthis.ui.components.ClickableListRow
import com.highforthis.ui.components.DetailHeader
import com.highforthis.ui.components.EmptyStateView
import com.highforthis.ui.components.ExternalLinks
import com.highforthis.ui.components.LoadFailedView
import com.highforthis.ui.components.LoadMoreRow
import com.highforthis.ui.components.LoadingStateView
import com.highforthis.ui.components.NotFoundView
import com.highforthis.ui.components.PictureRow
import com.highforthis.ui.components.PostArtworkCollage
import com.highforthis.ui.components.RetryBanner
import com.highforthis.ui.components.RowLabel
import com.highforthis.ui.components.RuledTitle
import com.highforthis.ui.components.SettingsMenu
import com.highforthis.ui.components.WebsiteButton
import com.highforthis.ui.components.buildLexicalAnnotatedString
import com.highforthis.ui.components.isLargeText
import com.highforthis.ui.components.withoutBottom
import java.util.UUID
import kotlinx.coroutines.launch

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PostsScreen(
    client: HighForThisClient,
    freshnessGeneration: Int,
    wideLayout: Boolean,
    onNavigate: (Route) -> Unit,
    modifier: Modifier = Modifier,
    retainedFeed: PostFeed? = null,
    selectedPostSlug: String? = null,
) {
    val feed = retainedFeed ?: retain(client) { Feeds.posts(client) }
    val snapshot by feed.state.collectAsStateWithLifecycle()
    val scope = rememberCoroutineScope()
    val listState = rememberLazyListState()
    val locale = LocalLocale.current.platformLocale
    val artworkSeed = rememberSaveable { UUID.randomUUID().toString() }
    val artworkWidth = if (isLargeText()) PostArtwork.LARGE_TEXT_WIDTH else PostArtwork.DEFAULT_WIDTH

    LaunchedEffect(freshnessGeneration) {
        feed.load(Unfiltered, generation = freshnessGeneration)
    }

    Scaffold(
        modifier = modifier,
        topBar = {
            TopAppBar(
                title = { Text(text = stringResource(R.string.posts)) },
                actions = { SettingsMenu() },
            )
        },
    ) { innerPadding ->
        val bottomInset = innerPadding.calculateBottomPadding()
        val isRefreshing = snapshot.isLoading && snapshot.hasLoaded && !snapshot.isLoadingMore
        PullToRefreshBox(
            isRefreshing = isRefreshing,
            onRefresh = { scope.launch { feed.load(Unfiltered, refresh = true) } },
            modifier =
                Modifier
                    .fillMaxSize()
                    .padding(innerPadding.withoutBottom()),
        ) {
            Box(modifier = Modifier.fillMaxSize()) {
                when {
                    !snapshot.hasLoaded && snapshot.error != null -> {
                        LoadFailedView(
                            error = snapshot.error!!,
                            onRetry = { scope.launch { feed.retry() } },
                            modifier = Modifier.align(Alignment.Center),
                        )
                    }

                    !snapshot.hasLoaded -> {
                        LoadingStateView(modifier = Modifier.align(Alignment.Center))
                    }

                    else -> {
                        LazyColumn(
                            state = listState,
                            modifier = Modifier.fillMaxSize(),
                            contentPadding = PaddingValues(bottom = bottomInset + if (snapshot.error != null) 88.dp else 24.dp),
                        ) {
                            if (snapshot.items.isEmpty()) {
                                item(key = "empty") {
                                    EmptyStateView(
                                        icon = Icons.AutoMirrored.Filled.Article,
                                        message = stringResource(R.string.no_posts),
                                        modifier = Modifier.padding(top = 48.dp),
                                    )
                                }
                            } else {
                                items(items = snapshot.items, key = { it.id }) { post ->
                                    val date = remember(post.date, locale) { ApiDates.postedDate(post.date, locale) }
                                    val collage =
                                        remember(post, artworkWidth, artworkSeed) {
                                            PostArtwork.select(post, width = artworkWidth, seed = artworkSeed)
                                        }
                                    ClickableListRow(
                                        onClick = {
                                            onNavigate(Route.PostDetail(slug = post.slug, title = post.title))
                                        },
                                        modifier = Modifier.testTag("post-${post.slug}"),
                                        selected = post.slug == selectedPostSlug,
                                    ) {
                                        PictureRow(
                                            wideLayout = wideLayout,
                                            phoneImageWidth = 100.dp,
                                            regularImageWidth = 140.dp,
                                            image =
                                                if (collage.isNotEmpty()) {
                                                    { imageMod ->
                                                        PostArtworkCollage(images = collage, modifier = imageMod)
                                                    }
                                                } else {
                                                    null
                                                },
                                            content = {
                                                RowLabel(eyebrow = date, title = post.title)
                                            },
                                        )
                                    }
                                }
                            }

                            if (snapshot.hasNextPage) {
                                item(key = "load-more") {
                                    LoadMoreRow(
                                        isLoading = snapshot.isLoadingMore,
                                        enabled = !snapshot.isLoading && snapshot.error == null,
                                        onLoadMore = { scope.launch { feed.loadMore() } },
                                    )
                                }
                            }
                        }
                    }
                }

                if (snapshot.hasLoaded && snapshot.error != null) {
                    RetryBanner(
                        error = snapshot.error!!,
                        onRetry = { scope.launch { feed.retry() } },
                        modifier = Modifier.align(Alignment.BottomCenter).padding(bottom = bottomInset),
                    )
                }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PostDetailScreen(
    client: HighForThisClient,
    slug: String,
    initialTitle: String,
    freshnessGeneration: Int,
    onBack: (() -> Unit)?,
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
    val locale = LocalLocale.current.platformLocale

    LaunchedEffect(slug, freshnessGeneration) {
        queryState.load(slug, generation = freshnessGeneration)
    }

    val post = snapshot.data?.post
    val title = post?.title ?: initialTitle
    val blocks = remember(post) { post?.let { PostContent.blocks(it) }.orEmpty() }
    val showBarTitle by remember(post) {
        derivedStateOf { post == null || listState.firstVisibleItemIndex > 0 }
    }
    val barTitleAlpha by animateFloatAsState(
        targetValue = if (showBarTitle) 1f else 0f,
        label = "post-detail-title",
    )

    Scaffold(
        modifier = modifier,
        topBar = {
            TopAppBar(
                title = {
                    Text(
                        text = title,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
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
            )
        },
    ) { innerPadding ->
        val bottomInset = innerPadding.calculateBottomPadding()
        PullToRefreshBox(
            isRefreshing = snapshot.isLoading && snapshot.data != null,
            onRefresh = { scope.launch { queryState.load(slug, refresh = true) } },
            modifier =
                Modifier
                    .fillMaxSize()
                    .padding(innerPadding.withoutBottom()),
        ) {
            Box(modifier = Modifier.fillMaxSize()) {
                when {
                    snapshot.data == null && snapshot.visibleError != null -> {
                        LoadFailedView(
                            error = snapshot.visibleError!!,
                            onRetry = { scope.launch { queryState.load(slug, refresh = true) } },
                            modifier = Modifier.align(Alignment.Center),
                        )
                    }

                    snapshot.data == null -> {
                        LoadingStateView(modifier = Modifier.align(Alignment.Center))
                    }

                    snapshot.data != null && post == null -> {
                        NotFoundView(modifier = Modifier.align(Alignment.Center))
                    }

                    post != null -> {
                        val date = remember(post.date, locale) { ApiDates.postedDay(post.date, locale) }
                        LazyColumn(
                            state = listState,
                            modifier = Modifier.fillMaxSize(),
                            horizontalAlignment = Alignment.CenterHorizontally,
                            contentPadding =
                                PaddingValues(
                                    start = 16.dp,
                                    end = 16.dp,
                                    top = 12.dp,
                                    bottom = bottomInset + if (snapshot.visibleError != null) 88.dp else 32.dp,
                                ),
                            verticalArrangement = Arrangement.spacedBy(20.dp),
                        ) {
                            item(key = "post-header") {
                                DetailHeader(
                                    eyebrow = date ?: stringResource(R.string.posts),
                                    title = post.title,
                                    modifier = Modifier.widthIn(max = 680.dp),
                                )
                            }

                            itemsIndexed(
                                items = blocks,
                                key = { index, _ -> "post-block-$index" },
                            ) { index, block ->
                                Column(
                                    modifier =
                                        Modifier
                                            .widthIn(max = 680.dp)
                                            .fillMaxWidth()
                                            .testTag("post-block-$index"),
                                ) {
                                    if (block.extraTopSpacingDp > 0) {
                                        Spacer(modifier = Modifier.height(block.extraTopSpacingDp.dp))
                                    }
                                    PostBlockView(block = block)
                                }
                            }
                        }
                    }
                }

                if (snapshot.data != null && snapshot.visibleError != null) {
                    RetryBanner(
                        error = snapshot.visibleError!!,
                        onRetry = { scope.launch { queryState.load(slug, refresh = true) } },
                        modifier = Modifier.align(Alignment.BottomCenter).padding(bottom = bottomInset),
                    )
                }
            }
        }
    }
}

@Composable
private fun PostBlockView(
    block: PostBlock,
    modifier: Modifier = Modifier,
) {
    val context = LocalContext.current
    Box(modifier = modifier) {
        when (block) {
            is PostBlock.Heading -> {
                val annotated = buildLexicalAnnotatedString(block.runs)
                SelectionContainer {
                    if (block.level == 3) {
                        RuledTitle(text = annotated)
                    } else {
                        val style =
                            when (block.level) {
                                1 -> MaterialTheme.typography.headlineMedium.copy(fontWeight = FontWeight.Black)
                                2 -> MaterialTheme.typography.headlineSmall.copy(fontWeight = FontWeight.Bold)
                                else -> MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.Bold)
                            }
                        Text(
                            text = annotated,
                            style = style,
                            color = MaterialTheme.colorScheme.onSurface,
                            modifier = Modifier.semantics { heading() },
                        )
                    }
                }
            }

            is PostBlock.Paragraph -> {
                SelectionContainer {
                    Text(
                        text = buildLexicalAnnotatedString(block.runs),
                        style = MaterialTheme.typography.bodyLarge,
                        color = MaterialTheme.colorScheme.onSurface,
                    )
                }
            }

            is PostBlock.Quote -> {
                val accent = MaterialTheme.colorScheme.primary
                SelectionContainer {
                    Box(
                        modifier =
                            Modifier
                                .fillMaxWidth()
                                .drawBehind {
                                    drawLine(
                                        color = accent,
                                        start = Offset(1.5.dp.toPx(), 0f),
                                        end = Offset(1.5.dp.toPx(), size.height),
                                        strokeWidth = 3.dp.toPx(),
                                    )
                                }.padding(start = 16.dp, top = 2.dp, bottom = 2.dp),
                    ) {
                        Text(
                            text = buildLexicalAnnotatedString(block.runs),
                            style = MaterialTheme.typography.bodyLarge.copy(fontStyle = FontStyle.Italic),
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                }
            }

            is PostBlock.Code -> {
                SelectionContainer {
                    Box(
                        modifier =
                            Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(8.dp))
                                .background(MaterialTheme.colorScheme.surfaceContainer)
                                .horizontalScroll(rememberScrollState())
                                .padding(14.dp),
                    ) {
                        Text(
                            text = block.plainText,
                            style = MaterialTheme.typography.bodyMedium.copy(fontFamily = FontFamily.Monospace),
                            color = MaterialTheme.colorScheme.onSurface,
                        )
                    }
                }
            }

            is PostBlock.BulletOrNumberList -> {
                SelectionContainer {
                    NestedListView(list = block.list, depth = 0)
                }
            }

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
                    SelectionContainer {
                        RuledTitle(text = titleAnnotated)
                    }
                    if (album.coverUrl != null) {
                        AsyncImage(
                            model = album.coverUrl,
                            contentDescription = album.plainTitle ?: stringResource(R.string.album_on_apple_music),
                            contentScale = ContentScale.Crop,
                            modifier =
                                Modifier
                                    .widthIn(max = 640.dp)
                                    .fillMaxWidth()
                                    .aspectRatio(1f)
                                    .clip(RoundedCornerShape(8.dp))
                                    .background(MaterialTheme.colorScheme.surfaceContainerHigh),
                        )
                    }
                    WebsiteButton(
                        label = stringResource(R.string.listen_on_apple_music),
                        url = album.url,
                    )
                }
            }

            is PostBlock.Image -> {
                AsyncImage(
                    model = block.image.url,
                    contentDescription = block.image.altText.takeIf { it.isNotBlank() },
                    contentScale = ContentScale.Crop,
                    modifier =
                        Modifier
                            .fillMaxWidth()
                            .aspectRatio(
                                block.image.aspectRatio
                                    .toFloat()
                                    .coerceIn(0.35f, 3.0f),
                            ).clip(RoundedCornerShape(8.dp))
                            .background(MaterialTheme.colorScheme.surfaceContainerHigh),
                )
            }

            is PostBlock.Video -> {
                val watchUrl = remember(block.video.dataId) { Videos.youtubeWatchUrl(block.video.dataId) }
                Column(
                    modifier =
                        Modifier
                            .fillMaxWidth()
                            .clickable(enabled = watchUrl != null) {
                                if (watchUrl != null) ExternalLinks.openWebUrl(context, watchUrl)
                            },
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    VideoThumbnailCard(
                        video = block.video,
                        showPlayBadge = true,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    Text(
                        text = block.video.title,
                        style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold),
                        color = MaterialTheme.colorScheme.onSurface,
                    )
                }
            }
        }
    }
}

@Composable
private fun NestedListView(
    list: ListBlock,
    depth: Int,
    modifier: Modifier = Modifier,
) {
    Column(
        modifier =
            modifier
                .fillMaxWidth()
                .padding(start = if (depth == 0) 0.dp else 18.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        list.items.forEachIndexed { index, item ->
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                if (item.runs.isNotEmpty()) {
                    val prefix = if (list.numbered) "${list.start + index}. " else "\u2022 "
                    val formatted = buildLexicalAnnotatedString(item.runs)
                    val combined =
                        buildAnnotatedString {
                            append(prefix)
                            append(formatted)
                        }
                    Row(modifier = Modifier.fillMaxWidth()) {
                        Text(
                            text = combined,
                            style = MaterialTheme.typography.bodyLarge,
                            color = MaterialTheme.colorScheme.onSurface,
                        )
                    }
                }
                for (nested in item.lists) {
                    NestedListView(list = nested, depth = depth + 1)
                }
            }
        }
    }
}
