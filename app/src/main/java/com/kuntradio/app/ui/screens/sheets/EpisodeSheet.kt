package com.kuntradio.app.ui.screens.sheets

import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import com.kuntradio.app.spotify.SpotifyEpisode
import com.kuntradio.app.ui.design.Kf
import com.kuntradio.app.ui.design.formatDurationMs
import com.kuntradio.app.ui.design.friendlyDate
import java.time.LocalDate

/**
 * Second line of an episode row: friendly date · length, then "Resume at 18:33" for a started
 * episode (as today) or "Played" for a finished one. A missing date is left out.
 */
internal fun episodeMetaLine(ep: SpotifyEpisode, today: LocalDate): String {
    val date = ep.safeReleaseDate.takeIf { it.isNotBlank() }?.let { friendlyDate(it, today) }
    val resume = ep.resumePoint
    val mark = when {
        resume?.fullyPlayed == true -> "Played"
        resume != null && resume.resumePositionMs > 0L -> "Resume at ${formatDurationMs(resume.resumePositionMs)}"
        else -> null
    }
    return listOfNotNull(date, formatDurationMs(ep.durationMs), mark).joinToString(" · ")
}

/** The tag on a new episode's row, and what a screen reader says for it. */
internal const val NEW_EPISODE_TAG = "NEW"
internal const val NEW_EPISODE_DESCRIPTION = "New episode"

/** New episodes ([newIds]) first, each group in its original order (stable). */
internal fun episodesNewFirst(episodes: List<SpotifyEpisode>, newIds: Set<String>): List<SpotifyEpisode> {
    if (newIds.isEmpty()) return episodes
    val (fresh, rest) = episodes.partition { it.id in newIds }
    return fresh + rest
}

/**
 * Episode picker. [onPick] is called with the chosen episode, then the sheet hides itself and calls
 * [onDismiss] (also called on swipe-down / scrim tap). [isLoading] shows "Loading episodes…" while
 * the list is still empty. Opens scrolled to the current episode. Episodes in [newEpisodeIds] are
 * listed first with a "NEW" tag.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun EpisodeSheet(
    episodes: List<SpotifyEpisode>,
    currentEpisodeId: String?,
    today: LocalDate,
    accent: Color,
    onPick: (SpotifyEpisode) -> Unit,
    onDismiss: () -> Unit,
    isLoading: Boolean = false,
    title: String = "Switch episode",
    newEpisodeIds: Set<String> = emptySet()
) {
    val listed = remember(episodes, newEpisodeIds) { episodesNewFirst(episodes, newEpisodeIds) }
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    val scope = rememberCoroutineScope()
    val latch = remember { PickLatch() }
    var query by rememberSaveable { mutableStateOf("") }
    val term = query.trim()
    val results = remember(listed, term) {
        if (term.isEmpty()) listed else listed.filter { it.safeName.contains(term, ignoreCase = true) }
    }
    val listState = rememberLazyListState(initialFirstVisibleItemIndex = initialListIndex(listed, currentEpisodeId) { it.id })
    // The list often arrives after the sheet opens (loading): scroll to the current episode once it does.
    var scrolledToCurrent by remember { mutableStateOf(listed.isNotEmpty()) }
    LaunchedEffect(listed.isNotEmpty()) {
        if (!scrolledToCurrent && listed.isNotEmpty()) {
            scrolledToCurrent = true
            listState.scrollToItem(initialListIndex(listed, currentEpisodeId) { it.id })
        }
    }

    KfSheet(accent = accent, title = title, sheetState = sheetState, onDismiss = onDismiss) {
        if (listed.isNotEmpty()) {
            LibrarySearch(query, "Search episodes", accent) { query = it }
        }
        when {
            listed.isEmpty() && isLoading -> SheetMessage("Loading episodes…", accent, loading = true)
            listed.isEmpty() -> SheetMessage("No playable episodes", accent)
            results.isEmpty() -> SheetMessage("No matching episodes", accent)
            else -> LazyColumn(
                state = if (term.isEmpty()) listState else key(term) { rememberLazyListState() },
                modifier = Modifier
                    .fillMaxWidth()
                    .weight(1f, fill = false)
                    .selectableGroup()
            ) {
                itemsIndexed(results, key = { _, ep -> ep.id }) { i, ep ->
                    ChoiceRow(
                        selected = ep.id == currentEpisodeId,
                        accent = accent,
                        onClick = {
                            pickThenHide(latch, scope, sheetState, onDismiss) { onPick(ep) }
                        }
                    ) {
                        if (ep.id in newEpisodeIds) {
                            Text(
                                text = NEW_EPISODE_TAG,
                                style = Kf.Type.Caption12,
                                color = accent,
                                modifier = Modifier.semantics { contentDescription = NEW_EPISODE_DESCRIPTION }
                            )
                        }
                        Text(
                            text = ep.safeName,
                            style = Kf.Type.Body15,
                            color = Kf.Ink100,
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis
                        )
                        Text(
                            text = episodeMetaLine(ep, today),
                            style = Kf.Type.Caption12,
                            color = Kf.Ink64,
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis
                        )
                    }
                    if (i < results.lastIndex) RowSeparator()
                }
            }
        }
    }
}
