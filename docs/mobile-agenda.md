# Mobile navigation, review and lesson agenda

The student shell now has Home, Review, Games, Library and Progress. Spanish labels follow the active course. The bottom bar is only displayed at widths up to 768px; desktop uses the top navigation. Account/settings/search/history remain in the avatar menu.

Home is ordered as welcome/checklist, next lesson, journey, feed, localized news and recommendations. Its checklist shows Daily and course-specific Daily Review completion, plus the profile streak. Opening Home reads Daily availability without creating an Auto-Pilot assignment; the Review keeps its existing assignment creation flow. Interactive accents use blue-lilac while achievements retain gold.

Review reuses the current Daily assignment/answer flow and flashcard study engine. It only displays the due review batch, the Daily inline, the three latest material records and older pending tasks. Games retains assigned decks and their mastery meters. Existing week IDs, submissions, flashcard progress, XP and game scores are not migrated or replaced.

## Calendar

- `lesson_series`: student/course, plan, and weekly rule segments. Each rule stores its own IANA time zone, local start/end dates, weekdays, wall-clock time, duration, optional Meet URL and week ID.
- `lesson_occurrences`: sparse exceptions keyed by `seriesId_originalDate`. Moving an occurrence preserves this identity, its material link, and its registration state. Changing a series does not erase detached exceptions or registered occurrences.
- `lesson_breaks`: inclusive local date periods for one student or all students in a course.

Recurrence expands using Temporal and IANA zone rules, not a fixed UTC offset. The card converts the next valid occurrence into the student's browser time zone and shows that zone explicitly. The source agenda's time zone stays fixed across devices. Nonexistent/ambiguous initial local times are rejected; future daylight-saving gaps use Temporal's compatible forward adjustment and overlaps occur once.

Foundation and Fluency last 60 minutes. Performance accepts 15–480 minutes. The optional material selected when creating a pattern belongs to its first occurrence; it is not repeatedly overwritten by later registrations. Other occurrences can link their own weeks. Multiple weekly days can share one time; add another weekly pattern for different times. A per-occurrence edit does not change subsequent meetings. Following edits segment the rule, preserving past rules. Cancelled occurrences and recess periods do not become pending registrations. No existing student receives an invented schedule: the teacher registers their real start date and pattern first.

## Quick registration

The admin's persistent pending list is derived from elapsed, non-cancelled/non-recess occurrences. It does not need a background job. It refreshes every 30 seconds while the admin is open, and on reload. It disappears only after a successful record or an explicit no-record choice. No-record can be undone.

Registration uses a Firestore transaction to save the occurrence and existing `weeks` record together. A new record has deterministic ID `lesson_<occurrenceId>`. Existing links and submission records survive. Linking an existing material requires the same student and course. A concurrent occurrence or series update produces a conflict instead of an overwrite. Materials therefore appear in the existing History and the Review without a second history store.

## Deployment

Build the app normally. Before exposing the schedule UI in production, deploy the accompanying Firestore rules and indexes to the existing Firebase project:

```
firebase deploy --only firestore:rules,firestore:indexes --project yv-hub-2253d
```

The new collections are teacher-write-only. Active students may read only their own course's meetings and their personal/course-wide recesses. Existing data does not need a backfill. Permissions/index failures are shown as errors, not an empty successful schedule. Do not point tests at production credentials.

## Validation

- `npm test`: existing learning rules plus recurrence, time zones, DST, exceptions, recess, durations and link validation.
- `npm run build` and `npm run lint`.
- `npx playwright install chromium` then `npm run test:ui`. Optionally set `CHROMIUM_PATH` to an installed Chromium executable. This starts a separate Vite test harness with in-memory Firebase fixtures; production configuration never loads the mocks. It covers mobile/desktop widths, course translation, Review versus Games, transaction failure, quick registration, per-occurrence rescheduling, plan durations, recess/cancellation and History.

Store real schedule data and use the built production app only after Firebase rules/indexes are deployed. Live Firebase connectivity and store publication are separate from the local fixture tests. Native App Store/Play Store packaging remains future work.

## Corrected task notifications

Reviewed production tasks are the durable in-app notification source. One live subscription reads the signed-in student's own submissions; the Progress badge counts unseen revisions only in the active course. Progress lists corrected tasks and opens the rubric, teacher comment and original text/audio without requiring the class material to still exist. Opening Progress alone does not acknowledge any feedback. Opening a correction (also through Review) saves its revision in the private user document `seenTaskReviews`, transactionally preserving other progress. Older reviewed records use `reviewedAt` as their version. New saves generate a `reviewRevision`, so editing feedback makes it new again. No new collection, index or student rule is required for acknowledgements.

The teacher's save first persists the correction, then calls the existing authenticated `/api/send-notification` endpoint with `type: task_review`, the submission ID and revision. The server checks the teacher role, derives the recipient and language from the saved task, and verifies the student's account/course. Push requests use a short transaction lease and a sent revision to avoid overlapping sends and ordinary duplicate retries. Failed/all-undelivered requests release the lease for a manual retry; a crash during delivery may still require retry after two minutes. In-app feedback remains available if push fails or the student has not opted in. The admin displays the delivery outcome and can retry without editing/resaving the correction.

Push links target `/progress?review=<id>&course=<course>`. The service worker navigates an existing app tab or opens one; Progress selects the enrolled course and opens only owned feedback. If login is required, that internal correction link is retained. The existing Firebase service account and notification permission requirements still apply. Interface/API tests use simulated data and delivery; real-device push delivery needs a manual check before production.

## Lesson reminders

`api/lesson-reminder.js` is a private Vercel Schedules function target (`schedule/v1beta`) using `@vercel/schedules`. It scans every 15 minutes, stays inactive for Preview, and explicitly refuses to deliver outside `VERCEL_ENV=production`. The accepted Hobby timing is a target of two hours before the effective start, with an allowed arrival window of 90–120 minutes before class to account for the 15-minute cadence and scheduler jitter. Missed windows do not send stale reminders. The static schedule produces at most 2,976 scheduled runs in a 31-day month; other schedules/manual invocations also consume the team's quota. Existing streak Cron Jobs are preserved.

The scanner reuses the existing recurrence/exception/recess engine, limits occurrence reads to nearby dates, and checks active enrolled students. Before claiming a delivery it transactionally rereads the series, individual exception, current course recesses and student opt-in. Reminders are keyed by student, course, occurrence identity and actual start instant in server-only `lesson_reminders`. A lease and successful-send marker avoid duplicate/overlapping sends; failed deliveries may retry on the next scan within the allowed window. A reschedule uses the new start and a new reminder key. Already-delivered notifications cannot be recalled after a later cancellation.

Messages include a clear date/time and timezone, friendly localized copy, the YV icon, and an action where the device supports it. Login/token sync records `notificationTimeZone`; until it is available, messages explicitly show the schedule's timezone. FCM's TTL ends at class start. Clicking opens the current lesson card in the appropriate enrolled course, preserving the destination if login is required. Native notification layout and action-button support depend on the operating system.

Production needs the existing `FIREBASE_SERVICE_ACCOUNT` and student notification opt-in. Private schedule targets do not need `CRON_SECRET`. Set `APP_URL` to the canonical public Hub domain; if absent, the sender uses `VERCEL_PROJECT_PRODUCTION_URL` before the legacy fallback. Confirm the schedule and its first run in Vercel Observability → Schedules after the production deployment. Live pushes are not sent by the fixture tests.
