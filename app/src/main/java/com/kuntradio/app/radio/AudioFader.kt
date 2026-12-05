package com.kuntradio.app.radio

import android.content.Context
import android.media.AudioManager
import kotlinx.coroutines.delay
import kotlin.math.abs
import kotlin.math.roundToInt

/**
 * Fades the phone's real STREAM_MUSIC volume for radio-style transitions.
 *
 * The pre-fade volume is persisted to SharedPreferences while a fade is in flight, so if the
 * process dies mid-fade (crash, OOM kill, force-stop) the next app start can put the user's
 * volume back instead of leaving the phone silent. See [recoverAfterProcessDeath].
 */
class AudioFader(context: Context) {
    companion object {
        private const val PREFS_NAME = "kunt_fm_fader"
        private const val KEY_PENDING_RESTORE = "pending_restore_volume"
    }

    private val audioManager = context.applicationContext.getSystemService(Context.AUDIO_SERVICE) as AudioManager
    private val prefs = context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    @Volatile
    private var savedVolume: Int? = null
        set(value) {
            field = value
            // commit() (synchronous) so the value survives an immediate process death
            if (value != null) {
                prefs.edit().putInt(KEY_PENDING_RESTORE, value).commit()
            } else {
                prefs.edit().remove(KEY_PENDING_RESTORE).commit()
            }
        }

    fun currentVolume(): Int = audioManager.getStreamVolume(AudioManager.STREAM_MUSIC)

    /**
     * Called once at process start. Any persisted value is from a previous process that died
     * mid-fade, so restore it and clear the marker.
     */
    fun recoverAfterProcessDeath() {
        if (!prefs.contains(KEY_PENDING_RESTORE)) return
        val restore = prefs.getInt(KEY_PENDING_RESTORE, -1)
        prefs.edit().remove(KEY_PENDING_RESTORE).commit()
        if (restore > 0 && currentVolume() < restore) {
            setVolumeSilent(restore)
        }
    }

    /**
     * Smoothly fades STREAM_MUSIC down to 0 without showing the system volume UI.
     * Returns the original volume so callers can restore it with [fadeIn].
     */
    suspend fun fadeOut(durationMs: Long = 1400L): Int {
        val startVol = savedVolume ?: currentVolume()
        savedVolume = startVol
        if (startVol <= 0) return 0

        val steps = startVol.coerceIn(4, 18)
        val stepDelay = (durationMs / steps).coerceAtLeast(35L)

        for (i in 1..steps) {
            val frac = i.toFloat() / steps.toFloat()
            // Smooth ease-in-out curve
            val eased = frac * frac * (3f - 2f * frac)
            val targetVol = ((1f - eased) * startVol).roundToInt().coerceIn(0, startVol)
            setVolumeSilent(targetVol)
            delay(stepDelay)
        }
        setVolumeSilent(0)
        return startVol
    }

    /**
     * Smoothly fades STREAM_MUSIC up from current volume to [targetVolume] (or savedVolume).
     */
    suspend fun fadeIn(targetVolume: Int? = null, durationMs: Long = 1600L) {
        val dest = (targetVolume ?: savedVolume ?: return).coerceAtLeast(0)
        if (dest <= 0) {
            savedVolume = null
            return
        }

        val startVol = currentVolume().coerceAtMost(dest)
        val diff = abs(dest - startVol)
        if (diff == 0) {
            savedVolume = null
            return
        }

        val steps = diff.coerceIn(4, 18)
        val stepDelay = (durationMs / steps).coerceAtLeast(35L)

        for (i in 1..steps) {
            val frac = i.toFloat() / steps.toFloat()
            // Gentle logarithmic-feel ease-out curve for natural music swell
            val eased = 1f - (1f - frac) * (1f - frac)
            val vol = (startVol + eased * (dest - startVol)).roundToInt().coerceIn(0, dest)
            setVolumeSilent(vol)
            delay(stepDelay)
        }
        setVolumeSilent(dest)
        savedVolume = null
    }

    /**
     * Immediately restores volume if a fade was interrupted (e.g., user hits Stop/Pause, error,
     * or an uncaught crash).
     */
    fun restoreImmediately() {
        val restore = savedVolume ?: return
        setVolumeSilent(restore)
        savedVolume = null
    }

    private fun setVolumeSilent(volume: Int) {
        try {
            val max = audioManager.getStreamMaxVolume(AudioManager.STREAM_MUSIC)
            audioManager.setStreamVolume(
                AudioManager.STREAM_MUSIC,
                volume.coerceIn(0, max),
                0 // flags = 0 -> silent, no system volume popup
            )
        } catch (_: Exception) {
            // Ignore on restricted devices
        }
    }
}
