import { z } from 'zod';
import ApiError from '../../utils/ApiError.js';

const gender = z.enum(['male', 'female', 'other', 'prefer_not_to_say']);
const fitnessGoal = z.enum(['lose_weight', 'build_muscle', 'stay_fit', 'improve_endurance', 'other']);
const experienceLevel = z.enum(['beginner', 'intermediate', 'advanced']);
const units = z.object({ weight: z.enum(['kg', 'lb']).optional(), distance: z.enum(['km', 'mi']).optional() }).strict();
const profileFields = {
    age: z.number().int().min(1).max(120).optional(),
    dateOfBirth: z.coerce.date().optional(),
    gender: gender.optional(),
    heightCm: z.number().min(1).max(300).optional(),
    weightKg: z.number().min(1).max(700).optional(),
    fitnessGoal: fitnessGoal.optional(),
    experienceLevel: experienceLevel.optional(),
    units: units.optional(),
};

const timezoneSchema = z.string().trim().min(1).default('UTC').refine((value) => {
    try {
        new Intl.DateTimeFormat(undefined, { timeZone: value });
        return true;
    } catch (error) {
        return false;
    }
}, 'timezone must be a valid IANA time zone name');

export const registerSchema = z.object({
    name: z.string().trim().min(1).max(100),
    email: z.string().trim().email().max(254),
    password: z.string().min(8).max(128),
    timezone: timezoneSchema.optional(),
    ...profileFields,
}).strict();

export const loginSchema = z.object({
    email: z.string().trim().email(),
    password: z.string().min(1),
}).strict();

export const profileSchema = z.object({
    name: z.string().trim().min(1).max(100).optional(),
    timezone: timezoneSchema.optional(),
    ...profileFields,
}).strict().refine((value) => Object.keys(value).length > 0, 'At least one profile field is required');

export const changeEmailSchema = z.object({
    email: z.string().trim().email().max(254),
    currentPassword: z.string().min(1),
}).strict();

export const changePasswordSchema = z.object({
    currentPassword: z.string().min(1),
    newPassword: z.string().min(8).max(128),
}).strict();

export const passwordSchema = z.object({ password: z.string().min(8).max(128) }).strict();
export const emailSchema = z.object({ email: z.string().trim().email().max(254) }).strict();
export const deleteAccountSchema = z.object({ currentPassword: z.string().min(1) }).strict();

export const validate = (schema) => (req, res, next) => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
        const errors = result.error.issues.map(({ path, message }) => ({ path: path.join('.'), message }));
        return next(new ApiError(400, 'Validation failed', errors));
    }
    req.validatedBody = result.data;
    next();
};