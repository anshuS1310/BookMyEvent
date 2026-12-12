import request from 'supertest';
import jwt from 'jsonwebtoken';
import { beforeAll, beforeEach, afterAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/create-app.mjs';
import { createTestDatabase } from './support/database.js';

const database = createTestDatabase();
const app = createApp({ pool: database.pool, jwtSecret: 'test-secret-at-least-thirty-two-characters-long', corsOrigin: 'http://localhost:5173', trustProxy: 0, rateLimitEnabled: false });

beforeAll(() => database.migrate());
beforeEach(() => database.reset());
afterAll(() => database.close());

describe('authentication', () => {
  it('registers a normal user and never accepts a role from the request', async () => {
    const response = await request(app).post('/api/auth/register').send({
      name: 'Ada Lovelace',
      email: 'ADA@example.com',
      password: 'strong passphrase',
    });

    expect(response.status).toBe(201);
    expect(response.body.user).toMatchObject({ name: 'Ada Lovelace', email: 'ada@example.com', role: 'user' });
    expect(response.body.user).not.toHaveProperty('passwordHash');

    const forged = await request(app).post('/api/auth/register').send({
      name: 'Mallory', email: 'mallory@example.com', password: 'strong passphrase', role: 'admin',
    });
    expect(forged.status).toBe(400);
  });

  it('rejects a duplicate email with a stable conflict error', async () => {
    const account = { name: 'Ada', email: 'ada@example.com', password: 'strong passphrase' };
    expect((await request(app).post('/api/auth/register').send(account)).status).toBe(201);

    const duplicate = await request(app).post('/api/auth/register').send({ ...account, email: 'ADA@EXAMPLE.COM' });
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error.code).toBe('DUPLICATE_EMAIL');
  });

  it('logs in and protects the current-user route', async () => {
    const account = { name: 'Ada', email: 'ada@example.com', password: 'strong passphrase' };
    await request(app).post('/api/auth/register').send(account);

    const login = await request(app).post('/api/auth/login').send({ email: account.email, password: account.password });
    expect(login.status).toBe(200);
    expect(login.body.token).toEqual(expect.any(String));

    expect((await request(app).get('/api/auth/me')).status).toBe(401);
    const me = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${login.body.token}`);
    expect(me.status).toBe(200);
    expect(me.body.user).toMatchObject({ email: account.email, role: 'user' });
  });

  it('gives the same credential error for an unknown email and a wrong password', async () => {
    const account = { name: 'Ada', email: 'ada@example.com', password: 'strong passphrase' };
    await request(app).post('/api/auth/register').send(account);
    const responses = await Promise.all([
      request(app).post('/api/auth/login').send({ email: account.email, password: 'wrong password' }),
      request(app).post('/api/auth/login').send({ email: 'unknown@example.com', password: 'wrong password' }),
    ]);
    expect(responses.map((response) => response.status)).toEqual([401, 401]);
    expect(responses[0].body.error).toEqual(responses[1].body.error);
  });

  it('rejects expired and tampered tokens and tokens for deleted users', async () => {
    const account = { name: 'Ada', email: 'ada@example.com', password: 'strong passphrase' };
    const created = await request(app).post('/api/auth/register').send(account);
    const login = await request(app).post('/api/auth/login').send({ email: account.email, password: account.password });
    const expired = jwt.sign({}, 'test-secret-at-least-thirty-two-characters-long', {
      subject: created.body.user.id, algorithm: 'HS256', expiresIn: -1, issuer: 'evc-event-counter', audience: 'evc-web',
    });
    const tampered = `${login.body.token.slice(0, -1)}${login.body.token.endsWith('a') ? 'b' : 'a'}`;
    for (const token of [expired, tampered]) {
      const response = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${token}`);
      expect(response.status).toBe(401);
      expect(response.body.error.code).toBe('AUTH_REQUIRED');
    }
    await database.pool.query('DELETE FROM users WHERE id = $1', [created.body.user.id]);
    expect((await request(app).get('/api/auth/me').set('Authorization', `Bearer ${login.body.token}`)).status).toBe(401);
  });

  it('returns a request ID and a client error for malformed JSON', async () => {
    const response = await request(app).post('/api/auth/login').set('Content-Type', 'application/json').send('{broken');
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(response.body.requestId).toBe(response.headers['x-request-id']);
  });
});
