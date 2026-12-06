# KUNT FM — Full Agent Handoff Document

## Project Overview
**KUNT FM** (`com.kuntradio.app`) is a personal Android app (Kotlin + Jetpack Compose + Three.js WebGL background in `WebView`) built for the user's **Google Pixel 10 Pro XL** that connects to their **Spotify Premium** account and turns any followed podcast + shuffled playlist into a live radio station:
- Smart Hybrid chapter/timer breaks (parses episode description/RSS timestamps or falls back to configurable minute intervals).
- Smooth silent `STREAM_MUSIC` volume fade-out → 1–3 shuffled songs (with 2026 `/playlists/{id}/items` + native App Remote shuffle fallback) → smooth fade-in back to podcast with 3–5s context rewind.
- Filters out locked Patreon / subscriber-only episodes (`market=from_token`, `is_playable`, `restrictions`, short teasers).
- Auto-connects Spotify App Remote on startup.
- Startup-only boombox intro that lights up K-B-E-L-F-M (`worlds_src/intro.js`, model in `kunt_fm_boombox_data.js`), rotating Settings cog wheel, spinning Refresh icon, Plus Jakarta Sans UI, and 1-tap GitHub Releases self-updater.

### Identity & Credentials
- **Repo:** `https://github.com/fleet4302/kunt-fm` (`gh` authenticated as `fleet4302`, public repo for 1-tap in-app updater)
- **Latest Published Release:** `v3.3.0` (`versionCode = 20`) — https://github.com/fleet4302/kunt-fm/releases/tag/v3.3.0
- **Spotify Client ID (pre-filled in `SpotifyAuthManager.kt`):** `1e7c9f14ab5c488782183a1ac7e1ec78`
- **Spotify Redirect URI:** `kuntradio://callback`
- **APK Debug Keystore SHA-1:** `7A:B2:1E:26:29:C1:8B:7D:53:9C:A7:0B:EF:F1:4C:14:FC:3F:9C:61`

---

## Local Windows Toolchain
- **Workspace:** `c:\Users\lbfra\KUNT RADIO`
- **JDK 17:** `C:\Users\lbfra\AppData\Local\Programs\jdk-17\jdk-17.0.21.1+2`
- **Android SDK:** `C:\Users\lbfra\AppData\Local\Android\Sdk` (Android 35, build-tools 35.0.0)
- **Gradle 8.11.1:** `C:\Users\lbfra\AppData\Local\Programs\gradle\gradle-8.11.1\bin\gradle.bat`
- **Installed UI/UX Skills:** `C:\Users\lbfra\.gemini\antigravity\skills\` (`aurea-ui-skill`, `ux-skill`, `design-skills`, `interface-craft`, `mixo-app-style`) + `threejs-*` graphics skills in `C:\Users\lbfra\.gemini\config\plugins\threejs-awesome-graphics-agent-skills\skills\`.

### Build & Publish Commands (Bump `versionCode` + `versionName` in `app/build.gradle.kts` first)
```powershell
$env:JAVA_HOME = "C:\Users\lbfra\AppData\Local\Programs\jdk-17\jdk-17.0.21.1+2"
$env:ANDROID_HOME = "C:\Users\lbfra\AppData\Local\Android\Sdk"
$env:ANDROID_SDK_ROOT = "C:\Users\lbfra\AppData\Local\Android\Sdk"
& "C:\Users\lbfra\AppData\Local\Programs\gradle\gradle-8.11.1\bin\gradle.bat" assembleDebug
Copy-Item -Force "app\build\outputs\apk\debug\app-debug.apk" "KUNT-FM-vX.Y.Z.apk"
git add -A
git commit -m "vX.Y.Z: ..."
git push origin main
gh release create vX.Y.Z "KUNT-FM-vX.Y.Z.apk" --title "KUNT FM vX.Y.Z" --notes "..."
```

### Verified Headless Portrait Visual QA Command (`412×915`)
Always use `Start-Process -Wait` with an isolated `--user-data-dir` so Edge renders SwiftShader WebGL reliably and exits cleanly:
```powershell
$edge = "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
$ud = "$env:TEMP\kunt_edge_qa"
Start-Process -FilePath $edge -ArgumentList `
  '--headless=new',"--user-data-dir=$ud",'--enable-webgl','--ignore-gpu-blocklist',`
  '--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader',`
  '--window-size=412,915','--virtual-time-budget=900',`
  '--screenshot=qa_shot.png',`
  'file:///C:/Users/lbfra/KUNT%20RADIO/app/src/main/assets/xmb_bg.html?theme=christmas&hour=21.5&mode=talk&t=12' -Wait
```
Query parameters supported by `xmb_bg.html` (full list in the comment at the top of that file and in `worlds_src/WORLD_CONTRACT.md` section 9):
- `theme`: `lounge_auto` (default; follows `dark=0|1`), `lounge_dark`, `lounge_light`, `forest`, `coast`, `aurora`, `christmas`, `neon_city`, `reef`, `orbit`, `night_drive`. Anything else (the removed `heaven`, `hell`, `desert`, `rooftop`, unknown ids) shows a lounge; the old `lounge` is the dark lounge.
- `hour`: `0`–`24` (e.g. `10.5` day, `17.8` sunset, `21.5` night)
- `mode`: `idle`, `talk`, `music`, `paused`
- `t=<seconds>`: still mode, renders that exact frame and stops (no intro); `window.__done` turns true when it is on screen
- `skipIntro=1`: skips the 3 s startup boombox intro; `q=high|mid|low` pins the quality tier

On Linux / in a sandbox use the scripts instead: `python3 worlds_dev/shot.py "<theme>&hour=13&radio=music&t=12" out.png`, `python3 tools/tests/render_worlds.py`, `python3 tools/render_theme_thumbs.py` (Settings thumbnails).

---

## Architecture & Key Files
- **3D engine and worlds ("Worlds v2", Three.js r182):**
  - Source is ES modules in `worlds_src/`; `bash tools/build_worlds.sh` bundles it into the one classic script the WebView loads, `app/src/main/assets/worlds.bundle.js` (about 1.5 MB, 480 KB compressed). **The bundle is generated: never edit or hand-merge it, rebuild and commit it.** Three.js comes from `worlds_src/node_modules` (`npm install` there once); the old r149 `three.min.js`, `GLTFLoader.js`, `boombox_intro.js` and `themes/world_*.js` are gone.
  - `app/src/main/assets/xmb_bg.html` — the page: two script tags (`kunt_fm_boombox_data.js`, the intro's model as base64, and `worlds.bundle.js`). Entry points the app calls: `setVisualTheme`, `setRadioVisualState`, `setAcceleratedCycle`, `onDialSwipe`, `skipIntro`, `setIntroLanding`, `handoverPulse`, `setSystemDark`.
  - `worlds_src/engine.js` — one renderer, the HDR frame pipeline (backdrop + scene into a multisampled target, GTAO, bloom, ACES output), clock and radio state (`env`), quality tiers with automatic step-down (`perf.js`), build / teardown / fallback of worlds. `kit.js` — shared helpers (seeded random, canvas textures, instancing, static merge). `intro.js` + `intro_timeline.js` — the startup boombox. `resolve.js` — theme id to world id.
  - `worlds_src/WORLD_CONTRACT.md` — **read this before touching a world**: module shape, `ctx`, `env`, dispose rules, the performance budget (150 draw calls / 600k triangles on high, at most 4 lights + 2 shadow casters per scene, never hide a light, nothing that moves casts into a static shadow map).
  - Ten worlds in `worlds_src/worlds/` (`<id>.js` plus a folder of parts), registered in `worlds/index.js`; eleven theme ids in the app (`data/VisualThemes.kt`), because `lounge_auto` picks one of the two lounges from the system dark mode:
    1. `lounge.js` — **Lounge, dark and light** (`lounge_dark`: hi-fi room with a round window on a rainy alley; `lounge_light`: the same room over rolling hills)
    2. `forest.js` — **Forest** (old-growth clearing, mossy stream, a lived-in camp, sun shafts, owl, stag)
    3. `coast.js` — **Coast** (cliff-top lookout over a cove, camper van camp, breakers, lighthouse)
    4. `aurora.js` — **Aurora** (frozen arctic lake, raymarched curtains mirrored in the ice, cabins)
    5. `christmas.js` — **Christmas** (snowy alpine village square round a decorated tree, toy train, sleigh)
    6. `neon_city.js` — **Neon city** (rainy signage street seen from a pedestrian bridge; dusk to night only)
    7. `reef.js` — **Reef** (coral garden under Snell's window, sunken rowboat with a lit lantern)
    8. `orbit.js` — **Orbit** (cosy station cupola over an invented planet, a sunrise every lap)
    9. `night_drive.js` — **Night drive** (back seat of a convertible on an endless coast highway; dusk to night only)
  - Tests: `python3 tools/tests/render_worlds.py` (stills of every world, theme-switch memory, entry points, light rules, live loop, failure handling), `python3 tools/tests/render_intro.py` (the intro, about 20 minutes), `node tools/tests/worlds_perf.test.js` (also run by `bash tools/compile_check.sh --test`). `worlds_dev/` has the still / clip renderers and a live harness.
- **Custom App Icon:**
  - Master artwork: `tools/kunt_fm_icon_master.png` (1024×1024 brushed-gold beveled K + smoked-chrome radio tuning dial + ruby ON AIR dot on matte obsidian `#0B0D0B`)
  - Adaptive foreground: `app/src/main/res/drawable-nodpi/ic_launcher_foreground_img.png` (512×512 scaled to 78% for Android adaptive mask safe-zone)
  - Adaptive XMLs: `app/src/main/res/mipmap-anydpi-v26/ic_launcher.xml`, `ic_launcher_round.xml`, `drawable/ic_launcher_background.xml`
  - Legacy & round mipmaps: `app/src/main/res/mipmap-{mdpi,hdpi,xhdpi,xxhdpi,xxxhdpi}/ic_launcher{,_round}.png`
- **Android App (`app/src/main/java/com/kuntradio/app/`):**
  - `ui/screens/XmbHomeScreen.kt` — Swiping hi-res podcast carousel, ON AIR deck with live episode/playlist dropdowns, rotating Settings cog wheel, spinning Refresh icon.
  - `ui/screens/ConnectScreen.kt` — Settings (Updates at top → Spotify Account → Spotify Developer → theme gallery (11 tiles, thumbnails `res/drawable-nodpi/theme_<id>.jpg` rendered by `tools/render_theme_thumbs.py`) + Accelerated Cycle toggle → Diagnostics at bottom).
  - `radio/RadioEngine.kt`, `radio/RadioPlaybackService.kt`, `radio/AudioFader.kt` — Foreground playback service, smart chapter/timer break engine, smooth volume fader.
  - `spotify/SpotifyAuthManager.kt`, `SpotifyWebApi.kt`, `SpotifyRemoteController.kt` — PKCE OAuth, 2026 `/playlists/{id}/items`, App Remote control.
  - `update/AppUpdater.kt` & `util/CrashReporter.kt` — 1-tap GitHub Releases updater & crash/diagnostic logger.

---

## Important Rules & Constraints
- **WebView Android Rules:** Never use `fetch()` for local `file://` assets (blocked by CORS); embed binary assets as JS base64 or use procedural `CanvasTexture`. Never force `WebView.setLayerType(LAYER_TYPE_HARDWARE, null)` (blanks WebGL on Android 14/15). The background WebView (`ui/components/Ps3WaveBackground.kt`) is destroyed when it leaves composition (`onRelease` → `tearDownWebView`: about:blank, detach, `destroy()`), and `onRenderProcessGone` returns true and rebuilds it (no intro; it gives up after three renderer deaths in a minute), so a renderer death never takes the app process and the radio service with it. Rules in `BackgroundWebViewLifecycle.kt`, tested in `BackgroundWebViewLifecycleTest`. MainActivity has no `configChanges`: rotation and dark-mode switches still recreate the Activity (and rebuild the page).
- **Worlds:** follow `worlds_src/WORLD_CONTRACT.md`; each world owns its lights and works in linear HDR (the engine tone-maps once). After any change under `worlds_src/` run `bash tools/build_worlds.sh` and commit the bundle.
- **User Preference:** Do not build/publish mid-batch when working on multiple themes — finish & visually QA all changes first, then build & publish one clean release.
- **Security/Policy Boundary:** Keep any requests for covert/bulk phone photo or video exfiltration refused.
