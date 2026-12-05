package com.kuntradio.app.spotify

import android.content.Context
import android.os.SystemClock
import com.spotify.android.appremote.api.ConnectionParams
import com.spotify.android.appremote.api.Connector
import com.spotify.android.appremote.api.SpotifyAppRemote
import com.spotify.protocol.types.PlayerState
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.suspendCancellableCoroutine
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
    private var appRemote: SpotifyAppRemote? = null

    private val _connectionState = MutableStateFlow<RemoteConnectionState>(RemoteConnectionState.Disconnected)
    val connectionState: StateFlow<RemoteConnectionState> = _connectionState.asStateFlow()

    private val _playerSnapshot = MutableStateFlow(RemotePlayerSnapshot())
    val playerSnapshot: StateFlow<RemotePlayerSnapshot> = _playerSnapshot.asStateFlow()

    fun isConnected(): Boolean = appRemote?.isConnected == true

    suspend fun ensureConnected(): Result<SpotifyAppRemote> {
        val existing = appRemote
        if (existing != null && existing.isConnected) {
            _connectionState.value = RemoteConnectionState.Connected
            return Result.success(existing)
        }

        val clientId = authManager.getClientId()
        if (clientId.isBlank()) {
            val err = "Spotify Client ID is not configured."
            _connectionState.value = RemoteConnectionState.Error(err)
            return Result.failure(IllegalStateException(err))
        }

        _connectionState.value = RemoteConnectionState.Connecting

        return suspendCancellableCoroutine { cont ->
            val params = ConnectionParams.Builder(clientId)
                .setRedirectUri(SpotifyAuthManager.REDIRECT_URI)
                .showAuthView(true)
                .build()

            SpotifyAppRemote.connect(
                context.applicationContext,
                params,
                object : Connector.ConnectionListener {
                    override fun onConnected(remote: SpotifyAppRemote) {
                        appRemote = remote
                        _connectionState.value = RemoteConnectionState.Connected
                        subscribeToPlayerState(remote)
                        if (cont.isActive) cont.resume(Result.success(remote))
                    }

                    override fun onFailure(throwable: Throwable) {
                        val msg = throwable.message ?: "Could not connect to Spotify app."
                        _connectionState.value = RemoteConnectionState.Error(msg)
                        if (cont.isActive) cont.resume(Result.failure(throwable))
                    }
                }
            )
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
                updatedAtElapsedMs = SystemClock.elapsedRealtime()
            )
        }
    }

    suspend fun playUri(uri: String): Result<Unit> {
        val remote = ensureConnected().getOrElse { return Result.failure(it) }
        return suspendCancellableCoroutine { cont ->
            remote.playerApi.play(uri)
                .setResultCallback { if (cont.isActive) cont.resume(Result.success(Unit)) }
                .setErrorCallback { err -> if (cont.isActive) cont.resume(Result.failure(err)) }
        }
    }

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

    suspend fun seekTo(positionMs: Long): Result<Unit> {
        val remote = ensureConnected().getOrElse { return Result.failure(it) }
        return suspendCancellableCoroutine { cont ->
            remote.playerApi.seekTo(positionMs.coerceAtLeast(0L))
                .setResultCallback { if (cont.isActive) cont.resume(Result.success(Unit)) }
                .setErrorCallback { err -> if (cont.isActive) cont.resume(Result.failure(err)) }
        }
    }

    suspend fun pause(): Result<Unit> {
        val remote = ensureConnected().getOrElse { return Result.failure(it) }
        return suspendCancellableCoroutine { cont ->
            remote.playerApi.pause()
                .setResultCallback { if (cont.isActive) cont.resume(Result.success(Unit)) }
                .setErrorCallback { err -> if (cont.isActive) cont.resume(Result.failure(err)) }
        }
    }

    suspend fun resume(): Result<Unit> {
        val remote = ensureConnected().getOrElse { return Result.failure(it) }
        return suspendCancellableCoroutine { cont ->
            remote.playerApi.resume()
                .setResultCallback { if (cont.isActive) cont.resume(Result.success(Unit)) }
                .setErrorCallback { err -> if (cont.isActive) cont.resume(Result.failure(err)) }
        }
    }

    suspend fun setShuffle(enabled: Boolean): Result<Unit> {
        val remote = ensureConnected().getOrElse { return Result.failure(it) }
        return suspendCancellableCoroutine { cont ->
            remote.playerApi.setShuffle(enabled)
                .setResultCallback { if (cont.isActive) cont.resume(Result.success(Unit)) }
                .setErrorCallback { err -> if (cont.isActive) cont.resume(Result.failure(err)) }
        }
    }

    suspend fun skipNext(): Result<Unit> {
        val remote = ensureConnected().getOrElse { return Result.failure(it) }
        return suspendCancellableCoroutine { cont ->
            remote.playerApi.skipNext()
                .setResultCallback { if (cont.isActive) cont.resume(Result.success(Unit)) }
                .setErrorCallback { err -> if (cont.isActive) cont.resume(Result.failure(err)) }
        }
    }

    fun disconnect() {
        appRemote?.let { SpotifyAppRemote.disconnect(it) }
        appRemote = null
        _connectionState.value = RemoteConnectionState.Disconnected
    }
}
