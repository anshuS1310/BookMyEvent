import type { Pool } from 'pg';
import { inTransaction } from '../../db/pool.mjs';
import { decimalAmount, parseDatabaseMinor } from '../../domain/money.mjs';
import { ApiError } from '../../http/errors.mjs';

interface ReservedEvent {
  id: string;
  event_code: string;
  name: string;
  venue: string;
  category: 'concert' | 'conference' | 'sports' | 'theatre' | 'other';
  starts_at: Date;
  ticket_price_minor: string;
  seats_available: number;
}

interface BookingRow {
  id: string;
  user_id: string;
  event_id: string | null;
  original_event_id: string;
  event_code: string;
  event_name: string;
  event_venue: string;
  event_category: 'concert' | 'conference' | 'sports' | 'theatre' | 'other';
  event_starts_at: Date;
  tickets: number;
  unit_price_minor: string;
  total_price_minor: string;
  booked_at: Date;
  status: 'confirmed' | 'cancelled';
  cancelled_at: Date | null;
  cancellation_reason: 'user' | 'event_cancelled' | null;
  live_name: string | null;
  live_venue: string | null;
  live_starts_at: Date | null;
  live_status: 'scheduled' | 'cancelled' | null;
  can_cancel: boolean;
}

const bookingSelect = `b.*, e.name AS live_name, e.venue AS live_venue,
  e.starts_at AS live_starts_at, e.status AS live_status,
  (b.status = 'confirmed' AND e.status = 'scheduled' AND e.starts_at > clock_timestamp()) AS can_cancel`;

function bookingDto(row: BookingRow) {
  const currentEvent = row.event_id && row.live_name && row.live_venue && row.live_starts_at
    ? { name: row.live_name, venue: row.live_venue, dateTime: row.live_starts_at.toISOString(), status: row.live_status }
    : null;
  return {
    id: row.id,
    eventId: row.event_id,
    originalEventId: row.original_event_id,
    event: {
      eventCode: row.event_code,
      name: row.event_name,
      venue: row.event_venue,
      category: row.event_category,
      dateTime: row.event_starts_at.toISOString(),
    },
    currentEvent,
    eventRemoved: row.event_id === null,
    detailsChanged: currentEvent !== null && (currentEvent.venue !== row.event_venue || currentEvent.dateTime !== row.event_starts_at.toISOString()),
    tickets: row.tickets,
    ticketPrice: decimalAmount(parseDatabaseMinor(row.unit_price_minor)),
    totalPrice: decimalAmount(parseDatabaseMinor(row.total_price_minor)),
    currency: 'INR' as const,
    status: row.status,
    bookedAt: row.booked_at.toISOString(),
    cancelledAt: row.cancelled_at?.toISOString() ?? null,
    cancellationReason: row.cancellation_reason,
    canCancel: row.can_cancel,
  };
}

export class BookingRepository {
  constructor(private readonly pool: Pool) {}

  async book(eventId: string, userId: string, tickets: number) {
    return inTransaction(this.pool, async (client) => {
      // This UPDATE locks the event. Its RETURNING row is the sole price and detail snapshot.
      const reserved = await client.query<ReservedEvent>(
        `UPDATE events SET seats_available = seats_available - $2, updated_at = clock_timestamp()
         WHERE id = $1 AND status = 'scheduled' AND starts_at > clock_timestamp() AND seats_available >= $2
         RETURNING id, event_code, name, venue, category, starts_at, ticket_price_minor, seats_available`,
        [eventId, tickets],
      );
      const event = reserved.rows[0];
      if (!event) {
        const check = await client.query<{ status: string; has_started: boolean; seats_available: number }>(
          `SELECT status, starts_at <= clock_timestamp() AS has_started, seats_available FROM events WHERE id = $1`,
          [eventId],
        );
        const current = check.rows[0];
        if (!current) throw new ApiError(404, 'EVENT_NOT_FOUND', 'Event not found.');
        if (current.status === 'cancelled') throw new ApiError(409, 'EVENT_CANCELLED', 'This event was cancelled.');
        if (current.has_started) throw new ApiError(409, 'EVENT_STARTED', 'This event has already started.');
        if (current.seats_available < tickets) throw new ApiError(409, 'INSUFFICIENT_SEATS', `Only ${current.seats_available} seats remain.`);
        throw new ApiError(409, 'BOOKING_CONFLICT', 'Booking could not be completed. Please retry.');
      }

      const inserted = await client.query<{ id: string }>(
        `INSERT INTO bookings (user_id, event_id, original_event_id, event_code, event_name, event_venue,
           event_category, event_starts_at, tickets, unit_price_minor, total_price_minor)
         VALUES ($1, $2, $2, $3, $4, $5, $6, $7, $8::integer, $9::bigint, $9::bigint * $8::integer)
         RETURNING id`,
        [userId, event.id, event.event_code, event.name, event.venue, event.category, event.starts_at, tickets, event.ticket_price_minor],
      );
      const full = await client.query<BookingRow>(
        `SELECT ${bookingSelect} FROM bookings b LEFT JOIN events e ON e.id = b.event_id WHERE b.id = $1`,
        [inserted.rows[0].id],
      );
      return { booking: bookingDto(full.rows[0]), seatsRemaining: event.seats_available };
    });
  }

  async listForUser(userId: string, page: number, pageSize: number) {
    const count = await this.pool.query<{ total: string }>('SELECT count(*)::text AS total FROM bookings WHERE user_id = $1', [userId]);
    const result = await this.pool.query<BookingRow>(
      `SELECT ${bookingSelect} FROM bookings b LEFT JOIN events e ON e.id = b.event_id
       WHERE b.user_id = $1 ORDER BY b.booked_at DESC, b.id DESC LIMIT $2 OFFSET $3`,
      [userId, pageSize, (page - 1) * pageSize],
    );
    return { data: result.rows.map(bookingDto), meta: { page, pageSize, total: Number(count.rows[0].total) } };
  }

  async cancel(bookingId: string, userId: string) {
    // First read is deliberately unlocked; every operation that changes both rows locks the event first.
    const pointer = await this.pool.query<{ event_id: string | null; user_id: string; status: string }>(
      'SELECT event_id, user_id, status FROM bookings WHERE id = $1', [bookingId],
    );
    const initial = pointer.rows[0];
    if (!initial || initial.user_id !== userId) throw new ApiError(404, 'BOOKING_NOT_FOUND', 'Booking not found.');
    if (initial.status === 'cancelled' || !initial.event_id) {
      throw new ApiError(409, 'BOOKING_ALREADY_CANCELLED', 'This booking is already cancelled.');
    }

    return inTransaction(this.pool, async (client) => {
      const eventResult = await client.query<{ id: string; status: string; has_started: boolean }>(
        `SELECT id, status, starts_at <= clock_timestamp() AS has_started FROM events WHERE id = $1 FOR UPDATE`,
        [initial.event_id],
      );
      const event = eventResult.rows[0];
      const bookingResult = await client.query<BookingRow>('SELECT * FROM bookings WHERE id = $1 FOR UPDATE', [bookingId]);
      const booking = bookingResult.rows[0];
      if (!booking || booking.user_id !== userId) throw new ApiError(404, 'BOOKING_NOT_FOUND', 'Booking not found.');
      if (booking.status === 'cancelled' || !event) {
        throw new ApiError(409, 'BOOKING_ALREADY_CANCELLED', 'This booking is already cancelled.');
      }
      if (event.status === 'cancelled') throw new ApiError(409, 'EVENT_CANCELLED', 'This event was cancelled.');
      if (event.has_started) throw new ApiError(409, 'CANCELLATION_CLOSED', 'The event has already started.');

      const changed = await client.query(
        `UPDATE bookings SET status = 'cancelled', cancelled_at = clock_timestamp(), cancellation_reason = 'user'
         WHERE id = $1 AND status = 'confirmed' AND EXISTS
           (SELECT 1 FROM events WHERE id = $2 AND starts_at > clock_timestamp() AND status = 'scheduled')
         RETURNING id`,
        [bookingId, event.id],
      );
      if (!changed.rows[0]) throw new ApiError(409, 'CANCELLATION_CLOSED', 'The event has already started.');
      const updated = await client.query<{ seats_available: number }>(
        'UPDATE events SET seats_available = seats_available + $2, updated_at = clock_timestamp() WHERE id = $1 RETURNING seats_available',
        [event.id, booking.tickets],
      );
      const full = await client.query<BookingRow>(
        `SELECT ${bookingSelect} FROM bookings b LEFT JOIN events e ON e.id = b.event_id WHERE b.id = $1`,
        [bookingId],
      );
      return { booking: bookingDto(full.rows[0]), seatsRemaining: updated.rows[0].seats_available };
    });
  }
}
