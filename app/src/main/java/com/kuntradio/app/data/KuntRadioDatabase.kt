package com.kuntradio.app.data

import android.content.Context
import androidx.room.Database
import androidx.room.Room
import androidx.room.RoomDatabase

@Database(entities = [StationEntity::class], version = 1, exportSchema = false)
abstract class KuntRadioDatabase : RoomDatabase() {
    abstract fun stationDao(): StationDao

    companion object {
        @Volatile
        private var INSTANCE: KuntRadioDatabase? = null

        fun getInstance(context: Context): KuntRadioDatabase {
            return INSTANCE ?: synchronized(this) {
                INSTANCE ?: Room.databaseBuilder(
                    context.applicationContext,
                    KuntRadioDatabase::class.java,
                    "kunt_radio.db"
                ).build().also { INSTANCE = it }
            }
        }
    }
}
