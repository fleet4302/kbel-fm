package com.kuntradio.app.episodes

import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch

/** Only local effects share the logout lock. Never wait for a network request on sign-out. */
internal class EpisodeSessions(private val scope: CoroutineScope, private val loggedIn: () -> Boolean) {
    class Session(val cleanup: Job?)
    private var current = Session(null)

    @Synchronized fun capture(): Session? = current.takeIf { loggedIn() }

    @Synchronized fun ifCurrent(session: Session, effect: () -> Unit = {}): Boolean {
        if (session !== current || !loggedIn()) return false
        effect()
        return true
    }

    @Synchronized fun logout(cancelAlerts: () -> Unit, clear: () -> Unit) {
        val previous = current.cleanup
        try {
            cancelAlerts()
        } finally {
            // A quick sign-in must wait for all prior clears, even after repeated logouts.
            current = Session(scope.launch {
                previous?.join()
                clear()
            })
        }
    }
}
