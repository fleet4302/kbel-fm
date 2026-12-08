package com.kuntradio.app

import com.kuntradio.app.spotify.PlaylistTracksMeta
import com.kuntradio.app.spotify.SpotifyEpisode
import com.kuntradio.app.spotify.SpotifyPlaylist
import com.kuntradio.app.spotify.SpotifyResumePoint
import com.kuntradio.app.ui.screens.sheets.episodeMetaLine
import com.kuntradio.app.ui.screens.sheets.episodesNewFirst
import com.kuntradio.app.ui.screens.sheets.NEW_EPISODE_TAG
import com.kuntradio.app.ui.screens.sheets.NEW_EPISODE_DESCRIPTION
import com.kuntradio.app.ui.screens.sheets.initialListIndex
import com.kuntradio.app.ui.screens.sheets.playlistMetaLine
import org.junit.Assert.assertEquals
import org.junit.Test
import java.time.LocalDate

/** JVM tests for the sheets' row text (keeps everything today's pickers show). */
class SheetRowsTest {

    private val today = LocalDate.of(2026, 12, 5)

    private fun ep(date: String?, durationMs: Long = 3_723_000L, resume: SpotifyResumePoint? = null) =
        SpotifyEpisode(id = "e", name = "Ep", durationMs = durationMs, releaseDate = date, resumePoint = resume)

    @Test fun episodeDateAndDuration() = assertEquals("Dec 3 · 1:02:03", episodeMetaLine(ep("2026-12-03"), today))
    @Test fun episodeOtherYear() = assertEquals("Nov 26, 2025 · 1:02:03", episodeMetaLine(ep("2025-11-26"), today))
    @Test fun episodeToday() = assertEquals("Today · 1:02:03", episodeMetaLine(ep("2026-12-05"), today))

    @Test fun episodeResumeKept() = assertEquals(
        "Dec 3 · 1:02:03 · Resume at 18:33",
        episodeMetaLine(ep("2026-12-03", resume = SpotifyResumePoint(fullyPlayed = false, resumePositionMs = 1_113_000L)), today)
    )

    @Test fun episodePlayedMarked() = assertEquals(
        "Dec 3 · 1:02:03 · Played",
        episodeMetaLine(ep("2026-12-03", resume = SpotifyResumePoint(fullyPlayed = true, resumePositionMs = 0L)), today)
    )

    @Test fun episodeUnstartedHasNoMark() = assertEquals(
        "Dec 3 · 1:02:03",
        episodeMetaLine(ep("2026-12-03", resume = SpotifyResumePoint(fullyPlayed = false, resumePositionMs = 0L)), today)
    )

    @Test fun episodeMissingDateDropped() = assertEquals("1:02:03", episodeMetaLine(ep(null), today))
    @Test fun episodePartialDateKept() = assertEquals("2019 · 1:02:03", episodeMetaLine(ep("2019"), today))

    @Test fun playlistCountAndCallSign() = assertEquals(
        "42 tracks · CBNB",
        playlistMetaLine(SpotifyPlaylist(id = "p", name = "never, and before", tracks = PlaylistTracksMeta(42)), "CBNB")
    )

    @Test fun playlistWithoutCountIsShuffled() = assertEquals(
        "Shuffled",
        playlistMetaLine(SpotifyPlaylist(id = "p", name = "x"), null)
    )

    @Test fun initialIndexFindsCurrent() = assertEquals(2, initialListIndex(listOf("a", "b", "c"), "c") { it })
    @Test fun initialIndexMissingIsTop() = assertEquals(0, initialListIndex(listOf("a"), "z") { it })
    @Test fun initialIndexNullIsTop() = assertEquals(0, initialListIndex(listOf("a"), null) { it })

    private fun eps(vararg ids: String) = ids.map { SpotifyEpisode(id = it) }

    @Test fun newEpisodesListedFirstInTheirOrder() = assertEquals(
        listOf("c", "e", "a", "b", "d"),
        episodesNewFirst(eps("a", "b", "c", "d", "e"), setOf("e", "c")).map { it.id }
    )

    @Test fun noNewEpisodesKeepsTheList() = assertEquals(
        listOf("a", "b", "c"),
        episodesNewFirst(eps("a", "b", "c"), emptySet()).map { it.id }
    )

    @Test fun unknownNewIdsAreIgnored() = assertEquals(
        listOf("b", "a"),
        episodesNewFirst(eps("a", "b"), setOf("b", "zz")).map { it.id }
    )

    @Test fun newTagCopy() {
        assertEquals("NEW", NEW_EPISODE_TAG)
        assertEquals("New episode", NEW_EPISODE_DESCRIPTION)
    }
}
