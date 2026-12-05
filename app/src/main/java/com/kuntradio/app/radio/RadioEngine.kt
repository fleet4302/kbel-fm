package com.kuntradio.app.radio

import android.os.SystemClock
import com.kuntradio.app.data.StationDao
import com.kuntradio.app.data.StationEntity
import com.kuntradio.app.spotify.SpotifyEpisode
import com.kuntradio.app.spotify.SpotifyRemoteController
import com.kuntradio.app.spotify.SpotifyTrack
import com.kuntradio.app.spotify.SpotifyWebApi
import com.kuntradio.app.util.CrashReporter
import kotlinx.coroutines.CoroutineExceptionHandler
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.asCoroutineDispatcher
import kotlinx.coroutines.cancelAndJoin
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import java.util.concurrent.Executors
import kotlin.random.Random

enum class RadioMode {
    IDLE,
    LOADING,
    PODCAST,
    MUSIC,
    PAUSED,
    ERROR
}

data class RadioUiState(
    val activeStation: StationEntity? = null,
    val mode: RadioMode = RadioMode.IDLE,
    val isPaused: Boolean = false,
    val nowPlayingTitle: String = "Standby",
    val nowPlayingSubtitle: String = "Select a station to go ON AIR",
    val artworkUrl: String? = null,
    val currentPositionMs: Long = 0L,
    val currentDurationMs: Long = 0L,
    val segmentStartMs: Long = 0L,
    val segmentTargetEndMs: Long = 0L,
    val breakReasonLabel: String = "",
    val chapterSource: ChapterSource = ChapterSource.TIMER_FALLBACK,
    val chapters: List<ChapterMarker> = emptyList(),
    val songIndexInBreak: Int = 0,
    val totalSongsInBreak: Int = 0,
    val statusMessage: String? = null
) {
    val isOnAir: Boolean
        get() = mode == RadioMode.PODCAST || mode == RadioMode.MUSIC

    val segmentProgress: Float
        get() {
            if (mode != RadioMode.PODCAST) {
                return if (currentDurationMs > 0L) {
                    (currentPositionMs.toFloat() / currentDurationMs.toFloat()).coerceIn(0f, 1f)
                } else 0f
            }
            val span = (segmentTargetEndMs - segmentStartMs).coerceAtLeast(1L)
            return ((currentPositionMs - segmentStartMs).toFloat() / span.toFloat()).coerceIn(0f, 1f)
        }
}

/**
 * Drives the live "podcast + shuffle break" radio.
 *
 * Concurrency model (v3.3.1):
 * - Everything runs on ONE dedicated thread, so engine fields are never touched concurrently.
 * - At most one "action" runs at a time. Every user action (start, stop, switch, skip, pause)
 *   cancels the running action AND the monitor loop (which runs its own transitions inline)
 *   before doing its work, so a Stop can no longer be undone by a fade that was mid-flight.
 * - Cancelled fades restore the user's volume in their `finally` blocks.
 */
class RadioEngine(
    private val webApi: SpotifyWebApi,
    private val remoteController: SpotifyRemoteController,
    private val chapterResolver: ChapterResolver,
    private val stationDao: StationDao,
    private val audioFader: AudioFader
) {
    companion object {
        /** Treat the episode as finished this close to its end. */
        private const val EPISODE_END_MARGIN_MS = 2_000L
        /** Ignore Spotify's "playing" state for this long after we pause (snapshot lag). */
        private const val PAUSE_SETTLE_MS = 1_500L
    }

    private val engineDispatcher = Executors.newSingleThreadExecutor { r ->
        Thread(r, "kunt-radio-engine").apply { isDaemon = true }
    }.asCoroutineDispatcher()

    private val exceptionHandler = CoroutineExceptionHandler { _, throwable ->
        audioFader.restoreImmediately()
        fail("Playback error: ${throwable.message ?: throwable.javaClass.simpleName}")
    }
    private val scope = CoroutineScope(SupervisorJob() + engineDispatcher + exceptionHandler)

    private val _state = MutableStateFlow(RadioUiState())
    val state: StateFlow<RadioUiState> = _state.asStateFlow()

    // ---- Engine-thread-confined state ----
    private var monitorJob: Job? = null
    private var actionJob: Job? = null
    private var playlistTracks: List<SpotifyTrack> = emptyList()
    private val shuffledQueue: ArrayDeque<SpotifyTrack> = ArrayDeque()
    private var useNativePlaylistFallback: Boolean = false
    private var nativeObservedTrackUri: String = ""
    private var shuffleStateBeforeFallback: Boolean? = null
    private var currentTrack: SpotifyTrack? = null
    private var modeBeforePause: RadioMode = RadioMode.PODCAST
    private var pausedAtElapsedMs: Long = 0L
    private var savedPodcastPosMs: Long = 0L
    private var lastPersistedElapsedMs: Long = 0L
    private var currentSongStartedElapsedMs: Long = 0L
    /** Set when the current episode reached its end; the next return-to-talk advances episodes. */
    private var episodeFinished: Boolean = false

    /**
     * Runs [block] as the single active action: cancels the previous action and the monitor
     * loop first, then (optionally) restarts the monitor once the action completes.
     */
    private fun runAction(restartMonitor: Boolean = true, block: suspend () -> Unit) {
        scope.launch {
            val me = coroutineContext[Job]
            val previousAction = actionJob
            val previousMonitor = monitorJob
            actionJob = me
            monitorJob = null
            previousMonitor?.cancelAndJoin()
            previousAction?.cancelAndJoin()
            try {
                block()
            } finally {
                if (actionJob === me) actionJob = null
            }
            if (restartMonitor && coroutineContext.isActive && actionJob == null) {
                startMonitorLoop()
            }
        }
    }

    fun startStation(station: StationEntity) {
        CrashReporter.log("startStation(${station.name}, show=${station.showName}, ep=${station.episodeName}, pl=${station.playlistName})")
        runAction {
            try {
                restoreShuffleIfNeeded()
                episodeFinished = false
                _state.value = RadioUiState(
                    activeStation = station,
                    mode = RadioMode.LOADING,
                    nowPlayingTitle = station.name,
                    nowPlayingSubtitle = "Tuning signal & loading chapters…",
                    artworkUrl = station.episodeImageUrl ?: station.showImageUrl
                )

                val tracksRes = runCatching { webApi.getPlaylistTracks(station.playlistId) }
                    .getOrElse { Result.failure(it) }
                val fetchedTracks = tracksRes.getOrDefault(emptyList())
                if (fetchedTracks.isNotEmpty()) {
                    useNativePlaylistFallback = false
                    playlistTracks = fetchedTracks
                    refillShuffleQueue()
                } else {
                    CrashReporter.log("Playlist API empty/failed (${tracksRes.exceptionOrNull()?.message}); using native shuffle fallback")
                    useNativePlaylistFallback = true
                    playlistTracks = emptyList()
                    shuffledQueue.clear()
                }

                val chapters = resolveChaptersFor(station)
                val source = chapters.firstOrNull()?.source ?: ChapterSource.TIMER_FALLBACK
                savedPodcastPosMs = station.lastPodcastPositionMs.coerceAtLeast(0L)

                val connectRes = runCatching { remoteController.ensureConnected() }
                    .getOrElse { Result.failure(it) }
                if (connectRes.isFailure) {
                    fail("Could not connect to Spotify app: ${connectRes.exceptionOrNull()?.message}")
                    return@runAction
                }

                _state.value = _state.value.copy(
                    chapters = chapters,
                    chapterSource = source
                )

                enterPodcastBlock(station, applyRewind = false)
            } catch (t: Throwable) {
                if (t is kotlinx.coroutines.CancellationException) throw t
                audioFader.restoreImmediately()
                fail("Couldn't start station: ${t.message ?: t.javaClass.simpleName}")
            }
        }
    }

    private suspend fun resolveChaptersFor(station: StationEntity): List<ChapterMarker> {
        if (!station.useSmartChapters) return emptyList()
        return runCatching {
            chapterResolver.resolveChapters(
                showName = station.showName,
                episodeName = station.episodeName,
                description = station.episodeDescription,
                durationMs = station.episodeDurationMs
            )
        }.getOrDefault(emptyList())
    }

    private suspend fun enterPodcastBlock(
        station: StationEntity,
        applyRewind: Boolean,
        smoothCrossfade: Boolean = false
    ) {
        var savedVol: Int? = null
        try {
            if (smoothCrossfade) {
                _state.value = _state.value.copy(statusMessage = "Fading back to talk…")
                savedVol = audioFader.fadeOut(durationMs = 1100L)
            }
            restoreShuffleIfNeeded()

            val rewindMs = if (applyRewind) station.rewindSeconds * 1000L else 0L
            val resumePos = (savedPodcastPosMs - rewindMs).coerceAtLeast(0L)

            val playRes = remoteController.playUriAtPosition(station.episodeUri, resumePos)
            if (playRes.isFailure) {
                audioFader.restoreImmediately()
                fail("Failed to start podcast: ${playRes.exceptionOrNull()?.message}")
                return
            }

            val (targetEndMs, reason) = computeNextBreakTarget(
                station = station,
                startPosMs = resumePos,
                chapters = _state.value.chapters
            )

            stationDao.updateProgress(station.id, resumePos)
            lastPersistedElapsedMs = SystemClock.elapsedRealtime()

            _state.value = _state.value.copy(
                activeStation = station.copy(lastPodcastPositionMs = resumePos),
                mode = RadioMode.PODCAST,
                isPaused = false,
                nowPlayingTitle = station.episodeName,
                nowPlayingSubtitle = station.showName,
                artworkUrl = station.episodeImageUrl ?: station.showImageUrl,
                currentPositionMs = resumePos,
                currentDurationMs = station.episodeDurationMs,
                segmentStartMs = resumePos,
                segmentTargetEndMs = targetEndMs,
                breakReasonLabel = reason,
                songIndexInBreak = 0,
                totalSongsInBreak = 0,
                statusMessage = if (applyRewind && rewindMs > 0L) {
                    "Back to talk · rewound ${station.rewindSeconds}s"
                } else {
                    "Live talk segment"
                }
            )

            if (smoothCrossfade && savedVol != null) {
                delay(220L)
                audioFader.fadeIn(targetVolume = savedVol, durationMs = 1200L)
            }
        } finally {
            audioFader.restoreImmediately()
        }
    }

    /**
     * Leaves a music break and returns to talk. If the episode finished before this break,
     * advances the station to the show's next unplayed episode first (H1 fix: previously the
     * engine resumed a few seconds before the end and looped break → 5s talk → break forever).
     */
    private suspend fun returnToTalk(station: StationEntity) {
        if (!episodeFinished) {
            enterPodcastBlock(station, applyRewind = true, smoothCrossfade = true)
            return
        }

        _state.value = _state.value.copy(statusMessage = "Episode complete · finding the next one…")
        val next = findNextEpisode(station)
        if (next == null) {
            finishBroadcast(station, "Episode complete · no more unplayed episodes")
            return
        }

        val resumeAt = next.resumePoint
            ?.takeIf { !it.fullyPlayed && it.resumePositionMs < next.durationMs - 30_000L }
            ?.resumePositionMs ?: 0L

        val advanced = station.copy(
            episodeId = next.id,
            episodeUri = next.uri,
            episodeName = next.safeName,
            episodeDescription = next.safeDescription,
            episodeDurationMs = next.durationMs,
            episodeImageUrl = next.imageUrl ?: station.episodeImageUrl,
            lastPodcastPositionMs = resumeAt,
            lastPlayedAtMs = System.currentTimeMillis()
        )
        runCatching { stationDao.insert(advanced) }
            .onFailure { CrashReporter.log("Persisting next episode failed: ${it.message}") }
        CrashReporter.log("Advanced to next episode: ${advanced.episodeName}")

        episodeFinished = false
        savedPodcastPosMs = resumeAt
        val chapters = resolveChaptersFor(advanced)
        _state.value = _state.value.copy(
            activeStation = advanced,
            chapters = chapters,
            chapterSource = chapters.firstOrNull()?.source ?: ChapterSource.TIMER_FALLBACK
        )
        enterPodcastBlock(advanced, applyRewind = false, smoothCrossfade = true)
    }

    private suspend fun findNextEpisode(station: StationEntity): SpotifyEpisode? {
        val episodes = webApi.getShowEpisodes(station.showId, maxEpisodes = 200).getOrNull()
            ?.filter { it.uri.isNotBlank() && !it.isLockedOrSubscriberOnly }
            .orEmpty()
        return pickNextEpisode(episodes, station.episodeId)
    }

    private suspend fun finishBroadcast(station: StationEntity, message: String) {
        restoreShuffleIfNeeded()
        remoteController.pause()
        audioFader.restoreImmediately()
        stationDao.updateProgress(station.id, savedPodcastPosMs)
        _state.value = RadioUiState(
            activeStation = station.copy(lastPodcastPositionMs = savedPodcastPosMs),
            mode = RadioMode.IDLE,
            nowPlayingTitle = "Off Air",
            nowPlayingSubtitle = message,
            artworkUrl = station.episodeImageUrl ?: station.showImageUrl,
            statusMessage = message
        )
    }

    private suspend fun enterMusicBreak(station: StationEntity) {
        var savedVol: Int? = null
        try {
            val minSongs = station.minSongsPerBreak.coerceAtLeast(1)
            val maxSongs = station.maxSongsPerBreak.coerceAtLeast(minSongs)
            val songCount = Random.nextInt(minSongs, maxSongs + 1)

            // Smooth radio fade-out of the podcast before bringing music in
            _state.value = _state.value.copy(statusMessage = "Fading out to music…")
            savedVol = audioFader.fadeOut(durationMs = 1400L)

            // Update saved position right after fade-out finishes
            val snap = remoteController.playerSnapshot.value
            if (snap.trackUri == station.episodeUri) {
                savedPodcastPosMs = snap.estimatedPositionMs()
            }
            stationDao.updateProgress(station.id, savedPodcastPosMs)

            _state.value = _state.value.copy(
                mode = RadioMode.MUSIC,
                isPaused = false,
                songIndexInBreak = 0,
                totalSongsInBreak = songCount,
                breakReasonLabel = "SHUFFLE BREAK · $songCount ${if (songCount == 1) "SONG" else "SONGS"}",
                statusMessage = "Fading in music…"
            )
            playNextSongInBreak(station)

            // Let Spotify lock onto the track, then swell music smoothly back to user's volume
            if (_state.value.mode == RadioMode.MUSIC) {
                delay(280L)
                audioFader.fadeIn(targetVolume = savedVol, durationMs = 1650L)
            }
        } finally {
            audioFader.restoreImmediately()
        }
    }

    private suspend fun playNextSongInBreak(station: StationEntity) {
        val currentIdx = _state.value.songIndexInBreak
        val total = _state.value.totalSongsInBreak
        if (currentIdx >= total) {
            returnToTalk(station)
            return
        }

        val nextNumber = currentIdx + 1

        if (useNativePlaylistFallback) {
            currentTrack = null
            currentSongStartedElapsedMs = SystemClock.elapsedRealtime()
            nativeObservedTrackUri = ""
            if (nextNumber == 1) {
                if (shuffleStateBeforeFallback == null) {
                    shuffleStateBeforeFallback = remoteController.playerSnapshot.value.isShuffling
                }
                remoteController.setShuffle(true)
                val playRes = remoteController.playUri(station.playlistUri)
                if (playRes.isFailure) {
                    fail("Failed to play playlist: ${playRes.exceptionOrNull()?.message}")
                    return
                }
            } else {
                val skipRes = remoteController.skipNext()
                if (skipRes.isFailure) {
                    fail("Failed to skip track: ${skipRes.exceptionOrNull()?.message}")
                    return
                }
            }
            _state.value = _state.value.copy(
                mode = RadioMode.MUSIC,
                isPaused = false,
                nowPlayingTitle = station.playlistName,
                nowPlayingSubtitle = "Shuffled playlist",
                artworkUrl = station.playlistImageUrl,
                currentPositionMs = 0L,
                currentDurationMs = 0L,
                songIndexInBreak = nextNumber,
                breakReasonLabel = "TRACK $nextNumber OF $total · ${station.playlistName}",
                statusMessage = "Playing track $nextNumber of $total"
            )
            return
        }

        if (shuffledQueue.isEmpty()) refillShuffleQueue()
        val nextTrack = shuffledQueue.removeFirstOrNull()
        val uri = nextTrack?.uri
        if (nextTrack == null || uri.isNullOrBlank()) {
            returnToTalk(station)
            return
        }

        currentTrack = nextTrack
        currentSongStartedElapsedMs = SystemClock.elapsedRealtime()

        val playRes = remoteController.playUri(uri)
        if (playRes.isFailure) {
            fail("Failed to play track: ${playRes.exceptionOrNull()?.message}")
            return
        }

        _state.value = _state.value.copy(
            mode = RadioMode.MUSIC,
            isPaused = false,
            nowPlayingTitle = nextTrack.safeName,
            nowPlayingSubtitle = nextTrack.artistDisplay,
            artworkUrl = nextTrack.imageUrl ?: station.playlistImageUrl,
            currentPositionMs = 0L,
            currentDurationMs = nextTrack.durationMs,
            songIndexInBreak = nextNumber,
            breakReasonLabel = "TRACK $nextNumber OF $total · ${station.playlistName}",
            statusMessage = "Playing track $nextNumber of $total"
        )
    }

    /** Puts the user's own Spotify shuffle setting back after a native-fallback break (L5). */
    private suspend fun restoreShuffleIfNeeded() {
        val before = shuffleStateBeforeFallback ?: return
        shuffleStateBeforeFallback = null
        if (!before) remoteController.setShuffle(false)
    }

    private fun startMonitorLoop() {
        monitorJob?.cancel()
        monitorJob = scope.launch {
            while (isActive) {
                delay(500L)
                monitorTick()
            }
        }
    }

    private suspend fun monitorTick() {
        val st = _state.value
        val station = st.activeStation ?: return
        val snap = remoteController.playerSnapshot.value

        when (st.mode) {
            RadioMode.PODCAST -> {
                if (snap.trackUri != station.episodeUri) return
                val estPos = snap.estimatedPositionMs()
                val dur = if (snap.durationMs > 0L) snap.durationMs else station.episodeDurationMs
                savedPodcastPosMs = estPos

                _state.value = st.copy(
                    currentPositionMs = estPos,
                    currentDurationMs = dur,
                    isPaused = snap.isPaused
                )

                val nowElapsed = SystemClock.elapsedRealtime()
                if (nowElapsed - lastPersistedElapsedMs >= 5_000L) {
                    stationDao.updateProgress(station.id, estPos)
                    lastPersistedElapsedMs = nowElapsed
                }

                if (snap.isPaused) return
                val hitEpisodeEnd = dur > 0L && estPos >= dur - EPISODE_END_MARGIN_MS
                val hitSegmentEnd = estPos >= st.segmentTargetEndMs
                if (hitEpisodeEnd) {
                    CrashReporter.log("Episode finished: ${station.episodeName}")
                    episodeFinished = true
                    enterMusicBreak(station)
                } else if (hitSegmentEnd) {
                    enterMusicBreak(station)
                }
            }

            RadioMode.MUSIC -> monitorMusic(st, station, snap)

            RadioMode.PAUSED -> {
                // M2: resumed from Spotify / headphones / lock screen instead of from KUNT FM
                if (snap.isPaused) return
                if (SystemClock.elapsedRealtime() - pausedAtElapsedMs < PAUSE_SETTLE_MS) return
                val ours = when (modeBeforePause) {
                    RadioMode.PODCAST -> snap.trackUri == station.episodeUri
                    RadioMode.MUSIC -> if (useNativePlaylistFallback) {
                        snap.trackUri.startsWith("spotify:track:")
                    } else {
                        snap.trackUri == currentTrack?.uri
                    }
                    else -> false
                }
                if (ours) {
                    CrashReporter.log("Detected external resume while PAUSED")
                    _state.value = st.copy(
                        mode = modeBeforePause,
                        isPaused = false,
                        statusMessage = "Resumed"
                    )
                }
            }

            else -> Unit
        }
    }

    private suspend fun monitorMusic(
        st: RadioUiState,
        station: StationEntity,
        snap: com.kuntradio.app.spotify.RemotePlayerSnapshot
    ) {
        val elapsedSinceStart = SystemClock.elapsedRealtime() - currentSongStartedElapsedMs

        if (useNativePlaylistFallback) {
            if (!snap.trackUri.startsWith("spotify:track:")) return
            if (nativeObservedTrackUri.isBlank()) {
                nativeObservedTrackUri = snap.trackUri
            }
            if (snap.trackUri == nativeObservedTrackUri) {
                _state.value = st.copy(
                    nowPlayingTitle = snap.trackName.ifBlank { st.nowPlayingTitle },
                    nowPlayingSubtitle = snap.artistName.ifBlank { st.nowPlayingSubtitle },
                    currentPositionMs = snap.estimatedPositionMs(),
                    currentDurationMs = snap.durationMs,
                    isPaused = snap.isPaused
                )
            } else if (elapsedSinceStart > 4_000L) {
                // Spotify advanced to the next shuffled track in the playlist
                val nextIdx = st.songIndexInBreak + 1
                if (nextIdx > st.totalSongsInBreak) {
                    returnToTalk(station)
                } else {
                    nativeObservedTrackUri = snap.trackUri
                    currentSongStartedElapsedMs = SystemClock.elapsedRealtime()
                    _state.value = st.copy(
                        nowPlayingTitle = snap.trackName.ifBlank { station.playlistName },
                        nowPlayingSubtitle = snap.artistName.ifBlank { "Shuffled playlist" },
                        currentPositionMs = snap.estimatedPositionMs(),
                        currentDurationMs = snap.durationMs,
                        songIndexInBreak = nextIdx,
                        breakReasonLabel = "TRACK $nextIdx OF ${st.totalSongsInBreak} · ${station.playlistName}",
                        statusMessage = "Playing track $nextIdx of ${st.totalSongsInBreak}"
                    )
                }
            }
            return
        }

        val track = currentTrack ?: return

        if (snap.trackUri == track.uri) {
            val estPos = snap.estimatedPositionMs()
            val dur = if (snap.durationMs > 0L) snap.durationMs else track.durationMs
            _state.value = st.copy(
                currentPositionMs = estPos,
                currentDurationMs = dur,
                isPaused = snap.isPaused
            )

            val nearEnd = dur > 5_000L && estPos >= dur - 1_500L
            if (elapsedSinceStart > 4_000L && nearEnd && !snap.isPaused) {
                playNextSongInBreak(station)
            }
        } else if (elapsedSinceStart > 4_500L && snap.trackUri.isNotBlank()) {
            // Spotify auto-advanced to another track because our song finished
            playNextSongInBreak(station)
        }
    }

    /** Modes in which a user transport action makes sense (and may cancel a running transition). */
    private fun acceptsTransportAction(): Boolean {
        val st = _state.value
        return st.activeStation != null &&
            (st.mode == RadioMode.PODCAST || st.mode == RadioMode.MUSIC || st.mode == RadioMode.PAUSED)
    }

    fun togglePlayPause() {
        // Don't cancel a station that is still LOADING (or idle/error) for a no-op
        if (!acceptsTransportAction()) return
        runAction {
            val st = _state.value
            if (st.activeStation == null) return@runAction
            if (st.mode == RadioMode.PAUSED || st.isPaused) {
                val res = remoteController.resume()
                if (res.isSuccess) {
                    _state.value = _state.value.copy(
                        mode = if (st.mode == RadioMode.PAUSED) modeBeforePause else st.mode,
                        isPaused = false,
                        statusMessage = "Resumed"
                    )
                }
            } else if (st.isOnAir) {
                modeBeforePause = st.mode
                if (st.mode == RadioMode.PODCAST) {
                    stationDao.updateProgress(st.activeStation.id, savedPodcastPosMs)
                }
                val res = remoteController.pause()
                if (res.isSuccess) {
                    pausedAtElapsedMs = SystemClock.elapsedRealtime()
                    _state.value = _state.value.copy(
                        mode = RadioMode.PAUSED,
                        isPaused = true,
                        statusMessage = "Broadcast paused"
                    )
                }
            }
        }
    }

    fun switchNow() {
        if (!acceptsTransportAction()) return
        runAction {
            val st = _state.value
            val station = st.activeStation ?: return@runAction
            when (st.mode) {
                RadioMode.PODCAST -> {
                    savedPodcastPosMs = st.currentPositionMs
                    enterMusicBreak(station)
                }
                RadioMode.MUSIC -> returnToTalk(station)
                RadioMode.PAUSED -> {
                    if (modeBeforePause == RadioMode.PODCAST) {
                        enterMusicBreak(station)
                    } else {
                        returnToTalk(station)
                    }
                }
                else -> Unit
            }
        }
    }

    fun skipSong() {
        if (_state.value.mode != RadioMode.MUSIC) return
        runAction {
            val st = _state.value
            val station = st.activeStation ?: return@runAction
            if (st.mode != RadioMode.MUSIC) return@runAction
            playNextSongInBreak(station)
        }
    }

    fun stopBroadcast() {
        runAction(restartMonitor = false) {
            audioFader.restoreImmediately()
            val station = _state.value.activeStation
            if (station != null && savedPodcastPosMs > 0L) {
                stationDao.updateProgress(station.id, savedPodcastPosMs)
            }
            restoreShuffleIfNeeded()
            remoteController.pause()
            episodeFinished = false
            _state.value = RadioUiState(
                activeStation = station?.copy(lastPodcastPositionMs = savedPodcastPosMs),
                mode = RadioMode.IDLE,
                nowPlayingTitle = "Off Air",
                nowPlayingSubtitle = "Select a station to go ON AIR",
                artworkUrl = station?.episodeImageUrl ?: station?.showImageUrl
            )
        }
    }

    private fun computeNextBreakTarget(
        station: StationEntity,
        startPosMs: Long,
        chapters: List<ChapterMarker>
    ): Pair<Long, String> {
        val minMs = station.minPodcastMinutes.coerceAtLeast(1) * 60_000L
        val maxMs = station.maxPodcastMinutes.coerceAtLeast(station.minPodcastMinutes) * 60_000L

        if (station.useSmartChapters && chapters.isNotEmpty()) {
            val windowStart = startPosMs + (minMs * 0.6).toLong().coerceAtLeast(60_000L)
            val windowEnd = startPosMs + (maxMs * 1.25).toLong()
            val candidate = chapters.firstOrNull { it.startMs in windowStart..windowEnd }
            if (candidate != null) {
                val tag = if (candidate.source == ChapterSource.RSS_CHAPTERS) "RSS CHAPTER" else "CHAPTER"
                return candidate.startMs to "$tag · ${candidate.title}"
            }
        }

        val spanMs = if (maxMs > minMs) {
            Random.nextLong(minMs, maxMs + 1L)
        } else {
            minMs
        }
        val target = (startPosMs + spanMs).let {
            if (station.episodeDurationMs > 0L) it.coerceAtMost(station.episodeDurationMs) else it
        }
        val mins = (spanMs / 60_000L).coerceAtLeast(1L)
        return target to "TIMED SEGMENT · ~${mins}M"
    }

    private fun refillShuffleQueue() {
        shuffledQueue.clear()
        playlistTracks.shuffled().forEach { shuffledQueue.addLast(it) }
    }

    private fun fail(message: String) {
        CrashReporter.log("ERROR: $message")
        _state.value = _state.value.copy(
            mode = RadioMode.ERROR,
            isPaused = true,
            statusMessage = message
        )
    }
}

/**
 * Picks the episode to play after [currentEpisodeId] from a newest-first list: the next-newer
 * episode if it isn't fully played, otherwise the newest unplayed episode that isn't the
 * current one. Null when nothing unplayed is left.
 */
internal fun pickNextEpisode(newestFirst: List<SpotifyEpisode>, currentEpisodeId: String): SpotifyEpisode? {
    if (newestFirst.isEmpty()) return null
    val unplayed: (SpotifyEpisode) -> Boolean = { ep ->
        ep.id != currentEpisodeId && ep.resumePoint?.fullyPlayed != true
    }
    val idx = newestFirst.indexOfFirst { it.id == currentEpisodeId }
    if (idx > 0) {
        val newer = newestFirst[idx - 1]
        if (unplayed(newer)) return newer
    }
    return newestFirst.firstOrNull(unplayed)
}
