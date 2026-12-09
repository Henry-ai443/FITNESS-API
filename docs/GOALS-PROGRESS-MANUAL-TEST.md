# Goals and Progress Manual Test Checklist

Run against `FITNESS-API/` with MongoDB, JWT auth, and two accounts. Use `TOKEN_A` and `TOKEN_B`; set account A to a timezone that makes midnight checks useful, for example `America/Los_Angeles`.

```sh
export API=http://localhost:5000/api
export TOKEN_A='account-a-jwt'
export TOKEN_B='account-b-jwt'
```

## Goal settings

- [ ] `GET /goals/settings` returns `weekStartsOn: monday` lazily.
- [ ] PATCH `{"weekStartsOn":"sunday"}` and fetch again; only the enum values are accepted.
- [ ] Unknown or empty settings patches return 400.

## Goal creation and active uniqueness

- [ ] Create each goal type with valid fields:

```sh
curl -i -X POST "$API/goals" -H "Authorization: Bearer $TOKEN_A" -H 'Content-Type: application/json' -d '{"type":"workouts_per_week","title":"Three workouts","targetPerWeek":3}'
curl -i -X POST "$API/goals" -H "Authorization: Bearer $TOKEN_A" -H 'Content-Type: application/json' -d '{"type":"weekly_distance_km","title":"Weekly distance","targetKmPerWeek":20}'
```

- [ ] Recreate each active type and verify HTTP 409. Abandon or delete the first goal, then recreate it successfully.
- [ ] Unknown fields, negative/fractional targets, and out-of-range targets return 400.
- [ ] Create a weight target only after logging weight. With no logged weight expect a clear 400.

## Weight goal reference and lifecycle

- [ ] Seed `start 90 kg`, then set target `80 kg` while latest weight is 90. Reference latest weight 85 should return 50 percent and 5 kg remaining.
- [ ] Create target date in the future; verify `daysLeft`, projection, and onTrack when enough 28-day trend points exist. No projection is returned when fewer than two points or fewer than seven days of data.
- [ ] `GET /goals/:id` returns current weight from the latest measurement and lazy-achievement state.
- [ ] Log a weight below or equal to 80 kg for a loss goal. GET the goal again and expect `status: achieved`, `achievedAt` set, and 100 percent.
- [ ] Create an expired future weight goal or wait until `targetDate` passes while unresolved. GET it and expect `status: expired`.
- [ ] PATCH expired goal to a future `targetDate`; expect `status: active` again.
- [ ] PATCH may abandon by status; it may not set `achieved` or `expired`.

## Weekly workout and distance goals

- [ ] Set `weekStartsOn: monday`, create a workouts-per-week target of 3, and add workouts across the boundary. The current week count includes only workouts in Monday through Sunday in the account timezone.
- [ ] Repeat with `weekStartsOn: sunday`; verify `weekStart`, `daysLeftInWeek`, history, and streak change by the selected week boundary.
- [ ] Create a 20 km weekly distance goal. Only workout `cardio.distanceKm` counts; steps or activity distance must not contribute.
- [ ] Hand-check `percent` as uncapped and `percentCapped` at 100. Verify remaining and `met`.
- [ ] For last 8 weeks, verify each week is met against the target and streak behavior: current met week adds one, an unmet current week does not erase a prior streak, and the streak stops at the first unmet prior week.

## Progress streaks

- [ ] Record step and hydration values at/above their current goals today, and one workout today. `GET /progress/streaks` should report each current streak of at least 1 and `metToday: true`.
- [ ] Do not meet today, but meet yesterday. Current streak should continue from yesterday and `metToday: false`.
- [ ] Leave today and yesterday unmet. Current is 0.
- [ ] Create a consecutive met-date gap. Verify longest streak is only the longest run inside the last 365 account-local dates.
- [ ] Change the hydration target or activity step goal and confirm streak comparisons use the current targets only.

## Period summaries and comparison

- [ ] GET `?period=week&date=2026-12-09`. Verify the period follows `weekStartsOn` and contains the date.
- [ ] GET month for `2026-12-09`; verify start `2026-12-01`, end `2026-12-31`.
- [ ] Seed workout, step, hydration, and weight data. Hand-check workout count/minutes/calories/distance/strength volume/byType, step totals/average/tracked/reached/best, hydration average/tracked/reached, weight first/last/change, and active days (workout OR step goal reached).
- [ ] Verify comparison to immediately preceding period for workout count, minutes, total steps, and average hydration; percent is null if previous average/value is zero.
- [ ] For an unfinished period, `isComplete:false` and `daysElapsed` counts elapsed local calendar days.

## Series and elapsed averages

- [ ] On Wednesday in the current week, fetch a weekly steps series bucket. Divide the bucket total by 3 elapsed local days (Monday through Wednesday), not 7 calendar days. `isComplete:false` and `daysElapsed:3`.
- [ ] Fetch the current month series on the ninth day of the month. Divide totals by 9 elapsed local days and verify `isComplete:false` and `daysElapsed:9`; a future bucket returns average 0 and 0 elapsed days.
- [ ] Verify completed past buckets divide by their full calendar length and report `isComplete:true`.

## Series

- [ ] Request each metric and bucket: `steps`, `water`, `weight`, `workout_minutes`, `calories`, `distance`; day/week/month.
- [ ] Verify totals and `averagePerDay` per bucket. Weight uses the last logged weight in the bucket and null/`hasData:false` for empty buckets.
- [ ] Empty step/water/workout buckets are zero-filled and `hasData:false` only where no source records exist.
- [ ] Exactly 400 buckets succeeds; request a larger explicit range and expect HTTP 400.
- [ ] Verify defaults: 30 day bucket dates, 12 weeks, or 12 calendar months.

## Achievements

- [ ] For a new existing account, call achievements or dashboard once. Verify retroactive awards already earned, with earnedAt set to the detection time.
- [ ] Repeat evaluation and verify no duplicates by key.
- [ ] Hand-check catalog thresholds: first/10/50/100 workouts, first weight, 10k/20k step day, 7/30 step streak, 7 water streak, first water goal, 100/500 workout km, weight goal achieved, and first weekly workout goal met.
- [ ] Mark selected keys seen using `POST /progress/achievements/seen` body `{"keys":["first_workout"]}` and verify only those update.
- [ ] Mark all seen with `{"all":true}` and verify remaining unseen achievements have seenAt set.

## Dashboard and ownership

- [ ] `GET /progress/dashboard` returns compact today, streak currents, active goals, this week, weight 30-day change, unseen achievements, and recent achievements.
- [ ] Account B cannot read account A's goals or progress; missing/foreign goal IDs return 404.
- [ ] Invalid goal IDs return 400. Invalid summary/series enums, dates, or reversed ranges return 400.

## Account deletion

- [ ] Create goals/settings and earned achievements for account A. Delete account A. Confirm Goal, GoalSettings, and Achievement records are removed while account B's records remain.

## Task 0 and earlier regression checks

- [ ] Automatic phone/health sync cannot lower a daily field; manual sync replaces supplied values exactly and recalculates estimates.
- [ ] Upload/list progress photos without `expiresAt`; hydration and activity timezone boundaries remain correct.
- [ ] All new endpoints require JWT; malformed `GOALS/:id` is 400 before lookup and missing/foreign IDs are 404.
