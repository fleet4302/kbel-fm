package com.kuntradio.app.ui.screens.player

import com.kuntradio.app.data.StationEntity
import com.kuntradio.app.radio.RadioMode
import com.kuntradio.app.radio.RadioUiState
import com.kuntradio.app.ui.design.formatDurationMs
import com.kuntradio.app.ui.design.SkipMeaning
import com.kuntradio.app.ui.design.displayLine
import com.kuntradio.app.ui.design.radioDisplayInputs
import com.kuntradio.app.ui.design.skipMeaning
import com.kuntradio.app.ui.design.switchLabel

/**
 * Everything the tuner player draws.
 * [frequency] is the readout number ("88.5"); [callSign] the station's call sign ("CBNB"), shown as
 * "FM · CBNB". [progress] runs toward the next music break in talk and through the track in music;
 * [leftTime] is the elapsed position, [rightTime] "Break at 20:57" in talk or the track length.
 */
data class PlayerUiState(
    val frequency: String,
    val callSign: String,
    val displayLine: String,
    val title: String,
    val subtitle: String,
    val artworkUrl: String?,
    val progress: Float,
    val leftTime: String,
    val rightTime: String,
    val switchLabel: String,
    val skipEnabled: Boolean,
    val isPaused: Boolean,
    val isOnAir: Boolean,
    val isError: Boolean
)

/**
 * The show a tune-in is starting, shown by the player until the engine's active station is that show
 * (so the player never shows the previous station while it tunes). [frequencyLabel] is the saved
 * station's label, or the one a new station will get; [title] / [subtitle] are the episode and show.
 */
data class TuningPreview(
    val showId: String,
    val imageUrl: String?,
    val frequencyLabel: String,
    val callSign: String,
    val title: String,
    val subtitle: String
)

const val TUNING_LINE = "Tuning…"

/** True while [preview] is a tune the engine has not caught up with yet. */
fun previewPending(preview: TuningPreview?, radio: RadioUiState): Boolean =
    preview != null && radio.activeStation?.showId != preview.showId

/** "88.5 FM" -> "88.5" (keeps a locale's decimal comma). Same rule as the home screen's on-air bar. */
private fun frequencyNumber(label: String): String =
    label.trim().replace(Regex("""\s*FM$""", RegexOption.IGNORE_CASE), "")

/**
 * Pure mapper from the radio state (and the tuned station) to the player state.
 * The display line comes from Task 1's [displayLine] with the same inputs the home screen's
 * on-air bar uses, so the two always agree. Progress and times are today's player's:
 * segmentProgress, current position, and "Break at" the segment target (or the length).
 */
fun playerUiState(radio: RadioUiState, station: StationEntity?, tuning: TuningPreview? = null): PlayerUiState {
    if (tuning != null && previewPending(tuning, radio)) return tuningUiState(tuning)
    // Paused: show the programme the pause came from (switch label, progress, times stay put).
    val shown = if (radio.mode == RadioMode.PAUSED && radio.pausedFrom != null) radio.copy(mode = radio.pausedFrom) else radio
    val line = displayLine(radioDisplayInputs(radio, station?.playlistName.orEmpty()))
    val rightTime = if (shown.mode == RadioMode.PODCAST && shown.segmentTargetEndMs > 0L) {
        "Break at ${formatDurationMs(radio.segmentTargetEndMs)}"
    } else {
        formatDurationMs(radio.currentDurationMs)
    }
    val isError = radio.mode == RadioMode.ERROR
    return PlayerUiState(
        frequency = station?.let { frequencyNumber(it.frequencyLabel) }.orEmpty(),
        callSign = station?.name.orEmpty(),
        displayLine = line,
        title = radio.nowPlayingTitle,
        subtitle = radio.nowPlayingSubtitle,
        artworkUrl = radio.artworkUrl?.takeIf { it.isNotBlank() }
            ?: station?.episodeImageUrl?.takeIf { it.isNotBlank() }
            ?: station?.showImageUrl?.takeIf { it.isNotBlank() },
        progress = shown.segmentProgress,
        leftTime = formatDurationMs(radio.currentPositionMs),
        rightTime = rightTime,
        switchLabel = switchLabel(shown.mode),
        skipEnabled = !isError && skipMeaning(radio.mode) != SkipMeaning.NONE,
        isPaused = radio.isPaused || radio.mode == RadioMode.PAUSED,
        isOnAir = radio.isOnAir && !radio.isPaused,
        isError = isError
    )
}

/** The player while [t] tunes in: its cover, frequency and call sign, "Tuning…", no progress. */
private fun tuningUiState(t: TuningPreview): PlayerUiState = PlayerUiState(
    frequency = frequencyNumber(t.frequencyLabel),
    callSign = t.callSign,
    displayLine = TUNING_LINE,
    title = t.title,
    subtitle = t.subtitle,
    artworkUrl = t.imageUrl?.takeIf { it.isNotBlank() },
    progress = 0f,
    leftTime = formatDurationMs(0L),
    rightTime = "",
    switchLabel = switchLabel(RadioMode.PODCAST),
    skipEnabled = false,
    isPaused = false,
    isOnAir = false,
    isError = false
)

/* ---------- Side-button fit (pure; tested in PlayerUiStateTest) ---------- */

/** Side button chrome: 12 dp padding each side; with the icon add 18 dp icon + 6 dp gap. */
internal const val SidePaddingDp = 12f
internal const val SideIconDp = 18f
internal const val SideIconGapDp = 6f
private const val PlayButtonDp = 72f
private const val SideToPlayGapDp = 8f

/** Width of each (fixed, equal) side slot for a controls row [contentWidthDp] wide (screen minus margins). */
internal fun sideSlotWidth(contentWidthDp: Float): Float = (contentWidthDp - PlayButtonDp) / 2f - SideToPlayGapDp

/** Show the icon only when icon + gap + the measured label fit inside the slot's padding. */
internal fun showSideIcon(slotWidthDp: Float, labelWidthDp: Float): Boolean =
    labelWidthDp + SideIconDp + SideIconGapDp + 2f * SidePaddingDp <= slotWidthDp
