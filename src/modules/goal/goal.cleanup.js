import { registerAccountCleanup } from '../account/accountCleanup.js';
import { deleteAccountGoals } from './goal.service.js';

registerAccountCleanup('goal_cleanup', deleteAccountGoals);
