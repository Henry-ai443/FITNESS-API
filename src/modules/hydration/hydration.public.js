import mongoose from 'mongoose';
import Account from '../account/account.model.js';
import WaterLog from './hydration.model.js';
import { getSettings } from './hydration.service.js';

const getHydrationDailyTotals = async (accountId, fromDate, toDate) => {
    const account = await Account.findById(accountId).select('timezone').lean();
    const timezone = account?.timezone || 'UTC';
    const rows = await WaterLog.aggregate([
        { $match: { account: new mongoose.Types.ObjectId(accountId) } },
        { $project: { date: { $dateToString: { date: '$loggedAt', format: '%Y-%m-%d', timezone } }, amountMl: 1 } },
        { $match: { date: { $gte: fromDate, $lte: toDate } } },
        { $group: { _id: '$date', totalMl: { $sum: '$amountMl' } } },
        { $sort: { _id: 1 } },
    ]);
    return rows.filter((row) => row._id >= fromDate && row._id <= toDate).map((row) => ({ date: row._id, totalMl: row.totalMl }));
};

const getEffectiveHydrationTarget = async (accountId) => {
    const settings = await getSettings(accountId);
    return settings.effectiveTargetMl;
};

export { getHydrationDailyTotals, getEffectiveHydrationTarget };
