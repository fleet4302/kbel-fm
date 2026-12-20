package com.kuntradio.app.episodes

import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class EpisodeSessionsTest {
    @Test fun lateResponseCannotWriteOrNotifyAfterRelogin() = runBlocking {
        var signedIn = true
        val sessions = EpisodeSessions(this) { signedIn }
        val response = CompletableDeferred<Unit>()
        val effects = mutableListOf<String>()
        val check = launch(start = CoroutineStart.UNDISPATCHED) {
            val old = requireNotNull(sessions.capture())
            response.await()
            for (effect in listOf("prune", "write", "stamp", "post")) {
                assertFalse(sessions.ifCurrent(old) { effects.add(effect) })
            }
        }
        signedIn = false
        assertNull(sessions.capture())
        sessions.logout({ effects.add("cancel") }, { effects.add("clear") })
        signedIn = true
        response.complete(Unit)
        check.join()
        assertEquals(listOf("cancel", "clear"), effects)
    }

    @Test fun logoutRemovesExistingAlertAndRejectsPendingPost() = runBlocking {
        val sessions = EpisodeSessions(this) { true }
        val old = requireNotNull(sessions.capture())
        var showing = false
        assertTrue(sessions.ifCurrent(old) { showing = true })
        sessions.logout({ showing = false }, {})
        assertFalse(showing)
        assertFalse(sessions.ifCurrent(old) { showing = true })
        assertFalse(showing)
    }

    @Test fun nextAccountWaitsForBothClears() = runBlocking {
        val sessions = EpisodeSessions(this) { true }
        val effects = mutableListOf<String>()
        sessions.logout({}, { effects.add("first") })
        sessions.logout({}, { effects.add("second") })
        val fresh = requireNotNull(sessions.capture())
        fresh.cleanup?.join()
        assertTrue(sessions.ifCurrent(fresh) { effects.add("fresh") })
        assertEquals(listOf("first", "second", "fresh"), effects)
    }
}
