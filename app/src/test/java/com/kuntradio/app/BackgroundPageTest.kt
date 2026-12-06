package com.kuntradio.app

import com.kuntradio.app.data.VisualThemes
import com.kuntradio.app.ui.components.HANDOVER_PULSE_JS
import com.kuntradio.app.ui.components.backgroundPageUrl
import com.kuntradio.app.ui.components.systemDarkJs
import org.junit.Assert.assertEquals
import org.junit.Test

/** v3.5.1 F1 / v3.6.0: the background page's first URL carries the saved theme and the system dark mode. */
class BackgroundPageTest {
    private val page = "file:///android_asset/xmb_bg.html"

    @Test fun themeIsInTheFirstUrl() =
        assertEquals("$page?theme=forest&dark=1", backgroundPageUrl("forest", systemDark = true, skipIntro = false))

    @Test fun themeDarkAndSkipIntroTogether() =
        assertEquals("$page?theme=coast&dark=0&skipIntro=1", backgroundPageUrl("coast", systemDark = false, skipIntro = true))

    // Review I6: ids with an underscore must reach the first URL, or the page builds a second world at startup.
    @Test fun underscoreIdsReachTheFirstUrl() {
        for (id in listOf("lounge_auto", "lounge_dark", "lounge_light", "neon_city", "night_drive")) {
            assertEquals("$page?theme=$id&dark=1", backgroundPageUrl(id, systemDark = true, skipIntro = false))
        }
    }

    @Test fun everyThemeReachesTheFirstUrl() {
        for (id in VisualThemes.all.map { it.id }) {
            assertEquals("$page?theme=$id&dark=0", backgroundPageUrl(id, systemDark = false, skipIntro = false))
        }
    }

    @Test fun oddIdIsLeftOutButDarkStays() {
        assertEquals("$page?dark=1", backgroundPageUrl("hell&x=1", systemDark = true, skipIntro = false))
        assertEquals("$page?dark=0&skipIntro=1", backgroundPageUrl("", systemDark = false, skipIntro = true))
        assertEquals("$page?dark=1", backgroundPageUrl("Lounge_Dark", systemDark = true, skipIntro = false))
        assertEquals("$page?dark=1", backgroundPageUrl("lounge-dark", systemDark = true, skipIntro = false))
        assertEquals("$page?dark=1", backgroundPageUrl("a_very_long_theme_id", systemDark = true, skipIntro = false))
        assertEquals("$page?dark=1", backgroundPageUrl("neon_city'", systemDark = true, skipIntro = false))
    }

    @Test fun systemDarkScript() {
        assertEquals("window.setSystemDark && window.setSystemDark(true);", systemDarkJs(true))
        assertEquals("window.setSystemDark && window.setSystemDark(false);", systemDarkJs(false))
    }

    @Test fun handoverPulseScriptIsGuarded() =
        assertEquals("window.handoverPulse && window.handoverPulse();", HANDOVER_PULSE_JS)
}
