const roundTo = (value, places) => {
    const scale = 10 ** places;
    const scaled = value * scale;
    return Math.round(scaled + Number.EPSILON * Math.abs(scaled)) / scale;
};

export const estimateDistanceKm = (steps, heightCm) => {
    const strideMeters = Number.isFinite(heightCm) && heightCm > 0
        ? 0.414 * (heightCm / 100)
        : 0.762;
    return roundTo((steps * strideMeters) / 1000, 2);
};

export const estimateCaloriesBurned = (distanceKm, weightKg) => Math.round(distanceKm * weightKg * 0.53);

export const resolveActivityEstimates = ({ steps, distanceKm, caloriesBurned, heightCm, weightKg }) => {
    const distanceEstimated = distanceKm === undefined;
    const resolvedDistanceKm = distanceEstimated ? estimateDistanceKm(steps, heightCm) : distanceKm;
    const caloriesEstimated = caloriesBurned === undefined;
    const resolvedCaloriesBurned = caloriesEstimated
        ? estimateCaloriesBurned(resolvedDistanceKm, Number.isFinite(weightKg) && weightKg > 0 ? weightKg : 70)
        : caloriesBurned;

    return {
        distanceKm: resolvedDistanceKm,
        caloriesBurned: resolvedCaloriesBurned,
        distanceEstimated,
        caloriesEstimated,
    };
};

export const calculateTodayActivity = ({ date, record, settings }) => {
    const steps = record?.steps ?? 0;
    const stepGoal = settings.dailyStepGoal;
    const activeMinutes = record?.activeMinutes ?? 0;
    const activeMinutesGoal = settings.dailyActiveMinutesGoal;
    const percent = stepGoal > 0 ? (steps / stepGoal) * 100 : 0;

    return {
        date,
        tracked: Boolean(record),
        steps,
        stepGoal,
        remainingSteps: Math.max(stepGoal - steps, 0),
        percent: Number(percent.toFixed(2)),
        percentCapped: Number(Math.min(percent, 100).toFixed(2)),
        goalReached: steps >= stepGoal,
        distanceKm: record?.distanceKm ?? 0,
        activeMinutes,
        activeMinutesGoal,
        activeMinutesPercentCapped: Number(Math.min(activeMinutesGoal > 0 ? (activeMinutes / activeMinutesGoal) * 100 : 0, 100).toFixed(2)),
        caloriesBurned: record?.caloriesBurned ?? 0,
        distanceEstimated: record?.distanceEstimated ?? false,
        caloriesEstimated: record?.caloriesEstimated ?? false,
        source: record?.source ?? null,
        lastSyncedAt: record?.lastSyncedAt ?? null,
    };
};

export const calculateActivitySummary = (days, dailyStepGoal) => {
    const trackedDays = days.filter((day) => day.tracked);
    const totalSteps = trackedDays.reduce((sum, day) => sum + day.steps, 0);
    const bestDay = trackedDays.reduce((best, day) => !best || day.steps > best.steps ? day : best, null);

    return {
        totalSteps,
        averageSteps: trackedDays.length ? Math.round(totalSteps / trackedDays.length) : 0,
        daysTracked: trackedDays.length,
        daysGoalReached: days.filter((day) => day.goalReached).length,
        bestDay: bestDay ? { date: bestDay.date, steps: bestDay.steps } : null,
        totalDistanceKm: Number(trackedDays.reduce((sum, day) => sum + day.distanceKm, 0).toFixed(2)),
        totalActiveMinutes: trackedDays.reduce((sum, day) => sum + day.activeMinutes, 0),
        totalCaloriesBurned: trackedDays.reduce((sum, day) => sum + day.caloriesBurned, 0),
    };
};