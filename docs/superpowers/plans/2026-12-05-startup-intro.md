# KUNT FM Boombox Startup Intro Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the gold crest intro with a Blender-built boombox whose display lights K-U-N-T-F-M letter by letter, with sound, haptics, a matching app icon and a permanent corner logo, released as v3.4.0.

**Architecture:** A headless Blender script builds a GLB with one named node per part and per letter. It is embedded as base64 JS and animated by a new, self-contained `boombox_intro.js` inside the existing Three.js WebView scene. The web scene is the clock: it sends named cues over a one-method JS bridge, and Kotlin plays sound, fires haptics and ends the intro on those cues.

**Tech Stack:** Blender (headless Python, on the PC), Three.js 0.149 UMD + GLTFLoader, Kotlin + Jetpack Compose, SoundPool, Python 3 + numpy (sound synthesis, GLB checks), Node (timeline test), Playwright/Edge headless (render QA).

**Spec:** `docs/superpowers/specs/2026-12-05-startup-intro-design.md`

## Global Constraints

- Three.js stays at 0.149 UMD. No `fetch()`/XHR of `file://` assets; binaries are embedded as base64 JS. No forced hardware layer on the WebView.
- GLB under 400 KB and under 25,000 triangles. Total APK growth under 1 MB.
- Palette: walnut body, cream grilles, brass knobs and trim, amber display letters.
- Intro runs 3.0 s. Tap anywhere skips it. It never replays on Activity recreation.
- No sound when the ringer is silent or vibrate, or when the radio is already playing.
- No new Android permissions.
- Blender and Gradle run on the PC via double-click `.bat` files in `_qa/` (the sandbox has neither). The Blender path is `C:\Program Files\Blender Foundation\Blender *\blender.exe`; pick the newest.
- Release is signed with the debug keystore (SHA-1 `7A:B2:1E:26:29:C1:8B:7D:53:9C:A7:0B:EF:F1:4C:14:FC:3F:9C:61`).
- Work happens in the sandbox copy and is committed there per task; the PC repo gets one clean release commit in Task 7. Commit trailer: `Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>` plus the `Claude-Session:` line.
- The nine worlds must look the same as v3.3.1 once the intro has finished.

## Shared names (used across tasks)

- GLB nodes: `Body`, `GrilleL`, `GrilleR`, `Handle`, `KnobTune`, `KnobVol`, `Antenna`, `Display`, `Letter_K`, `Letter_U`, `Letter_N`, `Letter_T`, `Letter_F`, `Letter_M`. Root node: `Boombox`. Model faces +Z, is centred on the origin, and is 2.0 units wide.
- Materials: `Walnut`, `Cream`, `Brass`, `Glass`, `LetterAmber` (emissive colour `#FFB347`, exported with emissive strength 0 so letters start dark; one material instance per letter).
- Timeline constants in seconds: `DISPLAY_ON = 0.70`, `LETTER_TIMES = [0.90, 1.10, 1.30, 1.50, 1.82, 2.02]`, `TUNED = 2.30`, `HANDOFF = 2.60`, `DONE = 3.00`.
- Cue names, in order: `display`, `letter0` … `letter5`, `tuned`, `handoff`, `done`.
- JS bridge object: `KuntIntro`, one method `onCue(name: String)`.

## Review Focus

1. **The GLB is missing or fails to parse.** The intro still ends, the home screen appears, cues still fire, no JS exception. (Tests in Tasks 2 and 3.)
2. **Tap to skip mid-intro.** The 3D radio disappears at once, the hiss stops, and no later tick or buzz fires. (Tests in Tasks 2 and 5.)
3. **Activity recreated after the intro (rotation, dark-mode switch).** No replay, no cues, no sound. (Tests in Tasks 2 and 5.)
4. **Slow WebView start on an old phone.** Sound stays in step with the lights, and the app is never stuck on the intro: Kotlin ends it on the `handoff` cue or after a 4500 ms fallback. (Test in Task 5.)
5. **Landscape or a very tall screen.** The radio fits inside the view and still lands on the corner logo. (Renders in Task 3.)

---

### Task 1: Boombox model

**Files:**
- Create: `tools/check_boombox_glb.py`, `tools/build_boombox.py`, `_qa/run_blender.bat`
- Output: `tools/kunt_fm_boombox.glb`

**Interfaces:**
- Produces: `tools/kunt_fm_boombox.glb` with the nodes and materials under "Shared names"; `python tools/check_boombox_glb.py <glb>` exits 0 and prints `OK tris=<n> bytes=<n>`.

- [ ] **Step 1: Write the check script (the failing test).** `tools/check_boombox_glb.py` parses the GLB container with the standard library only (12-byte header, JSON chunk) and exits non-zero unless: file size < 400,000 bytes; all 15 node names exist (`Boombox` plus the 14 parts); the five material names exist; the summed index count / 3 is < 25,000; the six letter nodes each reference a distinct material index.
- [ ] **Step 2: Run it.** `python tools/check_boombox_glb.py tools/kunt_fm_boombox.glb` → fails with "file not found".
- [ ] **Step 3: Write `tools/build_boombox.py`.** Run as `blender --background --python tools/build_boombox.py -- <font.ttf> <out.glb>`. Starts from an empty scene and builds everything from code: bevelled walnut body; two cream speaker grilles with concentric ring relief and a brass rim; brass handle, two brass knobs, a telescoping antenna; a dark glass display centred between the grilles; `KUNT FM` as six text objects in `app/src/main/res/font/plus_jakarta_extrabold.ttf`, converted to mesh, sitting 0.004 units proud of the glass with a wider gap between T and F. Roughness: Walnut 0.22, Brass 0.25 (metallic 1.0), Cream 0.6, Glass 0.08. Wood grain is a 256 px procedural texture baked in the script only if the GLB stays under budget; otherwise two-tone vertex colours. Exports with `bpy.ops.export_scene.gltf(export_format='GLB', export_apply=True)`.
- [ ] **Step 4: Write `_qa/run_blender.bat`.** Finds the newest Blender under the default location, runs the build script, then the check script, and writes everything to `_qa/blender_log.txt`. Prints the Blender version first.
- [ ] **Step 5: The owner double-clicks it; stage back `_qa/blender_log.txt` and the GLB.** Expected last line: `OK tris=… bytes=…`.
- [ ] **Step 6: Look at it.** Load the GLB in a sandbox Playwright page with three.min.js and a plain light rig; save front and three-quarter renders. Check by eye: reads as a boombox at 96 px, letters legible, nothing inside-out. Fix and re-run until it does.
- [ ] **Step 7: Commit** `feat(intro): procedural boombox model`.

### Task 2: Intro timeline and scene module

**Files:**
- Create: `app/src/main/assets/boombox_intro.js`, `tools/embed_boombox.py`, `tools/tests/boombox_timeline.test.js`
- Output: `app/src/main/assets/kunt_fm_boombox_data.js` (`window.KUNT_FM_BOOMBOX_B64`)

**Interfaces:**
- Consumes: the GLB and names from Task 1.
- Produces (all on `window.KuntBoomboxIntro`):
  - `timeline(t: number) -> { enter: 0..1, display: 0..1, lit: number[6] (each 0..1), pulse: 0..1, exit: 0..1, done: boolean }` — pure.
  - `cuesBetween(t0: number, t1: number) -> string[]` — pure; cue names whose time is in `(t0, t1]`, in order.
  - `create(THREE, scene, renderer) -> intro`
  - `intro.update(introTime: number, camera) -> void`
  - `intro.skip() -> void`
  - `intro.setLanding(xCss: number, yCss: number, sizeCss: number) -> void`
  - The module also works under Node (`module.exports`) for the pure functions.

- [ ] **Step 1: Write the failing test** (`node tools/tests/boombox_timeline.test.js`, Node's `assert`):
  - `timeline(0).enter === 0`, `timeline(0.7).enter === 1`
  - `timeline(0.89).lit` is all zeros; `timeline(1.0).lit[0] > 0`, `lit[1] === 0`
  - `timeline(2.25).lit` is all `1`
  - `timeline(2.6).exit === 0`, `timeline(3.0).exit === 1`, `timeline(3.0).done === true`
  - `cuesBetween(0, 3.0)` deep-equals `["display","letter0","letter1","letter2","letter3","letter4","letter5","tuned","handoff","done"]`
  - `cuesBetween(1.0, 1.2)` deep-equals `["letter1"]`; `cuesBetween(3.0, 9.0)` is empty
  - `cuesBetween(10, 10.1)` is empty (the `skipIntro=1` path fires nothing)
- [ ] **Step 2: Run it** → fails, module missing.
- [ ] **Step 3: Implement the pure functions** with the constants under "Shared names". Each letter ramps over 0.12 s with a slight overshoot flicker; `enter` and `exit` use smoothstep.
- [ ] **Step 4: Run the test** → passes.
- [ ] **Step 5: Implement `create` / `update` / `skip` / `setLanding`.** Parse `window.KUNT_FM_BOOMBOX_B64` with `THREE.GLTFLoader().parse`; if it is absent or parsing throws, `update` becomes a no-op for drawing but cues still fire. Build the reflection map in code (a small canvas: warm vertical gradient plus two soft light strips → `PMREMGenerator.fromEquirectangular`) and set it as `envMap` on the radio's materials only, never as `scene.environment`. `update` drives: entry rise and quarter-turn settle; display glass emissive; each letter's `emissiveIntensity` from `lit[i]` (peak 2.4); the glow pulse; and the exit, which moves and scales the radio from its hero pose to the landing spot by un-projecting the landing point through `camera` at the radio's depth. After `done`, or on `skip()`, the group is hidden and its geometry, materials and env texture are disposed. Hero size is fitted to the camera so the radio spans at most 70% of the shorter view dimension.
- [ ] **Step 6: Write `tools/embed_boombox.py`** (`python tools/embed_boombox.py tools/kunt_fm_boombox.glb app/src/main/assets/kunt_fm_boombox_data.js`) and run it.
- [ ] **Step 7: Commit** `feat(intro): boombox timeline and scene module`.

### Task 3: Wire into the WebView scene, remove the crest

**Files:**
- Modify: `app/src/main/assets/xmb_bg.html` (script tags at lines 24-26; crest lights/pivot/loader near 125-152; `skipIntro` handling near 181-191; crest animation block near 266-305)
- Delete: `app/src/main/assets/kunt_fm_logo_data.js`, `tools/kunt_fm_logo.glb`, `tools/build_kunt_fm_logo.py`, `tools/export_kunt_fm_glb.py`
- Create: `tools/tests/render_intro.py`

**Interfaces:**
- Consumes: `window.KuntBoomboxIntro` from Task 2.
- Produces: `window.skipIntro()`, `window.setIntroLanding(xCss, yCss, sizeCss)`; query params `?skipIntro=1` (unchanged) and `?introT=<seconds>` (freezes `introTime` at that value); cues delivered as `window.KuntIntro && window.KuntIntro.onCue(name)`.

- [ ] **Step 1: Write `tools/tests/render_intro.py`** (Playwright, headless Chrome with SwiftShader). For themes `forest`, `lounge`, `hell` and `introT` in `0.3, 0.8, 1.2, 1.6, 2.2, 2.8`, at 412×915, plus `forest` at 915×412 and 360×1000: save a PNG, fail on any console error or page error, and fail if the PNG is under 20 KB. A second pass loads `forest` with the data script blocked and asserts no errors. A third pass loads with `skipIntro=1`, injects a recording `window.KuntIntro` before load, waits 1 s and asserts zero cues were recorded.
- [ ] **Step 2: Run it** → fails (`introT` unsupported, crest still present).
- [ ] **Step 3: Edit `xmb_bg.html`.** Swap the `kunt_fm_logo_data.js` tag for `kunt_fm_boombox_data.js` and `boombox_intro.js`. Remove `emblemPivot`, the four crest node variables, the crest loader and the crest animation block. Keep `keyLight` and `rimLight` but make them intro-only: their intensity is multiplied by `1 - timeline.exit` and they are removed from the scene at `done`, so the worlds are lit exactly as when the crest had gone. In the frame loop, call `intro.update(introTime, camera)` and forward `cuesBetween(prevIntroTime, introTime)` to the bridge. Add `introT` and the two window functions.
- [ ] **Step 4: Run the render script** → passes. Look at every frame: gloss visible on walnut and brass, letters light in order, radio inside the frame in all three sizes, last frame shows it small in the top-left.
- [ ] **Step 5: Worlds regression.** Render all nine themes at two hours each with `skipIntro=1` from this tree and from the v3.3.1 baseline commit; compare with PIL. Expected: mean absolute pixel difference under 1.0 per theme.
- [ ] **Step 6: Commit** `feat(intro): boombox replaces crest in the WebView scene`.

### Task 4: Intro sounds

**Files:**
- Create: `tools/make_intro_sounds.py`, `tools/tests/test_intro_sounds.py`
- Output: `app/src/main/res/raw/intro_hiss.wav`, `intro_tick.wav`, `intro_tuned.wav` (22,050 Hz, mono, 16-bit)

- [ ] **Step 1: Write the failing test** (plain `python`, `wave` + numpy): each file exists, is mono 22,050 Hz 16-bit; durations are hiss 1.60 s ±0.02, tick ≤ 0.06 s, tuned ≤ 0.35 s; peak amplitude is ≤ 0.5 full-scale for hiss and ≤ 0.8 for the others; first and last 2 ms of every file are below 0.02 (no clicks from hard edges); combined size < 120 KB.
- [ ] **Step 2: Run it** → fails, files missing.
- [ ] **Step 3: Write `tools/make_intro_sounds.py`** with a fixed random seed. Hiss: band-passed noise (roughly 800 Hz to 5 kHz) with a slow wobble, fading in over 0.15 s and out over 0.25 s. Tick: a 5 ms noise burst through a 2.2 kHz resonance with exponential decay. Tuned: a soft low thump (140 Hz, 80 ms decay) plus a quiet two-note warm chime (D5, A5). Run it.
- [ ] **Step 4: Run the test** → passes.
- [ ] **Step 5: Commit** `feat(intro): synthesized intro sounds`.

### Task 5: Kotlin feedback, bridge and intro flow

**Files:**
- Create: `app/src/main/java/com/kuntradio/app/ui/intro/IntroFeedback.kt`, `app/src/test/java/com/kuntradio/app/IntroFeedbackTest.kt`
- Modify: `data/SettingsStore.kt`, `ui/KuntRadioViewModel.kt`, `ui/components/Ps3WaveBackground.kt`, `MainActivity.kt` (lines 130-141, 155-163, 205-214, and delete `StartupLetterRevealOverlay` from line 272), `ui/screens/ConnectScreen.kt`

**Interfaces:**
- Consumes: cue names and `window.skipIntro()` / `window.setIntroLanding(...)` from Task 3; sound files from Task 4.
- Produces:
  - `fun shouldPlayIntroSound(enabled: Boolean, ringerMode: Int, radioActive: Boolean, isRecreation: Boolean): Boolean`
  - `enum class IntroAction { START_HISS, TICK, TUNED, END_INTRO, NONE }`
  - `fun introActionFor(cue: String): IntroAction`
  - `class IntroFeedback(context: Context) { fun handle(action: IntroAction, soundOn: Boolean, view: View); fun stop(); fun release() }`
  - `SettingsStore.introFeedbackEnabled: Boolean` (default `true`) and `saveIntroFeedbackEnabled(enabled: Boolean)`
  - `Ps3WaveBackground(..., onIntroCue: (String) -> Unit = {}, introSkipSignal: Int = 0, introLandingDp: Triple<Float, Float, Float>? = null)`

- [ ] **Step 1: Write the failing tests** in `IntroFeedbackTest`:
  - `shouldPlayIntroSound(true, AudioManager.RINGER_MODE_NORMAL, false, false)` is true
  - false for each of: `enabled = false`; `RINGER_MODE_SILENT`; `RINGER_MODE_VIBRATE`; `radioActive = true`; `isRecreation = true`
  - `introActionFor("display") == START_HISS`; `"letter0"` and `"letter5"` → `TICK`; `"tuned"` → `TUNED`; `"handoff"` → `END_INTRO`; `"done"`, `""` and `"letter9x"` → `NONE`
- [ ] **Step 2: Run** `gradlew testDebugUnitTest --tests "*IntroFeedbackTest"` on the PC → fails to compile.
- [ ] **Step 3: Implement the two pure functions and `IntroFeedback`.** SoundPool with `USAGE_ASSISTANCE_SONIFICATION`, max 3 streams, the three clips preloaded at construction; volumes hiss 0.25, tick 0.5, tuned 0.6. Haptics via `view.performHapticFeedback`: `CLOCK_TICK` for `TICK`, `CONTEXT_CLICK` for `TUNED`; haptics fire whenever the setting is on, whatever the ringer mode. `stop()` halts all streams.
- [ ] **Step 4: Run the tests** → pass.
- [ ] **Step 5: Add the setting.** Store flag as above; expose it through the view model the same way `acceleratedCycle` is; add one switch to `ConnectScreen` labelled "Startup sound and vibration" beside the existing toggles.
- [ ] **Step 6: Add the bridge to `Ps3WaveBackground`.** `addJavascriptInterface` an object named `KuntIntro` with `@JavascriptInterface fun onCue(name: String)` that posts to the main thread and calls `onIntroCue`. It accepts only names matching `^[a-z0-9]{1,12}$`. When `introSkipSignal` changes, evaluate `window.skipIntro && window.skipIntro()`. On page finished, evaluate `window.setIntroLanding(x, y, size)` when `introLandingDp` is set.
- [ ] **Step 7: Rewire `MainActivity`.** `showStartupIntro` goes false on `END_INTRO`, on tap, or after a 4500 ms fallback, whichever is first (replacing the fixed 2550 ms). Replace `StartupLetterRevealOverlay` with a transparent full-screen clickable box that sets `showStartupIntro = false`, bumps the skip signal and calls `feedback.stop()`. Cues are ignored once `showStartupIntro` is false. Sound gating uses `shouldPlayIntroSound` with `radioActive = radioState.mode` being podcast or music and `isRecreation = skipWebIntro`. `introLandingDp` is x = 31, y = status-bar inset in dp + 32, size = 26 (the centre of the corner logo added in Task 6). Release `IntroFeedback` in a `DisposableEffect`.
- [ ] **Step 8: Build on the PC** (`assembleDebug` + unit tests through the existing build script pattern) → BUILD SUCCESSFUL, all tests pass.
- [ ] **Step 9: Commit** `feat(intro): cue bridge, sound, haptics, setting`.

### Task 6: App icon and corner logo

**Files:**
- Create: `tools/render_boombox_icon.py`; extend `_qa/run_blender.bat` to run it
- Replace: `tools/kunt_fm_icon_master.png`; every existing `ic_launcher*` file under `app/src/main/res/mipmap-*` (same names, same sizes as today — list them first)
- Create: `app/src/main/res/drawable-nodpi/logo_boombox.png` (192 px, transparent, letters lit)
- Modify: `ui/screens/XmbHomeScreen.kt:222-236`

**Interfaces:**
- Consumes: `tools/build_boombox.py` (imported for the model), landing position from Task 5.

- [ ] **Step 1: Write `tools/render_boombox_icon.py`.** Same model, front-on with a slight downward tilt, three-point light plus a soft studio world, transparent film, Cycles at 128 samples with denoise, 1024×1024. Renders three files: icon master (letters lit), monochrome silhouette (flat white on transparent), and the 192 px corner logo. Exits non-zero if any output is missing.
- [ ] **Step 2: Add a check to the `.bat` log:** each PNG exists, has an alpha channel, and the subject's bounding box fills 60-72% of the canvas (inside the adaptive-icon safe zone).
- [ ] **Step 3: The owner runs the `.bat`; stage back the renders and review them by eye** at 1024, 96 and 48 px. Letters must still read as lit amber at 48 px; if they do not, enlarge the display in the icon pose only.
- [ ] **Step 4: Generate the launcher files** from the master with PIL, matching the existing names and pixel sizes. Adaptive icon: foreground = boombox, background = solid `#2B1A10`, plus a `<monochrome>` layer.
- [ ] **Step 5: Add the corner logo** as the first child of the title row in `XmbHomeScreen`: `Image(painterResource(R.drawable.logo_boombox), contentDescription = null, modifier = Modifier.size(26.dp))`, before the "KUNT FM" text.
- [ ] **Step 6: Check the landing.** Composite the `introT=2.95` render over a screenshot-scale mock of the top bar (logo at x 18-44 dp); the 3D radio's centre must be within 3 dp of the logo's centre at 412×915. Adjust the landing constants in Task 5's call if not.
- [ ] **Step 7: Commit** `feat(intro): boombox app icon and corner logo`.

### Task 7: Release v3.4.0

**Files:**
- Modify: `app/build.gradle.kts:16-17` (`versionCode = 22`, `versionName = "3.4.0"`)
- Create: `_qa/build_v340.ps1`, `_qa/run_build_v340.bat`, `_qa/qa_publish_v340.ps1`, `_qa/run_publish_v340.bat` (copied from the v3.3.1 scripts, including the quoted `--screenshot` fix)

- [ ] **Step 1: Commit files to the PC** with `device_commit_files`, deletions included.
- [ ] **Step 2: Owner runs the build `.bat`.** Gate, all must hold: Gradle exit 0; release APK exists; signer SHA-1 matches; unit tests pass; APK is less than 1 MB larger than the v3.3.1 APK.
- [ ] **Step 3: Owner runs the publish `.bat`.** Gate: the 18 world renders are each ≥ 20 KB, plus six intro renders (`introT` values from Task 3, theme `forest`). Then one release commit, push, GitHub release `v3.4.0` with the APK attached.
- [ ] **Step 4: Confirm** `PUSH_EXIT=0` and `RELEASE_EXIT=0` in the log and that the release page lists the APK.
- [ ] **Step 5: Owner updates on the phone and reports:** timing feel, sound level, haptic strength, corner-logo landing, icon on the launcher. Tweaks from that feedback are a follow-up patch.
- [ ] **Step 6: Report and agent handoff note** to the owner (short reply; HANDOFF.md is not edited).
