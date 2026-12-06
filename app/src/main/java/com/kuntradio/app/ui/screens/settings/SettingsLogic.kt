package com.kuntradio.app.ui.screens.settings

import android.media.AudioManager
import com.kuntradio.app.data.VisualThemes

/** One theme tile: the stored theme id, the short name on the tile and the full name read aloud. */
internal data class ThemeTile(val id: String, val name: String, val fullName: String)

/** The eleven worlds in Settings order (ids are the stored values; v3.6.0 Worlds v2). */
internal val ThemeTiles: List<ThemeTile> = VisualThemes.all.map { ThemeTile(it.id, it.displayName, it.displayName) }

/** Tiles per row in the theme grid. */
internal const val ThemeColumns = 3

/**
 * The stored setting is "accelerated cycle" (true = a full day and night every 3 minutes,
 * false = synced to the phone's clock). The switch is labelled "Follow the real time of day",
 * so it shows the negation.
 */
internal fun followRealTime(acceleratedCycle: Boolean): Boolean = !acceleratedCycle

/** Inverse of [followRealTime]: the value to store when the switch is set to [follow]. */
internal fun acceleratedCycleFor(follow: Boolean): Boolean = !follow

/** First run (no Client ID saved): Advanced opens expanded so the setup fields are not hidden. */
internal fun advancedStartsExpanded(clientId: String): Boolean = clientId.isBlank()

private const val ErrorTag = "ERROR: "

/**
 * The radio error to show under diagnostics: the live one while the engine is in ERROR
 * ([current]), otherwise the most recent "ERROR: …" line the engine logged ([log], the
 * CrashReporter snapshot, lines "HH:mm:ss.SSS | message"), shown as "HH:mm:ss · message".
 * Null when there is neither.
 */
internal fun lastRadioError(current: String?, log: String): String? {
    if (!current.isNullOrBlank()) return current.trim()
    val line = log.lineSequence().lastOrNull { it.contains(" | $ErrorTag") } ?: return null
    val time = line.substringBefore(" | ").substringBefore('.').trim()
    val message = line.substringAfter(" | $ErrorTag").trim()
    if (message.isEmpty()) return null
    return if (time.isEmpty()) message else "$time · $message"
}

/**
 * The helper line under the Radio title when every radio sound is currently muted by the phone
 * (the same rule as the sound gate: ringer not normal, or media volume 0); null when sounds can play.
 * [mediaVolume] is the user's own level (the pre-fade level during a handover).
 */
internal fun radioSoundsMutedHint(ringerMode: Int, mediaVolume: Int): String? = when {
    ringerMode != AudioManager.RINGER_MODE_NORMAL -> "Phone is on silent — radio sounds are muted"
    mediaVolume <= 0 -> "Media volume is at zero — radio sounds are muted"
    else -> null
}
