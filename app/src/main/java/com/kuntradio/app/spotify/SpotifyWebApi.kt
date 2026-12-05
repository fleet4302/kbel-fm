package com.kuntradio.app.spotify

import com.google.gson.Gson
import com.google.gson.annotations.SerializedName
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.OkHttpClient
import okhttp3.Request

data class SpotifyImage(
    val url: String? = null,
    val width: Int? = null,
    val height: Int? = null
)

data class SpotifyUserProfile(
    val id: String = "",
    @SerializedName("display_name") val displayName: String? = null,
    val product: String? = null
)

data class SpotifyShow(
    val id: String = "",
    val uri: String = "",
    val name: String = "Untitled Show",
    val publisher: String? = null,
    val description: String? = null,
    val images: List<SpotifyImage>? = null,
    @SerializedName("total_episodes") val totalEpisodes: Int = 0
) {
    val imageUrl: String?
        get() = images.orEmpty().filter { !it.url.isNullOrBlank() }.maxByOrNull { (it.width ?: 0) * (it.height ?: 0) }?.url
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
        get() = images?.filter { !it.url.isNullOrBlank() }?.maxByOrNull { (it.width ?: 0) * (it.height ?: 0) }?.url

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
    val id: String = "",
    val uri: String = "",
    val name: String = "Untitled Playlist",
    val description: String? = null,
    val images: List<SpotifyImage>? = null,
    val items: PlaylistTracksMeta? = null,
    val tracks: PlaylistTracksMeta? = null
) {
    val imageUrl: String?
        get() = images?.filter { !it.url.isNullOrBlank() }?.maxByOrNull { (it.width ?: 0) * (it.height ?: 0) }?.url
    val trackCount: Int get() = items?.total ?: tracks?.total ?: 0
}

data class PlaylistTracksMeta(
    val total: Int = 0
)

data class SpotifyTrack(
    val id: String? = null,
    val uri: String? = null,
    val name: String? = null,
    @SerializedName("duration_ms") val durationMs: Long = 0L,
    val artists: List<SpotifyArtist>? = null,
    val album: SpotifyAlbum? = null,
    @SerializedName("is_local") val isLocal: Boolean = false
) {
    val safeName: String get() = name?.takeIf { it.isNotBlank() } ?: "Unknown Track"
    val artistDisplay: String
        get() = artists.orEmpty().mapNotNull { it.name?.takeIf { n -> n.isNotBlank() } }
            .joinToString(", ").ifBlank { "Unknown Artist" }
    val imageUrl: String?
        get() = album?.images?.filter { !it.url.isNullOrBlank() }?.maxByOrNull { (it.width ?: 0) * (it.height ?: 0) }?.url
}

data class SpotifyArtist(val name: String? = null)
data class SpotifyAlbum(val name: String? = null, val images: List<SpotifyImage>? = null)

private data class SavedShowsResponse(
    val items: List<SavedShowItem?>? = null,
    val next: String? = null
)
private data class SavedShowItem(val show: SpotifyShow? = null)
private data class EpisodesResponse(
    val items: List<SpotifyEpisode?>? = null,
    val next: String? = null
)
private data class PlaylistsResponse(
    val items: List<SpotifyPlaylist?>? = null,
    val next: String? = null
)
private data class PlaylistItemsResponse(
    val items: List<PlaylistTrackWrapper?>? = null,
    val next: String? = null,
    val total: Int = 0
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
    companion object {
        /** Fetch every track for playlists up to this size; larger ones are sampled. */
        private const val FULL_FETCH_LIMIT = 600
        private const val SAMPLE_PAGES = 5
        private const val PAGE = 100
    }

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

    /** All followed shows, following `next` pages (L4: was capped at 50). */
    suspend fun getSavedShows(maxShows: Int = 500): Result<List<SpotifyShow>> = runCatching {
        val out = mutableListOf<SpotifyShow>()
        var url: String? = "https://api.spotify.com/v1/me/shows?limit=50"
        while (url != null && out.size < maxShows) {
            val page = gson.fromJson(getJson(url).getOrThrow(), SavedShowsResponse::class.java)
            page.items.orEmpty().mapNotNull { it?.show }.filter { it.id.isNotBlank() }.forEach { out.add(it) }
            url = page.next
        }
        out
    }

    /** Newest-first episodes, following `next` pages up to [maxEpisodes] (L4: was 40). */
    suspend fun getShowEpisodes(showId: String, maxEpisodes: Int = 100): Result<List<SpotifyEpisode>> = runCatching {
        val all = mutableListOf<SpotifyEpisode>()
        var url: String? = "https://api.spotify.com/v1/shows/$showId/episodes?limit=50&market=from_token"
        while (url != null && all.size < maxEpisodes) {
            val page = gson.fromJson(getJson(url).getOrThrow(), EpisodesResponse::class.java)
            page.items.orEmpty().filterNotNull().filter { it.uri.isNotBlank() }.forEach { all.add(it) }
            url = page.next
        }
        val playable = all.filter { ep -> !ep.isLockedOrSubscriberOnly }
        playable.ifEmpty { all }
    }

    /** All of the user's playlists, following `next` pages (L4: was capped at 50). */
    suspend fun getUserPlaylists(maxPlaylists: Int = 500): Result<List<SpotifyPlaylist>> = runCatching {
        val out = mutableListOf<SpotifyPlaylist>()
        var url: String? = "https://api.spotify.com/v1/me/playlists?limit=50"
        while (url != null && out.size < maxPlaylists) {
            val page = gson.fromJson(getJson(url).getOrThrow(), PlaylistsResponse::class.java)
            page.items.orEmpty().filterNotNull().filter { it.id.isNotBlank() }.forEach { out.add(it) }
            url = page.next
        }
        out
    }

    /**
     * Tracks to shuffle from. Playlists up to [FULL_FETCH_LIMIT] tracks are fetched whole; larger
     * ones get [SAMPLE_PAGES] random 100-track pages from across the whole playlist, so breaks
     * no longer only ever draw from the first 250 songs (L4).
     */
    suspend fun getPlaylistTracks(playlistId: String): Result<List<SpotifyTrack>> =
        withContext(Dispatchers.IO) {
            runCatching {
                val base = "https://api.spotify.com/v1/playlists/$playlistId/items?limit=$PAGE&additional_types=track"
                val first = fetchItemsPage("$base&offset=0")
                val collected = first.tracks.toMutableList()
                val total = first.total

                if (total <= FULL_FETCH_LIMIT) {
                    var next = first.next
                    while (next != null) {
                        val page = fetchItemsPage(next)
                        collected += page.tracks
                        next = page.next
                    }
                } else {
                    val pageCount = (total + PAGE - 1) / PAGE
                    (1 until pageCount).shuffled().take(SAMPLE_PAGES - 1).forEach { pageIdx ->
                        collected += fetchItemsPage("$base&offset=${pageIdx * PAGE}").tracks
                    }
                }
                collected.distinctBy { it.uri }
            }
        }

    private data class ItemsPage(val tracks: List<SpotifyTrack>, val next: String?, val total: Int)

    private suspend fun fetchItemsPage(url: String): ItemsPage {
        val parsed = gson.fromJson(getJson(url).getOrThrow(), PlaylistItemsResponse::class.java)
        val tracks = parsed.items.orEmpty().mapNotNull { it?.resolvedTrack }
            .filter { !it.isLocal && !it.uri.isNullOrBlank() && it.uri.startsWith("spotify:track:") }
        return ItemsPage(tracks, parsed.next, parsed.total)
    }
}
