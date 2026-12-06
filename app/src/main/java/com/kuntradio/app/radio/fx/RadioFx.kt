package com.kuntradio.app.radio.fx

import android.content.Context
import android.media.AudioAttributes
import android.media.SoundPool
import android.os.SystemClock
import com.kuntradio.app.R
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.withTimeoutOrNull
import java.util.Collections
import kotlin.random.Random

/**
 * Plays the station's own effects: sweepers, tuning static, dial tick, power on/off and the hourly
 * pips. Uses USAGE_MEDIA so every sound follows the media volume (and the AudioFader).
 *
 * All eleven clips are preloaded at construction; a clip that has not finished loading is skipped,
 * never waited for. Nothing plays when the [FxGate] says no. Every public method is safe from any
 * thread and does nothing after [release].
 */
class RadioFx(context: Context) {
    private companion object {
        const val VOL_SWEEPER = 0.55f
        /** v3.6.4: every radio sound effect (static, ticks, sweepers, power blips, pips) is off. */
        const val SOUND_EFFECTS_ENABLED = false
        const val POWER_BLIPS_ENABLED = false
        const val VOL_STATIC = 0.35f
        const val VOL_TICK = 0.5f
        const val VOL_POWER = 0.6f
        const val VOL_PIPS = 0.3f

        /** Clip lengths in ms, measured from res/raw with python `wave` (frames / 22050 Hz). */
        val SWEEPER_MS = longArrayOf(
            1000L, // fx_sweeper_1: 22050 frames
            900L,  // fx_sweeper_2: 19845 frames
            1200L, // fx_sweeper_3: 26460 frames
            1100L, // fx_sweeper_4: 24255 frames
            800L,  // fx_sweeper_5: 17640 frames
            1300L  // fx_sweeper_6: 28665 frames
        )
        const val POWER_ON_MS = 450L // fx_power_on: 9922 frames

        /** SoundPool stream limit (6, so a burst of one-shots does not steal the static loop). */
        const val MAX_STREAMS = 6
        /** The static loop outranks one-shots (priority 1) when SoundPool must steal a stream. */
        const val PRIORITY_STATIC = 2
        /** Remembered one-shot stream ids (more than maxStreams, so stopAll catches every live one). */
        const val TRACKED_STREAMS = 8
    }

    private val lock = Any()
    private val soundPool: SoundPool = SoundPool.Builder()
        .setMaxStreams(MAX_STREAMS)
        .setAudioAttributes(
            AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_MEDIA)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .build()
        )
        .build()

    private val loadedSamples: MutableSet<Int> = Collections.synchronizedSet(HashSet())

    private val sweeperIds: IntArray
    private val staticId: Int
    private val tickId: Int
    private val powerOnId: Int
    private val powerOffId: Int
    private val pipsId: Int

    // Guarded by [lock]
    private val oneShotStreams = ArrayDeque<Int>()
    private var staticStream = 0
    private var staticAmount = 1f
    private var lastSweeper: Int? = null
    private var released = false
    private val random = Random.Default

    /** Bumped by [stopAll]/[release] so a suspended [playSweeper]/[powerOn] returns at once. */
    private val stopGeneration = MutableStateFlow(0)

    init {
        soundPool.setOnLoadCompleteListener { _, sampleId, status ->
            if (status == 0) loadedSamples.add(sampleId)
        }
        val c = context.applicationContext
        sweeperIds = intArrayOf(
            soundPool.load(c, R.raw.fx_sweeper_1, 1),
            soundPool.load(c, R.raw.fx_sweeper_2, 1),
            soundPool.load(c, R.raw.fx_sweeper_3, 1),
            soundPool.load(c, R.raw.fx_sweeper_4, 1),
            soundPool.load(c, R.raw.fx_sweeper_5, 1),
            soundPool.load(c, R.raw.fx_sweeper_6, 1)
        )
        staticId = soundPool.load(c, R.raw.fx_static_loop, 1)
        tickId = soundPool.load(c, R.raw.fx_tick, 1)
        powerOnId = soundPool.load(c, R.raw.fx_power_on, 1)
        powerOffId = soundPool.load(c, R.raw.fx_power_off, 1)
        pipsId = soundPool.load(c, R.raw.fx_pips, 1)
    }

    /**
     * Plays one sweeper (never the same as the last) and suspends for its length.
     * Returns the ms waited, or 0 at once when gated or the clip is not loaded yet.
     * [stopAll] ends the wait early.
     */
    suspend fun playSweeper(gate: FxGate): Long {
        if (!SOUND_EFFECTS_ENABLED || !canPlayFx(gate)) return 0L
        val durationMs: Long
        val generation: Int
        val streamId: Int
        synchronized(lock) {
            if (released) return 0L
            val index = pickSweeper(lastSweeper, random)
            val sampleId = sweeperIds[index - 1]
            if (!isLoaded(sampleId)) return 0L
            streamId = playOneShotLocked(sampleId, VOL_SWEEPER)
            if (streamId == 0) return 0L
            lastSweeper = index
            durationMs = SWEEPER_MS[index - 1]
            generation = stopGeneration.value
        }
        return waitUnlessStopped(durationMs, generation, streamId)
    }

    /** Starts the looping tuning static at the current [setStaticAmount]. No-op if already running. */
    fun startStatic(gate: FxGate) {
        if (!SOUND_EFFECTS_ENABLED || !canPlayFx(gate)) return
        synchronized(lock) {
            if (released || staticStream != 0 || !isLoaded(staticId)) return
            val v = VOL_STATIC * staticAmount
            staticStream = soundPool.play(staticId, v, v, PRIORITY_STATIC, -1, 1f)
        }
    }

    /** 0 = silent, 1 = full static level (0.35). Remembered for the next [startStatic]. */
    fun setStaticAmount(amount: Float) {
        synchronized(lock) {
            if (released) return
            staticAmount = if (amount.isNaN()) 0f else amount.coerceIn(0f, 1f)
            if (staticStream != 0) {
                val v = VOL_STATIC * staticAmount
                soundPool.setVolume(staticStream, v, v)
            }
        }
    }

    fun stopStatic() {
        synchronized(lock) {
            if (released) return
            stopStaticLocked()
        }
    }

    /** Dial tick. */
    fun tick(gate: FxGate) {
        if (!SOUND_EFFECTS_ENABLED || !canPlayFx(gate)) return
        synchronized(lock) {
            if (released || !isLoaded(tickId)) return
            playOneShotLocked(tickId, VOL_TICK)
        }
    }

    /** Power-on blip; suspends for its 0.45 s length (0 wait when gated or not loaded). */
    suspend fun powerOn(gate: FxGate) {
        if (!POWER_BLIPS_ENABLED || !canPlayFx(gate)) return
        val generation: Int
        val streamId: Int
        synchronized(lock) {
            if (released || !isLoaded(powerOnId)) return
            streamId = playOneShotLocked(powerOnId, VOL_POWER)
            if (streamId == 0) return
            generation = stopGeneration.value
        }
        waitUnlessStopped(POWER_ON_MS, generation, streamId)
    }

    /** Power-off blip, fire and forget. */
    fun powerOff(gate: FxGate) {
        if (!POWER_BLIPS_ENABLED || !canPlayFx(gate)) return
        synchronized(lock) {
            if (released || !isLoaded(powerOffId)) return
            playOneShotLocked(powerOffId, VOL_POWER)
        }
    }

    /** Hourly time pips, fire and forget (gated by the hourly setting, not the sweeper one). */
    fun pips(gate: FxGate) {
        if (!SOUND_EFFECTS_ENABLED || !canPip(gate)) return
        synchronized(lock) {
            if (released || !isLoaded(pipsId)) return
            playOneShotLocked(pipsId, VOL_PIPS)
        }
    }

    /** Halts every sound now (static included) and wakes any suspended [playSweeper]/[powerOn]. */
    fun stopAll() {
        synchronized(lock) {
            if (released) return
            stopAllLocked()
        }
    }

    fun release() {
        synchronized(lock) {
            if (released) return
            stopAllLocked()
            released = true
            runCatching { soundPool.release() }
        }
    }

    // ---- internals (call with [lock] held) ----

    private fun isLoaded(sampleId: Int) = sampleId != 0 && loadedSamples.contains(sampleId)

    private fun playOneShotLocked(sampleId: Int, volume: Float): Int {
        val streamId = soundPool.play(sampleId, volume, volume, 1, 0, 1f)
        if (streamId != 0) {
            oneShotStreams.addLast(streamId)
            while (oneShotStreams.size > TRACKED_STREAMS) oneShotStreams.removeFirst()
        }
        return streamId
    }

    private fun stopStaticLocked() {
        if (staticStream != 0) {
            soundPool.stop(staticStream)
            staticStream = 0
        }
    }

    private fun stopAllLocked() {
        stopStaticLocked()
        for (streamId in oneShotStreams) soundPool.stop(streamId)
        oneShotStreams.clear()
        stopGeneration.value = stopGeneration.value + 1
    }

    /**
     * Waits [ms] and returns it; if [stopAll] runs meanwhile, returns early with the ms waited.
     * If the caller is cancelled, [streamId] is stopped before the cancellation is rethrown, so a
     * cancelled handover goes quiet at once.
     */
    private suspend fun waitUnlessStopped(ms: Long, generation: Int, streamId: Int): Long {
        val start = SystemClock.elapsedRealtime()
        val stoppedEarly = try {
            withTimeoutOrNull(ms) { stopGeneration.first { it != generation } }
        } catch (e: CancellationException) {
            synchronized(lock) {
                if (!released) {
                    soundPool.stop(streamId)
                    oneShotStreams.remove(streamId)
                }
            }
            throw e
        }
        return if (stoppedEarly == null) ms
        else (SystemClock.elapsedRealtime() - start).coerceIn(0L, ms)
    }
}
