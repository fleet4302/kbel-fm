package com.kuntradio.app.spotify

import android.content.Context
import android.os.SystemClock
import com.kuntradio.app.util.CrashReporter
import com.spotify.android.appremote.api.ConnectionParams
import com.spotify.android.appremote.api.Connector
import com.spotify.android.appremote.api.SpotifyAppRemote
import com.spotify.protocol.client.CallResult
import com.spotify.protocol.types.Empty
import com.spotify.protocol.types.PlayerState
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withTimeoutOrNull
import kotlin.coroutines.resume

sealed interface RemoteConnectionState {
    data object Disconnected : RemoteConnectionState
    data object Connecting : RemoteConnectionState
    data object Connected : RemoteConnectionState
    data class Error(val message: String) : RemoteConnectionState
}

data class RemotePlayerSnapshot(
    val trackUri: String = "",
    val trackName: String = "",
    val artistName: String = "",
    val durationMs: Long = 0L,
    val playbackPositionMs: Long = 0L,
    val isPaused: Boolean = true,
    val isPodcast: Boolean = false,
    val isShuffling: Boolean = false,
    val updatedAtElapsedMs: Long = 0L
) {
    fun estimatedPositionMs(): Long {
        if (isPaused || updatedAtElapsedMs == 0L) return playbackPositionMs
        val delta = (SystemClock.elapsedRealtime() - updatedAtElapsedMs).coerceAtLeast(0L)
        return (playbackPositionMs + delta).coerceAtMost(if (durationMs > 0L) durationMs else Long.MAX_VALUE)
    }
}

class SpotifyRemoteController(
    private val context: Context,
    private val authManager: SpotifyAuthManager
) {
    companion object {
        private const val CONNECT_TIMEOUT_MS = 10_000L
        private const val COMMAND_TIMEOUT_MS = 5_000L
    }

    @Volatile
    private var appRemote: SpotifyAppRemote? = null

    /** Serialises connection attempts so concurrent callers share one App Remote connection. */
    private val connectMutex = Mutex()

    private val _connectionState = MutableStateFlow<RemoteConnectionState>(RemoteConnectionState.Disconnected)
    val connectionState: StateFlow<RemoteConnectionState> = _connectionState.asStateFlow()

    private val _playerSnapshot = MutableStateFlow(RemotePlayerSnapshot())
    val playerSnapshot: StateFlow<RemotePlayerSnapshot> = _playerSnapshot.asStateFlow()

    fun isConnected(): Boolean = appRemote?.isConnected == true

    suspend fun ensureConnected(): Result<SpotifyAppRemote> = connectMutex.withLock {
        val existing = appRemote
        if (existing != null && existing.isConnected) {
            _connectionState.value = RemoteConnectionState.Connected
            return@withLock Result.success(existing)
        }

        val clientId = authManager.getClientId()
        if (clientId.isBlank()) {
            val err = "Spotify Client ID is not configured."
            _connectionState.value = RemoteConnectionState.Error(err)
            return@withLock Result.failure(IllegalStateException(err))
        }

        _connectionState.value = RemoteConnectionState.Connecting

        val result = withTimeoutOrNull(CONNECT_TIMEOUT_MS) {
            suspendCancellableCoroutine<Result<SpotifyAppRemote>> { cont ->
                val params = ConnectionParams.Builder(clientId)
                    .setRedirectUri(SpotifyAuthManager.REDIRECT_URI)
                    .showAuthView(true)
                    .build()

                SpotifyAppRemote.connect(
                    context.applicationContext,
                    params,
                    object : Connector.ConnectionListener {
                        override fun onConnected(remote: SpotifyAppRemote) {
                            if (cont.isActive) {
                                appRemote = remote
                                _connectionState.value = RemoteConnectionState.Connected
                                subscribeToPlayerState(remote)
                                cont.resume(Result.success(remote))
                            } else {
                                // Caller timed out; don't leak a stray connection
                                SpotifyAppRemote.disconnect(remote)
                            }
                        }

                        override fun onFailure(throwable: Throwable) {
                            appRemote = null
                            val msg = throwable.message ?: "Could not connect to Spotify app."
                            _connectionState.value = RemoteConnectionState.Error(msg)
                            if (cont.isActive) cont.resume(Result.failure(throwable))
                        }
                    }
                )
            }
        }

        result ?: run {
            val msg = "Spotify app didn't respond (timed out). Is Spotify installed and signed in?"
            CrashReporter.log("ensureConnected timeout")
            _connectionState.value = RemoteConnectionState.Error(msg)
            Result.failure(IllegalStateException(msg))
        }
    }

    private fun subscribeToPlayerState(remote: SpotifyAppRemote) {
        remote.playerApi.subscribeToPlayerState().setEventCallback { state: PlayerState ->
            val track = state.track
            _playerSnapshot.value = RemotePlayerSnapshot(
                trackUri = track?.uri.orEmpty(),
                trackName = track?.name.orEmpty(),
                artistName = track?.artist?.name.orEmpty(),
                durationMs = track?.duration ?: 0L,
                playbackPositionMs = state.playbackPosition,
                isPaused = state.isPaused,
                isPodcast = track?.isPodcast == true || track?.uri?.startsWith("spotify:episode:") == true,
                isShuffling = state.playbackOptions?.isShuffling == true,
                updatedAtElapsedMs = SystemClock.elapsedRealtime()
            )
        }
    }

    /**
     * Runs one App Remote command with a timeout. A command that never answers (Spotify killed,
     * updating, wedged) used to suspend forever and freeze the radio engine; now it fails after
     * [COMMAND_TIMEOUT_MS] and drops the connection so the next call reconnects cleanly.
     */
    private suspend fun command(
        name: String,
        call: (SpotifyAppRemote) -> CallResult<Empty>
    ): Result<Unit> {
        val remote = ensureConnected().getOrElse { return Result.failure(it) }
        val res = withTimeoutOrNull(COMMAND_TIMEOUT_MS) {
            suspendCancellableCoroutine<Result<Unit>> { cont ->
                call(remote)
                    .setResultCallback { if (cont.isActive) cont.resume(Result.success(Unit)) }
                    .setErrorCallback { err -> if (cont.isActive) cont.resume(Result.failure(err)) }
            }
        }
        if (res == null) {
            CrashReporter.log("Spotify command '$name' timed out; dropping connection")
            dropConnection()
            return Result.failure(IllegalStateException("Spotify didn't respond to $name."))
        }
        return res
    }

    suspend fun playUri(uri: String): Result<Unit> = command("play") { it.playerApi.play(uri) }

    suspend fun playUriAtPosition(uri: String, positionMs: Long): Result<Unit> {
        val playResult = playUri(uri)
        if (playResult.isFailure) return playResult
        if (positionMs <= 1000L) return Result.success(Unit)

        // Wait briefly for Spotify's local player to load the episode context before seeking
        val deadline = SystemClock.elapsedRealtime() + 2600L
        while (SystemClock.elapsedRealtime() < deadline) {
            if (_playerSnapshot.value.trackUri == uri) break
            delay(120L)
        }
        delay(220L)

        // Retry seek up to 3 times to overcome App Remote context-init race
        var lastError: Throwable? = null
        repeat(3) { attempt ->
            val seekRes = seekTo(positionMs)
            if (seekRes.isSuccess) return Result.success(Unit)
            lastError = seekRes.exceptionOrNull()
            delay(300L * (attempt + 1))
        }
        return Result.failure(lastError ?: IllegalStateException("Seek failed"))
    }

    suspend fun seekTo(positionMs: Long): Result<Unit> =
        command("seek") { it.playerApi.seekTo(positionMs.coerceAtLeast(0L)) }

    suspend fun pause(): Result<Unit> = command("pause") { it.playerApi.pause() }

    suspend fun resume(): Result<Unit> = command("resume") { it.playerApi.resume() }

    suspend fun setShuffle(enabled: Boolean): Result<Unit> =
        command("shuffle") { it.playerApi.setShuffle(enabled) }

    suspend fun skipNext(): Result<Unit> = command("skip") { it.playerApi.skipNext() }

    private fun dropConnection() {
        appRemote?.let { runCatching { SpotifyAppRemote.disconnect(it) } }
        appRemote = null
        _connectionState.value = RemoteConnectionState.Disconnected
    }

    fun disconnect() = dropConnection()
}
