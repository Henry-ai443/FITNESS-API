import Account from '../account/account.model.js';
import ApiError from '../../utils/ApiError.js';
import { dateStringToOrdinal, toLocalDateString } from '../../utils/dates.js';
import { getLatestWeight } from '../measurement/measurement.service.js';
import { calculateActivitySummary, calculateTodayActivity, resolveActivityEstimates } from './activity.calculations.js';
import ActivitySettings from './activitySettings.model.js';
import DailyActivity from './activity.model.js';
import { dailyActivitySchema, settingsPatchSchema, syncDaySchema } from './activity.validators.js';

const getSettings = async (accountId) => {
    const filter = { account: accountId };
    try {
        return await ActivitySettings.findOneAndUpdate(filter, { $setOnInsert: { account: accountId } }, {
            upsert: true,
            new: true,
            runValidators: true,
            setDefaultsOnInsert: true,
        }).lean();
    } catch (error) {
        if (error.code !== 11000) throw error;
        const settings = await ActivitySettings.findOne(filter).lean();
        if (!settings) throw error;
        return settings;
    }
};

const patchSettings = async (accountId, input) => {
    const parsed = settingsPatchSchema.safeParse(input);
    if (!parsed.success) {
        throw new ApiError(400, 'Validation failed', parsed.error.issues.map(({ path, message }) => ({ path: path.join('.'), message })));
    }
    await getSettings(accountId);
    return ActivitySettings.findOneAndUpdate({ account: accountId }, { $set: parsed.data }, { new: true, runValidators: true }).lean();
};

const getAccountContext = async (accountId) => {
    const [account, latestWeight] = await Promise.all([
        Account.findById(accountId).select('timezone profile.heightCm profile.weightKg').lean(),
        getLatestWeight(accountId),
    ]);
    return {
        account,
        timezone: account?.timezone || 'UTC',
        heightCm: account?.profile?.heightCm,
        weightKg: latestWeight?.weightKg ?? account?.profile?.weightKg ?? 70,
    };
};

const validateActivityDate = (date, timezone) => {
    const today = toLocalDateString(new Date(), timezone);
    const deltaDays = dateStringToOrdinal(today) - dateStringToOrdinal(date);
    if (deltaDays < 0) throw new ApiError(400, 'Activity date cannot be later than today in the account timezone');
    if (deltaDays > 730) throw new ApiError(400, 'Activity date cannot be more than 730 days in the past');
};

const resolveRecordValues = (input, context) => {
    const estimates = resolveActivityEstimates({
        steps: input.steps,
        distanceKm: input.distanceKm,
        caloriesBurned: input.caloriesBurned,
        heightCm: context.heightCm,
        weightKg: context.weightKg,
    });
    if (estimates.distanceKm > 500) throw new ApiError(400, 'Estimated distanceKm exceeds the 500 km maximum');
    if (estimates.caloriesBurned > 20000) throw new ApiError(400, 'Estimated caloriesBurned exceeds the 20000 kcal maximum');
    return {
        steps: input.steps,
        ...estimates,
        ...(input.activeMinutes === undefined ? {} : { activeMinutes: input.activeMinutes }),
        source: input.source || 'phone',
        lastSyncedAt: new Date(),
    };
};

const mergeActivityRecord = (existing, input, context) => {
    const manual = input.source === 'manual';
    const steps = manual ? input.steps : Math.max(existing?.steps ?? 0, input.steps);

    let distanceKm;
    let distanceEstimated;
    if (manual) {
        if (input.distanceKm !== undefined) {
            distanceKm = input.distanceKm;
            distanceEstimated = false;
        } else {
            distanceKm = resolveActivityEstimates({ steps, heightCm: context.heightCm }).distanceKm;
            distanceEstimated = true;
        }
    } else if (input.distanceKm !== undefined) {
        if (existing?.distanceEstimated === true) {
            distanceKm = input.distanceKm;
            distanceEstimated = false;
        } else if (existing?.distanceKm !== undefined) {
            distanceKm = Math.max(existing.distanceKm, input.distanceKm);
            distanceEstimated = false;
        } else {
            distanceKm = input.distanceKm;
            distanceEstimated = false;
        }
    } else if (existing?.distanceKm !== undefined) {
        if (existing.distanceEstimated === true) {
            distanceKm = resolveActivityEstimates({ steps, heightCm: context.heightCm }).distanceKm;
            distanceEstimated = true;
        } else {
            distanceKm = existing.distanceKm;
            distanceEstimated = false;
        }
    } else {
        distanceKm = resolveActivityEstimates({ steps, heightCm: context.heightCm }).distanceKm;
        distanceEstimated = true;
    }

    let caloriesBurned;
    let caloriesEstimated;
    if (manual) {
        if (input.caloriesBurned !== undefined) {
            caloriesBurned = input.caloriesBurned;
            caloriesEstimated = false;
        } else {
            caloriesBurned = resolveActivityEstimates({ distanceKm, caloriesBurned: undefined, weightKg: context.weightKg }).caloriesBurned;
            caloriesEstimated = true;
        }
    } else if (input.caloriesBurned !== undefined) {
        if (existing?.caloriesEstimated === true) {
            caloriesBurned = input.caloriesBurned;
            caloriesEstimated = false;
        } else if (existing?.caloriesBurned !== undefined) {
            caloriesBurned = Math.max(existing.caloriesBurned, input.caloriesBurned);
            caloriesEstimated = false;
        } else {
            caloriesBurned = input.caloriesBurned;
            caloriesEstimated = false;
        }
    } else if (existing?.caloriesBurned !== undefined) {
        if (existing.caloriesEstimated === true) {
            caloriesBurned = resolveActivityEstimates({ distanceKm, caloriesBurned: undefined, weightKg: context.weightKg }).caloriesBurned;
            caloriesEstimated = true;
        } else {
            caloriesBurned = existing.caloriesBurned;
            caloriesEstimated = false;
        }
    } else {
        caloriesBurned = resolveActivityEstimates({ distanceKm, caloriesBurned: undefined, weightKg: context.weightKg }).caloriesBurned;
        caloriesEstimated = true;
    }

    let activeMinutes;
    if (input.activeMinutes !== undefined) {
        activeMinutes = manual ? input.activeMinutes : Math.max(existing?.activeMinutes ?? 0, input.activeMinutes);
    } else if (existing?.activeMinutes !== undefined) {
        activeMinutes = existing.activeMinutes;
    }

    if (distanceKm > 500) throw new ApiError(400, 'Estimated distanceKm exceeds the 500 km maximum');
    if (caloriesBurned > 20000) throw new ApiError(400, 'Estimated caloriesBurned exceeds the 20000 kcal maximum');

    return {
        steps,
        distanceKm,
        activeMinutes,
        caloriesBurned,
        distanceEstimated,
        caloriesEstimated,
        source: input.source || 'phone',
        lastSyncedAt: new Date(),
    };
};

const buildUpsertUpdate = (accountId, date, values) => {
    const set = { ...values };
    const unset = {};
    if (values.activeMinutes === undefined) unset.activeMinutes = 1;
    return {
        updateOne: {
            filter: { account: accountId, date },
            update: {
                $set: set,
                $setOnInsert: { account: accountId, date },
                ...(Object.keys(unset).length ? { $unset: unset } : {}),
            },
            upsert: true,
        },
    };
};

const upsertDaily = async (accountId, date, input) => {
    const context = await getAccountContext(accountId);
    validateActivityDate(date, context.timezone);
    const parsed = dailyActivitySchema.safeParse(input);
    if (!parsed.success) {
        throw new ApiError(400, 'Validation failed', parsed.error.issues.map(({ path, message }) => ({ path: path.join('.'), message })));
    }
    const existing = await DailyActivity.findOne({ account: accountId, date }).lean();
    const values = mergeActivityRecord(existing, parsed.data, context);
    await DailyActivity.bulkWrite([buildUpsertUpdate(accountId, date, values)], { ordered: true });
    return DailyActivity.findOne({ account: accountId, date }).lean();
};

const getDaily = async (accountId, date) => {
    const { timezone } = await getAccountContext(accountId);
    validateActivityDate(date, timezone);
    const record = await DailyActivity.findOne({ account: accountId, date }).lean();
    if (!record) throw new ApiError(404, 'Activity record not found');
    return record;
};

const deleteDaily = async (accountId, date) => {
    const { timezone } = await getAccountContext(accountId);
    validateActivityDate(date, timezone);
    const result = await DailyActivity.deleteOne({ account: accountId, date });
    if (!result.deletedCount) throw new ApiError(404, 'Activity record not found');
};

const syncDays = async (accountId, inputDays) => {
    const { timezone, weightKg, heightCm } = await getAccountContext(accountId);
    const seenDates = new Set();
    const duplicateDates = new Set();
    for (const rawDay of inputDays) {
        if (!rawDay || typeof rawDay.date !== 'string') continue;
        if (seenDates.has(rawDay.date)) duplicateDates.add(rawDay.date);
        seenDates.add(rawDay.date);
    }
    seenDates.clear();
    const results = [];
    const operations = [];
    const validResults = [];

    for (const rawDay of inputDays) {
        if (rawDay && typeof rawDay.date === 'string' && duplicateDates.has(rawDay.date)) {
            results.push({ date: rawDay.date, success: false, reason: 'duplicate date in request' });
            continue;
        }
        const parsed = syncDaySchema.safeParse(rawDay);
        if (!parsed.success) {
            results.push({ date: rawDay && typeof rawDay.date === 'string' ? rawDay.date : null, success: false, reason: parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('; ') });
            continue;
        }
        if (duplicateDates.has(parsed.data.date)) {
            results.push({ date: parsed.data.date, success: false, reason: 'duplicate date in request' });
            continue;
        }
        if (seenDates.has(parsed.data.date)) {
            results.push({ date: parsed.data.date, success: false, reason: 'duplicate date in request' });
            continue;
        }
        seenDates.add(parsed.data.date);
        try {
            validateActivityDate(parsed.data.date, timezone);
            const existing = await DailyActivity.findOne({ account: accountId, date: parsed.data.date }).lean();
            const values = mergeActivityRecord(existing, parsed.data, { heightCm, weightKg });
            operations.push(buildUpsertUpdate(accountId, parsed.data.date, values));
            validResults.push({ date: parsed.data.date, resultIndex: results.length });
            results.push({ date: parsed.data.date, success: true });
        } catch (error) {
            results.push({ date: parsed.data.date, success: false, reason: error.message });
        }
    }

    if (operations.length) {
        try {
            await DailyActivity.bulkWrite(operations, { ordered: false });
        } catch (error) {
            const writeErrors = error.writeErrors || error.result?.getWriteErrors?.() || [];
            for (const writeError of writeErrors) {
                const operationIndex = writeError.index;
                const date = validResults[operationIndex]?.date;
                const result = results.find((entry) => entry.date === date && entry.success);
                if (result) {
                    result.success = false;
                    result.reason = writeError.errmsg || writeError.message || 'Database write failed';
                }
            }
            if (!writeErrors.length) throw error;
        }
    }

    return { results };
};

const getToday = async (accountId) => {
    const [{ timezone }, settings] = await Promise.all([getAccountContext(accountId), getSettings(accountId)]);
    const date = toLocalDateString(new Date(), timezone);
    const record = await DailyActivity.findOne({ account: accountId, date }).lean();
    return calculateTodayActivity({ date, record, settings });
};

const getHistory = async (accountId, query) => {
    const { timezone } = await getAccountContext(accountId);
    const today = toLocalDateString(new Date(), timezone);
    const to = query.to || today;
    const from = query.from || new Date((dateStringToOrdinal(to) - 29) * 86400000).toISOString().slice(0, 10);
    const firstOrdinal = dateStringToOrdinal(from);
    const lastOrdinal = dateStringToOrdinal(to);
    const dayCount = lastOrdinal - firstOrdinal + 1;
    if (dayCount < 1) throw new ApiError(400, 'from must be on or before to');
    if (dayCount > 366) throw new ApiError(400, 'Date range cannot exceed 366 days');

    const [records, settings] = await Promise.all([
        DailyActivity.find({ account: accountId, date: { $gte: from, $lte: to } }).sort({ date: 1 }).lean(),
        getSettings(accountId),
    ]);
    const byDate = new Map(records.map((record) => [record.date, record]));
    const dates = [];
    for (let ordinal = firstOrdinal; ordinal <= lastOrdinal; ordinal += 1) {
        const date = new Date(ordinal * 86400000).toISOString().slice(0, 10);
        const record = byDate.get(date);
        const steps = record?.steps ?? 0;
        dates.push({
            date,
            steps,
            distanceKm: record?.distanceKm ?? 0,
            activeMinutes: record?.activeMinutes ?? 0,
            caloriesBurned: record?.caloriesBurned ?? 0,
            goalReached: steps >= settings.dailyStepGoal,
            tracked: Boolean(record),
        });
    }
    return { dates, summary: calculateActivitySummary(dates, settings.dailyStepGoal) };
};

const deleteAccountActivity = async (accountId) => {
    await Promise.all([
        DailyActivity.deleteMany({ account: accountId }),
        ActivitySettings.deleteMany({ account: accountId }),
    ]);
};

export { getSettings, patchSettings, upsertDaily, getDaily, deleteDaily, syncDays, getToday, getHistory, deleteAccountActivity, validateActivityDate };