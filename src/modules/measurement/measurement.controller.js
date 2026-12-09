import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import * as measurementService from './measurement.service.js';

const respond = (res, message, data, status = 200) => res.status(status).json({ success: true, message, data });

const createMeasurement = async (req, res) => respond(res, 'Measurement created successfully', await measurementService.createMeasurement(req.account.id, req.validatedBody), 201);
const listMeasurements = async (req, res) => respond(res, 'Measurements retrieved successfully', await measurementService.listMeasurements(req.account.id, req.validatedQuery));
const getMeasurement = async (req, res) => respond(res, 'Measurement retrieved successfully', await measurementService.getMeasurement(req.account.id, req.validatedParams.id));
const updateMeasurement = async (req, res) => respond(res, 'Measurement updated successfully', await measurementService.updateMeasurement(req.account.id, req.validatedParams.id, req.validatedBody));
const deleteMeasurement = async (req, res) => {
    await measurementService.deleteMeasurement(req.account.id, req.validatedParams.id);
    respond(res, 'Measurement deleted successfully', null);
};
const getLatestMeasurement = async (req, res) => respond(res, 'Latest measurement snapshot retrieved successfully', await measurementService.getLatestMeasurement(req.account.id));
const getWeightTrend = async (req, res) => respond(res, 'Weight trend retrieved successfully', await measurementService.getWeightTrend(req.account.id, req.validatedQuery));
const createProgressPhoto = async (req, res) => respond(res, 'Progress photo uploaded successfully', await measurementService.createProgressPhoto(req.account.id, req.file, req.validatedBody), 201);
const listProgressPhotos = async (req, res) => respond(res, 'Progress photos retrieved successfully', await measurementService.listProgressPhotos(req.account.id, req.validatedQuery));
const getProgressPhotoImage = async (req, res) => {
    const image = await measurementService.getProgressPhotoImage(req.account.id, req.validatedParams.id);
    res.setHeader('Content-Type', image.contentType);
    res.setHeader('Cache-Control', 'private, max-age=300');
    await pipeline(Readable.fromWeb(image.stream), res);
};
const deleteProgressPhoto = async (req, res) => {
    await measurementService.deleteProgressPhoto(req.account.id, req.validatedParams.id);
    respond(res, 'Progress photo deleted successfully', null);
};

export {
    createMeasurement,
    listMeasurements,
    getMeasurement,
    updateMeasurement,
    deleteMeasurement,
    getLatestMeasurement,
    getWeightTrend,
    createProgressPhoto,
    listProgressPhotos,
    getProgressPhotoImage,
    deleteProgressPhoto,
};
