package com.kuntradio.app.ui.screens

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.Logout
import androidx.compose.material.icons.rounded.BugReport
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material.icons.rounded.ExpandLess
import androidx.compose.material.icons.rounded.ExpandMore
import androidx.compose.material.icons.rounded.Link
import androidx.compose.material.icons.rounded.SystemUpdate
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.kuntradio.app.spotify.AuthState
import com.kuntradio.app.spotify.RemoteConnectionState
import com.kuntradio.app.spotify.SpotifyAuthManager
import com.kuntradio.app.ui.theme.PlusJakartaSans
import com.kuntradio.app.ui.theme.RadioTokens
import com.kuntradio.app.update.UpdateUiState
import com.kuntradio.app.util.CrashReporter

// Calm 3-step dark surface ladder with concentric radii (16dp outer, 10dp inner)
private val GroupBg = Color(0xFF131715)
private val InnerBg = Color(0xFF1B211D)
private val GroupBorder = Color(0x18F5F2EB)
private val DividerLine = Color(0x12F5F2EB)
private val InkPrimary = Color(0xFFF5F2EB)
private val InkMuted = Color(0xFF9AA59D)
private val AccentGold = Color(0xFFE8A838)
private val AccentGreen = Color(0xFF4ADE80)
private val DangerRed = Color(0xFFEF4444)

@Composable
fun ConnectScreen(
    authState: AuthState,
    remoteState: RemoteConnectionState,
    updateState: UpdateUiState,
    selectedTheme: String,
    acceleratedCycle: Boolean,
    introFeedbackEnabled: Boolean,
    sha1Fingerprint: String,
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
    onCopied: (String) -> Unit,
    modifier: Modifier = Modifier
) {
    var clientIdInput by remember(authState.clientId) { mutableStateOf(authState.clientId) }
    var repoInput by remember(updateState.githubRepo) { mutableStateOf(updateState.githubRepo) }
    var showRepoConfig by remember { mutableStateOf(false) }
    var showDashboardValues by remember { mutableStateOf(false) }

    val clipboard = LocalClipboardManager.current
    val localCtx = LocalContext.current
    var crashText by remember { mutableStateOf(CrashReporter.readCrashReport(localCtx)) }

    Column(
        modifier = modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 20.dp)
            .padding(bottom = 32.dp),
        verticalArrangement = Arrangement.spacedBy(20.dp)
    ) {
        // Clean Screen Title (Mixo/iOS/Spotify restraint: one clear sentence-case title)
        Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(
                text = "Settings",
                fontFamily = PlusJakartaSans,
                fontSize = 28.sp,
                fontWeight = FontWeight.Bold,
                letterSpacing = (-0.5).sp,
                color = InkPrimary
            )
            Text(
                text = "KUNT FM · v${updateState.currentVersion}",
                style = MaterialTheme.typography.bodyMedium.copy(fontFeatureSettings = "tnum"),
                color = InkMuted
            )
        }

        // 1. UPDATES (Top-most block as requested)
        SettingsGroup(title = "Updates") {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp, vertical = 14.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                Box(
                    modifier = Modifier
                        .size(38.dp)
                        .clip(RoundedCornerShape(10.dp))
                        .background(if (updateState.hasUpdate) AccentGreen.copy(alpha = 0.16f) else InnerBg),
                    contentAlignment = Alignment.Center
                ) {
                    Icon(
                        imageVector = Icons.Rounded.SystemUpdate,
                        contentDescription = null,
                        tint = if (updateState.hasUpdate) AccentGreen else InkPrimary,
                        modifier = Modifier.size(20.dp)
                    )
                }

                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = if (updateState.hasUpdate) "Update ${updateState.latestVersion} available" else "App version v${updateState.currentVersion}",
                        style = MaterialTheme.typography.titleMedium.copy(fontFeatureSettings = "tnum"),
                        color = InkPrimary
                    )
                    Text(
                        text = updateState.statusText ?: updateState.githubRepo.ifBlank { "GitHub Releases" },
                        style = MaterialTheme.typography.bodyMedium,
                        fontSize = 12.sp,
                        color = if (updateState.hasUpdate) AccentGreen else InkMuted,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis
                    )
                }

                if (updateState.hasUpdate) {
                    Button(
                        onClick = onInstallUpdate,
                        enabled = !updateState.isDownloading,
                        shape = CircleShape,
                        contentPadding = PaddingValues(horizontal = 16.dp, vertical = 8.dp),
                        colors = ButtonDefaults.buttonColors(
                            containerColor = AccentGreen,
                            contentColor = Color(0xFF07120B)
                        )
                    ) {
                        Text(
                            text = if (updateState.isDownloading) "Installing…" else "Install",
                            fontFamily = PlusJakartaSans,
                            fontWeight = FontWeight.Bold,
                            fontSize = 13.sp
                        )
                    }
                } else {
                    OutlinedButton(
                        onClick = {
                            onSaveGithubRepo(repoInput)
                            onCheckForUpdate()
                        },
                        enabled = !updateState.isChecking && !updateState.isDownloading,
                        shape = CircleShape,
                        contentPadding = PaddingValues(horizontal = 14.dp, vertical = 8.dp)
                    ) {
                        Text(
                            text = if (updateState.isChecking) "Checking…" else "Check",
                            fontFamily = PlusJakartaSans,
                            fontWeight = FontWeight.SemiBold,
                            fontSize = 13.sp,
                            color = InkPrimary
                        )
                    }
                }
            }

            if (updateState.isDownloading) {
                LinearProgressIndicator(
                    progress = { updateState.downloadProgress },
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 16.dp)
                        .padding(bottom = 12.dp)
                        .height(4.dp)
                        .clip(CircleShape),
                    color = AccentGreen,
                    trackColor = InnerBg
                )
            }

            HorizontalDivider(color = DividerLine)

            // Quiet collapsible repo config row
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clickable { showRepoConfig = !showRepoConfig }
                    .padding(horizontal = 16.dp, vertical = 12.dp),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    text = "Release source",
                    style = MaterialTheme.typography.bodyMedium,
                    color = InkMuted
                )
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(
                        text = repoInput.ifBlank { "Not set" },
                        style = MaterialTheme.typography.bodyMedium,
                        fontSize = 13.sp,
                        color = InkPrimary.copy(alpha = 0.85f)
                    )
                    Spacer(Modifier.width(4.dp))
                    Icon(
                        imageVector = if (showRepoConfig) Icons.Rounded.ExpandLess else Icons.Rounded.ExpandMore,
                        contentDescription = null,
                        tint = InkMuted,
                        modifier = Modifier.size(18.dp)
                    )
                }
            }

            AnimatedVisibility(
                visible = showRepoConfig,
                enter = fadeIn() + expandVertically(),
                exit = fadeOut() + shrinkVertically()
            ) {
                OutlinedTextField(
                    value = repoInput,
                    onValueChange = {
                        repoInput = it
                        onSaveGithubRepo(it)
                    },
                    label = { Text("GitHub repo (owner/repo)") },
                    singleLine = true,
                    colors = settingsTextFieldColors(),
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 16.dp)
                        .padding(bottom = 14.dp)
                )
            }
        }

        // 2. SPOTIFY ACCOUNT (First Spotify box)
        SettingsGroup(title = "Spotify account") {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp, vertical = 14.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                Box(
                    modifier = Modifier
                        .size(10.dp)
                        .clip(CircleShape)
                        .background(if (authState.isLoggedIn) AccentGreen else AccentGold)
                )
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = if (authState.isLoggedIn) {
                            authState.displayName ?: "Connected account"
                        } else {
                            "Not connected"
                        },
                        style = MaterialTheme.typography.titleMedium,
                        color = InkPrimary
                    )
                    val remoteText = when (remoteState) {
                        is RemoteConnectionState.Connected -> "Spotify App Remote locked"
                        is RemoteConnectionState.Connecting -> "Connecting to Spotify app…"
                        is RemoteConnectionState.Error -> remoteState.message
                        RemoteConnectionState.Disconnected -> "App Remote on standby"
                    }
                    Text(
                        text = remoteText,
                        style = MaterialTheme.typography.bodyMedium,
                        fontSize = 12.sp,
                        color = if (remoteState is RemoteConnectionState.Connected) AccentGreen else InkMuted
                    )
                }
            }

            if (authState.isLoggedIn) {
                HorizontalDivider(color = DividerLine)
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 12.dp, vertical = 10.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    OutlinedButton(
                        onClick = onReconnectRemote,
                        modifier = Modifier
                            .weight(1f)
                            .height(44.dp),
                        shape = RoundedCornerShape(10.dp)
                    ) {
                        Icon(Icons.Rounded.Link, contentDescription = null, tint = InkPrimary, modifier = Modifier.size(17.dp))
                        Spacer(Modifier.width(6.dp))
                        Text("Test remote", fontSize = 13.sp, color = InkPrimary)
                    }
                    OutlinedButton(
                        onClick = onLogout,
                        modifier = Modifier
                            .weight(1f)
                            .height(44.dp),
                        shape = RoundedCornerShape(10.dp)
                    ) {
                        Icon(Icons.AutoMirrored.Rounded.Logout, contentDescription = null, tint = DangerRed, modifier = Modifier.size(17.dp))
                        Spacer(Modifier.width(6.dp))
                        Text("Sign out", fontSize = 13.sp, color = DangerRed)
                    }
                }
            }
        }

        // 3. SPOTIFY DEVELOPER SETUP (Second Spotify box)
        SettingsGroup(title = "Spotify developer") {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                OutlinedTextField(
                    value = clientIdInput,
                    onValueChange = {
                        clientIdInput = it
                        onSaveClientId(it)
                    },
                    label = { Text("Client ID") },
                    singleLine = true,
                    colors = settingsTextFieldColors(),
                    modifier = Modifier.fillMaxWidth()
                )

                if (!authState.error.isNullOrBlank()) {
                    Text(
                        text = authState.error,
                        style = MaterialTheme.typography.bodyMedium,
                        color = DangerRed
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
                        .height(48.dp),
                    shape = RoundedCornerShape(10.dp),
                    colors = ButtonDefaults.buttonColors(
                        containerColor = AccentGreen,
                        contentColor = Color(0xFF07120B)
                    )
                ) {
                    Text(
                        text = if (authState.isLoggedIn) "Re-authorize Spotify" else "Connect Spotify",
                        fontFamily = PlusJakartaSans,
                        fontWeight = FontWeight.Bold,
                        fontSize = 14.sp
                    )
                }
            }

            HorizontalDivider(color = DividerLine)

            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clickable { showDashboardValues = !showDashboardValues }
                    .padding(horizontal = 16.dp, vertical = 12.dp),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    text = "Dashboard credentials (Redirect URI & SHA-1)",
                    style = MaterialTheme.typography.bodyMedium,
                    fontSize = 13.sp,
                    color = InkMuted
                )
                Icon(
                    imageVector = if (showDashboardValues) Icons.Rounded.ExpandLess else Icons.Rounded.ExpandMore,
                    contentDescription = null,
                    tint = InkMuted,
                    modifier = Modifier.size(18.dp)
                )
            }

            AnimatedVisibility(
                visible = showDashboardValues,
                enter = fadeIn() + expandVertically(),
                exit = fadeOut() + shrinkVertically()
            ) {
                Column(modifier = Modifier.padding(bottom = 8.dp)) {
                    HorizontalDivider(color = DividerLine)
                    CopyableSettingRow("Redirect URI", SpotifyAuthManager.REDIRECT_URI) {
                        clipboard.setText(AnnotatedString(SpotifyAuthManager.REDIRECT_URI))
                        onCopied("Redirect URI copied")
                    }
                    HorizontalDivider(color = DividerLine, modifier = Modifier.padding(horizontal = 16.dp))
                    CopyableSettingRow("Package name", "com.kuntradio.app") {
                        clipboard.setText(AnnotatedString("com.kuntradio.app"))
                        onCopied("Package name copied")
                    }
                    HorizontalDivider(color = DividerLine, modifier = Modifier.padding(horizontal = 16.dp))
                    CopyableSettingRow("SHA-1 fingerprint", sha1Fingerprint) {
                        clipboard.setText(AnnotatedString(sha1Fingerprint))
                        onCopied("SHA-1 copied")
                    }
                }
            }
        }

        // 4. THEMES (2-column gallery of all 9 living 3D worlds + Day/Night cycle speed)
        SettingsGroup(title = "Themes & weather") {
            val themes = listOf(
                ThemeSwatch("forest", "PNW Forest", "Pines · Birds · Rain", listOf(Color(0xFF0E2119), Color(0xFF1F3B2B), Color(0xFFD98B43))),
                ThemeSwatch("christmas", "Christmas", "Cabins · Snow · Lights", listOf(Color(0xFF0A1628), Color(0xFF1A3A34), Color(0xFFFFC168))),
                ThemeSwatch("desert", "Desert Highway", "Mesas · Milky Way", listOf(Color(0xFF281722), Color(0xFF7D3521), Color(0xFFE8A45C))),
                ThemeSwatch("coast", "Pacific Coast", "Waves · Lighthouse", listOf(Color(0xFF0A1D2C), Color(0xFF1E4C63), Color(0xFFDDA174))),
                ThemeSwatch("aurora", "Alpine Aurora", "Peaks · Snow · Lights", listOf(Color(0xFF050E16), Color(0xFF123A36), Color(0xFF4ADE80))),
                ThemeSwatch("rooftop", "Rainy Rooftop", "Skyline · Ripples", listOf(Color(0xFF090E1A), Color(0xFF1E2D42), Color(0xFFE89B48))),
                ThemeSwatch("lounge", "70s Lounge", "Vinyl · Walnut · Glow", listOf(Color(0xFF140C08), Color(0xFF3A2314), Color(0xFFE8A438))),
                ThemeSwatch("heaven", "Heaven", "Gold Clouds · Doves", listOf(Color(0xFF3D668E), Color(0xFFB5B9B8), Color(0xFFFBE6B8))),
                ThemeSwatch("hell", "Hell", "Magma · Ember Storm", listOf(Color(0xFF0E0405), Color(0xFF4A1008), Color(0xFFFF5A1F)))
            )

            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(14.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                themes.chunked(2).forEach { pair ->
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        pair.forEach { item ->
                            val isSelected = selectedTheme == item.id
                            Column(
                                modifier = Modifier
                                    .weight(1f)
                                    .clip(RoundedCornerShape(10.dp))
                                    .background(InnerBg)
                                    .border(
                                        width = if (isSelected) 1.5.dp else 1.dp,
                                        color = if (isSelected) AccentGold else GroupBorder,
                                        shape = RoundedCornerShape(10.dp)
                                    )
                                    .clickable { onSelectTheme(item.id) }
                                    .padding(8.dp),
                                verticalArrangement = Arrangement.spacedBy(6.dp)
                            ) {
                                Box(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .height(48.dp)
                                        .clip(RoundedCornerShape(6.dp))
                                        .background(Brush.verticalGradient(item.colors)),
                                    contentAlignment = Alignment.TopEnd
                                ) {
                                    if (isSelected) {
                                        Box(
                                            modifier = Modifier
                                                .padding(5.dp)
                                                .size(18.dp)
                                                .clip(CircleShape)
                                                .background(AccentGold),
                                            contentAlignment = Alignment.Center
                                        ) {
                                            Icon(
                                                imageVector = Icons.Rounded.Check,
                                                contentDescription = "Selected",
                                                tint = Color(0xFF090D0A),
                                                modifier = Modifier.size(12.dp)
                                            )
                                        }
                                    }
                                }
                                Column(verticalArrangement = Arrangement.spacedBy(1.dp)) {
                                    Text(
                                        text = item.label,
                                        fontFamily = PlusJakartaSans,
                                        fontSize = 13.sp,
                                        fontWeight = if (isSelected) FontWeight.Bold else FontWeight.SemiBold,
                                        color = if (isSelected) InkPrimary else InkPrimary.copy(alpha = 0.85f),
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis
                                    )
                                    Text(
                                        text = item.subtitle,
                                        fontFamily = PlusJakartaSans,
                                        fontSize = 10.sp,
                                        color = InkMuted,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis
                                    )
                                }
                            }
                        }
                    }
                }
            }

            HorizontalDivider(color = DividerLine)

            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp, vertical = 12.dp),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = "Accelerated day & night cycle",
                        style = MaterialTheme.typography.titleMedium,
                        fontSize = 14.sp,
                        color = InkPrimary
                    )
                    Text(
                        text = if (acceleratedCycle) "Full 24h cycle every 3 min" else "Synced to your phone's real clock",
                        style = MaterialTheme.typography.bodyMedium,
                        fontSize = 12.sp,
                        color = InkMuted
                    )
                }
                Spacer(Modifier.width(12.dp))
                Switch(
                    checked = acceleratedCycle,
                    onCheckedChange = onSetAcceleratedCycle,
                    colors = SwitchDefaults.colors(
                        checkedThumbColor = Color(0xFF090D0A),
                        checkedTrackColor = AccentGold
                    )
                )
            }

            HorizontalDivider(color = DividerLine)

            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp, vertical = 12.dp),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = "Startup sound and vibration",
                        style = MaterialTheme.typography.titleMedium,
                        fontSize = 14.sp,
                        color = InkPrimary
                    )
                    Text(
                        text = if (introFeedbackEnabled) "Radio hiss, ticks and buzz as the logo lights up" else "Silent startup",
                        style = MaterialTheme.typography.bodyMedium,
                        fontSize = 12.sp,
                        color = InkMuted
                    )
                }
                Spacer(Modifier.width(12.dp))
                Switch(
                    checked = introFeedbackEnabled,
                    onCheckedChange = onSetIntroFeedbackEnabled,
                    colors = SwitchDefaults.colors(
                        checkedThumbColor = Color(0xFF090D0A),
                        checkedTrackColor = AccentGold
                    )
                )
            }
        }

        // 5. CRASH & DIAGNOSTICS (Bottom block as requested)
        SettingsGroup(title = "Diagnostics") {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Icon(
                        imageVector = Icons.Rounded.BugReport,
                        contentDescription = null,
                        tint = if (!crashText.isNullOrBlank()) DangerRed else InkMuted,
                        modifier = Modifier.size(20.dp)
                    )
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = if (!crashText.isNullOrBlank()) "Crash report captured" else "No crashes recorded",
                            style = MaterialTheme.typography.titleMedium,
                            color = if (!crashText.isNullOrBlank()) DangerRed else InkPrimary
                        )
                        Text(
                            text = if (!crashText.isNullOrBlank()) {
                                crashText!!.lines().take(3).joinToString(" · ")
                            } else {
                                "Copy live radio logs anytime to share debugging details."
                            },
                            style = MaterialTheme.typography.bodyMedium,
                            fontSize = 12.sp,
                            color = InkMuted,
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis
                        )
                    }
                }

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    OutlinedButton(
                        onClick = {
                            val bundle = CrashReporter.buildDiagnosticBundle(localCtx)
                            clipboard.setText(AnnotatedString(bundle))
                            onCopied("Diagnostics copied")
                        },
                        modifier = Modifier
                            .weight(1f)
                            .height(44.dp),
                        shape = RoundedCornerShape(10.dp)
                    ) {
                        Icon(Icons.Rounded.ContentCopy, contentDescription = null, tint = InkPrimary, modifier = Modifier.size(16.dp))
                        Spacer(Modifier.width(6.dp))
                        Text("Copy report", fontSize = 13.sp, color = InkPrimary)
                    }
                    if (!crashText.isNullOrBlank()) {
                        OutlinedButton(
                            onClick = {
                                CrashReporter.clearCrashReport(localCtx)
                                crashText = null
                                onCopied("Crash report cleared")
                            },
                            modifier = Modifier.height(44.dp),
                            shape = RoundedCornerShape(10.dp)
                        ) {
                            Text("Clear", fontSize = 13.sp, color = InkMuted)
                        }
                    }
                }
            }
        }
    }
}

private data class ThemeSwatch(
    val id: String,
    val label: String,
    val subtitle: String,
    val colors: List<Color>
)

@Composable
private fun SettingsGroup(
    title: String,
    content: @Composable () -> Unit
) {
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(
            text = title,
            fontFamily = PlusJakartaSans,
            fontSize = 12.sp,
            fontWeight = FontWeight.SemiBold,
            color = InkMuted,
            modifier = Modifier.padding(start = 4.dp)
        )
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(16.dp))
                .background(GroupBg)
                .border(1.dp, GroupBorder, RoundedCornerShape(16.dp))
        ) {
            content()
        }
    }
}

@Composable
private fun CopyableSettingRow(
    label: String,
    value: String,
    onCopy: () -> Unit
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clickable { onCopy() }
            .padding(start = 16.dp, end = 8.dp, top = 10.dp, bottom = 10.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Column(modifier = Modifier.weight(1f)) {
            Text(text = label, fontSize = 11.sp, color = InkMuted)
            Text(
                text = value,
                style = MaterialTheme.typography.bodyMedium.copy(fontFeatureSettings = "tnum"),
                fontSize = 13.sp,
                color = InkPrimary,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
        }
        IconButton(onClick = onCopy) {
            Icon(
                imageVector = Icons.Rounded.ContentCopy,
                contentDescription = "Copy $label",
                tint = AccentGold,
                modifier = Modifier.size(18.dp)
            )
        }
    }
}

@Composable
private fun settingsTextFieldColors() = OutlinedTextFieldDefaults.colors(
    focusedBorderColor = AccentGold,
    unfocusedBorderColor = GroupBorder,
    focusedTextColor = InkPrimary,
    unfocusedTextColor = InkPrimary,
    focusedLabelColor = AccentGold,
    unfocusedLabelColor = InkMuted
)
