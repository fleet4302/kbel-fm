package com.kuntradio.app.spotify

import com.google.gson.Gson
import com.google.gson.annotations.SerializedName
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.OkHttpClient
import okhttp3.Request

data class SpotifyImage(
    val url: String,
    val width: Int? = null,
    val height: Int? = null
)

data class SpotifyUserProfile(
    val id: String,
    @SerializedName("display_name") val displayName: String?,
    val product: String?
)

data class SpotifyShow(
    val id: String,
    val uri: String,
    val name: String,
    val publisher: String? = null,
    val description: String? = null,
    val images: List<SpotifyImage> = emptyList(),
    @SerializedName("total_episodes") val totalEpisodes: Int = 0
) {
    val imageUrl: String?
        get() = images.maxByOrNull { (it.width ?: 0) * (it.height ?: 0) }?.url
            ?: images.firstOrNull()?.url
    val subtitleDisplay: String
        get() = listOfNotNull(
            publisher?.trim()?.takeIf { it.isNotEmpty() && !it.equals("null", ignoreCase = true) },
            if (totalEpisodes > 0) "$totalEpisodes episodes" else null
        ).joinToString(" · ").ifBlank { "Podcast" }
}

data class SpotifyResumePoint(
    @SerializedName("fully_played") val fullyPlayed: Boolean = false,
    @SerializedName("resume_position_ms") val resumePositionMs: Long = 0L
)

data class SpotifyRestriction(
    val reason: String? = null
)

data class SpotifyEpisode(
    val id: String = "",
    val uri: String = "",
    val name: String? = null,
    val description: String? = null,
    @SerializedName("duration_ms") val durationMs: Long = 0L,
    @SerializedName("release_date") val releaseDate: String? = null,
    val images: List<SpotifyImage>? = null,
    @SerializedName("resume_point") val resumePoint: SpotifyResumePoint? = null,
    @SerializedName("is_playable") val isPlayable: Boolean? = null,
    val restrictions: SpotifyRestriction? = null
) {
    val safeName: String get() = name?.takeIf { it.isNotBlank() } ?: "Untitled Episode"
    val safeDescription: String get() = description.orEmpty()
    val safeReleaseDate: String get() = releaseDate.orEmpty()

    val imageUrl: String?
        get() = images?.maxByOrNull { (it.width ?: 0) * (it.height ?: 0) }?.url
            ?: images?.firstOrNull()?.url

    val isLockedOrSubscriberOnly: Boolean
        get() {
            if (isPlayable == false) return true
            if (restrictions != null && !restrictions.reason.isNullOrBlank()) return true
            val lower = safeName.lowercase()
            val isPatreonTag = lower.contains("patreon") ||
                lower.contains("subscriber") ||
                lower.contains("subscribers only") ||
                lower.contains("members only") ||
                lower.contains("bonus preview") ||
                lower.contains("paywall")
            if (isPatreonTag && durationMs < 600_000L) return true
            return false
        }
}

data class SpotifyPlaylist(
    val id: String,
    val uri: String,
    val name: String,
    val description: String? = null,
    val images: List<SpotifyImage>? = null,
    val items: PlaylistTracksMeta? = null,
    val tracks: PlaylistTracksMeta? = null
) {
    val imageUrl: String?
        get() = images?.maxByOrNull { (it.width ?: 0) * (it.height ?: 0) }?.url
            ?: images?.firstOrNull()?.url
    val trackCount: Int get() = items?.total ?: tracks?.total ?: 0
}

data class PlaylistTracksMeta(
    val total: Int = 0
)

data class SpotifyTrack(
    val id: String?,
    val uri: String?,
    val name: String,
    @SerializedName("duration_ms") val durationMs: Long,
    val artists: List<SpotifyArtist> = emptyList(),
    val album: SpotifyAlbum? = null,
    @SerializedName("is_local") val isLocal: Boolean = false
) {
    val artistDisplay: String get() = artists.joinToString(", ") { it.name }.ifBlank { "Unknown Artist" }
    val imageUrl: String?
        get() = album?.images?.maxByOrNull { (it.width ?: 0) * (it.height ?: 0) }?.url
            ?: album?.images?.firstOrNull()?.url
}

data class SpotifyArtist(val name: String)
data class SpotifyAlbum(val name: String, val images: List<SpotifyImage> = emptyList())

private data class SavedShowsResponse(val items: List<SavedShowItem> = emptyList())
private data class SavedShowItem(val show: SpotifyShow)
private data class EpisodesResponse(val items: List<SpotifyEpisode?> = emptyList())
private data class PlaylistsResponse(val items: List<SpotifyPlaylist?> = emptyList())
private data class PlaylistItemsResponse(
    val items: List<PlaylistTrackWrapper> = emptyList(),
    val next: String? = null
)
private data class PlaylistTrackWrapper(
    val item: SpotifyTrack? = null,
    val track: SpotifyTrack? = null
) {
    val resolvedTrack: SpotifyTrack? get() = item ?: track
}

class SpotifyWebApi(
    private val authManager: SpotifyAuthManager,
    private val httpClient: OkHttpClient = OkHttpClient(),
    private val gson: Gson = Gson()
) {
    private suspend fun getJson(url: String): Result<String> = withContext(Dispatchers.IO) {
        val token = authManager.getValidAccessToken()
            ?: return@withContext Result.failure(IllegalStateException("Not signed in to Spotify."))
        val request = Request.Builder()
            .url(url)
            .header("Authorization", "Bearer $token")
            .get()
            .build()
        try {
            httpClient.newCall(request).execute().use { response ->
                val body = response.body?.string().orEmpty()
                if (!response.isSuccessful) {
                    return@withContext Result.failure(
                        IllegalStateException("Spotify API error ${response.code}: ${body.take(180)}")
                    )
                }
                Result.success(body)
            }
        } catch (e: Exception) {
            Result.failure(e)
        }
    }

    suspend fun getUserProfile(): Result<SpotifyUserProfile> =
        getJson("https://api.spotify.com/v1/me").map {
            gson.fromJson(it, SpotifyUserProfile::class.java)
        }

    suspend fun getSavedShows(): Result<List<SpotifyShow>> =
        getJson("https://api.spotify.com/v1/me/shows?limit=50").map {
            gson.fromJson(it, SavedShowsResponse::class.java).items.map { item -> item.show }
        }

    suspend fun getShowEpisodes(showId: String, limit: Int = 40): Result<List<SpotifyEpisode>> =
        getJson("https://api.spotify.com/v1/shows/$showId/episodes?limit=$limit&market=from_token").map {
            val all = gson.fromJson(it, EpisodesResponse::class.java).items.filterNotNull()
            val playable = all.filter { ep -> !ep.isLockedOrSubscriberOnly }
            playable.ifEmpty { all }
        }

    suspend fun getUserPlaylists(): Result<List<SpotifyPlaylist>> =
        getJson("https://api.spotify.com/v1/me/playlists?limit=50").map {
            gson.fromJson(it, PlaylistsResponse::class.java).items.filterNotNull()
        }

    suspend fun getPlaylistTracks(playlistId: String, maxTracks: Int = 250): Result<List<SpotifyTrack>> =
        withContext(Dispatchers.IO) {
            val collected = mutableListOf<SpotifyTrack>()
            var nextUrl: String? =
                "https://api.spotify.com/v1/playlists/$playlistId/items?limit=100&additional_types=track"

            while (nextUrl != null && collected.size < maxTracks) {
                val res = getJson(nextUrl)
                if (res.isFailure) return@withContext Result.failure(res.exceptionOrNull()!!)
                val parsed = gson.fromJson(res.getOrThrow(), PlaylistItemsResponse::class.java)
                parsed.items.mapNotNull { it.resolvedTrack }
                    .filter { !it.isLocal && !it.uri.isNullOrBlank() && it.uri.startsWith("spotify:track:") }
                    .forEach { collected.add(it) }
                nextUrl = parsed.next
            }
            Result.success(collected)
        }
}
