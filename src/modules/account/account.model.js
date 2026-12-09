import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';

const accountSchema = new mongoose.Schema({
    name: { type: String, required: true, trim: true, maxlength: 100 },
    email: {
        type: String,
        required: true,
        unique: true,
        lowercase: true,
        trim: true,
        match: [/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'Please provide a valid email address'],
    },
    password: { type: String, required: true, minlength: 8, select: false },
    profile: {
        age: { type: Number, min: 1, max: 120 },
        dateOfBirth: { type: Date },
        gender: { type: String, enum: ['male', 'female', 'other', 'prefer_not_to_say'] },
        heightCm: { type: Number, min: 1, max: 300 },
        weightKg: { type: Number, min: 1, max: 700 },
    },
    fitnessGoal: { type: String, enum: ['lose_weight', 'build_muscle', 'stay_fit', 'improve_endurance', 'other'] },
    experienceLevel: { type: String, enum: ['beginner', 'intermediate', 'advanced'] },
    units: {
        weight: { type: String, enum: ['kg', 'lb'], default: 'kg' },
        distance: { type: String, enum: ['km', 'mi'], default: 'km' },
    },
    profilePhoto: {
        url: { type: String, default: null },
        publicId: { type: String, default: null },
    },
    timezone: { type: String, default: 'UTC', validate: {
        validator: (value) => {
            try {
                new Intl.DateTimeFormat(undefined, { timeZone: value });
                return true;
            } catch (error) {
                return false;
            }
        },
        message: 'timezone must be a valid IANA time zone name',
    } },
    passwordResetToken: { type: String, select: false },
    passwordResetExpires: { type: Date, select: false },
    passwordChangedAt: { type: Date, select: false },
    isActive: { type: Boolean, default: true },
}, { timestamps: true });

accountSchema.pre('save', async function hashPassword() {
    if (!this.isModified('password')) return;
    this.password = await bcrypt.hash(this.password, 12);
    if (!this.isNew) this.passwordChangedAt = new Date((Math.floor(Date.now() / 1000) + 1) * 1000);
});

accountSchema.methods.comparePassword = function comparePassword(candidate) {
    return bcrypt.compare(candidate, this.password);
};

accountSchema.methods.toSafeObject = function toSafeObject() {
    const account = this.toObject();
    delete account.password;
    delete account.passwordResetToken;
    delete account.passwordResetExpires;
    delete account.passwordChangedAt;
    delete account.__v;
    return account;
};

const Account = mongoose.models.Account || mongoose.model('Account', accountSchema);
export default Account;