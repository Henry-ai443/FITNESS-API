# Phase 05: Activity And Steps Report

## 1 Summary

**Completed:** Task 0 cleanup changes and the self-contained Activity and Steps module are implemented and mounted at `/api/activity`. The module has daily upsert/read/delete, per-day bulk sync, today progress, date-range history and summary, settings, strict validation, date bounds, estimates, ownership scoping, and account deletion cleanup. The activity manual checklist is at [ACTIVITY-MANUAL-TEST.md](../docs/ACTIVITY-MANUAL-TEST.md).

**Not completed:** No live MongoDB-backed API or Vitest run was performed because the local MongoDB Memory Server cache shows an incomplete download artifact. No automated tests were added, as requested. Syntax checks and focused pure calculation/validation assertions were run.

## 2 Task 0 Results

**a. Measurement photo response:** Removed `expiresAt` from progress-photo create and list responses in `src/modules/measurement/measurement.service.js`. The manual test checklist now asserts its absence.

**b. Hydration `/daily`:** `getDailyHistory` in `src/modules/hydration/hydration.service.js` now computes the account-local start of `from` and the end of `to`, and queries the full inclusive local-day interval. The 366-inclusive-local-day limit and response shape remain unchanged. The hydration manual checklist covers whole boundary days.

**c. Hydration settings creation:** `ensureSettings` now uses `findOneAndUpdate` with `upsert`, `$setOnInsert`, and defaults, then re-reads on duplicate key. It is atomic for concurrent first reads and retains the prior defaults.

**d. Vitest setup/teardown:** Added `vitest.config.js` with `hookTimeout: 300000`; both account test suites now use `await mongo?.stop()` after disconnecting. No tests/assertions were removed or weakened. The cached MongoDB artifact is incomplete, and this pass did not attempt a download or run the test suite.

## 3 Files Created And Modified

### Activity module files created

- `FITNESS-API/src/modules/activity/activity.model.js` — DailyActivity model and calendar-date validator.
- `FITNESS-API/src/modules/activity/activitySettings.model.js` — per-account activity goals.
- `FITNESS-API/src/modules/activity/activity.calculations.js` — pure distance/calorie estimates, today progress, and history summary.
- `FITNESS-API/src/modules/activity/activity.validators.js` — strict request schemas and Express validation middleware.
- `FITNESS-API/src/modules/activity/activity.service.js` — persistence, ownership, estimation, upsert, bulk sync, today, history, settings, cleanup.
- `FITNESS-API/src/modules/activity/activity.controller.js` — response envelopes and HTTP status handling.
- `FITNESS-API/src/modules/activity/activity.routes.js` — protected route registration.
- `FITNESS-API/src/modules/activity/activity.cleanup.js` — account cleanup registry registration.
- `FITNESS-API/docs/ACTIVITY-MANUAL-TEST.md` — requested manual checklist.
- `FITNESS-API/reports/PHASE-05-ACTIVITY-REPORT.md` — this report.

### Earlier-module and shared-file changes

- `FITNESS-API/src/modules/measurement/measurement.service.js` — removed create/list `expiresAt` response properties.
- `FITNESS-API/src/modules/hydration/hydration.service.js` — whole-local-day query bounds and atomic lazy settings upsert with duplicate-key retry.
- `FITNESS-API/src/modules/account/account.test.js` — guarded Mongo Memory Server teardown.
- `FITNESS-API/src/modules/account/account.hardening.test.js` — guarded Mongo Memory Server teardown.
- `FITNESS-API/src/server.js` — mounted activity routes and registered activity cleanup.
- `FITNESS-API/vitest.config.js` — added the five-minute hook timeout.
- `FITNESS-API/docs/HYDRATION-MANUAL-TEST.md` — documented whole local boundary dates.
- `FITNESS-API/docs/MEASUREMENT-MANUAL-TEST.md` — checks absence of `expiresAt` in photo responses.
- `FITNESS-API/reports/PHASE-04-HYDRATION-REPORT.md` — corrected stale Task 0 expiry, range-boundary, and settings-initialization statements.

## 4 Packages Added

None. Activity uses installed Mongoose, Express, and Zod packages and existing shared modules. No dependency manifest changes were needed for this phase.

## 5 Data Models

### `DailyActivity`

- `account`: required Account ObjectId reference; field-level index.
- `date`: required `YYYY-MM-DD` string; Mongoose validator requires a real calendar date.
- `steps`: required integer, 0..200000.
- `distanceKm`: optional number, 0..500.
- `activeMinutes`: optional integer, 0..1440.
- `caloriesBurned`: optional number, 0..20000 (active kcal).
- `distanceEstimated`: required boolean, default false; set by server calculation, not accepted from requests.
- `caloriesEstimated`: required boolean, default false; set by server calculation, not accepted from requests.
- `source`: `manual`, `phone`, `health_connect`, `apple_health`, or `wearable`; default `phone`.
- `lastSyncedAt`: required Date, set by the server on each upsert.
- Timestamps enabled; version key disabled.
- Indexes: unique `{ account: 1, date: 1 }`; descending `{ account: 1, date: -1 }`; the account field also declares its own index.

### `ActivitySettings`

- `account`: required Account ObjectId reference, unique and indexed.
- `dailyStepGoal`: required integer, 1000..100000, default 10000.
- `dailyActiveMinutesGoal`: required integer, 5..1440, default 30.
- Timestamps enabled; version key disabled.

## 6 Full API Endpoint Table

All paths below are under `/api/activity`; all require JWT auth and return `{ success, message, data }` on success. Errors use the existing `{ success: false, message, errors }` envelope.

| Method and path | Auth | Query/body fields | Success response | Error cases |
| --- | --- | --- | --- | --- |
| `PUT /daily/:date` | JWT | Path `date` must be a real `YYYY-MM-DD`; body requires `steps`; optional `distanceKm`, `activeMinutes`, `caloriesBurned`, `source`; unknown keys rejected. | 200; full stored DailyActivity. Upsert is idempotent and last write wins. | 400 malformed/impossible/future/too-old date, invalid body, or estimate exceeding model bounds; 401 auth failure; 500 persistence failure. |
| `GET /daily/:date` | JWT | Path date. | 200; owned DailyActivity. | 400 invalid date; 401 auth failure; 404 no record for the account/date. |
| `DELETE /daily/:date` | JWT | Path date. | 200; `data: null`. | 400 invalid date; 401 auth failure; 404 no record for the account/date. |
| `POST /sync` | JWT | Body `{ days }`, 1..31 items; each item has date, steps, optional distance/active minutes/calories/source. Each item is strict. Duplicate dates are rejected per item. | 200; `{ results: [{ date, success, reason? }] }`; valid days are written with unordered `bulkWrite` despite other invalid days. | 400 malformed top-level body, unknown top-level field, empty list, or more than 31 items; 401 auth failure. Per-day validation/date/duplicate errors are reported in 200 results. |
| `GET /today` | JWT | None. | 200; date, tracked, steps/goals, remaining/percentages, distance, active minutes, calories, estimate flags, source, lastSyncedAt. No record returns zero progress, false flags, null source/time, and `tracked: false`. | 401 auth failure; 500 account/database failure. |
| `GET /daily` | JWT | Optional `from`, `to` real `YYYY-MM-DD`; inclusive; defaults to last 30 local dates ending today. | 200; `{ dates, summary }`; every date is represented and missing days are zero-filled/untracked. | 400 invalid/reversed range or more than 366 dates; 401 auth failure; 500 database failure. |
| `GET /settings` | JWT | None. | 200; lazily created settings with defaults. | 401 auth failure; 500 database failure. |
| `PATCH /settings` | JWT | Partial body with `dailyStepGoal` and/or `dailyActiveMinutesGoal`; strict; at least one key required. | 200; updated settings. | 400 invalid/empty/unknown-field patch; 401 auth failure; 500 database failure. |

## 7 Calculation Details

### Distance and calories

- Stride estimate: `0.414 * heightCm / 100` meters. Unknown/invalid height uses `0.762` meters.
- Estimated distance: `steps * strideMeters / 1000`, rounded to two decimal places. A floating-point half-cent tolerance ensures the specified example rounds to 7.25 km.
- Weight preference: latest measurement returned by `getLatestWeight(accountId)`, then `Account.profile.weightKg`, then 70 kg.
- Estimated active calories: `distanceKm * weightKg * 0.53`, rounded to the nearest whole kcal.
- If distance is supplied, it is retained and `distanceEstimated` is false; otherwise the distance is estimated. Calories behave the same way independently. When updating a record, omitted distance and/or calories are recalculated using current height/latest weight/profile; the supplied values remain unchanged and their flags are false.
- Reference: 10000 steps, 175 cm height, and 70 kg weight gives estimated distance 7.25 km and calories 269 kcal.
- These are approximate walking estimates, not measured energy expenditure. They do not model gait, terrain, pace, device calibration, or individual metabolic variation. Values outside schema/model bounds are rejected, including computed estimates above 500 km or 20000 kcal.

### Today progress

`percent = steps / stepGoal * 100` is returned uncapped; `percentCapped` is at most 100. Remaining steps are `max(stepGoal - steps, 0)`. `goalReached` compares steps with the current step goal. Active-minute percent is capped at 100. No-record progress is zero-filled and untracked.

### History summary

The default range is 30 inclusive date strings ending at account-local today. Summary totals include tracked days; average steps is rounded to the nearest whole step and uses tracked days only. `bestDay` is the highest-step tracked day or `null`. `daysGoalReached` counts returned days meeting the current step goal, including untracked days only if their zero steps could meet the configured goal (goal minimum is 1000, so they do not). Distance is totaled to two decimal places; active minutes and calories are summed.

## 8 Cross-Module Dependencies

- `Account` is queried for the account timezone (date eligibility/today/history) and `profile.heightCm`/`profile.weightKg` (estimate fallback).
- Measurement service `getLatestWeight(accountId)` supplies the preferred calorie estimate weight; activity does not duplicate its measurement query.
- Account `protect` middleware supplies authenticated ownership identity.
- Shared `src/utils/dates.js` provides account-local date formatting and date ordinals.
- Shared `ApiError`, `asyncHandler`, error handler, and account cleanup registry are reused.
- No workout data is read or merged into activity calories.

## 9 Account-Deletion Cleanup Behavior

`activity.cleanup.js` registers `activity_cleanup` with the account cleanup registry. `deleteAccountActivity` deletes all `DailyActivity` and `ActivitySettings` rows for that account. The existing account deletion service runs registered cleanups before deleting the account; if a cleanup fails, the existing service reports failure and does not delete the account. Activity cleanup does not affect other accounts.

## 10 Security And Ownership Rules

- All activity routes apply the existing JWT `protect` middleware.
- Daily reads/deletes and upserts filter by both authenticated account ID and date. Other accounts' records are not disclosed; missing owned records return 404.
- The account ID, estimate flags, and `lastSyncedAt` are server controlled. Strict Zod schemas reject unknown keys and never accept those fields.
- Date values are validated as actual calendar dates. Future and over-730-day-old dates are rejected against account-local today.
- Bulk sync separates per-day input validation from top-level validation and avoids allowing one invalid day to prevent valid dates from being written.

## 11 Spec Checklist

### Task 1: Models and module structure

- **Yes** — self-contained `src/modules/activity/` model/controller/service/calculations/routes/validators/cleanup files; routes mounted at `/api/activity` in `src/server.js`.
- **Yes** — required DailyActivity fields, limits, enum/defaults, timestamps, unique compound index, and descending date index in `activity.model.js` / `DailyActivity` schema.
- **Yes** — ActivitySettings unique account index and goal defaults/limits in `activitySettings.model.js`.
- **Yes** — JWT auth and ownership-scoped 404 behavior in `activity.routes.js` / `protect`, and `getDaily` / `deleteDaily` / `upsertDaily` in `activity.service.js`.
- **Yes** — metric km and kcal persisted; no client-unit conversion in the server.

### Task 2: Estimates

- **Yes** — pure stride/distance/calorie functions and estimate flags in `activity.calculations.js` / `resolveActivityEstimates`.
- **Yes** — latest measurement, profile height/weight, and defaults in `activity.service.js` / `getAccountContext`, using measurement `getLatestWeight`.
- **Yes** — estimates recalculated on upsert; explicitly supplied values are retained.
- **Yes** — reference example verifies to 7.25 km and 269 kcal in focused executable assertions.

### Task 3: Daily records and sync

- **Yes** — idempotent PUT upsert, GET, and DELETE routes; PUT returns 200, documented above.
- **Yes** — path date schema is applied before body validation on PUT; date validity/age is checked in service before record write.
- **Yes** — strict schemas and unknown-key rejection in `activity.validators.js`.
- **Yes** — sync accepts at most 31 days, rejects duplicate occurrences, validates each item independently, reports per-day reasons, and writes valid rows using unordered `bulkWrite` in `syncDays`.
- **No** — no database-backed bulk sync integration run was possible in this pass; per-day behavior is implemented but live driver error mapping remains unverified.

### Task 4: Today

- **Yes** — local date, all requested progress fields, zero/no-record state, capped and uncapped percentages in `getToday` and `calculateTodayActivity`.
- **Yes** — workout calories are not merged; activity uses only its own record calories.

### Task 5: History and summary

- **Yes** — inclusive date strings, 30-day default, 366-day maximum, zero-fill, `tracked`, goal flag, and requested summary fields in `getHistory` and `calculateActivitySummary`.
- **Yes** — past dates compare with current settings goal; goal history is not stored.

### Task 6: Settings

- **Yes** — GET and partial strict PATCH with lazy atomic upsert/defaults in `getSettings` and `patchSettings`.

### Task 7: Account cleanup

- **Yes** — both activity collections are deleted by `deleteAccountActivity`, registered in `activity.cleanup.js`.

## 12 How To Run And Manually Test

From `FITNESS-API/`, configure `MONGO_URI`, `JWT_SECRET`, and required account settings, then run:

```sh
npm install
npm run dev
```

Run the manual cases in [ACTIVITY-MANUAL-TEST.md](../docs/ACTIVITY-MANUAL-TEST.md), including two-account ownership checks and the Task 0 regressions. Existing automated tests were not run in this pass. The local cache contains an incomplete `mongodb-linux-x86_64-debian12-8.2.6.tgz.downloading` artifact; no download was initiated.

## 13 Decisions And Deviations From This Prompt

- PUT uses HTTP 200 for both create and replacement, making the idempotent sync response consistent.
- Bulk sync's top-level schema validates the envelope and item-count range; individual day objects are strictly validated in the service so malformed items can fail independently with per-day reasons.
- `averageSteps` is rounded to the nearest whole step; the prompt did not specify precision.
- Estimates round distance to two decimal places and calories to whole kcal.
- No automated tests were created, no packages were added, and no existing tests/assertions were removed or weakened.
- The database-backed bulk-write error reporting path is implemented but not exercised without MongoDB.

## 14 Known Issues, Limitations, And Technical Debt

- DailyActivity requires a unique `{ account, date }` index. Existing deployments must allow Mongoose index creation or apply this index before relying on concurrent upserts.
- Mongoose `bulkWrite` partial-write error shape can vary by driver version; code maps indexed write errors to per-day results, but this was not integration-tested here.
- The app stores only current activity goals. Historical `goalReached` is recomputed using the current goal, so changing goals changes past-day goal status.
- Distance and calorie estimates are approximations; client/device measurements should be supplied when available.
- Settings are lazily upserted and duplicate-key races are re-read; activity settings do not currently use a separate Goals module.
- `getAccountContext` makes account and measurement lookups for activity writes; high-volume synchronization may warrant batched/cached context after measurement.
- Automated API/database verification remains outstanding because the MongoDB test binary is not available in the local cache.

## 15 Recommended Next Phase And Prerequisites

1. Ensure MongoDB Memory Server's 8.2.6 binary is available locally or configure a supported system MongoDB binary, then run the existing Vitest suite with the new hook timeout.
2. Manually run [ACTIVITY-MANUAL-TEST.md](../docs/ACTIVITY-MANUAL-TEST.md) against MongoDB, especially bulkWrite partial errors, account-local date boundaries near midnight, settings defaults/upserts, and account deletion.
3. Add Activity module automated coverage in a later phase if the project's testing policy permits it.
4. When a Goals module is implemented, move ownership of step/activity goals there and have Activity read the current goals; preserve historical-goal semantics as an explicit product decision.
