import * as hydrationService from './hydration.service.js';

const respond = (res, message, data, status = 200) => res.status(status).json({ success: true, message, data });

const createLog = async (req, res) => respond(res, 'Water log created successfully', await hydrationService.createLog(req.account.id, req.validatedBody), 201);
const listLogs = async (req, res) => respond(res, 'Water logs retrieved successfully', await hydrationService.listLogs(req.account.id, req.validatedQuery));
const getLog = async (req, res) => respond(res, 'Water log retrieved successfully', await hydrationService.getLog(req.account.id, req.validatedParams.id));
const updateLog = async (req, res) => respond(res, 'Water log updated successfully', await hydrationService.updateLog(req.account.id, req.validatedParams.id, req.validatedBody));
const deleteLog = async (req, res) => {
    await hydrationService.deleteLog(req.account.id, req.validatedParams.id);
    respond(res, 'Water log deleted successfully', null);
};
const getSettings = async (req, res) => respond(res, 'Hydration settings retrieved successfully', await hydrationService.getSettings(req.account.id));
const updateSettings = async (req, res) => respond(res, 'Hydration settings updated successfully', await hydrationService.updateSettings(req.account.id, req.validatedBody));
const getToday = async (req, res) => respond(res, 'Today hydration progress retrieved successfully', await hydrationService.getToday(req.account.id));
const getDailyHistory = async (req, res) => respond(res, 'Daily hydration history retrieved successfully', await hydrationService.getDailyHistory(req.account.id, req.validatedQuery));

export { createLog, listLogs, getLog, updateLog, deleteLog, getSettings, updateSettings, getToday, getDailyHistory };
