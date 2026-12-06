package com.kuntradio.app.ui.components

import android.annotation.SuppressLint
import android.graphics.Color
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.view.ViewGroup
import android.webkit.JavascriptInterface
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.viewinterop.AndroidView
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.currentStateAsState
import com.kuntradio.app.data.VisualThemes
import com.kuntradio.app.radio.RadioMode
import com.kuntradio.app.radio.fx.handoverPulseDue
import com.kuntradio.app.util.CrashReporter

/** Cue names from the web scene are short lowercase tokens (display, letter0…letter5, tuned, handoff, done). */
private val INTRO_CUE_NAME = Regex("^[a-z0-9]{1,12}$")

/**
 * JS bridge exposed to xmb_bg.html as `window.KuntIntro`. The page calls onCue(name) on a WebView
 * binder thread; the name is validated and handed to the main thread. Internal (public in
 * bytecode) rather than private, since the WebView calls onCue from outside this package.
 */
internal class KuntIntroBridge(private val deliverCue: (String) -> Unit) {
    private val mainHandler = Handler(Looper.getMainLooper())

    // Nullable so a JS call with undefined/null is ignored instead of throwing on the binder thread.
    @JavascriptInterface
    fun onCue(name: String?) {
        if (name == null || !INTRO_CUE_NAME.matches(name)) return
        mainHandler.post { deliverCue(name) }
    }
}

/** The page's background colour: what shows while there is no WebView (renderer gone, see below). */
private const val BACKGROUND_ARGB = 0xFF050507

/** View tags the teardown reads: the renderer died (load nothing more), or the view is already destroyed. */
private const val TAG_RENDERER_GONE = "kbel.webview.rendererGone"
private const val TAG_DESTROYED = "kbel.webview.destroyed"

/**
 * Tears a background WebView down (webViewTeardownPlan), once, on the main thread. Called when the
 * WebView leaves composition (the Activity is destroyed on rotation or a dark-mode switch, or the screen
 * goes away), and at once when its renderer died. Without it the old page, with its WebGL context and
 * render targets, stays alive in the renderer until the Java side is garbage collected.
 */
internal fun tearDownWebView(wv: WebView) {
    if (Looper.myLooper() != Looper.getMainLooper()) {
        Handler(Looper.getMainLooper()).post { tearDownWebView(wv) }
        return
    }
    if (wv.tag == TAG_DESTROYED) return
    val rendererAlive = wv.tag != TAG_RENDERER_GONE
    wv.tag = TAG_DESTROYED
    for (step in webViewTeardownPlan(rendererAlive)) {
        // each step on its own: a failing one (a renderer that just died) must not keep the rest from running
        runCatching {
            when (step) {
                WebViewTeardownStep.STOP_LOADING -> wv.stopLoading()
                WebViewTeardownStep.LOAD_BLANK -> wv.loadUrl("about:blank")
                WebViewTeardownStep.DETACH -> (wv.parent as? ViewGroup)?.removeView(wv)
                WebViewTeardownStep.REMOVE_CHILDREN -> wv.removeAllViews()
                WebViewTeardownStep.DESTROY -> wv.destroy()
            }
        }
    }
}

@SuppressLint("SetJavaScriptEnabled")
@Composable
fun Ps3WaveBackground(
    mode: RadioMode,
    theme: String = VisualThemes.DEFAULT,
    acceleratedCycle: Boolean = false,
    /** The phone's dark mode; `lounge_auto` follows it (sent in the first URL and on every change). */
    systemDark: Boolean = true,
    /** The engine's handoverCount / handoverAtMs (RadioUiState): one page pulse per hand-off. */
    handoverCount: Int = 0,
    handoverAtMs: Long = 0L,
    dialStepSignal: Int,
    modifier: Modifier = Modifier,
    /** True when the Activity was recreated after the intro already played (L10). */
    skipIntro: Boolean = false,
    /** Called on the main thread with each intro cue name the web scene reaches. */
    onIntroCue: (String) -> Unit = {},
    /** Each change (other than 0) hides the intro radio at once and stops its later cues. */
    introSkipSignal: Int = 0,
    /** Where the radio lands at the end of the intro: centre x, centre y and size, in dp. */
    introLandingDp: Triple<Float, Float, Float>? = null
) {
    val webViewRef = remember { mutableStateOf<WebView?>(null) }
    val pageLoaded = remember { mutableStateOf(false) }
    // The WebView and its bridge are created once; read the latest callback and landing spot.
    val currentOnIntroCue by rememberUpdatedState(onIntroCue)
    val currentIntroLandingDp by rememberUpdatedState(introLandingDp)
    // onPageFinished runs long after the factory: read the latest values, not the first ones (M14).
    val currentTheme by rememberUpdatedState(theme)
    val currentSystemDark by rememberUpdatedState(systemDark)
    // Hand-offs already seen by this WebView: the count at creation, so a recreation never re-pulses.
    val lastHandover = remember { intArrayOf(handoverCount) }
    // I1: the WebView's renderer process can die (OOM kill in the background, a GPU crash). The WebView is
    // then dropped and, once the screen is started again, built afresh (a new generation, no intro).
    var generation by remember { mutableIntStateOf(0) }
    val rendererGone = remember { mutableStateOf(false) }
    val gaveUp = remember { mutableStateOf(false) }
    val goneAtMs = remember { mutableListOf<Long>() }
    val lifecycleState by LocalLifecycleOwner.current.lifecycle.currentStateAsState()
    val started = lifecycleState.isAtLeast(Lifecycle.State.STARTED)

    val jsMode = when (mode) {
        RadioMode.PODCAST -> "talk"
        RadioMode.MUSIC -> "music"
        RadioMode.PAUSED -> "paused"
        else -> "idle"
    }

    if (rendererGone.value) {
        Box(modifier.background(androidx.compose.ui.graphics.Color(BACKGROUND_ARGB)))
    } else key(generation) {
        AndroidView(
            modifier = modifier,
            factory = { context ->
                WebView(context).apply {
                    layoutParams = android.view.ViewGroup.LayoutParams(
                        android.view.ViewGroup.LayoutParams.MATCH_PARENT,
                        android.view.ViewGroup.LayoutParams.MATCH_PARENT
                    )
                    setBackgroundColor(Color.parseColor("#050507"))
                    isFocusable = false
                    isClickable = false
                    isLongClickable = false
                    setOnTouchListener { _, _ -> false }
                    webChromeClient = WebChromeClient()
                    webViewClient = object : WebViewClient() {
                        // L2: this WebView only ever shows the bundled background page
                        override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
                            val url = request?.url?.toString().orEmpty()
                            return !url.startsWith("file:///android_asset/")
                        }

                        override fun onPageFinished(view: WebView?, url: String?) {
                            // only the background page counts (not the about:blank of a teardown)
                            if (view == null || view.tag != null || url?.startsWith(BACKGROUND_PAGE) != true) return
                            pageLoaded.value = true
                            // Dark mode first, so a lounge_auto theme resolves against the app's value (M14)
                            view.evaluateJavascript(systemDarkJs(currentSystemDark), null)
                            view.evaluateJavascript(
                                "window.setVisualTheme && window.setVisualTheme('$currentTheme'); window.setAcceleratedCycle && window.setAcceleratedCycle($acceleratedCycle); window.setRadioVisualState && window.setRadioVisualState('$jsMode');",
                                null
                            )
                            currentIntroLandingDp?.let { (x, y, size) ->
                                view.evaluateJavascript(introLandingJs(x, y, size), null)
                            }
                        }

                        // I1: returning true keeps the app process, and the radio service in it, alive when the
                        // renderer dies (otherwise Android kills the whole app). The dead WebView must not be used
                        // again: it is torn down at once and a new one is built (see rendererGone below).
                        override fun onRenderProcessGone(view: WebView?, detail: RenderProcessGoneDetail?): Boolean {
                            CrashReporter.log("Background WebView renderer gone (crashed=${detail?.didCrash()}, priority=${detail?.rendererPriorityAtExit()})")
                            if (view != null) {
                                if (webViewRef.value === view) {
                                    webViewRef.value = null
                                    pageLoaded.value = false
                                }
                                if (view.tag == null) view.tag = TAG_RENDERER_GONE
                                tearDownWebView(view)
                            }
                            goneAtMs.add(SystemClock.elapsedRealtime())
                            rendererGone.value = true
                            return true
                        }
                    }
                    settings.apply {
                        javaScriptEnabled = true
                        domStorageEnabled = true
                        allowFileAccess = true
                        // L2: scripts load via <script src>; no file:// XHR/fetch is used (assets are
                        // embedded as base64), so cross-file and universal access stay off.
                        @Suppress("DEPRECATION")
                        allowFileAccessFromFileURLs = false
                        @Suppress("DEPRECATION")
                        allowUniversalAccessFromFileURLs = false
                        cacheMode = WebSettings.LOAD_NO_CACHE
                        useWideViewPort = true
                        loadWithOverviewMode = true
                    }
                    // Added before loadUrl so the very first page load already sees window.KuntIntro.
                    addJavascriptInterface(KuntIntroBridge { name -> currentOnIntroCue(name) }, "KuntIntro")
                    // The saved theme goes in the first URL so the page never builds forest first (F1).
                    loadUrl(backgroundPageUrl(theme, systemDark = systemDark, skipIntro = webViewSkipsIntro(skipIntro, generation)))
                    webViewRef.value = this
                }
            },
            // I2: leaving composition (Activity destroyed on rotation or a dark-mode switch, screen gone) frees
            // the page and its WebGL memory at once instead of whenever the Java object is collected.
            onRelease = { wv ->
                if (webViewRef.value === wv) {
                    webViewRef.value = null
                    pageLoaded.value = false
                }
                tearDownWebView(wv)
            },
            update = { wv ->
                if (wv.tag == null) webViewRef.value = wv
            }
        )
    }

    // After a renderer death: a fresh WebView once the screen is started (never while in the background,
    // where it would be the first thing reclaimed again), unless the renderer keeps dying.
    LaunchedEffect(rendererGone.value, started) {
        if (rendererGone.value && started && !gaveUp.value) {
            if (shouldRecreateWebView(goneAtMs)) {
                generation += 1
                rendererGone.value = false
            } else {
                gaveUp.value = true
                CrashReporter.log("Background WebView renderer keeps dying; showing the plain background")
            }
        }
    }


    LaunchedEffect(jsMode, theme, acceleratedCycle, pageLoaded.value, webViewRef.value) {
        if (pageLoaded.value) {
            webViewRef.value?.evaluateJavascript(
                "window.setVisualTheme && window.setVisualTheme('$theme'); window.setAcceleratedCycle && window.setAcceleratedCycle($acceleratedCycle); window.setRadioVisualState && window.setRadioVisualState('$jsMode');",
                null
            )
        }
    }

    // The phone's dark mode changed while the app is open (only lounge_auto shows it; always sent).
    LaunchedEffect(systemDark, pageLoaded.value, webViewRef.value) {
        if (pageLoaded.value) webViewRef.value?.evaluateJavascript(systemDarkJs(systemDark), null)
    }

    // Talk <-> music hand-off: one pulse per hand-off, on the main thread (effects run there). A
    // hand-off that came before the page was ready, or while the app was away, is dropped.
    LaunchedEffect(handoverCount, pageLoaded.value, webViewRef.value) {
        val due = handoverPulseDue(
            count = handoverCount,
            lastHandled = lastHandover[0],
            atMs = handoverAtMs,
            nowMs = SystemClock.elapsedRealtime(),
            pageReady = pageLoaded.value && webViewRef.value != null
        )
        lastHandover[0] = handoverCount
        if (due) webViewRef.value?.evaluateJavascript(HANDOVER_PULSE_JS, null)
    }

    LaunchedEffect(dialStepSignal, pageLoaded.value, webViewRef.value) {
        if (pageLoaded.value && dialStepSignal != 0) {
            val dir = if (dialStepSignal > 0) 1.0 else -1.0
            webViewRef.value?.evaluateJavascript(
                "window.onDialSwipe && window.onDialSwipe($dir);",
                null
            )
        }
    }

    // Tap-to-skip. Also runs once the page has loaded if the tap came before it did.
    LaunchedEffect(introSkipSignal, pageLoaded.value, webViewRef.value) {
        if (pageLoaded.value && introSkipSignal != 0) {
            webViewRef.value?.evaluateJavascript(
                "window.skipIntro && window.skipIntro();",
                null
            )
        }
    }

    // The landing spot depends on the status-bar inset, which can arrive after the page loads.
    LaunchedEffect(introLandingDp, pageLoaded.value, webViewRef.value) {
        val landing = introLandingDp
        if (pageLoaded.value && landing != null) {
            webViewRef.value?.evaluateJavascript(
                introLandingJs(landing.first, landing.second, landing.third),
                null
            )
        }
    }
}

private fun introLandingJs(x: Float, y: Float, size: Float): String =
    "window.setIntroLanding && window.setIntroLanding($x, $y, $size);"
