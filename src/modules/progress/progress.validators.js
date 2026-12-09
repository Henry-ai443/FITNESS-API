import { z } from 'zod';
import ApiError from '../../utils/ApiError.js';
import { isValidDateString } from '../../utils/dates.js';

const dateSchema = z.string().refine(isValidDateString, 'date must be a real YYYY-MM-DD calendar date');

export const summaryQuerySchema = z.object({ period: z.enum(['week', 'month']), date: dateSchema.optional() }).strict();
export const seriesQuerySchema = z.object({
    metric: z.enum(['steps', 'water', 'weight', 'workout_minutes', 'calories', 'distance']),
    from: dateSchema.optional(),
    to: dateSchema.optional(),
    bucket: z.enum(['day', 'week', 'month']).optional(),
}).strict().refine((q) => !q.from || !q.to || q.from <= q.to, { path: ['to'], message: 'to must be on or after from' });
export const seenSchema = z.union([
    z.object({ keys: z.array(z.string().min(1)).min(1).max(100) }).strict(),
    z.object({ all: z.literal(true) }).strict(),
]);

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
