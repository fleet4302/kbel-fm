package com.kuntradio.app

import com.kuntradio.app.radio.ChapterResolver
import com.kuntradio.app.radio.ChapterSource
import com.kuntradio.app.radio.pickNextEpisode
import com.kuntradio.app.spotify.SpotifyEpisode
import com.kuntradio.app.spotify.SpotifyResumePoint
import com.kuntradio.app.spotify.SpotifyTrack
import com.kuntradio.app.ui.generateRadioCallSign
import com.kuntradio.app.update.isNewerVersion
import com.google.gson.Gson
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** JVM unit tests for the pure logic touched by the v3.3.1 audit fixes. */
class AuditFixesTest {

    private fun ep(id: String, played: Boolean = false) = SpotifyEpisode(
        id = id,
        uri = "spotify:episode:$id",
        name = "Episode $id",
        durationMs = 3_600_000L,
        resumePoint = SpotifyResumePoint(fullyPlayed = played, resumePositionMs = 0L)
    )

    // ---- H1: next-episode selection (list is newest-first) ----

    @Test
    fun nextEpisode_prefersNextNewerWhenUnplayed() {
        val list = listOf(ep("e5"), ep("e4"), ep("e3"), ep("e2"))
        assertEquals("e4", pickNextEpisode(list, "e3")?.id)
    }

    @Test
    fun nextEpisode_skipsFullyPlayedNewer_fallsBackToNewestUnplayed() {
        val list = listOf(ep("e5"), ep("e4", played = true), ep("e3"), ep("e2"))
        assertEquals("e5", pickNextEpisode(list, "e3")?.id)
    }

    @Test
    fun nextEpisode_onLatest_takesNewestUnplayedOlder() {
        val list = listOf(ep("e5"), ep("e4", played = true), ep("e3"))
        assertEquals("e3", pickNextEpisode(list, "e5")?.id)
    }

    @Test
    fun nextEpisode_nothingLeft_returnsNull() {
        val list = listOf(ep("e2", played = true), ep("e1"))
        assertNull(pickNextEpisode(list, "e1"))
        assertNull(pickNextEpisode(emptyList(), "e1"))
    }

    @Test
    fun nextEpisode_currentNotInList_takesNewestUnplayed() {
        val list = listOf(ep("e9", played = true), ep("e8"))
        assertEquals("e8", pickNextEpisode(list, "zzz")?.id)
    }

    // ---- Updater: semantic version compare (never offer a downgrade) ----

    @Test
    fun versionCompare() {
        assertTrue(isNewerVersion("v3.3.1", "3.3.0"))
        assertTrue(isNewerVersion("3.10.0", "3.9.9"))
        assertTrue(isNewerVersion("v4.0", "3.99.99"))
        assertFalse(isNewerVersion("v3.3.0", "3.3.0"))
        assertFalse(isNewerVersion("3.2.0", "3.3.0"))
        assertFalse(isNewerVersion("3.3", "3.3.0"))
    }

    // ---- L8: Gson null-safety for Spotify models ----

    @Test
    fun trackWithNullFields_doesNotCrash() {
        val t = Gson().fromJson(
            """{"uri":"spotify:track:x","name":null,"artists":[{"name":null},{"name":"B"}],"album":{"images":null}}""",
            SpotifyTrack::class.java
        )
        assertEquals("Unknown Track", t.safeName)
        assertEquals("B", t.artistDisplay)
        assertNull(t.imageUrl)
    }

    // ---- Chapter parsing (unchanged logic, guarded against regressions) ----

    @Test
    fun descriptionTimestamps_parseAndDedupe() {
        val text = """
            00:00 Intro
            12:34 - Main story
            12:40 Too close, dropped
            1:02:03 Listener mail
        """.trimIndent()
        val out = ChapterResolver().parseDescriptionTimestamps(text, 4_000_000L, ChapterSource.DESCRIPTION)
        assertEquals(listOf(0L, 754_000L, 3_723_000L), out.map { it.startMs })
        assertEquals("Main story", out[1].title)
    }

    @Test
    fun callSign_usesMeaningfulInitials() {
        assertEquals("BNCR", generateRadioCallSign("The Big News Podcast", "Chill Rock"))
    }
}
