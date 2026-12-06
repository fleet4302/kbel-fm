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
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.style.TextOverflow
import com.kuntradio.app.spotify.SpotifyEpisode
import com.kuntradio.app.ui.design.formatDurationMs
import com.kuntradio.app.ui.design.Kf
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

/**
 * Episode picker. [onPick] is called with the chosen episode, then the sheet hides itself and calls
 * [onDismiss] (also called on swipe-down / scrim tap). [isLoading] shows "Loading episodes…" while
 * the list is still empty. Opens scrolled to the current episode.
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
    title: String = "Switch episode"
) {
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    val scope = rememberCoroutineScope()
    val latch = remember { PickLatch() }
    val listState = rememberLazyListState(initialFirstVisibleItemIndex = initialListIndex(episodes, currentEpisodeId) { it.id })
    // The list often arrives after the sheet opens (loading): scroll to the current episode once it does.
    var scrolledToCurrent by remember { mutableStateOf(episodes.isNotEmpty()) }
    LaunchedEffect(episodes.isNotEmpty()) {
        if (!scrolledToCurrent && episodes.isNotEmpty()) {
            scrolledToCurrent = true
            listState.scrollToItem(initialListIndex(episodes, currentEpisodeId) { it.id })
        }
    }

    KfSheet(title = title, sheetState = sheetState, onDismiss = onDismiss) {
        when {
            episodes.isEmpty() && isLoading -> SheetMessage("Loading episodes…", accent, loading = true)
            episodes.isEmpty() -> SheetMessage("No playable episodes", accent)
            else -> LazyColumn(
                state = listState,
                modifier = Modifier
                    .fillMaxWidth()
                    .weight(1f, fill = false)
                    .selectableGroup()
            ) {
                itemsIndexed(episodes, key = { _, ep -> ep.id }) { i, ep ->
                    ChoiceRow(
                        selected = ep.id == currentEpisodeId,
                        accent = accent,
                        onClick = {
                            pickThenHide(latch, scope, sheetState, onDismiss) { onPick(ep) }
                        }
                    ) {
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
                    if (i < episodes.lastIndex) RowSeparator()
                }
            }
        }
    }
}
