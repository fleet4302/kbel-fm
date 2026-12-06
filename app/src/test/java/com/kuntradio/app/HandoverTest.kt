package com.kuntradio.app

import android.media.AudioManager
import com.kuntradio.app.radio.RadioMode
import com.kuntradio.app.radio.RadioUiState
import com.kuntradio.app.radio.fx.DUCK_SETTLE_MS
import com.kuntradio.app.radio.fx.GapControl
import com.kuntradio.app.radio.fx.GapSkip
import com.kuntradio.app.radio.fx.Handover
import com.kuntradio.app.radio.fx.HandoverResult
import com.kuntradio.app.radio.fx.fadeInAfterHandoverMs
import com.kuntradio.app.radio.fx.notificationContent
import com.kuntradio.app.radio.fx.pipsDueAt
import com.kuntradio.app.radio.fx.pipsWaitMs
import java.time.LocalTime
import com.kuntradio.app.radio.fx.GapPlan
import com.kuntradio.app.radio.fx.HANDOVER_LINE_MS
import com.kuntradio.app.radio.fx.HandoverFx
import com.kuntradio.app.radio.fx.awaitReady
import com.kuntradio.app.radio.fx.handoverGate
import com.kuntradio.app.radio.fx.handoverLineText
import com.kuntradio.app.radio.fx.lastSongOf
import com.kuntradio.app.radio.fx.notificationText
import com.kuntradio.app.radio.fx.notificationTitle
import com.kuntradio.app.radio.fx.planGap
import com.kuntradio.app.radio.fx.runHandover
import com.kuntradio.app.radio.fx.runHandoverGap
import com.kuntradio.app.radio.fx.shouldPlayPips
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.cancelAndJoin
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** JVM tests for handover sequencing, display data and notification text (Task 4). */
class HandoverTest {

    private val normal = AudioManager.RINGER_MODE_NORMAL

    /** Records every call in order. */
    private class FakeFx(
        val log: MutableList<String> = mutableListOf(),
        val sweeperBody: suspend () -> Long = { 900L },
        val speakBody: suspend (List<String>) -> Boolean = { true }
    ) : HandoverFx {
        var stopAllCalls = 0
        override suspend fun sweeper(): Long { log += "sweeper"; return sweeperBody() }
        override suspend fun speak(lines: List<String>): Boolean { log += "speak:${lines.size}"; return speakBody(lines) }
        override fun stopAll() { stopAllCalls++; log += "stopAll" }
    }

    private class FakeControl(val log: MutableList<String>, val pauseOk: Boolean = true) : GapControl {
        override suspend fun pauseProgramme(): Boolean { log += "pause"; return pauseOk }
        override fun raiseForGap() { log += "raise" }
        override fun duckForProgramme() { log += "duck" }
        override fun handoverStarted() { log += "on" }
        override fun handoverEnded(cancelled: Boolean) { log += "off:$cancelled" }
    }

    // ---- runHandover ----

    @Test
    fun handover_sweeperThenSpeech() = runBlocking {
        val fx = FakeFx()
        val r = runHandover(fx, listOf("88.5 FM. C. B. N. B."))
        assertEquals(listOf("sweeper", "speak:1"), fx.log)
        assertEquals(900L, r.sweeperMs)
        assertTrue(r.spoke)
        assertEquals(0, fx.stopAllCalls)
    }

    @Test
    fun handover_noLines_sweeperOnly() = runBlocking {
        val fx = FakeFx()
        val r = runHandover(fx, emptyList())
        assertEquals(listOf("sweeper"), fx.log)
        assertFalse(r.spoke)
    }

    @Test
    fun handover_hangingSpeech_abandonedAtMaxTotal() = runBlocking {
        val fx = FakeFx(sweeperBody = { 0L }, speakBody = { awaitCancellation() })
        val start = System.nanoTime()
        val r = runHandover(fx, listOf("Hello."), maxTotalMs = 150)
        val tookMs = (System.nanoTime() - start) / 1_000_000
        assertFalse(r.spoke)
        assertEquals(1, fx.stopAllCalls)
        assertTrue("took $tookMs ms", tookMs in 100..900)
    }

    @Test
    fun handover_cancelledMidSweeper_stopsOnceAndRethrows() = runBlocking {
        val fx = FakeFx(sweeperBody = { awaitCancellation() })
        var rethrown = false
        val job = launch {
            try {
                runHandover(fx, listOf("Hi."))
            } catch (e: CancellationException) {
                rethrown = true
                throw e
            }
        }
        delay(50)
        job.cancelAndJoin()
        assertTrue(rethrown)
        assertEquals(1, fx.stopAllCalls)
        assertFalse(fx.log.contains("speak:1"))
    }

    @Test
    fun handover_failingSweeper_stillSpeaks() = runBlocking {
        val fx = FakeFx(sweeperBody = { error("pool gone") })
        val r = runHandover(fx, listOf("Hi."))
        assertEquals(0L, r.sweeperMs)
        assertTrue(r.spoke)
    }

    // ---- planGap / gate ----

    private fun gate(vol: Int = 7, ringer: Int = normal, sw: Boolean = true, voice: Boolean = true) =
        handoverGate(preFadeVolume = vol, ringerMode = ringer, sweepersOn = sw, voiceOn = voice, hourlyOn = true)

    @Test
    fun gate_usesPreFadeVolume() {
        val g = gate(vol = 9)
        assertEquals(9, g.mediaVolume)
        assertEquals(GapPlan(sweeper = true, lines = listOf("A.")), planGap(g, listOf("A.")))
    }

    @Test
    fun planGap_silentPhoneOrZeroVolumeOrAllOff_noGap() {
        assertNull(planGap(gate(vol = 0), listOf("A.")))
        assertNull(planGap(gate(ringer = AudioManager.RINGER_MODE_SILENT), listOf("A.")))
        assertNull(planGap(gate(ringer = AudioManager.RINGER_MODE_VIBRATE), listOf("A.")))
        assertNull(planGap(gate(sw = false, voice = false), listOf("A.")))
        // voice on but nothing to say and sweepers off: nothing audible
        assertNull(planGap(gate(sw = false), emptyList()))
    }

    @Test
    fun planGap_eachSettingAlone() {
        assertEquals(GapPlan(sweeper = false, lines = listOf("A.")), planGap(gate(sw = false), listOf("A.")))
        assertEquals(GapPlan(sweeper = true, lines = emptyList()), planGap(gate(voice = false), listOf("A.")))
        assertEquals(GapPlan(sweeper = true, lines = emptyList()), planGap(gate(), emptyList()))
    }

    // ---- runHandoverGap ----

    @Test
    fun gap_order() = runBlocking {
        val log = mutableListOf<String>()
        val r = runHandoverGap(FakeControl(log), FakeFx(log), GapPlan(true, listOf("A.")))
        assertEquals(listOf("pause", "on", "raise", "sweeper", "speak:1", "duck", "off:false"), log)
        assertTrue(r!!.spoke)
    }

    @Test
    fun gap_pauseFails_noRaiseNoSound() = runBlocking {
        val log = mutableListOf<String>()
        val r = runHandoverGap(FakeControl(log, pauseOk = false), FakeFx(log), GapPlan(true, listOf("A.")))
        assertNull(r)
        assertEquals(listOf("pause"), log)
    }

    @Test
    fun gap_noPlan_doesNothing() = runBlocking {
        val log = mutableListOf<String>()
        assertNull(runHandoverGap(FakeControl(log), FakeFx(log), null))
        assertTrue(log.isEmpty())
    }

    @Test
    fun gap_cancelledMidSpeech_stopsEffectsNoDuckEndsHandover() = runBlocking {
        val log = mutableListOf<String>()
        val fx = FakeFx(log, sweeperBody = { 0L }, speakBody = { awaitCancellation() })
        val job = launch { runHandoverGap(FakeControl(log), fx, GapPlan(true, listOf("A."))) }
        delay(50)
        job.cancelAndJoin()
        assertEquals(listOf("pause", "on", "raise", "sweeper", "speak:1", "stopAll", "off:true"), log)
    }

    // ---- notification ----

    @Test
    fun notification_text() {
        assertEquals("88.5 CBNB", notificationTitle("88.5 FM", "CBNB"))
        assertEquals("101.1 KXRA", notificationTitle("101.1", "KXRA"))
        assertEquals("88.5", notificationTitle("88.5 FM", ""))
        assertEquals("CBNB", notificationTitle("", "CBNB"))
        assertEquals("Chrome Boys Podcast · 362: Baby Guys", notificationText("Chrome Boys Podcast", "362: Baby Guys"))
        assertEquals("Chrome Boys Podcast", notificationText("Chrome Boys Podcast", ""))
        assertEquals("Chrome Boys Podcast", notificationText("Chrome Boys Podcast", "  "))
        assertEquals("362: Baby Guys", notificationText("", "362: Baby Guys"))
    }

    // ---- msUntilBreak ----

    @Test
    fun msUntilBreak() {
        assertEquals(60_000L, RadioUiState(mode = RadioMode.PODCAST, segmentTargetEndMs = 100_000, currentPositionMs = 40_000).msUntilBreak)
        assertNull(RadioUiState(mode = RadioMode.MUSIC, segmentTargetEndMs = 100_000, currentPositionMs = 40_000).msUntilBreak)
        assertNull(RadioUiState(mode = RadioMode.PODCAST, segmentTargetEndMs = 0, currentPositionMs = 40_000).msUntilBreak)
        assertEquals(0L, RadioUiState(mode = RadioMode.PODCAST, segmentTargetEndMs = 100_000, currentPositionMs = 120_000).msUntilBreak)
    }

    @Test
    fun newStateFields_defaults() {
        val s = RadioUiState()
        assertNull(s.handoverLine)
        assertNull(s.lastSongTitle)
        assertNull(s.lastSongArtist)
        assertFalse(s.isHandover)
    }

    // ---- handover line ----

    @Test
    fun handoverLine_format() {
        assertEquals("That was Midnight City · M83", handoverLineText("Midnight City", "M83"))
        assertEquals("That was Midnight City", handoverLineText("Midnight City", " "))
        assertEquals("That was Midnight City", handoverLineText("Midnight City", null))
        assertNull(handoverLineText("", "M83"))
        assertNull(handoverLineText(null, "M83"))
        assertEquals(8_000L, HANDOVER_LINE_MS)
    }

    @Test
    fun lastSong_fromMusicState() {
        val music = RadioUiState(mode = RadioMode.MUSIC, nowPlayingTitle = "Midnight City", nowPlayingSubtitle = "M83", songIndexInBreak = 1)
        assertEquals("Midnight City" to "M83", lastSongOf(music, RadioMode.PODCAST, "Mix"))
        // paused during music still counts
        assertEquals("Midnight City" to "M83", lastSongOf(music.copy(mode = RadioMode.PAUSED), RadioMode.MUSIC, "Mix"))
        assertNull(lastSongOf(music.copy(mode = RadioMode.PAUSED), RadioMode.PODCAST, "Mix"))
        // break not started yet (index 0) or talk
        assertNull(lastSongOf(music.copy(songIndexInBreak = 0), RadioMode.PODCAST, "Mix"))
        assertNull(lastSongOf(music.copy(mode = RadioMode.PODCAST), RadioMode.PODCAST, "Mix"))
        // native fallback placeholder (no real title yet)
        assertNull(lastSongOf(music.copy(nowPlayingTitle = "Mix", nowPlayingSubtitle = "Shuffled playlist"), RadioMode.PODCAST, "Mix"))
    }

    // ---- pips ----

    @Test
    fun pips_onlyOnAirNotPausedNotInHandover() {
        val onAir = RadioUiState(mode = RadioMode.PODCAST)
        assertTrue(shouldPlayPips(onAir, volumeInTransition = false))
        assertTrue(shouldPlayPips(onAir.copy(mode = RadioMode.MUSIC), false))
        assertFalse(shouldPlayPips(onAir.copy(isHandover = true), false))
        assertFalse(shouldPlayPips(onAir, volumeInTransition = true))
        assertFalse(shouldPlayPips(onAir.copy(isPaused = true), false))
        assertFalse(shouldPlayPips(onAir.copy(mode = RadioMode.PAUSED, isPaused = true), false))
        assertFalse(shouldPlayPips(onAir.copy(mode = RadioMode.ERROR), false))
        assertFalse(shouldPlayPips(onAir.copy(mode = RadioMode.IDLE), false))
    }

    // ---- DjVoice readiness (Task 3 fix d) ----

    @Test
    fun awaitReady_zeroTimeoutStillSeesCompletedInit() = runBlocking {
        assertTrue(awaitReady(CompletableDeferred(true), 0))
        assertFalse(awaitReady(CompletableDeferred(false), 0))
        assertFalse(awaitReady(CompletableDeferred(), 0))
        assertFalse(awaitReady(CompletableDeferred(), 30))
        val later = CompletableDeferred<Boolean>()
        launch { delay(20); later.complete(true) }
        assertTrue(awaitReady(later, 500))
    }

    // ---- fix round 1 ----

    @Test
    fun gap_preCued_skipsPauseAndWaitsAfterDuck() = runBlocking {
        val log = mutableListOf<String>()
        var duckAtNs = 0L
        val control = object : GapControl {
            override suspend fun pauseProgramme(): Boolean { log += "pause"; return true }
            override fun raiseForGap() { log += "raise" }
            override fun duckForProgramme() { log += "duck"; duckAtNs = System.nanoTime() }
            override fun handoverStarted() { log += "on" }
            override fun handoverEnded(cancelled: Boolean) { log += "off:$cancelled" }
        }
        val r = runHandoverGap(control, FakeFx(log, sweeperBody = { 0L }), GapPlan(true, emptyList()), programmeAlreadyPaused = true)
        val afterDuckMs = (System.nanoTime() - duckAtNs) / 1_000_000
        assertEquals(listOf("on", "raise", "sweeper", "duck", "off:false"), log)
        assertTrue(r != null)
        assertEquals(120L, DUCK_SETTLE_MS)
        assertTrue("returned $afterDuckMs ms after duck", afterDuckMs >= DUCK_SETTLE_MS)
    }

    @Test
    fun gapSkip_onceOnly() {
        val skip = GapSkip()
        assertFalse(skip.consume())
        skip.interrupted(Handover.TO_TALK)
        assertEquals(Handover.TO_TALK, skip.pending)
        assertTrue(skip.consume())
        assertFalse(skip.consume())
        skip.interrupted(Handover.TO_MUSIC)
        skip.clear()
        assertFalse(skip.consume())
    }

    @Test
    fun fadeIn_600msOnlyAfterAnAudibleGap() {
        assertEquals(1200L, fadeInAfterHandoverMs(null, 1200L))
        assertEquals(1650L, fadeInAfterHandoverMs(HandoverResult(0L, false), 1650L))
        assertEquals(600L, fadeInAfterHandoverMs(HandoverResult(900L, false), 1200L))
        assertEquals(600L, fadeInAfterHandoverMs(HandoverResult(0L, true), 1650L))
    }

    @Test
    fun pips_wallClockDecision() {
        // on time
        assertTrue(pipsDueAt(LocalTime.of(14, 0, 0)))
        assertTrue(pipsDueAt(LocalTime.of(14, 0, 1)))       // woke 1 s past
        assertFalse(pipsDueAt(LocalTime.of(14, 0, 2)))      // 2 s past: too late
        assertFalse(pipsDueAt(LocalTime.of(14, 30, 0)))     // woke at :30 after deep sleep
        assertFalse(pipsDueAt(LocalTime.of(13, 59, 59, 990_000_000))) // a little early
        // waits are chunked to <= 60 s and end on the hour
        assertEquals(60_000L, pipsWaitMs(LocalTime.of(14, 30, 0)))
        assertEquals(10L, pipsWaitMs(LocalTime.of(13, 59, 59, 990_000_000)))
        assertEquals(60_000L, pipsWaitMs(LocalTime.of(14, 0, 0)))
    }

    @Test
    fun notificationContent_musicKeepsArtist() {
        val music = RadioUiState(mode = RadioMode.MUSIC, nowPlayingTitle = "Midnight City", nowPlayingSubtitle = "M83", totalSongsInBreak = 2)
        assertEquals("Midnight City · M83", notificationContent(music, "Chrome Boys Podcast"))
        assertEquals("Midnight City", notificationContent(music.copy(nowPlayingSubtitle = ""), "Show"))
        assertEquals("Mix", notificationContent(music.copy(nowPlayingTitle = "Mix", nowPlayingSubtitle = "Shuffled playlist"), "Show"))
        assertEquals("Midnight City · M83", notificationContent(music.copy(mode = RadioMode.PAUSED), "Show"))
        val talk = RadioUiState(mode = RadioMode.PODCAST, nowPlayingTitle = "362: Baby Guys", nowPlayingSubtitle = "Chrome Boys Podcast")
        assertEquals("Chrome Boys Podcast · 362: Baby Guys", notificationContent(talk, "Chrome Boys Podcast"))
        assertEquals("Chrome Boys Podcast · 362: Baby Guys", notificationContent(talk.copy(mode = RadioMode.PAUSED), "Chrome Boys Podcast"))
        assertEquals("Chrome Boys Podcast", notificationContent(RadioUiState(mode = RadioMode.LOADING, nowPlayingTitle = "CBNB"), "Chrome Boys Podcast"))
    }
}
