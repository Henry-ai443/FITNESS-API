export const clamp = (value, minimum = 0, maximum = 100) => Math.min(maximum, Math.max(minimum, value));

export const calculateWeightProgress = ({ startWeightKg, targetWeightKg, currentWeightKg, today, targetDate, weeklyChangeKg }) => {
    const direction = targetWeightKg < startWeightKg ? 'lose' : 'gain';
    const achieved = currentWeightKg === null ? false : direction === 'lose'
        ? currentWeightKg <= targetWeightKg
        : currentWeightKg >= targetWeightKg;
    const percent = startWeightKg === targetWeightKg || currentWeightKg === null
        ? 0
        : clamp(((startWeightKg - currentWeightKg) / (startWeightKg - targetWeightKg)) * 100);
    const remainingKg = currentWeightKg === null ? null : Number((direction === 'lose'
        ? Math.max(currentWeightKg - targetWeightKg, 0)
        : Math.max(targetWeightKg - currentWeightKg, 0)).toFixed(2));

    let projectedCompletionDate = null;
    let onTrack = null;
    if (targetDate && !achieved && weeklyChangeKg && weeklyChangeKg !== 0) {
        const validTrend = direction === 'lose' ? weeklyChangeKg < 0 : weeklyChangeKg > 0;
        if (validTrend && currentWeightKg !== null) {
            const remaining = direction === 'lose' ? currentWeightKg - targetWeightKg : targetWeightKg - currentWeightKg;
            const weeks = remaining / Math.abs(weeklyChangeKg);
            if (Number.isFinite(weeks) && weeks >= 0) {
                projectedCompletionDate = new Date(Date.UTC(...today.split('-').map((value, index) => index === 1 ? Number(value) - 1 : Number(value))) + Math.ceil(weeks * 7) * 86400000).toISOString().slice(0, 10);
                onTrack = projectedCompletionDate <= targetDate;
            }
        }
    }

    const daysLeft = targetDate ? Math.max(Math.round((new Date(`${targetDate}T00:00:00Z`).getTime() - new Date(`${today}T00:00:00Z`).getTime()) / 86400000), 0) : null;
    return { currentWeightKg, direction, progressPercent: Number(percent.toFixed(2)), remainingKg, achieved, daysLeft, projectedCompletionDate, onTrack };
};

export const calculateWeeklyStreak = (weeks) => {
    let streak = 0;
    for (const week of [...weeks].sort((a, b) => b.weekStart.localeCompare(a.weekStart))) {
        if (!week.met) break;
        streak += 1;
    }
    return streak;
};

export const calculateGoalHistory = (weekStarts, counts, target, currentWeek) => {
    const history = weekStarts.map((weekStart) => ({ weekStart, count: counts.get(weekStart) || 0, met: (counts.get(weekStart) || 0) >= target }));
    const streak = history.filter((week) => week.weekStart === currentWeek ? week.met : week.met).reduce((total, week, index, list) => {
        if (index === 0) return week.met ? 1 : 0;
        return week.met ? total + 1 : 0;
    }, 0);
    return { history, streak };
};
