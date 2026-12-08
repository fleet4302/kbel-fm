package com.kuntradio.app.data

import com.google.gson.Gson
import com.kuntradio.app.spotify.SpotifyEpisode
import com.kuntradio.app.spotify.SpotifyShow
import java.time.LocalDate
import java.time.format.DateTimeFormatter

/*
 * Pure new-episode bookkeeping (tested in NewEpisodesTest). NewEpisodeStore only persists what
 * these return; the checker only fetches and calls them.
 *
 * A show is "baselined" the first time it is seen (its newest ids are recorded silently); after
 * that, an episode above the newest known id (not in the record), released within NEW_EPISODE_WINDOW_DAYS of today, is new.
 */

/** New-episode window, by release date and by found time. */
const val NEW_EPISODE_WINDOW_DAYS = 14L
private const val WINDOW_MS = NEW_EPISODE_WINDOW_DAYS * 86_400_000L
/**
 * Ids remembered per show: every id of the fetched page (one page = 50). Keeping fewer than the page
 * would let a busy show's older in-window episodes look new on the next check.
 */
private const val KNOWN_IDS_KEPT = 50
/** At most this many episodes are flagged per show per check. */
private const val MAX_NEW_PER_SHOW = 5

data class ShowRecord(val knownIds: List<String>, val knownTotal: Int)

data class NewEpisode(
    val showId: String,
    val showName: String,
    val episodeId: String,
    val episodeUri: String,
    val episodeName: String,
    val imageUrl: String?,
    val releaseDate: String,
    val durationMs: Long,
    val foundAtMs: Long,
    val heard: Boolean = false
)

data class NewEpisodeState(
    val shows: Map<String, ShowRecord> = emptyMap(),
    val episodes: List<NewEpisode> = emptyList()
)

data class DiffResult(val state: NewEpisodeState, val found: List<NewEpisode>)

/** Strict "YYYY-MM-DD"; Spotify's "YYYY" / "YYYY-MM" precision and anything else -> null. */
internal fun parseReleaseDate(raw: String?): LocalDate? {
    if (raw == null || raw.length != 10) return null
    return try { LocalDate.parse(raw, DateTimeFormatter.ISO_LOCAL_DATE) } catch (_: Exception) { null }
}

/** today-14 <= date <= today+1 (one day of slack for time zones). Unparsable -> false. */
internal fun releaseInWindow(raw: String?, today: LocalDate): Boolean {
    val date = parseReleaseDate(raw) ?: return false
    return !date.isBefore(today.minusDays(NEW_EPISODE_WINDOW_DAYS)) && !date.isAfter(today.plusDays(1))
}

private fun NewEpisode.unexpired(today: LocalDate, nowMs: Long): Boolean =
    releaseInWindow(releaseDate, today) && nowMs - foundAtMs <= WINDOW_MS

/** Shows never baselined, or whose episode count changed since the last fetch. */
fun showsNeedingFetch(state: NewEpisodeState, shows: List<SpotifyShow>): List<SpotifyShow> =
    shows.filter { show ->
        val record = state.shows[show.id]
        record == null || record.knownTotal != show.totalEpisodes
    }

/**
 * Diffs one show's freshly fetched episodes (newest first) against its record. An episode found
 * here whose id is in [heardIds] (already played past the heard mark, e.g. from the tap-flow picker
 * before any check recorded it) is recorded as heard and left out of [DiffResult.found], so it gets
 * no NEW badge and no notification.
 */
fun applyShowEpisodes(
    state: NewEpisodeState,
    show: SpotifyShow,
    fresh: List<SpotifyEpisode>,
    today: LocalDate,
    nowMs: Long,
    heardIds: Set<String> = emptySet()
): DiffResult {
    val freshIds = fresh.map { it.id }.filter { it.isNotBlank() }.distinct()
    val record = state.shows[show.id]
    if (record == null) {
        val baseline = ShowRecord(freshIds.take(KNOWN_IDS_KEPT), show.totalEpisodes)
        return DiffResult(state.copy(shows = state.shows + (show.id to baseline)), emptyList())
    }
    val known = record.knownIds.toHashSet()
    val listed = state.episodes.mapTo(HashSet()) { it.episodeId }
    // Only the leading run above the newest known id can be new (fresh is newest first).
    val found = fresh
        .takeWhile { it.id !in known }
        .filter { it.id.isNotBlank() && it.id !in listed && releaseInWindow(it.releaseDate, today) }
        .distinctBy { it.id }
        .take(MAX_NEW_PER_SHOW)
        .map { ep ->
            NewEpisode(
                showId = show.id,
                showName = show.name,
                episodeId = ep.id,
                episodeUri = ep.uri,
                episodeName = ep.safeName,
                imageUrl = ep.imageUrl ?: show.imageUrl,
                releaseDate = ep.safeReleaseDate,
                durationMs = ep.durationMs,
                foundAtMs = nowMs,
                heard = ep.id in heardIds
            )
        }
    // An empty page keeps the old ids, so a blip can't make old episodes look new next time.
    val ids = if (freshIds.isEmpty()) record.knownIds else freshIds.take(KNOWN_IDS_KEPT)
    val newState = NewEpisodeState(
        shows = state.shows + (show.id to ShowRecord(ids, show.totalEpisodes)),
        episodes = found + state.episodes
    )
    return DiffResult(newState, found.filter { !it.heard })
}

/** Episode ids the saved stations have already played past the heard mark (3 min). */
fun heardStationEpisodeIds(stations: List<StationEntity>): Set<String> =
    stations.filter { it.episodeId.isNotBlank() && crossedHeard(it.lastPodcastPositionMs) }
        .mapTo(HashSet()) { it.episodeId }

/** Drops records and episodes of unfollowed shows, and episodes past the window (release or found). */
fun pruned(state: NewEpisodeState, followedShowIds: Set<String>, today: LocalDate, nowMs: Long): NewEpisodeState =
    NewEpisodeState(
        shows = state.shows.filterKeys { it in followedShowIds },
        episodes = state.episodes.filter { it.showId in followedShowIds && it.unexpired(today, nowMs) }
    )

/** True when [state] holds an unheard entry for [episodeId] (markHeard would change it). */
fun isUnheardEntry(state: NewEpisodeState, episodeId: String): Boolean =
    state.episodes.any { it.episodeId == episodeId && !it.heard }

fun markHeard(state: NewEpisodeState, episodeId: String): NewEpisodeState {
    if (!isUnheardEntry(state, episodeId)) return state
    return state.copy(episodes = state.episodes.map { if (it.episodeId == episodeId) it.copy(heard = true) else it })
}

/** Unexpired entries (heard included), newest release first, then most recently found. */
fun activeNew(state: NewEpisodeState, today: LocalDate, nowMs: Long): List<NewEpisode> =
    state.episodes
        .filter { it.unexpired(today, nowMs) }
        .sortedWith(compareByDescending<NewEpisode> { parseReleaseDate(it.releaseDate) }.thenByDescending { it.foundAtMs })

fun unheardCount(state: NewEpisodeState, today: LocalDate, nowMs: Long): Int =
    activeNew(state, today, nowMs).count { !it.heard }

fun showsWithUnheard(state: NewEpisodeState, today: LocalDate, nowMs: Long): Set<String> =
    activeNew(state, today, nowMs).filter { !it.heard }.mapTo(LinkedHashSet()) { it.showId }

/** Podcast position at which an episode counts as heard (its NEW entry is marked heard). */
const val HEARD_POSITION_MS = 180_000L

/** True once playback of the episode on air has reached [HEARD_POSITION_MS]. */
internal fun crossedHeard(positionMs: Long): Boolean = positionMs >= HEARD_POSITION_MS

/** Shows that have an episode entry in [new] whose id was not in [old] (their cached lists are stale). */
fun showsGainingEntries(old: NewEpisodeState, new: NewEpisodeState): Set<String> {
    val before = old.episodes.mapTo(HashSet()) { it.episodeId }
    return new.episodes.filter { it.episodeId !in before }.mapTo(LinkedHashSet()) { it.showId }
}

// ---- JSON (Gson) ----
// Gson ignores Kotlin nullability and defaults, so decoding goes through all-nullable DTOs.

private class ShowRecordJson(val knownIds: List<String?>? = null, val knownTotal: Int? = null)
private class NewEpisodeJson(
    val showId: String? = null, val showName: String? = null, val episodeId: String? = null,
    val episodeUri: String? = null, val episodeName: String? = null, val imageUrl: String? = null,
    val releaseDate: String? = null, val durationMs: Long? = null, val foundAtMs: Long? = null,
    val heard: Boolean? = null
)
private class NewEpisodeStateJson(val shows: Map<String?, ShowRecordJson?>? = null, val episodes: List<NewEpisodeJson?>? = null)

private val gson = Gson()

internal fun encodeNewEpisodeState(state: NewEpisodeState): String = gson.toJson(state)

/** Missing, corrupt or wrongly shaped JSON -> empty state; entries without an id are dropped. */
internal fun decodeNewEpisodeState(raw: String?): NewEpisodeState {
    if (raw.isNullOrBlank()) return NewEpisodeState()
    val dto = try { gson.fromJson(raw, NewEpisodeStateJson::class.java) } catch (_: Exception) { null }
        ?: return NewEpisodeState()
    val shows = buildMap {
        dto.shows.orEmpty().forEach { (id, r) ->
            if (!id.isNullOrBlank() && r != null) put(id, ShowRecord(r.knownIds.orEmpty().filterNotNull(), r.knownTotal ?: 0))
        }
    }
    val episodes = dto.episodes.orEmpty().filterNotNull().filter { !it.episodeId.isNullOrBlank() }.map {
        NewEpisode(
            showId = it.showId.orEmpty(), showName = it.showName.orEmpty(), episodeId = it.episodeId.orEmpty(),
            episodeUri = it.episodeUri.orEmpty(), episodeName = it.episodeName.orEmpty(), imageUrl = it.imageUrl,
            releaseDate = it.releaseDate.orEmpty(), durationMs = it.durationMs ?: 0L,
            foundAtMs = it.foundAtMs ?: 0L, heard = it.heard ?: false
        )
    }
    return NewEpisodeState(shows, episodes)
}
