package com.kuntradio.app.ui.screens.home

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Pause
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material3.FilledIconButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButtonDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.kuntradio.app.ui.design.Kf
import com.kuntradio.app.ui.design.rememberOnAirPulse

/** Height of the on-air bar; the home layout keeps this much room (plus margins) free for it. */
val OnAirBarHeight = 68.dp

private val BarShape = RoundedCornerShape(20.dp)
private val ArtShape = RoundedCornerShape(10.dp)
private val BarColor = Color(0xDB0E1014)            // rgba(14,16,20,.86)
private val BarHairline = Color.White.copy(alpha = 0.10f)
private val OnAccentInk = Color(0xFF0B0B0C)

/**
 * The slim bar shown on the home screen while a station is on air: artwork, red ON AIR dot,
 * "88.5 CBNB", one line of programme and a play/pause button. The whole row opens the player;
 * play/pause is its own button.
 */
@Composable
fun OnAirBar(
    summary: OnAirSummary,
    accent: Color,
    onOpenPlayer: () -> Unit,
    onTogglePlayPause: () -> Unit,
    modifier: Modifier = Modifier
) {
    val dotPulse = rememberOnAirPulse(active = summary.isLive, animationsOn = rememberAnimationsEnabled())
    Row(
        modifier
            .fillMaxWidth()
            .height(OnAirBarHeight)
            .clip(BarShape)
            .background(BarColor)
            .border(1.dp, BarHairline, BarShape)
            .semantics { stateDescription = if (summary.isPaused) "Paused" else "On air" }
            .clickable(onClickLabel = "Open player", onClick = onOpenPlayer)
            .padding(horizontal = Kf.Space.x2),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(Kf.Space.x3)
    ) {
        CoverArt(summary.artworkUrl, Modifier.size(48.dp).clip(ArtShape))
        Column(Modifier.weight(1f)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Box(
                    Modifier
                        .size(8.dp)
                        .graphicsLayer { alpha = dotPulse.value }
                        .clip(CircleShape)
                        .background(Kf.OnAirRed)
                        .clearAndSetSemantics {}
                )
                Spacer(Modifier.size(Kf.Space.x2))
                Text(summary.frequencyCallSign, style = Kf.Type.Caption12, color = Kf.Ink64, maxLines = 1)
            }
            Spacer(Modifier.height(Kf.Space.x1))
            Text(
                summary.line,
                style = Kf.Type.Body15.copy(fontWeight = FontWeight.SemiBold),
                color = Kf.Ink100,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
        }
        FilledIconButton(
            onClick = onTogglePlayPause,
            modifier = Modifier.size(Kf.Space.Tap),
            colors = IconButtonDefaults.filledIconButtonColors(containerColor = accent, contentColor = OnAccentInk)
        ) {
            Icon(
                if (summary.isPaused) Icons.Rounded.PlayArrow else Icons.Rounded.Pause,
                contentDescription = if (summary.isPaused) "Play" else "Pause",
                modifier = Modifier.size(24.dp)
            )
        }
    }
}
