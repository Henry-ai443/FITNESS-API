import mongoose from 'mongoose';

const achievementSchema = new mongoose.Schema({
    account: { type: mongoose.Schema.Types.ObjectId, ref: 'Account', required: true, index: true },
    key: { type: String, required: true },
    earnedAt: { type: Date, required: true, default: Date.now },
    seenAt: { type: Date, default: null },
    context: { type: mongoose.Schema.Types.Mixed, default: {} },
}, { timestamps: true, versionKey: false });

achievementSchema.index({ account: 1, key: 1 }, { unique: true });

const Achievement = mongoose.models.Achievement || mongoose.model('Achievement', achievementSchema);
export default Achievement;
