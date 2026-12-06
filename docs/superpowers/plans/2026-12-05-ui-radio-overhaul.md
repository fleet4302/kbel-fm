# UI Overhaul and Radio Experience Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the home screen with a Cover Flow browser that opens a "Tuner" player, reorder Settings, and make handovers sound like radio (sweepers, static, DJ voice, pips, scan), released as v3.5.0 with the flat icon.

**Architecture:** The 1,166-line `XmbHomeScreen.kt` is split into focused files under `ui/screens/home/`, `ui/screens/player/` and `ui/screens/sheets/`, all driven by the existing `KuntRadioViewModel` and `RadioUiState`. Every decision that can be wrong (what the display says, what Skip does, when the DJ speaks, where the dial snaps, scan order) lives in pure Kotlin functions with JVM unit tests; composables only draw. Radio sounds are a new `radio/fx/` package the engine calls at handover points; programme audio stays on Spotify.

**Tech Stack:** Kotlin 2.0.21, Jetpack Compose (BOM 2024.12.01, Material 3), Coil, SoundPool, Android TextToSpeech, Python + numpy (sound synthesis), JUnit4.

**Spec:** `docs/superpowers/specs/2026-12-05-ui-radio-overhaul-design.md` (the "v2" design the owner approved; `ui_design_v2.png` is the visual reference at `/home/claude/uimock/ui_design_v2.png`).

## Global Constraints

- No feature the app has today is lost. No new permissions. minSdk 26.
- One accent per theme; red only for the ON AIR dot and destructive actions; white text at 100%, 64%, 40%.
- Type: Plus Jakarta Sans; ExtraBold only for station name, frequency readout and screen titles; sizes 34, 24, 21, 15, 13, 12 sp. Times and frequencies use tabular figures.
- Spacing on a 4/8 dp rhythm; side margins 20 dp; every tap target at least 48 dp.
- Text never sits on raw scenery: the fade behind the lowest text reaches at least 80% black.
- Motion: open 240 to 320 ms, close 160 to 200 ms; with system animations off, transitions cut.
- App sounds are silent when media volume is 0 or the ringer is silent/vibrate, and are never louder than the programme. Each group has a setting: DJ voice; Sweepers and static; Hourly time signal; Startup sound and vibration.
- The DJ speaks only in the handover gap, at most two sentences and about 4 s; if speech is not ready within 300 ms the handover uses a sweeper alone. Text over 60 characters is skipped, not read.
- A radio effect may delay tuning in by at most 0.6 s.
- Player controls never move: left = switch talk/music, centre = play/pause, right = Skip.
- Volume safety: `AudioFader`'s persisted pre-fade volume and `restoreImmediately()` in `finally` must still cover the whole, longer handover.
- Sound assets total under 600 KB. Sounds are synthesized (no licensed audio), fixed seed, byte-identical across runs.
- Kotlin cannot be built with Gradle in the sandbox. Task 0 sets up a compile check; every Kotlin task must pass it before commit.
- Commit trailer: `Co-Authored-By: <the model that wrote the commit> <noreply@anthropic.com>` plus `Claude-Session: https://claude.ai/code/session_01Mq3f3sy9aPYTb8c56RS9nx`.

## Shared names

- Package root `com.kuntradio.app`. New packages: `ui.design`, `ui.screens.home`, `ui.screens.player`, `ui.screens.sheets`, `radio.fx`.
- Raw resources: `fx_sweeper_1` … `fx_sweeper_6`, `fx_static_loop`, `fx_tick`, `fx_power_on`, `fx_power_off`, `fx_pips` (all `.wav`, 22,050 Hz mono 16-bit).
- Settings keys (SharedPreferences, default `true`): `dj_voice_enabled`, `fx_sweepers_enabled`, `hourly_signal_enabled`. Existing: `intro_feedback_enabled`.
- Theme ids (existing): `forest`, `christmas`, `desert`, `coast`, `aurora`, `rooftop`, `lounge`, `heaven`, `hell`.

## Review Focus

1. **Phone on silent / media volume 0 / setting off:** no sweeper, static, voice or pips; handover still completes and programme volume is restored. (Tests in Tasks 3 and 4.)
2. **TextToSpeech missing, slow or failing mid-sentence:** handover never waits more than 300 ms for it and never hangs; volume comes back. (Tests in Tasks 3 and 4.)
3. **User acts during a handover** (pause, skip, sign off, retune, scan): effects stop at once, no orphaned sound, no stuck "handover" state, volume restored. (Tests in Task 4.)
4. **Library edge cases on home:** zero shows, one show, a show with no playlist chosen, a 60-character show name, missing artwork. (Tests in Tasks 1 and 5; renders in Task 5.)
5. **Bright scenes and large font:** text contrast at least 4.5:1 on heaven and desert-noon; at system font scale 1.3 nothing clips or overlaps in the player. (Checks in Tasks 5 and 6.)

---

### Task 0: Sandbox compile check

**Files:**
- Create: `tools/compile_check.sh`, `tools/compile_check_stubs/` (generated `R.java` stub only)

**Interfaces:**
- Produces: `bash tools/compile_check.sh` exits 0 and prints `COMPILE_OK` when every Kotlin file under `app/src/main` and `app/src/test` type-checks; `bash tools/compile_check.sh --test` also runs the JUnit tests and prints `TESTS_OK n`.

- [ ] **Step 1:** Ask the owner for read access to `C:\Users\lbfra\.gradle\caches` and the Android SDK folder (`C:\Users\lbfra\AppData\Local\Android\Sdk`), stating why. Stage `platforms/android-35/android.jar` and the resolved jars/AARs for the dependencies in `app/build.gradle.kts` (Compose BOM 2024.12.01 artifacts, lifecycle 2.8.7, activity-compose 1.9.3, navigation-compose 2.8.5, core-ktx 1.15.0, material3, material-icons-extended, coil-compose 2.7.0 and its transitive coil/okio, okhttp 4.12.0, gson 2.11.0, browser 1.8.0, room runtime/common, kotlinx-coroutines, junit 4.13.2, the Kotlin Compose compiler plugin `kotlin-compose-compiler-plugin-embeddable-2.0.21.jar`) plus `app/libs/spotify-app-remote-release-0.8.0.aar` into `/home/claude/kf_classpath/`.
- [ ] **Step 2:** Write `tools/compile_check.sh`: extract `classes.jar` from each AAR; generate an `R.java` stub listing every resource the sources reference (scan `R\.(drawable|font|raw|string|mipmap)\.\w+`); run `/tmp/kc/kotlinc/bin/kotlinc` with `-Xplugin=<compose plugin>`, `-jvm-target 17`, `-no-stdlib` off, the classpath, over `app/src/main/java` (Room's generated DAO/database implementations are not needed for type-checking: abstract classes compile as is). With `--test`, also compile `app/src/test` and run `org.junit.runner.JUnitCore` over every `*Test` class.
- [ ] **Step 3:** Run it on the current tree. Expected: `COMPILE_OK` and `TESTS_OK` with the existing tests (AuditFixesTest, IntroFeedbackTest) passing.
- [ ] **Step 4:** If the owner declines access or a dependency cannot be resolved, write `_qa/compile_check.bat` instead (runs `gradlew :app:compileDebugKotlin :app:testDebugUnitTest` and logs to `_qa/compile_log.txt`, no APK, no publish) and record in the ledger that Kotlin tasks are checked on the PC at two checkpoints (after Task 4 and after Task 8).
- [ ] **Step 5:** Commit `chore: sandbox compile check`.

### Task 1: Design tokens and pure UI logic

**Files:**
- Create: `ui/design/Tokens.kt`, `ui/design/RadioDisplay.kt`, `ui/design/Dial.kt`
- Test: `app/src/test/java/com/kuntradio/app/RadioDisplayTest.kt`, `DialTest.kt`

**Interfaces (produces):**
- `object Kf { val Ink100; val Ink64; val Ink40; val OnAirRed; fun accentFor(themeId: String): Color; object Type { Display34, Title24, Title21, Body15, Label13, Caption12 : TextStyle }; object Space { x1=4.dp … x6=24.dp; Margin=20.dp; Tap=48.dp } }` — unknown theme ids return the amber `0xFFF2A93B`.
- `enum class SkipMeaning { NEXT_SONG, JUMP_TO_BREAK, NONE }`; `fun skipMeaning(mode: RadioMode): SkipMeaning`
- `data class DisplayInputs(val mode: RadioMode, val errorMessage: String?, val handoverLine: String?, val msUntilBreak: Long?, val songIndex: Int, val songCount: Int, val playlistName: String)`; `fun displayLine(i: DisplayInputs): String`
- `fun friendlyDate(isoDate: String, today: java.time.LocalDate): String`
- `fun switchLabel(mode: RadioMode): String` ("To music" in PODCAST, "To talk" in MUSIC, "To music" otherwise)
- `data class DialStation(val index: Int, val frequency: Float)`; `fun parseFrequency(label: String): Float?`; `fun dialStations(labels: List<String>): List<DialStation>` (sorted by frequency, unparseable labels dropped); `fun nearestStation(stations: List<DialStation>, frequency: Float): DialStation?`; `fun stepReadout(frequency: Float): String` (rounded to the nearest odd tenth, e.g. "88.5"); `fun scanOrder(stations: List<DialStation>, startIndex: Int): List<Int>` (one lap in dial order starting after `startIndex`, ending on it).

- [ ] **Step 1: Write the failing tests.** Exact cases:
  - `skipMeaning(MUSIC) == NEXT_SONG`, `PODCAST → JUMP_TO_BREAK`, `IDLE`, `LOADING`, `ERROR`, `PAUSED → NONE`.
  - `displayLine` priority: with `errorMessage = "x"` → `"Technical difficulties · stand by"` regardless of the rest; else with `handoverLine = "That was nyc · tana"` → that string; else PODCAST with `msUntilBreak = 120_000` → `"Talk · music in 2 min"`; `msUntilBreak = 45_000` → `"Talk · music in under a minute"`; `null` → `"Talk"`; MUSIC `songIndex = 0, songCount = 3, playlistName = "never, and before"` → `"Music · 1 of 3 · never, and before"`; IDLE → `"Standby"`; LOADING → `"Tuning…"`.
  - `friendlyDate("2026-12-03", 2026-12-05) == "Dec 3"`; `("2025-11-26", 2026-12-05) == "Nov 26, 2025"`; `("2026-12-05", same) == "Today"`; `("2026-12-04", …) == "Yesterday"`; `("", …) == ""`; `("garbage", …) == "garbage"`.
  - `parseFrequency("88.5 FM") == 88.5f`; `("FM") == null`.
  - `dialStations(listOf("92.1 FM","88.5 FM","bad"))` → indices `[1, 0]` in that order.
  - `nearestStation` picks 88.5 for 90.2 between 88.5 and 92.1, and 92.1 for 90.4; empty list → null.
  - `stepReadout(88.44f) == "88.5"`, `stepReadout(90.0f) == "89.9"` or `"90.1"` (document which; odd tenths only).
  - `scanOrder` for stations at indices `[1,0,2]` (dial order) starting at index 0 → `[2,1,0]`; single station → `[only]`; empty → `[]`.
  - `Kf.accentFor("nope")` equals `Kf.accentFor("rooftop")`.
- [ ] **Step 2:** Run `bash tools/compile_check.sh --test` → fails to compile (symbols missing).
- [ ] **Step 3:** Implement the three files. Accent values are the builder's call per theme, each at least 4.5:1 against `#101114` (assert that in a test using the WCAG relative-luminance formula for all nine ids).
- [ ] **Step 4:** Run the check → `COMPILE_OK`, tests pass.
- [ ] **Step 5:** Commit `feat(ui): design tokens and display logic`.

### Task 2: Radio sounds

**Files:**
- Create: `tools/make_radio_sounds.py`, `tools/tests/test_radio_sounds.py`
- Output: the eleven `fx_*.wav` files under `app/src/main/res/raw/`

- [ ] **Step 1: Write the failing test** (same style as `tools/tests/test_intro_sounds.py`): each file mono 22,050 Hz 16-bit; durations: sweepers 0.6 to 1.4 s each and no two within 0.05 s of each other; `fx_static_loop` 1.5 s ±0.02 and loopable (first and last 5 ms RMS within 10% of each other, and the join `last→first` has no jump over 0.05); `fx_tick` ≤ 0.05 s; `fx_power_on` ≤ 0.5 s; `fx_power_off` ≤ 0.4 s; `fx_pips` 3.2 s ±0.05 (three 0.1 s pips at 1 kHz one second apart, then a 0.5 s pip); peaks ≤ 0.8 (static ≤ 0.5); first and last 2 ms below 0.02 for every file except the loop; total size < 600,000 bytes; byte-identical across two runs.
- [ ] **Step 2:** Run it → fails, files missing.
- [ ] **Step 3: Write the generator.** Six sweepers with distinct characters: rising filtered-noise whoosh; falling whoosh with a low thump; three-note warm synth sting; reversed-cymbal swell into a click; short FM "zap" with a tail; two-chord pad stab. Static: band-passed noise with slow amplitude flutter. Power on: low thump plus a rising hum that settles. Power off: click plus a falling hum.
- [ ] **Step 4:** Run the generator, then the test → passes.
- [ ] **Step 5:** Commit `feat(radio): synthesized sweepers, static and signals`.

### Task 3: Sound and voice layer

**Files:**
- Create: `radio/fx/FxRules.kt`, `radio/fx/RadioFx.kt`, `radio/fx/DjVoice.kt`
- Modify: `data/SettingsStore.kt`, `ui/KuntRadioViewModel.kt`, `KuntRadioApp.kt`
- Test: `app/src/test/java/com/kuntradio/app/FxRulesTest.kt`

**Interfaces (produces):**
- `data class FxGate(val mediaVolume: Int, val ringerMode: Int, val sweepersOn: Boolean, val voiceOn: Boolean, val hourlyOn: Boolean)`; `fun canPlayFx(g: FxGate): Boolean`; `fun canSpeak(g: FxGate): Boolean`; `fun canPip(g: FxGate): Boolean` (all false when `mediaVolume <= 0` or ringer is not NORMAL).
- `fun pickSweeper(last: Int?, random: kotlin.random.Random): Int` (1..6, never equal to `last`).
- `enum class Handover { TUNE_IN, TO_MUSIC, TO_TALK }`
- `data class DjContext(val handover: Handover, val frequencyLabel: String, val callSign: String, val showName: String, val lastSongTitle: String?, val lastSongArtist: String?, val nowMs: Long, val lastIdAtMs: Long, val lastTimeCheckAtMs: Long, val localTime: java.time.LocalTime, val random: kotlin.random.Random)`
- `data class DjLines(val sentences: List<String>, val saidStationId: Boolean, val saidTimeCheck: Boolean)`; `fun djLines(c: DjContext): DjLines`
- `fun speakable(text: String): String?` (null when blank or over 60 characters)
- `fun spellCallSign(callSign: String): String` (`"CBNB"` → `"C. B. N. B."`)
- `fun spokenTime(t: java.time.LocalTime): String` (`12:20` → `"twelve twenty"`, `09:05` → `"nine oh five"`, `15:00` → `"three o'clock"`)
- `fun msUntilNextHour(now: java.time.LocalTime): Long`
- `class RadioFx(context: Context) { suspend fun playSweeper(gate: FxGate): Long /* ms played, 0 if gated */; fun startStatic(gate: FxGate); fun setStaticAmount(amount: Float /* 0..1 */); fun stopStatic(); fun tick(gate: FxGate); suspend fun powerOn(gate: FxGate); fun powerOff(gate: FxGate); fun pips(gate: FxGate); fun stopAll(); fun release() }`
- `class DjVoice(context: Context) { suspend fun warmUp(); suspend fun speak(sentences: List<String>, readyTimeoutMs: Long = 300, maxMs: Long = 4500): Boolean; fun stop(); fun release() }`
- `SettingsStore`: `djVoiceEnabled`, `sweepersEnabled`, `hourlySignalEnabled` as `StateFlow<Boolean>` with `saveDjVoiceEnabled` etc., mirroring `introFeedbackEnabled`; exposed by the view model with setters `setDjVoiceEnabled`, `setSweepersEnabled`, `setHourlySignalEnabled`.
- `KuntRadioApp` owns one `RadioFx` and one `DjVoice` (`app.radioFx`, `app.djVoice`).

- [ ] **Step 1: Write the failing tests** in `FxRulesTest`:
  - `canPlayFx`/`canSpeak`/`canPip` false for `mediaVolume = 0`, for `RINGER_MODE_SILENT`, for `RINGER_MODE_VIBRATE`, and when the matching setting is off; true otherwise.
  - `pickSweeper(3, Random(1))` never returns 3 over 200 draws; `pickSweeper(null, …)` is in 1..6.
  - `djLines` TUNE_IN → sentences `["88.5 FM. C. B. N. B."]`, `saidStationId = true`.
  - TO_TALK with last song "nyc" by "tana", `nowMs - lastIdAtMs = 5 min` → first sentence `"That was nyc, by tana."`, no station ID, at most two sentences.
  - TO_TALK with `nowMs - lastIdAtMs = 21 min` → includes the station ID sentence, `saidStationId = true`, still at most two sentences (back-announce first).
  - TO_TALK with no last song and ID not due → `[]` or a single `"Back to <show>."` (random); never more than one sentence.
  - TO_MUSIC with `nowMs - lastTimeCheckAtMs = 61 min` → `["It's twelve twenty."]` for 12:20, `saidTimeCheck = true`; at 59 min → no time check.
  - A song title of 61 characters is dropped: TO_TALK then has no back-announce.
  - `spellCallSign("CBNB") == "C. B. N. B."`; `spokenTime` cases above plus `00:07 → "twelve oh seven"`.
  - `msUntilNextHour(12:59:30) == 30_000`.
- [ ] **Step 2:** Run the check → fails to compile.
- [ ] **Step 3: Implement `FxRules.kt`** (pure, no Android calls beyond `AudioManager` int constants).
- [ ] **Step 4: Implement `RadioFx`.** SoundPool, `USAGE_MEDIA`, clips preloaded; per-clip volume 0.55 for sweepers, 0.35 static (scaled by `setStaticAmount`), 0.5 tick, 0.6 power, 0.3 pips. `playSweeper` suspends for the clip's length. The static loop uses `loop = -1` and is stopped by `stopStatic`/`stopAll`. Nothing plays when the gate says no. Not loaded yet means skip, never block.
- [ ] **Step 5: Implement `DjVoice`.** `TextToSpeech` created lazily on `warmUp`; pitch 0.9, rate 0.95, `USAGE_MEDIA`; `speak` returns false immediately if not initialised within `readyTimeoutMs`, otherwise suspends until the last utterance completes, errors, or `maxMs` passes (then `stop()`); never throws.
- [ ] **Step 6:** Add the three settings and wire app singletons.
- [ ] **Step 7:** Run the check with `--test` → `COMPILE_OK`, tests pass.
- [ ] **Step 8:** Commit `feat(radio): fx and DJ voice layer`.

### Task 4: Engine handovers, display data and notification

**Files:**
- Modify: `radio/RadioEngine.kt` (`RadioUiState` at 35-50; `startStation` 146; `enterPodcastBlock` 211; `returnToTalk` 278; `enterMusicBreak` 342; `playNextSongInBreak` 380; `stopBroadcast` 675; `fail` 730), `radio/RadioPlaybackService.kt` (`buildNotification` 144), `radio/AudioFader.kt` only if the longer handover needs it
- Create: `radio/fx/HandoverRunner.kt`
- Test: `app/src/test/java/com/kuntradio/app/HandoverTest.kt`

**Interfaces:**
- Consumes: everything Task 3 produces.
- Produces:
  - `RadioUiState` gains `handoverLine: String? = null`, `lastSongTitle: String? = null`, `lastSongArtist: String? = null`, `isHandover: Boolean = false`, and a computed `msUntilBreak: Long?` (PODCAST only: `segmentTargetEndMs - currentPositionMs` when the target is set, else null).
  - `interface HandoverFx { suspend fun sweeper(): Long; suspend fun speak(lines: List<String>): Boolean; fun stopAll() }`
  - `suspend fun runHandover(fx: HandoverFx, lines: List<String>, maxTotalMs: Long = 6000): HandoverResult` where `data class HandoverResult(val sweeperMs: Long, val spoke: Boolean)`; cancellable; calls `fx.stopAll()` on cancellation.
  - `fun notificationTitle(frequencyLabel: String, callSign: String): String` (`"88.5 CBNB"`), `fun notificationText(showName: String, itemTitle: String): String`.

- [ ] **Step 1: Write the failing tests** with a fake `HandoverFx`:
  - order is sweeper then speech; `lines = []` → sweeper only, `spoke = false`.
  - a fake `speak` that never returns is abandoned at `maxTotalMs` (use `kotlinx.coroutines.test` virtual time if on the classpath; otherwise a fake clock parameter) and `stopAll()` is called.
  - cancelling the calling coroutine mid-sweeper calls `stopAll()` exactly once and rethrows cancellation.
  - `notificationTitle("88.5 FM", "CBNB") == "88.5 CBNB"`; `notificationText("Chrome Boys Podcast", "362: Baby Guys") == "Chrome Boys Podcast · 362: Baby Guys"`; blank item → show name alone.
  - `RadioUiState(mode = PODCAST, segmentTargetEndMs = 100_000, currentPositionMs = 40_000).msUntilBreak == 60_000`; MUSIC → null; target 0 → null.
- [ ] **Step 2:** Run the check → fails.
- [ ] **Step 3: Implement `HandoverRunner.kt` and the state fields.**
- [ ] **Step 4: Insert handovers in the engine.** In `enterMusicBreak` and `returnToTalk`/`enterPodcastBlock(smoothCrossfade = true)`: after `audioFader.fadeOut`, pause Spotify, restore the media volume (so the app's own sounds are audible), set `isHandover = true`, run `runHandover` with `djLines(...)` (gated by `canSpeak`) and the sweeper (gated by `canPlayFx`), then set media volume to 0 silently, start the next programme, and `fadeIn` as today. Track `lastIdAtMs` and `lastTimeCheckAtMs` in the engine from `DjLines`. Keep the whole sequence inside the existing `try/finally { audioFader.restoreImmediately() }`. In `startStation`: `powerOn` then the TUNE_IN lines, total added delay capped at 600 ms before the programme starts (voice may continue over the fade-in only for TUNE_IN's station ID if it started within the cap; otherwise skip it). In `stopBroadcast`: fade, `powerOff`. Every transport action (`togglePlayPause`, `switchNow`, `skipSong`, `stopBroadcast`, a new `startStation`) cancels a running handover through the existing single-action-job mechanism and calls `fx.stopAll()`.
- [ ] **Step 5: Display data.** When a song ends inside a break or the break ends, set `lastSongTitle/Artist` from the player snapshot and `handoverLine = "That was <title> · <artist>"` for 8 s (cleared by the monitor loop). In `fail(...)`: keep `statusMessage` for diagnostics; the UI derives "Technical difficulties" from `mode == ERROR`.
- [ ] **Step 6: Hourly pips.** A coroutine in the engine scope: while on air, `delay(msUntilNextHour(now))`, then `radioFx.pips(gate)` if `canPip`. Cancelled when the broadcast stops.
- [ ] **Step 7: Notification.** Use `notificationTitle`/`notificationText` in `buildNotification`.
- [ ] **Step 8:** Run the check with `--test` → `COMPILE_OK`, all tests pass (including the existing engine tests in `AuditFixesTest`).
- [ ] **Step 9:** Commit `feat(radio): sweeper handovers, DJ voice, pips, display data`.

### Task 5: Home screen (Cover Flow) and theme thumbnails

**Files:**
- Create: `ui/screens/home/HomeScreen.kt`, `ui/screens/home/CoverFlow.kt`, `ui/screens/home/OnAirBar.kt`, `ui/screens/home/HomeStates.kt`, `tools/render_theme_thumbs.py`
- Output: `app/src/main/res/drawable-nodpi/theme_<id>.jpg` for the nine theme ids (270×360, quality 82, total under 350 KB)
- Test: `app/src/test/java/com/kuntradio/app/CoverFlowMathTest.kt`

**Interfaces:**
- Consumes: `Kf`, `displayLine`, `dialStations`, `scanOrder` (Task 1); existing `LibraryUiState`, `StationEntity`, `SpotifyShow`.
- Produces:
  - `data class CoverPose(val translationX: Float, val rotationY: Float, val scale: Float, val alpha: Float, val zIndex: Float)`; `fun coverPose(offsetFromCentre: Float, coverPx: Float): CoverPose` (pure: 0 → flat, scale 1; ±1 → rotationY ∓58°, pushed back; beyond ±3 → alpha 0).
  - `@Composable fun CoverFlow(items: List<CoverItem>, centredIndex: Int, onCentredIndexChange: (Int) -> Unit, onTapCentre: (Int) -> Unit, modifier: Modifier, centreCoverBounds: (Rect) -> Unit)` with `data class CoverItem(val id: String, val imageUrl: String?, val title: String)`.
  - `@Composable fun HomeScreen(state: HomeUiState, accent: Color, onCentredIndexChange: (Int) -> Unit, onTuneIn: (Int) -> Unit, onScan: () -> Unit, onRefresh: () -> Unit, onOpenSettings: () -> Unit, onOpenPlayer: () -> Unit, onTogglePlayPause: () -> Unit)`.
  - `data class HomeUiState(val kind: HomeKind, val items: List<CoverItem>, val centredIndex: Int, val caption: String, val frequencyLine: String, val needsPlaylist: Boolean, val onAir: OnAirSummary?, val scanning: Boolean)`; `enum class HomeKind { SIGNED_OUT, LOADING, EMPTY, READY, ERROR }`; `data class OnAirSummary(val frequencyCallSign: String, val line: String, val artworkUrl: String?, val isPaused: Boolean)`; `fun homeUiState(...)` pure mapper from `LibraryUiState`, stations, `RadioUiState`, login flag, focused index.

- [ ] **Step 1: Write the failing tests:** `coverPose(0f, 600f)` has `rotationY == 0f`, `scale == 1f`, `alpha == 1f`, highest `zIndex`; `coverPose(1f, …).rotationY == -58f` and `coverPose(-1f, …).rotationY == 58f`; `|translationX|` strictly increases from offset 1 to 2 to 3; `coverPose(3.5f, …).alpha == 0f`; poses are continuous (pose at 0.5 lies between 0 and 1 for rotation and scale). `homeUiState`: not logged in → `SIGNED_OUT`; loading with no shows → `LOADING`; loaded with no shows → `EMPTY`; error with no shows → `ERROR`; one show → `READY` with one item; a show with no saved playlist → `needsPlaylist = true` and caption line "Choose a playlist"; a 60-character show name is kept whole in `caption` (the composable ellipsizes); on air → `onAir` non-null with `frequencyCallSign == "88.5 CBNB"`.
- [ ] **Step 2:** Run the check → fails.
- [ ] **Step 3: Implement the pure parts, then the composables.** Cover Flow: horizontal drag with fling and snap to the nearest cover; `graphicsLayer` per cover from `coverPose` with `cameraDistance` set; a reflection drawn as a flipped, fading copy under each cover; a light haptic on each new centred index; tapping a side cover animates it to the centre. Layout per the spec sketch: top bar (flat mark 28 dp, "KUNT FM", settings button), Cover Flow centred with the centre cover 58% of screen width, caption block directly under it on a dark fade, page dots, Scan button, and the on-air bar (68 dp, artwork 48 dp, ON AIR dot, "88.5 CBNB", one-line title, play/pause 48 dp) pinned above the navigation bar only when `onAir != null`. Pull-down on the browser calls `onRefresh`. The four non-READY states are one centred message and one button each.
- [ ] **Step 4: Theme thumbnails.** `tools/render_theme_thumbs.py` renders each world at hour 21.5 with `skipIntro=1` using the helpers in `tools/tests/render_intro.py`, crops to 3:4 around the scene's subject and writes the nine JPEGs. Run it.
- [ ] **Step 5:** Run the check with `--test` → passes.
- [ ] **Step 6: Look at it.** Since Compose cannot render here, build an HTML replica is NOT required; instead verify by reading against `ui_design_v2.png` and list in the report every measurement (sizes, paddings, colours) used so the reviewer can check them against the spec. Contrast: compute the caption contrast against the fade colour for all nine accents.
- [ ] **Step 7:** Commit `feat(ui): cover flow home`.

### Task 6: Player (Tuner) and sheets

**Files:**
- Create: `ui/screens/player/PlayerScreen.kt`, `ui/screens/player/TunerDial.kt`, `ui/screens/player/LevelNeedles.kt`, `ui/screens/sheets/EpisodeSheet.kt`, `ui/screens/sheets/PlaylistSheet.kt`, `ui/screens/sheets/PacingSheet.kt`
- Test: `app/src/test/java/com/kuntradio/app/PlayerUiStateTest.kt`

**Interfaces:**
- Consumes: Task 1 functions; `RadioUiState` fields from Task 4; `Rect` of the centre cover from Task 5.
- Produces:
  - `data class PlayerUiState(val frequency: String, val callSign: String, val displayLine: String, val title: String, val subtitle: String, val artworkUrl: String?, val progress: Float, val leftTime: String, val rightTime: String, val switchLabel: String, val skipEnabled: Boolean, val isPaused: Boolean, val isOnAir: Boolean, val isError: Boolean)`; `fun playerUiState(radio: RadioUiState, station: StationEntity?): PlayerUiState`.
  - `@Composable fun PlayerScreen(state: PlayerUiState, accent: Color, dial: List<DialStation>, tunedIndex: Int, coverStartBounds: Rect?, onClose: () -> Unit, onSwitch: () -> Unit, onTogglePlayPause: () -> Unit, onSkip: () -> Unit, onSignOff: () -> Unit, onRetune: (Int) -> Unit, onDialDragging: (Float?) -> Unit, onOpenEpisodes: () -> Unit, onOpenPlaylists: () -> Unit, onOpenPacing: () -> Unit, onOpenSettings: () -> Unit)`.
  - `@Composable fun TunerDial(stations: List<DialStation>, tunedIndex: Int, accent: Color, onDragFrequency: (Float?) -> Unit, onSettle: (Int) -> Unit, modifier: Modifier)`.
  - Sheets: `EpisodeSheet(episodes, currentEpisodeId, today, onPick, onDismiss)`, `PlaylistSheet(playlists, currentPlaylistId, onPick, onDismiss)`, `PacingSheet(values: PacingValues, onChange: (PacingValues) -> Unit, onDismiss)` with `data class PacingValues(minPod, maxPod, minSongs, maxSongs, rewindSec, smartChapters)`; `fun clampPacing(v: PacingValues): PacingValues` (min ≤ max for both pairs, ranges as today's sliders).

- [ ] **Step 1: Write the failing tests:** `playerUiState` in PODCAST gives `switchLabel == "To music"`, `rightTime == "Break at 20:57"` for a target of 1,257,000 ms, `skipEnabled == true`; MUSIC gives `"To talk"` and `rightTime` = track length; ERROR gives `isError == true` and `displayLine == "Technical difficulties · stand by"`; IDLE gives `skipEnabled == false`. `clampPacing` swaps nothing but raises max to min when min > max and clamps out-of-range values to today's slider ranges (read them from the existing pacing sheet code before deleting it).
- [ ] **Step 2:** Run the check → fails.
- [ ] **Step 3: Implement.** Layout per the spec's player sketch on the dark fade: top row (down arrow 48 dp, ON AIR dot and label, level needles, settings); frequency readout 34 sp accent with tabular figures and "FM · CBNB" right-aligned; the dial (ticks every 0.2 MHz drawn in a `Canvas`, long tick each 1 MHz, a fixed accent needle at centre, the scale sliding under it; dragging reports the frequency under the needle through `onDragFrequency` and the readout shows `stepReadout` of it; release snaps to `nearestStation` and calls `onSettle`); now-playing row (artwork 72 dp, display line 12 sp accent, title 21 sp ExtraBold max two lines, subtitle 15 sp at 64%); progress bar 4 dp; times; three controls in fixed positions (left and right 50 dp high outlined, centre 72 dp filled accent); bottom row of four 48 dp text buttons: Episodes, Playlist, Pacing, Sign off. Opening animation: the artwork starts at `coverStartBounds` and animates to its slot over 320 ms while the sheet content fades up; closing takes 200 ms; with animator duration scale 0 both cut. System Back closes the player (radio keeps playing).
- [ ] **Step 4: Sheets.** Rows, not bordered cards; the current item has an accent check; dates through `friendlyDate`; standard Material 3 `Slider` with the value at the row's right.
- [ ] **Step 5:** Run the check with `--test` → passes.
- [ ] **Step 6: Large-font read-through.** For font scale 1.3, confirm by reading that no fixed heights clip text (use `heightIn(min = …)`, `maxLines` with ellipsis) and list each text element's overflow rule in the report.
- [ ] **Step 7:** Commit `feat(ui): tuner player and restyled sheets`.

### Task 7: Wiring, scan and retune

**Files:**
- Create: `ui/ScanController.kt`
- Modify: `MainActivity.kt` (swap `XmbHomeScreen` for `HomeScreen` + `PlayerScreen`; corner logo uses the flat mark), `ui/KuntRadioViewModel.kt`
- Delete: `ui/screens/XmbHomeScreen.kt`, and from `ui/components/RadioConsoleComponents.kt` anything no longer referenced
- Test: `app/src/test/java/com/kuntradio/app/ScanControllerTest.kt`

**Interfaces:**
- Consumes: Tasks 1, 3, 4, 5, 6.
- Produces: `class ScanController(scope, dwellMs: Long = 8000, tune: suspend (Int) -> Unit, staticOn: () -> Unit, staticOff: () -> Unit) { val scanning: StateFlow<Boolean>; fun start(order: List<Int>); fun stay() }`; view-model functions `tuneIn(showIndex: Int)`, `retuneToStation(index: Int)`, `startScan()`, `stopScan()`, `onDialDragging(frequency: Float?)` (drives `RadioFx.startStatic/setStaticAmount/stopStatic` and `tick` per station passed).

- [ ] **Step 1: Write the failing tests** for `ScanController` with virtual time: `start([2,1,0])` tunes 2, waits 8 s, tunes 1, waits 8 s, tunes 0 and stops with `scanning == false`; `stay()` during the second dwell stops immediately, keeps station 1 and calls `staticOff`; `start([])` does nothing; calling `start` while scanning restarts cleanly without two loops running.
- [ ] **Step 2:** Run the check → fails.
- [ ] **Step 3: Implement** the controller and the view-model functions. `tuneIn` keeps today's behaviour of `saveAndTuneChannel` (it needs the show, episode and playlist: reuse the selection logic that lived in `XmbHomeScreen`, moved into the view model). A station that needs a playlist opens the playlist sheet first.
- [ ] **Step 4: Rewire `MainActivity`.** `HomeScreen` always composed; `PlayerScreen` shown on top when the user tunes in or taps the on-air bar. The intro landing spot (`introLandingDp`) now targets the flat mark's position in the home top bar: recompute from the new top-bar geometry and state the numbers in the report.
- [ ] **Step 5:** Delete `XmbHomeScreen.kt`; grep for every symbol it exported and confirm none is referenced.
- [ ] **Step 6:** Run the check with `--test` → `COMPILE_OK`, all tests pass.
- [ ] **Step 7:** Commit `feat(ui): wire home, player, scan and retune`.

### Task 8: Settings

**Files:**
- Modify: `ui/screens/ConnectScreen.kt` (theme swatches near 467; toggles near 591-623)

- [ ] **Step 1:** Reorder into Theme, Radio, Account, Advanced exactly as the spec's Settings section lists. Theme grid: three across, each a `theme_<id>` picture with its name on a bottom fade, the selected one outlined in the accent with a check; "Follow the real time of day" switch is the existing accelerated-cycle setting with its meaning unchanged (read the existing code to label the on/off sense correctly). Radio: four switches bound to the settings from Task 3 and the existing intro setting. Advanced: a collapsed section holding Client ID, Re-authorize, dashboard credentials, release source, test remote, diagnostics and Copy report, all working as before. The screen background is opaque.
- [ ] **Step 2:** Grep that every control that existed before is still reachable (list old → new location in the report).
- [ ] **Step 3:** Run the check with `--test` → passes.
- [ ] **Step 4:** Commit `feat(ui): reorganised settings`.

### Task 9: Release v3.5.0

**Files:**
- Modify: `app/build.gradle.kts` (`versionCode = 23`, `versionName = "3.5.0"`)
- Create: `_qa/build_v350.ps1`, `_qa/run_build_v350.bat`, `_qa/qa_publish_v350.ps1`, `_qa/run_publish_v350.bat` (from the v3.4.0 scripts; same gates; release notes list the new home, player, radio features and icon)

- [ ] **Step 1:** Write the PC file list (`git diff --name-status` from the v3.4.0 commit `63b113e`, plus deletions) and sync the files to the PC, staging existing files first for the mtime guard.
- [ ] **Step 2:** Owner runs the build `.bat`; read `_qa/build_log.txt`. Fix compile or test failures and re-sync until `BUILD_GATE=PASS`.
- [ ] **Step 3:** Owner installs the build APK on the phone BEFORE publishing (this release changes every screen) and reports on: cover-to-player motion, dial feel, handover timing, DJ voice, sweeper loudness, scan, settings, icon.
- [ ] **Step 4:** Apply fixes from that feedback; rebuild.
- [ ] **Step 5:** Owner runs the publish `.bat` when satisfied. Confirm `PUSH_EXIT=0` and `RELEASE_EXIT=0`.
- [ ] **Step 6:** Report and agent handoff note.
