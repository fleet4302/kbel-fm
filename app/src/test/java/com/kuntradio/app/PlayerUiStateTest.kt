package com.kuntradio.app

import com.kuntradio.app.data.StationEntity
import com.kuntradio.app.radio.RadioMode
import com.kuntradio.app.radio.RadioUiState
import com.kuntradio.app.ui.screens.player.TuningPreview
import com.kuntradio.app.ui.screens.player.playerUiState
import com.kuntradio.app.ui.screens.player.previewPending
import com.kuntradio.app.ui.screens.player.showSideIcon
import com.kuntradio.app.ui.screens.player.sideSlotWidth
import com.kuntradio.app.ui.screens.sheets.MaxPodRange
import com.kuntradio.app.ui.screens.sheets.MaxSongsRange
import com.kuntradio.app.ui.screens.sheets.MinPodRange
import com.kuntradio.app.ui.screens.sheets.MinSongsRange
import com.kuntradio.app.ui.screens.sheets.PacingValues
import com.kuntradio.app.ui.screens.sheets.RewindRange
import com.kuntradio.app.ui.screens.sheets.clampPacing
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** JVM tests for the player's pure state mapper and the pacing clamp. */
class PlayerUiStateTest {

    private val station = StationEntity(
        id = 1L, name = "CBNB", frequencyLabel = "88.5 FM", showId = "s", showUri = "u",
        showName = "Chrome Boys Podcast", showImageUrl = "show.jpg", episodeId = "e", episodeUri = "eu",
        episodeName = "362: Baby Guys", episodeDescription = "", episodeDurationMs = 3_600_000L,
        episodeImageUrl = "ep.jpg", playlistId = "p", playlistUri = "pu", playlistName = "never, and before",
        playlistImageUrl = null
    )

    private val podcast = RadioUiState(
        activeStation = station, mode = RadioMode.PODCAST,
        nowPlayingTitle = "362: Baby Guys", nowPlayingSubtitle = "Chrome Boys Podcast",
        artworkUrl = "art.jpg", currentPositionMs = 1_113_000L, currentDurationMs = 3_600_000L,
        segmentStartMs = 600_000L, segmentTargetEndMs = 1_257_000L
    )

    private val music = RadioUiState(
        activeStation = station, mode = RadioMode.MUSIC,
        nowPlayingTitle = "nyc", nowPlayingSubtitle = "tana",
        currentPositionMs = 61_000L, currentDurationMs = 185_000L,
        songIndexInBreak = 1, totalSongsInBreak = 3
    )

    // --- playerUiState ---

    @Test fun podcastSwitchLabel() = assertEquals("To music", playerUiState(podcast, station).switchLabel)
    @Test fun podcastRightTimeIsBreak() = assertEquals("Break at 20:57", playerUiState(podcast, station).rightTime)
    @Test fun podcastSkipEnabled() = assertTrue(playerUiState(podcast, station).skipEnabled)
    @Test fun podcastLeftTimeIsPosition() = assertEquals("18:33", playerUiState(podcast, station).leftTime)
    @Test fun podcastProgressTowardBreak() =
        assertEquals((1_113_000f - 600_000f) / (1_257_000f - 600_000f), playerUiState(podcast, station).progress, 0.0001f)
    @Test fun podcastDisplayLine() =
        assertEquals("Talk · music in 3 min", playerUiState(podcast, station).displayLine)
    @Test fun podcastWithoutTargetFallsBackToLength() =
        assertEquals("1:00:00",playerUiState(podcast.copy(segmentTargetEndMs = 0L), station).rightTime)

    @Test fun musicSwitchLabel() = assertEquals("To talk", playerUiState(music, station).switchLabel)
    @Test fun musicRightTimeIsTrackLength() = assertEquals("03:05", playerUiState(music, station).rightTime)
    @Test fun musicLeftTimeIsPositionInTrack() = assertEquals("01:01", playerUiState(music, station).leftTime)
    @Test fun musicProgressIsTrackPosition() =
        assertEquals(61f / 185f, playerUiState(music, station).progress, 0.0001f)
    @Test fun musicSkipEnabled() = assertTrue(playerUiState(music, station).skipEnabled)
    @Test fun musicDisplayLine() =
        assertEquals("Music · 1 of 3 · never, and before", playerUiState(music, station).displayLine)

    // F1: the engine's songIndexInBreak is already 1-based while a song plays.
    @Test fun musicCounterIsNotOffByOne() {
        assertEquals("Music · 1 of 3 · never, and before", playerUiState(music.copy(songIndexInBreak = 1), station).displayLine)
        assertEquals("Music · 3 of 3 · never, and before", playerUiState(music.copy(songIndexInBreak = 3), station).displayLine)
    }
    @Test fun musicCounterZeroInstantStillReadsOne() =
        assertEquals("Music · 1 of 3 · never, and before", playerUiState(music.copy(songIndexInBreak = 0), station).displayLine)

    // --- M2: tune-in preview until the engine's active station is the new show ---

    private val preview = TuningPreview(
        showId = "new", imageUrl = "new.jpg", frequencyLabel = "90.1 FM", callSign = "NWS",
        title = "Ep 1", subtitle = "New Show"
    )

    @Test fun tuningPreviewReplacesThePreviousStation() {
        val s = playerUiState(podcast, station, preview)
        assertEquals("90.1", s.frequency)
        assertEquals("NWS", s.callSign)
        assertEquals("Tuning…", s.displayLine)
        assertEquals("new.jpg", s.artworkUrl)
        assertEquals("Ep 1", s.title)
        assertEquals("New Show", s.subtitle)
        assertFalse(s.isOnAir)
        assertFalse(s.skipEnabled)
        assertEquals(0f, s.progress, 0f)
    }

    @Test fun previewDropsOnceTheEngineCatchesUp() {
        val caughtUp = podcast.copy(activeStation = station.copy(showId = "new"))
        assertFalse(previewPending(preview, caughtUp))
        assertEquals("Talk · music in 3 min", playerUiState(caughtUp, caughtUp.activeStation, preview).displayLine)
        assertTrue(previewPending(preview, podcast))
        assertTrue(previewPending(preview, RadioUiState()))
        assertFalse(previewPending(null, podcast))
    }

    // --- paused: the mode before the pause drives the switch label, progress and times ---

    @Test fun pausedDuringMusicSaysToTalkAndKeepsMusicProgress() {
        val s = playerUiState(music.copy(mode = RadioMode.PAUSED, isPaused = true, pausedFrom = RadioMode.MUSIC), station)
        assertEquals("To talk", s.switchLabel)
        assertEquals(61f / 185f, s.progress, 0.0001f)
        assertEquals("03:05", s.rightTime)
        assertTrue(s.isPaused)
    }

    @Test fun pausedDuringTalkKeepsBreakProgressAndTime() {
        val s = playerUiState(podcast.copy(mode = RadioMode.PAUSED, isPaused = true, pausedFrom = RadioMode.PODCAST), station)
        assertEquals("To music", s.switchLabel)
        assertEquals((1_113_000f - 600_000f) / (1_257_000f - 600_000f), s.progress, 0.0001f)
        assertEquals("Break at 20:57", s.rightTime)
    }

    @Test fun pausedWithUnknownOriginBehavesAsBefore() {
        val s = playerUiState(podcast.copy(mode = RadioMode.PAUSED, isPaused = true), station)
        assertEquals("To music", s.switchLabel)
    }

    @Test fun errorState() {
        val s = playerUiState(podcast.copy(mode = RadioMode.ERROR, isPaused = true, statusMessage = "Spotify dropped"), station)
        assertTrue(s.isError)
        assertEquals("Technical difficulties · stand by", s.displayLine)
        assertFalse(s.skipEnabled)
        assertFalse(s.isOnAir)
    }

    @Test fun idleSkipDisabled() {
        val s = playerUiState(RadioUiState(), null)
        assertFalse(s.skipEnabled)
        assertFalse(s.isError)
        assertFalse(s.isOnAir)
    }

    @Test fun handoverLineWinsAndControlsStayEnabled() {
        val s = playerUiState(podcast.copy(isHandover = true, handoverLine = "That was nyc · tana"), station)
        assertEquals("That was nyc · tana", s.displayLine)
        assertTrue(s.skipEnabled)
    }

    @Test fun pausedFlagFromMode() {
        val s = playerUiState(podcast.copy(mode = RadioMode.PAUSED, isPaused = true), station)
        assertTrue(s.isPaused)
        assertFalse(s.isOnAir)
    }

    @Test fun onAirWhenPlaying() {
        val s = playerUiState(podcast, station)
        assertTrue(s.isOnAir)
        assertFalse(s.isPaused)
    }

    @Test fun frequencyAndCallSign() {
        val s = playerUiState(podcast, station)
        assertEquals("88.5", s.frequency)
        assertEquals("CBNB", s.callSign)
    }

    @Test fun titlesAndArtwork() {
        val s = playerUiState(podcast, station)
        assertEquals("362: Baby Guys", s.title)
        assertEquals("Chrome Boys Podcast", s.subtitle)
        assertEquals("art.jpg", s.artworkUrl)
    }

    @Test fun artworkFallsBackToEpisodeThenShow() {
        assertEquals("ep.jpg", playerUiState(podcast.copy(artworkUrl = null), station).artworkUrl)
        assertEquals("show.jpg", playerUiState(podcast.copy(artworkUrl = null), station.copy(episodeImageUrl = null)).artworkUrl)
        assertNull(playerUiState(RadioUiState(), null).artworkUrl)
    }

    @Test fun noStationGivesBlankFrequency() {
        val s = playerUiState(RadioUiState(), null)
        assertEquals("", s.frequency)
        assertEquals("", s.callSign)
    }

    // --- clampPacing ---

    private val ok = PacingValues(minPod = 5, maxPod = 10, minSongs = 1, maxSongs = 3, rewindSec = 4, smartChapters = true)

    @Test fun clampLeavesValidValuesAlone() = assertEquals(ok, clampPacing(ok))

    @Test fun clampRaisesMaxPodToMin() =
        assertEquals(ok.copy(minPod = 12, maxPod = 12), clampPacing(ok.copy(minPod = 12, maxPod = 8)))

    @Test fun clampRaisesMaxSongsToMin() =
        assertEquals(ok.copy(minSongs = 4, maxSongs = 4), clampPacing(ok.copy(minSongs = 4, maxSongs = 2)))

    @Test fun clampDoesNotLowerMinWhenMaxDragsBelow() {
        // Dragging max under min keeps min and pins max to it (today's coerceAtLeast(min)).
        val v = clampPacing(ok.copy(minPod = 9, maxPod = 3))
        assertEquals(9, v.minPod)
        assertEquals(9, v.maxPod)
    }

    @Test fun clampOutOfRangeToTodaysSliderRanges() {
        val v = clampPacing(PacingValues(minPod = 0, maxPod = 99, minSongs = 0, maxSongs = 9, rewindSec = -3, smartChapters = false))
        assertEquals(1, v.minPod)
        assertEquals(30, v.maxPod)
        assertEquals(1, v.minSongs)
        assertEquals(5, v.maxSongs)
        assertEquals(0, v.rewindSec)
        assertFalse(v.smartChapters)
    }

    @Test fun clampUpperBounds() {
        val v = clampPacing(ok.copy(minPod = 25, maxPod = 1, minSongs = 7, rewindSec = 15))
        assertEquals(20, v.minPod)
        assertEquals(20, v.maxPod)
        assertEquals(5, v.minSongs)
        assertEquals(5, v.maxSongs)
        assertEquals(10, v.rewindSec)
    }

    @Test fun rangesMatchTodaysSliders() {
        assertEquals(1..20, MinPodRange)
        assertEquals(2..30, MaxPodRange)
        assertEquals(1..5, MinSongsRange)
        assertEquals(1..5, MaxSongsRange)
        assertEquals(0..10, RewindRange)
    }

    // --- Side-button fit (label widths measured with Plus Jakarta Sans ExtraBold, an upper bound for SemiBold) ---

    @Test fun sideSlotWidths() {
        assertEquals(116f, sideSlotWidth(360f - 40f), 0.01f)
        assertEquals(132.5f, sideSlotWidth(393f - 40f), 0.01f)
        assertEquals(141.5f, sideSlotWidth(411f - 40f), 0.01f)
    }

    @Test fun toMusicKeepsIconAtScale1OnSmallPhone() = assertTrue(showSideIcon(116f, 63.4f))
    @Test fun toMusicDropsIconAtScale13OnSmallPhone() = assertFalse(showSideIcon(116f, 82.4f))
    @Test fun toMusicKeepsIconAtScale13On393() = assertTrue(showSideIcon(132.5f, 82.4f))
    @Test fun toMusicKeepsIconAtScale13On411() = assertTrue(showSideIcon(141.5f, 82.4f))
    @Test fun iconFitBoundaryIsInclusive() {
        assertTrue(showSideIcon(100f, 52f))   // 52 + 18 + 6 + 24 = 100
        assertFalse(showSideIcon(100f, 52.1f))
    }
}
