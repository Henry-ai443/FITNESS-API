# Hydration Tracking Manual Test Checklist

Run the API from `FITNESS-API` with `npm run dev`. Ensure MongoDB and the existing account auth configuration are available. Commands below use `curl`; replace `TOKEN_A`, `TOKEN_B`, and IDs with values from the responses. Never put real credentials in a shared shell history.

```sh
export API=http://localhost:5000/api
export TOKEN_A='account-a-jwt'
export TOKEN_B='account-b-jwt'
```

## Authentication

- [ ] Create or sign in to two separate accounts using the existing `/api/account/register` and `/api/account/login` endpoints. Save each returned token separately.
- [ ] Confirm every hydration request without a token returns HTTP 401 and the existing `{ success: false, message, errors }` shape.
- [ ] Confirm an expired token returns HTTP 401 with `Authentication token expired`.

## Settings

- [ ] Fetch hydration settings for the authenticated account.

```sh
curl -i "$API/hydration/settings" -H "Authorization: Bearer $TOKEN_A"
```

- [ ] Update the daily target and quick-add amounts, then fetch again to verify the values persist.

```sh
curl -i -X PATCH "$API/hydration/settings" -H "Authorization: Bearer $TOKEN_A" -H 'Content-Type: application/json' -d '{"dailyTargetMl":2500,"quickAddAmountsMl":[200,350,500,750]} '
curl -i "$API/hydration/settings" -H "Authorization: Bearer $TOKEN_A"
```

- [ ] PATCH `{"dailyTargetMl":null}` and verify `effectiveTargetMl` falls back to the suggested target. Verify `suggestedTargetSource` precedence with a latest measurement, profile weight, and neither weight; the calculated target is rounded to 50 mL and clamped to 1500..4000 mL.
- [ ] Verify `quickAddAmountsMl` accepts 1 through 6 integer values from 50 through 2000 and rejects empty, 7-item, fractional, or out-of-range values.

- [ ] Confirm a reminder configuration with a valid time range persists but invalid time ranges fail with HTTP 400.

```sh
curl -i -X PATCH "$API/hydration/settings" -H "Authorization: Bearer $TOKEN_A" -H 'Content-Type: application/json' -d '{"reminder":{"enabled":true,"intervalMinutes":90,"startTime":"07:30","endTime":"21:00"}}'
curl -i -X PATCH "$API/hydration/settings" -H "Authorization: Bearer $TOKEN_A" -H 'Content-Type: application/json' -d '{"reminder":{"enabled":true,"startTime":"21:00","endTime":"07:30"}}'
```

- [ ] After storing a valid range, PATCH only `startTime` or only `endTime` so the merged range becomes invalid. Expect HTTP 400 and verify the prior settings remain unchanged.

## Create And List Logs

- [ ] Create several water logs for account A with different beverages and amounts. Save the returned IDs as `LOG_1`, `LOG_2`, and `LOG_3`.

```sh
curl -i -X POST "$API/hydration/logs" -H "Authorization: Bearer $TOKEN_A" -H 'Content-Type: application/json' -d '{"amountMl":250,"beverage":"water","loggedAt":"2026-11-10T08:00:00.000Z"}'
curl -i -X POST "$API/hydration/logs" -H "Authorization: Bearer $TOKEN_A" -H 'Content-Type: application/json' -d '{"amountMl":350,"beverage":"tea","loggedAt":"2026-11-10T11:00:00.000Z"}'
curl -i -X POST "$API/hydration/logs" -H "Authorization: Bearer $TOKEN_A" -H 'Content-Type: application/json' -d '{"amountMl":500,"beverage":"coffee","loggedAt":"2026-11-10T15:00:00.000Z"}'
```

- [ ] List logs using default pagination and with a beverage filter, from/to range, and a custom page size.

```sh
curl -i "$API/hydration/logs" -H "Authorization: Bearer $TOKEN_A"
curl -i "$API/hydration/logs?beverage=water&page=1&limit=10" -H "Authorization: Bearer $TOKEN_A"
curl -i "$API/hydration/logs?from=2026-11-10T00:00:00.000Z&to=2026-11-10T23:59:59.999Z" -H "Authorization: Bearer $TOKEN_A"
```

- [ ] Read one log by ID and verify the returned object matches the created values.

```sh
curl -i "$API/hydration/logs/$LOG_1" -H "Authorization: Bearer $TOKEN_A"
```

## Update And Delete

- [ ] Update an existing log for a different amount or beverage. Confirm the patch succeeds and the values change.

```sh
curl -i -X PATCH "$API/hydration/logs/$LOG_2" -H "Authorization: Bearer $TOKEN_A" -H 'Content-Type: application/json' -d '{"amountMl":600,"beverage":"sports_drink"}'
```

- [ ] Delete a log and ensure the GET by ID returns 404 afterwards.

```sh
curl -i -X DELETE "$API/hydration/logs/$LOG_3" -H "Authorization: Bearer $TOKEN_A"
curl -i "$API/hydration/logs/$LOG_3" -H "Authorization: Bearer $TOKEN_A"
```

## Today And History

- [ ] Fetch today’s hydration summary and verify the totals, remaining amount, goal reached state, and per-beverage breakdown.

```sh
curl -i "$API/hydration/today" -H "Authorization: Bearer $TOKEN_A"
```

- [ ] Fetch daily history for a 7-day or 30-day range and verify the summary includes tracked days and average totals.

```sh
curl -i "$API/hydration/daily?from=2026-11-01T00:00:00.000Z&to=2026-11-10T23:59:59.999Z" -H "Authorization: Bearer $TOKEN_A"
```

- [ ] Verify `from` and `to` are treated as account-local calendar dates: the API includes logs from the start of the local day containing `from` through the end of the local day containing `to`, including both boundary days.

- [ ] Include a local date with no logs and verify it appears with `totalMl: 0` and `entriesCount: 0`. Choose timestamp bounds that end partway through a local date and verify that date still appears, grouped using the account timezone.
- [ ] Request exactly 366 inclusive local calendar dates and expect success; request 367 and expect HTTP 400.
- [ ] Verify today's response uses the account-local date and includes `remainingMl` no lower than zero, uncapped `percent`, capped `percentCapped`, `goalReached`, `entriesCount`, beverage `breakdown`, `entries`, and `quickAddAmountsMl`.

## Failure And Ownership Cases

- [ ] Submit invalid values such as `amountMl: 0`, `amountMl: 5001`, or a disallowed beverage; expect HTTP 400 validation errors.
- [ ] Submit unknown body fields including `account` and `createdAt`; expect HTTP 400. Confirm they cannot be overwritten by PATCH.
- [ ] GET, PATCH, and DELETE with malformed ID `not-an-object-id`; expect HTTP 400.
- [ ] With account B's token, GET/PATCH/DELETE account A's log IDs; each should return HTTP 404, never 403. Confirm the log remains unchanged.
- [ ] With account A's valid token, GET an unknown valid ObjectId; expect HTTP 404.
- [ ] Send invalid/expired JWTs; expect HTTP 401.

## Account Deletion Cleanup

- [ ] Create at least one hydration log for account A and one for account B. Delete account A through the existing endpoint (requires current password).

```sh
curl -i -X DELETE "$API/account/me" -H "Authorization: Bearer $TOKEN_A" -H 'Content-Type: application/json' -d '{"currentPassword":"account-a-current-password"}'
```

- [ ] Confirm account A’s hydration logs are removed from the database, account B’s hydration log remains, and account deletion returns success.
