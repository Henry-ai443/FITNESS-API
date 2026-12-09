# Phase 02: Workout Tracking Report

## 1. Summary

Completed: workout model, authenticated CRUD/list endpoints, personal records and summary aggregations, strict Zod validation, account-deletion cleanup registration, manual test checklist, and this report.

Not completed: live end-to-end verification against a running MongoDB/API instance. No automated tests were added, as requested. The existing account test command was attempted, but both suites timed out while `mongodb-memory-server` downloaded its MongoDB binary; all 23 tests were skipped and the suites failed during setup/cleanup.

## 2. Files Created And Modified

- `/home/omarchy/Desktop/fitness/FITNESS-API/src/modules/workout/workout.model.js` (created)
- `/home/omarchy/Desktop/fitness/FITNESS-API/src/modules/workout/workout.validators.js` (created)
- `/home/omarchy/Desktop/fitness/FITNESS-API/src/modules/workout/workout.service.js` (created)
- `/home/omarchy/Desktop/fitness/FITNESS-API/src/modules/workout/workout.controller.js` (created)
- `/home/omarchy/Desktop/fitness/FITNESS-API/src/modules/workout/workout.routes.js` (created)
- `/home/omarchy/Desktop/fitness/FITNESS-API/src/modules/workout/workout.cleanup.js` (created)
- `/home/omarchy/Desktop/fitness/FITNESS-API/src/server.js` (modified to mount routes and load cleanup)
- `/home/omarchy/Desktop/fitness/FITNESS-API/docs/WORKOUT-MANUAL-TEST.md` (created)
- `/home/omarchy/Desktop/fitness/FITNESS-API/reports/PHASE-02-WORKOUT-REPORT.md` (created)

Account module files were not modified.

## 3. Packages Added

None. The implementation uses the existing Express 5, Mongoose 9, and Zod dependencies.

## 4. Workout Data Model

- `account`: required ObjectId reference to `Account`, indexed.
- `title`: optional trimmed string, max 100 characters.
- `type`: required enum `strength`, `cardio`, `hiit`, `running`, `walking`, `cycling`, `swimming`, `yoga`, `flexibility`, `sports`, `other`.
- `startedAt`: required Date, defaults to now, rejects dates more than 24 hours in the future.
- `durationMinutes`: required number from 1 to 1440.
- `caloriesBurned`: optional number from 0 to 20000.
- `perceivedEffort`: optional integer from 1 to 10.
- `notes`: optional trimmed string, max 1000 characters.
- `exercises`: optional array, max 50; each has required trimmed `name` (max 100), optional non-negative integer `order`, and up to 50 `sets`.
- Exercise `sets`: required `reps` integer 0 to 1000 and `weightKg` 0 to 1000; optional nonnegative integer `durationSeconds` and `restSeconds`; `isWarmup` defaults false.
- `cardio`: optional object with `distanceKm` 0 to 1000, `avgHeartRate` and `maxHeartRate` integers 30 to 250, and nonnegative `elevationGainM` and `avgPaceSecPerKm`.
- `totals`: calculated `totalSets`, `totalReps`, and `totalVolumeKg`; never accepted by request schemas.
- `createdAt` and `updatedAt`: Mongoose timestamps.

Indexes: `{ account: 1 }`, `{ account: 1, startedAt: -1 }`, and `{ account: 1, type: 1, startedAt: -1 }`.

Totals exclude warm-up sets. Total volume is `sum(reps * weightKg)` across non-warm-up sets. Pace is rounded seconds/km from `durationMinutes * 60 / distanceKm` when distance is positive and pace is omitted; PATCH recomputes it when distance or duration changes and no pace is supplied.

## 5. API Endpoints

All routes require the account module's JWT `protect` middleware. Success responses use `{ success: true, message, data }`; errors use the existing `{ success: false, message, errors }` shape.

| Method | Path | Query/body fields | Success data | Main errors |
| --- | --- | --- | --- | --- |
| POST | `/api/workouts` | Body: title, type, startedAt, durationMinutes, caloriesBurned, perceivedEffort, notes, exercises, cardio | Created workout; HTTP 201 | 400 invalid/unknown fields, date/range errors, disallowed type/section; 401 auth |
| GET | `/api/workouts` | Query: page, limit, type, from, to, search | `{ items, page, limit, total, totalPages }` | 400 invalid query/date range; 401 auth |
| GET | `/api/workouts/records` | Query: optional exercise | `{ strength, cardio }` records | 400 invalid query; 401 auth |
| GET | `/api/workouts/summary` | Query: optional from, to | Date range, totals, `byType`, `byDay` | 400 invalid query/date range; 401 auth |
| GET | `/api/workouts/:id` | Path: 24-hex ObjectId | One owned workout | 400 invalid ID; 404 missing/not owned; 401 auth |
| PATCH | `/api/workouts/:id` | Path ID; partial body fields above; nullable exercises/cardio remove those sections | Updated workout with recalculated totals | 400 invalid/unknown fields or merged section/type mismatch; 404 missing/not owned; 401 auth |
| DELETE | `/api/workouts/:id` | Path: 24-hex ObjectId | `data: null` | 400 invalid ID; 404 missing/not owned; 401 auth |

`GET /records` and `GET /summary` are registered before `/:id`. No bulk-delete route is present.

## 6. PR And Summary Calculations

Personal records use MongoDB aggregation on demand, scoped to the authenticated account. Exercise keys are trimmed and lowercased before grouping. Warm-up sets are excluded. Heaviest set requires reps greater than zero; Epley one-rep max ignores zero reps or zero weight and is `weightKg * (1 + reps / 30)`. Most reps uses all non-warm-up sets, including zero-weight sets. Highest single-workout exercise volume sums reps times weight by normalized exercise and workout. Cardio longest distance is grouped by workout type; fastest pace uses workouts at least 1 km with positive pace; longest duration is grouped by type for workouts carrying a cardio block. All records include workout ID and date.

Ties are deterministic: highest/lowest record value first, then earliest date, then ascending workout ID; further set ties use weight/reps as stable secondary keys. For a workout-level volume tie on the same date, ascending workout ID wins.

Summary aggregates the inclusive `startedAt` range. Default is now through exactly 30 days earlier. Missing calories and distances contribute zero. Total strength volume includes only workouts whose type is `strength`; per-type breakdown includes the same measure (non-strength types therefore report zero). Daily buckets are UTC dates. Empty ranges return zero totals and empty breakdowns.

## 7. Metric Units

All stored and returned measurements use metric units: `weightKg`, `distanceKm`, `elevationGainM`, and `avgPaceSecPerKm`; durations are minutes or seconds as named. Clients must convert kg/lb and km/mi for display using the account's units setting. No unit conversion is performed by the API.

## 8. Account-Deletion Cleanup

`server.js` imports `workout.cleanup.js` during startup. That module registers a named `workouts` cleanup through the account module's public `registerAccountCleanup` export. Its callback deletes all documents matching the deleted account ID. The existing account deletion service awaits this callback before deleting the account and prevents deletion if cleanup fails. No account behavior or exports were changed.

## 9. Security And Ownership

- Every workout route uses the existing JWT middleware.
- Every read, update, and delete query includes both workout ID and authenticated account ID; another user's record appears as 404.
- Create binds `account` from the authenticated request, not the body.
- Strict Zod schemas reject unknown keys, including account and totals, and PATCH only permits whitelisted fields.
- No secrets or workout content are logged by this module.

## 10. Run And Manually Test

From `FITNESS-API`, run `npm run dev` with MongoDB and the existing account environment configuration available. Follow [WORKOUT-MANUAL-TEST.md](../docs/WORKOUT-MANUAL-TEST.md) for curl examples and expected calculations across every endpoint, auth/ownership failures, and account deletion.

## 11. Decisions And Deviations

- Reps and weight are required for each set because the prompt lists them without marking them optional; duration/rest are optional as specified.
- `exercises` and `cardio` can be set to `null` in PATCH to remove optional sections while changing workout type. This is necessary to enforce the merged type/section invariant without a separate delete-section endpoint.
- `order`, duration seconds, rest seconds, elevation gain, and pace have only integer/nonnegative constraints where appropriate because the prompt did not specify upper bounds.
- Summary strength volume is limited to workout type `strength`. HIIT/other exercise volumes remain available in totals and PRs but are not classified as strength summary volume.
- Fastest pace uses stored/supplied pace or the derived pace and excludes missing/zero pace; distance must be at least 1 km.
- No dependency or account-module change was required.

## 12. Known Issues, Limitations, And Technical Debt

- Live database/API behavior has not been exercised in this phase; run the manual checklist before release.
- Date query parameters require ISO 8601 timestamps with an explicit timezone offset. Clients should send UTC `Z` timestamps.
- List search is a case-insensitive escaped regex over title and may need a text-search strategy if data volume grows substantially.
- Aggregation records perform on-demand scans within a user's workouts; the requested account/date indexes exist, but PR-specific exercise aggregation may need workload review at scale.
- The model enforces basic field constraints; cross-field type/section rules are enforced at API create/update validation and service boundaries.

## 13. Recommended Next Phase And Prerequisites

Recommended next: implement workout editing/history and progress visualization in the mobile client, consuming metric API values and applying the account unit preference only for display. Before release, complete the manual API checklist against MongoDB and verify client handling of pagination, UTC dates, section removal, and ownership errors.