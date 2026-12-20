package com.kuntradio.app.ui.screens.player

import android.os.SystemClock
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Bedtime
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.kuntradio.app.KuntRadioApp
import com.kuntradio.app.radio.minutesLeft
import com.kuntradio.app.ui.design.Kf
import kotlinx.coroutines.delay

@Composable
internal fun SleepControl(accent: Color, enabled: Boolean) {
    val timer = (LocalContext.current.applicationContext as KuntRadioApp).sleepTimer
    val end by timer.deadline.collectAsStateWithLifecycle()
    var open by remember { mutableStateOf(false) }
    val remaining by produceState(0L, end) {
        val target = end ?: return@produceState
        do {
            val now = SystemClock.elapsedRealtime()
            value = minutesLeft(target, now)
            delay((target - now - (value - 1) * 60_000L).coerceIn(500L, 60_000L))
        } while (value > 0)
    }
    Box {
        IconButton(onClick = { if (enabled) open = true }, modifier = Modifier.size(Kf.Space.Tap)) {
            Icon(Icons.Rounded.Bedtime,
                if (end == null) "Sleep timer" else "Sleep timer, $remaining minutes left",
                tint = if (end == null) Kf.Ink100 else accent)
        }
        DropdownMenu(expanded = open && enabled, onDismissRequest = { open = false },
            containerColor = Color(0xFF191A1E)) {
            if (end != null) {
                DropdownMenuItem(
                    text = { Text("Cancel timer ($remaining min left)", color = Kf.Ink100) },
                    onClick = { timer.cancel(); open = false }
                )
                HorizontalDivider(color = Kf.Ink40)
            }
            for (minutes in listOf(15, 30, 45, 60, 90)) {
                DropdownMenuItem(
                    text = { Text("Sign off in $minutes min", color = Kf.Ink100) },
                    onClick = { timer.start(minutes, SystemClock.elapsedRealtime()); open = false }
                )
            }
        }
    }
}
