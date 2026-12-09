import * as goalService from './goal.service.js';

const respond = (res, message, data, status = 200) => res.status(status).json({ success: true, message, data });

const createGoal = async (req, res) => respond(res, 'Goal created successfully', await goalService.createGoal(req.account.id, req.validatedBody), 201);
const listGoals = async (req, res) => respond(res, 'Goals retrieved successfully', await goalService.listGoals(req.account.id, req.validatedQuery));
const getGoal = async (req, res) => respond(res, 'Goal retrieved successfully', await goalService.getGoal(req.account.id, req.validatedParams.id));
const patchGoal = async (req, res) => respond(res, 'Goal updated successfully', await goalService.patchGoal(req.account.id, req.validatedParams.id, req.validatedBody));
const deleteGoal = async (req, res) => {
    await goalService.deleteGoal(req.account.id, req.validatedParams.id);
    respond(res, 'Goal deleted successfully', null);
};
const getSettings = async (req, res) => respond(res, 'Goal settings retrieved successfully', await goalService.getSettings(req.account.id));
const patchSettings = async (req, res) => respond(res, 'Goal settings updated successfully', await goalService.patchSettings(req.account.id, req.validatedBody));

export { createGoal, listGoals, getGoal, patchGoal, deleteGoal, getSettings, patchSettings };
