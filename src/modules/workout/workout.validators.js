import { z } from 'zod';
import ApiError from '../../utils/ApiError.js';
import { workoutTypes } from './workout.model.js';

const typeSchema = z.enum(workoutTypes);
const dateSchema = z.iso.datetime({ offset: true }).transform((value) => new Date(value));
const setSchema = z.object({
    reps: z.number().int().min(0).max(1000),
    weightKg: z.number().min(0).max(1000),
    durationSeconds: z.number().int().min(0).optional(),
    restSeconds: z.number().int().min(0).optional(),
    isWarmup: z.boolean().default(false),
}).strict();
const exerciseSchema = z.object({
    name: z.string().trim().min(1).max(100),
    order: z.number().int().min(0).optional(),
    sets: z.array(setSchema).max(50),
}).strict();
const cardioSchema = z.object({
    distanceKm: z.number().min(0).max(1000).optional(),
    avgHeartRate: z.number().int().min(30).max(250).optional(),
    maxHeartRate: z.number().int().min(30).max(250).optional(),
    elevationGainM: z.number().min(0).optional(),
    avgPaceSecPerKm: z.number().min(0).optional(),
}).strict();

const workoutFields = {
    title: z.string().trim().min(1).max(100).optional(),
    type: typeSchema,
    startedAt: dateSchema.optional(),
    durationMinutes: z.number().min(1).max(1440),
    caloriesBurned: z.number().min(0).max(20000).optional(),
    perceivedEffort: z.number().int().min(1).max(10).optional(),
    notes: z.string().max(1000).optional(),
    exercises: z.array(exerciseSchema).max(50).optional(),
    cardio: cardioSchema.optional(),
};

export const createWorkoutSchema = z.object(workoutFields).strict().superRefine((workout, context) => {
    validateSections(workout, context);
    if (workout.startedAt && workout.startedAt.getTime() > Date.now() + 24 * 60 * 60 * 1000) {
        context.addIssue({ code: 'custom', path: ['startedAt'], message: 'startedAt cannot be more than 24 hours in the future' });
    }
});

export const updateWorkoutSchema = z.object({
    title: workoutFields.title,
    type: typeSchema.optional(),
    startedAt: dateSchema.optional(),
    durationMinutes: workoutFields.durationMinutes.optional(),
    caloriesBurned: workoutFields.caloriesBurned,
    perceivedEffort: workoutFields.perceivedEffort,
    notes: workoutFields.notes,
    exercises: workoutFields.exercises.nullable(),
    cardio: workoutFields.cardio.nullable(),
}).strict().refine((workout) => Object.keys(workout).length > 0, 'At least one workout field is required').superRefine((workout, context) => {
    if (workout.startedAt && workout.startedAt.getTime() > Date.now() + 24 * 60 * 60 * 1000) {
        context.addIssue({ code: 'custom', path: ['startedAt'], message: 'startedAt cannot be more than 24 hours in the future' });
    }
});

export const listWorkoutsSchema = z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    type: typeSchema.optional(),
    from: dateSchema.optional(),
    to: dateSchema.optional(),
    search: z.string().trim().max(100).optional(),
}).strict().refine((query) => !query.from || !query.to || query.from <= query.to, { path: ['to'], message: 'to must be on or after from' });

export const recordsQuerySchema = z.object({ exercise: z.string().trim().min(1).max(100).optional() }).strict();
export const summaryQuerySchema = z.object({ from: dateSchema.optional(), to: dateSchema.optional() }).strict().refine(
    (query) => !query.from || !query.to || query.from <= query.to,
    { path: ['to'], message: 'to must be on or after from' },
);
export const workoutIdSchema = z.object({ id: z.string().regex(/^[a-f\d]{24}$/i, 'id must be a valid ObjectId') }).strict();

function validateSections(workout, context) {
    const type = workout.type;
    if (workout.exercises !== undefined && !['strength', 'hiit', 'other'].includes(type)) {
        context.addIssue({ code: 'custom', path: ['exercises'], message: 'Exercises are only allowed for strength, hiit, and other workouts' });
    }
    if (workout.cardio !== undefined && !['cardio', 'running', 'walking', 'cycling', 'swimming', 'hiit', 'other'].includes(type)) {
        context.addIssue({ code: 'custom', path: ['cardio'], message: 'Cardio data is only allowed for cardio, running, walking, cycling, swimming, hiit, and other workouts' });
    }
}

const validateWith = (schema, source, assign) => (req, res, next) => {
    const result = schema.safeParse(req[source]);
    if (!result.success) {
        const errors = result.error.issues.map(({ path, message }) => ({ path: path.join('.'), message }));
        return next(new ApiError(400, 'Validation failed', errors));
    }
    req[assign] = result.data;
    next();
};

export const validateBody = (schema) => validateWith(schema, 'body', 'validatedBody');
export const validateQuery = (schema) => validateWith(schema, 'query', 'validatedQuery');
export const validateParams = (schema) => validateWith(schema, 'params', 'validatedParams');