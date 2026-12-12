import { Algorithm, hash } from '@node-rs/argon2';
import { getEnvironment } from '../src/config/env.mjs';
import { createPool, inTransaction } from '../src/db/pool.mjs';

const environment = getEnvironment();
if (environment.NODE_ENV === 'production') {
  throw new Error('The demo seed is disabled in production.');
}

const pool = createPool(environment.DATABASE_URL);
const hashOptions = { algorithm: Algorithm.Argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 };

try {
  await inTransaction(pool, async (client) => {
    const accounts = [
      { name: 'EVC Admin', email: 'admin@evc.demo', password: 'DemoAdmin123!', role: 'admin' },
      { name: 'EVC Guest', email: 'user@evc.demo', password: 'DemoUser123!', role: 'user' },
    ] as const;
    for (const account of accounts) {
      const passwordHash = await hash(account.password, hashOptions);
      await client.query(
        `INSERT INTO users (name, email, password_hash, role) VALUES ($1, $2, $3, $4)
         ON CONFLICT (email) DO NOTHING`,
        [account.name, account.email, passwordHash, account.role],
      );
    }

    const events = [
      { code: 'EVC-LIVE-001', name: 'The Midnight Sessions', venue: 'The Velvet Room', category: 'concert', days: 18, price: 149900, total: 120, available: 118 },
      { code: 'EVC-TALK-002', name: 'Ideas in Motion', venue: 'The Forum', category: 'conference', days: 26, price: 69900, total: 240, available: 240 },
      { code: 'EVC-SPORT-003', name: 'City Finals', venue: 'North Arena', category: 'sports', days: 12, price: 89900, total: 20, available: 0 },
      { code: 'EVC-STAGE-004', name: 'A Midsummer Night', venue: 'Playhouse One', category: 'theatre', days: -8, price: 49900, total: 80, available: 79 },
      { code: 'EVC-OTHER-005', name: 'The Sunday Social', venue: 'Garden House', category: 'other', days: 34, price: 0, total: 75, available: 75 },
    ] as const;
    for (const event of events) {
      await client.query(
        `INSERT INTO events (event_code, name, venue, category, starts_at, ticket_price_minor, total_seats, seats_available)
         VALUES ($1, $2, $3, $4, clock_timestamp() + ($5 || ' days')::interval,
           $6, $7, $8)
         ON CONFLICT (event_code) DO NOTHING`,
        [event.code, event.name, event.venue, event.category, event.days, event.price, event.total, event.available],
      );
    }

    const guest = await client.query<{ id: string }>('SELECT id FROM users WHERE email = $1', ['user@evc.demo']);
    const examples = [
      { code: 'EVC-LIVE-001', tickets: 2, status: 'confirmed', reason: null },
      { code: 'EVC-LIVE-001', tickets: 1, status: 'cancelled', reason: 'user' },
      { code: 'EVC-SPORT-003', tickets: 20, status: 'confirmed', reason: null },
      { code: 'EVC-STAGE-004', tickets: 1, status: 'confirmed', reason: null },
    ] as const;
    for (const example of examples) {
      const event = await client.query<{
        id: string; event_code: string; name: string; venue: string; category: string; starts_at: Date; ticket_price_minor: string;
      }>('SELECT id, event_code, name, venue, category, starts_at, ticket_price_minor FROM events WHERE event_code = $1', [example.code]);
      const value = event.rows[0];
      const exists = await client.query<{ exists: boolean }>(
        `SELECT EXISTS (SELECT 1 FROM bookings WHERE user_id = $1 AND original_event_id = $2 AND tickets = $3 AND status = $4) AS exists`,
        [guest.rows[0].id, value.id, example.tickets, example.status],
      );
      if (exists.rows[0].exists) continue;
      await client.query(
        `INSERT INTO bookings (user_id, event_id, original_event_id, event_code, event_name, event_venue,
           event_category, event_starts_at, tickets, unit_price_minor, total_price_minor, status,
           cancelled_at, cancellation_reason)
         VALUES ($1, $2, $2, $3, $4, $5, $6, $7, $8::integer, $9::bigint, $9::bigint * $8::integer,
           $10, CASE WHEN $10 = 'cancelled' THEN clock_timestamp() ELSE NULL END, $11)`,
        [guest.rows[0].id, value.id, value.event_code, value.name, value.venue, value.category,
          value.starts_at, example.tickets, value.ticket_price_minor, example.status, example.reason],
      );
    }
  });
  console.info('Demo data is ready. admin@evc.demo / DemoAdmin123! and user@evc.demo / DemoUser123!');
} finally {
  await pool.end();
}
