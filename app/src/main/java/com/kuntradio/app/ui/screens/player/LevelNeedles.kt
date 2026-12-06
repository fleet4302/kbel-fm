package com.kuntradio.app.ui.screens.player

import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.runtime.State
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.unit.dp
import com.kuntradio.app.ui.screens.home.rememberAnimationsEnabled
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.sin

private val GaugeWidth = 26.dp
private val GaugeHeight = 16.dp
private val GaugeGap = 6.dp
private val GaugeStroke = 1.5.dp
private val NeedleLength = 13.dp
private val GaugeColor = Color.White.copy(alpha = 0.5f)

/** Needle angles in degrees from upright (negative = left). */
private const val RestAngle = -50f
private const val StillAngleA = 24f      // v2's drawn pose, used when animations are off
private const val StillAngleB = -10f
private const val SwayPeriodMs = 2400

/** Total size of the pair. */
val LevelNeedlesWidth = GaugeWidth * 2 + GaugeGap

/**
 * Two small decorative VU needles (the app cannot read Spotify's audio). They sway gently while
 * [active] (on air and playing), rest at zero otherwise, and hold a still pose when system
 * animations are off. Hidden from TalkBack. One infinite transition, only while swaying.
 */
@Composable
fun LevelNeedles(active: Boolean, accent: Color, modifier: Modifier = Modifier) {
    val animationsOn = rememberAnimationsEnabled()
    val phase: State<Float>? = if (active && animationsOn) {
        rememberInfiniteTransition(label = "needles").animateFloat(
            initialValue = 0f,
            targetValue = 1f,
            animationSpec = infiniteRepeatable(tween(SwayPeriodMs, easing = LinearEasing)),
            label = "needle_phase"
        )
    } else null
    val density = LocalDensity.current
    val stroke = remember(density) { with(density) { Stroke(width = GaugeStroke.toPx()) } }

    Canvas(
        modifier
            .size(LevelNeedlesWidth, GaugeHeight)
            .clearAndSetSemantics {}
    ) {
        val t = phase?.value
        val angleA: Float
        val angleB: Float
        when {
            t != null -> {
                val w = (2.0 * PI * t).toFloat()
                angleA = 8f + 26f * sin(w) + 9f * sin(3f * w + 0.7f)
                angleB = -2f + 24f * sin(w + 2.1f) + 10f * sin(2f * w + 0.3f)
            }
            active -> { angleA = StillAngleA; angleB = StillAngleB }
            else -> { angleA = RestAngle; angleB = RestAngle }
        }
        drawGauge(0f, angleA, accent, stroke)
        drawGauge((GaugeWidth + GaugeGap).toPx(), angleB, accent, stroke)
    }
}

private fun DrawScope.drawGauge(left: Float, angleDeg: Float, accent: Color, stroke: Stroke) {
    val w = GaugeWidth.toPx()
    val h = size.height
    val sw = stroke.width
    // Rounded top of the gauge face (v2: 26x16 box with a 14 px top radius, no bottom edge).
    drawArc(
        color = GaugeColor,
        startAngle = 180f,
        sweepAngle = 180f,
        useCenter = false,
        topLeft = Offset(left + sw / 2f, sw / 2f),
        size = Size(w - sw, (h - sw / 2f) * 2f),
        style = stroke
    )
    val cx = left + w / 2f
    val len = NeedleLength.toPx()
    val rad = Math.toRadians(angleDeg.toDouble())
    drawLine(
        color = accent,
        start = Offset(cx, h),
        end = Offset(cx + len * sin(rad).toFloat(), h - len * cos(rad).toFloat()),
        strokeWidth = sw,
        cap = StrokeCap.Round
    )
}
