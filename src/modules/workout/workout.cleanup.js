import { registerAccountCleanup } from '../account/accountCleanup.js';
import { deleteAccountWorkouts } from './workout.service.js';

registerAccountCleanup('workouts', deleteAccountWorkouts);