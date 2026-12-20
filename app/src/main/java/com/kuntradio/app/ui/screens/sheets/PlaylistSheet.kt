package com.kuntradio.app.ui.screens.sheets

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.QueueMusic
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import coil.compose.AsyncImage
import coil.request.ImageRequest
import com.kuntradio.app.spotify.SpotifyPlaylist
import com.kuntradio.app.ui.design.Kf

private val PlaylistArtSize = 48.dp
private val PlaylistArtShape = RoundedCornerShape(8.dp)

/**
 * Second line of a playlist row: "42 tracks" (or "Shuffled" when the count is unknown), then
 * [callSign], the sign a NEW station would get with this playlist, when given.
 */
internal fun playlistMetaLine(pl: SpotifyPlaylist, callSign: String?): String {
    val count = if (pl.trackCount > 0) "${pl.trackCount} tracks" else "Shuffled"
    return if (callSign == null) count else "$count · $callSign"
}

/**
 * Playlist picker. [onPick] is called with the chosen playlist, then the sheet hides itself and calls
 * [onDismiss]. [callSignFor] (only for a show with no station yet) previews each row's call sign; a
 * saved station's sign is fixed, so its rows show none. The list opens scrolled to [currentPlaylistId].
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PlaylistSheet(
    playlists: List<SpotifyPlaylist>,
    currentPlaylistId: String?,
    accent: Color,
    onPick: (SpotifyPlaylist) -> Unit,
    onDismiss: () -> Unit,
    callSignFor: ((SpotifyPlaylist) -> String)? = null,
    title: String = "Pair a playlist"
) {
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    val scope = rememberCoroutineScope()
    val latch = remember { PickLatch() }
    var query by rememberSaveable { mutableStateOf("") }
    val term = query.trim()
    val results = remember(playlists, term) {
        if (term.isEmpty()) playlists else playlists.filter { it.name.contains(term, ignoreCase = true) }
    }
    val listState = rememberLazyListState(initialFirstVisibleItemIndex = initialListIndex(playlists, currentPlaylistId) { it.id })

    KfSheet(accent = accent, title = title, sheetState = sheetState, onDismiss = onDismiss) {
        if (playlists.isNotEmpty()) {
            LibrarySearch(query, "Search playlists", accent) { query = it }
        }
        if (playlists.isEmpty()) {
            SheetMessage("No playlists found", accent)
        } else if (results.isEmpty()) {
            SheetMessage("No matching playlists", accent)
        } else {
            LazyColumn(
                state = if (term.isEmpty()) listState else key(term) { rememberLazyListState() },
                modifier = Modifier
                    .fillMaxWidth()
                    .weight(1f, fill = false)
                    .selectableGroup()
            ) {
                itemsIndexed(results, key = { _, pl -> pl.id }) { i, pl ->
                    ChoiceRow(
                        selected = pl.id == currentPlaylistId,
                        accent = accent,
                        onClick = {
                            pickThenHide(latch, scope, sheetState, onDismiss) { onPick(pl) }
                        },
                        leading = { PlaylistArt(pl.imageUrl) }
                    ) {
                        Text(
                            text = pl.name,
                            style = Kf.Type.Body15,
                            color = Kf.Ink100,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                        Text(
                            text = playlistMetaLine(pl, callSignFor?.invoke(pl)),
                            style = Kf.Type.Caption12,
                            color = Kf.Ink64,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                    }
                    if (i < results.lastIndex) RowSeparator()
                }
            }
        }
    }
}

@Composable
private fun PlaylistArt(imageUrl: String?) {
    val context = LocalContext.current
    Box(
        Modifier
            .size(PlaylistArtSize)
            .clip(PlaylistArtShape)
            .background(ArtPlaceholder),
        contentAlignment = Alignment.Center
    ) {
        if (imageUrl.isNullOrBlank()) {
            Icon(Icons.AutoMirrored.Rounded.QueueMusic, contentDescription = null, tint = Kf.Ink40)
        } else {
            val request = remember(imageUrl) { ImageRequest.Builder(context).data(imageUrl).crossfade(true).build() }
            AsyncImage(
                model = request,
                contentDescription = null,
                contentScale = ContentScale.Crop,
                modifier = Modifier.fillMaxSize()
            )
        }
    }
}
