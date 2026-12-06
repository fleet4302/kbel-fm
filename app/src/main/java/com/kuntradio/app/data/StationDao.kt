package com.kuntradio.app.data

import androidx.room.Dao
import androidx.room.Delete
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import androidx.room.Update
import kotlinx.coroutines.flow.Flow

@Dao
interface StationDao {
    @Query("SELECT * FROM stations ORDER BY lastPlayedAtMs DESC, createdAtMs DESC")
    fun observeStations(): Flow<List<StationEntity>>

    @Query("SELECT * FROM stations WHERE id = :id LIMIT 1")
    suspend fun getById(id: Long): StationEntity?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insert(station: StationEntity): Long

    @Update
    suspend fun update(station: StationEntity)

    @Query("UPDATE stations SET lastPodcastPositionMs = :posMs, lastPlayedAtMs = :playedAt WHERE id = :stationId")
    suspend fun updateProgress(stationId: Long, posMs: Long, playedAt: Long = System.currentTimeMillis())

    /** Pacing columns only, so a concurrent progress write (lastPodcastPositionMs) is never overwritten. */
    @Query(
        "UPDATE stations SET minPodcastMinutes = :minPod, maxPodcastMinutes = :maxPod, minSongsPerBreak = :minSongs, " +
            "maxSongsPerBreak = :maxSongs, rewindSeconds = :rewindSec, useSmartChapters = :smartChapters WHERE id = :stationId"
    )
    suspend fun updatePacing(stationId: Long, minPod: Int, maxPod: Int, minSongs: Int, maxSongs: Int, rewindSec: Int, smartChapters: Boolean)

    /**
     * Playlist columns only; used by station options for a station not on air. The call sign and
     * frequency are fixed at creation and do not follow the playlist (v3.5.1 F2).
     */
    @Query(
        "UPDATE stations SET playlistId = :playlistId, playlistUri = :playlistUri, " +
            "playlistName = :playlistName, playlistImageUrl = :playlistImageUrl WHERE id = :stationId"
    )
    suspend fun updatePlaylist(stationId: Long, playlistId: String, playlistUri: String, playlistName: String, playlistImageUrl: String?)

    /** Every saved station in creation order (one-time migrations). */
    @Query("SELECT * FROM stations ORDER BY id")
    suspend fun allById(): List<StationEntity>

    /** Call sign and frequency label only (v3.5.1 F6 migration). */
    @Query("UPDATE stations SET name = :callSign, frequencyLabel = :frequencyLabel WHERE id = :stationId")
    suspend fun updateLabels(stationId: Long, callSign: String, frequencyLabel: String)

    /**
     * Minimum talk length of every station set to [minutes], and a maximum below it raised to it, in
     * one statement (v3.5.1 F5 migration); no other column is touched.
     */
    @Query("UPDATE stations SET minPodcastMinutes = :minutes, maxPodcastMinutes = MAX(maxPodcastMinutes, :minutes)")
    suspend fun raiseMinTalk(minutes: Int)

    @Delete
    suspend fun delete(station: StationEntity)
}
