# KBEL FM 3.7.0

The player keeps the existing station library, Cover Flow, talk and music handovers and live worlds.

- Tap an illuminated mark on the frequency scale to change station. Dragging and TalkBack station actions still work. The upper dots signal unheard episodes.
- Tap the crescent beside Settings for 15, 30, 45, 60 or 90 minutes. Reopen it to see the time left, replace the timer or cancel it. The clock keeps running through pauses and station changes. Sleep expiry uses the fade without the usual sign-off blip. Ending the playback service clears the timer. It does not survive process death. Android may defer expiry during deep sleep.
- Headphone steps use the most recent successfully loaded list of followed shows. The selected cover follows a station change. Changing cover order during a tune preserves the target frequency.
- Signing out invalidates background episode results and old Spotify refresh responses.

## Phone checks

1. Upgrade over 3.6.5 and check existing presets and playback position.
2. Tune via tap, drag and headset. Unfollow a show, refresh and verify it is skipped. Check that a new release during a retune leaves the needle and selected cover in sync.
3. Start a timer, rotate and lock the phone. Check expiry during music, during talk and while paused. Confirm saved position and restored volume. Cancel and replace a timer before expiry.
4. Log out while checking episodes. Confirm no stale notifications. Sign in again and verify fresh alerts.
5. Compare short and tall screens with large text and animation disabled. Test Spotify-side and car controls separately.

The known ambiguity between a natural crossfade and a Next press in the final 13 seconds of a track remains.
