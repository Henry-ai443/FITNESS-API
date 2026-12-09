# Phase 06: Goals and Progress Report

## 1. Summary

**Completed:** Shared calendar date helpers, Task 0a automatic step-sync merging, read-only public access files for Workout, Measurement, Hydration, and Activity, the JWT-protected `/api/goals` module, and the JWT-protected `/api/progress` module. Goals include lazy settings, active uniqueness, lazy weight/weekly progress evaluation, achievement-capable lifecycle updates, and account cleanup. Progress includes 365-day daily streaks, period summaries/comparisons, chart series, lazy achievement catalog/evaluation/seen handling, dashboard data, and achievement cleanup.

**Not completed / not run:** A live MongoDB-backed or Vitest run was not performed in this pass. No automated tests were added. The implementation and syntax are complete enough for source review and manual testing, but persistence/race behavior remains to be exercised against MongoDB.

## 2. Task 0 Results

### Task 0a — Activity step sync merge

Implemented in `src/modules/activity/activity.service.js`:

- `manual` incoming source: every supplied field replaces its stored value exactly: `steps`, `distanceKm`, `activeMinutes`, `caloriesBurned`, and `source`. Supplied distance/calories set their estimate flags to false; omitted optional values are retained and estimates are recalculated when needed.
- Non-manual incoming source (`phone`, `health_connect`, `apple_health`, `wearable`): retain the higher value for `steps`, `distanceKm`, `activeMinutes`, and `caloriesBurned` when an existing record has a value. Missing request fields are retained from the existing record.
- If an estimated field must be recomputed after an automatic merge, `distanceEstimated` or `caloriesEstimated` is true; a retained or supplied explicit field remains false according to its origin.
- `source` is set to the incoming source, or `phone` when omitted. `lastSyncedAt` is always refreshed. PUT and bulk sync use the same merge function.
- The Activity manual checklist includes the automatic/lower-value, missing-field, manual-replacement, and bulk-sync cases.

### Task 0b — Public exports

Created read-only public files:

- `src/modules/workout/workout.public.js`: `getWorkoutDailyStats`, `getWorkoutTypeBreakdown`, `getLifetimeWorkoutStats`.
- `src/modules/measurement/measurement.public.js`: `getWeightSeries`, `getFirstAndLatestWeight`, re-exported `getLatestWeight`.
- `src/modules/hydration/hydration.public.js`: `getHydrationDailyTotals`, `getEffectiveHydrationTarget`.
- `src/modules/activity/activity.public.js`: `getActivityDailyRows`, `getActivityGoals`.

These public files use account timezone/date strings and aggregation where practical. Goals and Progress import public exports rather than earlier module models.

## 3. Files Created and Modified

### Goal module

- `FITNESS-API/src/modules/goal/goal.model.js` — Goal schema and active-type partial unique index.
- `FITNESS-API/src/modules/goal/goalSettings.model.js` — lazy per-account week-start settings.
- `FITNESS-API/src/modules/goal/goal.calculations.js` — pure weight/weekly helper calculations.
- `FITNESS-API/src/modules/goal/goal.validators.js` — strict Goal request schemas.
- `FITNESS-API/src/modules/goal/goal.service.js` — goal creation, progress, lifecycle, settings, and cleanup.
- `FITNESS-API/src/modules/goal/goal.controller.js` — standard response envelopes.
- `FITNESS-API/src/modules/goal/goal.routes.js` — protected Goal routes.
- `FITNESS-API/src/modules/goal/goal.cleanup.js` — account cleanup registration.

### Progress module

- `FITNESS-API/src/modules/progress/achievement.model.js` — earned-achievement schema.
- `FITNESS-API/src/modules/progress/achievements.catalog.js` — achievement catalog and criteria metadata.
- `FITNESS-API/src/modules/progress/progress.calculations.js` — pure streak and percentage helpers.
- `FITNESS-API/src/modules/progress/progress.validators.js` — strict summary, series, and seen schemas.
- `FITNESS-API/src/modules/progress/progress.service.js` — streaks, summaries, series, achievements, dashboard, cleanup.
- `FITNESS-API/src/modules/progress/progress.controller.js` — standard response envelopes.
- `FITNESS-API/src/modules/progress/progress.routes.js` — protected Progress routes.
- `FITNESS-API/src/modules/progress/progress.cleanup.js` — account cleanup registration.

### Shared/public/documentation changes

- `FITNESS-API/src/utils/dates.js` — added calendar-only date helpers.
- `FITNESS-API/src/modules/activity/activity.service.js` — added higher-value automatic sync merge and manual replacement behavior.
- `FITNESS-API/src/modules/activity/activity.public.js` — created activity read-only exports.
- `FITNESS-API/src/modules/workout/workout.public.js` — created workout aggregation exports.
- `FITNESS-API/src/modules/measurement/measurement.public.js` — created measurement read-only exports.
- `FITNESS-API/src/modules/hydration/hydration.public.js` — created hydration read-only exports.
- `FITNESS-API/src/server.js` — mounted `/api/goals` and `/api/progress` and registered cleanups.
- `FITNESS-API/docs/ACTIVITY-MANUAL-TEST.md` — appended Task 0a merge rules.
- `FITNESS-API/docs/GOALS-PROGRESS-MANUAL-TEST.md` — complete Goals/Progress manual checklist.
- `FITNESS-API/reports/PHASE-06-GOALS-PROGRESS-REPORT.md` — this report.

Earlier-module response/route behavior was not changed except for the explicit Task 0a activity merge and the already-completed earlier Task 0 cleanup state.

## 4. Packages Added

None. No `package.json` or lockfile package versions were changed.

## 5. Data Models

### Goal

- `account`: required indexed Account ObjectId.
- `type`: required enum `weight_target`, `workouts_per_week`, `weekly_distance_km`.
- `title`: optional string, trimmed, maximum 100 characters.
- `status`: enum `active`, `achieved`, `abandoned`, `expired`; default `active`.
- `startWeightKg`: server-set weight, 20..500, for weight goals.
- `targetWeightKg`: 20..500; must differ from start weight.
- `targetDate`: optional server Date; created only in an account-local future date.
- `targetPerWeek`: integer 1..21 for workout goals.
- `targetKmPerWeek`: number 0.5..1000 for distance goals.
- `startedAt`: server Date, default now.
- `achievedAt`: server Date set lazily upon achievement.
- Timestamps enabled; version key disabled.
- Unique partial compound index `{ account: 1, type: 1 }` where `status: active`.
- Supporting index `{ account: 1, status: 1, startedAt: -1 }`.

### GoalSettings

- `account`: required unique indexed Account ObjectId.
- `weekStartsOn`: `monday` or `sunday`; default `monday`.
- Timestamps enabled; version key disabled.

### Achievement

- `account`: required indexed Account ObjectId.
- `key`: required catalog key.
- `earnedAt`: required server Date, default now.
- `seenAt`: Date or null; null until seen.
- `context`: small mixed object.
- Unique compound index `{ account: 1, key: 1 }`.
- Timestamps enabled; version key disabled.

## 6. Full API Endpoint Table

All success responses use `{ success: true, message, data }`; failures use `{ success: false, message, errors }`.

| Method and path | Auth | Query/body fields | Success response | Error cases |
| --- | --- | --- | --- | --- |
| `POST /api/goals` | JWT | Body: `type`; weight: `targetWeightKg`, optional `targetDate`/`title`; workouts: `targetPerWeek`/`title`; distance: `targetKmPerWeek`/`title`. Strict. | 201; created goal with live `progress`. | 400 malformed, invalid future/date/target, no logged weight, wrong type field; 409 same active type; 401 auth failure. |
| `GET /api/goals` | JWT | Optional `status`. | 200; owned goals, each `{ goal, progress }`. | 400 invalid status; 401 auth failure. |
| `GET /api/goals/:id` | JWT | ObjectId path. | 200; owned goal and lazy-evaluated progress. | 400 malformed ID; 404 missing/foreign; 401 auth failure. |
| `PATCH /api/goals/:id` | JWT | ObjectId path; whitelist `title`, type target fields, nullable/future `targetDate`, `status: abandoned`. | 200; updated goal and progress. | 400 invalid target/status/type/field/date; 404 missing/foreign; 401 auth. |
| `DELETE /api/goals/:id` | JWT | ObjectId path. | 200; `data: null`. | 400 malformed ID; 404 missing/foreign; 401 auth. |
| `GET /api/goals/settings` | JWT | None. | 200; lazy goal settings. | 401 auth; 500 persistence. |
| `PATCH /api/goals/settings` | JWT | Strict `weekStartsOn: monday\|sunday`. | 200; updated settings. | 400 invalid/empty/unknown field; 401 auth. |
| `GET /api/progress/streaks` | JWT | None. | 200; step/water/workout `{ current, longest, lastMetDate, metToday }`. | 401 auth; 500 public/read failure. |
| `GET /api/progress/summary` | JWT | `period=week\|month` (required); optional `date=YYYY-MM-DD`. | 200; period bounds, complete state, workout/steps/hydration/weight/activeDays, previous-period comparison. | 400 invalid period/date/reversed or malformed date; 401 auth. |
| `GET /api/progress/series` | JWT | `metric` required; optional `from`, `to`, `bucket=day\|week\|month`. | 200; `{ metric, bucket, from, to, series }` with zero-filled buckets. | 400 invalid metric/date/reverse/bucket or >400 buckets; 401 auth. |
| `GET /api/progress/achievements` | JWT | None. | 200; full catalog with earned/seen timestamps and cheap progress. | 401 auth; 500 aggregate/upsert failure. |
| `POST /api/progress/achievements/seen` | JWT | Either strict `{ keys: [...] }` or `{ all: true }`. | 200; `{ seen: true }`. | 400 malformed/unknown/empty keys, or neither form; 401 auth. |
| `GET /api/progress/dashboard` | JWT | None. | 200; compact today/streak/active-goals/week/weight/achievement data. | 401 auth; 500 public/read failure. |

## 7. Calculation Details

### Calendar helpers

All date arithmetic uses UTC-backed calendar-date ordinals, not elapsed DST-aware timestamps. `addDays`, `diffInDays`, `enumerateDates`, and week/month helpers operate on `YYYY-MM-DD` strings. Week buckets follow the goal setting.

### Weight goals

- Direction: lose if target is below start; gain otherwise.
- Progress: `clamp(0..100, (start - current) / (start - target) * 100)`.
- Remaining: maximum non-negative distance to target in goal direction, two decimals.
- Achievement: current has reached/passed target in direction.
- Projection: uses last 28-day weight series. It requires at least two points spanning at least seven days, a nonzero trend, and a trend moving toward the target. Weekly change is `(lastWeight - firstWeight) / (elapsedDays / 7)`; weeks needed are remaining absolute distance divided by absolute weekly change. Completion is calendar arithmetic and onTrack means projected date is at/before targetDate.
- Reference: 90 start, 80 target, 85 current = 50 percent and 5 kg remaining.
- TargetDate passed without achievement causes `expired` lazily on read. Moving an expired goal to a future date reactivates it.

### Weekly goals

The current week follows GoalSettings weekStartsOn. The service aggregates workout/public rows from the 8-week range, groups by local week start, and compares against the target. Percent is uncapped and capped copy is included. `daysLeftInWeek` is calendar days until week end, not elapsed DST hours.
- Workouts-per-week uses daily workout count.
- Weekly distance uses only workout `cardio.distanceKm`; activity step distance is excluded.
- History contains 8 week entries `{ weekStart, count, met }`.
- Streak: current met week counts; an unmet current week is excluded until ended and does not break prior weeks; prior consecutive met weeks are counted backward.
- Recurring weekly goals remain active and are never automatically achieved.

### Streaks

A streak over input met dates uses the longest consecutive run and a current streak. Current counts backward from today if today is met; otherwise backward from yesterday. Today is allowed a grace period, so it is not a failure until the day ends. Lookback is exactly 365 account-local dates, including today, so “longest” is bounded to that window.

### Period summary

Week starts from GoalSettings; month is the containing calendar month. A still-in-progress period is `isComplete:false` and `daysElapsed` is inclusive elapsed calendar days. Steps, workouts, hydration, weight, and active days are aggregated from public read functions. Average steps/hydration use the prompt's respective tracked/logged-day semantics. Active day means a workout exists OR the current step goal is reached that day. Past data is compared against the CURRENT step/weekly/current hydration goals because goal history is not stored.

Comparison is against the immediately preceding period of equal date-span size:
- absolute and percent for workout count, workout minutes, total steps, and average hydration;
- percent is null when the previous value is zero.

### Series

Buckets: day=calendar date; week=weekStart/week end from GoalSettings; month=start/end calendar month. Totals are steps, hydration, workout minutes, workout calories, or workout cardio distance. `averagePerDay` divides bucket total by bucket calendar length. Weight uses the last logged weight in the bucket. Empty buckets have `value:0/hasData:false` for totals and `value:null/hasData:false` for weight. Maximum 400 buckets. Default ranges are 30 calendar dates, 12 week buckets, or 12 calendar month buckets.

### Achievements

- `first_workout`: lifetime workouts >=1.
- `workouts_10/50/100`: lifetime workout counts reach 10/50/100.
- `first_weight_log`: at least one weight measurement exists.
- `steps_10k_day/20k_day`: a 365-day lookback row reached 10,000/20,000 steps.
- `step_streak_7/30`: longest 365-day step streak reached 7/30.
- `water_streak_7`: longest 365-day water streak reached 7.
- `first_water_goal`: a hydration target was reached in the 365-day lookback.
- `workout_distance_100km/500km`: lifetime cardio distance reaches 100/500 km.
- `weight_goal_achieved`: any weight goal is currently/lazily evaluated as achieved.
- `first_weekly_workout_goal_met`: an active/completed goal result has `met:true`.

Lazy evaluation upserts `$setOnInsert`; existing earned records are never rewritten or duplicated. Retroactive awards use detection time as `earnedAt`, not the historical date.

## 8. Cross-Module Dependencies

- Goal weight progress reads measurement `getLatestWeight` and `getWeightSeries` public exports.
- Goal weekly progress reads workout `getWorkoutDailyStats` public export.
- Goal timezone/settings read Account plus the Goal own settings service.
- Progress streaks read activity rows/goals, hydration totals/target, and workout daily rows through public exports.
- Progress summaries read workout daily/type stats, activity rows/goals, hydration totals/target, and weight series through public exports.
- Progress dashboard and series use the same public exports plus Goal service for timezone/settings and active goals.
- Progress never imports a Workout, Measurement, Hydration, or Activity model directly.

## 9. Account-Deletion Cleanup Behavior

`goal_cleanup` deletes all Goal and GoalSettings documents for the account. `progress_cleanup` deletes all Achievement documents. Both modules register with the existing account cleanup registry and run before account deletion. Cleanup failures follow the existing account-deletion behavior: cleanup failure prevents account deletion and is logged through the shared account cleanup mechanism.

## 10. Security and Ownership Rules

- All Goal and Progress routes use the existing JWT `protect` middleware.
- Goal reads/patches/deletes scope by `_id` and account ID. Missing or other-account goals return 404; malformed ObjectIds return 400.
- Goal `status` client updates are restricted to `abandoned`.
- Goal server fields (`account`, `startWeightKg`, `startedAt`, `achievedAt`, `status` on create) are never accepted from clients.
- Strict Zod and Mongoose schemas reject unknown keys and invalid target enums/ranges.
- Achievement keys are catalog-controlled and cannot be client-awarded. The seen endpoint only updates existing owned achievements.
- Public read functions aggregate the supplied account ID and account timezone, avoiding direct cross-module model access.

## 11. Spec Checklist

- **Yes** — Task 0a: automatic fields retain the higher value; manual fields replace; merge, source, flags, and `lastSyncedAt` are in `activity.service.js` / `mergeActivityRecord`.
- **Yes** — Task 0b: four public files and named exports created.
- **Yes** — Task 1: all requested calendar helpers in `src/utils/dates.js`, with no DST timestamp day arithmetic.
- **Yes** — Goal files: self-contained goal folder and `/api/goals` mount in `goal.*` files and `server.js`.
- **Yes** — Goal model/status/weight/weekly fields and partial unique index in `goal.model.js`.
- **Yes** — GoalSettings atomic lazy upsert and duplicate-key re-read in `getSettings`.
- **Yes** — Goal endpoints/settings registration order in `goal.routes.js` and controller/service implementation.
- **Yes** — Weight progress/projection/lifecycle in `goal.calculations.js` and `goal.service.js`.
- **Yes** — Weekly workout/distance progress and 8-week history in `getWeeklyProgress`.
- **Yes** — Progress module files and `/api/progress` mount created.
- **Yes** — 365-day daily streak pure algorithm in `progress.calculations.js` / `calculateDailyStreak`.
- **Yes** — Today/yesterday grace streak behavior in `getStreaks`.
- **Yes** — Week/month summary and prior-period comparison in `getSummary` / `summarizePeriod`.
- **Yes** — Chart series day/week/month, zero-fill, weight last value, and 400-bucket limit in `getSeries`.
- **Yes** — Achievement catalog/model/lazy upsert/seen flow in catalog, model, and `evaluateAchievements` / `getAchievements` / `markAchievementsSeen`.
- **Yes** — Dashboard compact Promise-based reads in `getDashboard`; achievement evaluation runs before unread achievement queries.
- **Yes** — Goal and achievement cleanup registration in module cleanup files.
- **Yes** — Manual checklist created at `docs/GOALS-PROGRESS-MANUAL-TEST.md`.
- **No live database result** — no MongoDB-backed run or Vitest run is claimed in this report.

## 12. How to Run and Manually Test

From `FITNESS-API/`:

```sh
npm install
npm run dev
```

Configure a valid MongoDB URI and JWT environment in the local environment. Use [GOALS-PROGRESS-MANUAL-TEST.md](../docs/GOALS-PROGRESS-MANUAL-TEST.md) for Goal/Progress cases and [ACTIVITY-MANUAL-TEST.md](../docs/ACTIVITY-MANUAL-TEST.md) for activity Task 0a regression cases. Run `npm test` only when the MongoDB binary is available; the project Vitest hook timeout is already 300 seconds.

No automated tests or assertions were added or weakened.

## 13. Decisions and Deviations

- Goals use HTTP 201 on create and 200 for reads/updates, matching the existing module envelope convention.
- Past dates are judged against current goals because no historical goal snapshot is stored.
- Weekly streak “unmet current week” is excluded but does not erase preceding consecutive met weeks.
- The workout-distance metric includes cardio block distance only and excludes Activity distance estimates.
- The current `onTrack` weight result is a simple trend projection; it does not model plateaus or changing habits.
- Achievement retroactive detection uses detection time as `earnedAt`, and catalog evaluation is lazy on achievements/dashboard only.
- The dashboard calls achievement evaluation first so the first dashboard call can reflect retroactively awarded achievements.
- No packages or automated tests were added.

## 14. Known Issues, Limitations, and Technical Debt

- No live database/MongoDB integration run was performed. Unique partial-index behavior, bulk/race handling, and aggregation output should be manually verified.
- Goal weekly streak/history uses 8 weeks and public workout aggregation, but existing-workout edits/deletes are naturally reflected lazily.
- Weight projection depends on at least two daily weight points spanning seven days and does not retain historical goal progress.
- Achievement checks for steps and water use bounded 365-day public ranges; first/lifetime distance/workout checks use lifetime bounded aggregates.
- The dashboard evaluates achievements and performs multiple public reads; it is compact in response but not a single database call. Dashboard latency should be measured and cached/optimized only after live data volume is known.
- Achievement evaluation performs bounded lifetime/365-day queries, not a user's entire event history, but multiple Promise/public calls and goal writes can still add latency.
- Public workout type breakdown and public workout daily functions use timezone-local Mongo aggregation but may need live DST verification.
- Public hydration and weight ranges are local-date string projections rather than converting with per-day timestamp boundaries; this matches the “from/to local dates” design.
- Goal/achievement progress race handling relies on Mongoose atomic upserts/unique indexes and should be integration-tested under concurrent requests.
- Goal service still imports Account directly for timezone and profile; this is only Account identity/timezone context and not Workout/Measurement/Hydration/Activity model access.

## 15. Recommended Next Steps

- Run the manual checklist against MongoDB, prioritizing concurrent active-goal creation, weight goal projection, DST/week boundaries, and achievement upserts.
- Run the existing Vitest suite once the MongoDB Memory Server binary is available; keep the 300-second hook timeout and optional teardown.
- Add mobile client integration for Goals settings, weekly progress, Progress streaks/dashboard, series, and achievement seen state.
- Add pagination or a bounded cache for a large-account dashboard if live latency exceeds targets.
- Decide whether Activity and Hydration Goals later migrate into the Goals module with historical/current goal snapshots.
- Add historical goal snapshots only if future product rules require retroactive goal history instead of current-goal comparisons.
