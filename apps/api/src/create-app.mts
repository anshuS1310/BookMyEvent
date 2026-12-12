import { randomUUID } from 'node:crypto';
import { extname, join } from 'node:path';
import cors from 'cors';
import express, { type ErrorRequestHandler, type RequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import helmet from 'helmet';
import type { Pool } from 'pg';
import { z, ZodError } from 'zod';
import { ApiError } from './http/errors.mjs';
import { AuthRepository, type PublicUser } from './modules/auth/auth.repository.mjs';
import { AuthService } from './modules/auth/auth.service.mjs';
import { registerBookingRoutes } from './modules/bookings/bookings.routes.mjs';
import { registerEventRoutes } from './modules/events/events.routes.mjs';

export interface AppOptions {
  pool: Pool;
  jwtSecret: string;
  corsOrigin?: string;
  trustProxy: number;
  rateLimitEnabled: boolean;
  staticDir?: string;
}

const registrationSchema = z.strictObject({
  name: z.string().trim().min(1).max(100),
  email: z.email().trim().toLowerCase(),
  password: z.string().min(8).max(128),
});
const loginSchema = z.strictObject({
  email: z.email().trim().toLowerCase(),
  password: z.string().min(1),
});

export function createApp(options: AppOptions) {
  const app = express();
  const auth = new AuthService(new AuthRepository(options.pool), options.jwtSecret);
  app.disable('x-powered-by');
  app.set('trust proxy', options.trustProxy);
  app.use(helmet({ contentSecurityPolicy: options.staticDir ? {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'"],
      fontSrc: ["'self'"],
      imgSrc: ["'self'", 'data:'],
      connectSrc: ["'self'"],
      objectSrc: ["'none'"],
      baseUri: ["'self'"],
      frameAncestors: ["'none'"],
    },
  } : false }));
  if (options.corsOrigin) app.use(cors({ origin: options.corsOrigin }));
  app.use((req, res, next) => {
    const requestId = randomUUID();
    res.locals.requestId = requestId;
    res.setHeader('X-Request-ID', requestId);
    const started = Date.now();
    res.on('finish', () => {
      console.info(JSON.stringify({ requestId, method: req.method, path: req.path, status: res.statusCode, durationMs: Date.now() - started }));
    });
    next();
  });
  app.use(express.json({ limit: '32kb' }));

  const authLimiter = options.rateLimitEnabled
    ? rateLimit({
      windowMs: 15 * 60_000,
      limit: 20,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      handler: (_req, res) => res.status(429).json({
        error: { code: 'RATE_LIMITED', message: 'Too many attempts. Please try again later.' },
        requestId: res.locals.requestId,
      }),
    })
    : ((_: unknown, __: unknown, next: () => void) => next()) as RequestHandler;

  const requireAuth: RequestHandler = async (req, res, next) => {
    const match = /^Bearer (.+)$/i.exec(req.header('Authorization') ?? '');
    if (!match) throw new ApiError(401, 'AUTH_REQUIRED', 'Please sign in.');
    res.locals.user = await auth.authenticate(match[1]);
    next();
  };
  const requireAdmin: RequestHandler = (_req, res, next) => {
    if ((res.locals.user as PublicUser | undefined)?.role !== 'admin') {
      throw new ApiError(403, 'FORBIDDEN', 'Admin access is required.');
    }
    next();
  };

  app.get('/health/live', (_req, res) => res.json({ status: 'ok' }));
  app.get('/health/ready', async (_req, res) => {
    await options.pool.query('SELECT 1');
    res.json({ status: 'ok' });
  });

  app.post('/api/auth/register', authLimiter, async (req, res) => {
    const user = await auth.register(registrationSchema.parse(req.body));
    res.status(201).json({ user });
  });
  app.post('/api/auth/login', authLimiter, async (req, res) => {
    res.json(await auth.login(loginSchema.parse(req.body)));
  });
  app.get('/api/auth/me', requireAuth, (_req, res) => {
    res.json({ user: res.locals.user as PublicUser });
  });

  registerEventRoutes(app, options.pool, requireAuth, requireAdmin);
  registerBookingRoutes(app, options.pool, requireAuth);

  if (options.staticDir) {
    const indexPath = join(options.staticDir, 'index.html');
    app.use(express.static(options.staticDir, { index: false }));
    app.use((req, res, next) => {
      if ((req.method !== 'GET' && req.method !== 'HEAD')
        || req.path === '/api' || req.path.startsWith('/api/')
        || req.path === '/health' || req.path.startsWith('/health/')
        || extname(req.path)) return next();
      res.setHeader('Cache-Control', 'no-store');
      res.sendFile(indexPath);
    });
  }

  app.use((_req, _res, next) => next(new ApiError(404, 'NOT_FOUND', 'Route not found.')));

  const errorHandler: ErrorRequestHandler = (error: unknown, _req, res, next) => {
    if (res.headersSent) return next(error);
    const requestId = res.locals.requestId as string | undefined;
    if (error instanceof SyntaxError && 'status' in error && error.status === 400) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Malformed JSON body.' }, requestId });
      return;
    }
    if (error instanceof Error && 'status' in error && error.status === 413) {
      res.status(413).json({ error: { code: 'BODY_TOO_LARGE', message: 'Request body is too large.' }, requestId });
      return;
    }
    if (error instanceof ZodError) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid request.', details: error.issues }, requestId });
      return;
    }
    if (error instanceof ApiError) {
      res.status(error.status).json({ error: { code: error.code, message: error.message }, requestId });
      return;
    }
    console.error(JSON.stringify({ requestId, error: error instanceof Error ? error.message : String(error) }));
    res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Something went wrong.' }, requestId });
  };
  app.use(errorHandler);
  return app;
}
