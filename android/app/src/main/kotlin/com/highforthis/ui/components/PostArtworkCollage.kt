package com.highforthis.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.unit.dp
import coil3.compose.AsyncImage
import com.highforthis.core.model.PostArtworkImage

/**
 * 4:3 post card collage mirroring the website and Apple app layouts for 1 to 5 images.
 */
@Composable
fun PostArtworkCollage(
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
                CollageTile(images[0].url, Modifier.fillMaxSize())
            }

            2 -> {
                Row(
                    modifier = Modifier.fillMaxSize(),
                    horizontalArrangement = Arrangement.spacedBy(gap),
                ) {
                    CollageTile(images[0].url, Modifier.weight(1f).fillMaxHeight())
                    CollageTile(images[1].url, Modifier.weight(1f).fillMaxHeight())
                }
            }

            3 -> {
                Row(
                    modifier = Modifier.fillMaxSize(),
                    horizontalArrangement = Arrangement.spacedBy(gap),
                ) {
                    CollageTile(images[0].url, Modifier.weight(1f).fillMaxHeight())
                    Column(
                        modifier = Modifier.weight(1f).fillMaxHeight(),
                        verticalArrangement = Arrangement.spacedBy(gap),
                    ) {
                        CollageTile(images[1].url, Modifier.fillMaxWidth().weight(1f))
                        CollageTile(images[2].url, Modifier.fillMaxWidth().weight(1f))
                    }
                }
            }

            4 -> {
                Column(
                    modifier = Modifier.fillMaxSize(),
                    verticalArrangement = Arrangement.spacedBy(gap),
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth().weight(1f),
                        horizontalArrangement = Arrangement.spacedBy(gap),
                    ) {
                        CollageTile(images[0].url, Modifier.weight(1f).fillMaxHeight())
                        CollageTile(images[1].url, Modifier.weight(1f).fillMaxHeight())
                    }
                    Row(
                        modifier = Modifier.fillMaxWidth().weight(1f),
                        horizontalArrangement = Arrangement.spacedBy(gap),
                    ) {
                        CollageTile(images[2].url, Modifier.weight(1f).fillMaxHeight())
                        CollageTile(images[3].url, Modifier.weight(1f).fillMaxHeight())
                    }
                }
            }

            else -> {
                Row(
                    modifier = Modifier.fillMaxSize(),
                    horizontalArrangement = Arrangement.spacedBy(gap),
                ) {
                    CollageTile(images[0].url, Modifier.weight(1f).fillMaxHeight())
                    Column(
                        modifier = Modifier.weight(1f).fillMaxHeight(),
                        verticalArrangement = Arrangement.spacedBy(gap),
                    ) {
                        CollageTile(images[1].url, Modifier.fillMaxWidth().weight(1f))
                        CollageTile(images[3].url, Modifier.fillMaxWidth().weight(1f))
                    }
                    Column(
                        modifier = Modifier.weight(1f).fillMaxHeight(),
                        verticalArrangement = Arrangement.spacedBy(gap),
                    ) {
                        CollageTile(images[2].url, Modifier.fillMaxWidth().weight(1f))
                        CollageTile(images[4].url, Modifier.fillMaxWidth().weight(1f))
                    }
                }
            }
        }
    }
}

@Composable
private fun CollageTile(
    url: String,
    modifier: Modifier = Modifier,
) {
    AsyncImage(
        model = url,
        contentDescription = null,
        contentScale = ContentScale.Crop,
        modifier = modifier.background(Color(0xFF1C1A1D)),
    )
}
