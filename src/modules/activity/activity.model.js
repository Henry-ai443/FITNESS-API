import mongoose from 'mongoose';

const isRealCalendarDate = (value) => {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const [year, month, day] = value.split('-').map(Number);
    const parsed = new Date(Date.UTC(year, month - 1, day));
    return parsed.getUTCFullYear() === year && parsed.getUTCMonth() === month - 1 && parsed.getUTCDate() === day;
};

const dailyActivitySchema = new mongoose.Schema({
    account: { type: mongoose.Schema.Types.ObjectId, ref: 'Account', required: true, index: true },
    date: { type: String, required: true, validate: { validator: isRealCalendarDate, message: 'date must be a real YYYY-MM-DD calendar date' } },
    steps: { type: Number, required: true, min: 0, max: 200000, validate: Number.isInteger },
    distanceKm: { type: Number, min: 0, max: 500 },
    activeMinutes: { type: Number, min: 0, max: 1440, validate: Number.isInteger },
    caloriesBurned: { type: Number, min: 0, max: 20000 },
    distanceEstimated: { type: Boolean, required: true, default: false },
    caloriesEstimated: { type: Boolean, required: true, default: false },
    source: { type: String, enum: ['manual', 'phone', 'health_connect', 'apple_health', 'wearable'], default: 'phone' },
    lastSyncedAt: { type: Date, required: true },
}, { timestamps: true, versionKey: false });

dailyActivitySchema.index({ account: 1, date: 1 }, { unique: true });
dailyActivitySchema.index({ account: 1, date: -1 });

const DailyActivity = mongoose.models.DailyActivity || mongoose.model('DailyActivity', dailyActivitySchema);
export { isRealCalendarDate };
export default DailyActivity;