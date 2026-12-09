import mongoose from 'mongoose';

const measurementFields = [
    'weightKg',
    'bodyFatPercent',
    'neckCm',
    'shouldersCm',
    'chestCm',
    'waistCm',
    'hipsCm',
    'leftBicepCm',
    'rightBicepCm',
    'leftThighCm',
    'rightThighCm',
    'leftCalfCm',
    'rightCalfCm',
];

const measurementSchema = new mongoose.Schema({
    account: { type: mongoose.Schema.Types.ObjectId, ref: 'Account', required: true, index: true },
    measuredAt: {
        type: Date,
        required: true,
        default: Date.now,
        validate: {
            validator: (date) => date <= new Date(Date.now() + 24 * 60 * 60 * 1000),
            message: 'measuredAt cannot be more than 24 hours in the future',
        },
    },
    weightKg: { type: Number, min: 20, max: 500 },
    bodyFatPercent: { type: Number, min: 2, max: 70 },
    neckCm: { type: Number, min: 5, max: 300 },
    shouldersCm: { type: Number, min: 5, max: 300 },
    chestCm: { type: Number, min: 5, max: 300 },
    waistCm: { type: Number, min: 5, max: 300 },
    hipsCm: { type: Number, min: 5, max: 300 },
    leftBicepCm: { type: Number, min: 5, max: 300 },
    rightBicepCm: { type: Number, min: 5, max: 300 },
    leftThighCm: { type: Number, min: 5, max: 300 },
    rightThighCm: { type: Number, min: 5, max: 300 },
    leftCalfCm: { type: Number, min: 5, max: 300 },
    rightCalfCm: { type: Number, min: 5, max: 300 },
    notes: { type: String, trim: true, maxlength: 500 },
}, { timestamps: true, versionKey: false });

measurementSchema.pre('validate', function validateAtLeastOneMeasurement() {
    if (measurementFields.some((field) => this[field] !== undefined && this[field] !== null)) return;
    if (this.notes) return;
    this.invalidate('weightKg', 'At least one measurement value is required');
});

measurementSchema.index({ account: 1, measuredAt: -1 });

const BodyMeasurement = mongoose.models.BodyMeasurement || mongoose.model('BodyMeasurement', measurementSchema);
export default BodyMeasurement;
