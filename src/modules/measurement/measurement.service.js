import mongoose from 'mongoose';
import ApiError from '../../utils/ApiError.js';
import cloudinary from '../../config/cloudinary.js';
import Account from '../account/account.model.js';
import BodyMeasurement from './measurement.model.js';
import ProgressPhoto from './progressPhoto.model.js';
import { calculateBMI, calculateBodyFatEstimate, calculateMovingAverage, calculateWeeklyRateKg } from './measurement.calculations.js';
import { toLocalDateString } from '../../utils/dates.js';

const measurementFields = [
    'weightKg',
    'bodyFatPercent',
    'neckCm',
    'shouldersCm',
    'chestCm',
    'waistCm',
    'hipsCm',
    'leftBicepCm',
    'rightBicepCm',
    'leftThighCm',
    'rightThighCm',
    'leftCalfCm',
    'rightCalfCm',
];

const hasAnyMeasurementValue = (record) => measurementFields.some((field) => record[field] !== undefined && record[field] !== null && record[field] !== '');

const signPhotoUrl = (publicId) => cloudinary.url(publicId, {
    resource_type: 'image',
    type: 'authenticated',
    secure: true,
    sign_url: true,
    transformation: [{ width: 1600, height: 1600, crop: 'limit', quality: 'auto', fetch_format: 'auto' }],
});

const getImageRoute = (photoId) => `/api/measurements/photos/${photoId}/image`;

const toPublicPhoto = (photo) => {
    const { publicId, ...image } = photo.image || {};
    return { ...photo, image };
};

const deleteProgressPhotoAsset = async (accountId, publicId, event) => {
    try {
        const result = await cloudinary.uploader.destroy(publicId, undefined, { resource_type: 'image', type: 'authenticated' });
        if (result?.result !== 'ok') {
            console.error(JSON.stringify({ event, accountId, publicId, result: result?.result || 'unknown' }));
        }
    } catch (error) {
        console.error(JSON.stringify({ event, accountId, publicId, errorName: error.name || 'Error' }));
    }
};

const normalizeMeasurementValue = (field, value) => {
    if (value === null) return undefined;
    if (field === 'notes' && value === '') return undefined;
    return value;
};

const createMeasurement = async (accountId, input) => {
    const payload = { account: accountId, ...input };
    if (!payload.measuredAt) payload.measuredAt = new Date();
    if (!hasAnyMeasurementValue(payload)) {
        throw new ApiError(400, 'At least one measurement value is required');
    }

    const created = await BodyMeasurement.create(payload);
    return created.toObject();
};

const listMeasurements = async (accountId, query) => {
    const filter = { account: accountId };
    if (query.from || query.to) {
        filter.measuredAt = {};
        if (query.from) filter.measuredAt.$gte = query.from;
        if (query.to) filter.measuredAt.$lte = query.to;
    }

    const skip = (query.page - 1) * query.limit;
    const [items, total] = await Promise.all([
        BodyMeasurement.find(filter).sort({ measuredAt: -1, _id: -1 }).skip(skip).limit(query.limit).lean(),
        BodyMeasurement.countDocuments(filter),
    ]);

    return {
        items,
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.ceil(total / query.limit),
    };
};

const getMeasurement = async (accountId, measurementId) => {
    const measurement = await BodyMeasurement.findOne({ _id: measurementId, account: accountId }).lean();
    if (!measurement) throw new ApiError(404, 'Measurement not found');
    return measurement;
};

const updateMeasurement = async (accountId, measurementId, input) => {
    const measurement = await BodyMeasurement.findOne({ _id: measurementId, account: accountId });
    if (!measurement) throw new ApiError(404, 'Measurement not found');

    for (const [field, value] of Object.entries(input)) {
        measurement[field] = normalizeMeasurementValue(field, value);
    }

    if (!hasAnyMeasurementValue(measurement.toObject())) {
        throw new ApiError(400, 'At least one measurement value is required');
    }

    await measurement.save();
    return measurement.toObject();
};

const deleteMeasurement = async (accountId, measurementId) => {
    const result = await BodyMeasurement.deleteOne({ _id: measurementId, account: accountId });
    if (!result.deletedCount) throw new ApiError(404, 'Measurement not found');
};

const getLatestMeasurement = async (accountId) => {
    const [account, entries] = await Promise.all([
        Account.findById(accountId).lean(),
        BodyMeasurement.find({ account: accountId }).sort({ measuredAt: -1 }).lean(),
    ]);

    const latestByField = new Map();
    for (const entry of entries) {
        for (const field of measurementFields) {
            const value = entry[field];
            if (value === undefined || value === null) continue;
            const current = latestByField.get(field);
            if (!current || new Date(entry.measuredAt).getTime() > new Date(current.measuredAt).getTime()) {
                latestByField.set(field, { value, measuredAt: entry.measuredAt });
            }
        }
    }

    const values = {};
    for (const field of measurementFields) {
        const current = latestByField.get(field);
        if (!current) continue;
        values[field] = { value: current.value, recordedAt: current.measuredAt.toISOString() };
    }

    const weight = latestByField.get('weightKg');
    const heightCm = account?.profile?.heightCm;
    let bmi = { value: null, category: null, reason: 'BMI unavailable: missing weightKg or profile.heightCm.' };
    if (weight && heightCm !== undefined && heightCm !== null) {
        const result = calculateBMI(weight.value, heightCm);
        if (result) {
            bmi = { value: result.value, category: result.category, reason: null };
        } else {
            bmi.reason = 'BMI unavailable: weightKg and profile.heightCm must be valid positive numbers.';
        }
    }

    const bodyFatEstimate = calculateBodyFatEstimate({
        gender: account?.profile?.gender,
        waistCm: latestByField.get('waistCm')?.value,
        neckCm: latestByField.get('neckCm')?.value,
        heightCm: account?.profile?.heightCm,
        hipsCm: latestByField.get('hipsCm')?.value,
    });

    const measuredBodyFatPercent = latestByField.get('bodyFatPercent')
        ? {
            value: latestByField.get('bodyFatPercent').value,
            recordedAt: latestByField.get('bodyFatPercent').measuredAt.toISOString(),
        }
        : null;

    return {
        values,
        bmi,
        bodyFatEstimate: bodyFatEstimate.value === null
            ? { value: null, reason: bodyFatEstimate.reason, label: 'estimate' }
            : { value: bodyFatEstimate.value, reason: null, label: bodyFatEstimate.label, unit: '%' },
        measuredBodyFatPercent,
    };
};

const getWeightTrend = async (accountId, query) => {
    const account = await Account.findById(accountId).lean();
    const timezone = account?.timezone || 'UTC';
    const to = query.to || new Date();
    const from = query.from || new Date(to.getTime() - 90 * 24 * 60 * 60 * 1000);

    const rawEntries = await BodyMeasurement.find({
        account: accountId,
        measuredAt: { $gte: from, $lte: to },
        weightKg: { $ne: null },
    }).sort({ measuredAt: 1 }).lean();

    const latestByDate = new Map();
    for (const entry of rawEntries) {
        const date = toLocalDateString(entry.measuredAt, timezone);
        const current = latestByDate.get(date);
        if (!current || new Date(entry.measuredAt).getTime() > new Date(current.measuredAt).getTime()) {
            latestByDate.set(date, { date, weightKg: entry.weightKg, measuredAt: entry.measuredAt });
        }
    }

    const dailyPoints = [...latestByDate.values()].sort((left, right) => left.date.localeCompare(right.date));
    const points = dailyPoints.map((point) => ({
        date: point.date,
        weightKg: point.weightKg,
    }));

    const combinedPoints = calculateMovingAverage(points);
    const firstWeight = points[0]?.weightKg ?? null;
    const lastWeight = points[points.length - 1]?.weightKg ?? null;
    const changeKg = firstWeight !== null && lastWeight !== null ? lastWeight - firstWeight : null;
    const changePercent = firstWeight && firstWeight !== 0 && changeKg !== null ? (changeKg / firstWeight) * 100 : null;
    const numericValues = points.map((point) => point.weightKg);
    const summary = {
        firstWeightKg: firstWeight,
        lastWeightKg: lastWeight,
        changeKg,
        changePercent: changePercent === null ? null : Number(changePercent.toFixed(2)),
        minimumWeightKg: numericValues.length ? Math.min(...numericValues) : null,
        maximumWeightKg: numericValues.length ? Math.max(...numericValues) : null,
        averageWeightKg: numericValues.length ? Number((numericValues.reduce((sum, value) => sum + value, 0) / numericValues.length).toFixed(2)) : null,
        entryCount: rawEntries.length,
    };

    return {
        points: combinedPoints,
        summary,
        weeklyRateKg: calculateWeeklyRateKg(points),
    };
};

const createProgressPhoto = async (accountId, file, input) => {
    if (!file) throw new ApiError(400, 'A photo file is required');
    if (!process.env.CLOUDINARY_CLOUD_NAME || !process.env.CLOUDINARY_API_KEY || !process.env.CLOUDINARY_API_SECRET) {
        throw new ApiError(503, 'Progress photo service is not configured');
    }

    const uploaded = await new Promise((resolve, reject) => {
        const stream = cloudinary.uploader.upload_stream({
            folder: `fitness-tracker/progress-photos/${accountId}`,
            type: 'authenticated',
            resource_type: 'image',
            transformation: [{ width: 1600, height: 1600, crop: 'limit' }, { quality: 'auto', fetch_format: 'auto' }],
        }, (error, result) => (error ? reject(error) : resolve(result)));
        stream.end(file.buffer);
    });

    const payload = {
        account: accountId,
        angle: input.angle || 'front',
        takenAt: input.takenAt || new Date(),
        note: input.note || undefined,
        image: {
            publicId: uploaded.public_id,
            format: uploaded.format,
            width: uploaded.width,
            height: uploaded.height,
            bytes: uploaded.bytes,
        },
    };

    try {
        const photo = await ProgressPhoto.create(payload);
        return {
            ...toPublicPhoto(photo.toObject()),
            url: getImageRoute(photo.id),
        };
    } catch (error) {
        await deleteProgressPhotoAsset(accountId, uploaded.public_id, 'progress_photo_orphan_cleanup_failed');
        throw error;
    }
};

const listProgressPhotos = async (accountId, query) => {
    const filter = { account: accountId };
    if (query.angle) filter.angle = query.angle;

    const skip = (query.page - 1) * query.limit;
    const [items, total] = await Promise.all([
        ProgressPhoto.find(filter).sort({ takenAt: -1, _id: -1 }).skip(skip).limit(query.limit).lean(),
        ProgressPhoto.countDocuments(filter),
    ]);

    return {
        items: items.map((photo) => ({
            ...toPublicPhoto(photo),
            url: photo._id ? getImageRoute(photo._id.toString()) : null,
        })),
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.ceil(total / query.limit),
    };
};

const deleteProgressPhoto = async (accountId, photoId) => {
    const photo = await ProgressPhoto.findOne({ _id: photoId, account: accountId });
    if (!photo) throw new ApiError(404, 'Progress photo not found');

    const publicId = photo.image?.publicId;
    await ProgressPhoto.deleteOne({ _id: photoId, account: accountId });
    if (publicId) {
        await deleteProgressPhotoAsset(accountId, publicId, 'progress_photo_delete_failed');
    }
};

const deleteAccountMeasurements = async (accountId) => {
    const photos = await ProgressPhoto.find({ account: accountId }).select('image.publicId').lean();
    await BodyMeasurement.deleteMany({ account: accountId });
    await ProgressPhoto.deleteMany({ account: accountId });

    await Promise.all(photos.map(async (photo) => {
        if (!photo.image?.publicId) return;
        await deleteProgressPhotoAsset(accountId, photo.image.publicId, 'measurement_account_cleanup_photo_failed');
    }));
};

const getLatestWeight = async (accountId) => {
    const latest = await BodyMeasurement.findOne({ account: accountId, weightKg: { $ne: null } }).sort({ measuredAt: -1 }).lean();
    return latest ? { weightKg: latest.weightKg, measuredAt: latest.measuredAt } : null;
};

const getProgressPhotoImage = async (accountId, photoId) => {
    const photo = await ProgressPhoto.findOne({ _id: photoId, account: accountId }).lean();
    if (!photo || !photo.image?.publicId) throw new ApiError(404, 'Progress photo not found');

    const signedUrl = signPhotoUrl(photo.image.publicId);
    const response = await fetch(signedUrl, { headers: { Accept: 'image/*' } });
    if (!response.ok) {
        throw new ApiError(502, 'Unable to fetch the requested photo');
    }

    return {
        contentType: response.headers.get('content-type') || 'application/octet-stream',
        stream: response.body,
    };
};

export {
    createMeasurement,
    listMeasurements,
    getMeasurement,
    updateMeasurement,
    deleteMeasurement,
    getLatestMeasurement,
    getWeightTrend,
    getLatestWeight,
    createProgressPhoto,
    listProgressPhotos,
    getProgressPhotoImage,
    deleteProgressPhotoAsset,
    deleteProgressPhoto,
    deleteAccountMeasurements,
};
