package com.kuntradio.app.data

import android.content.Context
import com.kuntradio.app.radio.RadioEngine
import com.kuntradio.app.ui.uniqueCallSign
import com.kuntradio.app.ui.uniqueFrequencyLabel
import com.kuntradio.app.util.CrashReporter

/** The shortest talk segment any station may have, in minutes (v3.5.1 F5; also the new default). */
const val MIN_TALK_MINUTES = 2

/** A station's pacing after the F5 migration: minimum 2, maximum raised to 2 if it was lower. */
fun minTalkMigrated(maxPodcastMinutes: Int): Pair<Int, Int> =
    MIN_TALK_MINUTES to maxOf(maxPodcastMinutes, MIN_TALK_MINUTES)

/** The two labels F6 makes unique. */
data class StationLabels(val id: Long, val callSign: String, val frequencyLabel: String)

/**
 * v3.5.1 F6. Walks [stations] in creation order (id). The first holder of a frequency or call sign
 * keeps it; a later station whose frequency (compared by MHz) or call sign (ignoring case) an
 * earlier station already holds gets the next free one: [uniqueFrequencyLabel] /
 * [uniqueCallSign], avoiding the labels of every earlier station (as fixed) and of every later
 * station (as saved), so a fix never lands on a label another station already holds. Returns only
 * the stations that change, in id order.
 */
fun uniqueStationLabels(stations: List<StationLabels>): List<StationLabels> {
    val sorted = stations.sortedBy { it.id }
    val freqs = mutableListOf<String>()
    val signs = mutableListOf<String>()
    val changed = mutableListOf<StationLabels>()
    sorted.forEachIndexed { i, s ->
        val later = sorted.subList(i + 1, sorted.size)
        val freq = if (uniqueFrequencyLabel(s.frequencyLabel, freqs) == s.frequencyLabel) s.frequencyLabel
            else uniqueFrequencyLabel(s.frequencyLabel, freqs + later.map { it.frequencyLabel })
        val earlierSigns = signs.mapTo(HashSet()) { it.uppercase() }
        val sign = if (s.callSign.uppercase() !in earlierSigns) s.callSign
            else uniqueCallSign(s.callSign, signs + later.map { it.callSign })
        freqs += freq
        signs += sign
        if (freq != s.frequencyLabel || sign != s.callSign) changed += StationLabels(s.id, sign, freq)
    }
    return changed
}

/**
 * One-time data fixes for saved stations, each guarded by its own SharedPreferences flag so it runs
 * once (set only after it succeeded, so a failure retries at the next start). No Room schema change:
 * targeted UPDATEs of the columns involved only. Call off the main thread.
 */
class StationMigrations(context: Context, private val dao: StationDao, private val engine: RadioEngine) {
    private val prefs = context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    suspend fun run() {
        once(KEY_UNIQUE_LABELS) {
            val fixes = uniqueStationLabels(dao.allById().map { StationLabels(it.id, it.name, it.frequencyLabel) })
            fixes.forEach { dao.updateLabels(it.id, it.callSign, it.frequencyLabel) }
            // A station on air keeps showing its old label until it is next tuned (accepted).
            if (fixes.isNotEmpty()) CrashReporter.log("migration: unique labels for ${fixes.size} station(s)")
        }
        once(KEY_MIN_TALK_2) {
            dao.raiseMinTalk(MIN_TALK_MINUTES)
            // A station already on air takes the new pacing from its next segment.
            engine.state.value.activeStation?.let { s ->
                val (minPod, maxPod) = minTalkMigrated(s.maxPodcastMinutes)
                engine.updateActivePacing(s.id, minPod, maxPod, s.minSongsPerBreak, s.maxSongsPerBreak, s.rewindSeconds, s.useSmartChapters)
            }
        }
    }

    private suspend fun once(key: String, block: suspend () -> Unit) {
        if (prefs.getBoolean(key, false)) return
        runCatching { block() }
            // commit(), not apply(): this runs on IO, and a kill right after must not let F5 run
            // again later and undo a minimum the user has since chosen.
            .onSuccess { prefs.edit().putBoolean(key, true).commit() }
            .onFailure { CrashReporter.log("migration $key failed: ${it.message}") }
    }

    private companion object {
        const val PREFS_NAME = "kbel_station_migrations"
        const val KEY_UNIQUE_LABELS = "v351_unique_labels"
        const val KEY_MIN_TALK_2 = "v351_min_talk_2"
    }
}
