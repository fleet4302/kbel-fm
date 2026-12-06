package com.kuntradio.app.ui.screens

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.unit.dp
import com.kuntradio.app.spotify.AuthState
import com.kuntradio.app.spotify.RemoteConnectionState
import com.kuntradio.app.ui.design.Kf
import com.kuntradio.app.ui.screens.home.rememberAnimationsEnabled
import com.kuntradio.app.ui.screens.settings.AdvancedContent
import com.kuntradio.app.ui.screens.settings.ExpandRow
import com.kuntradio.app.ui.screens.settings.InfoRow
import com.kuntradio.app.ui.screens.settings.RowAction
import com.kuntradio.app.ui.screens.settings.RowTexts
import com.kuntradio.app.ui.screens.settings.SectionTitle
import com.kuntradio.app.ui.screens.settings.SettingsBackground
import com.kuntradio.app.ui.screens.settings.SwitchRow
import com.kuntradio.app.ui.screens.settings.ThemeGrid
import com.kuntradio.app.ui.screens.settings.acceleratedCycleFor
import com.kuntradio.app.ui.screens.settings.advancedStartsExpanded
import com.kuntradio.app.ui.screens.settings.expandEnter
import com.kuntradio.app.ui.screens.settings.expandExit
import com.kuntradio.app.ui.screens.settings.followRealTime
import com.kuntradio.app.ui.screens.settings.lastRadioError
import com.kuntradio.app.ui.screens.sheets.RowSeparator
import com.kuntradio.app.update.UpdateUiState
import com.kuntradio.app.util.CrashReporter

/**
 * Settings: Theme, Radio, Account, Advanced (collapsed; expanded on first run when no Client ID
 * is saved). Opaque screen with its own top bar; system Back is handled by MainActivity.
 */
@Composable
fun ConnectScreen(
    authState: AuthState,
    remoteState: RemoteConnectionState,
    updateState: UpdateUiState,
    selectedTheme: String,
    acceleratedCycle: Boolean,
    introFeedbackEnabled: Boolean,
    djVoiceEnabled: Boolean,
    sweepersEnabled: Boolean,
    hourlySignalEnabled: Boolean,
    /** Shown under the Radio title while the phone mutes every radio sound; null otherwise. */
    radioSoundsHint: String?,
    radioError: String?,
    sha1Fingerprint: String,
    onBack: () -> Unit,
    onSaveClientId: (String) -> Unit,
    onStartLogin: () -> Unit,
    onLogout: () -> Unit,
    onReconnectRemote: () -> Unit,
    onSaveGithubRepo: (String) -> Unit,
    onCheckForUpdate: () -> Unit,
    onInstallUpdate: () -> Unit,
    onSelectTheme: (String) -> Unit,
    onSetAcceleratedCycle: (Boolean) -> Unit,
    onSetIntroFeedbackEnabled: (Boolean) -> Unit,
    onSetDjVoiceEnabled: (Boolean) -> Unit,
    onSetSweepersEnabled: (Boolean) -> Unit,
    onSetHourlySignalEnabled: (Boolean) -> Unit,
    onCopied: (String) -> Unit,
    modifier: Modifier = Modifier
) {
    var clientIdInput by remember(authState.clientId) { mutableStateOf(authState.clientId) }
    var repoInput by remember(updateState.githubRepo) { mutableStateOf(updateState.githubRepo) }
    var advancedOpen by rememberSaveable { mutableStateOf(advancedStartsExpanded(authState.clientId)) }

    val clipboard = LocalClipboardManager.current
    val localCtx = LocalContext.current
    var crashText by remember { mutableStateOf(CrashReporter.readCrashReport(localCtx)) }
    val lastError = remember(radioError) { lastRadioError(radioError, CrashReporter.getRecentLogSnapshot()) }

    val accent = Kf.accentFor(selectedTheme, isSystemInDarkTheme())
    val animate = rememberAnimationsEnabled()
    val connectOrReauthorize = {
        onSaveClientId(clientIdInput)
        onStartLogin()
    }

    Column(
        modifier
            .fillMaxSize()
            .background(SettingsBackground)
            .imePadding()
    ) {
        // Top bar: back arrow (48 dp, its 24 dp icon's left edge at the 20 dp margin) and the title.
        Row(
            Modifier
                .fillMaxWidth()
                .heightIn(min = 56.dp)
                .padding(start = Kf.Space.x2, end = Kf.Space.x1),
            verticalAlignment = Alignment.CenterVertically
        ) {
            IconButton(onClick = onBack, modifier = Modifier.size(Kf.Space.Tap)) {
                Icon(Icons.AutoMirrored.Rounded.ArrowBack, contentDescription = "Close Settings", tint = Kf.Ink100)
            }
            Spacer(Modifier.width(Kf.Space.x1))
            Text("Settings", style = Kf.Type.Title21, color = Kf.Ink100, modifier = Modifier.semantics { heading() })
        }

        Column(
            Modifier
                .weight(1f)
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(bottom = Kf.Space.x6 + Kf.Space.x2)
        ) {
            // 1. THEME
            SectionTitle("Theme")
            ThemeGrid(selectedTheme = selectedTheme, accent = accent, onSelectTheme = onSelectTheme)
            Spacer(Modifier.height(Kf.Space.x2))
            val follow = followRealTime(acceleratedCycle)
            SwitchRow(
                label = "Follow the real time of day",
                helper = if (follow) "Synced to your phone's clock" else "A full day and night every 3 min",
                checked = follow,
                accent = accent,
                onCheckedChange = { onSetAcceleratedCycle(acceleratedCycleFor(it)) }
            )

            // 2. RADIO
            SectionTitle("Radio")
            if (radioSoundsHint != null) {
                Text(
                    radioSoundsHint,
                    style = Kf.Type.Label13,
                    color = Kf.Ink64,
                    modifier = Modifier.padding(start = Kf.Space.Margin, end = Kf.Space.Margin, bottom = Kf.Space.x2)
                )
            }
            SwitchRow("DJ voice", "A short voice between programmes", djVoiceEnabled, accent, onSetDjVoiceEnabled)
            RowSeparator()
            SwitchRow("Sweepers and static", "Jingles and tuning noise", sweepersEnabled, accent, onSetSweepersEnabled)
            RowSeparator()
            SwitchRow("Hourly time signal", "Pips at the top of the hour", hourlySignalEnabled, accent, onSetHourlySignalEnabled)
            RowSeparator()
            SwitchRow("Startup sound and vibration", "Hiss and ticks at startup", introFeedbackEnabled, accent, onSetIntroFeedbackEnabled)

            // 3. ACCOUNT
            SectionTitle("Account")
            InfoRow(
                leading = {
                    Box(
                        Modifier
                            .size(10.dp)
                            .clip(CircleShape)
                            .background(if (authState.isLoggedIn) accent else Kf.Ink40)
                    )
                },
                trailing = {
                    if (authState.isLoggedIn) {
                        RowAction("Sign out", Kf.OnAirRed, onClick = onLogout)
                    } else {
                        RowAction("Connect", accent, enabled = clientIdInput.isNotBlank(), onClick = connectOrReauthorize)
                    }
                }
            ) {
                RowTexts(
                    label = if (authState.isLoggedIn) authState.displayName ?: "Connected account" else "Not connected",
                    helper = remoteText(remoteState),
                    helperColor = if (remoteState is RemoteConnectionState.Connected) accent else Kf.Ink64,
                    helperLines = 2
                )
                if (!authState.isLoggedIn && clientIdInput.isBlank()) {
                    Text("Add a Client ID under Advanced to connect", style = Kf.Type.Label13, color = Kf.Ink64)
                }
                if (!authState.error.isNullOrBlank()) {
                    Text(authState.error, style = Kf.Type.Label13, color = Kf.Ink100)
                }
            }
            RowSeparator()
            InfoRow(
                trailing = {
                    if (updateState.hasUpdate) {
                        RowAction(
                            text = if (updateState.isDownloading) "Installing…" else "Install",
                            color = accent,
                            enabled = !updateState.isDownloading,
                            onClick = onInstallUpdate
                        )
                    } else {
                        RowAction(
                            text = if (updateState.isChecking) "Checking…" else "Check for update",
                            color = Kf.Ink100,
                            enabled = !updateState.isChecking && !updateState.isDownloading,
                            onClick = {
                                onSaveGithubRepo(repoInput)
                                onCheckForUpdate()
                            }
                        )
                    }
                }
            ) {
                RowTexts(
                    label = if (updateState.hasUpdate) "Update ${updateState.latestVersion} available"
                    else "App version v${updateState.currentVersion}",
                    helper = updateState.statusText ?: updateState.githubRepo.ifBlank { "GitHub Releases" },
                    helperColor = if (updateState.hasUpdate) accent else Kf.Ink64,
                    helperLines = 2
                )
            }
            if (updateState.isDownloading) {
                LinearProgressIndicator(
                    progress = { updateState.downloadProgress },
                    color = accent,
                    trackColor = Kf.Ink100.copy(alpha = 0.12f),
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(start = Kf.Space.Margin, end = Kf.Space.Margin, bottom = Kf.Space.x3)
                        .height(4.dp)
                        .clip(CircleShape)
                )
            }

            // 4. ADVANCED (collapsed unless first run)
            RowSeparator()
            ExpandRow(
                label = "Advanced",
                labelColor = Kf.Ink64,
                expanded = advancedOpen,
                onToggle = { advancedOpen = !advancedOpen },
                animate = animate
            )
            AnimatedVisibility(visible = advancedOpen, enter = expandEnter(animate), exit = expandExit(animate)) {
                AdvancedContent(
                    isLoggedIn = authState.isLoggedIn,
                    clientIdInput = clientIdInput,
                    onClientIdChange = {
                        clientIdInput = it
                        onSaveClientId(it)
                    },
                    onConnectOrReauthorize = connectOrReauthorize,
                    onReconnectRemote = onReconnectRemote,
                    sha1Fingerprint = sha1Fingerprint,
                    repoInput = repoInput,
                    onRepoChange = {
                        repoInput = it
                        onSaveGithubRepo(it)
                    },
                    crashText = crashText,
                    onClearCrash = {
                        CrashReporter.clearCrashReport(localCtx)
                        crashText = null
                        onCopied("Crash report cleared")
                    },
                    radioError = lastError,
                    onCopyText = { text, toast ->
                        clipboard.setText(AnnotatedString(text))
                        onCopied(toast)
                    },
                    onCopyReport = {
                        clipboard.setText(AnnotatedString(CrashReporter.buildDiagnosticBundle(localCtx)))
                        onCopied("Diagnostics copied")
                    },
                    accent = accent,
                    animate = animate
                )
            }
        }
    }
}

private fun remoteText(remoteState: RemoteConnectionState): String = when (remoteState) {
    is RemoteConnectionState.Connected -> "Spotify App Remote locked"
    is RemoteConnectionState.Connecting -> "Connecting to Spotify app…"
    is RemoteConnectionState.Error -> remoteState.message
    RemoteConnectionState.Disconnected -> "App Remote on standby"
}
