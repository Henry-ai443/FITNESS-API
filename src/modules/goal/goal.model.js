import mongoose from 'mongoose';

const goalSchema = new mongoose.Schema({
    account: { type: mongoose.Schema.Types.ObjectId, ref: 'Account', required: true, index: true },
    type: { type: String, required: true, enum: ['weight_target', 'workouts_per_week', 'weekly_distance_km'] },
    title: { type: String, trim: true, maxlength: 100 },
    status: { type: String, enum: ['active', 'achieved', 'abandoned', 'expired'], default: 'active' },
    startWeightKg: { type: Number, min: 20, max: 500 },
    targetWeightKg: { type: Number, min: 20, max: 500 },
    targetDate: { type: Date },
    targetPerWeek: { type: Number, min: 1, max: 21, validate: Number.isInteger },
    targetKmPerWeek: { type: Number, min: 0.5, max: 1000 },
    startedAt: { type: Date, required: true, default: Date.now },
    achievedAt: { type: Date },
}, { timestamps: true, versionKey: false });

goalSchema.index({ account: 1, type: 1 }, { unique: true, partialFilterExpression: { status: 'active' } });
goalSchema.index({ account: 1, status: 1, startedAt: -1 });

const Goal = mongoose.models.Goal || mongoose.model('Goal', goalSchema);
export default Goal;
