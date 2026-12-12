import type { Pool, PoolClient } from 'pg';
import { inTransaction } from '../../db/pool.mjs';
import { ApiError, isUniqueViolation } from '../../http/errors.mjs';
import { decimalAmount, parseDatabaseMinor } from '../../domain/money.mjs';

export type Category = 'concert' | 'conference' | 'sports' | 'theatre' | 'other';
export type EventStatus = 'scheduled' | 'cancelled';
export type EventView = 'upcoming' | 'past' | 'cancelled';

export interface EventInput {
  eventCode: string;
  name: string;
  venue: string;
  category: Category;
  dateTime: string;
  priceMinor: number;
}

export interface EventRow {
  id: string;
  event_code: string;
  name: string;
  venue: string;
  category: Category;
  starts_at: Date;
  ticket_price_minor: string;
  total_seats: number;
  seats_available: number;
  status: EventStatus;
  created_at: Date;
  updated_at: Date;
  has_started: boolean;
  can_book: boolean;
}

export interface EventDto {
  id: string;
  eventCode: string;
  name: string;
  venue: string;
  category: Category;
  dateTime: string;
  ticketPrice: number;
  currency: 'INR';
  totalSeats: number;
  seatsAvailable: number;
  status: EventStatus;
  hasStarted: boolean;
  canBook: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface EventFilter {
  name?: string;
  venue?: string;
  category?: Category;
  from?: string;
  to?: string;
  toExclusive?: boolean;
  minPriceMinor?: number;
  maxPriceMinor?: number;
  view?: EventView;
  page: number;
  pageSize: number;
}

const selected = `e.*, (e.starts_at <= clock_timestamp()) AS has_started,
  (e.status = 'scheduled' AND e.starts_at > clock_timestamp() AND e.seats_available > 0) AS can_book`;

function dto(row: EventRow): EventDto {
  return {
    id: row.id,
    eventCode: row.event_code,
    name: row.name,
    venue: row.venue,
    category: row.category,
    dateTime: row.starts_at.toISOString(),
    ticketPrice: decimalAmount(parseDatabaseMinor(row.ticket_price_minor)),
    currency: 'INR',
    totalSeats: row.total_seats,
    seatsAvailable: row.seats_available,
    status: row.status,
    hasStarted: row.has_started,
    canBook: row.can_book,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

function escapeLike(value: string): string {
  return value.replace(/[#!%_]/g, (character) => `#${character}`);
}

export class EventRepository {
  constructor(private readonly pool: Pool) {}

  async create(input: EventInput, seats: number): Promise<EventDto> {
    try {
      const result = await this.pool.query<EventRow>(
        `INSERT INTO events (event_code, name, venue, category, starts_at, ticket_price_minor, total_seats, seats_available)
         SELECT $1, $2, $3, $4, $5::timestamptz, $6, $7, $7
         WHERE $5::timestamptz > clock_timestamp()
         RETURNING *, (starts_at <= clock_timestamp()) AS has_started,
           (status = 'scheduled' AND starts_at > clock_timestamp() AND seats_available > 0) AS can_book`,
        [input.eventCode, input.name, input.venue, input.category, input.dateTime, input.priceMinor, seats],
      );
      if (!result.rows[0]) throw new ApiError(400, 'EVENT_MUST_BE_FUTURE', 'The event must start in the future.');
      return dto(result.rows[0]);
    } catch (error) {
      if (isUniqueViolation(error, 'events_event_code_key')) {
        throw new ApiError(409, 'DUPLICATE_EVENT_CODE', 'This event code is already in use.');
      }
      throw error;
    }
  }

  async findById(id: string): Promise<EventDto> {
    const result = await this.pool.query<EventRow>(`SELECT ${selected} FROM events e WHERE e.id = $1`, [id]);
    if (!result.rows[0]) throw new ApiError(404, 'EVENT_NOT_FOUND', 'Event not found.');
    return dto(result.rows[0]);
  }

  async list(filter: EventFilter): Promise<{ data: EventDto[]; meta: { page: number; pageSize: number; total: number } }> {
    const values: unknown[] = [];
    const clauses: string[] = [];
    const bind = (value: unknown) => { values.push(value); return `$${values.length}`; };

    if (filter.view === 'past') clauses.push('e.status = \'scheduled\' AND e.starts_at <= clock_timestamp()');
    else if (filter.view === 'cancelled') clauses.push('e.status = \'cancelled\'');
    else if (filter.view === 'upcoming' || (!filter.from && !filter.to)) clauses.push('e.status = \'scheduled\' AND e.starts_at > clock_timestamp()');
    else clauses.push('e.status = \'scheduled\'');

    if (filter.name) clauses.push(`e.name ILIKE ${bind(`%${escapeLike(filter.name)}%`)} ESCAPE '#'`);
    if (filter.venue) clauses.push(`e.venue ILIKE ${bind(`%${escapeLike(filter.venue)}%`)} ESCAPE '#'`);
    if (filter.category) clauses.push(`e.category = ${bind(filter.category)}`);
    if (filter.from) clauses.push(`e.starts_at >= ${bind(filter.from)}::timestamptz`);
    if (filter.to) clauses.push(`e.starts_at ${filter.toExclusive ? '<' : '<='} ${bind(filter.to)}::timestamptz`);
    if (filter.minPriceMinor !== undefined) clauses.push(`e.ticket_price_minor >= ${bind(filter.minPriceMinor)}`);
    if (filter.maxPriceMinor !== undefined) clauses.push(`e.ticket_price_minor <= ${bind(filter.maxPriceMinor)}`);

    const where = `WHERE ${clauses.join(' AND ')}`;
    const count = await this.pool.query<{ total: string }>(`SELECT count(*)::text AS total FROM events e ${where}`, values);
    const descending = filter.view === 'past' || filter.view === 'cancelled';
    const limit = bind(filter.pageSize);
    const offset = bind((filter.page - 1) * filter.pageSize);
    const result = await this.pool.query<EventRow>(
      `SELECT ${selected} FROM events e ${where} ORDER BY e.starts_at ${descending ? 'DESC' : 'ASC'}, e.id ${descending ? 'DESC' : 'ASC'} LIMIT ${limit} OFFSET ${offset}`,
      values,
    );
    return { data: result.rows.map(dto), meta: { page: filter.page, pageSize: filter.pageSize, total: Number(count.rows[0].total) } };
  }

  async update(id: string, input: EventInput, suppliedSeats: { seatsAvailable?: number; totalSeats?: number }): Promise<{ event: EventDto; warnings: string[] }> {
    try {
      return await inTransaction(this.pool, async (client) => {
        const current = await this.lockEvent(client, id);
        this.requireEditable(current);
        const warnings: string[] = [];
        if ((suppliedSeats.seatsAvailable !== undefined && suppliedSeats.seatsAvailable !== current.seats_available)
          || (suppliedSeats.totalSeats !== undefined && suppliedSeats.totalSeats !== current.total_seats)) {
          warnings.push('Inventory fields are read-only on PUT and were ignored. Use add-seats to increase capacity.');
        }
        const result = await client.query<EventRow>(
          `UPDATE events SET event_code = $2, name = $3, venue = $4, category = $5,
             starts_at = $6::timestamptz, ticket_price_minor = $7, updated_at = clock_timestamp()
           WHERE id = $1 AND status = 'scheduled' AND starts_at > clock_timestamp()
             AND $6::timestamptz > clock_timestamp()
           RETURNING *, (starts_at <= clock_timestamp()) AS has_started,
             (status = 'scheduled' AND starts_at > clock_timestamp() AND seats_available > 0) AS can_book`,
          [id, input.eventCode, input.name, input.venue, input.category, input.dateTime, input.priceMinor],
        );
        if (!result.rows[0]) {
          const currentTime = await client.query<{ has_started: boolean }>(
            'SELECT starts_at <= clock_timestamp() AS has_started FROM events WHERE id = $1', [id],
          );
          if (currentTime.rows[0]?.has_started) throw new ApiError(409, 'EVENT_STARTED', 'This event has already started.');
          throw new ApiError(400, 'EVENT_MUST_BE_FUTURE', 'The replacement date must be in the future.');
        }
        return { event: dto(result.rows[0]), warnings };
      });
    } catch (error) {
      if (isUniqueViolation(error, 'events_event_code_key')) {
        throw new ApiError(409, 'DUPLICATE_EVENT_CODE', 'This event code is already in use.');
      }
      throw error;
    }
  }

  async addSeats(id: string, seats: number): Promise<EventDto> {
    return inTransaction(this.pool, async (client) => {
      const current = await this.lockEvent(client, id);
      this.requireEditable(current);
      if (current.total_seats + seats > 1_000_000) {
        throw new ApiError(409, 'CAPACITY_LIMIT', 'An event cannot exceed 1,000,000 total seats.');
      }
      const result = await client.query<EventRow>(
        `UPDATE events SET total_seats = total_seats + $2, seats_available = seats_available + $2,
           updated_at = clock_timestamp()
         WHERE id = $1 AND status = 'scheduled' AND starts_at > clock_timestamp()
         RETURNING *, (starts_at <= clock_timestamp()) AS has_started,
           (status = 'scheduled' AND starts_at > clock_timestamp() AND seats_available > 0) AS can_book`,
        [id, seats],
      );
      if (!result.rows[0]) throw new ApiError(409, 'EVENT_STARTED', 'This event has already started.');
      return dto(result.rows[0]);
    });
  }

  async cancel(id: string): Promise<{ event: EventDto; cancelledBookings: number }> {
    return inTransaction(this.pool, async (client) => {
      const current = await this.lockEvent(client, id);
      this.requireEditable(current);
      // Event row is locked before any booking rows, matching individual cancellation.
      const changed = await client.query<{ tickets: number }>(
        `UPDATE bookings SET status = 'cancelled', cancelled_at = clock_timestamp(), cancellation_reason = 'event_cancelled'
         WHERE event_id = $1 AND status = 'confirmed' RETURNING tickets`,
        [id],
      );
      const returnedSeats = changed.rows.reduce((total, row) => total + row.tickets, 0);
      const result = await client.query<EventRow>(
        `UPDATE events SET status = 'cancelled', seats_available = seats_available + $2,
           updated_at = clock_timestamp()
         WHERE id = $1 AND status = 'scheduled' AND starts_at > clock_timestamp()
         RETURNING *, (starts_at <= clock_timestamp()) AS has_started, false AS can_book`,
        [id, returnedSeats],
      );
      if (!result.rows[0]) throw new ApiError(409, 'EVENT_STARTED', 'This event has already started.');
      return { event: dto(result.rows[0]), cancelledBookings: changed.rowCount ?? 0 };
    });
  }

  async delete(id: string): Promise<void> {
    await inTransaction(this.pool, async (client) => {
      const current = await this.lockEvent(client, id);
      const confirmed = await client.query<{ exists: boolean }>(
        `SELECT EXISTS (SELECT 1 FROM bookings WHERE event_id = $1 AND status = 'confirmed') AS exists`, [id],
      );
      if (confirmed.rows[0].exists) {
        const message = current.has_started
          ? 'Finished events with confirmed bookings remain in history.'
          : 'Cancel this future event before deleting it.';
        throw new ApiError(409, 'EVENT_HAS_CONFIRMED_BOOKINGS', message);
      }
      await client.query('DELETE FROM events WHERE id = $1', [id]);
    });
  }

  private async lockEvent(client: PoolClient, id: string): Promise<EventRow> {
    const result = await client.query<EventRow>(
      `SELECT ${selected} FROM events e WHERE e.id = $1 FOR UPDATE`, [id],
    );
    if (!result.rows[0]) throw new ApiError(404, 'EVENT_NOT_FOUND', 'Event not found.');
    return result.rows[0];
  }

  private requireEditable(event: EventRow): void {
    if (event.status === 'cancelled') throw new ApiError(409, 'EVENT_CANCELLED', 'This event has been cancelled.');
    if (event.has_started) throw new ApiError(409, 'EVENT_STARTED', 'This event has already started.');
  }
}
