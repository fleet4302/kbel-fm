package com.kuntradio.app

import com.kuntradio.app.data.StationEntity
import com.kuntradio.app.radio.MediaPlayback
import com.kuntradio.app.radio.RadioMode
import com.kuntradio.app.radio.RadioUiState
import com.kuntradio.app.radio.mediaArtist
import com.kuntradio.app.radio.mediaPlayback
import com.kuntradio.app.radio.mediaTitle
import com.kuntradio.app.radio.mediaToggleNeeded
import com.kuntradio.app.radio.SKIP_COMMAND_GRACE_MS
import com.kuntradio.app.radio.SkipInputs
import com.kuntradio.app.radio.SkipKind
import com.kuntradio.app.radio.classifySkip
import com.kuntradio.app.radio.neighbourStation
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class SkipDetectionTest {
    private val ep = "spotify:episode:A"
    private val song = "spotify:track:S1"

    /** Talk on our episode, mid-way, long after the last engine command. */
    private fun talk(
        uri: String = ep, positionMs: Long = 120_000L, prevUri: String = ep, prevPositionMs: Long = 119_500L,
        isPaused: Boolean = false, msSince: Long = 60_000L, mode: RadioMode = RadioMode.PODCAST, saw: Boolean = true
    ) = SkipInputs(
        mode = mode, expectedUri = ep, prevUri = prevUri, prevPositionMs = prevPositionMs, prevDurationMs = 3_600_000L,
        uri = uri, positionMs = positionMs, isPaused = isPaused, msSinceEngineCommand = msSince, nativeFallback = false,
        sawExpectedSinceAction = saw
    )

    private fun music(
        uri: String, prevPositionMs: Long, prevDurationMs: Long = 200_000L, positionMs: Long = 500L,
        msSince: Long = 60_000L, native: Boolean = false
    ) = SkipInputs(
        mode = RadioMode.MUSIC, expectedUri = if (native) null else song, prevUri = song,
        prevPositionMs = prevPositionMs, prevDurationMs = prevDurationMs, uri = uri, positionMs = positionMs,
        isPaused = false, msSinceEngineCommand = msSince, nativeFallback = native, sawExpectedSinceAction = false
    )

    @Test fun steadyTalkIsNone() = assertEquals(SkipKind.NONE, classifySkip(talk()))

    @Test fun podcastForeignUriIsNext() =
        assertEquals(SkipKind.NEXT, classifySkip(talk(uri = "spotify:episode:B", positionMs = 0L)))

    @Test fun podcastForeignUriInsideEngineGraceIsNone() {
        assertEquals(SkipKind.NONE, classifySkip(talk(uri = "spotify:episode:B", msSince = 0L)))
        assertEquals(SkipKind.NONE, classifySkip(talk(uri = "spotify:episode:B", msSince = SKIP_COMMAND_GRACE_MS - 1)))
        assertEquals(SkipKind.NEXT, classifySkip(talk(uri = "spotify:episode:B", msSince = SKIP_COMMAND_GRACE_MS)))
        assertEquals(4_500L, SKIP_COMMAND_GRACE_MS)
    }

    @Test fun podcastBackToExpectedEpisodeIsNotNext() =
        // prev was a foreign item (e.g. a stale snapshot), now ours again: not a user skip
        assertEquals(SkipKind.NONE, classifySkip(talk(uri = ep, prevUri = "spotify:episode:B", positionMs = 5_000L)))

    @Test fun restartIsPrevious() {
        assertEquals(SkipKind.PREVIOUS, classifySkip(talk(prevPositionMs = 10_000L, positionMs = 2_999L)))
        assertEquals(SkipKind.PREVIOUS, classifySkip(talk(prevPositionMs = 600_000L, positionMs = 0L)))
    }

    @Test fun shortRewindIsNotPrevious() {
        assertEquals(SkipKind.NONE, classifySkip(talk(prevPositionMs = 9_999L, positionMs = 0L)))
        assertEquals(SkipKind.NONE, classifySkip(talk(prevPositionMs = 600_000L, positionMs = 3_000L)))
    }

    @Test fun restartInsideEngineGraceIsNone() =
        assertEquals(SkipKind.NONE, classifySkip(talk(prevPositionMs = 600_000L, positionMs = 0L, msSince = 1_000L)))

    @Test fun pausedIsNone() {
        assertEquals(SkipKind.NONE, classifySkip(talk(uri = "spotify:episode:B", isPaused = true)))
        assertEquals(SkipKind.NONE, classifySkip(talk(prevPositionMs = 600_000L, positionMs = 0L, isPaused = true)))
    }

    @Test fun blankUriIsNone() = assertEquals(SkipKind.NONE, classifySkip(talk(uri = "")))

    @Test fun blankPrevUriIsNotNext() {
        // music: no previous poll to compare against
        assertEquals(SkipKind.NONE, classifySkip(music("spotify:track:S2", prevPositionMs = 10_000L).copy(prevUri = "")))
        // talk: expected uri with a blank previous poll is not a skip
        assertEquals(SkipKind.NONE, classifySkip(talk(uri = ep, prevUri = "")))
    }

    @Test fun podcastForeignUriPersistingAfterGraceIsNext() {
        // Next pressed inside the grace: the first poll after it already saw the foreign item
        assertEquals(SkipKind.NEXT, classifySkip(talk(uri = "spotify:episode:B", prevUri = "spotify:episode:B")))
        assertEquals(SkipKind.NEXT, classifySkip(talk(uri = "spotify:episode:B", prevUri = "")))
        // still inside the grace: not yet
        assertEquals(SkipKind.NONE, classifySkip(talk(uri = "spotify:episode:B", prevUri = "spotify:episode:B", msSince = 1_000L)))
    }

    @Test fun podcastForeignBeforeExpectedSeenIsNone() {
        // The engine's own play reported late (Spotify still shows the old item after the grace):
        // the station's episode has not been seen since the action, so this is not a user Next
        assertEquals(SkipKind.NONE, classifySkip(talk(uri = "spotify:episode:OLD", prevUri = "", saw = false)))
        assertEquals(SkipKind.NONE, classifySkip(talk(uri = "spotify:episode:OLD", prevUri = "spotify:episode:OLD", saw = false)))
        assertEquals(SkipKind.NONE, classifySkip(talk(uri = "spotify:episode:B", prevUri = "spotify:episode:OLD", saw = false)))
    }

    @Test fun podcastSeenThenForeignIsNext() =
        assertEquals(SkipKind.NEXT, classifySkip(talk(uri = "spotify:episode:B", prevUri = ep, saw = true)))

    @Test fun persistentForeignAfterAStepDoesNotStepAgainUntilExpectedSeen() {
        // A Free-tier ad the engine can't replace: stepped once (flag cleared by the engine), then
        // the new station's play doesn't land and the ad stays: no second step
        val ad = "spotify:ad:X"
        assertEquals(SkipKind.NEXT, classifySkip(talk(uri = ad, prevUri = ep, saw = true)))
        assertEquals(SkipKind.NONE, classifySkip(talk(uri = ad, prevUri = ad, saw = false)))
        assertEquals(SkipKind.NONE, classifySkip(talk(uri = ad, prevUri = "", msSince = 30_000L, saw = false)))
        // The new station's episode came in (flag set again): a later Next steps again
        assertEquals(SkipKind.NEXT, classifySkip(talk(uri = ad, prevUri = ep, saw = true)))
    }

    @Test fun previousDoesNotNeedTheFlag() =
        assertEquals(SkipKind.PREVIOUS, classifySkip(talk(prevPositionMs = 600_000L, positionMs = 0L, saw = false)))

    @Test fun podcastExpectedUriWithBlankPrevIsNone() =
        assertEquals(SkipKind.NONE, classifySkip(talk(uri = ep, prevUri = "", positionMs = 0L)))

    @Test fun nonBroadcastModesAreNone() {
        for (m in listOf(RadioMode.IDLE, RadioMode.LOADING, RadioMode.PAUSED, RadioMode.ERROR)) {
            assertEquals("$m next", SkipKind.NONE, classifySkip(talk(uri = "spotify:episode:B", mode = m)))
            assertEquals("$m prev", SkipKind.NONE, classifySkip(talk(prevPositionMs = 600_000L, positionMs = 0L, mode = m)))
        }
    }

    @Test fun musicNaturalEndIsNone() {
        // previous song was within the natural-end margin of its end: Spotify's own auto-advance
        assertEquals(SkipKind.NONE, classifySkip(music("spotify:track:S2", prevPositionMs = 195_000L)))
        assertEquals(SkipKind.NONE, classifySkip(music("spotify:track:S2", prevPositionMs = 199_900L)))
    }

    @Test fun musicMidSongChangeIsNext() {
        assertEquals(SkipKind.NEXT, classifySkip(music("spotify:track:S2", prevPositionMs = 60_000L)))
        assertEquals(SkipKind.NEXT, classifySkip(music("spotify:track:S2", prevPositionMs = 186_999L)))
    }

    @Test fun musicCrossfadeEndIsNone() {
        // Spotify Crossfade starts the next song up to 12 s before the end: still a natural end
        assertEquals(SkipKind.NONE, classifySkip(music("spotify:track:S2", prevPositionMs = 189_000L)))
        assertEquals(SkipKind.NONE, classifySkip(music("spotify:track:S2", prevPositionMs = 187_000L)))
        assertEquals(13_000L, com.kuntradio.app.radio.SKIP_NATURAL_END_MARGIN_MS)
    }

    @Test fun musicUnknownDurationChangeIsNext() =
        assertEquals(SkipKind.NEXT, classifySkip(music("spotify:track:S2", prevPositionMs = 60_000L, prevDurationMs = 0L)))

    @Test fun musicEngineSongChangeIsNone() =
        // the engine just played the next song of the break
        assertEquals(SkipKind.NONE, classifySkip(music("spotify:track:S2", prevPositionMs = 60_000L, msSince = 300L)))

    @Test fun musicNativeFallbackSameRules() {
        assertEquals(SkipKind.NONE, classifySkip(music("spotify:track:S2", prevPositionMs = 198_000L, native = true)))
        assertEquals(SkipKind.NEXT, classifySkip(music("spotify:track:S2", prevPositionMs = 30_000L, native = true)))
    }

    @Test fun musicRestartIsPrevious() {
        val i = music(song, prevPositionMs = 80_000L, positionMs = 1_000L)
        assertEquals(SkipKind.PREVIOUS, classifySkip(i))
    }

    // ---- neighbourStation ----

    private fun st(id: Long, label: String) = StationEntity(
        id = id, name = "K$id", frequencyLabel = label, showId = "s$id", showUri = "", showName = "",
        showImageUrl = null, episodeId = "", episodeUri = "", episodeName = "", episodeDescription = "",
        episodeDurationMs = 0, episodeImageUrl = null, playlistId = "", playlistUri = "", playlistName = "",
        playlistImageUrl = null
    )

    private val dial = listOf(st(1, "101.1 FM"), st(2, "88.5 FM"), st(3, "94,3 FM"), st(4, "107.9 FM"))

    @Test fun neighbourFollowsFrequencyOrder() {
        // dial order: 88.5 (2), 94.3 (3, comma label), 101.1 (1), 107.9 (4)
        assertEquals(3L, neighbourStation(dial, 2L, 1)?.id)
        assertEquals(1L, neighbourStation(dial, 3L, 1)?.id)
        assertEquals(4L, neighbourStation(dial, 1L, 1)?.id)
        assertEquals(1L, neighbourStation(dial, 4L, -1)?.id)
        assertEquals(2L, neighbourStation(dial, 3L, -1)?.id)
    }

    @Test fun neighbourWrapsBothWays() {
        assertEquals(2L, neighbourStation(dial, 4L, 1)?.id)
        assertEquals(4L, neighbourStation(dial, 2L, -1)?.id)
    }

    @Test fun neighbourOfSingleOrEmptyIsNull() {
        assertNull(neighbourStation(listOf(st(1, "88.5 FM")), 1L, 1))
        assertNull(neighbourStation(listOf(st(1, "88.5 FM")), 1L, -1))
        assertNull(neighbourStation(emptyList(), 1L, 1))
    }

    @Test fun neighbourTiesGoById() {
        val tied = listOf(st(9, "90.1 FM"), st(5, "90.1 FM"), st(7, "90.1 FM"))
        assertEquals(7L, neighbourStation(tied, 5L, 1)?.id)
        assertEquals(9L, neighbourStation(tied, 7L, 1)?.id)
        assertEquals(5L, neighbourStation(tied, 9L, 1)?.id)
        assertEquals(9L, neighbourStation(tied, 5L, -1)?.id)
    }

    @Test fun neighbourOfUnknownActiveStartsAtEnd() {
        // active station deleted: Next goes to the first on the dial, Previous to the last
        assertEquals(2L, neighbourStation(dial, 99L, 1)?.id)
        assertEquals(4L, neighbourStation(dial, 99L, -1)?.id)
    }

    @Test fun neighbourLabelWithoutFrequencySortsLast() {
        val list = listOf(st(1, "no freq"), st(2, "88.5 FM"), st(3, "99.9 FM"))
        assertEquals(1L, neighbourStation(list, 3L, 1)?.id)
        assertEquals(2L, neighbourStation(list, 1L, 1)?.id)
    }

    @Test fun neighbourOfTwoStationsIsTheOther() {
        val two = listOf(st(1, "88.5 FM"), st(2, "99.9 FM"))
        assertEquals(2L, neighbourStation(two, 1L, 1)?.id)
        assertEquals(2L, neighbourStation(two, 1L, -1)?.id)
    }

    // ---- media session (car display / buttons) ----

    private val kbel = st(1, "88.5 FM").copy(name = "KBEL", showName = "The Show", episodeName = "Ep 7")

    @Test fun mediaPlaybackFollowsMode() {
        assertEquals(MediaPlayback.PLAYING, mediaPlayback(RadioUiState(activeStation = kbel, mode = RadioMode.PODCAST)))
        assertEquals(MediaPlayback.PLAYING, mediaPlayback(RadioUiState(activeStation = kbel, mode = RadioMode.MUSIC)))
        assertEquals(MediaPlayback.PAUSED, mediaPlayback(RadioUiState(activeStation = kbel, mode = RadioMode.PODCAST, isPaused = true)))
        assertEquals(MediaPlayback.PAUSED, mediaPlayback(RadioUiState(activeStation = kbel, mode = RadioMode.PAUSED, isPaused = true)))
        assertEquals(MediaPlayback.STOPPED, mediaPlayback(RadioUiState(activeStation = kbel, mode = RadioMode.LOADING)))
        assertEquals(MediaPlayback.STOPPED, mediaPlayback(RadioUiState(activeStation = kbel, mode = RadioMode.IDLE)))
        assertEquals(MediaPlayback.STOPPED, mediaPlayback(RadioUiState(activeStation = kbel, mode = RadioMode.ERROR, isPaused = true)))
    }

    @Test fun mediaTitleIsShowInTalkAndSongInMusic() {
        assertEquals("The Show", mediaTitle(RadioUiState(activeStation = kbel, mode = RadioMode.PODCAST, nowPlayingTitle = "Ep 7")))
        assertEquals("Song A", mediaTitle(RadioUiState(activeStation = kbel, mode = RadioMode.MUSIC, nowPlayingTitle = "Song A")))
        assertEquals("Song A", mediaTitle(RadioUiState(activeStation = kbel, mode = RadioMode.PAUSED, pausedFrom = RadioMode.MUSIC, nowPlayingTitle = "Song A")))
        assertEquals("The Show", mediaTitle(RadioUiState(activeStation = kbel, mode = RadioMode.PAUSED, pausedFrom = RadioMode.PODCAST, nowPlayingTitle = "Ep 7")))
        // no show name: falls back to what the player shows
        assertEquals("Ep 7", mediaTitle(RadioUiState(activeStation = kbel.copy(showName = ""), mode = RadioMode.PODCAST, nowPlayingTitle = "Ep 7")))
        assertEquals("KBEL FM", mediaTitle(RadioUiState()))
    }

    @Test fun mediaArtistIsCallSign() {
        assertEquals("KBEL FM · KBEL", mediaArtist(RadioUiState(activeStation = kbel, mode = RadioMode.MUSIC)))
        assertEquals("KBEL FM", mediaArtist(RadioUiState()))
    }

    @Test fun mediaToggleOnlyWhenStateDisagrees() {
        val playing = RadioUiState(activeStation = kbel, mode = RadioMode.PODCAST)
        val paused = RadioUiState(activeStation = kbel, mode = RadioMode.PAUSED, isPaused = true)
        assertFalse(mediaToggleNeeded(play = true, state = playing))
        assertTrue(mediaToggleNeeded(play = false, state = playing))
        assertTrue(mediaToggleNeeded(play = true, state = paused))
        assertFalse(mediaToggleNeeded(play = false, state = paused))
        assertFalse(mediaToggleNeeded(play = true, state = RadioUiState(activeStation = kbel, mode = RadioMode.IDLE)))
        assertFalse(mediaToggleNeeded(play = false, state = RadioUiState(activeStation = kbel, mode = RadioMode.LOADING)))
    }
}
