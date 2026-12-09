# Measurement Module Manual Test Checklist

## 1) Timezone support

### Invalid timezone

1. Register or update an account with timezone: `America/UnknownCity`.
2. Expected result: `400` with validation errors and a message that the timezone must be a valid IANA timezone.

### Local-day workout summary by timezone

1. Create or log in with an account whose timezone is `Africa/Nairobi`.
2. Create workouts near midnight local time, such as at `2026-11-14T23:30:00+03:00` and `2026-11-15T00:40:00+03:00`.
3. Call:

```bash
curl -X GET "http://localhost:5000/api/workouts/summary?from=2026-11-14T00:00:00+00:00&to=2026-11-16T00:00:00+00:00" \
  -H "Authorization: Bearer <TOKEN>"
```

4. Expected result: the `byDay` list groups by local dates in `Africa/Nairobi` (for example `2026-11-14` and `2026-11-15`), not UTC.

## 2) Create body measurements

### Weight-only check-in

```bash
curl -X POST "http://localhost:5000/api/measurements" \
  -H "Authorization: Bearer <TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{"weightKg": 72.5}'
```

Expected: `201` with success true and the created record.

### Circumferences-only check-in

```bash
curl -X POST "http://localhost:5000/api/measurements" \
  -H "Authorization: Bearer <TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{"waistCm": 86, "hipsCm": 95, "neckCm": 38}'
```

Expected: `201` and one record.

### Full check-in

```bash
curl -X POST "http://localhost:5000/api/measurements" \
  -H "Authorization: Bearer <TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{"weightKg": 74.2,"bodyFatPercent": 18.4,"waistCm": 84,"hipsCm": 96,"neckCm": 37,"chestCm": 103,"leftBicepCm": 31,"rightBicepCm": 31.5,"leftThighCm": 57,"rightThighCm": 58,"leftCalfCm": 38,"rightCalfCm": 38.5,"notes":"Good week"}'
```

Expected: `201` and persisted data.

### Empty check-in rejection

```bash
curl -X POST "http://localhost:5000/api/measurements" \
  -H "Authorization: Bearer <TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{"notes":"No measurements"}'
```

Expected: `400` with `At least one measurement value is required`.

### Unknown field rejection

```bash
curl -X POST "http://localhost:5000/api/measurements" \
  -H "Authorization: Bearer <TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{"weightKg": 72.5, "extraField": true}'
```

Expected: `400` with validation errors for the extra key.

## 3) Read, update, and delete

### List and pagination

```bash
curl -X GET "http://localhost:5000/api/measurements?page=1&limit=2&from=2026-01-01T00:00:00+00:00&to=2026-12-31T23:59:59+00:00" \
  -H "Authorization: Bearer <TOKEN>"
```

Expected: `200` with `items`, `page`, `limit`, `total`, and `totalPages`.

### Update with clear field

```bash
curl -X PATCH "http://localhost:5000/api/measurements/<ID>" \
  -H "Authorization: Bearer <TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{"waistCm": null, "notes": "Waist cleared"}'
```

Expected: `200`; the waist field becomes unset while the record still has other values.

### Invalid ObjectId

```bash
curl -X GET "http://localhost:5000/api/measurements/not-a-valid-id" \
  -H "Authorization: Bearer <TOKEN>"
```

Expected: `400`.

### Other user record

1. Create a second account and create an event under that account.
2. Try to fetch or patch the first account record with the second token.
3. Expected: `404` with `Measurement not found` (never `403`).

### Delete

```bash
curl -X DELETE "http://localhost:5000/api/measurements/<ID>" \
  -H "Authorization: Bearer <TOKEN>"
```

Expected: `200` with success message.

## 4) Latest snapshot with BMI and body-fat estimate

### Male sample

Use the latest values:
- heightCm: `175`
- weightKg: `78.4`
- waistCm: `88`
- neckCm: `39`

Expected BMI:

$BMI = 78.4 / (1.75^2) = 25.6$

Category: overweight.

Expected Navy result:

$495 / (1.0324 - 0.19077 \times log10(88 - 39) + 0.15456 \times log10(175)) - 450$

Approximately `17.5%` estimated body fat.

### Female sample

Use the latest values:
- heightCm: `165`
- weightKg: `62.1`
- waistCm: `74`
- hipsCm: `94`
- neckCm: `31`

Expected BMI:

$BMI = 62.1 / (1.65^2) = 22.8$

Category: normal.

Expected Navy result:

$495 / (1.29579 - 0.35004 \times log10(74 + 94 - 31) + 0.22100 \times log10(165)) - 450$

Approximately `25.4%` estimated body fat.

### Missing required data cases

- If `weightKg` is missing but height exists, `bmi.value` should be `null` and `bmi.reason` should explain why.
- If the account profile is `other` or `prefer_not_to_say`, `bodyFatEstimate.value` should be `null` with a reason.
- If `waistCm <= neckCm` for a male profile, `bodyFatEstimate.value` should be `null` and the reason should say why.

## 5) Weight trend

Create at least 10 entries over several days for the same account with at least two entries on the same day, for example:

- `2026-01-01`: 80.0
- `2026-01-01`: 79.8
- `2026-01-03`: 79.5
- `2026-01-05`: 78.9
- `2026-01-08`: 78.4
- `2026-01-12`: 77.8
- `2026-01-16`: 77.2
- `2026-01-22`: 76.5
- `2026-01-29`: 75.9
- `2026-02-02`: 75.1

Call:

```bash
curl -X GET "http://localhost:5000/api/measurements/weight/trend?from=2026-01-01T00:00:00+00:00&to=2026-02-03T00:00:00+00:00" \
  -H "Authorization: Bearer <TOKEN>"
```

Expected:
- `points` has one entry per local day, taking the latest value for duplicate dates.
- `summary.firstWeightKg` is `80.0` and `summary.lastWeightKg` is `75.1`.
- `summary.changeKg` is `-4.9`.
- `summary.changePercent` is approximately `-6.13%`.
- `summary.minimumWeightKg` is `75.1` and `maximumWeightKg` is `80.0`.
- `summary.averageWeightKg` is the average of the daily deduplicated points.
- `weeklyRateKg` is the average change per week over the range.
- The moving average uses the previous 7 calendar days including the current day.

## 6) Progress photos

### Upload good photo

```bash
curl -X POST "http://localhost:5000/api/measurements/photos" \
  -H "Authorization: Bearer <TOKEN>" \
  -F "photo=@/path/to/photo.jpg" \
  -F "angle=front" \
  -F "takenAt=2026-11-14T07:00:00+00:00" \
  -F "note=Progress update"
```

Expected: `201`, database row created, and an API image path in the response. The response must not expose a Cloudinary URL, `image.publicId`, or `expiresAt`.

### List photos

```bash
curl -X GET "http://localhost:5000/api/measurements/photos?page=1&limit=10" \
  -H "Authorization: Bearer <TOKEN>"
```

Expected: `200` with newest-first photos and an API image path for each item. The response must not expose Cloudinary URLs, `image.publicId`, or `expiresAt`.

### Private image access

Request `/api/measurements/photos/<PHOTO_ID>/image` with the same JWT. Expected: image bytes, the correct image content type, and `Cache-Control: private, max-age=300`. Without a JWT expect `401`; with another account's JWT expect `404`. The raw Cloudinary asset should not be publicly reachable without authorization.

### Wrong file type and oversize file

- Try `photo=@/path/to/document.pdf`.
- Try `photo=@/path/to/large-image.jpg` bigger than 5 MB.

Expected: `400` with the upload validation error.

### Delete photo

```bash
curl -X DELETE "http://localhost:5000/api/measurements/photos/<PHOTO_ID>" \
  -H "Authorization: Bearer <TOKEN>"
```

Expected: success response and Cloudinary best-effort cleanup.

## 7) Account deletion cleanup

1. Delete the account with `DELETE /api/account/me` after confirming the password.
2. Expected result: all related measurement records are removed and all progress photo documents are removed.
3. Cloudinary assets are deleted best-effort; log failures are acceptable, but the API should still complete successful deletion when the database cleanup succeeds.
