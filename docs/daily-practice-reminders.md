# Daily Practice reminders

Daily Sessions → Practice includes a one-question warm-up drawn from a built-in 28-question rotation
(DSA, Computer Vision, System Design and behavioral). This does not generate, start, complete or replace the existing
ten-question session. The question is stable for a given local calendar date; the answer starts hidden each time the
card is opened. Notification text includes the question, never the answer.

## Turn it on or change it

1. Open Labs Ninja's bell → Notification settings.
2. Turn on **Daily Practice reminder** and choose **Remind me from** (device local time).
3. In the installed Android app, enable **Remind me when the Android app is closed** and allow notifications.
   Tap **Test Daily Practice notification**, then leave the app and tap the resulting notification.
4. Android's system notification settings for LabNinja have a separate **Daily Practice** category after the
   first successful schedule. Depending on the phone, that category controls sound, vibration, and pop-up
   behavior separately from To-Do and Scheduler alerts. Samsung phones may need **Settings → Notifications →
   Advanced settings → Manage notification categories for each app** enabled to expose those controls.

The Android app uses its existing Capacitor Local Notifications plugin. It schedules one question per day for
the next 21 occurrences and renews the schedule when Labs Ninja is reopened. It does not need Firebase, cron,
a database migration, or an overlay permission. Closing the app normally is different from force-stopping it.
Timing, heads-up appearance and lock-screen visibility are controlled by Android; exact timing depends on
the device's alarm permission and battery settings. On the web, the reminder runs while Labs Ninja is open;
it is not a closed-browser push schedule.

## Release checks

- Verify a logged-in browser can show, hide and hide again after reload. A dated notification link should open the
  same question it advertised, even on the following day. Make sure full Daily Sessions still start normally.
- On a physical Android phone, turn on the closed-app reminder. Verify the **Daily Practice** category, run the
  test with the app closed, expand the notification, then tap **Practice**. The question should match and the answer
  must remain hidden until revealed. Repeat from a cold launch. Check denied permissions, disabling or changing the
  reminder time, reboot, and that a separate To-Do alert still works. Test system appearance on Samsung One UI.
- Run `cd frontend && node --test scripts/daily-practice.test.mjs` for date, clock and scheduling regression checks.
