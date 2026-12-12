import type { Express, RequestHandler } from 'express';
import type { Pool } from 'pg';
import { z } from 'zod';
import { parsePriceMinor } from '../../domain/money.mjs';
import { parseApiDateTime, parseSearchBoundary } from '../../domain/time.mjs';
import { ApiError } from '../../http/errors.mjs';
import { EventRepository, type EventFilter, type EventInput } from './events.repository.mjs';

const category = z.enum(['concert', 'conference', 'sports', 'theatre', 'other']);
const eventCode = z.string().trim().toUpperCase().regex(/^[A-Z0-9][A-Z0-9-]{2,31}$/);
const uuid = z.uuid();
const commonFields = {
  eventCode,
  name: z.string().trim().min(1).max(200),
  venue: z.string().trim().min(1).max(200),
  category,
  dateTime: z.string(),
  ticketPrice: z.union([z.number(), z.string()]),
};
const createSchema = z.strictObject({ ...commonFields, seatsAvailable: z.number().int().min(1).max(1_000_000) });
const updateSchema = z.strictObject({
  ...commonFields,
  id: uuid.optional(),
  totalSeats: z.number().int().optional(),
  seatsAvailable: z.number().int().optional(),
  status: z.enum(['scheduled', 'cancelled']).optional(),
  currency: z.literal('INR').optional(),
  hasStarted: z.boolean().optional(),
  canBook: z.boolean().optional(),
  createdAt: z.string().optional(),
  updatedAt: z.string().optional(),
});
const seatsSchema = z.strictObject({ seats: z.number().int().min(1).max(1_000_000) });
const searchSchema = z.strictObject({
  name: z.string().trim().min(1).max(200).optional(),
  venue: z.string().trim().min(1).max(200).optional(),
  category: category.optional(),
  from: z.string().optional(),
  to: z.string().optional(),
  minPrice: z.union([z.string(), z.number()]).optional(),
  maxPrice: z.union([z.string(), z.number()]).optional(),
  view: z.enum(['upcoming', 'past', 'cancelled']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

function toEventInput(value: z.infer<typeof createSchema> | z.infer<typeof updateSchema>): EventInput {
  return {
    eventCode: value.eventCode,
    name: value.name,
    venue: value.venue,
    category: value.category,
    dateTime: parseApiDateTime(value.dateTime),
    priceMinor: parsePriceMinor(value.ticketPrice),
  };
}

function parseFilter(query: unknown): EventFilter {
  const value = searchSchema.parse(query);
  const from = value.from ? parseSearchBoundary(value.from, 'from') : undefined;
  const to = value.to ? parseSearchBoundary(value.to, 'to') : undefined;
  if (from && to && from.time > to.time) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'from must not be after to.');
  }
  const minPriceMinor = value.minPrice === undefined ? undefined : parsePriceMinor(value.minPrice, 'minPrice');
  const maxPriceMinor = value.maxPrice === undefined ? undefined : parsePriceMinor(value.maxPrice, 'maxPrice');
  if (minPriceMinor !== undefined && maxPriceMinor !== undefined && minPriceMinor > maxPriceMinor) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'minPrice must not exceed maxPrice.');
  }
  return {
    name: value.name,
    venue: value.venue,
    category: value.category,
    from: from?.time,
    to: to?.time,
    toExclusive: to?.exclusive,
    minPriceMinor,
    maxPriceMinor,
    view: value.view,
    page: value.page,
    pageSize: value.pageSize,
  };
}

export function registerEventRoutes(
  app: Express,
  pool: Pool,
  requireAuth: RequestHandler,
  requireAdmin: RequestHandler,
): void {
  const events = new EventRepository(pool);
  const list: RequestHandler = async (req, res) => {
    const filter = parseFilter(req.query);
    if (filter.view === 'cancelled' && res.locals.user.role !== 'admin') {
      throw new ApiError(403, 'FORBIDDEN', 'Admin access is required.');
    }
    res.json(await events.list(filter));
  };

  app.get('/api/events', requireAuth, list);
  app.get('/api/events/search', requireAuth, list);
  app.get('/api/events/:id', requireAuth, async (req, res) => {
    res.json({ event: await events.findById(uuid.parse(req.params.id)) });
  });
  app.post('/api/events', requireAuth, requireAdmin, async (req, res) => {
    const input = createSchema.parse(req.body);
    const event = await events.create(toEventInput(input), input.seatsAvailable);
    res.status(201).json({ event });
  });
  app.put('/api/events/:id', requireAuth, requireAdmin, async (req, res) => {
    const input = updateSchema.parse(req.body);
    const result = await events.update(uuid.parse(req.params.id), toEventInput(input), {
      seatsAvailable: input.seatsAvailable,
      totalSeats: input.totalSeats,
    });
    res.json(result);
  });
  app.post('/api/events/:id/add-seats', requireAuth, requireAdmin, async (req, res) => {
    const { seats } = seatsSchema.parse(req.body);
    res.json({ event: await events.addSeats(uuid.parse(req.params.id), seats) });
  });
  app.post('/api/events/:id/cancel', requireAuth, requireAdmin, async (req, res) => {
    res.json(await events.cancel(uuid.parse(req.params.id)));
  });
  app.delete('/api/events/:id', requireAuth, requireAdmin, async (req, res) => {
    const id = uuid.parse(req.params.id);
    await events.delete(id);
    res.json({ deleted: true, id });
  });
}
