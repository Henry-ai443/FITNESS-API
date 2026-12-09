import mongoose from 'mongoose';
import Account from '../account/account.model.js';
import { getLocalDateStart } from '../hydration/hydration.calculations.js';
import { addDays, toLocalDateString } from '../../utils/dates.js';
import Workout from './workout.model.js';

const getBounds = async (accountId, fromDate, toDate) => {
    const account = await Account.findById(accountId).select('timezone').lean();
    const timezone = account?.timezone || 'UTC';
    const start = getLocalDateStart(fromDate, timezone);
    const end = new Date(getLocalDateStart(addDays(toDate, 1), timezone).getTime() - 1);
    return { timezone, start, end };
};

const getWorkoutDailyStats = async (accountId, fromDate, toDate) => {
    const { timezone, start, end } = await getBounds(accountId, fromDate, toDate);
    const rows = await Workout.aggregate([
        { $match: { account: new mongoose.Types.ObjectId(accountId), startedAt: { $gte: start, $lte: end } } },
        { $project: {
            date: { $dateToString: { date: '$startedAt', format: '%Y-%m-%d', timezone } },
            durationMinutes: 1,
            caloriesBurned: { $ifNull: ['$caloriesBurned', 0] },
            distanceKm: { $ifNull: ['$cardio.distanceKm', 0] },
            strengthVolumeKg: { $cond: [{ $eq: ['$type', 'strength'] }, { $ifNull: ['$totals.totalVolumeKg', 0] }, 0] },
        } },
        { $group: { _id: '$date', count: { $sum: 1 }, durationMinutes: { $sum: '$durationMinutes' }, caloriesBurned: { $sum: '$caloriesBurned' }, distanceKm: { $sum: '$distanceKm' }, strengthVolumeKg: { $sum: '$strengthVolumeKg' } } },
        { $sort: { _id: 1 } },
    ]);
    return rows.map((row) => ({ date: row._id, count: row.count, durationMinutes: row.durationMinutes, caloriesBurned: row.caloriesBurned, distanceKm: row.distanceKm, strengthVolumeKg: row.strengthVolumeKg }));
};

const getWorkoutTypeBreakdown = async (accountId, fromDate, toDate) => {
    const { timezone, start, end } = await getBounds(accountId, fromDate, toDate);
    void timezone;
    const rows = await Workout.aggregate([
        { $match: { account: new mongoose.Types.ObjectId(accountId), startedAt: { $gte: start, $lte: end } } },
        { $group: { _id: '$type', count: { $sum: 1 }, durationMinutes: { $sum: '$durationMinutes' }, caloriesBurned: { $sum: { $ifNull: ['$caloriesBurned', 0] } }, distanceKm: { $sum: { $ifNull: ['$cardio.distanceKm', 0] } }, strengthVolumeKg: { $sum: { $ifNull: ['$totals.totalVolumeKg', 0] } } } },
        { $sort: { _id: 1 } },
    ]);
    return rows.map((row) => ({ type: row._id, count: row.count, durationMinutes: row.durationMinutes, caloriesBurned: row.caloriesBurned, distanceKm: row.distanceKm, strengthVolumeKg: row.strengthVolumeKg }));
};

const getLifetimeWorkoutStats = async (accountId) => {
    const account = await Account.findById(accountId).select('timezone').lean();
    const timezone = account?.timezone || 'UTC';
    const [result] = await Workout.aggregate([
        { $match: { account: new mongoose.Types.ObjectId(accountId) } },
        { $facet: {
            totals: [{ $group: { _id: null, totalWorkouts: { $sum: 1 }, totalDistanceKm: { $sum: { $ifNull: ['$cardio.distanceKm', 0] } }, firstAt: { $min: '$startedAt' } } }],
        } },
    ]);
    const totals = result?.totals?.[0] || { totalWorkouts: 0, totalDistanceKm: 0, firstAt: null };
    return { totalWorkouts: totals.totalWorkouts, totalDistanceKm: totals.totalDistanceKm, firstWorkoutDate: totals.firstAt ? toLocalDateString(totals.firstAt, timezone) : null };
};

export { getWorkoutDailyStats, getWorkoutTypeBreakdown, getLifetimeWorkoutStats };
