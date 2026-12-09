# Fitness Tracker Mobile API Reference

## Scope and availability

Examples are illustrative and not captured from a live run unless API samples are present under `docs/api-samples/`. The API source is authoritative.

## 1. Conventions

- Base URL: `http://localhost:5000` locally; deploy with a separate HTTPS base URL.
- Successful response: `{"success":true,"message":"...","data":{...}}`.
- Error response: `{"success":false,"message":"...","errors":[...]}`. `errors` is commonly an array of `{path,message}` validation objects and is empty for auth/not-found/server errors.
- Authorization: `Authorization: Bearer <JWT>`.
- JWT lifetime: `JWT_EXPIRES_IN`, default `7d` in account service. Changing the password invalidates older tokens.
- Pagination: list endpoints return `items`, `page`, `limit`, `total`, `totalPages` unless otherwise specified.
- Auth endpoints use a 15-minute rate limiter, default 10 requests outside test mode. Set `AUTH_RATE_LIMIT_MAX` to override the server process limit for a local smoke run. `NODE_ENV=test` uses a 1000-request default unless overridden.
- 400: validation or malformed date/input; 401: missing/invalid/expired JWT or invalid credentials; 403: origin rejection or an explicitly forbidden origin action; 404: missing or not owned resource, including cross-account access; 409: duplicate/active uniqueness conflict; 429: rate limited; 503: cleanup/configuration failure.
- Ownership: account-scoped queries return 404 for another user's records.
- Metric units: metric values are stored and returned as km, mL, kcal, kg, and cm. The client converts kg/lb and km/mi and fl oz as needed.

## 2. Dates and time

- ISO UTC instants: Workout `startedAt`, measurement `measuredAt`, hydration `loggedAt`, and list/filter `from`/`to` fields use ISO timestamps.
- Local date strings `YYYY-MM-DD`: Activity daily/sync/history, Goal targetDate, and Progress summary/series date fields.
- Account `timezone` is an IANA timezone used to determine account-local today and local-day grouping.
- Activity sync: obtain the local date with `Intl.DateTimeFormat` in the account timezone or the device local timezone if it matches the account, then send `YYYY-MM-DD`. Do not send ISO midnight or UTC date for `/activity/daily/:date`.

## 3. Endpoints

### Account

| Method | Path | Auth | Request | Success example | Errors |
| --- | --- | --- | --- | --- | --- |
| POST | `/api/account/register` | No | Body: `name` 1..100, `email`, `password` 8..128, optional `timezone`, age, dateOfBirth, gender, heightCm, weightKg, fitnessGoal, experienceLevel, units. | `201 {"data":{"token":"...","user":{"email":"..."}}}` | 400 validation, 409 duplicate email, 429. |
| POST | `/api/account/login` | No | `email`, `password`. | `200 {"data":{"token":"...","user":{"email":"..."}}}` | 401 generic, 429. |
| POST | `/api/account/logout` | JWT | No body. | `200 {"data":null}` | 401. |
| POST | `/api/account/forgot-password` | No | `email`. | Generic 200 reset response, even for unknown email. | 400 email, 429. |
| POST | `/api/account/reset-password/:token` | No | Path reset token; body `password` 8..128. | `200 {"data":null}` | 400 invalid/expired, 429. |
| PATCH | `/api/account/change-password` | JWT | `currentPassword`, `newPassword` 8..128. | `200 {"data":null}` | 400/401. |
| GET | `/api/account/me` | JWT | None. | `200` safe user including profile/timezone/units. | 401/404. |
| PATCH | `/api/account/me` | JWT | Optional name/timezone/profile/fitness fields/units. At least one field. | `200` updated safe user. | 400/401. |
| PATCH | `/api/account/me/email` | JWT | `email`, `currentPassword`. | `200` updated safe user. | 400/401/409. |
| POST | `/api/account/me/photo` | JWT/multipart | `photo` JPEG/PNG/WebP <=5 MB. | `200` profilePhoto. | 400/503/401. |
| DELETE | `/api/account/me/photo` | JWT | None. | `200` profilePhoto cleared. | 401. |
| DELETE | `/api/account/me` | JWT | `currentPassword`. | `200 {"data":null}` after cleanup. | 401/503 cleanup failure. |
| GET | `/api/account/me/export` | JWT | None. | `200` account export. | 401/500. |

### Workouts

| Method | Path | Auth | Request | Success example | Errors |
| --- | --- | --- | --- | --- | --- |
| POST | `/api/workouts` | JWT | `type`, `durationMinutes` 1..1440; optional ISO `startedAt`, title 1..100, calories 0..20000, effort 1..10, notes, exercises, cardio. Strict sections. | `201 {"data":{"type":"strength","totals":{"totalSets":2,"totalReps":14,"totalVolumeKg":1520}}}` | 400/401. |
| GET | `/api/workouts` | JWT | Query page/limit/type/from/to/search. | `200 {items,page,limit,total,totalPages}` | 400/401. |
| GET | `/api/workouts/records` | JWT | `exercise` optional. | `200 strength/cardio records`. | 400/401. |
| GET | `/api/workouts/summary` | JWT | ISO `from`/`to` optional. | Totals/byType/byDay. | 400/401. |
| GET | `/api/workouts/:id` | JWT | ObjectId. | `200` workout. | 400/404/401. |
| PATCH | `/api/workouts/:id` | JWT | Optional title/type/dates/duration/calories/effort/notes/exercises/cardio; at least one. | `200` recalculated workout totals. | 400/404/401. |
| DELETE | `/api/workouts/:id` | JWT | ObjectId. | `200 {data:null}`. | 400/404/401. |

Workout types: `strength`, `cardio`, `hiit`, `running`, `walking`, `cycling`, `swimming`, `yoga`, `flexibility`, `sports`, `other`.

### Measurements

| Method | Path | Auth | Request | Success example | Errors |
| --- | --- | --- | --- | --- | --- |
| POST | `/api/measurements` | JWT | Optional ISO `measuredAt`, weight 20..500, body-fat 2..70, circumference fields 5..300, plus notes <=500; at least one value. | `201 {"data":{"weightKg":72.5}}` | 400/401. |
| GET | `/api/measurements` | JWT | `page`, `limit`, ISO `from`/`to`. | Paginated items. | 400/401. |
| GET | `/api/measurements/latest` | JWT | None. | BMI, body-fat estimate, latest values. | 401. |
| GET | `/api/measurements/weight/trend` | JWT | ISO `from`/`to`. | `{points,summary,weeklyRateKg}`. | 400/401. |
| GET | `/api/measurements/:id` | JWT | ObjectId. | One owned measurement. | 400/404/401. |
| PATCH | `/api/measurements/:id` | JWT | Optional measurement fields; null clears. | `200` updated. | 400/404/401. |
| DELETE | `/api/measurements/:id` | JWT | ObjectId. | `200 {data:null}`. | 400/404/401. |
| POST | `/api/measurements/photos` | JWT multipart | `photo` jpeg/png/webp <=5 MB, optional angle/note/takenAt. | `201 {"data":{"url":"/api/measurements/photos/:id/image", "image":{...}}}` | 400/401/503. |
| GET | `/api/measurements/photos` | JWT | page/limit/angle. | Paginated photo metadata. | 400/401. |
| GET | `/api/measurements/photos/:id/image` | JWT | ObjectId path. | Raw image bytes, private Cache-Control. | 400/401/404/502. |
| DELETE | `/api/measurements/photos/:id` | JWT | ObjectId. | `200 {data:null}`. | 400/404/401. |

Photo angles: `front`, `side`, `back`, `other`.

### Hydration

| Method | Path | Auth | Request | Success example | Errors |
| --- | --- | --- | --- | --- | --- |
| POST | `/api/hydration/logs` | JWT | `amountMl` 1..5000; optional beverage/loggedAt ISO. | `201` water log. | 400/401. |
| GET | `/api/hydration/logs` | JWT | page/limit, ISO from/to, beverage. | Paginated items. | 400/401. |
| GET | `/api/hydration/logs/:id` | JWT | ObjectId. | One owned log. | 400/404/401. |
| PATCH | `/api/hydration/logs/:id` | JWT | Optional amount/beverage/loggedAt. | `200` updated. | 400/404/401. |
| DELETE | `/api/hydration/logs/:id` | JWT | ObjectId. | `200 {data:null}`. | 400/404/401. |
| GET | `/api/hydration/settings` | JWT | None. | target/suggestion/effective target. | 401/500. |
| PATCH | `/api/hydration/settings` | JWT | Nullable target 500..10000, quick-add array 1..6 values 50..2000, reminder object. | `200` updated settings. | 400/401/500. |
| GET | `/api/hydration/today` | JWT | None. | total/target/remaining/percent/breakdown/entries/quick adds. | 401/500. |
| GET | `/api/hydration/daily` | JWT | ISO `from`/`to`, max 366 local dates. | dates plus summary. | 400/401/500. |

Beverages: `water`, `tea`, `coffee`, `juice`, `sports_drink`, `milk`, `other`. Default quick adds: `[150,250,330,500]`.

### Activity

| Method | Path | Auth | Request | Success example | Errors |
| --- | --- | --- | --- | --- | --- |
| PUT | `/api/activity/daily/:date` | JWT | Local `YYYY-MM-DD`; body `steps` 0..200000 required, optional distance 0..500, activeMinutes 0..1440, calories 0..20000, source. | `200` full DailyActivity. | 400 future/old/malformed date; 401. |
| GET | `/api/activity/daily/:date` | JWT | Local date. | `200` record. | 400/404/401. |
| DELETE | `/api/activity/daily/:date` | JWT | Local date. | `200 {data:null}`. | 400/404/401. |
| POST | `/api/activity/sync` | JWT | `{days:[...]}` 1..31; strict per-day fields. | `200 {results:[{date,success,reason?}]}`. | 400 malformed envelope; per-day failures in 200. |
| GET | `/api/activity/today` | JWT | None. | Steps/goals/percent, active minutes, calories/flags, tracked. | 401/500. |
| GET | `/api/activity/daily` | JWT | Local `from`/`to`, max 366. | One entry per date, summary. | 400/401/500. |
| GET | `/api/activity/settings` | JWT | None. | Defaults/values. | 401/500. |
| PATCH | `/api/activity/settings` | JWT | `dailyStepGoal` 1000..100000; `dailyActiveMinutesGoal` 5..1440. | `200` settings. | 400/401/500. |

Sources: `manual`, `phone`, `health_connect`, `apple_health`, `wearable`. Defaults: 10000 steps, 30 active minutes.

### Goals

| Method | Path | Auth | Request | Success example | Errors |
| --- | --- | --- | --- | --- | --- |
| POST | `/api/goals` | JWT | `type`; weight: targetWeightKg 20..500 optional targetDate/title; workout: targetPerWeek 1..21; distance: targetKmPerWeek 0.5..1000. | `201 {"data":{"goal":{"type":"weight_target","status":"active"},"progress":{"progressPercent":50}}}` | 400/409/401. |
| GET | `/api/goals` | JWT | Optional status. | `200` `{goal,progress}` items. | 400/401. |
| GET | `/api/goals/settings` | JWT | None. | `200 {weekStartsOn:"monday"}`. | 401/500. |
| PATCH | `/api/goals/settings` | JWT | `weekStartsOn` monday/sunday. | `200` settings. | 400/401/500. |
| GET | `/api/goals/:id` | JWT | ObjectId. | Goal plus progress. | 400/404/401. |
| PATCH | `/api/goals/:id` | JWT | title/type target fields/targetDate/status abandoned. | `200` updated goal/progress. | 400/404/401. |
| DELETE | `/api/goals/:id` | JWT | ObjectId. | `200 {data:null}`. | 400/404/401. |

Goal types: `weight_target`, `workouts_per_week`, `weekly_distance_km`. Goal statuses: `active`, `achieved`, `abandoned`, `expired`.

### Progress

| Method | Path | Auth | Request | Success example | Errors |
| --- | --- | --- | --- | --- | --- |
| GET | `/api/progress/streaks` | JWT | None. | Steps/water/workouts current/longest/lastMetDate/metToday. | 401/500. |
| GET | `/api/progress/summary` | JWT | Required `period=week|month`, optional local `date`. | Period totals, active days, previous comparison. | 400/401/500. |
| GET | `/api/progress/series` | JWT | Required metric, optional from/to and bucket. | Bucket list with value/average/hasData/isComplete/daysElapsed. | 400 over 400 buckets/401/500. |
| GET | `/api/progress/achievements` | JWT | None. | Full catalog earned/seen/progress. Forces evaluation. | 401/500. |
| POST | `/api/progress/achievements/seen` | JWT | `{keys:[...]}` or `{all:true}`. | `{seen:true}`. | 400/401/500. |
| GET | `/api/progress/dashboard` | JWT | None. | Today, streak currents, active goals, week, weight, achievements, `achievementsRefreshed`. | 401/500. |

Series metrics: `steps`, `water`, `weight`, `workout_minutes`, `calories`, `distance`. Buckets: `day`, `week`, `month`.

## 4. Enum and constant tables

The achievement catalog keys/titles/descriptions are:

| Key | Title | Description |
| --- | --- | --- |
| `first_workout` | First Workout | Complete your first workout |
| `workouts_10` | 10 Workouts | Complete 10 workouts |
| `workouts_50` | 50 Workouts | Complete 50 workouts |
| `workouts_100` | 100 Workouts | Complete 100 workouts |
| `first_weight_log` | Weight Check-In | Log your first weight measurement |
| `steps_10k_day` | 10K Steps | Reach 10,000 steps in a day |
| `steps_20k_day` | 20K Steps | Reach 20,000 steps in a day |
| `step_streak_7` | 7-Day Step Streak | Reach the step goal 7 consecutive days |
| `step_streak_30` | 30-Day Step Streak | Reach the step goal 30 consecutive days |
| `water_streak_7` | 7-Day Water Streak | Reach the hydration target 7 consecutive days |
| `first_water_goal` | Hydration Goal | Reach the effective hydration target for the first time |
| `workout_distance_100km` | 100 Kilometres | Accumulate 100 km of workout cardio distance |
| `workout_distance_500km` | 500 Kilometres | Accumulate 500 km of workout cardio distance |
| `weight_goal_achieved` | Weight Goal Achieved | Achieve a weight target goal |
| `first_weekly_workout_goal_met` | Weekly Workout Goal | Meet a weekly workouts-per-week goal |

Default values: Activity step goal 10000, active-minute goal 30; Goal week Monday; Hydration target 2000 or weight-derived fallback; hydration quick adds `[150,250,330,500]`; achievement evaluation dashboard throttle 5 minutes; Progress streak lookback 365 days.

## 5. Notes for the mobile client

- Progress photos: `/api/measurements/photos/:id/image` requires JWT. A normal `<img>` element may not add an Authorization header; use an authenticated HTTP client or fetch plus blob URL. Cache-Control is private.
- Offline sync: PUT is idempotent for the date and POST sync is bounded to 31 days. Automatic sources keep higher steps/activeMinutes and apply estimated/supplied distance/calorie origin rules; manual source replaces values exactly.
- Local activity date: read the account timezone, format the device/calendar date as `YYYY-MM-DD`, and send that value. Do not re-bucket from device UTC timestamps.
- Home: use dashboard plus achievement seen state.
- Workouts: use workout create/list/summary/records; use measurement latest/trend separately.
- Charts: use `/api/progress/series` for zeros/bucket averages and `/api/progress/summary` for cards/comparison.
- Goals: use `/api/goals/settings` for week boundaries and `/api/goals` for live progress.
- Achievements: load `/api/progress/achievements`, show toast for unseen rows, POST seen keys/all.
- Token expiry: no refresh-token flow exists. Re-login and require password reset/change-password flows where appropriate.
- Password reset: `/forgot-password` uses a reset link and is currently email-oriented; mobile must deep-link only if deployment implements a reset-link route.

## 6. Known gaps

- No refresh tokens or automatic token renewal.
- No push notifications or in-app reminder delivery implementation.
- No social login.
- No email verification requirement.
- No mobile app source is present in this workspace.
- No live smoke-sample capture is claimed here.
