package com.kuntradio.app

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.activity.viewModels
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.kuntradio.app.ui.KuntRadioViewModel
import com.kuntradio.app.ui.UiEvent
import com.kuntradio.app.ui.components.Ps3WaveBackground
import com.kuntradio.app.ui.screens.ConnectScreen
import com.kuntradio.app.ui.screens.XmbHomeScreen
import com.kuntradio.app.ui.theme.KuntRadioTheme
import com.kuntradio.app.ui.theme.PlusJakartaSans
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.withContext

class MainActivity : ComponentActivity() {
    private val viewModel: KuntRadioViewModel by viewModels()

    private val notificationPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { /* Foreground service still functions cleanly */ }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        requestNotificationPermissionIfNeeded()
        handleSpotifyRedirectIntent(intent)

        setContent {
            KuntRadioTheme {
                KuntRadioRoot(viewModel = viewModel)
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleSpotifyRedirectIntent(intent)
    }

    private fun handleSpotifyRedirectIntent(intent: Intent?) {
        val data = intent?.data ?: return
        if (data.scheme == "kuntradio" && data.host == "callback") {
            viewModel.handleAuthRedirect(data)
        }
    }

    private fun requestNotificationPermissionIfNeeded() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            val granted = ContextCompat.checkSelfPermission(
                this,
                Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED
            if (!granted) {
                notificationPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
            }
        }
    }
}

@Composable
private fun KuntRadioRoot(viewModel: KuntRadioViewModel) {
    val context = LocalContext.current
    val authState by viewModel.authState.collectAsStateWithLifecycle()
    val remoteState by viewModel.remoteState.collectAsStateWithLifecycle()
    val radioState by viewModel.radioState.collectAsStateWithLifecycle()
    val stations by viewModel.stations.collectAsStateWithLifecycle()
    val libraryState by viewModel.libraryState.collectAsStateWithLifecycle()
    val updateState by viewModel.updateState.collectAsStateWithLifecycle()
    val selectedTheme by viewModel.selectedTheme.collectAsStateWithLifecycle()
    val acceleratedCycle by viewModel.acceleratedCycle.collectAsStateWithLifecycle()

    var showConnectOverlay by rememberSaveable { mutableStateOf(false) }
    var dialSignal by rememberSaveable { mutableIntStateOf(0) }
    var showStartupIntro by rememberSaveable { mutableStateOf(true) }
    // If the Activity is recreated after the intro played, don't replay the 3D crest (L10)
    val skipWebIntro = remember { !showStartupIntro }

    // M3: Back closes Settings instead of the whole app
    BackHandler(enabled = showConnectOverlay) { showConnectOverlay = false }

    LaunchedEffect(showStartupIntro) {
        if (showStartupIntro) {
            delay(2550L)
            showStartupIntro = false
        }
    }

    LaunchedEffect(Unit) {
        withContext(Dispatchers.Main.immediate) {
            viewModel.events.collect { event ->
                when (event) {
                    is UiEvent.Toast -> Toast.makeText(context, event.message, Toast.LENGTH_SHORT).show()
                }
            }
        }
    }

    Box(modifier = Modifier.fillMaxSize()) {
        // Live 60fps Three.js PS3 XMB Silk-Wave WebGL Background
        Ps3WaveBackground(
            mode = radioState.mode,
            theme = selectedTheme,
            acceleratedCycle = acceleratedCycle,
            dialStepSignal = dialSignal,
            modifier = Modifier.fillMaxSize(),
            skipIntro = skipWebIntro
        )

        // Main UI fades in cleanly as the 3D crest flies into the top-left corner
        AnimatedVisibility(
            visible = !showStartupIntro,
            enter = fadeIn(tween(420, easing = FastOutSlowInEasing)),
            exit = fadeOut(tween(150))
        ) {
            XmbHomeScreen(
                radioState = radioState,
                stations = stations,
                libraryState = libraryState,
                isLoggedIn = authState.isLoggedIn,
                selectedTheme = selectedTheme,
                onDialChanged = { delta ->
                    dialSignal = if (delta >= 0) (dialSignal.absoluteValue() + 1) else -(dialSignal.absoluteValue() + 1)
                },
                onLoadEpisodes = viewModel::loadEpisodesForShow,
                onRefreshLibrary = viewModel::refreshProfileAndLibrary,
                onTuneChannel = { idx, show, ep, pl, minPod, maxPod, minS, maxS, rew, smart, start ->
                    viewModel.saveAndTuneChannel(
                        showIndex = idx,
                        show = show,
                        episode = ep,
                        playlist = pl,
                        minPodcastMin = minPod,
                        maxPodcastMin = maxPod,
                        minSongs = minS,
                        maxSongs = maxS,
                        rewindSeconds = rew,
                        useSmartChapters = smart,
                        startPlaying = start
                    )
                },
                onTogglePlayPause = viewModel::togglePlayPause,
                onSwitchNow = viewModel::switchNow,
                onSkipSong = viewModel::skipSong,
                onStop = viewModel::stopBroadcast,
                onOpenConnect = { showConnectOverlay = true }
            )
        }

        // Cinematic Letter-by-Letter Slide-Reveal Startup Overlay (synced to 3D GLB dissection)
        AnimatedVisibility(
            visible = showStartupIntro,
            enter = fadeIn(tween(180)),
            exit = fadeOut(tween(320))
        ) {
            StartupLetterRevealOverlay(
                onSkip = { showStartupIntro = false }
            )
        }

        // Smooth Spatial Settings Overlay (open 240ms ease-out, close 150ms faster per ui-taste)
        AnimatedVisibility(
            visible = showConnectOverlay,
            enter = fadeIn(tween(240, easing = FastOutSlowInEasing)) +
                slideInVertically(tween(240, easing = FastOutSlowInEasing)) { it / 18 },
            exit = fadeOut(tween(150)) +
                slideOutVertically(tween(150)) { it / 20 }
        ) {
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .background(Color(0xF50A0D0B))
                    .statusBarsPadding()
                    .navigationBarsPadding()
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 12.dp, vertical = 4.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Box(modifier = Modifier.weight(1f))
                    IconButton(onClick = { showConnectOverlay = false }) {
                        Icon(
                            imageVector = Icons.Rounded.Close,
                            contentDescription = "Close Settings",
                            tint = Color.White
                        )
                    }
                }
                ConnectScreen(
                    authState = authState,
                    remoteState = remoteState,
                    updateState = updateState,
                    selectedTheme = selectedTheme,
                    acceleratedCycle = acceleratedCycle,
                    sha1Fingerprint = viewModel.sha1Fingerprint,
                    onSaveClientId = viewModel::saveClientId,
                    onStartLogin = { viewModel.startSpotifyLogin(context) },
                    onLogout = viewModel::logoutSpotify,
                    onReconnectRemote = viewModel::reconnectRemote,
                    onSaveGithubRepo = viewModel::saveGithubRepo,
                    onCheckForUpdate = viewModel::checkForUpdate,
                    onInstallUpdate = { viewModel.installUpdate(context) },
                    onSelectTheme = viewModel::selectTheme,
                    onSetAcceleratedCycle = viewModel::setAcceleratedCycle,
                    onCopied = { msg -> Toast.makeText(context, msg, Toast.LENGTH_SHORT).show() }
                )
            }
        }
    }
}

private fun Int.absoluteValue(): Int = if (this < 0) -this else this

@Composable
private fun StartupLetterRevealOverlay(onSkip: () -> Unit) {
    val letters = listOf("K", "U", "N", "T", " ", "F", "M")
    var revealedCount by remember { mutableIntStateOf(0) }

    LaunchedEffect(Unit) {
        // Wait briefly while 3D rings dissect open to reveal the K monogram
        delay(680L)
        for (i in 1..letters.size) {
            revealedCount = i
            delay(115L)
        }
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .clickable(
                interactionSource = remember { MutableInteractionSource() },
                indication = null,
                onClick = onSkip
            ),
        contentAlignment = Alignment.Center
    ) {
        Column(
            horizontalAlignment = Alignment.CenterHorizontally,
            modifier = Modifier.padding(top = 210.dp)
        ) {
            Row(
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                letters.forEachIndexed { idx, ch ->
                    val isGold = idx >= 5
                    Box(modifier = Modifier.clipToBounds()) {
                        androidx.compose.animation.AnimatedVisibility(
                            visible = idx < revealedCount,
                            enter = slideInVertically(
                                animationSpec = tween(320, easing = FastOutSlowInEasing),
                                initialOffsetY = { it }
                            ) + fadeIn(tween(240))
                        ) {
                            Text(
                                text = ch,
                                fontFamily = PlusJakartaSans,
                                fontSize = if (ch == " ") 18.sp else 36.sp,
                                fontWeight = FontWeight.ExtraBold,
                                letterSpacing = 3.sp,
                                color = if (isGold) Color(0xFFE8A838) else Color(0xFFF5F2EB)
                            )
                        }
                    }
                }
            }
            Spacer(Modifier.height(8.dp))
            AnimatedVisibility(
                visible = revealedCount >= letters.size,
                enter = fadeIn(tween(300))
            ) {
                Text(
                    text = "Tuning your frequency…",
                    fontFamily = PlusJakartaSans,
                    fontSize = 13.sp,
                    color = Color(0xFFF5F2EB).copy(alpha = 0.65f)
                )
            }
        }
    }
}
