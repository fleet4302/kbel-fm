package com.kuntradio.app.ui.components

/**
 * Pure rules for the background WebView's life (Ps3WaveBackground), kept free of Android types so the
 * JVM tests can pin them (BackgroundWebViewLifecycleTest).
 */

/** One step of tearing the background WebView down. */
internal enum class WebViewTeardownStep { STOP_LOADING, LOAD_BLANK, DETACH, REMOVE_CHILDREN, DESTROY }

/**
 * The order Android needs: stop the page and swap it for about:blank first (that ends its JS and frees
 * its WebGL context in the renderer), then take the view out of its parent, empty it, and only then call
 * destroy(), which must come after the view has left the view system. With a dead renderer
 * ([rendererAlive] false) nothing is loaded any more: a load would start a new renderer for nothing.
 */
internal fun webViewTeardownPlan(rendererAlive: Boolean): List<WebViewTeardownStep> =
    if (rendererAlive) {
        listOf(
            WebViewTeardownStep.STOP_LOADING,
            WebViewTeardownStep.LOAD_BLANK,
            WebViewTeardownStep.DETACH,
            WebViewTeardownStep.REMOVE_CHILDREN,
            WebViewTeardownStep.DESTROY
        )
    } else {
        listOf(WebViewTeardownStep.DETACH, WebViewTeardownStep.REMOVE_CHILDREN, WebViewTeardownStep.DESTROY)
    }

/** A renderer that died this many times inside [RENDERER_GONE_WINDOW_MS] is not brought back. */
internal const val RENDERER_GONE_MAX_IN_WINDOW = 3
internal const val RENDERER_GONE_WINDOW_MS = 60_000L

/**
 * After the WebView's renderer process died: build a fresh WebView and page (true), or leave the plain
 * background for the rest of this screen's life (false) because it keeps dying (a renderer that crashes
 * on every load must not turn into a crash loop). [goneAtMs] holds the elapsed-realtime moments of every
 * death so far, the latest one included; the window is measured back from that latest one.
 */
internal fun shouldRecreateWebView(goneAtMs: List<Long>): Boolean {
    val latest = goneAtMs.maxOrNull() ?: return true
    val recent = goneAtMs.count { latest - it < RENDERER_GONE_WINDOW_MS }
    return recent < RENDERER_GONE_MAX_IN_WINDOW
}

/**
 * A WebView rebuilt after its renderer died ([generation] > 0) never replays the startup intro: the app's
 * intro has either finished or is ended by its own fallback.
 */
internal fun webViewSkipsIntro(requested: Boolean, generation: Int): Boolean = requested || generation > 0
