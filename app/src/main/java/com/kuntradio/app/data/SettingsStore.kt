package com.kuntradio.app.data

import android.content.Context
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

/**
 * Visual and sound preferences (3D world theme, accelerated day/night cycle, startup intro sound
 * and vibration, DJ voice, sweepers and static, hourly time signal).
 *
 * Moved out of AppUpdater in v3.3.1. Uses the same "kunt_fm_prefs" file and keys, so existing
 * choices carry over unchanged.
 */
class SettingsStore(context: Context) {
    companion object {
        private const val PREFS_NAME = "kunt_fm_prefs"
        private const val KEY_THEME = "visual_theme"
        private const val KEY_ACCELERATED_CYCLE = "accelerated_cycle"
        private const val KEY_INTRO_FEEDBACK = "intro_feedback_enabled"
        private const val KEY_DJ_VOICE = "dj_voice_enabled"
        private const val KEY_FX_SWEEPERS = "fx_sweepers_enabled"
        private const val KEY_HOURLY_SIGNAL = "hourly_signal_enabled"
        private const val KEY_NEW_EPISODE_ALERTS = "new_episode_alerts"
        /** One-time Worlds v2 theme migration (v3.6.0), see [themeMigration]. */
        private const val KEY_THEME_MIGRATED_V360 = "visual_theme_migrated_v360"
        const val DEFAULT_THEME = VisualThemes.DEFAULT
    }

    private val prefs = context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    private val _selectedTheme = MutableStateFlow(loadTheme())
    val selectedTheme: StateFlow<String> = _selectedTheme.asStateFlow()

    private val _acceleratedCycle = MutableStateFlow(
        prefs.getBoolean(KEY_ACCELERATED_CYCLE, false)
    )
    val acceleratedCycle: StateFlow<Boolean> = _acceleratedCycle.asStateFlow()

    private val _introFeedbackEnabled = MutableStateFlow(
        prefs.getBoolean(KEY_INTRO_FEEDBACK, true)
    )
    val introFeedbackEnabled: StateFlow<Boolean> = _introFeedbackEnabled.asStateFlow()

    private val _djVoiceEnabled = MutableStateFlow(
        prefs.getBoolean(KEY_DJ_VOICE, true)
    )
    val djVoiceEnabled: StateFlow<Boolean> = _djVoiceEnabled.asStateFlow()

    private val _sweepersEnabled = MutableStateFlow(
        prefs.getBoolean(KEY_FX_SWEEPERS, true)
    )
    val sweepersEnabled: StateFlow<Boolean> = _sweepersEnabled.asStateFlow()

    private val _hourlySignalEnabled = MutableStateFlow(
        prefs.getBoolean(KEY_HOURLY_SIGNAL, true)
    )
    val hourlySignalEnabled: StateFlow<Boolean> = _hourlySignalEnabled.asStateFlow()

    /** "New episode alerts": the hourly background check may post notifications. */
    private val _newEpisodeAlerts = MutableStateFlow(
        prefs.getBoolean(KEY_NEW_EPISODE_ALERTS, true)
    )
    val newEpisodeAlerts: StateFlow<Boolean> = _newEpisodeAlerts.asStateFlow()

    /**
     * The saved theme, through the one-time Worlds v2 migration: `lounge` becomes `lounge_dark`, the
     * removed worlds and unknown ids `lounge_auto`, a current id is kept. Runs where the theme is
     * first read (a small SharedPreferences write, same file); the flag is committed together with
     * the new value, so a kill in between simply runs it again with the same result.
     */
    private fun loadTheme(): String {
        val plan = themeMigration(prefs.getString(KEY_THEME, null), prefs.getBoolean(KEY_THEME_MIGRATED_V360, false))
        if (plan.markDone) {
            val edit = prefs.edit()
            plan.write?.let { edit.putString(KEY_THEME, it) }
            edit.putBoolean(KEY_THEME_MIGRATED_V360, true).apply()
        }
        return plan.theme
    }

    fun saveTheme(themeId: String) {
        prefs.edit().putString(KEY_THEME, themeId).apply()
        _selectedTheme.value = themeId
    }

    fun saveAcceleratedCycle(enabled: Boolean) {
        prefs.edit().putBoolean(KEY_ACCELERATED_CYCLE, enabled).apply()
        _acceleratedCycle.value = enabled
    }

    fun saveIntroFeedbackEnabled(enabled: Boolean) {
        prefs.edit().putBoolean(KEY_INTRO_FEEDBACK, enabled).apply()
        _introFeedbackEnabled.value = enabled
    }

    fun saveDjVoiceEnabled(enabled: Boolean) {
        prefs.edit().putBoolean(KEY_DJ_VOICE, enabled).apply()
        _djVoiceEnabled.value = enabled
    }

    fun saveSweepersEnabled(enabled: Boolean) {
        prefs.edit().putBoolean(KEY_FX_SWEEPERS, enabled).apply()
        _sweepersEnabled.value = enabled
    }

    fun saveHourlySignalEnabled(enabled: Boolean) {
        prefs.edit().putBoolean(KEY_HOURLY_SIGNAL, enabled).apply()
        _hourlySignalEnabled.value = enabled
    }

    fun saveNewEpisodeAlerts(enabled: Boolean) {
        prefs.edit().putBoolean(KEY_NEW_EPISODE_ALERTS, enabled).apply()
        _newEpisodeAlerts.value = enabled
    }
}
