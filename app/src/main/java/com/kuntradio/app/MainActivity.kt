package com.kuntradio.app

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.media.AudioManager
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
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalView
import androidx.core.content.ContextCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.kuntradio.app.radio.RadioMode
import com.kuntradio.app.ui.AppRoot
import com.kuntradio.app.ui.KuntRadioViewModel
import com.kuntradio.app.ui.UiEvent
import com.kuntradio.app.ui.components.Ps3WaveBackground
import com.kuntradio.app.ui.intro.IntroAction
import com.kuntradio.app.ui.intro.IntroFeedback
import com.kuntradio.app.ui.intro.introActionFor
import com.kuntradio.app.ui.intro.shouldPlayIntroSound
import com.kuntradio.app.ui.screens.ConnectScreen
import com.kuntradio.app.ui.theme.KuntRadioTheme
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.withContext

class MainActivity : ComponentActivity() {
    companion object {
        /** New-episode notification deep link: the show and the episode to open. */
        const val EXTRA_SHOW_ID = "kbel.show_id"
        const val EXTRA_EPISODE_ID = "kbel.episode_id"
    }

    private val viewModel: KuntRadioViewModel by viewModels()

    private val notificationPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { /* Foreground service still functions cleanly */ }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        requestNotificationPermissionIfNeeded()
        handleSpotifyRedirectIntent(intent)
        // A recreation keeps the launch intent: only a fresh start reads its episode link
        if (savedInstanceState == null) handleEpisodeIntent(intent)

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
        handleEpisodeIntent(intent)
    }

    /** A new-episode notification's extras -> the VM (which waits for the library); then forgotten. */
    private fun handleEpisodeIntent(intent: Intent?) {
        intent ?: return
        val showId = intent.getStringExtra(EXTRA_SHOW_ID)
        val episodeId = intent.getStringExtra(EXTRA_EPISODE_ID)
        intent.removeExtra(EXTRA_SHOW_ID)
        intent.removeExtra(EXTRA_EPISODE_ID)
        // Relaunched from Recents after the process died: the old intent comes back with its extras
        if (intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY != 0) return
        if (showId.isNullOrBlank() || episodeId.isNullOrBlank()) return
        viewModel.openEpisodeLink(showId, episodeId)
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
    val introFeedbackEnabled by viewModel.introFeedbackEnabled.collectAsStateWithLifecycle()
    val sweepersEnabled by viewModel.sweepersEnabled.collectAsStateWithLifecycle()
    val newEpisodeAlerts by viewModel.newEpisodeAlerts.collectAsStateWithLifecycle()

    var showConnectOverlay by rememberSaveable { mutableStateOf(false) }
    var dialSignal by rememberSaveable { mutableIntStateOf(0) }
    var showStartupIntro by rememberSaveable { mutableStateOf(true) }
    // Saved as true once the intro has started, so a recreation even mid-intro skips it
    var introStarted by rememberSaveable { mutableStateOf(false) }
    // If the Activity is recreated after (or during) the intro, don't replay the 3D boombox (L10)
    val skipWebIntro = remember { introStarted || !showStartupIntro }
    // On a recreation the intro is over from the first frame: home UI, no tap layer, no fallback
    val introVisible = showStartupIntro && !skipWebIntro
    var introSkipSignal by remember { mutableIntStateOf(0) }
    // Set by the first intro cue: the page clock is running, so the fallback restarts shorter
    var introClockSeen by remember { mutableStateOf(false) }

    // Intro sound + haptics. Never created on recreation (the page fires no cues then) or when
    // the setting is off at start-up.
    val hapticView = LocalView.current
    val introFeedback = remember {
        if (skipWebIntro || !introFeedbackEnabled) null else IntroFeedback(context)
    }
    DisposableEffect(introFeedback) {
        onDispose { introFeedback?.release() }
    }
    val audioManager = remember { context.getSystemService(Context.AUDIO_SERVICE) as? AudioManager }

    // Centre and visible size (dp) of the flat mark in the home top bar, where the boombox shrinks onto:
    // x = 20 dp margin + 14 (centre of the 28 dp slot); y = status bar + 8 dp padding + 24 (half the
    // 48 dp bar); size = the glyph's visible 24 dp (the web intro scales the radio's longest side to it).
    val density = LocalDensity.current
    val statusBarTopDp = with(density) { WindowInsets.statusBars.getTop(density).toDp().value }
    val introLandingDp = Triple(34f, statusBarTopDp + 32f, 24f)

    LaunchedEffect(Unit) {
        introStarted = true
        if (skipWebIntro) showStartupIntro = false
    }

    // The web scene ends the intro on its "handoff" cue; this fallback covers a slow start.
    // 4500 ms from first composition if no cue ever arrives; restarted at 3500 ms by the first
    // cue (display is at 0.7 s, handoff 1.9 s later), so a late-starting intro is not cut short.
    // It ends the intro and tells the page to skip (window.skipIntro: no sound, no cues).
    LaunchedEffect(introVisible, introClockSeen) {
        if (introVisible) {
            delay(if (introClockSeen) 3500L else 4500L)
            showStartupIntro = false
            introSkipSignal += 1
            introFeedback?.stop()
        }
    }

    // Free the SoundPool about 1 s after the intro ends (the last clip has finished by then).
    // The DisposableEffect above stays as the backstop; release() is idempotent.
    LaunchedEffect(introVisible) {
        if (!introVisible && introFeedback != null) {
            delay(1000L)
            introFeedback?.release()
        }
    }

    // Backgrounded mid-intro: end the intro and silence it (no hiss over the launcher).
    // ON_STOP, not ON_PAUSE: the notification-permission dialog pauses the Activity on first run.
    LifecycleEventEffect(Lifecycle.Event.ON_STOP) {
        if (showStartupIntro && !skipWebIntro) {
            showStartupIntro = false
            introSkipSignal += 1
            introFeedback?.stop()
        }
    }

    LaunchedEffect(Unit) {
        withContext(Dispatchers.Main.immediate) {
            viewModel.events.collect { event ->
                when (event) {
                    is UiEvent.Toast -> Toast.makeText(context, event.message, Toast.LENGTH_SHORT).show()
                    UiEvent.CloseSettings -> showConnectOverlay = false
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
            systemDark = isSystemInDarkTheme(),
            handoverCount = radioState.handoverCount,
            handoverAtMs = radioState.handoverAtMs,
            dialStepSignal = dialSignal,
            modifier = Modifier.fillMaxSize(),
            skipIntro = skipWebIntro,
            onIntroCue = { cue ->
                val action = introActionFor(cue)
                // Cues after the intro ended (tap, handoff or fallback) are ignored
                // (reads the state, not the captured introVisible, so it is never a frame stale)
                if (showStartupIntro && !skipWebIntro && action != IntroAction.NONE) {
                    introClockSeen = true
                    if (action == IntroAction.END_INTRO) {
                        showStartupIntro = false
                    } else if (introFeedbackEnabled) {
                        // Haptics follow the setting alone; sound also needs ringer + idle radio
                        val soundOn = shouldPlayIntroSound(
                            enabled = introFeedbackEnabled,
                            ringerMode = audioManager?.ringerMode ?: AudioManager.RINGER_MODE_SILENT,
                            // Also true when other audio (e.g. Spotify on its own) is already playing
                            radioActive = radioState.mode == RadioMode.PODCAST || radioState.mode == RadioMode.MUSIC ||
                                audioManager?.isMusicActive == true,
                            isRecreation = skipWebIntro
                        )
                        introFeedback?.handle(action, soundOn, hapticView)
                    }
                }
            },
            introSkipSignal = introSkipSignal,
            introLandingDp = introLandingDp
        )

        // Main UI fades in cleanly as the 3D boombox flies into the top-left corner
        AnimatedVisibility(
            visible = !introVisible,
            enter = fadeIn(tween(420, easing = FastOutSlowInEasing)),
            exit = fadeOut(tween(150)),
            // M5: hidden from TalkBack while Settings covers it
            modifier = if (showConnectOverlay) Modifier.clearAndSetSemantics {} else Modifier
        ) {
            AppRoot(
                viewModel = viewModel,
                radioState = radioState,
                stations = stations,
                libraryState = libraryState,
                isLoggedIn = authState.isLoggedIn,
                selectedTheme = selectedTheme,
                onOpenSettings = { showConnectOverlay = true },
                onDialStep = { delta ->
                    dialSignal = if (delta >= 0) (dialSignal.absoluteValue() + 1) else -(dialSignal.absoluteValue() + 1)
                }
            )
        }

        // Transparent tap-to-skip layer over the 3D boombox intro (the web scene draws everything)
        if (introVisible) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .clickable(
                        interactionSource = remember { MutableInteractionSource() },
                        indication = null
                    ) {
                        showStartupIntro = false
                        introSkipSignal += 1
                        introFeedback?.stop()
                    }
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
            // M3: Back closes Settings instead of the whole app. Registered while Settings is shown,
            // so it outranks the player's Back handler when Settings was opened from the player.
            BackHandler(enabled = showConnectOverlay) { showConnectOverlay = false }
            // F3: why radio sounds are silent (ringer / media volume), read on open and on resume.
            var radioSoundsHint by remember { mutableStateOf(viewModel.currentRadioSoundsHint()) }
            LifecycleEventEffect(Lifecycle.Event.ON_RESUME) { radioSoundsHint = viewModel.currentRadioSoundsHint() }
            // M5: a layer under Settings takes every touch its own controls do not, so nothing
            // reaches the home screen / player underneath (a sibling, so Settings' own gestures are untouched).
            Box(
                Modifier
                    .fillMaxSize()
                    .pointerInput(Unit) {
                        awaitPointerEventScope {
                            while (true) awaitPointerEvent().changes.forEach { it.consume() }
                        }
                    }
            )
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    // Opaque (Settings' own #0D0F13); the screen draws its own top bar.
                    .background(Color(0xFF0D0F13))
                    .statusBarsPadding()
                    .navigationBarsPadding()
            ) {
                ConnectScreen(
                    authState = authState,
                    remoteState = remoteState,
                    updateState = updateState,
                    selectedTheme = selectedTheme,
                    acceleratedCycle = acceleratedCycle,
                    introFeedbackEnabled = introFeedbackEnabled,
                    sweepersEnabled = sweepersEnabled,
                    newEpisodeAlerts = newEpisodeAlerts,
                    radioSoundsHint = radioSoundsHint,
                    radioError = radioState.statusMessage.takeIf { radioState.mode == RadioMode.ERROR },
                    sha1Fingerprint = viewModel.sha1Fingerprint,
                    onBack = { showConnectOverlay = false },
                    onSaveClientId = viewModel::saveClientId,
                    onStartLogin = { viewModel.startSpotifyLogin(context) },
                    onLogout = viewModel::logoutSpotify,
                    onReconnectRemote = viewModel::reconnectRemote,
                    onSaveGithubRepo = viewModel::saveGithubRepo,
                    onCheckForUpdate = viewModel::checkForUpdate,
                    onInstallUpdate = { viewModel.installUpdate(context) },
                    onSelectTheme = viewModel::selectTheme,
                    onSetAcceleratedCycle = viewModel::setAcceleratedCycle,
                    onSetIntroFeedbackEnabled = viewModel::setIntroFeedbackEnabled,
                    onSetSweepersEnabled = viewModel::setSweepersEnabled,
                    onSetNewEpisodeAlerts = viewModel::setNewEpisodeAlerts,
                    onCopied = { msg -> Toast.makeText(context, msg, Toast.LENGTH_SHORT).show() }
                )
            }
        }
    }
}

private fun Int.absoluteValue(): Int = if (this < 0) -this else this
