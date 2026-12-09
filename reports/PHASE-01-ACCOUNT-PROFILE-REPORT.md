# Phase 01: Account and Profile Report

## 1. Summary

**Completed:** MongoDB connection validation and awaited startup; Helmet, CLIENT_URL-restricted CORS, centralized JSON errors, rate limiting, and a live database health route; the Account model and account module; registration/login/logout, password reset/change, protected profile and email operations, Cloudinary photo operations, hard account deletion, and data export; `.env.example`; and integration tests.

**Not completed / not externally verified:** SMTP delivery, real Cloudinary upload/deletion, and a full production deployment. These require real external credentials/services, which were not used. No UI/mobile work was requested for this backend phase. The MongoDB-backed tests used `mongodb-memory-server` rather than a production MongoDB instance.

## 2. Files Created and Modified

Paths are relative to `FITNESS-API/`.

- `.env.example` — blank environment variable names for the API, JWT, Cloudinary, client origin, and SMTP.
- `package.json` — runtime/test dependencies and Vitest test command.
- `package-lock.json` — refreshed exact dependency resolution.
- `src/server.js` — dotenv initialization, Helmet/CORS/JSON middleware, health/account routes, central error pipeline, and database-first startup.
- `src/config/db.js` — validates `MONGO_URI`, awaits Mongoose connection, logs only after success, and exits on failure.
- `src/config/cloudinary.js` — Cloudinary SDK configuration from environment variables.
- `src/middleware/errorHandler.js` — 404 and centralized JSON errors, including Mongoose, JWT, duplicate-key, CORS, and Multer handling.
- `src/middleware/rateLimiter.js` — shared auth limiter: 10 requests per 15 minutes outside tests.
- `src/middleware/upload.js` — one in-memory image upload, 5 MB maximum.
- `src/utils/ApiError.js` — status-aware application error.
- `src/utils/asyncHandler.js` — forwards async route errors to Express error middleware.
- `src/utils/sendEmail.js` — Nodemailer SMTP delivery and development reset-link logging fallback.
- `src/modules/account/account.model.js` — Account schema, password hashing/comparison, timestamps, and safe serialization.
- `src/modules/account/account.validators.js` — strict Zod request schemas and validation middleware.
- `src/modules/account/account.middleware.js` — JWT verification, account lookup, and password-change invalidation.
- `src/modules/account/account.service.js` — account/auth/profile/photo business logic.
- `src/modules/account/account.controller.js` — endpoint handlers and consistent success responses.
- `src/modules/account/account.routes.js` — account route table and middleware composition.
- `src/modules/account/account.test.js` — Vitest/Supertest integration coverage using an in-memory MongoDB.
- `reports/PHASE-01-ACCOUNT-PROFILE-REPORT.md` — this handover and test report.

## 3. Packages Installed

Exact installed versions (`npm ls --depth=0`):

| Package | Version | Use |
|---|---:|---|
| bcryptjs | 3.0.3 | Password hashing and comparison |
| cloudinary | 2.11.0 | Profile-photo storage |
| cors | 2.8.6 | Origin policy |
| dotenv | 17.4.2 | Environment loading |
| express | 5.2.1 | HTTP server and routing |
| express-rate-limit | 8.7.4 | Auth endpoint throttling |
| helmet | 8.3.0 | HTTP security headers |
| jsonwebtoken | 9.0.3 | Signed access tokens |
| mongoose | 9.4.1 | MongoDB connection and Account model |
| multer | 2.5.0 | Multipart image upload parsing |
| nodemailer | 10.5.0 | SMTP email |
| zod | 4.6.7 | Request validation |
| mongodb-memory-server | 11.3.0 (dev) | Isolated MongoDB integration tests |
| nodemon | 3.1.14 (dev) | API development reload |
| supertest | 7.3.2 (dev) | HTTP integration tests |
| vitest | 5.1.0 (dev) | Test runner |

The install reported **6 npm audit findings** (2 moderate, 2 high, 2 critical) after all dependencies were installed. No automatic audit fix was applied. Run `npm audit` in `FITNESS-API/` to inspect current advisories before deployment.

## 4. Account Data Model

`src/modules/account/account.model.js` defines `Account` with Mongoose timestamps (`createdAt`, `updatedAt`). Fields:

| Field | Type / constraints | Notes |
|---|---|---|
| `name` | String, required, trimmed, max 100 | |
| `email` | String, required, unique, lowercase, trimmed, email pattern | Duplicate key maps to HTTP 409 |
| `password` | String, required, min 8, `select: false` | Hashed with bcryptjs cost 12 in pre-save hook |
| `profile.age` | Number, 1–120 | Optional |
| `profile.dateOfBirth` | Date | Optional |
| `profile.gender` | Enum: `male`, `female`, `other`, `prefer_not_to_say` | Optional |
| `profile.heightCm` | Number, 1–300 | Optional |
| `profile.weightKg` | Number, 1–700 | Optional |
| `fitnessGoal` | Enum: `lose_weight`, `build_muscle`, `stay_fit`, `improve_endurance`, `other` | Optional |
| `experienceLevel` | Enum: `beginner`, `intermediate`, `advanced` | Optional |
| `units.weight` | Enum: `kg`, `lb`; default `kg` | |
| `units.distance` | Enum: `km`, `mi`; default `km` | |
| `profilePhoto.url` | String or null | Cloudinary secure URL |
| `profilePhoto.publicId` | String or null | Cloudinary asset identifier |
| `passwordResetToken` | String, `select: false` | SHA-256 hash of one-time token |
| `passwordResetExpires` | Date, `select: false` | 15-minute expiry |
| `passwordChangedAt` | Date, `select: false` | Invalidates earlier JWTs |
| `isActive` | Boolean, default true | Inactive accounts cannot authenticate |
| `createdAt`, `updatedAt` | Date | Mongoose timestamps |

`comparePassword()` verifies a candidate against the stored hash. `toSafeObject()` excludes password hash, reset-token fields, password-change timestamp, and Mongoose `__v` from returned user objects and exports.

## 5. API Endpoints

All paths are relative to `/api/account`. Success uses `{ "success": true, "message": "...", "data": ... }`. Failure uses `{ "success": false, "message": "...", "errors": [...] }`. Responses never include the password hash or reset token.

| Method and path | Auth | Request body / fields | Success data | Common errors |
|---|---|---|---|---|
| `POST /register` | No | `name`, `email`, `password`; optional `age`, `dateOfBirth`, `gender`, `heightCm`, `weightKg`, `fitnessGoal`, `experienceLevel`, `units` | HTTP 201; `{ user, token }` | 400 invalid fields/password, 409 duplicate email, 429 rate limit |
| `POST /login` | No | `email`, `password` | `{ user, token }` | 400 invalid body, 401 `Invalid email or password`, 429 rate limit |
| `POST /logout` | Yes | None | `data: null`; client discards JWT | 401 missing/invalid/expired/stale JWT |
| `POST /forgot-password` | No | `email` | `data: null`; same message whether account exists or not | 400 invalid email, 429 rate limit; email-delivery failures are logged server-side, the reset token is cleared, and the same generic response is returned |
| `POST /reset-password/:token` | No | `password` (minimum 8 characters) | `data: null` | 400 invalid/expired/reused token or invalid body |
| `PATCH /change-password` | Yes | `currentPassword`, `newPassword` (minimum 8 characters) | `data: null` | 400 invalid body, 401 incorrect current password or invalidated JWT |
| `GET /me` | Yes | None | Current safe user object | 401 invalid/expired/stale JWT |
| `PATCH /me` | Yes | At least one of `name`, `age`, `dateOfBirth`, `gender`, `heightCm`, `weightKg`, `fitnessGoal`, `experienceLevel`, `units` | Updated safe user object | 400 invalid/unknown fields or values, 401 invalid JWT |
| `PATCH /me/email` | Yes | `email`, `currentPassword` | Updated safe user object | 400 invalid email/body, 401 wrong password, 409 duplicate email |
| `POST /me/photo` | Yes | Multipart form field `photo`, one image up to 5 MB | Updated safe user object including `profilePhoto` | 400 missing/non-image/oversize file, 401 invalid JWT, 503 Cloudinary not configured, 500 Cloudinary failure |
| `DELETE /me/photo` | Yes | None | Updated safe user object with photo fields cleared | 401 invalid JWT, 500 Cloudinary failure |
| `DELETE /me` | Yes | `currentPassword` | `data: null` | 400 invalid body, 401 wrong password/invalid JWT, 500 Cloudinary cleanup failure |
| `GET /me/export` | Yes | None | Safe account document as JSON | 401 invalid/expired/stale JWT |

Other server endpoint: `GET /api/health` is public and returns database state; HTTP 200 when Mongoose is connected and 503 otherwise. `GET /` retains the existing plain-text welcome response.

## 6. Environment Variables

Defined by name only in `.env.example`; no values are included in this report.

| Name | Purpose |
|---|---|
| `PORT` | HTTP listen port; defaults to 5000 |
| `MONGO_URI` | MongoDB connection URI; required before server startup |
| `JWT_SECRET` | Secret used to sign and verify JWTs |
| `JWT_EXPIRES_IN` | JWT lifetime; defaults to `7d` when unset |
| `CLOUDINARY_CLOUD_NAME` | Cloudinary account cloud name |
| `CLOUDINARY_API_KEY` | Cloudinary API key |
| `CLOUDINARY_API_SECRET` | Cloudinary API secret |
| `CLIENT_URL` | Allowed CORS origin(s); comma-separated values are accepted |
| `SMTP_HOST` | SMTP hostname |
| `SMTP_PORT` | SMTP port; port 465 enables secure transport |
| `SMTP_USER` | SMTP authentication username |
| `SMTP_PASS` | SMTP authentication password |
| `EMAIL_FROM` | Sender address used by Nodemailer |
| `NODE_ENV` | Selects development reset-link fallback and test limiter behavior |

`NODE_ENV` is read by the code but is not included in the requested `.env.example` names.

## 7. Security Measures Implemented

- Passwords are bcrypt-hashed (cost 12), omitted from default Mongoose selection, and excluded from safe user responses.
- Reset tokens are generated with cryptographic random bytes, stored only as SHA-256 hashes, expire after 15 minutes, and are cleared after successful use.
- JWTs are verified with `JWT_SECRET`; missing, malformed, expired, inactive-account, and pre-password-change tokens are rejected.
- Registration, login, and forgot-password share a 10-per-15-minute limiter outside tests; test mode raises the limit to prevent unrelated integration tests from sharing a restrictive loopback quota.
- Helmet security headers are enabled. CORS allows requests with no Origin (for non-browser clients) and only origins explicitly listed in `CLIENT_URL` when a browser Origin is supplied.
- Zod schemas reject unknown keys and whitelist profile changes; profile update cannot change email, password, or role.
- Current password is required for password change, email change, and account deletion.
- Multer uses memory storage, allows one image file, and limits it to 5 MB; upload errors return JSON client errors.
- Cloudinary URLs use secure mode and photo transformations request face-focused square crop, max 500x500, automatic quality and format.
- Error responses use a consistent JSON shape; internal 5xx errors are logged server-side and are not serialized as stack traces.

## 8. Run and Manual Test Instructions

From `FITNESS-API/`:

```sh
npm install
# Configure the required environment variables outside source control.
npm run dev
npm test
```

The server waits for a successful MongoDB connection before listening. `GET /api/health` confirms current database connectivity. In development with SMTP not configured, forgot-password writes the reset link to the server console for local testing; the link itself is not returned in the HTTP response.

Example requests (replace token, email, and local port with test values):

```sh
BASE=http://localhost:5000

# Register
curl -i -X POST "$BASE/api/account/register" -H 'Content-Type: application/json' \
  -d '{"name":"Taylor Runner","email":"taylor@example.com","password":"strong-pass-123","age":31,"units":{"weight":"kg","distance":"km"}}'

# Login; copy data.token from the response
curl -i -X POST "$BASE/api/account/login" -H 'Content-Type: application/json' \
  -d '{"email":"taylor@example.com","password":"strong-pass-123"}'
TOKEN='<JWT_FROM_LOGIN>'

# Logout and read current profile
curl -i -X POST "$BASE/api/account/logout" -H "Authorization: Bearer $TOKEN"
curl -i "$BASE/api/account/me" -H "Authorization: Bearer $TOKEN"

# Update profile; unknown fields such as email are rejected
curl -i -X PATCH "$BASE/api/account/me" -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -d '{"heightCm":174,"fitnessGoal":"stay_fit"}'

# Change email and password (each request requires currentPassword)
curl -i -X PATCH "$BASE/api/account/me/email" -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -d '{"email":"new@example.com","currentPassword":"strong-pass-123"}'
curl -i -X PATCH "$BASE/api/account/change-password" -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -d '{"currentPassword":"strong-pass-123","newPassword":"another-strong-456"}'

# Start forgot-password; in development, retrieve the emailed/logged reset token
curl -i -X POST "$BASE/api/account/forgot-password" -H 'Content-Type: application/json' \
  -d '{"email":"taylor@example.com"}'
curl -i -X POST "$BASE/api/account/reset-password/<RESET_TOKEN>" -H 'Content-Type: application/json' \
  -d '{"password":"reset-strong-pass-789"}'

# Upload/delete photo; multipart field name is photo
curl -i -X POST "$BASE/api/account/me/photo" -H "Authorization: Bearer $TOKEN" \
  -F 'photo=@./profile.jpg'
curl -i -X DELETE "$BASE/api/account/me/photo" -H "Authorization: Bearer $TOKEN"

# Export and delete account (deletion requires the current password)
curl -i "$BASE/api/account/me/export" -H "Authorization: Bearer $TOKEN"
curl -i -X DELETE "$BASE/api/account/me" -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -d '{"currentPassword":"another-strong-456"}'
```

## 9. Test Results

Command: `npm test` (`vitest run`).

- Test files: **1 passed**.
- Tests: **6 passed, 0 failed**.
- Covered: registration and safe serialization/default units; login; generic invalid-credential response; protected-route rejection; profile update and rejection of email injection through `/me`; password change, invalidation of the old JWT, acceptance of a newly issued JWT; forgot-password same response for existing/non-existing email and SMTP failure; one-time reset and subsequent login with the new password.
- Test database: `mongodb-memory-server`.
- Not tested: actual SMTP delivery, actual Cloudinary upload/delete behavior, multer file-size/non-image integration cases, live database startup failure/health status, and every individual endpoint response branch.
- Final syntax check: `node --check` passed for all JavaScript files under `src/`. Editor diagnostics reported no errors.

## 10. Decisions and Deviations

- **Account deletion is hard delete.** `DELETE /me` removes the Cloudinary photo and then deletes the Account document after current-password verification. This follows the explicit delete-account behavior and avoids claiming soft-delete/recovery semantics that the prompt did not define. There is no related user data model to cascade yet.
- **Access tokens are stateless.** Logout is protected and returns success; token invalidation on logout is not implemented, so clients must discard the token. Password changes invalidate older tokens using `passwordChangedAt` and JWT `iat`.
- **Age and date of birth are both optional.** The prompt allowed either; both were included to allow either profile convention. The model does not enforce mutual exclusion.
- **Reset links use `CLIENT_URL` or localhost fallback.** The token is placed in `/reset-password/:token`; the target client route is not otherwise specified in this backend repository.
- **Test limiter differs by environment.** Production/default configuration is 10 requests per 15 minutes; test mode uses 1000 to accommodate multiple test requests from Supertest’s shared loopback address.
- **Health endpoint reports current Mongoose state.** It returns 503 when disconnected, although normal startup does not listen until a successful initial connection.
- **Email and photo integrations are environment-driven.** No credentials, real service calls, or secret values are included in source or this report.

## 11. Known Issues, Limitations, and Technical Debt

- npm install reported 6 audit findings (2 moderate, 2 high, 2 critical); investigate with `npm audit` and review upgrades deliberately.
- SMTP and Cloudinary require configuration. The development email fallback logs a reset link, which should only be used in a controlled development environment.
- Cloudinary photo operations and SMTP sending were not exercised against external services. Photo replacement uploads and saves the new asset before deleting the old asset; if old-asset deletion fails, the request can error after the new profile photo has already been saved.
- Multer checks the declared MIME type; it does not inspect/decode file bytes to prove the content is an image.
- Age and date-of-birth consistency and format-specific business rules are not enforced beyond the validators listed above.
- Reset-link URL assumes the client handles `/reset-password/:token`; no client app exists in this backend project.
- Stateless logout cannot revoke a copied JWT. A token denylist/session store would be needed for immediate server-side logout revocation.
- `GET /me/export` returns all non-secret fields represented by `toSafeObject()`; password and reset credentials, password-change timestamp, and `__v` are intentionally excluded.
- The API package still has `main: index.js` from the starter manifest, but `src/server.js` is the development/startup entry point; no `index.js` was added.
- No production logger, audit trail, email verification, password policy beyond length, account recovery throttling across distributed instances, or photo cleanup retry queue is implemented.

## 12. Recommended Next Phase and Prerequisites

1. Review and resolve npm audit advisories; establish supported Node and deployment versions.
2. Add deployment configuration and a production secret-management path; verify MongoDB, SMTP, Cloudinary, CORS, and health behavior in a staging environment.
3. Decide whether email verification, refresh-token/session revocation, and soft deletion are required before launch.
4. Define the first fitness domain feature and its data contract (for example workout logging), then add its self-contained module, authorization rules, and tests.
5. Create or complete the client app and wire registration/login/profile flows to this API.
6. Expand test coverage for photo uploads, file constraints, reset expiry, duplicate-email races, account deletion, exports, CORS, and failure handling.
