package com.kuntradio.app.util

import android.content.Context
import android.os.Build
import com.kuntradio.app.BuildConfig
import java.io.File
import java.io.PrintWriter
import java.io.StringWriter
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

object CrashReporter {
    private const val CRASH_FILE = "last_crash_report.txt"
    private val timeFormat = SimpleDateFormat("HH:mm:ss.SSS", Locale.US)
    private val dateTimeFormat = SimpleDateFormat("yyyy-MM-dd HH:mm:ss", Locale.US)

    private val recentEvents = ArrayDeque<String>(45)
    @Volatile
    private var appContext: Context? = null

    /**
     * @param onCrash runs first inside the uncaught-exception handler (e.g. put the user's media
     * volume back if a fade was in flight). Must be fast and must not throw.
     */
    fun install(context: Context, onCrash: () -> Unit = {}) {
        appContext = context.applicationContext
        val previous = Thread.getDefaultUncaughtExceptionHandler()
        Thread.setDefaultUncaughtExceptionHandler { thread, throwable ->
            try {
                onCrash()
            } catch (_: Throwable) {
                // Never fail inside crash handler
            }
            try {
                writeCrashReport(context.applicationContext, thread.name, throwable)
            } catch (_: Throwable) {
                // Never fail inside crash handler
            }
            previous?.uncaughtException(thread, throwable)
        }
        log("App started (v${BuildConfig.VERSION_NAME}, Android ${Build.VERSION.RELEASE})")
    }

    @Synchronized
    fun log(message: String) {
        val line = "${timeFormat.format(Date())} | $message"
        if (recentEvents.size >= 40) {
            recentEvents.removeFirstOrNull()
        }
        recentEvents.addLast(line)
    }

    @Synchronized
    fun getRecentLogSnapshot(): String = recentEvents.joinToString("\n")

    fun hasCrashReport(context: Context): Boolean {
        val f = File(context.filesDir, CRASH_FILE)
        return f.exists() && f.length() > 0L
    }

    fun readCrashReport(context: Context): String? {
        val f = File(context.filesDir, CRASH_FILE)
        return if (f.exists()) runCatching { f.readText() }.getOrNull() else null
    }

    fun clearCrashReport(context: Context) {
        runCatching { File(context.filesDir, CRASH_FILE).delete() }
    }

    fun buildDiagnosticBundle(context: Context): String {
        val crash = readCrashReport(context)
        return buildString {
            appendLine("=== KUNT FM DIAGNOSTICS ===")
            appendLine("App: v${BuildConfig.VERSION_NAME} (${BuildConfig.VERSION_CODE})")
            appendLine("Device: ${Build.MANUFACTURER} ${Build.MODEL} (Android ${Build.VERSION.RELEASE}, SDK ${Build.VERSION.SDK_INT})")
            appendLine("Time: ${dateTimeFormat.format(Date())}")
            appendLine()
            if (!crash.isNullOrBlank()) {
                appendLine("--- LAST CRASH REPORT ---")
                appendLine(crash)
                appendLine()
            }
            appendLine("--- RECENT RADIO EVENTS ---")
            appendLine(getRecentLogSnapshot().ifBlank { "(none)" })
        }
    }

    private fun writeCrashReport(context: Context, threadName: String, throwable: Throwable) {
        val sw = StringWriter()
        throwable.printStackTrace(PrintWriter(sw))
        val report = buildString {
            appendLine("Time: ${dateTimeFormat.format(Date())}")
            appendLine("App: v${BuildConfig.VERSION_NAME} (${BuildConfig.VERSION_CODE})")
            appendLine("Device: ${Build.MANUFACTURER} ${Build.MODEL} (Android ${Build.VERSION.RELEASE}, SDK ${Build.VERSION.SDK_INT})")
            appendLine("Thread: $threadName")
            appendLine()
            appendLine("Stack Trace:")
            appendLine(sw.toString())
            appendLine("Recent Events:")
            appendLine(getRecentLogSnapshot())
        }
        File(context.filesDir, CRASH_FILE).writeText(report)
    }
}
