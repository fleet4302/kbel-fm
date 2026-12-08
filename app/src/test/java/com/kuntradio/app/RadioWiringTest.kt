package com.kuntradio.app

import com.kuntradio.app.data.StationEntity
import com.kuntradio.app.radio.RadioMode
import com.kuntradio.app.spotify.PlaylistTracksMeta
import com.kuntradio.app.spotify.SpotifyEpisode
import com.kuntradio.app.spotify.SpotifyPlaylist
import com.kuntradio.app.spotify.SpotifyResumePoint
import com.kuntradio.app.ui.ConnectAction
import com.kuntradio.app.ui.DIAL_STATIC_WATCHDOG_MS
import com.kuntradio.app.ui.PickEffect
import com.kuntradio.app.ui.Selections
import com.kuntradio.app.ui.SheetKind
import com.kuntradio.app.ui.SheetOrigin
import com.kuntradio.app.ui.SheetRequest
import com.kuntradio.app.ui.TuneRequest
import com.kuntradio.app.ui.cancelsTuneInFlight
import com.kuntradio.app.ui.clearedAfterTune
import com.kuntradio.app.ui.dialStaticExpired
import com.kuntradio.app.ui.episodePickEffect
import com.kuntradio.app.ui.optionsSummary
import com.kuntradio.app.ui.playerSheetRequest
import com.kuntradio.app.ui.playlistPickEffect
import com.kuntradio.app.ui.sheetAfterDismiss
import com.kuntradio.app.ui.sheetAfterEpisodePick
import com.kuntradio.app.ui.dropsPickOnDismiss
import com.kuntradio.app.ui.withoutTapFlowPick
import com.kuntradio.app.ui.tuneRequest
import com.kuntradio.app.ui.CoverTapAction
import com.kuntradio.app.ui.TuneWatch
import com.kuntradio.app.ui.newFirstOrder
import com.kuntradio.app.ui.coverTapAction
import com.kuntradio.app.radio.RadioUiState
import com.kuntradio.app.ui.PlayPauseAction
import com.kuntradio.app.ui.STATIC_FLOOR
import com.kuntradio.app.ui.StaticCommand
import com.kuntradio.app.ui.TunePlan
import com.kuntradio.app.ui.connectAction
import com.kuntradio.app.ui.coverDial
import com.kuntradio.app.ui.coverOrder
import com.kuntradio.app.ui.design.DialStation
import com.kuntradio.app.ui.frequencyForIndex
import com.kuntradio.app.ui.predictedFrequencyLabel
import com.kuntradio.app.ui.uniqueFrequencyLabel
import com.kuntradio.app.ui.design.parseFrequency
import com.kuntradio.app.ui.pacingFor
import com.kuntradio.app.ui.planTune
import com.kuntradio.app.ui.playPauseAction
import com.kuntradio.app.ui.retuneStatic
import com.kuntradio.app.ui.screens.sheets.PacingValues
import com.kuntradio.app.ui.screens.sheets.PickLatch
import com.kuntradio.app.ui.staticAmount
import com.kuntradio.app.ui.staticCommand
import com.kuntradio.app.ui.stationsPassed
import com.kuntradio.app.ui.playlistsForPicker
import com.kuntradio.app.ui.stationCallSign
import com.kuntradio.app.ui.uniqueCallSign
import com.kuntradio.app.ui.homeShown
import org.junit.Assert.assertEquals
import org.junit.Assert.assertSame
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlin.random.Random

class RadioWiringTest {

    private fun station(showId: String, freq: String, episodeId: String = "e1", playlistId: String = "p1") = StationEntity(
        id = 7L, name = "CBNB", frequencyLabel = freq, showId = showId, showUri = "spotify:show:$showId",
        showName = "Chrome Boys", showImageUrl = null, episodeId = episodeId, episodeUri = "spotify:episode:$episodeId",
        episodeName = "Saved ep", episodeDescription = "", episodeDurationMs = 1000L, episodeImageUrl = null,
        playlistId = playlistId, playlistUri = "spotify:playlist:$playlistId", playlistName = "never, and before",
        playlistImageUrl = null, minPodcastMinutes = 7, maxPodcastMinutes = 12, minSongsPerBreak = 2,
        maxSongsPerBreak = 4, rewindSeconds = 3, useSmartChapters = false
    )

    private fun ep(id: String, played: Boolean = false) =
        SpotifyEpisode(id = id, uri = "spotify:episode:$id", name = id, resumePoint = SpotifyResumePoint(fullyPlayed = played))

    private fun pl(id: String) = SpotifyPlaylist(id = id, uri = "spotify:playlist:$id", name = id, tracks = PlaylistTracksMeta(5))

    /* ---------- cover order == dial order ---------- */

    @Test
    fun coverOrderSortsByFrequencyUsingSavedOrAssignedLabel() {
        // Library show 0 saved at 99.7, show 1 unsaved (gets 90.1), show 2 saved at 88.5.
        val order = coverOrder(listOf("99.7 FM", null, "88.5 FM"))
        assertEquals(listOf(2, 1, 0), order)
    }

    @Test
    fun coverOrderUnsavedShowsUseTheFrequencyTheyWillBeGiven() {
        // With nothing saved, library order already is dial order (first 12 shows).
        assertEquals((0 until 12).toList(), coverOrder(List(12) { null }))
        // Index 12 wraps to 88.5 (frequencyForIndex), so it sorts next to show 0, after it (tie -> library order).
        assertEquals("88.5 FM", frequencyForIndex(12).replace(',', '.'))
        assertEquals(listOf(0, 12, 1), coverOrder(List(13) { null }).take(3))
    }

    @Test
    fun coverOrderReadsDecimalComma() {
        assertEquals(listOf(1, 0), coverOrder(listOf("92,1 FM", "88,5 FM")))
    }

    /* ---------- F4: new stations get a free frequency; ties ---------- */

    private fun mhz(label: String): Float = parseFrequency(label.replace(',', '.'))!!

    @Test
    fun freeFrequencyIsKept() = assertEquals(88.5f, mhz(uniqueFrequencyLabel("88.5 FM", listOf("90.1 FM"))), 0f)

    @Test
    fun usedFrequencyStepsToNextFreeOddTenthUp() {
        assertEquals(88.7f, mhz(uniqueFrequencyLabel("88.5 FM", listOf("88.5 FM"))), 0.001f)
        assertEquals(88.9f, mhz(uniqueFrequencyLabel("88.5 FM", listOf("88.5 FM", "88.7 FM"))), 0.001f)
        // a saved label with a decimal comma counts as used too
        assertEquals(88.7f, mhz(uniqueFrequencyLabel("88.5 FM", listOf("88,5 FM"))), 0.001f)
    }

    @Test
    fun allocationWrapsFromTopOfBandToBottom() {
        assertEquals(87.9f, mhz(uniqueFrequencyLabel("107.9 FM", listOf("107.9 FM"))), 0.001f)
        assertEquals(88.1f, mhz(uniqueFrequencyLabel("107.9 FM", listOf("107.9 FM", "87.9 FM"))), 0.001f)
    }

    @Test
    fun fullBandKeepsThePredictedLabel() {
        val all = (879..1079 step 2).map { "%.1f FM".format(java.util.Locale.US, it / 10.0) }
        assertEquals(101, all.size)
        assertEquals("90.1 FM", uniqueFrequencyLabel("90.1 FM", all))
    }

    @Test
    fun predictedLabelForAnUnsavedShowAvoidsSavedLabels() {
        // library show 0 would get 88.5, but a saved station already holds it
        assertEquals(88.7f, mhz(predictedFrequencyLabel(0, listOf("88.5 FM"))), 0.001f)
        assertEquals(88.5f, mhz(predictedFrequencyLabel(0, listOf("90.1 FM"))), 0.001f)
    }

    @Test
    fun coverOrderUsesTheSteppedLabelAnUnsavedShowWillGet() {
        // show 0 unsaved predicts 88.5 -> taken by show 1 -> 88.7, so it sorts after show 1
        assertEquals(listOf(1, 0), coverOrder(listOf(null, "88.5 FM")))
    }

    @Test
    fun coverOrderCountsLabelsOfSavedStationsOutsideTheLibrary() {
        // show 0 unsaved predicts 88.5; a station whose show was unfollowed holds it -> 88.7, after show 1 at 88.6
        assertEquals(listOf(1, 0), coverOrder(listOf(null, "88.6 FM"), listOf(null, 2L), listOf("88.6 FM", "88.5 FM")))
        assertEquals(listOf(0, 1), coverOrder(listOf(null, "88.6 FM"), listOf(null, 2L)))
    }

    @Test
    fun coverOrderTiesBetweenSavedStationsGoByStationId() {
        assertEquals(listOf(1, 0), coverOrder(listOf("90.1 FM", "90.1 FM"), listOf(9L, 4L)))
        assertEquals(listOf(0, 1), coverOrder(listOf("90.1 FM", "90.1 FM"), listOf(4L, 9L)))
    }

    @Test
    fun coverDialSkipsCoversWithoutAStation() {
        // Covers already in dial order; cover 2 needs a playlist (no station), so it is not on the dial.
        val dial = coverDial(listOf("88.5 FM", "90.1 FM", null, "93.3 FM", "94.9 FM"))
        assertEquals(listOf(0, 1, 3, 4), dial.map { it.index })
    }

    @Test
    fun coverOrderThenDialIsAlwaysAscendingCoverIndex() {
        val rnd = Random(42)
        repeat(200) {
            val n = rnd.nextInt(1, 16)
            val saved = List(n) { if (rnd.nextBoolean()) null else "%.1f FM".format(java.util.Locale.US, 88.1 + rnd.nextInt(0, 100) * 0.2) }
            val order = coverOrder(saved)
            val coverLabels = order.map { saved[it] }
            val dialIdx = coverDial(coverLabels).map { it.index }
            assertEquals(dialIdx.sorted(), dialIdx)
        }
    }

    /* ---------- static and ticks ---------- */

    private val dial = listOf(DialStation(0, 88.5f), DialStation(1, 90.1f), DialStation(2, 91.7f))

    @Test
    fun staticNearSilentOnStationLoudBetween() {
        assertEquals(STATIC_FLOOR, staticAmount(88.5f, dial), 1e-6f)
        assertEquals(1f, staticAmount(89.3f, dial), 1e-6f)      // midway, 0.8 MHz from both
        val near = staticAmount(88.6f, dial)
        val far = staticAmount(88.9f, dial)
        assertTrue(near < far)
        assertTrue(near < 0.3f)
    }

    @Test
    fun staticWithNoStationsIsFull() {
        assertEquals(1f, staticAmount(95f, emptyList()), 0f)
    }

    @Test
    fun ticksCountStationsPassed() {
        assertEquals(0, stationsPassed(dial, null, 90f))          // first report: nothing passed yet
        assertEquals(0, stationsPassed(dial, 88.6f, 89.9f))
        assertEquals(1, stationsPassed(dial, 88.6f, 90.1f))       // landing on a station counts
        assertEquals(0, stationsPassed(dial, 90.1f, 90.5f))       // leaving it does not count again
        assertEquals(2, stationsPassed(dial, 88.0f, 91.0f))
        assertEquals(2, stationsPassed(dial, 91.8f, 89.0f))       // downwards too
        assertEquals(1, stationsPassed(dial, 90.5f, 90.1f))
        assertEquals(0, stationsPassed(dial, 90.1f, 89.9f))
    }

    @Test
    fun staticStopsWhenDoneOrDuringHandover() {
        assertEquals(StaticCommand.RUN, staticCommand(89.3f, isHandover = false))
        assertEquals(StaticCommand.STOP, staticCommand(null, isHandover = false))
        assertEquals(StaticCommand.STOP, staticCommand(89.3f, isHandover = true))
    }

    @Test
    fun retuneStaticOnlyWhenAnotherStationIsActive() {
        assertTrue(retuneStatic(RadioMode.PODCAST, "a", "b"))
        assertTrue(retuneStatic(RadioMode.LOADING, "a", "b"))
        assertTrue(retuneStatic(RadioMode.PAUSED, "a", "b"))
        assertFalse(retuneStatic(RadioMode.PODCAST, "a", "a"))
        assertFalse(retuneStatic(RadioMode.IDLE, "a", "b"))
        assertFalse(retuneStatic(RadioMode.ERROR, "a", "b"))
        assertFalse(retuneStatic(RadioMode.MUSIC, null, "b"))
    }

    /* ---------- controls ---------- */

    @Test
    fun playPauseRetunesInErrorAndAfterSignOff() {
        assertEquals(PlayPauseAction.RETUNE, playPauseAction(RadioMode.ERROR, hasStation = true))
        assertEquals(PlayPauseAction.RETUNE, playPauseAction(RadioMode.IDLE, hasStation = true))
        assertEquals(PlayPauseAction.TOGGLE, playPauseAction(RadioMode.PODCAST, hasStation = true))
        assertEquals(PlayPauseAction.TOGGLE, playPauseAction(RadioMode.MUSIC, hasStation = true))
        assertEquals(PlayPauseAction.TOGGLE, playPauseAction(RadioMode.PAUSED, hasStation = true))
        assertEquals(PlayPauseAction.NONE, playPauseAction(RadioMode.LOADING, hasStation = true))
        assertEquals(PlayPauseAction.NONE, playPauseAction(RadioMode.ERROR, hasStation = false))
    }

    @Test
    fun connectStartsLoginOnlyWithClientId() {
        assertEquals(ConnectAction.START_LOGIN, connectAction("abc123"))
        assertEquals(ConnectAction.OPEN_SETTINGS, connectAction(""))
        assertEquals(ConnectAction.OPEN_SETTINGS, connectAction("   "))
    }

    /* ---------- tune plan (today's selection logic, moved out of XmbHomeScreen) ---------- */

    @Test
    fun noPlaylistNeedsPlaylistSheet() {
        val plan = planTune(saved = null, pickedEpisode = null, pickedPlaylist = null,
            episodes = listOf(ep("a")), playlists = listOf(pl("p1")), pacing = PacingValues())
        assertEquals(TunePlan.NeedsPlaylist, plan)
    }

    @Test
    fun unsavedShowWithEpisodesNotLoadedNeedsEpisodes() {
        val plan = planTune(null, null, pl("p1"), episodes = null, playlists = emptyList(), pacing = PacingValues())
        assertEquals(TunePlan.NeedsEpisodes, plan)
    }

    @Test
    fun loadedButEmptyHasNoEpisodes() {
        val plan = planTune(null, null, pl("p1"), episodes = emptyList(), playlists = emptyList(), pacing = PacingValues())
        assertEquals(TunePlan.NoEpisodes, plan)
    }

    @Test
    fun episodeChainPickedThenSavedThenFirstUnplayedThenFirst() {
        val eps = listOf(ep("a", played = true), ep("b"), ep("e1"))
        val saved = station("s", "88.5 FM", episodeId = "e1")
        fun chosen(picked: SpotifyEpisode?, sv: StationEntity?, list: List<SpotifyEpisode>) =
            (planTune(sv, picked, pl("p9"), list, emptyList(), PacingValues()) as TunePlan.Start).episode.id
        assertEquals("a", chosen(ep("a"), saved, eps))
        assertEquals("e1", chosen(null, saved, eps))
        assertEquals("b", chosen(null, null, eps))
        assertEquals("a", chosen(null, null, listOf(ep("a", played = true))))
        // saved episode not in the list: today's rule, first unplayed
        assertEquals("b", chosen(null, station("s", "88.5 FM", episodeId = "zz"), eps))
    }

    @Test
    fun pickedEpisodeResolvesToTheListsFullCopy() {
        // The feed's pick: id and uri only. The cached list's copy has the description and resume point.
        val stripped = SpotifyEpisode(id = "e2", uri = "spotify:episode:e2", name = "e2")
        val full = SpotifyEpisode(
            id = "e2", uri = "spotify:episode:e2", name = "e2", description = "0:00 Intro 12:30 Part two",
            resumePoint = SpotifyResumePoint(fullyPlayed = false, resumePositionMs = 600_000L)
        )
        val plan = planTune(null, stripped, pl("p1"), listOf(ep("e1"), full), emptyList(), PacingValues()) as TunePlan.Start
        assertSame(full, plan.episode)
        // Not in the list: the pick as it is
        val other = planTune(null, stripped, pl("p1"), listOf(ep("e1")), emptyList(), PacingValues()) as TunePlan.Start
        assertSame(stripped, other.episode)
        // List not loaded: the pick as it is
        val noList = planTune(null, stripped, pl("p1"), null, emptyList(), PacingValues()) as TunePlan.Start
        assertSame(stripped, noList.episode)
    }

    @Test
    fun savedStationTunesWithoutWaitingForEpisodes() {
        val saved = station("s", "88.5 FM", episodeId = "e1", playlistId = "p1")
        val plan = planTune(saved, null, null, episodes = null, playlists = listOf(pl("p1")), pacing = PacingValues())
        plan as TunePlan.Start
        assertEquals("e1", plan.episode.id)
        assertEquals("spotify:episode:e1", plan.episode.uri)
        assertEquals("Saved ep", plan.episode.safeName)
        assertEquals("p1", plan.playlist.id)
    }

    @Test
    fun playlistChainPickedThenSavedInListThenSavedItself() {
        val saved = station("s", "88.5 FM", playlistId = "p1")
        val eps = listOf(ep("e1"))
        fun chosen(picked: SpotifyPlaylist?, lists: List<SpotifyPlaylist>) =
            (planTune(saved, null, picked, eps, lists, PacingValues()) as TunePlan.Start).playlist
        assertEquals("p2", chosen(pl("p2"), listOf(pl("p1"))).id)
        assertEquals(5, chosen(null, listOf(pl("p1"))).trackCount)          // the library's copy
        val fallback = chosen(null, emptyList())                            // playlists failed to load
        assertEquals("p1", fallback.id)
        assertEquals("never, and before", fallback.name)
    }

    @Test
    fun pacingFromPickedThenSavedThenDefaults() {
        val saved = station("s", "88.5 FM")
        assertEquals(PacingValues(3, 4, 1, 1, 0, true), pacingFor(PacingValues(3, 4, 1, 1, 0, true), saved))
        assertEquals(PacingValues(7, 12, 2, 4, 3, false), pacingFor(null, saved))
        assertEquals(PacingValues(), pacingFor(null, null))
    }

    /* ---------- cover tap and tune completion ---------- */

    @Test
    fun tappingTheActiveStationsCoverOpensThePlayerElseThePlaylistPicker() {
        assertEquals(CoverTapAction.OPEN_PLAYER, coverTapAction(RadioMode.PODCAST, "a", "a"))
        assertEquals(CoverTapAction.OPEN_PLAYER, coverTapAction(RadioMode.PAUSED, "a", "a"))
        assertEquals(CoverTapAction.OPEN_PLAYER, coverTapAction(RadioMode.LOADING, "a", "a"))
        assertEquals(CoverTapAction.OPEN_PICKER, coverTapAction(RadioMode.ERROR, "a", "a"))
        assertEquals(CoverTapAction.OPEN_PICKER, coverTapAction(RadioMode.IDLE, "a", "a"))
        assertEquals(CoverTapAction.OPEN_PICKER, coverTapAction(RadioMode.MUSIC, "a", "b"))
        assertEquals(CoverTapAction.OPEN_PICKER, coverTapAction(RadioMode.IDLE, null, "b"))
    }

    /* ---------- v3.5.1 F2: choose the playlist on every tap ---------- */

    @Test
    fun pickerListsTheSavedPlaylistAndPutsItFirstWhenTheLibraryLacksIt() {
        val lib = listOf(pl("a"), pl("p1"), pl("b"))
        assertEquals(lib, playlistsForPicker(lib, station("s", "88.5 FM", playlistId = "p1")))
        assertEquals(lib, playlistsForPicker(lib, null))
        val gone = playlistsForPicker(lib, station("s", "88.5 FM", playlistId = "zz"))
        assertEquals(listOf("zz", "a", "p1", "b"), gone.map { it.id })
        assertEquals("never, and before", gone.first().name)
        assertEquals(listOf("zz"), playlistsForPicker(emptyList(), station("s", "88.5 FM", playlistId = "zz")).map { it.id })
    }

    @Test
    fun pickFromTheCoverPickerTunesAndDismissTunesNothing() {
        // The cover tap opens the playlist sheet with origin TUNE_IN: a pick tunes (live or not, saved or not).
        assertEquals(PickEffect.TUNE, playlistPickEffect(SheetOrigin.TUNE_IN, live = false, hasSaved = true))
        assertEquals(PickEffect.TUNE, playlistPickEffect(SheetOrigin.TUNE_IN, live = false, hasSaved = false))
        // Dismissing it opens nothing else.
        assertEquals(null, sheetAfterDismiss(SheetRequest(SheetKind.PLAYLISTS, "s", SheetOrigin.TUNE_IN)))
    }

    @Test
    fun aStationsCallSignIsFixedWhenItsPlaylistChanges() {
        // Existing station "SINB": whatever the new playlist generates, it keeps SINB.
        assertEquals("SINB", stationCallSign("SINB", "SIXY", listOf("CBNB")))
        // A new station gets the generator's sign, made unique against the others.
        assertEquals("SINC", stationCallSign(null, "SINB", listOf("SINB", "CBNB")))
        assertEquals("SINB", stationCallSign(null, "SINB", listOf("CBNB")))
    }

    /* ---------- v3.5.1 F6: unique call signs ---------- */

    @Test fun uniqueCallSignKeepsAFreeCandidate() = assertEquals("CBNB", uniqueCallSign("CBNB", listOf("SINB")))

    @Test fun uniqueCallSignVariesTheLastLetterFirst() {
        assertEquals("CBNC", uniqueCallSign("CBNB", listOf("CBNB")))
        assertEquals("CBND", uniqueCallSign("CBNB", listOf("CBNB", "CBNC")))
        assertEquals("CBNA", uniqueCallSign("CBNZ", listOf("CBNZ")))   // wraps Z -> A
    }

    @Test fun uniqueCallSignComparesIgnoringCase() = assertEquals("CBNC", uniqueCallSign("CBNB", listOf("cbnb")))

    @Test fun uniqueCallSignThenVariesTheThirdLetter() {
        val allLast = ('A'..'Z').map { "SIN$it" }
        assertEquals("SIOB", uniqueCallSign("SINB", allLast))
        assertEquals("SIOC", uniqueCallSign("SINB", allLast + "SIOB"))
    }

    @Test fun uniqueCallSignShortAndLongSigns() {
        assertEquals("ABD", uniqueCallSign("ABC", listOf("ABC")))
        assertEquals("ACC", uniqueCallSign("ABC", ('A'..'Z').map { "AB$it" }))   // 3 letters: second-last varies
        assertEquals("B", uniqueCallSign("A", listOf("A")))
        assertEquals("CBNPLD", uniqueCallSign("CBNPLC", listOf("CBNPLC")))
    }

    @Test fun uniqueCallSignFallsBackToANumber() {
        val all = ('A'..'Z').map { "$it" }
        assertEquals("A2", uniqueCallSign("A", all))
        assertEquals("A3", uniqueCallSign("A", all + "A2"))
    }

    @Test fun uniqueCallSignIsDeterministicAndNeverTaken() {
        val rnd = Random(7)
        repeat(200) {
            val taken = List(rnd.nextInt(0, 60)) { "CB" + ('A' + rnd.nextInt(26)) + ('A' + rnd.nextInt(26)) }
            val a = uniqueCallSign("CBNB", taken)
            assertEquals(a, uniqueCallSign("CBNB", taken))
            assertFalse(a in taken)
            assertEquals(4, a.length)
        }
    }

    /* ---------- v3.5.1 F7: closing the player cross-fades with home ---------- */

    @Test
    fun homeIsShownWhileThePlayerClosesSoNoFrameShowsNeither() {
        assertTrue(homeShown(showPlayer = false, playerClosing = false))   // home alone
        assertFalse(homeShown(showPlayer = true, playerClosing = false))   // player up (and opening)
        assertTrue(homeShown(showPlayer = true, playerClosing = true))     // close animation running: home fades in
        assertTrue(homeShown(showPlayer = false, playerClosing = true))    // the frame the player is removed
    }

    private fun st(id: Long?, mode: RadioMode) =
        RadioUiState(activeStation = id?.let { station("s", "88.5 FM").copy(id = it) }, mode = mode)

    @Test
    fun tuneWatchSettlesWhenTheNewStationIsOnAirOrFailed() {
        val w = TuneWatch(stationId = 2L, beforeId = 1L)
        assertFalse(w.settled(st(1L, RadioMode.PODCAST)))   // still the old station
        assertFalse(w.settled(st(2L, RadioMode.LOADING)))
        assertTrue(w.settled(st(2L, RadioMode.PODCAST)))
        assertTrue(TuneWatch(2L, 1L).settled(st(2L, RadioMode.ERROR)))
        assertFalse(TuneWatch(2L, 1L).settled(st(2L, RadioMode.IDLE)))
    }

    @Test
    fun tuneWatchOnTheSameStationWaitsForItsLoading() {
        val w = TuneWatch(stationId = 2L, beforeId = 2L)
        assertFalse(w.settled(st(2L, RadioMode.PODCAST)))   // the old run of the same station
        assertFalse(w.settled(st(2L, RadioMode.LOADING)))
        assertTrue(w.settled(st(2L, RadioMode.PODCAST)))
    }

    /* ---------- fix round 1 ---------- */

    @Test
    fun dialStaticWatchdogExpiresAfterSixSecondsOfSilence() {
        assertEquals(6_000L, DIAL_STATIC_WATCHDOG_MS)
        assertFalse(dialStaticExpired(lastReportMs = null, nowMs = 100_000L))   // no dial static running
        assertFalse(dialStaticExpired(lastReportMs = 10_000L, nowMs = 15_999L))
        assertTrue(dialStaticExpired(lastReportMs = 10_000L, nowMs = 16_000L))
        assertTrue(dialStaticExpired(lastReportMs = 10_000L, nowMs = 60_000L))
    }

    @Test
    fun successfulTuneClearsThatShowsEpisodeAndPlaylistPicks() {
        val sel = Selections(
            episodes = mapOf("a" to ep("360"), "b" to ep("9")),
            playlists = mapOf("a" to pl("p2"), "b" to pl("p3")),
            pacing = mapOf("a" to PacingValues(3, 4, 1, 1, 0, true))
        )
        val after = clearedAfterTune(sel, "a")
        assertFalse(after.episodes.containsKey("a"))
        assertFalse(after.playlists.containsKey("a"))
        assertEquals("9", after.episodes["b"]?.id)          // other shows keep their picks
        assertEquals("p3", after.playlists["b"]?.id)
        assertEquals(sel.pacing, after.pacing)               // pacing was saved with the station; harmless to keep
        // The next plan then uses the saved station (the engine may have advanced it to 361).
        val saved = station("a", "88.5 FM", episodeId = "361")
        val plan = planTune(saved, after.episodes["a"], after.playlists["a"], listOf(ep("360"), ep("361")), emptyList(), PacingValues())
        assertEquals("361", (plan as TunePlan.Start).episode.id)
    }

    @Test
    fun oneTuneAtATimeDoubleTapIgnored() {
        assertEquals(TuneRequest.START, tuneRequest(inFlightShowId = null, inFlight = false, showId = "a"))
        assertEquals(TuneRequest.IGNORE, tuneRequest(inFlightShowId = "a", inFlight = true, showId = "a"))
        assertEquals(TuneRequest.REPLACE, tuneRequest(inFlightShowId = "a", inFlight = true, showId = "b"))
        assertEquals(TuneRequest.START, tuneRequest(inFlightShowId = "a", inFlight = false, showId = "a"))
    }

    @Test
    fun playerSheetsTargetTheActiveStationExplicitly() {
        assertEquals(SheetRequest(SheetKind.EPISODES, "live", SheetOrigin.PLAYER), playerSheetRequest(SheetKind.EPISODES, "live"))
        assertEquals(null, playerSheetRequest(SheetKind.PACING, null))
    }

    @Test
    fun optionsSubSheetsReturnToOptionsForTheSameShow() {
        val sub = SheetRequest(SheetKind.PLAYLISTS, "b", SheetOrigin.OPTIONS)
        assertEquals(SheetRequest(SheetKind.OPTIONS, "b", SheetOrigin.OPTIONS), sheetAfterDismiss(sub))
        assertEquals(null, sheetAfterDismiss(SheetRequest(SheetKind.OPTIONS, "b", SheetOrigin.OPTIONS)))
        assertEquals(null, sheetAfterDismiss(SheetRequest(SheetKind.EPISODES, "a", SheetOrigin.PLAYER)))
        assertEquals(null, sheetAfterDismiss(SheetRequest(SheetKind.PLAYLISTS, "a", SheetOrigin.TUNE_IN)))
    }

    @Test
    fun episodePickRetunesOnlyFromThePlayerOnALiveStation() {
        assertEquals(PickEffect.RETUNE, episodePickEffect(SheetOrigin.PLAYER, live = true))
        assertEquals(PickEffect.STORE, episodePickEffect(SheetOrigin.PLAYER, live = false))
        assertEquals(PickEffect.STORE, episodePickEffect(SheetOrigin.OPTIONS, live = true))   // pending for "Tune in"
        assertEquals(PickEffect.STORE, episodePickEffect(SheetOrigin.OPTIONS, live = false))
    }

    @Test
    fun playlistPickEffects() {
        assertEquals(PickEffect.TUNE, playlistPickEffect(SheetOrigin.TUNE_IN, live = false, hasSaved = false))
        assertEquals(PickEffect.RETUNE, playlistPickEffect(SheetOrigin.PLAYER, live = true, hasSaved = true))
        assertEquals(PickEffect.STORE, playlistPickEffect(SheetOrigin.PLAYER, live = false, hasSaved = true))
        // Options on a saved station that is not playing: saved at once, nothing interrupted.
        assertEquals(PickEffect.SAVE_TO_STATION, playlistPickEffect(SheetOrigin.OPTIONS, live = false, hasSaved = true))
        // Options on the station on air: kept as the pick for its next tune-in (the broadcast is not touched).
        assertEquals(PickEffect.STORE, playlistPickEffect(SheetOrigin.OPTIONS, live = true, hasSaved = true))
        assertEquals(PickEffect.STORE, playlistPickEffect(SheetOrigin.OPTIONS, live = false, hasSaved = false))
    }

    @Test
    fun optionsSummaryShowsPickThenSavedThenDefault() {
        val saved = station("a", "88.5 FM")
        val s1 = optionsSummary(ep("362"), pl("p9"), PacingValues(5, 10, 1, 3, 4, true), saved)
        assertEquals("362", s1.episode)
        assertEquals("p9", s1.playlist)
        assertEquals("5–10 min talk · 1–3 songs", s1.pacing)
        val s2 = optionsSummary(null, null, PacingValues(7, 12, 2, 4, 3, false), saved)
        assertEquals("Saved ep", s2.episode)
        assertEquals("never, and before", s2.playlist)
        val s3 = optionsSummary(null, null, PacingValues(), null)
        assertEquals("Latest", s3.episode)
        assertEquals("Choose a playlist", s3.playlist)
        assertEquals("2–10 min talk · 1–3 songs", s3.pacing)
        assertEquals("1 min talk · 2 songs", optionsSummary(null, null, PacingValues(1, 1, 2, 2, 0, true), null).pacing)
    }

    @Test
    fun openingTheLivePlayerSupersedesATuneInFlightForAnotherShow() {
        // Tapped A, then the on-air cover B (opens the player): A must not start or reopen it.
        assertTrue(cancelsTuneInFlight(inFlightShowId = "a", inFlight = true, targetShowId = "b"))
        // Opening the player for the very show being tuned keeps that tune.
        assertFalse(cancelsTuneInFlight(inFlightShowId = "b", inFlight = true, targetShowId = "b"))
        // Nothing in flight: nothing to cancel.
        assertFalse(cancelsTuneInFlight(inFlightShowId = "a", inFlight = false, targetShowId = "b"))
    }

    /* ---------- sheet double pick ---------- */

    @Test
    fun pickLatchLetsOnlyTheFirstPickThrough() {
        val latch = PickLatch()
        var picks = 0
        latch.pick { picks++ }
        latch.pick { picks++ }   // second tap during the hide animation
        assertEquals(1, picks)
    }

    /* ---------- Tap a show: episode -> playlist -> tune ---------- */

    @Test
    fun aTuneInEpisodePickGoesOnToTheTuneInPlaylistSheet() {
        assertEquals(
            SheetRequest(SheetKind.PLAYLISTS, "s", SheetOrigin.TUNE_IN),
            sheetAfterEpisodePick(SheetRequest(SheetKind.EPISODES, "s", SheetOrigin.TUNE_IN))
        )
    }

    @Test
    fun onlyTheTuneInEpisodeSheetChainsAfterAPick() {
        for (origin in SheetOrigin.values()) for (kind in SheetKind.values()) {
            if (origin == SheetOrigin.TUNE_IN && kind == SheetKind.EPISODES) continue
            assertEquals("$kind/$origin", null, sheetAfterEpisodePick(SheetRequest(kind, "s", origin)))
        }
    }

    @Test
    fun dismissingATuneInEpisodeOrPlaylistSheetDropsThePick() {
        for (origin in SheetOrigin.values()) for (kind in SheetKind.values()) {
            val expected = origin == SheetOrigin.TUNE_IN && (kind == SheetKind.EPISODES || kind == SheetKind.PLAYLISTS)
            assertEquals("$kind/$origin", expected, dropsPickOnDismiss(SheetRequest(kind, "s", origin)))
        }
    }

    @Test
    fun droppingTheTapFlowPickRemovesOnlyThatPick() {
        val tap = SpotifyEpisode(id = "t1")
        val other = SpotifyEpisode(id = "o1")
        val pl = SpotifyPlaylist(id = "p")
        val sel = Selections(episodes = mapOf("s" to tap, "x" to other), playlists = mapOf("s" to pl))
        val dropped = withoutTapFlowPick(sel, "s", tap)
        assertEquals(mapOf("x" to other), dropped.episodes)
        assertEquals(sel.playlists, dropped.playlists)   // playlist picks untouched
        // A pick made elsewhere (station options) is not the tap flow's: kept.
        val fromOptions = Selections(episodes = mapOf("s" to other))
        assertEquals(fromOptions, withoutTapFlowPick(fromOptions, "s", tap))
        assertEquals(fromOptions, withoutTapFlowPick(fromOptions, "s", null))
    }

    @Test fun newFirstOrder_stablePartitionNewFirst() {
        val order = listOf(3, 0, 2, 1)
        val ids = listOf("a", "b", "c", "d")          // library index -> show id
        // c (2) and a (0) are new: they come first in their frequency order (0 before 2), rest keep order.
        assertEquals(listOf(0, 2, 3, 1), newFirstOrder(order, ids, setOf("a", "c")))
    }

    @Test fun newFirstOrder_noopWhenNoneOrAllNew() {
        val order = listOf(2, 0, 1)
        val ids = listOf("a", "b", "c")
        assertEquals(order, newFirstOrder(order, ids, emptySet()))
        assertEquals(order, newFirstOrder(order, ids, setOf("zz")))
        assertEquals(order, newFirstOrder(order, ids, setOf("a", "b", "c")))
        assertEquals(emptyList<Int>(), newFirstOrder(emptyList(), emptyList(), setOf("a")))
    }
}
