package com.kuntradio.app.ui.components

import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.unit.dp
import com.kuntradio.app.radio.RadioMode
import com.kuntradio.app.ui.theme.RadioTokens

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
