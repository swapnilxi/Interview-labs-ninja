package com.labsninja.app.scheduler;

import android.content.Context;
import android.util.Log;
import androidx.annotation.Nullable;
import com.labsninja.app.scheduler.SchedulerStore.Config;
import com.labsninja.app.scheduler.SchedulerStore.Job;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Task reminders with the app closed, including ones made on another device (the desktop, the Assistant).
 *
 * The web app hands the phone its task reminders whenever it runs (SchedulerPlugin.syncTasks). Between app opens this
 * class wakes up about every REFRESH_MS, fetches GET {apiBase}/todo/tasks/tree with the stored login token and arms an
 * alarm for every upcoming reminder, the same way the web code does (nativeReminders.ts `buildTaskJobs`: keep the two
 * rules in step). A wake-up only gets a short network window in Doze; when the fetch fails the alarms already set stay
 * as they are, and a 401 stops the refresh until the app syncs a fresh token.
 */
final class TaskRefresh {

    /** How often to look for reminders made elsewhere. Android batches it in Doze, so this is "about". */
    static final long REFRESH_MS = 20 * 60_000L;
    /** Same cap as the web side (nativeReminders.ts MAX_TASK_ALARMS). */
    static final int MAX_TASK_ALARMS = 100;

    private static final int TIMEOUT_MS = 8_000;
    private static final String TAG = "LabNinjaScheduler";

    private TaskRefresh() {}

    static void run(Context ctx) {
        if (!SchedulerStore.tasksOn(ctx)) return;
        Config config = SchedulerStore.config(ctx);
        if (config.token == null || config.token.isEmpty() || config.apiBase == null || config.apiBase.isEmpty()) return;
        int status = -1;
        JSONArray tree = null;
        try {
            HttpURLConnection conn = (HttpURLConnection) URI.create(trimSlash(config.apiBase) + "/todo/tasks/tree").toURL().openConnection();
            try {
                conn.setConnectTimeout(TIMEOUT_MS);
                conn.setReadTimeout(TIMEOUT_MS);
                conn.setRequestProperty("Authorization", "Bearer " + config.token);
                conn.setRequestProperty("Accept", "application/json");
                status = conn.getResponseCode();
                if (status == 200) tree = new JSONArray(read(conn.getInputStream()));
            } finally {
                conn.disconnect();
            }
        } catch (IOException | JSONException | IllegalArgumentException e) {
            Log.w(TAG, "Task refresh: " + e);
        }
        if (status == 401 || status == 403) return; // signed out: wait for the app to hand over a new token
        if (tree != null) {
            List<Job> wanted = jobsFrom(tree, config.origin, System.currentTimeMillis());
            synchronized (SchedulerStore.LOCK) {
                Map<String, Job> stored = SchedulerStore.jobs(ctx);
                SchedulerStore.saveJobs(ctx, SchedulerAlarms.reconcileGroup(ctx, stored, wanted, true, true));
            }
        }
        SchedulerAlarms.armRefresh(ctx, REFRESH_MS);
    }

    /** Upcoming reminders of open tasks (children included), soonest first, capped. */
    static List<Job> jobsFrom(JSONArray tree, @Nullable String origin, long now) {
        List<Job> jobs = new ArrayList<>();
        collect(tree, now, jobs);
        Collections.sort(jobs, (a, b) -> Long.compare(a.at, b.at));
        return jobs.size() > MAX_TASK_ALARMS ? new ArrayList<>(jobs.subList(0, MAX_TASK_ALARMS)) : jobs;
    }

    private static void collect(@Nullable JSONArray nodes, long now, List<Job> out) {
        if (nodes == null) return;
        for (int i = 0; i < nodes.length(); i++) {
            JSONObject task = nodes.optJSONObject(i);
            if (task == null) continue;
            collect(task.optJSONArray("children"), now, out);
            String remindAt = SchedulerStore.str(task, "remind_at");
            String status = SchedulerStore.str(task, "status");
            long id = task.optLong("id", 0);
            if (id <= 0 || remindAt == null || remindAt.isEmpty() || "done".equals(status) || "not_done".equals(status)) continue;
            long at = parseTime(remindAt);
            if (at <= now + 1000) continue;
            String title = SchedulerStore.str(task, "title");
            out.add(Job.task(id, at, remindAt, title == null ? "" : title, "/ai-todo?tab=today&task=" + id));
        }
    }

    /** Epoch ms of an ISO time as JavaScript's Date.parse reads it (no zone = this phone's local time), or -1. */
    static long parseTime(String iso) {
        if (android.os.Build.VERSION.SDK_INT < android.os.Build.VERSION_CODES.O) return parseTimeLegacy(iso);
        return parseTimeModern(iso);
    }

    /** Android 7 (no java.time): the forms the servers write, "...Z" or "...+05:30", with or without milliseconds. */
    private static long parseTimeLegacy(String iso) {
        for (String pattern : new String[] { "yyyy-MM-dd'T'HH:mm:ss.SSSXXX", "yyyy-MM-dd'T'HH:mm:ssXXX" }) {
            try {
                java.util.Date d = new java.text.SimpleDateFormat(pattern, java.util.Locale.US).parse(iso);
                if (d != null) return d.getTime();
            } catch (java.text.ParseException ignored) {
                /* try the next form */
            }
        }
        return -1;
    }

    @androidx.annotation.RequiresApi(android.os.Build.VERSION_CODES.O)
    private static long parseTimeModern(String iso) {
        try {
            return Instant.parse(iso).toEpochMilli();
        } catch (RuntimeException ignored) {
            /* not a plain UTC instant */
        }
        try {
            return OffsetDateTime.parse(iso).toInstant().toEpochMilli();
        } catch (RuntimeException ignored) {
            /* no offset */
        }
        try {
            return LocalDateTime.parse(iso).atZone(ZoneId.systemDefault()).toInstant().toEpochMilli();
        } catch (RuntimeException ignored) {
            return -1;
        }
    }

    private static String trimSlash(String base) {
        return base.endsWith("/") ? base.substring(0, base.length() - 1) : base;
    }

    private static String read(InputStream in) throws IOException {
        try (InputStream stream = in; ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            byte[] buffer = new byte[8192];
            int n;
            while ((n = stream.read(buffer)) != -1) out.write(buffer, 0, n);
            return out.toString(StandardCharsets.UTF_8.name());
        }
    }
}
