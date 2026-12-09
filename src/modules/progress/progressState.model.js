import mongoose from 'mongoose';

const progressStateSchema = new mongoose.Schema({
    account: { type: mongoose.Schema.Types.ObjectId, ref: 'Account', required: true, unique: true, index: true },
    lastEvaluatedAt: { type: Date, default: null },
}, { timestamps: true, versionKey: false });

const ProgressState = mongoose.models.ProgressState || mongoose.model('ProgressState', progressStateSchema);
export default ProgressState;
