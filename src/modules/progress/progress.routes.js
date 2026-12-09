import { Router } from 'express';
import asyncHandler from '../../utils/asyncHandler.js';
import protect from '../account/account.middleware.js';
import * as controller from './progress.controller.js';
import { seenSchema, seriesQuerySchema, summaryQuerySchema, validateBody, validateQuery } from './progress.validators.js';

const router = Router();
router.use(protect);
router.get('/streaks', asyncHandler(controller.getStreaks));
router.get('/summary', validateQuery(summaryQuerySchema), asyncHandler(controller.getSummary));
router.get('/series', validateQuery(seriesQuerySchema), asyncHandler(controller.getSeries));
router.get('/achievements', asyncHandler(controller.getAchievements));
router.post('/achievements/seen', validateBody(seenSchema), asyncHandler(controller.markAchievementsSeen));
router.get('/dashboard', asyncHandler(controller.getDashboard));

export default router;
