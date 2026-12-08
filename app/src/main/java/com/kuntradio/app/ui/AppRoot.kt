package com.kuntradio.app.ui

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.LinearOutSlowInEasing
import androidx.compose.animation.core.snap
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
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
import com.kuntradio.app.ui.screens.feed.FeedScreen
import com.kuntradio.app.ui.screens.home.HomeScreen
import com.kuntradio.app.ui.screens.home.homeUiState
import com.kuntradio.app.ui.screens.home.rememberAnimationsEnabled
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
 * Unheard new episodes are tagged "NEW" (and listed first) in the tap flow's episode picker, badge
 * their covers and dial stations, and fill the header bell; the bell opens the full-screen
 * "New episodes" feed ([KuntRadioViewModel.showFeed]), drawn above home and the player and below
 * the sheets.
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
    val showPlayer by viewModel.showPlayer.collectAsStateWithLifecycle()
    val playerFromCover by viewModel.playerFromCover.collectAsStateWithLifecycle()
    val selections by viewModel.selections.collectAsStateWithLifecycle()
    val sheet by viewModel.sheet.collectAsStateWithLifecycle()
    val tuning by viewModel.tuning.collectAsStateWithLifecycle()
    val newEpisodes by viewModel.newEpisodes.collectAsStateWithLifecycle()
    val showFeed by viewModel.showFeed.collectAsStateWithLifecycle()
    val unheard = remember(newEpisodes) { newEpisodes.filter { !it.heard } }
    val newEpisodeIds = remember(unheard) { unheard.mapTo(HashSet()) { it.episodeId } }

    val accent = Kf.accentFor(selectedTheme, isSystemInDarkTheme())
    val focusedIndex = browse.coverIndexOf(focusedShowId) ?: 0
    val home = homeUiState(libraryState.copy(shows = browse.covers), stations, radioState, isLoggedIn, focusedIndex, browse.newIndices)
    var coverBounds by remember { mutableStateOf<Rect?>(null) }

    // The 3D scene swings its dial whenever the centred cover moves (user or retune). The same show
    // shifting place (covers reordered when new episodes arrive or are heard) is not a move.
    val dialStep by rememberUpdatedState(onDialStep)
    var lastFocused by remember { mutableStateOf<Int?>(null) }
    var lastFocusedId by remember { mutableStateOf<String?>(null) }
    val centredId = home.items.getOrNull(home.centredIndex)?.id
    LaunchedEffect(home.centredIndex, home.items.size, centredId) {
        val prev = lastFocused
        if (prev != null && home.items.isNotEmpty() && prev != home.centredIndex && centredId != lastFocusedId) {
            dialStep(if (home.centredIndex > prev) 1 else -1)
        }
        lastFocused = home.centredIndex
        lastFocusedId = centredId
    }

    // Leaving the app stops every tuning static (and a tune still waiting for its episodes).
    LifecycleEventEffect(Lifecycle.Event.ON_STOP) { viewModel.onAppStopped() }
    // Coming to the foreground checks for new episodes (throttled to once per 10 min; never notifies).
    LifecycleEventEffect(Lifecycle.Event.ON_START) { viewModel.onAppStarted() }

    // Home fades out while the player opens (its cover flies into the player's artwork). On close it
    // fades back in from the moment the player's close animation starts, over the same 200 ms, so
    // the two cross-fade (F7). Its easing starts fast while the player's starts slow: no frame shows
    // neither. Animations off: both cut.
    // Keyed on showPlayer: resets in the same composition that opens or removes the player, so a
    // quick reopen can never inherit a stale "closing" and leave home visible under it.
    var playerClosing by remember(showPlayer) { mutableStateOf(false) }
    val shown = homeShown(showPlayer, playerClosing)
    val animationsOn = rememberAnimationsEnabled()
    val homeAlpha by animateFloatAsState(
        targetValue = if (shown) 1f else 0f,
        animationSpec = when {
            !animationsOn -> snap()
            shown -> tween(200, easing = LinearOutSlowInEasing)
            else -> tween(320, easing = FastOutSlowInEasing)
        },
        label = "home_alpha"
    )

    Box(Modifier.fillMaxSize()) {
        Box(
            Modifier
                .fillMaxSize()
                .graphicsLayer { alpha = homeAlpha }
                // Hidden from TalkBack while the player covers it.
                .then(if (showPlayer || showFeed) Modifier.clearAndSetSemantics {} else Modifier)
        ) {
            HomeScreen(
                state = home,
                accent = accent,
                onCentredIndexChange = viewModel::setFocusedIndex,
                onTuneIn = viewModel::tuneIn,
                onRefresh = viewModel::refreshProfileAndLibrary,
                onOpenSettings = onOpenSettings,
                onOpenPlayer = { viewModel.openPlayer(fromCover = false) },
                onTogglePlayPause = viewModel::togglePlayPause,
                onConnect = { if (viewModel.connect(context) == ConnectAction.OPEN_SETTINGS) onOpenSettings() },
                onCentreCoverBounds = { coverBounds = it },
                onStationOptions = viewModel::openStationOptions,
                newCount = unheard.size,
                onOpenFeed = viewModel::openFeed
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
                onOpenSettings = onOpenSettings,
                onClosing = { playerClosing = true },
                newStationIndices = browse.newIndices
            )
        }

        // The "New episodes" feed: same motion as Settings (open 240 ms ease-out, close 150 ms).
        AnimatedVisibility(
            visible = showFeed,
            enter = fadeIn(tween(240, easing = FastOutSlowInEasing)) +
                slideInVertically(tween(240, easing = FastOutSlowInEasing)) { it / 18 },
            exit = fadeOut(tween(150)) +
                slideOutVertically(tween(150)) { it / 20 }
        ) {
            // Registered after the player's, so Back closes the feed first.
            BackHandler(enabled = showFeed) { viewModel.closeFeed() }
            // Takes every touch the feed's own controls do not (nothing reaches home underneath).
            Box(
                Modifier
                    .fillMaxSize()
                    .pointerInput(Unit) {
                        awaitPointerEventScope {
                            while (true) awaitPointerEvent().changes.forEach { it.consume() }
                        }
                    }
            )
            FeedScreen(
                items = newEpisodes,
                accent = accent,
                onPick = viewModel::openFeedEpisode,
                onBack = viewModel::closeFeed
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
                        val tapFlow = req.origin == SheetOrigin.TUNE_IN
                        EpisodeSheet(
                            episodes = episodes.orEmpty(),
                            // Tap flow: nothing marked (a fresh choice). Otherwise the episode on air
                            // (the engine may have moved on), else this show's choice.
                            currentEpisodeId = if (tapFlow) null else live?.episodeId
                                ?: selectedEpisode(selections.episodes[showId], saved, episodes.orEmpty())?.id,
                            today = today,
                            accent = accent,
                            onPick = { viewModel.pickEpisode(req, it) },
                            onDismiss = { viewModel.dismissSheet(req) },
                            isLoading = episodes == null && libraryState.loadingEpisodesForShowId == showId,
                            title = if (live != null) "Switch episode" else "Choose an episode",
                            newEpisodeIds = if (tapFlow) newEpisodeIds else emptySet()
                        )
                    }
                    SheetKind.PLAYLISTS -> PlaylistSheet(
                        // The saved playlist is listed (first) even when the library list lacks it.
                        playlists = playlistsForPicker(libraryState.playlists, saved),
                        currentPlaylistId = selections.playlists[showId]?.id ?: live?.playlistId ?: saved?.playlistId,
                        accent = accent,
                        onPick = { viewModel.pickPlaylist(req, it) },
                        onDismiss = { viewModel.dismissSheet(req) },
                        // A saved station keeps its call sign whatever the playlist; a new one previews it.
                        callSignFor = if (saved != null) null else { pl ->
                            stationCallSign(null, generateRadioCallSign(showName, pl.name), stations.map { it.name })
                        },
                        title = if (req.origin == SheetOrigin.TUNE_IN) "Choose a playlist" else "Pair a playlist"
                    )
                    SheetKind.PACING -> PacingSheet(
                        values = pacing,
                        accent = accent,
                        onChange = { viewModel.setPacing(showId, it) },
                        onDismiss = { viewModel.dismissSheet(req) }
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
                            onDismiss = { viewModel.dismissSheet(req) }
                        )
                    }
                }
            }
        }
    }
}
