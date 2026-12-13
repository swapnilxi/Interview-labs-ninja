package com.labsninja.app.scheduler;

import android.app.Notification;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;
import android.util.Log;
import androidx.annotation.Nullable;
import androidx.core.content.ContextCompat;
import com.labsninja.app.scheduler.SchedulerStore.Job;

/**
 * Short-lived foreground service hosting the Daily Practice overlay window when triggered from
 * a background BroadcastReceiver (home screen / other apps on Android 14+ / Samsung One UI).
 */
public class DailyPracticeOverlayService extends Service {

    private static final String TAG = "LabNinjaOverlaySvc";
    private static final int FOREGROUND_ID = 0x4c4e4f56;

    private static final String EXTRA_KEY = "key";
    private static final String EXTRA_AT = "at";
    private static final String EXTRA_DATE = "scheduledFor";
    private static final String EXTRA_TITLE = "title";
    private static final String EXTRA_BODY = "body";
    private static final String EXTRA_ANSWER = "answer";
    private static final String EXTRA_HREF = "href";

    static void start(Context context, Job job) {
        Intent intent = new Intent(context, DailyPracticeOverlayService.class)
            .putExtra(EXTRA_KEY, job.key)
            .putExtra(EXTRA_AT, job.at)
            .putExtra(EXTRA_DATE, job.scheduledFor)
            .putExtra(EXTRA_TITLE, job.title)
            .putExtra(EXTRA_BODY, job.body)
            .putExtra(EXTRA_ANSWER, job.answer)
            .putExtra(EXTRA_HREF, job.href);
        ContextCompat.startForegroundService(context, intent);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent == null) {
            stopSelf(startId);
            return START_NOT_STICKY;
        }
        String key = intent.getStringExtra(EXTRA_KEY);
        String title = intent.getStringExtra(EXTRA_TITLE);
        String body = intent.getStringExtra(EXTRA_BODY);
        String href = intent.getStringExtra(EXTRA_HREF);
        if (key == null || body == null || href == null) {
            stopSelf(startId);
            return START_NOT_STICKY;
        }
        Job job = Job.overlayCopy(
            key,
            intent.getLongExtra(EXTRA_AT, System.currentTimeMillis()),
            nonNull(intent.getStringExtra(EXTRA_DATE)),
            title == null ? "LabNinja · Daily Practice" : title,
            body,
            nonNull(intent.getStringExtra(EXTRA_ANSWER)),
            href
        );

        SchedulerNotifier.ensurePracticeChannel(this);
        Notification fg = SchedulerNotifier.buildPracticeNotification(this, job);
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                startForeground(FOREGROUND_ID, fg, ServiceInfo.FOREGROUND_SERVICE_TYPE_SHORT_SERVICE);
            } else {
                startForeground(FOREGROUND_ID, fg);
            }
        } catch (RuntimeException e) {
            Log.w(TAG, "Foreground service start failed; falling back to notification", e);
            SchedulerNotifier.showPractice(this, job);
            stopSelf(startId);
            return START_NOT_STICKY;
        }

        boolean shown = DailyPracticeOverlay.show(this, job, () -> stopSelf(startId));
        if (!shown) {
            SchedulerNotifier.showPractice(this, job);
            stopSelf(startId);
        }
        return START_NOT_STICKY;
    }

    @Override
    public void onTimeout(int startId) {
        DailyPracticeOverlay.dismiss();
        stopSelf(startId);
    }

    @Override
    public void onDestroy() {
        DailyPracticeOverlay.dismiss();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            stopForeground(STOP_FOREGROUND_REMOVE);
        } else {
            stopForeground(true);
        }
        super.onDestroy();
    }

    @Nullable
    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    private static String nonNull(@Nullable String s) {
        return s == null ? "" : s;
    }
}
