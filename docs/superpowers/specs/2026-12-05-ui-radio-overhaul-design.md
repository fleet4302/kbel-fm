# KUNT FM UI overhaul and radio experience

Date: 2026-12-05. Target release: v3.5.0 (one release, with the new flat icon). Status: awaiting approval.
Themes are reimagined afterwards as their own project (v3.6.0).

## Intent

Make the app feel like a real radio set sitting in front of a living scene. Today the screen is a
stack of panels that hides the 3D worlds and behaves like a music app. After this work you flick
through stations like the old iPod Cover Flow, tune one in, and from then on it sounds and reads
like a broadcast: sweepers, a DJ voice, static between stations, a dial.

## Goals

- Home is a quiet cover browser over the scene. Tapping a cover tunes in.
- The player is the "Tuner" design: frequency readout, sliding dial, small artwork, three controls.
- The cover visibly shrinks from the browser into the player's artwork (and back).
- Handovers between talk and music sound like radio.
- Settings is reordered around what the owner actually changes.
- No feature the app has today is lost.

## Non-goals

- The 3D worlds themselves (next project). No change to Spotify sign-in or the update mechanism.
- Presets and a sleep timer (declined). Tablet-specific layouts.

## Anti-goals

- Text that cannot be read over a bright or busy scene.
- A DJ voice that talks over the show, repeats itself, or cannot be turned off.
- Sounds playing when the phone is on silent, or louder than the programme.
- Any radio effect that delays tuning in by more than about a second.
- Controls that move or change meaning between talk and music.

## Decisions made by the owner

| Topic | Decision |
|---|---|
| Direction | A "Tuner", opened from a Cover Flow home |
| Home | Classic Cover Flow: centre cover flat, neighbours tilted, soft reflection |
| Under the cover | Show name and "88.5 FM · CBNB" only |
| While playing | A slim on-air bar on the home screen; a cover only retunes when tapped |
| Restructure | Allowed: navigation and screens may move or merge |
| Accent colour | Follows the theme (one accent per world); red only for ON AIR |
| Radio sound | Tuning static, sweeper handovers, spoken station ID, hourly chime, plus extras at the builder's discretion |
| DJ voice | Occasional |
| Radio controls | Scan; "That was" / "Up next" lines. No presets, no sleep timer |
| Release | One release |
| Icon | Flat white rising-signal mark on black (already built) |

## Approaches

Three were mocked over the rooftop scene: A "Tuner" (scene open, dial, low player), B "Receiver"
(hi-fi faceplate), C "Poster" (big type, scene faded out). The owner chose A and asked that the home
screen keep the old iPhone music-library feel, with A appearing once a station is tuned in.

## A fact that shapes the radio features

Talk and music both play through Spotify's single player, and the app fades by moving the phone's
media volume. Two programme sources can never overlap. Handovers are therefore built the way
stations do it: programme fades out, the app's own short sweeper plays, the next programme fades in.
The app's own sounds are played by the app itself (not Spotify) at a level set relative to the
user's media volume, so they are never louder than the programme and are silent when media volume
is zero.

## Screens

### 1. Home (browse)

```
 [mark] KUNT FM                         [settings]

            /|   +-----------+   |\
           / |   |           |   | \
          |  |   |   cover   |   |  |
           \ |   |           |   | /
            \|   +-----------+   |/
              (soft reflection)

            Chrome Boys Podcast
              88.5 FM · CBNB
                 - . . . . .

                  SCAN
 [ on-air bar: art | 88.5 CBNB | title | pause ]   <- only while playing
```

- Swipe sideways to flick; covers snap; a light haptic detent per station.
- Tap the centre cover to tune in. Tap a side cover to bring it to the centre.
- Name and frequency sit on a short dark fade so they pass contrast on any scene.
- The refresh button is removed; pulling down on the browser refreshes the library.
- A station whose playlist is not chosen yet shows "Choose a playlist" under the name; tapping it
  opens the playlist picker first.
- Empty library, loading and signed-out states each get a plain centred message and one action.

### 2. Player (tuned in)

```
 [v] (o) ON AIR                 [levels] [settings]

 88.5                                   FM · CBNB
 |''''|''''|''''|''''|''''[|]'''|''''|''''|''''|
 [art]  TALK · MUSIC IN 2 MIN
        362: Baby Guys
        Chrome Boys Podcast
 ======--------------------------------
 18:33                        Break at 20:57
 [ To music ]      ( pause )        [ Skip ]
 Episodes     Playlist     Pacing     Sign off
```

- Opening: the centre cover shrinks and travels into the artwork slot while the sheet rises
  (about 320 ms). Closing reverses it faster (about 200 ms). The down arrow or system Back returns
  to the browser with the radio still playing.
- The dial: drag it to retune to neighbouring stations. The readout counts in steps of 0.2 as it
  moves, static plays while between stations, and it snaps to the nearest station on release.
- Controls never move. Left is always the switch ("To music" / "To talk"). Centre is always
  play/pause. Right is always "Skip": next song during music, next segment break during talk.
  Stopping the broadcast is "Sign off" in the bottom row.
- Bottom row opens the existing sheets (episode list, playlist list, pacing), restyled.
- The status line above the title is the radio display. It shows, in priority order: an error
  ("Technical difficulties · stand by"), a handover line ("That was nyc · tana"), then the default
  ("TALK · MUSIC IN 2 MIN" or "MUSIC · 1 OF 3 · never, and before").
- Level needles swing while on air. They are decoration (the app cannot read Spotify's levels) and
  are hidden from screen readers.

### 3. Sheets

Episode, playlist and pacing sheets keep their content. Changes: rows instead of bordered cards;
friendly dates ("Dec 3", "Nov 26"); the current item marked with the accent and a check, not a
filled box; sliders use the standard round handle with the value beside the label.

### 4. Settings

Order: Theme (grid of real scene pictures, three across, current one outlined) and "Follow the real
time of day"; Radio (DJ voice, Sweepers and static, Hourly time signal, Startup sound and
vibration); Account (Spotify status with Sign out, app version with Check for update); Advanced
(collapsed: Client ID, Re-authorize, dashboard credentials, release source, test remote,
diagnostics and Copy report). Settings is an opaque screen; the home screen no longer shows through.

## Visual system

- One accent per theme, taken from the scene (amber for rooftop and lounge, green for forest, and
  so on; a table in code, revisited when the themes are rebuilt). Text and icons are white at three
  strengths (100%, 64%, 40%). Red is used only for the ON AIR dot and destructive actions.
- Type: Plus Jakarta Sans. ExtraBold only for the station name, the frequency readout and screen
  titles; everything else is Medium or SemiBold. Sizes on one scale: 34, 24, 21, 15, 13, 12.
- Times and frequencies use tabular figures.
- Spacing on a 4/8 dp rhythm; side margins 20 dp; every tap target at least 48 dp.
- Legibility: text never sits on raw scenery. The player and the caption area sit on a dark fade
  that reaches at least 80% black behind the lowest text.
- Motion: opening 240 to 320 ms, closing 160 to 200 ms; nothing animates on its own except the
  needles, the ON AIR dot and the dial glow. With "remove animations" on, transitions cut.
- The corner logo is the new flat mark.

## Radio experience

All of these respect: media volume zero or ringer on silent means no app sounds; each can be turned
off in Settings (DJ voice; sweepers and static; hourly signal; startup).

| Feature | Behaviour |
|---|---|
| Sign-on | On tuning in: a soft power thunk, the dial lamp glows up, then the programme fades in. Adds under 0.6 s. |
| Sign-off | On "Sign off": programme fades, a short power-down click. |
| Sweepers | Between talk and music: fade out, one of six short stings (0.6 to 1.4 s, synthesized, chosen so the same one never plays twice running), fade in. |
| Tuning static | While the dial or the browser is between stations after tapping to retune: band-passed static that thins as the needle nears a station, with a tick per station passed. |
| DJ voice | The phone's built-in speech voice, slightly lowered in pitch, spoken inside the handover gap only (never over programme). |
| Station ID | "88.5 FM. C. B. N. B." on tuning in, and at a handover when 20 minutes have passed since the last one. |
| Back-announce | Returning to talk after music: "That was <last song>, by <artist>." When the break had several songs, only the last is named. |
| Welcome back | Sometimes, after the back-announce: "Back to <show name>." |
| Time check | At most once an hour, at a handover: "It's twelve twenty." |
| Hourly signal | Three short pips and one long at the top of the hour while on air, played quietly over the programme (it is brief and is the one sound allowed to overlap). |
| Radio display lines | "That was …" for 8 s after a song ends; "Up next: music in 2 minutes" when a break is within 2 minutes. |
| Scan | From the browser: plays about 8 s of each station in dial order with static between, the cover flow moving along; tap anywhere to stay. Stops after one lap. |
| Technical difficulties | When Spotify drops or a command fails: the display reads "Technical difficulties · stand by", the app retries as it does today, and the plain error text moves to Advanced > diagnostics. |
| Lock screen and notification | Title "88.5 CBNB", text "<show> · <episode or song>", so it reads like a car radio display. |

Voice rules: one voice line set per handover, at most two sentences, at most about 4 s; if speech
is unavailable or not ready within 300 ms, the handover uses a sweeper alone. Names are spoken as
written; anything over 60 characters is skipped rather than read.

## Constraints

- Kotlin and Jetpack Compose; the 3D scene and its WebView stay as they are.
- Spotify App Remote remains the only programme player.
- No new permissions.
- The engine's handover logic changes only by inserting the sweeper/voice step and exposing the
  last-song and next-break information the display needs. Volume safety (restore after a crash
  mid-fade) must keep working with the longer handover.
- Sounds are synthesized by a script in `tools/` like the intro sounds. Size budget: under 600 KB.

## Verification

- Unit tests: display-line priority; "Skip" meaning per mode; when the DJ may speak (20-minute and
  hourly rules, silent phone, setting off); sweeper never repeats twice running; dial position to
  station mapping and snapping; scan order and stop; friendly date formatting.
- Screens: Compose previews or headless renders of home, player, the three sheets and settings on
  a dark scene and a bright scene, checked for contrast (text at least 4.5:1) and 48 dp targets.
- Sounds: the same style of automated checks as the intro sounds (length, peak, no clicks).
- Build, unit tests and signature gate on the PC as before.
- On the phone, by the owner: the cover-to-player motion, dial feel, handover timing, how the DJ
  voice sounds on this phone, loudness of sweepers against programme, scan.

## Left to the builder

Exact easing curves, sweeper sound design, static synthesis, the voice's pitch and rate, the
per-theme accent values, and the wording of empty and error states.
