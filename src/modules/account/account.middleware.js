import jwt from 'jsonwebtoken';
import Account from './account.model.js';
import ApiError from '../../utils/ApiError.js';
import asyncHandler from '../../utils/asyncHandler.js';

const protect = asyncHandler(async (req, res, next) => {
    const [scheme, token] = (req.headers.authorization || '').split(' ');
    if (scheme !== 'Bearer' || !token) throw new ApiError(401, 'Authentication required');
    if (!process.env.JWT_SECRET) throw new ApiError(500, 'JWT_SECRET is not configured');

    const payload = jwt.verify(token, process.env.JWT_SECRET);
    const account = await Account.findById(payload.sub).select('+passwordChangedAt');
    if (!account || !account.isActive) throw new ApiError(401, 'Invalid authentication token');
    if (account.passwordChangedAt && payload.iat < Math.floor(account.passwordChangedAt.getTime() / 1000)) {
        throw new ApiError(401, 'Authentication token is no longer valid');
    }
    req.account = account;
    next();
});

export default protect;