package com.kuntradio.app.ui.intro

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioManager
import android.media.SoundPool
import android.view.HapticFeedbackConstants
import android.view.View
import com.kuntradio.app.R
import java.util.Collections

/**
 * Startup intro sound gate. Pure logic (no Android calls) so it runs in JVM unit tests.
 * Sound plays only on a first launch, with the setting on, the ringer on normal and the radio
 * not already playing.
 */
fun shouldPlayIntroSound(
    enabled: Boolean,
    ringerMode: Int,
    radioActive: Boolean,
    isRecreation: Boolean
): Boolean = enabled &&
    ringerMode == AudioManager.RINGER_MODE_NORMAL &&
    !radioActive &&
    !isRecreation

/** What the Android side does when the web scene reaches an intro cue. */
enum class IntroAction { START_HISS, TICK, TUNED, END_INTRO, NONE }

private val LETTER_CUE = Regex("^letter[0-5]$")

/** Maps a cue name from window.KuntIntro.onCue to its action. Pure logic (JVM-testable). */
fun introActionFor(cue: String): IntroAction = when {
    cue == "display" -> IntroAction.START_HISS
    LETTER_CUE.matches(cue) -> IntroAction.TICK
    cue == "tuned" -> IntroAction.TUNED
    cue == "handoff" -> IntroAction.END_INTRO
    else -> IntroAction.NONE
}

/**
 * Plays the intro sounds (radio hiss, letter ticks, tuned chime) and haptics for intro cues.
 * The three clips are preloaded at construction; a clip that has not finished loading is
 * simply skipped. Call from the main thread.
 */
class IntroFeedback(context: Context) {
    private val soundPool: SoundPool = SoundPool.Builder()
        .setMaxStreams(3)
        .setAudioAttributes(
            AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_ASSISTANCE_SONIFICATION)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .build()
        )
        .build()

    private val loadedSamples: MutableSet<Int> = Collections.synchronizedSet(HashSet())
    private val activeStreams = ArrayList<Int>()
    private var stopped = false
    private var released = false

    private val hissId: Int
    private val tickId: Int
    private val tunedId: Int

    init {
        soundPool.setOnLoadCompleteListener { _, sampleId, status ->
            if (status == 0) loadedSamples.add(sampleId)
        }
        val appContext = context.applicationContext
        hissId = soundPool.load(appContext, R.raw.intro_hiss, 1)
        tickId = soundPool.load(appContext, R.raw.intro_tick, 1)
        tunedId = soundPool.load(appContext, R.raw.intro_tuned, 1)
    }

    /**
     * Sound only when [soundOn]; haptics always (the caller only calls this with the setting on).
     * Ignored after [stop] or [release].
     */
    fun handle(action: IntroAction, soundOn: Boolean, view: View) {
        if (stopped || released) return
        when (action) {
            IntroAction.START_HISS -> {
                if (soundOn) play(hissId, 0.25f)
            }
            IntroAction.TICK -> {
                view.performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK)
                if (soundOn) play(tickId, 0.5f)
            }
            IntroAction.TUNED -> {
                view.performHapticFeedback(HapticFeedbackConstants.CONTEXT_CLICK)
                if (soundOn) play(tunedId, 0.6f)
            }
            IntroAction.END_INTRO, IntroAction.NONE -> Unit
        }
    }

    /** Halts every playing intro sound; later [handle] calls do nothing. */
    fun stop() {
        stopped = true
        if (released) return
        for (streamId in activeStreams) soundPool.stop(streamId)
        activeStreams.clear()
    }

    fun release() {
        if (released) return
        stop()
        released = true
        soundPool.release()
    }

    private fun play(sampleId: Int, volume: Float) {
        if (sampleId == 0 || !loadedSamples.contains(sampleId)) return
        val streamId = soundPool.play(sampleId, volume, volume, 1, 0, 1f)
        if (streamId != 0) activeStreams.add(streamId)
    }
}
