package com.kuntradio.app

import com.kuntradio.app.data.StationEntity
import com.kuntradio.app.data.VisualThemes
import com.kuntradio.app.radio.RadioMode
import com.kuntradio.app.radio.RadioUiState
import com.kuntradio.app.spotify.SpotifyShow
import com.kuntradio.app.ui.LibraryUiState
import com.kuntradio.app.ui.design.Kf
import com.kuntradio.app.ui.design.contrastRatio
import com.kuntradio.app.ui.screens.home.CaptionFadeColor
import com.kuntradio.app.ui.screens.home.CaptionFadeMinAlpha
import com.kuntradio.app.ui.screens.home.CaptionFadeRampEnd
import com.kuntradio.app.ui.screens.home.CaptionFadeStart
import com.kuntradio.app.ui.screens.home.CaptionFadeTail
import com.kuntradio.app.ui.screens.home.captionFadeAlpha
import com.kuntradio.app.ui.screens.home.CaptionTopBelowCover
import com.kuntradio.app.ui.screens.home.shouldReportCentre
import com.kuntradio.app.ui.screens.home.HomeKind
import com.kuntradio.app.ui.screens.home.coverPose
import com.kuntradio.app.ui.screens.home.homeUiState
import com.kuntradio.app.ui.screens.home.worstCaseFade
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlin.math.abs

/** JVM unit tests for the Cover Flow pose maths and the home screen state mapper. */
class CoverFlowMathTest {

    private val px = 600f

    // --- coverPose ---

    @Test fun centreIsFlatFullSizeOpaque() {
        val p = coverPose(0f, px)
        assertEquals(0f, p.rotationY, 0f)
        assertEquals(1f, p.scale, 0f)
        assertEquals(1f, p.alpha, 0f)
        assertEquals(0f, p.translationX, 0f)
    }

    @Test fun centreHasHighestZ() {
        val z0 = coverPose(0f, px).zIndex
        for (o in listOf(-3f, -2f, -1f, -0.5f, 0.5f, 1f, 2f, 3f)) {
            assertTrue("offset $o", coverPose(o, px).zIndex < z0)
        }
    }

    @Test fun rightNeighbourTiltsMinus58() = assertEquals(-58f, coverPose(1f, px).rotationY, 0f)
    @Test fun leftNeighbourTiltsPlus58() = assertEquals(58f, coverPose(-1f, px).rotationY, 0f)

    @Test fun neighboursArePushedBack() {
        assertTrue(coverPose(1f, px).scale < 1f)
        assertTrue(coverPose(-1f, px).scale < 1f)
    }

    @Test fun translationGrowsWithDistance() {
        val t1 = abs(coverPose(1f, px).translationX)
        val t2 = abs(coverPose(2f, px).translationX)
        val t3 = abs(coverPose(3f, px).translationX)
        assertTrue("$t1 < $t2", t1 < t2)
        assertTrue("$t2 < $t3", t2 < t3)
    }

    @Test fun translationSignFollowsSide() {
        assertTrue(coverPose(1f, px).translationX > 0f)
        assertTrue(coverPose(-1f, px).translationX < 0f)
    }

    @Test fun translationScalesWithCoverSize() =
        assertEquals(2f * coverPose(2f, 300f).translationX, coverPose(2f, 600f).translationX, 0.01f)

    @Test fun beyondThreeIsInvisible() {
        assertEquals(0f, coverPose(3.5f, px).alpha, 0f)
        assertEquals(0f, coverPose(-3.5f, px).alpha, 0f)
    }

    @Test fun twoAwayStillVisible() = assertEquals(1f, coverPose(2f, px).alpha, 0f)

    @Test fun poseIsContinuousBetweenCentreAndNeighbour() {
        val a = coverPose(0f, px); val m = coverPose(0.5f, px); val b = coverPose(1f, px)
        assertTrue(m.rotationY < a.rotationY && m.rotationY > b.rotationY)
        assertTrue(m.scale < a.scale && m.scale > b.scale)
    }

    @Test fun poseHasNoJumps() {
        var prev = coverPose(-4f, px)
        var o = -4f
        while (o <= 4f) {
            val p = coverPose(o, px)
            assertTrue("rotation jump at $o", abs(p.rotationY - prev.rotationY) <= 58f * 0.011f + 1e-3f)
            assertTrue("scale jump at $o", abs(p.scale - prev.scale) < 0.01f)
            assertTrue("alpha jump at $o", abs(p.alpha - prev.alpha) < 0.02f)
            assertTrue("x jump at $o", abs(p.translationX - prev.translationX) < px * 0.01f)
            prev = p
            o += 0.01f
        }
    }

    // --- homeUiState ---

    private fun show(id: String, name: String = "Show $id") = SpotifyShow(id = id, name = name)

    private fun station(showId: String, freq: String = "88.5 FM", sign: String = "CBNB") = StationEntity(
        name = sign, frequencyLabel = freq, showId = showId, showUri = "", showName = "",
        showImageUrl = null, episodeId = "", episodeUri = "", episodeName = "", episodeDescription = "",
        episodeDurationMs = 0L, episodeImageUrl = null, playlistId = "p", playlistUri = "",
        playlistName = "Playlist", playlistImageUrl = null
    )

    private fun map(
        library: LibraryUiState,
        stations: List<StationEntity> = emptyList(),
        radio: RadioUiState = RadioUiState(),
        loggedIn: Boolean = true,
        focused: Int = 0
    ) = homeUiState(library, stations, radio, loggedIn, focused)

    @Test fun signedOut() = assertEquals(HomeKind.SIGNED_OUT, map(LibraryUiState(shows = listOf(show("a"))), loggedIn = false).kind)
    @Test fun loadingWithNoShows() = assertEquals(HomeKind.LOADING, map(LibraryUiState(isLoading = true)).kind)
    @Test fun loadedWithNoShowsIsEmpty() = assertEquals(HomeKind.EMPTY, map(LibraryUiState()).kind)
    @Test fun errorWithNoShows() = assertEquals(HomeKind.ERROR, map(LibraryUiState(error = "boom")).kind)

    @Test fun oneShowIsReadyWithOneItem() {
        val s = map(LibraryUiState(shows = listOf(show("a", "Chrome Boys Podcast"))), listOf(station("a")))
        assertEquals(HomeKind.READY, s.kind)
        assertEquals(1, s.items.size)
        assertEquals("a", s.items[0].id)
        assertEquals("Chrome Boys Podcast", s.items[0].title)
        assertEquals("Chrome Boys Podcast", s.caption)
        assertEquals("88.5 FM · CBNB", s.frequencyLine)
        assertFalse(s.needsPlaylist)
    }

    @Test fun showsStayReadyWhileRefreshing() {
        val s = map(LibraryUiState(isLoading = true, shows = listOf(show("a"))))
        assertEquals(HomeKind.READY, s.kind)
        assertTrue(s.refreshing)
    }

    @Test fun showWithoutPlaylistNeedsOne() {
        val s = map(LibraryUiState(shows = listOf(show("a"))))
        assertTrue(s.needsPlaylist)
        assertEquals("Choose a playlist", s.frequencyLine)
    }

    @Test fun longShowNameKeptWhole() {
        val name = "A".repeat(60)
        assertEquals(name, map(LibraryUiState(shows = listOf(show("a", name)))).caption)
    }

    @Test fun focusedIndexPicksCaptionAndIsClamped() {
        val lib = LibraryUiState(shows = listOf(show("a", "One"), show("b", "Two")))
        assertEquals("Two", map(lib, focused = 1).caption)
        assertEquals(1, map(lib, focused = 9).centredIndex)
        assertEquals(0, map(lib, focused = -2).centredIndex)
    }

    @Test fun notOnAirHasNoBar() = assertNull(map(LibraryUiState(shows = listOf(show("a")))).onAir)

    @Test fun onAirSummary() {
        val radio = RadioUiState(
            activeStation = station("a"), mode = RadioMode.PODCAST, artworkUrl = "https://x/art.jpg",
            currentPositionMs = 0L, segmentTargetEndMs = 120_000L
        )
        val bar = map(LibraryUiState(shows = listOf(show("a"))), listOf(station("a")), radio).onAir
        assertNotNull(bar)
        assertEquals("88.5 CBNB", bar!!.frequencyCallSign)
        assertEquals("Talk · music in 2 min", bar.line)
        assertEquals("https://x/art.jpg", bar.artworkUrl)
        assertFalse(bar.isPaused)
        assertTrue(bar.isLive)
    }

    // M3: the ON AIR dot pulses only on air and not paused.
    @Test fun onAirBarDotIsStillWhenPausedOrTuning() {
        val st = station("a")
        assertFalse(map(LibraryUiState(), radio = RadioUiState(activeStation = st, mode = RadioMode.PAUSED, isPaused = true)).onAir!!.isLive)
        assertFalse(map(LibraryUiState(), radio = RadioUiState(activeStation = st, mode = RadioMode.LOADING)).onAir!!.isLive)
        assertFalse(map(LibraryUiState(), radio = RadioUiState(activeStation = st, mode = RadioMode.MUSIC, isPaused = true)).onAir!!.isLive)
    }

    @Test fun onAirMusicLineUsesDisplayLine() {
        val radio = RadioUiState(
            activeStation = station("a"), mode = RadioMode.MUSIC, songIndexInBreak = 1, totalSongsInBreak = 3
        )
        assertEquals("Music · 1 of 3 · Playlist", map(LibraryUiState(), radio = radio).onAir!!.line)
    }

    // F1: the bar and the player agree and neither adds a second +1 to the engine's 1-based index.
    @Test fun onAirMusicCounterLastSongIsThreeOfThree() {
        val radio = RadioUiState(
            activeStation = station("a"), mode = RadioMode.MUSIC, songIndexInBreak = 3, totalSongsInBreak = 3
        )
        assertEquals("Music · 3 of 3 · Playlist", map(LibraryUiState(), radio = radio).onAir!!.line)
    }

    @Test fun onAirHandoverLineWins() {
        val radio = RadioUiState(activeStation = station("a"), mode = RadioMode.MUSIC, handoverLine = "That was nyc · tana")
        assertEquals("That was nyc · tana", map(LibraryUiState(), radio = radio).onAir!!.line)
    }

    @Test fun loadingWithActiveStationKeepsBar() {
        val radio = RadioUiState(activeStation = station("a"), mode = RadioMode.LOADING)
        assertNotNull(map(LibraryUiState(shows = listOf(show("a"))), radio = radio).onAir)
    }

    @Test fun errorWithActiveStationKeepsBarWithStandBy() {
        val radio = RadioUiState(activeStation = station("a"), mode = RadioMode.ERROR, statusMessage = "Spotify dropped")
        val bar = map(LibraryUiState(shows = listOf(show("a"))), radio = radio).onAir
        assertNotNull(bar)
        assertEquals("Technical difficulties · stand by", bar!!.line)
    }

    @Test fun idleWithStationHasNoBar() {
        val radio = RadioUiState(activeStation = station("a"), mode = RadioMode.IDLE)
        assertNull(map(LibraryUiState(), radio = radio).onAir)
    }

    @Test fun pausedStationStillShowsBar() {
        val radio = RadioUiState(activeStation = station("a"), mode = RadioMode.PAUSED, isPaused = true)
        assertTrue(map(LibraryUiState(), radio = radio).onAir!!.isPaused)
    }

    @Test fun localisedFrequencyKeepsComma() {
        val radio = RadioUiState(activeStation = station("a", freq = "88,5 FM"), mode = RadioMode.PODCAST)
        assertEquals("88,5 CBNB", map(LibraryUiState(), radio = radio).onAir!!.frequencyCallSign)
    }

    // --- detent reporting ---

    @Test fun userLandingBackOnStaleCentreIsReported() =
        // a retune was moving 5 -> 6 (parent already says 6); user grabs it and lands on 5
        assertTrue(shouldReportCentre(centre = 5, reported = 6, userMotion = true))

    @Test fun unchangedCentreNotReported() = assertFalse(shouldReportCentre(5, 5, userMotion = true))
    @Test fun programmaticMoveNotReported() = assertFalse(shouldReportCentre(5, 6, userMotion = false))

    // --- caption layout ---

    @Test fun captionSits40dpBelowCover() = assertEquals(40f, CaptionTopBelowCover.value, 0f)

    @Test fun fadeIsAtLeast80PercentBehindCaptionTop() {
        val start = CaptionFadeStart.value
        val end = CaptionFadeRampEnd.value
        val top = CaptionTopBelowCover.value
        val alphaAtTop = if (top >= end) CaptionFadeMinAlpha else CaptionFadeMinAlpha * (top - start) / (end - start)
        assertTrue("alpha $alphaAtTop at caption top", alphaAtTop >= 0.80f)
    }

    // --- v3.5.1 F3: the dark band sits only behind the text group ---

    /** Name 30 + 4 + frequency line 18 + 12 + dots 6 below the 40 dp caption top (font scale 1). */
    private val groupBottom = 40f + 30f + 4f + 18f + 12f + 6f

    @Test fun fadeIsTransparentAtTheCoverEdge() = assertEquals(0f, captionFadeAlpha(0f, groupBottom), 0f)

    @Test fun fadeReaches85AtCaptionTopAndHoldsBehindEveryLineAndTheDots() {
        assertTrue(captionFadeAlpha(CaptionTopBelowCover.value, groupBottom) >= 0.85f)
        var y = CaptionTopBelowCover.value
        while (y <= groupBottom) {
            assertTrue("alpha at $y", captionFadeAlpha(y, groupBottom) >= 0.80f)
            y += 0.5f
        }
    }

    @Test fun fadeFallsToZero64dpBelowTheDotsAndNothingDarkBelow() {
        assertEquals(64f, CaptionFadeTail.value, 0f)
        assertEquals(0f, captionFadeAlpha(groupBottom + 64f, groupBottom), 1e-6f)
        assertEquals(0f, captionFadeAlpha(groupBottom + 300f, groupBottom), 0f)
        var prev = captionFadeAlpha(groupBottom, groupBottom)
        var y = groupBottom
        while (y <= groupBottom + 64f) {
            val a = captionFadeAlpha(y, groupBottom)
            assertTrue("rising at $y", a <= prev + 1e-6f)
            prev = a
            y += 1f
        }
        // Half-way down the tail it is half the hold.
        assertEquals(0.425f, captionFadeAlpha(groupBottom + 32f, groupBottom), 1e-4f)
    }

    @Test fun largerFontKeepsTheHoldBehindTheTallerGroup() {
        val tall = 40f + 2 * (30f + 4f + 18f) + 12f + 6f
        assertTrue(captionFadeAlpha(tall, tall) >= 0.80f)
        assertEquals(0f, captionFadeAlpha(tall + 64f, tall), 1e-6f)
    }

    @Test fun reflectionStaysVisibleAboveFade() = assertTrue(CaptionFadeStart.value >= 0f && CaptionFadeRampEnd.value - CaptionFadeStart.value >= 40f)

    // --- caption contrast ---

    @Test fun captionFadeReachesEightyPercent() = assertTrue(CaptionFadeMinAlpha >= 0.80f)

    @Test fun accentFrequencyLinePassesOnWorstCaseFade() {
        val bg = worstCaseFade()
        for (id in VisualThemes.all.map { it.id }) for (dark in listOf(true, false)) {
            val c = contrastRatio(Kf.accentFor(id, dark), bg)
            assertTrue("$id contrast $c", c >= 4.5)
        }
        assertTrue(contrastRatio(Kf.Ink100, bg) >= 4.5)
        assertTrue(contrastRatio(Kf.Ink100, CaptionFadeColor) >= 4.5)
    }
}
