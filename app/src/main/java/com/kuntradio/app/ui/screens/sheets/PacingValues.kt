package com.kuntradio.app.ui.screens.sheets

/** A station's pacing, as edited in the pacing sheet (same fields and defaults as StationEntity). */
data class PacingValues(
    val minPod: Int = 2,   // v3.5.1 F5: minimum talk 2 min (StationEntity's default too)
    val maxPod: Int = 10,
    val minSongs: Int = 1,
    val maxSongs: Int = 3,
    val rewindSec: Int = 4,
    val smartChapters: Boolean = true
)

/* Slider ranges, unchanged from the pacing sheet in XmbHomeScreen (steps of 1, values rounded). */
val MinPodRange = 1..20
val MaxPodRange = 2..30
val MinSongsRange = 1..5
val MaxSongsRange = 1..5
val RewindRange = 0..10

/**
 * Brings every value into its slider range, then raises a maximum that sits below its minimum up to
 * the minimum (never swaps, never lowers the minimum), as today's sliders do.
 */
fun clampPacing(v: PacingValues): PacingValues {
    val minPod = v.minPod.coerceIn(MinPodRange)
    val minSongs = v.minSongs.coerceIn(MinSongsRange)
    return v.copy(
        minPod = minPod,
        maxPod = v.maxPod.coerceIn(MaxPodRange).coerceAtLeast(minPod),
        minSongs = minSongs,
        maxSongs = v.maxSongs.coerceIn(MaxSongsRange).coerceAtLeast(minSongs),
        rewindSec = v.rewindSec.coerceIn(RewindRange)
    )
}
