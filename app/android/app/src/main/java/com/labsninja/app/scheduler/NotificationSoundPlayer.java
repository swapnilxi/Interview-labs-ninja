package com.labsninja.app.scheduler;

import android.content.Context;
import android.media.AudioAttributes;
import android.media.AudioManager;
import android.media.MediaPlayer;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import com.labsninja.app.R;
import java.io.IOException;

/**
 * Plays the bundled R.raw.notification sound N times (1x standard, 2x daily reminder, 3x overlay),
 * overriding Android's default notification sound while still respecting Silent/Vibrate ringer modes.
 */
final class NotificationSoundPlayer {

    private static final String TAG = "LabNinjaSound";
    private static final Handler MAIN = new Handler(Looper.getMainLooper());
    private static final long REPEAT_GAP_MS = 150;
    private static MediaPlayer activePlayer;
    private static int generation = 0;

    private NotificationSoundPlayer() {}

    static Uri soundUri(Context ctx) {
        return Uri.parse("android.resource://" + ctx.getPackageName() + "/" + R.raw.notification);
    }

    static AudioAttributes notificationAudioAttributes() {
        return new AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_NOTIFICATION)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
            .build();
    }

    static void play(Context ctx, int times) {
        if (times <= 0) return;
        Context app = ctx.getApplicationContext();
        MAIN.post(() -> {
            generation++;
            startPlayback(app, times, generation);
        });
    }

    static void stop() {
        MAIN.post(() -> {
            generation++;
            if (activePlayer != null) {
                release(activePlayer);
                activePlayer = null;
            }
        });
    }

    private static void startPlayback(Context app, int remaining, int gen) {
        if (remaining <= 0 || gen != generation) return;
        AudioManager audio = app.getSystemService(AudioManager.class);
        if (audio != null && audio.getRingerMode() != AudioManager.RINGER_MODE_NORMAL) return;

        if (activePlayer != null) {
            release(activePlayer);
            activePlayer = null;
        }

        MediaPlayer mp = new MediaPlayer();
        try {
            mp.setAudioAttributes(notificationAudioAttributes());
            mp.setDataSource(app, soundUri(app));
            mp.setOnCompletionListener(player -> {
                if (activePlayer == player) activePlayer = null;
                release(player);
                if (remaining > 1 && gen == generation) {
                    MAIN.postDelayed(() -> startPlayback(app, remaining - 1, gen), REPEAT_GAP_MS);
                }
            });
            mp.setOnErrorListener((player, what, extra) -> {
                if (activePlayer == player) activePlayer = null;
                release(player);
                return true;
            });
            mp.prepare();
            activePlayer = mp;
            mp.start();
        } catch (IOException | RuntimeException e) {
            Log.w(TAG, "Failed to play notification sound", e);
            release(mp);
        }
    }

    private static void release(MediaPlayer mp) {
        try {
            if (mp.isPlaying()) mp.stop();
        } catch (IllegalStateException ignored) {
            /* already stopped */
        }
        try {
            mp.release();
        } catch (RuntimeException ignored) {
            /* already released */
        }
    }
}
