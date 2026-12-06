package com.kuntradio.app

import com.kuntradio.app.ui.components.RENDERER_GONE_MAX_IN_WINDOW
import com.kuntradio.app.ui.components.RENDERER_GONE_WINDOW_MS
import com.kuntradio.app.ui.components.WebViewTeardownStep.DESTROY
import com.kuntradio.app.ui.components.WebViewTeardownStep.DETACH
import com.kuntradio.app.ui.components.WebViewTeardownStep.LOAD_BLANK
import com.kuntradio.app.ui.components.WebViewTeardownStep.REMOVE_CHILDREN
import com.kuntradio.app.ui.components.WebViewTeardownStep.STOP_LOADING
import com.kuntradio.app.ui.components.shouldRecreateWebView
import com.kuntradio.app.ui.components.webViewSkipsIntro
import com.kuntradio.app.ui.components.webViewTeardownPlan
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** Final review I1 / I2: the background WebView's teardown order and its recovery after a renderer death. */
class BackgroundWebViewLifecycleTest {

    // ---- teardown (I2) ----

    @Test fun liveTeardownBlanksThePageThenDetachesThenDestroys() =
        assertEquals(listOf(STOP_LOADING, LOAD_BLANK, DETACH, REMOVE_CHILDREN, DESTROY), webViewTeardownPlan(rendererAlive = true))

    @Test fun destroyIsAlwaysLastAndComesAfterDetach() {
        for (alive in listOf(true, false)) {
            val plan = webViewTeardownPlan(alive)
            assertEquals(DESTROY, plan.last())
            assertEquals(1, plan.count { it == DESTROY })
            assertTrue(plan.indexOf(DETACH) < plan.indexOf(DESTROY))
            assertTrue(plan.indexOf(REMOVE_CHILDREN) < plan.indexOf(DESTROY))
        }
    }

    @Test fun deadRendererLoadsNothing() {
        val plan = webViewTeardownPlan(rendererAlive = false)
        assertFalse(LOAD_BLANK in plan)
        assertFalse(STOP_LOADING in plan)
        assertEquals(listOf(DETACH, REMOVE_CHILDREN, DESTROY), plan)
    }

    // ---- renderer death (I1) ----

    @Test fun firstDeathIsRecovered() = assertTrue(shouldRecreateWebView(listOf(1_000L)))

    @Test fun noDeathAtAllMeansRecreate() = assertTrue(shouldRecreateWebView(emptyList()))

    @Test fun twoQuickDeathsAreStillRecovered() = assertTrue(shouldRecreateWebView(listOf(1_000L, 5_000L)))

    @Test fun threeDeathsInAMinuteGiveUp() {
        assertEquals(3, RENDERER_GONE_MAX_IN_WINDOW)
        assertFalse(shouldRecreateWebView(listOf(1_000L, 5_000L, 20_000L)))
    }

    @Test fun deathsSpreadOverALongSessionAreAlwaysRecovered() {
        // a background reclaim every ten minutes for hours: each one is a fresh start
        val deaths = (0 until 20).map { it * 600_000L }
        for (n in 1..deaths.size) assertTrue("death $n", shouldRecreateWebView(deaths.take(n)))
    }

    @Test fun windowIsMeasuredBackFromTheLatestDeath() {
        val w = RENDERER_GONE_WINDOW_MS
        assertTrue(shouldRecreateWebView(listOf(0L, w - 1, w)))          // the first fell out of the window
        assertFalse(shouldRecreateWebView(listOf(1L, w - 1, w)))         // all three inside it
    }

    @Test fun orderOfTheListDoesNotMatter() =
        assertFalse(shouldRecreateWebView(listOf(20_000L, 1_000L, 5_000L)))

    @Test fun rebuiltWebViewNeverReplaysTheIntro() {
        assertFalse(webViewSkipsIntro(requested = false, generation = 0))
        assertTrue(webViewSkipsIntro(requested = true, generation = 0))
        assertTrue(webViewSkipsIntro(requested = false, generation = 1))
        assertTrue(webViewSkipsIntro(requested = false, generation = 3))
    }
}
