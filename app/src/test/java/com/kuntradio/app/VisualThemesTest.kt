package com.kuntradio.app

import com.kuntradio.app.data.VisualThemes
import com.kuntradio.app.data.migratedThemeId
import com.kuntradio.app.data.themeMigration
import com.kuntradio.app.radio.RadioMode
import com.kuntradio.app.radio.RadioUiState
import com.kuntradio.app.radio.fx.HANDOVER_PULSE_MAX_AGE_MS
import com.kuntradio.app.radio.fx.handoverPulseDue
import com.kuntradio.app.radio.fx.markHandover
import com.kuntradio.app.ui.components.THEME_ID
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Worlds v2 (v3.6.0): the theme list, the one-time theme migration and the handover pulse. */
class VisualThemesTest {

    private val expectedIds = listOf(
        "lounge_auto", "lounge_dark", "lounge_light", "forest", "coast", "aurora", "christmas", "neon_city", "reef", "orbit", "night_drive"
    )
    private val loungeIds = listOf("lounge_auto", "lounge_dark", "lounge_light")

    // ---- theme list ----

    @Test fun themeIdsAreTheElevenInOrder() = assertEquals(expectedIds, VisualThemes.all.map { it.id })

    @Test fun displayNames() = assertEquals(
        listOf(
            "Lounge Auto", "Lounge Dark", "Lounge Light", "Forest", "Coast", "Aurora", "Christmas", "Neon city", "Reef", "Orbit", "Night drive"
        ),
        VisualThemes.all.map { it.displayName }
    )

    @Test fun removedThemesAreGone() {
        for (gone in listOf("heaven", "hell", "desert", "rooftop", "lounge")) {
            assertFalse(gone, VisualThemes.isKnown(gone))
        }
    }

    @Test fun defaultIsNightDrive() = assertEquals("night_drive", VisualThemes.DEFAULT)

    @Test fun everyIdFitsThePageIdPattern() {
        for (id in VisualThemes.all.map { it.id }) assertTrue(id, THEME_ID.matches(id))
    }

    // ---- migration (pure) ----

    @Test fun loungesSurviveBothMigrationStates() {
        for (id in loungeIds) for (done in listOf(false, true)) {
            val plan = themeMigration(id, done)
            assertEquals(id, plan.theme)
            assertNull(plan.write)
        }
        for (id in listOf("lounge")) assertEquals(id, "night_drive", migratedThemeId(id))
    }

    @Test fun removedThemesMoveToTheDefault() {
        for (gone in listOf("heaven", "hell", "desert", "rooftop")) assertEquals(gone, "night_drive", migratedThemeId(gone))
    }

    @Test fun unknownAndEmptyMoveToTheDefault() {
        assertEquals("night_drive", migratedThemeId("nope"))
        assertEquals("night_drive", migratedThemeId(""))
        assertEquals("night_drive", migratedThemeId("Forest"))
        assertEquals("night_drive", migratedThemeId(null))
    }

    @Test fun validIdsAreKeptUntouched() {
        for (id in expectedIds) assertEquals(id, id, migratedThemeId(id))
    }

    @Test fun migrationIsIdempotent() {
        for (id in expectedIds + listOf("lounge", "heaven", "hell", "desert", "rooftop", "nope", "")) {
            val once = migratedThemeId(id)
            assertEquals(id, once, migratedThemeId(once))
        }
    }

    // ---- migration plan (flagged, run once) ----

    @Test fun planKeepsChosenDarkLounge() {
        val plan = themeMigration(saved = "lounge_dark", alreadyDone = false)
        assertEquals("lounge_dark", plan.theme)
        assertNull(plan.write)
        assertTrue(plan.markDone)
    }

    @Test fun planRewritesRemovedTheme() {
        val plan = themeMigration(saved = "heaven", alreadyDone = false)
        assertEquals("night_drive", plan.theme)
        assertEquals("night_drive", plan.write)
        assertTrue(plan.markDone)
    }

    @Test fun planKeepsValidThemeWithoutWriting() {
        val plan = themeMigration(saved = "forest", alreadyDone = false)
        assertEquals("forest", plan.theme)
        assertNull(plan.write)
        assertTrue(plan.markDone)
    }

    @Test fun newInstallGetsNightDriveAndStoresNothing() {
        val plan = themeMigration(saved = null, alreadyDone = false)
        assertEquals("night_drive", plan.theme)
        assertNull(plan.write)
        assertTrue(plan.markDone)
    }

    @Test fun secondRunChangesNothing() {
        for (saved in listOf("lounge", "heaven", "forest", null, "nope")) {
            val first = themeMigration(saved, alreadyDone = false)
            val stored = first.write ?: saved
            val second = themeMigration(stored, alreadyDone = true)
            assertEquals("$saved", first.theme, second.theme)
            assertNull("$saved", second.write)
            assertFalse("$saved", second.markDone)
        }
    }

    @Test fun afterTheFlagAValidThemeIsReadAsIs() {
        val plan = themeMigration(saved = "night_drive", alreadyDone = true)
        assertEquals("night_drive", plan.theme)
        assertNull(plan.write)
    }

    @Test fun afterTheFlagAStaleValueIsStillReadThroughTheMapping() {
        // Never written by this version; read defensively, not rewritten (the flag is already set).
        val plan = themeMigration(saved = "lounge", alreadyDone = true)
        assertEquals("night_drive", plan.theme)
        assertNull(plan.write)
        assertEquals("night_drive", themeMigration(saved = "hell", alreadyDone = true).theme)
    }

    // ---- handover pulse ----

    @Test fun markHandoverCountsAndStamps() {
        val s = markHandover(RadioUiState(mode = RadioMode.PODCAST), nowMs = 5_000L)
        assertEquals(1, s.handoverCount)
        assertEquals(5_000L, s.handoverAtMs)
        val t = markHandover(s, nowMs = 9_000L)
        assertEquals(2, t.handoverCount)
        assertEquals(9_000L, t.handoverAtMs)
    }

    @Test fun freshHandoverPulsesWhenPageReady() =
        assertTrue(handoverPulseDue(count = 3, lastHandled = 2, atMs = 10_000L, nowMs = 10_050L, pageReady = true))

    @Test fun noPulseWhenPageNotReady() =
        assertFalse(handoverPulseDue(count = 3, lastHandled = 2, atMs = 10_000L, nowMs = 10_050L, pageReady = false))

    @Test fun noPulseForAnAlreadyHandledCount() {
        assertFalse(handoverPulseDue(count = 3, lastHandled = 3, atMs = 10_000L, nowMs = 10_050L, pageReady = true))
        // A new station resets nothing, but a lower count (fresh engine state) never pulses either
        assertFalse(handoverPulseDue(count = 0, lastHandled = 3, atMs = 0L, nowMs = 10_050L, pageReady = true))
    }

    @Test fun staleHandoverDoesNotPulse() {
        // Happened while the app was in the background: by the time the UI sees it, the moment is gone
        assertFalse(
            handoverPulseDue(count = 4, lastHandled = 3, atMs = 10_000L, nowMs = 10_000L + HANDOVER_PULSE_MAX_AGE_MS + 1, pageReady = true)
        )
        assertTrue(
            handoverPulseDue(count = 4, lastHandled = 3, atMs = 10_000L, nowMs = 10_000L + HANDOVER_PULSE_MAX_AGE_MS, pageReady = true)
        )
    }
}
