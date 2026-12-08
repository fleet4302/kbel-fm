package com.kuntradio.app.episodes

import com.kuntradio.app.data.NewEpisode
import com.kuntradio.app.data.NewEpisodeStore
import com.kuntradio.app.data.applyShowEpisodes
import com.kuntradio.app.data.pruned
import com.kuntradio.app.data.showsNeedingFetch
import com.kuntradio.app.spotify.SpotifyAuthManager
import com.kuntradio.app.spotify.SpotifyWebApi
import com.kuntradio.app.util.CrashReporter
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import java.time.Instant
import java.time.ZoneId

/** App-open checks run at most this often (foreground returns within it are skipped). */
private const val OPEN_CHECK_MIN_GAP_MS = 600_000L
/** Every followed show is refetched at least this often, even when its episode count is unchanged. */
private const val FULL_REFETCH_GAP_MS = 86_400_000L
/** One page of a show's episodes (newest first). */
private const val EPISODES_PAGE = 50

/** True when the last app-open check was 10 min ago or more (or the clock went backwards). */
internal fun shouldRunOpenCheck(lastRunMs: Long, nowMs: Long): Boolean =
    nowMs < lastRunMs || nowMs - lastRunMs >= OPEN_CHECK_MIN_GAP_MS

/** True when the last forced full refetch was a day ago or more (or the wall clock moved back). */
internal fun forceFullRefetch(lastFullMs: Long, nowMs: Long): Boolean =
    nowMs < lastFullMs || nowMs - lastFullMs >= FULL_REFETCH_GAP_MS

/**
 * Fetches followed shows and diffs their newest episodes into [store] (decisions in
 * data/NewEpisodes.kt). One shared instance (app singleton): the background job and the app-open
 * check go through the same [Mutex], so two checks never run at once and never find the same episode
 * twice. Never posts notifications itself.
 */
class NewEpisodeChecker(
    private val webApi: SpotifyWebApi,
    private val store: NewEpisodeStore,
    private val auth: SpotifyAuthManager,
    /** Episode ids already heard on a saved station (read once per check, see heardStationEpisodeIds). */
    private val heardEpisodeIds: suspend () -> Set<String> = { emptySet() }
) {
    private val mutex = Mutex()

    /**
     * Runs one check and returns the episodes it found (empty when signed out or `/me/shows` fails).
     * A show whose episode call fails is skipped with its record untouched, so it is retried next time.
     */
    suspend fun check(nowMs: Long = System.currentTimeMillis()): List<NewEpisode> = mutex.withLock {
        withContext(Dispatchers.IO) { runCheck(nowMs) }
    }

    private suspend fun runCheck(nowMs: Long): List<NewEpisode> {
        if (!auth.authState.value.isLoggedIn) return emptyList()
        // On failure: no pruning (an empty followed set would wipe every record) and nothing to diff.
        val shows = webApi.getSavedShows().getOrElse { err ->
            CrashReporter.log("New-episode check: shows failed (${err.message})")
            return emptyList()
        }
        val today = Instant.ofEpochMilli(nowMs).atZone(ZoneId.systemDefault()).toLocalDate()
        store.update { pruned(it, shows.mapTo(HashSet()) { s -> s.id }, today, nowMs) }

        val forceAll = forceFullRefetch(store.lastFullRefetchMs(), nowMs)
        val targets = if (forceAll) shows else showsNeedingFetch(store.state.value, shows)
        val heard = if (targets.isEmpty()) emptySet() else try {
            heardEpisodeIds()
        } catch (c: CancellationException) {
            throw c
        } catch (err: Throwable) {
            CrashReporter.log("New-episode check: heard ids unavailable (${err.message})")
            emptySet()
        }
        val found = mutableListOf<NewEpisode>()
        for (show in targets) {
            val fresh = webApi.getShowEpisodes(show.id, maxEpisodes = EPISODES_PAGE).getOrElse { err ->
                CrashReporter.log("New-episode check: ${show.name} skipped (${err.message})")
                null
            } ?: continue
            var foundHere: List<NewEpisode> = emptyList()
            store.update { state ->
                val diff = applyShowEpisodes(state, show, fresh, today, nowMs, heard)
                foundHere = diff.found
                diff.state
            }
            found += foundHere
        }
        // Stamped even when some shows failed: those keep their record and are retried on the next
        // count change or the next daily refetch (a show that always fails must not force hourly).
        if (forceAll) store.saveLastFullRefetchMs(nowMs)
        if (found.isNotEmpty()) CrashReporter.log("New-episode check: ${found.size} new")
        return found
    }
}
