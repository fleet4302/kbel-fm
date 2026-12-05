package com.kuntradio.app.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.GraphicEq
import androidx.compose.material.icons.rounded.Pause
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.Radio
import androidx.compose.material.icons.rounded.SkipNext
import androidx.compose.material.icons.rounded.Stop
import androidx.compose.material.icons.rounded.SwapHoriz
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import coil.compose.AsyncImage
import com.kuntradio.app.data.StationEntity
import com.kuntradio.app.radio.ChapterSource
import com.kuntradio.app.radio.RadioMode
import com.kuntradio.app.radio.RadioUiState
import com.kuntradio.app.ui.components.AnalogTunerDial
import com.kuntradio.app.ui.components.LiveSignalMeter
import com.kuntradio.app.ui.components.OnAirTallyLamp
import com.kuntradio.app.ui.components.formatDurationMs
import com.kuntradio.app.ui.theme.RadioTokens

@Composable
fun TunerScreen(
    radioState: RadioUiState,
    stations: List<StationEntity>,
    isLoggedIn: Boolean,
    onTogglePlayPause: () -> Unit,
    onSwitchNow: () -> Unit,
    onSkipSong: () -> Unit,
    onStop: () -> Unit,
    onTuneStation: (StationEntity) -> Unit,
    onOpenStations: () -> Unit,
    onOpenConnect: () -> Unit,
    modifier: Modifier = Modifier
) {
    val activeStation = radioState.activeStation
    val accent = if (radioState.mode == RadioMode.MUSIC) RadioTokens.PhosphorMint else RadioTokens.NixieAmber

    Column(
        modifier = modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 20.dp, vertical = 16.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        // Top Console Header
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Column {
                Text(
                    text = "KUNT RADIO",
                    style = MaterialTheme.typography.headlineSmall,
                    color = RadioTokens.CreamInk,
                    fontWeight = FontWeight.Black
                )
                Text(
                    text = activeStation?.name?.uppercase() ?: "ANALOG BROADCAST DECK",
                    style = MaterialTheme.typography.labelSmall,
                    color = RadioTokens.ParchmentMuted
                )
            }
            OnAirTallyLamp(mode = radioState.mode)
        }

        // Analog Frequency Dial
        AnalogTunerDial(
            frequencyLabel = activeStation?.frequencyLabel ?: "98.7 FM",
            mode = radioState.mode,
            segmentProgress = radioState.segmentProgress
        )

        // Live VU Signal Meter
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(12.dp))
                .background(RadioTokens.DeckCharcoal)
                .border(1.dp, RadioTokens.HairlineBrass, RoundedCornerShape(12.dp))
                .padding(horizontal = 14.dp, vertical = 10.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Text(
                    text = "SIGNAL LEVEL",
                    style = MaterialTheme.typography.labelSmall,
                    color = RadioTokens.DimSteel
                )
                val chapterTag = when (radioState.chapterSource) {
                    ChapterSource.DESCRIPTION -> "CHAPTERS: DESCRIPTION"
                    ChapterSource.RSS_CHAPTERS -> "CHAPTERS: RSS"
                    ChapterSource.TIMER_FALLBACK -> "PACING: TIMER"
                }
                Text(
                    text = if (activeStation != null) chapterTag else "STANDBY",
                    style = MaterialTheme.typography.labelSmall,
                    color = RadioTokens.ParchmentMuted
                )
            }
            Spacer(Modifier.height(8.dp))
            LiveSignalMeter(
                isActive = radioState.isOnAir && !radioState.isPaused,
                isMusic = radioState.mode == RadioMode.MUSIC
            )
        }

        // Now Playing Broadcast Module
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(16.dp))
                .background(RadioTokens.PanelWalnut)
                .border(1.dp, RadioTokens.HairlineBrass, RoundedCornerShape(16.dp))
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Box(
                    modifier = Modifier
                        .size(72.dp)
                        .clip(RoundedCornerShape(10.dp))
                        .background(RadioTokens.ChassisObsidian)
                        .border(1.dp, RadioTokens.HairlineBrass, RoundedCornerShape(10.dp)),
                    contentAlignment = Alignment.Center
                ) {
                    if (!radioState.artworkUrl.isNullOrBlank()) {
                        AsyncImage(
                            model = radioState.artworkUrl,
                            contentDescription = "Now playing artwork",
                            contentScale = ContentScale.Crop,
                            modifier = Modifier.fillMaxSize()
                        )
                    } else {
                        Icon(
                            imageVector = Icons.Rounded.Radio,
                            contentDescription = null,
                            tint = RadioTokens.NixieAmber,
                            modifier = Modifier.size(32.dp)
                        )
                    }
                }

                Spacer(Modifier.width(14.dp))

                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = radioState.nowPlayingTitle,
                        style = MaterialTheme.typography.titleMedium,
                        color = RadioTokens.CreamInk,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis
                    )
                    Spacer(Modifier.height(4.dp))
                    Text(
                        text = radioState.nowPlayingSubtitle,
                        style = MaterialTheme.typography.bodyMedium,
                        color = RadioTokens.ParchmentMuted,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                    if (radioState.breakReasonLabel.isNotBlank()) {
                        Spacer(Modifier.height(6.dp))
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Icon(
                                imageVector = Icons.Rounded.GraphicEq,
                                contentDescription = null,
                                tint = accent,
                                modifier = Modifier.size(14.dp)
                            )
                            Spacer(Modifier.width(5.dp))
                            Text(
                                text = radioState.breakReasonLabel,
                                style = MaterialTheme.typography.labelSmall,
                                color = accent,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis
                            )
                        }
                    }
                }
            }

            // Segment / Track Progress
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                LinearProgressIndicator(
                    progress = { radioState.segmentProgress },
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(6.dp)
                        .clip(RoundedCornerShape(3.dp)),
                    color = accent,
                    trackColor = RadioTokens.ChassisObsidian
                )
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Text(
                        text = formatDurationMs(radioState.currentPositionMs),
                        style = MaterialTheme.typography.labelSmall,
                        color = RadioTokens.ParchmentMuted
                    )
                    val endLabel = if (radioState.mode == RadioMode.PODCAST && radioState.segmentTargetEndMs > 0L) {
                        "BREAK @ ${formatDurationMs(radioState.segmentTargetEndMs)}"
                    } else {
                        formatDurationMs(radioState.currentDurationMs)
                    }
                    Text(
                        text = endLabel,
                        style = MaterialTheme.typography.labelSmall,
                        color = RadioTokens.ParchmentMuted
                    )
                }
            }

            if (!radioState.statusMessage.isNullOrBlank()) {
                Text(
                    text = radioState.statusMessage,
                    style = MaterialTheme.typography.labelSmall,
                    color = if (radioState.mode == RadioMode.ERROR) RadioTokens.OnAirCrimson else RadioTokens.DimSteel
                )
            }
        }

        // Tactile Broadcast Transport Controls
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(10.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            val canControl = activeStation != null && radioState.mode != RadioMode.IDLE && radioState.mode != RadioMode.LOADING

            // Switch Mode (Talk <-> Music)
            OutlinedButton(
                onClick = onSwitchNow,
                enabled = canControl,
                modifier = Modifier
                    .weight(1f)
                    .height(56.dp),
                shape = RoundedCornerShape(12.dp),
                border = ButtonDefaults.outlinedButtonBorder(enabled = canControl).copy(
                    brush = SolidColor(if (canControl) RadioTokens.HairlineBrass else RadioTokens.HairlineBrass.copy(alpha = 0.4f))
                ),
                contentPadding = PaddingValues(horizontal = 8.dp)
            ) {
                Icon(
                    imageVector = Icons.Rounded.SwapHoriz,
                    contentDescription = null,
                    tint = if (canControl) RadioTokens.CreamInk else RadioTokens.DimSteel,
                    modifier = Modifier.size(20.dp)
                )
                Spacer(Modifier.width(6.dp))
                Text(
                    text = if (radioState.mode == RadioMode.MUSIC) "TALK" else "MUSIC",
                    style = MaterialTheme.typography.labelMedium,
                    color = if (canControl) RadioTokens.CreamInk else RadioTokens.DimSteel
                )
            }

            // Primary Play / Pause Deck Button
            Button(
                onClick = {
                    if (activeStation != null && radioState.mode == RadioMode.IDLE) {
                        onTuneStation(activeStation)
                    } else if (activeStation == null && stations.isNotEmpty()) {
                        onTuneStation(stations.first())
                    } else {
                        onTogglePlayPause()
                    }
                },
                enabled = activeStation != null || stations.isNotEmpty(),
                modifier = Modifier.size(64.dp),
                shape = CircleShape,
                colors = ButtonDefaults.buttonColors(
                    containerColor = accent,
                    contentColor = RadioTokens.ChassisObsidian,
                    disabledContainerColor = RadioTokens.PanelElevated,
                    disabledContentColor = RadioTokens.DimSteel
                ),
                contentPadding = PaddingValues(0.dp)
            ) {
                val showPause = radioState.isOnAir && !radioState.isPaused
                Icon(
                    imageVector = if (showPause) Icons.Rounded.Pause else Icons.Rounded.PlayArrow,
                    contentDescription = if (showPause) "Pause broadcast" else "Play broadcast",
                    modifier = Modifier.size(32.dp)
                )
            }

            // Skip Song (in Music mode) or Stop
            if (radioState.mode == RadioMode.MUSIC) {
                OutlinedButton(
                    onClick = onSkipSong,
                    modifier = Modifier
                        .weight(1f)
                        .height(56.dp),
                    shape = RoundedCornerShape(12.dp),
                    border = ButtonDefaults.outlinedButtonBorder(enabled = true).copy(
                        brush = SolidColor(RadioTokens.HairlineBrass)
                    ),
                    contentPadding = PaddingValues(horizontal = 8.dp)
                ) {
                    Icon(
                        imageVector = Icons.Rounded.SkipNext,
                        contentDescription = null,
                        tint = RadioTokens.CreamInk,
                        modifier = Modifier.size(20.dp)
                    )
                    Spacer(Modifier.width(6.dp))
                    Text(
                        text = "NEXT",
                        style = MaterialTheme.typography.labelMedium,
                        color = RadioTokens.CreamInk
                    )
                }
            } else {
                OutlinedButton(
                    onClick = onStop,
                    enabled = canControl,
                    modifier = Modifier
                        .weight(1f)
                        .height(56.dp),
                    shape = RoundedCornerShape(12.dp),
                    border = ButtonDefaults.outlinedButtonBorder(enabled = canControl).copy(
                        brush = SolidColor(if (canControl) RadioTokens.HairlineBrass else RadioTokens.HairlineBrass.copy(alpha = 0.4f))
                    ),
                    contentPadding = PaddingValues(horizontal = 8.dp)
                ) {
                    Icon(
                        imageVector = Icons.Rounded.Stop,
                        contentDescription = null,
                        tint = if (canControl) RadioTokens.OnAirCrimson else RadioTokens.DimSteel,
                        modifier = Modifier.size(20.dp)
                    )
                    Spacer(Modifier.width(6.dp))
                    Text(
                        text = "OFF AIR",
                        style = MaterialTheme.typography.labelMedium,
                        color = if (canControl) RadioTokens.CreamInk else RadioTokens.DimSteel
                    )
                }
            }
        }

        // Quick Preset Strip (Car-Radio Style)
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    text = "STATION PRESETS",
                    style = MaterialTheme.typography.labelMedium,
                    color = RadioTokens.ParchmentMuted
                )
                Text(
                    text = "MANAGE",
                    style = MaterialTheme.typography.labelMedium,
                    color = RadioTokens.NixieAmber,
                    modifier = Modifier
                        .clip(RoundedCornerShape(6.dp))
                        .clickable { onOpenStations() }
                        .padding(horizontal = 8.dp, vertical = 6.dp)
                )
            }

            if (!isLoggedIn) {
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(12.dp))
                        .background(RadioTokens.PanelWalnut)
                        .border(1.dp, RadioTokens.NixieAmber.copy(alpha = 0.45f), RoundedCornerShape(12.dp))
                        .clickable { onOpenConnect() }
                        .padding(16.dp)
                ) {
                    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        Text(
                            text = "Connect Spotify to lock signal",
                            style = MaterialTheme.typography.titleMedium,
                            color = RadioTokens.CreamInk
                        )
                        Text(
                            text = "Tap here to paste your Spotify Client ID and sign in with your Premium account.",
                            style = MaterialTheme.typography.bodyMedium,
                            color = RadioTokens.ParchmentMuted
                        )
                    }
                }
            } else if (stations.isEmpty()) {
                OutlinedButton(
                    onClick = onOpenStations,
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(54.dp),
                    shape = RoundedCornerShape(12.dp)
                ) {
                    Icon(Icons.Rounded.Add, contentDescription = null)
                    Spacer(Modifier.width(8.dp))
                    Text("CREATE YOUR FIRST STATION")
                }
            } else {
                LazyRow(
                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    itemsIndexed(stations, key = { _, s -> s.id }) { idx, station ->
                        val isSelected = activeStation?.id == station.id
                        Column(
                            modifier = Modifier
                                .width(148.dp)
                                .clip(RoundedCornerShape(12.dp))
                                .background(if (isSelected) RadioTokens.AmberDim else RadioTokens.DeckCharcoal)
                                .border(
                                    width = 1.dp,
                                    color = if (isSelected) RadioTokens.NixieAmber else RadioTokens.HairlineBrass,
                                    shape = RoundedCornerShape(12.dp)
                                )
                                .clickable { onTuneStation(station) }
                                .padding(12.dp),
                            verticalArrangement = Arrangement.spacedBy(4.dp)
                        ) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween
                            ) {
                                Text(
                                    text = "P${idx + 1}",
                                    fontFamily = FontFamily.Monospace,
                                    style = MaterialTheme.typography.labelSmall,
                                    color = if (isSelected) RadioTokens.TubeAmberBright else RadioTokens.DimSteel
                                )
                                Text(
                                    text = station.frequencyLabel,
                                    fontFamily = FontFamily.Monospace,
                                    style = MaterialTheme.typography.labelSmall,
                                    color = RadioTokens.NixieAmber
                                )
                            }
                            Text(
                                text = station.name,
                                style = MaterialTheme.typography.titleMedium,
                                color = RadioTokens.CreamInk,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis
                            )
                            Text(
                                text = "${station.minPodcastMinutes}-${station.maxPodcastMinutes}m · ${station.minSongsPerBreak}-${station.maxSongsPerBreak} songs",
                                style = MaterialTheme.typography.labelSmall,
                                color = RadioTokens.ParchmentMuted,
                                maxLines = 1
                            )
                        }
                    }
                }
            }
        }
    }
}
