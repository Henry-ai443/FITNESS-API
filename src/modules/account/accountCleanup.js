const cleanups = new Map();

const registerAccountCleanup = (name, cleanup) => {
    if (typeof name !== 'string' || !name.trim()) throw new TypeError('Cleanup name must be a non-empty string');
    if (typeof cleanup !== 'function') throw new TypeError('Cleanup must be a function');
    if (cleanups.has(name)) throw new Error(`Account cleanup already registered: ${name}`);

    cleanups.set(name, cleanup);
    return () => cleanups.delete(name);
};

const runAccountCleanups = async (accountId) => {
    const failures = [];
    for (const [name, cleanup] of cleanups) {
        try {
            await cleanup(accountId);
        } catch (error) {
            failures.push({ name, error });
        }
    }
    return failures;
};

export { registerAccountCleanup, runAccountCleanups };