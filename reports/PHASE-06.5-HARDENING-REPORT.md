# Phase 6.5: Hardening and API Reference Report

## 1. Summary

**Completed:** Task 1 estimated/supplied activity merge rules, Task 2 throttled achievement evaluation with the `ProgressState` model and `achievementsRefreshed`, Task 3 elapsed-bucket averages and series bucket metadata, the standalone `scripts/smoke-test.js` runner and npm `smoke` script, `docs/SMOKE-TEST.md`, and `docs/API-REFERENCE.md` based on the route/validator/service code.

**Not completed / not claimed:** No live smoke run passed. A local smoke attempt was made with `node scripts/smoke-test.js --only account`; it failed because no API server was running (`fetch failed`) and correctly exited with failures. The report does not claim database-backed success. No unit or integration tests were written.

## 2. Fix Results

### Task 1 — Activity merge

Implemented in `src/modules/activity/activity.service.js` in `mergeActivityRecord`, used by both PUT and POST `/sync`.

- Steps: manual exact replacement; otherwise keep the higher value.
- Active minutes: manual exact replacement; otherwise keep the higher value.
- Distance/calories are handled independently.
- If existing value is estimated and request supplies a value: supplied value replaces estimate and flag becomes false, even if lower.
- If existing value is supplied and request supplies a value: keep the higher real value and flag false.
- If request omits an existing estimated value: recompute estimate from merged steps/distance and keep flag true.
- If request omits an existing supplied value: keep supplied value and keep flag false.
- Manual source supplied values replace exactly. For omitted manual optional values, current estimate resolution still recomputes them, preserving prior manual behavior.
- `source` and `lastSyncedAt` remain server/request merge outcomes; existing source is not retained because automatic/manual request source is the incoming source.

### Task 2 — Achievement throttle

Implemented `src/modules/progress/progressState.model.js` and `ProgressState` in `progress.service.js`.

- One document per account, unique account index, atomic lazy upsert.
- Named interval: `ACHIEVEMENT_EVALUATION_INTERVAL_MS = 5 * 60 * 1000`.
- Dashboard gets state; if `lastEvaluatedAt` is null or at least 5 minutes old, it evaluates and atomically updates the timestamp. It otherwise skips evaluation.
- Unseen/recent achievements are still read from the database on every dashboard call.
- GET achievements always calls forced evaluation and updates `lastEvaluatedAt`.
- Dashboard adds `achievementsRefreshed: true|false`; it is true only when evaluation ran.
- Cleanup deletes both Achievement and ProgressState documents.

### Task 3 — In-progress averages

Implemented in `progress.service.js/getSeries`.

- `averagePerDay` now uses elapsed local calendar days: bucket start through earlier of bucket end or account-local today.
- Future buckets have `daysElapsed: 0` and `averagePerDay: 0`.
- Every bucket has `isComplete` and `daysElapsed`.
- Weight buckets keep `averagePerDay: null`.
- Summary was checked: `averageSteps` already divides only by tracked days and `averageDailyMl` already divides only by logged hydration days, neither by full calendar length. No summary average formula changed. `daysElapsed` already used elapsed local dates for an in-progress period, and `isComplete` already used the period end.

## 3. Files Created and Modified

### Created

- `FITNESS-API/src/modules/progress/progressState.model.js` — throttle state model.
- `FITNESS-API/scripts/smoke-test.js` — standalone running-server smoke test.
- `FITNESS-API/docs/SMOKE-TEST.md` — smoke setup and flags.
- `FITNESS-API/docs/API-REFERENCE.md` — mobile API reference.
- `FITNESS-API/reports/PHASE-06.5-HARDENING-REPORT.md` — this report.

### Modified

- `FITNESS-API/src/modules/activity/activity.service.js` — estimated/supplied merge rules.
- `FITNESS-API/src/modules/progress/progress.service.js` — ProgressState throttle, elapsed bucket averages, dashboard additive field.
- `FITNESS-API/src/modules/progress/progress.cleanup.js` — cleanup continues through `deleteAccountProgress`, which now deletes Achievement and ProgressState.
- `FITNESS-API/src/middleware/rateLimiter.js` — `AUTH_RATE_LIMIT_MAX` override while preserving defaults.
- `FITNESS-API/package.json` — added `smoke` script.
- `FITNESS-API/docs/ACTIVITY-MANUAL-TEST.md` — added four estimated/supplied merge cases.
- `FITNESS-API/docs/GOALS-PROGRESS-MANUAL-TEST.md` — added elapsed Wednesday/week/month bucket cases.

## 4. Packages Added

No packages were added. The smoke script uses built-in `fetch`, `node:fs/promises`, `node:path`, `node:process`, and the existing Mongoose dependency for optional cleanup verification.

## 5. Smoke Script

### Run

```sh
AUTH_RATE_LIMIT_MAX=100 npm run dev
npm run smoke
```

With a remote target:

```sh
BASE_URL=https://example.test SMOKE_ALLOW_REMOTE=true npm run smoke
```

### Flags and environment variables

- `--only account|measurements|workouts|hydration|activity|goals|progress`.
- `--save-samples` writes redacted successful endpoint responses.
- `BASE_URL`, default `http://localhost:5000`.
- `AUTH_RATE_LIMIT_MAX`, server-side auth limiter override.
- `SMOKE_ALLOW_REMOTE=true`, permits an explicit remote target and prints a warning.
- `SMOKE_PHOTOS=true`, enables real Cloudinary upload/check/delete.
- `SMOKE_DB_CHECK=true` plus `MONGO_URI`, verifies no module documents remain for deleted smoke accounts.
- `NODE_ENV=production` is refused.

Loopback hosts are `localhost`, `127.0.0.1`, and `::1`. The script never prints tokens, passwords, or `.env` contents.

### Check coverage

Named checks cover:

1. Health database status.
2. Account registration/login/wrong password/profile/invalid timezone/forgot password/protected routes/two-account isolation.
3. Measurement weights/latest/BMI/trend/empty check/ownership.
4. Strength and cardio workouts/totals/pace/list/patch/records/summary/section validation/ownership.
5. Hydration logs/today/settings/daily zero-fill/5000+ rejection.
6. Activity PUT merge/manual replacement/sync per-day results/date/history.
7. The Task 1 estimated/supplied merge cases a-d.
8. Weight/workouts-per-week goals/settings/409/validation/ownership.
9. Progress streaks/week/month comparison/every series metric/bucket fields/400-bucket limit.
10. Achievement first-workout award exactly once/seen flow/dashboard throttle.
11. Account deletion/login afterwards and optional DB cleanup verification.
12. Optional progress-photo Cloudinary path/token privacy/check/delete.

Output contains pass/fail and milliseconds, per-module totals, slowest five requests, slow flags over 1500 ms, dashboard timing, and a final 0-on-all-pass summary.

### Deliberately not covered

- Live HTTPS/deployment behavior.
- Real Cloudinary uploads unless `SMOKE_PHOTOS=true`.
- Password reset email delivery/token receipt.
- Push notifications/social login/email verification.
- Refresh-token behavior.
- Vitest/unit/integration suite assertions.
- The script assumes a running server and does not start MongoDB or download binaries.

## 6. API Reference

`docs/API-REFERENCE.md` contains conventions, authorization/error/rate-limit behavior, UTC vs local date rules, all mounted endpoint shapes, enum tables, achievement catalog, and mobile notes/known gaps. Examples are labeled illustrative because no live API sample capture was claimed.

Source files used include account/workout/measurement/hydration/activity/goal/progress routes and validators, their services/models, `src/server.js`, `src/middleware/rateLimiter.js`, and shared `src/utils/dates.js`.

## 7. Spec Checklist

- **Yes** — Task 1: distance and calories independently merge estimated/supplied values in `mergeActivityRecord`; used by PUT and sync.
- **Yes** — Task 1 manual: active/steps rules and manual exact replacement retained.
- **Yes** — Task 1 docs: Activity checklist includes cases a-d.
- **Yes** — Task 2: `ProgressState` model created with unique account index and lazily atomic upsert.
- **Yes** — Task 2: dashboard skips under five minutes and updates atomically after evaluation; forced achievements endpoint evaluates always.
- **Yes** — Task 2: dashboard adds `achievementsRefreshed` only.
- **Yes** — Task 2 cleanup: state deleted with achievements.
- **Yes** — Task 3: series elapsed-day average and bucket fields implemented.
- **Yes** — Task 3: summary averages checked and already tracked/logged-day based; no incorrect calendar-length division found.
- **Yes** — Task 4: smoke script, npm script, safety guards, cleanup, 429 handling, output, photo/DB options.
- **Yes** — Task 4: smoke README/comment and manual checklist links.
- **Yes** — Task 5: API reference uses actual route/validator/service code and includes mobile notes and known gaps.
- **No live pass** — no running server/database was available for this pass; syntax/dry-run verification passed.

## 8. Decisions and Deviations

- Remote smoke execution is blocked unless explicit `SMOKE_ALLOW_REMOTE=true` to reduce accidental test-account activity.
- Smoke samples are redacted and have no secrets, so no `.gitignore` entry was required.
- The smoke script records request timing for every response and does not print auth tokens/passwords.
- The achievements catalog and seen flow are both exercised by the script, but two evaluations still are not proven duplicate-free until MongoDB is running.
- Summary in-progress averages were not changed because existing implementation already averages over tracked/logged dates, not full calendar length.
- The smoke script is plain Node 20+ and adds no dependencies.

## 9. Known Issues and Remaining Technical Debt

- No live smoke run passed; the first account-only invocation exited after `fetch failed` because no server was listening.
- The optional DB cleanup check opens an extra Mongoose connection and assumes explicit collection names through explicit model imports.
- Achievement throttle correctness requires concurrent/integration verification; atomic upserts exist but cross-process timing is not unit-tested.
- The smoke script uses fixed/future-date examples and account-local data around the current date; a live run should verify timezone/DST and no cross-day drift.
- Cloudinary/photo smoke checks are opt-in due real external side effects.
- No mobile deep-link reset route or refresh-token implementation exists.
- Dashboard remains multiple public-read calls rather than a database aggregation; throttle reduces achievement cost but not other dashboard reads.

## 10. Recommended Next Steps Before Mobile App

1. Start MongoDB and the API with `AUTH_RATE_LIMIT_MAX=100`, then run the smoke suite module-by-module and fix any live response mismatch.
2. Enable `SMOKE_DB_CHECK=true` once MongoDB is reachable and verify all account cleanup collections.
3. Run progress and account concurrency checks for active-goal uniqueness and achievement/ProgressState upserts.
4. Finalize mobile token persistence/expiry and deep-link password reset behavior.
5. Re-run the API reference smoke samples with `--save-samples` and verify all redaction before adding live examples.
