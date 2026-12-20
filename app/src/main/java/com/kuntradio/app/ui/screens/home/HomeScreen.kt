package com.kuntradio.app.ui.screens.home

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.ui.geometry.Rect
import androidx.compose.foundation.gestures.Orientation
import androidx.compose.foundation.gestures.rememberScrollableState
import androidx.compose.foundation.gestures.scrollable
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.rounded.Close
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.key
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.window.Dialog
import androidx.compose.foundation.border
import androidx.compose.material.icons.rounded.Search
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.geometry.Offset
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Settings
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.material3.pulltorefresh.PullToRefreshDefaults
import androidx.compose.material3.pulltorefresh.rememberPullToRefreshState
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawWithCache
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.graphics.compositeOver
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.offset
import androidx.compose.material.icons.outlined.Notifications
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.unit.sp
import com.kuntradio.app.ui.screens.feed.bellCountLabel
import com.kuntradio.app.ui.screens.feed.bellDescription
import com.kuntradio.app.R
import com.kuntradio.app.ui.design.Kf
import kotlin.math.roundToInt

/** The dark fade behind the caption and scale (rgba 6,8,12); also the panels' colour. */
internal val CaptionFadeColor = Color(0xFF06080C)

/** Fade strength reached at the caption's top edge and held behind every text line and the scale. */
internal const val CaptionFadeMinAlpha = 0.85f

/**
 * Caption top, measured from the cover's bottom edge: the 4 dp reflection gap plus [CaptionGap].
 * The soft reflection reads in the 40 dp between.
 */
internal val CaptionTopBelowCover = 40.dp

/**
 * The fade ramps 0 -> [CaptionFadeMinAlpha] over 40 dp. The ruling's start (+16 dp) would leave
 * the station name's first line on ~0.5 black, so the ramp starts at the cover's bottom edge and
 * ends exactly at the caption top: all caption text sits on >= 0.85.
 */
internal val CaptionFadeStart = 0.dp
internal val CaptionFadeRampEnd = 40.dp

/**
 * Below the station scale the fade ramps back to 0 over this distance (v3.5.1 F3): the dark band sits
 * only behind the text group, and the theme shows in the empty space under it.
 */
internal val CaptionFadeTail = 64.dp

/**
 * The fade's alpha [y] dp below the cover's bottom edge, with the caption group (name, frequency
 * line, scale) ending [groupBottom] dp below that edge: 0 at the edge, rising linearly to
 * [CaptionFadeMinAlpha] at [CaptionFadeRampEnd] (the caption top), held there to [groupBottom],
 * then falling linearly to 0 over [CaptionFadeTail]. Nothing below that. The brush uses the same stops.
 */
internal fun captionFadeAlpha(y: Float, groupBottom: Float): Float {
    val start = CaptionFadeStart.value
    val rampEnd = CaptionFadeRampEnd.value
    val holdEnd = maxOf(groupBottom, rampEnd)
    val tailEnd = holdEnd + CaptionFadeTail.value
    return when {
        y <= start -> 0f
        y < rampEnd -> CaptionFadeMinAlpha * (y - start) / (rampEnd - start)
        y <= holdEnd -> CaptionFadeMinAlpha
        y < tailEnd -> CaptionFadeMinAlpha * (tailEnd - y) / CaptionFadeTail.value
        else -> 0f
    }
}

/** The darkest the scene can make the fade behind the frequency line: the fade over pure white. */
internal fun worstCaseFade(): Color = CaptionFadeColor.copy(alpha = CaptionFadeMinAlpha).compositeOver(Color.White)

private val TopScrimHeight = 150.dp
private const val TopScrimAlpha = 0.8f
private val TopBarHeight = 48.dp
private val TopBarTopPadding = 8.dp
private val MarkSlot = 28.dp
/** Visible glyph size of the top-bar mark (ic_mark_flat fills 98% of its box). */
private val MarkGlyph = 24.dp

/** Gap between the reflection's start and the caption (4 + 36 = [CaptionTopBelowCover]). */
private val CaptionGap = CaptionTopBelowCover - ReflectionGap
private val WarmInk = Color(0xFFFFF6E7)
private val ButtonHeight = 48.dp
private val ButtonMinWidth = 112.dp

/** The group's centre sits at this fraction of the height between the top bar and the bottom. */
private const val OpticalCentre = 0.46f

private val BarMargin = 12.dp
private val PanelShape = RoundedCornerShape(20.dp)
private val BellDotSize = 16.dp
private val BellCountInk = Color(0xFF0D0F13)
private val BellCountStyle = Kf.Type.Caption12.copy(fontSize = 10.sp, lineHeight = 12.sp, letterSpacing = 0.sp)

/**
 * The home screen: a quiet Cover Flow browser over the 3D scene. Tap the centre cover to tune
 * in ([onTuneIn] with its index), long-press for station options, pull down to refresh. The on-air bar
 * is pinned above the navigation bar while a station is on air. The header bell ([onOpenFeed]) shows
 * [newCount] unheard new episodes (signed in only).
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun HomeScreen(
    state: HomeUiState,
    accent: Color,
    onCentredIndexChange: (Int) -> Unit,
    onTuneIn: (Int) -> Unit,
    onRefresh: () -> Unit,
    onOpenSettings: () -> Unit,
    onOpenPlayer: () -> Unit,
    onTogglePlayPause: () -> Unit,
    onConnect: () -> Unit,
    onCentreCoverBounds: (Rect) -> Unit = {},
    onStationOptions: (Int) -> Unit = {},
    newCount: Int = 0,
    onOpenFeed: () -> Unit = {}
) {
    Box(Modifier.fillMaxSize()) {
        Box(
            Modifier
                .fillMaxWidth()
                .height(TopScrimHeight)
                .background(Brush.verticalGradient(listOf(CaptionFadeColor.copy(alpha = TopScrimAlpha), Color.Transparent)))
        )
        if (state.kind == HomeKind.READY) {
            val pullState = rememberPullToRefreshState()
            PullToRefreshBox(
                isRefreshing = state.refreshing,
                onRefresh = onRefresh,
                state = pullState,
                modifier = Modifier.fillMaxSize(),
                indicator = {
                    PullToRefreshDefaults.Indicator(
                        state = pullState,
                        isRefreshing = state.refreshing,
                        containerColor = CaptionFadeColor,
                        color = accent,
                        modifier = Modifier
                            .align(Alignment.TopCenter)
                            .statusBarsPadding()
                            .padding(top = TopBarTopPadding + TopBarHeight)
                    )
                }
            ) {
                Browser(state, accent, onCentredIndexChange, onTuneIn, onCentreCoverBounds, onStationOptions)
            }
        } else {
            Box(
                Modifier
                    .fillMaxSize()
                    .statusBarsPadding()
                    .padding(top = TopBarTopPadding + TopBarHeight)
                    .navigationBarsPadding(),
                contentAlignment = Alignment.Center
            ) {
                StateMessage(state.kind, state.message, accent, onRefresh, onConnect)
            }
        }
        TopBar(onOpenSettings, accent, showBell = state.kind != HomeKind.SIGNED_OUT, newCount, onOpenFeed)
        state.onAir?.let { summary ->
            OnAirBar(
                summary = summary,
                accent = accent,
                onOpenPlayer = onOpenPlayer,
                onTogglePlayPause = onTogglePlayPause,
                modifier = Modifier
                    .align(Alignment.BottomCenter)
                    .navigationBarsPadding()
                    .padding(start = BarMargin, end = BarMargin, bottom = BarMargin)
            )
        }
    }
}

@Composable
private fun TopBar(
    onOpenSettings: () -> Unit,
    accent: Color,
    showBell: Boolean,
    newCount: Int,
    onOpenFeed: () -> Unit
) {
    Row(
        Modifier
            .fillMaxWidth()
            .statusBarsPadding()
            .padding(top = TopBarTopPadding, start = Kf.Space.Margin, end = Kf.Space.x2)
            .height(TopBarHeight),
        verticalAlignment = Alignment.CenterVertically
    ) {
        // 28 dp slot (layout unchanged); the tightly cropped mark draws its glyph at 24 dp inside it.
        // The startup intro lands on this spot: MainActivity introLandingDp = (34, status + 32, 24).
        Box(Modifier.size(MarkSlot), contentAlignment = Alignment.Center) {
            Image(
                painter = painterResource(R.drawable.ic_mark_flat),
                contentDescription = null,
                colorFilter = ColorFilter.tint(Kf.Ink100),
                modifier = Modifier.size(MarkGlyph)
            )
        }
        Spacer(Modifier.width(Kf.Space.x3))
        Text(
            "KBEL FM", style = Kf.Type.Title21.copy(letterSpacing = 0.04.em),
            color = WarmInk, maxLines = 1, modifier = Modifier.weight(1f).semantics { heading() }
        )
        if (showBell) {
            IconButton(
                onClick = onOpenFeed,
                modifier = Modifier
                    .size(Kf.Space.Tap)
                    .semantics(mergeDescendants = true) { contentDescription = bellDescription(newCount) }
            ) {
                Box {
                    Icon(Icons.Outlined.Notifications, contentDescription = null, tint = Kf.Ink100)
                    if (newCount > 0) {
                        Box(
                            Modifier
                                .align(Alignment.TopEnd)
                                .offset(x = 6.dp, y = (-6).dp)
                                .clearAndSetSemantics {}
                                .defaultMinSize(minWidth = BellDotSize, minHeight = BellDotSize)
                                .background(accent, CircleShape)
                                .padding(horizontal = 3.dp),
                            contentAlignment = Alignment.Center
                        ) {
                            Text(
                                bellCountLabel(newCount),
                                style = BellCountStyle,
                                color = BellCountInk,
                                maxLines = 1
                            )
                        }
                    }
                }
            }
        }
        IconButton(onClick = onOpenSettings, modifier = Modifier.size(Kf.Space.Tap)) {
            Icon(Icons.Rounded.Settings, contentDescription = "Settings", tint = Kf.Ink100)
        }
    }
}

/**
 * Cover Flow plus the caption group, placed as one group whose centre sits at [OpticalCentre]
 * of the space between the top bar and the bottom (kept clear of the on-air bar), with the
 * caption fade running from the cover's bottom edge to [CaptionFadeTail] below the station scale.
 */
@Composable
private fun Browser(
    state: HomeUiState,
    accent: Color,
    onCentredIndexChange: (Int) -> Unit,
    onTuneIn: (Int) -> Unit,
    onCentreCoverBounds: (Rect) -> Unit,
    onStationOptions: (Int) -> Unit
) {
    var searching by remember { mutableStateOf(false) }
    if (searching) {
        StationDirectory(
            state, accent,
            onDismiss = { searching = false },
            onSelect = { index ->
                searching = false
                onCentredIndexChange(index)
            }
        )
    }
    val density = LocalDensity.current
    val statusTop = WindowInsets.statusBars.getTop(density)
    val navBottom = WindowInsets.navigationBars.getBottom(density)
    // Consumes nothing: it only turns vertical drags into nested scroll for pull-to-refresh.
    val pullFeed = rememberScrollableState { 0f }
    Layout(
        content = {
            // End an in-flight fling before a directory selection can change the index.
            key(searching) {
                CoverFlow(
                    items = state.items,
                    centredIndex = state.centredIndex,
                    onCentredIndexChange = onCentredIndexChange,
                    onTapCentre = onTuneIn,
                    centreCoverBounds = onCentreCoverBounds,
                    onLongPressCentre = onStationOptions,
                    accent = accent
                )
            }
            Box(
                Modifier.drawWithCache {
                    // The box spans cover edge -> scale bottom + tail (see the layout below), so the
                    // hold ends CaptionFadeTail above its bottom. Same stops as captionFadeAlpha.
                    val h = size.height
                    val rampStart = (CaptionFadeStart.toPx() / h).coerceIn(0f, 0.97f)
                    val rampEnd = (CaptionFadeRampEnd.toPx() / h).coerceIn(rampStart + 0.01f, 0.98f)
                    val holdEnd = ((h - CaptionFadeTail.toPx()) / h).coerceIn(rampEnd, 0.99f)
                    val brush = Brush.verticalGradient(
                        rampStart to Color.Transparent,
                        rampEnd to CaptionFadeColor.copy(alpha = CaptionFadeMinAlpha),
                        holdEnd to CaptionFadeColor.copy(alpha = CaptionFadeMinAlpha),
                        1f to Color.Transparent
                    )
                    onDrawBehind { drawRect(brush) }
                }
            )
            CaptionGroup(state, accent, { onTuneIn(state.centredIndex) }, { searching = true })
        },
        modifier = Modifier
            .fillMaxSize()
            .scrollable(pullFeed, Orientation.Vertical)
    ) { measurables, constraints ->
        val w = constraints.maxWidth
        val h = constraints.maxHeight
        val gap = (ReflectionGap + CaptionGap).roundToPx()
        val areaTop = statusTop + (TopBarTopPadding + TopBarHeight).roundToPx()
        val areaBottom = h - navBottom
        val barRoom = if (state.onAir == null) 0 else (OnAirBarHeight + BarMargin * 2).roundToPx()
        val usable = (areaBottom - areaTop - barRoom).coerceAtLeast(1)
        val split = w >= 550.dp.roundToPx() && usable < 440.dp.roundToPx()
        val flowWidth = if (split) w / 2 else w
        val caption = measurables[2].measure(Constraints(maxWidth = if (split) w - flowWidth else w))
        val available = if (split) usable else usable - gap - caption.height
        val flow = measurables[0].measure(
            Constraints(minWidth = flowWidth, maxWidth = flowWidth, maxHeight = available.coerceAtLeast(1))
        )
        if (split) {
            val captionTop = areaTop + ((usable - caption.height) / 2).coerceAtLeast(0)
            val fade = measurables[1].measure(
                Constraints.fixed(w - flowWidth, gap + caption.height + CaptionFadeTail.roundToPx())
            )
            return@Layout layout(w, h) {
                flow.place(0, areaTop + (usable - flow.height) / 2)
                fade.place(flowWidth, captionTop - gap)
                caption.place(flowWidth + (w - flowWidth - caption.width) / 2, captionTop)
            }
        }
        val groupH = flow.height + gap + caption.height
        val ideal = areaTop + ((areaBottom - areaTop) * OpticalCentre).roundToInt() - groupH / 2
        val y = ideal.coerceAtMost(areaBottom - barRoom - groupH).coerceAtLeast(areaTop)
        val fadeTop = y + flow.height
        // Only behind the text group: cover edge -> scale bottom (gap + caption), then the tail.
        val fadeH = gap + caption.height + CaptionFadeTail.roundToPx()
        val fade = measurables[1].measure(Constraints.fixed(w, fadeH.coerceAtLeast(1)))
        layout(w, h) {
            flow.place(0, y)
            fade.place(0, fadeTop)
            caption.place((w - caption.width) / 2, fadeTop + gap)
        }
    }
}

@Composable
private fun CaptionGroup(
    state: HomeUiState,
    accent: Color,
    onTune: () -> Unit,
    onSearch: () -> Unit
) {
    Column(
        Modifier.widthIn(max = 500.dp).fillMaxWidth().padding(horizontal = Kf.Space.Margin),
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        Column(
            Modifier.heightIn(min = with(LocalDensity.current) { 90.sp.toDp() })
                .clickable(onClickLabel = "Tune in", onClick = onTune),
            verticalArrangement = androidx.compose.foundation.layout.Arrangement.Center,
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            Text(
                state.caption,
                style = Kf.Type.Title24.copy(fontSize = 27.sp, lineHeight = 33.sp),
                color = WarmInk, maxLines = 2, overflow = TextOverflow.Ellipsis,
                textAlign = TextAlign.Center
            )
            Spacer(Modifier.height(6.dp))
            Text(
                state.frequencyLine,
                style = Kf.Type.Label13.copy(letterSpacing = 0.08.em),
                color = accent, maxLines = 1, overflow = TextOverflow.Ellipsis,
                textAlign = TextAlign.Center
            )
        }
        Spacer(Modifier.height(18.dp))
        StationScale(state.centredIndex, state.items.size, accent, onSearch)
    }
}

/** The illuminated needle follows library position, including shows without a frequency. */
@Composable
private fun StationScale(index: Int, count: Int, accent: Color, onSearch: () -> Unit) {
    val shape = RoundedCornerShape(12.dp)
    Row(
        Modifier.fillMaxWidth().height(54.dp).clip(shape)
            .background(Brush.verticalGradient(listOf(Color(0xEC24272B), Color(0xF0111316))))
            .border(1.dp, Color.White.copy(alpha = .15f), shape)
            .clickable(onClickLabel = "Search stations", onClick = onSearch)
            .padding(horizontal = 16.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Text("CH", color = Kf.Ink64, style = Kf.Type.Caption12)
        Spacer(Modifier.width(6.dp))
        Text((index + 1).toString().padStart(2, '0'), color = accent, style = Kf.Type.Title21)
        Text(" / $count", color = Kf.Ink64, style = Kf.Type.Caption12)
        Canvas(Modifier.weight(1f).padding(horizontal = 16.dp).height(24.dp)) {
            val steps = ((size.width / 24.dp.toPx()).toInt().coerceAtLeast(1)) * 5
            for (tick in 0..steps) {
                val x = size.width * tick / steps
                val length = if (tick % 5 == 0) 14.dp.toPx() else 6.dp.toPx()
                drawLine(Kf.Ink40, Offset(x, center.y - length / 2), Offset(x, center.y + length / 2), 1.dp.toPx())
            }
            val x = if (count > 1) size.width * index / (count - 1) else center.x
            val top = Offset(x, 0f)
            val bottom = Offset(x, size.height)
            drawLine(accent.copy(alpha = .16f), top, bottom, 8.dp.toPx())
            drawLine(accent, top, bottom, 2.dp.toPx())
        }
        Icon(Icons.Rounded.Search, contentDescription = "Search stations", tint = WarmInk)
    }
}

/** Keep original indices so filtering never renumbers or retunes a station. */
@Composable
private fun StationDirectory(
    state: HomeUiState,
    accent: Color,
    onDismiss: () -> Unit,
    onSelect: (Int) -> Unit
) {
    var query by remember { mutableStateOf("") }
    val term = query.trim()
    val matches = remember(state.items, term) {
        val channel = term.toIntOrNull()
        state.items.indices.filter { i ->
            state.items[i].title.contains(term, ignoreCase = true) || channel == i + 1
        }
    }
    Dialog(onDismissRequest = onDismiss) {
        val focus = remember { FocusRequester() }
        Column(
            Modifier.fillMaxWidth().heightIn(max = 480.dp)
                .clip(PanelShape).background(Color(0xFF15171B))
                .border(1.dp, Color.White.copy(alpha = .16f), PanelShape)
                .padding(vertical = 8.dp)
        ) {
            Row(
                Modifier.fillMaxWidth().padding(start = 16.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Icon(Icons.Rounded.Search, null, tint = accent)
                BasicTextField(
                    value = query,
                    onValueChange = { query = it },
                    singleLine = true,
                    textStyle = Kf.Type.Body15.copy(color = WarmInk),
                    cursorBrush = SolidColor(accent),
                    modifier = Modifier.weight(1f).focusRequester(focus)
                        .semantics { contentDescription = "Station name or channel number" }
                        .padding(horizontal = 10.dp, vertical = 14.dp),
                    decorationBox = { input ->
                        Box {
                            if (query.isEmpty()) {
                                Text("Name or channel", style = Kf.Type.Body15, color = Kf.Ink64, maxLines = 1)
                            }
                            input()
                        }
                    }
                )
                IconButton(onClick = onDismiss) {
                    Icon(Icons.Rounded.Close, "Close search", tint = WarmInk)
                }
            }
            Spacer(Modifier.fillMaxWidth().height(1.dp).background(Color.White.copy(alpha = .12f)))
            if (matches.isEmpty()) {
                Text("No matching stations", Modifier.padding(20.dp), style = Kf.Type.Body15, color = Kf.Ink64)
            }
            key(term) {
                LazyColumn(Modifier.weight(1f, fill = false)) {
                    items(matches, key = { state.items[it].id }) { index ->
                        val item = state.items[index]
                        val active = state.centredIndex == index
                        Row(
                            Modifier.fillMaxWidth()
                                .background(if (active) accent.copy(alpha = .10f) else Color.Transparent)
                                .semantics { selected = active }
                                .clickable(onClickLabel = "Centre station") { onSelect(index) }
                                .padding(horizontal = 16.dp, vertical = 10.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text(
                                (index + 1).toString().padStart(2, '0'),
                                color = if (active) accent else Kf.Ink64, style = Kf.Type.Caption12,
                                modifier = Modifier.widthIn(min = 32.dp)
                            )
                            CoverArt(item.imageUrl, Modifier.size(40.dp).clip(RoundedCornerShape(5.dp)))
                            Text(
                                item.title, Modifier.weight(1f).padding(horizontal = 10.dp),
                                style = Kf.Type.Body15, color = WarmInk,
                                maxLines = 2, overflow = TextOverflow.Ellipsis
                            )
                            if (item.isNew) Text("NEW", style = Kf.Type.Caption12, color = accent)
                        }
                    }
                }
            }
        }
        LaunchedEffect(focus) { focus.requestFocus() }
    }
}

/** 48 dp pill outlined in the accent: the single action of each message state. */
@Composable
private fun AccentButton(label: String, accent: Color, onClick: () -> Unit) {
    OutlinedButton(
        onClick = onClick,
        shape = CircleShape,
        border = BorderStroke(1.dp, accent),
        contentPadding = PaddingValues(horizontal = Kf.Space.x6),
        modifier = Modifier
            .height(ButtonHeight)
            .widthIn(min = ButtonMinWidth)
    ) {
        Text(label, style = Kf.Type.Label13, color = Kf.Ink100)
    }
}

/**
 * Signed out, loading, empty and error: one centred message on a dark panel and one action
 * (loading has none: it only waits, so any button there would mislead).
 */
@Composable
private fun StateMessage(kind: HomeKind, detail: String?, accent: Color, onRefresh: () -> Unit, onConnect: () -> Unit) {
    val title: String
    val body: String
    val action: String?
    val onAction: () -> Unit
    when (kind) {
        HomeKind.SIGNED_OUT -> {
            title = "Not signed in"; body = "Connect Spotify to load the podcasts you follow."
            action = "Connect Spotify"; onAction = onConnect
        }
        HomeKind.LOADING -> {
            title = "Loading your shows"; body = "Fetching the podcasts you follow on Spotify."
            action = null; onAction = {}
        }
        HomeKind.EMPTY -> {
            title = "No shows yet"; body = "Follow a podcast in Spotify, then refresh."
            action = "Refresh"; onAction = onRefresh
        }
        HomeKind.ERROR, HomeKind.READY -> {
            title = "Couldn't load your shows"; body = "Check your connection, then try again."
            action = "Try again"; onAction = onRefresh
        }
    }
    Column(
        Modifier
            .padding(horizontal = Kf.Space.Margin)
            .clip(PanelShape)
            .background(CaptionFadeColor.copy(alpha = CaptionFadeMinAlpha))
            .padding(Kf.Space.x6),
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        if (kind == HomeKind.LOADING) {
            CircularProgressIndicator(color = accent, strokeWidth = 2.dp, modifier = Modifier.size(28.dp))
            Spacer(Modifier.height(Kf.Space.x4))
        }
        Text(title, style = Kf.Type.Title21, color = Kf.Ink100, textAlign = TextAlign.Center,
            modifier = Modifier.semantics { heading() })
        Spacer(Modifier.height(Kf.Space.x2))
        Text(body, style = Kf.Type.Body15, color = Kf.Ink64, textAlign = TextAlign.Center)
        if (!detail.isNullOrBlank()) {
            Spacer(Modifier.height(Kf.Space.x2))
            Text(detail, style = Kf.Type.Caption12, color = Kf.Ink64, textAlign = TextAlign.Center, maxLines = 3,
                overflow = TextOverflow.Ellipsis)
        }
        if (action != null) {
            Spacer(Modifier.height(Kf.Space.x6))
            AccentButton(action, accent, onAction)
        }
    }
}
