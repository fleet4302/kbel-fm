package com.kuntradio.app.ui.components

import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.kuntradio.app.radio.RadioMode
import com.kuntradio.app.ui.theme.RadioTokens
import kotlin.math.PI
import kotlin.math.sin

@Composable
fun OnAirTallyLamp(
    mode: RadioMode,
    modifier: Modifier = Modifier
) {
    val isLive = mode == RadioMode.PODCAST || mode == RadioMode.MUSIC
    val isTuning = mode == RadioMode.LOADING
    val infinite = rememberInfiniteTransition(label = "tally")
    val pulse by infinite.animateFloat(
        initialValue = 0.55f,
        targetValue = 1f,
        animationSpec = infiniteRepeatable(
            animation = tween(900, easing = FastOutSlowInEasing),
            repeatMode = RepeatMode.Reverse
        ),
        label = "pulse"
    )

    val (dotColor, borderColor, bgColor, label) = when {
        isLive -> Quad(
            RadioTokens.OnAirCrimson.copy(alpha = pulse),
            RadioTokens.OnAirCrimson.copy(alpha = 0.65f),
            RadioTokens.OnAirCrimsonDim,
            "ON AIR"
        )
        isTuning -> Quad(
            RadioTokens.NixieAmber.copy(alpha = pulse),
            RadioTokens.NixieAmber.copy(alpha = 0.55f),
            RadioTokens.AmberDim,
            "TUNING"
        )
        mode == RadioMode.PAUSED -> Quad(
            RadioTokens.NixieAmber,
            RadioTokens.HairlineBrass,
            RadioTokens.PanelWalnut,
            "PAUSED"
        )
        mode == RadioMode.ERROR -> Quad(
            RadioTokens.OnAirCrimson,
            RadioTokens.OnAirCrimson.copy(alpha = 0.45f),
            RadioTokens.PanelWalnut,
            "NO SIGNAL"
        )
        else -> Quad(
            RadioTokens.DimSteel,
            RadioTokens.HairlineBrass,
            RadioTokens.PanelWalnut,
            "STANDBY"
        )
    }

    Row(
        modifier = modifier
            .clip(CircleShape)
            .background(bgColor)
            .border(1.dp, borderColor, CircleShape)
            .padding(horizontal = 10.dp, vertical = 5.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Box(
            modifier = Modifier
                .size(8.dp)
                .clip(CircleShape)
                .background(dotColor)
        )
        Spacer(Modifier.width(7.dp))
        Text(
            text = label,
            style = MaterialTheme.typography.labelMedium,
            color = if (isLive) RadioTokens.CreamInk else RadioTokens.ParchmentMuted
        )
    }
}

private data class Quad<A, B, C, D>(val a: A, val b: B, val c: C, val d: D)

@Composable
fun AnalogTunerDial(
    frequencyLabel: String,
    mode: RadioMode,
    segmentProgress: Float,
    modifier: Modifier = Modifier
) {
    val freqValue = frequencyLabel.replace("FM", "", ignoreCase = true)
        .trim()
        .toFloatOrNull()
        ?.coerceIn(88.0f, 108.0f) ?: 98.7f

    val targetNormalized = ((freqValue - 88.0f) / 20.0f).coerceIn(0.05f, 0.95f)
    val animatedNeedle by animateFloatAsState(
        targetValue = targetNormalized,
        animationSpec = tween(durationMillis = 600, easing = FastOutSlowInEasing),
        label = "needle"
    )

    val accentColor = when (mode) {
        RadioMode.MUSIC -> RadioTokens.PhosphorMint
        RadioMode.PODCAST -> RadioTokens.TubeAmberBright
        else -> RadioTokens.NixieAmber
    }

    Column(
        modifier = modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(14.dp))
            .background(RadioTokens.DeckCharcoal)
            .border(1.dp, RadioTokens.HairlineBrass, RoundedCornerShape(14.dp))
            .padding(horizontal = 16.dp, vertical = 14.dp)
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.Bottom
        ) {
            Row(verticalAlignment = Alignment.Bottom) {
                Text(
                    text = String.format("%.1f", freqValue),
                    style = MaterialTheme.typography.displaySmall,
                    color = accentColor
                )
                Spacer(Modifier.width(6.dp))
                Text(
                    text = "MHz FM",
                    style = MaterialTheme.typography.labelMedium,
                    color = RadioTokens.ParchmentMuted,
                    modifier = Modifier.padding(bottom = 5.dp)
                )
            }

            val modeBadgeText = when (mode) {
                RadioMode.PODCAST -> "TALK BLOCK"
                RadioMode.MUSIC -> "MUSIC BREAK"
                RadioMode.PAUSED -> "HOLD"
                RadioMode.LOADING -> "LOCKING…"
                RadioMode.ERROR -> "FAULT"
                RadioMode.IDLE -> "IDLE"
            }

            Text(
                text = modeBadgeText,
                style = MaterialTheme.typography.labelMedium,
                color = accentColor,
                modifier = Modifier
                    .clip(RoundedCornerShape(4.dp))
                    .background(accentColor.copy(alpha = 0.14f))
                    .padding(horizontal = 8.dp, vertical = 4.dp)
            )
        }

        Spacer(Modifier.height(12.dp))

        // Analog Frequency Scale Canvas
        Canvas(
            modifier = Modifier
                .fillMaxWidth()
                .height(44.dp)
                .clip(RoundedCornerShape(8.dp))
                .background(RadioTokens.ChassisObsidian)
                .border(1.dp, RadioTokens.HairlineBrass.copy(alpha = 0.7f), RoundedCornerShape(8.dp))
        ) {
            val w = size.width
            val h = size.height
            val padX = 18f
            val usableW = w - padX * 2f

            // Subtle warm dial backlight gradient
            drawRect(
                brush = Brush.verticalGradient(
                    colors = listOf(
                        accentColor.copy(alpha = 0.08f),
                        Color.Transparent,
                        accentColor.copy(alpha = 0.05f)
                    )
                ),
                size = size
            )

            // Draw 41 precision FM ticks (88 to 108 in 0.5 MHz steps)
            val totalTicks = 40
            for (i in 0..totalTicks) {
                val frac = i.toFloat() / totalTicks.toFloat()
                val x = padX + frac * usableW
                val isMajor = i % 4 == 0
                val tickH = if (isMajor) h * 0.42f else h * 0.22f
                val tickColor = if (isMajor) RadioTokens.ParchmentMuted else RadioTokens.DimSteel.copy(alpha = 0.6f)
                drawLine(
                    color = tickColor,
                    start = Offset(x, h - 6f),
                    end = Offset(x, h - 6f - tickH),
                    strokeWidth = if (isMajor) 2.2f else 1.2f,
                    cap = StrokeCap.Round
                )
            }

            // Progress band along top of dial glass
            if (segmentProgress > 0f) {
                drawRect(
                    color = accentColor.copy(alpha = 0.45f),
                    topLeft = Offset(0f, 0f),
                    size = Size(w * segmentProgress.coerceIn(0f, 1f), 4f)
                )
            }

            // Glowing tuner needle
            val needleX = padX + animatedNeedle * usableW
            drawLine(
                color = accentColor.copy(alpha = 0.28f),
                start = Offset(needleX, 4f),
                end = Offset(needleX, h - 4f),
                strokeWidth = 10f,
                cap = StrokeCap.Round
            )
            drawLine(
                color = accentColor,
                start = Offset(needleX, 3f),
                end = Offset(needleX, h - 3f),
                strokeWidth = 3f,
                cap = StrokeCap.Round
            )
        }

        Spacer(Modifier.height(6.dp))

        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween
        ) {
            listOf("88", "92", "96", "100", "104", "108").forEach { mark ->
                Text(
                    text = mark,
                    fontFamily = FontFamily.Monospace,
                    fontSize = 10.sp,
                    fontWeight = FontWeight.Medium,
                    color = RadioTokens.DimSteel
                )
            }
        }
    }
}

@Composable
fun LiveSignalMeter(
    isActive: Boolean,
    isMusic: Boolean,
    modifier: Modifier = Modifier
) {
    val infinite = rememberInfiniteTransition(label = "vu")
    val phase by infinite.animateFloat(
        initialValue = 0f,
        targetValue = (2.0 * PI).toFloat(),
        animationSpec = infiniteRepeatable(
            animation = tween(1600, easing = LinearEasing),
            repeatMode = RepeatMode.Restart
        ),
        label = "vu_phase"
    )

    val activeColor = if (isMusic) RadioTokens.PhosphorMint else RadioTokens.NixieAmber

    Canvas(
        modifier = modifier
            .fillMaxWidth()
            .height(22.dp)
    ) {
        val barCount = 24
        val gap = 5f
        val barW = ((size.width - gap * (barCount - 1)) / barCount).coerceAtLeast(3f)

        for (i in 0 until barCount) {
            val level = if (isActive) {
                val wave1 = sin(phase + i * 0.55f)
                val wave2 = sin(phase * 1.7f - i * 0.35f)
                ((wave1 * 0.5f + wave2 * 0.5f + 1f) * 0.45f + 0.12f).coerceIn(0.12f, 1f)
            } else {
                0.12f
            }
            val barH = size.height * level
            val x = i * (barW + gap)
            val y = size.height - barH

            val barColor = when {
                !isActive -> RadioTokens.HairlineBrass
                i >= barCount - 3 && level > 0.72f -> RadioTokens.OnAirCrimson
                else -> activeColor.copy(alpha = 0.45f + level * 0.55f)
            }

            drawRoundRect(
                color = barColor,
                topLeft = Offset(x, y),
                size = Size(barW, barH),
                cornerRadius = CornerRadius(3f, 3f)
            )
        }
    }
}

fun formatDurationMs(ms: Long): String {
    val totalSec = (ms.coerceAtLeast(0L)) / 1000L
    val hours = totalSec / 3600L
    val mins = (totalSec % 3600L) / 60L
    val secs = totalSec % 60L
    return if (hours > 0L) {
        "%d:%02d:%02d".format(hours, mins, secs)
    } else {
        "%02d:%02d".format(mins, secs)
    }
}
