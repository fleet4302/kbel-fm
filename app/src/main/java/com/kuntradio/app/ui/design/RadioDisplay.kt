package com.kuntradio.app.ui.design

import com.kuntradio.app.radio.RadioMode
import com.kuntradio.app.radio.RadioUiState
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.time.format.DateTimeParseException
import java.util.Locale

/** What the Skip button does in a given mode. */
enum class SkipMeaning { NEXT_SONG, JUMP_TO_BREAK, NONE }

fun skipMeaning(mode: RadioMode): SkipMeaning = when (mode) {
    RadioMode.MUSIC -> SkipMeaning.NEXT_SONG
    RadioMode.PODCAST -> SkipMeaning.JUMP_TO_BREAK
    else -> SkipMeaning.NONE
}

/** Label of the left-hand talk/music switch. */
fun switchLabel(mode: RadioMode): String = if (mode == RadioMode.MUSIC) "To talk" else "To music"

data class DisplayInputs(
    val mode: RadioMode,
    val errorMessage: String?,
    val handoverLine: String?,
    val msUntilBreak: Long?,
    val songIndex: Int,
    val songCount: Int,
    val playlistName: String
)

/**
 * The display inputs for the live radio state, shared by the home screen's on-air bar and the
 * player so the two always agree. The engine's songIndexInBreak is already 1-based while a song
 * plays (0 only for an instant before the first song starts), while [DisplayInputs.songIndex] is
 * 0-based ([displayLine] adds 1), so it is shifted down here.
 */
fun radioDisplayInputs(radio: RadioUiState, playlistName: String): DisplayInputs = DisplayInputs(
    mode = radio.mode,
    errorMessage = null,
    handoverLine = radio.handoverLine,
    msUntilBreak = radio.msUntilBreak,
    songIndex = (radio.songIndexInBreak - 1).coerceAtLeast(0),
    songCount = radio.totalSongsInBreak,
    playlistName = playlistName
)

/** The single line shown on the radio-style status display. */
fun displayLine(i: DisplayInputs): String {
    if (i.mode == RadioMode.ERROR || i.errorMessage != null) return "Technical difficulties · stand by"
    if (!i.handoverLine.isNullOrBlank()) return i.handoverLine
    return when (i.mode) {
        RadioMode.PODCAST -> {
            val ms = i.msUntilBreak
            when {
                ms == null || ms <= 0L -> "Talk"
                ms < 60_000L -> "Talk · music in under a minute"
                else -> "Talk · music in ${(ms + 59_999L) / 60_000L} min"
            }
        }
        RadioMode.MUSIC -> listOfNotNull(
            "Music",
            if (i.songCount > 0) "${i.songIndex + 1} of ${i.songCount}" else null,
            i.playlistName.takeIf { it.isNotBlank() }
        ).joinToString(" · ")
        RadioMode.PAUSED -> "Paused"
        RadioMode.LOADING -> "Tuning…"
        else -> "Standby"
    }
}

private val sameYearFormat = DateTimeFormatter.ofPattern("MMM d", Locale.US)
private val otherYearFormat = DateTimeFormatter.ofPattern("MMM d, yyyy", Locale.US)

/**
 * Friendly form of an ISO local date. Partial dates (yyyy, yyyy-MM) and anything
 * unparseable come back unchanged.
 */
fun friendlyDate(isoDate: String, today: LocalDate): String {
    val date = try {
        LocalDate.parse(isoDate)
    } catch (e: DateTimeParseException) {
        return isoDate
    }
    return when {
        date == today -> "Today"
        date == today.minusDays(1) -> "Yesterday"
        date.year == today.year -> date.format(sameYearFormat)
        else -> date.format(otherYearFormat)
    }
}

/** "MM:SS", or "H:MM:SS" from one hour (negative counts as 0). */
fun formatDurationMs(ms: Long): String {
    val totalSec = (ms.coerceAtLeast(0L)) / 1000L
    val hours = totalSec / 3600L
    val mins = (totalSec % 3600L) / 60L
    val secs = totalSec % 60L
    return if (hours > 0L) {
        "%d:%02d:%02d".format(hours, mins, secs)
    } else {
        "%02d:%02d".format(mins, secs)
    }
}
