import { Algorithm, hash } from '@node-rs/argon2';
import { getEnvironment } from '../src/config/env.mjs';
import { createPool } from '../src/db/pool.mjs';

const environment = getEnvironment();
const name = process.env.ADMIN_NAME?.trim();
const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
const password = process.env.ADMIN_PASSWORD;
if (!name || !email || !password || password.length < 8) {
  throw new Error('Set ADMIN_NAME, ADMIN_EMAIL, and ADMIN_PASSWORD (at least 8 characters) before seeding an admin.');
}

const passwordHash = await hash(password, { algorithm: Algorithm.Argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 });
const pool = createPool(environment.DIRECT_DATABASE_URL ?? environment.DATABASE_URL_UNPOOLED ?? environment.DATABASE_URL);
try {
  await pool.query(
    `INSERT INTO users (name, email, password_hash, role) VALUES ($1, $2, $3, 'admin')
     ON CONFLICT (email) DO NOTHING`,
    [name, email, passwordHash],
  );
  console.info('Admin seed completed. Existing accounts were not changed.');
} finally {
  await pool.end();
}
