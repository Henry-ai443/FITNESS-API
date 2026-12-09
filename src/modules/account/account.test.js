import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { app } from '../../server.js';
import Account from './account.model.js';

vi.setConfig({ testTimeout: 30000 });

let mongo;
let token;

const createAccount = async (overrides = {}) => {
    const response = await request(app).post('/api/account/register').send({
        name: 'Taylor Runner',
        email: 'taylor@example.com',
        password: 'strong-pass-123',
        ...overrides,
    });
    return response;
};

beforeAll(async () => {
    process.env.NODE_ENV = 'development';
    process.env.JWT_SECRET = 'test-secret-for-vitest-only';
    process.env.JWT_EXPIRES_IN = '1h';
    process.env.SMTP_HOST = '';
    process.env.SMTP_PORT = '';
    process.env.SMTP_USER = '';
    process.env.SMTP_PASS = '';
    process.env.EMAIL_FROM = '';
    mongo = await MongoMemoryServer.create();
    await mongoose.connect(mongo.getUri());
});

beforeEach(async () => {
    await Account.deleteMany({});
    token = undefined;
});

afterAll(async () => {
    await mongoose.disconnect();
    await mongo?.stop();
});

describe('account authentication and profile', () => {
    it('registers an account with a safe user object and JWT, then logs in', async () => {
        const registered = await createAccount();
        expect(registered.status).toBe(201);
        expect(registered.body.success).toBe(true);
        expect(registered.body.data.token).toBeTruthy();
        expect(registered.body.data.user.password).toBeUndefined();
        expect(registered.body.data.user.passwordResetToken).toBeUndefined();
        expect(registered.body.data.user.units).toMatchObject({ weight: 'kg', distance: 'km' });

        const login = await request(app).post('/api/account/login').send({ email: 'taylor@example.com', password: 'strong-pass-123' });
        expect(login.status).toBe(200);
        expect(login.body.data.token).toBeTruthy();
        expect(login.body.data.user.email).toBe('taylor@example.com');
    });

    it('returns a generic error for invalid credentials and rejects unauthenticated profile access', async () => {
        await createAccount();
        const invalid = await request(app).post('/api/account/login').send({ email: 'taylor@example.com', password: 'wrong-password' });
        expect(invalid.status).toBe(401);
        expect(invalid.body.message).toBe('Invalid email or password');

        const profile = await request(app).get('/api/account/me');
        expect(profile.status).toBe(401);
    });

    it('allows profile updates from the whitelist and rejects email injection', async () => {
        const registered = await createAccount();
        token = registered.body.data.token;

        const updated = await request(app).patch('/api/account/me').set('Authorization', `Bearer ${token}`).send({
            name: 'Taylor Updated',
            age: 31,
            units: { weight: 'lb' },
        });
        expect(updated.status).toBe(200);
        expect(updated.body.data.name).toBe('Taylor Updated');
        expect(updated.body.data.profile.age).toBe(31);
        expect(updated.body.data.units.weight).toBe('lb');

        const forbidden = await request(app).patch('/api/account/me').set('Authorization', `Bearer ${token}`).send({ email: 'attacker@example.com' });
        expect(forbidden.status).toBe(400);
    });

    it('changes the password and invalidates the previously issued JWT', async () => {
        const registered = await createAccount();
        token = registered.body.data.token;

        const changed = await request(app).patch('/api/account/change-password').set('Authorization', `Bearer ${token}`).send({
            currentPassword: 'strong-pass-123',
            newPassword: 'new-strong-pass-456',
        });
        expect(changed.status).toBe(200);

        const staleTokenProfile = await request(app).get('/api/account/me').set('Authorization', `Bearer ${token}`);
        expect(staleTokenProfile.status).toBe(401);
        const login = await request(app).post('/api/account/login').send({ email: 'taylor@example.com', password: 'new-strong-pass-456' });
        expect(login.status).toBe(200);
        const freshTokenProfile = await request(app).get('/api/account/me').set('Authorization', `Bearer ${login.body.data.token}`);
        expect(freshTokenProfile.status).toBe(200);
    });

    it('uses the same forgot-password response and accepts a valid reset token once', async () => {
        await createAccount();
        const info = vi.spyOn(console, 'info').mockImplementation(() => {});

        const forgot = await request(app).post('/api/account/forgot-password').send({ email: 'taylor@example.com' });
        expect(forgot.status).toBe(200);
        const missing = await request(app).post('/api/account/forgot-password').send({ email: 'missing@example.com' });
        expect(missing.body.message).toBe(forgot.body.message);

        const link = info.mock.calls[0][0];
        const resetToken = link.match(/reset-password\/([a-f0-9]{64})$/)[1];
        const reset = await request(app).post(`/api/account/reset-password/${resetToken}`).send({ password: 'reset-strong-pass-789' });
        expect(reset.status).toBe(200);
        const reuse = await request(app).post(`/api/account/reset-password/${resetToken}`).send({ password: 'another-strong-pass' });
        expect(reuse.status).toBe(400);
        const login = await request(app).post('/api/account/login').send({ email: 'taylor@example.com', password: 'reset-strong-pass-789' });
        expect(login.status).toBe(200);
        info.mockRestore();
    });

    it('keeps forgot-password generic when email transport is not configured', async () => {
        process.env.NODE_ENV = 'production';
        const error = vi.spyOn(console, 'error').mockImplementation(() => {});
        await createAccount();

        const response = await request(app).post('/api/account/forgot-password').send({ email: 'taylor@example.com' });
        const account = await Account.findOne({ email: 'taylor@example.com' }).select('+passwordResetToken +passwordResetExpires');

        expect(response.status).toBe(200);
        expect(response.body.message).toBe('If an account with that email exists, a password reset link has been sent.');
        expect(account.passwordResetToken).toBeUndefined();
        expect(account.passwordResetExpires).toBeUndefined();
        error.mockRestore();
        process.env.NODE_ENV = 'development';
    });
});
