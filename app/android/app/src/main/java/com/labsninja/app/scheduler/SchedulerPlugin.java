package com.labsninja.app.scheduler;

import android.content.Context;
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
                if (job.at > now && !SchedulerStore.isTaskKey(job.key)) scheduled++;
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

    /** batteryStatus(): resolves { unrestricted } (true when battery optimisation is off for the app, or not a thing). */
    @PluginMethod
    public void batteryStatus(PluginCall call) {
        JSObject result = new JSObject();
        result.put("unrestricted", batteryUnrestricted());
        call.resolve(result);
    }

    /**
     * requestBatteryExemption(): Android's own "Stop optimising battery usage?" dialog (Allow / Deny). Some makers
     * (Xiaomi, Oppo, Vivo, Samsung's "sleeping apps") have a further switch the dialog can't reach; the guide covers it.
     * Resolves { unrestricted } as it stands once the dialog was opened.
     */
    @PluginMethod
    public void requestBatteryExemption(PluginCall call) {
        if (!batteryUnrestricted()) {
            try {
                android.content.Intent intent = new android.content.Intent(
                    android.provider.Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,
                    android.net.Uri.parse("package:" + getContext().getPackageName())
                ).addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(intent);
            } catch (RuntimeException e) {
                try {
                    getContext().startActivity(
                        new android.content.Intent(android.provider.Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)
                            .addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK)
                    );
                } catch (RuntimeException ignored) {
                    /* no such screen on this phone */
                }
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
        // 2 = this build takes task reminders (syncTasks) and has the battery methods.
        result.put("version", 2);
        result.put("unrestricted", batteryUnrestricted());
        call.resolve(result);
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
        call.resolve();
    }
}
