import mongoose from 'mongoose';
import Account from '../account/account.model.js';
import DailyActivity from './activity.model.js';
import ActivitySettings from './activitySettings.model.js';

const getTimezone = async (accountId) => {
    const account = await Account.findById(accountId).select('timezone').lean();
    return account?.timezone || 'UTC';
};

const getActivityDailyRows = async (accountId, fromDate, toDate) => {
    await getTimezone(accountId);
    return DailyActivity.find({ account: accountId, date: { $gte: fromDate, $lte: toDate } }).sort({ date: 1 }).lean();
};

const getActivityGoals = async (accountId) => {
    const settings = await ActivitySettings.findOneAndUpdate(
        { account: accountId },
        { $setOnInsert: { account: accountId } },
        { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true },
    ).lean();
    return { dailyStepGoal: settings.dailyStepGoal, dailyActiveMinutesGoal: settings.dailyActiveMinutesGoal };
};

export { getActivityDailyRows, getActivityGoals };
