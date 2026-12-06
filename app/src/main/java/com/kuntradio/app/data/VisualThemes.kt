package com.kuntradio.app.data

/** One 3D background world: the id stored in the settings and sent to the page, and its name. */
data class VisualTheme(val id: String, val displayName: String)

/** The background worlds (Worlds v2, v3.6.0), in the order Settings lists them. */
object VisualThemes {
    const val LOUNGE_AUTO = "lounge_auto"
    const val LOUNGE_DARK = "lounge_dark"
    const val LOUNGE_LIGHT = "lounge_light"

    /** New installs: the lounge that follows the phone's dark/light setting. */
    const val DEFAULT = LOUNGE_AUTO

    val all: List<VisualTheme> = listOf(
        VisualTheme(LOUNGE_AUTO, "Lounge (auto)"),
        VisualTheme(LOUNGE_DARK, "Lounge — dark"),
        VisualTheme(LOUNGE_LIGHT, "Lounge — light"),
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

/** Old ids that map to a specific new world; every other unknown id goes to [VisualThemes.DEFAULT]. */
private val RenamedThemes = mapOf("lounge" to VisualThemes.LOUNGE_DARK)

/**
 * The world a saved theme id stands for in v3.6.0: a current id is kept, the old `lounge` is the dark
 * lounge, and the removed worlds (heaven, hell, desert, rooftop), unknown ids and no value at all are
 * `lounge_auto`. Idempotent.
 */
fun migratedThemeId(saved: String?): String = when {
    VisualThemes.isKnown(saved) -> saved!!
    saved != null && saved in RenamedThemes -> RenamedThemes.getValue(saved)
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
