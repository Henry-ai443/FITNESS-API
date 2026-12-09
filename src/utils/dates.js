const datePartsFormatter = (timezone) => new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
});

export const toLocalDateString = (input, timezone = 'UTC') => {
    const date = input instanceof Date ? input : new Date(input);
    if (Number.isNaN(date.getTime())) {
        throw new RangeError(`Invalid date value: ${input}`);
    }

    const formatter = datePartsFormatter(timezone);
    const parts = formatter.formatToParts(date);
    const lookup = Object.fromEntries(parts.filter((part) => part.type !== 'literal').map((part) => [part.type, part.value]));

    return `${lookup.year}-${lookup.month}-${lookup.day}`;
};

export const dateStringToOrdinal = (dateString) => {
    const [year, month, day] = dateString.split('-').map(Number);
    return Date.UTC(year, month - 1, day) / (1000 * 60 * 60 * 24);
};

export const isValidDateString = (value) => {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const [year, month, day] = value.split('-').map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));
    return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
};

export const addDays = (dateStr, n) => {
    if (!isValidDateString(dateStr)) throw new RangeError(`Invalid date string: ${dateStr}`);
    const ordinal = dateStringToOrdinal(dateStr) + Number(n);
    return new Date(ordinal * 86400000).toISOString().slice(0, 10);
};

export const diffInDays = (a, b) => {
    if (!isValidDateString(a) || !isValidDateString(b)) throw new RangeError('Invalid date string');
    return dateStringToOrdinal(b) - dateStringToOrdinal(a);
};

export const enumerateDates = (from, to) => {
    if (!isValidDateString(from) || !isValidDateString(to)) throw new RangeError('Invalid date string');
    const first = dateStringToOrdinal(from);
    const last = dateStringToOrdinal(to);
    if (last < first) return [];
    return Array.from({ length: last - first + 1 }, (_, index) => new Date((first + index) * 86400000).toISOString().slice(0, 10));
};

export const startOfWeek = (dateStr, weekStartsOn = 'monday') => {
    if (!isValidDateString(dateStr)) throw new RangeError(`Invalid date string: ${dateStr}`);
    if (!['monday', 'sunday'].includes(weekStartsOn)) throw new RangeError('weekStartsOn must be monday or sunday');
    const ordinal = dateStringToOrdinal(dateStr);
    const weekday = new Date(ordinal * 86400000).getUTCDay();
    const offset = weekStartsOn === 'monday' ? (weekday + 6) % 7 : weekday;
    return addDays(dateStr, -offset);
};

export const endOfWeek = (dateStr, weekStartsOn = 'monday') => addDays(startOfWeek(dateStr, weekStartsOn), 6);

export const startOfMonth = (dateStr) => {
    if (!isValidDateString(dateStr)) throw new RangeError(`Invalid date string: ${dateStr}`);
    return `${dateStr.slice(0, 7)}-01`;
};

export const endOfMonth = (dateStr) => {
    if (!isValidDateString(dateStr)) throw new RangeError(`Invalid date string: ${dateStr}`);
    const [year, month] = dateStr.split('-').map(Number);
    const nextMonth = new Date(Date.UTC(year, month, 1));
    return new Date(nextMonth.getTime() - 86400000).toISOString().slice(0, 10);
};
