package com.kuntradio.app.episodes

import android.content.Context
import com.kuntradio.app.data.NewEpisode
import com.kuntradio.app.data.NewEpisodeStore
import com.kuntradio.app.data.applyShowEpisodes
import com.kuntradio.app.data.pruned
import com.kuntradio.app.data.showsNeedingFetch
import com.kuntradio.app.spotify.SpotifyAuthManager
import com.kuntradio.app.spotify.SpotifyWebApi
import com.kuntradio.app.util.CrashReporter
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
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
    private val sessions = EpisodeSessions(CoroutineScope(SupervisorJob() + Dispatchers.IO)) {
        auth.authState.value.isLoggedIn
    }

    /** Call synchronously after auth becomes signed out, including automatic sign-out. */
    fun onLogout(context: Context) {
        sessions.logout(cancelAlerts = {
            val ids = store.state.value.episodes.map { it.episodeId }
            runCatching { NewEpisodeNotifier.cancelAll(context, ids) }
                .onFailure { CrashReporter.log("Episode alert cleanup failed: ${it.message}") }
        }, clear = { store.clear() })
    }

    /**
     * Runs one check and returns the episodes it found (empty when signed out or `/me/shows` fails).
     * A show whose episode call fails is skipped with its record untouched, so it is retried next time.
     */
    suspend fun check(
        nowMs: Long = System.currentTimeMillis(),
        onFound: (List<NewEpisode>) -> Unit = {}
    ): List<NewEpisode> {
        val session = sessions.capture() ?: return emptyList()
        return mutex.withLock {
            session.cleanup?.join()
            withContext(Dispatchers.IO) {
                val found = runCheck(nowMs, session)
                currentCoroutineContext().ensureActive()
                if (found.isNotEmpty() && sessions.ifCurrent(session) { onFound(found) }) found else emptyList()
            }
        }
    }

    private suspend fun runCheck(nowMs: Long, session: EpisodeSessions.Session): List<NewEpisode> {
        if (!sessions.ifCurrent(session)) return emptyList()
        // On failure: no pruning (an empty followed set would wipe every record) and nothing to diff.
        val shows = webApi.getSavedShows().getOrElse { err ->
            CrashReporter.log("New-episode check: shows failed (${err.message})")
            return emptyList()
        }
        val today = Instant.ofEpochMilli(nowMs).atZone(ZoneId.systemDefault()).toLocalDate()
        currentCoroutineContext().ensureActive()
        val followed = shows.mapTo(HashSet()) { it.id }
        if (!sessions.ifCurrent(session) { store.update { pruned(it, followed, today, nowMs) } }) return emptyList()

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
            currentCoroutineContext().ensureActive()
            if (!sessions.ifCurrent(session)) return emptyList()
            val fresh = webApi.getShowEpisodes(show.id, maxEpisodes = EPISODES_PAGE).getOrElse { err ->
                CrashReporter.log("New-episode check: ${show.name} skipped (${err.message})")
                null
            } ?: continue
            var foundHere: List<NewEpisode> = emptyList()
            currentCoroutineContext().ensureActive()
            val saved = sessions.ifCurrent(session) {
                store.update { state ->
                    val diff = applyShowEpisodes(state, show, fresh, today, nowMs, heard)
                    foundHere = diff.found
                    diff.state
                }
            }
            if (!saved) return emptyList()
            found += foundHere
        }
        // Stamped even when some shows failed: those keep their record and are retried on the next
        // count change or the next daily refetch (a show that always fails must not force hourly).
        currentCoroutineContext().ensureActive()
        if (forceAll && !sessions.ifCurrent(session) { store.saveLastFullRefetchMs(nowMs) }) return emptyList()
        if (found.isNotEmpty()) CrashReporter.log("New-episode check: ${found.size} new")
        return found
    }
}
