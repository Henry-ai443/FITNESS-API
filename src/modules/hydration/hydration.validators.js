import { z } from 'zod';
import ApiError from '../../utils/ApiError.js';

const timeString = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Time must be in HH:mm format');
const beverageEnum = z.enum(['water', 'tea', 'coffee', 'juice', 'sports_drink', 'milk', 'other']);
const isoDateString = z.string().refine((value) => !Number.isNaN(new Date(value).getTime()), 'Date must be a valid ISO date string');

const reminderSchema = z.object({
    enabled: z.boolean().optional(),
    intervalMinutes: z.number().int().min(30).max(480).optional(),
    startTime: timeString.optional(),
    endTime: timeString.optional(),
}).strict().refine((value) => {
    if (value.startTime === undefined || value.endTime === undefined) return true;
    const [startHour, startMinute] = value.startTime.split(':').map(Number);
    const [endHour, endMinute] = value.endTime.split(':').map(Number);
    return (endHour * 60 + endMinute) > (startHour * 60 + startMinute);
}, { message: 'endTime must be later than startTime', path: ['endTime'] });

export const createWaterLogSchema = z.object({
    amountMl: z.number().int().min(1).max(5000),
    beverage: beverageEnum.default('water'),
    loggedAt: z.coerce.date().optional(),
}).strict();

export const updateWaterLogSchema = z.object({
    amountMl: z.number().int().min(1).max(5000).optional(),
    beverage: beverageEnum.optional(),
    loggedAt: z.coerce.date().optional(),
}).strict().refine((value) => Object.keys(value).length > 0, 'At least one water log field is required');

export const listWaterLogsSchema = z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    from: isoDateString.optional().transform((value) => value ? new Date(value) : undefined),
    to: isoDateString.optional().transform((value) => value ? new Date(value) : undefined),
    beverage: beverageEnum.optional(),
}).strict().refine((query) => !query.from || !query.to || query.from <= query.to, { path: ['to'], message: 'to must be on or after from' });

export const settingsSchema = z.object({
    dailyTargetMl: z.number().int().min(500).max(10000).nullable().optional(),
    quickAddAmountsMl: z.array(z.number().int().min(50).max(2000)).min(1).max(6).optional(),
    reminder: reminderSchema.optional(),
}).strict();

export const dailyQuerySchema = z.object({
    from: isoDateString.optional().transform((value) => value ? new Date(value) : undefined),
    to: isoDateString.optional().transform((value) => value ? new Date(value) : undefined),
}).strict().refine((query) => !query.from || !query.to || query.from <= query.to, { path: ['to'], message: 'to must be on or after from' });

export const hydrationIdSchema = z.object({ id: z.string().regex(/^[a-f\d]{24}$/i, 'id must be a valid ObjectId') }).strict();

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
