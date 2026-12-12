import { attachDatabasePool } from '@vercel/functions';
import { createApp } from './create-app.js';
import { getEnvironment } from './config/env.js';
import { createPool } from './db/pool.js';

const environment = getEnvironment();

// A Vercel deployment can run many function instances at once. Keep each
// instance's pool small and use the database provider's pooled URL at runtime.
const pool = createPool(environment.DATABASE_URL, 2);
attachDatabasePool(pool);

export default createApp({
  pool,
  jwtSecret: environment.JWT_SECRET,
  corsOrigin: environment.CORS_ORIGIN,
  trustProxy: 1,
  rateLimitEnabled: true,
});
