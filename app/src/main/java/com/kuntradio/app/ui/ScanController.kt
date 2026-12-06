package com.kuntradio.app.ui

import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

/**
 * Scan: one lap along the dial. For each station in [start]'s order it turns the tuning static on,
 * tunes (suspending until the station is in or gave up), turns the static off and lets it play for
 * [dwellMs]. The order from [com.kuntradio.app.ui.design.scanOrder] ends on the station the lap
 * started from, so the last station is tuned and the scan ends there with no dwell.
 *
 * [stay] stops at once and keeps whatever station is playing ([current]). All calls are expected on
 * one thread (the main thread in the app). [delay] is injectable so tests run on virtual time.
 */
class ScanController(
    private val scope: CoroutineScope,
    private val dwellMs: Long = 8_000L,
    private val tune: suspend (Int) -> Unit,
    private val staticOn: () -> Unit,
    private val staticOff: () -> Unit,
    private val delay: suspend (Long) -> Unit = { kotlinx.coroutines.delay(it) }
) {
    private val _scanning = MutableStateFlow(false)
    val scanning: StateFlow<Boolean> = _scanning.asStateFlow()

    private val _current = MutableStateFlow<Int?>(null)
    /** The station index the scan last tuned (or is tuning); kept after the scan ends. */
    val current: StateFlow<Int?> = _current.asStateFlow()

    private var job: Job? = null

    /** Starts a lap over [order]; restarts cleanly if a lap is running. An empty order does nothing. */
    fun start(order: List<Int>) {
        if (order.isEmpty()) return
        val previous = job
        previous?.cancel()
        _scanning.value = true
        lateinit var self: Job
        // LAZY: on Main.immediate the body could otherwise run before `self` and `job` are set.
        self = scope.launch(start = CoroutineStart.LAZY) {
            // Never two loops: the old lap has fully unwound (its finally ran) before this one tunes.
            previous?.join()
            try {
                order.forEachIndexed { n, index ->
                    _current.value = index
                    staticOn()
                    try {
                        tune(index)
                    } finally {
                        staticOff()
                    }
                    if (n < order.lastIndex) delay(dwellMs)
                }
            } finally {
                if (job === self) {
                    job = null
                    _scanning.value = false
                }
            }
        }
        job = self
        self.start()
    }

    /** "Stay": stop now, keep the station that is playing, static off. No-op when not scanning. */
    fun stay() {
        val j = job ?: return
        job = null
        j.cancel()
        staticOff()
        _scanning.value = false
    }
}
