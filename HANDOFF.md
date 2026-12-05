# KUNT FM — Full Agent Handoff Document

## Project Overview
**KUNT FM** (`com.kuntradio.app`) is a personal Android app (Kotlin + Jetpack Compose + Three.js WebGL background) that connects to the user's **Spotify Premium** account and turns any followed podcast + shuffled playlist into a live new-age radio station (plays podcast chunks using smart description/RSS chapter breaks or a timer, smoothly fades out the podcast via `AudioFader`, fades in 1–3 shuffled songs, then fades back to the podcast with a 3–5s context rewind).

- **Target Device:** Google Pixel 10 Pro XL (high-DPI OLED, flagship GPU; portrait aspect ~`412×915`)
- **GitHub Repo:** `https://github.com/fleet4302/kunt-fm` (logged in via `gh` as `fleet4302`, public repo for 1-tap in-app GitHub Releases auto-updater!)
- **Latest Published Release:** `v3.2.0` (`versionCode = 19`)
- **Spotify Client ID (pre-filled in `SpotifyAuthManager.kt`):** `1e7c9f14ab5c488782183a1ac7e1ec78`
- **Spotify Redirect URI:** `kuntradio://callback`
- **APK Debug Keystore SHA-1:** `7A:B2:1E:26:29:C1:8B:7D:53:9C:A7:0B:EF:F1:4C:14:FC:3F:9C:61`

---

## Local Windows Toolchain (Already Installed & Ready)
- **JDK 17:** `C:\Users\lbfra\AppData\Local\Programs\jdk-17\jdk-17.0.21.1+2`
- **Android SDK:** `C:\Users\lbfra\AppData\Local\Android\Sdk` (Android 35, build-tools 35.0.0, platform-tools)
- **Gradle 8.11.1:** `C:\Users\lbfra\AppData\Local\Programs\gradle\gradle-8.11.1\bin\gradle.bat`
- **GitHub CLI:** `gh` (authenticated as `fleet4302`, `gh auth setup-git` configured)
- **Installed UI/UX Skills:** `C:\Users\lbfra\.gemini\antigravity\skills\` (`aurea-ui-skill`, `ux-skill`, `design-skills`, `interface-craft`, `mixo-app-style`) + built-in `threejs-*` graphics skills in `C:\Users\lbfra\.gemini\config\plugins\threejs-awesome-graphics-agent-skills\skills\`.

### Build & Publish Command (ONLY run once ALL themes are complete!)
```powershell
$env:JAVA_HOME = "C:\Users\lbfra\AppData\Local\Programs\jdk-17\jdk-17.0.21.1+2"
$env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"
$env:PATH = "$env:JAVA_HOME\bin;$env:ANDROID_HOME\platform-tools;$env:PATH"
& "C:\Users\lbfra\AppData\Local\Programs\gradle\gradle-8.11.1\bin\gradle.bat" assembleDebug --no-daemon --console=plain
Copy-Item -Force "app\build\outputs\apk\debug\app-debug.apk" "KUNT-FM-v3.2.0.apk"
git add -A
git commit -m "v3.2.0: All 9 deep-crafted 3D themes"
git push origin main
gh release create v3.2.0 "KUNT-FM-v3.2.0.apk" --title "KUNT FM v3.2.0" --notes "..."
```

### Visual QA Command (Render Any Theme at Pixel Portrait Size!)
```powershell
$edge = "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
$url = "file:///C:/Users/lbfra/KUNT%20RADIO/app/src/main/assets/xmb_bg.html?theme=forest&hour=17.8&mode=talk&skipIntro=1"
& $edge --headless=new --enable-webgl --ignore-gpu-blocklist --use-gl=angle --use-angle=swiftshader --enable-unsafe-swiftshader --window-size=412,915 --virtual-time-budget=800 --screenshot="qa_shot.png" "$url"
```
Query parameters supported by `xmb_bg.html`:
- `theme`: `forest`, `christmas`, `lounge`, `desert`, `coast`, `aurora`, `rooftop`, `heaven`, `hell`
- `hour`: `0`..`24` (e.g. `6.5` dawn, `13.0` noon, `17.8` golden sunset, `23.0` night)
- `mode`: `idle`, `talk`, `music`, `paused`
- `skipIntro=1`: skips the 2.75s 3D dissecting `KUNT FM` crest startup animation.

---

## Key App Files
- `app/src/main/assets/xmb_bg.html` — Three.js WebGL host, DPR 2.0, day/night clock (real-world default + accelerated toggle), radio-reactive weather envelope, startup-only dissecting 3D PBR `KUNT FM` crest (`kunt_fm_logo_data.js`).
- `app/src/main/assets/themes/world_atmosphere.js` — Shared Rayleigh/Mie sky dome, limb-darkened sun/moon disc, eroded volumetric clouds with silver-lining, pinpoint stars, Aurora shader, weather particles (fireflies/rain/snow/embers), and gliding bird flock.
- `app/src/main/assets/themes/world_*.js` — All 9 dedicated deep-crafted 3D themes (`world_forest.js`, `world_christmas.js`, `world_lounge.js`, `world_coast.js`, `world_desert.js`, `world_aurora.js`, `world_rooftop.js`, `world_heaven.js`, `world_hell.js`). Obsolete `worlds_nature.js` & `worlds_vibe.js` removed!
- `app/src/main/java/com/kuntradio/app/ui/screens/XmbHomeScreen.kt` — Main UI (Plus Jakarta Sans, swiping hi-res podcast carousel, live episode/playlist dropdowns, rotating Settings cog wheel, spinning Refresh icon, adaptive deck tinting).
- `app/src/main/java/com/kuntradio/app/ui/screens/ConnectScreen.kt` — Redesigned Settings screen (1. Updates at top, 2. Spotify Account, 3. Spotify Developer, 4. Themes & Weather 2-column gallery + Accelerated Day/Night switch, 5. Crash & Diagnostics at bottom).
- `app/src/main/java/com/kuntradio/app/radio/RadioEngine.kt` & `AudioFader.kt` — Smart Hybrid chapter/timer break engine + silent smooth `STREAM_MUSIC` fade-out/fade-in transitions.
- `app/src/main/java/com/kuntradio/app/spotify/SpotifyWebApi.kt` — Uses 2026 `/playlists/{id}/items`, `maxByOrNull` hi-res images, and filters out locked Patreon/subscriber-only episodes.
- `app/src/main/java/com/kuntradio/app/update/AppUpdater.kt` — 1-tap GitHub Releases self-updater (`fleet4302/kunt-fm`).
- `app/src/main/java/com/kuntradio/app/util/CrashReporter.kt` — Uncaught crash catcher + 40-event rolling diagnostic log.

---

## 9-Theme Deep-Craft Roadmap (Work ONE AT A TIME, Visual QA Each, NO Build Until All 9 Done!)
User rules:
- **DO NOT rush multiple themes into basic primitives.** Read the matching Three.js specialist skill (`threejs-procedural-architecture`, `threejs-water-optics`, `threejs-lighting-and-gi`, `threejs-precipitation-surfaces`, `threejs-terrain-and-landscapes`, etc.) for each world, use procedural Canvas textures + lit PBR/Lambert materials + real silhouettes, and visually verify via headless portrait screenshot!
- **DO NOT run Gradle build or `gh release create` until ALL themes are finished.**

### Status Checklist (ALL 9 COMPLETE & VISUALLY VERIFIED!)
1. [x] **PNW Forest (`world_forest.js`)** — DONE! Textured feathery Douglas firs (root-anchored trunk+crown sway fixed!), furrowed bark, 3-tier Cascade ridges with slope-driven snow, glassy FBM river creek, curling valley mist, day birds, night fireflies, rain.
2. [x] **Christmas (`world_christmas.js`)** — DONE! Cozy snowy alpine village with sculpted timber log cabins, warm glowing mullioned windows & chimneys with rising smoke, wrought-iron street lanterns, snow-laden spruces, twinkling fairy-light village Christmas tree with star topper, swirling snowfall, and winter day/dusk/starry-night cycle.
3. [x] **70s Analog Lounge (`world_lounge.js`)** — DONE! Recognizable 1970s hi-fi listening room interior: vertical walnut acoustic slat walls, tall starry evening picture window, brass mushroom floor lamp, mid-century walnut credenza, silver-face analog stereo receiver with glowing amber VU meters & FM dial, spinning grooved vinyl LP turntable, and twin floorstanding vintage speakers.
4. [x] **Pacific Coast (`world_coast.js`)** — DONE! Multi-wave Fresnel ocean with sunset/moon glitter, dark wet basalt sea stacks & mossy headland, tapered white-and-crimson lighthouse tower with feather-soft volumetric sweeping beam, keeper's cottage, coastal gulls & rain squalls.
5. [x] **Desert Highway (`world_desert.js`)** — DONE! Stepped Monument Valley sandstone mesas with horizontal strata, two-lane Southwest asphalt highway with yellow dashes, branching multi-arm saguaro cacti, red dunes, soaring hawks & distant heat lightning.
6. [x] **Alpine Aurora (`world_aurora.js`)** — DONE! Sharp glacial granite peaks with Aurora snow bounce, 3D curving volumetric Northern Lights curtains, shimmering frozen alpine lake, root-anchored snow-dusted arctic spruces, and snowfall.
7. [x] **Rainy Rooftop (`world_rooftop.js`)** — DONE! Wet asphalt terrace with expanding concentric raindrop ripples & reflected city streaks, concrete parapet, wooden NYC water tower on steel stilts, multi-depth lit skyline with blinking red aviation beacons & slanting rain.
8. [x] **Heaven (`world_heaven.js`)** — DONE! Billowing sunlit-gold & lavender cumulus cloud sea, classical ivory marble colonnade & distant sanctuary arch, golden sunbeams, drifting light dust & soaring pure-white doves.
9. [x] **Hell (`world_hell.js`)** — DONE! Boiling domain-warped molten magma river, cracked obsidian shores, lava-underlit hexagonal basalt columns, jagged caldera peaks, crimson volcanic ash sky & fierce rising ember storm.
