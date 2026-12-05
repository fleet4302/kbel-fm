package com.kuntradio.app.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material.icons.rounded.Link
import androidx.compose.material.icons.rounded.Logout
import androidx.compose.material.icons.rounded.SettingsInputAntenna
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.kuntradio.app.spotify.AuthState
import com.kuntradio.app.spotify.RemoteConnectionState
import com.kuntradio.app.spotify.SpotifyAuthManager
import com.kuntradio.app.ui.theme.RadioTokens
import com.kuntradio.app.update.UpdateUiState
import com.kuntradio.app.util.CrashReporter
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.ui.platform.LocalContext

@Composable
fun ConnectScreen(
    authState: AuthState,
    remoteState: RemoteConnectionState,
    updateState: UpdateUiState,
    selectedTheme: String,
    sha1Fingerprint: String,
    onSaveClientId: (String) -> Unit,
    onStartLogin: () -> Unit,
    onLogout: () -> Unit,
    onReconnectRemote: () -> Unit,
    onSaveGithubRepo: (String) -> Unit,
    onCheckForUpdate: () -> Unit,
    onInstallUpdate: () -> Unit,
    onSelectTheme: (String) -> Unit,
    onCopied: (String) -> Unit,
    modifier: Modifier = Modifier
) {
    var clientIdInput by remember(authState.clientId) { mutableStateOf(authState.clientId) }
    var repoInput by remember(updateState.githubRepo) { mutableStateOf(updateState.githubRepo) }
    val clipboard = LocalClipboardManager.current

    Column(
        modifier = modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 20.dp, vertical = 16.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        Column {
            Text(
                text = "SIGNAL & SPOTIFY",
                style = MaterialTheme.typography.headlineSmall,
                color = RadioTokens.CreamInk,
                fontWeight = FontWeight.Black
            )
            Text(
                text = "CONNECT YOUR PREMIUM ACCOUNT",
                style = MaterialTheme.typography.labelSmall,
                color = RadioTokens.ParchmentMuted
            )
        }

        // Connection Status Card
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(14.dp))
                .background(RadioTokens.PanelWalnut)
                .border(1.dp, RadioTokens.HairlineBrass, RoundedCornerShape(14.dp))
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                Icon(
                    imageVector = if (authState.isLoggedIn) Icons.Rounded.CheckCircle else Icons.Rounded.SettingsInputAntenna,
                    contentDescription = null,
                    tint = if (authState.isLoggedIn) RadioTokens.PhosphorMint else RadioTokens.NixieAmber,
                    modifier = Modifier.size(24.dp)
                )
                Column {
                    Text(
                        text = if (authState.isLoggedIn) {
                            "Signed in as ${authState.displayName ?: "Spotify User"}"
                        } else {
                            "Not connected to Spotify"
                        },
                        style = MaterialTheme.typography.titleMedium,
                        color = RadioTokens.CreamInk
                    )
                    val remoteText = when (remoteState) {
                        is RemoteConnectionState.Connected -> "Spotify App Remote: LOCKED"
                        is RemoteConnectionState.Connecting -> "Spotify App Remote: CONNECTING…"
                        is RemoteConnectionState.Error -> "App Remote: ${remoteState.message}"
                        RemoteConnectionState.Disconnected -> "Spotify App Remote: STANDBY"
                    }
                    Text(
                        text = remoteText,
                        style = MaterialTheme.typography.labelSmall,
                        color = if (remoteState is RemoteConnectionState.Connected) {
                            RadioTokens.PhosphorMint
                        } else {
                            RadioTokens.ParchmentMuted
                        }
                    )
                }
            }

            if (authState.isLoggedIn) {
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    OutlinedButton(
                        onClick = onReconnectRemote,
                        modifier = Modifier.weight(1f),
                        shape = RoundedCornerShape(10.dp)
                    ) {
                        Icon(Icons.Rounded.Link, contentDescription = null, modifier = Modifier.size(18.dp))
                        Spacer(Modifier.width(6.dp))
                        Text("TEST REMOTE", style = MaterialTheme.typography.labelMedium)
                    }
                    OutlinedButton(
                        onClick = onLogout,
                        modifier = Modifier.weight(1f),
                        shape = RoundedCornerShape(10.dp)
                    ) {
                        Icon(Icons.Rounded.Logout, contentDescription = null, modifier = Modifier.size(18.dp))
                        Spacer(Modifier.width(6.dp))
                        Text("SIGN OUT", style = MaterialTheme.typography.labelMedium)
                    }
                }
            }
        }

        // Client ID Input & Sign-in
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(14.dp))
                .background(RadioTokens.DeckCharcoal)
                .border(1.dp, RadioTokens.HairlineBrass, RoundedCornerShape(14.dp))
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Text(
                text = "SPOTIFY DEVELOPER CLIENT ID",
                style = MaterialTheme.typography.labelMedium,
                color = RadioTokens.NixieAmber
            )
            OutlinedTextField(
                value = clientIdInput,
                onValueChange = {
                    clientIdInput = it
                    onSaveClientId(it)
                },
                label = { Text("Paste Client ID from Spotify Dashboard") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth()
            )

            if (!authState.error.isNullOrBlank()) {
                Text(
                    text = authState.error,
                    style = MaterialTheme.typography.bodyMedium,
                    color = RadioTokens.OnAirCrimson
                )
            }

            Button(
                onClick = {
                    onSaveClientId(clientIdInput)
                    onStartLogin()
                },
                enabled = clientIdInput.isNotBlank(),
                modifier = Modifier
                    .fillMaxWidth()
                    .height(52.dp),
                shape = RoundedCornerShape(12.dp),
                colors = ButtonDefaults.buttonColors(
                    containerColor = RadioTokens.PhosphorMint,
                    contentColor = RadioTokens.ChassisObsidian
                )
            ) {
                Text(
                    text = if (authState.isLoggedIn) "RE-AUTHORIZE SPOTIFY" else "CONNECT SPOTIFY ACCOUNT",
                    style = MaterialTheme.typography.labelMedium
                )
            }
        }

        // Dashboard Copy Helper
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(14.dp))
                .background(RadioTokens.DeckCharcoal)
                .border(1.dp, RadioTokens.HairlineBrass, RoundedCornerShape(14.dp))
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Text(
                text = "SPOTIFY DASHBOARD VALUES",
                style = MaterialTheme.typography.labelMedium,
                color = RadioTokens.ParchmentMuted
            )
            Text(
                text = "Paste these into developer.spotify.com/dashboard -> Your App -> Settings (check Web API + Android):",
                style = MaterialTheme.typography.bodyMedium,
                color = RadioTokens.ParchmentMuted
            )

            CopyableValueRow(
                label = "REDIRECT URI",
                value = SpotifyAuthManager.REDIRECT_URI,
                onCopy = {
                    clipboard.setText(AnnotatedString(SpotifyAuthManager.REDIRECT_URI))
                    onCopied("Redirect URI copied")
                }
            )
            CopyableValueRow(
                label = "ANDROID PACKAGE NAME",
                value = "com.kuntradio.app",
                onCopy = {
                    clipboard.setText(AnnotatedString("com.kuntradio.app"))
                    onCopied("Package name copied")
                }
            )
            CopyableValueRow(
                label = "SHA-1 FINGERPRINT",
                value = sha1Fingerprint,
                onCopy = {
                    clipboard.setText(AnnotatedString(sha1Fingerprint))
                    onCopied("SHA-1 copied")
                }
            )
        }

        // Theme Switcher Card
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(14.dp))
                .background(RadioTokens.DeckCharcoal)
                .border(1.dp, RadioTokens.HairlineBrass, RoundedCornerShape(14.dp))
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Text(
                text = "AMBIENT THEME",
                style = MaterialTheme.typography.labelMedium,
                color = RadioTokens.NixieAmber
            )
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                val themes = listOf(
                    "forest" to "PNW Forest",
                    "studio" to "70s Studio",
                    "midnight" to "Midnight"
                )
                themes.forEach { (id, label) ->
                    val active = selectedTheme == id
                    OutlinedButton(
                        onClick = { onSelectTheme(id) },
                        modifier = Modifier.weight(1f),
                        shape = RoundedCornerShape(10.dp),
                        colors = ButtonDefaults.outlinedButtonColors(
                            containerColor = if (active) RadioTokens.NixieAmber.copy(alpha = 0.2f) else RadioTokens.ChassisObsidian,
                            contentColor = if (active) RadioTokens.TubeAmberBright else RadioTokens.CreamInk
                        )
                    ) {
                        Text(label, style = MaterialTheme.typography.labelSmall, maxLines = 1)
                    }
                }
            }
        }

        // GitHub 1-Tap Auto-Updater Card
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(14.dp))
                .background(RadioTokens.DeckCharcoal)
                .border(1.dp, RadioTokens.HairlineBrass, RoundedCornerShape(14.dp))
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    text = "APP UPDATES (GITHUB)",
                    style = MaterialTheme.typography.labelMedium,
                    color = RadioTokens.PhosphorMint
                )
                Text(
                    text = "v${updateState.currentVersion}",
                    style = MaterialTheme.typography.labelSmall,
                    color = RadioTokens.ParchmentMuted
                )
            }

            OutlinedTextField(
                value = repoInput,
                onValueChange = {
                    repoInput = it
                    onSaveGithubRepo(it)
                },
                label = { Text("GitHub Repo (owner/repo)") },
                placeholder = { Text("username/kunt-fm") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth()
            )

            if (!updateState.statusText.isNullOrBlank()) {
                Text(
                    text = updateState.statusText,
                    style = MaterialTheme.typography.bodyMedium,
                    color = if (updateState.hasUpdate) RadioTokens.PhosphorMint else RadioTokens.ParchmentMuted
                )
            }

            if (updateState.isDownloading) {
                LinearProgressIndicator(
                    progress = { updateState.downloadProgress },
                    modifier = Modifier.fillMaxWidth(),
                    color = RadioTokens.PhosphorMint
                )
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                OutlinedButton(
                    onClick = {
                        onSaveGithubRepo(repoInput)
                        onCheckForUpdate()
                    },
                    enabled = !updateState.isChecking && !updateState.isDownloading,
                    modifier = Modifier.weight(1f),
                    shape = RoundedCornerShape(10.dp)
                ) {
                    Text(if (updateState.isChecking) "Checking…" else "Check for Update")
                }

                if (updateState.hasUpdate) {
                    Button(
                        onClick = onInstallUpdate,
                        enabled = !updateState.isDownloading,
                        modifier = Modifier.weight(1f),
                        shape = RoundedCornerShape(10.dp),
                        colors = ButtonDefaults.buttonColors(
                            containerColor = RadioTokens.PhosphorMint,
                            contentColor = RadioTokens.ChassisObsidian
                        )
                    ) {
                        Text("Install ${updateState.latestVersion}")
                    }
                }
            }
        }

        // Crash Reports & Diagnostics Card
        val localCtx = LocalContext.current
        var crashText by remember { mutableStateOf(CrashReporter.readCrashReport(localCtx)) }
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(14.dp))
                .background(RadioTokens.DeckCharcoal)
                .border(
                    1.dp,
                    if (!crashText.isNullOrBlank()) RadioTokens.OnAirCrimson.copy(alpha = 0.65f) else RadioTokens.HairlineBrass,
                    RoundedCornerShape(14.dp)
                )
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Text(
                text = if (!crashText.isNullOrBlank()) "CRASH REPORT CAPTURED" else "CRASH & DIAGNOSTIC LOGS",
                style = MaterialTheme.typography.labelMedium,
                color = if (!crashText.isNullOrBlank()) RadioTokens.OnAirCrimson else RadioTokens.ParchmentMuted
            )
            Text(
                text = if (!crashText.isNullOrBlank()) {
                    crashText!!.lines().take(6).joinToString("\n")
                } else {
                    "No crashes recorded. Tap Copy Report anytime to send live radio logs."
                },
                fontFamily = FontFamily.Monospace,
                style = MaterialTheme.typography.bodyMedium,
                color = RadioTokens.ParchmentMuted
            )
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                Button(
                    onClick = {
                        val bundle = CrashReporter.buildDiagnosticBundle(localCtx)
                        clipboard.setText(AnnotatedString(bundle))
                        onCopied("Crash & diagnostic report copied")
                    },
                    modifier = Modifier.weight(1f),
                    shape = RoundedCornerShape(10.dp),
                    colors = ButtonDefaults.buttonColors(
                        containerColor = RadioTokens.NixieAmber,
                        contentColor = RadioTokens.ChassisObsidian
                    )
                ) {
                    Text("Copy Report")
                }
                if (!crashText.isNullOrBlank()) {
                    OutlinedButton(
                        onClick = {
                            CrashReporter.clearCrashReport(localCtx)
                            crashText = null
                            onCopied("Crash report cleared")
                        },
                        shape = RoundedCornerShape(10.dp)
                    ) {
                        Text("Clear")
                    }
                }
            }
        }
    }
}

@Composable
private fun CopyableValueRow(
    label: String,
    value: String,
    onCopy: () -> Unit
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(10.dp))
            .background(RadioTokens.ChassisObsidian)
            .border(1.dp, RadioTokens.HairlineBrass, RoundedCornerShape(10.dp))
            .padding(start = 12.dp, top = 8.dp, bottom = 8.dp, end = 4.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Column(modifier = Modifier.weight(1f)) {
            Text(text = label, style = MaterialTheme.typography.labelSmall, color = RadioTokens.DimSteel)
            Text(
                text = value,
                fontFamily = FontFamily.Monospace,
                style = MaterialTheme.typography.bodyMedium,
                color = RadioTokens.CreamInk
            )
        }
        IconButton(onClick = onCopy) {
            Icon(
                imageVector = Icons.Rounded.ContentCopy,
                contentDescription = "Copy $label",
                tint = RadioTokens.NixieAmber,
                modifier = Modifier.size(20.dp)
            )
        }
    }
}
