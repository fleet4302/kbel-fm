package com.kuntradio.app.ui.screens.sheets

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.KeyboardArrowRight
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextOverflow
import com.kuntradio.app.ui.design.Kf
import kotlinx.coroutines.launch

/**
 * Station options for one show (long-press on the centre cover): Episode, Playlist and Pacing rows
 * open the existing sheets for that show; "Tune in" tunes it with these choices. Same surface,
 * rows and type as the other sheets.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun StationOptionsSheet(
    showName: String,
    episodeLine: String,
    playlistLine: String,
    pacingLine: String,
    accent: Color,
    onEpisode: () -> Unit,
    onPlaylist: () -> Unit,
    onPacing: () -> Unit,
    onTuneIn: () -> Unit,
    onDismiss: () -> Unit
) {
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    val scope = rememberCoroutineScope()
    val latch = remember { PickLatch() }
    // Hide with the sheet's own animation, then hand over (one action only, like a pick).
    val then: (() -> Unit) -> () -> Unit = { action ->
        { latch.pick { scope.launch { sheetState.hide() }.invokeOnCompletion { action() } } }
    }

    KfSheet(title = showName, sheetState = sheetState, onDismiss = onDismiss) {
        OptionRow("Episode", episodeLine, then(onEpisode))
        RowSeparator()
        OptionRow("Playlist", playlistLine, then(onPlaylist))
        RowSeparator()
        OptionRow("Pacing", pacingLine, then(onPacing))
        Spacer(Modifier.height(Kf.Space.x4))
        // Accent fill with dark content, like the player's play button.
        Button(
            onClick = then(onTuneIn),
            shape = CircleShape,
            colors = ButtonDefaults.buttonColors(containerColor = accent, contentColor = PrimaryContent),
            contentPadding = PaddingValues(horizontal = Kf.Space.x6),
            modifier = Modifier
                .padding(horizontal = Kf.Space.Margin)
                .fillMaxWidth()
                .heightIn(min = Kf.Space.Tap)
        ) {
            Text("Tune in", style = Kf.Type.Label13, color = PrimaryContent)
        }
    }
}

private val PrimaryContent = Color(0xFF0B0B0C)

/** A navigation row: label over its current value, a chevron, at least 56 dp. */
@Composable
internal fun OptionRow(label: String, value: String, onClick: () -> Unit) {
    Row(
        Modifier
            .fillMaxWidth()
            .heightIn(min = RowMinHeight)
            .clickable(role = Role.Button, onClick = onClick)
            .padding(horizontal = Kf.Space.Margin, vertical = Kf.Space.x2),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(Kf.Space.x1 / 2)) {
            Text(label, style = Kf.Type.Body15, color = Kf.Ink100, maxLines = 1)
            Text(value, style = Kf.Type.Caption12, color = Kf.Ink64, maxLines = 2, overflow = TextOverflow.Ellipsis)
        }
        Icon(
            Icons.AutoMirrored.Rounded.KeyboardArrowRight,
            contentDescription = null,
            tint = Kf.Ink40,
            modifier = Modifier.size(Kf.Space.x6)
        )
    }
}
