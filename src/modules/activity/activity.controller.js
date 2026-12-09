import * as activityService from './activity.service.js';

const respond = (res, message, data, status = 200) => res.status(status).json({ success: true, message, data });

const upsertDaily = async (req, res) => respond(res, 'Daily activity synchronized successfully', await activityService.upsertDaily(req.account.id, req.validatedParams.date, req.validatedBody));
const getDaily = async (req, res) => respond(res, 'Daily activity retrieved successfully', await activityService.getDaily(req.account.id, req.validatedParams.date));
const deleteDaily = async (req, res) => {
    await activityService.deleteDaily(req.account.id, req.validatedParams.date);
    respond(res, 'Daily activity deleted successfully', null);
};
const syncDays = async (req, res) => respond(res, 'Activity sync completed', await activityService.syncDays(req.account.id, req.validatedBody.days));
const getToday = async (req, res) => respond(res, 'Today activity retrieved successfully', await activityService.getToday(req.account.id));
const getHistory = async (req, res) => respond(res, 'Activity history retrieved successfully', await activityService.getHistory(req.account.id, req.validatedQuery));
const getSettings = async (req, res) => respond(res, 'Activity settings retrieved successfully', await activityService.getSettings(req.account.id));
const patchSettings = async (req, res) => respond(res, 'Activity settings updated successfully', await activityService.patchSettings(req.account.id, req.validatedBody));

export { upsertDaily, getDaily, deleteDaily, syncDays, getToday, getHistory, getSettings, patchSettings };
