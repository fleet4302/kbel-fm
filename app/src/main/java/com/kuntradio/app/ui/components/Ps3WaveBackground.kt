package com.kuntradio.app.ui.components

import android.annotation.SuppressLint
import android.graphics.Color
import android.os.Handler
import android.os.Looper
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.Modifier
import androidx.compose.ui.viewinterop.AndroidView
import com.kuntradio.app.radio.RadioMode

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

@SuppressLint("SetJavaScriptEnabled")
@Composable
fun Ps3WaveBackground(
    mode: RadioMode,
    theme: String = "forest",
    acceleratedCycle: Boolean = false,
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

    val jsMode = when (mode) {
        RadioMode.PODCAST -> "talk"
        RadioMode.MUSIC -> "music"
        RadioMode.PAUSED -> "paused"
        else -> "idle"
    }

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
                        pageLoaded.value = true
                        view?.evaluateJavascript(
                            "window.setVisualTheme && window.setVisualTheme('$theme'); window.setAcceleratedCycle && window.setAcceleratedCycle($acceleratedCycle); window.setRadioVisualState && window.setRadioVisualState('$jsMode');",
                            null
                        )
                        currentIntroLandingDp?.let { (x, y, size) ->
                            view?.evaluateJavascript(introLandingJs(x, y, size), null)
                        }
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
                loadUrl(
                    if (skipIntro) "file:///android_asset/xmb_bg.html?skipIntro=1"
                    else "file:///android_asset/xmb_bg.html"
                )
                webViewRef.value = this
            }
        },
        update = { wv ->
            webViewRef.value = wv
        }
    )

    LaunchedEffect(jsMode, theme, acceleratedCycle, pageLoaded.value, webViewRef.value) {
        if (pageLoaded.value) {
            webViewRef.value?.evaluateJavascript(
                "window.setVisualTheme && window.setVisualTheme('$theme'); window.setAcceleratedCycle && window.setAcceleratedCycle($acceleratedCycle); window.setRadioVisualState && window.setRadioVisualState('$jsMode');",
                null
            )
        }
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
