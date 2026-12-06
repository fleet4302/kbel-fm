package com.kuntradio.app

import com.kuntradio.app.ui.screens.settings.ThemeColumns
import com.kuntradio.app.ui.screens.settings.ThemeTiles
import com.kuntradio.app.data.VisualThemes
import com.kuntradio.app.ui.screens.settings.acceleratedCycleFor
import com.kuntradio.app.ui.screens.settings.advancedStartsExpanded
import com.kuntradio.app.ui.screens.settings.followRealTime
import com.kuntradio.app.ui.screens.settings.lastRadioError
import com.kuntradio.app.ui.screens.settings.radioSoundsMutedHint
import android.media.AudioManager
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** JVM tests for the Settings screen's pure logic. */
class SettingsLogicTest {

    // Stored flag = "accelerated cycle"; the switch reads "Follow the real time of day".
    @Test fun acceleratedOffMeansFollowingRealTime() = assertTrue(followRealTime(acceleratedCycle = false))
    @Test fun acceleratedOnMeansNotFollowing() = assertFalse(followRealTime(acceleratedCycle = true))
    @Test fun switchOnStoresNotAccelerated() = assertFalse(acceleratedCycleFor(follow = true))
    @Test fun switchOffStoresAccelerated() = assertTrue(acceleratedCycleFor(follow = false))

    @Test fun mappingRoundTrips() {
        for (stored in listOf(true, false)) assertEquals(stored, acceleratedCycleFor(followRealTime(stored)))
    }

    @Test fun defaultStoredValueShowsSwitchOn() {
        // SettingsStore defaults KEY_ACCELERATED_CYCLE to false -> the switch is on by default.
        assertTrue(followRealTime(false))
    }

    @Test fun advancedExpandedOnFirstRun() = assertTrue(advancedStartsExpanded(""))
    @Test fun advancedExpandedForBlankId() = assertTrue(advancedStartsExpanded("   "))
    @Test fun advancedCollapsedWithClientId() = assertFalse(advancedStartsExpanded("abc123"))

    @Test fun themeTilesAreTheElevenStoredIdsInOrder() = assertEquals(
        listOf(
            "lounge_auto", "lounge_dark", "lounge_light", "forest", "coast", "aurora",
            "christmas", "neon_city", "reef", "orbit", "night_drive"
        ),
        ThemeTiles.map { it.id }
    )

    @Test fun themeTileNamesAreTheDisplayNames() {
        assertEquals(VisualThemes.all.map { it.displayName }, ThemeTiles.map { it.name })
        assertEquals("Lounge (auto)", ThemeTiles.first().name)
        assertEquals("Night drive", ThemeTiles.last().name)
    }

    @Test fun themeGridIsThreeAcrossWithAShortLastRow() {
        assertEquals(3, ThemeColumns)
        assertEquals(listOf(3, 3, 3, 2), ThemeTiles.chunked(ThemeColumns).map { it.size })
    }

    @Test fun liveErrorWins() = assertEquals(
        "Spotify app not reachable",
        lastRadioError("  Spotify app not reachable ", "12:00:00.000 | ERROR: older")
    )

    @Test fun lastLoggedErrorWhenNoLiveOne() = assertEquals(
        "12:05:09 · Playlist empty",
        lastRadioError(
            null,
            "12:00:00.000 | App started\n12:01:00.000 | ERROR: first\n12:05:09.123 | ERROR: Playlist empty\n12:06:00.000 | Resumed"
        )
    )

    @Test fun blankLiveErrorFallsBackToLog() = assertEquals(
        "12:01:00 · first",
        lastRadioError("  ", "12:01:00.000 | ERROR: first")
    )

    @Test fun noErrorAnywhere() = assertNull(lastRadioError(null, "12:00:00.000 | App started\n12:00:01.000 | Resumed"))
    @Test fun emptyLog() = assertNull(lastRadioError(null, ""))
    @Test fun emptyErrorMessageIgnored() = assertNull(lastRadioError(null, "12:00:00.000 | ERROR: "))

    // ---- F3: why radio sounds are muted ----

    @Test fun noHintWhenRingerNormalAndVolumeUp() =
        assertNull(radioSoundsMutedHint(AudioManager.RINGER_MODE_NORMAL, mediaVolume = 7))

    @Test fun silentRingerHint() = assertEquals(
        "Phone is on silent — radio sounds are muted",
        radioSoundsMutedHint(AudioManager.RINGER_MODE_SILENT, mediaVolume = 7)
    )

    @Test fun vibrateCountsAsSilent() = assertEquals(
        "Phone is on silent — radio sounds are muted",
        radioSoundsMutedHint(AudioManager.RINGER_MODE_VIBRATE, mediaVolume = 7)
    )

    @Test fun mediaVolumeZeroHint() = assertEquals(
        "Media volume is at zero — radio sounds are muted",
        radioSoundsMutedHint(AudioManager.RINGER_MODE_NORMAL, mediaVolume = 0)
    )

    @Test fun bothMutedShowsTheRingerLineOnly() = assertEquals(
        "Phone is on silent — radio sounds are muted",
        radioSoundsMutedHint(AudioManager.RINGER_MODE_SILENT, mediaVolume = 0)
    )
}
