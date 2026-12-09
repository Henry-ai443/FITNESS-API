import { createHash, randomBytes } from 'node:crypto';
import jwt from 'jsonwebtoken';
import Account from './account.model.js';
import ApiError from '../../utils/ApiError.js';
import cloudinary from '../../config/cloudinary.js';
import sendEmail from '../../utils/sendEmail.js';
import { runAccountCleanups } from './accountCleanup.js';

const resetResponse = 'If an account with that email exists, a password reset link has been sent.';
const hashToken = (token) => createHash('sha256').update(token).digest('hex');

const createToken = (account) => {
    if (!process.env.JWT_SECRET) throw new ApiError(500, 'JWT_SECRET is not configured');
    const payload = { sub: account.id };
    if (account.passwordChangedAt) {
        payload.iat = Math.max(Math.floor(Date.now() / 1000), Math.floor(account.passwordChangedAt.getTime() / 1000));
    }
    return jwt.sign(payload, process.env.JWT_SECRET, { expiresIn: process.env.JWT_EXPIRES_IN || '7d' });
};

const createSession = (account) => ({ user: account.toSafeObject(), token: createToken(account) });

const register = async (input) => {
    const profile = {};
    for (const field of ['age', 'dateOfBirth', 'gender', 'heightCm', 'weightKg']) {
        if (input[field] !== undefined) profile[field] = input[field];
    }
    const account = await Account.create({
        name: input.name,
        email: input.email,
        password: input.password,
        timezone: input.timezone || 'UTC',
        profile,
        fitnessGoal: input.fitnessGoal,
        experienceLevel: input.experienceLevel,
        units: input.units,
    });
    return createSession(account);
};

const login = async ({ email, password }) => {
    const account = await Account.findOne({ email }).select('+password +passwordChangedAt');
    if (!account || !account.isActive || !(await account.comparePassword(password))) {
        throw new ApiError(401, 'Invalid email or password');
    }
    return createSession(account);
};

const forgotPassword = async (email) => {
    const account = await Account.findOne({ email }).select('+passwordResetToken +passwordResetExpires');
    if (!account || !account.isActive) return resetResponse;

    const token = randomBytes(32).toString('hex');
    account.passwordResetToken = hashToken(token);
    account.passwordResetExpires = new Date(Date.now() + 15 * 60 * 1000);
    await account.save({ validateBeforeSave: false });

    const baseUrl = (process.env.CLIENT_URL || 'http://localhost:3000').replace(/\/$/, '');
    const fallbackLink = `${baseUrl}/reset-password/${token}`;
    try {
        await sendEmail({
            to: account.email,
            subject: 'Reset your Fitness Tracker password',
            text: `Use this link to reset your password. It expires in 15 minutes: ${fallbackLink}`,
            html: `<p><a href="${fallbackLink}">Reset your password</a></p><p>This link expires in 15 minutes.</p>`,
            fallbackLink,
        });
    } catch (error) {
        account.passwordResetToken = undefined;
        account.passwordResetExpires = undefined;
        await account.save({ validateBeforeSave: false });
        console.error('Password reset email failed:', error.message);
    }
    return resetResponse;
};

const resetPassword = async (token, password) => {
    const account = await Account.findOne({
        passwordResetToken: hashToken(token),
        passwordResetExpires: { $gt: new Date() },
    }).select('+passwordResetToken +passwordResetExpires');
    if (!account) throw new ApiError(400, 'Password reset token is invalid or expired');

    account.password = password;
    account.passwordResetToken = undefined;
    account.passwordResetExpires = undefined;
    await account.save();
};

const changePassword = async (account, { currentPassword, newPassword }) => {
    const current = await Account.findById(account.id).select('+password');
    if (!current || !(await current.comparePassword(currentPassword))) throw new ApiError(401, 'Current password is incorrect');
    current.password = newPassword;
    await current.save();
};

const updateProfile = async (account, input) => {
    const profile = {};
    for (const field of ['age', 'dateOfBirth', 'gender', 'heightCm', 'weightKg']) {
        if (input[field] !== undefined) profile[`profile.${field}`] = input[field];
    }
    for (const field of ['name', 'fitnessGoal', 'experienceLevel']) {
        if (input[field] !== undefined) profile[field] = input[field];
    }
    if (input.timezone !== undefined) profile.timezone = input.timezone;
    if (input.units) {
        for (const [field, value] of Object.entries(input.units)) profile[`units.${field}`] = value;
    }
    const updated = await Account.findByIdAndUpdate(account.id, { $set: profile }, { returnDocument: 'after', runValidators: true });
    return updated.toSafeObject();
};

const changeEmail = async (account, { email, currentPassword }) => {
    const current = await Account.findById(account.id).select('+password');
    if (!current || !(await current.comparePassword(currentPassword))) throw new ApiError(401, 'Current password is incorrect');
    current.email = email;
    await current.save();
    return current.toSafeObject();
};

const uploadPhoto = async (account, file) => {
    if (!file) throw new ApiError(400, 'A photo file is required');
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype)) {
        throw new ApiError(400, 'Only JPEG, PNG, and WebP image files are allowed');
    }
    if (!process.env.CLOUDINARY_CLOUD_NAME || !process.env.CLOUDINARY_API_KEY || !process.env.CLOUDINARY_API_SECRET) {
        throw new ApiError(503, 'Profile photo service is not configured');
    }

    const result = await new Promise((resolve, reject) => {
        const stream = cloudinary.uploader.upload_stream({
            folder: 'fitness-tracker/profile-photos',
            transformation: [{ width: 500, height: 500, crop: 'fill', gravity: 'face' }, { quality: 'auto', fetch_format: 'auto' }],
        }, (error, uploaded) => error ? reject(error) : resolve(uploaded));
        stream.end(file.buffer);
    });

    const previousPublicId = account.profilePhoto?.publicId;
    let updated;
    try {
        updated = await Account.findByIdAndUpdate(account.id, {
            $set: { profilePhoto: { url: result.secure_url, publicId: result.public_id } },
        }, { returnDocument: 'after', runValidators: true });
    } catch (error) {
        try {
            await cloudinary.uploader.destroy(result.public_id);
        } catch (cleanupError) {
            console.error(JSON.stringify({ event: 'profile_photo_orphan_cleanup_failed', errorName: cleanupError.name || 'Error' }));
        }
        throw error;
    }
    if (previousPublicId) {
        try {
            await cloudinary.uploader.destroy(previousPublicId);
        } catch (error) {
            console.error(JSON.stringify({ event: 'old_profile_photo_cleanup_failed', errorName: error.name || 'Error' }));
        }
    }
    return updated.toSafeObject();
};

const deletePhoto = async (account) => {
    const previousPublicId = account.profilePhoto?.publicId;
    const updated = await Account.findByIdAndUpdate(account.id, {
        $set: { profilePhoto: { url: null, publicId: null } },
    }, { returnDocument: 'after' });
    if (previousPublicId) {
        try {
            await cloudinary.uploader.destroy(previousPublicId);
        } catch (error) {
            console.error(JSON.stringify({ event: 'profile_photo_delete_failed', errorName: error.name || 'Error' }));
        }
    }
    return updated.toSafeObject();
};

const deleteAccount = async (account, currentPassword) => {
    const current = await Account.findById(account.id).select('+password');
    if (!current || !(await current.comparePassword(currentPassword))) throw new ApiError(401, 'Current password is incorrect');
    const cleanupFailures = await runAccountCleanups(current.id);
    if (cleanupFailures.length) {
        console.error(JSON.stringify({
            event: 'account_cleanup_failed',
            accountId: current.id,
            failedCleanups: cleanupFailures.map(({ name, error }) => ({ name, errorName: error.name || 'Error' })),
        }));
        throw new ApiError(503, 'Account data cleanup failed; account was not deleted');
    }
    await Account.deleteOne({ _id: current._id });
    if (current.profilePhoto?.publicId) {
        try {
            await cloudinary.uploader.destroy(current.profilePhoto.publicId);
        } catch (error) {
            console.error(JSON.stringify({ event: 'deleted_account_photo_cleanup_failed', errorName: error.name || 'Error' }));
        }
    }
};

const exportAccount = async (account) => {
    const complete = await Account.findById(account.id);
    return complete.toSafeObject();
};

export { register, login, forgotPassword, resetPassword, changePassword, updateProfile, changeEmail, uploadPhoto, deletePhoto, deleteAccount, exportAccount };