# KBEL FM v3.6.5: new episodes, tap-to-pick tuning, headphone/car station buttons

Approved in chat 2026-12-07 (owner answers recorded below). Map of the code: `.superpowers/sdd/v365/integration-notes.md`.

## Intent
New podcast episodes should be noticed without hunting: shows with something new come first and are marked,
there is a list of what came out, and the phone says so. Tapping a show becomes a deliberate choice (episode,
then playlist). Headphone and car Next/Previous buttons move along the dial like a real radio.

## Decisions (owner)
1. **Detection:** background check every hour plus a check on app open. First run records what exists and
   reports nothing (no flood). An episode counts as new only if released within the last 14 days.
2. **Library/dial:** shows with an unheard new episode move to the FRONT of the cover list and get a NEW badge;
   the dial gets a small accent dot at that station. NEW clears after ~3 minutes of listening to that episode,
   or 14 days.
3. **Feed:** its own full screen, opened from a bell icon (with a count of unheard) on the library header;
   new episodes of the last 14 days, newest first, grouped by day; NEW tag until heard. Tapping a row opens
   the tune flow with that episode already picked (playlist step next).
4. **Notifications:** one per new episode, grouped by Android; no quiet hours; own channel (can be switched off
   in Android settings without losing player controls). Tap opens the app on that episode's tune flow
   (episode pre-picked, choose playlist, go). Only background checks notify (not a check while the app is open).
5. **Tap a show (not on air):** episode picker (nothing pre-selected; new episodes on top with NEW) → playlist
   picker (show's last playlist pre-selected) → on air. Dial turns keep resuming instantly with no pickers.
6. **Headphone/car Next/Previous:** next/previous station, in talk AND music, no pickers (resume like the dial).
   Also try to show the station name on car displays via our own media session.

## Calls made by Claude (owner may override)
- Background check uses Android's built-in JobScheduler (WorkManager can't be compiled/tested in the sandbox).
- New-episode bookkeeping lives in its own SharedPreferences file (a Room schema change would wipe stations).
- "Front" applies to the cover list. The tuner dial places stations by frequency, so its order cannot change;
  it shows the NEW dot instead.
- Station-options "Tune in" stays direct (it is already an explicit confirmation of picks made there).
- Hidden/removed (unfollowed) shows get no notifications.
- Headphone Next past the last station wraps to the first (no screen to see the end in a car).
- A Settings switch "New episode alerts" (default on) turns notifications off in-app.

## Non-goals
Push notifications (Spotify has none for third parties), true audio overlap, per-show notification settings.

## Risks
- Previous detection relies on Spotify restarting an item; validate on device.
- A media session reporting "playing" may take the media buttons from Spotify on some phones; then our
  session's callbacks drive the same next/previous/play/pause actions.
- Playing something unrelated in the Spotify app while the radio is on now counts as Next.
