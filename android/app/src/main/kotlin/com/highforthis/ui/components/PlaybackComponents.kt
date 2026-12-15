package com.highforthis.ui.components

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.GraphicEq
import androidx.compose.material.icons.filled.Pause
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilledIconButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.IconButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.SheetValue
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderState
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.media3.session.R as Media3SessionR
import com.highforthis.core.R
import com.highforthis.core.model.PlayableEpisode
import com.highforthis.core.model.PodcastEpisode
import com.highforthis.core.playback.PodcastPlayer

@Composable
fun PlaybackControls(
    episode: PlayableEpisode,
    player: PodcastPlayer,
    modifier: Modifier = Modifier,
) {
    val status by player.status.collectAsStateWithLifecycle()
    val isCurrent = status.episode?.id == episode.id
    val isPlaying = isCurrent && status.isPlaying
    val isPreparing = isCurrent && status.isPreparing
    val duration = if (isCurrent) status.durationSeconds else 0.0
    val error = if (isCurrent) status.error else null

    val playLabel = stringResource(R.string.play)
    val pauseLabel = stringResource(R.string.pause)
    val playPauseLabel = if (isPlaying) pauseLabel else playLabel
    val skipBackLabel = stringResource(R.string.skip_backward)
    val skipForwardLabel = stringResource(R.string.skip_forward)

    Column(
        modifier = modifier.fillMaxWidth(),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        if (isCurrent && duration > 0.0) {
            PlaybackPosition(episode, duration, player)
        }

        Row(
            horizontalArrangement = Arrangement.spacedBy(24.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            IconTooltip(text = skipBackLabel) {
                IconButton(
                    onClick = { player.skip(-PodcastPlayer.SKIP_INTERVAL_SECONDS) },
                    enabled = isCurrent && duration > 0.0,
                    modifier = Modifier.size(48.dp),
                ) {
                    Icon(
                        painter = painterResource(Media3SessionR.drawable.media3_icon_skip_back_15),
                        contentDescription = skipBackLabel,
                        modifier = Modifier.size(28.dp),
                    )
                }
            }

            IconTooltip(text = playPauseLabel) {
                FilledIconButton(
                    onClick = { player.toggle(episode) },
                    shape = CircleShape,
                    colors =
                        IconButtonDefaults.filledIconButtonColors(
                            containerColor = MaterialTheme.colorScheme.primary,
                            contentColor = MaterialTheme.colorScheme.onPrimary,
                        ),
                    modifier =
                        Modifier
                            .size(64.dp)
                            .testTag("episode-play-pause")
                            .semantics { contentDescription = playPauseLabel },
                ) {
                    Icon(
                        imageVector = if (isPlaying) Icons.Default.Pause else Icons.Default.PlayArrow,
                        contentDescription = null,
                        modifier = Modifier.size(34.dp),
                    )
                }
            }

            IconTooltip(text = skipForwardLabel) {
                IconButton(
                    onClick = { player.skip(PodcastPlayer.SKIP_INTERVAL_SECONDS) },
                    enabled = isCurrent && duration > 0.0,
                    modifier = Modifier.size(48.dp),
                ) {
                    Icon(
                        painter = painterResource(Media3SessionR.drawable.media3_icon_skip_forward_15),
                        contentDescription = skipForwardLabel,
                        modifier = Modifier.size(28.dp),
                    )
                }
            }
        }

        if (isPreparing) {
            Row(
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                CircularProgressIndicator(modifier = Modifier.size(16.dp), strokeWidth = 2.dp)
                Text(
                    text = stringResource(R.string.preparing_playback),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }

        if (error != null) {
            Text(
                text = stringResource(R.string.playback_unavailable),
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.error,
                textAlign = TextAlign.Center,
                modifier = Modifier.testTag("playback-error"),
            )
        }
    }
}

/** The slider and the times, which are the only parts of the controls that change every second. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun PlaybackPosition(
    episode: PlayableEpisode,
    duration: Double,
    player: PodcastPlayer,
    modifier: Modifier = Modifier,
) {
    val snapshot by player.state.collectAsStateWithLifecycle()
    val positionLabel = stringResource(R.string.playback_position)
    var isScrubbing by remember(episode.id) { mutableStateOf(false) }
    var scrubPosition by remember(episode.id) { mutableFloatStateOf(0f) }
    val displayElapsed = if (isScrubbing) scrubPosition.toDouble() else snapshot.elapsedSeconds
    val clampedPosition = displayElapsed.toFloat().coerceIn(0f, duration.toFloat())
    val sliderState =
        remember(episode.id, duration) {
            SliderState(clampedPosition, 0, 0f..duration.toFloat())
        }
    LaunchedEffect(clampedPosition, isScrubbing) {
        if (!isScrubbing) {
            sliderState.value = clampedPosition
        }
    }
    Column(modifier = modifier.fillMaxWidth()) {
        Slider(
            state = sliderState,
            onValueChange = {
                sliderState.value = it
                isScrubbing = true
                scrubPosition = it
            },
            onValueChangeFinished = {
                if (isScrubbing) {
                    player.seek(scrubPosition.toDouble())
                    isScrubbing = false
                }
            },
            modifier =
                Modifier
                    .fillMaxWidth()
                    .semantics { contentDescription = positionLabel },
        )
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Text(
                text = PodcastEpisode.formatElapsed(displayElapsed),
                style = MaterialTheme.typography.labelSmall.copy(fontFamily = FontFamily.Monospace),
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            Text(
                text = PodcastEpisode.formatElapsed(duration),
                style = MaterialTheme.typography.labelSmall.copy(fontFamily = FontFamily.Monospace),
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
}

@Composable
fun MiniPlayerBar(
    player: PodcastPlayer,
    onOpenNowPlaying: () -> Unit,
    windowInsets: WindowInsets,
    modifier: Modifier = Modifier,
) {
    val status by player.status.collectAsStateWithLifecycle()
    val episode = status.episode ?: return
    val playPauseLabel = stringResource(if (status.isPlaying) R.string.pause else R.string.play)
    val openPlayerLabel = stringResource(R.string.open_player)

    Surface(
        modifier = modifier.fillMaxWidth(),
        color = MaterialTheme.colorScheme.surfaceContainerHigh,
        tonalElevation = 4.dp,
        shadowElevation = 4.dp,
    ) {
        Row(
            modifier =
                Modifier
                    .windowInsetsPadding(windowInsets)
                    .fillMaxWidth()
                    .defaultMinSize(minHeight = 56.dp)
                    .padding(horizontal = 12.dp, vertical = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Row(
                modifier =
                    Modifier
                        .weight(1f)
                        .defaultMinSize(minHeight = 48.dp)
                        .testTag("open-player")
                        .semantics { contentDescription = openPlayerLabel }
                        .clickable(onClick = onOpenNowPlaying)
                        .padding(horizontal = 4.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Icon(
                    imageVector = if (status.error != null) Icons.Default.Warning else Icons.Default.GraphicEq,
                    contentDescription = null,
                    tint =
                        if (status.error != null) {
                            MaterialTheme.colorScheme.error
                        } else {
                            MaterialTheme.colorScheme.primary
                        },
                    modifier = Modifier.size(22.dp),
                )
                Text(
                    text = episode.title,
                    style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.Medium),
                    color = MaterialTheme.colorScheme.onSurface,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }

            IconTooltip(text = playPauseLabel) {
                IconButton(
                    onClick = { player.togglePlayback() },
                    modifier =
                        Modifier
                            .size(48.dp)
                            .testTag("player-play-pause")
                            .semantics { contentDescription = playPauseLabel },
                ) {
                    Icon(
                        imageVector = if (status.isPlaying) Icons.Default.Pause else Icons.Default.PlayArrow,
                        contentDescription = null,
                        tint = MaterialTheme.colorScheme.primary,
                    )
                }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun NowPlayingSheet(
    episode: PlayableEpisode,
    player: PodcastPlayer,
    onDismiss: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val sheetState =
        rememberBottomSheetState(
            initialValue = SheetValue.Hidden,
            enabledValues = setOf(SheetValue.Hidden, SheetValue.Expanded),
        )

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        modifier = modifier,
    ) {
        Column(
            modifier =
                Modifier
                    .fillMaxWidth()
                    .verticalScroll(rememberScrollState())
                    .navigationBarsPadding()
                    .padding(horizontal = 24.dp, vertical = 8.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = stringResource(R.string.now_playing),
                    style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.Bold),
                )
                TextButton(onClick = onDismiss) {
                    Text(text = stringResource(R.string.done))
                }
            }

            Column(
                modifier =
                    Modifier
                        .widthIn(max = 480.dp)
                        .fillMaxWidth()
                        .padding(vertical = 20.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(20.dp),
            ) {
                Icon(
                    imageVector = Icons.Default.GraphicEq,
                    contentDescription = null,
                    tint = MaterialTheme.colorScheme.primary,
                    modifier = Modifier.size(56.dp),
                )
                Text(
                    text = episode.title,
                    style = MaterialTheme.typography.titleLarge.copy(fontWeight = FontWeight.Bold),
                    textAlign = TextAlign.Center,
                )
                PlaybackControls(episode = episode, player = player)
                Spacer(modifier = Modifier.height(4.dp))
                TextButton(
                    onClick = {
                        player.stop()
                        onDismiss()
                    },
                    colors =
                        ButtonDefaults.textButtonColors(
                            contentColor = MaterialTheme.colorScheme.error,
                        ),
                    modifier = Modifier.testTag("stop-playback"),
                ) {
                    Text(text = stringResource(R.string.stop_playback))
                }
            }
            Spacer(modifier = Modifier.height(24.dp))
        }
    }
}
