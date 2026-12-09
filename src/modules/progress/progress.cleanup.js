import { registerAccountCleanup } from '../account/accountCleanup.js';
import { deleteAccountProgress } from './progress.service.js';

registerAccountCleanup('progress_cleanup', deleteAccountProgress);
