package com.kuntradio.app.radio.fx

import com.kuntradio.app.radio.RadioMode
import com.kuntradio.app.radio.RadioUiState
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.withTimeoutOrNull

/*
 * Handover sequencing for the radio engine, kept out of RadioEngine so it runs in JVM tests.
 *
 * A handover gap is: Spotify paused -> media volume back to the user's level -> sweeper -> DJ line
 * -> media volume to 0 -> (engine starts the next programme and fades in).
 */

/** The app's own sounds for one handover gap. Implementations apply the [FxGate] themselves. */
interface HandoverFx {
    /** Plays one sweeper and suspends for it; returns the ms waited (0 when gated). */
    suspend fun sweeper(): Long
    /** Speaks [lines]; true only when the whole batch was spoken. */
    suspend fun speak(lines: List<String>): Boolean
    /** Silences sweeper and voice at once. */
    fun stopAll()
}

data class HandoverResult(val sweeperMs: Long, val spoke: Boolean)

/** Upper bound for the effects part of one gap (sweeper + speech). */
const val HANDOVER_MAX_TOTAL_MS = 6_000L

/**
 * Sweeper, then speech (when [lines] is not empty), together bounded by [maxTotalMs].
 * A failing effect is skipped, never thrown. On timeout the effects are stopped and what was done so
 * far is returned. Cancelling the caller calls [HandoverFx.stopAll] once and rethrows.
 */
suspend fun runHandover(fx: HandoverFx, lines: List<String>, maxTotalMs: Long = HANDOVER_MAX_TOTAL_MS): HandoverResult {
    var sweeperMs = 0L
    var spoke = false
    try {
        val finished = withTimeoutOrNull(maxTotalMs.coerceAtLeast(1L)) {
            sweeperMs = effectOrDefault(0L) { fx.sweeper() }
            if (lines.isNotEmpty()) spoke = effectOrDefault(false) { fx.speak(lines) }
            true
        }
        if (finished == null) fx.stopAll()
    } catch (e: CancellationException) {
        fx.stopAll()
        throw e
    }
    return HandoverResult(sweeperMs, spoke)
}

/** Runs [block]; any failure other than cancellation gives [default]. */
private suspend fun <T> effectOrDefault(default: T, block: suspend () -> T): T = try {
    block()
} catch (e: CancellationException) {
    throw e
} catch (e: Exception) {
    default
}

/** What a gap will contain. [sweeper] false means only speech; [lines] empty means only a sweeper. */
data class GapPlan(val sweeper: Boolean, val lines: List<String>)

/**
 * The gate for a handover. [preFadeVolume] must be the user's level from before the fade-out
 * (AudioFader.fadeOut's return), never the live, faded-down volume, or every sound is gated off.
 */
fun handoverGate(preFadeVolume: Int, ringerMode: Int, sweepersOn: Boolean, voiceOn: Boolean, hourlyOn: Boolean): FxGate =
    FxGate(mediaVolume = preFadeVolume, ringerMode = ringerMode, sweepersOn = sweepersOn, voiceOn = voiceOn, hourlyOn = hourlyOn)

/** The gap's contents, or null when nothing in it would be audible (then no gap at all). */
fun planGap(gate: FxGate, lines: List<String>): GapPlan? {
    val sweeper = canPlayFx(gate)
    val speech = if (canSpeak(gate)) lines else emptyList()
    if (!sweeper && speech.isEmpty()) return null
    return GapPlan(sweeper = sweeper, lines = speech)
}

/** The engine's side of a gap: transport and media volume. */
interface GapControl {
    /** Pauses the programme; true only when it is confirmed paused (safe to raise the volume). */
    suspend fun pauseProgramme(): Boolean
    /** Media volume back to the user's own level (programme is paused). */
    fun raiseForGap()
    /** Media volume to 0, ready for the next programme to start and fade in. */
    fun duckForProgramme()
    fun handoverStarted()
    /** Always called once after [handoverStarted], also when the gap was [cancelled]. */
    fun handoverEnded(cancelled: Boolean)
}

/**
 * Runs one handover gap. Returns null, having changed nothing audible, when [plan] is null or the
 * programme could not be paused: the caller then hands over the old way (straight to the next
 * programme at volume 0). On success the volume is left at 0. On cancellation the effects stop at
 * once and the volume is left at the user's level for the caller's `finally` restore.
 */
suspend fun runHandoverGap(
    control: GapControl,
    fx: HandoverFx,
    plan: GapPlan?,
    maxTotalMs: Long = HANDOVER_MAX_TOTAL_MS,
    programmeAlreadyPaused: Boolean = false
): HandoverResult? {
    if (plan == null) return null
    if (!programmeAlreadyPaused && !control.pauseProgramme()) return null
    control.handoverStarted()
    var cancelled = true
    try {
        control.raiseForGap()
        val result = runHandover(fx, plan.lines, maxTotalMs)
        control.duckForProgramme()
        // Let the 0 volume land (late on Bluetooth absolute-volume devices) before anything plays
        delay(DUCK_SETTLE_MS)
        cancelled = false
        return result
    } finally {
        control.handoverEnded(cancelled)
    }
}

/** Wait after the duck to 0 before the next programme may play or resume. */
const val DUCK_SETTLE_MS = 120L

/** Fade-in after a gap that actually played an effect (both directions). */
const val FADE_IN_AFTER_GAP_MS = 600L

/** The fade-in length: 600 ms after a gap that played a sweeper or speech, else [normalMs]. */
fun fadeInAfterHandoverMs(result: HandoverResult?, normalMs: Long): Long =
    if (result != null && (result.sweeperMs > 0L || result.spoke)) FADE_IN_AFTER_GAP_MS else normalMs

/**
 * Remembers a handover gap that a user action interrupted, so the handover that follows goes
 * direct (no second sweeper/DJ line) exactly once. Engine-thread confined.
 */
class GapSkip {
    /** The handover that was interrupted, until consumed or cleared. */
    var pending: Handover? = null
        private set

    fun interrupted(handover: Handover) { pending = handover }

    /** True (and clears) when the next gap should be skipped. */
    fun consume(): Boolean {
        val skip = pending != null
        pending = null
        return skip
    }

    fun clear() { pending = null }
}

/** Longest single wait of the pips loop: deep sleep is not counted by delay(), so re-check often. */
const val PIPS_CHUNK_MS = 60_000L
/** Pips fire only when the wall clock is at most this far past the hour (woke late -> skip). */
const val PIPS_LATE_TOLERANCE_MS = 2_000L

private fun msIntoHour(now: java.time.LocalTime): Long =
    now.minute * 60_000L + now.second * 1_000L + now.nano / 1_000_000L

/** How long the pips loop sleeps next: until the hour, at most [PIPS_CHUNK_MS]. */
fun pipsWaitMs(now: java.time.LocalTime): Long = minOf(msUntilNextHour(now), PIPS_CHUNK_MS)

/** True when [now] is on the hour or less than 2 s past it. */
fun pipsDueAt(now: java.time.LocalTime): Boolean = msIntoHour(now) < PIPS_LATE_TOLERANCE_MS

/** Hourly pips play only while on air, not paused, outside a handover and outside a volume fade. */
fun shouldPlayPips(state: RadioUiState, volumeInTransition: Boolean): Boolean =
    state.isOnAir && !state.isPaused && !state.isHandover && !volumeInTransition

/**
 * [state] with one more talk <-> music hand-off at [nowMs]. The engine applies it in the same state
 * update that flips the mode, so the background's handover pulse lands on the real moment.
 */
fun markHandover(state: RadioUiState, nowMs: Long): RadioUiState =
    state.copy(handoverCount = state.handoverCount + 1, handoverAtMs = nowMs)

/** A hand-off older than this when the UI first sees it (the app was in the background) gets no pulse. */
const val HANDOVER_PULSE_MAX_AGE_MS = 3_000L

/**
 * True when the background page should get `handoverPulse()` for hand-off number [count]: the page
 * is ready, the count is past the last one handled ([lastHandled]) and the hand-off is fresh
 * ([atMs] on the same clock as [nowMs]). The caller marks [count] handled either way, so a hand-off
 * seen before the page was ready is dropped, not replayed later.
 */
fun handoverPulseDue(count: Int, lastHandled: Int, atMs: Long, nowMs: Long, pageReady: Boolean): Boolean =
    pageReady && count > lastHandled && nowMs - atMs <= HANDOVER_PULSE_MAX_AGE_MS

/** How long "That was ..." stays on the display. */
const val HANDOVER_LINE_MS = 8_000L

/** "That was <title> · <artist>", title only when the artist is blank; null without a title. */
fun handoverLineText(title: String?, artist: String?): String? {
    val t = title?.trim().orEmpty()
    if (t.isEmpty()) return null
    val a = artist?.trim().orEmpty()
    return if (a.isEmpty()) "That was $t" else "That was $t · $a"
}

/** Subtitle the engine shows for a native-fallback song before Spotify reports its real title. */
const val NATIVE_PLACEHOLDER_SUBTITLE = "Shuffled playlist"

/**
 * The song that is ending, as (title, artist), read from the display state the engine fills during
 * MUSIC (from the player snapshot or the chosen track). Null when no song of this break has played
 * yet or only the native-fallback placeholder ([placeholderTitle] = playlist name) is showing.
 */
fun lastSongOf(state: RadioUiState, modeBeforePause: RadioMode, placeholderTitle: String?): Pair<String, String>? {
    val inMusic = state.mode == RadioMode.MUSIC ||
        (state.mode == RadioMode.PAUSED && modeBeforePause == RadioMode.MUSIC)
    if (!inMusic || state.songIndexInBreak < 1) return null
    val title = state.nowPlayingTitle.trim()
    if (title.isEmpty()) return null
    if (title == placeholderTitle && state.nowPlayingSubtitle == NATIVE_PLACEHOLDER_SUBTITLE) return null
    return title to state.nowPlayingSubtitle.trim()
}

/** Car-radio notification title: "88.5 FM" + "CBNB" -> "88.5 CBNB". */
fun notificationTitle(frequencyLabel: String, callSign: String): String {
    val freq = frequencyLabel.trim().replace(Regex("""\s*FM$""", RegexOption.IGNORE_CASE), "").trim()
    return listOf(freq, callSign.trim()).filter { it.isNotEmpty() }.joinToString(" ")
}

/**
 * The notification's text line. Music (MUSIC, or PAUSED inside a break): "<song> · <artist>"
 * (artist omitted if blank or the native-fallback placeholder). Talk: "<show> · <episode>".
 * Other modes: the show alone.
 */
fun notificationContent(state: RadioUiState, showName: String): String = when {
    state.mode == RadioMode.MUSIC ||
        (state.mode == RadioMode.PAUSED && state.totalSongsInBreak > 0) -> notificationText(
        state.nowPlayingTitle,
        state.nowPlayingSubtitle.takeIf { it != NATIVE_PLACEHOLDER_SUBTITLE }.orEmpty()
    )
    state.mode == RadioMode.PODCAST || state.mode == RadioMode.PAUSED ->
        notificationText(showName, state.nowPlayingTitle)
    else -> notificationText(showName, "")
}

/** "<show> · <item>", or whichever of the two is not blank. */
fun notificationText(showName: String, itemTitle: String): String =
    listOf(showName.trim(), itemTitle.trim()).filter { it.isNotEmpty() }.joinToString(" · ")
