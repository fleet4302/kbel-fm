package com.kuntradio.app.episodes

import android.app.job.JobInfo
import android.app.job.JobParameters
import android.app.job.JobScheduler
import android.app.job.JobService
import android.content.ComponentName
import android.content.Context
import com.kuntradio.app.KuntRadioApp
import com.kuntradio.app.util.CrashReporter
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import java.util.concurrent.TimeUnit

/**
 * Hourly background check (platform JobScheduler; no WorkManager in this build). Runs the shared
 * [NewEpisodeChecker] and, when "New episode alerts" is on, posts what it found.
 * Manifest: exported=false, permission BIND_JOB_SERVICE; persisted across reboots (RECEIVE_BOOT_COMPLETED).
 */
class NewEpisodeJobService : JobService() {
    companion object {
        const val JOB_ID = 4201
        private val PERIOD_MS = TimeUnit.MINUTES.toMillis(60)

        /** Idempotent: keeps an already scheduled job (and its timing) as it is. */
        fun schedule(context: Context) {
            try {
                val js = context.getSystemService(JobScheduler::class.java) ?: return
                if (js.getPendingJob(JOB_ID) != null) return
                val info = JobInfo.Builder(JOB_ID, ComponentName(context, NewEpisodeJobService::class.java))
                    .setPeriodic(PERIOD_MS)
                    .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                    .setPersisted(true)
                    .build()
                if (js.schedule(info) != JobScheduler.RESULT_SUCCESS) CrashReporter.log("New-episode job not scheduled")
            } catch (t: Throwable) {
                CrashReporter.log("New-episode job schedule failed: ${t.message}")
            }
        }
    }

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private var running: Job? = null

    override fun onStartJob(params: JobParameters): Boolean {
        val app = application as KuntRadioApp
        running?.cancel()
        running = scope.launch {
            try {
                val found = app.newEpisodeChecker.check()
                if (found.isNotEmpty() && app.settingsStore.newEpisodeAlerts.value) {
                    NewEpisodeNotifier.post(app, found)
                }
            } catch (c: CancellationException) {
                throw c   // stopped by the system: onStopJob asked for a reschedule, no jobFinished
            } catch (t: Throwable) {
                CrashReporter.log("New-episode job failed: ${t.message ?: t.javaClass.simpleName}")
            }
            jobFinished(params, false)
        }
        return true
    }

    override fun onStopJob(params: JobParameters): Boolean {
        running?.cancel()
        running = null
        return true
    }

    override fun onDestroy() {
        scope.cancel()
        super.onDestroy()
    }
}
