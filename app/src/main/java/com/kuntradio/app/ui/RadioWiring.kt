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
 * order. The covers are shown in this order, so stepping through covers is stepping along the dial.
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
 * [order] (library indices, e.g. [coverOrder]) with the shows in [newShowIds] moved to the front: a
 * stable partition, so each group keeps its frequency order. [showIds] maps library index -> show id.
 * Covers follow this order; the dial keeps its stations at their frequencies (see [coverDial]), so with
 * new shows up front stepping covers is no longer strictly stepping along the dial.
 */
fun newFirstOrder(order: List<Int>, showIds: List<String>, newShowIds: Set<String>): List<Int> {
    if (newShowIds.isEmpty()) return order
    val (fresh, rest) = order.partition { showIds.getOrNull(it) in newShowIds }
    return fresh + rest
}

/**
 * The dial over the covers (already in [coverOrder]): only covers with a saved station are
 * stations; [DialStation.index] is the cover index.
 */
fun coverDial(coverSavedLabels: List<String?>): List<DialStation> =
    dialStations(coverSavedLabels.map { it?.let(::dialLabel) ?: "" })

/* ---------- Tuning static and ticks ---------- */

/** Static is at full strength this far (MHz) from the nearest station. */
const val STATIC_FULL_MHZ = 0.5f

/** "Near silent" level on a station. */
const val STATIC_FLOOR = 0.05f

/** Static level while retuning from the browser (between stations, no dial position). */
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

enum class CoverTapAction { OPEN_PLAYER, OPEN_PICKER }

/**
 * Tapping the cover of the station already on air (or tuning, or paused) opens the player. Any other
 * cover opens the playlist picker for that show first (v3.5.1 F2): picking tunes in with it,
 * dismissing tunes nothing. Dial retunes and automatic paths never ask; they use the saved playlist.
 */
fun coverTapAction(mode: RadioMode, activeShowId: String?, showId: String): CoverTapAction =
    if (activeShowId == showId &&
        (mode == RadioMode.PODCAST || mode == RadioMode.MUSIC || mode == RadioMode.PAUSED || mode == RadioMode.LOADING)
    ) CoverTapAction.OPEN_PLAYER else CoverTapAction.OPEN_PICKER

/**
 * The playlists the picker lists for a show: the library's, with the saved station's own playlist
 * put first when the library list lacks it (unfollowed, or the list failed to load), so the
 * last-used playlist can always be picked and is marked as current.
 */
fun playlistsForPicker(playlists: List<SpotifyPlaylist>, saved: StationEntity?): List<SpotifyPlaylist> =
    if (saved == null || playlists.any { it.id == saved.playlistId }) playlists
    else listOf(playlistFromStation(saved)) + playlists

/* ---------- Call signs (v3.5.1 F6) ---------- */

private fun nextLetters(c: Char): List<Char> {
    val i = c.uppercaseChar() - 'A'
    return if (i !in 0..25) ('A'..'Z').toList() else List(25) { k -> 'A' + (i + 1 + k) % 26 }
}

/**
 * A call sign no other station uses (compared ignoring case). [candidate] (the generator's, e.g.
 * "CBNB") is kept when free. Otherwise, deterministically, the first free of:
 * 1. the last letter replaced by each following letter A-Z (wrapping), e.g. SINB -> SINC ... SINA;
 * 2. the third letter (the second-last when shorter than 4) replaced by each following letter, with
 *    every last letter (original first), e.g. SIOB, SIOC, ...;
 * 3. the candidate with 2, 3, ... appended.
 * The length and letter style stay as the generator made them in steps 1 and 2.
 */
fun uniqueCallSign(candidate: String, taken: Collection<String>): String {
    val used = taken.mapTo(HashSet()) { it.uppercase() }
    val base = candidate.uppercase().ifBlank { "KBEL" }
    if (base !in used) return base
    val last = base.lastIndex
    fun with(at: Int, c: Char, s: String = base) = s.substring(0, at) + c + s.substring(at + 1)
    for (c in nextLetters(base[last])) with(last, c).let { if (it !in used) return it }
    val second = if (base.length >= 4) 2 else last - 1
    if (second >= 0) {
        for (c2 in nextLetters(base[second])) {
            val mid = with(second, c2)
            for (c in listOf(base[last]) + nextLetters(base[last])) with(last, c, mid).let { if (it !in used) return it }
        }
    }
    var n = 2
    while (true) { val s = base + n; if (s !in used) return s; n++ }
}

/**
 * A station's call sign: fixed once it exists ([existingName]); a new station gets the generator's
 * sign made unique against every other station's ([takenByOthers]). Changing a playlist never
 * changes it (v3.5.1 F2).
 */
fun stationCallSign(existingName: String?, generated: String, takenByOthers: Collection<String>): String =
    existingName ?: uniqueCallSign(generated, takenByOthers)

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

/**
 * Home is shown (fading in) whenever the player is not up, and already while the player's close
 * animation runs, so the two cross-fade and no frame shows neither (v3.5.1 F7). Input to home stays
 * blocked until the player is removed.
 */
fun homeShown(showPlayer: Boolean, playerClosing: Boolean): Boolean = !showPlayer || playerClosing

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
    // A pick resolves to the list's full copy (the feed's pick is a stripped-down episode: no
    // description, no resume point); the pick itself only when the list doesn't hold it.
    picked?.let { p -> episodes.firstOrNull { it.id == p.id } ?: p }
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

/**
 * Whether opening the player on the station on air ([targetShowId]) cancels the user tune in
 * flight: it does unless that tune is for the same show.
 */
fun cancelsTuneInFlight(inFlightShowId: String?, inFlight: Boolean, targetShowId: String?): Boolean =
    inFlight && inFlightShowId != targetShowId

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

/** Tap a show: picking its episode (TUNE_IN) goes on to the playlist step for the same show; nothing else chains. */
fun sheetAfterEpisodePick(req: SheetRequest): SheetRequest? =
    if (req.origin == SheetOrigin.TUNE_IN && req.kind == SheetKind.EPISODES) SheetRequest(SheetKind.PLAYLISTS, req.showId, SheetOrigin.TUNE_IN)
    else null

/** Dismissing a tap-a-show sheet (episode or playlist step) abandons the flow: its episode pick is dropped. */
fun dropsPickOnDismiss(req: SheetRequest): Boolean =
    req.origin == SheetOrigin.TUNE_IN && (req.kind == SheetKind.EPISODES || req.kind == SheetKind.PLAYLISTS)

/**
 * The tap flow was abandoned: drop [showId]'s episode pick, but only when it is still the one the
 * flow stored ([tapPick]); a pick made elsewhere (station options) stays. Playlist and pacing kept.
 */
fun withoutTapFlowPick(sel: Selections, showId: String, tapPick: SpotifyEpisode?): Selections =
    if (tapPick != null && sel.episodes[showId] == tapPick) sel.copy(episodes = sel.episodes - showId) else sel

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
