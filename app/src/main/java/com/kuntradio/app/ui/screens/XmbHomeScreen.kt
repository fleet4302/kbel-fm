package com.kuntradio.app.ui.screens

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.QueueMusic
import androidx.compose.material.icons.rounded.Album
import androidx.compose.material.icons.rounded.GraphicEq
import androidx.compose.material.icons.rounded.KeyboardArrowDown
import androidx.compose.material.icons.rounded.Pause
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.Podcasts
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Settings
import androidx.compose.material.icons.rounded.SkipNext
import androidx.compose.material.icons.rounded.Stop
import androidx.compose.material.icons.rounded.SwapHoriz
import androidx.compose.material.icons.rounded.Tune
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.FilterQuality
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.util.lerp
import coil.compose.AsyncImage
import coil.request.ImageRequest
import coil.size.Size
import com.kuntradio.app.R
import com.kuntradio.app.data.StationEntity
import com.kuntradio.app.radio.RadioMode
import com.kuntradio.app.radio.RadioUiState
import com.kuntradio.app.spotify.SpotifyEpisode
import com.kuntradio.app.spotify.SpotifyPlaylist
import com.kuntradio.app.spotify.SpotifyShow
import com.kuntradio.app.ui.LibraryUiState
import com.kuntradio.app.ui.components.OnAirTallyLamp
import com.kuntradio.app.ui.components.formatDurationMs
import com.kuntradio.app.ui.frequencyForIndex
import com.kuntradio.app.ui.generateRadioCallSign
import com.kuntradio.app.ui.initialsFromTitle
import com.kuntradio.app.ui.theme.PlusJakartaSans
import com.kuntradio.app.ui.theme.RadioTokens
import kotlin.math.absoluteValue
import kotlin.math.roundToInt

// Concentric radii & calm 3-step dark surface tokens (aurea-ui + ui-taste + interface-craft)
private val DeckBg = Color(0xCC0D110E)
private val SlotBg = Color(0x99171E19)
private val HairlineBorder = Color(0x1CF5F2EB)
private val WarmCream = Color(0xFFF5F2EB)
private val WarmGold = Color(0xFFE8A838)
private val ForestGreen = Color(0xFF4ADE80)
private val CardRadius = RoundedCornerShape(18.dp)
private val PillRadius = RoundedCornerShape(10.dp)

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun XmbHomeScreen(
    radioState: RadioUiState,
    stations: List<StationEntity>,
    libraryState: LibraryUiState,
    isLoggedIn: Boolean,
    selectedTheme: String = "forest",
    onDialChanged: (Int) -> Unit,
    onLoadEpisodes: (String) -> Unit,
    onRefreshLibrary: () -> Unit,
    onTuneChannel: (
        showIndex: Int,
        show: SpotifyShow,
        episode: SpotifyEpisode,
        playlist: SpotifyPlaylist,
        minPod: Int,
        maxPod: Int,
        minSongs: Int,
        maxSongs: Int,
        rewindSec: Int,
        smartChapters: Boolean,
        startPlaying: Boolean
    ) -> Unit,
    onTogglePlayPause: () -> Unit,
    onSwitchNow: () -> Unit,
    onSkipSong: () -> Unit,
    onStop: () -> Unit,
    onOpenConnect: () -> Unit,
    modifier: Modifier = Modifier
) {
    val context = LocalContext.current
    val shows = libraryState.shows
    val playlists = libraryState.playlists

    val pickedPlaylistByShow = remember { mutableStateMapOf<String, SpotifyPlaylist>() }
    val pickedEpisodeByShow = remember { mutableStateMapOf<String, SpotifyEpisode>() }

    var showPlaylistSheet by remember { mutableStateOf(false) }
    var showEpisodeSheet by remember { mutableStateOf(false) }
    var showPacingSheet by remember { mutableStateOf(false) }
    var cogTurns by remember { mutableIntStateOf(0) }
    val cogRotation by animateFloatAsState(
        targetValue = cogTurns * 180f,
        animationSpec = tween(durationMillis = 360, easing = FastOutSlowInEasing),
        label = "cog_spin"
    )
    var refreshTapTurns by remember { mutableIntStateOf(0) }
    val refreshTapRotation by animateFloatAsState(
        targetValue = refreshTapTurns * 360f,
        animationSpec = tween(durationMillis = 520, easing = FastOutSlowInEasing),
        label = "refresh_tap_spin"
    )
    // Spins only while the library is loading (an always-on infinite transition kept the
    // home screen producing frames forever, even when nothing was spinning).
    val loadingSpin = remember { Animatable(0f) }
    LaunchedEffect(libraryState.isLoading) {
        if (libraryState.isLoading) {
            while (true) {
                loadingSpin.animateTo(
                    loadingSpin.value + 360f,
                    animationSpec = tween(durationMillis = 750, easing = LinearEasing)
                )
            }
        } else {
            loadingSpin.snapTo(0f)
        }
    }

    var minPod by remember { mutableIntStateOf(5) }
    var maxPod by remember { mutableIntStateOf(10) }
    var minSongs by remember { mutableIntStateOf(1) }
    var maxSongs by remember { mutableIntStateOf(3) }
    var rewindSec by remember { mutableIntStateOf(4) }
    var smartChapters by remember { mutableStateOf(true) }

    val accent = when (radioState.mode) {
        RadioMode.MUSIC -> ForestGreen
        RadioMode.PODCAST -> WarmGold
        else -> WarmCream
    }

    // Subtle adaptive frosted deck tint so text stays crisp across bright Heaven/daylight and dark Hell/night worlds
    val adaptiveDeckBg = when (selectedTheme) {
        "heaven" -> Color(0xD8141B24)
        "hell" -> Color(0xCC160807)
        "desert", "lounge" -> Color(0xCC160F0B)
        "coast", "rooftop", "aurora" -> Color(0xCC0B131A)
        else -> DeckBg
    }

    Column(
        modifier = modifier
            .fillMaxSize()
            .statusBarsPadding()
            .navigationBarsPadding()
            .padding(horizontal = 18.dp, vertical = 12.dp),
        verticalArrangement = Arrangement.SpaceBetween
    ) {
        // 1. Sleek Modern Top Bar
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                // Still boombox logo: the startup intro's 3D radio lands exactly here (MainActivity introLandingDp)
                Image(
                    painterResource(R.drawable.logo_boombox),
                    contentDescription = null,
                    modifier = Modifier.size(26.dp)
                )
                Text(
                    text = "KUNT FM",
                    fontFamily = PlusJakartaSans,
                    fontSize = 20.sp,
                    fontWeight = FontWeight.ExtraBold,
                    letterSpacing = 0.6.sp,
                    color = WarmCream
                )
                OnAirTallyLamp(mode = radioState.mode)
            }

            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                if (isLoggedIn) {
                    IconButton(
                        onClick = {
                            refreshTapTurns += 1
                            onRefreshLibrary()
                        },
                        modifier = Modifier
                            .size(40.dp)
                            .clip(CircleShape)
                            .background(DeckBg)
                            .border(1.dp, HairlineBorder, CircleShape)
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.Refresh,
                            contentDescription = "Refresh library",
                            tint = if (libraryState.isLoading) accent else WarmCream,
                            modifier = Modifier
                                .size(19.dp)
                                .graphicsLayer {
                                    rotationZ = if (libraryState.isLoading) loadingSpin.value else refreshTapRotation
                                }
                        )
                    }
                }
                IconButton(
                    onClick = {
                        cogTurns += 1
                        onOpenConnect()
                    },
                    modifier = Modifier
                        .size(40.dp)
                        .clip(CircleShape)
                        .background(DeckBg)
                        .border(1.dp, HairlineBorder, CircleShape)
                ) {
                    Icon(
                        imageVector = Icons.Rounded.Settings,
                        contentDescription = "Settings",
                        tint = WarmCream,
                        modifier = Modifier
                            .size(20.dp)
                            .graphicsLayer { rotationZ = cogRotation }
                    )
                }
            }
        }

        // 2. Center Zone: Connect / Loading / Open-Air Swiping Podcast Carousel
        if (!isLoggedIn) {
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .weight(1f),
                contentAlignment = Alignment.Center
            ) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(CardRadius)
                        .background(DeckBg)
                        .border(1.dp, HairlineBorder, CardRadius)
                        .padding(24.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(14.dp)
                ) {
                    Text(
                        text = "Connect Spotify",
                        style = MaterialTheme.typography.headlineSmall,
                        color = WarmCream
                    )
                    Text(
                        text = "Sign in once to pull your followed podcasts straight onto the dial.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = WarmCream.copy(alpha = 0.78f),
                        textAlign = TextAlign.Center
                    )
                    Button(
                        onClick = onOpenConnect,
                        shape = CircleShape,
                        colors = ButtonDefaults.buttonColors(
                            containerColor = ForestGreen,
                            contentColor = Color(0xFF07120B)
                        ),
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(50.dp)
                    ) {
                        Text("Connect account", fontFamily = PlusJakartaSans, fontWeight = FontWeight.Bold)
                    }
                }
            }
            return@Column
        }

        if (libraryState.isLoading && shows.isEmpty()) {
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .weight(1f),
                contentAlignment = Alignment.Center
            ) {
                Column(
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    CircularProgressIndicator(color = WarmGold, strokeWidth = 2.5.dp)
                    Text(
                        text = "Loading your stations…",
                        style = MaterialTheme.typography.bodyMedium,
                        color = WarmCream.copy(alpha = 0.8f)
                    )
                }
            }
            return@Column
        }

        if (shows.isEmpty()) {
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .weight(1f),
                contentAlignment = Alignment.Center
            ) {
                Column(
                    modifier = Modifier
                        .clip(CardRadius)
                        .background(DeckBg)
                        .border(1.dp, HairlineBorder, CardRadius)
                        .padding(22.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Text(
                        text = "No followed podcasts",
                        style = MaterialTheme.typography.titleMedium,
                        color = WarmCream
                    )
                    Text(
                        text = libraryState.error ?: "Follow a podcast in Spotify, then tap Refresh.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = WarmCream.copy(alpha = 0.72f),
                        textAlign = TextAlign.Center
                    )
                    OutlinedButton(onClick = onRefreshLibrary, shape = CircleShape) {
                        Text("Refresh", color = WarmCream)
                    }
                }
            }
            return@Column
        }

        val pagerState = rememberPagerState(pageCount = { shows.size })
        var lastPage by remember { mutableIntStateOf(0) }

        LaunchedEffect(pagerState.currentPage, shows.size) {
            val idx = pagerState.currentPage.coerceIn(0, shows.lastIndex)
            if (idx != lastPage) {
                onDialChanged(idx - lastPage)
                lastPage = idx
            }
            val currentShow = shows[idx]
            onLoadEpisodes(currentShow.id)
            stations.firstOrNull { it.showId == currentShow.id }?.let { saved ->
                minPod = saved.minPodcastMinutes
                maxPod = saved.maxPodcastMinutes
                minSongs = saved.minSongsPerBreak
                maxSongs = saved.maxSongsPerBreak
                rewindSec = saved.rewindSeconds
                smartChapters = saved.useSmartChapters
            }
        }

        val focusedIndex = pagerState.currentPage.coerceIn(0, shows.lastIndex)
        val focusedShow = shows[focusedIndex]
        val savedStation = stations.firstOrNull { it.showId == focusedShow.id }
        val episodes = libraryState.episodesByShow[focusedShow.id].orEmpty()

        val selectedEpisode: SpotifyEpisode? = pickedEpisodeByShow[focusedShow.id]
            ?: savedStation?.let { st -> episodes.firstOrNull { it.id == st.episodeId } }
            ?: episodes.firstOrNull { it.resumePoint?.fullyPlayed != true }
            ?: episodes.firstOrNull()

        val selectedPlaylist: SpotifyPlaylist? = pickedPlaylistByShow[focusedShow.id]
            ?: savedStation?.let { st -> playlists.firstOrNull { it.id == st.playlistId } }

        val callSign = if (selectedPlaylist != null) {
            generateRadioCallSign(focusedShow.name, selectedPlaylist.name)
        } else {
            initialsFromTitle(focusedShow.name, maxChars = 4).ifBlank { "FM" }
        }
        val freqLabel = savedStation?.frequencyLabel ?: frequencyForIndex(focusedIndex)
        val isFocusedChannelLive = radioState.activeStation?.showId == focusedShow.id &&
            (radioState.isOnAir || radioState.mode == RadioMode.PAUSED || radioState.mode == RadioMode.LOADING)

        // Open Center Zone (lets the 3D optical-illusion leaf above & PNW pine forest below shine!)
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .weight(1f),
            verticalArrangement = Arrangement.Center,
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            AnimatedContent(
                targetState = Triple(freqLabel, callSign, focusedShow.name),
                transitionSpec = { fadeIn() togetherWith fadeOut() },
                label = "station_title"
            ) { (freq, sign, name) ->
                Column(
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(3.dp)
                ) {
                    Text(
                        text = "$freq · $sign",
                        fontFamily = PlusJakartaSans,
                        fontSize = 13.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = accent,
                        modifier = Modifier
                            .clip(CircleShape)
                            .background(DeckBg)
                            .border(1.dp, HairlineBorder, CircleShape)
                            .padding(horizontal = 12.dp, vertical = 4.dp)
                    )
                    Spacer(Modifier.height(2.dp))
                    Text(
                        text = name,
                        fontFamily = PlusJakartaSans,
                        fontSize = 23.sp,
                        fontWeight = FontWeight.Bold,
                        letterSpacing = (-0.4).sp,
                        color = WarmCream,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.padding(horizontal = 20.dp)
                    )
                    Text(
                        text = focusedShow.subtitleDisplay,
                        fontFamily = PlusJakartaSans,
                        fontSize = 12.sp,
                        color = WarmCream.copy(alpha = 0.68f),
                        maxLines = 1
                    )
                }
            }

            Spacer(Modifier.height(14.dp))

            // Crisp Full-Res Snapping Cover Art Carousel
            HorizontalPager(
                state = pagerState,
                contentPadding = PaddingValues(horizontal = 84.dp),
                pageSpacing = 16.dp,
                modifier = Modifier.fillMaxWidth()
            ) { page ->
                val show = shows[page]
                val pageOffset = ((pagerState.currentPage - page) + pagerState.currentPageOffsetFraction).absoluteValue
                val scale = lerp(0.80f, 1.0f, (1f - pageOffset.coerceIn(0f, 1f)))
                val alpha = lerp(0.42f, 1.0f, (1f - pageOffset.coerceIn(0f, 1f)))
                val isThisLive = radioState.activeStation?.showId == show.id && radioState.isOnAir
                val artShape = RoundedCornerShape(18.dp)

                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .aspectRatio(1f)
                        .graphicsLayer {
                            scaleX = scale
                            scaleY = scale
                            this.alpha = alpha
                        }
                        .clip(artShape)
                        .background(Color(0xFF0E130F))
                        .border(
                            width = if (isThisLive) 2.dp else 1.dp,
                            color = if (isThisLive) accent else HairlineBorder,
                            shape = artShape
                        ),
                    contentAlignment = Alignment.Center
                ) {
                    if (!show.imageUrl.isNullOrBlank()) {
                        AsyncImage(
                            model = ImageRequest.Builder(context)
                                .data(show.imageUrl)
                                .size(Size.ORIGINAL)
                                .crossfade(true)
                                .build(),
                            contentDescription = show.name,
                            contentScale = ContentScale.Crop,
                            filterQuality = FilterQuality.High,
                            modifier = Modifier.fillMaxSize()
                        )
                    } else {
                        Icon(
                            imageVector = Icons.Rounded.Podcasts,
                            contentDescription = null,
                            tint = WarmCream.copy(alpha = 0.7f),
                            modifier = Modifier.size(56.dp)
                        )
                    }
                }
            }

            Spacer(Modifier.height(12.dp))

            // Minimal Spotify-style carousel dots
            Row(
                horizontalArrangement = Arrangement.spacedBy(5.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                val visibleCount = shows.size.coerceAtMost(12)
                for (i in 0 until visibleCount) {
                    val active = i == (focusedIndex % visibleCount)
                    Box(
                        modifier = Modifier
                            .size(width = if (active) 18.dp else 5.dp, height = 5.dp)
                            .clip(CircleShape)
                            .background(if (active) accent else WarmCream.copy(alpha = 0.28f))
                    )
                }
            }
        }

        // 3. Sleek Adaptive Matte Bottom Control Deck
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .clip(CardRadius)
                .background(adaptiveDeckBg)
                .border(1.dp, HairlineBorder, CardRadius)
                .padding(15.dp),
            verticalArrangement = Arrangement.spacedBy(11.dp)
        ) {
            if (isFocusedChannelLive) {
                // Live Episode & Playlist Quick Switcher Row
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Row(
                        modifier = Modifier
                            .weight(1f)
                            .clip(PillRadius)
                            .background(SlotBg)
                            .border(1.dp, HairlineBorder, PillRadius)
                            .clickable {
                                onLoadEpisodes(focusedShow.id)
                                showEpisodeSheet = true
                            }
                            .padding(horizontal = 12.dp, vertical = 8.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Icon(Icons.Rounded.Podcasts, contentDescription = null, tint = WarmGold, modifier = Modifier.size(16.dp))
                        Spacer(Modifier.width(7.dp))
                        Text(
                            text = selectedEpisode?.safeName ?: "Episodes",
                            fontFamily = PlusJakartaSans,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Medium,
                            color = WarmCream,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier.weight(1f)
                        )
                        Icon(Icons.Rounded.KeyboardArrowDown, contentDescription = "Switch episode", tint = WarmCream.copy(alpha = 0.7f), modifier = Modifier.size(18.dp))
                    }

                    Row(
                        modifier = Modifier
                            .clip(PillRadius)
                            .background(SlotBg)
                            .border(1.dp, HairlineBorder, PillRadius)
                            .clickable { showPlaylistSheet = true }
                            .padding(horizontal = 10.dp, vertical = 8.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Icon(Icons.AutoMirrored.Rounded.QueueMusic, contentDescription = null, tint = ForestGreen, modifier = Modifier.size(16.dp))
                        Icon(Icons.Rounded.KeyboardArrowDown, contentDescription = "Switch playlist", tint = WarmCream.copy(alpha = 0.7f), modifier = Modifier.size(18.dp))
                    }

                    IconButton(
                        onClick = { showPacingSheet = true },
                        modifier = Modifier
                            .size(36.dp)
                            .clip(PillRadius)
                            .background(SlotBg)
                            .border(1.dp, HairlineBorder, PillRadius)
                    ) {
                        Icon(Icons.Rounded.Tune, contentDescription = "Pacing", tint = WarmCream, modifier = Modifier.size(17.dp))
                    }
                }

                // Now Playing Readout
                Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        Icon(Icons.Rounded.GraphicEq, contentDescription = null, tint = accent, modifier = Modifier.size(14.dp))
                        Text(
                            text = radioState.breakReasonLabel.ifBlank {
                                if (radioState.mode == RadioMode.MUSIC) "Music break" else "Talk segment"
                            }.lowercase().replaceFirstChar { it.uppercase() },
                            fontFamily = PlusJakartaSans,
                            fontSize = 11.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = accent,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                    }
                    Text(
                        text = radioState.nowPlayingTitle,
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.Bold,
                        color = WarmCream,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                    Text(
                        text = radioState.nowPlayingSubtitle,
                        fontFamily = PlusJakartaSans,
                        fontSize = 13.sp,
                        color = WarmCream.copy(alpha = 0.68f),
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                    Spacer(Modifier.height(4.dp))
                    LinearProgressIndicator(
                        progress = { radioState.segmentProgress },
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(4.dp)
                            .clip(CircleShape),
                        color = accent,
                        trackColor = WarmCream.copy(alpha = 0.14f)
                    )
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Text(
                            text = formatDurationMs(radioState.currentPositionMs),
                            style = MaterialTheme.typography.labelSmall.copy(fontFeatureSettings = "tnum"),
                            color = WarmCream.copy(alpha = 0.65f)
                        )
                        val rightTime = if (radioState.mode == RadioMode.PODCAST && radioState.segmentTargetEndMs > 0L) {
                            "Break at ${formatDurationMs(radioState.segmentTargetEndMs)}"
                        } else {
                            formatDurationMs(radioState.currentDurationMs)
                        }
                        Text(
                            text = rightTime,
                            style = MaterialTheme.typography.labelSmall.copy(fontFeatureSettings = "tnum"),
                            color = WarmCream.copy(alpha = 0.65f)
                        )
                    }
                }

                // Smooth Spotify-Style Transport Row
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    OutlinedButton(
                        onClick = onSwitchNow,
                        modifier = Modifier
                            .weight(1f)
                            .height(48.dp),
                        shape = CircleShape
                    ) {
                        Icon(Icons.Rounded.SwapHoriz, contentDescription = null, tint = WarmCream, modifier = Modifier.size(18.dp))
                        Spacer(Modifier.width(6.dp))
                        Text(
                            text = if (radioState.mode == RadioMode.MUSIC) "Talk" else "Music",
                            fontFamily = PlusJakartaSans,
                            fontWeight = FontWeight.SemiBold,
                            fontSize = 13.sp,
                            color = WarmCream
                        )
                    }

                    Button(
                        onClick = onTogglePlayPause,
                        modifier = Modifier.size(54.dp),
                        shape = CircleShape,
                        contentPadding = PaddingValues(0.dp),
                        colors = ButtonDefaults.buttonColors(
                            containerColor = accent,
                            contentColor = Color(0xFF090D0A)
                        )
                    ) {
                        val showPause = radioState.isOnAir && !radioState.isPaused
                        Icon(
                            imageVector = if (showPause) Icons.Rounded.Pause else Icons.Rounded.PlayArrow,
                            contentDescription = if (showPause) "Pause" else "Resume",
                            modifier = Modifier.size(26.dp)
                        )
                    }

                    OutlinedButton(
                        onClick = if (radioState.mode == RadioMode.MUSIC) onSkipSong else onStop,
                        modifier = Modifier
                            .weight(1f)
                            .height(48.dp),
                        shape = CircleShape
                    ) {
                        Icon(
                            imageVector = if (radioState.mode == RadioMode.MUSIC) Icons.Rounded.SkipNext else Icons.Rounded.Stop,
                            contentDescription = null,
                            tint = if (radioState.mode == RadioMode.MUSIC) WarmCream else RadioTokens.OnAirCrimson,
                            modifier = Modifier.size(18.dp)
                        )
                        Spacer(Modifier.width(6.dp))
                        Text(
                            text = if (radioState.mode == RadioMode.MUSIC) "Next" else "Stop",
                            fontFamily = PlusJakartaSans,
                            fontWeight = FontWeight.SemiBold,
                            fontSize = 13.sp,
                            color = WarmCream
                        )
                    }
                }
            } else {
                // Sleek Standby Picker Deck
                ModernSelectorRow(
                    icon = Icons.AutoMirrored.Rounded.QueueMusic,
                    iconTint = ForestGreen,
                    label = "Playlist",
                    value = selectedPlaylist?.name ?: "Choose a playlist to pair…",
                    isPlaceholder = selectedPlaylist == null,
                    onClick = { showPlaylistSheet = true }
                )

                ModernSelectorRow(
                    icon = Icons.Rounded.Podcasts,
                    iconTint = WarmGold,
                    label = "Episode",
                    value = when {
                        libraryState.loadingEpisodesForShowId == focusedShow.id -> "Loading episodes…"
                        selectedEpisode != null -> selectedEpisode.safeName
                        else -> "No playable episodes"
                    },
                    isPlaceholder = selectedEpisode == null,
                    onClick = {
                        onLoadEpisodes(focusedShow.id)
                        showEpisodeSheet = true
                    }
                )

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    IconButton(
                        onClick = { showPacingSheet = true },
                        modifier = Modifier
                            .size(50.dp)
                            .clip(CircleShape)
                            .background(SlotBg)
                            .border(1.dp, HairlineBorder, CircleShape)
                    ) {
                        Icon(Icons.Rounded.Tune, contentDescription = "Pacing settings", tint = WarmCream)
                    }

                    val ready = selectedPlaylist != null && selectedEpisode != null
                    Button(
                        onClick = {
                            val ep = selectedEpisode ?: return@Button
                            val pl = selectedPlaylist ?: return@Button
                            onTuneChannel(
                                focusedIndex,
                                focusedShow,
                                ep,
                                pl,
                                minPod,
                                maxPod,
                                minSongs,
                                maxSongs,
                                rewindSec,
                                smartChapters,
                                true
                            )
                        },
                        enabled = ready,
                        modifier = Modifier
                            .weight(1f)
                            .height(50.dp),
                        shape = CircleShape,
                        colors = ButtonDefaults.buttonColors(
                            containerColor = WarmCream,
                            contentColor = Color(0xFF090D0A),
                            disabledContainerColor = WarmCream.copy(alpha = 0.14f),
                            disabledContentColor = WarmCream.copy(alpha = 0.45f)
                        )
                    ) {
                        Icon(Icons.Rounded.PlayArrow, contentDescription = null, modifier = Modifier.size(22.dp))
                        Spacer(Modifier.width(6.dp))
                        Text(
                            text = if (ready) "Tune in · $callSign" else "Pick a playlist",
                            fontFamily = PlusJakartaSans,
                            fontWeight = FontWeight.Bold,
                            fontSize = 14.sp
                        )
                    }
                }
            }

            if (radioState.mode == RadioMode.ERROR && !radioState.statusMessage.isNullOrBlank()) {
                Text(
                    text = radioState.statusMessage,
                    fontFamily = PlusJakartaSans,
                    fontSize = 12.sp,
                    color = RadioTokens.OnAirCrimson,
                    maxLines = 2
                )
            }
        }

        // Playlist Picker Sheet
        if (showPlaylistSheet) {
            ModalBottomSheet(
                onDismissRequest = { showPlaylistSheet = false },
                sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
                containerColor = Color(0xFF101612),
                contentColor = WarmCream
            ) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 20.dp)
                        .padding(bottom = 28.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Text(
                        text = "Pair a playlist",
                        style = MaterialTheme.typography.headlineSmall,
                        color = WarmCream
                    )
                    LazyColumn(
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                        modifier = Modifier.height(380.dp)
                    ) {
                        items(playlists, key = { it.id }) { pl ->
                            val previewSign = generateRadioCallSign(focusedShow.name, pl.name)
                            val countStr = if (pl.trackCount > 0) "${pl.trackCount} tracks" else "Shuffled"
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(PillRadius)
                                    .background(SlotBg)
                                    .border(1.dp, HairlineBorder, PillRadius)
                                    .clickable {
                                        pickedPlaylistByShow[focusedShow.id] = pl
                                        showPlaylistSheet = false
                                        if (isFocusedChannelLive && selectedEpisode != null) {
                                            onTuneChannel(
                                                focusedIndex,
                                                focusedShow,
                                                selectedEpisode,
                                                pl,
                                                minPod,
                                                maxPod,
                                                minSongs,
                                                maxSongs,
                                                rewindSec,
                                                smartChapters,
                                                true
                                            )
                                        }
                                    }
                                    .padding(10.dp),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Box(
                                    modifier = Modifier
                                        .size(46.dp)
                                        .clip(RoundedCornerShape(8.dp))
                                        .background(Color(0xFF090D0A)),
                                    contentAlignment = Alignment.Center
                                ) {
                                    if (!pl.imageUrl.isNullOrBlank()) {
                                        AsyncImage(
                                            model = ImageRequest.Builder(context)
                                                .data(pl.imageUrl)
                                                .size(Size.ORIGINAL)
                                                .build(),
                                            contentDescription = null,
                                            contentScale = ContentScale.Crop,
                                            filterQuality = FilterQuality.High,
                                            modifier = Modifier.fillMaxSize()
                                        )
                                    } else {
                                        Icon(Icons.AutoMirrored.Rounded.QueueMusic, contentDescription = null, tint = ForestGreen)
                                    }
                                }
                                Spacer(Modifier.width(12.dp))
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(pl.name, style = MaterialTheme.typography.titleMedium, color = WarmCream, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                    Text("$countStr · $previewSign", style = MaterialTheme.typography.bodyMedium, fontSize = 12.sp, color = WarmCream.copy(alpha = 0.65f))
                                }
                            }
                        }
                    }
                }
            }
        }

        // Episode Picker Sheet
        if (showEpisodeSheet) {
            ModalBottomSheet(
                onDismissRequest = { showEpisodeSheet = false },
                sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
                containerColor = Color(0xFF101612),
                contentColor = WarmCream
            ) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 20.dp)
                        .padding(bottom = 28.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Text(
                        text = if (isFocusedChannelLive) "Switch episode" else "Choose an episode",
                        style = MaterialTheme.typography.headlineSmall,
                        color = WarmCream
                    )
                    LazyColumn(
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                        modifier = Modifier.height(380.dp)
                    ) {
                        items(episodes, key = { it.id }) { ep ->
                            val isCurrent = selectedEpisode?.id == ep.id
                            val resume = ep.resumePoint?.takeIf { it.resumePositionMs > 0L && !it.fullyPlayed }
                                ?.let { " · Resume at ${formatDurationMs(it.resumePositionMs)}" }
                                .orEmpty()
                            Column(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(PillRadius)
                                    .background(if (isCurrent) WarmGold.copy(alpha = 0.16f) else SlotBg)
                                    .border(
                                        1.dp,
                                        if (isCurrent) WarmGold else HairlineBorder,
                                        PillRadius
                                    )
                                    .clickable {
                                        pickedEpisodeByShow[focusedShow.id] = ep
                                        showEpisodeSheet = false
                                        if (isFocusedChannelLive && selectedPlaylist != null) {
                                            onTuneChannel(
                                                focusedIndex,
                                                focusedShow,
                                                ep,
                                                selectedPlaylist,
                                                minPod,
                                                maxPod,
                                                minSongs,
                                                maxSongs,
                                                rewindSec,
                                                smartChapters,
                                                true
                                            )
                                        }
                                    }
                                    .padding(13.dp),
                                verticalArrangement = Arrangement.spacedBy(3.dp)
                            ) {
                                Text(ep.safeName, style = MaterialTheme.typography.titleMedium, color = WarmCream, maxLines = 2, overflow = TextOverflow.Ellipsis)
                                Text(
                                    text = "${ep.safeReleaseDate} · ${formatDurationMs(ep.durationMs)}$resume",
                                    fontFamily = PlusJakartaSans,
                                    fontSize = 12.sp,
                                    color = if (isCurrent) WarmGold else WarmCream.copy(alpha = 0.65f)
                                )
                            }
                        }
                    }
                }
            }
        }

        // Pacing Bottom Sheet
        if (showPacingSheet) {
            ModalBottomSheet(
                onDismissRequest = { showPacingSheet = false },
                sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
                containerColor = Color(0xFF101612),
                contentColor = WarmCream
            ) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 20.dp)
                        .padding(bottom = 32.dp),
                    verticalArrangement = Arrangement.spacedBy(14.dp)
                ) {
                    Text(
                        text = "Station pacing",
                        style = MaterialTheme.typography.headlineSmall,
                        color = WarmCream
                    )

                    CompactSlider("Podcast minimum", "$minPod min", minPod.toFloat(), 1f..20f) {
                        minPod = it.roundToInt()
                        if (maxPod < minPod) maxPod = minPod
                        if (maxPod < minPod) maxPod = minPod
                    }
                    CompactSlider("Podcast maximum", "$maxPod min", maxPod.toFloat(), 2f..30f) {
                        maxPod = it.roundToInt().coerceAtLeast(minPod)
                    }
                    CompactSlider("Minimum songs", "$minSongs", minSongs.toFloat(), 1f..5f) {
                        minSongs = it.roundToInt()
                        if (maxSongs < minSongs) maxSongs = minSongs
                        if (maxSongs < minSongs) maxSongs = minSongs
                    }
                    CompactSlider("Maximum songs", "$maxSongs", maxSongs.toFloat(), 1f..5f) {
                        maxSongs = it.roundToInt().coerceAtLeast(minSongs)
                    }
                    CompactSlider("Rewind on return", "${rewindSec}s", rewindSec.toFloat(), 0f..10f) {
                        rewindSec = it.roundToInt()
                    }

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text("Smart chapter breaks", style = MaterialTheme.typography.titleMedium, color = WarmCream)
                            Text("Break at description or RSS chapters when available", style = MaterialTheme.typography.bodyMedium, color = WarmCream.copy(alpha = 0.65f))
                        }
                        Switch(
                            checked = smartChapters,
                            onCheckedChange = { smartChapters = it },
                            colors = SwitchDefaults.colors(checkedTrackColor = WarmGold)
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun ModernSelectorRow(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    iconTint: Color,
    label: String,
    value: String,
    isPlaceholder: Boolean,
    onClick: () -> Unit
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(PillRadius)
            .background(SlotBg)
            .border(1.dp, HairlineBorder, PillRadius)
            .clickable { onClick() }
            .padding(horizontal = 13.dp, vertical = 11.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Icon(icon, contentDescription = null, tint = iconTint, modifier = Modifier.size(19.dp))
        Spacer(Modifier.width(11.dp))
        Column(modifier = Modifier.weight(1f)) {
            Text(
                text = label,
                fontFamily = PlusJakartaSans,
                fontSize = 11.sp,
                fontWeight = FontWeight.SemiBold,
                color = iconTint
            )
            Text(
                text = value,
                style = MaterialTheme.typography.bodyMedium,
                fontWeight = if (isPlaceholder) FontWeight.Normal else FontWeight.Medium,
                color = if (isPlaceholder) WarmCream.copy(alpha = 0.55f) else WarmCream,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
        }
        Icon(
            imageVector = Icons.Rounded.KeyboardArrowDown,
            contentDescription = null,
            tint = WarmCream.copy(alpha = 0.65f),
            modifier = Modifier.size(20.dp)
        )
    }
}

@Composable
private fun CompactSlider(
    label: String,
    valueText: String,
    value: Float,
    range: ClosedFloatingPointRange<Float>,
    onValueChange: (Float) -> Unit
) {
    Column {
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            Text(label, fontFamily = PlusJakartaSans, fontSize = 13.sp, color = WarmCream.copy(alpha = 0.78f))
            Text(valueText, fontFamily = PlusJakartaSans, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = WarmGold)
        }
        Slider(
            value = value,
            onValueChange = onValueChange,
            valueRange = range,
            colors = SliderDefaults.colors(
                thumbColor = WarmCream,
                activeTrackColor = WarmGold,
                inactiveTrackColor = WarmCream.copy(alpha = 0.16f)
            )
        )
    }
}
