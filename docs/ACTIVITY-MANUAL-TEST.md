# Activity And Steps Manual Test Checklist

Run the API from `FITNESS-API/` with MongoDB configured. Use two accounts with different tokens. Set account A's timezone to `America/Los_Angeles` for the timezone-boundary checks. Replace sample dates if today's local date differs; date examples below illustrate request shapes.

```sh
export API=http://localhost:5000/api
export TOKEN_A='account-a-jwt'
export TOKEN_B='account-b-jwt'
```

## Settings

- [ ] `GET /activity/settings` creates settings lazily and returns `dailyStepGoal: 10000`, `dailyActiveMinutesGoal: 30`.

```sh
curl -i "$API/activity/settings" -H "Authorization: Bearer $TOKEN_A"
```

- [ ] Update both goals, fetch again, and confirm persisted values.

```sh
curl -i -X PATCH "$API/activity/settings" -H "Authorization: Bearer $TOKEN_A" -H 'Content-Type: application/json' -d '{"dailyStepGoal":12000,"dailyActiveMinutesGoal":45}'
```

- [ ] Reject step goals below 1000 or above 100000, active-minute goals below 5 or above 1440, fractions, unknown keys, and an empty patch with HTTP 400.

## Daily Date Validation And Idempotency

- [ ] `PUT /activity/daily/2026-11-18` with required `steps` accepts the date only if it is today in account A's timezone; a past date such as `2026-11-17` is accepted.
- [ ] Near midnight in `America/Los_Angeles`, compare UTC date with the account-local date. The account-local today is accepted; the next local date is rejected with HTTP 400 even if UTC has advanced earlier.
- [ ] Reject a date more than 730 days before account-local today with HTTP 400.
- [ ] Reject malformed `2026-1-18` and impossible `2026-02-30` with HTTP 400. Date validation occurs before body processing on the dated endpoint.
- [ ] Send the same PUT twice with different values. Both calls return 200; the second replaces steps and optional values, recalculates estimates as needed, and updates `lastSyncedAt`.

```sh
curl -i -X PUT "$API/activity/daily/2026-11-18" -H "Authorization: Bearer $TOKEN_A" -H 'Content-Type: application/json' -d '{"steps":10000,"activeMinutes":30,"source":"phone"}'
curl -i -X PUT "$API/activity/daily/2026-11-18" -H "Authorization: Bearer $TOKEN_A" -H 'Content-Type: application/json' -d '{"steps":5000,"source":"manual"}'
```

- [ ] Confirm the second response has `steps: 5000`, estimated distance/calories, no stale `activeMinutes`, server-owned estimate flags, and a fresh `lastSyncedAt`.

## Estimates

- [ ] With profile height 175 cm and latest measurement weight 70 kg, PUT 10000 steps without distance/calories. Expected `distanceKm: 7.25` and `caloriesBurned: 269` (approximately), with both estimated flags true.
- [ ] With no height, use default stride 0.762 m: 10000 steps estimates 7.62 km.
- [ ] With no latest or profile weight, use 70 kg for calorie estimation.
- [ ] Supply both `distanceKm` and `caloriesBurned`; they are stored unchanged and both estimated flags are false.
- [ ] Supply distance only; preserve it and estimate calories. Supply calories only; preserve it and estimate distance.
- [ ] Reject caller-provided `distanceEstimated`, `caloriesEstimated`, `lastSyncedAt`, or `account` as unknown fields with HTTP 400.

## Bulk Sync

- [ ] Send several valid days (up to 31) and confirm each succeeds. Each sync replaces that date's values; omitted active minutes are cleared.
- [ ] Include two entries for the same date, even if one also has an invalid value; each occurrence of that repeated date should report failure with a duplicate-date reason.
- [ ] Include a future date, an impossible date, and an invalid steps value alongside valid days. HTTP remains 200 and each result identifies its own success/failure and reason; valid days are still saved.
- [ ] A malformed top-level body, unknown top-level field, empty `days`, or more than 31 items returns HTTP 400.

```sh
curl -i -X POST "$API/activity/sync" -H "Authorization: Bearer $TOKEN_A" -H 'Content-Type: application/json' -d '{"days":[{"date":"2026-11-16","steps":8000},{"date":"2026-11-16","steps":9000},{"date":"2026-11-17","steps":-1},{"date":"2026-11-18","steps":12000}]}'
```

## Today

- [ ] With a record for account-local today, verify date, steps, goals, remaining steps, uncapped and capped percentages, active-minute capped percentage, distance, active minutes, calories, estimated flags, source, and `lastSyncedAt`.
- [ ] Without a record, expect HTTP 200, `tracked: false`, zero values, false estimate flags, null source and `lastSyncedAt`; no 404.
- [ ] Record more steps than the goal. `percent` exceeds 100, `percentCapped` is 100, `remainingSteps` is zero, and `goalReached` is true.
- [ ] Verify workout calories are not added to activity calories.

```sh
curl -i "$API/activity/today" -H "Authorization: Bearer $TOKEN_A"
```

## History And Summary

- [ ] Request a range with tracked dates and gaps. Every inclusive date is returned; gaps have zeros and `tracked: false`.
- [ ] Verify `goalReached` is evaluated against the current step goal, including zero days (normally false).
- [ ] Verify the summary by hand for the selected range: `totalSteps`, rounded `averageSteps` over tracked days only, `daysTracked`, `daysGoalReached`, `bestDay` or null, `totalDistanceKm`, `totalActiveMinutes`, and `totalCaloriesBurned`.
- [ ] Exactly 366 inclusive dates succeeds; 367 dates returns HTTP 400.
- [ ] Provide a future `from` without `to` (which defaults to today); the effective reversed range returns HTTP 400.

```sh
curl -i "$API/activity/daily?from=2026-11-01&to=2026-11-18" -H "Authorization: Bearer $TOKEN_A"
```

## Ownership And Authentication

- [ ] Requests without a token return 401.
- [ ] Create an activity date for account A, then GET or DELETE it with account B's token. GET and DELETE return 404, never 403. Account B's history and today response do not reveal A's data.
- [ ] Malformed date paths return 400 before any record lookup.

```sh
curl -i "$API/activity/daily/2026-11-18" -H "Authorization: Bearer $TOKEN_B"
```

## Account Deletion

- [ ] Create activity history and non-default settings for account A. Delete account A through `DELETE /account/me` with the current password. Confirm all `DailyActivity` and `ActivitySettings` rows for A are gone and account B's data remains.

## Task 0a Automatic Sync Merge Rules

- [ ] Create a manual or phone record for a date, then send an automatic `phone` or `health_connect` sync with lower `steps`, `distanceKm`, `activeMinutes`, and `caloriesBurned`. Confirm steps/activeMinutes/distance/calories do not decrease. `source` becomes the incoming non-manual source, `lastSyncedAt` is refreshed, and estimate flags are recalculated whenever a chosen value is estimated.
- [ ] Send a phone sync where one optional field is missing. Confirm that field is left as-is unless it must be recalculated because an estimate is no longer valid.
- [ ] Re-send the same date with `source: "manual"` and lower values. Confirm all supplied fields replace exactly, including optional fields and estimate flags (`false` for supplied distance/calories), then omit optional values and confirm estimates are recalculated for the manual record.
- [ ] Repeat in bulk sync and confirm valid rows use the same merge rules while duplicate dates remain per-day failures.

## Earlier-Phase Task 0 Regression Checks

- [ ] Upload and list progress photos. Create/list responses have the API image path but no `expiresAt`, Cloudinary URL, or `image.publicId`.
- [ ] For hydration `/daily`, use an account timezone far from UTC and timestamps at both ends of local boundary dates. Confirm the full local day at `from` and the full local day at `to` contribute, while the response shape is unchanged.
- [ ] Confirm `vitest.config.js` sets `hookTimeout` to at least 300000 ms and both account suites use optional Mongo server teardown. Run the suite only when the MongoDB binary is already available locally or network access permits the normal download.

## Task 1 Estimated/Supplied Activity Merge Manual Cases

- [ ] Case a: begin with estimated `distanceKm`/`caloriesBurned`, then an automatic sync supplies lower real values. Supplied values replace estimates and both flags become false, regardless of value size.
- [ ] Case b: after both values are supplied, an automatic sync supplies lower/zero/higher values. Keep the higher real existing or incoming value and keep both flags false.
- [ ] Case c: existing distance/calories are estimated and the automatic request omits both. Recompute distance from merged steps and calories from the resulting distance/current weight; keep both flags true.
- [ ] Case d: existing distance/calories are supplied and the automatic request omits both. Keep existing values and false flags even while steps or activeMinutes increase.
