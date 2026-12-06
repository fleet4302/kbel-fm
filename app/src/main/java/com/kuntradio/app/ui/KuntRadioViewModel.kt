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
import com.kuntradio.app.radio.RadioMode
import com.kuntradio.app.radio.RadioPlaybackService
import com.kuntradio.app.radio.fx.FxGate
import com.kuntradio.app.spotify.SpotifyEpisode
import com.kuntradio.app.spotify.SpotifyPlaylist
import com.kuntradio.app.spotify.SpotifyShow
import com.kuntradio.app.ui.design.DialStation
import com.kuntradio.app.ui.design.SkipMeaning
import com.kuntradio.app.ui.design.scanOrder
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
 * The browser's stations: [covers] are the followed shows in dial order ([coverOrder]);
 * [libraryIndex] maps a cover back to its library position (used for a new station's frequency);
 * [dial] holds the covers that are stations, indexed by cover.
 */
data class Browse(
    val covers: List<SpotifyShow> = emptyList(),
    val libraryIndex: List<Int> = emptyList(),
    val dial: List<DialStation> = emptyList()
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


/** How long a retune may take before scan / the tuning static stop waiting for it. */
private const val TUNE_WAIT_MS = 8_000L
/** How long tune-in waits for a show's episode list. */
private const val EPISODES_WAIT_MS = 15_000L

class KuntRadioViewModel(application: Application, private val savedState: SavedStateHandle) : AndroidViewModel(application) {
    private val app = application as KuntRadioApp

    val authState = app.authManager.authState
    val remoteState = app.remoteController.connectionState
    val radioState = app.radioEngine.state
    val updateState = app.appUpdater.updateState
    val selectedTheme = app.settingsStore.selectedTheme
    val acceleratedCycle = app.settingsStore.acceleratedCycle
    val introFeedbackEnabled = app.settingsStore.introFeedbackEnabled
    val djVoiceEnabled = app.settingsStore.djVoiceEnabled
    val sweepersEnabled = app.settingsStore.sweepersEnabled
    val hourlySignalEnabled = app.settingsStore.hourlySignalEnabled

    val stations: StateFlow<List<StationEntity>> = app.database.stationDao()
        .observeStations()
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptyList())

    private val _libraryState = MutableStateFlow(LibraryUiState())
    val libraryState: StateFlow<LibraryUiState> = _libraryState.asStateFlow()

    /** Covers in dial order; recomputed only when the library or the saved stations change. */
    val browse: StateFlow<Browse> = combine(_libraryState, stations) { lib, sts ->
        val savedByShow = sts.groupBy { it.showId }.mapValues { it.value.first() }
        val order = coverOrder(
            lib.shows.map { savedByShow[it.id]?.frequencyLabel },
            lib.shows.map { savedByShow[it.id]?.id },
            sts.map { it.frequencyLabel }
        )
        val covers = order.map { lib.shows[it] }
        Browse(covers, order, coverDial(covers.map { savedByShow[it.id]?.frequencyLabel }))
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
    /** The single user tune in flight (a new one replaces it; Scan's lap tunes on its own job). */
    private var tuneJob: Job? = null
    private var tuneJobShowId: String? = null
    /** The show the app last asked the service to start: the station that plays after a "stay". */
    private var lastStartedShowId: String? = null
    /** True once the user tune in flight has reached saveAndStart (it then runs to the end). */
    private var tuneJobCommitted = false

    private val _tuning = MutableStateFlow<TuningPreview?>(null)
    /** The show a user tune-in is starting, until the engine's active station is that show (M2). */
    val tuning: StateFlow<TuningPreview?> = _tuning.asStateFlow()
    private var tuningTimeout: Job? = null

    private val scan = ScanController(
        scope = viewModelScope,
        tune = { coverIndex -> scanTune(coverIndex) },
        staticOn = { tuningStaticOn() },
        staticOff = { app.radioFx.stopStatic() }
    )
    val scanning: StateFlow<Boolean> = scan.scanning

    private val _events = Channel<UiEvent>(Channel.BUFFERED)
    val events = _events.receiveAsFlow()

    val sha1Fingerprint: String by lazy { app.authManager.getAppSha1Fingerprint() }

    init {
        if (authState.value.isLoggedIn) {
            refreshProfileAndLibrary()
            autoConnectRemoteSilently()
        }
        // A new process has no station on air: do not reopen an empty player saved before it died.
        if (radioState.value.activeStation == null) savedState[KEY_PLAYER] = false
        viewModelScope.launch {
            var lastMode = radioState.value.mode
            var lastHandover = radioState.value.isHandover
            radioState.collect { st ->
                // The engine caught up with the tune-in preview: the player shows the engine's state again.
                if (_tuning.value != null && !previewPending(_tuning.value, st)) clearTuning(_tuning.value)
                // A handover gap owns the sound: the tuning static stops (the next dial report restarts it).
                if (st.isHandover && !lastHandover) app.radioFx.stopStatic()
                // Signed off elsewhere (notification, Settings) mid-scan: stay.
                if (scan.scanning.value && lastMode != RadioMode.IDLE && st.mode == RadioMode.IDLE) stopScan()
                lastMode = st.mode
                lastHandover = st.isHandover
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
        stopScan()
        tuneJob?.cancel()
        _sheet.value = null
        closePlayer()
        stopDialStatic()
        RadioPlaybackService.stop(app)
        app.remoteController.disconnect()
        app.authManager.logout()
        _libraryState.value = LibraryUiState()
        // This session's picks and the last tuned show belong to the account that signed out
        _selections.value = Selections()
        lastStartedShowId = null
        clearTuning(_tuning.value)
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

    fun refreshProfileAndLibrary() {
        viewModelScope.launch {
            _libraryState.value = _libraryState.value.copy(isLoading = true, error = null)

            app.webApi.getUserProfile().onSuccess { profile ->
                app.authManager.updateProfile(
                    displayName = profile.displayName ?: profile.id,
                    isPremium = profile.product.equals("premium", ignoreCase = true)
                )
            }

            val showsRes = app.webApi.getSavedShows()
            val playlistsRes = app.webApi.getUserPlaylists()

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
                _libraryState.value = _libraryState.value.copy(
                    loadingEpisodesForShowId = null,
                    episodesByShow = _libraryState.value.episodesByShow + (showId to eps)
                )
            }.onFailure { err ->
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
            val existing = stations.value.firstOrNull { it.showId == show.id }
            val callSign = generateRadioCallSign(show.name, playlist.name)
            // A new station never shares a frequency with a saved one (same rule as the cover order)
            val freq = existing?.frequencyLabel
                ?: predictedFrequencyLabel(libraryIndex, stations.value.map { it.frequencyLabel })
            val p = clampPacing(pacing)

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
            lastStartedShowId = show.id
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

    /** Tap on the centre cover: tune it in and open the player (or just open it for the station on air). */
    fun tuneIn(showIndex: Int) {
        val show = browse.value.covers.getOrNull(showIndex) ?: return
        setFocusedIndex(showIndex)
        val st = radioState.value
        if (coverTapAction(st.mode, st.activeStation?.showId, show.id) == CoverTapAction.OPEN_PLAYER) {
            cancelUserTuneIf(UserAction.OPEN_LIVE_PLAYER, show.id)
            openPlayer(fromCover = true)
            return
        }
        launchTune(show, fromCover = true, withRetuneStatic = true)
    }

    /**
     * Cancels the user tune in flight when [action] supersedes it ([cancelsTuneInFlight]). Its
     * retune static, if any, is stopped by the tune itself on cancellation (token rule).
     */
    private fun cancelUserTuneIf(action: UserAction, targetShowId: String?) {
        if (!cancelsTuneInFlight(action, tuneJobShowId, tuneJob?.isActive == true, targetShowId)) return
        tuneJob?.cancel()
        tuneJob = null
        tuneJobShowId = null
    }

    /**
     * Runs [tuneShow] as the one user tune: the same show while its tune is in flight is ignored
     * (double tap), another show replaces it, and any Scan stops (the user's tune wins).
     */
    private fun launchTune(show: SpotifyShow, fromCover: Boolean, withRetuneStatic: Boolean) {
        val request = tuneRequest(tuneJobShowId, tuneJob?.isActive == true, show.id)
        if (request == TuneRequest.IGNORE) return
        scan.stay()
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
    private suspend fun tuneShow(show: SpotifyShow, fromCover: Boolean, withRetuneStatic: Boolean, interactive: Boolean = true): Long? {
        val before = radioState.value
        var plan = currentPlan(show)
        if (plan == TunePlan.NeedsEpisodes) {
            // Feedback while the list loads (no new screen state): the player would show the old station.
            if (interactive) _events.send(UiEvent.Toast("Loading ${show.name} episodes…"))
            ensureEpisodes(show.id)?.let { job -> withTimeoutOrNull(EPISODES_WAIT_MS) { job.join() } }
            plan = currentPlan(show)
        }
        when (plan) {
            TunePlan.NeedsPlaylist -> {
                if (interactive) {
                    _playerFromCover.value = fromCover
                    _sheet.value = SheetRequest(SheetKind.PLAYLISTS, show.id, SheetOrigin.TUNE_IN)
                }
                return null
            }
            TunePlan.NeedsEpisodes, TunePlan.NoEpisodes -> {
                if (interactive) _events.send(UiEvent.Toast("No playable episodes for ${show.name}"))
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
                val preview = if (interactive) showTuning(show, plan, libraryIndex) else null
                if (interactive) openPlayer(fromCover)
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

    /** Publishes what the player shows while [show] tunes in (M2); cleared on catch-up, failure or timeout. */
    private fun showTuning(show: SpotifyShow, plan: TunePlan.Start, libraryIndex: Int): TuningPreview {
        val saved = savedStation(show.id)
        val preview = TuningPreview(
            showId = show.id,
            imageUrl = plan.episode.imageUrl ?: show.imageUrl,
            frequencyLabel = saved?.frequencyLabel
                ?: predictedFrequencyLabel(libraryIndex, stations.value.map { it.frequencyLabel }),
            callSign = generateRadioCallSign(show.name, plan.playlist.name),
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
        if (showPlayer.value) return            // already up: keep how it was opened
        _playerFromCover.value = fromCover
        savedState[KEY_PLAYER] = true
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
                    lastStartedShowId = active.showId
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
            PickEffect.TUNE -> showById(showId)?.let { launchTune(it, fromCover = _playerFromCover.value, withRetuneStatic = true) }
            PickEffect.RETUNE -> showById(showId)?.let { launchTune(it, fromCover = false, withRetuneStatic = false) }
            PickEffect.SAVE_TO_STATION -> if (saved != null) viewModelScope.launch {
                runCatching {
                    app.database.stationDao().updatePlaylist(
                        stationId = saved.id,
                        callSign = generateRadioCallSign(saved.showName, playlist.name),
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
     * A sheet opened from station options goes back to the options.
     */
    fun dismissSheet() {
        val req = _sheet.value ?: return
        _sheet.value = sheetAfterDismiss(req)
        if (req.kind == SheetKind.PACING) savePacing(req.showId)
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

    /* ---------- Scan ---------- */

    /** One lap along the dial from the station on air (or the centred cover), the cover flow following. */
    fun startScan() {
        val b = browse.value
        if (b.dial.size < 2) {
            viewModelScope.launch { _events.send(UiEvent.Toast("Scan needs two or more stations")) }
            return
        }
        cancelUserTuneIf(UserAction.START_SCAN, null)   // a tune still waiting must not start over the lap
        val st = radioState.value
        val focused = b.coverIndexOf(focusedShowId.value) ?: 0
        val start = scanStartIndex(b.coverIndexOf(st.activeStation?.showId), st.mode != RadioMode.IDLE, focused)
        scan.start(scanOrder(b.dial, start))
    }

    /** "Stay": stop scanning, keep the station playing, and centre its cover before anything can tune. */
    fun stopScan() {
        if (!scan.scanning.value) return
        val b = browse.value
        val scanCurrent = scan.current.value
        scan.stay()
        stayIndex(
            lastStartedCover = b.coverIndexOf(lastStartedShowId),
            activeCover = b.coverIndexOf(radioState.value.activeStation?.showId),
            scanCurrent = scanCurrent
        )?.let { setFocusedIndex(it) }
    }

    /** App went to the background: stop scanning and every tuning static (nothing may loop unseen). */
    fun onAppStopped() {
        stopScan()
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

    private suspend fun scanTune(coverIndex: Int) {
        val show = browse.value.covers.getOrNull(coverIndex) ?: return
        setFocusedIndex(coverIndex)
        val beforeId = radioState.value.activeStation?.id
        val id = tuneShow(show, fromCover = false, withRetuneStatic = false, interactive = false) ?: return
        awaitTuned(id, beforeId)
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
    fun setDjVoiceEnabled(enabled: Boolean) = app.settingsStore.saveDjVoiceEnabled(enabled)
    fun setSweepersEnabled(enabled: Boolean) {
        app.settingsStore.saveSweepersEnabled(enabled)
        if (!enabled) app.radioFx.stopStatic()   // "Sweepers and static" off: a running static stops now
    }
    fun setHourlySignalEnabled(enabled: Boolean) = app.settingsStore.saveHourlySignalEnabled(enabled)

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
        scan.stay()
        app.radioFx.stopStatic()
    }

    private companion object {
        const val KEY_FOCUSED = "focused_show_id"
        const val KEY_PLAYER = "show_player"
        /** A fast fling can pass several stations in one report; more ticks at once just sound louder. */
        const val MAX_TICKS_PER_REPORT = 3
    }
}
