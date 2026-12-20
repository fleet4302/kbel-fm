package com.kuntradio.app

import com.kuntradio.app.radio.*
import com.kuntradio.app.ui.design.DialStation
import com.kuntradio.app.ui.screens.player.DialPending
import org.junit.Assert.*
import org.junit.Test
import com.kuntradio.app.ui.screens.player.tapStation

class ListeningSessionTest {
    @Test fun tapChoosesClosestMarkerAndIgnoresBlankSpace() {
        val list = listOf(DialStation(4, 91.5f), DialStation(2, 91.7f))
        assertEquals(2, tapStation(list, 91.67f, 50f, 20f))
        assertNull(tapStation(list, 92.5f, 50f, 20f))
        assertNull(tapStation(emptyList(), 91.5f, 50f, 20f))
    }

    @Test fun reorderPreservesFrequencyAndTimeout() {
        val target = DialPending(0, 125, 91.1f)
        val changed = listOf(DialStation(0, 88.5f), DialStation(1, 91.1f))
        assertEquals(target.copy(index = 1), target.resolve(changed))
        assertNull(target.resolve(changed.take(1)))
    }

    @Test fun timerCannotStopEarlyOrTwice() {
        val timer = SleepTimer()
        timer.start(15, 10)
        assertEquals(900010L, timer.deadline.value!!)
        assertFalse(timer.consume(900010, 900009))
        assertTrue(timer.consume(900010, 900011))
        assertFalse(timer.consume(900010, 900012))
    }

    @Test fun changedOrCancelledDeadlineCannotFire() {
        val timer = SleepTimer()
        timer.start(15, 0)
        timer.start(30, 0)
        assertFalse(timer.consume(900000, 900001))
        timer.cancel()
        assertFalse(timer.consume(1800000, 1800001))
    }

    @Test fun remainingRoundsUpAndNeverGoesNegative() {
        assertEquals(2L, minutesLeft(60001, 0))
        assertEquals(1L, minutesLeft(60001, 1))
        assertEquals(0L, minutesLeft(60001, 60005))
    }
}
