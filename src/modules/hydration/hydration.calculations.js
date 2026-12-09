import { toLocalDateString } from '../../utils/dates.js';

const clamp = (value, minimum, maximum) => Math.min(maximum, Math.max(minimum, value));

export const calculateSuggestedTargetMl = ({ latestWeightKg, profileWeightKg }) => {
    let source = 'default';
    let target = 2000;

    if (typeof latestWeightKg === 'number' && Number.isFinite(latestWeightKg) && latestWeightKg > 0) {
        source = 'measurement';
        target = latestWeightKg * 35;
    } else if (typeof profileWeightKg === 'number' && Number.isFinite(profileWeightKg) && profileWeightKg > 0) {
        source = 'profile';
        target = profileWeightKg * 35;
    }

    const rounded = Math.round(target / 50) * 50;
    return {
        suggestedTargetMl: clamp(rounded, 1500, 4000),
        suggestedTargetSource: source,
    };
};

export const groupByBeverage = (entries) => {
    const grouped = new Map();
    for (const entry of entries) {
        const key = entry.beverage || 'water';
        grouped.set(key, (grouped.get(key) || 0) + Number(entry.amountMl || 0));
    }
    return Object.fromEntries([...grouped.entries()].sort(([left], [right]) => left.localeCompare(right)));
};

export const calculateTodayProgress = ({ entries, targetMl, dateString, timezone }) => {
    const totalMl = entries.reduce((sum, entry) => sum + Number(entry.amountMl || 0), 0);
    const remainingMl = Math.max(targetMl - totalMl, 0);
    const percent = targetMl > 0 ? (totalMl / targetMl) * 100 : 0;
    const percentCapped = Math.min(percent, 100);

    return {
        date: dateString || toLocalDateString(new Date(), timezone),
        totalMl,
        targetMl,
        remainingMl,
        percent: Number(percent.toFixed(2)),
        percentCapped: Number(percentCapped.toFixed(2)),
        goalReached: totalMl >= targetMl,
        entriesCount: entries.length,
        breakdown: groupByBeverage(entries),
        entries: entries.slice().sort((left, right) => new Date(right.loggedAt) - new Date(left.loggedAt)),
    };
};

export const calculateDailyHistorySummary = (days) => {
    const trackedDays = days.filter((day) => day.entriesCount > 0);
    const bestDay = trackedDays.reduce((best, day) => {
        if (!best) return day;
        return day.totalMl > best.totalMl ? day : best;
    }, null);

    const totalMl = trackedDays.reduce((sum, day) => sum + day.totalMl, 0);
    const averageDailyMl = trackedDays.length ? Number((totalMl / trackedDays.length).toFixed(2)) : 0;

    return {
        daysTracked: trackedDays.length,
        daysGoalReached: days.filter((day) => day.goalReached).length,
        averageDailyMl,
        bestDay: bestDay ? { date: bestDay.date, totalMl: bestDay.totalMl } : null,
    };
};

export const getTimeZoneOffsetMs = (date, timezone) => {
    const secondPrecisionDate = new Date(Math.floor(date.getTime() / 1000) * 1000);
    const formatter = new Intl.DateTimeFormat('en-CA', {
        timeZone: timezone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false,
    });
    const parts = formatter.formatToParts(secondPrecisionDate);
    const values = Object.fromEntries(parts.filter((part) => part.type !== 'literal' && part.type !== 'timeZoneName').map((part) => [part.type, part.value]));
    const zonedDate = new Date(Date.UTC(
        Number(values.year),
        Number(values.month) - 1,
        Number(values.day),
        Number(values.hour),
        Number(values.minute),
        Number(values.second),
    ));
    return zonedDate.getTime() - secondPrecisionDate.getTime();
};

export const getLocalDateStart = (localDateKey, timezone) => {
    const [year, month, day] = localDateKey.split('-').map(Number);
    const targetOrdinal = Date.UTC(year, month - 1, day) / 1000;
    let lowerBound = targetOrdinal - (36 * 60 * 60);
    let upperBound = targetOrdinal + (36 * 60 * 60);

    while (lowerBound < upperBound) {
        const midpoint = Math.floor((lowerBound + upperBound) / 2);
        const localDate = toLocalDateString(new Date(midpoint * 1000), timezone);
        if (localDate < localDateKey) lowerBound = midpoint + 1;
        else upperBound = midpoint;
    }

    return new Date(lowerBound * 1000);
};

export const getLocalDateRange = (referenceDate, timezone) => {
    const localDateKey = toLocalDateString(referenceDate, timezone);
    const nextDate = new Date(`${localDateKey}T00:00:00.000Z`);
    nextDate.setUTCDate(nextDate.getUTCDate() + 1);
    const nextDateKey = nextDate.toISOString().slice(0, 10);
    const start = getLocalDateStart(localDateKey, timezone);
    const end = new Date(getLocalDateStart(nextDateKey, timezone).getTime() - 1);
    return { start, end, localDateKey };
};