import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runner } from 'node-pg-migrate';
import { Pool } from 'pg';
import { getEnvironment } from '../../src/config/env.mjs';
import { createPool } from '../../src/db/pool.mjs';

const here = dirname(fileURLToPath(import.meta.url));

export function createTestDatabase() {
  const url = getEnvironment().TEST_DATABASE_URL;
  if (!url) throw new Error('TEST_DATABASE_URL is required for integration tests');
  const pool: Pool = createPool(url, 30);

  return {
    pool,
    async migrate() {
      await runner({ databaseUrl: url, dir: resolve(here, '../../migrations'), migrationsTable: 'pgmigrations', direction: 'up' });
    },
    async reset() {
      await pool.query('TRUNCATE bookings, events, users RESTART IDENTITY CASCADE');
    },
    async close() {
      await pool.end();
    },
  };
}
