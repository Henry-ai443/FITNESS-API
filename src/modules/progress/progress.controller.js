import * as progressService from './progress.service.js';

const respond = (res, message, data, status = 200) => res.status(status).json({ success: true, message, data });

const getStreaks = async (req, res) => respond(res, 'Progress streaks retrieved successfully', await progressService.getStreaks(req.account.id));
const getSummary = async (req, res) => respond(res, 'Progress summary retrieved successfully', await progressService.getSummary(req.account.id, req.validatedQuery));
const getSeries = async (req, res) => respond(res, 'Progress series retrieved successfully', await progressService.getSeries(req.account.id, req.validatedQuery));
const getAchievements = async (req, res) => respond(res, 'Achievements retrieved successfully', await progressService.getAchievements(req.account.id));
const markAchievementsSeen = async (req, res) => respond(res, 'Achievements marked as seen', await progressService.markAchievementsSeen(req.account.id, req.validatedBody));
const getDashboard = async (req, res) => respond(res, 'Progress dashboard retrieved successfully', await progressService.getDashboard(req.account.id));

export { getStreaks, getSummary, getSeries, getAchievements, markAchievementsSeen, getDashboard };
