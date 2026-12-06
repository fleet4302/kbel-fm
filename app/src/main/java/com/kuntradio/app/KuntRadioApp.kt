package com.kuntradio.app

import android.app.Application
import com.kuntradio.app.data.KuntRadioDatabase
import com.kuntradio.app.data.SettingsStore
import com.kuntradio.app.data.StationMigrations
import com.kuntradio.app.radio.AudioFader
import com.kuntradio.app.radio.ChapterResolver
import com.kuntradio.app.radio.RadioEngine
import com.kuntradio.app.radio.fx.AppEngineFx
import com.kuntradio.app.radio.fx.DjVoice
import com.kuntradio.app.radio.fx.RadioFx
import com.kuntradio.app.spotify.SpotifyAuthManager
import com.kuntradio.app.spotify.SpotifyRemoteController
import com.kuntradio.app.spotify.SpotifyWebApi
import com.kuntradio.app.update.AppUpdater
import com.kuntradio.app.util.CrashReporter
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import okhttp3.OkHttpClient
import java.util.concurrent.TimeUnit

class KuntRadioApp : Application() {
    lateinit var authManager: SpotifyAuthManager
        private set
    lateinit var webApi: SpotifyWebApi
        private set
    lateinit var remoteController: SpotifyRemoteController
        private set
    lateinit var database: KuntRadioDatabase
        private set
    lateinit var chapterResolver: ChapterResolver
        private set
    lateinit var audioFader: AudioFader
        private set
    lateinit var appUpdater: AppUpdater
        private set
    lateinit var settingsStore: SettingsStore
        private set
    lateinit var radioEngine: RadioEngine
        private set
    /** Station sound effects (sweepers, static, tick, power, pips); clips preload here. */
    lateinit var radioFx: RadioFx
        private set
    /** Synthesized DJ voice; its TextToSpeech engine starts lazily on warmUp(). */
    lateinit var djVoice: DjVoice
        private set
    /** The engine's sound seam; the UI builds its FxGate from it too (dial static and ticks). */
    lateinit var engineFx: AppEngineFx
        private set

    /**
     * Completes once the one-time station migrations (v3.5.1 F5/F6) have finished, or failed.
     * Every whole-row station write awaits it (suspending, never blocking), so a stale row read
     * before the migration cannot be written back over it.
     */
    val migrationsDone = CompletableDeferred<Unit>()

    /** One shared HTTP client (connection pool + thread pool) for Spotify, chapters and updates. */
    val httpClient: OkHttpClient by lazy {
        OkHttpClient.Builder()
            .connectTimeout(15, TimeUnit.SECONDS)
            .readTimeout(30, TimeUnit.SECONDS)
            .writeTimeout(30, TimeUnit.SECONDS)
            .build()
    }

    override fun onCreate() {
        super.onCreate()
        CrashReporter.install(this) {
            if (::audioFader.isInitialized) audioFader.restoreImmediately()
        }
        authManager = SpotifyAuthManager(this, httpClient)
        webApi = SpotifyWebApi(authManager, httpClient)
        remoteController = SpotifyRemoteController(this, authManager)
        database = KuntRadioDatabase.getInstance(this)
        chapterResolver = ChapterResolver(httpClient)
        audioFader = AudioFader(this)
        // A previous process may have died mid-fade with the media volume turned down
        audioFader.recoverAfterProcessDeath()
        appUpdater = AppUpdater(this, httpClient)
        settingsStore = SettingsStore(this)
        radioFx = RadioFx(this)
        djVoice = DjVoice(this)
        engineFx = AppEngineFx(this, radioFx, djVoice, settingsStore)
        radioEngine = RadioEngine(
            webApi = webApi,
            remoteController = remoteController,
            chapterResolver = chapterResolver,
            stationDao = database.stationDao(),
            audioFader = audioFader,
            fx = engineFx
        )
        // One-time station fixes (v3.5.1 F5/F6), each flagged so it runs once; off the main thread.
        val migrations = StationMigrations(this, database.stationDao(), radioEngine)
        CoroutineScope(SupervisorJob() + Dispatchers.IO).launch {
            try {
                migrations.run()
            } finally {
                migrationsDone.complete(Unit)
            }
        }
    }
}
