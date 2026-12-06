package com.kuntradio.app.radio.fx

import android.content.Context
import android.media.AudioManager
import com.kuntradio.app.data.SettingsStore

/**
 * The radio engine's view of the sound layer: a narrow seam so the engine never touches SoundPool,
 * TextToSpeech, the ringer or the settings directly.
 */
interface EngineFx {
    /** The gate for [userVolume], which must be the user's own level (pre-fade during a transition). */
    fun gate(userVolume: Int): FxGate
    /** Sweeper + DJ voice for one handover, gated by [gate]. */
    fun handoverFx(gate: FxGate): HandoverFx
    /** Sign-on blip; suspends for its 0.45 s length (returns at once when gated). */
    suspend fun powerOn(gate: FxGate)
    /** Sign-off blip, fire and forget. */
    fun powerOff(gate: FxGate)
    /** Hourly pips, fire and forget. */
    fun pips(gate: FxGate)
    /** Silences every app sound and the DJ voice now. */
    fun stopAll()
}

/** Longest DJ speech in a gap (the brief's "about 4 s"). */
const val SPEECH_MAX_MS = 4_300L

/** [EngineFx] on the app singletons. */
class AppEngineFx(
    context: Context,
    private val radioFx: RadioFx,
    private val djVoice: DjVoice,
    private val settings: SettingsStore
) : EngineFx {
    private val audioManager = context.applicationContext.getSystemService(Context.AUDIO_SERVICE) as AudioManager

    private fun ringerMode(): Int =
        runCatching { audioManager.ringerMode }.getOrDefault(AudioManager.RINGER_MODE_SILENT)

    override fun gate(userVolume: Int): FxGate = handoverGate(
        preFadeVolume = userVolume,
        ringerMode = ringerMode(),
        sweepersOn = settings.sweepersEnabled.value,
        voiceOn = settings.djVoiceEnabled.value,
        hourlyOn = settings.hourlySignalEnabled.value
    )

    override fun handoverFx(gate: FxGate): HandoverFx = object : HandoverFx {
        override suspend fun sweeper(): Long = radioFx.playSweeper(gate)
        // 300 ms readiness + 4.3 s speech + the longest sweeper (1.3 s) stays inside the 6 s gap cap
        override suspend fun speak(lines: List<String>): Boolean =
            if (canSpeak(gate)) djVoice.speak(lines, readyTimeoutMs = 300L, maxMs = SPEECH_MAX_MS) else false
        override fun stopAll() = this@AppEngineFx.stopAll()
    }

    override suspend fun powerOn(gate: FxGate) = radioFx.powerOn(gate)
    override fun powerOff(gate: FxGate) = radioFx.powerOff(gate)
    override fun pips(gate: FxGate) = radioFx.pips(gate)

    override fun stopAll() {
        radioFx.stopAll()
        djVoice.stop()
    }
}
