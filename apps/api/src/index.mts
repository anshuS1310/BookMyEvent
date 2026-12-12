import { createApp } from './create-app.mjs';
import { getEnvironment } from './config/env.mjs';
import { createPool } from './db/pool.mjs';

const environment = getEnvironment();
// Vercel can run many instances at once. Keep each pool small and use Neon's
// pooled URL; node-postgres closes idle clients after its idle timeout.
const pool = createPool(environment.DATABASE_URL, 2);

export default createApp({
  pool,
  jwtSecret: environment.JWT_SECRET,
  corsOrigin: environment.CORS_ORIGIN,
  trustProxy: 1,
  rateLimitEnabled: true,
});
