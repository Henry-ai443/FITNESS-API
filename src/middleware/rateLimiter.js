import { rateLimit } from 'express-rate-limit';

const createRateLimiter = (limit) => rateLimit({
    windowMs: 15 * 60 * 1000,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { success: false, message: 'Too many requests. Please try again later.', errors: [] },
});

const configuredAuthLimit = Number.parseInt(process.env.AUTH_RATE_LIMIT_MAX || '', 10);
const defaultAuthLimit = process.env.NODE_ENV === 'test' ? 1000 : 10;
const authLimit = Number.isInteger(configuredAuthLimit) && configuredAuthLimit > 0 ? configuredAuthLimit : defaultAuthLimit;
const rateLimiter = createRateLimiter(authLimit);

export { createRateLimiter };
export default rateLimiter;