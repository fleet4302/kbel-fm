package com.kuntradio.app.ui

import android.app.Application
import android.content.Context
import android.net.Uri
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.kuntradio.app.KuntRadioApp
import com.kuntradio.app.data.StationEntity
import com.kuntradio.app.radio.RadioPlaybackService
import com.kuntradio.app.spotify.SpotifyEpisode
import com.kuntradio.app.spotify.SpotifyPlaylist
import com.kuntradio.app.spotify.SpotifyShow
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.receiveAsFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch

data class LibraryUiState(
    val isLoading: Boolean = false,
    val shows: List<SpotifyShow> = emptyList(),
    val episodesByShow: Map<String, List<SpotifyEpisode>> = emptyMap(),
    val loadingEpisodesForShowId: String? = null,
    val playlists: List<SpotifyPlaylist> = emptyList(),
    val error: String? = null
)

sealed interface UiEvent {
    data class Toast(val message: String) : UiEvent
}

private val CALL_SIGN_STOP_WORDS = setOf(
    "the", "a", "an", "and", "or", "of", "in", "on", "to", "for", "with",
    "at", "by", "from", "podcast", "show", "radio", "playlist"
)

fun initialsFromTitle(title: String, maxChars: Int = 3): String {
    val rawWords = title
        .replace(Regex("[^A-Za-z0-9\\s]"), " ")
        .trim()
        .split(Regex("\\s+"))
        .filter { it.isNotBlank() }

    if (rawWords.isEmpty()) return ""
    val meaningful = rawWords.filter { it.lowercase() !in CALL_SIGN_STOP_WORDS }
    val chosen = if (meaningful.isNotEmpty()) meaningful else rawWords
    return chosen.take(maxChars).map { it.first().uppercaseChar() }.joinToString("")
}

fun generateRadioCallSign(showName: String, playlistName: String): String {
    val podPart = initialsFromTitle(showName, maxChars = 3)
    val plPart = initialsFromTitle(playlistName, maxChars = 3)
    return (podPart + plPart).ifBlank { "KUNT" }
}

fun frequencyForIndex(index: Int): String {
    val freq = 88.5 + (index * 1.6) % 19.2
    return String.format("%.1f FM", freq)
}

class KuntRadioViewModel(application: Application) : AndroidViewModel(application) {
    private val app = application as KuntRadioApp

    val authState = app.authManager.authState
    val remoteState = app.remoteController.connectionState
    val radioState = app.radioEngine.state
    val updateState = app.appUpdater.updateState
    val selectedTheme = app.settingsStore.selectedTheme
    val acceleratedCycle = app.settingsStore.acceleratedCycle
    val introFeedbackEnabled = app.settingsStore.introFeedbackEnabled

    val stations: StateFlow<List<StationEntity>> = app.database.stationDao()
        .observeStations()
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptyList())

    private val _libraryState = MutableStateFlow(LibraryUiState())
    val libraryState: StateFlow<LibraryUiState> = _libraryState.asStateFlow()

    private val _events = Channel<UiEvent>(Channel.BUFFERED)
    val events = _events.receiveAsFlow()

    val sha1Fingerprint: String by lazy { app.authManager.getAppSha1Fingerprint() }

    init {
        if (authState.value.isLoggedIn) {
            refreshProfileAndLibrary()
            autoConnectRemoteSilently()
        }
    }

    private fun autoConnectRemoteSilently() {
        viewModelScope.launch {
            runCatching { app.remoteController.ensureConnected() }
        }
    }

    fun saveClientId(clientId: String) {
        app.authManager.saveClientId(clientId)
    }

    fun startSpotifyLogin(activityContext: Context) {
        app.authManager.startLogin(activityContext)
    }

    fun handleAuthRedirect(uri: Uri) {
        viewModelScope.launch {
            val res = app.authManager.handleAuthCallback(uri)
            if (res.isSuccess) {
                _events.send(UiEvent.Toast("Spotify connected"))
                refreshProfileAndLibrary()
                autoConnectRemoteSilently()
            } else {
                _events.send(UiEvent.Toast(res.exceptionOrNull()?.message ?: "Login failed"))
            }
        }
    }

    fun logoutSpotify() {
        RadioPlaybackService.stop(app)
        app.remoteController.disconnect()
        app.authManager.logout()
        _libraryState.value = LibraryUiState()
    }

    fun reconnectRemote() {
        viewModelScope.launch {
            val res = app.remoteController.ensureConnected()
            if (res.isSuccess) {
                _events.send(UiEvent.Toast("Spotify App Remote locked"))
            } else {
                _events.send(UiEvent.Toast(res.exceptionOrNull()?.message ?: "App Remote failed"))
            }
        }
    }

    fun refreshProfileAndLibrary() {
        viewModelScope.launch {
            _libraryState.value = _libraryState.value.copy(isLoading = true, error = null)

            app.webApi.getUserProfile().onSuccess { profile ->
                app.authManager.updateProfile(
                    displayName = profile.displayName ?: profile.id,
                    isPremium = profile.product.equals("premium", ignoreCase = true)
                )
            }

            val showsRes = app.webApi.getSavedShows()
            val playlistsRes = app.webApi.getUserPlaylists()

            val err = showsRes.exceptionOrNull()?.message ?: playlistsRes.exceptionOrNull()?.message
            val loadedShows = showsRes.getOrDefault(_libraryState.value.shows)
            _libraryState.value = _libraryState.value.copy(
                isLoading = false,
                shows = loadedShows,
                playlists = playlistsRes.getOrDefault(_libraryState.value.playlists),
                error = err
            )
            // Preload episodes for the first show immediately
            loadedShows.firstOrNull()?.let { loadEpisodesForShow(it.id) }
        }
    }

    fun loadEpisodesForShow(showId: String) {
        if (_libraryState.value.episodesByShow.containsKey(showId)) return
        viewModelScope.launch {
            _libraryState.value = _libraryState.value.copy(loadingEpisodesForShowId = showId)
            app.webApi.getShowEpisodes(showId).onSuccess { eps ->
                _libraryState.value = _libraryState.value.copy(
                    loadingEpisodesForShowId = null,
                    episodesByShow = _libraryState.value.episodesByShow + (showId to eps)
                )
            }.onFailure { err ->
                _libraryState.value = _libraryState.value.copy(
                    loadingEpisodesForShowId = null,
                    error = err.message
                )
            }
        }
    }

    fun saveAndTuneChannel(
        showIndex: Int,
        show: SpotifyShow,
        episode: SpotifyEpisode,
        playlist: SpotifyPlaylist,
        minPodcastMin: Int,
        maxPodcastMin: Int,
        minSongs: Int,
        maxSongs: Int,
        rewindSeconds: Int,
        useSmartChapters: Boolean,
        startPlaying: Boolean = true
    ) {
        viewModelScope.launch {
            try {
                val existing = stations.value.firstOrNull { it.showId == show.id }
                val callSign = generateRadioCallSign(show.name, playlist.name)
                val freq = existing?.frequencyLabel ?: frequencyForIndex(showIndex)

                val initialPos = when {
                    existing != null && existing.episodeId == episode.id && existing.lastPodcastPositionMs > 0L ->
                        existing.lastPodcastPositionMs
                    episode.resumePoint != null && !episode.resumePoint.fullyPlayed ->
                        episode.resumePoint.resumePositionMs
                    else -> 0L
                }

                val entity = StationEntity(
                    id = existing?.id ?: 0L,
                    name = callSign,
                    frequencyLabel = freq,
                    showId = show.id,
                    showUri = show.uri,
                    showName = show.name,
                    showImageUrl = show.imageUrl,
                    episodeId = episode.id,
                    episodeUri = episode.uri,
                    episodeName = episode.safeName,
                    episodeDescription = episode.safeDescription,
                    episodeDurationMs = episode.durationMs,
                    episodeImageUrl = episode.imageUrl,
                    playlistId = playlist.id,
                    playlistUri = playlist.uri,
                    playlistName = playlist.name,
                    playlistImageUrl = playlist.imageUrl,
                    minPodcastMinutes = minPodcastMin.coerceIn(1, 30),
                    maxPodcastMinutes = maxPodcastMin.coerceIn(minPodcastMin, 45),
                    minSongsPerBreak = minSongs.coerceIn(1, 5),
                    maxSongsPerBreak = maxSongs.coerceIn(minSongs, 6),
                    rewindSeconds = rewindSeconds.coerceIn(0, 15),
                    useSmartChapters = useSmartChapters,
                    lastPodcastPositionMs = initialPos,
                    lastPlayedAtMs = System.currentTimeMillis(),
                    createdAtMs = existing?.createdAtMs ?: System.currentTimeMillis()
                )
                val id = app.database.stationDao().insert(entity)
                if (startPlaying) {
                    RadioPlaybackService.startStation(app, id)
                }
            } catch (t: Throwable) {
                _events.send(UiEvent.Toast("Couldn't start station: ${t.message ?: t.javaClass.simpleName}"))
            }
        }
    }

    fun togglePlayPause() = app.radioEngine.togglePlayPause()
    fun switchNow() = app.radioEngine.switchNow()
    fun skipSong() = app.radioEngine.skipSong()
    fun stopBroadcast() = RadioPlaybackService.stop(app)

    fun saveGithubRepo(repo: String) = app.appUpdater.saveGithubRepo(repo)
    fun checkForUpdate() {
        viewModelScope.launch { app.appUpdater.checkForUpdate() }
    }
    fun installUpdate(activityContext: Context) {
        viewModelScope.launch { app.appUpdater.downloadAndInstall(activityContext) }
    }
    fun selectTheme(themeId: String) = app.settingsStore.saveTheme(themeId)
    fun setAcceleratedCycle(enabled: Boolean) = app.settingsStore.saveAcceleratedCycle(enabled)
    fun setIntroFeedbackEnabled(enabled: Boolean) = app.settingsStore.saveIntroFeedbackEnabled(enabled)
}
