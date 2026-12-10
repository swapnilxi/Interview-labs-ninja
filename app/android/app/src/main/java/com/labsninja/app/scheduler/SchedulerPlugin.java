package com.labsninja.app.scheduler;

import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.provider.Settings;
import androidx.core.app.NotificationManagerCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.labsninja.app.scheduler.SchedulerStore.Config;
import com.labsninja.app.scheduler.SchedulerStore.Job;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.json.JSONObject;

/**
 * JS face of the native scheduler. The web app computes every upcoming occurrence of its reminders and AI jobs and
 * hands the whole list over with sync(); from then on the alarms fire with the app closed (SchedulerReceiver).
 * Capacitor runs these methods on its plugin thread, so the SharedPreferences writes stay off the UI thread.
 */
@CapacitorPlugin(name = "LabNinjaScheduler")
public class SchedulerPlugin extends Plugin {

    /** sync({ origin, apiBase, token, ai, jobs }): replaces the whole job set. Resolves { scheduled, exact }. */
    @PluginMethod
    public void sync(PluginCall call) {
        JSArray rawJobs = call.getArray("jobs");
        if (rawJobs == null) {
            call.reject("jobs must be an array");
            return;
        }
        Map<String, Job> incoming = new LinkedHashMap<>();
        for (int i = 0; i < rawJobs.length(); i++) {
            JSONObject o = rawJobs.optJSONObject(i);
            Job job = o == null ? null : Job.fromJson(o);
            if (job != null) incoming.put(job.key, job);
        }
        Config config = new Config(
            call.getString("origin"),
            call.getString("apiBase"),
            call.getString("token"),
            call.getObject("ai", new JSObject())
        );

        Context ctx = getContext();
        int scheduled = 0;
        synchronized (SchedulerStore.LOCK) {
            Map<String, Job> stored = SchedulerStore.jobs(ctx);
            // Task reminders (syncTasks) share the store: leave them alone here.
            List<Job> keep = SchedulerAlarms.reconcileGroup(ctx, stored, incoming.values(), false, true);
            SchedulerStore.save(ctx, config, keep);
            long now = System.currentTimeMillis();
            for (Job job : keep) {
                if (job.at > now && !SchedulerStore.isTaskKey(job.key) && !job.isPractice()) scheduled++;
            }
        }
        JSObject result = new JSObject();
        result.put("scheduled", scheduled);
        result.put("exact", SchedulerAlarms.exactAllowed(ctx));
        call.resolve(result);
    }

    /**
     * syncTasks({ origin, apiBase, token, enabled, jobs }): replaces the task reminders (jobs of kind "task", keys
     * "task:<id>@<remind_at>") and keeps the login link fresh for TaskRefresh, which re-fetches them between app opens.
     * enabled false clears them and stops the refresh. Resolves { scheduled, exact }.
     */
    @PluginMethod
    public void syncTasks(PluginCall call) {
        JSArray rawJobs = call.getArray("jobs");
        if (rawJobs == null) {
            call.reject("jobs must be an array");
            return;
        }
        boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", true));
        Map<String, Job> incoming = new LinkedHashMap<>();
        if (enabled) {
            for (int i = 0; i < rawJobs.length(); i++) {
                JSONObject o = rawJobs.optJSONObject(i);
                Job job = o == null ? null : Job.fromJson(o);
                if (job != null && "task".equals(job.kind) && SchedulerStore.isTaskKey(job.key)) incoming.put(job.key, job);
            }
        }
        Context ctx = getContext();
        int scheduled = 0;
        synchronized (SchedulerStore.LOCK) {
            Config config = SchedulerStore.config(ctx).withLink(call.getString("origin"), call.getString("apiBase"), call.getString("token"));
            Map<String, Job> stored = SchedulerStore.jobs(ctx);
            List<Job> keep = SchedulerAlarms.reconcileGroup(ctx, stored, incoming.values(), true, true);
            SchedulerStore.save(ctx, config, keep);
            SchedulerStore.setTasksOn(ctx, enabled);
            long now = System.currentTimeMillis();
            for (Job job : keep) {
                if (job.at > now && SchedulerStore.isTaskKey(job.key)) scheduled++;
            }
        }
        if (enabled) SchedulerAlarms.armRefresh(ctx, TaskRefresh.REFRESH_MS);
        else SchedulerAlarms.cancelRefresh(ctx);
        JSObject result = new JSObject();
        result.put("scheduled", scheduled);
        result.put("exact", SchedulerAlarms.exactAllowed(ctx));
        call.resolve(result);
    }

    /** Android Settings is the only place that can grant this special permission. */
    @PluginMethod
    public void practiceOverlayStatus(PluginCall call) {
        JSObject status = new JSObject();
        status.put("supported", DailyPracticeOverlay.supported());
        status.put("allowed", DailyPracticeOverlay.permission(getContext()));
        call.resolve(status);
    }

    @PluginMethod
    public void openPracticeOverlaySettings(PluginCall call) {
        if (!DailyPracticeOverlay.supported()) {
            call.reject("Overlay is not supported on this Android version");
            return;
        }
        getActivity().runOnUiThread(() -> {
            try {
                getActivity().startActivity(new Intent(
                    Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:" + getContext().getPackageName())
                ));
                call.resolve();
            } catch (RuntimeException e) {
                call.reject("Could not open Android overlay settings", e);
            }
        });
    }

    @PluginMethod
    public void syncPractice(PluginCall call) {
        JSArray raw = call.getArray("jobs");
        if (raw == null || raw.length() > 21) {
            call.reject("Invalid Daily Practice schedule");
            return;
        }
        boolean overlay = Boolean.TRUE.equals(call.getBoolean("overlay", false));
        long now = System.currentTimeMillis();
        Map<String, Job> incoming = new LinkedHashMap<>();
        for (int i = 0; i < raw.length(); i++) {
            Job job = practiceJob(raw.optJSONObject(i), overlay, false, now);
            if (job == null) continue; // a due occurrence can pass while crossing the bridge
            incoming.put(job.key, job);
        }
        Context ctx = getContext();
        if (!incoming.isEmpty()) SchedulerNotifier.ensurePracticeChannel(ctx);
        synchronized (SchedulerStore.LOCK) {
            Map<String, Job> all = SchedulerStore.jobs(ctx);
            Map<String, Job> old = new LinkedHashMap<>();
            all.values().removeIf(job -> {
                if (!job.isPractice()) return false;
                old.put(job.key, job);
                return true;
            });
            Job test = old.get("practice:test");
            if (test != null && !incoming.isEmpty() && test.wantsOverlay() == overlay && test.at > now - 120_000) {
                incoming.put(test.key, test);
            }
            List<Job> kept = SchedulerAlarms.reconcile(ctx, old, incoming.values(), true);
            List<Job> merged = new java.util.ArrayList<>(all.values());
            merged.addAll(kept);
            SchedulerStore.saveJobs(ctx, merged);
            if (kept.size() < incoming.size()) {
                call.reject("Android could not queue every Daily Practice alert");
                return;
            }
        }
        if (!overlay || incoming.isEmpty()) DailyPracticeOverlay.dismiss();
        call.resolve();
    }

    @PluginMethod
    public void testPractice(PluginCall call) {
        Job job = practiceJob(call.getData(), Boolean.TRUE.equals(call.getBoolean("overlay", false)), true, System.currentTimeMillis());
        Context ctx = getContext();
        if (job == null || !SchedulerNotifier.allowed(ctx)) {
            call.reject("Daily Practice test notification is not available");
            return;
        }
        SchedulerNotifier.ensurePracticeChannel(ctx);
        synchronized (SchedulerStore.LOCK) {
            Map<String, Job> all = SchedulerStore.jobs(ctx);
            Job old = all.remove(job.key);
            Map<String, Job> previous = old == null ? java.util.Collections.emptyMap()
                : java.util.Collections.singletonMap(old.key, old);
            List<Job> armed = SchedulerAlarms.reconcile(ctx, previous, java.util.Collections.singleton(job), false);
            List<Job> merged = new java.util.ArrayList<>(all.values());
            merged.addAll(armed);
            SchedulerStore.saveJobs(ctx, merged);
            if (armed.isEmpty()) {
                call.reject("Android did not schedule the Daily Practice test");
                return;
            }
        }
        call.resolve();
    }

    /** Only a bounded, dated Daily Sessions card can be queued here; no arbitrary overlay links or actions. */
    private static Job practiceJob(JSONObject json, boolean overlay, boolean test, long now) {
        String date = SchedulerStore.str(json, "date");
        String body = SchedulerStore.str(json, "body");
        if (date == null || !date.matches("[0-9]{4}-[0-9]{2}-[0-9]{2}") || body == null
            || body.trim().isEmpty() || body.length() > 280) return null;
        long at = json.optLong("at", 0);
        if (at <= now || at - now > (test ? 60_000L : 23 * 86_400_000L)) return null;
        String answer = SchedulerStore.str(json, "answer");
        if (answer != null && answer.length() > 600) answer = answer.substring(0, 600);
        return Job.practice(date, at, body, answer, overlay, test);
    }

    /** batteryStatus(): resolves { unrestricted } (true when battery optimisation is off for the app, or not a thing). */
    @PluginMethod
    public void batteryStatus(PluginCall call) {
        JSObject result = new JSObject();
        result.put("unrestricted", batteryUnrestricted());
        call.resolve(result);
    }

    /**
     * requestBatteryExemption(): opens Android's battery optimization settings screen so the user can set LabNinja to
     * "Unrestricted" without requiring the Play-restricted REQUEST_IGNORE_BATTERY_OPTIMIZATIONS permission.
     * Resolves { unrestricted } as it stands once the settings screen was opened.
     */
    @PluginMethod
    public void requestBatteryExemption(PluginCall call) {
        if (!batteryUnrestricted()) {
            try {
                getContext().startActivity(
                    new android.content.Intent(android.provider.Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)
                        .addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK)
                );
            } catch (RuntimeException ignored) {
                /* no such screen on this phone */
            }
        }
        batteryStatus(call);
    }

    private boolean batteryUnrestricted() {
        if (android.os.Build.VERSION.SDK_INT < android.os.Build.VERSION_CODES.M) return true;
        android.os.PowerManager pm = getContext().getSystemService(android.os.PowerManager.class);
        return pm == null || pm.isIgnoringBatteryOptimizations(getContext().getPackageName());
    }

    /** status(): resolves { exact, notifications, pending } (pending = stored jobs still in the future). */
    @PluginMethod
    public void status(PluginCall call) {
        Context ctx = getContext();
        long now = System.currentTimeMillis();
        int pending = 0;
        for (Job job : SchedulerStore.jobs(ctx).values()) {
            if (job.at > now) pending++;
        }
        JSObject result = new JSObject();
        result.put("exact", SchedulerAlarms.exactAllowed(ctx));
        result.put("notifications", NotificationManagerCompat.from(ctx).areNotificationsEnabled());
        result.put("pending", pending);
        // 3 = this build also exposes the isolated Daily Practice queue and overlay settings.
        result.put("version", 3);
        result.put("unrestricted", batteryUnrestricted());
        call.resolve(result);
    }

    /** Debug-only helper for MainActivity to trigger a Daily Practice overlay card via ADB. */
    public static void testOverlay(Context context) {
        String today = new java.text.SimpleDateFormat("yyyy-MM-dd", java.util.Locale.US).format(new java.util.Date());
        Job job = Job.practice(
            today,
            System.currentTimeMillis(),
            "What is the time complexity of building a heap from an unsorted array?",
            "O(n) using bottom-up heapify — most nodes are near the leaves and only sift down a few levels.",
            true,
            true
        );
        DailyPracticeOverlay.deliver(context.getApplicationContext(), job);
    }

    /** clear(): cancels every alarm and forgets everything, token included (e.g. on sign-out). */
    @PluginMethod
    public void clear(PluginCall call) {
        Context ctx = getContext();
        synchronized (SchedulerStore.LOCK) {
            for (String key : SchedulerStore.jobs(ctx).keySet()) SchedulerAlarms.cancel(ctx, key);
            SchedulerStore.clear(ctx);
        }
        SchedulerAlarms.cancelRefresh(ctx);
        DailyPracticeOverlay.dismiss();
        call.resolve();
    }
}
