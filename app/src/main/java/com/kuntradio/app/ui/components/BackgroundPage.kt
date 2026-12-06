package com.kuntradio.app.ui.components

/**
 * Theme ids are short lowercase words, underscores allowed (forest, lounge_dark, night_drive, …): the
 * same pattern the page accepts (WORLD_CONTRACT.md §2). Anything else is not put in the URL.
 */
internal val THEME_ID = Regex("^[a-z_]{1,16}$")

const val BACKGROUND_PAGE = "file:///android_asset/xmb_bg.html"

/**
 * The first URL the background WebView loads. It carries the saved theme, so the page builds that
 * world first instead of a fallback (v3.5.1 F1; v3.6.0 review I6: ids with an underscore too), the
 * system dark mode (`dark=1|0`, which `lounge_auto` follows), plus `skipIntro=1` when the intro
 * already played. An id that does not match the pattern is left out (the page then picks a lounge).
 */
fun backgroundPageUrl(theme: String, systemDark: Boolean, skipIntro: Boolean): String {
    val params = buildList {
        if (THEME_ID.matches(theme)) add("theme=$theme")
        add("dark=${if (systemDark) 1 else 0}")
        if (skipIntro) add("skipIntro=1")
    }
    return BACKGROUND_PAGE + "?" + params.joinToString("&")
}

/** Tells the page the system dark mode (it keeps the last value; only `lounge_auto` shows it). */
fun systemDarkJs(dark: Boolean): String = "window.setSystemDark && window.setSystemDark($dark);"

/** One handover moment on the page (`env.pulse` 1 -> 0); does nothing before the page defines it. */
const val HANDOVER_PULSE_JS = "window.handoverPulse && window.handoverPulse();"
