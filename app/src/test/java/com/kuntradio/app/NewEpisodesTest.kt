package com.kuntradio.app

import com.kuntradio.app.data.NewEpisode
import com.kuntradio.app.data.NewEpisodeState
import com.kuntradio.app.data.ShowRecord
import com.kuntradio.app.data.activeNew
import com.kuntradio.app.data.applyShowEpisodes
import com.kuntradio.app.data.decodeNewEpisodeState
import com.kuntradio.app.data.encodeNewEpisodeState
import com.kuntradio.app.data.markHeard
import com.kuntradio.app.data.isUnheardEntry
import com.kuntradio.app.data.heardStationEpisodeIds
import com.kuntradio.app.data.StationEntity
import com.kuntradio.app.data.pruned
import com.kuntradio.app.data.showsNeedingFetch
import com.kuntradio.app.data.showsWithUnheard
import com.kuntradio.app.data.unheardCount
import com.kuntradio.app.data.crossedHeard
import com.kuntradio.app.data.showsGainingEntries
import com.kuntradio.app.episodes.forceFullRefetch
import com.kuntradio.app.episodes.notificationIdFor
import com.kuntradio.app.episodes.groupNotificationIds
import com.kuntradio.app.episodes.notificationPlan
import com.kuntradio.app.episodes.shouldRunOpenCheck
import com.kuntradio.app.spotify.SpotifyEpisode
import com.kuntradio.app.spotify.SpotifyShow
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.LocalDate

/** JVM tests for the pure new-episode diff (data/NewEpisodes.kt). */
class NewEpisodesTest {
    private val today = LocalDate.of(2026, 12, 7)
    private val now = 1_800_000_000_000L
    private val day = 86_400_000L

    private fun show(id: String = "s1", total: Int = 10) = SpotifyShow(id = id, uri = "spotify:show:$id", name = "Show $id", totalEpisodes = total)
    private fun ep(id: String, date: String?) = SpotifyEpisode(id = id, uri = "spotify:episode:$id", name = "Ep $id", durationMs = 60_000L, releaseDate = date)
    private fun d(daysAgo: Long) = today.minusDays(daysAgo).toString()
    private fun baseline(fresh: List<SpotifyEpisode>, s: SpotifyShow = show()) =
        applyShowEpisodes(NewEpisodeState(), s, fresh, today, now).state
    private fun newEp(id: String, show: String = "s1", date: String = d(1), foundAt: Long = now, heard: Boolean = false) =
        NewEpisode(show, "Show $show", id, "spotify:episode:$id", "Ep $id", null, date, 60_000L, foundAt, heard)

    // ---- applyShowEpisodes ----

    @Test fun baselineIsSilentAndRecordsWholePageUpTo50() {
        val fresh = (0 until 60).map { ep("e$it", d(0)) }
        val r = applyShowEpisodes(NewEpisodeState(), show(total = 60), fresh, today, now)
        assertTrue(r.found.isEmpty())
        assertTrue(r.state.episodes.isEmpty())
        assertEquals(ShowRecord(fresh.take(50).map { it.id }, 60), r.state.shows["s1"])
    }

    @Test fun busyShowWith30InWindowFindsOnlyTheNewOne() {
        val page = (0 until 30).map { ep("e$it", d(it / 3L)) }
        val state = baseline(page, show(total = 30))
        val fresh = listOf(ep("n", d(0))) + page
        val first = applyShowEpisodes(state, show(total = 31), fresh, today, now)
        assertEquals(listOf("n"), first.found.map { it.episodeId })
        val second = applyShowEpisodes(first.state, show(total = 31), fresh, today, now + 1000)
        assertTrue(second.found.isEmpty())
        assertEquals(1, second.state.episodes.size)
    }

    @Test fun onlyEpisodesAboveNewestKnownIdCount() {
        // "u" sits below a known id (e.g. a back-catalogue episode re-dated); it is not new.
        val state = baseline(listOf(ep("a", d(2))))
        val r = applyShowEpisodes(state, show(), listOf(ep("n", d(0)), ep("a", d(2)), ep("u", d(1))), today, now)
        assertEquals(listOf("n"), r.found.map { it.episodeId })
    }

    @Test fun newIdWithinWindowIsFound() {
        val state = baseline(listOf(ep("a", d(20))))
        val r = applyShowEpisodes(state, show(total = 11), listOf(ep("b", d(0)), ep("a", d(20))), today, now)
        assertEquals(listOf("b"), r.found.map { it.episodeId })
        val f = r.found.single()
        assertEquals("s1", f.showId); assertEquals("Show s1", f.showName); assertEquals("spotify:episode:b", f.episodeUri)
        assertEquals("Ep b", f.episodeName); assertEquals(d(0), f.releaseDate); assertEquals(60_000L, f.durationMs)
        assertEquals(now, f.foundAtMs); assertEquals(false, f.heard)
        assertEquals(listOf("b"), r.state.episodes.map { it.episodeId })
        assertEquals(ShowRecord(listOf("b", "a"), 11), r.state.shows["s1"])
    }

    @Test fun windowIsInclusiveOf14DaysAndTomorrow() {
        val state = baseline(listOf(ep("a", d(30))))
        val r = applyShowEpisodes(state, show(), listOf(ep("t", d(-1)), ep("x", d(14)), ep("a", d(30))), today, now)
        assertEquals(listOf("t", "x"), r.found.map { it.episodeId })
    }

    @Test fun olderThan14DaysIgnored() {
        val state = baseline(listOf(ep("a", d(30))))
        val r = applyShowEpisodes(state, show(), listOf(ep("old", d(15)), ep("a", d(30))), today, now)
        assertTrue(r.found.isEmpty())
        assertEquals(listOf("old", "a"), r.state.shows["s1"]!!.knownIds)
    }

    @Test fun tooFarInFutureIgnored() {
        val state = baseline(listOf(ep("a", d(30))))
        assertTrue(applyShowEpisodes(state, show(), listOf(ep("f", d(-2))), today, now).found.isEmpty())
    }

    @Test fun unparsableDatesIgnored() {
        val state = baseline(listOf(ep("a", d(30))))
        val fresh = listOf(ep("n", null), ep("y", "2026"), ep("m", "2026-12"), ep("g", "garbage"), ep("b", ""))
        assertTrue(applyShowEpisodes(state, show(), fresh, today, now).found.isEmpty())
    }

    @Test fun capFivePerShowKeepsNewest() {
        val state = baseline(listOf(ep("a", d(30))))
        val fresh = (1..8).map { ep("n$it", d(0)) } + ep("a", d(30))
        val r = applyShowEpisodes(state, show(), fresh, today, now)
        assertEquals(listOf("n1", "n2", "n3", "n4", "n5"), r.found.map { it.episodeId })
    }

    @Test fun knownIdsNotReFound() {
        val state = baseline(listOf(ep("a", d(1)), ep("b", d(2))))
        assertTrue(applyShowEpisodes(state, show(), listOf(ep("a", d(1)), ep("b", d(2))), today, now).found.isEmpty())
    }

    @Test fun secondApplyWithSameListFindsNothing() {
        val state = baseline(listOf(ep("a", d(30))))
        val fresh = listOf(ep("b", d(0)), ep("a", d(30)))
        val first = applyShowEpisodes(state, show(total = 11), fresh, today, now)
        assertEquals(1, first.found.size)
        val second = applyShowEpisodes(first.state, show(total = 11), fresh, today, now + 1000)
        assertTrue(second.found.isEmpty())
        assertEquals(first.state.episodes, second.state.episodes)
    }

    @Test fun alreadyListedEpisodeNotDuplicatedEvenIfRecordForgotIt() {
        val state = NewEpisodeState(mapOf("s1" to ShowRecord(listOf("a"), 1)), listOf(newEp("b")))
        val r = applyShowEpisodes(state, show(), listOf(ep("b", d(1)), ep("a", d(30))), today, now)
        assertTrue(r.found.isEmpty())
        assertEquals(1, r.state.episodes.size)
    }

    @Test fun emptyFreshKeepsKnownIds() {
        val state = baseline(listOf(ep("a", d(30))))
        val r = applyShowEpisodes(state, show(total = 9), emptyList(), today, now)
        assertEquals(ShowRecord(listOf("a"), 9), r.state.shows["s1"])
    }

    // ---- showsNeedingFetch ----

    @Test fun showsNeedingFetchRules() {
        val state = NewEpisodeState(mapOf("same" to ShowRecord(listOf("x"), 5), "changed" to ShowRecord(listOf("y"), 5)))
        val shows = listOf(show("none", 3), show("same", 5), show("changed", 6))
        assertEquals(listOf("none", "changed"), showsNeedingFetch(state, shows).map { it.id })
    }

    // ---- pruned ----

    @Test fun prunedDropsUnfollowedShows() {
        val state = NewEpisodeState(
            mapOf("s1" to ShowRecord(listOf("a"), 1), "s2" to ShowRecord(listOf("b"), 1)),
            listOf(newEp("a1", "s1"), newEp("b1", "s2"))
        )
        val p = pruned(state, setOf("s1"), today, now)
        assertEquals(setOf("s1"), p.shows.keys)
        assertEquals(listOf("a1"), p.episodes.map { it.episodeId })
    }

    @Test fun prunedExpiresByReleaseDateAndFoundAt() {
        val state = NewEpisodeState(
            mapOf("s1" to ShowRecord(listOf(), 1)),
            listOf(
                newEp("keep", date = d(14), foundAt = now - 14 * day),
                newEp("oldRelease", date = d(15), foundAt = now),
                newEp("oldFound", date = d(0), foundAt = now - 14 * day - 1),
                newEp("badDate", date = "2026")
            )
        )
        assertEquals(listOf("keep"), pruned(state, setOf("s1"), today, now).episodes.map { it.episodeId })
    }

    // ---- heard / counts ----

    @Test fun markHeardDropsCountAndShow() {
        val state = NewEpisodeState(episodes = listOf(newEp("a", "s1"), newEp("b", "s2"), newEp("c", "s2")))
        assertEquals(3, unheardCount(state, today, now))
        assertEquals(setOf("s1", "s2"), showsWithUnheard(state, today, now))
        val h = markHeard(state, "a")
        assertEquals(2, unheardCount(h, today, now))
        assertEquals(setOf("s2"), showsWithUnheard(h, today, now))
        assertTrue(h.episodes.first { it.episodeId == "a" }.heard)
        assertSame(h, markHeard(h, "missing"))
        assertSame(h, markHeard(h, "a"))
    }

    @Test fun isUnheardEntryOnlyForARecordedUnheardId() {
        val state = NewEpisodeState(episodes = listOf(newEp("a"), newEp("b", heard = true)))
        assertTrue(isUnheardEntry(state, "a"))
        assertFalse(isUnheardEntry(state, "b"))
        // Not recorded yet (heard before a check found it): nothing to mark, the engine retries later
        assertFalse(isUnheardEntry(state, "missing"))
        assertFalse(isUnheardEntry(markHeard(state, "a"), "a"))
    }

    @Test fun episodeHeardBeforeTheCheckIsRecordedHeardAndNotFound() {
        val state = baseline(listOf(ep("a", d(3))))
        val fresh = listOf(ep("n2", d(0)), ep("n1", d(0)), ep("a", d(3)))
        val r = applyShowEpisodes(state, show(total = 12), fresh, today, now, heardIds = setOf("n1"))
        // Only the unheard one is found (notified); the heard one is recorded heard: no badge, no front-of-list
        assertEquals(listOf("n2"), r.found.map { it.episodeId })
        assertEquals(listOf("n2" to false, "n1" to true), r.state.episodes.map { it.episodeId to it.heard })
        assertEquals(1, unheardCount(r.state, today, now))
        // Next check: neither is found again
        assertTrue(applyShowEpisodes(r.state, show(total = 12), fresh, today, now + 1000, setOf("n1")).found.isEmpty())
    }

    @Test fun heardStationEpisodeIdsUsesTheThreeMinuteMark() {
        fun st(id: Long, ep: String, pos: Long) = StationEntity(
            id = id, name = "K$id", frequencyLabel = "88.5 FM", showId = "s$id", showUri = "", showName = "",
            showImageUrl = null, episodeId = ep, episodeUri = "spotify:episode:$ep", episodeName = "", episodeDescription = "",
            episodeDurationMs = 0, episodeImageUrl = null, playlistId = "", playlistUri = "", playlistName = "",
            playlistImageUrl = null, lastPodcastPositionMs = pos
        )
        val ids = heardStationEpisodeIds(listOf(st(1, "a", 180_000L), st(2, "b", 179_999L), st(3, "", 900_000L), st(4, "d", 3_000_000L)))
        assertEquals(setOf("a", "d"), ids)
    }

    @Test fun groupNotificationIdsCoverEveryEpisodeAndTheSummary() {
        val ids = groupNotificationIds(listOf("a", "b", "", "a"))
        assertEquals(setOf(notificationIdFor("a"), notificationIdFor("b"), 2001), ids)
        assertEquals(setOf(2001), groupNotificationIds(emptyList()))
    }

    @Test fun expiredEntriesDoNotCount() {
        val state = NewEpisodeState(episodes = listOf(newEp("a", date = d(20)), newEp("b", foundAt = now - 20 * day)))
        assertEquals(0, unheardCount(state, today, now))
        assertTrue(showsWithUnheard(state, today, now).isEmpty())
        assertTrue(activeNew(state, today, now).isEmpty())
    }

    @Test fun activeNewOrderReleaseDescThenFoundDesc() {
        val state = NewEpisodeState(
            episodes = listOf(
                newEp("old", date = d(5), foundAt = now),
                newEp("newA", date = d(1), foundAt = now - 2000),
                newEp("newB", date = d(1), foundAt = now - 1000),
                newEp("heard", date = d(0), heard = true)
            )
        )
        assertEquals(listOf("heard", "newB", "newA", "old"), activeNew(state, today, now).map { it.episodeId })
    }

    // ---- JSON ----

    @Test fun jsonRoundTrips() {
        val state = NewEpisodeState(mapOf("s1" to ShowRecord(listOf("a", "b"), 7)), listOf(newEp("a", heard = true)))
        assertEquals(state, decodeNewEpisodeState(encodeNewEpisodeState(state)))
    }

    @Test fun corruptOrMissingJsonIsEmptyState() {
        for (raw in listOf(null, "", "{", "not json", "[]", "null", "42")) assertEquals(raw, NewEpisodeState(), decodeNewEpisodeState(raw))
    }

    @Test fun partialJsonIsSanitised() {
        val s = decodeNewEpisodeState("""{"shows":{"s1":{"knownTotal":3}},"episodes":[null,{"episodeId":"e"},{"episodeId":"","showId":"x"}]}""")
        assertEquals(ShowRecord(emptyList(), 3), s.shows["s1"])
        assertEquals(1, s.episodes.size)
        val e = s.episodes.single()
        assertEquals("e", e.episodeId); assertEquals("", e.showId); assertEquals("", e.releaseDate)
    }

    // ---- Task 3: checker, notifications, heard ----

    @Test fun openCheckThrottledToTenMinutes() {
        assertFalse(shouldRunOpenCheck(1_000L, 1_000L))
        assertFalse(shouldRunOpenCheck(1_000L, 600_999L))
        assertTrue(shouldRunOpenCheck(1_000L, 601_000L))
        assertTrue(shouldRunOpenCheck(1_000L, 5_000_000L))
        // Clock went backwards (another boot): run rather than wait it out
        assertTrue(shouldRunOpenCheck(5_000_000L, 1_000L))
    }

    @Test fun fullRefetchAtMostOncePerDay() {
        assertTrue(forceFullRefetch(0L, now))
        assertFalse(forceFullRefetch(now, now))
        assertFalse(forceFullRefetch(now, now + day - 1))
        assertTrue(forceFullRefetch(now, now + day))
        assertTrue(forceFullRefetch(now + day, now))   // wall clock moved back
    }

    @Test fun heardAtThreeMinutes() {
        assertFalse(crossedHeard(0L))
        assertFalse(crossedHeard(179_999L))
        assertTrue(crossedHeard(180_000L))
        assertTrue(crossedHeard(3_600_000L))
    }

    @Test fun notificationIdIsEpisodeHashExceptReservedIds() {
        assertEquals("abc".hashCode(), notificationIdFor("abc"))
        val onAir = 1007.toChar().toString()      // hashCode 1007 = the on-air notification
        val summary = 2001.toChar().toString()    // hashCode 2001 = the group summary
        assertEquals(1007, onAir.hashCode()); assertEquals(2001, summary.hashCode())
        assertNotEquals(1007, notificationIdFor(onAir)); assertNotEquals(2001, notificationIdFor(onAir))
        assertNotEquals(1007, notificationIdFor(summary)); assertNotEquals(2001, notificationIdFor(summary))
    }

    @Test fun notificationPlanEmptyPostsNothing() {
        val plan = notificationPlan(emptyList(), setOf(1, 2, 3))
        assertTrue(plan.posts.isEmpty()); assertFalse(plan.needsSummary)
    }

    @Test fun notificationPlanOneEpisodeNoSummary() {
        val plan = notificationPlan(listOf(newEp("a")))
        assertEquals(listOf(notificationIdFor("a")), plan.posts.map { it.id })
        assertEquals("a", plan.posts.single().episode.episodeId)
        assertFalse(plan.needsSummary)
    }

    @Test fun notificationPlanSummaryFromTwoOrMoreShowing() {
        assertTrue(notificationPlan(listOf(newEp("a"), newEp("b"))).needsSummary)
        // one new + one still showing from an earlier check
        assertTrue(notificationPlan(listOf(newEp("a")), setOf(notificationIdFor("z"))).needsSummary)
        // re-posting the one already showing is still just one
        assertFalse(notificationPlan(listOf(newEp("a")), setOf(notificationIdFor("a"))).needsSummary)
    }

    @Test fun notificationPlanDropsDuplicateAndBlankIds() {
        val plan = notificationPlan(listOf(newEp("a"), newEp("a"), newEp("")))
        assertEquals(listOf("a"), plan.posts.map { it.episode.episodeId })
        assertFalse(plan.needsSummary)
    }

    @Test fun showsGainingEntriesOnlyNewIds() {
        val old = NewEpisodeState(episodes = listOf(newEp("a", show = "s1")))
        val new = NewEpisodeState(episodes = listOf(newEp("b", show = "s2"), newEp("a", show = "s1", heard = true)))
        assertEquals(setOf("s2"), showsGainingEntries(old, new))
        assertEquals(emptySet<String>(), showsGainingEntries(new, old))
        assertEquals(emptySet<String>(), showsGainingEntries(old, old))
    }
}
