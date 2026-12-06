# Worlds v2 — design (KBEL FM v3.6.0)

## Intent
Replace every 3D background world with new ones built from scratch: photoreal light, sky,
water and materials with stylized, slightly surreal shapes and colour ("realistic but surreal").
Worlds must feel lived in and alive, and move cinematically, without hurting readability of the UI.

## Decisions (owner, 2026-12-05)
- Ten worlds: forest, christmas, coast, aurora (rebuilt); lounge_dark, lounge_light; neon_city,
  reef, orbit, night_drive (new). Removed: heaven, hell, desert, rooftop (users on a removed theme
  move to the lounge).
- Default for new installs: lounge following the phone's dark/light setting (theme id `lounge_auto`);
  an existing saved theme is kept. Old id `lounge` maps to `lounge_dark`.
- Time of day per world: forest, christmas, coast, aurora and the lounges follow the real clock;
  neon_city and night_drive stay dusk-to-night; orbit cycles sunrises; reef shifts sunlit ↔ deep blue.
- Motion: slow camera journeys on long loops; weather events; reaction to talk vs music and a
  moment on each handover; rare surprises; small lived-in details in every world.
- Performance: 60 fps target on the owner's phone with automatic quality tiers.
- Process: dark lounge first; the owner approves a still of each world before it is built out;
  one phone test at the end.

## Approach
- Engine: Three.js r182, WebGL2 renderer (Android WebView compatibility; WebGPU-only techniques from
  the skills are adapted to their WebGL equivalents or cheaper forms). One shared foundation:
  renderer + HDR composer (MSAA target → GTAO → bloom → single tone map/output), one authoritative
  key-light direction per world, sky/IBL generated from the world's own sky, seeded procedural
  textures, instancing kit, quality tiers (DPR, AO, shadow size) with auto step-down, a virtual clock.
- Considered and rejected: keeping r149 (skills unusable, old worlds are being replaced anyway);
  WebGPU renderer (not guaranteed in Android WebView); pre-rendered video loops (no clock, weather
  or radio reaction, large APK).
- Contract with the app stays: `xmb_bg.html` entry, `?theme=`, `setVisualTheme`, time-of-day and
  accelerated cycle, talk/music mode, intro boombox + landing, skipIntro. New: handover pulse hook,
  `lounge_auto` resolved app-side from system dark mode.
- App side: theme list, Settings thumbnails (re-rendered), per-world accent colours (distinct hues),
  theme-id migration.

## Constraints
- UI readability: covers sit mid-screen, text group below, on-air bar at the bottom; each world
  keeps its hero in the top third and calm detail elsewhere.
- No network at runtime; all assets generated in code or bundled; APK growth budget +1.5 MB.
- Deterministic (seeded) so headless renders are reproducible; every world has morning/day/dusk/night
  stills (where applicable) and a motion capture before sign-off.

## Left to the builder
Per-world composition, props, camera paths, event timing and exact palette — each proposed to the
owner as a still first.
