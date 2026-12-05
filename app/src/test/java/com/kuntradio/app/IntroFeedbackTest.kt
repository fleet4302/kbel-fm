package com.kuntradio.app

import android.media.AudioManager
import com.kuntradio.app.ui.intro.IntroAction
import com.kuntradio.app.ui.intro.introActionFor
import com.kuntradio.app.ui.intro.shouldPlayIntroSound
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** JVM unit tests for the pure startup-intro feedback logic (sound gating and cue mapping). */
class IntroFeedbackTest {

    // ---- Sound gating ----

    @Test
    fun soundPlaysWhenEnabledRingerNormalRadioIdleFirstLaunch() {
        assertTrue(shouldPlayIntroSound(true, AudioManager.RINGER_MODE_NORMAL, false, false))
    }

    @Test
    fun noSoundWhenSettingOff() {
        assertFalse(shouldPlayIntroSound(false, AudioManager.RINGER_MODE_NORMAL, false, false))
    }

    @Test
    fun noSoundWhenRingerSilent() {
        assertFalse(shouldPlayIntroSound(true, AudioManager.RINGER_MODE_SILENT, false, false))
    }

    @Test
    fun noSoundWhenRingerVibrate() {
        assertFalse(shouldPlayIntroSound(true, AudioManager.RINGER_MODE_VIBRATE, false, false))
    }

    @Test
    fun noSoundWhenRadioAlreadyPlaying() {
        assertFalse(shouldPlayIntroSound(true, AudioManager.RINGER_MODE_NORMAL, true, false))
    }

    @Test
    fun noSoundOnActivityRecreation() {
        assertFalse(shouldPlayIntroSound(true, AudioManager.RINGER_MODE_NORMAL, false, true))
    }

    // ---- Cue mapping ----

    @Test
    fun displayCueStartsHiss() {
        assertEquals(IntroAction.START_HISS, introActionFor("display"))
    }

    @Test
    fun letterCuesTick() {
        assertEquals(IntroAction.TICK, introActionFor("letter0"))
        assertEquals(IntroAction.TICK, introActionFor("letter5"))
    }

    @Test
    fun tunedCuePlaysTuned() {
        assertEquals(IntroAction.TUNED, introActionFor("tuned"))
    }

    @Test
    fun handoffCueEndsIntro() {
        assertEquals(IntroAction.END_INTRO, introActionFor("handoff"))
    }

    @Test
    fun otherCuesDoNothing() {
        assertEquals(IntroAction.NONE, introActionFor("done"))
        assertEquals(IntroAction.NONE, introActionFor(""))
        assertEquals(IntroAction.NONE, introActionFor("letter9x"))
    }
}
