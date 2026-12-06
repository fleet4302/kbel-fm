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
class AudioFader internal constructor(
    private val volume: VolumeControl,
    private val store: FaderStore
) {
    /** STREAM_MUSIC access (seam for JVM tests). */
    interface VolumeControl {
        fun get(): Int
        fun max(): Int
        fun set(volume: Int)
    }

    /** Synchronously persisted int markers (seam for JVM tests). */
    interface FaderStore {
        fun getInt(key: String): Int?
        fun putInt(key: String, value: Int)
        fun remove(key: String)
    }

    constructor(context: Context) : this(
        AudioManagerVolume(context.applicationContext.getSystemService(Context.AUDIO_SERVICE) as AudioManager),
        PrefsFaderStore(context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE))
    )

    companion object {
        private const val PREFS_NAME = "kunt_fm_fader"
        internal const val KEY_PENDING_RESTORE = "pending_restore_volume"
        /** Set while a handover gap has raised the volume back to the user's level. */
        internal const val KEY_GAP_RAISED = "gap_raised_volume"
    }

    @Volatile
    private var savedVolume: Int? = null
        set(value) {
            field = value
            // persisted synchronously so the value survives an immediate process death
            if (value != null) store.putInt(KEY_PENDING_RESTORE, value) else store.remove(KEY_PENDING_RESTORE)
        }

    /**
     * The level [raiseForGap] set, while the gap is open. If the live volume differs when the gap
     * ends, the user changed it during the gap and that level is adopted as the one to restore.
     */
    @Volatile
    private var gapRaisedLevel: Int? = null
        set(value) {
            field = value
            if (value != null) store.putInt(KEY_GAP_RAISED, value) else store.remove(KEY_GAP_RAISED)
        }

    fun currentVolume(): Int = volume.get()

    /** True from [fadeOut] until [fadeIn] completes or [restoreImmediately] (the persisted marker is set). */
    val inTransition: Boolean
        get() = savedVolume != null

    /** The user's own level: the pre-fade volume during a transition, else the live volume. */
    fun userVolume(): Int = savedVolume ?: currentVolume()

    /**
     * Handover gap, with the programme PAUSED: puts the user's own (pre-fade) level back so the app's
     * sweeper and DJ voice are audible. Never above that level. The persisted marker stays set.
     * The volume is written first and the gap marker records the level read back, so a device that
     * caps the write (e.g. a safe-volume limit) is not later mistaken for a user change.
     */
    fun raiseForGap() {
        val level = savedVolume ?: return
        if (level <= 0) return
        setVolumeSilent(level)
        gapRaisedLevel = currentVolume()
    }

    /**
     * The audio route changed under us (headphones unplugged): the system has already switched to
     * the new route's own volume, so the saved level belongs to the old route. Drops the saved level
     * and the gap marker (persisted markers too) WITHOUT writing the volume; a later
     * [restoreImmediately] / [fadeIn] then has nothing to restore. Call on the engine thread before
     * the running action is cancelled.
     */
    fun forgetSavedLevel() {
        gapRaisedLevel = null
        savedVolume = null
    }

    /**
     * End of the gap: media volume back to 0 before the next programme starts, still mid-transition
     * (marker stays set, so [fadeIn] or [restoreImmediately] finishes the job, and a process death
     * here is recovered on next start).
     */
    fun duckForProgramme() {
        closeGap()
        if (savedVolume == null) return
        setVolumeSilent(0)
    }

    /**
     * Called once at process start. Any persisted value is from a previous process that died
     * mid-fade, so restore it and clear the marker.
     */
    fun recoverAfterProcessDeath() {
        val raised = store.getInt(KEY_GAP_RAISED)
        val restore = store.getInt(KEY_PENDING_RESTORE)
        if (raised != null) {
            // Died mid-gap with the volume at the user's level (or one they set during the gap):
            // leave the volume alone, just clear the markers.
            gapRaisedLevel = null
            savedVolume = null
            return
        }
        if (restore == null) return
        savedVolume = null
        if (restore > 0 && currentVolume() < restore) {
            setVolumeSilent(restore)
        }
    }

    /** If the user changed the volume during the gap, adopt that level; the gap is over either way. */
    private fun closeGap() {
        val raised = gapRaisedLevel ?: return
        val live = currentVolume()
        if (live != raised) savedVolume = live
        gapRaisedLevel = null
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
        closeGap()
        val restore = savedVolume ?: return
        setVolumeSilent(restore)
        savedVolume = null
    }

    private fun setVolumeSilent(level: Int) {
        try {
            volume.set(level.coerceIn(0, volume.max()))
        } catch (_: Exception) {
            // Ignore on restricted devices
        }
    }
}

private class AudioManagerVolume(private val audioManager: AudioManager) : AudioFader.VolumeControl {
    override fun get(): Int = audioManager.getStreamVolume(AudioManager.STREAM_MUSIC)
    override fun max(): Int = audioManager.getStreamMaxVolume(AudioManager.STREAM_MUSIC)
    // flags = 0 -> silent, no system volume popup
    override fun set(volume: Int) = audioManager.setStreamVolume(AudioManager.STREAM_MUSIC, volume, 0)
}

private class PrefsFaderStore(private val prefs: android.content.SharedPreferences) : AudioFader.FaderStore {
    override fun getInt(key: String): Int? = if (prefs.contains(key)) prefs.getInt(key, -1) else null
    // commit() (synchronous) so the value survives an immediate process death
    override fun putInt(key: String, value: Int) { prefs.edit().putInt(key, value).commit() }
    override fun remove(key: String) { prefs.edit().remove(key).commit() }
}
