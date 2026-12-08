package com.kuntradio.app.radio

import com.kuntradio.app.data.StationEntity
import com.kuntradio.app.ui.design.parseFrequency
import com.kuntradio.app.ui.dialLabel

/*
 * Headphone / car Next and Previous (v3.6.5). The audio plays in the Spotify app, so media buttons
 * normally go to Spotify, which skips its own item. The engine sees that in its 500 ms player-state
 * polling and turns it into a station step. Pure decisions here (tested in SkipDetectionTest).
 */

/** After any engine-issued Spotify command, player changes are the engine's own for this long. */
const val SKIP_COMMAND_GRACE_MS = 4_500L
/**
 * Music: a track change this close to the previous track's end is Spotify's own auto-advance, not a
 * user Next. 13 s because Spotify's Crossfade (up to 12 s) starts the next song that early.
 */
const val SKIP_NATURAL_END_MARGIN_MS = 13_000L
/** Previous = the same item restarted: position fell from at least this... */
const val SKIP_PREVIOUS_FROM_MS = 10_000L
/** ...to below this. */
const val SKIP_PREVIOUS_TO_MS = 3_000L

enum class SkipKind { NONE, NEXT, PREVIOUS }

/**
 * One poll of the player against the previous poll. [expectedUri] is the item the engine wants
 * playing (talk: the station's episode; music: the current song, null in the native fallback).
 */
data class SkipInputs(
    val mode: RadioMode,
    val expectedUri: String?,
    val prevUri: String,
    val prevPositionMs: Long,
    val prevDurationMs: Long,
    val uri: String,
    val positionMs: Long,
    val isPaused: Boolean,
    val msSinceEngineCommand: Long,
    val nativeFallback: Boolean,
    /**
     * Talk: a poll has seen [expectedUri] playing since the last engine action / command. Until then
     * a foreign item is the engine's own play not landed yet (or an item it can't replace, e.g. a
     * Free-tier ad), never a user Next.
     */
    val sawExpectedSinceAction: Boolean
)

/** Whether the change between two polls was the user pressing Next / Previous in Spotify. */
fun classifySkip(i: SkipInputs): SkipKind {
    if (i.mode != RadioMode.PODCAST && i.mode != RadioMode.MUSIC) return SkipKind.NONE
    if (i.isPaused) return SkipKind.NONE
    if (i.msSinceEngineCommand < SKIP_COMMAND_GRACE_MS) return SkipKind.NONE
    if (i.uri.isBlank()) return SkipKind.NONE
    // Talk: once the grace has passed and the station's episode has been seen playing since the last
    // engine action, anything but that episode is a user Next, whatever the previous poll saw (a Next
    // pressed inside the grace is not lost). Before the episode is seen, a foreign item is the
    // engine's own play reported late, or one it can't replace: NONE. The engine clears the flag
    // when it steps, so one press is one step.
    if (i.mode == RadioMode.PODCAST && !i.expectedUri.isNullOrBlank() && i.uri != i.expectedUri) {
        return if (i.sawExpectedSinceAction) SkipKind.NEXT else SkipKind.NONE
    }

    if (i.uri == i.prevUri) {
        return if (i.prevPositionMs >= SKIP_PREVIOUS_FROM_MS && i.positionMs < SKIP_PREVIOUS_TO_MS) {
            SkipKind.PREVIOUS
        } else SkipKind.NONE
    }
    if (i.prevUri.isBlank()) return SkipKind.NONE
    // Talk reaching here is back on (or has no) expected episode: not a skip
    if (i.mode == RadioMode.PODCAST) return SkipKind.NONE
    // Music (API queue or native fallback): only a change well before the song's end
    val next = i.prevDurationMs <= 0L || i.prevPositionMs < i.prevDurationMs - SKIP_NATURAL_END_MARGIN_MS
    return if (next) SkipKind.NEXT else SkipKind.NONE
}

/**
 * The station [delta] steps from [activeId] along the dial: frequency order
 * (`parseFrequency(dialLabel(label))`, labels without one last), ties by id; wraps at both ends.
 * An [activeId] not in [stations] starts before the first (Next) / after the last (Previous).
 * Null with fewer than 2 stations.
 */
fun neighbourStation(stations: List<StationEntity>, activeId: Long, delta: Int): StationEntity? {
    if (stations.size < 2 || delta == 0) return null
    val ordered = stations.sortedWith(
        compareBy<StationEntity> { parseFrequency(dialLabel(it.frequencyLabel)) ?: Float.MAX_VALUE }
            .thenBy { it.id }
    )
    val n = ordered.size
    val idx = ordered.indexOfFirst { it.id == activeId }
    if (idx < 0) return if (delta > 0) ordered.first() else ordered.last()
    val target = Math.floorMod(idx + delta, n)
    return ordered[target].takeIf { it.id != activeId }
}

/* ---------- Media session (car displays, and buttons when Android routes them to KBEL FM) ---------- */

enum class MediaPlayback { PLAYING, PAUSED, STOPPED }

/** PLAYING on air, PAUSED when paused (KBEL or Spotify), STOPPED otherwise (tuning, off air, error). */
fun mediaPlayback(state: RadioUiState): MediaPlayback = when {
    state.mode == RadioMode.PAUSED -> MediaPlayback.PAUSED
    state.isOnAir -> if (state.isPaused) MediaPlayback.PAUSED else MediaPlayback.PLAYING
    else -> MediaPlayback.STOPPED
}

/** Title on the car display: the show name in talk, the song title in music. */
fun mediaTitle(state: RadioUiState): String {
    val station = state.activeStation ?: return "KBEL FM"
    val mode = if (state.mode == RadioMode.PAUSED) state.pausedFrom ?: RadioMode.PODCAST else state.mode
    val title = if (mode == RadioMode.PODCAST) station.showName.ifBlank { state.nowPlayingTitle } else state.nowPlayingTitle
    return title.ifBlank { station.name.ifBlank { "KBEL FM" } }
}

/** Artist line on the car display: "KBEL FM · <call sign>". */
fun mediaArtist(state: RadioUiState): String {
    val callSign = state.activeStation?.name.orEmpty()
    return if (callSign.isBlank()) "KBEL FM" else "KBEL FM · $callSign"
}

/** A session Play ([play]) or Pause toggles the engine only when its state disagrees. */
fun mediaToggleNeeded(play: Boolean, state: RadioUiState): Boolean = when (mediaPlayback(state)) {
    MediaPlayback.PLAYING -> !play
    MediaPlayback.PAUSED -> play
    MediaPlayback.STOPPED -> false
}
