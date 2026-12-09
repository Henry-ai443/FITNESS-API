import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import express from 'express';
import jwt from 'jsonwebtoken';
import { createHash } from 'node:crypto';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';

const mocks = vi.hoisted(() => ({
    destroy: vi.fn(),
    uploadStream: vi.fn(),
    sendEmail: vi.fn(),
}));

vi.mock('../../config/cloudinary.js', () => ({
    default: { uploader: { destroy: mocks.destroy, upload_stream: mocks.uploadStream } },
}));
vi.mock('../../utils/sendEmail.js', () => ({ default: mocks.sendEmail }));

import { app } from '../../server.js';
import Account from './account.model.js';
import { registerAccountCleanup } from './accountCleanup.js';
import connectDB from '../../config/db.js';
import { createRateLimiter } from '../../middleware/rateLimiter.js';

vi.setConfig({ testTimeout: 30000 });

let mongo;
let sequence = 0;
const password = 'strong-pass-123';
const jwtSecret = 'hardening-test-secret';
const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);

const createAccount = async (overrides = {}) => {
    sequence += 1;
    const response = await request(app).post('/api/account/register').send({
        name: `Test Account ${sequence}`,
        email: `test-${sequence}@example.com`,
        password,
        ...overrides,
    });
    return { response, token: response.body.data?.token, email: `test-${sequence}@example.com` };
};

const auth = (token) => ({ Authorization: `Bearer ${token}` });
const setPhoto = async (id, publicId) => Account.findByIdAndUpdate(id, {
    $set: { profilePhoto: { url: `https://example.test/${publicId}`, publicId } },
});

beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.JWT_SECRET = jwtSecret;
    process.env.JWT_EXPIRES_IN = '1h';
    process.env.CLOUDINARY_CLOUD_NAME = 'test-cloud';
    process.env.CLOUDINARY_API_KEY = 'test-key';
    process.env.CLOUDINARY_API_SECRET = 'test-secret';
    process.env.CLIENT_URL = 'https://client.example.test';
    mongo = await MongoMemoryServer.create();
    await mongoose.connect(mongo.getUri());
});

beforeEach(async () => {
    await Account.deleteMany({});
    mocks.destroy.mockReset().mockResolvedValue({ result: 'ok' });
    mocks.sendEmail.mockReset().mockResolvedValue(undefined);
    mocks.uploadStream.mockReset().mockImplementation((options, callback) => ({
        end: vi.fn(() => callback(null, {
            secure_url: 'https://res.cloudinary.test/new-photo',
            public_id: `new-photo-${sequence}`,
        })),
    }));
});

afterAll(async () => {
    await mongoose.disconnect();
    await mongo?.stop();
});

describe('account hardening', () => {
    it('uploads a photo and replaces the old image only after the new profile is saved', async () => {
        const { response, token } = await createAccount();
        const accountId = response.body.data.user._id;
        await setPhoto(accountId, 'old-photo');

        const uploaded = await request(app).post('/api/account/me/photo').set(auth(token)).attach('photo', jpeg, { filename: 'new.jpg', contentType: 'image/jpeg' });
        expect(uploaded.status).toBe(200);
        expect(uploaded.body.data.profilePhoto.publicId).toBe(`new-photo-${sequence}`);
        expect(mocks.uploadStream).toHaveBeenCalledOnce();
        expect(mocks.destroy).toHaveBeenCalledWith('old-photo');
        expect((await Account.findById(accountId)).profilePhoto.publicId).toBe(`new-photo-${sequence}`);
    });

    it('returns success when replacing a photo but old Cloudinary deletion fails', async () => {
        const { response, token } = await createAccount();
        await setPhoto(response.body.data.user._id, 'old-photo');
        mocks.destroy.mockRejectedValueOnce(new Error('Cloudinary unavailable'));
        const log = vi.spyOn(console, 'error').mockImplementation(() => {});

        const uploaded = await request(app).post('/api/account/me/photo').set(auth(token)).attach('photo', jpeg, { filename: 'new.jpg', contentType: 'image/jpeg' });
        expect(uploaded.status).toBe(200);
        expect(uploaded.body.data.profilePhoto.publicId).toBe(`new-photo-${sequence}`);
        expect(log).toHaveBeenCalled();
        log.mockRestore();
    });

    it('deletes a newly uploaded Cloudinary image if saving the account photo fails', async () => {
        const { token } = await createAccount();
        const saveSpy = vi.spyOn(Account, 'findByIdAndUpdate').mockRejectedValueOnce(new Error('database unavailable'));
        const uploaded = await request(app).post('/api/account/me/photo').set(auth(token)).attach('photo', jpeg, { filename: 'new.jpg', contentType: 'image/jpeg' });
        expect(uploaded.status).toBe(500);
        expect(mocks.destroy).toHaveBeenCalledWith(`new-photo-${sequence}`);
        saveSpy.mockRestore();
    });

    it('rejects missing photos, non-image MIME, mismatched bytes, and files over 5 MB', async () => {
        const { token } = await createAccount();
        const headers = auth(token);
        const missing = await request(app).post('/api/account/me/photo').set(headers);
        expect(missing.status).toBe(400);
        const wrongMime = await request(app).post('/api/account/me/photo').set(headers).attach('photo', Buffer.from('not image'), { filename: 'x.txt', contentType: 'text/plain' });
        expect(wrongMime.status).toBe(400);
        const wrongBytes = await request(app).post('/api/account/me/photo').set(headers).attach('photo', Buffer.from('not image'), { filename: 'x.png', contentType: 'image/png' });
        expect(wrongBytes.status).toBe(400);
        const oversized = await request(app).post('/api/account/me/photo').set(headers).attach('photo', Buffer.alloc(5 * 1024 * 1024 + 1, 0xff), { filename: 'large.jpg', contentType: 'image/jpeg' });
        expect(oversized.status).toBe(400);
        expect(oversized.body.message).toMatch(/5MB/);
    });

    it('clears photo fields before best-effort deletion and handles an account with no photo', async () => {
        const { response, token } = await createAccount();
        const accountId = response.body.data.user._id;
        await setPhoto(accountId, 'photo-to-delete');
        mocks.destroy.mockRejectedValueOnce(new Error('Cloudinary unavailable'));
        const log = vi.spyOn(console, 'error').mockImplementation(() => {});

        const deleted = await request(app).delete('/api/account/me/photo').set(auth(token));
        expect(deleted.status).toBe(200);
        expect(deleted.body.data.profilePhoto).toMatchObject({ url: null, publicId: null });
        expect(mocks.destroy).toHaveBeenCalledWith('photo-to-delete');
        expect(log).toHaveBeenCalled();
        log.mockRestore();

        mocks.destroy.mockClear();
        const empty = await request(app).delete('/api/account/me/photo').set(auth(token));
        expect(empty.status).toBe(200);
        expect(empty.body.data.profilePhoto).toMatchObject({ url: null, publicId: null });
        expect(mocks.destroy).not.toHaveBeenCalled();
    });

    it('rejects account deletion with a wrong password and deletes after registered cleanups', async () => {
        const { response, token } = await createAccount();
        const accountId = response.body.data.user._id;
        await setPhoto(accountId, 'account-photo');
        const cleanup = vi.fn().mockResolvedValue(undefined);
        const unregister = registerAccountCleanup(`test-cleanup-${sequence}`, cleanup);

        const wrongPassword = await request(app).delete('/api/account/me').set(auth(token)).send({ currentPassword: 'wrong-password' });
        expect(wrongPassword.status).toBe(401);
        expect(cleanup).not.toHaveBeenCalled();

        const deleted = await request(app).delete('/api/account/me').set(auth(token)).send({ currentPassword: password });
        expect(deleted.status).toBe(200);
        expect(cleanup).toHaveBeenCalledWith(accountId);
        expect(mocks.destroy).toHaveBeenCalledWith('account-photo');
        expect(await Account.findById(accountId)).toBeNull();
        unregister();
    });

    it('keeps the account when a registered cleanup fails and logs the failed registry name', async () => {
        const { response, token } = await createAccount();
        const accountId = response.body.data.user._id;
        const unregister = registerAccountCleanup(`failing-cleanup-${sequence}`, async () => { throw new Error('module cleanup failed'); });
        const log = vi.spyOn(console, 'error').mockImplementation(() => {});

        const deleted = await request(app).delete('/api/account/me').set(auth(token)).send({ currentPassword: password });
        expect(deleted.status).toBe(503);
        expect(await Account.findById(accountId)).not.toBeNull();
        expect(log.mock.calls.flat().join(' ')).toContain(`failing-cleanup-${sequence}`);
        expect(mocks.destroy).not.toHaveBeenCalled();
        unregister();
        log.mockRestore();
    });

    it('exports user data without password, reset token fields, or passwordChangedAt', async () => {
        const { response, token } = await createAccount();
        const accountId = response.body.data.user._id;
        await Account.updateOne({ _id: accountId }, {
            $set: { passwordResetToken: 'hashed-reset-value', passwordResetExpires: new Date(), passwordChangedAt: new Date() },
        });
        const exported = await request(app).get('/api/account/me/export').set(auth(token));
        expect(exported.status).toBe(200);
        expect(exported.body.data.password).toBeUndefined();
        expect(exported.body.data.passwordResetToken).toBeUndefined();
        expect(exported.body.data.passwordResetExpires).toBeUndefined();
        expect(exported.body.data.passwordChangedAt).toBeUndefined();
    });

    it('rejects expired, reused, and malformed reset tokens', async () => {
        const { email } = await createAccount();
        const account = await Account.findOne({ email }).select('+passwordResetToken +passwordResetExpires');
        const token = 'expired-reset-token';
        account.passwordResetToken = createHash('sha256').update(token).digest('hex');
        account.passwordResetExpires = new Date(Date.now() - 1000);
        await account.save({ validateBeforeSave: false });

        const expired = await request(app).post(`/api/account/reset-password/${token}`).send({ password: 'new-valid-password' });
        expect(expired.status).toBe(400);
        const malformed = await request(app).post('/api/account/reset-password/not-a-valid-token').send({ password: 'new-valid-password' });
        expect(malformed.status).toBe(400);

        account.passwordResetToken = createHash('sha256').update('reusable-token').digest('hex');
        account.passwordResetExpires = new Date(Date.now() + 60000);
        await account.save({ validateBeforeSave: false });
        const accepted = await request(app).post('/api/account/reset-password/reusable-token').send({ password: 'new-valid-password' });
        const reused = await request(app).post('/api/account/reset-password/reusable-token').send({ password: 'new-valid-password' });
        expect(accepted.status).toBe(200);
        expect(reused.status).toBe(400);
    });

    it('rejects duplicate email on registration and email change', async () => {
        const first = await createAccount();
        const duplicateRegistration = await createAccount({ email: first.email });
        expect(duplicateRegistration.response.status).toBe(409);
        const second = await createAccount();
        const duplicateEmail = await request(app).patch('/api/account/me/email').set(auth(second.token)).send({ email: first.email, currentPassword: password });
        expect(duplicateEmail.status).toBe(409);
    });

    it('rejects unknown profile fields and invalid profile values', async () => {
        const { token } = await createAccount();
        const unknown = await request(app).patch('/api/account/me').set(auth(token)).send({ role: 'admin' });
        const invalid = await request(app).patch('/api/account/me').set(auth(token)).send({ profile: { age: -4 }, gender: 'unknown' });
        expect(unknown.status).toBe(400);
        expect(invalid.status).toBe(400);
    });

    it('blocks inactive accounts from login and existing-token access', async () => {
        const { response, token, email } = await createAccount();
        await Account.updateOne({ _id: response.body.data.user._id }, { $set: { isActive: false } });
        const login = await request(app).post('/api/account/login').send({ email, password });
        const profile = await request(app).get('/api/account/me').set(auth(token));
        expect(login.status).toBe(401);
        expect(profile.status).toBe(401);
    });

    it('rejects missing, malformed, expired, and wrong-secret JWTs', async () => {
        const { response } = await createAccount();
        const accountId = response.body.data.user._id;
        const malformed = await request(app).get('/api/account/me').set(auth('not-a-jwt'));
        const expired = jwt.sign({ sub: accountId }, jwtSecret, { expiresIn: -1 });
        const expiredResponse = await request(app).get('/api/account/me').set(auth(expired));
        const wrongSecret = jwt.sign({ sub: accountId }, 'different-secret');
        const wrongSecretResponse = await request(app).get('/api/account/me').set(auth(wrongSecret));
        const missing = await request(app).get('/api/account/me');
        expect(malformed.status).toBe(401);
        expect(expiredResponse.status).toBe(401);
        expect(wrongSecretResponse.status).toBe(401);
        expect(missing.status).toBe(401);
    });

    it('returns 429 at a low test-specific limiter threshold', async () => {
        const testApp = express();
        testApp.get('/limited', createRateLimiter(2), (req, res) => res.json({ success: true }));
        expect((await request(testApp).get('/limited')).status).toBe(200);
        expect((await request(testApp).get('/limited')).status).toBe(200);
        const limited = await request(testApp).get('/limited');
        expect(limited.status).toBe(429);
        expect(limited.body.success).toBe(false);
    });

    it('allows configured CORS origin and blocks other origins', async () => {
        const allowed = await request(app).get('/api/health').set('Origin', 'https://client.example.test');
        const blocked = await request(app).get('/api/health').set('Origin', 'https://other.example.test');
        expect(allowed.status).toBe(200);
        expect(allowed.headers['access-control-allow-origin']).toBe('https://client.example.test');
        expect(blocked.status).toBe(403);
        expect(blocked.body.success).toBe(false);
    });

    it('reports connected database health', async () => {
        const health = await request(app).get('/api/health');
        expect(health.status).toBe(200);
        expect(health.body.data.database).toBe('connected');
    });

    it('fails startup clearly when MONGO_URI is missing', async () => {
        const previous = process.env.MONGO_URI;
        delete process.env.MONGO_URI;
        const log = vi.spyOn(console, 'error').mockImplementation(() => {});
        const exit = vi.spyOn(process, 'exit').mockImplementation(() => undefined);
        await connectDB();
        expect(log.mock.calls.flat().join(' ')).toContain('MONGO_URI is required');
        expect(exit).toHaveBeenCalledWith(1);
        if (previous !== undefined) process.env.MONGO_URI = previous;
        log.mockRestore();
        exit.mockRestore();
    });
});
