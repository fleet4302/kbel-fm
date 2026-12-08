package com.kuntradio.app.ui.screens.feed

import com.kuntradio.app.data.NewEpisode
import com.kuntradio.app.spotify.SpotifyEpisode
import com.kuntradio.app.spotify.SpotifyImage
import com.kuntradio.app.spotify.SpotifyShow
import com.kuntradio.app.ui.design.formatDurationMs
import com.kuntradio.app.ui.design.friendlyDate
import java.time.LocalDate

/*
 * Pure helpers for the "New episodes" feed, the library bell and the NEW markers (FeedLogicTest).
 */

/**
 * [items] (already newest first, see activeNew) grouped under their [friendlyDate] header. Sections
 * appear in the order their first item does; items keep their order inside a section.
 */
internal fun feedSections(items: List<NewEpisode>, today: LocalDate): List<Pair<String, List<NewEpisode>>> {
    val groups = LinkedHashMap<String, MutableList<NewEpisode>>()
    for (item in items) groups.getOrPut(friendlyDate(item.releaseDate, today)) { mutableListOf() }.add(item)
    return groups.map { (header, list) -> header to list.toList() }
}

/** The feed entry as a [SpotifyEpisode], so the tap flow can store it as the pick. */
internal fun episodeFromNew(item: NewEpisode): SpotifyEpisode = SpotifyEpisode(
    id = item.episodeId,
    uri = item.episodeUri,
    name = item.episodeName,
    durationMs = item.durationMs,
    releaseDate = item.releaseDate,
    images = item.imageUrl?.let { listOf(SpotifyImage(url = it)) }
)

/** Feed row second line: "Show name · 1:02:03". */
internal fun feedRowMeta(item: NewEpisode): String = "${item.showName} · ${formatDurationMs(item.durationMs)}"

/** The bell's count dot text: "" at 0, the count up to 9, then "9+". */
internal fun bellCountLabel(count: Int): String = when {
    count <= 0 -> ""
    count > 9 -> "9+"
    else -> count.toString()
}

internal fun bellDescription(count: Int): String = "New episodes, ${count.coerceAtLeast(0)} unheard"

/** Cover indices of the shows in [newShowIds] (DialStation.index is the cover index). */
internal fun newCoverIndices(covers: List<SpotifyShow>, newShowIds: Set<String>): Set<Int> {
    if (newShowIds.isEmpty()) return emptySet()
    return covers.indices.filterTo(HashSet()) { covers[it].id in newShowIds }
}
