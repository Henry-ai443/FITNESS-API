# End-to-End Smoke Test

## Prerequisites

- Start MongoDB and the API from `FITNESS-API/`.
- For local auth smoke runs, raise the auth limiter to avoid the default 10/15-minute limit:

```sh
AUTH_RATE_LIMIT_MAX=100 npm run dev
```

- The smoke script uses no `.env` value automatically for credentials; it uses `BASE_URL`, `AUTH_RATE_LIMIT_MAX`, `SMOKE_*`, and `MONGO_URI` only for explicit options.

## Run

```sh
npm run smoke
npm run smoke -- --only workouts
npm run smoke -- --save-samples
SMOKE_PHOTOS=true npm run smoke -- --only measurements
SMOKE_DB_CHECK=true MONGO_URI="$MONGO_URI" npm run smoke
```

The default base URL is `http://localhost:5000`. Remote targets require `SMOKE_ALLOW_REMOTE=true`; this prints a warning that test accounts will be created and deleted. Production mode is refused.

The script creates two unique test accounts, runs named module checks, always deletes both accounts in `finally`, and exits nonzero if any check fails or a 429 stops the run. Tokens and passwords are never printed.

## Optional flags

- `--only account|measurements|workouts|hydration|activity|goals|progress`: limit module work. Account setup/deletion and account auth checks remain.
- `--save-samples`: save redacted successful responses under `docs/api-samples/<module>/<name>.json`.

## Environment options

- `BASE_URL`: local default `http://localhost:5000`; remote requires explicit opt-in.
- `AUTH_RATE_LIMIT_MAX`: server auth limiter override.
- `SMOKE_ALLOW_REMOTE=true`: permit a non-loopback BASE_URL with a warning.
- `SMOKE_PHOTOS=true`: upload/delete a generated PNG through real Cloudinary.
- `SMOKE_DB_CHECK=true`: require `MONGO_URI` and verify module collections have no deleted-account documents.
