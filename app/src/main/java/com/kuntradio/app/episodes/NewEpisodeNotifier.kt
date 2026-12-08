package com.kuntradio.app.episodes

import android.Manifest
import android.annotation.SuppressLint
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import com.kuntradio.app.MainActivity
import com.kuntradio.app.data.NewEpisode
import com.kuntradio.app.util.CrashReporter

/** The on-air notification's id (RadioPlaybackService.NOTIFICATION_ID): never reused here. */
private const val ON_AIR_NOTIFICATION_ID = 1007
/** The new-episodes group summary. */
internal const val SUMMARY_NOTIFICATION_ID = 2001

/** Notification id of an episode: its id's hashCode, moved off the two reserved ids. */
internal fun notificationIdFor(episodeId: String): Int {
    val h = episodeId.hashCode()
    return if (h == ON_AIR_NOTIFICATION_ID || h == SUMMARY_NOTIFICATION_ID) h + 1_000_003 else h
}

data class PlannedNotification(val id: Int, val episode: NewEpisode)

/** What to post: one notification per episode, plus the group summary when 2+ will be showing. */
data class NotificationPlan(val posts: List<PlannedNotification>, val needsSummary: Boolean)

/**
 * [found] -> one notification per distinct, non-blank episode id. [alreadyShowing] = ids of this
 * group's episode notifications still in the shade (summary excluded); the summary is needed when
 * the posted ones plus those make 2 or more. Nothing found -> nothing posted, summary untouched.
 */
internal fun notificationPlan(found: List<NewEpisode>, alreadyShowing: Set<Int> = emptySet()): NotificationPlan {
    val posts = found
        .filter { it.episodeId.isNotBlank() }
        .distinctBy { it.episodeId }
        .map { PlannedNotification(notificationIdFor(it.episodeId), it) }
    if (posts.isEmpty()) return NotificationPlan(emptyList(), false)
    val showing = alreadyShowing + posts.map { it.id }
    return NotificationPlan(posts, showing.size >= 2)
}

/** Every notification id of this group for [episodeIds]: one per non-blank episode id, plus the summary. */
internal fun groupNotificationIds(episodeIds: Collection<String>): Set<Int> =
    episodeIds.filter { it.isNotBlank() }.mapTo(LinkedHashSet()) { notificationIdFor(it) } + SUMMARY_NOTIFICATION_ID

/** Posts new-episode notifications (background job only; app-open checks never notify). */
object NewEpisodeNotifier {
    const val CHANNEL_ID = "kbel_new_episodes"
    const val GROUP_KEY = "kbel_new_episodes"

    /** Idempotent; called from KuntRadioApp.onCreate. */
    fun createChannel(context: Context) {
        val nm = context.getSystemService(NotificationManager::class.java) ?: return
        val channel = NotificationChannel(CHANNEL_ID, "New episodes", NotificationManager.IMPORTANCE_DEFAULT).apply {
            description = "When a show you follow releases an episode"
        }
        nm.createNotificationChannel(channel)
    }

    @SuppressLint("MissingPermission")   // checked by canPost() just before
    fun post(context: Context, found: List<NewEpisode>) {
        if (found.isEmpty() || !canPost(context)) return
        val compat = NotificationManagerCompat.from(context)
        val showing = runCatching {
            context.getSystemService(NotificationManager::class.java)?.activeNotifications.orEmpty()
                .filter { it.notification.group == GROUP_KEY && it.id != SUMMARY_NOTIFICATION_ID }
                .mapTo(HashSet()) { it.id }
        }.getOrDefault(emptySet())
        val plan = notificationPlan(found, showing)
        try {
            plan.posts.forEach { compat.notify(it.id, episodeNotification(context, it.episode)) }
            if (plan.needsSummary) compat.notify(SUMMARY_NOTIFICATION_ID, summaryNotification(context, (showing + plan.posts.map { it.id }).size))
        } catch (e: SecurityException) {
            CrashReporter.log("New-episode notification refused: ${e.message}")
        }
    }

    /**
     * Sign-out: removes this group's notifications from the shade: the ids of [episodeIds] (read from
     * the store before it is cleared), the summary, and any other of the group still showing.
     */
    fun cancelAll(context: Context, episodeIds: Collection<String>) {
        val compat = NotificationManagerCompat.from(context)
        val showing = runCatching {
            context.getSystemService(NotificationManager::class.java)?.activeNotifications.orEmpty()
                .filter { it.notification.group == GROUP_KEY }
                .mapTo(HashSet()) { it.id }
        }.getOrDefault(emptySet())
        (groupNotificationIds(episodeIds) + showing).forEach { compat.cancel(it) }
    }

    private fun canPost(context: Context): Boolean {
        if (!NotificationManagerCompat.from(context).areNotificationsEnabled()) return false
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) return false
        return true
    }

    private fun episodeNotification(context: Context, ep: NewEpisode) =
        NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_media_play)
            .setContentTitle(ep.showName)
            .setContentText(ep.episodeName)
            .setGroup(GROUP_KEY)
            .setAutoCancel(true)
            .setPriority(NotificationCompat.PRIORITY_DEFAULT)
            .setContentIntent(episodeIntent(context, ep))
            .build()

    private fun summaryNotification(context: Context, showingCount: Int) =
        NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_media_play)
            .setContentTitle("New episodes")
            .setContentText("$showingCount new episodes")
            .setGroup(GROUP_KEY)
            .setGroupSummary(true)
            // The children alert; the summary stays quiet
            .setGroupAlertBehavior(NotificationCompat.GROUP_ALERT_CHILDREN)
            .setAutoCancel(true)
            .setContentIntent(
                PendingIntent.getActivity(
                    context, SUMMARY_NOTIFICATION_ID,
                    Intent(context, MainActivity::class.java).apply {
                        flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
                    },
                    PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
                )
            )
            .build()

    /** Per-episode request code: PendingIntents differing only in extras would otherwise merge. */
    private fun episodeIntent(context: Context, ep: NewEpisode): PendingIntent =
        PendingIntent.getActivity(
            context,
            notificationIdFor(ep.episodeId),   // same as the notification id: never the summary's 2001
            Intent(context, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
                putExtra(MainActivity.EXTRA_SHOW_ID, ep.showId)
                putExtra(MainActivity.EXTRA_EPISODE_ID, ep.episodeId)
            },
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )
}
