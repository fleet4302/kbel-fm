package com.kuntradio.app.ui

import com.kuntradio.app.data.StationEntity
import com.kuntradio.app.radio.RadioMode
import com.kuntradio.app.radio.RadioUiState
import com.kuntradio.app.spotify.SpotifyEpisode
import com.kuntradio.app.spotify.SpotifyImage
import com.kuntradio.app.spotify.SpotifyPlaylist
import com.kuntradio.app.ui.design.DialStation
import com.kuntradio.app.ui.design.dialStations
import com.kuntradio.app.ui.design.nearestStation
import com.kuntradio.app.ui.design.parseFrequency
import com.kuntradio.app.ui.screens.sheets.PacingValues
import kotlin.math.abs

/*
 * Pure decisions behind the home/player wiring (tested in RadioWiringTest). The view model only
 * executes what these return.
 */

/* ---------- Cover order == dial order ---------- */

/** "88,5 FM" -> "88.5 FM", so [parseFrequency] reads a locale's decimal comma. */
internal fun dialLabel(label: String): String = label.replace(',', '.')

/** The FM band new stations are placed in, in tenths of a MHz (odd tenths only: 87.9 ... 107.9). */
private const val BAND_LOW_TENTHS = 879
private const val BAND_HIGH_TENTHS = 1079

private fun labelTenths(label: String): Int? =
    parseFrequency(dialLabel(label))?.let { Math.round(it * 10.0).toInt() }

/** Same format as [frequencyForIndex] (so a new label reads like every other saved label). */
private fun labelForTenths(tenths: Int): String = String.format("%.1f FM", tenths / 10.0)

/**
 * A NEW station's frequency label: [predicted] when no saved station uses it, else the next free
 * odd tenth upward within 87.9-107.9 MHz, wrapping from the top to the bottom. With the whole band
 * taken it stays [predicted]. Labels are compared by frequency (a decimal comma reads the same).
 */
fun uniqueFrequencyLabel(predicted: String, usedLabels: Collection<String>): String {
    val start = labelTenths(predicted) ?: return predicted
    val used = usedLabels.mapNotNullTo(HashSet()) { labelTenths(it) }
    if (start !in used) return predicted
    // first odd tenth above the predicted one
    var t = if (start % 2 == 0) start + 1 else start + 2
    val channels = (BAND_HIGH_TENTHS - BAND_LOW_TENTHS) / 2 + 1
    repeat(channels) {
        if (t > BAND_HIGH_TENTHS || t < BAND_LOW_TENTHS) t = BAND_LOW_TENTHS
        if (t !in used) return labelForTenths(t)
        t += 2
    }
    return predicted
}

/**
 * The label the show at [libraryIndex] gets when it is first saved: its [frequencyForIndex] value,
 * stepped past every label in [usedLabels] (all saved stations' labels). Cover order, the tuning
 * preview and saving use this one rule, so a cover sits where its station will be.
 */
fun predictedFrequencyLabel(libraryIndex: Int, usedLabels: Collection<String>): String =
    uniqueFrequencyLabel(frequencyForIndex(libraryIndex), usedLabels)

/**
 * Library indices in dial order. A show's frequency is its saved station's label, else the one
 * [predictedFrequencyLabel] will give it when it is first tuned. Ties (two saved stations on one
 * frequency) go by station id ([savedIds], null for unsaved shows, which come after), then library
 * order. The covers are shown in this order, so stepping through covers is stepping along the dial
 * (and Scan's [com.kuntradio.app.ui.design.scanOrder] over [coverDial] visits covers in sequence).
 * [usedLabels] are all saved stations' labels (also those of shows no longer in the library).
 */
fun coverOrder(
    savedLabels: List<String?>,
    savedIds: List<Long?> = emptyList(),
    usedLabels: Collection<String> = savedLabels.filterNotNull()
): List<Int> {
    val freq = FloatArray(savedLabels.size) { i ->
        val label = savedLabels[i] ?: predictedFrequencyLabel(i, usedLabels)
        parseFrequency(dialLabel(label)) ?: Float.MAX_VALUE
    }
    return savedLabels.indices.sortedWith(
        compareBy<Int> { freq[it] }
            .thenBy { savedIds.getOrNull(it) ?: Long.MAX_VALUE }
            .thenBy { it }
    )
}

/**
 * The dial over the covers (already in [coverOrder]): only covers with a saved station are
 * stations; [DialStation.index] is the cover index.
 */
fun coverDial(coverSavedLabels: List<String?>): List<DialStation> =
    dialStations(coverSavedLabels.map { it?.let(::dialLabel) ?: "" })

/** Scan starts after the station on air, else after the centred cover. */
fun scanStartIndex(activeCoverIndex: Int?, radioActive: Boolean, focusedIndex: Int): Int =
    if (radioActive && activeCoverIndex != null) activeCoverIndex else focusedIndex

/* ---------- Tuning static and ticks ---------- */

/** Static is at full strength this far (MHz) from the nearest station. */
const val STATIC_FULL_MHZ = 0.5f

/** "Near silent" level on a station. */
const val STATIC_FLOOR = 0.05f

/** Static level while retuning from the browser or scanning (between stations, no dial position). */
const val TUNING_STATIC_AMOUNT = 0.6f

/** How strong the static is with the needle at [frequency]: thins to [STATIC_FLOOR] on a station. */
fun staticAmount(frequency: Float, stations: List<DialStation>): Float {
    val near = nearestStation(stations, frequency) ?: return 1f
    return (abs(near.frequency - frequency) / STATIC_FULL_MHZ).coerceIn(STATIC_FLOOR, 1f)
}

/**
 * Stations passed moving the needle from [from] to [to] (one tick each): a station counts when the
 * needle lands on or crosses it, not when it leaves it. Null [from] (first report) passes none.
 */
fun stationsPassed(stations: List<DialStation>, from: Float?, to: Float): Int {
    if (from == null || from == to) return 0
    return if (to > from) stations.count { it.frequency > from && it.frequency <= to }
    else stations.count { it.frequency < from && it.frequency >= to }
}

enum class StaticCommand { RUN, STOP }

/**
 * Dial static: runs while the dial reports a position, stops on null ("done"). It also stops while
 * a handover gap is on (the sweeper/DJ own that gap); EngineFx.stopAll() may cut it too. Either way
 * the next dial report restarts it (startStatic is idempotent), so it never stays half on.
 */
fun staticCommand(dragFrequency: Float?, isHandover: Boolean): StaticCommand =
    if (dragFrequency == null || isHandover) StaticCommand.STOP else StaticCommand.RUN

/** Retuning from a cover plays static only when another station is active (spec: "after tapping to retune"). */
fun retuneStatic(mode: RadioMode, activeShowId: String?, targetShowId: String): Boolean =
    activeShowId != null && activeShowId != targetShowId &&
        (mode == RadioMode.PODCAST || mode == RadioMode.MUSIC || mode == RadioMode.PAUSED || mode == RadioMode.LOADING)

/* ---------- Controls ---------- */

enum class PlayPauseAction { TOGGLE, RETUNE, NONE }

/** The engine ignores play/pause in ERROR and IDLE; there the centre button tunes the station again. */
fun playPauseAction(mode: RadioMode, hasStation: Boolean): PlayPauseAction = when {
    !hasStation -> PlayPauseAction.NONE
    mode == RadioMode.ERROR || mode == RadioMode.IDLE -> PlayPauseAction.RETUNE
    mode == RadioMode.LOADING -> PlayPauseAction.NONE
    else -> PlayPauseAction.TOGGLE
}

enum class CoverTapAction { OPEN_PLAYER, TUNE }

/** Tapping the cover of the station already on air (or tuning, or paused) opens the player; anything else tunes. */
fun coverTapAction(mode: RadioMode, activeShowId: String?, showId: String): CoverTapAction =
    if (activeShowId == showId &&
        (mode == RadioMode.PODCAST || mode == RadioMode.MUSIC || mode == RadioMode.PAUSED || mode == RadioMode.LOADING)
    ) CoverTapAction.OPEN_PLAYER else CoverTapAction.TUNE

/**
 * Watches radio states after a tune of [stationId] was requested ([beforeId] = the station active
 * then): settled once that station is on air or failed. Re-tuning the same station first waits for
 * its LOADING, so the old run's state does not count.
 */
class TuneWatch(private val stationId: Long, private val beforeId: Long?) {
    private var sawLoading = false
    fun settled(st: RadioUiState): Boolean {
        val ours = st.activeStation?.id == stationId
        if (ours && st.mode == RadioMode.LOADING) sawLoading = true
        return ours && (sawLoading || beforeId != stationId) &&
            (st.mode == RadioMode.PODCAST || st.mode == RadioMode.MUSIC || st.mode == RadioMode.PAUSED || st.mode == RadioMode.ERROR)
    }
}

enum class ConnectAction { START_LOGIN, OPEN_SETTINGS }

/** Login needs a Client ID (entered in Settings); without one the auth manager would do nothing. */
fun connectAction(clientId: String): ConnectAction =
    if (clientId.isBlank()) ConnectAction.OPEN_SETTINGS else ConnectAction.START_LOGIN

/* ---------- Tune plan (the selection logic that lived in XmbHomeScreen) ---------- */

sealed interface TunePlan {
    data object NeedsPlaylist : TunePlan
    data object NeedsEpisodes : TunePlan
    data object NoEpisodes : TunePlan
    data class Start(val episode: SpotifyEpisode, val playlist: SpotifyPlaylist, val pacing: PacingValues) : TunePlan
}

/** The saved station's episode as an episode, for tuning before the episode list has loaded. */
internal fun episodeFromStation(s: StationEntity): SpotifyEpisode = SpotifyEpisode(
    id = s.episodeId,
    uri = s.episodeUri,
    name = s.episodeName,
    description = s.episodeDescription,
    durationMs = s.episodeDurationMs,
    images = s.episodeImageUrl?.let { listOf(SpotifyImage(url = it)) }
)

/** The saved station's playlist, for when the playlist list failed to load. */
internal fun playlistFromStation(s: StationEntity): SpotifyPlaylist = SpotifyPlaylist(
    id = s.playlistId,
    uri = s.playlistUri,
    name = s.playlistName,
    images = s.playlistImageUrl?.let { listOf(SpotifyImage(url = it)) }
)

/** Pacing for a show: what was set this session, else its saved station's, else the defaults. */
fun pacingFor(picked: PacingValues?, saved: StationEntity?): PacingValues = picked ?: saved?.let {
    PacingValues(
        minPod = it.minPodcastMinutes,
        maxPod = it.maxPodcastMinutes,
        minSongs = it.minSongsPerBreak,
        maxSongs = it.maxSongsPerBreak,
        rewindSec = it.rewindSeconds,
        smartChapters = it.useSmartChapters
    )
} ?: PacingValues()

/** Today's episode choice: picked, else the saved station's (in the list), else first unplayed, else first. */
fun selectedEpisode(picked: SpotifyEpisode?, saved: StationEntity?, episodes: List<SpotifyEpisode>): SpotifyEpisode? =
    picked
        ?: saved?.let { st -> episodes.firstOrNull { it.id == st.episodeId } }
        ?: episodes.firstOrNull { it.resumePoint?.fullyPlayed != true }
        ?: episodes.firstOrNull()

/** Today's playlist choice: picked, else the saved station's (the library copy, else the saved one). */
fun selectedPlaylist(picked: SpotifyPlaylist?, saved: StationEntity?, playlists: List<SpotifyPlaylist>): SpotifyPlaylist? =
    picked
        ?: saved?.let { st -> playlists.firstOrNull { it.id == st.playlistId } ?: playlistFromStation(st) }

/**
 * What tapping a cover (or retuning to it) does. [episodes] is null while the show's episode list
 * has not loaded; a saved station then tunes its saved episode without waiting.
 */
fun planTune(
    saved: StationEntity?,
    pickedEpisode: SpotifyEpisode?,
    pickedPlaylist: SpotifyPlaylist?,
    episodes: List<SpotifyEpisode>?,
    playlists: List<SpotifyPlaylist>,
    pacing: PacingValues
): TunePlan {
    val playlist = selectedPlaylist(pickedPlaylist, saved, playlists) ?: return TunePlan.NeedsPlaylist
    val episode = when {
        episodes != null -> selectedEpisode(pickedEpisode, saved, episodes) ?: return TunePlan.NoEpisodes
        pickedEpisode != null -> pickedEpisode
        saved != null -> episodeFromStation(saved)
        else -> return TunePlan.NeedsEpisodes
    }
    return TunePlan.Start(episode, playlist, pacing)
}

/* ---------- Fix round 1: dial static watchdog, picks, one tune at a time, sheet targets ---------- */

/** Dial static stops by itself when no dial report has arrived for this long. */
const val DIAL_STATIC_WATCHDOG_MS = 6_000L

/** True when dial static is running ([lastReportMs] set) and has had no report for [timeoutMs]. */
fun dialStaticExpired(lastReportMs: Long?, nowMs: Long, timeoutMs: Long = DIAL_STATIC_WATCHDOG_MS): Boolean =
    lastReportMs != null && nowMs - lastReportMs >= timeoutMs

/**
 * After a successful tune the saved station holds the episode and playlist, so this session's picks
 * for that show are dropped: later retunes follow the station (which the engine may advance).
 */
fun clearedAfterTune(sel: Selections, showId: String): Selections =
    sel.copy(episodes = sel.episodes - showId, playlists = sel.playlists - showId)

enum class TuneRequest { START, REPLACE, IGNORE }

/** One tune at a time: a new show replaces the tune in flight; the same show again is a double tap. */
fun tuneRequest(inFlightShowId: String?, inFlight: Boolean, showId: String): TuneRequest = when {
    !inFlight -> TuneRequest.START
    inFlightShowId == showId -> TuneRequest.IGNORE
    else -> TuneRequest.REPLACE
}

/** User actions, other than a new tune, that may supersede a tune still in flight. */
enum class UserAction { START_SCAN, OPEN_LIVE_PLAYER }

/**
 * Whether [action] cancels the user tune in flight: Scan always does (the lap owns the radio);
 * opening the player on the station on air does unless the tune in flight is for that same show.
 */
fun cancelsTuneInFlight(action: UserAction, inFlightShowId: String?, inFlight: Boolean, targetShowId: String?): Boolean {
    if (!inFlight) return false
    return when (action) {
        UserAction.START_SCAN -> true
        UserAction.OPEN_LIVE_PLAYER -> inFlightShowId != targetShowId
    }
}

/** "Stay" centres the station that is playing: the one last started, else the active one, else scan's. */
fun stayIndex(lastStartedCover: Int?, activeCover: Int?, scanCurrent: Int?): Int? =
    lastStartedCover ?: activeCover ?: scanCurrent

enum class SheetKind { EPISODES, PLAYLISTS, PACING, OPTIONS }

/** Who opened a sheet: the player (active station), station options (long-press), or a tune-in waiting for a playlist. */
enum class SheetOrigin { PLAYER, OPTIONS, TUNE_IN }

/** A sheet always names its target show explicitly. */
data class SheetRequest(val kind: SheetKind, val showId: String, val origin: SheetOrigin)

/** The player's sheets target the active station (resolved now, carried explicitly). */
fun playerSheetRequest(kind: SheetKind, activeShowId: String?): SheetRequest? =
    activeShowId?.let { SheetRequest(kind, it, SheetOrigin.PLAYER) }

/** Closing a sheet opened from station options goes back to the options for the same show. */
fun sheetAfterDismiss(req: SheetRequest): SheetRequest? =
    if (req.origin == SheetOrigin.OPTIONS && req.kind != SheetKind.OPTIONS) SheetRequest(SheetKind.OPTIONS, req.showId, SheetOrigin.OPTIONS)
    else null

enum class PickEffect { STORE, RETUNE, TUNE, SAVE_TO_STATION }

/** Episode pick: from the player on a live station it retunes (as today); otherwise it waits for the next tune-in. */
fun episodePickEffect(origin: SheetOrigin, live: Boolean): PickEffect =
    if (origin == SheetOrigin.PLAYER && live) PickEffect.RETUNE else PickEffect.STORE

/**
 * Playlist pick: a waiting tune-in tunes; the player retunes a live station; station options save it
 * to a saved station that is not on air (nothing interrupted); otherwise it is the next tune-in's pick.
 */
fun playlistPickEffect(origin: SheetOrigin, live: Boolean, hasSaved: Boolean): PickEffect = when {
    origin == SheetOrigin.TUNE_IN -> PickEffect.TUNE
    origin == SheetOrigin.PLAYER && live -> PickEffect.RETUNE
    origin == SheetOrigin.OPTIONS && hasSaved && !live -> PickEffect.SAVE_TO_STATION
    else -> PickEffect.STORE
}

data class OptionsSummary(val episode: String, val playlist: String, val pacing: String)

private fun span(a: Int, b: Int): String = if (a == b) "$a" else "$a–$b"

/** The three lines of the station options sheet. */
fun optionsSummary(pickedEpisode: SpotifyEpisode?, pickedPlaylist: SpotifyPlaylist?, pacing: PacingValues, saved: StationEntity?): OptionsSummary =
    OptionsSummary(
        episode = pickedEpisode?.safeName ?: saved?.episodeName ?: "Latest",
        playlist = pickedPlaylist?.name ?: saved?.playlistName ?: "Choose a playlist",
        pacing = "${span(pacing.minPod, pacing.maxPod)} min talk · ${span(pacing.minSongs, pacing.maxSongs)} songs"
    )
