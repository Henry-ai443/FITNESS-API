import mongoose from 'mongoose';
import Achievement from './achievement.model.js';
import ProgressState from './progressState.model.js';
import achievementsCatalog from './achievements.catalog.js';
import ApiError from '../../utils/ApiError.js';
import { addDays, diffInDays, endOfMonth, endOfWeek, enumerateDates, startOfMonth, startOfWeek, toLocalDateString } from '../../utils/dates.js';
import { getActivityDailyRows, getActivityGoals } from '../activity/activity.public.js';
import { getWorkoutDailyStats, getWorkoutTypeBreakdown, getLifetimeWorkoutStats } from '../workout/workout.public.js';
import { getHydrationDailyTotals, getEffectiveHydrationTarget } from '../hydration/hydration.public.js';
import { getWeightSeries, getFirstAndLatestWeight } from '../measurement/measurement.public.js';
import { getSettings as getGoalSettings, listGoals, getAccountTimezone } from '../goal/goal.service.js';
import { calculateDailyStreak, percentChange } from './progress.calculations.js';

const ACHIEVEMENT_EVALUATION_INTERVAL_MS = 5 * 60 * 1000;

const getTimezone = async (accountId) => getAccountTimezone(accountId);

const getStreaks = async (accountId) => {
    const timezone = await getTimezone(accountId);
    const today = toLocalDateString(new Date(), timezone);
    const from = addDays(today, -364);
    const yesterday = addDays(today, -1);
    const [activityRows, hydrationRows, workoutRows, activityGoals, hydrationTarget] = await Promise.all([
        getActivityDailyRows(accountId, from, today),
        getHydrationDailyTotals(accountId, from, today),
        getWorkoutDailyStats(accountId, from, today),
        getActivityGoals(accountId),
        getEffectiveHydrationTarget(accountId),
    ]);

    const stepMet = activityRows.filter((row) => row.steps >= activityGoals.dailyStepGoal).map((row) => row.date);
    const waterMet = hydrationRows.filter((row) => row.totalMl >= hydrationTarget).map((row) => row.date);
    const workoutMet = workoutRows.map((row) => row.date);

    const steps = calculateDailyStreak(stepMet, today, yesterday);
    const water = calculateDailyStreak(waterMet, today, yesterday);
    const workouts = calculateDailyStreak(workoutMet, today, yesterday);
    return { steps, water, workouts };
};

const getPeriodBounds = async (accountId, period, date) => {
    const timezone = await getTimezone(accountId);
    const today = toLocalDateString(new Date(), timezone);
    const reference = date || today;
    const goalSettings = await getGoalSettings(accountId);
    if (period === 'week') {
        return { today, start: startOfWeek(reference, goalSettings.weekStartsOn), end: endOfWeek(reference, goalSettings.weekStartsOn) };
    }
    return { today, start: startOfMonth(reference), end: endOfMonth(reference) };
};

const summarizePeriod = async (accountId, start, end) => {
    const [workoutDaily, workoutTypes, activityRows, hydrationRows, weightRows, activityGoals] = await Promise.all([
        getWorkoutDailyStats(accountId, start, end),
        getWorkoutTypeBreakdown(accountId, start, end),
        getActivityDailyRows(accountId, start, end),
        getHydrationDailyTotals(accountId, start, end),
        getWeightSeries(accountId, start, end),
        getActivityGoals(accountId),
    ]);

    const workoutTotals = workoutDaily.reduce((sum, row) => ({
        count: sum.count + row.count,
        durationMinutes: sum.durationMinutes + row.durationMinutes,
        caloriesBurned: sum.caloriesBurned + row.caloriesBurned,
        distanceKm: sum.distanceKm + row.distanceKm,
        strengthVolumeKg: sum.strengthVolumeKg + row.strengthVolumeKg,
    }), { count: 0, durationMinutes: 0, caloriesBurned: 0, distanceKm: 0, strengthVolumeKg: 0 });

    const trackedSteps = activityRows.filter((row) => row.steps !== undefined);
    const totalSteps = trackedSteps.reduce((sum, row) => sum + row.steps, 0);
    const bestDay = trackedSteps.reduce((best, row) => !best || row.steps > best.steps ? row : best, null);
    const hydrationAverage = hydrationRows.length ? hydrationRows.reduce((sum, row) => sum + row.totalMl, 0) / hydrationRows.length : 0;
    const hydrationTarget = await getEffectiveHydrationTarget(accountId);

    const activeDates = new Set(workoutDaily.map((row) => row.date));
    for (const row of activityRows) if (row.steps >= activityGoals.dailyStepGoal) activeDates.add(row.date);

    return {
        workouts: { ...workoutTotals, distanceKm: Number(workoutTotals.distanceKm.toFixed(2)), strengthVolumeKg: Number(workoutTotals.strengthVolumeKg.toFixed(2)), byType: workoutTypes },
        steps: {
            total: totalSteps,
            averagePerTrackedDay: trackedSteps.length ? Number((totalSteps / trackedSteps.length).toFixed(2)) : 0,
            daysTracked: trackedSteps.length,
            daysGoalReached: activityRows.filter((row) => row.steps >= activityGoals.dailyStepGoal).length,
            bestDay: bestDay ? { date: bestDay.date, steps: bestDay.steps } : null,
        },
        hydration: {
            averageDailyMl: Number(hydrationAverage.toFixed(2)),
            daysGoalReached: hydrationRows.filter((row) => row.totalMl >= hydrationTarget).length,
            daysTracked: hydrationRows.length,
        },
        weight: {
            first: weightRows.length ? weightRows[0].weightKg : null,
            last: weightRows.length ? weightRows.at(-1).weightKg : null,
            change: weightRows.length >= 2 ? Number((weightRows.at(-1).weightKg - weightRows[0].weightKg).toFixed(2)) : null,
        },
        activeDays: activeDates.size,
    };
};

const getSummary = async (accountId, query) => {
    const { today, start, end } = await getPeriodBounds(accountId, query.period, query.date);
    const current = await summarizePeriod(accountId, start, end);
    const length = diffInDays(start, end) + 1;
    const previousEnd = addDays(start, -1);
    const previousStart = addDays(previousEnd, -(length - 1));
    const previous = await summarizePeriod(accountId, previousStart, previousEnd);
    const comparison = {
        workoutsCount: { absolute: current.workouts.count - previous.workouts.count, percent: percentChange(current.workouts.count, previous.workouts.count) },
        workoutMinutes: { absolute: current.workouts.durationMinutes - previous.workouts.durationMinutes, percent: percentChange(current.workouts.durationMinutes, previous.workouts.durationMinutes) },
        totalSteps: { absolute: current.steps.total - previous.steps.total, percent: percentChange(current.steps.total, previous.steps.total) },
        averageHydration: { absolute: Number((current.hydration.averageDailyMl - previous.hydration.averageDailyMl).toFixed(2)), percent: percentChange(current.hydration.averageDailyMl, previous.hydration.averageDailyMl) },
    };
    const elapsedEnd = end > today ? today : end;
    return {
        period: query.period,
        date: query.date || today,
        start,
        end,
        isComplete: end <= today,
        daysElapsed: end > today ? diffInDays(start, elapsedEnd) + 1 : length,
        ...current,
        comparison,
    };
};

const getBucketStart = (date, bucket, weekStartsOn) => {
    if (bucket === 'week') return startOfWeek(date, weekStartsOn);
    if (bucket === 'month') return startOfMonth(date);
    return date;
};

const getSeries = async (accountId, query) => {
    const timezone = await getTimezone(accountId);
    const today = toLocalDateString(new Date(), timezone);
    const goalSettings = await getGoalSettings(accountId);
    const bucket = query.bucket || 'day';
    let from = query.from;
    let to = query.to || today;
    if (!from) {
        if (bucket === 'day') from = addDays(today, -29);
        else if (bucket === 'week') from = addDays(startOfWeek(today, goalSettings.weekStartsOn), -77);
        else {
            const [year, month] = today.split('-').map(Number);
            from = new Date(Date.UTC(year, month - 12, 1)).toISOString().slice(0, 10);
        }
    }
    if (bucket === 'week') {
        from = startOfWeek(from, goalSettings.weekStartsOn);
        to = endOfWeek(to, goalSettings.weekStartsOn);
    }
    if (bucket === 'month') {
        from = startOfMonth(from);
        to = endOfMonth(to);
    }
    const bucketCount = bucket === 'day'
        ? diffInDays(from, to) + 1
        : new Set(enumerateDates(from, to).map((date) => getBucketStart(date, bucket, goalSettings.weekStartsOn))).size;
    if (bucketCount > 400) throw new ApiError(400, 'Date range cannot exceed 400 buckets');

    const [activityRows, hydrationRows, workoutDaily, weightRows] = await Promise.all([
        getActivityDailyRows(accountId, from, to),
        getHydrationDailyTotals(accountId, from, to),
        getWorkoutDailyStats(accountId, from, to),
        getWeightSeries(accountId, from, to),
    ]);

    const bucketKeys = bucket === 'day'
        ? enumerateDates(from, to)
        : [...new Set(enumerateDates(from, to).map((date) => getBucketStart(date, bucket, goalSettings.weekStartsOn)))];
    const buckets = bucketKeys.map((key) => ({ key, dates: bucket === 'day' ? [key] : enumerateDates(from, to).filter((date) => getBucketStart(date, bucket, goalSettings.weekStartsOn) === key) }));

    const activityMap = new Map(activityRows.map((row) => [row.date, row]));
    const hydrationMap = new Map(hydrationRows.map((row) => [row.date, row.totalMl]));
    const workoutMap = new Map(workoutDaily.map((row) => [row.date, row]));
    const weightMap = new Map(weightRows.map((row) => [row.date, row.weightKg]));

    const series = buckets.map((bucketInfo) => {
        const points = bucketInfo.dates;
        let value = null;
        let hasData = false;
        if (query.metric === 'weight') {
            const weights = points.map((date) => weightMap.get(date)).filter((value) => value !== undefined);
            if (weights.length) { value = weights.at(-1); hasData = true; }
        } else {
            let total = 0;
            let trackedDays = 0;
            for (const date of points) {
                if (query.metric === 'steps') {
                    const row = activityMap.get(date);
                    if (row) { total += row.steps; trackedDays += 1; }
                } else if (query.metric === 'water') {
                    if (hydrationMap.has(date)) { total += hydrationMap.get(date); trackedDays += 1; }
                } else {
                    const row = workoutMap.get(date);
                    if (row) {
                        trackedDays += 1;
                        total += query.metric === 'workout_minutes' ? row.durationMinutes : query.metric === 'calories' ? row.caloriesBurned : row.distanceKm;
                    }
                }
            }
            value = Number(total.toFixed(2));
            hasData = trackedDays > 0;
        }
        const bucketStart = bucketInfo.key;
        const bucketEnd = bucket === 'day' ? bucketStart : bucket === 'week' ? endOfWeek(bucketStart, goalSettings.weekStartsOn) : endOfMonth(bucketStart);
        const daysElapsed = bucketStart > today ? 0 : diffInDays(bucketStart, bucketEnd < today ? bucketEnd : today) + 1;
        const isComplete = bucketEnd <= today;
        const averagePerDay = query.metric === 'weight' ? null : daysElapsed > 0 ? Number((value / daysElapsed).toFixed(2)) : 0;
        return { date: bucketStart, bucket, value, averagePerDay, hasData, isComplete, daysElapsed };
    });

    return { metric: query.metric, bucket, from, to, series };
};

const evaluateAchievements = async (accountId) => {
    const timezone = await getTimezone(accountId);
    const today = toLocalDateString(new Date(), timezone);
    const lookback = addDays(today, -364);
    const [lifetime, activityRows, hydrationRows, workoutRows, weightInfo, streaks, goals] = await Promise.all([
        getLifetimeWorkoutStats(accountId),
        getActivityDailyRows(accountId, lookback, today),
        getHydrationDailyTotals(accountId, lookback, today),
        getWorkoutDailyStats(accountId, lookback, today),
        getFirstAndLatestWeight(accountId),
        getStreaks(accountId),
        listGoals(accountId, {}),
    ]);
    const activityGoals = await getActivityGoals(accountId);
    const hydrationTarget = await getEffectiveHydrationTarget(accountId);

    const maxSteps = activityRows.reduce((max, row) => Math.max(max, row.steps), 0);
    const firstWaterGoal = hydrationRows.some((row) => row.totalMl >= hydrationTarget);
    const metWeightGoal = goals.some((item) => item.goal.type === 'weight_target' && item.goal.status === 'achieved');
    const metWeeklyWorkoutGoal = goals.some((item) => item.goal.type === 'workouts_per_week' && item.progress?.met);

    const earned = new Map();
    const add = (key, context = {}) => earned.set(key, context);
    if (lifetime.totalWorkouts >= 1) add('first_workout', { total: lifetime.totalWorkouts });
    if (lifetime.totalWorkouts >= 10) add('workouts_10', { total: lifetime.totalWorkouts });
    if (lifetime.totalWorkouts >= 50) add('workouts_50', { total: lifetime.totalWorkouts });
    if (lifetime.totalWorkouts >= 100) add('workouts_100', { total: lifetime.totalWorkouts });
    if (weightInfo.firstWeightKg !== null) add('first_weight_log', { weightKg: weightInfo.firstWeightKg });
    if (maxSteps >= 10000) add('steps_10k_day', { steps: maxSteps });
    if (maxSteps >= 20000) add('steps_20k_day', { steps: maxSteps });
    if (streaks.steps.longest >= 7) add('step_streak_7', { days: streaks.steps.longest });
    if (streaks.steps.longest >= 30) add('step_streak_30', { days: streaks.steps.longest });
    if (streaks.water.longest >= 7) add('water_streak_7', { days: streaks.water.longest });
    if (firstWaterGoal) add('first_water_goal', {});
    if (lifetime.totalDistanceKm >= 100) add('workout_distance_100km', { distanceKm: lifetime.totalDistanceKm });
    if (lifetime.totalDistanceKm >= 500) add('workout_distance_500km', { distanceKm: lifetime.totalDistanceKm });
    if (metWeightGoal) add('weight_goal_achieved', {});
    if (metWeeklyWorkoutGoal) add('first_weekly_workout_goal_met', {});

    for (const [key, context] of earned) {
        await Achievement.updateOne({ account: accountId, key }, { $setOnInsert: { account: accountId, key, earnedAt: new Date(), seenAt: null, context } }, { upsert: true, setDefaultsOnInsert: true });
    }
    return { activityRows, workoutRows, lifetime, activityGoals, streaks };
};

const getAchievements = async (accountId) => {
    const evaluation = await evaluateAchievementsForced(accountId);
    const earnedRows = await Achievement.find({ account: accountId }).lean();
    const earnedMap = new Map(earnedRows.map((row) => [row.key, row]));

    return achievementsCatalog.map((item) => {
        const earned = earnedMap.get(item.key);
        let progress = null;
        if (!earned) {
            if (item.key.startsWith('workouts_')) {
                const target = item.key === 'workouts_10' ? 10 : item.key === 'workouts_50' ? 50 : 100;
                progress = { value: evaluation.lifetime.totalWorkouts, target, percent: Number(Math.min((evaluation.lifetime.totalWorkouts / target) * 100, 100).toFixed(2)) };
            } else if (item.key === 'workout_distance_100km' || item.key === 'workout_distance_500km') {
                const target = item.key === 'workout_distance_100km' ? 100 : 500;
                progress = { value: Number(evaluation.lifetime.totalDistanceKm.toFixed(2)), target, percent: Number(Math.min((evaluation.lifetime.totalDistanceKm / target) * 100, 100).toFixed(2)) };
            } else if (item.key === 'steps_10k_day' || item.key === 'steps_20k_day') {
                const target = item.key === 'steps_10k_day' ? 10000 : 20000;
                const maxSteps = evaluation.activityRows.reduce((maximum, row) => Math.max(maximum, row.steps), 0);
                progress = { value: maxSteps, target, percent: Number(Math.min((maxSteps / target) * 100, 100).toFixed(2)) };
            } else if (item.key === 'step_streak_7' || item.key === 'step_streak_30') {
                const target = item.key === 'step_streak_7' ? 7 : 30;
                progress = { value: evaluation.streaks.steps.longest, target, percent: Number(Math.min((evaluation.streaks.steps.longest / target) * 100, 100).toFixed(2)) };
            } else if (item.key === 'water_streak_7') {
                progress = { value: evaluation.streaks.water.longest, target: 7, percent: Number(Math.min((evaluation.streaks.water.longest / 7) * 100, 100).toFixed(2)) };
            }
        }
        return { ...item, earned: Boolean(earned), earnedAt: earned?.earnedAt || null, seenAt: earned?.seenAt || null, progress };
    });
};

const markAchievementsSeen = async (accountId, input) => {
    if (input.all) {
        await Achievement.updateMany({ account: accountId, seenAt: null }, { $set: { seenAt: new Date() } });
    } else {
        await Achievement.updateMany({ account: accountId, key: { $in: input.keys } }, { $set: { seenAt: new Date() } });
    }
    return { seen: true };
};

const getDashboard = async (accountId) => {
    const timezone = await getTimezone(accountId);
    const today = toLocalDateString(new Date(), timezone);
    const goalSettings = await getGoalSettings(accountId);
    const state = await getProgressState(accountId);
    const lastEvaluatedAt = state.lastEvaluatedAt ? new Date(state.lastEvaluatedAt).getTime() : 0;
    const achievementsRefreshed = !lastEvaluatedAt || Date.now() - lastEvaluatedAt >= ACHIEVEMENT_EVALUATION_INTERVAL_MS;
    if (achievementsRefreshed) await evaluateAchievementsForced(accountId);
    const [streaks, todaySummary, activeGoals, workoutToday, hydrationToday, activityGoals, hydrationTarget, weightSeries, unseen, recent] = await Promise.all([
        getStreaks(accountId),
        summarizePeriod(accountId, today, today),
        listGoals(accountId, { status: 'active' }),
        getWorkoutDailyStats(accountId, today, today),
        getHydrationDailyTotals(accountId, today, today),
        getActivityGoals(accountId),
        getEffectiveHydrationTarget(accountId),
        getWeightSeries(accountId, addDays(today, -29), today),
        Achievement.find({ account: accountId, seenAt: null }).sort({ earnedAt: -1 }).limit(5).lean(),
        Achievement.find({ account: accountId }).sort({ earnedAt: -1 }).limit(5).lean(),
    ]);

    const todayActivity = (await getActivityDailyRows(accountId, today, today))[0];
    const workoutCount = workoutToday.reduce((sum, row) => sum + row.count, 0);
    const workoutMinutes = workoutToday.reduce((sum, row) => sum + row.durationMinutes, 0);
    const waterTotal = hydrationToday.reduce((sum, row) => sum + row.totalMl, 0);
    const latestWeight = weightSeries.at(-1)?.weightKg ?? null;
    const earliestWeight = weightSeries[0]?.weightKg ?? null;

    const week = await summarizePeriod(accountId, startOfWeek(today, goalSettings.weekStartsOn), endOfWeek(today, goalSettings.weekStartsOn));

    return {
        today: {
            date: today,
            steps: todayActivity?.steps ?? 0,
            stepGoal: activityGoals.dailyStepGoal,
            stepPercent: activityGoals.dailyStepGoal ? Number(Math.min(((todayActivity?.steps ?? 0) / activityGoals.dailyStepGoal) * 100, 100).toFixed(2)) : 0,
            waterTotalMl: waterTotal,
            waterTargetMl: hydrationTarget,
            waterPercent: hydrationTarget ? Number(Math.min((waterTotal / hydrationTarget) * 100, 100).toFixed(2)) : 0,
            workoutsCount: workoutCount,
            workoutMinutes,
            activeMinutes: todayActivity?.activeMinutes ?? 0,
            activeMinutesGoal: activityGoals.dailyActiveMinutesGoal,
            activeMinutesPercent: activityGoals.dailyActiveMinutesGoal ? Number(Math.min(((todayActivity?.activeMinutes ?? 0) / activityGoals.dailyActiveMinutesGoal) * 100, 100).toFixed(2)) : 0,
        },
        streaks: { steps: streaks.steps.current, water: streaks.water.current, workouts: streaks.workouts.current },
        activeGoals: activeGoals.map((item) => ({ id: item.goal._id, type: item.goal.type, title: item.goal.title, progress: item.progress })),
        thisWeek: { start: startOfWeek(today, goalSettings.weekStartsOn), end: endOfWeek(today, goalSettings.weekStartsOn), workouts: week.workouts.count, workoutMinutes: week.workouts.durationMinutes, steps: week.steps.total, workoutDistanceKm: week.workouts.distanceKm },
        weight: { latestKg: latestWeight, change30DaysKg: weightSeries.length >= 2 ? Number((latestWeight - earliestWeight).toFixed(2)) : null },
        unseenAchievements: unseen.map((row) => ({ key: row.key, earnedAt: row.earnedAt, context: row.context })),
        recentAchievements: recent.map((row) => ({ key: row.key, earnedAt: row.earnedAt, seenAt: row.seenAt })),
        achievementsRefreshed,
    };
};

const deleteAccountProgress = async (accountId) => Promise.all([
    Achievement.deleteMany({ account: accountId }),
    ProgressState.deleteMany({ account: accountId }),
]);

const getProgressState = async (accountId) => {
    const filter = { account: accountId };
    try {
        return await ProgressState.findOneAndUpdate(filter, { $setOnInsert: { account: accountId } }, { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true }).lean();
    } catch (error) {
        if (error.code !== 11000) throw error;
        const state = await ProgressState.findOne(filter).lean();
        if (!state) throw error;
        return state;
    }
};

const markAchievementEvaluation = async (accountId) => ProgressState.findOneAndUpdate(
    { account: accountId },
    { $set: { lastEvaluatedAt: new Date() }, $setOnInsert: { account: accountId } },
    { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true },
).lean();

const evaluateAchievementsForced = async (accountId) => {
    const evaluation = await evaluateAchievements(accountId);
    await markAchievementEvaluation(accountId);
    return evaluation;
};

export { getStreaks, getSummary, getSeries, getAchievements, markAchievementsSeen, getDashboard, deleteAccountProgress, ACHIEVEMENT_EVALUATION_INTERVAL_MS, getProgressState, evaluateAchievementsForced };
