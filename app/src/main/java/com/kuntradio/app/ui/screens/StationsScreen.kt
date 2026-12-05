package com.kuntradio.app.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.ArrowBack
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.Podcasts
import androidx.compose.material.icons.rounded.QueueMusic
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import coil.compose.AsyncImage
import com.kuntradio.app.data.StationEntity
import com.kuntradio.app.spotify.SpotifyEpisode
import com.kuntradio.app.spotify.SpotifyPlaylist
import com.kuntradio.app.spotify.SpotifyShow
import com.kuntradio.app.ui.LibraryUiState
import com.kuntradio.app.ui.components.formatDurationMs
import com.kuntradio.app.ui.theme.RadioTokens
import kotlin.math.roundToInt

@Composable
fun StationsScreen(
    stations: List<StationEntity>,
    activeStationId: Long?,
    isLoggedIn: Boolean,
    libraryState: LibraryUiState,
    onRefreshLibrary: () -> Unit,
    onLoadEpisodes: (String) -> Unit,
    onTuneStation: (StationEntity) -> Unit,
    onDeleteStation: (StationEntity) -> Unit,
    onCreateStation: (
        stationName: String,
        frequencyLabel: String,
        show: SpotifyShow,
        episode: SpotifyEpisode,
        playlist: SpotifyPlaylist,
        minPodcastMin: Int,
        maxPodcastMin: Int,
        minSongs: Int,
        maxSongs: Int,
        rewindSeconds: Int,
        useSmartChapters: Boolean
    ) -> Unit,
    onOpenConnect: () -> Unit,
    modifier: Modifier = Modifier
) {
    var showBuilder by remember { mutableStateOf(false) }

    if (showBuilder) {
        StationBuilderFlow(
            libraryState = libraryState,
            existingStationCount = stations.size,
            onRefreshLibrary = onRefreshLibrary,
            onLoadEpisodes = onLoadEpisodes,
            onCancel = { showBuilder = false },
            onSave = { name, freq, show, ep, pl, minPod, maxPod, minS, maxS, rew, smart ->
                onCreateStation(name, freq, show, ep, pl, minPod, maxPod, minS, maxS, rew, smart)
                showBuilder = false
            },
            modifier = modifier
        )
        return
    }

    Column(
        modifier = modifier
            .fillMaxSize()
            .padding(horizontal = 20.dp, vertical = 16.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Column {
                Text(
                    text = "STATIONS",
                    style = MaterialTheme.typography.headlineSmall,
                    color = RadioTokens.CreamInk,
                    fontWeight = FontWeight.Black
                )
                Text(
                    text = "PODCAST + PLAYLIST PAIRINGS",
                    style = MaterialTheme.typography.labelSmall,
                    color = RadioTokens.ParchmentMuted
                )
            }

            Button(
                onClick = {
                    if (!isLoggedIn) {
                        onOpenConnect()
                    } else {
                        if (libraryState.shows.isEmpty() && !libraryState.isLoading) {
                            onRefreshLibrary()
                        }
                        showBuilder = true
                    }
                },
                colors = ButtonDefaults.buttonColors(
                    containerColor = RadioTokens.NixieAmber,
                    contentColor = RadioTokens.ChassisObsidian
                ),
                shape = RoundedCornerShape(10.dp)
            ) {
                Icon(Icons.Rounded.Add, contentDescription = null, modifier = Modifier.size(18.dp))
                Spacer(Modifier.width(6.dp))
                Text("NEW", style = MaterialTheme.typography.labelMedium)
            }
        }

        if (!isLoggedIn) {
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(14.dp))
                    .background(RadioTokens.PanelWalnut)
                    .border(1.dp, RadioTokens.HairlineBrass, RoundedCornerShape(14.dp))
                    .padding(18.dp)
            ) {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text(
                        text = "Spotify account required",
                        style = MaterialTheme.typography.titleMedium,
                        color = RadioTokens.CreamInk
                    )
                    Text(
                        text = "Connect your Spotify account in the Signal tab to browse your favorited podcasts and playlists.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = RadioTokens.ParchmentMuted
                    )
                    OutlinedButton(onClick = onOpenConnect, shape = RoundedCornerShape(10.dp)) {
                        Text("GO TO SIGNAL SETUP")
                    }
                }
            }
        } else if (stations.isEmpty()) {
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(14.dp))
                    .background(RadioTokens.DeckCharcoal)
                    .border(1.dp, RadioTokens.HairlineBrass, RoundedCornerShape(14.dp))
                    .padding(24.dp),
                contentAlignment = Alignment.Center
            ) {
                Column(
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Text(
                        text = "No stations saved yet",
                        style = MaterialTheme.typography.titleMedium,
                        color = RadioTokens.CreamInk
                    )
                    Text(
                        text = "Pair a favorited podcast episode with a shuffled playlist to build your first live radio station.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = RadioTokens.ParchmentMuted
                    )
                }
            }
        } else {
            LazyColumn(
                verticalArrangement = Arrangement.spacedBy(12.dp),
                modifier = Modifier.fillMaxSize()
            ) {
                items(stations, key = { it.id }) { station ->
                    val isActive = station.id == activeStationId
                    StationCard(
                        station = station,
                        isActive = isActive,
                        onTune = { onTuneStation(station) },
                        onDelete = { onDeleteStation(station) }
                    )
                }
            }
        }
    }
}

@Composable
private fun StationCard(
    station: StationEntity,
    isActive: Boolean,
    onTune: () -> Unit,
    onDelete: () -> Unit
) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(14.dp))
            .background(if (isActive) RadioTokens.PanelElevated else RadioTokens.PanelWalnut)
            .border(
                1.dp,
                if (isActive) RadioTokens.NixieAmber else RadioTokens.HairlineBrass,
                RoundedCornerShape(14.dp)
            )
            .padding(14.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Box(
                modifier = Modifier
                    .size(54.dp)
                    .clip(RoundedCornerShape(8.dp))
                    .background(RadioTokens.ChassisObsidian),
                contentAlignment = Alignment.Center
            ) {
                val img = station.episodeImageUrl ?: station.showImageUrl
                if (!img.isNullOrBlank()) {
                    AsyncImage(
                        model = img,
                        contentDescription = null,
                        contentScale = ContentScale.Crop,
                        modifier = Modifier.fillMaxSize()
                    )
                } else {
                    Icon(Icons.Rounded.Podcasts, contentDescription = null, tint = RadioTokens.NixieAmber)
                }
            }

            Spacer(Modifier.width(12.dp))

            Column(modifier = Modifier.weight(1f)) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Text(
                        text = station.frequencyLabel,
                        style = MaterialTheme.typography.labelSmall,
                        color = RadioTokens.NixieAmber
                    )
                    if (isActive) {
                        Text(
                            text = "TUNED",
                            style = MaterialTheme.typography.labelSmall,
                            color = RadioTokens.OnAirCrimson
                        )
                    }
                }
                Text(
                    text = station.name,
                    style = MaterialTheme.typography.titleMedium,
                    color = RadioTokens.CreamInk,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
                Text(
                    text = "${station.showName} · ${station.playlistName}",
                    style = MaterialTheme.typography.bodyMedium,
                    color = RadioTokens.ParchmentMuted,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
            }

            IconButton(onClick = onDelete) {
                Icon(
                    imageVector = Icons.Rounded.DeleteOutline,
                    contentDescription = "Delete station ${station.name}",
                    tint = RadioTokens.DimSteel
                )
            }
        }

        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Column {
                Text(
                    text = "RESUME @ ${formatDurationMs(station.lastPodcastPositionMs)} / ${formatDurationMs(station.episodeDurationMs)}",
                    style = MaterialTheme.typography.labelSmall,
                    color = RadioTokens.ParchmentMuted
                )
                Text(
                    text = "${station.minPodcastMinutes}-${station.maxPodcastMinutes}m talk · ${station.minSongsPerBreak}-${station.maxSongsPerBreak} songs · ${station.rewindSeconds}s rewind",
                    style = MaterialTheme.typography.labelSmall,
                    color = RadioTokens.DimSteel
                )
            }

            Button(
                onClick = onTune,
                colors = ButtonDefaults.buttonColors(
                    containerColor = RadioTokens.NixieAmber,
                    contentColor = RadioTokens.ChassisObsidian
                ),
                shape = RoundedCornerShape(8.dp)
            ) {
                Icon(Icons.Rounded.PlayArrow, contentDescription = null, modifier = Modifier.size(18.dp))
                Spacer(Modifier.width(4.dp))
                Text("TUNE IN", style = MaterialTheme.typography.labelMedium)
            }
        }
    }
}

@Composable
private fun StationBuilderFlow(
    libraryState: LibraryUiState,
    existingStationCount: Int,
    onRefreshLibrary: () -> Unit,
    onLoadEpisodes: (String) -> Unit,
    onCancel: () -> Unit,
    onSave: (
        stationName: String,
        frequencyLabel: String,
        show: SpotifyShow,
        episode: SpotifyEpisode,
        playlist: SpotifyPlaylist,
        minPodcastMin: Int,
        maxPodcastMin: Int,
        minSongs: Int,
        maxSongs: Int,
        rewindSeconds: Int,
        useSmartChapters: Boolean
    ) -> Unit,
    modifier: Modifier = Modifier
) {
    var step by remember { mutableIntStateOf(0) } // 0: Podcast, 1: Episode, 2: Playlist, 3: Pacing
    var selectedShow by remember { mutableStateOf<SpotifyShow?>(null) }
    var selectedEpisode by remember { mutableStateOf<SpotifyEpisode?>(null) }
    var selectedPlaylist by remember { mutableStateOf<SpotifyPlaylist?>(null) }

    val defaultFreqs = listOf("98.7 FM", "101.3 FM", "88.5 FM", "104.9 FM", "94.1 FM", "106.7 FM")
    var stationName by remember { mutableStateOf("") }
    var frequency by remember { mutableStateOf(defaultFreqs[existingStationCount % defaultFreqs.size]) }
    var minPodcastMin by remember { mutableIntStateOf(5) }
    var maxPodcastMin by remember { mutableIntStateOf(10) }
    var minSongs by remember { mutableIntStateOf(1) }
    var maxSongs by remember { mutableIntStateOf(3) }
    var rewindSec by remember { mutableIntStateOf(4) }
    var smartChapters by remember { mutableStateOf(true) }

    Column(
        modifier = modifier
            .fillMaxSize()
            .padding(horizontal = 20.dp, vertical = 14.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                IconButton(onClick = { if (step == 0) onCancel() else step-- }) {
                    Icon(Icons.Rounded.ArrowBack, contentDescription = "Back", tint = RadioTokens.CreamInk)
                }
                Column {
                    Text(
                        text = when (step) {
                            0 -> "1/4 · CHOOSE PODCAST"
                            1 -> "2/4 · CHOOSE EPISODE"
                            2 -> "3/4 · CHOOSE PLAYLIST"
                            else -> "4/4 · TUNE PACING"
                        },
                        style = MaterialTheme.typography.titleMedium,
                        color = RadioTokens.CreamInk
                    )
                    Text(
                        text = "NEW RADIO STATION",
                        style = MaterialTheme.typography.labelSmall,
                        color = RadioTokens.NixieAmber
                    )
                }
            }
            if (step == 0 || step == 2) {
                IconButton(onClick = onRefreshLibrary) {
                    Icon(Icons.Rounded.Refresh, contentDescription = "Refresh Spotify library", tint = RadioTokens.ParchmentMuted)
                }
            }
        }

        if (libraryState.isLoading) {
            Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                CircularProgressIndicator(color = RadioTokens.NixieAmber)
            }
            return
        }

        if (!libraryState.error.isNullOrBlank()) {
            Text(
                text = libraryState.error,
                style = MaterialTheme.typography.bodyMedium,
                color = RadioTokens.OnAirCrimson
            )
        }

        when (step) {
            0 -> {
                if (libraryState.shows.isEmpty()) {
                    Text(
                        text = "No favorited podcasts found on your Spotify account. Follow a show in Spotify, then tap Refresh.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = RadioTokens.ParchmentMuted
                    )
                } else {
                    LazyColumn(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        items(libraryState.shows, key = { it.id }) { show ->
                            LibraryRowItem(
                                title = show.name,
                                subtitle = show.subtitleDisplay,
                                imageUrl = show.imageUrl,
                                isPodcast = true,
                                onClick = {
                                    selectedShow = show
                                    onLoadEpisodes(show.id)
                                    step = 1
                                }
                            )
                        }
                    }
                }
            }

            1 -> {
                val show = selectedShow
                val episodes = show?.let { libraryState.episodesByShow[it.id] }.orEmpty()
                if (libraryState.loadingEpisodesForShowId == show?.id) {
                    Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                        CircularProgressIndicator(color = RadioTokens.NixieAmber)
                    }
                } else {
                    LazyColumn(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        items(episodes, key = { it.id }) { ep ->
                            val resumeText = ep.resumePoint?.takeIf { it.resumePositionMs > 0L && !it.fullyPlayed }
                                ?.let { " · Resume @ ${formatDurationMs(it.resumePositionMs)}" }
                                .orEmpty()
                            LibraryRowItem(
                                title = ep.safeName,
                                subtitle = "${ep.safeReleaseDate} · ${formatDurationMs(ep.durationMs)}$resumeText",
                                imageUrl = ep.imageUrl ?: show?.imageUrl,
                                isPodcast = true,
                                onClick = {
                                    selectedEpisode = ep
                                    step = 2
                                }
                            )
                        }
                    }
                }
            }

            2 -> {
                if (libraryState.playlists.isEmpty()) {
                    Text(
                        text = "No playlists found on your Spotify account.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = RadioTokens.ParchmentMuted
                    )
                } else {
                    LazyColumn(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        items(libraryState.playlists, key = { it.id }) { pl ->
                            val trackLabel = if (pl.trackCount > 0) "${pl.trackCount} tracks · Shuffled" else "Shuffled playlist"
                            LibraryRowItem(
                                title = pl.name,
                                subtitle = trackLabel,
                                imageUrl = pl.imageUrl,
                                isPodcast = false,
                                onClick = {
                                    selectedPlaylist = pl
                                    stationName = generateRadioCallSign(
                                        showName = selectedShow?.name.orEmpty(),
                                        playlistName = pl.name
                                    )
                                    step = 3
                                }
                            )
                        }
                    }
                }
            }

            else -> {
                Column(
                    modifier = Modifier
                        .fillMaxSize()
                        .verticalScroll(rememberScrollState()),
                    verticalArrangement = Arrangement.spacedBy(14.dp)
                ) {
                    OutlinedTextField(
                        value = stationName,
                        onValueChange = { stationName = it },
                        label = { Text("Station Name") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth()
                    )

                    OutlinedTextField(
                        value = frequency,
                        onValueChange = { frequency = it },
                        label = { Text("FM Dial Frequency (88.0 - 108.0 FM)") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth()
                    )

                    // Podcast Segment Length Range
                    PacingSliderRow(
                        label = "PODCAST MIN LENGTH",
                        valueText = "$minPodcastMin min",
                        value = minPodcastMin.toFloat(),
                        range = 1f..20f,
                        onValueChange = {
                            minPodcastMin = it.roundToInt()
                            if (maxPodcastMin < minPodcastMin) maxPodcastMin = minPodcastMin
                        }
                    )
                    PacingSliderRow(
                        label = "PODCAST MAX LENGTH",
                        valueText = "$maxPodcastMin min",
                        value = maxPodcastMin.toFloat(),
                        range = 2f..30f,
                        onValueChange = {
                            maxPodcastMin = it.roundToInt().coerceAtLeast(minPodcastMin)
                        }
                    )

                    // Songs Per Break Range
                    PacingSliderRow(
                        label = "MIN SONGS PER BREAK",
                        valueText = "$minSongs ${if (minSongs == 1) "song" else "songs"}",
                        value = minSongs.toFloat(),
                        range = 1f..5f,
                        onValueChange = {
                            minSongs = it.roundToInt()
                            if (maxSongs < minSongs) maxSongs = minSongs
                        }
                    )
                    PacingSliderRow(
                        label = "MAX SONGS PER BREAK",
                        valueText = "$maxSongs ${if (maxSongs == 1) "song" else "songs"}",
                        value = maxSongs.toFloat(),
                        range = 1f..5f,
                        onValueChange = {
                            maxSongs = it.roundToInt().coerceAtLeast(minSongs)
                        }
                    )

                    // Rewind on Return
                    PacingSliderRow(
                        label = "REWIND ON RETURN",
                        valueText = "${rewindSec}s",
                        value = rewindSec.toFloat(),
                        range = 0f..10f,
                        onValueChange = { rewindSec = it.roundToInt() }
                    )

                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(12.dp))
                            .background(RadioTokens.PanelWalnut)
                            .border(1.dp, RadioTokens.HairlineBrass, RoundedCornerShape(12.dp))
                            .padding(horizontal = 14.dp, vertical = 12.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = "Smart Hybrid Chapter Breaks",
                                style = MaterialTheme.typography.titleMedium,
                                color = RadioTokens.CreamInk
                            )
                            Text(
                                text = "Use episode description timestamps or RSS chapters when available, falling back to your timer range.",
                                style = MaterialTheme.typography.bodyMedium,
                                color = RadioTokens.ParchmentMuted
                            )
                        }
                        Spacer(Modifier.width(12.dp))
                        Switch(
                            checked = smartChapters,
                            onCheckedChange = { smartChapters = it },
                            colors = SwitchDefaults.colors(
                                checkedThumbColor = RadioTokens.ChassisObsidian,
                                checkedTrackColor = RadioTokens.NixieAmber
                            )
                        )
                    }

                    Button(
                        onClick = {
                            val show = selectedShow ?: return@Button
                            val ep = selectedEpisode ?: return@Button
                            val pl = selectedPlaylist ?: return@Button
                            onSave(
                                stationName,
                                frequency,
                                show,
                                ep,
                                pl,
                                minPodcastMin,
                                maxPodcastMin,
                                minSongs,
                                maxSongs,
                                rewindSec,
                                smartChapters
                            )
                        },
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(54.dp),
                        shape = RoundedCornerShape(12.dp),
                        colors = ButtonDefaults.buttonColors(
                            containerColor = RadioTokens.NixieAmber,
                            contentColor = RadioTokens.ChassisObsidian
                        )
                    ) {
                        Icon(Icons.Rounded.Check, contentDescription = null)
                        Spacer(Modifier.width(8.dp))
                        Text("SAVE STATION & GO ON AIR", style = MaterialTheme.typography.labelMedium)
                    }

                    Spacer(Modifier.height(16.dp))
                }
            }
        }
    }
}

@Composable
private fun LibraryRowItem(
    title: String,
    subtitle: String,
    imageUrl: String?,
    isPodcast: Boolean,
    onClick: () -> Unit
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(12.dp))
            .background(RadioTokens.PanelWalnut)
            .border(1.dp, RadioTokens.HairlineBrass, RoundedCornerShape(12.dp))
            .clickable { onClick() }
            .padding(12.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Box(
            modifier = Modifier
                .size(52.dp)
                .clip(RoundedCornerShape(8.dp))
                .background(RadioTokens.ChassisObsidian),
            contentAlignment = Alignment.Center
        ) {
            if (!imageUrl.isNullOrBlank()) {
                AsyncImage(
                    model = imageUrl,
                    contentDescription = null,
                    contentScale = ContentScale.Crop,
                    modifier = Modifier.fillMaxSize()
                )
            } else {
                Icon(
                    imageVector = if (isPodcast) Icons.Rounded.Podcasts else Icons.Rounded.QueueMusic,
                    contentDescription = null,
                    tint = if (isPodcast) RadioTokens.NixieAmber else RadioTokens.PhosphorMint
                )
            }
        }
        Spacer(Modifier.width(12.dp))
        Column(modifier = Modifier.weight(1f)) {
            Text(
                text = title,
                style = MaterialTheme.typography.titleMedium,
                color = RadioTokens.CreamInk,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis
            )
            Spacer(Modifier.height(2.dp))
            Text(
                text = subtitle,
                style = MaterialTheme.typography.bodyMedium,
                color = RadioTokens.ParchmentMuted,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
        }
    }
}

@Composable
private fun PacingSliderRow(
    label: String,
    valueText: String,
    value: Float,
    range: ClosedFloatingPointRange<Float>,
    onValueChange: (Float) -> Unit
) {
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
            Text(text = label, style = MaterialTheme.typography.labelSmall, color = RadioTokens.ParchmentMuted)
            Text(text = valueText, style = MaterialTheme.typography.labelMedium, color = RadioTokens.NixieAmber)
        }
        Slider(
            value = value,
            onValueChange = onValueChange,
            valueRange = range,
            colors = SliderDefaults.colors(
                thumbColor = RadioTokens.TubeAmberBright,
                activeTrackColor = RadioTokens.NixieAmber,
                inactiveTrackColor = RadioTokens.HairlineBrass
            )
        )
    }
}

private val CALL_SIGN_STOP_WORDS = setOf(
    "the", "a", "an", "and", "or", "of", "in", "on", "to", "for", "with",
    "at", "by", "from", "podcast", "show", "radio", "playlist"
)

private fun initialsFromTitle(title: String, maxChars: Int = 3): String {
    val rawWords = title
        .replace(Regex("[^A-Za-z0-9\\s]"), " ")
        .trim()
        .split(Regex("\\s+"))
        .filter { it.isNotBlank() }

    if (rawWords.isEmpty()) return ""
    val meaningful = rawWords.filter { it.lowercase() !in CALL_SIGN_STOP_WORDS }
    val chosen = if (meaningful.isNotEmpty()) meaningful else rawWords
    return chosen.take(maxChars).map { it.first().uppercaseChar() }.joinToString("")
}

private fun generateRadioCallSign(showName: String, playlistName: String): String {
    val podPart = initialsFromTitle(showName, maxChars = 3)
    val plPart = initialsFromTitle(playlistName, maxChars = 3)
    return (podPart + plPart).ifBlank { "KUNT" }
}
