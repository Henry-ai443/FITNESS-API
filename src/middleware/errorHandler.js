import ApiError from '../utils/ApiError.js';

export const notFoundHandler = (req, res, next) => {
    next(new ApiError(404, `Route not found: ${req.method} ${req.originalUrl}`));
};

const errorHandler = (error, req, res, next) => {
    if (res.headersSent) return next(error);

    let statusCode = error.statusCode || 500;
    let message = error.message || 'Internal server error';
    let errors = error.errors || [];

    if (error.name === 'MulterError') {
        statusCode = 400;
        message = error.code === 'LIMIT_FILE_SIZE' ? 'Image files must be 5MB or smaller' : 'Invalid photo upload';
    } else if (error.message === 'Origin is not allowed by CORS') {
        statusCode = 403;
        message = 'Origin is not allowed by CORS';
    } else if (error.name === 'ValidationError') {
        statusCode = 400;
        message = 'Validation failed';
        errors = Object.values(error.errors).map(({ path, message: detail }) => ({ path, message: detail }));
    } else if (error.code === 11000) {
        statusCode = 409;
        message = 'An account with this email already exists';
        errors = [{ path: Object.keys(error.keyPattern || {})[0] || 'email', message }];
    } else if (error.name === 'TokenExpiredError') {
        statusCode = 401;
        message = 'Authentication token expired';
    } else if (error.name === 'JsonWebTokenError' || error.name === 'NotBeforeError') {
        statusCode = 401;
        message = 'Invalid authentication token';
    }

    if (statusCode >= 500) console.error(error);
    res.status(statusCode).json({ success: false, message, errors });
};

export default errorHandler;