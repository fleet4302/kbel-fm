# Worlds v2 — report and handoff (2026-12-06)

## State
- Branch `feat/worlds-v2` (head fb47a04), built on `fix/v351` (v3.5.1 fixes, never built) on top of shipped v3.5.0.
- NOT synced to the owner's PC, NOT built, NOT run on a phone. Nothing pushed.
- Gate in the sandbox: `bash tools/compile_check.sh --test` -> COMPILE_OK / node: 30 tests passed / TESTS_OK 392.
- Render tests: `tools/tests/render_worlds.py` (5 passes) and `tools/tests/render_intro.py` (7 passes, ~19 min) pass.

## What is in it
- New background engine on Three.js r182 (`worlds_src/` -> `tools/build_worlds.sh` -> `app/src/main/assets/worlds.bundle.js`,
  loaded by `xmb_bg.html`). Old r149 engine and old themes deleted. APK grows about 365 KB.
- Ten worlds: lounge_dark, lounge_light (both with full day and night), forest, coast, aurora, christmas, neon_city,
  reef, orbit, night_drive. Each follows the clock its own way, reacts to talk/music and the handover, has weather
  cycles and rare surprises. `worlds_src/WORLD_CONTRACT.md` is how to write or change one.
- App: 11 theme entries (plus `lounge_auto`, the new default, following system dark/light), one-time theme
  migration, per-world accent colours, handover pulse, system-dark flag, real Settings thumbnails, WebView
  destroyed on release, background renderer crash no longer kills the radio.
- v3.5.1 fixes from `fix/v351` ride along (startup flash, playlist picker every time, lighter home fade, Scan
  removed, 2-min minimum talk, unique frequencies/call signs, smooth player close).

## Next steps (owner switches to Opus)
1. Stage the PC folder `C:\Users\lbfra\KUNT RADIO` for mtimes, then commit changed files (<= 50 per call). The
   bundle and thumbnails are binary-ish: send them as files, do not regenerate on the PC.
2. Version 3.6.0 (code 24). Build/publish scripts in `_qa` following the v350 ones (keep the 95 MB guard and the
   `Claude outputs/` ignore). Owner builds by double-clicking the .bat.
3. Phone test (checklist below) BEFORE publishing this time.
4. Later: SherpaTTS/Piper voice install walkthrough; optional voice picker.

## Phone test checklist
- Cold start: boombox intro plays fully and lands; no black frame; note seconds to first picture.
- Each of the 11 themes from Settings: loads, looks like its thumbnail, text readable over it (bright ones:
  christmas snow, coast/forest daytime sky, reef sun), smooth.
- Lounge (auto): flip the phone's dark mode, the lounge follows.
- Talk <-> music: world changes mood; one pulse at the handover.
- Leave it on 15+ min in reef and night_drive: nothing speeds up.
- Rotate / toggle dark mode a few times: no slowdown. Background the app and return.
- Heaviest worlds to watch for frame rate: orbit (planet shader), coast (sea), lounge_light (grass), christmas.

## Rulings I made without asking (cheap to change)
- Both lounges got full day and night as asked; daytime alley shows sky by lowering the far building (night view
  now has a small sky patch top right).
- Light lounge no longer "rests in golden evening"; it has a real night.
- Accent colours nudged to pass the app's readability tests: lounge_dark #FFB966, lounge_light #D38931,
  christmas #FF5A8E, night_drive #FFA63D (two ambers now). Map is in Tokens.kt.
- Installs with no saved theme get lounge_auto; old `lounge` -> lounge_dark; removed themes -> lounge_auto.
- Handover pulse fires at the mode flip (also on user Switch/Skip).
- No `configChanges`: rotation and dark-mode switches still recreate the Activity and rebuild the page.
- Forest lantern, washing lines and the toy train cast no shadow (engine rule: no moving casters on static maps).
- Shadows are unfiltered everywhere (that is what the approved lounge look actually was in r182).
- Orbit planet map baked at 2048x1024; christmas shadow map 2048.
- Skipped owner approval of each world's still (owner said to).

## Known rough edges
- Nothing measured on a real GPU: frame rate, tier stepping, shader compile time, PowerVR shader quirks.
- The 4.5 s intro fallback still starts at first composition; if the phone cuts the intro short, start it at
  page-finished instead (Ps3WaveBackground).
- Lounges are slightly over the draw budget for the first 3 s while the intro is up.
- Looks: light-lounge clouds blobby and chair crude; forest stream weak up close; coast squall soft, whale small;
  aurora tracks faint; reef midday sun a big white bloom, manta/whale cross the text area; orbit lightning and
  docking only checked in stills; night_drive has no driver (visible in landscape), dusk hours alike, fireworks
  low; neon_city is busy behind text and its invented brand names were not checked against real ones.
- HANDOFF.md outside the engine section is still the old document (old name, v3.3.0) and holds the Spotify
  client id.
- From v3.5.0: long back-announce can be cut; silence after sweeper to music; volume low after unplug mid-fade.

## Where things are
- Ledger with every decision: `.superpowers/sdd/2026-12-05-ui-radio-overhaul/progress.md` (git-ignored).
- Per-task reports, reviews and stills: `.superpowers/sdd/worlds-v2/` (git-ignored).
- Spec: `docs/superpowers/specs/2026-12-05-worlds-v2-design.md`.
