import { z } from 'zod';
import ApiError from '../../utils/ApiError.js';

const isoDateString = z.string().refine((value) => !Number.isNaN(new Date(value).getTime()), 'Date must be a valid ISO date string');
const optionalNumber = (min, max) => z.coerce.number().finite().min(min).max(max).optional();

const measurementFields = {
    measuredAt: z.coerce.date().optional(),
    weightKg: optionalNumber(20, 500),
    bodyFatPercent: optionalNumber(2, 70),
    neckCm: optionalNumber(5, 300),
    shouldersCm: optionalNumber(5, 300),
    chestCm: optionalNumber(5, 300),
    waistCm: optionalNumber(5, 300),
    hipsCm: optionalNumber(5, 300),
    leftBicepCm: optionalNumber(5, 300),
    rightBicepCm: optionalNumber(5, 300),
    leftThighCm: optionalNumber(5, 300),
    rightThighCm: optionalNumber(5, 300),
    leftCalfCm: optionalNumber(5, 300),
    rightCalfCm: optionalNumber(5, 300),
    notes: z.string().trim().max(500).optional(),
};

const hasAnyMeasurementValue = (data) => Object.entries(measurementFields).some(([key, schema]) => {
    const value = data[key];
    if (key === 'measuredAt') return value !== undefined && value !== null;
    if (key === 'notes') return value !== undefined && value !== null && value !== '';
    return value !== undefined && value !== null;
});

export const createMeasurementSchema = z.object({
    ...measurementFields,
}).strict().refine((data) => hasAnyMeasurementValue(data), { message: 'At least one measurement value is required' });

export const updateMeasurementSchema = z.object({
    measuredAt: z.coerce.date().optional(),
    weightKg: optionalNumber(20, 500).nullable().optional(),
    bodyFatPercent: optionalNumber(2, 70).nullable().optional(),
    neckCm: optionalNumber(5, 300).nullable().optional(),
    shouldersCm: optionalNumber(5, 300).nullable().optional(),
    chestCm: optionalNumber(5, 300).nullable().optional(),
    waistCm: optionalNumber(5, 300).nullable().optional(),
    hipsCm: optionalNumber(5, 300).nullable().optional(),
    leftBicepCm: optionalNumber(5, 300).nullable().optional(),
    rightBicepCm: optionalNumber(5, 300).nullable().optional(),
    leftThighCm: optionalNumber(5, 300).nullable().optional(),
    rightThighCm: optionalNumber(5, 300).nullable().optional(),
    leftCalfCm: optionalNumber(5, 300).nullable().optional(),
    rightCalfCm: optionalNumber(5, 300).nullable().optional(),
    notes: z.string().trim().max(500).nullable().optional(),
}).strict().refine((data) => Object.keys(data).length > 0, 'At least one measurement field is required');

export const listMeasurementsSchema = z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    from: isoDateString.optional().transform((value) => value ? new Date(value) : undefined),
    to: isoDateString.optional().transform((value) => value ? new Date(value) : undefined),
}).strict().refine((query) => !query.from || !query.to || query.from <= query.to, { path: ['to'], message: 'to must be on or after from' });

export const latestMeasurementSchema = z.object({}).strict();

export const weightTrendQuerySchema = z.object({
    from: isoDateString.optional().transform((value) => value ? new Date(value) : undefined),
    to: isoDateString.optional().transform((value) => value ? new Date(value) : undefined),
}).strict().refine((query) => !query.from || !query.to || query.from <= query.to, { path: ['to'], message: 'to must be on or after from' });

export const photoAngleSchema = z.enum(['front', 'side', 'back', 'other']);

export const createPhotoSchema = z.object({
    angle: photoAngleSchema.optional().default('front'),
    takenAt: isoDateString.optional().transform((value) => value ? new Date(value) : undefined),
    note: z.string().trim().max(300).optional(),
}).strict();

export const listPhotosSchema = z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    angle: photoAngleSchema.optional(),
}).strict();

export const measurementIdSchema = z.object({ id: z.string().regex(/^[a-f\d]{24}$/i, 'id must be a valid ObjectId') }).strict();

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
