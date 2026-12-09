import express from 'express';
import cors from 'cors';
import 'dotenv/config';
import helmet from 'helmet';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import ApiError from './utils/ApiError.js';

import connectDB from './config/db.js';
import accountRoutes from './modules/account/account.routes.js';
import workoutRoutes from './modules/workout/workout.routes.js';
import measurementRoutes from './modules/measurement/measurement.routes.js';
import hydrationRoutes from './modules/hydration/hydration.routes.js';
import activityRoutes from './modules/activity/activity.routes.js';
import goalRoutes from './modules/goal/goal.routes.js';
import progressRoutes from './modules/progress/progress.routes.js';
import './modules/workout/workout.cleanup.js';
import './modules/measurement/measurement.cleanup.js';
import './modules/hydration/hydration.cleanup.js';
import './modules/activity/activity.cleanup.js';
import './modules/goal/goal.cleanup.js';
import './modules/progress/progress.cleanup.js';
import errorHandler, { notFoundHandler } from './middleware/errorHandler.js';

const app = express();

app.use(helmet());
app.use(cors({
    origin: (origin, callback) => {
        const allowedOrigins = (process.env.CLIENT_URL || '').split(',').map((value) => value.trim()).filter(Boolean);
        if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
        return callback(new ApiError(403, 'Origin is not allowed by CORS'));
    },
}));
app.use(express.json());

app.get('/', (req, res) => {
    res.send('Welcome to the Fitness Tracker API');
});
app.get('/api/health', (req, res) => {
    const connected = mongoose.connection.readyState === 1;
    res.status(connected ? 200 : 503).json({
        success: connected,
        message: connected ? 'API is healthy' : 'Database is unavailable',
        data: { database: connected ? 'connected' : 'disconnected' },
    });
});
app.use('/api/account', accountRoutes);
app.use('/api/workouts', workoutRoutes);
app.use('/api/measurements', measurementRoutes);
app.use('/api/hydration', hydrationRoutes);
app.use('/api/activity', activityRoutes);
app.use('/api/goals', goalRoutes);
app.use('/api/progress', progressRoutes);
app.use(notFoundHandler);
app.use(errorHandler);

const PORT = process.env.PORT || 5000;

const startServer = async () => {
    await connectDB();
    return app.listen(PORT, () => console.log(`Server is running on port ${PORT}`));
};

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
    startServer().catch((error) => {
        console.error('SERVER STARTUP FAILED:', error.message);
        process.exit(1);
    });
}

export { app, startServer };