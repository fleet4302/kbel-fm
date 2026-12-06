<p align="center">
  <img src="tools/kunt_fm_icon_master.png" width="128" alt="KBEL FM icon">
</p>

<h1 align="center">KBEL FM</h1>

<p align="center">Your Spotify podcasts, played like a live radio station.</p>

KBEL FM is a personal Android app. Pick a podcast and it goes on air: a talk segment from the
episode, then a music break from one of your playlists, then back to talk, with radio-style
handovers in between.

## What it does

- **Cover Flow home.** Swipe through your podcasts; tap one, choose the playlist to pair with it,
  and it tunes in. Each station keeps its own frequency and call sign from the day it was made
  (for example 88.5 FM · CBNB); no two stations share either.
- **Tuner player.** A frequency dial you can drag to change station, and fixed controls: switch
  talk/music, play/pause, skip.
- **Radio feel.** Sweepers and tuning static between programmes, an occasional DJ voice (station
  ID, "That was…", time checks), sign-on and sign-off sounds, and an hourly time signal. Each
  can be turned off in Settings, and all of them stay silent when the phone is on silent.
- **Station options.** Long-press a cover to choose the episode, playlist and pacing before
  tuning in.
- **Eleven live 3D worlds** behind the app: the lounge (dark, light, or following the phone's
  dark mode, the default), forest, coast, aurora, Christmas, neon city, reef, orbit and night
  drive. They follow the real time of day and react to talk, music and each hand-off.
- **Startup intro.** A boombox lights up K-B-E-L-F-M.
- **In-app updates** from this repo's releases.

## Install

Download the latest `KBEL-FM-*.apk` from [Releases](../../releases) and open it on your phone.
It needs the Spotify app installed and a Spotify developer Client ID (Settings → Advanced).

## Built with

Kotlin, Jetpack Compose (Material 3), Room, the Spotify App Remote SDK and Web API, and a
Three.js (r182) background in a WebView. The worlds live in `worlds_src/` and are bundled into
`app/src/main/assets/worlds.bundle.js` by `tools/build_worlds.sh`. Sounds are synthesized by
`tools/make_radio_sounds.py`.

---

Formerly KUNT FM. The package id is still `com.kuntradio.app`, so existing installs update in
place and keep their stations and login.
