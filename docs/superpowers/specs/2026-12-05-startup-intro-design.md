# KUNT FM startup intro and logo redesign

Date: 2026-12-05. Target release: v3.4.0. Status: awaiting approval.

## Intent

Replace the gold crest intro with a logo that says "radio" at a glance, the way
the Spotify and SoundCloud marks say what those apps are. The logo is a retro
boombox. On launch, "KUNT FM" lights up letter by letter on its display.

## Goals

- A new boombox logo built from scratch in Blender (headless, scripted).
- A 3.0 second launch intro: the radio arrives, the display wakes, K-U-N-T-F-M
  light one at a time, then the radio shrinks into the top-left of the home
  screen and stays there as a small logo beside the "KUNT FM" title.
- Sound and a haptic tick per letter.
- A new app icon made from the same model, shipped in the same release.

## Non-goals

- No change to the nine background worlds, the radio engine, or Spotify code.
- No user choice between the old and new intro.
- The corner logo is a still image, not live 3D.

## Anti-goals

- An intro that feels long on the tenth launch. Tap anywhere still skips it.
- Sound that plays over audio already running, or in silent mode.
- A flat, plastic-looking radio. It must read as glossy wood and metal.
- Slower app start or a noticeably larger APK (budget: under 1 MB added).

## Decisions made by the owner

| Topic | Decision |
|---|---|
| Logo | Retro boombox |
| Reveal | Letters light up on the radio's front display |
| Look | Glossy, realistic 3D |
| Palette | Walnut body, cream speaker grilles, brass knobs and trim, amber display |
| Length | About 3 seconds |
| Feedback | Sound and haptics |
| App icon | Changes too, same release |
| Old intro | Crest and letter overlay removed, files deleted |
| Ending | Radio shrinks to the top-left, next to the "KUNT FM" title, and stays |
| Blender | Installed on the PC at the default location |

## Approaches considered

- **A. Blender builds the model, the app drives the motion (chosen).** A GLB
  with each letter as its own mesh; Three.js animates it in code. Small file,
  timing easy to tune, sound and haptics sync exactly. Same pattern as the
  crest it replaces.
- **B. A plus baked lighting.** Best still-frame realism, but reflections do
  not move with the radio and the file grows to several MB.
- **C. Animation baked in Blender.** Every timing tweak needs a Blender re-run
  and syncing feedback to letters is awkward.

## Design

### The model (`tools/build_boombox.py`, run with `blender --background --python`)

- Fully procedural; no hand-made .blend file. Outputs `tools/kunt_fm_boombox.glb`.
- Parts, each a named node: `Body` (walnut, rounded box), `GrilleL` and
  `GrilleR` (cream discs with a ring pattern), `Handle`, `KnobTune`, `KnobVol`,
  `Antenna`, `Display` (dark glass panel between the speakers), and
  `Letter_K`, `Letter_U`, `Letter_N`, `Letter_T`, `Letter_F`, `Letter_M`.
- Letters are text converted to mesh using the app's own Plus Jakarta Sans
  ExtraBold file, so the display matches the title. There is a gap between T
  and F.
- Materials are standard glTF PBR: `Walnut` (low roughness, clearcoat-like
  gloss via roughness about 0.2), `Cream`, `Brass` (metallic), `Glass`,
  `LetterAmber` (emissive, starts dark).
- Budget: under 25k triangles, GLB under 400 KB. A small procedural wood-grain
  texture is allowed if it fits the budget; otherwise vertex-colour banding.

### In the app

- `tools/embed_boombox.py` writes `assets/kunt_fm_boombox_data.js`
  (`window.KUNT_FM_BOOMBOX_B64`), loaded the same way as the crest was.
- `xmb_bg.html` gets a boombox intro block replacing the crest block:

  | Time | What happens |
  |---|---|
  | 0.0 to 0.7s | Radio eases in from slightly below with a small turn |
  | 0.7s | Display glass flickers on; hiss starts |
  | 0.9 to 2.1s | K U N T F M light in order, about 0.2s apart, longer pause at the gap |
  | 2.3s | Full glow pulse; hiss resolves into a "tuned" click |
  | 2.6 to 3.0s | Radio shrinks and travels to the top-left logo spot |

- Gloss comes from a small environment map generated in code (warm gradient
  with two soft light strips), passed through PMREM. No image download.
- Global crest lights are retuned for the radio, following the lighting notes
  in HANDOFF.md so the worlds look unchanged.
- `?skipIntro=1` still works. A new `?introT=<seconds>` freezes the intro at a
  given moment for screenshots.
- `MainActivity.kt`: `StartupLetterRevealOverlay` is deleted; the intro timer
  goes from 2550 ms to 3000 ms; a thin transparent tap-to-skip layer remains.
- `XmbHomeScreen.kt`: a 26 dp logo image sits at the left of the top bar,
  before the "KUNT FM" text. The 3D radio lands on this spot, then cross-fades
  to the still image.

### Sound and haptics (builder's call, owner said "do whatever you want")

- `tools/make_intro_sounds.py` synthesizes three short clips with numpy: a
  quiet filtered hiss, a soft tick, and a warm "tuned" click. No licensed audio.
- Played with `SoundPool` as notification-style sound at low volume.
- Not played when the phone is on silent or vibrate, or when the radio is
  already playing.
- Haptics use `View.performHapticFeedback` (clock tick per letter, a firmer one
  at the tuned click). No new permission.
- One setting, "Startup sound and vibration", default on, in `SettingsStore`.
- The web scene is the clock: it reports each letter through one small bridge
  call, and Kotlin fires the tick and buzz. Target: within 50 ms of the light.

### Icon and corner logo

- `tools/render_boombox_icon.py` renders the same model front-on with Cycles
  to a transparent 1024 px master, replacing `tools/kunt_fm_icon_master.png`.
- Adaptive icon: boombox foreground on a deep walnut-brown background, plus a
  single-colour version for themed icons.
- The corner logo is a 192 px render of the same view with the letters lit.

### Removed

`assets/kunt_fm_logo_data.js`, `tools/kunt_fm_logo.glb`,
`tools/build_kunt_fm_logo.py`, `tools/export_kunt_fm_glb.py`, the crest block
in `xmb_bg.html`, and `StartupLetterRevealOverlay`.

## Constraints

- Three.js stays at 0.149 UMD. No `fetch()` of `file://` assets; binaries are
  embedded as base64 JS. No forced hardware layer on the WebView.
- Blender runs on the PC through a double-click `.bat`, like the build scripts.
- Release stays signed with the debug keystore so the in-app updater works.

## Verification

1. Model: script reports triangle count, GLB size, and that all 15 nodes exist.
2. Intro frames: headless renders at `introT` = 0.3, 0.8, 1.2, 1.6, 2.2, 2.8
   for three themes, checked by eye, zero console errors.
3. Worlds: the existing 18-render gate with `skipIntro=1` still passes and
   looks the same as v3.3.1.
4. Unit tests pass; one new test covers the "play sound?" rule.
5. Build, signer check, then publish v3.4.0 through the existing gate script.
6. Owner checks on the phone: timing feel, sound level, haptics, corner logo
   alignment. These cannot be verified off-device.

## Left to the builder

Exact proportions of the radio, easing curves, the wood-grain method, hiss and
click tuning, and the precise pixel alignment of the landing spot.
