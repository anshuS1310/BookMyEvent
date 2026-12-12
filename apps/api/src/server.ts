import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './create-app.mjs';
import { getEnvironment } from './config/env.mjs';
import { createPool } from './db/pool.mjs';

const environment = getEnvironment();
const staticDir = environment.NODE_ENV === 'production'
  ? fileURLToPath(new URL('../../web/dist/', import.meta.url))
  : undefined;
if (staticDir && !existsSync(join(staticDir, 'index.html'))) {
  throw new Error('The frontend build is missing. Run pnpm build before starting the production server.');
}
const pool = createPool(environment.DATABASE_URL);
const app = createApp({
  pool,
  jwtSecret: environment.JWT_SECRET,
  corsOrigin: environment.CORS_ORIGIN,
  trustProxy: environment.TRUST_PROXY,
  rateLimitEnabled: environment.NODE_ENV !== 'test',
  staticDir,
});

const server = app.listen(environment.PORT, '0.0.0.0', () => {
  console.info(JSON.stringify({ message: 'EVC API listening', port: environment.PORT }));
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    server.close(() => {
      void pool.end().then(() => process.exit(0));
    });
  });
}
