import { registerAccountCleanup } from '../account/accountCleanup.js';
import { deleteAccountActivity } from './activity.service.js';

registerAccountCleanup('activity_cleanup', deleteAccountActivity);

export default deleteAccountActivity;
