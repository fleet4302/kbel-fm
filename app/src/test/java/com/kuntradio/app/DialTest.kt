package com.kuntradio.app

import com.kuntradio.app.ui.design.DialStation
import com.kuntradio.app.ui.design.dialStations
import com.kuntradio.app.ui.design.nearestStation
import com.kuntradio.app.ui.design.parseFrequency
import com.kuntradio.app.ui.design.scanOrder
import com.kuntradio.app.ui.design.stepReadout
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** JVM unit tests for the pure frequency-dial logic. */
class DialTest {

    @Test fun parseFrequencyReadsLabel() = assertEquals(88.5f, parseFrequency("88.5 FM")!!, 0.0001f)
    @Test fun parseFrequencyRejectsNoNumber() = assertNull(parseFrequency("FM"))
    @Test fun parseFrequencyRejectsEmpty() = assertNull(parseFrequency(""))

    @Test fun dialStationsSortedAndDropsBadLabels() {
        val s = dialStations(listOf("92.1 FM", "88.5 FM", "bad"))
        assertEquals(listOf(1, 0), s.map { it.index })
        assertEquals(listOf(88.5f, 92.1f), s.map { it.frequency })
    }

    private val two = listOf(DialStation(0, 88.5f), DialStation(1, 92.1f))

    @Test fun nearestPicksLower() = assertEquals(0, nearestStation(two, 90.2f)!!.index)
    @Test fun nearestPicksUpper() = assertEquals(1, nearestStation(two, 90.4f)!!.index)
    @Test fun nearestEmptyIsNull() = assertNull(nearestStation(emptyList(), 90.0f))
    @Test fun nearestTieGoesToLowerFrequency() {
        val tie = listOf(DialStation(7, 90.5f), DialStation(3, 88.5f))
        assertEquals(3, nearestStation(tie, 89.5f)!!.index)
    }

    @Test fun nearestTiePrefersTheGivenIndex() {
        val same = listOf(DialStation(0, 90.1f), DialStation(1, 90.1f))
        assertEquals(1, nearestStation(same, 90.1f, preferIndex = 1)!!.index)
        assertEquals(0, nearestStation(same, 90.1f)!!.index)
        val tie = listOf(DialStation(7, 90.5f), DialStation(3, 88.5f))
        assertEquals(7, nearestStation(tie, 89.5f, preferIndex = 7)!!.index)
    }

    @Test fun stepReadoutRoundsToOddTenth() {
        assertEquals("88.5", stepReadout(88.44f))
        assertEquals("90.1", stepReadout(90.0f))
        assertEquals("88.7", stepReadout(88.6f))
        assertEquals("88.5", stepReadout(88.5f))
        assertEquals("107.7", stepReadout(107.7f))
    }

    private val dial = listOf(DialStation(1, 88.5f), DialStation(0, 92.1f), DialStation(2, 99.9f))

    @Test fun scanOrderOneLapEndingOnStart() = assertEquals(listOf(2, 1, 0), scanOrder(dial, 0))
    @Test fun scanOrderFromFirst() = assertEquals(listOf(0, 2, 1), scanOrder(dial, 1))
    @Test fun scanOrderFromLastWraps() = assertEquals(listOf(1, 0, 2), scanOrder(dial, 2))
    @Test fun scanOrderSingle() = assertEquals(listOf(5), scanOrder(listOf(DialStation(5, 90.1f)), 5))
    @Test fun scanOrderEmpty() = assertEquals(emptyList<Int>(), scanOrder(emptyList(), 0))
    @Test fun scanOrderUnknownStartVisitsAllFromFirst() = assertEquals(listOf(1, 0, 2), scanOrder(dial, 9))
}
