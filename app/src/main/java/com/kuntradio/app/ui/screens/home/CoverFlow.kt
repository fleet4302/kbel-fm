package com.kuntradio.app.ui.screens.home

import android.provider.Settings
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animate
import androidx.compose.animation.core.calculateTargetValue
import androidx.compose.animation.core.spring
import androidx.compose.animation.rememberSplineBasedDecay
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.gestures.Orientation
import androidx.compose.foundation.gestures.draggable
import androidx.compose.foundation.gestures.rememberDraggableState
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.wrapContentHeight
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.foundation.Canvas
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.BlendMode
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.CompositingStrategy
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.layout.boundsInRoot
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.zIndex
import coil.compose.AsyncImage
import coil.request.ImageRequest
import com.kuntradio.app.ui.design.Kf
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import kotlin.math.abs
import kotlin.math.roundToInt
import kotlin.math.sign

/** [isNew]: the show has an unheard new episode (a "NEW" badge on the cover). */
data class CoverItem(val id: String, val imageUrl: String?, val title: String, val isNew: Boolean = false)

/** Where a cover sits for a given distance from the centre (in covers). */
data class CoverPose(
    val translationX: Float,
    val rotationY: Float,
    val scale: Float,
    val alpha: Float,
    val zIndex: Float
)

/** The centre cover's width as a fraction of the screen width. */
const val CentreCoverWidthFraction = 0.58f

/** Gap between a cover and its reflection. */
val ReflectionGap: Dp = 4.dp

/** Neighbours turn 58 degrees to face the centre. */
private const val SideTilt = 58f

/** Horizontal offset (in centre-cover widths) and scale at 0, 1, 2 and 3 covers from the centre. */
private val PoseX = floatArrayOf(0f, 0.50f, 0.68f, 0.84f)
private val PoseScale = floatArrayOf(1f, 0.81f, 0.74f, 0.68f)

/** Visible reflection: the bottom 38% of the cover, flipped, from 22% alpha down to nothing. */
private const val ReflectionFraction = 0.38f
private const val ReflectionAlpha = 0.22f

private val CoverShape = RoundedCornerShape(9.dp)
private val Sleeve = RoundedCornerShape(13.dp)
private val CoverPlaceholder = Color(0xFF15171C)

/** Settle spring: no bounce, about 300 ms from a standstill. */
private val SnapSpec = spring<Float>(dampingRatio = Spring.DampingRatioNoBouncy, stiffness = 500f)

private fun keyframe(table: FloatArray, d: Float): Float {
    if (d >= 3f) return table[3] + (table[3] - table[2]) * (d - 3f)
    val i = d.toInt()
    return table[i] + (table[i + 1] - table[i]) * (d - i)
}

/* Scalar parts of [coverPose], used directly in the drag path so no pose object is allocated per frame. */
internal fun coverTranslationX(offset: Float, coverPx: Float): Float =
    sign(offset) * keyframe(PoseX, abs(offset)) * coverPx

internal fun coverRotationY(offset: Float): Float = -SideTilt * offset.coerceIn(-1f, 1f)

internal fun coverScale(offset: Float): Float = keyframe(PoseScale, abs(offset).coerceAtMost(3f))

internal fun coverAlpha(offset: Float): Float = (3f - abs(offset)).coerceIn(0f, 1f)

/** Side covers darken a little with distance (0 at the centre, 0.3 from two away). */
internal fun coverDim(offset: Float): Float = (abs(offset) * 0.15f).coerceAtMost(0.3f)

/**
 * Pure Cover Flow pose. 0 -> flat, full size; +-1 -> turned -+58 degrees and pushed back;
 * fades out between 2 and 3; beyond +-3 invisible. Continuous in [offsetFromCentre].
 */
fun coverPose(offsetFromCentre: Float, coverPx: Float): CoverPose = CoverPose(
    translationX = coverTranslationX(offsetFromCentre, coverPx),
    rotationY = coverRotationY(offsetFromCentre),
    scale = coverScale(offsetFromCentre),
    alpha = coverAlpha(offsetFromCentre),
    zIndex = -abs(offsetFromCentre)
)

/** False when the system "remove animations" setting (animator duration scale 0) is on. */
@Composable
internal fun rememberAnimationsEnabled(): Boolean {
    val context = LocalContext.current
    return remember(context) {
        Settings.Global.getFloat(context.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f) != 0f
    }
}

/** Show artwork via Coil, with a dark placeholder and podcast glyph when there is none. */
@Composable
internal fun CoverArt(imageUrl: String?, modifier: Modifier = Modifier, sleeve: String = "KBEL FM") {
    val context = LocalContext.current
    Box(modifier.background(CoverPlaceholder), contentAlignment = Alignment.Center) {
        if (imageUrl.isNullOrBlank()) {
            val dye = remember(sleeve) {
                val inks = listOf(Color(0xFFD46B4E), Color(0xFF69B6B2), Color(0xFFF6BD62),
                    Color(0xFFAD96E5), Color(0xFF85B2D8))
                inks[Math.floorMod(sleeve.hashCode(), inks.size)]
            }
            Canvas(Modifier.fillMaxSize()) {
                val d = size.minDimension
                val ink = Color(0xFF10131A)
                drawRect(Brush.linearGradient(listOf(dye, androidx.compose.ui.graphics.lerp(dye, ink, .65f))))
                for (i in 0..15) {
                    val x = d * (.06f + i * .021f)
                    drawLine(ink.copy(alpha=.55f), Offset(x,0f), Offset(x,d), d*.007f)
                }
                drawCircle(Brush.sweepGradient(listOf(ink, Color(0xFF41434A), ink, ink,
                    Color(0xFF383B42), ink)), d * .429f)
                repeat(12) { i ->
                    drawCircle(Color.White.copy(alpha=.09f),d*(.2f + i*.018f), style=Stroke(d*.002f))
                }
                drawCircle(dye, d*.162f)
                drawCircle(ink,d*.135f,style=Stroke(d*.005f))
                drawCircle(ink,d*.028f)
                drawCircle(Color.White.copy(alpha=.8f),d*.012f)
            }
        } else {
            val request = remember(imageUrl) { ImageRequest.Builder(context).data(imageUrl).crossfade(true).build() }
            AsyncImage(
                model = request,
                contentDescription = null,
                contentScale = ContentScale.Crop,
                modifier = Modifier.fillMaxSize()
            )
        }
    }
}

/**
 * Whether the centred cover must be reported to the caller: only after the user's own motion,
 * and whenever it differs from the index the caller last held (which a programmatic move such as
 * a retune may already have changed, even if the cover under the finger never changed).
 */
internal fun shouldReportCentre(centre: Int, reported: Int, userMotion: Boolean): Boolean =
    userMotion && centre != reported

/** Mutable bookkeeping for the current motion; not state, so changes never recompose. */
private class Motion {
    var user = false
    var generation = 0
    var job: Job? = null
    var reported = -1
}

/**
 * Classic Cover Flow. Drag sideways to flick; covers snap to the nearest; a light haptic on each
 * new centred cover while the user moves it. Tapping the centre calls [onTapCentre]; tapping a
 * side cover brings it to the centre. Only covers within +-3 of the centre are composed.
 * The flow's height is one centre cover; reflections draw below it, outside its bounds.
 * [centreCoverBounds] reports the centre cover's resting bounds in root coordinates.
 */
@OptIn(ExperimentalFoundationApi::class)   // combinedClickable (long-press for station options)
@Composable
fun CoverFlow(
    items: List<CoverItem>,
    centredIndex: Int,
    onCentredIndexChange: (Int) -> Unit,
    onTapCentre: (Int) -> Unit,
    modifier: Modifier = Modifier,
    centreCoverBounds: (Rect) -> Unit = {},
    onLongPressCentre: (Int) -> Unit = {},
    accent: Color = Kf.Ink100
) {
    if (items.isEmpty()) return
    val lastIndex = items.lastIndex
    val density = LocalDensity.current
    val haptics = LocalHapticFeedback.current
    val animationsOn = rememberAnimationsEnabled()
    val scope = rememberCoroutineScope()
    val decay = rememberSplineBasedDecay<Float>()
    val indexChange by rememberUpdatedState(onCentredIndexChange)
    val longPress by rememberUpdatedState(onLongPressCentre)
    val reflectionMask = remember {
        Brush.verticalGradient(
            1f - ReflectionFraction to Color.Transparent,
            1f to Color.White.copy(alpha = ReflectionAlpha)
        )
    }

    val pos = remember { mutableFloatStateOf(centredIndex.coerceIn(0, lastIndex).toFloat()) }
    val motion = remember { Motion().apply { reported = centredIndex } }
    val centre by remember(lastIndex) {
        derivedStateOf { pos.floatValue.roundToInt().coerceIn(0, lastIndex) }
    }

    fun settleTo(target: Int, velocity: Float, user: Boolean) {
        motion.job?.cancel()
        val generation = ++motion.generation
        motion.user = user
        motion.job = scope.launch {
            try {
                if (animationsOn) {
                    animate(pos.floatValue, target.toFloat(), velocity, SnapSpec) { v, _ -> pos.floatValue = v }
                } else {
                    pos.floatValue = target.toFloat()
                }
            } finally {
                if (motion.generation == generation) {
                    // The user's motion ended on a cover the caller may not hold (no detent was
                    // crossed): report it so caption and tune-in name the centred cover.
                    if (shouldReportCentre(centre, motion.reported, motion.user)) {
                        motion.reported = centre
                        indexChange(centre)
                    }
                    motion.user = false
                }
            }
        }
    }

    // The list shrank (refresh): keep the position on a real cover.
    LaunchedEffect(lastIndex) {
        if (pos.floatValue > lastIndex) pos.floatValue = lastIndex.toFloat()
    }
    // Detents from the user's own motion: haptic + report. Programmatic moves (retune, restore) are not
    // reported back; the caller already owns that index.
    LaunchedEffect(lastIndex) {
        snapshotFlow { centre }.collect { index ->
            if (shouldReportCentre(index, motion.reported, motion.user)) {
                motion.reported = index
                haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                indexChange(index)
            }
        }
    }
    // The caller moved the centre (retune, restore): follow it unless the user is moving.
    LaunchedEffect(centredIndex, lastIndex) {
        motion.reported = centredIndex
        val target = centredIndex.coerceIn(0, lastIndex)
        if (!motion.user && target != centre) settleTo(target, 0f, user = false)
    }

    BoxWithConstraints(modifier.fillMaxWidth()) {
        val coverDp = minOf(maxWidth * CentreCoverWidthFraction, maxHeight, 360.dp)
        val coverPx = with(density) { coverDp.toPx() }
        val stepPx = coverPx * PoseX[1]
        val cameraPx = 12f * density.density

        val dragState = rememberDraggableState { delta ->
            pos.floatValue = (pos.floatValue - delta / stepPx).coerceIn(0f, lastIndex.toFloat())
        }
        val c = centre
        val centreTitle = items[c].title
        val count = items.size

        Box(
            Modifier
                .fillMaxWidth()
                .height(coverDp)
                .draggable(
                    state = dragState,
                    orientation = Orientation.Horizontal,
                    onDragStarted = {
                        motion.job?.cancel()
                        motion.generation++
                        motion.user = true
                    },
                    onDragStopped = { velocity ->
                        val travelPx = decay.calculateTargetValue(0f, -velocity)
                        val target = (pos.floatValue + travelPx / stepPx).roundToInt().coerceIn(0, lastIndex)
                        settleTo(target, -velocity / stepPx, user = true)
                    }
                )
                .semantics {
                    contentDescription = "Stations"
                    stateDescription = "$centreTitle, ${c + 1} of $count"
                    customActions = listOf(
                        CustomAccessibilityAction("Station options") { longPress(c); true },
                        CustomAccessibilityAction("Next station") {
                            if (c < lastIndex) settleTo(c + 1, 0f, user = true); c < lastIndex
                        },
                        CustomAccessibilityAction("Previous station") {
                            if (c > 0) settleTo(c - 1, 0f, user = true); c > 0
                        }
                    )
                }
        ) {
            Spacer(
                Modifier
                    .align(Alignment.TopCenter)
                    .size(coverDp)
                    .onGloballyPositioned { centreCoverBounds(it.boundsInRoot()) }
            )
            for (i in (c - 3).coerceAtLeast(0)..(c + 3).coerceAtMost(lastIndex)) {
                val item = items[i]
                key(item.id) {
                    Box(
                        Modifier
                            .align(Alignment.TopCenter)
                            .zIndex(-abs(i - c).toFloat())
                            .size(coverDp)
                            .graphicsLayer {
                                val o = i - pos.floatValue
                                translationX = coverTranslationX(o, coverPx)
                                rotationY = coverRotationY(o)
                                val s = coverScale(o)
                                scaleX = s
                                scaleY = s
                                alpha = coverAlpha(o)
                                cameraDistance = cameraPx
                            }
                            .semantics {
                                contentDescription = if (item.isNew) "${item.title}, $NEW_COVER_DESCRIPTION" else item.title
                                selected = i == c
                            }
                            .combinedClickable(
                                onClickLabel = if (i == c) "Tune in" else "Bring to centre",
                                onLongClickLabel = if (i == c) "Station options" else null,
                                onLongClick = if (i == c) {
                                    {
                                        if (i == centre) {
                                            haptics.performHapticFeedback(HapticFeedbackType.LongPress)
                                            longPress(i)
                                        }
                                    }
                                } else null,
                                onClick = { if (i == centre) onTapCentre(i) else settleTo(i, 0f, user = true) }
                            )
                    ) {
                        CoverArt(
                            imageUrl = item.imageUrl,
                            sleeve = item.id,
                            modifier = Modifier
                                .fillMaxSize()
                                .shadow(18.dp, Sleeve)
                                .background(Color(0xFF121416), Sleeve)
                                .border(
                                    1.dp,
                                    Brush.linearGradient(
                                        listOf(
                                            Color.White.copy(alpha = .48f),
                                            Color.White.copy(alpha = .09f),
                                            if (i == c) accent.copy(alpha = .74f) else Kf.Ink40
                                        )
                                    ),
                                    Sleeve
                                )
                                .padding(4.dp)
                                .border(1.dp, Color.White.copy(alpha = .14f), CoverShape)
                                .clip(CoverShape)
                                .drawWithContent {
                                    drawContent()
                                    val d = coverDim(i - pos.floatValue)
                                    if (d > 0f) drawRect(Color.Black, alpha = d)
                                }
                        )
                        Reflection(item.imageUrl, coverDp, reflectionMask)
                        // Inside the posed Box: turns, scales and fades with its cover.
                        if (item.isNew) NewBadge(accent, { coverDim(i - pos.floatValue) }, Modifier.align(Alignment.TopEnd).padding(Kf.Space.x2))
                    }
                }
            }
        }
    }
}

internal const val NEW_COVER_DESCRIPTION = "New episode"

/** Dark ink on the (always light-ish) world accents. */
private val BadgeInk = Color(0xFF0D0F13)

/**
 * Small rounded accent pill reading "NEW" (decorative: the cover's description says it), dimmed
 * with its cover by [dim] (read while drawing).
 */
@Composable
private fun NewBadge(accent: Color, dim: () -> Float, modifier: Modifier = Modifier) {
    Text(
        text = "NEW",
        style = Kf.Type.Caption12,
        color = BadgeInk,
        modifier = modifier
            .clearAndSetSemantics {}
            .clip(RoundedCornerShape(50))
            .background(accent)
            .drawWithContent {
                drawContent()
                val d = dim()
                if (d > 0f) drawRect(Color.Black, alpha = d)
            }
            .padding(horizontal = Kf.Space.x2, vertical = 2.dp)
    )
}

/** A flipped, fading copy of the cover drawn just below it (outside the cover's bounds). */
@Composable
private fun Reflection(imageUrl: String?, coverDp: Dp, mask: Brush) {
    Box(
        Modifier
            .offset(y = coverDp + ReflectionGap)
            .width(coverDp)
            .height(coverDp * ReflectionFraction)
            .clip(CoverShape)
            .clearAndSetSemantics {}
    ) {
        CoverArt(
            imageUrl,
            Modifier
                .wrapContentHeight(Alignment.Top, unbounded = true)
                .size(coverDp)
                .graphicsLayer {
                    scaleY = -1f
                    compositingStrategy = CompositingStrategy.Offscreen
                }
                .drawWithContent {
                    drawContent()
                    drawRect(mask, blendMode = BlendMode.DstIn)
                }
        )
    }
}
