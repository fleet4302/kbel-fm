package com.kuntradio.app

import com.kuntradio.app.ui.design.DialStation
import com.kuntradio.app.ui.design.stepReadout
import com.kuntradio.app.ui.screens.player.DialPending
import com.kuntradio.app.ui.screens.player.ExternalTune
import com.kuntradio.app.ui.screens.player.PendingTimeoutMs
import com.kuntradio.app.ui.screens.player.crossesStep
import com.kuntradio.app.ui.screens.player.externalTune
import com.kuntradio.app.ui.screens.player.pendingExpired
import com.kuntradio.app.ui.screens.player.releaseOutcome
import com.kuntradio.app.ui.screens.player.reportAfterRelease
import com.kuntradio.app.ui.screens.player.dialRange
import com.kuntradio.app.ui.screens.player.dialStep
import com.kuntradio.app.ui.screens.player.firstTickIndex
import com.kuntradio.app.ui.screens.player.frequencyAfterDrag
import com.kuntradio.app.ui.screens.player.isLongTick
import com.kuntradio.app.ui.screens.player.lastTickIndex
import com.kuntradio.app.ui.screens.player.neighbourStationIndex
import com.kuntradio.app.ui.screens.player.newStationFrequencies
import com.kuntradio.app.ui.screens.player.settleIndex
import com.kuntradio.app.ui.screens.player.tickFrequency
import com.kuntradio.app.ui.screens.player.tickOffsetPx
import com.kuntradio.app.ui.screens.player.tunedFrequency
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** JVM tests for the tuner dial's frequency/offset mapping, snapping and haptic step decisions. */
class TunerDialMathTest {

    // Dial order is frequency order; indices are station indices (not dial positions).
    private val dial = listOf(DialStation(2, 88.5f), DialStation(0, 92.1f), DialStation(1, 97.3f))
    private val px = 50f // px per MHz

    @Test fun rangeIsFirstToLastStation() {
        val r = dialRange(dial)!!
        assertEquals(88.5f, r.start, 0f)
        assertEquals(97.3f, r.endInclusive, 0f)
    }

    @Test fun rangeOfSingleStationIsThatFrequency() {
        val r = dialRange(listOf(DialStation(4, 101.1f)))!!
        assertEquals(101.1f, r.start, 0f)
        assertEquals(101.1f, r.endInclusive, 0f)
    }

    @Test fun rangeOfNoStationsIsNull() = assertNull(dialRange(emptyList()))

    @Test fun dragRightLowersFrequency() =
        assertEquals(91.1f, frequencyAfterDrag(92.1f, 50f, px, dialRange(dial)!!), 0.0001f)

    @Test fun dragLeftRaisesFrequency() =
        assertEquals(93.1f, frequencyAfterDrag(92.1f, -50f, px, dialRange(dial)!!), 0.0001f)

    @Test fun dragClampsToRange() {
        assertEquals(88.5f, frequencyAfterDrag(92.1f, 10_000f, px, dialRange(dial)!!), 0f)
        assertEquals(97.3f, frequencyAfterDrag(92.1f, -10_000f, px, dialRange(dial)!!), 0f)
    }

    @Test fun singleStationCannotBeDraggedOff() {
        val r = dialRange(listOf(DialStation(0, 88.5f)))!!
        assertEquals(88.5f, frequencyAfterDrag(88.5f, 300f, px, r), 0f)
        assertEquals(88.5f, frequencyAfterDrag(88.5f, -300f, px, r), 0f)
    }

    @Test fun tickOffsetIsDistanceTimesScale() {
        assertEquals(0f, tickOffsetPx(88.5f, 88.5f, px), 0.001f)
        assertEquals(10f, tickOffsetPx(88.7f, 88.5f, px), 0.01f)
        assertEquals(-50f, tickOffsetPx(87.5f, 88.5f, px), 0.01f)
    }

    @Test fun ticksEveryFifthMegahertz() {
        assertEquals(88.0f, tickFrequency(440), 0.0001f)
        assertEquals(88.2f, tickFrequency(441), 0.0001f)
        assertTrue(isLongTick(440))
        assertFalse(isLongTick(441))
        assertTrue(isLongTick(445))
    }

    @Test fun visibleTickIndicesCoverHalfSpan() {
        // centre 88.5 MHz, half span 1 MHz -> ticks 87.6 .. 89.4 (k = 438 .. 447)
        assertEquals(438, firstTickIndex(88.5f, 1f))
        assertEquals(447, lastTickIndex(88.5f, 1f))
    }

    @Test fun dialStepMatchesStepReadout() {
        var f = 87.0f
        while (f < 109f) {
            val s = dialStep(f)
            assertEquals("at $f", stepReadout(f), "${s / 10}.${s % 10}")
            f += 0.037f
        }
    }

    @Test fun noTickWithinOneStep() = assertFalse(crossesStep(88.40f, 88.50f))
    @Test fun tickWhenCrossingIntoNextStep() = assertTrue(crossesStep(88.50f, 88.60f))
    @Test fun tickWhenCrossingDownward() = assertTrue(crossesStep(88.57f, 88.53f))
    @Test fun noTickWithoutMovement() = assertFalse(crossesStep(90.1f, 90.1f))

    @Test fun settleSnapsToNearestStationIndex() {
        assertEquals(2, settleIndex(dial, 90.2f))
        assertEquals(0, settleIndex(dial, 90.4f))
        assertEquals(1, settleIndex(dial, 120f))
        assertNull(settleIndex(emptyList(), 90f))
    }

    // --- F4: two stations on one frequency ---
    private val twin = listOf(DialStation(2, 88.5f), DialStation(0, 90.1f), DialStation(1, 90.1f), DialStation(3, 91.7f))

    @Test fun tieOnOneFrequencyPrefersTheTunedStation() {
        assertEquals(1, settleIndex(twin, 90.1f, currentIndex = 1))
        assertEquals(0, settleIndex(twin, 90.1f, currentIndex = 0))
        assertEquals(1, settleIndex(twin, 90.15f, currentIndex = 1, direction = 0))
    }

    @Test fun tieWithoutTunedStationGoesToFirstInDialOrder() = assertEquals(0, settleIndex(twin, 90.1f))

    @Test fun draggingPastTheTiedFrequencyReachesTheOtherStation() {
        assertEquals(1, settleIndex(twin, 90.2f, currentIndex = 0, direction = +1))
        assertEquals(0, settleIndex(twin, 90.0f, currentIndex = 1, direction = -1))
        // no further twin in that direction: stays
        assertEquals(1, settleIndex(twin, 90.2f, currentIndex = 1, direction = +1))
        assertEquals(0, settleIndex(twin, 90.0f, currentIndex = 0, direction = -1))
    }

    @Test fun arrivingAtATiedFrequencyPicksTheFirstOneMetInThatDirection() {
        assertEquals(0, settleIndex(twin, 90.0f, currentIndex = 2, direction = +1))
        assertEquals(1, settleIndex(twin, 90.2f, currentIndex = 3, direction = -1))
    }

    @Test fun equalDistanceBetweenTwoFrequenciesPrefersTunedElseLower() {
        // 88.5 / 89.5 / 90.5 are exact in binary floating point, so the distances really are equal
        val two = listOf(DialStation(0, 88.5f), DialStation(1, 90.5f))
        assertEquals(1, settleIndex(two, 89.5f, currentIndex = 1))
        assertEquals(0, settleIndex(two, 89.5f, currentIndex = 5))
    }

    @Test fun bothTiedStationsReachableByA11yNeighbours() {
        assertEquals(1, neighbourStationIndex(twin, 0, +1))
        assertEquals(0, neighbourStationIndex(twin, 1, -1))
    }

    @Test fun tunedFrequencyByStationIndex() {
        assertEquals(92.1f, tunedFrequency(dial, 0)!!, 0f)
        assertEquals(88.5f, tunedFrequency(dial, 2)!!, 0f)
    }

    @Test fun tunedFrequencyUnknownIndexFallsBackToFirst() = assertEquals(88.5f, tunedFrequency(dial, 9)!!, 0f)
    @Test fun tunedFrequencyEmptyIsNull() = assertNull(tunedFrequency(emptyList(), 0))

    @Test fun neighboursFollowDialOrder() {
        assertEquals(0, neighbourStationIndex(dial, 2, +1))
        assertEquals(1, neighbourStationIndex(dial, 0, +1))
        assertEquals(2, neighbourStationIndex(dial, 0, -1))
    }

    @Test fun noNeighbourPastTheEnds() {
        assertNull(neighbourStationIndex(dial, 1, +1))
        assertNull(neighbourStationIndex(dial, 2, -1))
        assertNull(neighbourStationIndex(listOf(DialStation(0, 88.5f)), 0, +1))
    }

    // --- Pending settle (tunedIndex lags a settle) ---
    // dial: A = station 2 at 88.5, B = station 0 at 92.1, C = station 1 at 97.3; A is tuned.

    @Test fun releaseOnTunedStationDoesNothing() {
        val out = releaseOutcome(2, null, 2, 0L)
        assertNull(out.settleTo)
        assertNull(out.pending)
        assertNull(reportAfterRelease(dial, out.pending))
    }

    @Test fun scenarioA_backToOldStationBeforeParentCatchesUpStillSettles() {
        val first = releaseOutcome(1, null, 2, 0L)              // A -> C
        assertEquals(1, first.settleTo)
        assertEquals(DialPending(1, 0L), first.pending)
        val second = releaseOutcome(2, first.pending, 2, 300L)   // back to A, tunedIndex still A
        assertEquals(2, second.settleTo)                         // not suppressed by the stale tunedIndex
        assertEquals(DialPending(2, 300L), second.pending)
        assertEquals(ExternalTune.IGNORE, externalTune(1, second.pending))     // late C arrives: ignored
        assertEquals(ExternalTune.CAUGHT_UP, externalTune(2, second.pending))  // A arrives: caught up
    }

    @Test fun releaseOnPendingStationDoesNotSettleAgain() {
        val first = releaseOutcome(1, null, 2, 0L)
        val again = releaseOutcome(1, first.pending, 2, 200L)
        assertNull(again.settleTo)
        assertEquals(first.pending, again.pending)
    }

    @Test fun scenarioB_readoutHoldsSettledStationUntilParentCatchesUp() {
        val out = releaseOutcome(1, null, 2, 0L)
        assertEquals(97.3f, reportAfterRelease(dial, out.pending)!!, 0f)   // not null: no jump back to 88.5
        assertEquals(ExternalTune.CAUGHT_UP, externalTune(1, out.pending))
        assertNull(reportAfterRelease(dial, null))                          // after catching up: null
    }

    @Test fun externalChangeWithNothingPendingIsFollowedWithoutEcho() {
        assertEquals(ExternalTune.FOLLOW, externalTune(0, null))           // a cover tune-in moved to B
        assertNull(releaseOutcome(0, null, 0, 0L).settleTo)                 // dial now on B: no onSettle
    }

    @Test fun pendingTimesOutAfterFourSeconds() {
        val p = DialPending(1, 1_000L)
        assertEquals(4_000L, PendingTimeoutMs)
        assertFalse(pendingExpired(p, 4_999L))
        assertTrue(pendingExpired(p, 5_000L))
        assertFalse(pendingExpired(null, 99_999L))
        // On timeout the dial drops the pending settle and returns to the tuned station.
        assertNull(reportAfterRelease(dial, null))
        assertEquals(88.5f, tunedFrequency(dial, 2)!!, 0f)
    }

    @Test fun newStationFrequencies_picksMarkedStationsInDialOrder() {
        val dial = listOf(DialStation(2, 88.5f), DialStation(0, 92.1f), DialStation(1, 97.3f))
        assertEquals(listOf(88.5f, 97.3f), newStationFrequencies(dial, setOf(1, 2, 7)).toList())
        assertEquals(0, newStationFrequencies(dial, emptySet()).size)
        assertEquals(0, newStationFrequencies(emptyList(), setOf(0)).size)
    }
}
