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

    /** Playlist columns (and the call sign made from it) only; used by station options for a station not on air. */
    @Query(
        "UPDATE stations SET name = :callSign, playlistId = :playlistId, playlistUri = :playlistUri, " +
            "playlistName = :playlistName, playlistImageUrl = :playlistImageUrl WHERE id = :stationId"
    )
    suspend fun updatePlaylist(stationId: Long, callSign: String, playlistId: String, playlistUri: String, playlistName: String, playlistImageUrl: String?)

    @Delete
    suspend fun delete(station: StationEntity)
}
