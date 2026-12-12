import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runner } from 'node-pg-migrate';
import { getEnvironment } from '../src/config/env.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const environment = getEnvironment();

await runner({
  databaseUrl: environment.DIRECT_DATABASE_URL ?? environment.DATABASE_URL_UNPOOLED ?? environment.DATABASE_URL,
  dir: resolve(here, '../migrations'),
  migrationsTable: 'pgmigrations',
  direction: 'up',
});
