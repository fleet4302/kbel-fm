package com.kuntradio.app.ui.screens.settings

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.EnterTransition
import androidx.compose.animation.ExitTransition
import androidx.compose.animation.core.tween
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.BugReport
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material.icons.rounded.Link
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import com.kuntradio.app.spotify.SpotifyAuthManager
import com.kuntradio.app.ui.design.Kf
import com.kuntradio.app.ui.screens.sheets.RowSeparator

/** Open 240 ms, close 160 ms; cut when system animations are off. */
internal fun expandEnter(animate: Boolean): EnterTransition =
    if (animate) fadeIn(tween(240)) + expandVertically(tween(240)) else EnterTransition.None

internal fun expandExit(animate: Boolean): ExitTransition =
    if (animate) fadeOut(tween(160)) + shrinkVertically(tween(160)) else ExitTransition.None

/**
 * Advanced's content (shown under its expand row): Spotify developer setup, release source,
 * diagnostics. Every control behaves as in the old Settings screen.
 */
@Composable
internal fun AdvancedContent(
    isLoggedIn: Boolean,
    clientIdInput: String,
    onClientIdChange: (String) -> Unit,
    onConnectOrReauthorize: () -> Unit,
    onReconnectRemote: () -> Unit,
    sha1Fingerprint: String,
    repoInput: String,
    onRepoChange: (String) -> Unit,
    crashText: String?,
    onClearCrash: () -> Unit,
    radioError: String?,
    onCopyText: (text: String, toast: String) -> Unit,
    onCopyReport: () -> Unit,
    accent: Color,
    animate: Boolean
) {
    var showDashboardValues by rememberSaveable { mutableStateOf(false) }
    var showRepoConfig by rememberSaveable { mutableStateOf(false) }

    Column(Modifier.fillMaxWidth()) {
        // --- Spotify developer ---
        OutlinedTextField(
            value = clientIdInput,
            onValueChange = onClientIdChange,
            label = { Text("Client ID", style = Kf.Type.Body15) },
            singleLine = true,
            textStyle = Kf.Type.Body15,
            colors = settingsTextFieldColors(accent),
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = Kf.Space.Margin, vertical = Kf.Space.x2)
        )
        Button(
            onClick = onConnectOrReauthorize,
            enabled = clientIdInput.isNotBlank(),
            shape = RoundedCornerShape(12.dp),
            colors = ButtonDefaults.buttonColors(
                containerColor = accent,
                contentColor = SettingsBackground,
                disabledContainerColor = Kf.Ink100.copy(alpha = 0.12f),
                disabledContentColor = Kf.Ink40
            ),
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = Kf.Space.Margin, vertical = Kf.Space.x2)
                .height(Kf.Space.Tap)
        ) {
            Text(if (isLoggedIn) "Re-authorize Spotify" else "Connect Spotify", style = Kf.Type.Body15)
        }
        if (isLoggedIn) {
            ActionRow(
                label = "Test remote",
                helper = "Reconnect to the Spotify app",
                leading = { Icon(Icons.Rounded.Link, contentDescription = null, tint = Kf.Ink64, modifier = Modifier.size(24.dp)) },
                onClick = onReconnectRemote
            )
        }
        RowSeparator()
        ExpandRow(
            label = "Dashboard credentials",
            value = "Redirect URI & SHA-1",
            expanded = showDashboardValues,
            onToggle = { showDashboardValues = !showDashboardValues },
            animate = animate
        )
        AnimatedVisibility(visible = showDashboardValues, enter = expandEnter(animate), exit = expandExit(animate)) {
            Column {
                CopyRow("Redirect URI", SpotifyAuthManager.REDIRECT_URI, accent) {
                    onCopyText(SpotifyAuthManager.REDIRECT_URI, "Redirect URI copied")
                }
                CopyRow("Package name", "com.kuntradio.app", accent) {
                    onCopyText("com.kuntradio.app", "Package name copied")
                }
                CopyRow("SHA-1 fingerprint", sha1Fingerprint, accent) {
                    onCopyText(sha1Fingerprint, "SHA-1 copied")
                }
            }
        }

        // --- Release source ---
        RowSeparator()
        ExpandRow(
            label = "Release source",
            value = repoInput.ifBlank { "Not set" },
            expanded = showRepoConfig,
            onToggle = { showRepoConfig = !showRepoConfig },
            animate = animate
        )
        AnimatedVisibility(visible = showRepoConfig, enter = expandEnter(animate), exit = expandExit(animate)) {
            OutlinedTextField(
                value = repoInput,
                onValueChange = onRepoChange,
                label = { Text("GitHub repo (owner/repo)", style = Kf.Type.Body15) },
                singleLine = true,
                textStyle = Kf.Type.Body15,
                colors = settingsTextFieldColors(accent),
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(start = Kf.Space.Margin, end = Kf.Space.Margin, bottom = Kf.Space.x3)
            )
        }

        // --- Diagnostics ---
        RowSeparator()
        val hasCrash = !crashText.isNullOrBlank()
        InfoRow(
            leading = { Icon(Icons.Rounded.BugReport, contentDescription = null, tint = if (hasCrash) Kf.Ink100 else Kf.Ink64, modifier = Modifier.size(24.dp)) },
            trailing = if (hasCrash) {
                { RowAction("Clear", Kf.Ink64, onClick = onClearCrash) }
            } else null
        ) {
            RowTexts(
                label = if (hasCrash) "Crash report captured" else "No crashes recorded",
                helper = if (hasCrash) crashText!!.lines().take(3).joinToString(" · ")
                else "Copy live radio logs anytime to share debugging details.",
                helperLines = 2
            )
        }
        InfoRow {
            RowTexts(
                label = "Last radio error",
                helper = radioError ?: "None recently",
                helperColor = if (radioError != null) Kf.Ink100 else Kf.Ink64,
                helperLines = 4
            )
        }
        ActionRow(
            label = "Copy report",
            helper = "Diagnostics and recent radio events",
            leading = { Icon(Icons.Rounded.ContentCopy, contentDescription = null, tint = Kf.Ink64, modifier = Modifier.size(24.dp)) },
            onClick = onCopyReport
        )
    }
}
