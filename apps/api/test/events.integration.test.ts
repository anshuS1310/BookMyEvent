import { randomUUID } from 'node:crypto';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/create-app.mjs';
import { createTestDatabase } from './support/database.js';

const secret = 'test-secret-at-least-thirty-two-characters-long';
const database = createTestDatabase();
const app = createApp({ pool: database.pool, jwtSecret: secret, corsOrigin: 'http://localhost:5173', trustProxy: 0, rateLimitEnabled: false });

beforeAll(() => database.migrate());
beforeEach(() => database.reset());
afterAll(() => database.close());

async function actor(role: 'admin' | 'user') {
  const inserted = await database.pool.query<{ id: string }>(
    `INSERT INTO users (name, email, password_hash, role) VALUES ('Fixture', $1, 'fixture-hash', $2) RETURNING id`,
    [`${randomUUID()}@example.com`, role],
  );
  return jwt.sign({}, secret, { subject: inserted.rows[0].id, algorithm: 'HS256', expiresIn: '1h', issuer: 'evc-event-counter', audience: 'evc-web' });
}

function eventBody(overrides: Record<string, unknown> = {}) {
  return {
    eventCode: `EVC-${randomUUID().slice(0, 8).toUpperCase()}`,
    name: 'The Midnight Sessions',
    venue: 'The Grand Hall',
    category: 'concert',
    dateTime: new Date(Date.now() + 14 * 86_400_000).toISOString(),
    ticketPrice: 19.99,
    seatsAvailable: 5,
    ...overrides,
  };
}

describe('admin events', () => {
  it('protects creation and rejects simultaneous duplicate codes', async () => {
    const admin = await actor('admin');
    const normal = await actor('user');
    const body = eventBody({ eventCode: 'EVC-DUPLICATE' });
    expect((await request(app).post('/api/events').send(body)).status).toBe(401);
    expect((await request(app).post('/api/events').set('Authorization', `Bearer ${normal}`).send(body)).status).toBe(403);

    const results = await Promise.all([1, 2].map(() => request(app).post('/api/events').set('Authorization', `Bearer ${admin}`).send(body)));
    expect(results.map((item) => item.status).sort()).toEqual([201, 409]);
    expect(results.find((item) => item.status === 409)?.body.error.code).toBe('DUPLICATE_EVENT_CODE');
  });

  it('accepts stale seat fields on PUT without changing inventory', async () => {
    const admin = await actor('admin');
    const created = await request(app).post('/api/events').set('Authorization', `Bearer ${admin}`).send(eventBody());
    const event = created.body.event;
    await database.pool.query('UPDATE events SET seats_available = 3 WHERE id = $1', [event.id]);

    const updated = await request(app).put(`/api/events/${event.id}`).set('Authorization', `Bearer ${admin}`).send({
      ...event, name: 'A New Name', ticketPrice: 25.50,
    });
    expect(updated.status).toBe(200);
    expect(updated.body.event).toMatchObject({ name: 'A New Name', seatsAvailable: 3, ticketPrice: 25.5 });
    expect(updated.body.warnings).toHaveLength(1);
  });

  it('adds both capacity and availability, then rejects an invalid increase', async () => {
    const admin = await actor('admin');
    const created = await request(app).post('/api/events').set('Authorization', `Bearer ${admin}`).send(eventBody());
    const id = created.body.event.id;
    const added = await request(app).post(`/api/events/${id}/add-seats`).set('Authorization', `Bearer ${admin}`).send({ seats: 4 });
    expect(added.status).toBe(200);
    expect(added.body.event).toMatchObject({ totalSeats: 9, seatsAvailable: 9 });
    expect((await request(app).post(`/api/events/${id}/add-seats`).set('Authorization', `Bearer ${admin}`).send({ seats: 1.5 })).status).toBe(400);
  });

  it('cancels a booked future event before deletion and retains booking history', async () => {
    const admin = await actor('admin');
    const user = await actor('user');
    const created = await request(app).post('/api/events').set('Authorization', `Bearer ${admin}`).send(eventBody());
    const id = created.body.event.id;
    expect((await request(app).post(`/api/events/${id}/book`).set('Authorization', `Bearer ${user}`).send({ tickets: 2 })).status).toBe(201);
    const blocked = await request(app).delete(`/api/events/${id}`).set('Authorization', `Bearer ${admin}`);
    expect(blocked.status).toBe(409);
    expect(blocked.body.error.code).toBe('EVENT_HAS_CONFIRMED_BOOKINGS');

    const cancelled = await request(app).post(`/api/events/${id}/cancel`).set('Authorization', `Bearer ${admin}`);
    expect(cancelled.status).toBe(200);
    expect(cancelled.body.cancelledBookings).toBe(1);
    expect(cancelled.body.event.seatsAvailable).toBe(5);
    expect((await request(app).delete(`/api/events/${id}`).set('Authorization', `Bearer ${admin}`)).status).toBe(200);

    const history = await request(app).get('/api/bookings/me').set('Authorization', `Bearer ${user}`);
    expect(history.body.data[0]).toMatchObject({ eventRemoved: true, status: 'cancelled', canCancel: false });
  });

  it('rejects past creation and rescheduling to the past', async () => {
    const admin = await actor('admin');
    const past = new Date(Date.now() - 7 * 86_400_000).toISOString();
    const rejected = await request(app).post('/api/events').set('Authorization', `Bearer ${admin}`).send(eventBody({ dateTime: past }));
    expect(rejected.status).toBe(400);
    const created = await request(app).post('/api/events').set('Authorization', `Bearer ${admin}`).send(eventBody());
    const replacement = await request(app).put(`/api/events/${created.body.event.id}`).set('Authorization', `Bearer ${admin}`).send({
      ...eventBody({ dateTime: past }),
    });
    expect(replacement.status).toBe(400);
  });

  it('rejects an event code already used by another event on PUT', async () => {
    const admin = await actor('admin');
    const first = await request(app).post('/api/events').set('Authorization', `Bearer ${admin}`).send(eventBody({ eventCode: 'EVC-ONE' }));
    const second = await request(app).post('/api/events').set('Authorization', `Bearer ${admin}`).send(eventBody({ eventCode: 'EVC-TWO' }));
    const result = await request(app).put(`/api/events/${second.body.event.id}`).set('Authorization', `Bearer ${admin}`)
      .send({ ...second.body.event, eventCode: first.body.event.eventCode });
    expect(result.status).toBe(409);
    expect(result.body.error.code).toBe('DUPLICATE_EVENT_CODE');
  });

  it('never leaves a confirmed booking without an event when deletion races booking', async () => {
    const admin = await actor('admin');
    const user = await actor('user');
    const created = await request(app).post('/api/events').set('Authorization', `Bearer ${admin}`).send(eventBody());
    const id = created.body.event.id;
    const [booking, deletion] = await Promise.all([
      request(app).post(`/api/events/${id}/book`).set('Authorization', `Bearer ${user}`).send({ tickets: 1 }),
      request(app).delete(`/api/events/${id}`).set('Authorization', `Bearer ${admin}`),
    ]);
    expect([[201, 409], [404, 200]]).toContainEqual([booking.status, deletion.status]);
    const orphaned = await database.pool.query(
      "SELECT id FROM bookings WHERE status = 'confirmed' AND event_id IS NULL",
    );
    expect(orphaned.rowCount).toBe(0);
  });
});

describe('event search', () => {
  it('can show past events and validates reversed ranges', async () => {
    const admin = await actor('admin');
    const user = await actor('user');
    await request(app).post('/api/events').set('Authorization', `Bearer ${admin}`).send(eventBody({ name: 'Future Concert' }));
    await database.pool.query(
      `INSERT INTO events (event_code, name, venue, category, starts_at, ticket_price_minor, total_seats, seats_available)
       VALUES ('EVC-PAST-001', 'Past Theatre', 'Old Hall', 'theatre', clock_timestamp() - interval '7 days', 5000, 20, 20)`,
    );
    const upcoming = await request(app).get('/api/events').set('Authorization', `Bearer ${user}`);
    expect(upcoming.body.data).toHaveLength(1);
    const past = await request(app).get('/api/events/search?view=past').set('Authorization', `Bearer ${user}`);
    expect(past.body.data[0]).toMatchObject({ name: 'Past Theatre', hasStarted: true, canBook: false });
    const bad = await request(app).get('/api/events/search?from=2027-12-31&to=2027-01-01').set('Authorization', `Bearer ${user}`);
    expect(bad.status).toBe(400);
  });

  it('combines text, category and price filters and rejects unknown parameters', async () => {
    const admin = await actor('admin');
    const user = await actor('user');
    await request(app).post('/api/events').set('Authorization', `Bearer ${admin}`)
      .send(eventBody({ name: 'Blue Jazz', venue: 'River Room', category: 'concert', ticketPrice: 49.99 }));
    await request(app).post('/api/events').set('Authorization', `Bearer ${admin}`)
      .send(eventBody({ name: 'Blue Ideas', venue: 'River Room', category: 'conference', ticketPrice: 9.99 }));
    const found = await request(app).get('/api/events/search?name=blue&venue=river&category=concert&minPrice=40&maxPrice=50')
      .set('Authorization', `Bearer ${user}`);
    expect(found.status).toBe(200);
    expect(found.body.data).toHaveLength(1);
    expect(found.body.data[0].name).toBe('Blue Jazz');
    expect((await request(app).get('/api/events/search?unknown=value').set('Authorization', `Bearer ${user}`)).status).toBe(400);
  });
});
