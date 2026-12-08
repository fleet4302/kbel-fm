package com.kuntradio.app.ui.screens.home

import com.kuntradio.app.data.StationEntity
import com.kuntradio.app.radio.RadioMode
import com.kuntradio.app.radio.RadioUiState
import com.kuntradio.app.ui.LibraryUiState
import com.kuntradio.app.ui.design.displayLine
import com.kuntradio.app.ui.design.radioDisplayInputs

enum class HomeKind { SIGNED_OUT, LOADING, EMPTY, READY, ERROR }

/**
 * What the slim on-air bar shows: "88.5 CBNB", one line of programme, artwork, paused flag.
 * [isLive] (on air and not paused) makes the ON AIR dot pulse.
 */
data class OnAirSummary(
    val frequencyCallSign: String,
    val line: String,
    val artworkUrl: String?,
    val isPaused: Boolean,
    val isLive: Boolean = false
)

/**
 * Everything the home screen draws. [caption] is the centred show's whole name (the composable
 * ellipsizes); [frequencyLine] is "88.5 FM · CBNB", or "Tap to tune in" when [needsPlaylist] (starts the tap flow).
 * [refreshing] is true while a pull-to-refresh reload runs with covers already on screen.
 */
data class HomeUiState(
    val kind: HomeKind,
    val items: List<CoverItem>,
    val centredIndex: Int,
    val caption: String,
    val frequencyLine: String,
    val needsPlaylist: Boolean,
    val onAir: OnAirSummary?,
    val refreshing: Boolean = false,
    /** ERROR only: the plain reason the library failed to load (shown small under the message). */
    val message: String? = null
)

const val CHOOSE_PLAYLIST_LINE = "Tap to tune in"

/** "88.5 FM" -> "88.5" (keeps a locale's decimal comma, e.g. "88,5"). */
private fun frequencyNumber(label: String): String =
    label.trim().replace(Regex("""\s*FM$""", RegexOption.IGNORE_CASE), "")

/** Present whenever a station is active and the radio is not idle (also while tuning and in error). */
private fun onAirSummary(radio: RadioUiState): OnAirSummary? {
    val station = radio.activeStation ?: return null
    if (radio.mode == RadioMode.IDLE) return null
    val line = displayLine(radioDisplayInputs(radio, station.playlistName))
    return OnAirSummary(
        frequencyCallSign = "${frequencyNumber(station.frequencyLabel)} ${station.name}",
        line = line,
        artworkUrl = radio.artworkUrl,
        isPaused = radio.isPaused || radio.mode == RadioMode.PAUSED,
        isLive = radio.isOnAir && !radio.isPaused
    )
}

/**
 * Pure mapper from the library, saved stations and radio state to the home screen state.
 * One cover per followed show; a show's station is the saved station with its show id.
 * Covers whose index is in [newIndices] get the NEW badge.
 */
fun homeUiState(
    library: LibraryUiState,
    stations: List<StationEntity>,
    radio: RadioUiState,
    isLoggedIn: Boolean,
    focusedIndex: Int,
    newIndices: Set<Int> = emptySet()
): HomeUiState {
    val onAir = onAirSummary(radio)
    val shows = library.shows
    val kind = when {
        !isLoggedIn -> HomeKind.SIGNED_OUT
        shows.isNotEmpty() -> HomeKind.READY
        library.isLoading -> HomeKind.LOADING
        library.error != null -> HomeKind.ERROR
        else -> HomeKind.EMPTY
    }
    if (kind != HomeKind.READY) {
        return HomeUiState(kind, emptyList(), 0, "", "", false, onAir,
            message = library.error?.takeIf { kind == HomeKind.ERROR })
    }
    val centred = focusedIndex.coerceIn(0, shows.lastIndex)
    val show = shows[centred]
    val station = stations.firstOrNull { it.showId == show.id }
    return HomeUiState(
        kind = kind,
        items = shows.mapIndexed { i, it -> CoverItem(id = it.id, imageUrl = it.imageUrl, title = it.name, isNew = i in newIndices) },
        centredIndex = centred,
        caption = show.name,
        frequencyLine = station?.let { "${it.frequencyLabel.trim()} · ${it.name}" } ?: CHOOSE_PLAYLIST_LINE,
        needsPlaylist = station == null,
        onAir = onAir,
        refreshing = library.isLoading
    )
}
