package com.kuntradio.app.data

import androidx.room.Entity
import androidx.room.PrimaryKey

@Entity(tableName = "stations")
data class StationEntity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0L,
    val name: String,
    val frequencyLabel: String,
    val showId: String,
    val showUri: String,
    val showName: String,
    val showImageUrl: String?,
    val episodeId: String,
    val episodeUri: String,
    val episodeName: String,
    val episodeDescription: String,
    val episodeDurationMs: Long,
    val episodeImageUrl: String?,
    val playlistId: String,
    val playlistUri: String,
    val playlistName: String,
    val playlistImageUrl: String?,
    val minPodcastMinutes: Int = 2,   // v3.5.1 F5 (was 5); Kotlin default only, not a schema change
    val maxPodcastMinutes: Int = 10,
    val minSongsPerBreak: Int = 1,
    val maxSongsPerBreak: Int = 3,
    val rewindSeconds: Int = 4,
    val useSmartChapters: Boolean = true,
    val lastPodcastPositionMs: Long = 0L,
    val lastPlayedAtMs: Long = 0L,
    val createdAtMs: Long = System.currentTimeMillis()
)
