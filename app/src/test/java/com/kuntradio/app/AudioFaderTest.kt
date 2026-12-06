package com.kuntradio.app

import com.kuntradio.app.radio.AudioFader
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** AudioFader's handover-gap volume rules (fix round 1, C1), on fake volume + marker store. */
class AudioFaderTest {

    /** [clampAt] models a device that caps a write (e.g. a headphone safe-volume limit). */
    private class FakeVolume(var level: Int, val maxLevel: Int = 15, val clampAt: Int = Int.MAX_VALUE) : AudioFader.VolumeControl {
        val writes = mutableListOf<Int>()
        override fun get(): Int = level
        override fun max(): Int = maxLevel
        override fun set(volume: Int) { level = minOf(volume, clampAt); writes += volume }
    }

    private class FakeStore : AudioFader.FaderStore {
        val map = HashMap<String, Int>()
        override fun getInt(key: String): Int? = map[key]
        override fun putInt(key: String, value: Int) { map[key] = value }
        override fun remove(key: String) { map.remove(key) }
    }

    private fun fader(level: Int = 12): Triple<AudioFader, FakeVolume, FakeStore> {
        val v = FakeVolume(level)
        val s = FakeStore()
        return Triple(AudioFader(v, s), v, s)
    }

    @Test
    fun gapUnchanged_fadesBackToPreFadeLevel() = runBlocking {
        val (f, v, s) = fader(12)
        assertEquals(12, f.fadeOut(100))
        assertEquals(0, v.level)
        f.raiseForGap()
        assertEquals(12, v.level)
        assertEquals(12, s.map["gap_raised_volume"])
        f.duckForProgramme()
        assertEquals(0, v.level)
        assertFalse(s.map.containsKey("gap_raised_volume"))
        assertEquals(12, s.map["pending_restore_volume"])
        f.fadeIn(durationMs = 100)
        assertEquals(12, v.level)
        assertTrue(s.map.isEmpty())
        assertTrue(v.writes.all { it in 0..12 })
    }

    @Test
    fun userLowersDuringGap_levelAdopted() = runBlocking {
        val (f, v, s) = fader(12)
        f.fadeOut(100)
        f.raiseForGap()
        v.level = 3 // hardware volume-down during the sweeper
        val writesBefore = v.writes.size
        f.duckForProgramme()
        assertEquals(0, v.level)
        assertEquals(3, s.map["pending_restore_volume"])
        f.fadeIn(durationMs = 100)
        assertEquals(3, v.level)
        assertTrue(v.writes.drop(writesBefore).all { it <= 3 })
        assertTrue(s.map.isEmpty())
    }

    @Test
    fun userMutesDuringGap_staysMutedThroughFadeIn() = runBlocking {
        val (f, v, s) = fader(12)
        f.fadeOut(100)
        f.raiseForGap()
        v.level = 0
        val writesBefore = v.writes.size
        f.duckForProgramme()
        f.fadeIn(durationMs = 100)
        assertEquals(0, v.level)
        assertTrue(v.writes.drop(writesBefore).all { it == 0 })
        assertTrue(s.map.isEmpty())
    }

    @Test
    fun cancelledMidGap_restoreKeepsUsersNewLevel() = runBlocking {
        val (f, v, s) = fader(12)
        f.fadeOut(100)
        f.raiseForGap()
        v.level = 5
        f.restoreImmediately()
        assertEquals(5, v.level)
        assertTrue(s.map.isEmpty())
    }

    @Test
    fun cancelledMidGap_unchanged_restoresPreFade() = runBlocking {
        val (f, v, _) = fader(12)
        f.fadeOut(100)
        f.raiseForGap()
        f.restoreImmediately()
        assertEquals(12, v.level)
    }

    @Test
    fun recovery_withRaisedFlag_leavesVolumeAlone() {
        val v = FakeVolume(3)
        val s = FakeStore().apply { map["pending_restore_volume"] = 12; map["gap_raised_volume"] = 12 }
        AudioFader(v, s).recoverAfterProcessDeath()
        assertEquals(3, v.level)
        assertTrue(v.writes.isEmpty())
        assertTrue(s.map.isEmpty())
    }

    @Test
    fun recovery_midFade_restoresSavedLevel() {
        val v = FakeVolume(0)
        val s = FakeStore().apply { map["pending_restore_volume"] = 12 }
        AudioFader(v, s).recoverAfterProcessDeath()
        assertEquals(12, v.level)
        assertTrue(s.map.isEmpty())
    }

    @Test
    fun recovery_afterDuck_restoresAdoptedLevel() = runBlocking {
        val (f, v, s) = fader(12)
        f.fadeOut(100)
        f.raiseForGap()
        v.level = 4
        f.duckForProgramme()
        // process dies here; next start:
        val v2 = FakeVolume(v.level)
        AudioFader(v2, s).recoverAfterProcessDeath()
        assertEquals(4, v2.level)
    }

    // ---- M1: raiseForGap sets the volume first, then persists the level read back ----

    @Test
    fun raiseForGap_persistsTheLevelActuallySet() = runBlocking {
        val v = FakeVolume(12, clampAt = 10)
        v.level = 12
        val s = FakeStore()
        val f = AudioFader(v, s)
        f.fadeOut(100)
        f.raiseForGap()
        assertEquals(10, v.level)
        assertEquals(10, s.map["gap_raised_volume"])
        // The user did not touch the volume, so the gap's end must not adopt the clamped level.
        f.duckForProgramme()
        assertEquals(12, s.map["pending_restore_volume"])
    }

    @Test
    fun raiseForGap_writesVolumeBeforeMarker() = runBlocking {
        val v = FakeVolume(12)
        var levelWhenMarked: Int? = null
        val s = object : AudioFader.FaderStore {
            val map = HashMap<String, Int>()
            override fun getInt(key: String): Int? = map[key]
            override fun putInt(key: String, value: Int) {
                if (key == "gap_raised_volume") levelWhenMarked = v.level
                map[key] = value
            }
            override fun remove(key: String) { map.remove(key) }
        }
        val f = AudioFader(v, s)
        f.fadeOut(100)
        f.raiseForGap()
        assertEquals(12, levelWhenMarked)
    }

    // ---- F5: headphones unplugged — drop the saved level without writing it ----

    @Test
    fun forgetSavedLevel_midFade_writesNothingAndClearsMarkers() = runBlocking {
        val (f, v, s) = fader(12)
        f.fadeOut(100)
        val writesBefore = v.writes.size
        f.forgetSavedLevel()
        assertFalse(f.inTransition)
        assertTrue(s.map.isEmpty())
        // The cancelled handover's finally and any later fade-in must not write the old level.
        f.restoreImmediately()
        f.fadeIn(durationMs = 100)
        f.duckForProgramme()
        f.raiseForGap()
        assertEquals(writesBefore, v.writes.size)
        assertEquals(0, v.level)
    }

    @Test
    fun forgetSavedLevel_midGap_writesNothingAndClearsMarkers() = runBlocking {
        val (f, v, s) = fader(12)
        f.fadeOut(100)
        f.raiseForGap()
        v.level = 6 // the system switched to the speaker's own level
        val writesBefore = v.writes.size
        f.forgetSavedLevel()
        f.restoreImmediately()
        assertEquals(writesBefore, v.writes.size)
        assertEquals(6, v.level)
        assertTrue(s.map.isEmpty())
        assertEquals(6, f.userVolume())
    }

    @Test
    fun forgetSavedLevel_whenIdle_isANoOp() {
        val (f, v, s) = fader(9)
        f.forgetSavedLevel()
        assertTrue(v.writes.isEmpty())
        assertTrue(s.map.isEmpty())
        assertEquals(9, v.level)
    }
}
