import { fileURLToPath } from 'node:url';
import { config as loadDotEnv } from 'dotenv';
import { z } from 'zod';

// The same root file is found from both src/ and compiled dist/.
loadDotEnv({ path: fileURLToPath(new URL('../../../../.env', import.meta.url)), quiet: true });

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  DATABASE_URL: z.url(),
  DIRECT_DATABASE_URL: z.url().optional(),
  DATABASE_URL_UNPOOLED: z.url().optional(),
  TEST_DATABASE_URL: z.url().optional(),
  JWT_SECRET: z.string().min(32),
  CORS_ORIGIN: z.url().optional(),
  TRUST_PROXY: z.coerce.number().int().min(0).default(0),
  APP_CURRENCY: z.literal('INR').default('INR'),
});

export type Environment = z.infer<typeof schema>;

export function getEnvironment(): Environment {
  return schema.parse(process.env);
}
