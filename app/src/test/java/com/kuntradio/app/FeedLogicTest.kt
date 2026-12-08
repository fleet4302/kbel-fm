package com.kuntradio.app

import com.kuntradio.app.data.NewEpisode
import com.kuntradio.app.ui.screens.feed.bellCountLabel
import com.kuntradio.app.ui.screens.feed.bellDescription
import com.kuntradio.app.ui.screens.feed.episodeFromNew
import com.kuntradio.app.ui.screens.feed.feedRowMeta
import com.kuntradio.app.ui.screens.feed.feedSections
import com.kuntradio.app.ui.screens.feed.newCoverIndices
import com.kuntradio.app.spotify.SpotifyShow
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.LocalDate

class FeedLogicTest {
    private val today = LocalDate.of(2026, 12, 7)

    private fun ep(id: String, date: String, show: String = "s1", heard: Boolean = false) = NewEpisode(
        showId = show, showName = "Show $show", episodeId = id, episodeUri = "spotify:episode:$id",
        episodeName = "Ep $id", imageUrl = "img$id", releaseDate = date, durationMs = 3_723_000L,
        foundAtMs = 1L, heard = heard
    )

    @Test fun feedSections_groupsByFriendlyDateKeepingOrder() {
        val items = listOf(
            ep("a", "2026-12-07"), ep("b", "2026-12-07", show = "s2"),
            ep("c", "2026-12-06"), ep("d", "2026-12-01", heard = true)
        )
        val sections = feedSections(items, today)
        assertEquals(listOf("Today", "Yesterday"), sections.take(2).map { it.first })
        assertEquals(3, sections.size)
        assertEquals(listOf("a", "b"), sections[0].second.map { it.episodeId })
        assertEquals(listOf("c"), sections[1].second.map { it.episodeId })
        assertEquals(listOf("d"), sections[2].second.map { it.episodeId })   // heard rows stay listed
    }

    @Test fun feedSections_emptyAndSameHeaderNotSplit() {
        assertTrue(feedSections(emptyList(), today).isEmpty())
        // Same day appearing twice (non-adjacent) still lands in one section, at its first position.
        val s = feedSections(listOf(ep("a", "2026-12-05"), ep("b", "2026-12-04"), ep("c", "2026-12-05")), today)
        assertEquals(2, s.size)
        assertEquals(listOf("a", "c"), s[0].second.map { it.episodeId })
    }

    @Test fun episodeFromNew_carriesFieldsForTheTuneFlow() {
        val e = episodeFromNew(ep("x", "2026-12-06"))
        assertEquals("x", e.id)
        assertEquals("spotify:episode:x", e.uri)
        assertEquals("Ep x", e.name)
        assertEquals(3_723_000L, e.durationMs)
        assertEquals("2026-12-06", e.releaseDate)
        assertEquals("imgx", e.imageUrl)
        assertEquals(null, episodeFromNew(ep("y", "2026-12-06").copy(imageUrl = null)).images)
    }

    @Test fun feedRowMeta_isShowDotLength() {
        assertEquals("Show s1 · 1:02:03", feedRowMeta(ep("a", "2026-12-07")))
    }

    @Test fun bell_capsAtNinePlus() {
        assertEquals("", bellCountLabel(0))
        assertEquals("3", bellCountLabel(3))
        assertEquals("9", bellCountLabel(9))
        assertEquals("9+", bellCountLabel(10))
        assertEquals("New episodes, 0 unheard", bellDescription(0))
        assertEquals("New episodes, 12 unheard", bellDescription(12))
    }

    @Test fun newCoverIndices_mapsShowIdsToCoverIndex() {
        val covers = listOf(SpotifyShow(id = "a"), SpotifyShow(id = "b"), SpotifyShow(id = "c"))
        assertEquals(setOf(0, 2), newCoverIndices(covers, setOf("c", "a", "zz")))
        assertTrue(newCoverIndices(covers, emptySet()).isEmpty())
    }
}
