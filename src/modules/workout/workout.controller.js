import * as workoutService from './workout.service.js';

const respond = (res, message, data, status = 200) => res.status(status).json({ success: true, message, data });

const createWorkout = async (req, res) => respond(res, 'Workout created successfully', await workoutService.createWorkout(req.account.id, req.validatedBody), 201);
const listWorkouts = async (req, res) => respond(res, 'Workouts retrieved successfully', await workoutService.listWorkouts(req.account.id, req.validatedQuery));
const getWorkout = async (req, res) => respond(res, 'Workout retrieved successfully', await workoutService.getWorkout(req.account.id, req.validatedParams.id));
const updateWorkout = async (req, res) => respond(res, 'Workout updated successfully', await workoutService.updateWorkout(req.account.id, req.validatedParams.id, req.validatedBody));
const deleteWorkout = async (req, res) => {
    await workoutService.deleteWorkout(req.account.id, req.validatedParams.id);
    respond(res, 'Workout deleted successfully', null);
};
const getRecords = async (req, res) => respond(res, 'Workout records retrieved successfully', await workoutService.getRecords(req.account.id, req.validatedQuery.exercise));
const getSummary = async (req, res) => respond(res, 'Workout summary retrieved successfully', await workoutService.getSummary(req.account.id, req.validatedQuery));

export { createWorkout, listWorkouts, getWorkout, updateWorkout, deleteWorkout, getRecords, getSummary };