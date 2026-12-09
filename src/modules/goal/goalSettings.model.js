import mongoose from 'mongoose';

const goalSettingsSchema = new mongoose.Schema({
    account: { type: mongoose.Schema.Types.ObjectId, ref: 'Account', required: true, unique: true, index: true },
    weekStartsOn: { type: String, enum: ['monday', 'sunday'], default: 'monday' },
}, { timestamps: true, versionKey: false });

const GoalSettings = mongoose.models.GoalSettings || mongoose.model('GoalSettings', goalSettingsSchema);
export default GoalSettings;
