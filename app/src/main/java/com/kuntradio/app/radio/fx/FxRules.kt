package com.kuntradio.app.radio.fx

import android.media.AudioManager
import java.time.LocalTime
import kotlin.random.Random

/*
 * Pure decision rules for the radio sound layer (sweepers, static, pips, DJ voice).
 * No Android method calls here (only AudioManager int constants), so everything runs in JVM tests.
 */

/** A snapshot of everything that decides whether an app sound may play right now. */
data class FxGate(
    val mediaVolume: Int,
    val ringerMode: Int,
    val sweepersOn: Boolean,
    val voiceOn: Boolean,
    val hourlyOn: Boolean
)

private fun audible(g: FxGate): Boolean =
    g.mediaVolume > 0 && g.ringerMode == AudioManager.RINGER_MODE_NORMAL

/** Sweepers, static, dial tick and power sounds. */
fun canPlayFx(g: FxGate): Boolean = audible(g) && g.sweepersOn

/** The DJ voice. */
fun canSpeak(g: FxGate): Boolean = audible(g) && g.voiceOn

/** The hourly time pips. */
fun canPip(g: FxGate): Boolean = audible(g) && g.hourlyOn

const val SWEEPER_COUNT = 6

/** A sweeper index in 1..6, uniform over the ones that are not [last]. */
fun pickSweeper(last: Int?, random: Random): Int {
    val choices = (1..SWEEPER_COUNT).filter { it != last }
    return choices[random.nextInt(choices.size)]
}

enum class Handover { TUNE_IN, TO_MUSIC, TO_TALK }

data class DjContext(
    val handover: Handover,
    val frequencyLabel: String,
    val callSign: String,
    val showName: String,
    val lastSongTitle: String?,
    val lastSongArtist: String?,
    val nowMs: Long,
    val lastIdAtMs: Long,
    val lastTimeCheckAtMs: Long,
    val localTime: LocalTime,
    val random: Random
)

data class DjLines(val sentences: List<String>, val saidStationId: Boolean, val saidTimeCheck: Boolean)

const val MAX_SPEAKABLE_CHARS = 60
const val MAX_DJ_SENTENCES = 2
/** Most characters spoken in one gap across both sentences (about 4 s at the DJ's rate). */
const val MAX_DJ_CHARS = 70
/** On return to talk the ID / time check only follows a back-announce this short (else it stays due). */
const val MAX_BACK_ANNOUNCE_WITH_ID_CHARS = 30
private const val STATION_ID_EVERY_MS = 20 * 60_000L
private const val TIME_CHECK_EVERY_MS = 60 * 60_000L

/** The trimmed text, or null when it is blank or longer than 60 characters (skipped, never read). */
fun speakable(text: String): String? {
    val t = text.trim()
    return if (t.isEmpty() || t.length > MAX_SPEAKABLE_CHARS) null else t
}

private fun speakableOrNull(text: String?): String? = text?.let(::speakable)

/**
 * "CBNB" -> "C B N B"; letters are upper-cased, characters other than letters/digits dropped.
 * Spaces, not full stops, so the speech engine does not pause after every letter.
 */
fun spellCallSign(callSign: String): String =
    callSign.uppercase().filter { it in 'A'..'Z' || it in '0'..'9' }.toList().joinToString(" ")

private val FREQUENCY_NUMBER = Regex("""\d+(?:\.\d+)?""")

private fun stationIdSentence(c: DjContext): String? {
    val number = speakableOrNull(c.frequencyLabel)?.let { FREQUENCY_NUMBER.find(it)?.value }
    val spelled = speakableOrNull(c.callSign)?.let(::spellCallSign).orEmpty()
    return when {
        number != null && spelled.isNotEmpty() -> "$number FM, $spelled."
        number != null -> "$number FM."
        spelled.isNotEmpty() -> "$spelled."
        else -> null
    }
}

private fun timeCheckSentence(c: DjContext): String = "It's ${spokenTime(c.localTime)}."

private fun backAnnounce(c: DjContext): String? {
    val title = speakableOrNull(c.lastSongTitle) ?: return null
    val artist = speakableOrNull(c.lastSongArtist)
    return if (artist != null) "That was $title, by $artist." else "That was $title."
}

/**
 * What the DJ says in a handover gap: at most two short sentences, at most [MAX_DJ_CHARS] characters
 * together (over that, the second sentence is dropped).
 * TUNE_IN: station ID only. TO_TALK: back-announce, then ID if due, then time if due (ID / time only
 * when there is no back-announce or it is at most [MAX_BACK_ANNOUNCE_WITH_ID_CHARS] characters; else
 * they stay due for the next TO_MUSIC), else maybe "Back to <show>." TO_MUSIC: time check if due,
 * else ID if due, else nothing.
 */
fun djLines(c: DjContext): DjLines {
    val stationId = stationIdSentence(c)
    val timeCheck = timeCheckSentence(c)
    val idDue = c.handover == Handover.TUNE_IN || c.nowMs - c.lastIdAtMs >= STATION_ID_EVERY_MS
    val timeDue = c.handover != Handover.TUNE_IN && c.nowMs - c.lastTimeCheckAtMs >= TIME_CHECK_EVERY_MS

    val sentences: List<String> = when (c.handover) {
        Handover.TUNE_IN -> listOfNotNull(stationId)
        Handover.TO_TALK -> {
            val out = ArrayList<String>(MAX_DJ_SENTENCES)
            val announce = backAnnounce(c)
            announce?.let(out::add)
            val announcedOnly = out.size
            val roomForId = announce == null || announce.length <= MAX_BACK_ANNOUNCE_WITH_ID_CHARS
            if (roomForId && idDue && stationId != null) out.add(stationId)
            if (roomForId && timeDue) out.add(timeCheck)
            if (out.size == announcedOnly && out.size < MAX_DJ_SENTENCES) {
                val show = speakable(c.showName)
                if (show != null && c.random.nextBoolean()) out.add("Back to $show.")
            }
            out.take(MAX_DJ_SENTENCES)
        }
        Handover.TO_MUSIC -> when {
            timeDue -> listOf(timeCheck)
            idDue && stationId != null -> listOf(stationId)
            else -> emptyList()
        }
    }
    val spoken = fitCharBudget(sentences)
    return DjLines(
        sentences = spoken,
        saidStationId = stationId != null && stationId in spoken,
        saidTimeCheck = timeCheck in spoken
    )
}

/** Drops the second sentence when the two together run over [MAX_DJ_CHARS] characters. */
private fun fitCharBudget(sentences: List<String>): List<String> =
    if (sentences.size > 1 && sentences.sumOf { it.length } > MAX_DJ_CHARS) sentences.take(1) else sentences

private val ONES = arrayOf(
    "zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine",
    "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen",
    "eighteen", "nineteen"
)
private val TENS = arrayOf("", "", "twenty", "thirty", "forty", "fifty")

private fun numberWords(n: Int): String = when {
    n < 20 -> ONES[n]
    n % 10 == 0 -> TENS[n / 10]
    else -> "${TENS[n / 10]}-${ONES[n % 10]}"
}

/** 12-hour spoken time without am/pm: "three o'clock", "nine oh five", "twelve twenty". */
fun spokenTime(t: LocalTime): String {
    val hour = numberWords(if (t.hour % 12 == 0) 12 else t.hour % 12)
    val m = t.minute
    return when {
        m == 0 -> "$hour o'clock"
        m < 10 -> "$hour oh ${ONES[m]}"
        else -> "$hour ${numberWords(m)}"
    }
}

private const val HOUR_MS = 3_600_000L

/** Milliseconds from [now] to the next full hour, in (0, 3_600_000]; exactly on the hour -> 3_600_000. */
fun msUntilNextHour(now: LocalTime): Long {
    val intoHour = now.minute * 60_000L + now.second * 1_000L + now.nano / 1_000_000L
    return HOUR_MS - intoHour
}
