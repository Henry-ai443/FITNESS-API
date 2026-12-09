import { Router } from 'express';
import asyncHandler from '../../utils/asyncHandler.js';
import protect from '../account/account.middleware.js';
import * as controller from './hydration.controller.js';
import {
    createWaterLogSchema,
    dailyQuerySchema,
    hydrationIdSchema,
    listWaterLogsSchema,
    settingsSchema,
    updateWaterLogSchema,
    validateBody,
    validateParams,
    validateQuery,
} from './hydration.validators.js';

const router = Router();

router.use(protect);
router.post('/logs', validateBody(createWaterLogSchema), asyncHandler(controller.createLog));
router.get('/logs', validateQuery(listWaterLogsSchema), asyncHandler(controller.listLogs));
router.get('/logs/:id', validateParams(hydrationIdSchema), asyncHandler(controller.getLog));
router.patch('/logs/:id', validateParams(hydrationIdSchema), validateBody(updateWaterLogSchema), asyncHandler(controller.updateLog));
router.delete('/logs/:id', validateParams(hydrationIdSchema), asyncHandler(controller.deleteLog));
router.get('/settings', asyncHandler(controller.getSettings));
router.patch('/settings', validateBody(settingsSchema), asyncHandler(controller.updateSettings));
router.get('/today', asyncHandler(controller.getToday));
router.get('/daily', validateQuery(dailyQuerySchema), asyncHandler(controller.getDailyHistory));

export default router;
