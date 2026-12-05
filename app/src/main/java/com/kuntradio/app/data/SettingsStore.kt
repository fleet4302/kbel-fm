package com.kuntradio.app.data

import android.content.Context
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

/**
 * Visual preferences (3D world theme, accelerated day/night cycle, startup intro sound and
 * vibration).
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
        const val DEFAULT_THEME = "forest"
    }

    private val prefs = context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    private val _selectedTheme = MutableStateFlow(
        prefs.getString(KEY_THEME, DEFAULT_THEME) ?: DEFAULT_THEME
    )
    val selectedTheme: StateFlow<String> = _selectedTheme.asStateFlow()

    private val _acceleratedCycle = MutableStateFlow(
        prefs.getBoolean(KEY_ACCELERATED_CYCLE, false)
    )
    val acceleratedCycle: StateFlow<Boolean> = _acceleratedCycle.asStateFlow()

    private val _introFeedbackEnabled = MutableStateFlow(
        prefs.getBoolean(KEY_INTRO_FEEDBACK, true)
    )
    val introFeedbackEnabled: StateFlow<Boolean> = _introFeedbackEnabled.asStateFlow()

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
}
