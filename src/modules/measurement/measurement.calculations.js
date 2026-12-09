import { dateStringToOrdinal } from '../../utils/dates.js';

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

export const calculateBMI = (weightKg, heightCm) => {
    if (weightKg === undefined || weightKg === null || heightCm === undefined || heightCm === null || weightKg <= 0 || heightCm <= 0) {
        return null;
    }

    const heightM = heightCm / 100;
    const value = weightKg / (heightM * heightM);
    let category = 'normal';
    if (value < 18.5) category = 'underweight';
    else if (value < 25) category = 'normal';
    else if (value < 30) category = 'overweight';
    else category = 'obese';

    return { value: Number(value.toFixed(1)), category };
};

export const calculateBodyFatEstimate = ({ gender, waistCm, neckCm, heightCm, hipsCm }) => {
    if (!['male', 'female'].includes(gender)) {
        return { value: null, reason: 'Body-fat estimate is only available for male or female profiles.' };
    }

    if (gender === 'male') {
        if (waistCm === undefined || waistCm === null || neckCm === undefined || neckCm === null || heightCm === undefined || heightCm === null) {
            return { value: null, reason: 'Body-fat estimate requires waistCm, neckCm, and heightCm.' };
        }

        const delta = waistCm - neckCm;
        if (!Number.isFinite(delta) || delta <= 0) {
            return { value: null, reason: 'Body-fat estimate requires waistCm to be greater than neckCm.' };
        }

        const estimate = 495 / (1.0324 - 0.19077 * Math.log10(delta) + 0.15456 * Math.log10(heightCm)) - 450;
        return { value: clamp(Number(estimate.toFixed(1)), 2, 70), reason: null, label: 'estimate' };
    }

    if (waistCm === undefined || waistCm === null || neckCm === undefined || neckCm === null || heightCm === undefined || heightCm === null || hipsCm === undefined || hipsCm === null) {
        return { value: null, reason: 'Female body-fat estimate requires waistCm, hipsCm, neckCm, and heightCm.' };
    }

    const delta = waistCm + hipsCm - neckCm;
    if (!Number.isFinite(delta) || delta <= 0) {
        return { value: null, reason: 'Female body-fat estimate requires waistCm + hipsCm to be greater than neckCm.' };
    }

    const estimate = 495 / (1.29579 - 0.35004 * Math.log10(delta) + 0.221 * Math.log10(heightCm)) - 450;
    return { value: clamp(Number(estimate.toFixed(1)), 2, 70), reason: null, label: 'estimate' };
};

export const calculateMovingAverage = (dailyPoints) => {
    if (!dailyPoints.length) return [];

    return dailyPoints.map((point, index) => {
        const targetOrdinal = dateStringToOrdinal(point.date);
        const window = [];

        for (let cursor = index; cursor >= 0; cursor -= 1) {
            const candidate = dailyPoints[cursor];
            const deltaDays = targetOrdinal - dateStringToOrdinal(candidate.date);
            if (deltaDays <= 6) {
                window.push(candidate.weightKg);
            } else {
                break;
            }
        }

        const average = window.reduce((sum, weight) => sum + weight, 0) / window.length;
        return {
            ...point,
            movingAverageKg: Number(average.toFixed(2)),
        };
    });
};

export const calculateWeeklyRateKg = (dailyPoints) => {
    if (dailyPoints.length < 2) return null;

    const firstDate = dateStringToOrdinal(dailyPoints[0].date);
    const lastDate = dateStringToOrdinal(dailyPoints[dailyPoints.length - 1].date);
    const rangeDays = Math.max(1, lastDate - firstDate + 1);

    if (rangeDays < 7) return null;

    const firstWeight = dailyPoints[0].weightKg;
    const lastWeight = dailyPoints[dailyPoints.length - 1].weightKg;
    const changeKg = lastWeight - firstWeight;
    const weeks = rangeDays / 7;
    return Number((changeKg / weeks).toFixed(2));
};
