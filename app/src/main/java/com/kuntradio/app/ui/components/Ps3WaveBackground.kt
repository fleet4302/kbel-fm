package com.kuntradio.app.ui.components

import android.annotation.SuppressLint
import android.graphics.Color
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.viewinterop.AndroidView
import com.kuntradio.app.radio.RadioMode

@SuppressLint("SetJavaScriptEnabled")
@Composable
fun Ps3WaveBackground(
    mode: RadioMode,
    theme: String = "forest",
    acceleratedCycle: Boolean = false,
    dialStepSignal: Int,
    modifier: Modifier = Modifier,
    /** True when the Activity was recreated after the intro already played (L10). */
    skipIntro: Boolean = false
) {
    val webViewRef = remember { mutableStateOf<WebView?>(null) }
    val pageLoaded = remember { mutableStateOf(false) }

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
}
