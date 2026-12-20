package com.kuntradio.app.radio

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.media.AudioManager
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import android.support.v4.media.MediaMetadataCompat
import android.support.v4.media.session.MediaSessionCompat
import android.support.v4.media.session.PlaybackStateCompat
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import com.kuntradio.app.KuntRadioApp
import com.kuntradio.app.MainActivity
import com.kuntradio.app.radio.fx.notificationContent
import com.kuntradio.app.radio.fx.notificationTitle
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch

class RadioPlaybackService : Service() {
    companion object {
        private const val CHANNEL_ID = "kunt_radio_on_air"
        private const val NOTIFICATION_ID = 1007
        private const val ACTION_START = "com.kuntradio.app.ACTION_START"
        private const val ACTION_TOGGLE_PAUSE = "com.kuntradio.app.ACTION_TOGGLE_PAUSE"
        private const val ACTION_SWITCH_NOW = "com.kuntradio.app.ACTION_SWITCH_NOW"
        private const val ACTION_STOP = "com.kuntradio.app.ACTION_STOP"
        private const val EXTRA_STATION_ID = "extra_station_id"

        fun startStation(context: Context, stationId: Long) {
            val intent = Intent(context, RadioPlaybackService::class.java).apply {
                action = ACTION_START
                putExtra(EXTRA_STATION_ID, stationId)
            }
            ContextCompat.startForegroundService(context, intent)
        }

        fun stop(context: Context) {
            val intent = Intent(context, RadioPlaybackService::class.java).apply {
                action = ACTION_STOP
            }
            context.startService(intent)
        }
    }

    private val serviceScope = CoroutineScope(SupervisorJob() + Dispatchers.Main)
    private var stateJob: Job? = null

    /**
     * Shows the station on car displays / lock screens and takes Next / Previous / Play / Pause when
     * Android routes media buttons to KBEL FM (usually they go to Spotify, which plays the audio; the
     * engine then reads Spotify's skip as a station step). Not attached to the on-air notification.
     */
    private var mediaSession: MediaSessionCompat? = null
    private var mediaJob: Job? = null

    private val mediaCallback = object : MediaSessionCompat.Callback() {
        override fun onSkipToNext() = app.radioEngine.stepStation(1)
        override fun onSkipToPrevious() = app.radioEngine.stepStation(-1)
        override fun onPlay() {
            if (mediaToggleNeeded(play = true, state = app.radioEngine.state.value)) app.radioEngine.togglePlayPause()
        }
        override fun onPause() {
            if (mediaToggleNeeded(play = false, state = app.radioEngine.state.value)) app.radioEngine.togglePlayPause()
        }
    }

    /** What the session shows; position ticks are excluded so it only updates on real changes. */
    private data class MediaKey(val active: Boolean, val playback: MediaPlayback, val title: String, val artist: String)

    private fun startMediaSession() {
        val session = runCatching { MediaSessionCompat(this, "KBEL FM") }
            .onFailure { com.kuntradio.app.util.CrashReporter.log("MediaSession failed: ${it.message}") }
            .getOrNull() ?: return
        session.setCallback(mediaCallback)
        mediaSession = session
        mediaJob = serviceScope.launch {
            app.radioEngine.state
                .map { s ->
                    MediaKey(
                        active = s.activeStation != null && s.mode != RadioMode.IDLE,
                        playback = mediaPlayback(s),
                        title = mediaTitle(s),
                        artist = mediaArtist(s)
                    )
                }
                .distinctUntilChanged()
                .collect { key -> applyMediaKey(session, key) }
        }
    }

    private fun applyMediaKey(session: MediaSessionCompat, key: MediaKey) {
        val stateCode = when (key.playback) {
            MediaPlayback.PLAYING -> PlaybackStateCompat.STATE_PLAYING
            MediaPlayback.PAUSED -> PlaybackStateCompat.STATE_PAUSED
            MediaPlayback.STOPPED -> PlaybackStateCompat.STATE_STOPPED
        }
        session.setPlaybackState(
            PlaybackStateCompat.Builder()
                .setActions(
                    PlaybackStateCompat.ACTION_PLAY_PAUSE or PlaybackStateCompat.ACTION_PLAY or
                        PlaybackStateCompat.ACTION_PAUSE or PlaybackStateCompat.ACTION_SKIP_TO_NEXT or
                        PlaybackStateCompat.ACTION_SKIP_TO_PREVIOUS
                )
                .setState(
                    stateCode,
                    PlaybackStateCompat.PLAYBACK_POSITION_UNKNOWN,
                    if (key.playback == MediaPlayback.PLAYING) 1f else 0f
                )
                .build()
        )
        session.setMetadata(
            MediaMetadataCompat.Builder()
                .putString(MediaMetadataCompat.METADATA_KEY_TITLE, key.title)
                .putString(MediaMetadataCompat.METADATA_KEY_DISPLAY_TITLE, key.title)
                .putString(MediaMetadataCompat.METADATA_KEY_ARTIST, key.artist)
                .putString(MediaMetadataCompat.METADATA_KEY_DISPLAY_SUBTITLE, key.artist)
                .build()
        )
        if (session.isActive != key.active) session.isActive = key.active
    }

    private fun releaseMediaSession() {
        mediaJob?.cancel()
        mediaJob = null
        mediaSession?.let { session ->
            runCatching {
                session.isActive = false
                session.release()
            }
        }
        mediaSession = null
    }

    /**
     * Headphones unplugged / Bluetooth audio lost: pause (never resume) so the programme or a
     * handover in flight does not carry on out of the loudspeaker. Registered while the service is
     * on air (from ACTION_START until onDestroy). A system broadcast, so no permission is needed.
     */
    private val noisyReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            if (intent?.action == AudioManager.ACTION_AUDIO_BECOMING_NOISY) {
                app.radioEngine.pauseForAudioBecomingNoisy()
            }
        }
    }
    private var noisyRegistered = false

    private fun registerNoisyReceiver() {
        if (noisyRegistered) return
        val filter = IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY)
        noisyRegistered = runCatching {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                // The system still delivers its own protected broadcasts to a not-exported receiver
                registerReceiver(noisyReceiver, filter, Context.RECEIVER_NOT_EXPORTED)
            } else {
                registerReceiver(noisyReceiver, filter)
            }
        }.isSuccess
    }

    private fun unregisterNoisyReceiver() {
        if (!noisyRegistered) return
        noisyRegistered = false
        runCatching { unregisterReceiver(noisyReceiver) }
    }

    private val app get() = application as KuntRadioApp

    override fun onCreate() {
        super.onCreate()
        serviceScope.launch {
            app.sleepTimer.deadline.collectLatest { end ->
                if (end == null) return@collectLatest
                while (true) {
                    val remaining = end - android.os.SystemClock.elapsedRealtime()
                    if (remaining <= 0) break
                    kotlinx.coroutines.delay(minOf(remaining, 30_000L))
                }
                if (app.sleepTimer.consume(end, android.os.SystemClock.elapsedRealtime()) &&
                    app.radioEngine.state.value.mode !in setOf(RadioMode.IDLE, RadioMode.ERROR)) {
                    app.radioEngine.stopBroadcast(quiet = true)
                }
            }
        }
        createNotificationChannel()
        startMediaSession()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_START -> {
                val stationId = intent.getLongExtra(EXTRA_STATION_ID, -1L)
                try {
                    val fgsType = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                        ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK
                    } else 0
                    ServiceCompat.startForeground(
                        this,
                        NOTIFICATION_ID,
                        buildNotification(app.radioEngine.state.value),
                        fgsType
                    )
                } catch (_: Throwable) {
                    // Continue playback even if system restricts foreground promotion
                }
                observeEngineState()
                registerNoisyReceiver()
                if (stationId > 0L) {
                    serviceScope.launch(Dispatchers.IO) {
                        val station = runCatching { app.database.stationDao().getById(stationId) }.getOrNull()
                        if (station != null) {
                            app.radioEngine.startStation(station)
                        }
                    }
                }
            }
            ACTION_TOGGLE_PAUSE -> app.radioEngine.togglePlayPause()
            ACTION_SWITCH_NOW -> app.radioEngine.switchNow()
            ACTION_STOP -> {
                app.radioEngine.stopBroadcast()
                stopForeground(STOP_FOREGROUND_REMOVE)
                stopSelf()
            }
        }
        // Process death loses the engine's in-memory state, so a sticky restart would only
        // produce an empty foreground service. Let the user re-tune instead.
        return START_NOT_STICKY
    }

    /** Only the fields the notification shows; position ticks (every 500 ms) are excluded (M6). */
    private data class NotificationKey(
        val mode: RadioMode,
        val isPaused: Boolean,
        val title: String,
        val subtitle: String,
        val breakLabel: String,
        val frequency: String?,
        val callSign: String?,
        val showName: String?,
        val inBreak: Boolean
    )

    private fun observeEngineState() {
        stateJob?.cancel()
        stateJob = serviceScope.launch {
            var sawActive = false
            app.radioEngine.state
                .map { s ->
                    s to NotificationKey(
                        mode = s.mode,
                        isPaused = s.isPaused,
                        title = s.nowPlayingTitle,
                        subtitle = s.nowPlayingSubtitle,
                        breakLabel = s.breakReasonLabel,
                        frequency = s.activeStation?.frequencyLabel,
                        callSign = s.activeStation?.name,
                        showName = s.activeStation?.showName,
                        inBreak = s.totalSongsInBreak > 0
                    )
                }
                .distinctUntilChanged { a, b -> a.second == b.second }
                .collectLatest { (uiState, _) ->
                    if (uiState.mode != RadioMode.IDLE) sawActive = true
                    if (sawActive && uiState.mode == RadioMode.IDLE) {
                        // Broadcast ended on its own (e.g. no more episodes): leave foreground
                        stopForeground(STOP_FOREGROUND_REMOVE)
                        stopSelf()
                        return@collectLatest
                    }
                    val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
                    nm.notify(NOTIFICATION_ID, buildNotification(uiState))
                }
        }
    }

    private fun buildNotification(state: RadioUiState): Notification {
        val openAppIntent = PendingIntent.getActivity(
            this,
            0,
            Intent(this, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
            },
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )

        val pauseIntent = PendingIntent.getService(
            this,
            1,
            Intent(this, RadioPlaybackService::class.java).setAction(ACTION_TOGGLE_PAUSE),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )

        val switchIntent = PendingIntent.getService(
            this,
            2,
            Intent(this, RadioPlaybackService::class.java).setAction(ACTION_SWITCH_NOW),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )

        val stopIntent = PendingIntent.getService(
            this,
            3,
            Intent(this, RadioPlaybackService::class.java).setAction(ACTION_STOP),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )

        val modeTag = when (state.mode) {
            RadioMode.PODCAST -> "ON AIR · TALK"
            RadioMode.MUSIC -> "ON AIR · MUSIC"
            RadioMode.PAUSED -> "PAUSED"
            RadioMode.LOADING -> "TUNING…"
            RadioMode.ERROR -> "SIGNAL LOST"
            RadioMode.IDLE -> "STANDBY"
        }
        // Car-radio style: "88.5 CBNB" / "<show> · <episode or song>"; the mode moves to the subtext
        val station = state.activeStation
        val title = station?.let { notificationTitle(it.frequencyLabel, it.name) }
            ?.ifBlank { null } ?: "KBEL FM"
        val content = notificationContent(state, station?.showName.orEmpty())
            .ifBlank { state.nowPlayingSubtitle }
        val subText = listOf(modeTag, state.breakReasonLabel).filter { it.isNotBlank() }.joinToString(" · ")
        val pauseLabel = if (state.isPaused || state.mode == RadioMode.PAUSED) "Resume" else "Pause"

        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_media_play)
            .setContentTitle(title)
            .setContentText(content)
            .setSubText(subText)
            .setContentIntent(openAppIntent)
            .setOngoing(state.isOnAir || state.mode == RadioMode.LOADING)
            .setOnlyAlertOnce(true)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .addAction(0, pauseLabel, pauseIntent)
            .addAction(0, "Switch Now", switchIntent)
            .addAction(0, "Stop", stopIntent)
            .build()
    }

    private fun createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                CHANNEL_ID,
                "KBEL FM On-Air Broadcast",
                NotificationManager.IMPORTANCE_LOW
            ).apply {
                description = "Keeps your live podcast + music radio session active in the background."
                setShowBadge(false)
            }
            val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            nm.createNotificationChannel(channel)
        }
    }

    override fun onBind(intent: Intent?): IBinder? = null

    /** The app was swiped away from recents: sign off, so the next launch starts untuned. */
    override fun onTaskRemoved(rootIntent: Intent?) {
        app.radioEngine.stopBroadcast()
        stopForeground(STOP_FOREGROUND_REMOVE)
        stopSelf()
        super.onTaskRemoved(rootIntent)
    }

    override fun onDestroy() {
        app.sleepTimer.cancel()
        unregisterNoisyReceiver()
        releaseMediaSession()
        serviceScope.cancel()
        super.onDestroy()
    }
}
