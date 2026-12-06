package com.kuntradio.app

import com.kuntradio.app.data.MIN_TALK_MINUTES
import com.kuntradio.app.data.StationEntity
import com.kuntradio.app.data.StationLabels
import com.kuntradio.app.data.minTalkMigrated
import com.kuntradio.app.data.uniqueStationLabels
import com.kuntradio.app.ui.screens.sheets.PacingValues
import com.kuntradio.app.ui.screens.sheets.clampPacing
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlin.random.Random

/** v3.5.1 F5 (minimum talk 2 min) and F6 (unique frequencies and call signs) migrations. */
class StationMigrationsTest {

    /* ---------- F5 ---------- */

    @Test fun defaultsAreTwoMinutes() {
        assertEquals(2, MIN_TALK_MINUTES)
        assertEquals(2, PacingValues().minPod)
        val e = StationEntity(name = "X", frequencyLabel = "88.5 FM", showId = "s", showUri = "", showName = "",
            showImageUrl = null, episodeId = "", episodeUri = "", episodeName = "", episodeDescription = "",
            episodeDurationMs = 0, episodeImageUrl = null, playlistId = "", playlistUri = "", playlistName = "",
            playlistImageUrl = null)
        assertEquals(2, e.minPodcastMinutes)
        assertEquals(10, e.maxPodcastMinutes)
        assertEquals(PacingValues(), clampPacing(PacingValues()))   // the default is inside the slider ranges
    }

    @Test fun migratedPacingIsTwoAndRaisesALowerMaximum() {
        assertEquals(2 to 10, minTalkMigrated(10))
        assertEquals(2 to 2, minTalkMigrated(2))
        assertEquals(2 to 2, minTalkMigrated(1))
        assertEquals(2 to 45, minTalkMigrated(45))
    }

    /* ---------- F6 ---------- */

    private fun s(id: Long, sign: String, freq: String) = StationLabels(id, sign, freq)

    @Test fun ownersReportCaseStuffIslandAndChromeBoysBothOn885() {
        val fixed = uniqueStationLabels(listOf(s(1, "SINB", "88.5 FM"), s(2, "CBNB", "88.5 FM")))
        assertEquals(listOf(s(2, "CBNB", "88.7 FM")), fixed)
    }

    @Test fun firstInCreationOrderKeepsItsLabelsWhateverTheListOrder() {
        val fixed = uniqueStationLabels(listOf(s(9, "CBNB", "90.1 FM"), s(3, "CBNB", "90.1 FM")))
        assertEquals(listOf(s(9, "CBNC", "90.3 FM")), fixed)
    }

    @Test fun aFixNeverLandsOnALabelALaterStationHolds() {
        // 2 duplicates 1; 88.7 and CBNC belong to station 3, so 2 skips them.
        val fixed = uniqueStationLabels(listOf(s(1, "CBNB", "88.5 FM"), s(2, "CBNB", "88.5 FM"), s(3, "CBNC", "88.7 FM")))
        assertEquals(listOf(s(2, "CBND", "88.9 FM")), fixed)
    }

    @Test fun callSignsCompareIgnoringCaseAndFrequenciesByMhz() {
        val fixed = uniqueStationLabels(listOf(s(1, "CBNB", "88.5 FM"), s(2, "cbnb", "88,5 FM")))
        assertEquals(1, fixed.size)
        assertEquals(2L, fixed[0].id)
        assertEquals("CBNC", fixed[0].callSign)
        assertEquals("88.7 FM", fixed[0].frequencyLabel)
    }

    @Test fun uniqueStationsAreLeftAlone() =
        assertEquals(emptyList<StationLabels>(), uniqueStationLabels(listOf(s(1, "SINB", "88.5 FM"), s(2, "CBNB", "90.1 FM"))))

    @Test fun onlyTheDuplicatedLabelChanges() {
        assertEquals(listOf(s(2, "CBNB", "92.3 FM")), uniqueStationLabels(listOf(s(1, "SINB", "92.1 FM"), s(2, "CBNB", "92.1 FM"))))
        assertEquals(listOf(s(2, "SINC", "92.3 FM")), uniqueStationLabels(listOf(s(1, "SINB", "92.1 FM"), s(2, "SINB", "92.3 FM"))))
    }

    @Test fun afterTheMigrationEveryLabelIsUniqueAndARerunChangesNothing() {
        val rnd = Random(11)
        repeat(100) {
            val n = rnd.nextInt(1, 14)
            val list = List(n) { i ->
                s(i + 1L, "C" + ('A' + rnd.nextInt(3)) + "N" + ('A' + rnd.nextInt(3)), "%.1f FM".format(java.util.Locale.US, 88.5 + 0.2 * rnd.nextInt(4)))
            }.shuffled(rnd)
            val fixes = uniqueStationLabels(list).associateBy { it.id }
            val after = list.map { fixes[it.id] ?: it }
            assertEquals(after.size, after.map { it.frequencyLabel.replace(',', '.') }.toSet().size)
            assertEquals(after.size, after.map { it.callSign.uppercase() }.toSet().size)
            assertTrue(uniqueStationLabels(after).isEmpty())
        }
    }
}
