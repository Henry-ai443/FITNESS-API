export const calculateDailyStreak = (metDates, today, lastMetAllowedDate) => {
    const met = new Set(metDates);
    let start = met.has(today) ? today : lastMetAllowedDate;
    if (!met.has(start)) return { current: 0, longest: calculateLongestStreak(metDates), lastMetDate: getLatestMetDate(metDates), metToday: met.has(today) };
    let current = 0;
    while (met.has(start)) {
        current += 1;
        const date = new Date(`${start}T00:00:00Z`);
        date.setUTCDate(date.getUTCDate() - 1);
        start = date.toISOString().slice(0, 10);
    }
    return { current, longest: calculateLongestStreak(metDates), lastMetDate: getLatestMetDate(metDates), metToday: met.has(today) };
};

export const getLatestMetDate = (metDates) => [...metDates].sort().at(-1) || null;

export const calculateLongestStreak = (metDates) => {
    const sorted = [...new Set(metDates)].sort();
    let longest = 0;
    let current = 0;
    let previous = null;
    for (const date of sorted) {
        if (previous) {
            const diff = (new Date(`${date}T00:00:00Z`).getTime() - new Date(`${previous}T00:00:00Z`).getTime()) / 86400000;
            current = diff === 1 ? current + 1 : 1;
        } else current = 1;
        longest = Math.max(longest, current);
        previous = date;
    }
    return longest;
};

export const percentChange = (current, previous) => previous === 0 ? null : Number((((current - previous) / previous) * 100).toFixed(2));
