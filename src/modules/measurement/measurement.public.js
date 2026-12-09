import mongoose from 'mongoose';
import Account from '../account/account.model.js';
import BodyMeasurement from './measurement.model.js';
import { getLatestWeight } from './measurement.service.js';

const getTimezone = async (accountId) => {
    const account = await Account.findById(accountId).select('timezone').lean();
    return account?.timezone || 'UTC';
};

const getWeightSeries = async (accountId, fromDate, toDate) => {
    const timezone = await getTimezone(accountId);
    const rows = await BodyMeasurement.aggregate([
        { $match: { account: new mongoose.Types.ObjectId(accountId), weightKg: { $ne: null } } },
        { $project: { weightKg: 1, measuredAt: 1, date: { $dateToString: { date: '$measuredAt', format: '%Y-%m-%d', timezone } } } },
        { $match: { date: { $gte: fromDate, $lte: toDate } } },
        { $sort: { measuredAt: -1 } },
        { $group: { _id: '$date', weightKg: { $first: '$weightKg' } } },
        { $sort: { _id: 1 } },
    ]);
    return rows.map((row) => ({ date: row._id, weightKg: row.weightKg }));
};

const getFirstAndLatestWeight = async (accountId) => {
    const [first, latest] = await Promise.all([
        BodyMeasurement.findOne({ account: accountId, weightKg: { $ne: null } }).sort({ measuredAt: 1 }).lean(),
        BodyMeasurement.findOne({ account: accountId, weightKg: { $ne: null } }).sort({ measuredAt: -1 }).lean(),
    ]);
    return { firstWeightKg: first?.weightKg ?? null, latestWeightKg: latest?.weightKg ?? null };
};

export { getWeightSeries, getFirstAndLatestWeight, getLatestWeight };
