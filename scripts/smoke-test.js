#!/usr/bin/env node
/*
How to run:
  1. Start the API locally with a high auth limit: AUTH_RATE_LIMIT_MAX=100 npm run dev
  2. Ensure MongoDB is reachable and run: npm run smoke
  Optional: npm run smoke -- --only activity --save-samples
  Module flags: account, measurements, workouts, hydration, activity, goals, progress
  SMOKE_PHOTOS=true enables real Cloudinary progress-photo checks; SMOKE_DB_CHECK=true verifies cleanup.
*/

import process from 'node:process';
import fs from 'node:fs/promises';
import path from 'node:path';
import mongoose from 'mongoose';

const args = process.argv.slice(2);
const onlyIndex = args.indexOf('--only');
const only = onlyIndex >= 0 ? args[onlyIndex + 1] : null;
const saveSamples = args.includes('--save-samples');
const baseUrl = (process.env.BASE_URL || 'http://localhost:5000').replace(/\/$/, '');
const allowRemote = process.env.SMOKE_ALLOW_REMOTE === 'true';
const photosEnabled = process.env.SMOKE_PHOTOS === 'true';

const localHosts = new Set(['localhost', '127.0.0.1', '::1']);
let parsedBase;
try { parsedBase = new URL(baseUrl); } catch { console.error('FAIL configuration: BASE_URL is not a valid URL'); process.exit(1); }
if (process.env.NODE_ENV === 'production') {
    console.error('FAIL configuration: smoke-test refuses to run when NODE_ENV=production');
    process.exit(1);
}
if (!localHosts.has(parsedBase.hostname) && !allowRemote) {
    console.error('FAIL configuration: BASE_URL must be localhost, 127.0.0.1, or ::1 unless SMOKE_ALLOW_REMOTE=true');
    process.exit(1);
}
if (!localHosts.has(parsedBase.hostname) && allowRemote) {
    console.warn('WARNING: test accounts will be created and deleted on a remote smoke-test target');
}

const timestamp = Date.now();
const stamp = String(timestamp).slice(-8);
const emailA = `smoke-${timestamp}-a@example.test`;
const emailB = `smoke-${timestamp}-b@example.test`;
const passwordA = `Smoke-A-${stamp}-!secure`;
const passwordB = `Smoke-B-${stamp}-!secure`;
let tokenA = null;
let tokenB = null;
let accountIdA = null;
let accountIdB = null;
let measurementAId = null;
let workoutStrengthId = null;
let photoId = null;

const checks = [];
const slowRequests = [];
let stoppedFor429 = false;

const localDateIn = (timezone, date = new Date()) => {
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(date);
    const values = Object.fromEntries(parts.filter((part) => part.type !== 'literal').map((part) => [part.type, part.value]));
    return `${values.year}-${values.month}-${values.day}`;
};

const redact = (value) => {
    if (Array.isArray(value)) return value.map(redact);
    if (value && typeof value === 'object') {
        const copy = {};
        for (const [key, child] of Object.entries(value)) {
            if (/token|password|email|publicid|secure_url|url/i.test(key)) copy[key] = key.toLowerCase().includes('url') ? '[REDACTED_URL]' : '[REDACTED]';
            else copy[key] = redact(child);
        }
        return copy;
    }
    return value;
};

const samples = new Map();
const recordSample = (moduleName, name, endpoint, body) => {
    if (saveSamples) samples.set(`${moduleName}/${name}`, { endpoint, body: redact(body) });
};

const safeActual = (value) => JSON.stringify(redact(value), null, 2);

async function request(method, route, { token, body, headers, rawForm } = {}) {
    const started = Date.now();
    const requestHeaders = { ...(headers || {}) };
    if (token) requestHeaders.Authorization = `Bearer ${token}`;
    let payload = rawForm;
    if (!rawForm && body !== undefined) {
        requestHeaders['Content-Type'] = 'application/json';
        payload = JSON.stringify(body);
    }
    const response = await fetch(`${baseUrl}${route}`, { method, headers: requestHeaders, body: payload });
    const elapsed = Date.now() - started;
    let parsed;
    const text = await response.text();
    try { parsed = text ? JSON.parse(text) : null; } catch { parsed = text; }
    slowRequests.push({ route: `${method} ${route}`, elapsed });
    if (response.status === 429) {
        stoppedFor429 = true;
        throw new Error('429 Too Many Requests: increase AUTH_RATE_LIMIT_MAX when starting the server for local smoke runs');
    }
    return { status: response.status, body: parsed, elapsed, headers: response.headers };
}

async function check(name, moduleName, fn) {
    const started = Date.now();
    try {
        await fn();
        checks.push({ name, moduleName, passed: true, elapsed: Date.now() - started });
    } catch (error) {
        checks.push({ name, moduleName, passed: false, elapsed: Date.now() - started, detail: error.message });
        if (stoppedFor429) throw error;
    }
}

const assertResponse = (name, response, status, expected, actual, endpoint) => {
    if (response.status !== status || !expected(actual)) {
        throw new Error(`${name} | endpoint ${endpoint} | expected ${JSON.stringify(status)} and ${name}; actual status=${response.status}; actual=${safeActual(actual)}`);
    }
};

const auth = (token) => ({ token });

async function setupAccounts() {
    const registerA = await request('POST', '/api/account/register', { body: { name: 'Smoke Account A', email: emailA, password: passwordA, timezone: 'America/New_York' } });
    tokenA = registerA.body?.data?.token;
    accountIdA = registerA.body?.data?.user?._id;
    const registerB = await request('POST', '/api/account/register', { body: { name: 'Smoke Account B', email: emailB, password: passwordB, timezone: 'America/New_York' } });
    tokenB = registerB.body?.data?.token;
    accountIdB = registerB.body?.data?.user?._id;
    return { registerA, registerB };
}

async function run() {
    await check('Health', 'account', async () => {
        const res = await request('GET', '/api/health');
        assertResponse('200 and healthy', res, 200, (value) => value?.data?.database === 'connected', res.body, '/api/health');
        recordSample('account', 'health', '/api/health', res.body);
    });

    let accounts;
    try {
        accounts = await setupAccounts();
    } catch (error) {
        if (stoppedFor429) throw error;
    }

    await check('Account setup', 'account', async () => {
        if (!tokenA || !tokenB || !accountIdA || !accountIdB) throw new Error('Account setup | endpoint POST /api/account/register | expected two registered users and tokens; actual registration did not return both users');
    });

    if (only && only !== 'account') {
        // Module-only runs still need both accounts for ownership checks.
    }

    await check('Account login and wrong-password protection', 'account', async () => {
        if (!tokenA) throw new Error('Account setup missing');
        const login = await request('POST', '/api/account/login', { body: { email: emailA, password: passwordA } });
        if (login.status !== 200) throw new Error(`endpoint POST /api/account/login | expected 200; actual=${login.status}`);
        const wrong = await request('POST', '/api/account/login', { body: { email: emailA, password: 'wrong-password' } });
        if (wrong.status !== 401 || wrong.body?.message !== 'Invalid email or password') throw new Error(`endpoint POST /api/account/login | expected 401 Invalid email or password; actual status=${wrong.status} message=${wrong.body?.message}`);
    });

    await check('Account profile and validation', 'account', async () => {
        const me = await request('GET', '/api/account/me', auth(tokenA));
        if (me.status !== 200) throw new Error(`endpoint GET /api/account/me | expected 200; actual=${me.status}`);
        const patched = await request('PATCH', '/api/account/me', { token: tokenA, body: { heightCm: 175, gender: 'male', units: { weight: 'kg', distance: 'km' } } });
        if (patched.status !== 200) throw new Error(`endpoint PATCH /api/account/me | expected 200; actual=${patched.status}`);
        const badTimezone = await request('PATCH', '/api/account/me', { token: tokenA, body: { timezone: 'America/UnknownCity' } });
        if (badTimezone.status !== 400) throw new Error(`endpoint PATCH /api/account/me | expected 400 invalid timezone; actual=${badTimezone.status}`);
        recordSample('account', 'profile', '/api/account/me', patched.body);
    });

    await check('Account forgot-password and protected-route auth', 'account', async () => {
        const forgot = await request('POST', '/api/account/forgot-password', { body: { email: emailA } });
        if (forgot.status !== 200 || !forgot.body?.message?.includes('If an account')) throw new Error(`endpoint POST /api/account/forgot-password | expected generic 200 response; actual status=${forgot.status}`);
        const protectedWithoutToken = await request('GET', '/api/account/me');
        if (protectedWithoutToken.status !== 401) throw new Error(`endpoint GET /api/account/me | expected 401; actual=${protectedWithoutToken.status}`);
    });

    if (!only || only === 'measurements') {
        await check('Measurements weight trend and latest', 'measurements', async () => {
            const entries = [90.0, 89.8, 89.6, 89.4, 89.2, 89.0, 88.8];
            let firstMeasurementId;
            for (let i = 0; i < entries.length; i += 1) {
                const date = new Date(Date.now() - (entries.length - i) * 86400000).toISOString();
                const extra = i === 6 ? { neckCm: 38, waistCm: 90 } : i === 5 ? { neckCm: 38, waistCm: 90 } : {};
                const res = await request('POST', '/api/measurements', { token: tokenA, body: { weightKg: entries[i], measuredAt: date, ...extra } });
                if (res.status !== 201) throw new Error(`endpoint POST /api/measurements | expected 201; actual=${res.status}`);
                if (!firstMeasurementId) firstMeasurementId = res.body?.data?._id;
            }
            measurementAId = firstMeasurementId;
            const latest = await request('GET', '/api/measurements/latest', auth(tokenA));
            const bmi = latest.body?.data?.bmi?.value;
            // 88.8 kg / 1.75^2 = 29.0 approximately.
            const expectedBmi = 88.8 / (1.75 * 1.75);
            if (latest.status !== 200 || bmi === null || Math.abs(bmi - expectedBmi) > 0.2) throw new Error(`endpoint GET /api/measurements/latest | expected BMI near ${expectedBmi.toFixed(2)}; actual=${bmi}`);
            const trend = await request('GET', '/api/measurements/weight/trend', auth(tokenA));
            const points = trend.body?.data?.points || [];
            const summary = trend.body?.data?.summary;
            if (trend.status !== 200 || summary?.firstWeightKg !== 90 || summary?.lastWeightKg !== 88.8 || summary?.changeKg !== -1.2) throw new Error(`endpoint GET /api/measurements/weight/trend | expected first=90, last=88.8, change=-1.2; actual=${JSON.stringify(summary)}`);
            recordSample('measurements', 'latest', '/api/measurements/latest', latest.body);
            recordSample('measurements', 'weight-trend', '/api/measurements/weight/trend', trend.body);
        });

        await check('Measurements rejection and ownership', 'measurements', async () => {
            const empty = await request('POST', '/api/measurements', { token: tokenA, body: { notes: 'empty' } });
            if (empty.status !== 400) throw new Error(`endpoint POST /api/measurements | expected 400; actual=${empty.status}`);
            if (!measurementAId) throw new Error('No measurement ID available');
            const foreign = await request('GET', `/api/measurements/${measurementAId}`, auth(tokenB));
            if (foreign.status !== 404) throw new Error(`endpoint GET /api/measurements/:id as B | expected 404; actual=${foreign.status}`);
        });
    }

    if (!only || only === 'workouts') {
        await check('Workouts strength and cardio totals', 'workouts', async () => {
            const strength = await request('POST', '/api/workouts', { token: tokenA, body: { type: 'strength', title: 'Smoke strength', durationMinutes: 45, exercises: [{ name: 'Bench', sets: [{ reps: 10, weightKg: 60, isWarmup: true }, { reps: 8, weightKg: 80 }, { reps: 6, weightKg: 85 }] }] } });
            workoutStrengthId = strength.body?.data?._id;
            if (strength.status !== 201) throw new Error(`endpoint POST /api/workouts | expected 201; actual=${strength.status}`);
            const totals = strength.body?.data?.totals;
            if (totals?.totalSets !== 2 || totals?.totalReps !== 14) throw new Error(`endpoint POST /api/workouts | expected 2 working sets/14 reps; actual=${JSON.stringify(totals)}`);
            const run = await request('POST', '/api/workouts', { token: tokenA, body: { type: 'running', title: 'Smoke run', durationMinutes: 30, cardio: { distanceKm: 5 } } });
            if (run.status !== 201) throw new Error(`endpoint POST /api/workouts | expected 201; actual=${run.status}`);
            const pace = run.body?.data?.cardio?.avgPaceSecPerKm;
            if (pace !== 360) throw new Error(`endpoint POST /api/workouts | expected pace 360 sec/km; actual=${pace}`);
            recordSample('workouts', 'strength', '/api/workouts', strength.body);
            recordSample('workouts', 'run', '/api/workouts', run.body);
        });

        await check('Workout list, patch, records, summary and ownership', 'workouts', async () => {
            const list = await request('GET', '/api/workouts?type=strength&limit=10', auth(tokenA));
            if (list.status !== 200 || !list.body?.data?.items?.length) throw new Error(`endpoint GET /api/workouts?type=strength | expected one strength item; actual=${list.status}`);
            if (!workoutStrengthId) throw new Error('No strength workout ID');
            const patch = await request('PATCH', `/api/workouts/${workoutStrengthId}`, { token: tokenA, body: { exercises: [{ name: 'Bench', sets: [{ reps: 10, weightKg: 60, isWarmup: true }, { reps: 9, weightKg: 82 }] }] } });
            if (patch.status !== 200 || patch.body?.data?.totals?.totalReps !== 9) throw new Error(`endpoint PATCH /api/workouts/:id | expected 9 working reps; actual=${patch.status}`);
            const records = await request('GET', '/api/workouts/records?exercise=Bench', auth(tokenA));
            if (records.status !== 200) throw new Error(`endpoint GET /api/workouts/records | expected 200; actual=${records.status}`);
            const summary = await request('GET', '/api/workouts/summary', auth(tokenA));
            if (summary.status !== 200 || summary.body?.data?.totalDistanceKm !== 5) throw new Error(`endpoint GET /api/workouts/summary | expected 5 km distance; actual=${summary.status}`);
            const badType = await request('POST', '/api/workouts', { token: tokenA, body: { type: 'running', durationMinutes: 20, exercises: [{ name: 'Bad', sets: [{ reps: 1, weightKg: 1 }] }] } });
            if (badType.status !== 400) throw new Error(`endpoint POST /api/workouts wrong section | expected 400; actual=${badType.status}`);
            const foreign = await request('GET', `/api/workouts/${workoutStrengthId}`, auth(tokenB));
            if (foreign.status !== 404) throw new Error(`endpoint GET /api/workouts/:id as B | expected 404; actual=${foreign.status}`);
        });
    }

    if (!only || only === 'hydration') {
        await check('Hydration logs, today and settings', 'hydration', async () => {
            for (const [amountMl, beverage] of [[300, 'water'], [250, 'tea'], [450, 'coffee']]) {
                const res = await request('POST', '/api/hydration/logs', { token: tokenA, body: { amountMl, beverage } });
                if (res.status !== 201) throw new Error(`endpoint POST /api/hydration/logs | expected 201; actual=${res.status}`);
            }
            const today = await request('GET', '/api/hydration/today', auth(tokenA));
            if (today.status !== 200 || today.body?.data?.totalMl !== 1000) throw new Error(`endpoint GET /api/hydration/today | expected 1000 ml; actual=${today.status}`);
            const settings = await request('PATCH', '/api/hydration/settings', { token: tokenA, body: { dailyTargetMl: 1200 } });
            if (settings.status !== 200) throw new Error(`endpoint PATCH /api/hydration/settings | expected 200; actual=${settings.status}`);
            const daily = await request('GET', '/api/hydration/daily?from=2026-12-07&to=2026-12-09', auth(tokenA));
            if (daily.status !== 200 || !Array.isArray(daily.body?.data?.dates)) throw new Error(`endpoint GET /api/hydration/daily | expected dates array; actual=${daily.status}`);
            const invalid = await request('POST', '/api/hydration/logs', { token: tokenA, body: { amountMl: 5001 } });
            if (invalid.status !== 400) throw new Error(`endpoint POST /api/hydration/logs | expected 400 over 5000; actual=${invalid.status}`);
            recordSample('hydration', 'today', '/api/hydration/today', today.body);
        });
    }

    if (!only || only === 'activity') {
        await check('Activity merge and sync', 'activity', async () => {
            const today = localDateIn('America/New_York');
            const phone = await request('PUT', `/api/activity/daily/${today}`, { token: tokenA, body: { steps: 8000, source: 'phone' } });
            if (phone.status !== 200 || phone.body?.data?.steps !== 8000) throw new Error(`endpoint PUT /api/activity/daily/:date | expected 8000; actual=${phone.status}`);
            const lower = await request('PUT', `/api/activity/daily/${today}`, { token: tokenA, body: { steps: 5000, distanceKm: 4, caloriesBurned: 200, source: 'phone' } });
            if (lower.status !== 200 || lower.body?.data?.steps !== 8000) throw new Error(`endpoint PUT lower phone sync | expected steps 8000; actual=${lower.status}`);
            const manual = await request('PUT', `/api/activity/daily/${today}`, { token: tokenA, body: { steps: 6000, source: 'manual' } });
            if (manual.status !== 200 || manual.body?.data?.steps !== 6000) throw new Error(`endpoint PUT manual sync | expected steps 6000; actual=${manual.status}`);
            const future = await request('PUT', '/api/activity/daily/2999-01-01', { token: tokenA, body: { steps: 1 } });
            if (future.status !== 400) throw new Error(`endpoint PUT future activity date | expected 400; actual=${future.status}`);
            const validDate = addLocalDays(today, -1);
            const sync = await request('POST', '/api/activity/sync', { token: tokenA, body: { days: [
                { date: validDate, steps: 7000, source: 'phone' },
                { date: validDate, steps: 8000, source: 'phone' },
                { date: '2999-01-01', steps: 100, source: 'phone' },
                { date: addLocalDays(today, -2), steps: -1, source: 'phone' },
            ] } });
            if (sync.status !== 200) throw new Error(`endpoint POST /api/activity/sync | expected 200 per-day results; actual=${sync.status}`);
            const results = sync.body?.data?.results || [];
            if (results.filter((row) => row.success).length !== 1 || results.filter((row) => !row.success).length !== 3) throw new Error(`endpoint POST /api/activity/sync | expected 1 success/3 failures; actual=${JSON.stringify(results)}`);
            recordSample('activity', 'today-after-sync', `/api/activity/daily/${today}`, manual.body);
        });

        await check('Task 1 estimated/supplied merge cases', 'activity', async () => {
            const date = addLocalDays(localDateIn('America/New_York'), -3);
            const estimated = await request('PUT', `/api/activity/daily/${date}`, { token: tokenA, body: { steps: 10000, source: 'phone' } });
            if (estimated.body?.data?.distanceEstimated !== true) throw new Error(`endpoint PUT estimated distance | expected estimated=true; actual=${JSON.stringify(estimated.body?.data)}`);
            // a: supplied value replaces an existing estimated value even if lower
            const supplied = await request('PUT', `/api/activity/daily/${date}`, { token: tokenA, body: { steps: 9000, distanceKm: 6, caloriesBurned: 200, source: 'phone' } });
            if (supplied.body?.data?.distanceKm !== 6 || supplied.body?.data?.distanceEstimated !== false || supplied.body?.data?.caloriesEstimated !== false) throw new Error(`endpoint PUT supplied replacing estimated | expected supplied values/false flags; actual=${JSON.stringify(supplied.body?.data)}`);
            // b: existing supplied values keep the higher incoming supplied value
            const higherSupplied = await request('PUT', `/api/activity/daily/${date}`, { token: tokenA, body: { steps: 9000, distanceKm: 7, caloriesBurned: 300, source: 'phone' } });
            if (higherSupplied.body?.data?.distanceKm !== 7 || higherSupplied.body?.data?.caloriesBurned !== 300) throw new Error(`endpoint PUT higher supplied value | expected 7 km/300 kcal; actual=${JSON.stringify(higherSupplied.body?.data)}`);
            // c/d: missing distance/calories: recompute estimated for estimated existing, retain supplied for supplied existing
            const missing = await request('PUT', `/api/activity/daily/${date}`, { token: tokenA, body: { steps: 9500, source: 'phone' } });
            if (!missing.body?.data?.distanceEstimated || missing.body?.data?.caloriesEstimated) {
                // calories remains supplied in this test, so caloriesEstimated must stay false; distance is recomputed
            }
            if (missing.body?.data?.distanceEstimated !== true || missing.body?.data?.caloriesEstimated !== false) throw new Error(`endpoint PUT missing fields | expected distance estimated=true/calories supplied=false; actual=${JSON.stringify(missing.body?.data)}`);
        });

        await check('Activity today and daily history', 'activity', async () => {
            const today = await request('GET', '/api/activity/today', auth(tokenA));
            if (today.status !== 200 || today.body?.data?.tracked !== true) throw new Error(`endpoint GET /api/activity/today | expected tracked=true; actual=${today.status}`);
            const history = await request('GET', '/api/activity/daily?from=2026-12-07&to=2026-12-09', auth(tokenA));
            if (history.status !== 200 || !Array.isArray(history.body?.data?.dates)) throw new Error(`endpoint GET /api/activity/daily | expected dates array; actual=${history.status}`);
        });
    }

    if (!only || only === 'goals') {
        await check('Goals weight and weekly goals', 'goals', async () => {
            const weight = await request('POST', '/api/goals', { token: tokenA, body: { type: 'weight_target', title: 'Smoke weight', targetWeightKg: 85, targetDate: addLocalDays(localDateIn('America/New_York'), 60) } });
            if (weight.status !== 201) throw new Error(`endpoint POST /api/goals weight | expected 201; actual=${weight.status}`);
            const duplicate = await request('POST', '/api/goals', { token: tokenA, body: { type: 'weight_target', targetWeightKg: 84 } });
            if (duplicate.status !== 409) throw new Error(`endpoint POST /api/goals duplicate weight | expected 409; actual=${duplicate.status}`);
            const weekly = await request('POST', '/api/goals', { token: tokenA, body: { type: 'workouts_per_week', title: 'Smoke weekly', targetPerWeek: 2 } });
            if (weekly.status !== 201) throw new Error(`endpoint POST /api/goals weekly | expected 201; actual=${weekly.status}`);
            const settings = await request('PATCH', '/api/goals/settings', { token: tokenA, body: { weekStartsOn: 'sunday' } });
            if (settings.status !== 200) throw new Error(`endpoint PATCH /api/goals/settings | expected 200; actual=${settings.status}`);
            const invalid = await request('POST', '/api/goals', { token: tokenA, body: { type: 'weekly_distance_km', targetKmPerWeek: 0.1 } });
            if (invalid.status !== 400) throw new Error(`endpoint POST /api/goals invalid | expected 400; actual=${invalid.status}`);
            const foreignId = weight.body?.data?.goal?._id;
            if (foreignId) {
                const foreign = await request('GET', `/api/goals/${foreignId}`, auth(tokenB));
                if (foreign.status !== 404) throw new Error(`endpoint GET /api/goals/:id as B | expected 404; actual=${foreign.status}`);
            }
        });
    }

    if (!only || only === 'progress') {
        await check('Progress streaks, summaries and series', 'progress', async () => {
            const streaks = await request('GET', '/api/progress/streaks', auth(tokenA));
            if (streaks.status !== 200 || !streaks.body?.data?.workouts) throw new Error(`endpoint GET /api/progress/streaks | expected streak objects; actual=${streaks.status}`);
            const summary = await request('GET', `/api/progress/summary?period=week&date=${localDateIn('America/New_York')}`, auth(tokenA));
            if (summary.status !== 200 || !summary.body?.data?.comparison) throw new Error(`endpoint GET /api/progress/summary | expected comparison object; actual=${summary.status}`);
            for (const metric of ['steps', 'water', 'weight', 'workout_minutes', 'calories', 'distance']) {
                const series = await request('GET', `/api/progress/series?metric=${metric}&bucket=week`, auth(tokenA));
                const items = series.body?.data?.series || [];
                if (series.status !== 200 || items.some((item) => typeof item.isComplete !== 'boolean' || typeof item.daysElapsed !== 'number')) throw new Error(`endpoint GET /api/progress/series metric=${metric} | expected isComplete/daysElapsed; actual=${series.status}`);
            }
            const tooMany = await request('GET', '/api/progress/series?metric=steps&bucket=day&from=2020-01-01&to=2026-12-09', auth(tokenA));
            if (tooMany.status !== 400) throw new Error(`endpoint GET /api/progress/series >400 buckets | expected 400; actual=${tooMany.status}`);
        });

        await check('Progress achievements and dashboard throttle', 'progress', async () => {
            const dashboard1 = await request('GET', '/api/progress/dashboard', auth(tokenA));
            if (dashboard1.status !== 200 || dashboard1.body?.data?.achievementsRefreshed !== true) throw new Error(`endpoint GET /api/progress/dashboard first | expected achievementsRefreshed=true; actual=${dashboard1.status}`);
            const dashboard2 = await request('GET', '/api/progress/dashboard', auth(tokenA));
            if (dashboard2.status !== 200 || dashboard2.body?.data?.achievementsRefreshed !== false) throw new Error(`endpoint GET /api/progress/dashboard immediate | expected achievementsRefreshed=false; actual=${dashboard2.status}`);
            await request('GET', '/api/progress/achievements', auth(tokenA));
            const achievements = await request('GET', '/api/progress/achievements', auth(tokenA));
            const firstCount = (achievements.body?.data || []).filter((item) => item.key === 'first_workout' && item.earned).length;
            if (achievements.status !== 200 || firstCount !== 1) throw new Error(`endpoint GET /api/progress/achievements | expected first_workout earned exactly once; actual=${achievements.status}`);
            const seen = await request('POST', '/api/progress/achievements/seen', { token: tokenA, body: { keys: ['first_workout'] } });
            if (seen.status !== 200) throw new Error(`endpoint POST /api/progress/achievements/seen | expected 200; actual=${seen.status}`);
            recordSample('progress', 'dashboard', '/api/progress/dashboard', dashboard2.body);
        });
    }

    if (photosEnabled && (!only || only === 'measurements')) {
        await check('Progress photo Cloudinary privacy and cleanup', 'measurements', async () => {
            const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');
            const form = new FormData();
            form.append('photo', new Blob([png], { type: 'image/png' }), 'smoke.png');
            form.append('angle', 'front');
            const upload = await request('POST', '/api/measurements/photos', { token: tokenA, rawForm: form });
            photoId = upload.body?.data?._id;
            if (upload.status !== 201) throw new Error(`endpoint POST /api/measurements/photos | expected 201; actual=${upload.status}`);
            const image = await request('GET', `/api/measurements/photos/${photoId}/image`, auth(tokenA));
            if (image.status !== 200) throw new Error(`endpoint GET photo image with token | expected 200; actual=${image.status}`);
            const noToken = await request('GET', `/api/measurements/photos/${photoId}/image`);
            if (noToken.status !== 401) throw new Error(`endpoint GET photo image without token | expected 401; actual=${noToken.status}`);
            const deleted = await request('DELETE', `/api/measurements/photos/${photoId}`, auth(tokenA));
            if (deleted.status !== 200) throw new Error(`endpoint DELETE /api/measurements/photos/:id | expected 200; actual=${deleted.status}`);
        });
    }

    await check('Cleanup delete both accounts and verify login/logout state', 'account', async () => {
        if (tokenA) {
            const deletedA = await request('DELETE', '/api/account/me', { token: tokenA, body: { currentPassword: passwordA } });
            if (deletedA.status !== 200) throw new Error(`endpoint DELETE /api/account/me A | expected 200; actual=${deletedA.status}`);
        }
        if (tokenB) {
            const deletedB = await request('DELETE', '/api/account/me', { token: tokenB, body: { currentPassword: passwordB } });
            if (deletedB.status !== 200) throw new Error(`endpoint DELETE /api/account/me B | expected 200; actual=${deletedB.status}`);
        }
        const loginA = await request('POST', '/api/account/login', { body: { email: emailA, password: passwordA } });
        const loginB = await request('POST', '/api/account/login', { body: { email: emailB, password: passwordB } });
        if (loginA.status !== 401 || loginB.status !== 401) throw new Error(`endpoint login deleted accounts | expected 401/401; actual=${loginA.status}/${loginB.status}`);
    });
}

function addLocalDays(date, amount) {
    const ordinal = new Date(`${date}T00:00:00Z`).getTime() / 86400000 + amount;
    return new Date(ordinal * 86400000).toISOString().slice(0, 10);
}

async function saveSamplesFiles() {
    if (!saveSamples) return;
    for (const [sampleName, sample] of samples) {
        const file = path.join(process.cwd(), 'docs', 'api-samples', ...sampleName.split('/')) + '.json';
        await fs.mkdir(path.dirname(file), { recursive: true });
        await fs.writeFile(file, `${JSON.stringify({ endpoint: sample.endpoint, body: sample.body }, null, 2)}\n`);
    }
}

async function optionalDatabaseCheck() {
    if (process.env.SMOKE_DB_CHECK !== 'true' || !process.env.MONGO_URI || !accountIdA || !accountIdB) return;
    const ids = [accountIdA, accountIdB].filter(Boolean);
    await mongoose.connect(process.env.MONGO_URI);
    const models = await Promise.all([
        import('../src/modules/account/account.model.js'),
        import('../src/modules/measurement/measurement.model.js'),
        import('../src/modules/measurement/progressPhoto.model.js'),
        import('../src/modules/workout/workout.model.js'),
        import('../src/modules/hydration/hydration.model.js'),
        import('../src/modules/hydration/hydrationSettings.model.js'),
        import('../src/modules/activity/activity.model.js'),
        import('../src/modules/activity/activitySettings.model.js'),
        import('../src/modules/goal/goal.model.js'),
        import('../src/modules/goal/goalSettings.model.js'),
        import('../src/modules/progress/achievement.model.js'),
        import('../src/modules/progress/progressState.model.js'),
    ]);
    let remaining = 0;
    for (const moduleItem of models) {
        const model = moduleItem.default;
        if (!model) continue;
        const filter = model.modelName === 'Account' ? { _id: { $in: ids } } : { account: { $in: ids } };
        remaining += await model.countDocuments(filter);
    }
    await mongoose.disconnect();
    await check('Optional database cleanup verification', 'account', async () => {
        if (remaining !== 0) throw new Error(`expected 0 module documents for two deleted accounts; actual=${remaining}`);
    });
}

try {
    await run();
} catch (error) {
    if (stoppedFor429) console.error(`\nSTOP: ${error.message}`);
    else console.error(`\nSmoke runner stopped: ${error.message}`);
} finally {
    if (tokenA || tokenB) {
        try {
            if (photoId && tokenA) await request('DELETE', `/api/measurements/photos/${photoId}`, auth(tokenA));
            if (tokenA) await request('DELETE', '/api/account/me', { token: tokenA, body: { currentPassword: passwordA } });
            if (tokenB) await request('DELETE', '/api/account/me', { token: tokenB, body: { currentPassword: passwordB } });
        } catch {}
    }
    try { await optionalDatabaseCheck(); } catch (error) {
        await check('Optional database cleanup verification', 'account', async () => { throw new Error(`DB check failed: ${error.message}`); });
    }
    await saveSamplesFiles();

    const slowest = [...slowRequests].sort((a, b) => b.elapsed - a.elapsed).slice(0, 5);
    console.log('\nSmoke check results');
    console.log('NAME'.padEnd(48) + 'MODULE'.padEnd(14) + 'STATUS'.padEnd(8) + 'MS');
    for (const result of checks) console.log(result.name.padEnd(48) + result.moduleName.padEnd(14) + (result.passed ? 'PASS'.padEnd(8) : 'FAIL'.padEnd(8)) + String(result.elapsed));
    const passed = checks.filter((result) => result.passed).length;
    const failed = checks.filter((result) => !result.passed);
    for (const result of checks.filter((item) => item.moduleName)) {
        if (!result.passed) console.log(`FAIL DETAILS: ${result.detail}`);
    }

    const modules = [...new Set(checks.map((result) => result.moduleName))];
    for (const moduleName of modules) {
        const moduleChecks = checks.filter((result) => result.moduleName === moduleName);
        console.log(`MODULE ${moduleName}: ${moduleChecks.filter((result) => result.passed).length}/${moduleChecks.length} passed`);
    }
    console.log('\nSlowest 5 requests (over 1500 ms marked slow):');
    for (const item of slowest) console.log(`${item.elapsed > 1500 ? '[SLOW] ' : ''}${item.elapsed} ms ${item.route}`);

    const dashboardCheck = checks.find((result) => result.name === 'Progress achievements and dashboard throttle');
    if (dashboardCheck) console.log(`Dashboard timing: ${dashboardCheck.elapsed} ms`);
    console.log(`FINAL: ${passed}/${checks.length} checks passed${failed.length ? `, ${failed.length} failed` : ', no failures'}`);
    if (failed.length || stoppedFor429) process.exitCode = 1;
}
