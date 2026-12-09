import mongoose from 'mongoose';
import ApiError from '../../utils/ApiError.js';
import Account from '../account/account.model.js';
import { addDays, diffInDays, endOfWeek, enumerateDates, startOfWeek, toLocalDateString } from '../../utils/dates.js';
import { getLatestWeight, getWeightSeries } from '../measurement/measurement.public.js';
import { getWorkoutDailyStats, getWorkoutTypeBreakdown } from '../workout/workout.public.js';
import Goal from './goal.model.js';
import GoalSettings from './goalSettings.model.js';
import { calculateWeightProgress, calculateGoalHistory } from './goal.calculations.js';

const getSettings = async (accountId) => {
    const filter = { account: accountId };
    try {
        return await GoalSettings.findOneAndUpdate(filter, { $setOnInsert: { account: accountId } }, { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true }).lean();
    } catch (error) {
        if (error.code !== 11000) throw error;
        const settings = await GoalSettings.findOne(filter).lean();
        if (!settings) throw error;
        return settings;
    }
};

const patchSettings = async (accountId, input) => {
    await getSettings(accountId);
    return GoalSettings.findOneAndUpdate({ account: accountId }, { $set: input }, { new: true, runValidators: true }).lean();
};

const getAccountTimezone = async (accountId) => {
    const account = await Account.findById(accountId).select('timezone').lean();
    return account?.timezone || 'UTC';
};

const getLast28WeightChange = async (accountId, today) => {
    const from = addDays(today, -27);
    const series = await getWeightSeries(accountId, from, today);
    if (series.length < 2) return null;
    const first = series[0];
    const last = series[series.length - 1];
    const dataDays = diffInDays(first.date, last.date);
    if (dataDays < 7) return null;
    return (last.weightKg - first.weightKg) / (dataDays / 7);
};

const getWeightProgress = async (accountId, goal, today) => {
    const latest = await getLatestWeight(accountId);
    const weeklyChangeKg = await getLast28WeightChange(accountId, today);
    return calculateWeightProgress({
        startWeightKg: goal.startWeightKg,
        targetWeightKg: goal.targetWeightKg,
        currentWeightKg: latest?.weightKg ?? null,
        today,
        targetDate: goal.targetDate ? goal.targetDate.toISOString().slice(0, 10) : null,
        weeklyChangeKg,
    });
};

const getWeeklyProgress = async (accountId, goal, today, weekStartsOn, metric) => {
    const currentStart = startOfWeek(today, weekStartsOn);
    const currentEnd = endOfWeek(today, weekStartsOn);
    const firstStart = addDays(currentStart, -49);
    const rows = metric === 'workouts'
        ? await getWorkoutDailyStats(accountId, firstStart, currentEnd)
        : await getWorkoutDailyStats(accountId, firstStart, currentEnd);
    const counts = new Map();
    for (const row of rows) {
        const ws = startOfWeek(row.date, weekStartsOn);
        const value = metric === 'workouts' ? row.count : row.distanceKm;
        counts.set(ws, (counts.get(ws) || 0) + value);
    }
    const weekStarts = enumerateDates(firstStart, currentEnd).filter((date) => date === startOfWeek(date, weekStartsOn));
    const uniqueStarts = [...new Set(Array.from({ length: 8 }, (_, index) => addDays(currentStart, -7 * (7 - index))).filter((date) => date >= firstStart))];
    const history = uniqueStarts.map((weekStart) => {
        const value = counts.get(weekStart) || 0;
        const target = metric === 'workouts' ? goal.targetPerWeek : goal.targetKmPerWeek;
        return { weekStart, count: metric === 'workouts' ? value : Number(value.toFixed(2)), met: value >= target };
    });
    let streak = 0;
    const chronological = [...history].sort((left, right) => left.weekStart.localeCompare(right.weekStart));
    const currentWeekEntry = chronological.find((week) => week.weekStart === currentStart);
    const priorWeeks = chronological.filter((week) => week.weekStart !== currentStart);
    if (currentWeekEntry?.met) streak += 1;
    for (const week of [...priorWeeks].reverse()) {
        if (week.met) streak += 1;
        else break;
    }
    const currentValue = counts.get(currentStart) || 0;
    const target = metric === 'workouts' ? goal.targetPerWeek : goal.targetKmPerWeek;
    const remaining = Math.max(target - currentValue, 0);
    const percent = target ? (currentValue / target) * 100 : 0;
    const todayOrdinal = new Date(`${today}T00:00:00Z`).getTime();
    const endOrdinal = new Date(`${currentEnd}T00:00:00Z`).getTime();
    return {
        ...(metric === 'workouts' ? { workoutsThisWeek: currentValue, target } : { distanceKmThisWeek: Number(currentValue.toFixed(2)), targetKmPerWeek: target }),
        percent: Number(percent.toFixed(2)), percentCapped: Number(Math.min(percent, 100).toFixed(2)),
        remaining: metric === 'workouts' ? remaining : Number(remaining.toFixed(2)),
        daysLeftInWeek: Math.max(Math.round((endOrdinal - todayOrdinal) / 86400000), 0),
        met: currentValue >= target,
        history,
        streakWeeks: streak,
    };
};

const evaluateGoal = async (accountId, goal, today, weekStartsOn) => {
    let progress;
    if (goal.type === 'weight_target') {
        progress = await getWeightProgress(accountId, goal, today);
        if (progress.achieved && goal.status !== 'achieved') {
            goal.status = 'achieved';
            goal.achievedAt = new Date();
            await goal.save();
        } else if (!progress.achieved && goal.targetDate && `${today}` > goal.targetDate.toISOString().slice(0, 10) && goal.status === 'active') {
            goal.status = 'expired';
            await goal.save();
        }
    } else {
        progress = await getWeeklyProgress(accountId, goal, today, weekStartsOn, goal.type === 'workouts_per_week' ? 'workouts' : 'distance');
    }
    return { goal: goal.toObject(), progress };
};

const ensureActiveTypeAvailable = async (accountId, type) => {
    const existing = await Goal.findOne({ account: accountId, type, status: 'active' }).lean();
    if (existing) throw new ApiError(409, `An active ${type} goal already exists`);
};

const createGoal = async (accountId, input) => {
    const timezone = await getAccountTimezone(accountId);
    const today = toLocalDateString(new Date(), timezone);
    const payload = { account: accountId, type: input.type, title: input.title, status: 'active', startedAt: new Date() };

    if (input.targetDate) {
        if (input.targetDate <= today) throw new ApiError(400, 'targetDate must be in the future');
        payload.targetDate = new Date(`${input.targetDate}T00:00:00.000Z`);
    }

    if (input.type === 'weight_target') {
        const latest = await getLatestWeight(accountId);
        if (!latest?.weightKg) throw new ApiError(400, 'Cannot create a weight goal without a logged weight');
        payload.startWeightKg = latest.weightKg;
        payload.targetWeightKg = input.targetWeightKg;
        if (payload.startWeightKg === payload.targetWeightKg) throw new ApiError(400, 'targetWeightKg must differ from the start weight');
    } else if (input.type === 'workouts_per_week') payload.targetPerWeek = input.targetPerWeek;
    else payload.targetKmPerWeek = input.targetKmPerWeek;

    let created;
    try {
        created = await Goal.create(payload);
    } catch (error) {
        if (error.code === 11000) throw new ApiError(409, `An active ${input.type} goal already exists`);
        throw error;
    }
    const settings = await getSettings(accountId);
    return evaluateGoal(accountId, created, today, settings.weekStartsOn);
};

const listGoals = async (accountId, query) => {
    const timezone = await getAccountTimezone(accountId);
    const today = toLocalDateString(new Date(), timezone);
    const settings = await getSettings(accountId);
    const filter = { account: accountId };
    if (query.status) filter.status = query.status;
    const goals = await Goal.find(filter).sort({ startedAt: -1 }).lean();
    const items = [];
    for (const leanGoal of goals) {
        const goal = await Goal.findById(leanGoal._id);
        items.push(await evaluateGoal(accountId, goal, today, settings.weekStartsOn));
    }
    return items;
};

const getGoal = async (accountId, goalId) => {
    const goal = await Goal.findOne({ _id: goalId, account: accountId });
    if (!goal) throw new ApiError(404, 'Goal not found');
    const timezone = await getAccountTimezone(accountId);
    const today = toLocalDateString(new Date(), timezone);
    const settings = await getSettings(accountId);
    return evaluateGoal(accountId, goal, today, settings.weekStartsOn);
};

const patchGoal = async (accountId, goalId, input) => {
    const goal = await Goal.findOne({ _id: goalId, account: accountId });
    if (!goal) throw new ApiError(404, 'Goal not found');
    const timezone = await getAccountTimezone(accountId);
    const today = toLocalDateString(new Date(), timezone);

    if (input.status === 'abandoned') goal.status = 'abandoned';
    if (input.title !== undefined) goal.title = input.title;
    if (input.targetPerWeek !== undefined) goal.targetPerWeek = input.targetPerWeek;
    if (input.targetKmPerWeek !== undefined) goal.targetKmPerWeek = input.targetKmPerWeek;
    if (input.targetWeightKg !== undefined) {
        if (goal.type !== 'weight_target') throw new ApiError(400, 'targetWeightKg is only valid for weight_target');
        if (goal.startWeightKg === input.targetWeightKg) throw new ApiError(400, 'targetWeightKg must differ from the start weight');
        goal.targetWeightKg = input.targetWeightKg;
    }
    if (input.targetDate !== undefined) {
        if (goal.type !== 'weight_target') throw new ApiError(400, 'targetDate is only valid for weight_target');
        if (input.targetDate === null) goal.targetDate = undefined;
        else {
            if (input.targetDate <= today) throw new ApiError(400, 'targetDate must be in the future');
            goal.targetDate = new Date(`${input.targetDate}T00:00:00.000Z`);
            if (goal.status === 'expired') goal.status = 'active';
        }
    }
    await goal.save();
    const settings = await getSettings(accountId);
    return evaluateGoal(accountId, goal, today, settings.weekStartsOn);
};

const deleteGoal = async (accountId, goalId) => {
    const result = await Goal.deleteOne({ _id: goalId, account: accountId });
    if (!result.deletedCount) throw new ApiError(404, 'Goal not found');
};

const deleteAccountGoals = async (accountId) => Promise.all([
    Goal.deleteMany({ account: accountId }),
    GoalSettings.deleteMany({ account: accountId }),
]);

export { getSettings, patchSettings, createGoal, listGoals, getGoal, patchGoal, deleteGoal, deleteAccountGoals, getAccountTimezone, evaluateGoal };
