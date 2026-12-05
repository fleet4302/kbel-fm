package com.kuntradio.app.radio

import android.os.SystemClock
import com.kuntradio.app.data.StationDao
import com.kuntradio.app.data.StationEntity
import com.kuntradio.app.spotify.SpotifyRemoteController
import com.kuntradio.app.spotify.SpotifyTrack
import com.kuntradio.app.spotify.SpotifyWebApi
import com.kuntradio.app.util.CrashReporter
import kotlinx.coroutines.CoroutineExceptionHandler
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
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

class RadioEngine(
    private val webApi: SpotifyWebApi,
    private val remoteController: SpotifyRemoteController,
    private val chapterResolver: ChapterResolver,
    private val stationDao: StationDao,
    private val audioFader: AudioFader
) {
    private val exceptionHandler = CoroutineExceptionHandler { _, throwable ->
        audioFader.restoreImmediately()
        fail("Playback error: ${throwable.message ?: throwable.javaClass.simpleName}")
    }
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default + exceptionHandler)

    private val _state = MutableStateFlow(RadioUiState())
    val state: StateFlow<RadioUiState> = _state.asStateFlow()

    private var monitorJob: Job? = null
    private var playlistTracks: List<SpotifyTrack> = emptyList()
    private val shuffledQueue: ArrayDeque<SpotifyTrack> = ArrayDeque()
    private var useNativePlaylistFallback: Boolean = false
    private var nativeObservedTrackUri: String = ""
    private var currentTrack: SpotifyTrack? = null
    private var modeBeforePause: RadioMode = RadioMode.PODCAST
    private var savedPodcastPosMs: Long = 0L
    private var lastPersistedElapsedMs: Long = 0L
    private var currentSongStartedElapsedMs: Long = 0L
    private var transitioning: Boolean = false

    fun startStation(station: StationEntity) {
        CrashReporter.log("startStation(${station.name}, show=${station.showName}, ep=${station.episodeName}, pl=${station.playlistName})")
        monitorJob?.cancel()
        scope.launch {
            try {
                transitioning = true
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
                    useNativePlaylistFallback = true
                    playlistTracks = emptyList()
                    shuffledQueue.clear()
                }

                val chapters = if (station.useSmartChapters) {
                    runCatching {
                        chapterResolver.resolveChapters(
                            showName = station.showName,
                            episodeName = station.episodeName,
                            description = station.episodeDescription,
                            durationMs = station.episodeDurationMs
                        )
                    }.getOrDefault(emptyList())
                } else emptyList()

                val source = chapters.firstOrNull()?.source ?: ChapterSource.TIMER_FALLBACK
                savedPodcastPosMs = station.lastPodcastPositionMs.coerceAtLeast(0L)

                val connectRes = runCatching { remoteController.ensureConnected() }
                    .getOrElse { Result.failure(it) }
                if (connectRes.isFailure) {
                    fail("Could not connect to Spotify app: ${connectRes.exceptionOrNull()?.message}")
                    return@launch
                }

                _state.value = _state.value.copy(
                    chapters = chapters,
                    chapterSource = source
                )

                transitioning = false
                enterPodcastBlock(station, applyRewind = false)
                startMonitorLoop()
            } catch (t: Throwable) {
                audioFader.restoreImmediately()
                fail("Couldn't start station: ${t.message ?: t.javaClass.simpleName}")
            }
        }
    }

    private suspend fun enterPodcastBlock(
        station: StationEntity,
        applyRewind: Boolean,
        smoothCrossfade: Boolean = false
    ) {
        transitioning = true
        var savedVol: Int? = null
        try {
            if (smoothCrossfade) {
                _state.value = _state.value.copy(statusMessage = "Fading back to talk…")
                savedVol = audioFader.fadeOut(durationMs = 1100L)
            }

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
            transitioning = false
        }
    }

    private suspend fun enterMusicBreak(station: StationEntity) {
        transitioning = true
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
            delay(280L)
            audioFader.fadeIn(targetVolume = savedVol, durationMs = 1650L)
        } finally {
            audioFader.restoreImmediately()
            transitioning = false
        }
    }

    private suspend fun playNextSongInBreak(station: StationEntity) {
        val currentIdx = _state.value.songIndexInBreak
        val total = _state.value.totalSongsInBreak
        if (currentIdx >= total) {
            enterPodcastBlock(station, applyRewind = true, smoothCrossfade = true)
            return
        }

        val nextNumber = currentIdx + 1

        if (useNativePlaylistFallback) {
            currentTrack = null
            currentSongStartedElapsedMs = SystemClock.elapsedRealtime()
            nativeObservedTrackUri = ""
            if (nextNumber == 1) {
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
            enterPodcastBlock(station, applyRewind = true)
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
            nowPlayingTitle = nextTrack.name,
            nowPlayingSubtitle = nextTrack.artistDisplay,
            artworkUrl = nextTrack.imageUrl ?: station.playlistImageUrl,
            currentPositionMs = 0L,
            currentDurationMs = nextTrack.durationMs,
            songIndexInBreak = nextNumber,
            breakReasonLabel = "TRACK $nextNumber OF $total · ${station.playlistName}",
            statusMessage = "Playing track $nextNumber of $total"
        )
    }

    private fun startMonitorLoop() {
        monitorJob?.cancel()
        monitorJob = scope.launch {
            while (isActive) {
                delay(500L)
                if (transitioning) continue

                val st = _state.value
                val station = st.activeStation ?: continue
                val snap = remoteController.playerSnapshot.value

                when (st.mode) {
                    RadioMode.PODCAST -> {
                        if (snap.trackUri == station.episodeUri) {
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

                            val hitSegmentEnd = !snap.isPaused && estPos >= st.segmentTargetEndMs
                            val hitEpisodeEnd = !snap.isPaused && dur > 0L && estPos >= dur - 2_000L
                            if (hitSegmentEnd || hitEpisodeEnd) {
                                enterMusicBreak(station)
                            }
                        }
                    }

                    RadioMode.MUSIC -> {
                        val elapsedSinceStart = SystemClock.elapsedRealtime() - currentSongStartedElapsedMs

                        if (useNativePlaylistFallback) {
                            if (snap.trackUri.startsWith("spotify:track:")) {
                                if (nativeObservedTrackUri.isBlank()) {
                                    nativeObservedTrackUri = snap.trackUri
                                }
                                if (snap.trackUri == nativeObservedTrackUri) {
                                    val estPos = snap.estimatedPositionMs()
                                    _state.value = st.copy(
                                        nowPlayingTitle = snap.trackName.ifBlank { st.nowPlayingTitle },
                                        nowPlayingSubtitle = snap.artistName.ifBlank { st.nowPlayingSubtitle },
                                        currentPositionMs = estPos,
                                        currentDurationMs = snap.durationMs,
                                        isPaused = snap.isPaused
                                    )
                                } else if (elapsedSinceStart > 4_000L) {
                                    // Spotify advanced to the next shuffled track in the playlist
                                    val nextIdx = st.songIndexInBreak + 1
                                    if (nextIdx > st.totalSongsInBreak) {
                                        transitioning = true
                                        enterPodcastBlock(station, applyRewind = true, smoothCrossfade = true)
                                        transitioning = false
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
                            }
                            continue
                        }

                        val track = currentTrack ?: continue

                        if (snap.trackUri == track.uri) {
                            val estPos = snap.estimatedPositionMs()
                            val dur = if (snap.durationMs > 0L) snap.durationMs else track.durationMs
                            _state.value = st.copy(
                                currentPositionMs = estPos,
                                currentDurationMs = dur,
                                isPaused = snap.isPaused
                            )

                            val nearEnd = dur > 5_000L && estPos >= dur - 1_500L
                            if (elapsedSinceStart > 4_000L && nearEnd) {
                                transitioning = true
                                playNextSongInBreak(station)
                                transitioning = false
                            }
                        } else if (elapsedSinceStart > 4_500L && snap.trackUri.isNotBlank()) {
                            // Spotify auto-advanced to another track because our song finished
                            transitioning = true
                            playNextSongInBreak(station)
                            transitioning = false
                        }
                    }

                    else -> Unit
                }
            }
        }
    }

    fun togglePlayPause() {
        val st = _state.value
        if (st.activeStation == null) return
        scope.launch {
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
                    st.activeStation.let { stationDao.updateProgress(it.id, savedPodcastPosMs) }
                }
                val res = remoteController.pause()
                if (res.isSuccess) {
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
        val st = _state.value
        val station = st.activeStation ?: return
        if (transitioning) return
        scope.launch {
            when (st.mode) {
                RadioMode.PODCAST -> {
                    savedPodcastPosMs = st.currentPositionMs
                    enterMusicBreak(station)
                }
                RadioMode.MUSIC -> {
                    enterPodcastBlock(station, applyRewind = true, smoothCrossfade = true)
                }
                RadioMode.PAUSED -> {
                    if (modeBeforePause == RadioMode.PODCAST) {
                        enterMusicBreak(station)
                    } else {
                        enterPodcastBlock(station, applyRewind = true, smoothCrossfade = true)
                    }
                }
                else -> Unit
            }
        }
    }

    fun skipSong() {
        val st = _state.value
        val station = st.activeStation ?: return
        if (st.mode != RadioMode.MUSIC || transitioning) return
        scope.launch {
            transitioning = true
            playNextSongInBreak(station)
            transitioning = false
        }
    }

    fun stopBroadcast() {
        monitorJob?.cancel()
        audioFader.restoreImmediately()
        val station = _state.value.activeStation
        scope.launch {
            if (station != null && savedPodcastPosMs > 0L) {
                stationDao.updateProgress(station.id, savedPodcastPosMs)
            }
            remoteController.pause()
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
        transitioning = false
        _state.value = _state.value.copy(
            mode = RadioMode.ERROR,
            isPaused = true,
            statusMessage = message
        )
    }
}
