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

    @Delete
    suspend fun delete(station: StationEntity)
}
