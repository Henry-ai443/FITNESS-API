import { z } from 'zod';
import ApiError from '../../utils/ApiError.js';
import { isValidDateString } from '../../utils/dates.js';

const dateSchema = z.string().refine(isValidDateString, 'date must be a real YYYY-MM-DD calendar date');

export const goalCreateSchema = z.object({
    type: z.enum(['weight_target', 'workouts_per_week', 'weekly_distance_km']),
    title: z.string().trim().min(1).max(100).optional(),
    targetWeightKg: z.number().min(20).max(500).optional(),
    targetDate: dateSchema.optional(),
    targetPerWeek: z.number().int().min(1).max(21).optional(),
    targetKmPerWeek: z.number().min(0.5).max(1000).optional(),
}).strict().superRefine((value, ctx) => {
    if (value.type === 'weight_target' && value.targetWeightKg === undefined) ctx.addIssue({ code: 'custom', path: ['targetWeightKg'], message: 'targetWeightKg is required for weight_target' });
    if (value.type === 'workouts_per_week' && value.targetPerWeek === undefined) ctx.addIssue({ code: 'custom', path: ['targetPerWeek'], message: 'targetPerWeek is required for workouts_per_week' });
    if (value.type === 'weekly_distance_km' && value.targetKmPerWeek === undefined) ctx.addIssue({ code: 'custom', path: ['targetKmPerWeek'], message: 'targetKmPerWeek is required for weekly_distance_km' });
});

export const goalPatchSchema = z.object({
    title: z.string().trim().min(1).max(100).optional(),
    targetWeightKg: z.number().min(20).max(500).optional(),
    targetDate: dateSchema.optional().nullable(),
    targetPerWeek: z.number().int().min(1).max(21).optional(),
    targetKmPerWeek: z.number().min(0.5).max(1000).optional(),
    status: z.literal('abandoned').optional(),
}).strict().refine((value) => Object.keys(value).length > 0, 'At least one goal field is required');

export const goalListSchema = z.object({ status: z.enum(['active', 'achieved', 'abandoned', 'expired']).optional() }).strict();
export const goalIdSchema = z.object({ id: z.string().regex(/^[a-f\d]{24}$/i, 'id must be a valid ObjectId') }).strict();
export const goalSettingsPatchSchema = z.object({ weekStartsOn: z.enum(['monday', 'sunday']) }).strict();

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
export const validateParams = (schema) => validateWith(schema, 'params', 'validatedParams');
export const validateQuery = (schema) => validateWith(schema, 'query', 'validatedQuery');
