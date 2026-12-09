import { z } from 'zod';
import ApiError from '../../utils/ApiError.js';
import { isRealCalendarDate } from './activity.model.js';

const dateSchema = z.string().refine(isRealCalendarDate, 'date must be a real YYYY-MM-DD calendar date');
const sourceSchema = z.enum(['manual', 'phone', 'health_connect', 'apple_health', 'wearable']).optional();
const activityFields = {
    steps: z.number().int().min(0).max(200000),
    distanceKm: z.number().min(0).max(500).optional(),
    activeMinutes: z.number().int().min(0).max(1440).optional(),
    caloriesBurned: z.number().min(0).max(20000).optional(),
    source: sourceSchema,
};

export const activityDateParamsSchema = z.object({ date: dateSchema }).strict();
export const dailyActivitySchema = z.object(activityFields).strict();
export const syncDaySchema = z.object({ date: dateSchema, ...activityFields }).strict();
export const syncBodySchema = z.object({ days: z.array(z.unknown()).min(1).max(31) }).strict();
export const settingsPatchSchema = z.object({
    dailyStepGoal: z.number().int().min(1000).max(100000).optional(),
    dailyActiveMinutesGoal: z.number().int().min(5).max(1440).optional(),
}).strict().refine((value) => Object.keys(value).length > 0, 'At least one activity setting is required');

export const dailyQuerySchema = z.object({ from: dateSchema.optional(), to: dateSchema.optional() }).strict()
    .refine((query) => !query.from || !query.to || query.from <= query.to, {
        path: ['to'],
        message: 'to must be on or after from',
    });

export const validateBody = (schema) => (req, res, next) => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
        const errors = result.error.issues.map(({ path, message }) => ({ path: path.join('.'), message }));
        return next(new ApiError(400, 'Validation failed', errors));
    }
    req.validatedBody = result.data;
    next();
};

export const validateParams = (schema) => (req, res, next) => {
    const result = schema.safeParse(req.params);
    if (!result.success) {
        const errors = result.error.issues.map(({ path, message }) => ({ path: path.join('.'), message }));
        return next(new ApiError(400, 'Validation failed', errors));
    }
    req.validatedParams = result.data;
    next();
};

export const validateQuery = (schema) => (req, res, next) => {
    const result = schema.safeParse(req.query);
    if (!result.success) {
        const errors = result.error.issues.map(({ path, message }) => ({ path: path.join('.'), message }));
        return next(new ApiError(400, 'Validation failed', errors));
    }
    req.validatedQuery = result.data;
    next();
};