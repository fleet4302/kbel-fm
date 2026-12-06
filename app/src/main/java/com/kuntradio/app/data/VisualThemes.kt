package com.kuntradio.app.data

/** One 3D background world: the id stored in the settings and sent to the page, and its name. */
data class VisualTheme(val id: String, val displayName: String)

/** The background worlds (Worlds v2, v3.6.0), in the order Settings lists them. */
object VisualThemes {
    const val LOUNGE_AUTO = "lounge_auto"
    const val LOUNGE_DARK = "lounge_dark"
    const val LOUNGE_LIGHT = "lounge_light"

    /** New installs, and anyone whose saved world is shelved or gone. */
    const val DEFAULT = "night_drive"

    /** v3.6.1: the lounges are shelved (code kept, not offered, never shown); see [migratedThemeId]. */
    val shelved: Set<String> = setOf(LOUNGE_AUTO, LOUNGE_DARK, LOUNGE_LIGHT)

    val all: List<VisualTheme> = listOf(
        VisualTheme("forest", "Forest"),
        VisualTheme("coast", "Coast"),
        VisualTheme("aurora", "Aurora"),
        VisualTheme("christmas", "Christmas"),
        VisualTheme("neon_city", "Neon city"),
        VisualTheme("reef", "Reef"),
        VisualTheme("orbit", "Orbit"),
        VisualTheme("night_drive", "Night drive")
    )

    private val ids: Set<String> = all.mapTo(HashSet()) { it.id }

    fun isKnown(id: String?): Boolean = id != null && id in ids
}

/**
 * The world a saved theme id stands for (v3.6.1): a listed world is kept; the shelved lounges, the
 * removed worlds (heaven, hell, desert, rooftop), unknown ids and no value at all are
 * [VisualThemes.DEFAULT] (night_drive). Idempotent.
 */
fun migratedThemeId(saved: String?): String = when {
    VisualThemes.isKnown(saved) -> saved!!
    else -> VisualThemes.DEFAULT
}

/**
 * What to do with the saved theme at start-up. [theme] is what the app shows; [write] the value to
 * store (null: leave the preference as it is; a new install stores nothing and gets the default);
 * [markDone] whether to set the one-time flag now.
 */
data class ThemeMigration(val theme: String, val write: String?, val markDone: Boolean)

/**
 * The one-time Worlds v2 theme migration ([alreadyDone] = its flag). Before the flag: rewrite a
 * removed or renamed id once. After it: never write again; a stale value is still read through
 * [migratedThemeId] so the app never shows a world that no longer exists.
 */
fun themeMigration(saved: String?, alreadyDone: Boolean): ThemeMigration {
    val theme = migratedThemeId(saved)
    if (alreadyDone) return ThemeMigration(theme, write = null, markDone = false)
    val write = if (saved != null && saved != theme) theme else null
    return ThemeMigration(theme, write, markDone = true)
}
