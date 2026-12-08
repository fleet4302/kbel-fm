# KBEL FM v3.6.5 New Episodes + Tap-to-Pick + Station Buttons Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Detect new podcast episodes (hourly + on open), surface them (front of covers, NEW badge/dot, bell feed, grouped notifications), change tap-to-tune into episode→playlist pickers, and make headphone/car Next/Previous step stations.

**Architecture:** Decisions live in pure top-level functions with JUnit tests (house pattern, see `ui/RadioWiring.kt` header); Android pieces (JobService, NotificationManager, SharedPreferences, MediaSession, RadioEngine) are thin shells that execute them.

**Tech Stack:** Kotlin, Jetpack Compose, Spotify App Remote + Web API, Android JobScheduler, androidx.media MediaSessionCompat (already a dependency), SharedPreferences + Gson.

**Spec:** `docs/superpowers/specs/2026-12-07-new-episodes-design.md`. Code map (line numbers, hazards): `.superpowers/sdd/v365/integration-notes.md` — implementers should read the sections named in their task.

## Global Constraints
- Source root `app/src/main/java/com/kuntradio/app`; tests `app/src/test/java/com/kuntradio/app/<Area>Test.kt`, package `com.kuntradio.app`, JUnit4.
- Gate: `bash tools/compile_check.sh --test` must end `COMPILE_OK` and `TESTS_OK <n>` with n ≥ previous count; node tests pass.
- No new Gradle dependencies (sandbox cannot fetch jars). No WorkManager. No Room schema change (DB stays version 1).
- RadioEngine threading: everything on the single engine thread; public entry points callable from any thread and only touch engine fields inside `runAction { }` / `scope.launch`. `AudioFader` stays the only STREAM_MUSIC writer.
- New-episode window: **14 days** (release date and found time). Heard threshold: **180_000 ms** podcast position on that episode.
- Background check: JobScheduler job id **4201**, periodic **60 min**, `NETWORK_TYPE_ANY`, persisted (add `RECEIVE_BOOT_COMPLETED`).
- App-open check throttle: at most once per **10 min**.
- Notification channel id `"kbel_new_episodes"`, name "New episodes", IMPORTANCE_DEFAULT; group key `"kbel_new_episodes"`; summary id **2001**; per-episode id `episodeId.hashCode()`; never id 1007.
- Deep-link extras: `MainActivity.EXTRA_SHOW_ID = "kbel.show_id"`, `EXTRA_EPISODE_ID = "kbel.episode_id"`.
- Skip-detection grace after any engine-issued Spotify command: **4_500 ms**. Natural-end margin (music only): **13_000 ms** before duration (ledger ruling: Spotify Crossfade starts the next song up to 12 s early; talk, once the grace has passed, treats any non-blank uri other than the station's episode as NEXT). Previous = same uri, position fell from ≥ **10_000 ms** to < **3_000 ms**.
- Headphone Next/Previous wraps around the station list.
- UI copy: episode picker title in the tap flow "Choose an episode"; tap-flow playlist sheet keeps "Choose a playlist" (ledger ruling); badge text "NEW"; feed title "New episodes"; Settings switch "New episode alerts" / "Notify when a show releases an episode".
- Commits end with the session attribution trailer given by the controller.

## Review Focus
1. A show whose `/me/shows` entry exists but whose episodes call fails → no crash, no false "new", retried next check.
2. Two checks running at once (job + app open) → no duplicate notifications or entries (store writes serialized, checker Mutex).
3. Dismissing the episode or playlist sheet mid-flow → nothing tunes and the stored tap-flow episode pick is dropped (does not leak into a later dial retune).
4. Engine's own track changes (song→song in a break, talk→music handover, return to talk, resume/seek) → never classified as a user Next/Previous.
5. Deep link arriving before the library has loaded (cold start from a notification) → parked and served once shows/episodes exist.

---

### Task 1: New-episode core (pure diff + store + API page size)

**Files:**
- Create: `data/NewEpisodes.kt` (pure types + functions)
- Create: `data/NewEpisodeStore.kt` (SharedPreferences shell, prefs file `"kbel_new_episodes"`, Gson JSON)
- Modify: `spotify/SpotifyWebApi.kt` (no signature change needed; callers pass `maxEpisodes = 50` for one page)
- Test: `NewEpisodesTest.kt`

**Interfaces — Produces:**
```kotlin
data class ShowRecord(val knownIds: List<String>, val knownTotal: Int)
data class NewEpisode(val showId: String, val showName: String, val episodeId: String, val episodeUri: String,
    val episodeName: String, val imageUrl: String?, val releaseDate: String, val durationMs: Long,
    val foundAtMs: Long, val heard: Boolean = false)
data class NewEpisodeState(val shows: Map<String, ShowRecord> = emptyMap(), val episodes: List<NewEpisode> = emptyList())
data class DiffResult(val state: NewEpisodeState, val found: List<NewEpisode>)

fun showsNeedingFetch(state: NewEpisodeState, shows: List<SpotifyShow>): List<SpotifyShow>
fun applyShowEpisodes(state: NewEpisodeState, show: SpotifyShow, fresh: List<SpotifyEpisode>, today: LocalDate, nowMs: Long): DiffResult
fun pruned(state: NewEpisodeState, followedShowIds: Set<String>, today: LocalDate, nowMs: Long): NewEpisodeState
fun markHeard(state: NewEpisodeState, episodeId: String): NewEpisodeState
fun activeNew(state: NewEpisodeState, today: LocalDate, nowMs: Long): List<NewEpisode>   // unexpired, newest release first
fun unheardCount(state: NewEpisodeState, today: LocalDate, nowMs: Long): Int
fun showsWithUnheard(state: NewEpisodeState, today: LocalDate, nowMs: Long): Set<String>

class NewEpisodeStore(context: Context) {
    val state: StateFlow<NewEpisodeState>
    fun update(transform: (NewEpisodeState) -> NewEpisodeState): NewEpisodeState  // synchronized, persists with commit()
    fun clear()
}
```
Rules: `showsNeedingFetch` = shows with no record, or `totalEpisodes != knownTotal`. `applyShowEpisodes`: no record → record newest 20 ids + total, `found` empty (baseline). Else new = fresh episodes (newest-first order kept) whose id ∉ knownIds, releaseDate parses and is within 14 days of `today` (inclusive), max 5 per show, not already in `episodes`; record = newest 20 fresh ids + total. Unparsable dates never count. `pruned` drops records/episodes of unfollowed shows and entries older than 14 days by release date AND foundAt. `activeNew` sorts by releaseDate desc then foundAt desc.

- [ ] Step 1: Write `NewEpisodesTest` covering: baseline silent; new id within window found; id older than 14 days ignored; unparsable date ignored; cap 5; known ids not re-found; second apply with same list finds nothing; `showsNeedingFetch` (no record, count change, unchanged); `pruned` unfollowed + expiry; `markHeard` → `unheardCount` drops and `showsWithUnheard` excludes; `activeNew` order.
- [ ] Step 2: Run gate, expect test compile FAIL.
- [ ] Step 3: Implement `NewEpisodes.kt` and `NewEpisodeStore` (Gson-serialized `NewEpisodeState`, `synchronized(lock)` around read-modify-write, `MutableStateFlow` published after commit; corrupt JSON → empty state).
- [ ] Step 4: Gate passes.
- [ ] Step 5: Commit `feat(episodes): new-episode diff and store`.

### Task 2: Tap-to-pick tuning (episode → playlist)

**Files:** Modify `ui/RadioWiring.kt`, `ui/KuntRadioViewModel.kt`, `ui/AppRoot.kt`, `ui/screens/sheets/EpisodeSheet.kt`, `ui/screens/home/HomeStates.kt`/`HomeScreen.kt` (caption copy only if it says "Choose a playlist"). Test: `RadioWiringTest.kt`, `SheetRowsTest.kt`.
Read notes §3 and §5 first (incl. the chaining hazard).

**Interfaces — Produces:**
```kotlin
// RadioWiring.kt
fun sheetAfterEpisodePick(req: SheetRequest): SheetRequest?   // TUNE_IN EPISODES -> SheetRequest(PLAYLISTS, showId, TUNE_IN); else null
fun dropsPickOnDismiss(req: SheetRequest): Boolean            // true for TUNE_IN EPISODES and TUNE_IN PLAYLISTS
// EpisodeSheet.kt
internal fun episodesNewFirst(episodes: List<SpotifyEpisode>, newIds: Set<String>): List<SpotifyEpisode>  // stable
EpisodeSheet(..., newEpisodeIds: Set<String> = emptySet())    // NEW tag on those rows (accent "NEW" label), listed first
// KuntRadioViewModel
fun dismissSheet(req: SheetRequest? = null)                   // when req != null and !== _sheet.value: ignore (stale)
fun openTuneFlow(showId: String, episode: SpotifyEpisode? = null)  // episode==null: EPISODES TUNE_IN; else store pick + PLAYLISTS TUNE_IN
```
Behaviour: `tuneIn` OPEN_PICKER → `openTuneFlow(show.id)` (sets `_playerFromCover = true`, loads episodes). AppRoot EPISODES branch with origin TUNE_IN passes `currentEpisodeId = null`, title "Choose an episode", `newEpisodeIds` (empty until Task 4 wires it — add a `newEpisodeIds: Set<String>` param to AppRoot defaulting to empty). `pickEpisode` for TUNE_IN stores the pick then sets `_sheet` to `sheetAfterEpisodePick(req)`. Sheet `onDismiss` lambdas pass their own `req` to `dismissSheet(req)`. Dismissing a TUNE_IN sheet (non-stale) also removes that show's episode pick from `_selections`. Playlist TUNE_IN pick → TUNE as today. Dial paths unchanged. Station-options "Tune in" unchanged.

- [ ] Step 1: Tests: `sheetAfterEpisodePick` for each origin/kind; `dropsPickOnDismiss`; `episodesNewFirst` keeps relative order and puts new ids first; existing `coverTapAction` tests still pass.
- [ ] Step 2: Gate FAIL. Step 3: implement. Step 4: Gate PASS. Step 5: Commit `feat(tune): tap a show picks episode then playlist`.

### Task 3: Checker, background job, notifications, deep link, heard-marking

**Files:**
- Create: `episodes/NewEpisodeChecker.kt`, `episodes/NewEpisodeJobService.kt`, `episodes/NewEpisodeNotifier.kt`
- Modify: `KuntRadioApp.kt` (singletons `newEpisodeStore`, `newEpisodeChecker`; create channel; schedule job idempotently), `app/src/main/AndroidManifest.xml` (JobService with `BIND_JOB_SERVICE`, `RECEIVE_BOOT_COMPLETED`), `MainActivity.kt` (deep-link extras in onCreate when `savedInstanceState == null` and onNewIntent; remove extras after use), `ui/KuntRadioViewModel.kt` (app-open check after `refreshProfileAndLibrary` sets shows + throttled ON_START via `ui/AppRoot.kt` `LifecycleEventEffect`; observe store: drop `episodesByShow` cache for shows that gained entries; `openEpisodeLink(showId, episodeId)` parks until library/episodes exist then calls `openTuneFlow(showId, episode)`; clear store on logout), `data/SettingsStore.kt` + `ui/screens/ConnectScreen.kt` + `MainActivity.kt` wiring (switch "New episode alerts", key `new_episode_alerts`, default true), `radio/RadioEngine.kt` (heard hook).
- Test: `NewEpisodesTest.kt` (pure helpers below).

**Interfaces — Produces:**
```kotlin
class NewEpisodeChecker(webApi: SpotifyWebApi, store: NewEpisodeStore, auth: SpotifyAuthManager) {
    suspend fun check(nowMs: Long = System.currentTimeMillis()): List<NewEpisode>  // Mutex; signed out -> empty; per-show failure skipped
}
internal fun shouldRunOpenCheck(lastRunMs: Long, nowMs: Long): Boolean          // nowMs - lastRunMs >= 600_000
internal fun notificationPlan(found: List<NewEpisode>): NotificationPlan          // per-episode ids + needsSummary (found.size + already-posted >= 2 -> summary)
internal fun crossedHeard(positionMs: Long): Boolean                              // >= 180_000
```
Checker flow: `getSavedShows()` → `pruned(followed ids)` → for each of `showsNeedingFetch`: `getShowEpisodes(id, maxEpisodes = 50)`; failure → skip that show (record untouched) → `applyShowEpisodes` via `store.update` → return all found. JobService: `onStartJob` launches on a `SupervisorJob + Dispatchers.IO` scope, runs `check()`, if alerts setting on → `NewEpisodeNotifier.post(found)`, then `jobFinished(params, false)`; `onStopJob` cancels and returns true. Notifier: checks `areNotificationsEnabled()` (and POST_NOTIFICATIONS on 33+), builds per-episode notification (title show name, text episode name, small icon `android.R.drawable.ic_media_play`, `setGroup`, auto-cancel, content PendingIntent to MainActivity with the two extras, request code = episodeId.hashCode(), `FLAG_IMMUTABLE|FLAG_UPDATE_CURRENT`, flags SINGLE_TOP|CLEAR_TOP) plus a group summary (id 2001) when 2+ are showing. App-open checks never notify. Heard: in `RadioEngine.monitorTick` PODCAST branch, when `crossedHeard(estPos)` for `station.episodeId` not yet marked this session, call an injected `onEpisodeHeard: (String) -> Unit` (constructor param with default no-op; KuntRadioApp passes `{ id -> newEpisodeStore.update { markHeard(it, id) } }`).

- [ ] Step 1: Tests for `shouldRunOpenCheck`, `notificationPlan`, `crossedHeard`.
- [ ] Step 2–4: FAIL, implement, PASS. Step 5: Commit `feat(episodes): hourly check, notifications, deep link`.

### Task 4: NEW badge, front ordering, dial dot, bell + feed screen

**Files:** Modify `ui/RadioWiring.kt` (ordering), `ui/KuntRadioViewModel.kt` (`browse` combines store state), `ui/screens/home/CoverFlow.kt` (`CoverItem.isNew: Boolean = false`, badge), `ui/screens/home/HomeStates.kt`, `ui/screens/home/HomeScreen.kt` (TopBar bell `IconButton` before Settings: `Icons.Outlined.Notifications`, accent count dot when > 0, contentDescription "New episodes, N unheard"), `ui/screens/player/TunerDial.kt` (`newStationIndices: Set<Int> = emptySet()` → accent dot above the station's tick), `ui/screens/player/PlayerScreen.kt` + `ui/AppRoot.kt` wiring, Create `ui/screens/feed/FeedScreen.kt` (full-screen overlay like Settings: opaque background, BackHandler, touch-eater; title "New episodes"; rows grouped by `friendlyDate(releaseDate, today)` headers; row = show art, episode name, show name · length, "NEW" tag while unheard; tap → `vm.openTuneFlow(showId, episode)` after closing the feed; empty state "Nothing new in the last two weeks"). Feed visibility: VM SavedStateHandle boolean `"show_feed"`.
Test: `RadioWiringTest.kt`, `TunerDialMathTest.kt` (if math helper added), `FeedLogicTest.kt`.

**Interfaces — Produces:**
```kotlin
fun newFirstOrder(order: List<Int>, showIds: List<String>, newShowIds: Set<String>): List<Int>  // stable partition: new first
internal fun feedSections(items: List<NewEpisode>, today: LocalDate): List<Pair<String, List<NewEpisode>>>  // header via friendlyDate
```
`browse` applies `newFirstOrder` to the frequency order before building covers; `coverDial` is then built from the reordered covers' labels (DialStation index = cover index; dial positions stay by frequency). The feed row's episode must be a `SpotifyEpisode`: build from `NewEpisode` (id, uri, name, durationMs, releaseDate, image) so `openTuneFlow` can store it. Pass `newEpisodeIds` (active unheard ids) into the TUNE_IN EpisodeSheet from Task 2.

- [ ] Step 1: Tests: `newFirstOrder` (stable, no-op when empty, all new), `feedSections` grouping/order.
- [ ] Step 2–4. Step 5: Commit `feat(episodes): NEW badges, front order, bell and feed`.

### Task 5: Headphone/car Next/Previous = station step; media session

**Files:** Create `radio/SkipDetection.kt` (pure), Modify `radio/RadioEngine.kt`, `radio/RadioPlaybackService.kt` (MediaSessionCompat). Test: `SkipDetectionTest.kt`. Read notes §6 first.

**Interfaces — Produces:**
```kotlin
enum class SkipKind { NONE, NEXT, PREVIOUS }
data class SkipInputs(val mode: RadioMode, val expectedUri: String?, val prevUri: String, val prevPositionMs: Long,
    val prevDurationMs: Long, val uri: String, val positionMs: Long, val isPaused: Boolean,
    val msSinceEngineCommand: Long, val nativeFallback: Boolean)
fun classifySkip(i: SkipInputs): SkipKind
fun neighbourStation(stations: List<StationEntity>, activeId: Long, delta: Int): StationEntity?  // order: parseFrequency(dialLabel(frequencyLabel)) then id; wraps; null if < 2 stations
// RadioEngine
fun stepStation(delta: Int)   // public, any thread: runAction { pick neighbour from stationDao.allById(); startStation-equivalent body; if none, resume current station }
```
`classifySkip`: NONE unless mode is PODCAST or MUSIC, not paused, `msSinceEngineCommand >= 4_500`, and `uri` non-blank. PREVIOUS: `uri == prevUri` and `prevPositionMs >= 10_000` and `positionMs < 3_000`. NEXT: PODCAST: `uri != expectedUri` (whatever `prevUri` is; final-review fix); MUSIC: `uri != prevUri` and `prevUri` non-blank and `prevDurationMs <= 0 || prevPositionMs < prevDurationMs - 13_000`. Engine: record `lastEngineCommandElapsedMs` immediately before every remoteController play/seek/resume/skip/setShuffle the engine issues (wrap in one private helper); keep the previous snapshot between ticks; call `classifySkip` at the top of `monitorTick` for PODCAST/MUSIC; NEXT/PREVIOUS → `stepStation(±1)` and return. Ensure `stepStation` called from inside the monitor does not deadlock (it launches a new runAction which cancels the monitor — launch, don't join, from the monitor). Media session in the service: created in `onCreate`, released in `onDestroy`; `isActive = true` while broadcasting; metadata title = show name (talk) or song title (music), artist = "KBEL FM · <callSign>", album art not required; playback state PLAYING/PAUSED from `radioEngine.state` collected on the service scope, actions PLAY_PAUSE|PLAY|PAUSE|SKIP_TO_NEXT|SKIP_TO_PREVIOUS; callbacks: next/prev → `radioEngine.stepStation(±1)`, play/pause → `radioEngine.togglePlayPause()` only when state disagrees.

- [ ] Step 1: Tests: engine-command grace → NONE; podcast foreign uri → NEXT; music natural end (prev near duration) → NONE; music mid-song change → NEXT; restart → PREVIOUS; paused → NONE; handover modes → NONE; `neighbourStation` order, wrap both ways, single station null, ties by id.
- [ ] Step 2–4. Step 5: Commit `feat(radio): headphone and car buttons step stations`.
