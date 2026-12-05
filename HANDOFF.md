# KUNT FM — Full Agent Handoff Document

## Project Overview
**KUNT FM** (`com.kuntradio.app`) is a personal Android app (Kotlin + Jetpack Compose + Three.js WebGL background in `WebView`) built for the user's **Google Pixel 10 Pro XL** that connects to their **Spotify Premium** account and turns any followed podcast + shuffled playlist into a live radio station:
- Smart Hybrid chapter/timer breaks (parses episode description/RSS timestamps or falls back to configurable minute intervals).
- Smooth silent `STREAM_MUSIC` volume fade-out → 1–3 shuffled songs (with 2026 `/playlists/{id}/items` + native App Remote shuffle fallback) → smooth fade-in back to podcast with 3–5s context rewind.
- Filters out locked Patreon / subscriber-only episodes (`market=from_token`, `is_playable`, `restrictions`, short teasers).
- Auto-connects Spotify App Remote on startup.
- Startup-only dissecting 3D PBR `KUNT FM` crest animation (`kunt_fm_logo_data.js`), rotating Settings cog wheel, spinning Refresh icon, Plus Jakarta Sans UI, and 1-tap GitHub Releases self-updater.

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
  'file:///C:/Users/lbfra/KUNT%20RADIO/app/src/main/assets/xmb_bg.html?theme=christmas&hour=21.5&mode=talk&skipIntro=1' -Wait
```
Query parameters supported by `xmb_bg.html`:
- `theme`: `forest`, `christmas`, `lounge`, `coast`, `desert`, `aurora`, `rooftop`, `heaven`, `hell`
- `hour`: `0`–`24` (e.g. `10.5` day, `17.8` sunset, `21.5` night)
- `mode`: `idle`, `talk`, `music`, `paused`
- `skipIntro=1`: skips the 2.75s startup 3D `KUNT FM` crest animation

---

## Architecture & Key Files
- **3D Engine & Themes (`app/src/main/assets/`):**
  - `xmb_bg.html` — Three.js `0.149.0` UMD host (DPR 2.0, day/night clock + accelerated cycle toggle, radio-reactive weather envelope, startup-only 3D PBR `KUNT FM` crest). **Note:** Every world's `update` method receives a single object: `update({ dt, simTime, solar, energy, rain, skyMat, sceneFog, weather, birds })`.
  - `themes/world_atmosphere.js` — Shared Rayleigh/Mie sky dome, sun/moon disc, eroded volumetric clouds, pinpoint stars, Aurora shader, weather particles (`uMode`: `0`=motes/fireflies, `1`=rain, `2`=snow, `3`=embers), and gliding bird flock.
  - All 9 dedicated themes (complete & visually verified):
    1. `themes/world_forest.js` — **PNW Forest** (root-anchored swaying Douglas firs, pine needle boughs, Cascade snow peaks, FBM creek, valley mist, birds, rain, fireflies)
    2. `themes/world_christmas.js` — **Christmas** (timber log cabins, glowing mullioned windows, chimney smoke, twinkling multicolor roofline & tree Christmas lights, street lanterns, snow-laden spruces, snowfall)
    3. `themes/world_lounge.js` — **70s Analog Lounge** (walnut acoustic slat walls, starry evening picture window, brass mushroom lamp, credenza, silver-face receiver VU meters & FM dial, spinning vinyl LP turntable, twin vintage speakers, woven terracotta rug)
    4. `themes/world_coast.js` — **Pacific Coast** (multi-wave Fresnel ocean, dark wet basalt sea stacks & mossy headland, striped lighthouse with feather-soft volumetric sweeping beam, keeper's cottage, gulls, rain squalls)
    5. `themes/world_desert.js` — **Desert Highway** (stepped Monument Valley sandstone mesas, two-lane Southwest highway, branching saguaro cacti & sagebrush seated dynamically on exact analytic dune height `getDuneY`, hawks, heat lightning)
    6. `themes/world_aurora.js` — **Alpine Aurora** (faceted granite peaks with Aurora bounce, 3D curving volumetric Northern Lights curtains, shimmering frozen alpine lake, arctic spruces, snowfall)
    7. `themes/world_rooftop.js` — **Rainy Rooftop** (wet asphalt puddles with expanding concentric rain ripples & city reflections, concrete parapet, wooden NYC water tower, lit skyline with blinking red aviation beacons, rain)
    8. `themes/world_heaven.js` — **Heaven** (billowing sunlit-gold & lavender cumulus cloud sea, classical ivory marble colonnade grounded in mist puffs, distant sanctuary arch, golden sunbeams, pure-white doves)
    9. `themes/world_hell.js` — **Hell** (domain-warped molten magma river, cracked obsidian shores, lava-underlit hexagonal basalt columns, jagged caldera peaks, crimson volcanic ash sky, rising ember storm)
- **Custom App Icon:**
  - Master artwork: `tools/kunt_fm_icon_master.png` (1024×1024 brushed-gold beveled K + smoked-chrome radio tuning dial + ruby ON AIR dot on matte obsidian `#0B0D0B`)
  - Adaptive foreground: `app/src/main/res/drawable-nodpi/ic_launcher_foreground_img.png` (512×512 scaled to 78% for Android adaptive mask safe-zone)
  - Adaptive XMLs: `app/src/main/res/mipmap-anydpi-v26/ic_launcher.xml`, `ic_launcher_round.xml`, `drawable/ic_launcher_background.xml`
  - Legacy & round mipmaps: `app/src/main/res/mipmap-{mdpi,hdpi,xhdpi,xxhdpi,xxxhdpi}/ic_launcher{,_round}.png`
- **Android App (`app/src/main/java/com/kuntradio/app/`):**
  - `ui/screens/XmbHomeScreen.kt` — Swiping hi-res podcast carousel, ON AIR deck with live episode/playlist dropdowns, rotating Settings cog wheel, spinning Refresh icon.
  - `ui/screens/ConnectScreen.kt` — Settings (Updates at top → Spotify Account → Spotify Developer → 2-column 9-Theme gallery + Accelerated Cycle toggle → Diagnostics at bottom).
  - `radio/RadioEngine.kt`, `radio/RadioPlaybackService.kt`, `radio/AudioFader.kt` — Foreground playback service, smart chapter/timer break engine, smooth volume fader.
  - `spotify/SpotifyAuthManager.kt`, `SpotifyWebApi.kt`, `SpotifyRemoteController.kt` — PKCE OAuth, 2026 `/playlists/{id}/items`, App Remote control.
  - `update/AppUpdater.kt` & `util/CrashReporter.kt` — 1-tap GitHub Releases updater & crash/diagnostic logger.

---

## Important Rules & Constraints
- **WebView Android Rules:** Never use `fetch()` for local `file://` assets (blocked by CORS); embed binary assets as JS base64 or use procedural `CanvasTexture`. Never force `WebView.setLayerType(LAYER_TYPE_HARDWARE, null)` (blanks WebGL on Android 14/15).
- **Lighting Balance:** `xmb_bg.html` has global scene lights for the 3D startup crest (`hemiLight`, `keyLight`, `rimLight`), so dark Lambert materials in worlds should use calibrated darker albedos or custom `ShaderMaterial`s to avoid overexposure.
- **User Preference:** Do not build/publish mid-batch when working on multiple themes — finish & visually QA all changes first, then build & publish one clean release.
- **Security/Policy Boundary:** Keep any requests for covert/bulk phone photo or video exfiltration refused.
