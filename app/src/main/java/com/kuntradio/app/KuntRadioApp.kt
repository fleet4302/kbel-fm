package com.kuntradio.app

import android.app.Application
import com.kuntradio.app.data.KuntRadioDatabase
import com.kuntradio.app.radio.AudioFader
import com.kuntradio.app.radio.ChapterResolver
import com.kuntradio.app.radio.RadioEngine
import com.kuntradio.app.spotify.SpotifyAuthManager
import com.kuntradio.app.spotify.SpotifyRemoteController
import com.kuntradio.app.spotify.SpotifyWebApi
import com.kuntradio.app.update.AppUpdater
import com.kuntradio.app.util.CrashReporter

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
    lateinit var radioEngine: RadioEngine
        private set

    override fun onCreate() {
        super.onCreate()
        CrashReporter.install(this)
        authManager = SpotifyAuthManager(this)
        webApi = SpotifyWebApi(authManager)
        remoteController = SpotifyRemoteController(this, authManager)
        database = KuntRadioDatabase.getInstance(this)
        chapterResolver = ChapterResolver()
        audioFader = AudioFader(this)
        appUpdater = AppUpdater(this)
        radioEngine = RadioEngine(
            webApi = webApi,
            remoteController = remoteController,
            chapterResolver = chapterResolver,
            stationDao = database.stationDao(),
            audioFader = audioFader
        )
    }
}
