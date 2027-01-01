package com.highforthis.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.TextAutoSize
import androidx.compose.foundation.text.modifiers.TextAutoSizeLayoutScope
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.HelpOutline
import androidx.compose.material.icons.automirrored.filled.OpenInNew
import androidx.compose.material.icons.filled.ArrowDropDown
import androidx.compose.material.icons.filled.CalendarMonth
import androidx.compose.material.icons.filled.Mic
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalLocale
import androidx.compose.ui.platform.LocalResources
import androidx.compose.ui.platform.testTag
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
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil3.compose.SubcomposeAsyncImage
import com.highforthis.core.R
import com.highforthis.core.model.ArtworkTemplate
import com.highforthis.core.model.TextRun
import com.highforthis.core.model.VenueDay
import com.highforthis.core.model.userMessage
import com.highforthis.ui.theme.EditorialTypography

@Composable
fun isLargeText(): Boolean = LocalDensity.current.fontScale >= 1.45f

@Composable
fun EyebrowText(
    text: String,
    modifier: Modifier = Modifier,
) {
    Text(
        text = text.uppercase(LocalLocale.current.platformLocale),
        style = EditorialTypography.Eyebrow,
        color = MaterialTheme.colorScheme.primary,
        modifier = modifier.semantics { contentDescription = text },
    )
}

/**
 * The largest size, up to [max], that the text fits at with every word whole. Compose's own auto size breaks a word
 * over two lines rather than make it smaller.
 */
private data class WholeWordsAutoSize(
    val max: TextUnit,
) : TextAutoSize {
    override fun TextAutoSizeLayoutScope.getFontSize(
        constraints: Constraints,
        text: AnnotatedString,
    ): TextUnit {
        var size = max.value
        while (size > MIN_TITLE_SIZE) {
            val layout = performLayout(constraints, text, size.sp)
            val lastLine = layout.lineCount - 1
            val isCut = layout.hasVisualOverflow || layout.isLineEllipsized(lastLine)
            val breaksAWord = (0 until lastLine).any { !text[layout.getLineEnd(it) - 1].isWhitespace() }
            if (!isCut && !breaksAWord) return size.sp
            size--
        }
        return MIN_TITLE_SIZE.sp
    }
}

// Small, as the largest text setting doubles it: at 12, "Historique" doesn't fit beside the history's buttons on a phone.
private const val MIN_TITLE_SIZE = 8f

/**
 * A section's title in the top bar, in the website's title type. A long one takes two lines, as it does on the
 * website, and gets smaller where even they don't fit beside the bar's buttons.
 */
@Composable
fun SectionBarTitle(
    title: String,
    modifier: Modifier = Modifier,
) {
    Text(
        text = title,
        style = EditorialTypography.DisplayTitle,
        autoSize = WholeWordsAutoSize(max = EditorialTypography.DisplayTitle.fontSize),
        maxLines = 2,
        overflow = TextOverflow.Ellipsis,
        modifier = modifier,
    )
}

/** What a page opens with. [display] sets its title in the website's title type, for one that opens a section. */
@Composable
fun DetailHeader(
    eyebrow: String,
    title: String,
    modifier: Modifier = Modifier,
    display: Boolean = false,
    details: (@Composable () -> Unit)? = null,
    links: (@Composable () -> Unit)? = null,
) {
    Column(
        modifier = modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        EyebrowText(text = eyebrow)
        Text(
            text = title.uppercase(LocalLocale.current.platformLocale),
            style = if (display) EditorialTypography.DisplayTitle else EditorialTypography.DetailTitle,
            autoSize = if (display) WholeWordsAutoSize(max = EditorialTypography.DisplayTitle.fontSize) else null,
            color = MaterialTheme.colorScheme.onSurface,
            modifier =
                Modifier.semantics {
                    heading()
                    contentDescription = title
                },
        )
        if (details != null) {
            SelectionContainer {
                Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    details()
                }
            }
        }
        if (links != null) {
            Spacer(modifier = Modifier.height(4.dp))
            links()
        }
    }
}

@Composable
fun DetailIntro(
    wideLayout: Boolean,
    hero: (@Composable (Modifier) -> Unit)?,
    header: @Composable () -> Unit,
    modifier: Modifier = Modifier,
) {
    if (hero == null) {
        Box(modifier = modifier.fillMaxWidth()) {
            header()
        }
        return
    }
    if (wideLayout) {
        Row(
            modifier = modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(24.dp),
            verticalAlignment = Alignment.Top,
        ) {
            hero(
                Modifier
                    .size(260.dp)
                    .clip(RoundedCornerShape(16.dp)),
            )
            Box(modifier = Modifier.weight(1f)) {
                header()
            }
        }
    } else {
        Column(
            modifier = modifier.fillMaxWidth(),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            hero(
                Modifier
                    // As tall as in the Apple apps, which is more than a phone is wide
                    .heightIn(max = 440.dp)
                    .clip(RoundedCornerShape(16.dp)),
            )
            header()
        }
    }
}

@Composable
fun SectionHeading(
    title: String,
    modifier: Modifier = Modifier,
    note: String? = null,
) {
    Column(
        modifier =
            modifier
                .fillMaxWidth()
                .semantics { heading() },
        verticalArrangement = Arrangement.spacedBy(2.dp),
    ) {
        Text(
            text = title.uppercase(LocalLocale.current.platformLocale),
            style = EditorialTypography.SectionHeading,
            color = MaterialTheme.colorScheme.onSurface,
            modifier = Modifier.semantics { contentDescription = title },
        )
        if (!note.isNullOrBlank()) {
            Text(
                text = note,
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
}

/**
 * Draws the website's bold h3 / album title over a 2dp dashed accent rule spanning the title
 * and its trailing padding.
 */
@Composable
fun RuledTitle(
    text: AnnotatedString,
    modifier: Modifier = Modifier,
) {
    val accent = MaterialTheme.colorScheme.primary
    Text(
        text = text,
        style = EditorialTypography.RuledTitle,
        color = MaterialTheme.colorScheme.onSurface,
        modifier =
            modifier
                .drawBehind {
                    val strokePx = 2.dp.toPx()
                    drawLine(
                        color = accent,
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
fun RuledTitle(
    text: String,
    modifier: Modifier = Modifier,
) {
    RuledTitle(text = AnnotatedString(text), modifier = modifier)
}

@Composable
fun DateBadge(
    venueDay: VenueDay,
    modifier: Modifier = Modifier,
) {
    Column(
        modifier = modifier.widthIn(min = 38.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text(
            text = venueDay.badgeDay(),
            style =
                MaterialTheme.typography.titleLarge.copy(
                    fontWeight = FontWeight.Bold,
                    fontFamily = FontFamily.Monospace,
                ),
            color = MaterialTheme.colorScheme.primary,
        )
        val locale = LocalLocale.current.platformLocale
        Text(
            text = venueDay.badgeWeekday(locale).uppercase(locale),
            style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.SemiBold),
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
    }
}

@Composable
fun ArtistAvatar(
    artwork: ArtworkTemplate?,
    size: Dp,
    modifier: Modifier = Modifier,
    fallbackText: String? = null,
) {
    val density = LocalDensity.current.density
    val url =
        remember(artwork, size, density) {
            artwork?.fillingSquare(size.value, density)
        }
    Box(
        modifier =
            modifier
                .size(size)
                .clip(CircleShape)
                .background(MaterialTheme.colorScheme.surfaceContainerHigh),
        contentAlignment = Alignment.Center,
    ) {
        if (url != null) {
            SubcomposeAsyncImage(
                model = url,
                contentDescription = null,
                contentScale = ContentScale.Crop,
                modifier = Modifier.size(size),
                loading = { AvatarFallback(fallbackText, size) },
                error = { AvatarFallback(fallbackText, size) },
            )
        } else {
            AvatarFallback(fallbackText, size)
        }
    }
}

/** What a place serves, in the circle that an artist's picture has elsewhere. Its words say the same to a screen reader. */
@Composable
fun EmojiPicture(
    emoji: String,
    size: Dp,
    modifier: Modifier = Modifier,
) {
    Box(
        modifier =
            modifier
                .size(size)
                .background(color = MaterialTheme.colorScheme.surfaceContainerHigh, shape = CircleShape)
                .clearAndSetSemantics {},
        contentAlignment = Alignment.Center,
    ) {
        Text(text = emoji, fontSize = with(LocalDensity.current) { (size * 0.5f).toSp() }, maxLines = 1)
    }
}

@Composable
private fun AvatarFallback(
    fallbackText: String?,
    size: Dp,
    modifier: Modifier = Modifier,
) {
    if (!fallbackText.isNullOrEmpty()) {
        Text(
            text = fallbackText,
            style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.Bold),
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            maxLines = 1,
            modifier = modifier,
        )
    } else {
        Icon(
            imageVector = Icons.Default.Mic,
            contentDescription = null,
            tint = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = modifier.size(size * 0.45f),
        )
    }
}

@Composable
fun HeroArtwork(
    artwork: ArtworkTemplate,
    modifier: Modifier = Modifier,
) {
    val density = LocalDensity.current.density
    val url =
        remember(artwork, density) {
            artwork.fittingHeight(360f, density)
        }
    Box(
        modifier =
            modifier
                .aspectRatio(artwork.aspectRatio.toFloat().coerceIn(0.6f, 2.0f))
                .background(MaterialTheme.colorScheme.surfaceContainerHigh),
        contentAlignment = Alignment.Center,
    ) {
        if (url != null) {
            SubcomposeAsyncImage(
                model = url,
                contentDescription = null,
                contentScale = ContentScale.Crop,
                modifier = Modifier.matchParentSize(),
                loading = {
                    Icon(
                        imageVector = Icons.Default.Mic,
                        contentDescription = null,
                        tint = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.size(48.dp),
                    )
                },
                error = {
                    Icon(
                        imageVector = Icons.Default.Mic,
                        contentDescription = null,
                        tint = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.size(48.dp),
                    )
                },
            )
        }
    }
}

@Composable
fun RowLabel(
    title: String,
    modifier: Modifier = Modifier,
    eyebrow: String? = null,
    detail: String? = null,
    detailMaxLines: Int = 2,
) {
    Column(
        modifier = modifier,
        verticalArrangement = Arrangement.spacedBy(2.dp),
    ) {
        if (!eyebrow.isNullOrBlank()) {
            EyebrowText(text = eyebrow)
        }
        Text(
            text = title,
            style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.SemiBold),
            color = MaterialTheme.colorScheme.onSurface,
        )
        if (!detail.isNullOrBlank()) {
            Text(
                text = detail,
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                maxLines = detailMaxLines,
                overflow = TextOverflow.Ellipsis,
            )
        }
    }
}

@Composable
fun PictureRow(
    wideLayout: Boolean,
    phoneImageWidth: Dp,
    regularImageWidth: Dp,
    image: (@Composable (Modifier) -> Unit)?,
    content: @Composable () -> Unit,
    modifier: Modifier = Modifier,
) {
    val largeText = isLargeText()
    if (image == null) {
        Box(modifier = modifier.fillMaxWidth()) { content() }
    } else if (largeText) {
        Column(
            modifier = modifier.fillMaxWidth(),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            image(Modifier.fillMaxWidth())
            content()
        }
    } else {
        val imageWidth = if (wideLayout) regularImageWidth else phoneImageWidth
        Row(
            modifier = modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(14.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            image(Modifier.width(imageWidth))
            Box(modifier = Modifier.weight(1f)) { content() }
        }
    }
}

@Composable
fun WebsiteButton(
    label: String,
    url: String,
    modifier: Modifier = Modifier,
    testTag: String? = null,
) {
    val context = LocalContext.current
    OutlinedButton(
        onClick = { ExternalLinks.openWebUrl(context, url) },
        modifier = modifier.then(if (testTag != null) Modifier.testTag(testTag) else Modifier),
        contentPadding = PaddingValues(horizontal = 14.dp, vertical = 10.dp),
    ) {
        Text(text = label)
        Spacer(modifier = Modifier.width(6.dp))
        Icon(
            imageVector = Icons.AutoMirrored.Filled.OpenInNew,
            contentDescription = null,
            modifier = Modifier.size(16.dp),
        )
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun DetailLinks(
    modifier: Modifier = Modifier,
    content: @Composable () -> Unit,
) {
    FlowRow(
        modifier = modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(10.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        content()
    }
}

@Composable
fun YearFilterButton(
    years: List<Int>,
    selectedYear: Int?,
    includeAllYears: Boolean,
    onSelectYear: (Int?) -> Unit,
    modifier: Modifier = Modifier,
) {
    var expanded by remember { mutableStateOf(false) }
    val availableYears =
        remember(years, selectedYear) {
            (years + listOfNotNull(selectedYear)).distinct().sortedDescending()
        }
    val label =
        when {
            selectedYear != null -> selectedYear.toString()
            !includeAllYears && availableYears.isNotEmpty() -> availableYears.first().toString()
            else -> stringResource(R.string.all_years)
        }
    Box(modifier = modifier) {
        TextButton(
            onClick = { expanded = true },
            modifier = Modifier.testTag("year-filter"),
        ) {
            Icon(
                imageVector = Icons.Default.CalendarMonth,
                contentDescription = stringResource(R.string.filter_by_year),
                modifier = Modifier.size(18.dp),
            )
            Spacer(modifier = Modifier.width(4.dp))
            Text(text = label)
            Icon(
                imageVector = Icons.Default.ArrowDropDown,
                contentDescription = null,
            )
        }
        DropdownMenu(
            expanded = expanded,
            onDismissRequest = { expanded = false },
        ) {
            if (includeAllYears) {
                DropdownMenuItem(
                    text = { Text(stringResource(R.string.all_years)) },
                    onClick = {
                        expanded = false
                        onSelectYear(null)
                    },
                )
            }
            availableYears.forEachIndexed { index, year ->
                DropdownMenuItem(
                    text = { Text(year.toString()) },
                    onClick = {
                        expanded = false
                        val next = if (!includeAllYears && index == 0) null else year
                        onSelectYear(next)
                    },
                )
            }
        }
    }
}

@Composable
fun LoadingStateView(modifier: Modifier = Modifier) {
    Column(
        modifier =
            modifier
                .fillMaxWidth()
                .padding(32.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        CircularProgressIndicator()
        Text(
            text = stringResource(R.string.loading),
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
    }
}

@Composable
fun LoadFailedView(
    error: Throwable,
    onRetry: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Column(
        modifier =
            modifier
                .fillMaxWidth()
                .padding(32.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Icon(
            imageVector = Icons.Default.Warning,
            contentDescription = null,
            tint = MaterialTheme.colorScheme.error,
            modifier = Modifier.size(40.dp),
        )
        Text(
            text = stringResource(R.string.could_not_load),
            style = MaterialTheme.typography.titleMedium,
            fontWeight = FontWeight.Bold,
        )
        val message = error.userMessage(LocalResources.current)
        if (message != null) {
            Text(
                text = message,
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                textAlign = TextAlign.Center,
            )
        }
        Button(
            onClick = onRetry,
            modifier = Modifier.testTag("retry-load"),
        ) {
            Text(text = stringResource(R.string.try_again))
        }
    }
}

@Composable
fun EmptyStateView(
    icon: ImageVector,
    message: String,
    modifier: Modifier = Modifier,
) {
    Column(
        modifier =
            modifier
                .fillMaxWidth()
                .padding(32.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Icon(
            imageVector = icon,
            contentDescription = null,
            tint = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.size(40.dp),
        )
        Text(
            text = message,
            style = MaterialTheme.typography.bodyLarge,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            textAlign = TextAlign.Center,
        )
    }
}

@Composable
fun NotFoundView(modifier: Modifier = Modifier) {
    EmptyStateView(
        icon = Icons.AutoMirrored.Filled.HelpOutline,
        message = stringResource(R.string.not_found),
        modifier = modifier,
    )
}

@Composable
fun RetryBanner(
    error: Throwable,
    onRetry: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Surface(
        modifier =
            modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp, vertical = 8.dp),
        shape = RoundedCornerShape(12.dp),
        color = MaterialTheme.colorScheme.errorContainer,
        tonalElevation = 2.dp,
    ) {
        Row(
            modifier =
                Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 14.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Icon(
                imageVector = Icons.Default.Warning,
                contentDescription = null,
                tint = MaterialTheme.colorScheme.onErrorContainer,
                modifier = Modifier.size(20.dp),
            )
            Text(
                text =
                    error.userMessage(LocalResources.current)
                        ?: stringResource(R.string.could_not_load),
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onErrorContainer,
                modifier = Modifier.weight(1f),
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
            TextButton(
                onClick = onRetry,
                modifier = Modifier.testTag("retry-load"),
            ) {
                Text(
                    text = stringResource(R.string.try_again),
                    color = MaterialTheme.colorScheme.onErrorContainer,
                    fontWeight = FontWeight.Bold,
                )
            }
        }
    }
}

@Composable
fun LoadMoreRow(
    isLoading: Boolean,
    enabled: Boolean,
    onLoadMore: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Box(
        modifier =
            modifier
                .fillMaxWidth()
                .padding(vertical = 12.dp),
        contentAlignment = Alignment.Center,
    ) {
        if (isLoading) {
            CircularProgressIndicator(modifier = Modifier.size(28.dp))
        } else {
            OutlinedButton(
                onClick = onLoadMore,
                enabled = enabled,
                modifier =
                    Modifier
                        .defaultMinSize(minHeight = 44.dp)
                        .testTag("load-more"),
            ) {
                Text(text = stringResource(R.string.load_more))
            }
        }
    }
}

@Composable
fun ClickableListRow(
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    showDivider: Boolean = true,
    selected: Boolean = false,
    content: @Composable () -> Unit,
) {
    Column(modifier = modifier.fillMaxWidth()) {
        Box(
            modifier =
                Modifier
                    .fillMaxWidth()
                    .then(
                        if (selected) {
                            Modifier
                                .background(MaterialTheme.colorScheme.surfaceContainerHigh)
                                .semantics { this.selected = true }
                        } else {
                            Modifier
                        },
                    ).clickable(onClick = onClick)
                    .padding(horizontal = 16.dp, vertical = 12.dp),
        ) {
            content()
        }
        if (showDivider) {
            HorizontalDivider(
                modifier = Modifier.padding(horizontal = 16.dp),
                color = MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.5f),
            )
        }
    }
}

@Composable
fun buildLexicalAnnotatedString(
    runs: List<TextRun>,
    codeBackground: Color = MaterialTheme.colorScheme.surfaceContainerHigh,
): AnnotatedString =
    buildAnnotatedString {
        for (run in runs) {
            val decorations =
                buildList {
                    if (run.isUnderline) add(TextDecoration.Underline)
                    if (run.isStrikethrough) add(TextDecoration.LineThrough)
                }
            val span =
                SpanStyle(
                    fontWeight = if (run.isBold) FontWeight.Bold else null,
                    fontStyle = if (run.isItalic) FontStyle.Italic else null,
                    textDecoration = if (decorations.isEmpty()) null else TextDecoration.combine(decorations),
                    fontFamily = if (run.isCode) FontFamily.Monospace else null,
                    background = if (run.isCode) codeBackground else Color.Unspecified,
                )
            val start = length
            append(run.text)
            addStyle(span, start, length)
        }
    }
