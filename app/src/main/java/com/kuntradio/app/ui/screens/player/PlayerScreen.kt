package com.kuntradio.app.ui.screens.player

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material.icons.rounded.Fullscreen
import androidx.compose.material.icons.rounded.FullscreenExit
import androidx.compose.material.icons.outlined.PowerSettingsNew
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.unit.sp
import androidx.compose.foundation.border
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.LocalIndication
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutLinearInEasing
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.tween
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.QueueMusic
import androidx.compose.material.icons.outlined.Timer
import androidx.compose.material.icons.outlined.Tv
import androidx.compose.material.icons.rounded.KeyboardArrowDown
import androidx.compose.material.icons.rounded.Pause
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.Settings
import androidx.compose.material.icons.rounded.SkipNext
import androidx.compose.material.icons.rounded.SwapHoriz
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawWithCache
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shadow
import androidx.compose.ui.graphics.TransformOrigin
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.boundsInRoot
import androidx.compose.ui.layout.layout
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.ProgressBarRangeInfo
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.progressBarRangeInfo
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.util.lerp
import androidx.compose.ui.zIndex
import com.kuntradio.app.ui.design.DialStation
import com.kuntradio.app.ui.design.Kf
import com.kuntradio.app.ui.design.rememberDialGlow
import com.kuntradio.app.ui.design.rememberOnAirPulse
import com.kuntradio.app.ui.design.stepReadout
import com.kuntradio.app.ui.screens.home.CoverArt
import com.kuntradio.app.ui.screens.home.rememberAnimationsEnabled
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch

/* ---------- Measurements (v2 player, see task-6-report.md) ---------- */

/** Same fade colour as the home caption and on-air bar (Task 5). */
private val FadeColor = Color(0xFF06080C)
private val TopScrimHeight = 150.dp
private const val TopScrimAlpha = 0.60f
/** v2 `.sheet`: transparent at its top, 80% at +110 dp, 95% at the bottom; content starts at +120 dp. */
private val SheetFadeTop = 120.dp
private val SheetFadeRamp = 110.dp
private const val SheetFadeMid = 0.80f
private const val SheetFadeEnd = 0.95f
private val SheetBottomPadding = 24.dp

private val ArtSize = 80.dp
private val ArtCorner = 12.dp
private val CoverCorner = 6.dp            // home cover's corner, where the flight starts
private val ArtShape = RoundedCornerShape(ArtCorner)
private val BarHeight = 8.dp
private val BarTrack = Color.White.copy(alpha = 0.18f)
private val SideButtonHeight = 50.dp
private val SideBorder = Color.White.copy(alpha = 0.24f)
private val SideBorderDisabled = Color.White.copy(alpha = 0.10f)
private val PlaySize = 72.dp
private val PlayIconTint = Color(0xFF0B0B0C)
private val DotSize = 8.dp
private val ContentRise = 24.dp
private const val OpenMs = 320
private const val CloseMs = 200

/** v2 `.t0`/`.pill`: 0.07 em tracking on 12 sp. */
private val TrackedCaption = Kf.Type.Caption12.copy(letterSpacing = 0.84.sp)
private val ButtonLabel = Kf.Type.Body15.copy(fontWeight = FontWeight.SemiBold)

/**
 * The tuned-in "Tuner" player. Standalone: it draws over the scene on its own dark fade.
 *
 * - [tunedIndex] and the index passed to [onRetune] are station indices ([DialStation.index]).
 * - [onDialDragging] gets what the dial shows ahead of the tuned station: the frequency under the
 *   needle while dragged, then the settled station's frequency until [tunedIndex] catches up; then null.
 * - [coverStartBounds] is the home centre cover's bounds in root coordinates; the artwork flies
 *   from there into its slot (320 ms) while the rest fades up. Null: the artwork fades with the rest.
 * - Closing (down arrow or system Back) calls [onClosing] at once, plays the reverse in 200 ms and
 *   then calls [onClose]; remove the player from composition there. The caller fades home in from
 *   [onClosing], so the two cross-fade. With system animations off both cut.
 */
@Composable
fun PlayerScreen(
    state: PlayerUiState,
    accent: Color,
    dial: List<DialStation>,
    tunedIndex: Int,
    coverStartBounds: Rect?,
    onClose: () -> Unit,
    onSwitch: () -> Unit,
    onTogglePlayPause: () -> Unit,
    onSkip: () -> Unit,
    onSignOff: () -> Unit,
    onRetune: (Int) -> Unit,
    onDialDragging: (Float?) -> Unit,
    onOpenEpisodes: () -> Unit,
    onOpenPlaylists: () -> Unit,
    onOpenPacing: () -> Unit,
    onOpenSettings: () -> Unit,
    onClosing: () -> Unit = {},
    /** Cover indices with an unheard new episode (NEW dot on the dial). */
    newStationIndices: Set<Int> = emptySet()
) {
    val animationsOn = rememberAnimationsEnabled()
    val scope = rememberCoroutineScope()
    val density = LocalDensity.current
    val close by rememberUpdatedState(onClose)
    val closingStarted by rememberUpdatedState(onClosing)

    // 0 = closed (artwork on the home cover, content faded down), 1 = open.
    val progress = remember { Animatable(if (animationsOn) 0f else 1f) }
    var slotBounds by remember { mutableStateOf<Rect?>(null) }
    var closing by remember { mutableStateOf(false) }

    LaunchedEffect(Unit) {
        if (!animationsOn) return@LaunchedEffect
        if (coverStartBounds != null) snapshotFlow { slotBounds }.first { it != null }
        progress.animateTo(1f, tween(OpenMs, easing = FastOutSlowInEasing))
    }

    val requestClose: () -> Unit = {
        if (!closing) {
            closing = true
            closingStarted()   // home starts fading in now (cross-fade, F7)
            if (!animationsOn) {
                close()
            } else {
                scope.launch {
                    progress.animateTo(0f, tween(CloseMs, easing = FastOutLinearInEasing))
                    close()
                }
            }
        }
    }
    var scenery by rememberSaveable { mutableStateOf(false) }
    BackHandler { if (scenery) scenery = false else requestClose() }
    LaunchedEffect(state.isError) { if (state.isError) scenery = false }

    // Leaving composition (closed, rotated, removed mid-drag) ends the dial's report: static must stop.
    val dialReport by rememberUpdatedState(onDialDragging)
    DisposableEffect(Unit) { onDispose { dialReport(null) } }

    // While the close animation runs, control input does nothing (taps, TalkBack actions, dial).
    val live: (() -> Unit) -> () -> Unit = { f -> { if (!closing) f() } }

    // One pulse and one glow for the whole screen, read in layer / draw lambdas (no recomposition).
    val dotPulse = rememberOnAirPulse(active = state.isOnAir, animationsOn = animationsOn)
    val dialGlow = rememberDialGlow(lit = state.isOnAir || state.isPaused, animationsOn = animationsOn)

    var dragMhz by remember { mutableStateOf<Float?>(null) }
    val dragReadout by remember { derivedStateOf { dragMhz?.let { stepReadout(it) } } }
    val p = { progress.value }
    val risePx = with(density) { ContentRise.toPx() }

    Box(Modifier.fillMaxSize()) {
        // Top scrim so the ON AIR row reads over the scene (same as home's top bar).
        Box(
            Modifier
                .fillMaxWidth()
                .height(TopScrimHeight)
                .graphicsLayer { alpha = p() }
                .background(Brush.verticalGradient(listOf(FadeColor.copy(alpha = TopScrimAlpha), FadeColor.copy(alpha = 0f))))
        )

        if (scenery) {
            SceneryPlayer(state, accent, { scenery = false }, live(onTogglePlayPause))
            return@Box
        }
        TopRow(
            onScenery = live {
                dragMhz = null
                onDialDragging(null)
                scenery = true
            },
            state = state,
            accent = accent,
            onClose = requestClose,
            onOpenSettings = live(onOpenSettings),
            controlsEnabled = !closing,
            dotAlpha = { dotPulse.value },
            modifier = Modifier
                .align(Alignment.TopStart)
                .fadeUp(p, 0f)
        )

        Column(
            Modifier
                .align(Alignment.BottomCenter)
                .fillMaxWidth()
                .statusBarsPadding()
                .padding(top = 56.dp)
                .verticalScroll(rememberScrollState())
                .drawWithCache {
                    val rampEnd = (SheetFadeRamp.toPx() / size.height).coerceIn(0f, 1f)
                    val brush = Brush.verticalGradient(
                        0f to FadeColor.copy(alpha = 0f),
                        rampEnd to FadeColor.copy(alpha = SheetFadeMid),
                        1f to FadeColor.copy(alpha = SheetFadeEnd)
                    )
                    onDrawBehind { drawRect(brush, alpha = progress.value) }
                }
                .navigationBarsPadding()
                .padding(start = Kf.Space.Margin, end = Kf.Space.Margin, top = SheetFadeTop, bottom = SheetBottomPadding)
        ) {
            // Frequency readout and "FM · CBNB"
            Row(
                Modifier
                    .fillMaxWidth()
                    .fadeUp(p, risePx),
                verticalAlignment = Alignment.Bottom
            ) {
                val plain = remember(accent) { Kf.Type.Display34.copy(color = accent, fontSize = 44.sp, lineHeight = 50.sp) }
                val glow = remember(accent, density) {
                    Kf.Type.Display34.copy(
                        fontSize = 44.sp, lineHeight = 50.sp, color = accent,
                        shadow = Shadow(accent.copy(alpha = 0.6f), Offset.Zero, with(density) { 18.dp.toPx() })
                    )
                }
                val readout = dragReadout ?: state.frequency.ifBlank { "—" }
                // The glow is a second copy of the readout whose layer alpha follows the dial glow,
                // so it can rise without a new text style per frame.
                Box(Modifier.alignByBaseline()) {
                    Text(
                        text = readout,
                        style = plain,
                        maxLines = 1,
                        modifier = Modifier.semantics {
                            val f = dragReadout ?: state.frequency
                            contentDescription = if (f.isBlank()) "No station" else "$f FM"
                        }
                    )
                    Text(
                        text = readout,
                        style = glow,
                        maxLines = 1,
                        modifier = Modifier
                            .graphicsLayer { alpha = dialGlow.value }
                            .clearAndSetSemantics {}
                    )
                }
                Spacer(Modifier.weight(1f))
                Text(
                    text = if (state.callSign.isBlank()) "FM" else "FM · ${state.callSign}",
                    style = TrackedCaption,
                    color = Kf.Ink64,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    textAlign = TextAlign.End,
                    modifier = Modifier
                        .alignByBaseline()
                        .padding(start = Kf.Space.x3)
                )
            }

            Spacer(Modifier.height(Kf.Space.x2))

            TunerDial(
                stations = dial,
                tunedIndex = tunedIndex,
                accent = accent,
                glow = { dialGlow.value },
                newStationIndices = newStationIndices,
                onDragFrequency = { f ->
                    dragMhz = f
                    if (!closing || f == null) onDialDragging(f)
                },
                onSettle = { i -> if (!closing) onRetune(i) },
                modifier = Modifier
                    .bleed(Kf.Space.Margin)
                    .fadeUp(p, risePx)
            )

            Spacer(Modifier.height(Kf.Space.x3))

            // Now playing: the artwork is not faded (it flies in); it draws above later rows.
            Row(
                Modifier
                    .fillMaxWidth()
                    .zIndex(1f),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Box(
                    Modifier
                        .size(ArtSize)
                        .onGloballyPositioned { slotBounds = it.boundsInRoot() }
                ) {
                    CoverArt(
                        imageUrl = state.artworkUrl,
                        modifier = Modifier
                            .fillMaxSize()
                            .graphicsLayer {
                                val t = progress.value
                                val slot = slotBounds
                                val start = coverStartBounds
                                if (slot != null && start != null && slot.width > 0f && slot.height > 0f) {
                                    transformOrigin = TransformOrigin(0f, 0f)
                                    val sx = lerp(start.width / slot.width, 1f, t)
                                    val sy = lerp(start.height / slot.height, 1f, t)
                                    scaleX = sx
                                    scaleY = sy
                                    translationX = lerp(start.left - slot.left, 0f, t)
                                    translationY = lerp(start.top - slot.top, 0f, t)
                                    // Visual corner goes 6 dp (cover) -> 12 dp; divide by the scale it is drawn at.
                                    shape = if (t >= 1f) ArtShape else RoundedCornerShape(
                                        lerp(CoverCorner.toPx(), ArtCorner.toPx(), t) / sx.coerceAtLeast(0.01f)
                                    )
                                } else {
                                    alpha = t
                                    shape = ArtShape
                                }
                                clip = true
                            }
                    )
                }
                Spacer(Modifier.width(Kf.Space.x4))
                Column(
                    Modifier
                        .weight(1f)
                        .fadeUp(p, risePx)
                        .semantics(mergeDescendants = true) {}
                ) {
                    Text(
                        text = state.displayLine.uppercase(),
                        style = TrackedCaption,
                        color = accent,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                    Spacer(Modifier.height(Kf.Space.x1))
                    Text(
                        text = state.title,
                        style = Kf.Type.Title21,
                        color = Kf.Ink100,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis
                    )
                    Spacer(Modifier.height(Kf.Space.x1))
                    Text(
                        text = state.subtitle,
                        style = Kf.Type.Body15,
                        color = Kf.Ink64,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }
            }

            Spacer(Modifier.height(Kf.Space.x4))

            ProgressBar(
                progress = state.progress,
                accent = accent,
                modifier = Modifier.fadeUp(p, risePx)
            )

            Spacer(Modifier.height(Kf.Space.x2))

            Row(
                Modifier
                    .fillMaxWidth()
                    .fadeUp(p, risePx)
            ) {
                Text(state.leftTime, style = Kf.Type.Caption12, color = Kf.Ink64, maxLines = 1)
                Spacer(Modifier.weight(1f))
                Text(
                    state.rightTime,
                    style = Kf.Type.Caption12,
                    color = Kf.Ink64,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    textAlign = TextAlign.End,
                    modifier = Modifier.padding(start = Kf.Space.x3)
                )
            }

            Spacer(Modifier.height(Kf.Space.x4))

            Controls(
                state = state,
                accent = accent,
                onSwitch = live(onSwitch),
                onTogglePlayPause = live(onTogglePlayPause),
                onSkip = live(onSkip),
                modifier = Modifier.fadeUp(p, risePx)
            )

            Spacer(Modifier.height(Kf.Space.x4))

            Row(
                Modifier
                    .fillMaxWidth()
                    .fadeUp(p, risePx),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                BottomTab(Icons.Outlined.Tv, "Episodes", live(onOpenEpisodes))
                BottomTab(Icons.AutoMirrored.Outlined.QueueMusic, "Playlist", live(onOpenPlaylists))
                BottomTab(Icons.Outlined.Timer, "Pacing", live(onOpenPacing))
                // Not red: signing off is not destructive (red is for ON AIR and destructive actions).
                BottomTab(Icons.Outlined.PowerSettingsNew, "Sign off", live(onSignOff))
            }
        }
    }
}

/** Alpha and a small rise driven by the open progress, read in the layer (no recomposition). */
private fun Modifier.fadeUp(progress: () -> Float, risePx: Float): Modifier = graphicsLayer {
    val v = progress()
    alpha = v
    translationY = (1f - v) * risePx
}

/** Lets a child run edge to edge through its parent's side padding (the v2 dial has margin 0 -20px). */
private fun Modifier.bleed(each: Dp): Modifier = layout { measurable, constraints ->
    val extra = (each * 2).roundToPx()
    val width = if (constraints.hasBoundedWidth) constraints.maxWidth + extra else constraints.maxWidth
    val placeable = measurable.measure(constraints.copy(minWidth = width, maxWidth = width))
    layout(constraints.maxWidth, placeable.height) { placeable.place(-extra / 2, 0) }
}

@Composable
private fun TopRow(
    state: PlayerUiState,
    accent: Color,
    onClose: () -> Unit,
    onOpenSettings: () -> Unit,
    onScenery: () -> Unit,
    controlsEnabled: Boolean,
    dotAlpha: () -> Float,
    modifier: Modifier = Modifier
) {
    val label = when {
        state.isError -> "STAND BY"
        state.isPaused -> "PAUSED"
        state.isOnAir -> "ON AIR"
        else -> "STAND BY"
    }
    Row(
        modifier
            .fillMaxWidth()
            .statusBarsPadding()
            .padding(top = Kf.Space.x2, start = Kf.Space.x2, end = Kf.Space.x2)
            .heightIn(min = Kf.Space.Tap),
        verticalAlignment = Alignment.CenterVertically
    ) {
        // 48 dp button with its 24 dp icon's left edge at the 20 dp margin.
        IconButton(onClick = onClose, modifier = Modifier.size(Kf.Space.Tap)) {
            Icon(Icons.Rounded.KeyboardArrowDown, contentDescription = "Close player", tint = Kf.Ink100)
        }
        Spacer(Modifier.width(Kf.Space.x1))
        Row(
            Modifier.semantics(mergeDescendants = true) {},
            verticalAlignment = Alignment.CenterVertically
        ) {
            Box(
                Modifier
                    .size(DotSize)
                    .graphicsLayer { alpha = dotAlpha() }
                    .background(if (state.isOnAir) Kf.OnAirRed else Kf.Ink40, CircleShape)
            )
            Spacer(Modifier.width(Kf.Space.x2))
            Text(label, style = TrackedCaption, color = Kf.Ink100, maxLines = 1)
        }
        Spacer(Modifier.weight(1f))
        if (!state.isError) IconButton(onClick = onScenery, modifier = Modifier.size(Kf.Space.Tap)) {
            Icon(Icons.Rounded.Fullscreen, "Show full scene", tint = Kf.Ink100)
        }
        if (state.isOnAir || state.isPaused) SleepControl(accent, controlsEnabled)
        IconButton(onClick = onOpenSettings, modifier = Modifier.size(Kf.Space.Tap)) {
            Icon(Icons.Rounded.Settings, contentDescription = "Settings", tint = Kf.Ink100)
        }
    }
}

@Composable
private fun ProgressBar(progress: Float, accent: Color, modifier: Modifier = Modifier) {
    val value = progress.coerceIn(0f, 1f)
    Canvas(
        modifier
            .fillMaxWidth()
            .height(BarHeight)
            .semantics { progressBarRangeInfo = ProgressBarRangeInfo(value, 0f..1f) }
    ) {
        // The illuminated segments measure actual programme progress, including partial steps.
        val pitch = size.width / 48f
        val width = pitch * .72f
        repeat(48) { n ->
            val at = Offset(n * pitch, 0f)
            drawRect(BarTrack, at, Size(width, size.height))
            val fraction = (48 * value - n).coerceIn(0f, 1f)
            if (fraction > 0f) drawRect(accent, at, Size(width * fraction, size.height))
        }
    }
}

/**
 * The three controls, each in a fixed slot: switch at the start, play/pause centred on the screen,
 * Skip at the end. Side buttons never grow into the centre button's space.
 */
@Composable
private fun Controls(
    state: PlayerUiState,
    accent: Color,
    onSwitch: () -> Unit,
    onTogglePlayPause: () -> Unit,
    onSkip: () -> Unit,
    modifier: Modifier = Modifier
) {
    BoxWithConstraints(
        modifier
            .fillMaxWidth()
            .heightIn(min = PlaySize)
    ) {
        // Both side slots are fixed and equal, so neither edge moves when the label changes.
        val slot = sideSlotWidth(maxWidth.value).coerceAtLeast(Kf.Space.Tap.value).dp
        SideButton(
            label = state.switchLabel,
            icon = Icons.Rounded.SwapHoriz,
            // Talk/music switching only means something on air or paused (not tuning, standby, error)
            enabled = state.isOnAir || state.isPaused,
            slot = slot,
            onClick = onSwitch,
            modifier = Modifier.align(Alignment.CenterStart)
        )

        val press = remember { MutableInteractionSource() }
        val showPause = state.isOnAir && !state.isPaused
        val description = when {
            state.isError -> "Retry"
            showPause -> "Pause"
            else -> "Play"
        }
        Box(
            Modifier
                .align(Alignment.Center)
                .size(PlaySize)
                .pressFeedback(press)
                .border(1.dp, accent.copy(alpha = .75f), CircleShape)
                .padding(4.dp)
                .clip(CircleShape)
                .background(Brush.verticalGradient(listOf(androidx.compose.ui.graphics.lerp(accent, Color.White, .27f), accent)))
                .clickable(interactionSource = press, indication = LocalIndication.current,
                    role = Role.Button, onClick = onTogglePlayPause)
                .semantics { contentDescription = description },
            contentAlignment = Alignment.Center
        ) {
            Icon(
                imageVector = if (showPause) Icons.Rounded.Pause else Icons.Rounded.PlayArrow,
                contentDescription = null,
                tint = PlayIconTint,
                modifier = Modifier.size(28.dp)
            )
        }

        SideButton(
            label = "Skip",
            icon = Icons.Rounded.SkipNext,
            enabled = state.skipEnabled,
            slot = slot,
            onClick = onSkip,
            modifier = Modifier.align(Alignment.CenterEnd)
        )
    }
}

@Composable
private fun SideButton(
    label: String,
    icon: ImageVector,
    enabled: Boolean,
    slot: Dp,
    onClick: () -> Unit,
    modifier: Modifier = Modifier
) {
    // Measured at the current font scale; the label stays 15 sp, the icon goes first when it is tight.
    val measurer = rememberTextMeasurer()
    val density = LocalDensity.current
    val labelDp = remember(label, density) {
        with(density) { measurer.measure(label, ButtonLabel, maxLines = 1).size.width.toDp().value }
    }
    val withIcon = showSideIcon(slot.value, labelDp)
    val press = remember { MutableInteractionSource() }
    OutlinedButton(
        interactionSource = press,
        onClick = onClick,
        enabled = enabled,
        shape = RoundedCornerShape(14.dp),
        border = BorderStroke(1.dp, if (enabled) SideBorder else SideBorderDisabled),
        contentPadding = PaddingValues(horizontal = SidePaddingDp.dp),
        colors = ButtonDefaults.outlinedButtonColors(
            containerColor = Color.White.copy(alpha = .065f),
            contentColor = Kf.Ink100,
            disabledContainerColor = Color.Transparent,
            disabledContentColor = Kf.Ink40
        ),
        modifier = modifier
            .width(slot)
            .pressFeedback(press)
            .heightIn(min = SideButtonHeight)
    ) {
        if (withIcon) {
            Icon(icon, contentDescription = null, modifier = Modifier.size(SideIconDp.dp))
            Spacer(Modifier.width(SideIconGapDp.dp))
        }
        Text(label, style = ButtonLabel, maxLines = 1, overflow = TextOverflow.Ellipsis, textAlign = TextAlign.Center)
    }
}

@Composable
private fun androidx.compose.foundation.layout.RowScope.BottomTab(icon: ImageVector, label: String, onClick: () -> Unit) {
    Column(
        Modifier.weight(1f).heightIn(min = 52.dp).clip(RoundedCornerShape(12.dp))
            .clickable(role = Role.Button, onClick = onClick).padding(vertical = 6.dp),
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        Icon(icon, null, tint = Kf.Ink100, modifier = Modifier.size(22.dp))
        Spacer(Modifier.height(4.dp))
        Text(label, style = Kf.Type.Caption12, color = Kf.Ink64, textAlign = TextAlign.Center)
    }
}

/** Leave the WebGL world visible. Both Back and the canvas return to the tuner. */
@Composable
private fun SceneryPlayer(state: PlayerUiState, accent: Color, exit: () -> Unit, toggle: () -> Unit) {
    Box(Modifier.fillMaxSize().clickable(
        interactionSource = remember { MutableInteractionSource() },
        indication = null, onClickLabel = "Show tuner", onClick = exit
    )) {
        IconButton(onClick = exit, modifier = Modifier.align(Alignment.TopEnd)
            .statusBarsPadding().padding(12.dp).size(48.dp).background(Color.Black.copy(alpha=.48f), CircleShape)) {
            Icon(Icons.Rounded.FullscreenExit, "Exit full scene", tint = Color.White)
        }
        Row(Modifier.align(Alignment.BottomCenter).fillMaxWidth()
            .background(Brush.verticalGradient(listOf(Color.Transparent, FadeColor.copy(alpha=.94f))))
            .navigationBarsPadding().padding(start=22.dp, end=18.dp, top=72.dp, bottom=28.dp),
            verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text(listOf(state.frequency.takeIf { it.isNotBlank() }?.let { "$it FM" }, state.callSign,
                    if (state.isPaused) "PAUSED" else state.displayLine.uppercase())
                    .filterNotNull().filter { it.isNotBlank() }.joinToString("  ·  "),
                    style=Kf.Type.Caption12, color=accent, maxLines=1, overflow=TextOverflow.Ellipsis)
                Spacer(Modifier.height(5.dp))
                Text(state.title, style=Kf.Type.Title21, color=Kf.Ink100, maxLines=2, overflow=TextOverflow.Ellipsis)
            }
            Spacer(Modifier.width(14.dp))
            val playing = state.isOnAir && !state.isPaused
            IconButton(onClick=toggle, modifier=Modifier.size(52.dp).background(accent, CircleShape)) {
                Icon(if (playing) Icons.Rounded.Pause else Icons.Rounded.PlayArrow,
                    if (playing) "Pause" else "Play", tint=PlayIconTint)
            }
        }
    }
}

@Composable
private fun Modifier.pressFeedback(source: MutableInteractionSource): Modifier {
    if (!rememberAnimationsEnabled()) return this
    val pressed by source.collectIsPressedAsState()
    val scale = animateFloatAsState(
        targetValue = if (pressed) .97f else 1f,
        animationSpec = tween(if (pressed) 65 else 150, easing = FastOutSlowInEasing),
        label = "Transport press"
    )
    return graphicsLayer { scaleX = scale.value; scaleY = scale.value }
}
