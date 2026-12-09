import { Router } from 'express';
import asyncHandler from '../../utils/asyncHandler.js';
import protect from '../account/account.middleware.js';
import * as controller from './goal.controller.js';
import { goalCreateSchema, goalIdSchema, goalListSchema, goalPatchSchema, goalSettingsPatchSchema, validateBody, validateParams, validateQuery } from './goal.validators.js';

const router = Router();
router.use(protect);
router.post('/', validateBody(goalCreateSchema), asyncHandler(controller.createGoal));
router.get('/settings', asyncHandler(controller.getSettings));
router.patch('/settings', validateBody(goalSettingsPatchSchema), asyncHandler(controller.patchSettings));
router.get('/', validateQuery(goalListSchema), asyncHandler(controller.listGoals));
router.get('/:id', validateParams(goalIdSchema), asyncHandler(controller.getGoal));
router.patch('/:id', validateParams(goalIdSchema), validateBody(goalPatchSchema), asyncHandler(controller.patchGoal));
router.delete('/:id', validateParams(goalIdSchema), asyncHandler(controller.deleteGoal));

export default router;
