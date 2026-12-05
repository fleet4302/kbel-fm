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
                )
                    // L7: stations are just presets that rebuild in one tap, so a future schema
                    // bump without a written Migration resets them instead of crashing on launch.
                    .fallbackToDestructiveMigration()
                    .build().also { INSTANCE = it }
            }
        }
    }
}
