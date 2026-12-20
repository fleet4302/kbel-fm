package com.kuntradio.app.ui

import android.app.Application
import android.content.Context
import android.net.Uri
import android.os.SystemClock
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.viewModelScope
import com.kuntradio.app.KuntRadioApp
import com.kuntradio.app.data.StationEntity
import com.kuntradio.app.data.NewEpisode
import com.kuntradio.app.data.activeNew
import com.kuntradio.app.data.showsGainingEntries
import com.kuntradio.app.ui.screens.feed.episodeFromNew
import kotlinx.coroutines.ensureActive
import com.kuntradio.app.ui.screens.feed.newCoverIndices
import java.time.LocalDate
import com.kuntradio.app.episodes.shouldRunOpenCheck
import com.kuntradio.app.radio.RadioMode
import com.kuntradio.app.radio.RadioPlaybackService
import com.kuntradio.app.radio.fx.FxGate
import com.kuntradio.app.spotify.SpotifyEpisode
import com.kuntradio.app.spotify.SpotifyPlaylist
import com.kuntradio.app.spotify.SpotifyShow
import com.kuntradio.app.ui.design.DialStation
import com.kuntradio.app.ui.design.SkipMeaning
import com.kuntradio.app.ui.design.skipMeaning
import com.kuntradio.app.ui.screens.settings.radioSoundsMutedHint
import com.kuntradio.app.ui.screens.player.TuningPreview
import com.kuntradio.app.ui.screens.player.previewPending
import com.kuntradio.app.ui.screens.sheets.PacingValues
import com.kuntradio.app.ui.screens.sheets.clampPacing
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.Job
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.receiveAsFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull

data class LibraryUiState(
    val isLoading: Boolean = false,
    val shows: List<SpotifyShow> = emptyList(),
    val episodesByShow: Map<String, List<SpotifyEpisode>> = emptyMap(),
    val loadingEpisodesForShowId: String? = null,
    val playlists: List<SpotifyPlaylist> = emptyList(),
    val error: String? = null
)

sealed interface UiEvent {
    data class Toast(val message: String) : UiEvent
    /** A notification's episode is opening: the Settings overlay (which covers sheets) closes. */
    data object CloseSettings : UiEvent
}

private val CALL_SIGN_STOP_WORDS = setOf(
    "the", "a", "an", "and", "or", "of", "in", "on", "to", "for", "with",
    "at", "by", "from", "podcast", "show", "radio", "playlist"
)

fun initialsFromTitle(title: String, maxChars: Int = 3): String {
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

fun generateRadioCallSign(showName: String, playlistName: String): String {
    val podPart = initialsFromTitle(showName, maxChars = 3)
    val plPart = initialsFromTitle(playlistName, maxChars = 3)
    return (podPart + plPart).ifBlank { "KBEL" }
}

fun frequencyForIndex(index: Int): String {
    val freq = 88.5 + (index * 1.6) % 19.2
    return String.format("%.1f FM", freq)
}

/**
 * The browser's stations: [covers] are the followed shows in dial order ([coverOrder]), shows with
 * an unheard new episode first ([newFirstOrder]);
 * [libraryIndex] maps a cover back to its library position (used for a new station's frequency);
 * [dial] holds the covers that are stations, indexed by cover.
 */
data class Browse(
    val covers: List<SpotifyShow> = emptyList(),
    val libraryIndex: List<Int> = emptyList(),
    val dial: List<DialStation> = emptyList(),
    /** Cover indices of shows with an unheard new episode (badge on the cover, dot on the dial). */
    val newIndices: Set<Int> = emptySet()
) {
    fun coverIndexOf(showId: String?): Int? =
        showId?.let { id -> covers.indexOfFirst { it.id == id }.takeIf { it >= 0 } }
}

/** This session's per-show choices (the state XmbHomeScreen used to hold). */
data class Selections(
    val episodes: Map<String, SpotifyEpisode> = emptyMap(),
    val playlists: Map<String, SpotifyPlaylist> = emptyMap(),
    val pacing: Map<String, PacingValues> = emptyMap()
)


/** How long a retune may take before the tuning static and the tuning preview stop waiting for it. */
private const val TUNE_WAIT_MS = 8_000L
/** How long tune-in waits for a show's episode list. */
private const val EPISODES_WAIT_MS = 15_000L
/** How long a notification's episode link waits for the library and the episode list (cold start). */
private const val EPISODE_LINK_WAIT_MS = 20_000L

class KuntRadioViewModel(application: Application, private val savedState: SavedStateHandle) : AndroidViewModel(application) {
    private val app = application as KuntRadioApp

    val authState = app.authManager.authState
    val remoteState = app.remoteController.connectionState
    val radioState = app.radioEngine.state
    val updateState = app.appUpdater.updateState
    val selectedTheme = app.settingsStore.selectedTheme
    val acceleratedCycle = app.settingsStore.acceleratedCycle
    val introFeedbackEnabled = app.settingsStore.introFeedbackEnabled
    val sweepersEnabled = app.settingsStore.sweepersEnabled
    val newEpisodeAlerts = app.settingsStore.newEpisodeAlerts

    val stations: StateFlow<List<StationEntity>> = app.database.stationDao()
        .observeStations()
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptyList())

    private val _libraryState = MutableStateFlow(LibraryUiState())
    val libraryState: StateFlow<LibraryUiState> = _libraryState.asStateFlow()

    /**
     * New-episode entries inside the 14-day window (heard ones included), newest first. "Today" and
     * "now" are read when the store or the library changes (the library refreshes on app open).
     */
    val newEpisodes: StateFlow<List<NewEpisode>> = combine(app.newEpisodeStore.state, _libraryState) { st, _ ->
        activeNew(st, LocalDate.now(), System.currentTimeMillis())
    }.stateIn(viewModelScope, SharingStarted.Eagerly, emptyList())

    /** Navigation: the full-screen "New episodes" feed is shown over home. */
    val showFeed: StateFlow<Boolean> = savedState.getStateFlow(KEY_FEED, false)

    /**
     * Covers in dial order with shows that have an unheard new episode moved to the front
     * ([newFirstOrder]); recomputed when the library, the saved stations or the new episodes change.
     */
    val browse: StateFlow<Browse> = combine(_libraryState, stations, newEpisodes) { lib, sts, fresh ->
        val savedByShow = sts.groupBy { it.showId }.mapValues { it.value.first() }
        val newShowIds = fresh.filter { !it.heard }.mapTo(HashSet()) { it.showId }
        val order = newFirstOrder(
            coverOrder(
                lib.shows.map { savedByShow[it.id]?.frequencyLabel },
                lib.shows.map { savedByShow[it.id]?.id },
                sts.map { it.frequencyLabel }
            ),
            lib.shows.map { it.id },
            newShowIds
        )
        val covers = order.map { lib.shows[it] }
        Browse(covers, order, coverDial(covers.map { savedByShow[it.id]?.frequencyLabel }), newCoverIndices(covers, newShowIds))
    }.stateIn(viewModelScope, SharingStarted.Eagerly, Browse())

    /** The centred cover's show (survives rotation and process recreation). */
    val focusedShowId: StateFlow<String?> = savedState.getStateFlow(KEY_FOCUSED, null)
    /** Navigation: the tuner player is shown over the home screen. */
    val showPlayer: StateFlow<Boolean> = savedState.getStateFlow(KEY_PLAYER, false)
    private val _playerFromCover = MutableStateFlow(false)
    /** True when the player was opened by tuning in from a cover (it flies out of the cover). */
    val playerFromCover: StateFlow<Boolean> = _playerFromCover.asStateFlow()

    private val _selections = MutableStateFlow(Selections())
    val selections: StateFlow<Selections> = _selections.asStateFlow()
    private val _sheet = MutableStateFlow<SheetRequest?>(null)
    val sheet: StateFlow<SheetRequest?> = _sheet.asStateFlow()
    private val episodeJobs = mutableMapOf<String, Job>()
    private var retuneStaticJob: Job? = null
    private var retuneStaticToken = 0
    private var lastDialMhz: Float? = null
    /** Elapsed time of the last non-null dial report while dial static runs (watchdog); null = none. */
    private var lastDialReportMs: Long? = null
    private var dialWatchdog: Job? = null
    /** The single user tune in flight (a new one replaces it). */
    private var tuneJob: Job? = null
    private var tuneJobShowId: String? = null
    /** True once the user tune in flight has reached saveAndStart (it then runs to the end). */
    private var tuneJobCommitted = false

    private val _tuning = MutableStateFlow<TuningPreview?>(null)
    /** The show a user tune-in is starting, until the engine's active station is that show (M2). */
    val tuning: StateFlow<TuningPreview?> = _tuning.asStateFlow()
    private var tuningTimeout: Job? = null

    private val _events = Channel<UiEvent>(Channel.BUFFERED)
    val events = _events.receiveAsFlow()

    val sha1Fingerprint: String by lazy { app.authManager.getAppSha1Fingerprint() }

    /** Elapsed time of the last app-open new-episode check (null = none yet this VM). */
    private var lastOpenCheckMs: Long? = null
    private var openCheckJob: Job? = null
    /** The notification deep link waiting for the library (a newer one replaces it). */
    private var episodeLinkJob: Job? = null

    init {
        if (authState.value.isLoggedIn) {
            refreshProfileAndLibrary()
            autoConnectRemoteSilently()
        }
        // A new process has no station on air: do not reopen an empty player saved before it died.
        if (radioState.value.activeStation == null) savedState[KEY_PLAYER] = false
        viewModelScope.launch {
            var lastShow = radioState.value.activeStation?.showId
            var lastHandover = radioState.value.isHandover
            radioState.collect { st ->
                // Follow station changes from the headset, never position ticks while browsing.
                val show = st.activeStation?.showId
                if (show != lastShow && show != null && _tuning.value == null &&
                    browse.value.coverIndexOf(show) != null) savedState[KEY_FOCUSED] = show
                lastShow = show
                // The engine caught up with the tune-in preview: the player shows the engine's state again.
                if (_tuning.value != null && !previewPending(_tuning.value, st)) clearTuning(_tuning.value)
                // A handover gap owns the sound: the tuning static stops (the next dial report restarts it).
                if (st.isHandover && !lastHandover) app.radioFx.stopStatic()
                lastHandover = st.isHandover
            }
        }
        // A check (app-open or the hourly job) found episodes: those shows' cached lists are stale.
        viewModelScope.launch {
            var prev = app.newEpisodeStore.state.value
            app.newEpisodeStore.state.collect { next ->
                val gained = showsGainingEntries(prev, next)
                prev = next
                if (gained.isNotEmpty()) dropEpisodeCache(gained)
            }
        }
    }

    private fun autoConnectRemoteSilently() {
        viewModelScope.launch {
            runCatching { app.remoteController.ensureConnected() }
        }
    }

    fun saveClientId(clientId: String) {
        app.authManager.saveClientId(clientId)
    }

    fun startSpotifyLogin(activityContext: Context) {
        app.authManager.startLogin(activityContext)
    }

    fun handleAuthRedirect(uri: Uri) {
        viewModelScope.launch {
            val res = app.authManager.handleAuthCallback(uri)
            if (res.isSuccess) {
                _events.send(UiEvent.Toast("Spotify connected"))
                refreshProfileAndLibrary()
                autoConnectRemoteSilently()
            } else {
                _events.send(UiEvent.Toast(res.exceptionOrNull()?.message ?: "Login failed"))
            }
        }
    }

    fun logoutSpotify() {
        refreshJob?.cancel()
        episodeJobs.values.toList().forEach { it.cancel() }
        episodeJobs.clear()
        tuneJob?.cancel()
        _sheet.value = null
        closePlayer()
        stopDialStatic()
        RadioPlaybackService.stop(app)
        app.remoteController.disconnect()
        app.authManager.logout()
        _libraryState.value = LibraryUiState()
        // This session's picks belong to the account that signed out
        _selections.value = Selections()
        clearTuning(_tuning.value)
        // New-episode state belongs to that account too (disk write: off the main thread)
        episodeLinkJob?.cancel()
        episodeLinkJob = null
        openCheckJob?.cancel()
        openCheckJob = null
        lastOpenCheckMs = null
        // The tap flow's pick belongs to that account too
        tapFlowPick = null
        tunedFromSheet = null
        pickRefetchedShows.clear()

    }

    fun reconnectRemote() {
        viewModelScope.launch {
            val res = app.remoteController.ensureConnected()
            if (res.isSuccess) {
                _events.send(UiEvent.Toast("Spotify App Remote locked"))
            } else {
                _events.send(UiEvent.Toast(res.exceptionOrNull()?.message ?: "App Remote failed"))
            }
        }
    }

    private var refreshJob: kotlinx.coroutines.Job? = null

    fun refreshProfileAndLibrary() {
        refreshJob?.cancel()
        refreshJob = viewModelScope.launch {
            _libraryState.value = _libraryState.value.copy(isLoading = true, error = null)

            app.webApi.getUserProfile().onSuccess { profile ->
                ensureActive()
                app.authManager.updateProfile(
                    displayName = profile.displayName ?: profile.id,
                    isPremium = profile.product.equals("premium", ignoreCase = true)
                )
            }

            ensureActive()
            val showsRes = app.webApi.getSavedShows()
            ensureActive()
            if (!authState.value.isLoggedIn) return@launch
            showsRes.onSuccess { shows -> app.radioEngine.updateFollowedShows(shows.map { it.id }.toSet()) }
            val playlistsRes = app.webApi.getUserPlaylists()
            ensureActive()
            if (!authState.value.isLoggedIn) return@launch

            val err = showsRes.exceptionOrNull()?.message ?: playlistsRes.exceptionOrNull()?.message
            val loadedShows = showsRes.getOrDefault(_libraryState.value.shows)
            _libraryState.value = _libraryState.value.copy(
                isLoading = false,
                shows = loadedShows,
                playlists = playlistsRes.getOrDefault(_libraryState.value.playlists),
                error = err
            )
            // Preload episodes for the first show immediately
            loadedShows.firstOrNull()?.let { loadEpisodesForShow(it.id) }
            // App-open new-episode check once the shows are in (also on pull-to-refresh and login)
            if (showsRes.isSuccess) runOpenCheck()
        }
    }

    /** Foreground (ON_START): a new-episode check, at most once per 10 min. */
    fun onAppStarted() {
        if (!authState.value.isLoggedIn) return
        // A library load in flight (cold start, pull-to-refresh) runs its own check when it lands.
        if (_libraryState.value.isLoading) return
        val last = lastOpenCheckMs
        if (last != null && !shouldRunOpenCheck(last, SystemClock.elapsedRealtime())) return
        runOpenCheck()
    }

    /** Runs the shared checker; never notifies (only the background job does). */
    private fun runOpenCheck() {
        if (openCheckJob?.isActive == true) return
        lastOpenCheckMs = SystemClock.elapsedRealtime()
        openCheckJob = viewModelScope.launch {
            try {
                app.newEpisodeChecker.check()
            } catch (c: CancellationException) {
                throw c
            } catch (_: Throwable) {
                // Best effort: the next foreground or the hourly job tries again
            }
        }
    }

    /**
     * Drops [showIds]' cached episode lists so pickers refetch them; a list on screen (open sheet or
     * centred cover) reloads now.
     */
    private fun dropEpisodeCache(showIds: Set<String>) {
        val lib = _libraryState.value
        if (showIds.none { lib.episodesByShow.containsKey(it) }) return
        _libraryState.value = lib.copy(episodesByShow = lib.episodesByShow - showIds)
        val visible = setOfNotNull(_sheet.value?.showId, focusedShowId.value)
        showIds.filter { it in visible }.forEach { ensureEpisodes(it) }
    }

    /**
     * A new-episode notification was tapped. Waits (up to [EPISODE_LINK_WAIT_MS]) for the library to
     * hold the show and for its episodes, refetching the list once when the episode is not in the
     * cached one, then opens the tap flow at the playlist step with that episode picked.
     */
    fun openEpisodeLink(showId: String, episodeId: String) {
        episodeLinkJob?.cancel()
        episodeLinkJob = viewModelScope.launch {
            val episode = withTimeoutOrNull(EPISODE_LINK_WAIT_MS) {
                _libraryState.first { lib -> lib.shows.any { it.id == showId } }
                ensureEpisodes(showId)?.join()
                _libraryState.value.episodesByShow[showId]?.firstOrNull { it.id == episodeId }
                    ?: run {
                        // Not in the cached list (cached before the episode came out): fetch it again once
                        _libraryState.value = _libraryState.value.let { it.copy(episodesByShow = it.episodesByShow - showId) }
                        ensureEpisodes(showId)?.join()
                        _libraryState.value.episodesByShow[showId]?.firstOrNull { it.id == episodeId }
                    }
            }
            if (episode == null) {
                _events.send(UiEvent.Toast("That episode isn't available"))
                return@launch
            }
            _events.send(UiEvent.CloseSettings)
            openTuneFlow(showId, episode)
        }
    }

    fun loadEpisodesForShow(showId: String) {
        ensureEpisodes(showId)
    }

    /** Starts loading [showId]'s episodes unless loaded; returns the running load (null if loaded). */
    private fun ensureEpisodes(showId: String): Job? {
        if (_libraryState.value.episodesByShow.containsKey(showId)) return null
        episodeJobs[showId]?.takeIf { it.isActive }?.let { return it }
        return viewModelScope.launch {
            _libraryState.value = _libraryState.value.copy(loadingEpisodesForShowId = showId)
            app.webApi.getShowEpisodes(showId).onSuccess { eps ->
                ensureActive()
                _libraryState.value = _libraryState.value.copy(
                    loadingEpisodesForShowId = null,
                    episodesByShow = _libraryState.value.episodesByShow + (showId to eps)
                )
            }.onFailure { err ->
                ensureActive()
                _libraryState.value = _libraryState.value.copy(
                    loadingEpisodesForShowId = null,
                    error = err.message
                )
            }
        }.also { episodeJobs[showId] = it }
    }

    /**
     * Today's saveAndTuneChannel: saves (or updates) the show's station with this episode, playlist
     * and pacing, then starts it. Returns the station id, or null after a toast on failure.
     */
    private suspend fun saveAndStart(
        libraryIndex: Int,
        show: SpotifyShow,
        episode: SpotifyEpisode,
        playlist: SpotifyPlaylist,
        pacing: PacingValues
    ): Long? {
        return try {
            // Whole-row write: wait for the one-time migrations, then read the rows fresh from the
            // database (the stations flow may not have re-emitted yet), so migrated labels and
            // pacing are never written back with stale values (review fix 1).
            app.migrationsDone.await()
            val all = app.database.stationDao().allById()
            val existing = all.firstOrNull { it.showId == show.id }
            // Frequency and call sign are fixed at creation: a playlist change keeps both (F2); a new
            // station's sign never repeats another station's (F6).
            val callSign = stationCallSign(
                existing?.name,
                generateRadioCallSign(show.name, playlist.name),
                all.filter { it.showId != show.id }.map { it.name }
            )
            // A new station never shares a frequency with a saved one (same rule as the cover order)
            val freq = existing?.frequencyLabel
                ?: predictedFrequencyLabel(libraryIndex, all.map { it.frequencyLabel })
            // This session's pacing pick, else the fresh row's (the plan may hold a pre-migration copy).
            val p = clampPacing(_selections.value.pacing[show.id] ?: existing?.let { pacingFor(null, it) } ?: pacing)

            val initialPos = when {
                existing != null && existing.episodeId == episode.id && existing.lastPodcastPositionMs > 0L ->
                    existing.lastPodcastPositionMs
                episode.resumePoint != null && !episode.resumePoint.fullyPlayed ->
                    episode.resumePoint.resumePositionMs
                else -> 0L
            }

            val entity = StationEntity(
                id = existing?.id ?: 0L,
                name = callSign,
                frequencyLabel = freq,
                showId = show.id,
                showUri = show.uri,
                showName = show.name,
                showImageUrl = show.imageUrl,
                episodeId = episode.id,
                episodeUri = episode.uri,
                episodeName = episode.safeName,
                episodeDescription = episode.safeDescription,
                episodeDurationMs = episode.durationMs,
                episodeImageUrl = episode.imageUrl,
                playlistId = playlist.id,
                playlistUri = playlist.uri,
                playlistName = playlist.name,
                playlistImageUrl = playlist.imageUrl,
                minPodcastMinutes = p.minPod.coerceIn(1, 30),
                maxPodcastMinutes = p.maxPod.coerceIn(p.minPod, 45),
                minSongsPerBreak = p.minSongs.coerceIn(1, 5),
                maxSongsPerBreak = p.maxSongs.coerceIn(p.minSongs, 6),
                rewindSeconds = p.rewindSec.coerceIn(0, 15),
                useSmartChapters = p.smartChapters,
                lastPodcastPositionMs = initialPos,
                lastPlayedAtMs = System.currentTimeMillis(),
                createdAtMs = existing?.createdAtMs ?: System.currentTimeMillis()
            )
            val id = app.database.stationDao().insert(entity)
            RadioPlaybackService.startStation(app, id)
            id
        } catch (c: CancellationException) {
            throw c   // a replaced tune or a "stay": not a failure, no toast
        } catch (t: Throwable) {
            _events.send(UiEvent.Toast("Couldn't start station: ${t.message ?: t.javaClass.simpleName}"))
            null
        }
    }

    /* ---------- Browse, tune-in, retune (home and player wiring) ---------- */

    private fun savedStation(showId: String): StationEntity? = stations.value.firstOrNull { it.showId == showId }

    /** True when [showId] is the active station and the radio is tuned to it (today's "live" rule). */
    private fun isLive(showId: String): Boolean {
        val st = radioState.value
        return st.activeStation?.showId == showId &&
            (st.isOnAir || st.mode == RadioMode.PAUSED || st.mode == RadioMode.LOADING)
    }

    private fun showById(showId: String): SpotifyShow? = _libraryState.value.shows.firstOrNull { it.id == showId }

    /** The Cover Flow centred another cover: remember it and preload its episodes (as today's pager did). */
    fun setFocusedIndex(coverIndex: Int) {
        val show = browse.value.covers.getOrNull(coverIndex) ?: return
        savedState[KEY_FOCUSED] = show.id
        loadEpisodesForShow(show.id)
    }

    /**
     * Tap on the centre cover. The station on air: open the player. Any other show: the tap flow
     * ([openTuneFlow]) - choose an episode, then a playlist (saved one marked); the playlist pick
     * tunes in (pickPlaylist, TUNE_IN), a dismiss at either step tunes nothing.
     */
    fun tuneIn(showIndex: Int) {
        val show = browse.value.covers.getOrNull(showIndex) ?: return
        setFocusedIndex(showIndex)
        val st = radioState.value
        when (coverTapAction(st.mode, st.activeStation?.showId, show.id)) {
            CoverTapAction.OPEN_PLAYER -> {
                cancelUserTuneIfOpeningLive(show.id)
                openPlayer(fromCover = true)
            }
            CoverTapAction.OPEN_PICKER -> openTuneFlow(show.id)
        }
    }

    /** The episode the tap flow stored (showId to episode); dropped again if the flow is abandoned. */
    private var tapFlowPick: Pair<String, SpotifyEpisode>? = null

    /** The TUNE_IN playlist sheet whose pick started the tune: its own dismiss must keep the pick. */
    private var tunedFromSheet: SheetRequest? = null

    /**
     * Tap a show: [episode] null opens the episode step ("Choose an episode", loading while the list
     * arrives); an episode given (already chosen) is stored and goes straight to the playlist step.
     * The tune that follows flies the player out of the cover.
     */
    fun openTuneFlow(showId: String, episode: SpotifyEpisode? = null) {
        // A sheet already up (a deep link landing on another tap flow, or pacing) goes through its own
        // dismiss first: an abandoned tap-flow pick is dropped and pacing is saved and handed over.
        if (_sheet.value != null) dismissSheet()
        // A deep link or feed tap may arrive with the feed up: its sheets and player must not sit under it.
        closeFeed()
        _playerFromCover.value = true
        if (episode == null) {
            loadEpisodesForShow(showId)
            _sheet.value = SheetRequest(SheetKind.EPISODES, showId, SheetOrigin.TUNE_IN)
        } else {
            storeTapFlowPick(showId, episode)
            _sheet.value = SheetRequest(SheetKind.PLAYLISTS, showId, SheetOrigin.TUNE_IN)
        }
    }

    private fun storeTapFlowPick(showId: String, episode: SpotifyEpisode) {
        _selections.value = _selections.value.let { it.copy(episodes = it.episodes + (showId to episode)) }
        tapFlowPick = showId to episode
    }

    /**
     * Opening the player on the station on air ([targetShowId]) cancels a tune in flight for another
     * show ([cancelsTuneInFlight]). Its retune static, if any, is stopped by the tune itself on
     * cancellation (token rule).
     */
    private fun cancelUserTuneIfOpeningLive(targetShowId: String) {
        if (!cancelsTuneInFlight(tuneJobShowId, tuneJob?.isActive == true, targetShowId)) return
        tuneJob?.cancel()
        tuneJob = null
        tuneJobShowId = null
    }

    /**
     * Runs [tuneShow] as the one user tune: the same show while its tune is in flight is ignored
     * (double tap), another show replaces it.
     */
    private fun launchTune(show: SpotifyShow, fromCover: Boolean, withRetuneStatic: Boolean) {
        val request = tuneRequest(tuneJobShowId, tuneJob?.isActive == true, show.id)
        if (request == TuneRequest.IGNORE) return
        tuneJob?.cancel()
        tuneJobCommitted = false
        lateinit var self: Job
        self = viewModelScope.launch(start = CoroutineStart.LAZY) {
            try {
                tuneShow(show, fromCover, withRetuneStatic)
            } finally {
                if (tuneJob === self) {
                    tuneJob = null
                    tuneJobShowId = null
                }
            }
        }
        tuneJob = self
        tuneJobShowId = show.id
        self.start()
    }

    /** The player's dial settled on [index] (a cover index). Always tunes, even the current station. */
    fun retuneToStation(index: Int) {
        val show = browse.value.covers.getOrNull(index) ?: return
        setFocusedIndex(index)
        launchTune(show, fromCover = false, withRetuneStatic = false)
    }

    /**
     * Plans and runs a tune of [show] with this session's selection (episode, playlist, pacing).
     * A show without a playlist opens the playlist sheet first; a show whose episodes have not loaded
     * waits for them. Returns the started station's id, or null.
     */
    private suspend fun tuneShow(show: SpotifyShow, fromCover: Boolean, withRetuneStatic: Boolean): Long? {
        val before = radioState.value
        // The plan resolves a pick to the cached list's full copy: load (or refetch once) a list that
        // doesn't hold the pick yet, e.g. the feed's stripped-down episode.
        ensurePickedEpisodeCached(show.id)
        var plan = currentPlan(show)
        if (plan == TunePlan.NeedsEpisodes) {
            // Feedback while the list loads (no new screen state): the player would show the old station.
            _events.send(UiEvent.Toast("Loading ${show.name} episodes…"))
            ensureEpisodes(show.id)?.let { job -> withTimeoutOrNull(EPISODES_WAIT_MS) { job.join() } }
            plan = currentPlan(show)
        }
        when (plan) {
            TunePlan.NeedsPlaylist -> {
                _playerFromCover.value = fromCover
                _sheet.value = SheetRequest(SheetKind.PLAYLISTS, show.id, SheetOrigin.TUNE_IN)
                return null
            }
            TunePlan.NeedsEpisodes, TunePlan.NoEpisodes -> {
                _events.send(UiEvent.Toast("No playable episodes for ${show.name}"))
                return null
            }
            is TunePlan.Start -> {
                val withStatic = withRetuneStatic && retuneStatic(before.mode, before.activeStation?.showId, show.id)
                // Ownership token: only the newest retune may stop the retune static (an older,
                // replaced tune unwinding later must neither stop the new static nor leave its own on).
                val token = if (withStatic) ++retuneStaticToken else 0
                if (withStatic) {
                    retuneStaticJob?.cancel()
                    retuneStaticJob = null
                    tuningStaticOn()
                }
                val libraryIndex = _libraryState.value.shows.indexOfFirst { it.id == show.id }.coerceAtLeast(0)
                val preview = showTuning(show, plan, libraryIndex)
                openPlayer(fromCover)
                if (currentCoroutineContext()[Job] === tuneJob) tuneJobCommitted = true
                val id = try {
                    saveAndStart(libraryIndex, show, plan.episode, plan.playlist, plan.pacing)
                } catch (c: CancellationException) {
                    if (withStatic) stopRetuneStatic(token)
                    clearTuning(preview)
                    throw c
                }
                if (id == null) clearTuning(preview)
                // The saved station now holds this episode and playlist: later retunes follow it.
                if (id != null) _selections.value = clearedAfterTune(_selections.value, show.id)
                if (withStatic) {
                    if (id == null) {
                        stopRetuneStatic(token)
                    } else {
                        // Static runs alongside the tune (it adds no delay) and stops once the station is in.
                        retuneStaticJob = viewModelScope.launch {
                            try {
                                awaitTuned(id, before.activeStation?.id)
                            } finally {
                                stopRetuneStatic(token)
                            }
                        }
                    }
                }
                return id
            }
        }
    }

    /**
     * Waits (at most [EPISODES_WAIT_MS]) for [showId]'s episode list to hold this session's picked
     * episode: loads the list when not cached, refetches it once when the cached one predates the
     * episode. No pick, or already cached: returns at once. Timeout or failure: the plan falls back
     * to the pick as it is.
     */
    /** Shows whose episode list ensurePickedEpisodeCached has already refetched this session. */
    private val pickRefetchedShows = HashSet<String>()

    private suspend fun ensurePickedEpisodeCached(showId: String) {
        val picked = _selections.value.episodes[showId] ?: return
        fun cached() = _libraryState.value.episodesByShow[showId]?.any { it.id == picked.id } == true
        if (cached()) return
        withTimeoutOrNull(EPISODES_WAIT_MS) {
            ensureEpisodes(showId)?.join()
            // At most one refetch per show per session: a pick that never shows up in the list must not
            // drop (hide from the pickers) and refetch the list on every tune
            if (!cached() && _libraryState.value.episodesByShow.containsKey(showId) && pickRefetchedShows.add(showId)) {
                _libraryState.value = _libraryState.value.let { it.copy(episodesByShow = it.episodesByShow - showId) }
                ensureEpisodes(showId)?.join()
            }
        }
    }

    /** Publishes what the player shows while [show] tunes in (M2); cleared on catch-up, failure or timeout. */
    private fun showTuning(show: SpotifyShow, plan: TunePlan.Start, libraryIndex: Int): TuningPreview {
        val saved = savedStation(show.id)
        val preview = TuningPreview(
            showId = show.id,
            imageUrl = plan.episode.imageUrl ?: show.imageUrl,
            frequencyLabel = saved?.frequencyLabel
                ?: predictedFrequencyLabel(libraryIndex, stations.value.map { it.frequencyLabel }),
            callSign = stationCallSign(
                saved?.name,
                generateRadioCallSign(show.name, plan.playlist.name),
                stations.value.filter { it.showId != show.id }.map { it.name }
            ),
            title = plan.episode.safeName,
            subtitle = show.name
        )
        _tuning.value = preview
        tuningTimeout?.cancel()
        tuningTimeout = viewModelScope.launch {
            delay(TUNE_WAIT_MS)
            clearTuning(preview)
        }
        return preview
    }

    /** Clears the tuning preview if it is still [preview] (a newer tune keeps its own). */
    private fun clearTuning(preview: TuningPreview?) {
        if (preview == null || _tuning.value !== preview) return
        _tuning.value = null
        tuningTimeout?.cancel()
        tuningTimeout = null
    }

    private fun currentPlan(show: SpotifyShow): TunePlan {
        val lib = _libraryState.value
        val sel = _selections.value
        val saved = savedStation(show.id)
        return planTune(
            saved = saved,
            pickedEpisode = sel.episodes[show.id],
            pickedPlaylist = sel.playlists[show.id],
            episodes = lib.episodesByShow[show.id],
            playlists = lib.playlists,
            pacing = pacingFor(sel.pacing[show.id], saved)
        )
    }

    /** Suspends until station [stationId] is on air or failed (at most [TUNE_WAIT_MS]). */
    private suspend fun awaitTuned(stationId: Long, beforeId: Long?) {
        val watch = TuneWatch(stationId, beforeId)
        withTimeoutOrNull(TUNE_WAIT_MS) { radioState.first { watch.settled(it) } }
    }

    /* ---------- Player controls ---------- */

    fun openPlayer(fromCover: Boolean = false) {
        // A late tune (episodes arrived after the feed opened) must not open the player under the feed.
        closeFeed()
        if (showPlayer.value) return            // already up: keep how it was opened
        _playerFromCover.value = fromCover
        savedState[KEY_PLAYER] = true
    }

    fun openFeed() {
        savedState[KEY_FEED] = true
    }

    fun closeFeed() {
        savedState[KEY_FEED] = false
    }

    /**
     * Feed row tap: the feed closes, the show's cover is centred, and the tap flow starts with that
     * episode already chosen (playlist step next).
     */
    fun openFeedEpisode(item: NewEpisode) {
        closeFeed()
        if (browse.value.coverIndexOf(item.showId) != null) savedState[KEY_FOCUSED] = item.showId
        // The cached full episode when there is one; otherwise warm the list while the playlist step
        // is up, so the tune resolves the stripped copy (tuneShow → ensurePickedEpisodeCached).
        val full = _libraryState.value.episodesByShow[item.showId]?.firstOrNull { it.id == item.episodeId }
        if (full == null) ensureEpisodes(item.showId)
        openTuneFlow(item.showId, full ?: episodeFromNew(item))
    }

    fun closePlayer() {
        savedState[KEY_PLAYER] = false
        stopDialStatic()   // the dial is gone: nothing would ever report "done"
    }

    /** Centre button. In ERROR or after Sign off the engine ignores play/pause, so it tunes the station again. */
    fun togglePlayPause() {
        val st = radioState.value
        val active = st.activeStation
        when (playPauseAction(st.mode, active != null)) {
            PlayPauseAction.TOGGLE -> app.radioEngine.togglePlayPause()
            PlayPauseAction.RETUNE -> {
                val show = active?.let { showById(it.showId) }
                if (show != null) {
                    launchTune(show, fromCover = false, withRetuneStatic = false)
                } else if (active != null) {
                    RadioPlaybackService.startStation(app, active.id)
                }
            }
            PlayPauseAction.NONE -> Unit
        }
    }

    fun switchNow() = app.radioEngine.switchNow()

    /** Right button: next song in music, jump to the music break in talk. */
    fun skip() {
        when (skipMeaning(radioState.value.mode)) {
            SkipMeaning.NEXT_SONG -> app.radioEngine.skipSong()
            SkipMeaning.JUMP_TO_BREAK -> app.radioEngine.switchNow()
            SkipMeaning.NONE -> Unit
        }
    }

    fun stopBroadcast() = RadioPlaybackService.stop(app)

    /** Home's signed-out action: Spotify login, or Settings when no Client ID is set yet (returned for the UI). */
    fun connect(activityContext: Context): ConnectAction {
        val action = connectAction(authState.value.clientId)
        if (action == ConnectAction.START_LOGIN) startSpotifyLogin(activityContext)
        return action
    }

    /* ---------- Sheets (episode, playlist, pacing) ---------- */

    /** Opens a sheet for the station on the player (target resolved now and carried explicitly). */
    fun openSheetForActive(kind: SheetKind) {
        val req = playerSheetRequest(kind, radioState.value.activeStation?.showId) ?: return
        if (kind == SheetKind.EPISODES) loadEpisodesForShow(req.showId)
        _sheet.value = req
    }

    /** Long-press on the centre cover: station options for THAT show (not the station on air). */
    fun openStationOptions(coverIndex: Int) {
        val show = browse.value.covers.getOrNull(coverIndex) ?: return
        setFocusedIndex(coverIndex)
        _sheet.value = SheetRequest(SheetKind.OPTIONS, show.id, SheetOrigin.OPTIONS)
    }

    /** A row of the station options sheet: the episode, playlist or pacing sheet for the same show. */
    fun openOptionsSheet(kind: SheetKind, showId: String) {
        if (kind == SheetKind.EPISODES) loadEpisodesForShow(showId)
        _sheet.value = SheetRequest(kind, showId, SheetOrigin.OPTIONS)
    }

    /** "Tune in" in station options: always tunes that show with its picks (even the one on air). */
    fun tuneFromOptions(showId: String) {
        _sheet.value = null
        val show = showById(showId) ?: return
        launchTune(show, fromCover = true, withRetuneStatic = true)
    }

    fun pickEpisode(req: SheetRequest, episode: SpotifyEpisode) {
        val showId = req.showId
        val next = sheetAfterEpisodePick(req)
        if (next != null) {
            // Tap flow: store the pick and go on to the playlist step. The episode sheet's own late
            // dismiss is then stale (dismissSheet ignores it), so it cannot close the playlist sheet.
            // Stored only while the sheet is still the current one: a stale pick must not leak
            if (_sheet.value === req) {
                storeTapFlowPick(showId, episode)
                _sheet.value = next
            }
            return
        }
        _selections.value = _selections.value.let { it.copy(episodes = it.episodes + (showId to episode)) }
        if (episodePickEffect(req.origin, isLive(showId)) == PickEffect.RETUNE) {
            showById(showId)?.let { launchTune(it, fromCover = false, withRetuneStatic = false) }
        }
    }

    fun pickPlaylist(req: SheetRequest, playlist: SpotifyPlaylist) {
        val showId = req.showId
        _selections.value = _selections.value.let { it.copy(playlists = it.playlists + (showId to playlist)) }
        val saved = savedStation(showId)
        when (playlistPickEffect(req.origin, isLive(showId), saved != null)) {
            PickEffect.TUNE -> {
                tunedFromSheet = req
                showById(showId)?.let { launchTune(it, fromCover = _playerFromCover.value, withRetuneStatic = true) }
            }
            PickEffect.RETUNE -> showById(showId)?.let { launchTune(it, fromCover = false, withRetuneStatic = false) }
            PickEffect.SAVE_TO_STATION -> if (saved != null) viewModelScope.launch {
                runCatching {
                    app.database.stationDao().updatePlaylist(
                        stationId = saved.id,
                        playlistId = playlist.id,
                        playlistUri = playlist.uri,
                        playlistName = playlist.name,
                        playlistImageUrl = playlist.imageUrl
                    )
                }
            }
            PickEffect.STORE -> Unit
        }
    }

    fun setPacing(showId: String, values: PacingValues) {
        _selections.value = _selections.value.let { it.copy(pacing = it.pacing + (showId to clampPacing(values))) }
    }

    /**
     * A sheet went away. Pacing is saved to the show's station (pacing columns only) and, when that
     * station is on air, handed to the engine so the broadcast uses it from the next segment.
     * A sheet opened from station options goes back to the options. A tap-flow sheet dismissed
     * without a tune drops the flow's episode pick (it must not leak into a later dial retune).
     *
     * [req] is the sheet that went away: when another sheet has replaced it meanwhile (the tap flow's
     * episode step chaining to the playlist step), the call is stale and ignored. Null = the current one.
     */
    fun dismissSheet(req: SheetRequest? = null) {
        val current = _sheet.value ?: return
        if (req != null && req !== current) return
        _sheet.value = sheetAfterDismiss(current)
        if (current.kind == SheetKind.PACING) savePacing(current.showId)
        if (dropsPickOnDismiss(current)) {
            if (tunedFromSheet !== current) {
                val pick = tapFlowPick?.takeIf { it.first == current.showId }?.second
                _selections.value = withoutTapFlowPick(_selections.value, current.showId, pick)
            }
            tapFlowPick = null
            tunedFromSheet = null
        }
    }

    private fun savePacing(showId: String) {
        val p = _selections.value.pacing[showId] ?: return
        val saved = savedStation(showId) ?: return
        if (pacingFor(null, saved) == p) return
        app.radioEngine.updateActivePacing(saved.id, p.minPod, p.maxPod, p.minSongs, p.maxSongs, p.rewindSec, p.smartChapters)
        viewModelScope.launch {
            runCatching {
                app.database.stationDao().updatePacing(saved.id, p.minPod, p.maxPod, p.minSongs, p.maxSongs, p.rewindSec, p.smartChapters)
            }
        }
    }

    /** App went to the background: stop every tuning static (nothing may loop unseen). */
    fun onAppStopped() {
        // A tune still waiting (episodes loading) must not start a station or static unseen; one
        // already in saveAndStart runs to the end (the station was asked for in the foreground).
        if (tuneJob?.isActive == true && !tuneJobCommitted) {
            tuneJob?.cancel()
            tuneJob = null
            tuneJobShowId = null
        }
        retuneStaticJob?.cancel()
        retuneStaticJob = null
        retuneStaticToken++   // no retune may restart or own the static after this
        stopDialStatic()
    }

    /* ---------- Tuning static and dial ticks (all through the Task 3 gates) ---------- */

    private fun fxGate(): FxGate = app.engineFx.gate(app.audioFader.userVolume())

    /** Settings' "radio sounds are muted" line, read now (Settings re-reads it when opened or resumed). */
    fun currentRadioSoundsHint(): String? {
        val g = fxGate()
        return radioSoundsMutedHint(g.ringerMode, g.mediaVolume)
    }

    private fun tuningStaticOn() {
        app.radioFx.setStaticAmount(TUNING_STATIC_AMOUNT)
        app.radioFx.startStatic(fxGate())
    }

    /**
     * The player's dial: non-null while dragged and until the tune catches up; null = done. Static
     * thins near a station and stops on null or during a handover gap; one tick per station passed.
     */
    fun onDialDragging(frequency: Float?) {
        val from = lastDialMhz
        lastDialMhz = frequency
        if (frequency == null) {
            stopDialStatic()
            return
        }
        lastDialReportMs = SystemClock.elapsedRealtime()
        startDialWatchdog()
        if (staticCommand(frequency, radioState.value.isHandover) == StaticCommand.STOP) {
            app.radioFx.stopStatic()
            return
        }
        val dial = browse.value.dial
        val gate = fxGate()
        repeat(stationsPassed(dial, from, frequency).coerceAtMost(MAX_TICKS_PER_REPORT)) { app.radioFx.tick(gate) }
        app.radioFx.setStaticAmount(staticAmount(frequency, dial))
        app.radioFx.startStatic(gate)
    }

    fun saveGithubRepo(repo: String) = app.appUpdater.saveGithubRepo(repo)
    fun checkForUpdate() {
        viewModelScope.launch { app.appUpdater.checkForUpdate() }
    }
    fun installUpdate(activityContext: Context) {
        viewModelScope.launch { app.appUpdater.downloadAndInstall(activityContext) }
    }
    fun selectTheme(themeId: String) = app.settingsStore.saveTheme(themeId)
    fun setAcceleratedCycle(enabled: Boolean) = app.settingsStore.saveAcceleratedCycle(enabled)
    fun setIntroFeedbackEnabled(enabled: Boolean) = app.settingsStore.saveIntroFeedbackEnabled(enabled)
    fun setNewEpisodeAlerts(enabled: Boolean) = app.settingsStore.saveNewEpisodeAlerts(enabled)
    fun setSweepersEnabled(enabled: Boolean) {
        app.settingsStore.saveSweepersEnabled(enabled)
        if (!enabled) app.radioFx.stopStatic()   // "Sweepers and static" off: a running static stops now
    }

    private fun stopRetuneStatic(token: Int) {
        if (token == retuneStaticToken) app.radioFx.stopStatic()
    }

    /** Stops dial static and forgets the dial: player closed or disposed, logout, background. */
    private fun stopDialStatic() {
        lastDialMhz = null
        lastDialReportMs = null
        dialWatchdog?.cancel()
        dialWatchdog = null
        app.radioFx.stopStatic()
    }

    /** Belt and braces: dial static stops by itself after [DIAL_STATIC_WATCHDOG_MS] without a report. */
    private fun startDialWatchdog() {
        if (dialWatchdog?.isActive == true) return
        dialWatchdog = viewModelScope.launch {
            while (true) {
                delay(1_000L)
                if (dialStaticExpired(lastDialReportMs, SystemClock.elapsedRealtime())) {
                    dialWatchdog = null
                    stopDialStatic()
                    return@launch
                }
                if (lastDialReportMs == null) return@launch
            }
        }
    }

    override fun onCleared() {
        app.radioFx.stopStatic()
    }

    private companion object {
        const val KEY_FOCUSED = "focused_show_id"
        const val KEY_PLAYER = "show_player"
        const val KEY_FEED = "show_feed"
        /** A fast fling can pass several stations in one report; more ticks at once just sound louder. */
        const val MAX_TICKS_PER_REPORT = 3
    }
}
