import request from 'supertest';
import jwt from 'jsonwebtoken';
import { beforeAll, beforeEach, afterAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/create-app.mjs';
import { createTestDatabase } from './support/database.js';

const secret = 'test-secret-at-least-thirty-two-characters-long';
const database = createTestDatabase();
const app = createApp({ pool: database.pool, jwtSecret: secret, corsOrigin: 'http://localhost:5173', trustProxy: 0, rateLimitEnabled: false });

beforeAll(() => database.migrate());
beforeEach(() => database.reset());
afterAll(() => database.close());

async function user(role: 'user' | 'admin' = 'user') {
  const result = await database.pool.query<{ id: string }>(
    `INSERT INTO users (name, email, password_hash, role) VALUES ($1, $2, 'fixture-hash', $3) RETURNING id`,
    ['Fixture User', `${crypto.randomUUID()}@example.com`, role],
  );
  const id = result.rows[0].id;
  const token = jwt.sign({}, secret, { subject: id, algorithm: 'HS256', expiresIn: '1h', issuer: 'evc-event-counter', audience: 'evc-web' });
  return { id, token };
}

async function event(seats: number, priceMinor = 1999, startsInDays = 7) {
  const result = await database.pool.query<{ id: string }>(
    `INSERT INTO events (event_code, name, venue, category, starts_at, ticket_price_minor, total_seats, seats_available)
     VALUES ($1, 'EVC Live', 'Grand Hall', 'concert', clock_timestamp() + ($2 || ' days')::interval, $3, $4, $4)
     RETURNING id`,
    [`EVT-${crypto.randomUUID().slice(0, 8).toUpperCase()}`, startsInDays, priceMinor, seats],
  );
  return result.rows[0].id;
}

describe('bookings', () => {
  it('books tickets with the price snapshot and updated seats', async () => {
    const customer = await user();
    const eventId = await event(4);

    const response = await request(app).post(`/api/events/${eventId}/book`)
      .set('Authorization', `Bearer ${customer.token}`).send({ tickets: 2 });
    expect(response.status).toBe(201);
    expect(response.body.seatsRemaining).toBe(2);
    expect(response.body.booking).toMatchObject({ tickets: 2, totalPrice: 39.98, status: 'confirmed' });

    await database.pool.query('UPDATE events SET ticket_price_minor = 2999 WHERE id = $1', [eventId]);
    const history = await request(app).get('/api/bookings/me').set('Authorization', `Bearer ${customer.token}`);
    expect(history.status).toBe(200);
    expect(history.body.data[0].totalPrice).toBe(39.98);
  });

  it('allows only one of two simultaneous requests for the final seat', async () => {
    const [first, second] = await Promise.all([user(), user()]);
    const eventId = await event(1);
    const responses = await Promise.all([first, second].map((customer) => request(app)
      .post(`/api/events/${eventId}/book`).set('Authorization', `Bearer ${customer.token}`).send({ tickets: 1 })));
    expect(responses.map((result) => result.status).sort()).toEqual([201, 409]);
    const remaining = await database.pool.query<{ seats_available: number }>('SELECT seats_available FROM events WHERE id = $1', [eventId]);
    expect(remaining.rows[0].seats_available).toBe(0);
  });

  it('rejects invalid ticket counts without changing seats', async () => {
    const customer = await user();
    const eventId = await event(3);
    for (const tickets of [0, -1, 1.5, 1e20, 'abc', 4]) {
      const response = await request(app).post(`/api/events/${eventId}/book`)
        .set('Authorization', `Bearer ${customer.token}`).send({ tickets });
      expect(response.status).toBeGreaterThanOrEqual(400);
    }
    const remaining = await database.pool.query<{ seats_available: number }>('SELECT seats_available FROM events WHERE id = $1', [eventId]);
    expect(remaining.rows[0].seats_available).toBe(3);
  });

  it('rejects booking a started event and does not create a record', async () => {
    const customer = await user();
    const eventId = await event(3, 1999, -1);
    const response = await request(app).post(`/api/events/${eventId}/book`)
      .set('Authorization', `Bearer ${customer.token}`).send({ tickets: 1 });
    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('EVENT_STARTED');
    const rows = await database.pool.query<{ seats_available: number }>('SELECT seats_available FROM events WHERE id = $1', [eventId]);
    expect(rows.rows[0].seats_available).toBe(3);
    const bookings = await database.pool.query('SELECT id FROM bookings WHERE event_id = $1', [eventId]);
    expect(bookings.rowCount).toBe(0);
  });

  it('allows exactly the available seats across multiple concurrent customers', async () => {
    const customers = await Promise.all(Array.from({ length: 6 }, () => user()));
    const eventId = await event(3);
    const responses = await Promise.all(customers.map((customer) => request(app)
      .post(`/api/events/${eventId}/book`).set('Authorization', `Bearer ${customer.token}`).send({ tickets: 1 })));
    expect(responses.filter((response) => response.status === 201)).toHaveLength(3);
    expect(responses.filter((response) => response.status === 409)).toHaveLength(3);
    const count = await database.pool.query<{ seats_available: number }>('SELECT seats_available FROM events WHERE id = $1', [eventId]);
    expect(count.rows[0].seats_available).toBe(0);
  });

  it('cancels once, returns seats, and hides another user\'s booking', async () => {
    const owner = await user();
    const stranger = await user();
    const eventId = await event(2);
    const booked = await request(app).post(`/api/events/${eventId}/book`)
      .set('Authorization', `Bearer ${owner.token}`).send({ tickets: 1 });
    const bookingId = booked.body.booking.id;

    const forbidden = await request(app).post(`/api/bookings/${bookingId}/cancel`)
      .set('Authorization', `Bearer ${stranger.token}`);
    expect(forbidden.status).toBe(404);
    const cancelled = await request(app).post(`/api/bookings/${bookingId}/cancel`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(cancelled.status).toBe(200);
    expect(cancelled.body.seatsRemaining).toBe(2);
    const twice = await request(app).post(`/api/bookings/${bookingId}/cancel`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(twice.status).toBe(409);
  });

  it('returns seats once when user cancellation races event cancellation', async () => {
    const owner = await user();
    const admin = await user('admin');
    const eventId = await event(3);
    const booked = await request(app).post(`/api/events/${eventId}/book`)
      .set('Authorization', `Bearer ${owner.token}`).send({ tickets: 2 });
    const bookingId = booked.body.booking.id;
    const [individual, entireEvent] = await Promise.all([
      request(app).post(`/api/bookings/${bookingId}/cancel`).set('Authorization', `Bearer ${owner.token}`),
      request(app).post(`/api/events/${eventId}/cancel`).set('Authorization', `Bearer ${admin.token}`),
    ]);
    expect([200, 409]).toContain(individual.status);
    expect(entireEvent.status).toBe(200);
    const state = await database.pool.query<{ seats_available: number; total_seats: number; status: string }>(
      'SELECT seats_available, total_seats, status FROM events WHERE id = $1', [eventId],
    );
    expect(state.rows[0]).toMatchObject({ seats_available: 3, total_seats: 3, status: 'cancelled' });
    const booking = await database.pool.query<{ status: string }>('SELECT status FROM bookings WHERE id = $1', [bookingId]);
    expect(booking.rows[0].status).toBe('cancelled');
  });
});
