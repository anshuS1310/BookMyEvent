export const up = (pgm) => {
  pgm.sql(`
    CREATE TABLE users (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      name TEXT NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 100),
      email TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
      created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
      CONSTRAINT users_email_normalized CHECK (email = lower(trim(email)))
    );
    CREATE UNIQUE INDEX users_email_unique ON users (email);

    CREATE TABLE events (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      event_code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 200),
      venue TEXT NOT NULL CHECK (char_length(trim(venue)) BETWEEN 1 AND 200),
      category TEXT NOT NULL CHECK (category IN ('concert', 'conference', 'sports', 'theatre', 'other')),
      starts_at TIMESTAMPTZ NOT NULL,
      ticket_price_minor BIGINT NOT NULL CHECK (ticket_price_minor BETWEEN 0 AND 100000000),
      total_seats INTEGER NOT NULL CHECK (total_seats BETWEEN 1 AND 1000000),
      seats_available INTEGER NOT NULL CHECK (seats_available BETWEEN 0 AND total_seats),
      status TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'cancelled')),
      created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
      CONSTRAINT events_code_format CHECK (event_code ~ '^[A-Z0-9][A-Z0-9-]{2,31}$')
    );
    CREATE INDEX events_start_id_idx ON events (starts_at, id);

    CREATE TABLE bookings (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID NOT NULL REFERENCES users(id),
      event_id UUID REFERENCES events(id) ON DELETE SET NULL,
      original_event_id UUID NOT NULL,
      event_code TEXT NOT NULL,
      event_name TEXT NOT NULL,
      event_venue TEXT NOT NULL,
      event_category TEXT NOT NULL CHECK (event_category IN ('concert', 'conference', 'sports', 'theatre', 'other')),
      event_starts_at TIMESTAMPTZ NOT NULL,
      tickets INTEGER NOT NULL CHECK (tickets >= 1),
      unit_price_minor BIGINT NOT NULL CHECK (unit_price_minor BETWEEN 0 AND 100000000),
      total_price_minor BIGINT NOT NULL,
      booked_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
      status TEXT NOT NULL DEFAULT 'confirmed' CHECK (status IN ('confirmed', 'cancelled')),
      cancelled_at TIMESTAMPTZ,
      cancellation_reason TEXT CHECK (cancellation_reason IN ('user', 'event_cancelled')),
      CONSTRAINT bookings_total_matches CHECK (total_price_minor = unit_price_minor * tickets),
      CONSTRAINT bookings_confirmed_has_event CHECK (status = 'cancelled' OR event_id IS NOT NULL),
      CONSTRAINT bookings_cancellation_fields CHECK (
        (status = 'confirmed' AND cancelled_at IS NULL AND cancellation_reason IS NULL)
        OR (status = 'cancelled' AND cancelled_at IS NOT NULL AND cancellation_reason IS NOT NULL)
      )
    );
    CREATE INDEX bookings_user_time_idx ON bookings (user_id, booked_at DESC);
    CREATE INDEX bookings_event_idx ON bookings (event_id);
  `);
};

export const down = (pgm) => {
  pgm.sql('DROP TABLE bookings; DROP TABLE events; DROP TABLE users;');
};
