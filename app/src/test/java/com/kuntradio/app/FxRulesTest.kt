package com.kuntradio.app

import android.media.AudioManager
import com.kuntradio.app.radio.fx.DjContext
import com.kuntradio.app.radio.fx.FxGate
import com.kuntradio.app.radio.fx.Handover
import com.kuntradio.app.radio.fx.canPip
import com.kuntradio.app.radio.fx.canPlayFx
import com.kuntradio.app.radio.fx.canSpeak
import com.kuntradio.app.radio.fx.djLines
import com.kuntradio.app.radio.fx.MAX_DJ_CHARS
import com.kuntradio.app.radio.fx.msUntilNextHour
import com.kuntradio.app.radio.fx.pickSweeper
import com.kuntradio.app.radio.fx.speakable
import com.kuntradio.app.radio.fx.spellCallSign
import com.kuntradio.app.radio.fx.spokenTime
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.LocalTime
import kotlin.random.Random

/** JVM unit tests for the pure radio-effects and DJ-voice decision rules. */
class FxRulesTest {

    private val normal = AudioManager.RINGER_MODE_NORMAL
    private val allOn = FxGate(mediaVolume = 7, ringerMode = normal, sweepersOn = true, voiceOn = true, hourlyOn = true)

    private val min = 60_000L
    private val now = 1_000_000_000L

    private fun ctx(
        handover: Handover,
        title: String? = null,
        artist: String? = null,
        sinceId: Long = 5 * min,
        sinceTime: Long = 5 * min,
        time: LocalTime = LocalTime.of(12, 20),
        random: Random = Random(1)
    ) = DjContext(
        handover = handover,
        frequencyLabel = "88.5 FM",
        callSign = "CBNB",
        showName = "The Morning Show",
        lastSongTitle = title,
        lastSongArtist = artist,
        nowMs = now,
        lastIdAtMs = now - sinceId,
        lastTimeCheckAtMs = now - sinceTime,
        localTime = time,
        random = random
    )

    // ---- Gates ----

    @Test
    fun gatesTrueWhenEverythingOn() {
        assertTrue(canPlayFx(allOn))
        assertTrue(canSpeak(allOn))
        assertTrue(canPip(allOn))
    }

    @Test
    fun gatesFalseAtVolumeZero() {
        val g = allOn.copy(mediaVolume = 0)
        assertFalse(canPlayFx(g)); assertFalse(canSpeak(g)); assertFalse(canPip(g))
    }

    @Test
    fun gatesFalseAtNegativeVolume() {
        val g = allOn.copy(mediaVolume = -1)
        assertFalse(canPlayFx(g)); assertFalse(canSpeak(g)); assertFalse(canPip(g))
    }

    @Test
    fun gatesFalseWhenRingerSilent() {
        val g = allOn.copy(ringerMode = AudioManager.RINGER_MODE_SILENT)
        assertFalse(canPlayFx(g)); assertFalse(canSpeak(g)); assertFalse(canPip(g))
    }

    @Test
    fun gatesFalseWhenRingerVibrate() {
        val g = allOn.copy(ringerMode = AudioManager.RINGER_MODE_VIBRATE)
        assertFalse(canPlayFx(g)); assertFalse(canSpeak(g)); assertFalse(canPip(g))
    }

    @Test
    fun eachGateFollowsOnlyItsOwnSetting() {
        val noSweep = allOn.copy(sweepersOn = false)
        assertFalse(canPlayFx(noSweep)); assertTrue(canSpeak(noSweep)); assertTrue(canPip(noSweep))
        val noVoice = allOn.copy(voiceOn = false)
        assertTrue(canPlayFx(noVoice)); assertFalse(canSpeak(noVoice)); assertTrue(canPip(noVoice))
        val noHourly = allOn.copy(hourlyOn = false)
        assertTrue(canPlayFx(noHourly)); assertTrue(canSpeak(noHourly)); assertFalse(canPip(noHourly))
    }

    // ---- Sweeper choice ----

    @Test
    fun pickSweeperNeverRepeatsLast() {
        val r = Random(1)
        repeat(200) {
            val n = pickSweeper(3, r)
            assertNotEquals(3, n)
            assertTrue(n in 1..6)
        }
    }

    @Test
    fun pickSweeperWithNoLastIsInRange() {
        val r = Random(1)
        val seen = HashSet<Int>()
        repeat(200) {
            val n = pickSweeper(null, r)
            assertTrue(n in 1..6)
            seen.add(n)
        }
        assertEquals((1..6).toSet(), seen)
    }

    @Test
    fun pickSweeperCoversTheOtherFive() {
        val r = Random(7)
        val seen = HashSet<Int>()
        repeat(300) { seen.add(pickSweeper(6, r)) }
        assertEquals((1..5).toSet(), seen)
    }

    // ---- DJ lines ----

    @Test
    fun tuneInIsStationIdOnly() {
        val l = djLines(ctx(Handover.TUNE_IN, title = "nyc", artist = "tana", sinceTime = 90 * min))
        assertEquals(listOf("88.5 FM, C B N B."), l.sentences)
        assertTrue(l.saidStationId)
        assertFalse(l.saidTimeCheck)
    }

    @Test
    fun toTalkBackAnnouncesWithoutIdWhenNotDue() {
        repeat(20) { seed ->
            val l = djLines(ctx(Handover.TO_TALK, title = "nyc", artist = "tana", sinceId = 5 * min, random = Random(seed)))
            assertEquals("That was nyc, by tana.", l.sentences.first())
            assertFalse(l.sentences.contains("88.5 FM, C B N B."))
            assertFalse(l.saidStationId)
            assertTrue(l.sentences.size <= 2)
        }
    }

    @Test
    fun toTalkIncludesStationIdWhenDue() {
        val l = djLines(ctx(Handover.TO_TALK, title = "nyc", artist = "tana", sinceId = 21 * min))
        assertEquals(listOf("That was nyc, by tana.", "88.5 FM, C B N B."), l.sentences)
        assertTrue(l.saidStationId)
        assertFalse(l.saidTimeCheck)
    }

    @Test
    fun toTalkCapsAtTwoSentencesWhenIdAndTimeBothDue() {
        val l = djLines(ctx(Handover.TO_TALK, title = "nyc", artist = "tana", sinceId = 21 * min, sinceTime = 61 * min))
        assertEquals(listOf("That was nyc, by tana.", "88.5 FM, C B N B."), l.sentences)
        assertTrue(l.saidStationId)
        assertFalse(l.saidTimeCheck)
    }

    @Test
    fun toTalkWithoutSongIdAndTimeDue() {
        val l = djLines(ctx(Handover.TO_TALK, sinceId = 21 * min, sinceTime = 61 * min))
        assertEquals(listOf("88.5 FM, C B N B.", "It's twelve twenty."), l.sentences)
        assertTrue(l.saidStationId)
        assertTrue(l.saidTimeCheck)
    }

    @Test
    fun toTalkWithNoSongAndNothingDueIsEmptyOrBackTo() {
        val seen = HashSet<List<String>>()
        repeat(50) { seed ->
            val l = djLines(ctx(Handover.TO_TALK, sinceId = 5 * min, random = Random(seed)))
            assertTrue(l.sentences.size <= 1)
            assertTrue(l.sentences.isEmpty() || l.sentences == listOf("Back to The Morning Show."))
            assertFalse(l.saidStationId)
            assertFalse(l.saidTimeCheck)
            seen.add(l.sentences)
        }
        // Both outcomes occur (probability one half each).
        assertEquals(2, seen.size)
    }

    @Test
    fun toTalkBackToOnlyAfterBackAnnounceAndNeverWithIdOrTime() {
        repeat(50) { seed ->
            val withId = djLines(ctx(Handover.TO_TALK, title = "nyc", artist = "tana", sinceId = 21 * min, random = Random(seed)))
            assertFalse(withId.sentences.any { it.startsWith("Back to") })
            val songOnly = djLines(ctx(Handover.TO_TALK, title = "nyc", artist = "tana", random = Random(seed)))
            assertTrue(songOnly.sentences.size in 1..2)
            if (songOnly.sentences.size == 2) assertEquals("Back to The Morning Show.", songOnly.sentences[1])
        }
    }

    @Test
    fun toTalkTitleOnlyWhenArtistMissingOrUnspeakable() {
        assertEquals("That was nyc.", djLines(ctx(Handover.TO_TALK, title = "nyc", artist = null)).sentences.first())
        assertEquals("That was nyc.", djLines(ctx(Handover.TO_TALK, title = "nyc", artist = "  ")).sentences.first())
        assertEquals("That was nyc.", djLines(ctx(Handover.TO_TALK, title = "nyc", artist = "a".repeat(61))).sentences.first())
    }

    @Test
    fun toTalkDropsSixtyOneCharacterTitle() {
        repeat(20) { seed ->
            val l = djLines(ctx(Handover.TO_TALK, title = "t".repeat(61), artist = "tana", random = Random(seed)))
            assertFalse(l.sentences.any { it.startsWith("That was") })
        }
        // Exactly 60 characters is still spoken.
        val ok = djLines(ctx(Handover.TO_TALK, title = "t".repeat(60), artist = "tana"))
        assertEquals("That was ${"t".repeat(60)}, by tana.", ok.sentences.first())
    }

    // ---- F2: length budget on return to talk ----

    @Test
    fun toTalkBackAnnounceOfThirtyCharsStillAllowsId() {
        // "That was " + 20 chars + "." = 30 characters.
        val title = "t".repeat(20)
        val l = djLines(ctx(Handover.TO_TALK, title = title, sinceId = 21 * min))
        assertEquals(30, l.sentences.first().length)
        assertEquals(listOf("That was $title.", "88.5 FM, C B N B."), l.sentences)
        assertTrue(l.saidStationId)
    }

    @Test
    fun toTalkBackAnnounceOverThirtyCharsLeavesIdAndTimeDue() {
        val title = "t".repeat(21) // back-announce is 31 characters
        repeat(20) { seed ->
            val l = djLines(ctx(Handover.TO_TALK, title = title, sinceId = 21 * min, sinceTime = 61 * min, random = Random(seed)))
            assertEquals("That was $title.", l.sentences.first())
            assertFalse(l.sentences.contains("88.5 FM, C B N B."))
            assertFalse(l.sentences.any { it.startsWith("It's") })
            assertFalse(l.saidStationId)
            assertFalse(l.saidTimeCheck)
        }
        // ... so the next TO_MUSIC still says it.
        assertTrue(djLines(ctx(Handover.TO_MUSIC, sinceId = 21 * min, sinceTime = 59 * min)).saidStationId)
    }

    @Test
    fun toTalkLongBackAnnounceWithArtistDefersTime() {
        val l = djLines(ctx(Handover.TO_TALK, title = "Midnight City", artist = "M83 and friends", sinceTime = 61 * min))
        assertEquals("That was Midnight City, by M83 and friends.", l.sentences.first())
        assertFalse(l.saidTimeCheck)
    }

    @Test
    fun noBackAnnounceIdAndTimeFitTheBudget() {
        val l = djLines(ctx(Handover.TO_TALK, sinceId = 21 * min, sinceTime = 61 * min))
        assertEquals(listOf("88.5 FM, C B N B.", "It's twelve twenty."), l.sentences)
        assertTrue(l.sentences.sumOf { it.length } <= MAX_DJ_CHARS)
    }

    @Test
    fun secondSentenceDroppedWhenTotalOverSeventyChars() {
        // A 25-letter call sign spells to a 59-character ID; with the 19-character time check that is 78.
        val sign = "ABCDEFGHIJKLMNOPQRSTUVWXY"
        val l = djLines(ctx(Handover.TO_TALK, sinceId = 21 * min, sinceTime = 61 * min).copy(callSign = sign))
        assertEquals(1, l.sentences.size)
        assertTrue(l.saidStationId)
        assertFalse(l.saidTimeCheck)
    }

    @Test
    fun backToDroppedWhenTotalOverSeventyChars() {
        val show = "s".repeat(58) // "Back to " + 58 + "." = 67; with "That was nyc." (13) = 80
        repeat(20) { seed ->
            val l = djLines(ctx(Handover.TO_TALK, title = "nyc", random = Random(seed)).copy(showName = show))
            assertEquals(listOf("That was nyc."), l.sentences)
        }
    }

    @Test
    fun everyHandoverStaysWithinTheCharacterBudgetWhenTwoSentences() {
        for (h in Handover.values()) repeat(30) { seed ->
            val l = djLines(ctx(h, title = "nyc", artist = "tana", sinceId = 21 * min, sinceTime = 61 * min, random = Random(seed)))
            if (l.sentences.size == 2) assertTrue(l.sentences.sumOf { it.length } <= MAX_DJ_CHARS)
        }
    }

    @Test
    fun toMusicTimeCheckWhenDue() {
        val l = djLines(ctx(Handover.TO_MUSIC, sinceTime = 61 * min, time = LocalTime.of(12, 20)))
        assertEquals(listOf("It's twelve twenty."), l.sentences)
        assertTrue(l.saidTimeCheck)
        assertFalse(l.saidStationId)
    }

    @Test
    fun toMusicNoTimeCheckAtFiftyNineMinutes() {
        val l = djLines(ctx(Handover.TO_MUSIC, sinceTime = 59 * min))
        assertTrue(l.sentences.isEmpty())
        assertFalse(l.saidTimeCheck)
    }

    @Test
    fun toMusicFallsBackToStationIdThenNothing() {
        val id = djLines(ctx(Handover.TO_MUSIC, sinceId = 21 * min, sinceTime = 59 * min))
        assertEquals(listOf("88.5 FM, C B N B."), id.sentences)
        assertTrue(id.saidStationId)
        val both = djLines(ctx(Handover.TO_MUSIC, sinceId = 21 * min, sinceTime = 61 * min))
        assertEquals(listOf("It's twelve twenty."), both.sentences)
        assertFalse(both.saidStationId)
        assertTrue(djLines(ctx(Handover.TO_MUSIC, title = "nyc", artist = "tana")).sentences.isEmpty())
    }

    @Test
    fun stationIdDueBoundaryIsTwentyMinutes() {
        assertTrue(djLines(ctx(Handover.TO_MUSIC, sinceId = 20 * min)).saidStationId)
        assertFalse(djLines(ctx(Handover.TO_MUSIC, sinceId = 20 * min - 1)).saidStationId)
    }

    @Test
    fun unspeakableStationIdIsSkipped() {
        val l = djLines(
            ctx(Handover.TUNE_IN).copy(frequencyLabel = "", callSign = "")
        )
        assertTrue(l.sentences.isEmpty())
        assertFalse(l.saidStationId)
    }

    // ---- Text helpers ----

    @Test
    fun speakableRules() {
        assertNull(speakable(""))
        assertNull(speakable("   "))
        assertNull(speakable("x".repeat(61)))
        assertEquals("x".repeat(60), speakable("x".repeat(60)))
        assertEquals("nyc", speakable("nyc"))
    }

    @Test
    fun spellCallSignCases() {
        assertEquals("C B N B", spellCallSign("CBNB"))
        assertEquals("C B N B", spellCallSign("cb-nb"))
        assertEquals("K 9 F M", spellCallSign("K9FM"))
        assertFalse(spellCallSign("CBNB").contains('.'))
        assertEquals("", spellCallSign(""))
    }

    @Test
    fun spokenTimeCases() {
        assertEquals("twelve twenty", spokenTime(LocalTime.of(12, 20)))
        assertEquals("nine oh five", spokenTime(LocalTime.of(9, 5)))
        assertEquals("three o'clock", spokenTime(LocalTime.of(15, 0)))
        assertEquals("twelve oh seven", spokenTime(LocalTime.of(0, 7)))
        assertEquals("nine forty-five", spokenTime(LocalTime.of(9, 45)))
        assertEquals("one fifteen", spokenTime(LocalTime.of(13, 15)))
        assertEquals("twelve o'clock", spokenTime(LocalTime.of(0, 0)))
        assertEquals("eleven fifty-nine", spokenTime(LocalTime.of(23, 59)))
        assertEquals("ten thirteen", spokenTime(LocalTime.of(10, 13)))
    }

    @Test
    fun msUntilNextHourCases() {
        assertEquals(30_000L, msUntilNextHour(LocalTime.of(12, 59, 30)))
        assertEquals(3_600_000L, msUntilNextHour(LocalTime.of(12, 0)))
        assertEquals(1L, msUntilNextHour(LocalTime.of(23, 59, 59, 999_000_000)))
        assertEquals(1_800_000L, msUntilNextHour(LocalTime.of(7, 30)))
    }
}
