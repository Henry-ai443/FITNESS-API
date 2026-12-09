# Workout Tracking Manual Test Checklist

Run the API from `FITNESS-API` with `npm run dev`. Ensure MongoDB and the existing account auth configuration are available. Commands below use `curl`; replace `TOKEN_A`, `TOKEN_B`, and IDs with values from the responses. Never put real credentials in a shared shell history.

```sh
export API=http://localhost:5000/api
export TOKEN_A='account-a-jwt'
export TOKEN_B='account-b-jwt'
```

## Authentication

- [ ] Create or sign in to two separate accounts using the existing `/api/account/register` and `/api/account/login` endpoints. Save each returned token separately.
- [ ] Confirm every workout request without a token returns HTTP 401 and the existing `{ success: false, message, errors }` shape.
- [ ] Confirm an expired token returns HTTP 401 with `Authentication token expired`.

## Create

- [ ] Create a strength workout with a warm-up and working sets. Expected totals: 3 working sets, 18 reps, and 970 kg volume; warm-up is excluded.

```sh
curl -i -X POST "$API/workouts" -H "Authorization: Bearer $TOKEN_A" -H 'Content-Type: application/json' -d '{"title":"Bench day","type":"strength","startedAt":"2026-11-10T09:00:00.000Z","durationMinutes":50,"caloriesBurned":300,"exercises":[{"name":"Bench Press","order":1,"sets":[{"reps":10,"weightKg":20,"isWarmup":true},{"reps":8,"weightKg":50},{"reps":6,"weightKg":55},{"reps":4,"weightKg":60}]}]}'
```

- [ ] Create cardio with a derived pace: 5 km in 30 minutes should produce 360 seconds/km.

```sh
curl -i -X POST "$API/workouts" -H "Authorization: Bearer $TOKEN_A" -H 'Content-Type: application/json' -d '{"title":"Easy run","type":"running","startedAt":"2026-11-11T07:00:00.000Z","durationMinutes":30,"caloriesBurned":250,"cardio":{"distanceKm":5,"avgHeartRate":145,"maxHeartRate":165,"elevationGainM":40}}'
```

- [ ] Create a mixed HIIT workout containing both an exercise and cardio block.

```sh
curl -i -X POST "$API/workouts" -H "Authorization: Bearer $TOKEN_A" -H 'Content-Type: application/json' -d '{"title":"Intervals","type":"hiit","startedAt":"2026-11-12T08:00:00.000Z","durationMinutes":20,"exercises":[{"name":"Kettlebell Swing","sets":[{"reps":12,"weightKg":16}]}],"cardio":{"distanceKm":2}}'
```

- [ ] Save each returned `_id` as `STRENGTH_ID`, `RUN_ID`, and `HIIT_ID` for subsequent requests.
- [ ] Confirm create returns HTTP 201 and a `{ success, message, data }` body.

## List And Read

- [ ] List default page and limit; confirm descending `startedAt` order and pagination envelope.

```sh
curl -i "$API/workouts" -H "Authorization: Bearer $TOKEN_A"
curl -i "$API/workouts?page=1&limit=2" -H "Authorization: Bearer $TOKEN_A"
```

- [ ] Filter by type, title search, from date, to date, and a bounded date range. Each request should only return this account's matching workouts.

```sh
curl -i "$API/workouts?type=strength" -H "Authorization: Bearer $TOKEN_A"
curl -i "$API/workouts?search=bench" -H "Authorization: Bearer $TOKEN_A"
curl -i "$API/workouts?from=2026-11-10T00:00:00.000Z" -H "Authorization: Bearer $TOKEN_A"
curl -i "$API/workouts?to=2026-11-11T23:59:59.999Z" -H "Authorization: Bearer $TOKEN_A"
curl -i "$API/workouts?from=2026-11-10T00:00:00.000Z&to=2026-11-11T23:59:59.999Z" -H "Authorization: Bearer $TOKEN_A"
```

- [ ] Read a workout by ID and verify full document data including totals.

```sh
curl -i "$API/workouts/$STRENGTH_ID" -H "Authorization: Bearer $TOKEN_A"
```

## Update And Delete

- [ ] Change the bench sets. Update with one working set only; totals should become 1 set, 10 reps, 600 kg volume.
- [ ] Update duration on the run to 40 minutes; since distance is unchanged and pace is omitted, derived pace should become 480 seconds/km.
- [ ] Try changing type to yoga while retaining exercises; expect HTTP 400. Then remove exercises while changing to yoga; expect success.

```sh
curl -i -X PATCH "$API/workouts/$STRENGTH_ID" -H "Authorization: Bearer $TOKEN_A" -H 'Content-Type: application/json' -d '{"exercises":[{"name":"Bench Press","sets":[{"reps":10,"weightKg":60}]}]}'
curl -i -X PATCH "$API/workouts/$RUN_ID" -H "Authorization: Bearer $TOKEN_A" -H 'Content-Type: application/json' -d '{"durationMinutes":40}'
curl -i -X PATCH "$API/workouts/$STRENGTH_ID" -H "Authorization: Bearer $TOKEN_A" -H 'Content-Type: application/json' -d '{"type":"yoga"}'
curl -i -X PATCH "$API/workouts/$STRENGTH_ID" -H "Authorization: Bearer $TOKEN_A" -H 'Content-Type: application/json' -d '{"type":"yoga","exercises":null}'
```

- [ ] Delete a workout; confirm HTTP 200 and subsequent GET returns 404.

```sh
curl -i -X DELETE "$API/workouts/$HIIT_ID" -H "Authorization: Bearer $TOKEN_A"
curl -i "$API/workouts/$HIIT_ID" -H "Authorization: Bearer $TOKEN_A"
```

## Failure And Ownership Cases

- [ ] Submit `durationMinutes: 0`, `caloriesBurned: 20001`, `perceivedEffort: 1.5`, a future `startedAt` more than 24 hours ahead, more than 50 exercises/sets, and out-of-range cardio values; expect HTTP 400 validation errors.
- [ ] Submit unknown body fields, including `account` and `totals`; expect HTTP 400. Confirm neither can be overwritten by PATCH.
- [ ] Try `exercises` on running and `cardio` on yoga; expect clear HTTP 400 section/type messages.
- [ ] GET, PATCH, and DELETE with malformed ID `not-an-object-id`; expect HTTP 400.
- [ ] With account B's token, GET/PATCH/DELETE account A's `STRENGTH_ID`; each should return HTTP 404, never 403. Confirm account A's workout remains unchanged.
- [ ] With account A's valid token, GET an unknown valid ObjectId; expect HTTP 404.
- [ ] Send invalid/expired JWTs; expect HTTP 401.

## Personal Records

- [ ] Before deleting the sample workouts, query all records and a single exercise filter.

```sh
curl -i "$API/workouts/records" -H "Authorization: Bearer $TOKEN_A"
curl -i "$API/workouts/records?exercise=bench%20press" -H "Authorization: Bearer $TOKEN_A"
```

- [ ] For the initial sample data, Bench Press records should be: heaviest 60 kg x 4 on Nov 10; most reps 8 at 50 kg (or the highest-rep working set) on Nov 10; Epley best is 68 kg from 60 kg x 4; workout volume is 970 kg for the initial bench workout (8x50 + 6x55 + 4x60). Warm-up 10x20 is ignored.
- [ ] The sample run should report longest distance 5 km, fastest pace 360 sec/km (only distances >= 1 km), and longest duration 30 minutes for type `running`.
- [ ] Add a tie set/workout and confirm ties are deterministic: earliest date wins; identical dates use ascending workout ID.

## Summary

- [ ] Request the default summary (UTC date range: current instant back 30 days through current instant) and an explicit range.

```sh
curl -i "$API/workouts/summary" -H "Authorization: Bearer $TOKEN_A"
curl -i "$API/workouts/summary?from=2026-11-10T00:00:00.000Z&to=2026-11-12T23:59:59.999Z" -H "Authorization: Bearer $TOKEN_A"
```

- [ ] With the three initial sample workouts before updates/deletion, expected totals are 3 workouts, 100 minutes, 550 calories, 7 km, and 970 kg volume. By type: strength 1/50 min/300 cal/0 km/970 kg; running 1/30 min/250 cal/5 km/0 kg; HIIT 1/20 min/0 cal/2 km/0 kg. By day: Nov 10: 1, Nov 11: 1, Nov 12: 1.
- [ ] Confirm days are grouped in UTC, workouts with omitted calories/distance contribute zero, and an empty date range returns zero totals with empty breakdown arrays.

## Account Deletion Cleanup

- [ ] Create at least two workouts for account A and one for account B. Delete account A through the existing endpoint (requires the current password).

```sh
curl -i -X DELETE "$API/account/me" -H "Authorization: Bearer $TOKEN_A" -H 'Content-Type: application/json' -d '{"currentPassword":"account-a-current-password"}'
```

- [ ] Confirm account A's workouts are removed from the database, account B's workout remains, and account deletion returns success.
- [ ] Confirm a cleanup failure prevents account deletion and does not emit workout data or secrets to logs.