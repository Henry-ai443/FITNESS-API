import { Router } from 'express';
import asyncHandler from '../../utils/asyncHandler.js';
import protect from '../account/account.middleware.js';
import * as controller from './activity.controller.js';
import {
    activityDateParamsSchema,
    dailyActivitySchema,
    dailyQuerySchema,
    settingsPatchSchema,
    syncBodySchema,
    validateBody,
    validateParams,
    validateQuery,
} from './activity.validators.js';

const router = Router();

router.put('/daily/:date', validateParams(activityDateParamsSchema), protect, validateBody(dailyActivitySchema), asyncHandler(controller.upsertDaily));
router.get('/daily/:date', validateParams(activityDateParamsSchema), protect, asyncHandler(controller.getDaily));
router.delete('/daily/:date', validateParams(activityDateParamsSchema), protect, asyncHandler(controller.deleteDaily));
router.use(protect);
router.post('/sync', validateBody(syncBodySchema), asyncHandler(controller.syncDays));
router.get('/today', asyncHandler(controller.getToday));
router.get('/daily', validateQuery(dailyQuerySchema), asyncHandler(controller.getHistory));
router.get('/settings', asyncHandler(controller.getSettings));
router.patch('/settings', validateBody(settingsPatchSchema), asyncHandler(controller.patchSettings));

export default router;
