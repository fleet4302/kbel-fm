package com.kuntradio.app.data

import android.content.Context
import android.util.Log
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

/**
 * Persists [NewEpisodeState] as Gson JSON in its own prefs file. Thin shell: all decisions live in
 * NewEpisodes.kt. Writes from the background check and the UI are serialized by [update].
 *
 * Use one shared instance (app singleton) so the job and the UI share the lock and the flow. The
 * constructor reads the prefs file synchronously (one-time disk load); create it off the main thread
 * where practical.
 */
class NewEpisodeStore(context: Context) {
    companion object {
        private const val PREFS_NAME = "kbel_new_episodes"
        private const val KEY_STATE = "state_json"
        /** Wall-clock ms of the checker's last forced refetch of every followed show. */
        private const val KEY_LAST_FULL_REFETCH = "last_full_refetch_ms"
        private const val TAG = "NewEpisodeStore"
    }

    private val prefs = context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    private val lock = Any()

    private val _state = MutableStateFlow(decodeNewEpisodeState(prefs.getString(KEY_STATE, null)))
    val state: StateFlow<NewEpisodeState> = _state.asStateFlow()

    /**
     * Read-modify-write under a lock; persisted with commit() before the flow is published.
     * [transform] runs while the lock is held: keep it pure (no I/O or network). A failed commit is
     * logged and the new state is still published, so this process does not re-notify the same episodes.
     */
    fun update(transform: (NewEpisodeState) -> NewEpisodeState): NewEpisodeState = synchronized(lock) {
        val next = transform(_state.value)
        if (next != _state.value) {
            if (!prefs.edit().putString(KEY_STATE, encodeNewEpisodeState(next)).commit()) {
                Log.w(TAG, "Saving new-episode state failed; kept in memory only")
            }
            _state.value = next
        }
        next
    }

    /** Wall-clock ms of the last forced full refetch (0 = never). */
    fun lastFullRefetchMs(): Long = prefs.getLong(KEY_LAST_FULL_REFETCH, 0L)

    /** Disk write (commit): call off the main thread. */
    fun saveLastFullRefetchMs(ms: Long) {
        if (!prefs.edit().putLong(KEY_LAST_FULL_REFETCH, ms).commit()) Log.w(TAG, "Saving full-refetch time failed")
    }

    fun clear() = synchronized(lock) {
        if (!prefs.edit().remove(KEY_STATE).remove(KEY_LAST_FULL_REFETCH).commit()) Log.w(TAG, "Clearing new-episode state failed")
        _state.value = NewEpisodeState()
    }
}
