package com.labsninja.app.scheduler;

import android.app.KeyguardManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.Context;
import android.content.Intent;
import android.content.res.Configuration;
import android.graphics.Color;
import android.graphics.PixelFormat;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.hardware.display.DisplayManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.provider.Settings;
import android.view.Display;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import android.widget.LinearLayout;
import android.widget.TextView;
import com.labsninja.app.MainActivity;
import com.labsninja.app.scheduler.SchedulerStore.Job;

/** A bounded, non-focus-stealing card, not a full-screen activity or an imitation of a system prompt. */
final class DailyPracticeOverlay {
    private static final Handler MAIN = new Handler(Looper.getMainLooper());
    private static final long DISPLAY_MS = 45_000;
    private static Runnable closeCurrent;

    private DailyPracticeOverlay() {}

    static boolean supported() {
        return Build.VERSION.SDK_INT >= Build.VERSION_CODES.O;
    }

    static boolean permission(Context context) {
        return supported() && Settings.canDrawOverlays(context);
    }

    static void dismiss() {
        MAIN.post(() -> {
            if (closeCurrent != null) closeCurrent.run();
        });
    }

    static void deliver(Context context, Job job) {
        // Drop stale alarms rather than stacking old study cards after waking an idle device.
        long lateMs = System.currentTimeMillis() - job.at;
        if (lateMs > ("practice:test".equals(job.key) ? 120_000 : 3_600_000)) return;
        if (!SchedulerNotifier.allowed(context)) return;
        SchedulerNotifier.ensurePracticeChannel(context);
        if (!job.wantsOverlay() || !show(context, job)) SchedulerNotifier.showPractice(context, job);
    }

    private static boolean overlayAllowed(Context context) {
        if (!permission(context) || !SchedulerNotifier.allowed(context)) return false;
        PowerManager power = context.getSystemService(PowerManager.class);
        KeyguardManager keyguard = context.getSystemService(KeyguardManager.class);
        NotificationManager notifications = context.getSystemService(NotificationManager.class);
        if (power == null || keyguard == null || !power.isInteractive() || keyguard.isKeyguardLocked()
            || notifications == null || notifications.getCurrentInterruptionFilter() != NotificationManager.INTERRUPTION_FILTER_ALL) {
            return false;
        }
        NotificationChannel channel = notifications.getNotificationChannel(SchedulerNotifier.PRACTICE_CHANNEL);
        return channel != null && channel.getImportance() >= NotificationManager.IMPORTANCE_HIGH;
    }

    private static boolean show(Context app, Job job) {
        if (!overlayAllowed(app)) return false;
        if (closeCurrent != null) closeCurrent.run();
        try {
            Context context = app;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                DisplayManager displays = app.getSystemService(DisplayManager.class);
                Display display = displays == null ? null : displays.getDisplay(Display.DEFAULT_DISPLAY);
                if (display == null) return false;
                context = app.createDisplayContext(display).createWindowContext(
                    WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY, null
                );
            }
            WindowManager manager = context.getSystemService(WindowManager.class);
            if (manager == null) return false;
            LinearLayout card = new LinearLayout(context);
            boolean dark = (context.getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK)
                == Configuration.UI_MODE_NIGHT_YES;
            int bg = dark ? 0xFF171928 : 0xFFF8F7FE;
            int ink = dark ? 0xFFF4F1FF : 0xFF191A32;
            int muted = dark ? 0xFFCAC3DE : 0xFF58516B;
            int accent = dark ? 0xFFE0D4FF : 0xFF4E3297;
            card.setOrientation(LinearLayout.VERTICAL);
            card.setPadding(dp(context, 20), dp(context, 12), dp(context, 20), dp(context, 18));
            card.setBackground(background(bg, dp(context, 24)));
            card.setElevation(dp(context, 12));
            card.setFilterTouchesWhenObscured(true);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) card.setAccessibilityPaneTitle(job.title);

            LinearLayout row = new LinearLayout(context);
            row.setGravity(Gravity.CENTER_VERTICAL);
            TextView title = text(context, job.title, 15, ink, true);
            row.addView(title, new LinearLayout.LayoutParams(0, -2, 1));
            TextView close = button(context, "×", muted, bg);
            close.setContentDescription("Dismiss Daily Practice");
            row.addView(close, new LinearLayout.LayoutParams(dp(context, 48), dp(context, 48)));
            card.addView(row);

            TextView eyebrow = text(context, "ONE QUESTION · DAILY SESSIONS", 12, accent, true);
            card.addView(eyebrow);
            TextView question = text(context, job.body, 22, ink, true);
            question.setMaxLines(4);
            question.setEllipsize(android.text.TextUtils.TruncateAt.END);
            LinearLayout.LayoutParams q = new LinearLayout.LayoutParams(-1, -2);
            q.topMargin = dp(context, 8);
            q.bottomMargin = dp(context, 16);
            card.addView(question, q);
            TextView practice = button(context, "Practice", Color.WHITE, 0xFF5336A0);
            LinearLayout.LayoutParams cta = new LinearLayout.LayoutParams(-1, dp(context, 48));
            card.addView(practice, cta);

            int width = Math.min(dp(context, 460), context.getResources().getDisplayMetrics().widthPixels - dp(context, 32));
            if (width <= dp(context, 200)) return false;
            WindowManager.LayoutParams params = new WindowManager.LayoutParams(
                width, WindowManager.LayoutParams.WRAP_CONTENT, WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE | WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL,
                PixelFormat.TRANSLUCENT
            );
            params.gravity = Gravity.TOP | Gravity.CENTER_HORIZONTAL;
            params.y = dp(context, 24);
            params.setTitle("LabNinja Daily Practice");
            manager.addView(card, params);
            Runnable watch = new Runnable() {
                final long end = android.os.SystemClock.elapsedRealtime() + DISPLAY_MS;
                @Override
                public void run() {
                    if (android.os.SystemClock.elapsedRealtime() >= end || !overlayAllowed(app)) {
                        if (closeCurrent != null) closeCurrent.run();
                    } else MAIN.postDelayed(this, 1000);
                }
            };
            Runnable remove = () -> {
                MAIN.removeCallbacks(watch);
                try { manager.removeViewImmediate(card); } catch (RuntimeException ignored) { /* already gone */ }
                closeCurrent = null;
            };
            closeCurrent = remove;
            close.setOnClickListener(view -> remove.run());
            practice.setOnClickListener(view -> {
                try {
                    app.startActivity(new Intent(app, MainActivity.class)
                        .putExtra(MainActivity.EXTRA_HREF, job.href)
                        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP));
                } catch (RuntimeException restricted) {
                    SchedulerNotifier.showPractice(app, job);
                } finally {
                    remove.run();
                }
            });
            MAIN.postDelayed(watch, 1000);
            return true;
        } catch (RuntimeException unavailable) {
            // Permission can be revoked between checking and adding the view; the notification remains available.
            return false;
        }
    }

    private static int dp(Context context, int value) {
        return Math.round(value * context.getResources().getDisplayMetrics().density);
    }

    private static GradientDrawable background(int color, float radius) {
        GradientDrawable shape = new GradientDrawable();
        shape.setColor(color);
        shape.setCornerRadius(radius);
        return shape;
    }

    private static TextView text(Context context, String value, int sp, int color, boolean bold) {
        TextView view = new TextView(context);
        view.setText(value);
        view.setTextSize(sp);
        view.setTextColor(color);
        if (bold) view.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        return view;
    }

    private static TextView button(Context context, String value, int ink, int bg) {
        android.widget.Button view = new android.widget.Button(context);
        view.setText(value);
        view.setAllCaps(false);
        view.setTextSize(16);
        view.setTextColor(ink);
        view.setGravity(Gravity.CENTER);
        view.setBackground(background(bg, dp(context, 14)));
        view.setFilterTouchesWhenObscured(true);
        return view;
    }
}
