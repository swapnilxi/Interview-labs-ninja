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
        if (!job.wantsOverlay() || !overlayAllowed(context)) {
            SchedulerNotifier.showPractice(context, job);
            return;
        }
        // Host the overlay in a short-lived foreground service so Android 14+ / Samsung One UI doesn't
        // freeze the BroadcastReceiver process and tear down the overlay on the home screen.
        try {
            DailyPracticeOverlayService.start(context, job);
        } catch (RuntimeException unavailable) {
            if (!show(context, job, null)) SchedulerNotifier.showPractice(context, job);
        }
    }

    private static boolean overlayAllowed(Context context) {
        if (!permission(context) || !SchedulerNotifier.allowed(context)) return false;
        PowerManager power = context.getSystemService(PowerManager.class);
        KeyguardManager keyguard = context.getSystemService(KeyguardManager.class);
        NotificationManager notifications = context.getSystemService(NotificationManager.class);
        if (power == null || keyguard == null || !power.isInteractive() || keyguard.isKeyguardLocked()
            || notifications == null) {
            return false;
        }
        int filter = notifications.getCurrentInterruptionFilter();
        if (filter != NotificationManager.INTERRUPTION_FILTER_ALL
            && filter != NotificationManager.INTERRUPTION_FILTER_PRIORITY) {
            return false;
        }
        NotificationChannel channel = notifications.getNotificationChannel(SchedulerNotifier.PRACTICE_CHANNEL);
        return channel != null && channel.getImportance() >= NotificationManager.IMPORTANCE_HIGH;
    }

    static boolean show(Context app, Job job, Runnable onFinished) {
        if (!overlayAllowed(app)) return false;
        if (closeCurrent != null) closeCurrent.run();
        try {
            Context context = app;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                try {
                    DisplayManager displays = app.getSystemService(DisplayManager.class);
                    Display display = displays == null ? null : displays.getDisplay(Display.DEFAULT_DISPLAY);
                    if (display != null) {
                        context = app.createDisplayContext(display).createWindowContext(
                            WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY, null
                        );
                    }
                } catch (RuntimeException ignored) {
                    // Fall back to the Service/Application context if createWindowContext fails on OEM ROMs.
                    context = app;
                }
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
            card.setPadding(dp(context, 20), dp(context, 14), dp(context, 20), dp(context, 18));
            card.setBackground(borderedBackground(bg, dark ? 0xFF323759 : 0xFFDCD6FE, dp(context, 24)));
            card.setElevation(dp(context, 14));
            card.setFilterTouchesWhenObscured(true);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) card.setAccessibilityPaneTitle(job.title);

            LinearLayout row = new LinearLayout(context);
            row.setGravity(Gravity.CENTER_VERTICAL);
            TextView pill = text(context, "⚡ DAILY WARM-UP", 11, accent, true);
            pill.setPadding(dp(context, 10), dp(context, 4), dp(context, 10), dp(context, 4));
            pill.setBackground(background(dark ? 0xFF272A44 : 0xFFEDE9FE, dp(context, 999)));
            row.addView(pill, new LinearLayout.LayoutParams(-2, -2));
            View spacer = new View(context);
            row.addView(spacer, new LinearLayout.LayoutParams(0, 1, 1));
            TextView timerBadge = text(context, (DISPLAY_MS / 1000) + "s", 12, muted, true);
            timerBadge.setPadding(0, 0, dp(context, 8), 0);
            row.addView(timerBadge, new LinearLayout.LayoutParams(-2, -2));
            TextView close = button(context, "×", muted, bg);
            close.setContentDescription("Dismiss Daily Practice");
            row.addView(close, new LinearLayout.LayoutParams(dp(context, 40), dp(context, 40)));
            card.addView(row);

            TextView question = text(context, job.body, 20, ink, true);
            question.setMaxLines(6);
            question.setLineSpacing(dp(context, 3), 1.0f);
            question.setEllipsize(android.text.TextUtils.TruncateAt.END);
            LinearLayout.LayoutParams q = new LinearLayout.LayoutParams(-1, -2);
            q.topMargin = dp(context, 10);
            q.bottomMargin = dp(context, 14);
            card.addView(question, q);

            String answerText = job.answer == null ? "" : job.answer.trim();
            TextView answerView = null;
            TextView toggleAnswer = null;
            if (!answerText.isEmpty()) {
                answerView = text(context, "💡 " + answerText, 14, ink, false);
                answerView.setLineSpacing(dp(context, 2), 1.0f);
                answerView.setPadding(dp(context, 14), dp(context, 12), dp(context, 14), dp(context, 12));
                answerView.setBackground(borderedBackground(dark ? 0xFF22253A : 0xFFF3EFFE, dark ? 0xFF3E3868 : 0xFFC4B5FD, dp(context, 14)));
                answerView.setVisibility(View.GONE);
                LinearLayout.LayoutParams aParams = new LinearLayout.LayoutParams(-1, -2);
                aParams.bottomMargin = dp(context, 14);
                card.addView(answerView, aParams);
            }

            LinearLayout actions = new LinearLayout(context);
            actions.setOrientation(LinearLayout.HORIZONTAL);
            if (answerView != null) {
                toggleAnswer = button(context, "Reveal Answer", accent, dark ? 0xFF272A40 : 0xFFEDE9FE);
                LinearLayout.LayoutParams tParams = new LinearLayout.LayoutParams(0, dp(context, 48), 1);
                tParams.rightMargin = dp(context, 8);
                actions.addView(toggleAnswer, tParams);
            }
            TextView practice = button(context, "Practice →", Color.WHITE, 0xFF5336A0);
            LinearLayout.LayoutParams cta = new LinearLayout.LayoutParams(0, dp(context, 48), 1);
            actions.addView(practice, cta);
            card.addView(actions, new LinearLayout.LayoutParams(-1, -2));

            int width = Math.min(dp(context, 460), context.getResources().getDisplayMetrics().widthPixels - dp(context, 32));
            if (width <= dp(context, 200)) return false;
            WindowManager.LayoutParams params = new WindowManager.LayoutParams(
                width, WindowManager.LayoutParams.WRAP_CONTENT, WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE | WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL,
                PixelFormat.TRANSLUCENT
            );
            params.gravity = Gravity.TOP | Gravity.CENTER_HORIZONTAL;
            params.y = dp(context, 44);
            params.setTitle("LabNinja Daily Practice");
            manager.addView(card, params);
            pulse(app, 35);
            NotificationSoundPlayer.play(app, 3);
            final long[] deadline = { android.os.SystemClock.elapsedRealtime() + DISPLAY_MS };
            Runnable[] removeRef = new Runnable[1];
            Runnable watch = new Runnable() {
                @Override
                public void run() {
                    long leftMs = deadline[0] - android.os.SystemClock.elapsedRealtime();
                    if (leftMs <= 0 || !overlayAllowed(app)) {
                        // Missed overlay (timed out or phone locked): keep a standard notification in the shade.
                        SchedulerNotifier.showPractice(app, job);
                        if (removeRef[0] != null) removeRef[0].run();
                    } else {
                        timerBadge.setText(Math.max(1, (int) Math.ceil(leftMs / 1000.0)) + "s");
                        MAIN.postDelayed(this, 1000);
                    }
                }
            };
            Runnable remove = () -> {
                MAIN.removeCallbacks(watch);
                NotificationSoundPlayer.stop();
                try { manager.removeViewImmediate(card); } catch (RuntimeException ignored) { /* already gone */ }
                closeCurrent = null;
                if (onFinished != null) onFinished.run();
            };
            removeRef[0] = remove;
            closeCurrent = remove;
            close.setOnClickListener(view -> remove.run());
            if (toggleAnswer != null && answerView != null) {
                final TextView ans = answerView;
                final TextView tog = toggleAnswer;
                tog.setOnClickListener(view -> {
                    pulse(app, 18);
                    boolean showing = ans.getVisibility() == View.VISIBLE;
                    ans.setVisibility(showing ? View.GONE : View.VISIBLE);
                    tog.setText(showing ? "Reveal Answer" : "Hide Answer");
                    // Give the user a fresh 45s window to finish reading after toggling.
                    deadline[0] = android.os.SystemClock.elapsedRealtime() + DISPLAY_MS;
                    timerBadge.setText((DISPLAY_MS / 1000) + "s");
                });
            }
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

    private static void pulse(Context context, long ms) {
        try {
            android.os.Vibrator v = context.getSystemService(android.os.Vibrator.class);
            if (v == null || !v.hasVibrator()) return;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                v.vibrate(android.os.VibrationEffect.createOneShot(ms, android.os.VibrationEffect.DEFAULT_AMPLITUDE));
            } else {
                v.vibrate(ms);
            }
        } catch (RuntimeException ignored) {
            /* haptic optional */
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

    private static GradientDrawable borderedBackground(int color, int strokeColor, float radius) {
        GradientDrawable shape = background(color, radius);
        shape.setStroke(2, strokeColor);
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
