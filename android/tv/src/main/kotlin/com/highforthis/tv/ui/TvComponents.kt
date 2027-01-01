package com.highforthis.tv.ui

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.focusable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.HelpOutline
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Mic
import androidx.compose.material.icons.filled.Pause
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.focus.FocusDirection
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalLocale
import androidx.compose.ui.platform.LocalResources
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.media3.session.R as Media3SessionR
import androidx.tv.material3.Border
import androidx.tv.material3.Button
import androidx.tv.material3.ButtonDefaults
import androidx.tv.material3.ClickableSurfaceDefaults
import androidx.tv.material3.Icon
import androidx.tv.material3.Surface
import androidx.tv.material3.Text
import coil3.compose.AsyncImage
import coil3.compose.SubcomposeAsyncImage
import com.highforthis.core.R
import com.highforthis.core.model.ArtworkTemplate
import com.highforthis.core.model.CursorFeedSnapshot
import com.highforthis.core.model.PlayableEpisode
import com.highforthis.core.model.PodcastEpisode
import com.highforthis.core.model.PostArtworkImage
import com.highforthis.core.model.TextRun
import com.highforthis.core.model.VenueDay
import com.highforthis.core.model.userMessage
import com.highforthis.core.playback.PodcastPlayer
import kotlinx.coroutines.launch

@Composable
fun TvPlatter(
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    content: @Composable () -> Unit,
) {
    Surface(
        onClick = onClick,
        modifier = modifier.fillMaxWidth(),
        shape = ClickableSurfaceDefaults.shape(shape = RoundedCornerShape(14.dp)),
        colors =
            ClickableSurfaceDefaults.colors(
                containerColor = TvColors.Surface,
                focusedContainerColor = TvColors.SurfaceFocused,
                contentColor = TvColors.OnSurface,
                focusedContentColor = Color.White,
            ),
        border =
            ClickableSurfaceDefaults.border(
                focusedBorder =
                    Border(
                        border = BorderStroke(2.dp, TvColors.Accent),
                        shape = RoundedCornerShape(14.dp),
                    ),
            ),
        scale = ClickableSurfaceDefaults.scale(focusedScale = 1.02f),
    ) {
        Box(modifier = Modifier.padding(horizontal = 20.dp, vertical = 16.dp)) {
            content()
        }
    }
}

/** One of a heading's choices, with a check beside the one that's chosen. */
@Composable
fun TvChoice(
    text: String,
    selected: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    TvPlatter(
        onClick = onClick,
        modifier = modifier.semantics { this.selected = selected },
    ) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            if (selected) {
                Icon(imageVector = Icons.Default.Check, contentDescription = null, tint = TvColors.Accent)
            } else {
                Spacer(modifier = Modifier.size(24.dp))
            }
            Text(text = text, fontSize = 18.sp, fontWeight = FontWeight.SemiBold)
        }
    }
}

/** The [choices] of a menu, opened on the one that's [chosen]. [tagOf] names each, and no two the same. */
@Composable
fun <Choice> TvChoiceDialog(
    title: String,
    choices: List<Choice>,
    chosen: Choice,
    tagOf: (Choice) -> String,
    labelOf: @Composable (Choice) -> String,
    onChoose: (Choice) -> Unit,
    onDismiss: () -> Unit,
) {
    val listState = rememberLazyListState(initialFirstVisibleItemIndex = choices.indexOf(chosen).coerceAtLeast(0))
    val focus = rememberTvScreenFocus(start = tagOf(chosen))
    Dialog(onDismissRequest = onDismiss) {
        Column(
            modifier =
                Modifier
                    .widthIn(min = 320.dp, max = 420.dp)
                    .clip(RoundedCornerShape(16.dp))
                    .background(TvColors.Background)
                    .padding(24.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            TvSectionHeading(title = title)
            LazyColumn(
                state = listState,
                modifier = Modifier.heightIn(max = 360.dp),
                contentPadding = PaddingValues(vertical = 4.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                items(items = choices, key = tagOf) { choice ->
                    TvChoice(
                        text = labelOf(choice),
                        selected = choice == chosen,
                        onClick = { onChoose(choice) },
                        modifier = Modifier.tvFocusRow(focus, tagOf(choice)).testTag(tagOf(choice)),
                    )
                }
            }
        }
    }
}

/**
 * Makes static reading content focusable for D-pad scrolling on Android TV, matching
 * `focusableForReading()` on tvOS.
 */
@Composable
fun TvFocusableReadingBlock(
    modifier: Modifier = Modifier,
    content: @Composable () -> Unit,
) {
    var focused by remember { mutableStateOf(false) }
    Box(
        modifier =
            modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(12.dp))
                .onFocusChanged { focused = it.isFocused }
                .focusable()
                .then(
                    if (focused) {
                        Modifier
                            .background(TvColors.SurfaceFocused.copy(alpha = 0.7f))
                            .border(2.dp, TvColors.Accent, RoundedCornerShape(12.dp))
                    } else {
                        Modifier
                    },
                ).padding(12.dp),
    ) {
        content()
    }
}

@Composable
fun TvEyebrow(
    text: String,
    modifier: Modifier = Modifier,
) {
    val locale = LocalLocale.current.platformLocale
    Text(
        text = text.uppercase(locale),
        style = TvTypography.Eyebrow,
        color = TvColors.Accent,
        modifier = modifier.semantics { contentDescription = text },
    )
}

/** What a page opens with. [display] sets its title in the website's title type, for one that opens a section. */
@Composable
fun TvDetailHeader(
    eyebrow: String,
    title: String,
    modifier: Modifier = Modifier,
    display: Boolean = false,
    details: (@Composable () -> Unit)? = null,
) {
    val locale = LocalLocale.current.platformLocale
    Column(
        modifier = modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        TvEyebrow(text = eyebrow)
        Text(
            text = title.uppercase(locale),
            style = if (display) TvTypography.DisplayTitle else TvTypography.DetailTitle,
            color = TvColors.OnSurface,
            modifier =
                Modifier.semantics {
                    heading()
                    contentDescription = title
                },
        )
        if (details != null) {
            details()
        }
    }
}

@Composable
fun TvSectionHeading(
    title: String,
    modifier: Modifier = Modifier,
    note: String? = null,
) {
    val locale = LocalLocale.current.platformLocale
    Column(
        modifier =
            modifier
                .fillMaxWidth()
                .padding(top = 24.dp, bottom = 10.dp)
                .semantics { heading() },
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Text(
            text = title.uppercase(locale),
            style = TvTypography.SectionHeading,
            color = TvColors.OnSurface,
            modifier = Modifier.semantics { contentDescription = title },
        )
        if (!note.isNullOrBlank()) {
            Text(
                text = note,
                fontSize = 16.sp,
                color = TvColors.OnSurfaceVariant,
            )
        }
    }
}

/** A row's words: its date as the [eyebrow], its [title], and what tells it from others like it. */
@Composable
fun TvRowWords(
    title: String,
    modifier: Modifier = Modifier,
    eyebrow: String? = null,
    detail: String? = null,
) {
    Column(modifier = modifier, verticalArrangement = Arrangement.spacedBy(4.dp)) {
        if (!eyebrow.isNullOrBlank()) {
            TvEyebrow(text = eyebrow)
        }
        Text(text = title, fontSize = 20.sp, fontWeight = FontWeight.SemiBold)
        if (!detail.isNullOrBlank()) {
            Text(
                text = detail,
                fontSize = 15.sp,
                color = TvColors.OnSurfaceVariant,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
        }
    }
}

@Composable
fun TvRuledTitle(
    text: AnnotatedString,
    modifier: Modifier = Modifier,
) {
    Text(
        text = text,
        style = TvTypography.RuledTitle,
        color = TvColors.OnSurface,
        modifier =
            modifier
                .drawBehind {
                    val strokePx = 2.dp.toPx()
                    drawLine(
                        color = TvColors.Accent,
                        start = Offset(0f, size.height - strokePx / 2f),
                        end = Offset(size.width, size.height - strokePx / 2f),
                        strokeWidth = strokePx,
                        pathEffect =
                            PathEffect.dashPathEffect(
                                floatArrayOf(6.dp.toPx(), 5.dp.toPx()),
                                0f,
                            ),
                    )
                }.padding(top = 4.dp, start = 2.dp, bottom = 8.dp, end = 24.dp)
                .semantics { heading() },
    )
}

@Composable
fun TvDateBadge(
    venueDay: VenueDay,
    modifier: Modifier = Modifier,
) {
    val locale = LocalLocale.current.platformLocale
    Column(
        modifier = modifier.widthIn(min = 48.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text(
            text = venueDay.badgeDay(),
            fontSize = 24.sp,
            fontWeight = FontWeight.Bold,
            fontFamily = FontFamily.Monospace,
            color = TvColors.Accent,
        )
        Text(
            text = venueDay.badgeWeekday(locale).uppercase(locale),
            fontSize = 12.sp,
            fontWeight = FontWeight.SemiBold,
            color = TvColors.OnSurfaceVariant,
        )
    }
}

@Composable
fun TvArtistAvatar(
    artwork: ArtworkTemplate?,
    size: Dp,
    modifier: Modifier = Modifier,
    fallbackText: String? = null,
) {
    val density = LocalDensity.current.density
    val url = remember(artwork, size, density) { artwork?.fillingSquare(size.value, density) }
    Box(
        modifier =
            modifier
                .size(size)
                .clip(CircleShape)
                .background(TvColors.SurfaceFocused),
        contentAlignment = Alignment.Center,
    ) {
        if (url != null) {
            SubcomposeAsyncImage(
                model = url,
                contentDescription = null,
                contentScale = ContentScale.Crop,
                modifier = Modifier.size(size),
                loading = { TvAvatarFallback(fallbackText, size) },
                error = { TvAvatarFallback(fallbackText, size) },
            )
        } else {
            TvAvatarFallback(fallbackText, size)
        }
    }
}

/** What a place serves, in the circle that an artist's picture has elsewhere. Its words say the same to a screen reader. */
@Composable
fun TvEmojiPicture(
    emoji: String,
    size: Dp,
    modifier: Modifier = Modifier,
) {
    Box(
        modifier =
            modifier
                .size(size)
                .background(color = TvColors.SurfaceFocused, shape = CircleShape)
                .clearAndSetSemantics {},
        contentAlignment = Alignment.Center,
    ) {
        Text(text = emoji, fontSize = with(LocalDensity.current) { (size * 0.5f).toSp() }, maxLines = 1)
    }
}

@Composable
private fun TvAvatarFallback(
    fallbackText: String?,
    size: Dp,
    modifier: Modifier = Modifier,
) {
    if (!fallbackText.isNullOrEmpty()) {
        Text(
            text = fallbackText,
            fontSize = 16.sp,
            fontWeight = FontWeight.Bold,
            color = TvColors.OnSurfaceVariant,
            maxLines = 1,
            modifier = modifier,
        )
    } else {
        Icon(
            imageVector = Icons.Default.Mic,
            contentDescription = null,
            tint = TvColors.OnSurfaceVariant,
            modifier = modifier.size(size * 0.45f),
        )
    }
}

/** The website's picture of the streets around a venue, with a pin in its middle. */
@Composable
fun TvVenueMap(
    previewUrl: String,
    modifier: Modifier = Modifier,
) {
    Box(
        modifier =
            modifier
                .size(280.dp)
                .clip(RoundedCornerShape(16.dp))
                .background(TvColors.Surface)
                .testTag("venue-map"),
    ) {
        AsyncImage(
            model = previewUrl,
            contentDescription = null,
            modifier = Modifier.fillMaxSize(),
        )
        TvMapCredits(modifier = Modifier.align(Alignment.BottomEnd))
    }
}

/** Whose streets are on a map, in its corner. */
@Composable
fun TvMapCredits(modifier: Modifier = Modifier) {
    Text(
        text = "${stringResource(R.string.open_map_tiles)}\n${stringResource(R.string.osm_attribution)}",
        color = TvColors.OnSurface,
        fontSize = 12.sp,
        lineHeight = 15.sp,
        modifier =
            modifier
                .background(TvColors.Surface)
                .padding(horizontal = 10.dp, vertical = 4.dp),
    )
}

@Composable
fun TvPostArtworkCollage(
    images: List<PostArtworkImage>,
    modifier: Modifier = Modifier,
) {
    if (images.isEmpty()) return
    val gap = 2.dp
    Box(
        modifier =
            modifier
                .aspectRatio(4f / 3f)
                .clip(RoundedCornerShape(10.dp))
                .background(Color.Black),
    ) {
        when (images.size) {
            1 -> {
                TvCollageTile(images[0].url, Modifier.fillMaxSize())
            }

            2 -> {
                Row(Modifier.fillMaxSize(), horizontalArrangement = Arrangement.spacedBy(gap)) {
                    TvCollageTile(images[0].url, Modifier.weight(1f).fillMaxHeight())
                    TvCollageTile(images[1].url, Modifier.weight(1f).fillMaxHeight())
                }
            }

            3 -> {
                Row(Modifier.fillMaxSize(), horizontalArrangement = Arrangement.spacedBy(gap)) {
                    TvCollageTile(images[0].url, Modifier.weight(1f).fillMaxHeight())
                    Column(Modifier.weight(1f).fillMaxHeight(), verticalArrangement = Arrangement.spacedBy(gap)) {
                        TvCollageTile(images[1].url, Modifier.fillMaxWidth().weight(1f))
                        TvCollageTile(images[2].url, Modifier.fillMaxWidth().weight(1f))
                    }
                }
            }

            4 -> {
                Column(Modifier.fillMaxSize(), verticalArrangement = Arrangement.spacedBy(gap)) {
                    Row(Modifier.fillMaxWidth().weight(1f), horizontalArrangement = Arrangement.spacedBy(gap)) {
                        TvCollageTile(images[0].url, Modifier.weight(1f).fillMaxHeight())
                        TvCollageTile(images[1].url, Modifier.weight(1f).fillMaxHeight())
                    }
                    Row(Modifier.fillMaxWidth().weight(1f), horizontalArrangement = Arrangement.spacedBy(gap)) {
                        TvCollageTile(images[2].url, Modifier.weight(1f).fillMaxHeight())
                        TvCollageTile(images[3].url, Modifier.weight(1f).fillMaxHeight())
                    }
                }
            }

            else -> {
                Row(Modifier.fillMaxSize(), horizontalArrangement = Arrangement.spacedBy(gap)) {
                    TvCollageTile(images[0].url, Modifier.weight(1f).fillMaxHeight())
                    Column(Modifier.weight(1f).fillMaxHeight(), verticalArrangement = Arrangement.spacedBy(gap)) {
                        TvCollageTile(images[1].url, Modifier.fillMaxWidth().weight(1f))
                        TvCollageTile(images[3].url, Modifier.fillMaxWidth().weight(1f))
                    }
                    Column(Modifier.weight(1f).fillMaxHeight(), verticalArrangement = Arrangement.spacedBy(gap)) {
                        TvCollageTile(images[2].url, Modifier.fillMaxWidth().weight(1f))
                        TvCollageTile(images[4].url, Modifier.fillMaxWidth().weight(1f))
                    }
                }
            }
        }
    }
}

@Composable
private fun TvCollageTile(
    url: String,
    modifier: Modifier = Modifier,
) {
    AsyncImage(
        model = url,
        contentDescription = null,
        contentScale = ContentScale.Crop,
        modifier = modifier.background(TvColors.Surface),
    )
}

/**
 * TV playback controls use a non-draggable progress bar and D-pad focusable Play/Pause and ±15s
 * skip buttons (matching tvOS where sliders are unavailable).
 */
@Composable
fun TvPlaybackControls(
    episode: PlayableEpisode,
    player: PodcastPlayer,
    modifier: Modifier = Modifier,
    playModifier: Modifier = Modifier,
) {
    val status by player.status.collectAsStateWithLifecycle()
    val isCurrent = status.episode?.id == episode.id
    val isPlaying = isCurrent && status.isPlaying
    val isPreparing = isCurrent && status.isPreparing
    val duration = if (isCurrent) status.durationSeconds else 0.0
    val error = if (isCurrent) status.error else null
    val playPauseLabel = stringResource(if (isPlaying) R.string.pause else R.string.play)

    Column(
        modifier = modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        if (isCurrent && duration > 0.0) {
            TvPlaybackPosition(duration, player)
        }

        Row(
            horizontalArrangement = Arrangement.spacedBy(16.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Button(
                onClick = { player.toggle(episode) },
                colors =
                    ButtonDefaults.colors(
                        containerColor = TvColors.Accent,
                        contentColor = Color.Black,
                        focusedContainerColor = Color.White,
                        focusedContentColor = Color.Black,
                    ),
                modifier =
                    playModifier
                        .testTag("episode-play-pause")
                        .semantics { contentDescription = playPauseLabel },
            ) {
                Icon(
                    imageVector = if (isPlaying) Icons.Default.Pause else Icons.Default.PlayArrow,
                    contentDescription = null,
                    modifier = Modifier.size(20.dp),
                )
                Spacer(modifier = Modifier.size(8.dp))
                Text(text = playPauseLabel, fontWeight = FontWeight.Bold)
            }

            Button(
                onClick = { player.skip(-PodcastPlayer.SKIP_INTERVAL_SECONDS) },
                enabled = isCurrent && duration > 0.0,
            ) {
                Icon(
                    painter = painterResource(Media3SessionR.drawable.media3_icon_skip_back_15),
                    contentDescription = stringResource(R.string.skip_backward),
                    modifier = Modifier.size(20.dp),
                )
            }

            Button(
                onClick = { player.skip(PodcastPlayer.SKIP_INTERVAL_SECONDS) },
                enabled = isCurrent && duration > 0.0,
            ) {
                Icon(
                    painter = painterResource(Media3SessionR.drawable.media3_icon_skip_forward_15),
                    contentDescription = stringResource(R.string.skip_forward),
                    modifier = Modifier.size(20.dp),
                )
            }
        }

        if (isPreparing) {
            Row(
                horizontalArrangement = Arrangement.spacedBy(10.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                CircularProgressIndicator(modifier = Modifier.size(18.dp), color = TvColors.Accent, strokeWidth = 2.dp)
                Text(
                    text = stringResource(R.string.preparing_playback),
                    fontSize = 15.sp,
                    color = TvColors.OnSurfaceVariant,
                )
            }
        }

        if (error != null) {
            Text(
                text = stringResource(R.string.playback_unavailable),
                fontSize = 15.sp,
                color = TvColors.Error,
                modifier = Modifier.testTag("playback-error"),
            )
        }
    }
}

/** The bar and the times, which are the only parts of the controls that change every second. */
@Composable
private fun TvPlaybackPosition(
    duration: Double,
    player: PodcastPlayer,
    modifier: Modifier = Modifier,
) {
    val snapshot by player.state.collectAsStateWithLifecycle()
    Column(
        modifier = modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        LinearProgressIndicator(
            progress = { (snapshot.elapsedSeconds / duration).toFloat().coerceIn(0f, 1f) },
            color = TvColors.Accent,
            trackColor = TvColors.SurfaceFocused,
            modifier = Modifier.fillMaxWidth().height(6.dp),
        )
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Text(
                text = PodcastEpisode.formatElapsed(snapshot.elapsedSeconds),
                fontFamily = FontFamily.Monospace,
                fontSize = 14.sp,
                color = TvColors.OnSurfaceVariant,
            )
            Text(
                text = PodcastEpisode.formatElapsed(duration),
                fontFamily = FontFamily.Monospace,
                fontSize = 14.sp,
                color = TvColors.OnSurfaceVariant,
            )
        }
    }
}

@Composable
fun TvLoadingView(modifier: Modifier = Modifier) {
    Column(
        modifier = modifier.padding(48.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        CircularProgressIndicator(color = TvColors.Accent)
        Text(text = stringResource(R.string.loading), color = TvColors.OnSurfaceVariant)
    }
}

/** [takesFocus] puts focus on the button, for a screen that has nothing else to focus. */
@Composable
fun TvLoadFailedView(
    error: Throwable,
    onRetry: () -> Unit,
    modifier: Modifier = Modifier,
    takesFocus: Boolean = false,
) {
    val requester = remember { FocusRequester() }
    if (takesFocus) {
        LaunchedEffect(requester) { requester.requestFocus() }
    }
    Column(
        modifier = modifier.padding(48.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Icon(
            imageVector = Icons.Default.Warning,
            contentDescription = null,
            tint = TvColors.Error,
            modifier = Modifier.size(44.dp),
        )
        Text(text = stringResource(R.string.could_not_load), fontSize = 22.sp, fontWeight = FontWeight.Bold)
        error.userMessage(LocalResources.current)?.let { msg ->
            Text(text = msg, color = TvColors.OnSurfaceVariant, textAlign = TextAlign.Center)
        }
        Button(onClick = onRetry, modifier = Modifier.focusRequester(requester).testTag("retry-load")) {
            Text(text = stringResource(R.string.try_again))
        }
    }
}

@Composable
fun TvEmptyView(
    icon: ImageVector,
    message: String,
    modifier: Modifier = Modifier,
) {
    Column(
        modifier = modifier.fillMaxWidth().padding(48.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Icon(imageVector = icon, contentDescription = null, tint = TvColors.OnSurfaceVariant, modifier = Modifier.size(44.dp))
        Text(text = message, fontSize = 18.sp, color = TvColors.OnSurfaceVariant, textAlign = TextAlign.Center)
    }
}

@Composable
fun TvNotFoundView(modifier: Modifier = Modifier) {
    TvEmptyView(
        icon = Icons.AutoMirrored.Filled.HelpOutline,
        message = stringResource(R.string.not_found),
        modifier = modifier,
    )
}

/** Asks for a list's next page, and again if that fails. [onLoadMore] calls [TvScreenFocus.loadMore]. */
@Composable
fun TvLoadMorePlatter(
    snapshot: CursorFeedSnapshot<*, *>,
    focus: TvScreenFocus,
    onLoadMore: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val isLoading = snapshot.isLoadingMore
    val enabled = !snapshot.isLoading && (snapshot.error == null || snapshot.nextPageFailed)
    Row(
        modifier = modifier.fillMaxWidth().padding(vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(16.dp, Alignment.CenterHorizontally),
    ) {
        val error = snapshot.error.takeIf { snapshot.nextPageFailed }
        if (error != null) {
            Icon(imageVector = Icons.Default.Warning, contentDescription = null, tint = TvColors.Error)
            Text(
                text = error.userMessage(LocalResources.current) ?: stringResource(R.string.could_not_load),
                color = TvColors.OnSurface,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f, fill = false),
            )
        }
        // Keep the button mounted while loading and after a failure so D-pad focus stays in the list
        // instead of jumping back to the top tab row mid-pagination.
        Button(
            onClick = {
                if (!isLoading && enabled) {
                    onLoadMore()
                }
            },
            enabled = enabled || isLoading,
            modifier = Modifier.onFocusChanged { focus.isOnLoadMore = it.isFocused }.testTag("load-more"),
        ) {
            if (isLoading) {
                CircularProgressIndicator(
                    modifier = Modifier.size(18.dp),
                    color = TvColors.Accent,
                    strokeWidth = 2.dp,
                )
            } else {
                Text(text = stringResource(if (error != null) R.string.try_again else R.string.load_more))
            }
        }
    }
}

/**
 * Says that a refresh failed, and tries it again when it's selected. It goes above the rows, which can be many, and is as
 * wide as they are, or Down from a tab would pass it by. While it tries again it stays, as focus would go with it, and
 * after that it leaves focus to the rows.
 */
@Composable
fun TvRetryBanner(
    error: Throwable?,
    isLoading: Boolean,
    onRetry: () -> Unit,
    modifier: Modifier = Modifier,
) {
    var failure by remember { mutableStateOf(error) }
    var isFocused by remember { mutableStateOf(false) }
    val focusManager = LocalFocusManager.current
    LaunchedEffect(error, isLoading) {
        if (isLoading) return@LaunchedEffect
        if (error == null && isFocused) {
            // The new rows are on screen by the next frame.
            withFrameNanos {}
            focusManager.moveFocus(FocusDirection.Down)
        }
        failure = error
    }
    failure?.let {
        TvPlatter(
            onClick = { if (!isLoading) onRetry() },
            modifier =
                modifier
                    .padding(start = 48.dp, top = 24.dp, end = 48.dp)
                    .onFocusChanged { state -> isFocused = state.isFocused }
                    .testTag("retry-load"),
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(16.dp),
            ) {
                Icon(imageVector = Icons.Default.Warning, contentDescription = null, tint = TvColors.Error)
                Text(
                    text = it.userMessage(LocalResources.current) ?: stringResource(R.string.could_not_load),
                    modifier = Modifier.weight(1f),
                )
                if (isLoading) {
                    CircularProgressIndicator(modifier = Modifier.size(18.dp), color = TvColors.Accent, strokeWidth = 2.dp)
                } else {
                    Text(text = stringResource(R.string.try_again), color = TvColors.Accent, fontWeight = FontWeight.SemiBold)
                }
            }
        }
    }
}

/**
 * A screen's frame: its [content] once there's a [value], and until then that it's loading or why it couldn't. What has
 * loaded without a value isn't there. [takesFocus] is for a screen without the tab bar.
 */
@Composable
fun <Value : Any> TvLoadedScreen(
    value: Value?,
    isLoaded: Boolean,
    isLoading: Boolean,
    error: Throwable?,
    onRetry: suspend () -> Unit,
    modifier: Modifier = Modifier,
    takesFocus: Boolean = false,
    content: @Composable (Value) -> Unit,
) {
    val scope = rememberCoroutineScope()
    val retry: () -> Unit = { scope.launch { onRetry() } }
    Column(modifier = modifier.fillMaxSize()) {
        if (isLoaded) TvRetryBanner(error = error, isLoading = isLoading, onRetry = retry)
        Box(modifier = Modifier.weight(1f).fillMaxWidth(), contentAlignment = Alignment.Center) {
            when {
                value != null -> content(value)
                isLoaded -> TvNotFoundView()
                error != null && !isLoading -> TvLoadFailedView(error = error, onRetry = retry, takesFocus = takesFocus)
                else -> TvLoadingView()
            }
        }
    }
}

fun buildTvLexicalText(runs: List<TextRun>): AnnotatedString =
    buildAnnotatedString {
        for (run in runs) {
            val decorations =
                buildList {
                    if (run.isUnderline) add(TextDecoration.Underline)
                    if (run.isStrikethrough) add(TextDecoration.LineThrough)
                }
            val start = length
            append(run.text)
            addStyle(
                SpanStyle(
                    fontWeight = if (run.isBold) FontWeight.Bold else null,
                    fontStyle = if (run.isItalic) FontStyle.Italic else null,
                    textDecoration = if (decorations.isEmpty()) null else TextDecoration.combine(decorations),
                    fontFamily = if (run.isCode) FontFamily.Monospace else null,
                    background = if (run.isCode) TvColors.SurfaceFocused else Color.Unspecified,
                ),
                start,
                length,
            )
        }
    }
