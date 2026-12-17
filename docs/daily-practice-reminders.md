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
or a database migration. Standard notification style does not need overlay permission. Closing the app normally is different from force-stopping it.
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

## Large Android overlay (optional)

For an Oremus-style card, install a LabNinja Android build that includes the Daily Practice overlay bridge.
In **bell → Notification settings**, enable closed-app Daily Practice, turn on **Large overlay**, then choose
**Allow Labs Ninja to appear on top** and grant the permission in Android Settings. On a Galaxy this may be called
**Appear on top**. Return to Labs Ninja, choose **Test Daily Practice overlay**, then switch to your home screen.

The large card shows the question, an **×** and a **Practice** button. Practice opens the matching dated question
with the answer hidden. The card disappears after 45 seconds, when you lock the device, or when you dismiss it.
If Android blocks the overlay, the phone is locked, Do Not Disturb is active, or the Android category is not set
to alert, Labs Ninja uses the regular Daily Practice notification instead, subject to your Android settings.
It does not wake the display, cover the lock screen or read anything from other apps. Turning off Large overlay
returns this reminder to standard notifications; you can also revoke Appear on top in Android Settings.

Before release, test both styles from a cold app on a physical Galaxy: grant and deny permission, lock/unlock, check
Do Not Disturb, dismiss, tap Practice, retime/disable the reminder, reboot, and make sure To-do alerts are unaffected.
This native change needs an APK update and a matching web deployment; a Vercel preview alone cannot test the overlay.
