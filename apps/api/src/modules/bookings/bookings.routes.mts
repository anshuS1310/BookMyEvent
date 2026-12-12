import type { Express, RequestHandler } from 'express';
import type { Pool } from 'pg';
import { z } from 'zod';
import type { PublicUser } from '../auth/auth.repository.mjs';
import { BookingRepository } from './bookings.repository.mjs';

const uuid = z.uuid();
const bookSchema = z.strictObject({ tickets: z.number().int().min(1).max(1_000_000) });
const pagingSchema = z.strictObject({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export function registerBookingRoutes(app: Express, pool: Pool, requireAuth: RequestHandler): void {
  const bookings = new BookingRepository(pool);
  app.post('/api/events/:id/book', requireAuth, async (req, res) => {
    const { tickets } = bookSchema.parse(req.body);
    const user = res.locals.user as PublicUser;
    const result = await bookings.book(uuid.parse(req.params.id), user.id, tickets);
    res.status(201).json(result);
  });
  app.get('/api/bookings/me', requireAuth, async (req, res) => {
    const { page, pageSize } = pagingSchema.parse(req.query);
    const user = res.locals.user as PublicUser;
    res.json(await bookings.listForUser(user.id, page, pageSize));
  });
  app.post('/api/bookings/:id/cancel', requireAuth, async (req, res) => {
    const user = res.locals.user as PublicUser;
    res.json(await bookings.cancel(uuid.parse(req.params.id), user.id));
  });
}
