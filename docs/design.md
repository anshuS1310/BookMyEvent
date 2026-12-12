# EVC Event Counter — implementation design

## Scope and delivery order

EVC is a PostgreSQL-backed event ticket booking application. Visitors register or log in. Authenticated users browse, search, book, inspect their history, and cancel eligible bookings. Admins create and manage events, add seats, cancel future events, and delete events when their booking history allows it.

Build the complete kata core first. Booking idempotency is a separate enhancement after the core passes a clean setup and end-to-end test. The frontend uses original category graphics, React, TypeScript, HTML5, CSS3, and Tailwind.

## Stack and boundaries

- `apps/api`: Node.js, TypeScript, Express 5, Zod, `pg`, PostgreSQL 15+, and `node-pg-migrate`.
- `apps/web`: React, TypeScript, Vite, and Tailwind.
- Unit and integration tests: Vitest and Supertest; browser tests and screenshots: Playwright.
- One `pnpm` workspace with `apps/api` and `apps/web`.

API requests pass through Express routes for validation and authorization. `AuthService` owns password and JWT operations. Event and booking repositories enforce transactional business rules, map database outcomes to stable errors, and own parameterized SQL. A transaction helper always passes one `pg` client to every statement in a transaction. These boundaries keep HTTP handling apart from the seat and booking writes.

## Persistent records

`users`: UUID, name, normalized unique email, Argon2id password hash, role (`user` or `admin`), timestamps. Registration always creates `user`.

`events`: UUID, normalized unique code, name, venue, category (`concert`, `conference`, `sports`, `theatre`, `other`), `starts_at TIMESTAMPTZ`, `ticket_price_minor BIGINT`, total seats, available seats, status (`scheduled` or `cancelled`), timestamps. The code is trimmed, uppercased, and matches `^[A-Z0-9][A-Z0-9-]{2,31}$`. Reuse is allowed after deletion.

`bookings`: UUID, user ID, nullable live event ID, immutable original event UUID and readable event snapshot, ticket count, `unit_price_minor BIGINT`, `total_price_minor BIGINT`, database booking time, status (`confirmed` or `cancelled`), cancellation time and reason. An event may be deleted only after all of its bookings are cancelled. `ON DELETE SET NULL` preserves cancelled history.

Constraints enforce unique email/code, valid enums, `1 <= total_seats <= 1,000,000`, `0 <= seats_available <= total_seats`, `tickets >= 1`, `0 <= ticket_price_minor <= 100,000,000`, `total_price_minor = unit_price_minor * tickets`, and `status = 'cancelled' OR event_id IS NOT NULL` for bookings. Indexes: events `(starts_at, id)`, bookings `(user_id, booked_at DESC)`, bookings `(event_id)`. All database sessions use UTC.

The public API accepts decimal `ticketPrice`, `minPrice`, and `maxPrice` as numbers or strings with at most two decimals. A shared parser converts strings exactly and numbers with `Math.round(x * 100)` plus a small tolerance check. `19.99`, `0.07`, and `"499.99"` are valid; `1.005` is invalid. INR 0.00 is valid. The highest ticket price is INR 1,000,000.00. Database BIGINT strings are converted to JavaScript Number only after a safe-integer assertion; SQL computes booking totals. The maximum total is within the safe-integer range.

## Time and concurrency

PostgreSQL `clock_timestamp()` is the only authority for lifecycle decisions. Started means `starts_at <= clock_timestamp()`; upcoming means `starts_at > clock_timestamp()`. Future-date validation occurs in conditional INSERT/UPDATE, never a time-dependent CHECK constraint. The browser formats UTC data in the viewer's local timezone and labels the zone; server flags determine whether an action is allowed.

All transactions use READ COMMITTED. When an operation touches an event and bookings, it locks the event row first, then booking rows.

Booking conditionally decreases seats with `UPDATE events ... RETURNING` only when the event is scheduled, upcoming, and has enough seats. The returned locked row supplies price, code, name, venue, start time, and remaining seats. The booking INSERT computes `total_price_minor = unit_price_minor * tickets` in SQL. Both statements commit together or roll back together. A zero-row update is followed by a diagnostic read for the correct error.

For an individual cancellation, read the booking without a lock to locate its event, lock the event, lock the booking, recheck owner/status/start, mark cancelled, and return seats once. Event cancellation locks the event, then cancels confirmed bookings and restores their tickets once. Deletion locks the event, checks for confirmed bookings, then deletes in the same transaction. A booking cannot slip between check and deletion.

## Event lifecycle

- Create a future scheduled event with an initial `seatsAvailable` that becomes total and available seats.
- PUT replaces mutable event fields; a replacement start must be future. `id`, timestamps, status, and seat fields from a fetched object are read-only. Known read-only fields are ignored; differing seat fields produce a warning and the response returns actual counts. Unknown fields are rejected. PUT is rejected after start or cancellation.
- Add seats increases both totals atomically; it must be a positive whole number, stay within capacity, and target a future scheduled event. Core capacity cannot be reduced.
- Admin cancellation is allowed only before start. It marks the event and all confirmed bookings cancelled, recording `event_cancelled` as reason, and restores their seats.
- DELETE physically removes an event without confirmed bookings. A future event with confirmed bookings returns 409 and directs the admin to the available cancel-event action. A started event with confirmed bookings remains immutable history and cannot be deleted or cancelled as an event.
- Users may book one event more than once. Only the booking owner may cancel a confirmed booking before start; a second cancellation fails. Another user's booking is reported as 404 to avoid revealing its existence.

## HTTP contract

All event and booking routes require a Bearer token. Admin operations also read the current role from the database. A token whose user no longer exists returns 401.

| Route | Success |
| --- | --- |
| `POST /api/auth/register` | 201, user summary |
| `POST /api/auth/login` | 200, token and user summary |
| `GET /api/auth/me` | 200, current user |
| `GET /api/events`, `GET /api/events/search` | 200, `{ data, meta }` |
| `GET /api/events/:id` | 200, event |
| `POST /api/events` | 201, event |
| `PUT /api/events/:id` | 200, event and warnings |
| `DELETE /api/events/:id` | 200, `{ deleted: true, id }` |
| `POST /api/events/:id/add-seats` | 200, event |
| `POST /api/events/:id/cancel` | 200, event and affected count |
| `POST /api/events/:id/book` | 201, `{ booking, seatsRemaining }` |
| `GET /api/bookings/me` | 200, caller's bookings |
| `POST /api/bookings/:id/cancel` | 200, booking and seats remaining |

Errors use `{ error: { code, message }, requestId }`. Statuses: 400 validation, 401 missing/invalid/expired token or deleted user, 403 wrong role, 404 missing/inaccessible record, 409 business conflict, 500 generic unexpected failure without a stack trace. Insufficient seats is 409. PostgreSQL unique-constraint error 23505 maps to a specific duplicate-code or duplicate-email 409, including concurrent attempts. Conditional writes use diagnostic reads for stable codes such as `EVENT_NOT_FOUND`, `EVENT_STARTED`, `EVENT_CANCELLED`, `INSUFFICIENT_SEATS`, `BOOKING_ALREADY_CANCELLED`, `CANCELLATION_CLOSED`, and `EVENT_HAS_CONFIRMED_BOOKINGS`.

Search combines name, venue, category, date range, and price range. Text matching is case-insensitive and partial, with SQL wildcard characters escaped. Default `view=upcoming` lists future scheduled events by start time then UUID ascending. `view=past` lists started scheduled events newest first and is available to all logged-in users. `view=cancelled` lists cancelled events newest first and is admin-only. A date range without `view` overrides the upcoming default and sorts ascending. Bare `from` dates start at UTC midnight; bare `to` dates include the entire UTC day. Offsetless date-times mean UTC. Reversed ranges, negative prices, min above max, page below 1, page size above 100, and unknown query parameters return 400. Page size defaults to 20. `/search` is registered before `/:id`.

## Security and runtime

Passwords are 8–128 characters and Argon2id hashed. Login has a generic error and a dummy hash check for unknown email. JWTs expire after one hour and pin algorithm, issuer, and audience. The signing secret comes from the environment. Login and registration are rate-limited. Production `trust proxy` reflects only the known reverse proxy. API requests have configured CORS origins, security headers, body limits, request IDs, sanitized structured logs, liveness and database-readiness endpoints.

The browser keeps its access token in localStorage, clears it on expiry, and synchronizes logout across tabs. Client logout does not revoke the JWT until expiry; the README states that limit. Production serves the built SPA and proxies `/api` through one HTTPS origin. The static host or reverse proxy sets Content-Security-Policy; the JSON API does not own the document CSP.

## Frontend

Responsive registration and login, upcoming/past event dashboard, combined search, ticket picker, My Bookings, and admin screens cover every required flow. Event cards show remaining seats and disabled Sold out, Started, or Cancelled states. My Bookings shows confirmed and cancelled history, current details beside original snapshots when rescheduled, and Event removed for a booking whose live event was deleted. Every page covers loading, empty, success, and error states. Forms are keyboard accessible; motion respects reduced-motion preferences. Server flags govern actions, while a cosmetic client timer can update Started labels between fetches.

## Test-first work and delivery gates

The kata calls for red → green → refactor commits. The developer owns the Git history, so it must reflect the actual work sequence rather than a reconstructed one. Domain unit tests and PostgreSQL integration tests cover parsing, authentication, SQL constraints, locking, clock decisions, and concurrency. The domain/service coverage target is at least 90% lines and branches, enforced in CI. Integration CI runs on PostgreSQL 15 and 18; Playwright runs on one version.

Tests cover duplicate email and event codes, normal users blocked on creation, expired and tampered tokens, past event and replacement-time rejection, price parser boundaries, multiple bookings racing for limited seats, individual cancellation racing event cancellation, double cancellation, deletion racing booking, add-seats validation, search filters, and stale inventory fields on PUT. Browser tests cover the admin-to-user booking flow and mobile layout. Time fixtures sit days either side of the boundary to avoid flaky tests. Test rate limits are disabled. The test database has isolated fixtures and enough pool connections for concurrency tests.

Once the core passes a clean README setup and browser flow, optional idempotency adds a `(user_id, key)` unique table. The key is inserted before the event lock in the same successful booking transaction; failures do not retain it. The header remains optional.

The final README includes both non-Docker and Docker database setup, environment variables, root scripts, guarded demo user/admin credentials, production admin seeding, OpenAPI reference, decisions and limitations, compressed Playwright screenshots, generated test report, and `My AI Usage`. Demo seeding refuses to run in production. Every AI-assisted commit has a co-author trailer; `commit.cleanup=verbatim` preserves the required spacing. The final gate is a clean install, migration, seed, build, test, and browser walkthrough from the README.
