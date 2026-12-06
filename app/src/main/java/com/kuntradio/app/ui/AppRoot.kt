package com.kuntradio.app.ui

import androidx.activity.compose.BackHandler
import androidx.compose.animation.core.FastOutLinearInEasing
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.kuntradio.app.data.StationEntity
import com.kuntradio.app.radio.RadioUiState
import com.kuntradio.app.ui.design.Kf
import com.kuntradio.app.ui.screens.home.HomeScreen
import com.kuntradio.app.ui.screens.home.homeUiState
import com.kuntradio.app.ui.screens.player.PlayerScreen
import com.kuntradio.app.ui.screens.player.playerUiState
import com.kuntradio.app.ui.screens.player.previewPending
import com.kuntradio.app.ui.screens.sheets.EpisodeSheet
import com.kuntradio.app.ui.screens.sheets.PacingSheet
import com.kuntradio.app.ui.screens.sheets.PlaylistSheet
import com.kuntradio.app.ui.screens.sheets.StationOptionsSheet
import java.time.LocalDate

/**
 * Screen routing: the Cover Flow home is always composed; the tuner player sits on top while
 * [KuntRadioViewModel.showPlayer] is set, and the episode / playlist / pacing sheets on top of both.
 * Settings stays in MainActivity (it draws above all of this).
 *
 * [onDialStep] gets +1/-1 each time the centred cover moves (the 3D scene's dial swipe, as before).
 */
@Composable
fun AppRoot(
    viewModel: KuntRadioViewModel,
    radioState: RadioUiState,
    stations: List<StationEntity>,
    libraryState: LibraryUiState,
    isLoggedIn: Boolean,
    selectedTheme: String,
    onOpenSettings: () -> Unit,
    onDialStep: (Int) -> Unit
) {
    val context = LocalContext.current
    val browse by viewModel.browse.collectAsStateWithLifecycle()
    val focusedShowId by viewModel.focusedShowId.collectAsStateWithLifecycle()
    val scanning by viewModel.scanning.collectAsStateWithLifecycle()
    val showPlayer by viewModel.showPlayer.collectAsStateWithLifecycle()
    val playerFromCover by viewModel.playerFromCover.collectAsStateWithLifecycle()
    val selections by viewModel.selections.collectAsStateWithLifecycle()
    val sheet by viewModel.sheet.collectAsStateWithLifecycle()
    val tuning by viewModel.tuning.collectAsStateWithLifecycle()

    val accent = Kf.accentFor(selectedTheme)
    val focusedIndex = browse.coverIndexOf(focusedShowId) ?: 0
    val home = homeUiState(libraryState.copy(shows = browse.covers), stations, radioState, isLoggedIn, focusedIndex, scanning)
    var coverBounds by remember { mutableStateOf<Rect?>(null) }

    // The 3D scene swings its dial whenever the centred cover moves (user, scan or retune).
    val dialStep by rememberUpdatedState(onDialStep)
    var lastFocused by remember { mutableStateOf<Int?>(null) }
    LaunchedEffect(home.centredIndex, home.items.size) {
        val prev = lastFocused
        if (prev != null && home.items.isNotEmpty() && prev != home.centredIndex) {
            dialStep(if (home.centredIndex > prev) 1 else -1)
        }
        lastFocused = home.centredIndex
    }

    // Scan: Back means "stay" too; leaving the app stops scanning on the station that plays.
    BackHandler(enabled = scanning) { viewModel.stopScan() }
    LifecycleEventEffect(Lifecycle.Event.ON_STOP) { viewModel.onAppStopped() }

    // Home fades out while the player is up (its cover flies into the player's artwork), back after.
    val homeAlpha by animateFloatAsState(
        targetValue = if (showPlayer) 0f else 1f,
        animationSpec = if (showPlayer) tween(320, easing = FastOutSlowInEasing) else tween(200, easing = FastOutLinearInEasing),
        label = "home_alpha"
    )

    Box(Modifier.fillMaxSize()) {
        Box(
            Modifier
                .fillMaxSize()
                .graphicsLayer { alpha = homeAlpha }
                // Hidden from TalkBack while the player covers it.
                .then(if (showPlayer) Modifier.clearAndSetSemantics {} else Modifier)
        ) {
            HomeScreen(
                state = home,
                accent = accent,
                onCentredIndexChange = viewModel::setFocusedIndex,
                onTuneIn = viewModel::tuneIn,
                onScan = { if (scanning) viewModel.stopScan() else viewModel.startScan() },
                onRefresh = viewModel::refreshProfileAndLibrary,
                onOpenSettings = onOpenSettings,
                onOpenPlayer = { viewModel.openPlayer(fromCover = false) },
                onTogglePlayPause = viewModel::togglePlayPause,
                onConnect = { if (viewModel.connect(context) == ConnectAction.OPEN_SETTINGS) onOpenSettings() },
                onCentreCoverBounds = { coverBounds = it },
                onStationOptions = viewModel::openStationOptions
            )
        }

        if (showPlayer) {
            // The player's root does not consume touches: this layer stops taps and swipes on its
            // empty areas from reaching the cover flow underneath.
            Box(
                Modifier
                    .fillMaxSize()
                    .pointerInput(Unit) {
                        awaitPointerEventScope {
                            while (true) awaitPointerEvent().changes.forEach { it.consume() }
                        }
                    }
            )
            val active = radioState.activeStation
            // While a tune-in is starting, the player shows that show (not the previous station).
            val pendingTune = tuning?.takeIf { previewPending(it, radioState) }
            PlayerScreen(
                state = playerUiState(radioState, active, pendingTune),
                accent = accent,
                dial = browse.dial,
                // The dial follows the engine (not the preview): its pending settle and the dial
                // static last until the engine has actually tuned (Task 7 catch-up rule).
                tunedIndex = browse.coverIndexOf(active?.showId) ?: -1,
                coverStartBounds = if (playerFromCover) coverBounds else null,
                // Removed from composition here, so a closed player can never swallow Back.
                onClose = viewModel::closePlayer,
                onSwitch = viewModel::switchNow,
                onTogglePlayPause = viewModel::togglePlayPause,
                onSkip = viewModel::skip,
                onSignOff = viewModel::stopBroadcast,
                onRetune = viewModel::retuneToStation,
                onDialDragging = viewModel::onDialDragging,
                onOpenEpisodes = { viewModel.openSheetForActive(SheetKind.EPISODES) },
                onOpenPlaylists = { viewModel.openSheetForActive(SheetKind.PLAYLISTS) },
                onOpenPacing = { viewModel.openSheetForActive(SheetKind.PACING) },
                onOpenSettings = onOpenSettings
            )
        }

        sheet?.let { req ->
            val showId = req.showId
            val saved = stations.firstOrNull { it.showId == showId }
            // The station on air, only for sheets the player opened (options target the cover's show).
            val live = radioState.activeStation?.takeIf { it.showId == showId && req.origin == SheetOrigin.PLAYER }
            val showName = libraryState.shows.firstOrNull { it.id == showId }?.name ?: saved?.showName ?: ""
            val pacing = pacingFor(selections.pacing[showId], saved)
            key(req) {
                when (req.kind) {
                    SheetKind.EPISODES -> {
                        val episodes = libraryState.episodesByShow[showId]
                        val today = remember { LocalDate.now() }
                        EpisodeSheet(
                            episodes = episodes.orEmpty(),
                            // The episode on air (the engine may have moved on), else this show's choice.
                            currentEpisodeId = live?.episodeId
                                ?: selectedEpisode(selections.episodes[showId], saved, episodes.orEmpty())?.id,
                            today = today,
                            accent = accent,
                            onPick = { viewModel.pickEpisode(req, it) },
                            onDismiss = viewModel::dismissSheet,
                            isLoading = episodes == null && libraryState.loadingEpisodesForShowId == showId,
                            title = if (live != null) "Switch episode" else "Choose an episode"
                        )
                    }
                    SheetKind.PLAYLISTS -> PlaylistSheet(
                        playlists = libraryState.playlists,
                        currentPlaylistId = selections.playlists[showId]?.id ?: live?.playlistId ?: saved?.playlistId,
                        accent = accent,
                        onPick = { viewModel.pickPlaylist(req, it) },
                        onDismiss = viewModel::dismissSheet,
                        showName = showName
                    )
                    SheetKind.PACING -> PacingSheet(
                        values = pacing,
                        accent = accent,
                        onChange = { viewModel.setPacing(showId, it) },
                        onDismiss = viewModel::dismissSheet
                    )
                    SheetKind.OPTIONS -> {
                        val summary = optionsSummary(selections.episodes[showId], selections.playlists[showId], pacing, saved)
                        StationOptionsSheet(
                            showName = showName,
                            episodeLine = summary.episode,
                            playlistLine = summary.playlist,
                            pacingLine = summary.pacing,
                            accent = accent,
                            onEpisode = { viewModel.openOptionsSheet(SheetKind.EPISODES, showId) },
                            onPlaylist = { viewModel.openOptionsSheet(SheetKind.PLAYLISTS, showId) },
                            onPacing = { viewModel.openOptionsSheet(SheetKind.PACING, showId) },
                            onTuneIn = { viewModel.tuneFromOptions(showId) },
                            onDismiss = viewModel::dismissSheet
                        )
                    }
                }
            }
        }
    }
}
