package com.kuntradio.app.ui.screens.player

import android.os.SystemClock
import android.graphics.Paint
import android.graphics.Typeface
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.animate
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.gestures.Orientation
import androidx.compose.foundation.gestures.draggable
import androidx.compose.foundation.gestures.rememberDraggableState
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.unit.dp
import com.kuntradio.app.ui.design.DialStation
import com.kuntradio.app.ui.design.nearestStation
import com.kuntradio.app.ui.design.stepReadout
import com.kuntradio.app.ui.screens.home.rememberAnimationsEnabled
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlin.math.ceil
import kotlin.math.floor
import kotlin.math.roundToInt

/* ---------- Pure dial maths (tested in TunerDialMathTest) ---------- */

/** Ticks per MHz: one every 0.2 MHz, a long one on each whole MHz. */
internal const val TicksPerMhz = 5

/** Scale of the dial: 50 dp per MHz, so 10 dp between 0.2 MHz ticks (v2: 41 ticks across the phone). */
internal val DialDpPerMhz = 50.dp

/** The frequencies the needle may rest over: first to last station. One station pins it; none gives null. */
internal fun dialRange(stations: List<DialStation>): ClosedFloatingPointRange<Float>? {
    if (stations.isEmpty()) return null
    var lo = stations[0].frequency
    var hi = lo
    for (s in stations) {
        if (s.frequency < lo) lo = s.frequency
        if (s.frequency > hi) hi = s.frequency
    }
    return lo..hi
}

/** Frequency under the needle after dragging the scale by [dragPx] (right is positive, so it lowers). */
internal fun frequencyAfterDrag(
    start: Float,
    dragPx: Float,
    pxPerMhz: Float,
    range: ClosedFloatingPointRange<Float>
): Float = (start - dragPx / pxPerMhz).coerceIn(range.start, range.endInclusive)

/** Horizontal offset of a tick from the needle, in px. */
internal fun tickOffsetPx(tickMhz: Float, centreMhz: Float, pxPerMhz: Float): Float =
    (tickMhz - centreMhz) * pxPerMhz

/** Frequencies (dial order) of the stations whose cover index is in [newIndices]: the NEW dots. */
internal fun newStationFrequencies(stations: List<DialStation>, newIndices: Set<Int>): FloatArray {
    if (newIndices.isEmpty()) return FloatArray(0)
    return stations.filter { it.index in newIndices }.map { it.frequency }.toFloatArray()
}

/** Frequency of tick number [k] (k counts 0.2 MHz steps from 0). */
internal fun tickFrequency(k: Int): Float = k.toFloat() / TicksPerMhz

internal fun isLongTick(k: Int): Boolean = Math.floorMod(k, TicksPerMhz) == 0

/** First / last tick index within [halfSpanMhz] of [centre]. Two ints, so the draw loop allocates nothing. */
internal fun firstTickIndex(centre: Float, halfSpanMhz: Float): Int =
    ceil((centre - halfSpanMhz) * TicksPerMhz - 1e-3f).toInt()

internal fun lastTickIndex(centre: Float, halfSpanMhz: Float): Int =
    floor((centre + halfSpanMhz) * TicksPerMhz + 1e-3f).toInt()

/** The readout step (in tenths, always an odd tenth) that [stepReadout] shows for [frequency]. */
internal fun dialStep(frequency: Float): Int {
    var tenths = (frequency.toDouble() * 10.0).roundToInt()
    if (tenths % 2 == 0) tenths += 1
    return tenths
}

/** True when moving from [previous] to [next] changes the readout by a 0.2 MHz step: one haptic tick. */
internal fun crossesStep(previous: Float, next: Float): Boolean = dialStep(previous) != dialStep(next)

/**
 * Station index the dial snaps to on release: the nearest station. Two saved stations can share a
 * frequency; then [currentIndex] (the station the dial stands for) wins a tie when the drag went
 * nowhere ([direction] 0), and a drag up (+1) / down (-1) that lands on the shared frequency steps to
 * the next tied station in that direction (from elsewhere: the first one met), so every tied station
 * is reachable. [stations] are in dial order.
 */
internal fun settleIndex(
    stations: List<DialStation>,
    frequency: Float,
    currentIndex: Int? = null,
    direction: Int = 0
): Int? {
    val nearest = nearestStation(stations, frequency, currentIndex) ?: return null
    if (direction == 0) return nearest.index
    val twins = stations.filter { it.frequency == nearest.frequency }
    if (twins.size < 2) return nearest.index
    val pos = twins.indexOfFirst { it.index == currentIndex }
    return when {
        pos >= 0 -> (twins.getOrNull(pos + direction.coerceIn(-1, 1)) ?: twins[pos]).index
        direction > 0 -> twins.first().index
        else -> twins.last().index
    }
}

/** Frequency of the tuned station; an index not on the dial falls back to the first station. */
internal fun tunedFrequency(stations: List<DialStation>, tunedIndex: Int): Float? =
    (stations.firstOrNull { it.index == tunedIndex } ?: stations.firstOrNull())?.frequency

/** Station index one step along the dial from [tunedIndex] ([delta] = +1 up, -1 down); null past either end. */
internal fun neighbourStationIndex(stations: List<DialStation>, tunedIndex: Int, delta: Int): Int? {
    val pos = stations.indexOfFirst { it.index == tunedIndex }
    if (pos < 0) return null
    return stations.getOrNull(pos + delta)?.index
}

/* ---------- Pending settle (the parent's tunedIndex lags a settle by up to a few hundred ms) ---------- */

/** A pending settle that does not arrive within this long is dropped and the dial returns to tunedIndex. */
internal const val PendingTimeoutMs = 4_000L

/** A station the dial has settled on and asked the parent to tune, not yet reflected in tunedIndex. */
internal data class DialPending(val index: Int, val sinceMs: Long, val mhz: Float? = null) {
    fun resolve(stations: List<DialStation>): DialPending? {
        if (mhz == null || stations.any { it.index == index && it.frequency == mhz }) return this
        val target = stations.firstOrNull { it.frequency == mhz } ?: return null
        return copy(index = target.index)
    }
}

/** What a release does: [settleTo] is passed to onSettle (null: no call); [pending] is the new pending settle. */
internal data class ReleaseOutcome(val settleTo: Int?, val pending: DialPending?)

/**
 * A release on [landed] is compared with the station the dial already stands for: the pending one if
 * any, else [tunedIndex]. Landing there changes nothing; landing elsewhere settles and becomes pending.
 */
internal fun releaseOutcome(landed: Int?, pending: DialPending?, tunedIndex: Int, nowMs: Long): ReleaseOutcome {
    val effective = pending?.index ?: tunedIndex
    if (landed == null || landed == effective) return ReleaseOutcome(null, pending)
    return ReleaseOutcome(landed, DialPending(landed, nowMs))
}

internal enum class ExternalTune { FOLLOW, CAUGHT_UP, IGNORE }

/**
 * A change of tunedIndex from outside: with nothing pending the dial follows it (cover tune-in, first show);
 * the pending station arriving means the parent caught up; any other value is stale and ignored.
 */
internal fun externalTune(newTunedIndex: Int, pending: DialPending?): ExternalTune = when {
    pending == null -> ExternalTune.FOLLOW
    newTunedIndex == pending.index -> ExternalTune.CAUGHT_UP
    else -> ExternalTune.IGNORE
}

internal fun pendingExpired(pending: DialPending?, nowMs: Long): Boolean =
    pending != null && nowMs - pending.sinceMs >= PendingTimeoutMs

/** What onDragFrequency reports after a release: the pending station's frequency, else null. */
internal fun reportAfterRelease(stations: List<DialStation>, pending: DialPending?): Float? =
    pending?.resolve(stations)?.let { p -> stations.firstOrNull { it.index == p.index }?.frequency }

/* ---------- Composable ---------- */

private val DialHeight = 62.dp          // touch height (>= 48 dp)
private val TickBaseInset = 9.dp
private val LongTick = 18.dp
private val ShortTick = 9.dp
private val TickWidth = 1.dp
private val NewDotRadius = 2.5.dp       // NEW-episode dot above a station's tick
private val NewDotGap = 4.dp
private val NeedleHeight = 48.dp
private val NeedleWidth = 3.dp
private val GlowWidth = 9.dp
private val ShortTickColor = Color.White.copy(alpha = 0.32f)
private val LongTickColor = Color.White.copy(alpha = 0.70f)
private const val RetuneMs = 240

/**
 * The sliding FM scale under a fixed accent needle.
 *
 * [stations] are in dial order ([com.kuntradio.app.ui.design.dialStations]); [tunedIndex] and the
 * index given to [onSettle] are station indices ([DialStation.index]), not dial positions.
 * [onDragFrequency] reports the frequency the dial shows ahead of [tunedIndex]: the frequency under
 * the needle on every drag move, then, after a release that settled on another station, that
 * station's frequency until [tunedIndex] catches up (or [PendingTimeoutMs] passes); then null.
 * On release the scale snaps to the nearest station and [onSettle] is called if that differs from the
 * station the dial already stands for (the pending one, else [tunedIndex]). So onSettle may name the
 * current [tunedIndex] when the user returns to it while another tune is in flight: honour it.
 * While a settle is pending, tunedIndex changes other than to the pending station are ignored.
 * A light haptic tick plays each time the readout crosses a 0.2 MHz step. The scale cannot be
 * dragged past the first or last station.
 */
@Composable
fun TunerDial(
    stations: List<DialStation>,
    tunedIndex: Int,
    accent: Color,
    onDragFrequency: (Float?) -> Unit,
    onSettle: (Int) -> Unit,
    modifier: Modifier = Modifier,
    /** The needle glow level 0..1, read while drawing (the player's sign-on glow). */
    glow: () -> Float = { 1f },
    /** Cover indices of stations with an unheard new episode: an accent dot above their tick. */
    newStationIndices: Set<Int> = emptySet()
) {
    val density = LocalDensity.current
    val pxPerMhz = with(density) { DialDpPerMhz.toPx() }
    val haptic = LocalHapticFeedback.current
    val animationsOn = rememberAnimationsEnabled()
    val scope = rememberCoroutineScope()
    val dragReport by rememberUpdatedState(onDragFrequency)
    val settleReport by rememberUpdatedState(onSettle)
    val currentStations by rememberUpdatedState(stations)
    val currentTuned by rememberUpdatedState(tunedIndex)

    val range = remember(stations) { dialRange(stations) }
    val newDots = remember(stations, newStationIndices) { newStationFrequencies(stations, newStationIndices) }
    val tunedMhz = tunedFrequency(stations, tunedIndex)
    val centre = remember { mutableFloatStateOf(tunedMhz ?: 88f) }
    val motion = remember { DialMotion() }

    fun glideTo(target: Float) {
        motion.job?.cancel()
        motion.target = target
        if (!animationsOn) {
            centre.floatValue = target
            return
        }
        motion.job = scope.launch {
            animate(centre.floatValue, target, animationSpec = tween(RetuneMs, easing = FastOutSlowInEasing)) { v, _ ->
                centre.floatValue = v
            }
        }
    }

    val pending = remember { mutableStateOf<DialPending?>(null) }

    fun settle(landed: Int?) {
        val list = currentStations
        val out = releaseOutcome(landed, pending.value?.resolve(list), currentTuned, SystemClock.uptimeMillis())
        pending.value = out.pending?.copy(mhz = reportAfterRelease(list, out.pending))
        list.firstOrNull { it.index == landed }?.frequency?.let { glideTo(it) }
        dragReport(reportAfterRelease(list, out.pending))
        out.settleTo?.let { settleReport(it) }
    }

    // tunedIndex changed from outside: follow (cover tune-in, first show), catch up, or ignore a stale value.
    LaunchedEffect(tunedIndex, tunedMhz, stations) {
        val prior = pending.value
        pending.value = prior?.resolve(stations)
        if (prior != null && pending.value == null && !motion.dragging) dragReport(null)
        when (externalTune(tunedIndex, pending.value)) {
            ExternalTune.FOLLOW ->
                if (tunedMhz != null && !motion.dragging && motion.target != tunedMhz) glideTo(tunedMhz)
            ExternalTune.CAUGHT_UP -> {
                pending.value = null
                if (!motion.dragging) dragReport(null)
            }
            ExternalTune.IGNORE -> Unit
        }
    }

    // A tune that never arrives (refused, failed) must not wedge the dial: drop it and go back.
    val pendingNow = pending.value
    LaunchedEffect(pendingNow) {
        if (pendingNow == null) return@LaunchedEffect
        delay((pendingNow.sinceMs + PendingTimeoutMs - SystemClock.uptimeMillis()).coerceAtLeast(0L))
        if (pending.value == pendingNow && pendingExpired(pendingNow, SystemClock.uptimeMillis())) {
            pending.value = null
            if (!motion.dragging) {
                dragReport(null)
                tunedFrequency(currentStations, currentTuned)?.let { glideTo(it) }
            }
        }
    }

    val dragState = rememberDraggableState { delta ->
        val r = range ?: return@rememberDraggableState
        val prev = centre.floatValue
        val next = frequencyAfterDrag(prev, delta, pxPerMhz, r)
        if (next != prev) {
            centre.floatValue = next
            if (crossesStep(prev, next)) haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
            dragReport(next)
        }
    }

    val a11yLabel = (reportAfterRelease(stations, pending.value) ?: tunedMhz)?.let { "${stepReadout(it)} FM" } ?: "No stations"
    val hasRange = range != null && range.start < range.endInclusive

    val labelPaint = remember(density) {
        Paint(Paint.ANTI_ALIAS_FLAG).apply {
            typeface = Typeface.create("monospace", Typeface.BOLD)
            textAlign = Paint.Align.CENTER
            textSize = with(density) { 11.dp.toPx() }
            color = 0xD9FFFFFF.toInt()
        }
    }
    val labels = remember { Array(121) { it.toString() } }
    val glass = remember(accent) {
        Brush.verticalGradient(
            0f to Color.Black.copy(alpha = .55f),
            .16f to Color.Black.copy(alpha = .22f),
            .88f to accent.copy(alpha = .07f),
            1f to Color.Black.copy(alpha = .42f)
        )
    }
    Canvas(
        modifier
            .fillMaxWidth()
            .height(DialHeight)
            .clipToBounds()
            .pointerInput(pxPerMhz) {
                detectTapGestures { tap ->
                    val frequency = centre.floatValue + (tap.x - size.width / 2f) / pxPerMhz
                    tapStation(currentStations, frequency, pxPerMhz, 20.dp.toPx())?.let { settle(it) }
                }
            }
            .draggable(
                state = dragState,
                orientation = Orientation.Horizontal,
                enabled = range != null,
                onDragStarted = {
                    motion.job?.cancel()
                    motion.dragging = true
                    motion.dragStart = centre.floatValue
                },
                onDragStopped = {
                    motion.dragging = false
                    val end = centre.floatValue
                    val direction = when {
                        end > motion.dragStart -> 1
                        end < motion.dragStart -> -1
                        else -> 0
                    }
                    settle(settleIndex(currentStations, end, pending.value?.resolve(currentStations)?.index ?: currentTuned, direction))
                }
            )
            .semantics {
                contentDescription = "Tuning dial"
                stateDescription = a11yLabel
                if (hasRange) {
                    customActions = listOf(
                        CustomAccessibilityAction("Next station") {
                            neighbourStationIndex(currentStations, pending.value?.resolve(currentStations)?.index ?: currentTuned, +1)?.let { settle(it); true } ?: false
                        },
                        CustomAccessibilityAction("Previous station") {
                            neighbourStationIndex(currentStations, pending.value?.resolve(currentStations)?.index ?: currentTuned, -1)?.let { settle(it); true } ?: false
                        }
                    )
                }
            }
    ) {
        // Reads the centre here only, so dragging redraws without recomposing. No allocation per frame.
        drawRect(glass)
        drawLine(Color.White.copy(alpha = .15f), Offset.Zero, Offset(size.width, 0f), 1.dp.toPx())
        val c = centre.floatValue
        val midX = size.width / 2f
        val base = size.height - TickBaseInset.toPx()
        val tickW = TickWidth.toPx()
        val longH = LongTick.toPx()
        val shortH = ShortTick.toPx()
        val halfSpan = midX / pxPerMhz + 0.2f
        val first = firstTickIndex(c, halfSpan)
        val last = lastTickIndex(c, halfSpan)
        for (k in first..last) {
            val x = midX + tickOffsetPx(tickFrequency(k), c, pxPerMhz)
            val long = isLongTick(k)
            if (long && k / TicksPerMhz in labels.indices && kotlin.math.abs(x - midX) > 12.dp.toPx()) {
                labelPaint.alpha = (217 * ((kotlin.math.abs(x - midX) / this.density - 12f) / 10f)
                    .coerceIn(0f, 1f)).roundToInt()
                drawContext.canvas.nativeCanvas.drawText(labels[k / TicksPerMhz], x, 18.dp.toPx(), labelPaint)
            }
            drawLine(
                color = if (long) LongTickColor else ShortTickColor,
                start = Offset(x, base),
                end = Offset(x, base - if (long) longH else shortH),
                strokeWidth = tickW
            )
        }
        drawLine(LongTickColor.copy(alpha = .22f), Offset(0f, base), Offset(size.width, base), tickW)
        for (i in stations.indices) {
            val x = midX + tickOffsetPx(stations[i].frequency, c, pxPerMhz)
            if (x !in 0f..size.width) continue
            drawLine(accent, Offset(x, base - 6.dp.toPx()), Offset(x, base + 4.dp.toPx()),
                2.dp.toPx(), StrokeCap.Round)
        }
        if (newDots.isNotEmpty()) {
            val r = NewDotRadius.toPx()
            val dotY = base - longH - NewDotGap.toPx() - r
            for (i in newDots.indices) {
                val dx = tickOffsetPx(newDots[i], c, pxPerMhz)
                if (dx < -midX - r || dx > midX + r) continue
                drawCircle(accent, radius = r, center = Offset(midX + dx, dotY))
            }
        }
        val top = base - NeedleHeight.toPx()
        val glowAlpha = 0.22f * glow().coerceIn(0f, 1f)
        if (glowAlpha > 0f) {
            drawLine(accent.copy(alpha = glowAlpha), Offset(midX, top), Offset(midX, base), GlowWidth.toPx(), StrokeCap.Round)
        }
        drawLine(accent, Offset(midX, top), Offset(midX, base), NeedleWidth.toPx(), StrokeCap.Round)
    }
}

/** Non-state bookkeeping for the dial's own motion. */
private class DialMotion {
    var job: Job? = null
    var dragging = false
    var target: Float? = null
    /** Needle frequency when the current drag began (its direction picks between tied stations). */
    var dragStart = 0f
}

internal fun tapStation(stations: List<DialStation>, frequency: Float, scale: Float, radius: Float): Int? =
    nearestStation(stations, frequency)?.takeIf {
        kotlin.math.abs(tickOffsetPx(it.frequency, frequency, scale)) <= radius
    }?.index
