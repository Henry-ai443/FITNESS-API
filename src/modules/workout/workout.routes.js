import { Router } from 'express';
import asyncHandler from '../../utils/asyncHandler.js';
import protect from '../account/account.middleware.js';
import * as controller from './workout.controller.js';
import {
    createWorkoutSchema,
    listWorkoutsSchema,
    recordsQuerySchema,
    summaryQuerySchema,
    updateWorkoutSchema,
    workoutIdSchema,
    validateBody,
    validateParams,
    validateQuery,
} from './workout.validators.js';

const router = Router();

router.use(protect);
router.post('/', validateBody(createWorkoutSchema), asyncHandler(controller.createWorkout));
router.get('/', validateQuery(listWorkoutsSchema), asyncHandler(controller.listWorkouts));
router.get('/records', validateQuery(recordsQuerySchema), asyncHandler(controller.getRecords));
router.get('/summary', validateQuery(summaryQuerySchema), asyncHandler(controller.getSummary));
router.get('/:id', validateParams(workoutIdSchema), asyncHandler(controller.getWorkout));
router.patch('/:id', validateParams(workoutIdSchema), validateBody(updateWorkoutSchema), asyncHandler(controller.updateWorkout));
router.delete('/:id', validateParams(workoutIdSchema), asyncHandler(controller.deleteWorkout));

export default router;