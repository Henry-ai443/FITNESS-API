import mongoose from 'mongoose';

const activitySettingsSchema = new mongoose.Schema({
    account: { type: mongoose.Schema.Types.ObjectId, ref: 'Account', required: true, unique: true, index: true },
    dailyStepGoal: { type: Number, required: true, min: 1000, max: 100000, validate: Number.isInteger, default: 10000 },
    dailyActiveMinutesGoal: { type: Number, required: true, min: 5, max: 1440, validate: Number.isInteger, default: 30 },
}, { timestamps: true, versionKey: false });

const ActivitySettings = mongoose.models.ActivitySettings || mongoose.model('ActivitySettings', activitySettingsSchema);
export default ActivitySettings;