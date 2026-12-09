import mongoose from 'mongoose';
import Account from '../account/account.model.js';
import WaterLog from './hydration.model.js';
import HydrationSettings from './hydrationSettings.model.js';
import { calculateDailyHistorySummary, calculateSuggestedTargetMl, calculateTodayProgress, getLocalDateRange, getLocalDateStart } from './hydration.calculations.js';
import { dateStringToOrdinal, toLocalDateString } from '../../utils/dates.js';
import { getLatestWeight } from '../measurement/measurement.service.js';
import ApiError from '../../utils/ApiError.js';

const ensureSettings = async (accountId) => {
    const filter = { account: accountId };
    const options = { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true };
    try {
        return await HydrationSettings.findOneAndUpdate(filter, { $setOnInsert: { account: accountId } }, options).lean();
    } catch (error) {
        if (error.code !== 11000) throw error;
        const settings = await HydrationSettings.findOne(filter).lean();
        if (!settings) throw error;
        return settings;
    }
};

const getSettings = async (accountId) => {
    const [account, settings, latestWeight] = await Promise.all([
        Account.findById(accountId).select('profile.weightKg').lean(),
        ensureSettings(accountId),
        getLatestWeight(accountId),
    ]);

    const { suggestedTargetMl, suggestedTargetSource } = calculateSuggestedTargetMl({
        latestWeightKg: latestWeight?.weightKg,
        profileWeightKg: account?.profile?.weightKg,
    });

    const effectiveTargetMl = settings.dailyTargetMl ?? suggestedTargetMl;

    return {
        ...settings,
        suggestedTargetMl,
        suggestedTargetSource,
        effectiveTargetMl,
    };
};

const updateSettings = async (accountId, input) => {
    const settings = await ensureSettings(accountId);
    const update = { ...settings };

    if (input.dailyTargetMl !== undefined) update.dailyTargetMl = input.dailyTargetMl;
    if (input.quickAddAmountsMl !== undefined) update.quickAddAmountsMl = input.quickAddAmountsMl;
    if (input.reminder !== undefined) {
        update.reminder = {
            ...(settings.reminder || {}),
            ...input.reminder,
        };
        if (update.reminder.startTime && update.reminder.endTime) {
            const [startHour, startMinute] = update.reminder.startTime.split(':').map(Number);
            const [endHour, endMinute] = update.reminder.endTime.split(':').map(Number);
            if ((endHour * 60 + endMinute) <= (startHour * 60 + startMinute)) {
                throw new ApiError(400, 'Validation failed', [{ path: 'reminder.endTime', message: 'endTime must be later than startTime' }]);
            }
        }
    }

    const saved = await HydrationSettings.findOneAndUpdate({ account: accountId }, { $set: update }, { upsert: true, new: true, runValidators: true }).lean();
    return getSettings(accountId, saved);
};

const createLog = async (accountId, input) => {
    const payload = { account: accountId, ...input, loggedAt: input.loggedAt || new Date() };
    const created = await WaterLog.create(payload);
    return created.toObject();
};

const listLogs = async (accountId, query) => {
    const filter = { account: accountId };
    if (query.from || query.to) {
        filter.loggedAt = {};
        if (query.from) filter.loggedAt.$gte = query.from;
        if (query.to) filter.loggedAt.$lte = query.to;
    }
    if (query.beverage) filter.beverage = query.beverage;

    const skip = (query.page - 1) * query.limit;
    const [items, total] = await Promise.all([
        WaterLog.find(filter).sort({ loggedAt: -1, _id: -1 }).skip(skip).limit(query.limit).lean(),
        WaterLog.countDocuments(filter),
    ]);

    return {
        items,
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.ceil(total / query.limit),
    };
};

const getLog = async (accountId, logId) => {
    const log = await WaterLog.findOne({ _id: logId, account: accountId }).lean();
    if (!log) throw new ApiError(404, 'Water log not found');
    return log;
};

const updateLog = async (accountId, logId, input) => {
    const log = await WaterLog.findOne({ _id: logId, account: accountId });
    if (!log) throw new ApiError(404, 'Water log not found');

    for (const [field, value] of Object.entries(input)) {
        log[field] = value;
    }
    await log.save();
    return log.toObject();
};

const deleteLog = async (accountId, logId) => {
    const result = await WaterLog.deleteOne({ _id: logId, account: accountId });
    if (!result.deletedCount) throw new ApiError(404, 'Water log not found');
};

const getToday = async (accountId) => {
    const account = await Account.findById(accountId).select('timezone').lean();
    const timezone = account?.timezone || 'UTC';
    const todayKey = toLocalDateString(new Date(), timezone);
    const { start, end } = getLocalDateRange(new Date(), timezone);
    const logs = await WaterLog.find({ account: accountId, loggedAt: { $gte: start, $lte: end } }).sort({ loggedAt: -1 }).lean();
    const settings = await getSettings(accountId);
    const targetMl = settings.effectiveTargetMl;
    const summary = calculateTodayProgress({ entries: logs, targetMl, dateString: todayKey, timezone });
    return {
        ...summary,
        quickAddAmountsMl: settings.quickAddAmountsMl,
    };
};

const getDailyHistory = async (accountId, query) => {
    const account = await Account.findById(accountId).select('timezone').lean();
    const timezone = account?.timezone || 'UTC';
    const to = query.to || new Date();
    const from = query.from || new Date(to.getTime() - 30 * 24 * 60 * 60 * 1000);
    const firstDateKey = toLocalDateString(from, timezone);
    const lastDateKey = toLocalDateString(to, timezone);
    const firstDayOrdinal = dateStringToOrdinal(firstDateKey);
    const lastDayOrdinal = dateStringToOrdinal(lastDateKey);
    if (lastDayOrdinal - firstDayOrdinal + 1 > 366) {
        throw new ApiError(400, 'Date range cannot exceed 366 days');
    }

    const settings = await getSettings(accountId);
    const targetMl = settings.effectiveTargetMl;
    const start = getLocalDateStart(firstDateKey, timezone);
    const nextDate = new Date(`${lastDateKey}T00:00:00.000Z`);
    nextDate.setUTCDate(nextDate.getUTCDate() + 1);
    const end = new Date(getLocalDateStart(nextDate.toISOString().slice(0, 10), timezone).getTime() - 1);
    const pipeline = [
        { $match: { account: new mongoose.Types.ObjectId(accountId), loggedAt: { $gte: start, $lte: end } } },
        { $project: { dateKey: { $dateToString: { date: '$loggedAt', format: '%Y-%m-%d', timezone } }, amountMl: 1 } },
        { $group: { _id: '$dateKey', totalMl: { $sum: '$amountMl' }, entriesCount: { $sum: 1 } } },
        { $sort: { _id: 1 } },
    ];
    const rows = await WaterLog.aggregate(pipeline);
    const byDate = new Map(rows.map((row) => [row._id, { date: row._id, totalMl: row.totalMl, entriesCount: row.entriesCount, targetMl, goalReached: row.totalMl >= targetMl }]));

    const allDays = [];
    for (let dayOrdinal = firstDayOrdinal; dayOrdinal <= lastDayOrdinal; dayOrdinal += 1) {
        const dateKey = new Date(dayOrdinal * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
        const existing = byDate.get(dateKey) || { date: dateKey, totalMl: 0, entriesCount: 0, targetMl, goalReached: 0 >= targetMl };
        allDays.push({
            date: dateKey,
            totalMl: Number(existing.totalMl || 0),
            entriesCount: Number(existing.entriesCount || 0),
            targetMl,
            goalReached: Number(existing.totalMl || 0) >= targetMl,
        });
    }

    const summary = calculateDailyHistorySummary(allDays);
    return { dates: allDays, summary };
};

export {
    getSettings,
    updateSettings,
    createLog,
    listLogs,
    getLog,
    updateLog,
    deleteLog,
    getToday,
    getDailyHistory,
    ensureSettings,
};
