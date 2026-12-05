package com.kuntradio.app.radio

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import com.kuntradio.app.KuntRadioApp
import com.kuntradio.app.MainActivity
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

    private val app get() = application as KuntRadioApp

    override fun onCreate() {
        super.onCreate()
        createNotificationChannel()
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
        val frequency: String?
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
                        frequency = s.activeStation?.frequencyLabel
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
        val freq = state.activeStation?.frequencyLabel ?: "FM"
        val title = "$freq · $modeTag"
        val content = "${state.nowPlayingTitle} — ${state.nowPlayingSubtitle}"
        val pauseLabel = if (state.isPaused || state.mode == RadioMode.PAUSED) "Resume" else "Pause"

        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_media_play)
            .setContentTitle(title)
            .setContentText(content)
            .setSubText(state.breakReasonLabel.ifBlank { "KUNT RADIO" })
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
                "KUNT RADIO On-Air Broadcast",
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

    override fun onDestroy() {
        serviceScope.cancel()
        super.onDestroy()
    }
}
