import { Router } from 'express';
import asyncHandler from '../../utils/asyncHandler.js';
import protect from '../account/account.middleware.js';
import uploadPhoto from '../../middleware/upload.js';
import * as controller from './measurement.controller.js';
import {
    createMeasurementSchema,
    createPhotoSchema,
    listMeasurementsSchema,
    listPhotosSchema,
    measurementIdSchema,
    updateMeasurementSchema,
    validateBody,
    validateParams,
    validateQuery,
    weightTrendQuerySchema,
} from './measurement.validators.js';

const router = Router();

router.use(protect);

router.post('/photos', uploadPhoto, validateBody(createPhotoSchema), asyncHandler(controller.createProgressPhoto));
router.get('/photos', validateQuery(listPhotosSchema), asyncHandler(controller.listProgressPhotos));
router.get('/photos/:id/image', validateParams(measurementIdSchema), asyncHandler(controller.getProgressPhotoImage));
router.delete('/photos/:id', validateParams(measurementIdSchema), asyncHandler(controller.deleteProgressPhoto));

router.post('/', validateBody(createMeasurementSchema), asyncHandler(controller.createMeasurement));
router.get('/', validateQuery(listMeasurementsSchema), asyncHandler(controller.listMeasurements));
router.get('/latest', asyncHandler(controller.getLatestMeasurement));
router.get('/weight/trend', validateQuery(weightTrendQuerySchema), asyncHandler(controller.getWeightTrend));
router.get('/:id', validateParams(measurementIdSchema), asyncHandler(controller.getMeasurement));
router.patch('/:id', validateParams(measurementIdSchema), validateBody(updateMeasurementSchema), asyncHandler(controller.updateMeasurement));
router.delete('/:id', validateParams(measurementIdSchema), asyncHandler(controller.deleteMeasurement));

export default router;
