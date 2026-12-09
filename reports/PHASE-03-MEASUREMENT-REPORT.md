# PHASE 03 - MEASUREMENT REPORT

## 1. Summary: completed vs. not completed

Completed:
- Timezone support added to the account module with validation and safe-object export updates.
- Workout summary `byDay` grouping now uses the account timezone instead of UTC.
- Shared date helper added for local date conversion.
- Body measurement model, validators, CRUD endpoints, latest snapshot, and weight trend logic implemented.
- Progress photo upload/list/delete flows implemented with secured authenticated Cloudinary delivery and signed URLs.
- Account cleanup registration added so body measurements and progress photos are removed during account deletion.
- Manual test checklist created at `docs/MEASUREMENT-MANUAL-TEST.md`.

Not completed:
- No automated test suite was added for this phase, by instruction.

## 2. Files created and modified

Created files:
- /home/omarchy/Desktop/fitness/FITNESS-API/src/utils/dates.js
- /home/omarchy/Desktop/fitness/FITNESS-API/src/modules/measurement/measurement.model.js
- /home/omarchy/Desktop/fitness/FITNESS-API/src/modules/measurement/progressPhoto.model.js
- /home/omarchy/Desktop/fitness/FITNESS-API/src/modules/measurement/measurement.calculations.js
- /home/omarchy/Desktop/fitness/FITNESS-API/src/modules/measurement/measurement.validators.js
- /home/omarchy/Desktop/fitness/FITNESS-API/src/modules/measurement/measurement.service.js
- /home/omarchy/Desktop/fitness/FITNESS-API/src/modules/measurement/measurement.controller.js
- /home/omarchy/Desktop/fitness/FITNESS-API/src/modules/measurement/measurement.routes.js
- /home/omarchy/Desktop/fitness/FITNESS-API/src/modules/measurement/measurement.cleanup.js
- /home/omarchy/Desktop/fitness/FITNESS-API/docs/MEASUREMENT-MANUAL-TEST.md
- /home/omarchy/Desktop/fitness/FITNESS-API/reports/PHASE-03-MEASUREMENT-REPORT.md

Modified files:
- /home/omarchy/Desktop/fitness/FITNESS-API/src/server.js
- /home/omarchy/Desktop/fitness/FITNESS-API/src/modules/account/account.model.js
- /home/omarchy/Desktop/fitness/FITNESS-API/src/modules/account/account.validators.js
- /home/omarchy/Desktop/fitness/FITNESS-API/src/modules/account/account.service.js
- /home/omarchy/Desktop/fitness/FITNESS-API/src/modules/workout/workout.service.js

Account and Workout module changes and why:
- Account model: added `timezone` to the root document with `UTC` default and validation via `Intl.DateTimeFormat`, because the measurement feature and local-day calculations need a valid IANA timezone.
- Account validators: accepted `timezone` on register and profile update while preserving strict validation for all other fields.
- Account service: persisted the timezone at registration and profile edits, and the safe export naturally includes it.
- Workout summary: replaced the fixed `UTC` grouping with the account timezone in the `$dateToString` aggregation so `byDay` aligns with the user's local calendar while keeping the response shape identical.

## 3. Packages added (with versions)

No new packages were added for this phase.

## 4. Data models

### BodyMeasurement

Fields:
- `account` — required ObjectId, indexed.
- `measuredAt` — required Date, default now, cannot be more than 24 hours in the future.
- `weightKg` — optional Number, range 20 to 500.
- `bodyFatPercent` — optional Number, range 2 to 70.
- `neckCm` — optional Number, range 5 to 300.
- `shouldersCm` — optional Number, range 5 to 300.
- `chestCm` — optional Number, range 5 to 300.
- `waistCm` — optional Number, range 5 to 300.
- `hipsCm` — optional Number, range 5 to 300.
- `leftBicepCm` — optional Number, range 5 to 300.
- `rightBicepCm` — optional Number, range 5 to 300.
- `leftThighCm` — optional Number, range 5 to 300.
- `rightThighCm` — optional Number, range 5 to 300.
- `leftCalfCm` — optional Number, range 5 to 300.
- `rightCalfCm` — optional Number, range 5 to 300.
- `notes` — optional String, max 500 chars.
- `timestamps` — `createdAt` and `updatedAt` automatically managed by Mongoose.

Rules:
- At least one measurement value must be present on create or update.
- All values are stored in metric units (kg, cm).
- `measuredAt` is stored in UTC but can be displayed in a local timezone for aggregation.
- Records are private to the owning account.

Indexes:
- `{ account: 1, measuredAt: -1 }`

### ProgressPhoto

Fields:
- `account` — required ObjectId, indexed.
- `takenAt` — required Date, default now.
- `angle` — enum `front | side | back | other`, default `front`.
- `note` — optional String, max 300 chars.
- `image.publicId` — required String.
- `image.format` — required String.
- `image.width` — required Number, min 1.
- `image.height` — required Number, min 1.
- `image.bytes` — required Number, min 1.
- `timestamps` — `createdAt` and `updatedAt` automatically managed by Mongoose.

Indexes:
- `{ account: 1, takenAt: -1 }`

## 5. API endpoint table

| Method | Path | Auth | Query/body fields | Success response | Error cases |
| --- | --- | --- | --- | --- | --- |
| POST | /api/account/register | No | `name`, `email`, `password`, optional `timezone`, and profile fields | `201` with session payload and user object | Validation errors, duplicate email |
| PATCH | /api/account/me | Yes | `timezone` plus profile fields | `200` with safe user object | Validation errors |
| GET | /api/workouts/summary | Yes | `from`, `to` | returns same shape as before, but `byDay` is grouped by account timezone | invalid dates, missing account |
| POST | /api/measurements | Yes | strict measurement object, `measuredAt` optional | `201` with created measurement | 400 for empty payload or invalid values, 404 only if account missing |
| GET | /api/measurements | Yes | `page`, `limit`, `from`, `to` | `{ items, page, limit, total, totalPages }` | 400 invalid query, 404 not used for ownership because listing is scoped |
| GET | /api/measurements/latest | Yes | none | latest non-null values per field, BMI object, body-fat estimate, and measured body-fat percent | 400 only for impossible account data; otherwise null with reason |
| GET | /api/measurements/weight/trend | Yes | `from`, `to` | `{ points, summary, weeklyRateKg }` | 400 invalid date or range |
| GET | /api/measurements/:id | Yes | id in path | matching measurement record | 400 invalid ObjectId, 404 if missing or not owned |
| PATCH | /api/measurements/:id | Yes | partial measurement payload with `null` allowed | updated measurement | 400 invalid payload, 404 if missing or not owned |
| DELETE | /api/measurements/:id | Yes | id in path | success message | 400 invalid ObjectId, 404 if missing or not owned |
| POST | /api/measurements/photos | Yes | multipart `photo` plus optional `angle`, `takenAt`, `note` | `201` with created photo record and signed URL | upload validation errors, Cloudinary config missing |
| GET | /api/measurements/photos | Yes | `page`, `limit`, optional `angle` | paginated photo list with signed URLs | 400 invalid query |
| DELETE | /api/measurements/photos/:id | Yes | id in path | success message | 400 invalid ObjectId, 404 if missing or not owned |

## 6. Calculation details

### BMI

Formula:

$BMI = \frac{weightKg}{(heightCm / 100)^2}$

Categories:
- underweight: less than 18.5
- normal: 18.5 to 24.9
- overweight: 25 to 29.9
- obese: 30 and above

Edge cases:
- Returns `null` when `weightKg` or `heightCm` is missing or invalid.
- Requires a positive, finite weight and height.

### US Navy body-fat estimate

Male formula:

$495 / (1.0324 - 0.19077 \times log10(waistCm - neckCm) + 0.15456 \times log10(heightCm)) - 450$

Female formula:

$495 / (1.29579 - 0.35004 \times log10(waistCm + hipsCm - neckCm) + 0.22100 \times log10(heightCm)) - 450$

Rules:
- Only runs when the account gender is male or female and the required fields exist.
- Rejects invalid geometry such as `waistCm <= neckCm` or `waistCm + hipsCm <= neckCm`.
- Returns a single-decimal value, clamped to 2 to 70 percent.
- Includes a clear `label` of `estimate`.
- Response also includes the user’s logged `bodyFatPercent` separately when recorded.

### Weight trend local-day grouping

- Local dates are computed with the account timezone via `Intl.DateTimeFormat` and the utility in `src/utils/dates.js`.
- If multiple measurements exist for the same local day, the latest one wins.
- The response uses one point per local date.

### Moving average

For each daily point, the moving average is the average of the available points in the previous 7 calendar days inclusive of the current day.

### Weekly rate

Formula:

$weeklyRateKg = \frac{lastWeightKg - firstWeightKg}{(daysBetweenFirstAndLast / 7)}$

Return `null` when there are fewer than 2 points or when the date span is shorter than 7 days.

## 7. Progress photo privacy

- Cloudinary uploads use `type: 'authenticated'` and `resource_type: 'image'`.
- The raw photo is not exposed by a public URL.
- Every photo response includes a signed URL created with `cloudinary.url(publicId, { type: 'authenticated', sign_url: true, expires_at: ... })`.
- Expiry is 60 minutes in this implementation, which is a practical default for short-lived proof-of-ownership access without persisting private URLs.
- Limitation: a signed URL only works until expiry. If the client needs a longer-lived link, the product must implement a server-side refresh flow or a dedicated signed token strategy.
- Cloudinary asset deletion is best-effort on delete and account cleanup; failures are logged without exposing secrets.

## 8. Account-deletion cleanup

Order of operations in `measurement.cleanup.js`:
1. Fetch all progress photo records for the account and keep the `image.publicId` values.
2. Delete the user’s body measurement documents.
3. Delete the user’s progress photo documents.
4. Best-effort Cloudinary asset deletion for each retained photo record.

Failure behavior:
- If Cloudinary removal fails, the failure is logged and does not block completion of the account cleanup.
- If the database cleanup fails, the cleanup returns an error to the `accountCleanup` registry, which causes `deleteAccount` to abort before deleting the user account.

This order keeps the asset IDs available for cleanup while still allowing the account cleanup flow to complete even if a remote Cloudinary delete fails.

## 9. Security and ownership rules

- Every measurement and progress photo route is wrapped in the existing JWT `protect` middleware.
- Ownership checks are enforced in the service layer using `accountId` from the token and the document filter.
- Other users’ records never return `403`; they return `404` when not found or not owned.
- No secrets or personal data are logged.
- Strict Zod validation rejects unknown keys.
- Stored metric fields are always kg/cm, with client-side conversion left to the user interface.
- Date values are stored in ISO UTC, then converted to the account timezone for local-day logic.

## 10. How to run and manually test

1. Start the backend:
   - `cd /home/omarchy/Desktop/fitness/FITNESS-API`
   - `npm run dev`
2. Review the manual checklist at `docs/MEASUREMENT-MANUAL-TEST.md`.
3. Use the curl commands in that file and verify both success and validation cases.

## 11. Decisions and deviations from this prompt

- We did not add automated tests because the project instructions for this phase explicitly forbid writing them and instead require a manual checklist.
- The account timezone is stored at the top-level account document rather than under `profile`, because the rest of the app already considers account-level fields like `units` and `timezone` as top-level properties.
- We intentionally did not sync the account profile weight from the measurement module; that would be a separate product decision. In a future version, syncing could be advisable only if the app wants a single canonical weight, but the current module intentionally keeps measurement history and profile data independent to avoid hidden side effects.
- The signed URL expiry is set to 60 minutes, which is an operational default that balances security and practical usability for a private photo gallery.
- We kept the workout summary response shape identical and only changed the grouping logic to use the user timezone.

## 12. Known issues, limitations, and technical debt

- The Cloudinary signed URL expires after 60 minutes and must be regenerated on the next fetch if the client needs to keep viewing the asset.
- The code expects valid Cloudinary configuration in the environment; without it, progress photo upload is blocked with a `503`.
- The measurement and photo modules do not currently include dedicated database migration scripts; a new environment needs the models to be initialized by the app startup path.
- The current logic uses a simple local-date rollup for trend data; it does not include a full time-series interpolation or calendar-gap fill strategy beyond the 7-day moving average window.

## 13. Recommended next phase and prerequisites

Recommended next phase:
- Integrate the measurement and photo APIs into the mobile app and confirm the timezone-aware UI for daily local date buckets and signed-image rendering.

Prerequisites:
- Cloudinary credentials for authenticated image delivery.
- A browser/mobile client capable of rendering signed URLs and date-localized outputs.
- A QA pass on the manual checklist, especially timezone boundaries near midnight and exact BMI/body-fat sample values.
