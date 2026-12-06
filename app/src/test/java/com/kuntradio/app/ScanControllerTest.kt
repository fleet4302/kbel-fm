package com.kuntradio.app

import com.kuntradio.app.ui.ScanController
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.cancel
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.yield
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * ScanController on virtual time: the injected delay records each wait and suspends until the test
 * releases it, so no test waits in real time. Everything runs on runBlocking's single thread.
 */
class ScanControllerTest {

    /** Hand-rolled virtual clock: each delay suspends until [advance]. */
    private class FakeClock {
        val waits = mutableListOf<Long>()
        private var pending: CompletableDeferred<Unit>? = null
        val waiting: Boolean get() = pending?.isActive == true
        suspend fun delay(ms: Long) {
            waits += ms
            val d = CompletableDeferred<Unit>()
            pending = d
            try {
                d.await()
            } finally {
                if (pending === d) pending = null   // cancelled or released: nobody waits any more
            }
        }
        fun advance() {
            val d = checkNotNull(pending) { "nothing is waiting" }
            pending = null
            d.complete(Unit)
        }
    }

    private class Rig(scope: CoroutineScope) {
        val clock = FakeClock()
        val tuned = mutableListOf<Int>()
        val events = mutableListOf<String>()
        val scan = ScanController(
            scope = scope,
            tune = { i -> tuned += i; events += "tune$i" },
            staticOn = { events += "on" },
            staticOff = { events += "off" },
            delay = { ms -> clock.delay(ms) }
        )
    }

    private suspend fun settle() = repeat(20) { yield() }

    private fun scanTest(block: suspend Rig.() -> Unit) = runBlocking {
        val scope = CoroutineScope(coroutineContext + Job())
        try {
            Rig(scope).block()
        } finally {
            scope.cancel()
        }
    }

    @Test
    fun oneLapTunesEachWithEightSecondDwellsAndStopsOnTheLast() = scanTest {
        scan.start(listOf(2, 1, 0))
        settle()
        assertTrue(scan.scanning.value)
        assertEquals(listOf(2), tuned)
        assertEquals(listOf(8_000L), clock.waits)

        clock.advance(); settle()
        assertEquals(listOf(2, 1), tuned)
        assertEquals(listOf(8_000L, 8_000L), clock.waits)

        clock.advance(); settle()
        assertEquals(listOf(2, 1, 0), tuned)
        // The lap ends on the station it started from: no dwell after it, scanning is over.
        assertEquals(2, clock.waits.size)
        assertFalse(clock.waiting)
        assertFalse(scan.scanning.value)
        assertEquals(0, scan.current.value)
    }

    @Test
    fun staticWrapsEachTune() = scanTest {
        scan.start(listOf(2, 1))
        settle()
        clock.advance(); settle()
        assertEquals(listOf("on", "tune2", "off", "on", "tune1", "off"), events)
    }

    @Test
    fun stayDuringSecondDwellStopsAtOnceAndKeepsStation() = scanTest {
        scan.start(listOf(2, 1, 0))
        settle()
        clock.advance(); settle()           // tuned 1, second dwell running
        assertTrue(clock.waiting)
        events.clear()

        scan.stay()
        assertFalse(scan.scanning.value)    // immediately, before any coroutine runs
        assertEquals(listOf("off"), events) // static off, no tune
        settle()
        assertEquals(listOf(2, 1), tuned)
        assertEquals(1, scan.current.value)
        assertFalse(clock.waiting)          // the dwell was cancelled; nothing else will run
        assertEquals(listOf("off"), events)
    }

    @Test
    fun startEmptyDoesNothing() = scanTest {
        scan.start(emptyList())
        settle()
        assertFalse(scan.scanning.value)
        assertTrue(tuned.isEmpty())
        assertTrue(events.isEmpty())
        assertTrue(clock.waits.isEmpty())
    }

    @Test
    fun startWhileScanningRestartsWithoutTwoLoops() = scanTest {
        scan.start(listOf(2, 1, 0))
        settle()                             // tuned 2, dwelling
        scan.start(listOf(5, 6))
        settle()
        assertTrue(scan.scanning.value)
        assertEquals(listOf(2, 5), tuned)    // the old loop never reached 1
        clock.advance(); settle()
        assertEquals(listOf(2, 5, 6), tuned)
        assertFalse(scan.scanning.value)
        assertFalse(clock.waiting)
        // Only the new lap's one dwell after the first lap's one: no stray waits from the old loop.
        assertEquals(listOf(8_000L, 8_000L), clock.waits)
    }

    @Test
    fun stayWhenIdleIsHarmless() = scanTest {
        scan.stay()
        assertFalse(scan.scanning.value)
        assertTrue(events.isEmpty())
    }

    @Test
    fun singleStationLapTunesOnceAndEnds() = scanTest {
        scan.start(listOf(4))
        settle()
        assertEquals(listOf(4), tuned)
        assertTrue(clock.waits.isEmpty())
        assertFalse(scan.scanning.value)
    }
}
