import mongoose from 'mongoose';

const reminderSchema = new mongoose.Schema({
    enabled: { type: Boolean, default: false },
    intervalMinutes: { type: Number, min: 30, max: 480, default: 120, validate: Number.isInteger },
    startTime: { type: String, default: '08:00', match: /^([01]\d|2[0-3]):[0-5]\d$/ },
    endTime: { type: String, default: '21:00', match: /^([01]\d|2[0-3]):[0-5]\d$/ },
}, { _id: false });

const hydrationSettingsSchema = new mongoose.Schema({
    account: { type: mongoose.Schema.Types.ObjectId, ref: 'Account', required: true, unique: true, index: true },
    dailyTargetMl: { type: Number, min: 500, max: 10000, default: null, validate: {
        validator: (value) => value === null || Number.isInteger(value),
        message: 'dailyTargetMl must be an integer or null',
    } } ,
    quickAddAmountsMl: {
        type: [Number],
        validate: {
            validator: (values) => Array.isArray(values) && values.length >= 1 && values.length <= 6 && values.every((value) => Number.isInteger(value) && value >= 50 && value <= 2000),
            message: 'quickAddAmountsMl must contain 1 to 6 integer millilitre amounts between 50 and 2000',
        },
        default: [150, 250, 330, 500],
    },
    reminder: { type: reminderSchema, default: () => ({}) },
}, { timestamps: true, versionKey: false });

hydrationSettingsSchema.pre('validate', function validateReminderRange() {
    if (!this.reminder?.startTime || !this.reminder?.endTime) return;
    const [startHour, startMinute] = this.reminder.startTime.split(':').map(Number);
    const [endHour, endMinute] = this.reminder.endTime.split(':').map(Number);
    const start = startHour * 60 + startMinute;
    const end = endHour * 60 + endMinute;
    if (end <= start) {
        this.invalidate('reminder.endTime', 'endTime must be later than startTime');
    }
});

const HydrationSettings = mongoose.models.HydrationSettings || mongoose.model('HydrationSettings', hydrationSettingsSchema);
export default HydrationSettings;
