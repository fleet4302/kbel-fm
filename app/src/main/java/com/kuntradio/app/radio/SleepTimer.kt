package com.kuntradio.app.radio

import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow

/** Monotonic time, shared by the player and the playback service for this session only. */
class SleepTimer {
    private val end = MutableStateFlow<Long?>(null)
    val deadline = end.asStateFlow()

    fun start(minutes: Int, now: Long) {
        require(minutes in 1..180)
        end.value = now + minutes * 60_000L
    }

    fun cancel() { end.value = null }

    fun consume(expected: Long, now: Long): Boolean =
        now >= expected && end.compareAndSet(expected, null)
}

internal fun minutesLeft(end: Long, now: Long) = ((end - now).coerceAtLeast(0L) + 59_999L) / 60_000L
