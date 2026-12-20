package com.kuntradio.app.radio

import org.junit.Assert.assertEquals
import org.junit.Test

class FollowedDialTest {
    private fun dial(ids: Set<String>?, current: String = "old", saved: List<String> = listOf("b", "old", "a")) =
        followedDial(saved, current, ids) { it }

    @Test fun dropsHistoricalRowsBeforeEitherDirection() {
        assertEquals(listOf("b", "a"), dial(setOf("a", "b")))
    }

    @Test fun soleFollowedStationCanReplaceRemovedCurrent() {
        assertEquals(listOf("a"), dial(setOf("a")))
    }

    @Test fun emptyLibraryOrNoMatchCannotRestartRemovedCurrent() {
        assertEquals(emptyList<String>(), dial(emptySet()))
        assertEquals(emptyList<String>(), dial(setOf("other")))
    }

    @Test fun pendingLibraryOnlyResumesCurrent() {
        assertEquals(listOf("old"), dial(null))
    }

    @Test fun failedStationReadOnlyRecoversFollowedCurrent() {
        assertEquals(listOf("a"), dial(setOf("a"), "a", emptyList()))
        assertEquals(emptyList<String>(), dial(setOf("a"), "old", emptyList()))
    }
}
