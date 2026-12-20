package com.kuntradio.app.radio

import android.os.SystemClock
import com.kuntradio.app.data.StationDao
import com.kuntradio.app.data.StationEntity
import com.kuntradio.app.data.crossedHeard
import com.kuntradio.app.spotify.SpotifyEpisode
import com.kuntradio.app.spotify.RemotePlayerSnapshot
import com.kuntradio.app.spotify.SpotifyRemoteController
import com.kuntradio.app.spotify.SpotifyTrack
import com.kuntradio.app.spotify.SpotifyWebApi
import com.kuntradio.app.radio.fx.DjContext
import com.kuntradio.app.radio.fx.DjLines
import com.kuntradio.app.radio.fx.EngineFx
import com.kuntradio.app.radio.fx.FxGate
import com.kuntradio.app.radio.fx.GapControl
import com.kuntradio.app.radio.fx.GapPlan
import com.kuntradio.app.radio.fx.GapSkip
import com.kuntradio.app.radio.fx.HandoverResult
import com.kuntradio.app.radio.fx.fadeInAfterHandoverMs
import com.kuntradio.app.radio.fx.HANDOVER_LINE_MS
import com.kuntradio.app.radio.fx.Handover
import com.kuntradio.app.radio.fx.djLines
import com.kuntradio.app.radio.fx.handoverLineText
import com.kuntradio.app.radio.fx.lastSongOf
import com.kuntradio.app.radio.fx.markHandover
import com.kuntradio.app.radio.fx.pipsDueAt
import com.kuntradio.app.radio.fx.pipsWaitMs
import com.kuntradio.app.radio.fx.planGap
import com.kuntradio.app.radio.fx.runHandoverGap
import com.kuntradio.app.radio.fx.shouldPlayPips
import com.kuntradio.app.util.CrashReporter
import kotlinx.coroutines.CoroutineExceptionHandler
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.asCoroutineDispatcher
import kotlinx.coroutines.cancelAndJoin
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull
import java.time.LocalTime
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
    val statusMessage: String? = null,
    /** "That was <title> · <artist>" for 8 s after a song ends inside a break; else null. */
    val handoverLine: String? = null,
    /** The song that most recently ended in a break (kept until the next one ends or a new station). */
    val lastSongTitle: String? = null,
    val lastSongArtist: String? = null,
    /** True during the handover gap (programme paused, sweeper / DJ voice playing). */
    val isHandover: Boolean = false,
    /** In PAUSED: the mode the pause came from (the engine's modeBeforePause); null otherwise/unknown. */
    val pausedFrom: RadioMode? = null,
    /**
     * Talk <-> music hand-offs so far (v3.6.0): +1 in the same update that flips the mode, see
     * [com.kuntradio.app.radio.fx.markHandover]. Kept across stations for the engine's lifetime.
     */
    val handoverCount: Int = 0,
    /** clock() ms of the latest hand-off (0 before the first). */
    val handoverAtMs: Long = 0L
) {
    val isOnAir: Boolean
        get() = mode == RadioMode.PODCAST || mode == RadioMode.MUSIC

    /** PODCAST only: ms left until the planned music break (never negative); null otherwise. */
    val msUntilBreak: Long?
        get() = if (mode == RadioMode.PODCAST && segmentTargetEndMs > 0L) {
            (segmentTargetEndMs - currentPositionMs).coerceAtLeast(0L)
        } else null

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
 * - v3.6.5: every Spotify command goes through `engineCommand { }` (stamps the command time), so
 *   the monitor can tell the user's Next / Previous in Spotify (headphones, car) from the engine's
 *   own changes ([classifySkip]) and step stations ([stepStation]).
 */
class RadioEngine(
    private val webApi: SpotifyWebApi,
    private val remoteController: SpotifyRemoteController,
    private val chapterResolver: ChapterResolver,
    private val stationDao: StationDao,
    private val audioFader: AudioFader,
    /** Sweepers, DJ voice, power blips and pips (see [EngineFx]). */
    private val fx: EngineFx,
    /** Monotonic ms clock for DJ timing and the handover line's expiry. */
    private val clock: () -> Long = { SystemClock.elapsedRealtime() },
    private val localTime: () -> LocalTime = { LocalTime.now() },
    /**
     * Called on the engine thread when talk playback of an episode is at or past the heard position
     * (3 min). Returns true when it marked the episode (handed off): the engine then never calls it
     * again for that id in this process. False (nothing to mark yet, e.g. no check has recorded the
     * episode) and it is called again on later ticks. Must return quickly (hand work to another thread).
     */
    private val onEpisodeHeard: (String) -> Boolean = { false }
) {
    companion object {
        /** Treat the episode as finished this close to its end. */
        private const val EPISODE_END_MARGIN_MS = 2_000L
        /** Ignore Spotify's "playing" state for this long after we pause (snapshot lag). */
        private const val PAUSE_SETTLE_MS = 1_500L
        /** Handover gap: how long Spotify may take to accept the pause before we hand over the old way. */
        private const val GAP_PAUSE_TIMEOUT_MS = 1_500L
        /** Handover gap: how long Spotify may take to REPORT paused before we hand over the old way. */
        private const val GAP_PAUSE_CONFIRM_MS = 600L
        /** Handover gap: let the paused player's audio drain before the volume comes back up. */
        private const val GAP_SETTLE_MS = 80L
        /** Fade length when Spotify is already paused (nothing audible to fade). */
        private const val FADE_WHEN_PAUSED_MS = 120L
        /** After the pips fire, wait this long before scheduling the next hour (no double pips). */
        private const val PIPS_REARM_MS = 5_000L
        /** Radio-style handover: the outgoing programme fades down over this long... */
        private const val HANDOVER_FADE_OUT_MS = 2_200L
        /** ...and the incoming one fades up over this long, straight after (no sweeper, no voice). */
        private const val HANDOVER_FADE_IN_MS = 2_600L
        /** Back to a podcast after a break it restarts at least this far before where it faded out. */
        private const val HANDOVER_REWIND_MS = 15_000L
        private const val HANDOVERS_ARE_PLAIN_FADES = true
        /** Sign-off fade before Spotify is paused. */
        private const val SIGN_OFF_FADE_MS = 400L
        /** "Long ago": makes the station ID due at the first handover. */
        private const val LONG_AGO_MS = Long.MIN_VALUE / 4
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
    /** Episodes onEpisodeHeard has marked in this process (not called again for them). */
    private val heardEpisodeIds = HashSet<String>()
    private var currentSongStartedElapsedMs: Long = 0L
    /** Set when the current episode reached its end; the next return-to-talk advances episodes. */
    private var episodeFinished: Boolean = false
    /** When the DJ last said the station ID / the time (clock() ms). */
    private var lastIdAtMs: Long = LONG_AGO_MS
    private var lastTimeCheckAtMs: Long = LONG_AGO_MS
    /** clock() ms at which [RadioUiState.handoverLine] is cleared by the monitor loop. */
    private var handoverLineExpiresAtMs: Long = 0L
    private var pipsJob: Job? = null
    private var signOnFxJob: Job? = null
    /** A gap a user action interrupted: the next handover goes direct, once. */
    private val gapSkip = GapSkip()
    /** The handover whose gap is running (for [gapSkip]). */
    private var currentHandover: Handover? = null
    /** A Pause interrupted this handover's gap: Resume finishes it (direct) instead of resuming the old tail. */
    private var resumeInto: Handover? = null

    // ---- Headphone / car Next & Previous (v3.6.5, see SkipDetection.kt) ----
    /** SystemClock.elapsedRealtime() of the latest Spotify command the engine issued (or action start). */
    private var lastEngineCommandElapsedMs: Long = 0L
    /** The player as the previous monitor tick saw it ("" = none yet; reset when an action starts). */
    private var prevSkipUri: String = ""
    private var prevSkipPositionMs: Long = 0L
    private var prevSkipDurationMs: Long = 0L
    /**
     * Talk: a tick has seen the station's episode playing since the last action reset / engine
     * command. The "foreign item = Next" rule fires only while set (see SkipInputs.sawExpectedSinceAction).
     */
    private var sawExpectedSinceAction: Boolean = false

    private fun stampEngineCommand() {
        lastEngineCommandElapsedMs = SystemClock.elapsedRealtime()
        // Any engine play (or other command) must be seen to land again before a foreign item counts
        sawExpectedSinceAction = false
    }

    /**
     * Every Spotify playback command the engine issues goes through here, so the player changes it
     * causes are never read as the user pressing Next / Previous. Stamped right before the command
     * and again when it returns (playUriAtPosition can take seconds: the grace counts from the end).
     */
    private inline fun <T> engineCommand(command: () -> T): T {
        stampEngineCommand()
        try {
            return command()
        } finally {
            stampEngineCommand()
        }
    }

    private fun resetSkipSnapshot() {
        prevSkipUri = ""
        prevSkipPositionMs = 0L
        prevSkipDurationMs = 0L
        sawExpectedSinceAction = false
    }

    /** A handover gap that has been decided on (lines picked, sounds gated) but not run yet. */
    private class PreparedGap(val handover: Handover, val gate: FxGate, val dj: DjLines, val plan: GapPlan, val nowMs: Long)

    /** The engine's side of a handover gap (see [runHandoverGap]). */
    private val gapControl = object : GapControl {
        override suspend fun pauseProgramme(): Boolean {
            val paused = withTimeoutOrNull(GAP_PAUSE_TIMEOUT_MS) { engineCommand { remoteController.pause() } }?.isSuccess == true
            if (!paused) {
                CrashReporter.log("Handover: Spotify pause failed; direct handover")
                return false
            }
            // Raise the volume only once Spotify reports paused, so no programme leaks at full level
            val confirmed = withTimeoutOrNull(GAP_PAUSE_CONFIRM_MS) {
                remoteController.playerSnapshot.first { it.isPaused }
            } != null
            if (!confirmed) {
                CrashReporter.log("Handover: pause not confirmed; direct handover")
                return false
            }
            delay(GAP_SETTLE_MS)
            return true
        }

        override fun raiseForGap() = audioFader.raiseForGap()
        override fun duckForProgramme() = audioFader.duckForProgramme()

        override fun handoverStarted() {
            _state.value = _state.value.copy(isHandover = true)
        }

        override fun handoverEnded(cancelled: Boolean) {
            if (cancelled) currentHandover?.let(gapSkip::interrupted)
            val st = _state.value
            _state.value = st.copy(isHandover = false, handoverLine = if (cancelled) null else st.handoverLine)
        }
    }

    /**
     * Runs [block] as the single active action: cancels the previous action and the monitor
     * loop first, then (optionally) restarts the monitor once the action completes.
     */
    private fun runAction(
        restartMonitor: Boolean = true,
        beforeCancel: (() -> Unit)? = null,
        block: suspend () -> Unit
    ) {
        scope.launch {
            // Runs on the engine thread before anything is cancelled (see pauseForAudioBecomingNoisy)
            beforeCancel?.invoke()
            val me = coroutineContext[Job]
            val previousAction = actionJob
            val previousMonitor = monitorJob
            actionJob = me
            monitorJob = null
            previousMonitor?.cancelAndJoin()
            previousAction?.cancelAndJoin()
            // A new action: nothing the player did before it is compared with what follows
            stampEngineCommand()
            resetSkipSnapshot()
            try {
                block()
                // An interrupted gap is skipped only by the handover the interrupting action makes
                gapSkip.clear()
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
        runAction { startStationNow(station) }
    }

    @Volatile private var followedShowIds: Set<String>? = null

    /** Publish successful library loads (including empty ones). Clear on logout. */
    fun updateFollowedShows(ids: Set<String>?) {
        followedShowIds = ids?.toSet()
    }

    /**
     * Headphone / car Next (+1) or Previous (-1): tunes the neighbouring saved station on the dial
     * (wraps; see [neighbourStation]) exactly like a dial retune, resuming its saved episode and
     * position. With a single station it restarts that station at its saved position, so the item
     * Spotify skipped to does not keep playing. Callable from any thread, including from inside the
     * monitor loop (it only launches a new action, which cancels the monitor; it never joins).
     */
    fun stepStation(delta: Int) {
        if (delta == 0) return
        val now = _state.value
        if (now.activeStation == null || now.mode == RadioMode.IDLE) return
        runAction {
            val st = _state.value
            val active = st.activeStation ?: return@runAction
            if (st.mode == RadioMode.IDLE) return@runAction
            // Keep the place in the station we leave (the monitor only persists every 5 s)
            if ((st.isOnAir || st.mode == RadioMode.PAUSED) && savedPodcastPosMs > 0L) {
                try {
                    stationDao.updateProgress(active.id, savedPodcastPosMs)
                } catch (t: Throwable) {
                    if (t is kotlinx.coroutines.CancellationException) throw t
                    CrashReporter.log("stepStation: saving progress failed: ${t.message}")
                }
            }
            val stations = try {
                stationDao.allById()
            } catch (t: Throwable) {
                if (t is kotlinx.coroutines.CancellationException) throw t
                CrashReporter.log("stepStation: reading stations failed: ${t.message}")
                emptyList()
            }
            val current = stations.firstOrNull { it.id == active.id }
                ?: if (st.isOnAir || st.mode == RadioMode.PAUSED) {
                    active.copy(lastPodcastPositionMs = savedPodcastPosMs)
                } else active
            val dial = followedDial(stations, current, followedShowIds) { it.showId }
            // A lone eligible station may be different from the one currently playing.
            val target = dial.singleOrNull() ?: neighbourStation(dial, active.id, delta)
            if (target == null) {
                finishBroadcast(active, "No followed stations available")
                return@runAction
            }
            CrashReporter.log("stepStation($delta): ${active.name} -> ${target.name}")
            startStationNow(target)
        }
    }

    /** The body of [startStation]; runs inside an action. */
    private suspend fun startStationNow(station: StationEntity) {
        pacingOverride = null   // the station handed in was just read from the database
        // Retuning from a programme that is on air: silence it now, so the tuning static is all
        // you hear until the new station connects (not the old show for several more seconds).
        val wasOnAir = _state.value.isOnAir && !remoteController.playerSnapshot.value.isPaused
        if (wasOnAir) withTimeoutOrNull(GAP_PAUSE_TIMEOUT_MS) { engineCommand { remoteController.pause() } }
        try {
            restoreShuffleIfNeeded()
            episodeFinished = false
            _state.value = RadioUiState(
                // Hand-offs are counted for the engine's lifetime (the background's pulse never re-fires)
                handoverCount = _state.value.handoverCount,
                handoverAtMs = _state.value.handoverAtMs,
                activeStation = station,
                mode = RadioMode.LOADING,
                nowPlayingTitle = station.name,
                nowPlayingSubtitle = "Tuning signal & loading chapters…",
                artworkUrl = station.episodeImageUrl ?: station.showImageUrl
            )
            signOn()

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
                return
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
        stationIn: StationEntity,
        applyRewind: Boolean,
        smoothCrossfade: Boolean = false
    ) {
        val station = withPacing(stationIn)
        var savedVol: Int? = null
        var gapResult: HandoverResult? = null
        var cued = false
        try {
            // Resume point (with rewind) is computed once and used by the cue and the start alike
            val rewindMs = if (applyRewind) maxOf(station.rewindSeconds * 1000L, HANDOVER_REWIND_MS) else 0L
            val resumePos = (savedPodcastPosMs - rewindMs).coerceAtLeast(0L)

            if (smoothCrossfade) {
                _state.value = _state.value.copy(statusMessage = "Fading back to talk…")
                savedVol = audioFader.fadeOut(durationMs = fadeOutMs(HANDOVER_FADE_OUT_MS))
                val prepared = prepareGap(station, Handover.TO_TALK, savedVol)
                if (prepared != null) {
                    // Cue the episode (load + seek) at volume 0 and hold it paused, so the talk
                    // starts straight after the DJ line instead of after Spotify's load/seek.
                    restoreShuffleIfNeeded()
                    cued = cueEpisodePaused(station.episodeUri, resumePos)
                    gapResult = runGap(prepared, programmeAlreadyPaused = cued)
                }
            }
            restoreShuffleIfNeeded()

            val playRes = if (cued && gapResult != null) {
                engineCommand { remoteController.resume() }.takeIf { it.isSuccess }
                    ?: engineCommand { remoteController.playUriAtPosition(station.episodeUri, resumePos) }
            } else {
                engineCommand { remoteController.playUriAtPosition(station.episodeUri, resumePos) }
            }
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

            // Back from a music break (smoothCrossfade): this update is the talk hand-off moment
            val base = if (smoothCrossfade) markHandover(_state.value, clock()) else _state.value
            _state.value = base.copy(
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
                    "Back to talk · rewound ${rewindMs / 1000L}s"
                } else {
                    "Live talk segment"
                }
            )

            if (smoothCrossfade && savedVol != null) {
                if (gapResult == null) delay(220L)
                // No captured target: a level the user set during the gap (even 0) is kept
                audioFader.fadeIn(durationMs = fadeInAfterHandoverMs(gapResult, HANDOVER_FADE_IN_MS))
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
    private suspend fun returnToTalk(stationIn: StationEntity) {
        val station = withPacing(stationIn)
        noteSongEnded(station)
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
        stopPips()
        restoreShuffleIfNeeded()
        engineCommand { remoteController.pause() }
        audioFader.restoreImmediately()
        // The broadcast ended on its own: same sign-off blip as Stop
        fx.powerOff(fx.gate(audioFader.userVolume()))
        stationDao.updateProgress(station.id, savedPodcastPosMs)
        _state.value = RadioUiState(
            // Hand-offs are counted for the engine's lifetime (the background's pulse never re-fires)
            handoverCount = _state.value.handoverCount,
            handoverAtMs = _state.value.handoverAtMs,
            activeStation = station.copy(lastPodcastPositionMs = savedPodcastPosMs),
            mode = RadioMode.IDLE,
            nowPlayingTitle = "Off Air",
            nowPlayingSubtitle = message,
            artworkUrl = station.episodeImageUrl ?: station.showImageUrl,
            statusMessage = message
        )
    }

    private suspend fun enterMusicBreak(stationIn: StationEntity) {
        val station = withPacing(stationIn)
        try {
            val minSongs = station.minSongsPerBreak.coerceAtLeast(1)
            val maxSongs = station.maxSongsPerBreak.coerceAtLeast(minSongs)
            val songCount = Random.nextInt(minSongs, maxSongs + 1)

            // Smooth radio fade-out of the podcast before bringing music in
            _state.value = _state.value.copy(statusMessage = "Fading out to music…")
            val savedVol = audioFader.fadeOut(durationMs = fadeOutMs(HANDOVER_FADE_OUT_MS))

            // Update saved position right after fade-out finishes
            val snap = remoteController.playerSnapshot.value
            if (snap.trackUri == station.episodeUri) {
                savedPodcastPosMs = snap.estimatedPositionMs()
            }
            stationDao.updateProgress(station.id, savedPodcastPosMs)

            // TO_MUSIC is not pre-cued (the song is chosen and shown by playNextSongInBreak)
            val gapResult = runGap(prepareGap(station, Handover.TO_MUSIC, savedVol))

            // This update is the music hand-off moment (the background's handover pulse)
            _state.value = markHandover(_state.value, clock()).copy(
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
                // No captured target: a level the user set during the gap (even 0) is kept
                audioFader.fadeIn(durationMs = fadeInAfterHandoverMs(gapResult, HANDOVER_FADE_IN_MS))
            }
        } finally {
            audioFader.restoreImmediately()
        }
    }

    private suspend fun playNextSongInBreak(station: StationEntity) {
        noteSongEnded(station)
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
                engineCommand { remoteController.setShuffle(true) }
                val playRes = engineCommand { remoteController.playUri(station.playlistUri) }
                if (playRes.isFailure) {
                    fail("Failed to play playlist: ${playRes.exceptionOrNull()?.message}")
                    return
                }
            } else {
                val skipRes = engineCommand { remoteController.skipNext() }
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

        val playRes = engineCommand { remoteController.playUri(uri) }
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
        if (!before) engineCommand { remoteController.setShuffle(false) }
    }

    /** A shorter fade when Spotify is already paused (e.g. Switch pressed while paused or mid-gap). */
    private fun fadeOutMs(normalMs: Long): Long =
        if (remoteController.playerSnapshot.value.isPaused) FADE_WHEN_PAUSED_MS else normalMs

    /**
     * Decides the handover gap after the fade-out ([preFadeVolume] = fadeOut's return): null (direct
     * handover) when a gap was just interrupted or nothing would be audible. Run it with [runGap],
     * inside the caller's `finally { audioFader.restoreImmediately() }`.
     */
    private fun prepareGap(station: StationEntity, handover: Handover, preFadeVolume: Int): PreparedGap? {
        // v3.6.1: handovers are a plain fade out / fade in. The sweeper + DJ voice gap below is
        // kept dormant (the voice is gone) and never runs.
        if (HANDOVERS_ARE_PLAIN_FADES) return null
        if (gapSkip.consume()) {
            CrashReporter.log("Handover: previous gap was interrupted; direct handover")
            return null
        }
        val gate = fx.gate(preFadeVolume)
        val st = _state.value
        // Back-announce only a song that ended just now (its "That was" line is still showing)
        val freshSong = handover == Handover.TO_TALK && st.handoverLine != null
        val now = clock()
        val dj = djLines(
            DjContext(
                handover = handover,
                frequencyLabel = station.frequencyLabel,
                callSign = station.name,
                showName = station.showName,
                lastSongTitle = if (freshSong) st.lastSongTitle else null,
                lastSongArtist = if (freshSong) st.lastSongArtist else null,
                nowMs = now,
                lastIdAtMs = lastIdAtMs,
                lastTimeCheckAtMs = lastTimeCheckAtMs,
                localTime = localTime(),
                random = Random.Default
            )
        )
        val plan = planGap(gate, dj.sentences) ?: return null
        return PreparedGap(handover, gate, dj, plan, now)
    }

    /** Runs a prepared gap (null -> nothing, direct handover). See [runHandoverGap]. */
    private suspend fun runGap(prepared: PreparedGap?, programmeAlreadyPaused: Boolean = false): HandoverResult? {
        if (prepared == null) return null
        currentHandover = prepared.handover
        val result = try {
            runHandoverGap(
                gapControl, fx.handoverFx(prepared.gate), prepared.plan,
                programmeAlreadyPaused = programmeAlreadyPaused
            )
        } finally {
            currentHandover = null
        } ?: return null
        if (result.spoke) {
            if (prepared.dj.saidStationId) lastIdAtMs = prepared.nowMs
            if (prepared.dj.saidTimeCheck) lastTimeCheckAtMs = prepared.nowMs
        }
        return result
    }

    /**
     * Loads [uri] at [positionMs] (volume is 0 after the fade-out) and pauses it, confirmed paused.
     * False when either step fails: the caller then hands over the old way (gap, then load).
     */
    private suspend fun cueEpisodePaused(uri: String, positionMs: Long): Boolean {
        val play = engineCommand { remoteController.playUriAtPosition(uri, positionMs) }
        if (play.isFailure) {
            CrashReporter.log("Handover: cue failed (${play.exceptionOrNull()?.message}); load after the gap")
            return false
        }
        return gapControl.pauseProgramme()
    }

    /**
     * Records the song that is ending inside a break: lastSongTitle/Artist and an 8 s handover line.
     * Called before the engine moves to the next song or back to talk; idempotent within one move.
     */
    private fun noteSongEnded(station: StationEntity) {
        val st = _state.value
        val (title, artist) = lastSongOf(st, modeBeforePause, station.playlistName) ?: return
        handoverLineExpiresAtMs = clock() + HANDOVER_LINE_MS
        _state.value = st.copy(
            lastSongTitle = title,
            lastSongArtist = artist.ifBlank { null },
            handoverLine = handoverLineText(title, artist)
        )
    }

    /**
     * Sign-on at tune-in: the power-on blip is fired (not waited for: 0 ms added before the
     * programme). The TUNE_IN voice line is skipped; the station ID is made due at the first
     * handover instead, and the time check is held back so that handover carries the ID.
     */
    private fun signOn() {
        lastIdAtMs = LONG_AGO_MS
        lastTimeCheckAtMs = clock()
        handoverLineExpiresAtMs = 0L
        gapSkip.clear()
        resumeInto = null
        signOnFxJob?.cancel()
        val gate = fx.gate(audioFader.userVolume())
        signOnFxJob = scope.launch { fx.powerOn(gate) }
        // v3.6.1: no hourly time signal, so startPips() is not called (kept dormant)
    }

    /** One hourly-pips coroutine per broadcast; a new station does not start a second one. */
    private fun startPips() {
        if (pipsJob?.isActive == true) return
        pipsJob = scope.launch {
            while (isActive) {
                // Short chunks re-read the wall clock: delay() does not count deep sleep
                delay(pipsWaitMs(localTime()))
                if (!pipsDueAt(localTime())) continue  // early, or woke too late: wait again
                if (shouldPlayPips(_state.value, audioFader.inTransition)) {
                    fx.pips(fx.gate(audioFader.userVolume()))
                }
                delay(PIPS_REARM_MS)
            }
        }
    }

    private fun stopPips() {
        pipsJob?.cancel()
        pipsJob = null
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
        try {
            monitorTickBody()
        } finally {
            // The previous snapshot for the next tick's skip check: the player as it is after this
            // tick (including any transition the tick ran inline). An action that starts resets it.
            val after = remoteController.playerSnapshot.value
            prevSkipUri = after.trackUri
            prevSkipPositionMs = after.estimatedPositionMs()
            prevSkipDurationMs = after.durationMs
            val now = _state.value
            if (now.mode == RadioMode.PODCAST && after.trackUri.isNotBlank() &&
                after.trackUri == now.activeStation?.episodeUri
            ) sawExpectedSinceAction = true
        }
    }

    /**
     * Headphone / car Next or Previous pressed while Spotify had the media buttons: Spotify skipped
     * its own item. Read from the change since the previous tick (see [classifySkip]).
     */
    private fun detectUserSkip(st: RadioUiState, station: StationEntity, snap: RemotePlayerSnapshot): SkipKind {
        if (st.mode != RadioMode.PODCAST && st.mode != RadioMode.MUSIC) return SkipKind.NONE
        return classifySkip(
            SkipInputs(
                mode = st.mode,
                expectedUri = if (st.mode == RadioMode.PODCAST) station.episodeUri else currentTrack?.uri,
                prevUri = prevSkipUri,
                prevPositionMs = prevSkipPositionMs,
                prevDurationMs = prevSkipDurationMs,
                uri = snap.trackUri,
                positionMs = snap.estimatedPositionMs(),
                isPaused = snap.isPaused,
                msSinceEngineCommand = SystemClock.elapsedRealtime() - lastEngineCommandElapsedMs,
                nativeFallback = useNativePlaylistFallback,
                sawExpectedSinceAction = sawExpectedSinceAction
            )
        )
    }

    private suspend fun monitorTickBody() {
        if (_state.value.handoverLine != null && clock() >= handoverLineExpiresAtMs) {
            _state.value = _state.value.copy(handoverLine = null)
        }
        val st = _state.value
        val station = st.activeStation ?: return
        val snap = remoteController.playerSnapshot.value

        when (val skip = detectUserSkip(st, station, snap)) {
            SkipKind.NEXT, SkipKind.PREVIOUS -> {
                CrashReporter.log("User $skip in Spotify (${snap.trackUri} after $prevSkipUri); stepping station")
                // One press, one step: a foreign item that stays does not step again until the
                // (new) station's episode has been seen playing
                sawExpectedSinceAction = false
                // Launch, never join: the new action cancels (and joins) this monitor loop
                stepStation(if (skip == SkipKind.NEXT) 1 else -1)
                return
            }
            SkipKind.NONE -> Unit
        }

        when (st.mode) {
            RadioMode.PODCAST -> {
                if (snap.trackUri != station.episodeUri) return
                val estPos = snap.estimatedPositionMs()
                val dur = if (snap.durationMs > 0L) snap.durationMs else station.episodeDurationMs
                savedPodcastPosMs = estPos

                if (crossedHeard(estPos) && station.episodeId.isNotBlank() && station.episodeId !in heardEpisodeIds) {
                    val marked = try {
                        onEpisodeHeard(station.episodeId)
                    } catch (t: Throwable) {
                        CrashReporter.log("Heard hook failed: ${t.message}")
                        true   // don't retry a failing hook every tick
                    }
                    // Remembered only once the mark took: an episode a later check records is still marked
                    if (marked) heardEpisodeIds.add(station.episodeId)
                }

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
                // M2: resumed from Spotify / headphones / lock screen instead of from KBEL FM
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
                    resumeInto = null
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
                    noteSongEnded(station)
                    nativeObservedTrackUri = snap.trackUri
                    currentSongStartedElapsedMs = SystemClock.elapsedRealtime()
                    _state.value = _state.value.copy(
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

    /**
     * Replaces the pacing fields of the active station in memory when it is [stationId], on the
     * engine thread without cancelling anything: the running broadcast uses the new pacing from its
     * next segment / break, and later writes of the station (episode advance) keep it.
     */
    fun updateActivePacing(
        stationId: Long, minPod: Int, maxPod: Int, minSongs: Int, maxSongs: Int, rewindSec: Int, smartChapters: Boolean
    ) {
        scope.launch {
            val st = _state.value
            val station = st.activeStation ?: return@launch
            if (station.id != stationId) return@launch
            val updated = station.copy(
                minPodcastMinutes = minPod,
                maxPodcastMinutes = maxPod,
                minSongsPerBreak = minSongs,
                maxSongsPerBreak = maxSongs,
                rewindSeconds = rewindSec,
                useSmartChapters = smartChapters
            )
            pacingOverride = updated
            _state.value = st.copy(activeStation = updated)
        }
    }

    /** Pacing set while on air; actions carry older station copies, so segment entry points re-apply it. */
    private var pacingOverride: StationEntity? = null

    private fun withPacing(s: StationEntity): StationEntity {
        val o = pacingOverride?.takeIf { it.id == s.id } ?: return s
        return s.copy(
            minPodcastMinutes = o.minPodcastMinutes,
            maxPodcastMinutes = o.maxPodcastMinutes,
            minSongsPerBreak = o.minSongsPerBreak,
            maxSongsPerBreak = o.maxSongsPerBreak,
            rewindSeconds = o.rewindSeconds,
            useSmartChapters = o.useSmartChapters
        )
    }

    fun togglePlayPause() {
        // Don't cancel a station that is still LOADING (or idle/error) for a no-op
        if (!acceptsTransportAction()) return
        runAction {
            val st = _state.value
            if (st.activeStation == null) return@runAction
            if (st.mode == RadioMode.PAUSED && resumeInto != null) {
                // This pause interrupted a handover gap: finish that handover (direct, no gap)
                // instead of resuming the tail of the programme it was leaving.
                val target = resumeInto ?: return@runAction
                resumeInto = null
                val station = st.activeStation
                gapSkip.interrupted(target)
                when (target) {
                    Handover.TO_MUSIC -> enterMusicBreak(station)
                    Handover.TO_TALK -> returnToTalk(station)
                    Handover.TUNE_IN -> Unit
                }
            } else if (st.mode == RadioMode.PAUSED || st.isPaused) {
                val res = engineCommand { remoteController.resume() }
                if (res.isSuccess) {
                    _state.value = _state.value.copy(
                        mode = if (st.mode == RadioMode.PAUSED) modeBeforePause else st.mode,
                        isPaused = false,
                        statusMessage = "Resumed"
                    )
                }
            } else if (st.isOnAir) {
                pauseOnAir(st, st.activeStation)
            }
        }
    }

    /** The pause branch of [togglePlayPause] (also used by [pauseForAudioBecomingNoisy]). */
    private suspend fun pauseOnAir(st: RadioUiState, station: StationEntity) {
        modeBeforePause = st.mode
        // Set when this action just interrupted a handover gap (see GapControl.handoverEnded)
        resumeInto = gapSkip.pending
        // A pips clip already playing stops with the programme
        fx.stopAll()
        if (st.mode == RadioMode.PODCAST) {
            stationDao.updateProgress(station.id, savedPodcastPosMs)
        }
        val res = engineCommand { remoteController.pause() }
        if (res.isSuccess) {
            pausedAtElapsedMs = SystemClock.elapsedRealtime()
            _state.value = _state.value.copy(
                mode = RadioMode.PAUSED,
                isPaused = true,
                pausedFrom = modeBeforePause,
                statusMessage = "Broadcast paused"
            )
        }
    }

    /**
     * Headphones unplugged (ACTION_AUDIO_BECOMING_NOISY): pause through the same action as the
     * Pause button, never resume. Before the running action or monitor (a handover in flight) is cancelled, the
     * fader forgets its saved level without writing it, so neither the cancelled action's
     * `finally { restoreImmediately() }` nor anything after it puts the headphone level on the
     * loudspeaker; the cancel is issued in the same engine-thread step, so the old job runs no
     * further code but its finally blocks.
     */
    fun pauseForAudioBecomingNoisy() {
        if (!acceptsTransportAction()) return
        if (_state.value.mode == RadioMode.PAUSED || _state.value.isPaused) return
        runAction(beforeCancel = {
            audioFader.forgetSavedLevel()
            // A handover runs in the action job or inline in the monitor loop: cancel both now
            // (runAction then joins them as usual).
            actionJob?.cancel()
            monitorJob?.cancel()
        }) {
            val st = _state.value
            val station = st.activeStation ?: return@runAction
            if (st.isOnAir && !st.isPaused) pauseOnAir(st, station)
        }
    }

    fun switchNow() {
        if (!acceptsTransportAction()) return
        runAction {
            val st = _state.value
            val station = st.activeStation ?: return@runAction
            // Switch while paused after a Pause interrupted a gap: its target is the same
            // handover, so finish it direct (no second gap).
            resumeInto?.let { gapSkip.interrupted(it) }
            resumeInto = null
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

    fun stopBroadcast(quiet: Boolean = false) {
        runAction(restartMonitor = false) {
            // Any handover was cancelled by runAction (its effects stopped, volume restored)
            stopPips()
            signOnFxJob?.cancel()
            fx.stopAll()
            gapSkip.clear()
            resumeInto = null
            audioFader.restoreImmediately()
            val st = _state.value
            val wasActive = st.mode != RadioMode.IDLE
            val station = st.activeStation
            try {
                // Sign-off: a short fade of a programme that is actually playing, then pause
                if (st.isOnAir && !remoteController.playerSnapshot.value.isPaused) {
                    audioFader.fadeOut(durationMs = SIGN_OFF_FADE_MS)
                }
                if (station != null && savedPodcastPosMs > 0L) {
                    stationDao.updateProgress(station.id, savedPodcastPosMs)
                }
                restoreShuffleIfNeeded()
                engineCommand { remoteController.pause() }
            } finally {
                // Volume back (Spotify is paused now) before the blip, so the blip is audible
                audioFader.restoreImmediately()
            }
            // Sign-off blip, at the user's volume. RadioFx is an app singleton and is never
            // released on stop, so nothing cuts the 350 ms clip short.
            if (!quiet && station != null && wasActive) fx.powerOff(fx.gate(audioFader.userVolume()))
            episodeFinished = false
            _state.value = RadioUiState(
                // Hand-offs are counted for the engine's lifetime (the background's pulse never re-fires)
                handoverCount = _state.value.handoverCount,
                handoverAtMs = _state.value.handoverAtMs,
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
