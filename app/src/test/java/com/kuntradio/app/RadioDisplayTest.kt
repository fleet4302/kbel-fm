package com.kuntradio.app

import androidx.compose.ui.graphics.Color
import com.kuntradio.app.radio.RadioMode
import com.kuntradio.app.ui.design.DisplayInputs
import com.kuntradio.app.ui.design.Kf
import com.kuntradio.app.ui.design.SkipMeaning
import com.kuntradio.app.ui.design.contrastRatio
import com.kuntradio.app.ui.design.displayLine
import com.kuntradio.app.ui.design.friendlyDate
import com.kuntradio.app.ui.design.hueDegrees
import com.kuntradio.app.ui.design.skipMeaning
import com.kuntradio.app.ui.design.switchLabel
import java.time.LocalDate
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** JVM unit tests for design tokens and the pure status-display / skip / date logic. */
class RadioDisplayTest {

    private val today = LocalDate.of(2026, 12, 5)

    private fun inputs(
        mode: RadioMode,
        errorMessage: String? = null,
        handoverLine: String? = null,
        msUntilBreak: Long? = null,
        songIndex: Int = 0,
        songCount: Int = 0,
        playlistName: String = ""
    ) = DisplayInputs(mode, errorMessage, handoverLine, msUntilBreak, songIndex, songCount, playlistName)

    // ---- skipMeaning ----

    @Test fun skipMusicIsNextSong() = assertEquals(SkipMeaning.NEXT_SONG, skipMeaning(RadioMode.MUSIC))
    @Test fun skipPodcastJumpsToBreak() = assertEquals(SkipMeaning.JUMP_TO_BREAK, skipMeaning(RadioMode.PODCAST))
    @Test fun skipOtherModesDoNothing() {
        for (m in listOf(RadioMode.IDLE, RadioMode.LOADING, RadioMode.ERROR, RadioMode.PAUSED)) {
            assertEquals(m.name, SkipMeaning.NONE, skipMeaning(m))
        }
    }

    // ---- switchLabel ----

    @Test fun switchLabels() {
        assertEquals("To music", switchLabel(RadioMode.PODCAST))
        assertEquals("To talk", switchLabel(RadioMode.MUSIC))
        for (m in listOf(RadioMode.IDLE, RadioMode.LOADING, RadioMode.PAUSED, RadioMode.ERROR)) {
            assertEquals("To music", switchLabel(m))
        }
    }

    // ---- displayLine ----

    @Test fun errorMessageWinsOverEverything() {
        val i = inputs(RadioMode.MUSIC, errorMessage = "x", handoverLine = "That was nyc · tana", songCount = 3)
        assertEquals("Technical difficulties · stand by", displayLine(i))
    }

    @Test fun errorModeWithoutMessageStillShowsDifficulties() {
        assertEquals("Technical difficulties · stand by", displayLine(inputs(RadioMode.ERROR)))
    }

    @Test fun handoverLineWinsOverMode() {
        val i = inputs(RadioMode.PODCAST, handoverLine = "That was nyc · tana", msUntilBreak = 120_000)
        assertEquals("That was nyc · tana", displayLine(i))
    }

    @Test fun podcastCountdownMinutes() {
        assertEquals("Talk · music in 2 min", displayLine(inputs(RadioMode.PODCAST, msUntilBreak = 120_000)))
    }

    @Test fun podcastCountdownRoundsUp() {
        assertEquals("Talk · music in 3 min", displayLine(inputs(RadioMode.PODCAST, msUntilBreak = 120_001)))
        assertEquals("Talk · music in 1 min", displayLine(inputs(RadioMode.PODCAST, msUntilBreak = 60_000)))
    }

    @Test fun podcastUnderAMinute() {
        assertEquals("Talk · music in under a minute", displayLine(inputs(RadioMode.PODCAST, msUntilBreak = 45_000)))
        assertEquals("Talk · music in under a minute", displayLine(inputs(RadioMode.PODCAST, msUntilBreak = 1)))
    }

    @Test fun podcastWithoutBreakIsJustTalk() {
        assertEquals("Talk", displayLine(inputs(RadioMode.PODCAST, msUntilBreak = null)))
        assertEquals("Talk", displayLine(inputs(RadioMode.PODCAST, msUntilBreak = 0)))
        assertEquals("Talk", displayLine(inputs(RadioMode.PODCAST, msUntilBreak = -5)))
    }

    @Test fun musicLine() {
        val i = inputs(RadioMode.MUSIC, songIndex = 0, songCount = 3, playlistName = "never, and before")
        assertEquals("Music · 1 of 3 · never, and before", displayLine(i))
    }

    @Test fun idleLoadingPausedLines() {
        assertEquals("Standby", displayLine(inputs(RadioMode.IDLE)))
        assertEquals("Tuning…", displayLine(inputs(RadioMode.LOADING)))
        assertEquals("Paused", displayLine(inputs(RadioMode.PAUSED)))
    }

    // ---- friendlyDate ----

    @Test fun friendlyDateSameYear() = assertEquals("Dec 3", friendlyDate("2026-12-03", today))
    @Test fun friendlyDateOtherYear() = assertEquals("Nov 26, 2025", friendlyDate("2025-11-26", today))
    @Test fun friendlyDateToday() = assertEquals("Today", friendlyDate("2026-12-05", today))
    @Test fun friendlyDateYesterday() = assertEquals("Yesterday", friendlyDate("2026-12-04", today))
    @Test fun friendlyDateEmpty() = assertEquals("", friendlyDate("", today))
    @Test fun friendlyDateGarbage() = assertEquals("garbage", friendlyDate("garbage", today))
    @Test fun friendlyDatePartialDatesUnchanged() {
        assertEquals("2024", friendlyDate("2024", today))
        assertEquals("2024-05", friendlyDate("2024-05", today))
    }
    @Test fun friendlyDateEarlierSameYear() = assertEquals("Jan 9", friendlyDate("2026-01-09", today))

    // ---- tokens ----

    // Every world except lounge_auto, which borrows the dark or light lounge's accent.
    private val themeIds = listOf("lounge_dark", "lounge_light", "forest", "coast", "aurora", "christmas", "neon_city", "reef", "orbit", "night_drive")

    @Test fun accentsAreThePerWorldColours() {
        val expected = mapOf(
            "lounge_dark" to Color(0xFFFFB966),
            "lounge_light" to Color(0xFFD38931),
            "forest" to Color(0xFF7BD88F),
            "coast" to Color(0xFF4FC3F7),
            "aurora" to Color(0xFF5CF2C0),
            "christmas" to Color(0xFFFF5A8E),
            "neon_city" to Color(0xFFFF4FD8),
            "reef" to Color(0xFF2EE6D6),
            "orbit" to Color(0xFF9FB4FF),
            "night_drive" to Color(0xFFFFA63D)
        )
        for ((id, c) in expected) for (dark in listOf(true, false)) assertEquals(id, c, Kf.accentFor(id, dark))
    }

    @Test fun loungeAutoFollowsSystemDarkMode() {
        assertEquals(Kf.accentFor("lounge_dark", true), Kf.accentFor("lounge_auto", systemDark = true))
        assertEquals(Kf.accentFor("lounge_light", true), Kf.accentFor("lounge_auto", systemDark = false))
    }

    @Test fun unknownThemeFollowsLoungeAuto() {
        // An unknown id is shown as lounge_auto (theme migration), so it gets the same accent.
        assertEquals(Kf.accentFor("lounge_auto", true), Kf.accentFor("nope", true))
        assertEquals(Kf.accentFor("lounge_auto", false), Kf.accentFor("nope", false))
        assertEquals(Kf.accentFor("lounge_dark", true), Kf.accentFor("lounge", true))
    }

    @Test fun everyAccentHasAaContrastOnSurface() {
        val surface = Color(0xFF101114)
        for (id in themeIds) {
            val ratio = contrastRatio(Kf.accentFor(id, true), surface)
            assertTrue("$id contrast $ratio", ratio >= 4.5)
        }
    }

    @Test fun accentsAreDistinctAndNotOnAirRed() {
        val accents = themeIds.map { Kf.accentFor(it, true) }
        assertEquals(themeIds.size, accents.toSet().size)
        assertTrue(Kf.OnAirRed !in accents)
    }

    @Test fun everyAccentHueIsFarFromOnAirRed() {
        val red = hueDegrees(Kf.OnAirRed)
        for (id in themeIds) {
            val d = Math.abs(hueDegrees(Kf.accentFor(id, true)) - red)
            val circular = minOf(d, 360f - d)
            assertTrue("$id hue differs from ON AIR red by only $circular", circular >= 25f)
        }
    }

    @Test fun musicWithoutSongCountNeverSaysOneOfZero() {
        assertEquals("Music · mix", displayLine(inputs(RadioMode.MUSIC, songCount = 0, playlistName = "mix")))
        assertEquals("Music", displayLine(inputs(RadioMode.MUSIC, songCount = 0, playlistName = "  ")))
    }

    @Test fun musicWithBlankPlaylistOmitsIt() {
        assertEquals("Music · 1 of 3", displayLine(inputs(RadioMode.MUSIC, songCount = 3, playlistName = "")))
        assertEquals("Music · 2 of 3", displayLine(inputs(RadioMode.MUSIC, songIndex = 1, songCount = 3, playlistName = " ")))
    }

    @Test fun blankHandoverLineIsIgnored() {
        assertEquals("Talk", displayLine(inputs(RadioMode.PODCAST, handoverLine = "")))
        assertEquals("Standby", displayLine(inputs(RadioMode.IDLE, handoverLine = "   ")))
    }

    @Test fun inkAndRedValues() {
        assertEquals(Color(0xFFE5432F), Kf.OnAirRed)
        assertEquals(1.0f, Kf.Ink100.alpha, 0.001f)
        assertEquals(0.64f, Kf.Ink64.alpha, 0.001f)
        assertEquals(0.40f, Kf.Ink40.alpha, 0.001f)
    }

    @Test fun typeScaleSizesAndWeights() {
        assertEquals(34f, Kf.Type.Display34.fontSize.value, 0f)
        assertEquals(24f, Kf.Type.Title24.fontSize.value, 0f)
        assertEquals(21f, Kf.Type.Title21.fontSize.value, 0f)
        assertEquals(15f, Kf.Type.Body15.fontSize.value, 0f)
        assertEquals(13f, Kf.Type.Label13.fontSize.value, 0f)
        assertEquals(12f, Kf.Type.Caption12.fontSize.value, 0f)
        assertEquals("tnum", Kf.Type.Display34.fontFeatureSettings)
        assertEquals("tnum", Kf.Type.Label13.fontFeatureSettings)
        assertEquals("tnum", Kf.Type.Caption12.fontFeatureSettings)
    }

    @Test fun spacingRhythm() {
        assertEquals(4f, Kf.Space.x1.value, 0f)
        assertEquals(8f, Kf.Space.x2.value, 0f)
        assertEquals(12f, Kf.Space.x3.value, 0f)
        assertEquals(16f, Kf.Space.x4.value, 0f)
        assertEquals(20f, Kf.Space.x5.value, 0f)
        assertEquals(24f, Kf.Space.x6.value, 0f)
        assertEquals(20f, Kf.Space.Margin.value, 0f)
        assertEquals(48f, Kf.Space.Tap.value, 0f)
    }
}
