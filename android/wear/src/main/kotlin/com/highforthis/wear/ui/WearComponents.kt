package com.highforthis.wear.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.HelpOutline
import androidx.compose.material.icons.filled.Pause
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.Warning
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalLocale
import androidx.compose.ui.platform.LocalResources
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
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
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.media3.session.R as Media3SessionR
import androidx.wear.compose.foundation.lazy.ScalingLazyColumn
import androidx.wear.compose.foundation.lazy.ScalingLazyListScope
import androidx.wear.compose.foundation.lazy.ScalingLazyListState
import androidx.wear.compose.foundation.lazy.rememberScalingLazyListState
import androidx.wear.compose.material3.Button
import androidx.wear.compose.material3.ButtonDefaults
import androidx.wear.compose.material3.CircularProgressIndicator
import androidx.wear.compose.material3.FilledTonalButton
import androidx.wear.compose.material3.FilledTonalIconButton
import androidx.wear.compose.material3.Icon
import androidx.wear.compose.material3.LinearProgressIndicator
import androidx.wear.compose.material3.ListHeader
import androidx.wear.compose.material3.ListSubHeader
import androidx.wear.compose.material3.ScreenScaffold
import androidx.wear.compose.material3.Text
import androidx.wear.compose.material3.TitleCard
import com.highforthis.core.R
import com.highforthis.core.model.PlayableEpisode
import com.highforthis.core.model.PodcastEpisode
import com.highforthis.core.model.TextRun
import com.highforthis.core.model.userMessage
import com.highforthis.core.playback.PodcastPlayer

@Composable
fun WearScreenList(
    modifier: Modifier = Modifier,
    listState: ScalingLazyListState = rememberScalingLazyListState(initialCenterItemIndex = 0),
    content: ScalingLazyListScope.() -> Unit,
) {
    ScreenScaffold(scrollState = listState, modifier = modifier) { contentPadding ->
        ScalingLazyColumn(
            state = listState,
            modifier = Modifier.fillMaxSize(),
            contentPadding = contentPadding,
            autoCentering = null,
            verticalArrangement = Arrangement.spacedBy(6.dp),
            content = content,
        )
    }
}

@Composable
fun WearScreenTitle(
    title: String,
    modifier: Modifier = Modifier,
) {
    ListHeader(modifier = modifier) {
        Text(
            text = title,
            color = WearColors.Accent,
            fontSize = 14.sp,
            fontWeight = FontWeight.Bold,
            textAlign = TextAlign.Center,
            maxLines = 2,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.semantics { heading() },
        )
    }
}

@Composable
fun WearSectionLabel(
    title: String,
    modifier: Modifier = Modifier,
) {
    val locale = LocalLocale.current.platformLocale
    ListSubHeader(modifier = modifier) {
        Text(
            text = title.uppercase(locale),
            color = WearColors.Accent,
            fontSize = 11.sp,
            fontWeight = FontWeight.Bold,
            letterSpacing = 0.6.sp,
            modifier =
                Modifier.semantics {
                    heading()
                    contentDescription = title
                },
        )
    }
}

@Composable
fun WearRowCard(
    title: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    eyebrow: String? = null,
    detail: String? = null,
) {
    TitleCard(
        onClick = onClick,
        title = {
            Text(
                text = title,
                fontSize = 14.sp,
                fontWeight = FontWeight.SemiBold,
                color = WearColors.OnSurface,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
        },
        subtitle =
            if (!eyebrow.isNullOrBlank()) {
                {
                    Text(
                        text = eyebrow,
                        fontSize = 11.sp,
                        fontWeight = FontWeight.Medium,
                        color = WearColors.Accent,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            } else {
                null
            },
        modifier = modifier.fillMaxWidth(),
    ) {
        if (!detail.isNullOrBlank()) {
            Text(
                text = detail,
                fontSize = 12.sp,
                color = WearColors.OnSurfaceVariant,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
        }
    }
}

@Composable
fun WearPlaybackControls(
    episode: PlayableEpisode,
    player: PodcastPlayer,
    modifier: Modifier = Modifier,
) {
    val snapshot by player.state.collectAsStateWithLifecycle()
    val isCurrent = snapshot.episode?.id == episode.id
    val isPlaying = isCurrent && snapshot.isPlaying
    val isPreparing = isCurrent && snapshot.isPreparing
    val duration = if (isCurrent) snapshot.durationSeconds else 0.0
    val elapsed = if (isCurrent) snapshot.elapsedSeconds else 0.0
    val error = if (isCurrent) snapshot.error else null
    val playPauseLabel = stringResource(if (isPlaying) R.string.pause else R.string.play)

    Column(
        modifier = modifier.fillMaxWidth(),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Button(
            onClick = { player.toggle(episode) },
            modifier =
                Modifier
                    .fillMaxWidth()
                    .testTag("episode-play-pause")
                    .semantics { contentDescription = playPauseLabel },
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.Center,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Icon(
                    imageVector = if (isPlaying) Icons.Default.Pause else Icons.Default.PlayArrow,
                    contentDescription = null,
                    modifier = Modifier.size(18.dp),
                )
                Spacer(modifier = Modifier.width(6.dp))
                Text(text = playPauseLabel, fontWeight = FontWeight.Bold)
            }
        }

        if (isPreparing) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                CircularProgressIndicator(modifier = Modifier.size(16.dp))
                Text(
                    text = stringResource(R.string.preparing_playback),
                    fontSize = 12.sp,
                    color = WearColors.OnSurfaceVariant,
                )
            }
        }

        if (error != null) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(4.dp),
                modifier = Modifier.testTag("playback-error"),
            ) {
                Icon(
                    imageVector = Icons.Default.Warning,
                    contentDescription = null,
                    tint = WearColors.Error,
                    modifier = Modifier.size(16.dp),
                )
                Text(
                    text = stringResource(R.string.playback_unavailable),
                    fontSize = 12.sp,
                    color = WearColors.Error,
                )
            }
        }

        if (isCurrent && duration > 0.0) {
            val progress = (elapsed / duration).toFloat().coerceIn(0f, 1f)
            LinearProgressIndicator(
                progress = { progress },
                modifier = Modifier.fillMaxWidth().padding(horizontal = 4.dp),
            )
            Text(
                text = PodcastEpisode.formatElapsed(elapsed),
                fontSize = 12.sp,
                fontFamily = FontFamily.Monospace,
                color = WearColors.OnSurfaceVariant,
            )
            Row(
                horizontalArrangement = Arrangement.spacedBy(12.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                FilledTonalIconButton(
                    onClick = { player.skip(-PodcastPlayer.SKIP_INTERVAL_SECONDS) },
                ) {
                    Icon(
                        painter = painterResource(Media3SessionR.drawable.media3_icon_skip_back_15),
                        contentDescription = stringResource(R.string.skip_backward),
                        modifier = Modifier.size(20.dp),
                    )
                }
                FilledTonalIconButton(
                    onClick = { player.skip(PodcastPlayer.SKIP_INTERVAL_SECONDS) },
                ) {
                    Icon(
                        painter = painterResource(Media3SessionR.drawable.media3_icon_skip_forward_15),
                        contentDescription = stringResource(R.string.skip_forward),
                        modifier = Modifier.size(20.dp),
                    )
                }
            }
        }
    }
}

@Composable
fun WearLoadingView(modifier: Modifier = Modifier) {
    ScreenScaffold(modifier = modifier) {
        Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
            Column(
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                CircularProgressIndicator()
                Text(
                    text = stringResource(R.string.loading),
                    fontSize = 12.sp,
                    color = WearColors.OnSurfaceVariant,
                )
            }
        }
    }
}

@Composable
fun WearLoadFailedView(
    error: Throwable,
    onRetry: () -> Unit,
    modifier: Modifier = Modifier,
) {
    WearScreenList(modifier = modifier) {
        item(key = "failed-header") {
            Column(
                modifier = Modifier.fillMaxWidth(),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Icon(
                    imageVector = Icons.Default.Warning,
                    contentDescription = null,
                    tint = WearColors.Error,
                    modifier = Modifier.size(24.dp),
                )
                Text(
                    text = stringResource(R.string.could_not_load),
                    fontSize = 14.sp,
                    fontWeight = FontWeight.Bold,
                    textAlign = TextAlign.Center,
                )
                error.userMessage(LocalResources.current)?.let { msg ->
                    Text(
                        text = msg,
                        fontSize = 11.sp,
                        color = WearColors.OnSurfaceVariant,
                        textAlign = TextAlign.Center,
                        maxLines = 3,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }
        }
        item(key = "failed-retry") {
            Button(
                onClick = onRetry,
                modifier = Modifier.fillMaxWidth().testTag("retry-load"),
            ) {
                Text(
                    text = stringResource(R.string.try_again),
                    textAlign = TextAlign.Center,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        }
    }
}

@Composable
fun WearRetryCard(
    error: Throwable,
    onRetry: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Column(
        modifier =
            modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(14.dp))
                .background(WearColors.ErrorContainer)
                .padding(10.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            Icon(
                imageVector = Icons.Default.Warning,
                contentDescription = null,
                tint = WearColors.Error,
                modifier = Modifier.size(16.dp),
            )
            Text(
                text =
                    error.userMessage(LocalResources.current)
                        ?: stringResource(R.string.could_not_load),
                fontSize = 12.sp,
                color = WearColors.OnSurface,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
        }
        FilledTonalButton(
            onClick = onRetry,
            label = { Text(text = stringResource(R.string.try_again)) },
            modifier = Modifier.fillMaxWidth().testTag("retry-inline"),
        )
    }
}

@Composable
fun WearEmptyMessage(
    message: String,
    modifier: Modifier = Modifier,
    icon: ImageVector? = null,
) {
    Column(
        modifier = modifier.fillMaxWidth().padding(vertical = 16.dp, horizontal = 8.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        if (icon != null) {
            Icon(
                imageVector = icon,
                contentDescription = null,
                tint = WearColors.OnSurfaceVariant,
                modifier = Modifier.size(22.dp),
            )
        }
        Text(
            text = message,
            fontSize = 13.sp,
            color = WearColors.OnSurfaceVariant,
            textAlign = TextAlign.Center,
        )
    }
}

@Composable
fun WearNotFoundView(modifier: Modifier = Modifier) {
    ScreenScaffold(modifier = modifier) {
        Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
            WearEmptyMessage(
                message = stringResource(R.string.not_found),
                icon = Icons.AutoMirrored.Filled.HelpOutline,
            )
        }
    }
}

@Composable
fun WearLoadMoreButton(
    isLoading: Boolean,
    enabled: Boolean,
    onLoadMore: () -> Unit,
    modifier: Modifier = Modifier,
) {
    FilledTonalButton(
        onClick = {
            if (!isLoading && enabled) {
                onLoadMore()
            }
        },
        enabled = enabled && !isLoading,
        modifier = modifier.fillMaxWidth().testTag("load-more"),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.Center,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            if (isLoading) {
                CircularProgressIndicator(modifier = Modifier.size(16.dp))
            } else {
                Text(text = stringResource(R.string.load_more))
            }
        }
    }
}

@Composable
fun WearDestructiveButton(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Button(
        onClick = onClick,
        colors =
            ButtonDefaults.buttonColors(
                containerColor = WearColors.ErrorContainer,
                contentColor = WearColors.OnSurface,
            ),
        modifier = modifier.fillMaxWidth(),
    ) {
        Text(
            text = text,
            fontWeight = FontWeight.SemiBold,
            textAlign = TextAlign.Center,
            modifier = Modifier.fillMaxWidth(),
        )
    }
}

fun buildWearLexicalText(runs: List<TextRun>): AnnotatedString =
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
                    background = if (run.isCode) WearColors.SurfaceElevated else Color.Unspecified,
                ),
                start,
                length,
            )
        }
    }
