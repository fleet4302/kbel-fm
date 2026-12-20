package com.kuntradio.app

import android.app.Application
import com.kuntradio.app.data.KuntRadioDatabase
import com.kuntradio.app.data.NewEpisodeStore
import com.kuntradio.app.data.heardStationEpisodeIds
import com.kuntradio.app.data.isUnheardEntry
import com.kuntradio.app.data.markHeard
import com.kuntradio.app.episodes.NewEpisodeChecker
import com.kuntradio.app.episodes.NewEpisodeJobService
import com.kuntradio.app.episodes.NewEpisodeNotifier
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
    val sleepTimer = com.kuntradio.app.radio.SleepTimer()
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
    /** New-episode bookkeeping: ONE shared instance (the job and the UI share its lock and flow). */
    lateinit var newEpisodeStore: NewEpisodeStore
        private set
    /** Shared by the hourly job and the app-open check (its Mutex keeps them from overlapping). */
    lateinit var newEpisodeChecker: NewEpisodeChecker
        private set

    /** App-lifetime background work (migrations, heard marking). */
    private val appScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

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
        newEpisodeStore = NewEpisodeStore(this)
        newEpisodeChecker = NewEpisodeChecker(webApi, newEpisodeStore, authManager) {
            // An episode already played past 3:00 on a station is recorded heard (no badge, no notification)
            heardStationEpisodeIds(database.stationDao().allById())
        }
        authManager.onLogout = {
            newEpisodeChecker.onLogout(this)
            if (::radioEngine.isInitialized) radioEngine.updateFollowedShows(null)
        }
        radioEngine = RadioEngine(
            webApi = webApi,
            remoteController = remoteController,
            chapterResolver = chapterResolver,
            stationDao = database.stationDao(),
            audioFader = audioFader,
            fx = engineFx,
            // Called on the engine thread; the store's commit() runs here on IO instead.
            // Returns whether the store holds the id unheard (in-memory read): the engine remembers
            // the id only then, so an episode the store has not recorded yet is retried on later ticks.
            onEpisodeHeard = { id ->
                val pending = isUnheardEntry(newEpisodeStore.state.value, id)
                if (pending) appScope.launch { newEpisodeStore.update { markHeard(it, id) } }
                pending
            }
        )
        NewEpisodeNotifier.createChannel(this)
        NewEpisodeJobService.schedule(this)
        // One-time station fixes (v3.5.1 F5/F6), each flagged so it runs once; off the main thread.
        val migrations = StationMigrations(this, database.stationDao(), radioEngine)
        appScope.launch {
            try {
                migrations.run()
            } finally {
                migrationsDone.complete(Unit)
            }
        }
    }
}
