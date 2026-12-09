import mongoose from 'mongoose';

const progressPhotoSchema = new mongoose.Schema({
    account: { type: mongoose.Schema.Types.ObjectId, ref: 'Account', required: true, index: true },
    takenAt: { type: Date, required: true, default: Date.now },
    angle: { type: String, enum: ['front', 'side', 'back', 'other'], default: 'front' },
    note: { type: String, trim: true, maxlength: 300 },
    image: {
        publicId: { type: String, required: true },
        format: { type: String, required: true },
        width: { type: Number, required: true, min: 1 },
        height: { type: Number, required: true, min: 1 },
        bytes: { type: Number, required: true, min: 1 },
    },
}, { timestamps: true, versionKey: false });

progressPhotoSchema.index({ account: 1, takenAt: -1 });

const ProgressPhoto = mongoose.models.ProgressPhoto || mongoose.model('ProgressPhoto', progressPhotoSchema);
export default ProgressPhoto;
