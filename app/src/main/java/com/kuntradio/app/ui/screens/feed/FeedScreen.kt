package com.kuntradio.app.ui.screens.feed

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.kuntradio.app.data.NewEpisode
import com.kuntradio.app.ui.design.Kf
import com.kuntradio.app.ui.screens.home.CoverArt
import java.time.LocalDate

/** Feed copy (Global Constraints / brief). */
internal const val FEED_TITLE = "New episodes"
internal const val FEED_EMPTY = "Nothing new in the last two weeks"
private const val NEW_TAG = "NEW"
private const val NEW_TAG_DESCRIPTION = "New episode"

private val FeedBackground = Color(0xFF0D0F13)
private val RowDivider = Color.White.copy(alpha = 0.08f)
private val ArtSize = 56.dp
private val ArtShape = RoundedCornerShape(8.dp)

/**
 * The full-screen "New episodes" feed: [items] (newest first, heard ones included) under friendly
 * date headers. A row shows a "NEW" tag while its episode is unheard; tapping it calls [onPick].
 * The caller supplies the opaque backdrop, Back handling and the touch-eater (see AppRoot).
 */
@Composable
fun FeedScreen(
    items: List<NewEpisode>,
    accent: Color,
    onPick: (NewEpisode) -> Unit,
    onBack: () -> Unit,
    modifier: Modifier = Modifier
) {
    val today = remember { LocalDate.now() }
    val sections = remember(items, today) { feedSections(items, today) }
    // Opaque edge to edge (status and navigation bars included), content inside the insets.
    Column(
        modifier
            .fillMaxSize()
            .background(FeedBackground)
            .statusBarsPadding()
            .navigationBarsPadding()
    ) {
        // Top bar as in Settings: 48 dp back arrow, then the title.
        Row(
            Modifier
                .fillMaxWidth()
                .heightIn(min = 56.dp)
                .padding(start = Kf.Space.x2, end = Kf.Space.x1),
            verticalAlignment = Alignment.CenterVertically
        ) {
            IconButton(onClick = onBack, modifier = Modifier.size(Kf.Space.Tap)) {
                Icon(Icons.AutoMirrored.Rounded.ArrowBack, contentDescription = "Close new episodes", tint = Kf.Ink100)
            }
            Spacer(Modifier.width(Kf.Space.x1))
            Text(FEED_TITLE, style = Kf.Type.Title21, color = Kf.Ink100, modifier = Modifier.semantics { heading() })
        }
        if (sections.isEmpty()) {
            Box(
                Modifier
                    .weight(1f)
                    .fillMaxWidth()
                    .padding(horizontal = Kf.Space.Margin),
                contentAlignment = Alignment.Center
            ) {
                Text(FEED_EMPTY, style = Kf.Type.Body15, color = Kf.Ink64, textAlign = TextAlign.Center)
            }
        } else {
            LazyColumn(
                Modifier
                    .weight(1f)
                    .fillMaxWidth(),
                contentPadding = PaddingValues(bottom = Kf.Space.x6)
            ) {
                for ((header, rows) in sections) {
                    item(key = "h:$header") {
                        Text(
                            header,
                            style = Kf.Type.Label13,
                            color = Kf.Ink64,
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(start = Kf.Space.Margin, end = Kf.Space.Margin, top = Kf.Space.x5, bottom = Kf.Space.x2)
                                .semantics { heading() }
                        )
                    }
                    items(rows, key = { it.episodeId }) { item ->
                        FeedRow(item, accent) { onPick(item) }
                        HorizontalDivider(thickness = 1.dp, color = RowDivider, modifier = Modifier.padding(start = Kf.Space.Margin))
                    }
                }
            }
        }
    }
}

@Composable
private fun FeedRow(item: NewEpisode, accent: Color, onClick: () -> Unit) {
    Row(
        Modifier
            .fillMaxWidth()
            .heightIn(min = 72.dp)
            .clickable(onClickLabel = "Choose a playlist", onClick = onClick)
            .padding(horizontal = Kf.Space.Margin, vertical = Kf.Space.x2),
        verticalAlignment = Alignment.CenterVertically
    ) {
        CoverArt(item.imageUrl, Modifier.size(ArtSize).clip(ArtShape))
        Spacer(Modifier.width(Kf.Space.x3))
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            if (!item.heard) {
                Text(
                    NEW_TAG,
                    style = Kf.Type.Caption12,
                    color = accent,
                    modifier = Modifier.semantics { contentDescription = NEW_TAG_DESCRIPTION }
                )
            }
            Text(
                item.episodeName,
                style = Kf.Type.Body15,
                color = Kf.Ink100,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis
            )
            Text(
                feedRowMeta(item),
                style = Kf.Type.Caption12,
                color = Kf.Ink64,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
        }
    }
}
