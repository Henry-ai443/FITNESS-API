import mongoose from 'mongoose';

const beverageTypes = ['water', 'tea', 'coffee', 'juice', 'sports_drink', 'milk', 'other'];

const waterLogSchema = new mongoose.Schema({
    account: { type: mongoose.Schema.Types.ObjectId, ref: 'Account', required: true, index: true },
    amountMl: { type: Number, required: true, min: 1, max: 5000, validate: Number.isInteger },
    beverage: { type: String, enum: beverageTypes, default: 'water' },
    loggedAt: {
        type: Date,
        required: true,
        default: Date.now,
        validate: {
            validator: (date) => date <= new Date(Date.now() + 24 * 60 * 60 * 1000),
            message: 'loggedAt cannot be more than 24 hours in the future',
        },
    },
}, { timestamps: true, versionKey: false });

waterLogSchema.index({ account: 1, loggedAt: -1 });

const WaterLog = mongoose.models.WaterLog || mongoose.model('WaterLog', waterLogSchema);
export { beverageTypes };
export default WaterLog;
