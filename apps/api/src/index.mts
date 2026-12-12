import * as createAppExports from './create-app.js';
import { getEnvironment } from './config/env.js';
import { createPool } from './db/pool.js';

const environment = getEnvironment();
const compatibleExports = createAppExports as unknown as {
  createApp?: typeof createAppExports.createApp;
  default?: unknown;
};
const defaultExport = compatibleExports.default;
const createApp = compatibleExports.createApp
  ?? (typeof defaultExport === 'function'
    ? defaultExport as typeof createAppExports.createApp
    : defaultExport !== null && typeof defaultExport === 'object'
      ? (defaultExport as { createApp?: typeof createAppExports.createApp }).createApp
      : undefined);
if (!createApp) throw new TypeError('The API app module does not export createApp.');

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
