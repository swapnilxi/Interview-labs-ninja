package com.labsninja.app.scheduler;

import android.app.Notification;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import android.util.Log;
import androidx.core.app.NotificationChannelCompat;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;
import com.labsninja.app.MainActivity;
import com.labsninja.app.R;

/** Posts the scheduler's notifications. A tap opens MainActivity, which loads origin + href in the WebView. */
public final class SchedulerNotifier {

    private static final String CHANNEL_ID = "scheduled-jobs-v2";
    private static final String CHANNEL_NAME = "Scheduled jobs";
    static final String PRACTICE_CHANNEL = "daily-practice-v2";

    /** Our own tag keeps these ids apart from @capacitor/local-notifications', which posts untagged. */
    private static final String NOTIFICATION_TAG = "labninja-scheduler";

    /** A private action keeps our tap PendingIntents distinct from local-notifications' ones for MainActivity. */
    private static final String ACTION_OPEN = "com.labsninja.app.scheduler.OPEN";

    /** Same accent as the LocalNotifications iconColor in capacitor.config.ts. */
    private static final int ACCENT = 0xFF2563EB;

    private static final String TAG = "LabNinjaScheduler";

    private SchedulerNotifier() {}

    public static void show(Context ctx, String key, String title, String text, String href) {
        show(ctx, key, title, text, href, false);
    }

    public static void ensureAppChannels(Context ctx) {
        NotificationManagerCompat manager = NotificationManagerCompat.from(ctx);
        // Pre-create all app notification channels with R.raw.notification before any JS plugin creates them
        // with the OS default sound.
        manager.createNotificationChannel(
            new NotificationChannelCompat.Builder("task-reminders", NotificationManagerCompat.IMPORTANCE_MAX)
                .setName("Task reminders")
                .setDescription("Fires at the exact time you set on a task")
                .setSound(NotificationSoundPlayer.soundUri(ctx), NotificationSoundPlayer.notificationAudioAttributes())
                .setVibrationEnabled(true)
                .setLightsEnabled(true)
                .build()
        );
        manager.createNotificationChannel(
            new NotificationChannelCompat.Builder("fcm_fallback_notification_channel", NotificationManagerCompat.IMPORTANCE_DEFAULT)
                .setName("Miscellaneous")
                .setSound(NotificationSoundPlayer.soundUri(ctx), NotificationSoundPlayer.notificationAudioAttributes())
                .setVibrationEnabled(true)
                .build()
        );
        manager.createNotificationChannel(
            new NotificationChannelCompat.Builder(CHANNEL_ID, NotificationManagerCompat.IMPORTANCE_HIGH)
                .setName(CHANNEL_NAME)
                .setSound(NotificationSoundPlayer.soundUri(ctx), NotificationSoundPlayer.notificationAudioAttributes())
                .setVibrationEnabled(true)
                .build()
        );
        ensurePracticeChannel(ctx);
    }

    static void showPractice(Context ctx, SchedulerStore.Job job) {
        show(ctx, job.key, job.title, job.body, job.href, true);
        if (allowed(ctx)) NotificationSoundPlayer.play(ctx, 2);
    }

    static void ensurePracticeChannel(Context ctx) {
        NotificationManagerCompat manager = NotificationManagerCompat.from(ctx);
        // Remove legacy channel so Android doesn't keep the old OS-default sound cached.
        manager.deleteNotificationChannel("daily-practice");
        manager.createNotificationChannel(
            new NotificationChannelCompat.Builder(PRACTICE_CHANNEL, NotificationManagerCompat.IMPORTANCE_HIGH)
                .setName("Daily Practice")
                .setDescription("One Labs Ninja interview question a day")
                // Silent at channel level: NotificationSoundPlayer plays R.raw.notification twice (2x).
                .setSound(null, null)
                .setVibrationEnabled(true)
                .build()
        );
    }

    static Notification buildPracticeNotification(Context ctx, SchedulerStore.Job job) {
        return buildNotification(ctx, job.key, job.title, job.body, job.href, true);
    }

    private static Notification buildNotification(Context ctx, String key, String title, String text, String href, boolean practice) {
        int id = SchedulerStore.idFor(key);
        Intent tap = new Intent(ctx, MainActivity.class)
            .setAction(ACTION_OPEN)
            .putExtra(MainActivity.EXTRA_HREF, href)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        // Request code = notification id: PendingIntent identity ignores extras, so a shared code would let a later
        // notification overwrite an earlier one's href.
        PendingIntent contentIntent = PendingIntent.getActivity(
            ctx,
            id,
            tap,
            PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT
        );

        NotificationCompat.Builder builder = new NotificationCompat.Builder(ctx, practice ? PRACTICE_CHANNEL : CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_stat_icon) // the monochrome bell LocalNotifications uses (smallIcon in config)
            .setColor(ACCENT)
            .setContentTitle(practice ? "⚡ Daily Interview Warm-Up" : title)
            .setContentText(text)
            .setStyle(new NotificationCompat.BigTextStyle()
                .setBigContentTitle(practice ? "⚡ Daily Interview Warm-Up" : title)
                .setSummaryText(practice ? "Tap to think & check your answer" : "LabNinja Reminder")
                .bigText(text))
            .setPriority(NotificationCompat.PRIORITY_HIGH) // heads-up below Android 8, where channels don't exist
            .setCategory(NotificationCompat.CATEGORY_REMINDER)
            .setAutoCancel(true)
            .setContentIntent(contentIntent);
        if (practice) {
            builder.setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
                .addAction(0, "Practice →", contentIntent);
        } else {
            builder.setSound(NotificationSoundPlayer.soundUri(ctx));
        }
        return builder.build();
    }

    private static void show(Context ctx, String key, String title, String text, String href, boolean practice) {
        if (!allowed(ctx)) return;
        NotificationManagerCompat manager = NotificationManagerCompat.from(ctx);
        // No-op below Android 8 and when the channel exists (the user's own changes to it are kept).
        if (practice) {
            ensurePracticeChannel(ctx);
        } else {
            manager.deleteNotificationChannel("scheduled-jobs");
            manager.createNotificationChannel(
                new NotificationChannelCompat.Builder(CHANNEL_ID, NotificationManagerCompat.IMPORTANCE_HIGH)
                    .setName(CHANNEL_NAME)
                    .setSound(NotificationSoundPlayer.soundUri(ctx), NotificationSoundPlayer.notificationAudioAttributes())
                    .setVibrationEnabled(true)
                    .build()
            );
        }

        int id = SchedulerStore.idFor(key);
        Notification notification = buildNotification(ctx, key, title, text, href, practice);
        try {
            manager.notify(NOTIFICATION_TAG, id, notification);
        } catch (SecurityException e) {
            Log.w(TAG, "Notification permission withdrawn", e);
        }
    }

    /** Skip silently when the user hasn't allowed notifications (POST_NOTIFICATIONS on 13+, or the app switch). */
    static boolean allowed(Context ctx) {
        if (
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            ContextCompat.checkSelfPermission(ctx, android.Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) {
            return false;
        }
        return NotificationManagerCompat.from(ctx).areNotificationsEnabled();
    }
}
