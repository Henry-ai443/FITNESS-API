import { registerAccountCleanup } from '../account/accountCleanup.js';
import WaterLog from './hydration.model.js';
import HydrationSettings from './hydrationSettings.model.js';

const cleanup = async (accountId) => {
    await WaterLog.deleteMany({ account: accountId });
    await HydrationSettings.deleteMany({ account: accountId });
};

registerAccountCleanup('hydration_cleanup', cleanup);

export default cleanup;
