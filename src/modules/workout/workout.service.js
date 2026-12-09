import mongoose from 'mongoose';
import ApiError from '../../utils/ApiError.js';
import Workout from './workout.model.js';

const exerciseTypes = ['strength', 'hiit', 'other'];
const cardioTypes = ['cardio', 'running', 'walking', 'cycling', 'swimming', 'hiit', 'other'];
const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const calculateTotals = (exercises = []) => {
    const sets = exercises.flatMap((exercise) => exercise.sets || []).filter((set) => !set.isWarmup);
    return {
        totalSets: sets.length,
        totalReps: sets.reduce((sum, set) => sum + set.reps, 0),
        totalVolumeKg: sets.reduce((sum, set) => sum + set.reps * set.weightKg, 0),
    };
};

const assertSections = ({ type, exercises, cardio }) => {
    if (exercises !== undefined && !exerciseTypes.includes(type)) throw new ApiError(400, 'Exercises are only allowed for strength, hiit, and other workouts');
    if (cardio !== undefined && !cardioTypes.includes(type)) throw new ApiError(400, 'Cardio data is only allowed for cardio, running, walking, cycling, swimming, hiit, and other workouts');
};

const createWorkout = async (accountId, input) => {
    const workout = { ...input, account: accountId };
    assertSections(workout);
    workout.totals = calculateTotals(workout.exercises);
    if (workout.cardio?.distanceKm > 0 && workout.cardio.avgPaceSecPerKm === undefined) {
        workout.cardio.avgPaceSecPerKm = Math.round(workout.durationMinutes * 60 / workout.cardio.distanceKm);
    }
    return Workout.create(workout);
};

const listWorkouts = async (accountId, query) => {
    const filter = { account: accountId };
    if (query.type) filter.type = query.type;
    if (query.from || query.to) {
        filter.startedAt = {};
        if (query.from) filter.startedAt.$gte = query.from;
        if (query.to) filter.startedAt.$lte = query.to;
    }
    if (query.search) filter.title = { $regex: escapeRegex(query.search), $options: 'i' };

    const skip = (query.page - 1) * query.limit;
    const [items, total] = await Promise.all([
        Workout.find(filter).sort({ startedAt: -1, _id: -1 }).skip(skip).limit(query.limit).lean(),
        Workout.countDocuments(filter),
    ]);
    return { items, page: query.page, limit: query.limit, total, totalPages: Math.ceil(total / query.limit) };
};

const getWorkout = async (accountId, workoutId) => {
    const workout = await Workout.findOne({ _id: workoutId, account: accountId }).lean();
    if (!workout) throw new ApiError(404, 'Workout not found');
    return workout;
};

const updateWorkout = async (accountId, workoutId, input) => {
    const workout = await Workout.findOne({ _id: workoutId, account: accountId });
    if (!workout) throw new ApiError(404, 'Workout not found');

    const merged = workout.toObject();
    Object.assign(merged, input);
    if (input.exercises === null) delete merged.exercises;
    if (input.cardio === null) delete merged.cardio;
    if (input.cardio) merged.cardio = { ...(merged.cardio || {}), ...input.cardio };
    assertSections(merged);

    if (merged.cardio && input.cardio?.avgPaceSecPerKm === undefined && (input.cardio?.distanceKm !== undefined || input.durationMinutes !== undefined)) {
        merged.cardio.avgPaceSecPerKm = merged.cardio.distanceKm > 0
            ? Math.round(merged.durationMinutes * 60 / merged.cardio.distanceKm)
            : undefined;
    }

    for (const [field, value] of Object.entries(input)) {
        workout[field] = field === 'cardio' ? merged.cardio : field === 'exercises' && value === null ? undefined : value;
    }
    if (merged.cardio && input.cardio?.avgPaceSecPerKm === undefined && (input.cardio?.distanceKm !== undefined || input.durationMinutes !== undefined)) {
        workout.cardio = merged.cardio;
    }
    workout.totals = calculateTotals(workout.exercises);
    await workout.save();
    return workout;
};

const deleteWorkout = async (accountId, workoutId) => {
    const result = await Workout.deleteOne({ _id: workoutId, account: accountId });
    if (!result.deletedCount) throw new ApiError(404, 'Workout not found');
};

const strengthRecords = async (accountId, exercise) => {
    const pipeline = [
        { $match: { account: new mongoose.Types.ObjectId(accountId), exercises: { $exists: true, $ne: [] } } },
        { $unwind: '$exercises' },
        { $set: { exerciseName: { $trim: { input: '$exercises.name' } }, exerciseKey: { $toLower: { $trim: { input: '$exercises.name' } } } } },
        ...(exercise ? [{ $match: { exerciseKey: exercise.trim().toLowerCase() } }] : []),
        { $unwind: '$exercises.sets' },
        { $match: { 'exercises.sets.isWarmup': { $ne: true } } },
        { $project: {
            exerciseName: 1,
            exerciseKey: 1,
            workoutId: '$_id',
            date: '$startedAt',
            reps: '$exercises.sets.reps',
            weightKg: '$exercises.sets.weightKg',
            setVolume: { $multiply: ['$exercises.sets.reps', '$exercises.sets.weightKg'] },
            epley: { $multiply: ['$exercises.sets.weightKg', { $add: [1, { $divide: ['$exercises.sets.reps', 30] }] }] },
        } },
        { $facet: {
            heaviest: [
                { $match: { reps: { $gt: 0 } } },
                { $sort: { weightKg: -1, date: 1, workoutId: 1, reps: -1 } },
                { $group: { _id: '$exerciseKey', name: { $first: '$exerciseName' }, weightKg: { $first: '$weightKg' }, reps: { $first: '$reps' }, workoutId: { $first: '$workoutId' }, date: { $first: '$date' } } },
            ],
            mostReps: [
                { $sort: { reps: -1, date: 1, workoutId: 1, weightKg: -1 } },
                { $group: { _id: '$exerciseKey', name: { $first: '$exerciseName' }, reps: { $first: '$reps' }, weightKg: { $first: '$weightKg' }, workoutId: { $first: '$workoutId' }, date: { $first: '$date' } } },
            ],
            oneRepMax: [
                { $match: { reps: { $gt: 0 }, weightKg: { $gt: 0 } } },
                { $sort: { epley: -1, date: 1, workoutId: 1, weightKg: -1, reps: -1 } },
                { $group: { _id: '$exerciseKey', name: { $first: '$exerciseName' }, estimatedOneRepMaxKg: { $first: '$epley' }, reps: { $first: '$reps' }, weightKg: { $first: '$weightKg' }, workoutId: { $first: '$workoutId' }, date: { $first: '$date' } } },
            ],
            volume: [
                { $group: { _id: { exerciseKey: '$exerciseKey', workoutId: '$workoutId' }, name: { $first: '$exerciseName' }, date: { $first: '$date' }, volumeKg: { $sum: '$setVolume' } } },
                { $sort: { volumeKg: -1, date: 1, '_id.workoutId': 1 } },
                { $group: { _id: '$_id.exerciseKey', name: { $first: '$name' }, volumeKg: { $first: '$volumeKg' }, workoutId: { $first: '$_id.workoutId' }, date: { $first: '$date' } } },
            ],
        } },
    ];
    const [result = { heaviest: [], mostReps: [], oneRepMax: [], volume: [] }] = await Workout.aggregate(pipeline);
    const records = new Map();
    for (const category of ['heaviest', 'mostReps', 'oneRepMax', 'volume']) {
        for (const record of result[category]) {
            const entry = records.get(record._id) || { exercise: record.name };
            entry[category] = { ...record };
            delete entry[category]._id;
            delete entry[category].name;
            records.set(record._id, entry);
        }
    }
    return [...records.values()].sort((left, right) => left.exercise.localeCompare(right.exercise));
};

const cardioRecords = async (accountId) => {
    const pipeline = [
        { $match: { account: new mongoose.Types.ObjectId(accountId), type: { $in: cardioTypes } } },
        { $project: { type: 1, startedAt: 1, durationMinutes: 1, cardio: 1 } },
        { $facet: {
            longestDistance: [
                { $match: { 'cardio.distanceKm': { $gt: 0 } } },
                { $sort: { 'cardio.distanceKm': -1, startedAt: 1, _id: 1 } },
                { $group: { _id: '$type', distanceKm: { $first: '$cardio.distanceKm' }, workoutId: { $first: '$_id' }, date: { $first: '$startedAt' } } },
            ],
            fastestPace: [
                { $match: { 'cardio.distanceKm': { $gte: 1 }, 'cardio.avgPaceSecPerKm': { $gt: 0 } } },
                { $sort: { 'cardio.avgPaceSecPerKm': 1, startedAt: 1, _id: 1 } },
                { $group: { _id: '$type', avgPaceSecPerKm: { $first: '$cardio.avgPaceSecPerKm' }, distanceKm: { $first: '$cardio.distanceKm' }, workoutId: { $first: '$_id' }, date: { $first: '$startedAt' } } },
            ],
            longestDuration: [
                { $match: { cardio: { $exists: true } } },
                { $sort: { durationMinutes: -1, startedAt: 1, _id: 1 } },
                { $group: { _id: '$type', durationMinutes: { $first: '$durationMinutes' }, workoutId: { $first: '$_id' }, date: { $first: '$startedAt' } } },
            ],
        } },
    ];
    const [result = { longestDistance: [], fastestPace: [], longestDuration: [] }] = await Workout.aggregate(pipeline);
    const records = new Map();
    for (const category of ['longestDistance', 'fastestPace', 'longestDuration']) {
        for (const record of result[category]) {
            const entry = records.get(record._id) || { type: record._id };
            entry[category] = { ...record };
            delete entry[category]._id;
            records.set(record._id, entry);
        }
    }
    return [...records.values()].sort((left, right) => left.type.localeCompare(right.type));
};

const getRecords = async (accountId, exercise) => ({
    strength: await strengthRecords(accountId, exercise),
    cardio: await cardioRecords(accountId),
});

const getSummary = async (accountId, query) => {
    const account = await mongoose.model('Account').findById(accountId).select('timezone').lean();
    const timezone = account?.timezone || 'UTC';
    const to = query.to || new Date();
    const from = query.from || new Date(to.getTime() - 30 * 24 * 60 * 60 * 1000);
    const [summary = { workoutCount: 0, totalDurationMinutes: 0, totalCalories: 0, totalDistanceKm: 0, totalStrengthVolumeKg: 0, byType: [], byDay: [] }] = await Workout.aggregate([
        { $match: { account: new mongoose.Types.ObjectId(accountId), startedAt: { $gte: from, $lte: to } } },
        { $facet: {
            totals: [
                { $group: { _id: null, workoutCount: { $sum: 1 }, totalDurationMinutes: { $sum: '$durationMinutes' }, totalCalories: { $sum: { $ifNull: ['$caloriesBurned', 0] } }, totalDistanceKm: { $sum: { $ifNull: ['$cardio.distanceKm', 0] } }, totalStrengthVolumeKg: { $sum: { $cond: [{ $eq: ['$type', 'strength'] }, { $ifNull: ['$totals.totalVolumeKg', 0] }, 0] } } } },
                { $project: { _id: 0 } },
            ],
            byType: [
                { $group: { _id: '$type', workoutCount: { $sum: 1 }, totalDurationMinutes: { $sum: '$durationMinutes' }, totalCalories: { $sum: { $ifNull: ['$caloriesBurned', 0] } }, totalDistanceKm: { $sum: { $ifNull: ['$cardio.distanceKm', 0] } }, totalStrengthVolumeKg: { $sum: { $cond: [{ $eq: ['$type', 'strength'] }, { $ifNull: ['$totals.totalVolumeKg', 0] }, 0] } } } },
                { $sort: { _id: 1 } },
            ],
            byDay: [
                { $group: { _id: { $dateToString: { date: '$startedAt', format: '%Y-%m-%d', timezone } }, workoutCount: { $sum: 1 } } },
                { $sort: { _id: 1 } },
            ],
        } },
        { $project: { totals: { $ifNull: [{ $arrayElemAt: ['$totals', 0] }, { workoutCount: 0, totalDurationMinutes: 0, totalCalories: 0, totalDistanceKm: 0, totalStrengthVolumeKg: 0 }] }, byType: 1, byDay: 1 } },
    ]);
    return {
        from,
        to,
        ...summary.totals,
        byType: summary.byType.map(({ _id, ...entry }) => ({ type: _id, ...entry })),
        byDay: summary.byDay.map(({ _id, ...entry }) => ({ date: _id, ...entry })),
    };
};

const deleteAccountWorkouts = async (accountId) => Workout.deleteMany({ account: accountId });

export { createWorkout, listWorkouts, getWorkout, updateWorkout, deleteWorkout, getRecords, getSummary, deleteAccountWorkouts };