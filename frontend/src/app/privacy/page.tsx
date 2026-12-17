import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = {
  title: 'Privacy Policy & Data Deletion — LabNinja',
  description: 'Privacy Policy, permissions disclosure, and account deletion instructions for LabNinja.',
};

export default function PrivacyPolicyPage() {
  return (
    <main className="mx-auto max-w-3xl px-6 py-12 text-foreground">
      <div className="mb-8 flex items-center justify-between border-b border-border pb-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Privacy Policy &amp; Data Deletion</h1>
          <p className="mt-1 text-sm text-muted-foreground">LabNinja (com.labsninja.app) • Effective December 2026</p>
        </div>
        <Link
          href="/login"
          className="rounded-md border border-border px-3 py-1.5 text-sm font-medium hover:bg-muted"
        >
          Back to App
        </Link>
      </div>

      <div className="space-y-6 text-sm leading-relaxed text-foreground/90">
        <section>
          <h2 className="mb-2 text-base font-semibold text-foreground">1. Information We Collect</h2>
          <ul className="list-disc space-y-1.5 pl-5">
            <li>
              <strong>Account Information:</strong> Email address, display name, and authentication credentials used to
              sign in and sync your workspace across devices.
            </li>
            <li>
              <strong>Learning &amp; Productivity Data:</strong> Tasks, reminders, notes, lab progress, workbooks, and
              AI study sessions you create in LabNinja.
            </li>
            <li>
              <strong>Microphone / Voice Input:</strong> If you use voice dictation or the voice tutor, audio is captured
              only while actively recording and processed to transcribe your speech.
            </li>
            <li>
              <strong>Device &amp; Notification Tokens:</strong> Push notification tokens (FCM) and local alarm schedules
              used solely to deliver reminders and scheduled updates you configure.
            </li>
          </ul>
        </section>

        <section>
          <h2 className="mb-2 text-base font-semibold text-foreground">2. How We Use Your Data</h2>
          <p>
            Your data is used strictly to provide and sync LabNinja&apos;s features (AI LMS, Career Studio, To-Do
            Scheduler, and practice labs), authenticate your account, and deliver requested reminders or notifications. We
            do not sell your personal data or share it with third-party advertisers.
          </p>
        </section>

        <section>
          <h2 className="mb-2 text-base font-semibold text-foreground">3. Android App Permissions</h2>
          <ul className="list-disc space-y-1.5 pl-5">
            <li>
              <strong>Notifications &amp; Exact Alarms:</strong> Used to trigger task reminders and scheduled AI runs on
              time.
            </li>
            <li>
              <strong>Microphone (Record Audio):</strong> Used only when you tap voice input for dictation or voice
              practice.
            </li>
            <li>
              <strong>Internet:</strong> Required to load the LabNinja web application and sync your account data.
            </li>
          </ul>
        </section>

        <section>
          <h2 className="mb-2 text-base font-semibold text-foreground">4. Data Retention &amp; Account Deletion</h2>
          <p>
            We retain your account and workspace data for as long as your account is active. You may request complete
            deletion of your account and all associated personal data at any time by:
          </p>
          <ul className="mt-2 list-disc space-y-1.5 pl-5">
            <li>
              Signing in to LabNinja and contacting your workspace administrator or using the account settings page, or
            </li>
            <li>
              Sending an email from your registered email address to{' '}
              <a href="mailto:support@labsninja.app" className="underline">
                support@labsninja.app
              </a>{' '}
              with the subject line <strong>&ldquo;Delete My LabNinja Account&rdquo;</strong>.
            </li>
          </ul>
          <p className="mt-2 text-muted-foreground">
            Verified deletion requests are processed within 30 days, after which your profile, tasks, and synced
            records are permanently removed.
          </p>
        </section>
      </div>
    </main>
  );
}
