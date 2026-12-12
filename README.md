# EVC Event Counter

EVC is a full-stack event ticket booking application. People can register, discover events, reserve tickets, see their booking history, and cancel eligible bookings. Admins can create and edit events, increase capacity, cancel an event and its bookings, and delete events when no confirmed bookings remain.

The application uses a React single-page frontend, an Express REST API, and PostgreSQL. All seat and booking changes run inside database transactions. Event availability, booking eligibility, and cancellation use the PostgreSQL clock. Ticket prices and totals are stored as integer minor units, with a snapshot on each booking.

## Screenshots

The browser tests create compressed screenshots in `docs/screenshots/`:

![Sign-in on desktop](docs/screenshots/login-desktop.jpg)
![Event discovery on desktop](docs/screenshots/events-desktop.jpg)
![Booking history on desktop](docs/screenshots/bookings-desktop.jpg)
![Admin event studio](docs/screenshots/admin-desktop.jpg)
![Event discovery on mobile](docs/screenshots/events-mobile.jpg)
![Sign-in on mobile](docs/screenshots/login-mobile.jpg)

## Requirements

- Node.js 24 (see `.nvmrc`)
- pnpm 11.17.0 (`corepack enable` then `corepack prepare pnpm@11.17.0 --activate`, or install pnpm 11 directly)
- PostgreSQL 15 or newer; the tests also run against PostgreSQL 18 in CI
- Optional: Docker Desktop for the database; Chromium for the Playwright browser checks

## Local setup

All commands below run from the repository root. The examples use PowerShell. Keep `.env` private; it is ignored by Git.

1. Install Node.js 24 and enable pnpm:

   ```powershell
   node --version
   corepack enable
   corepack prepare pnpm@11.17.0 --activate
   pnpm --version
   ```

2. Start PostgreSQL. With Docker, this creates a local database container on port 5433:

   ```powershell
   docker run --name evc-postgres -e POSTGRES_USER=evc -e POSTGRES_PASSWORD=choose-a-local-password -e POSTGRES_DB=evc -p 5433:5432 -d postgres:18
   docker exec evc-postgres psql -U evc -d evc -c 'CREATE DATABASE evc_test'
   ```

   If the container already exists, use `docker start evc-postgres`. Without Docker, create PostgreSQL databases named `evc` and `evc_test` using your local PostgreSQL tools, then put their connection URLs in `.env`. The test suite truncates **only** the database in `TEST_DATABASE_URL`, so never point it at a database with data to preserve.

3. Create a private environment file and edit the connection URLs, password, and JWT secret:

   ```powershell
   Copy-Item .env.example .env
   ```

   Required variables are `DATABASE_URL`, `TEST_DATABASE_URL`, and `JWT_SECRET` (at least 32 characters). `CORS_ORIGIN` is the browser origin, normally `http://localhost:5173`; `PORT` defaults to 4000. `TRUST_PROXY` defaults to 0. `APP_CURRENCY` is `INR`. Generate a secret with `node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"` and paste it into `.env`. Do not commit or share the secret.

4. Install dependencies, migrate, and seed local demonstration data:

   ```powershell
   pnpm install --frozen-lockfile
   pnpm db:migrate
   pnpm db:seed:demo
   ```

   The demo seed refuses to run with `NODE_ENV=production` and is safe to rerun. It provides these **local demonstration only** accounts:

   | Role | Email | Password |
   | --- | --- | --- |
   | Admin | `admin@evc.demo` | `DemoAdmin123!` |
   | User | `user@evc.demo` | `DemoUser123!` |

5. Start both apps:

   ```powershell
   pnpm dev
   ```

   Open `http://127.0.0.1:5173`. The API is at `http://127.0.0.1:4000`; `GET /health/live` checks the process and `GET /health/ready` checks its database connection. Vite proxies `/api` and `/health` to the API.

### Production admin creation

Do not use the demo seed in production. After migration, set `ADMIN_NAME`, `ADMIN_EMAIL`, and `ADMIN_PASSWORD` for the seed process and run `pnpm db:seed:admin`. The script accepts a new admin only and does not overwrite an existing account. For hosted PostgreSQL, use its direct connection URL for migrations and seeding, and a pooled `DATABASE_URL` for application requests. Set `DIRECT_DATABASE_URL` manually or use Neon's `DATABASE_URL_UNPOOLED` value supplied by the Neon CLI. Keep both URLs and the admin password private.

## Deploy on Vercel

The repository contains a Vercel Services configuration in [`vercel.json`](vercel.json). It deploys the Vite frontend and Express API as one Vercel project on one public URL. It requires a separate hosted PostgreSQL database; the deployment guide uses Neon. **Follow [`docs/deployment-vercel.md`](docs/deployment-vercel.md) for the GitHub upload, database setup, migration, environment variables, Vercel import, and live checks.**

## Commands

| Command | What it does |
| --- | --- |
| `pnpm dev` | Start API and web development servers |
| `pnpm build` | Compile API and build the SPA |
| `pnpm start` | Start the compiled API after a build and migration |
| `pnpm typecheck` | Type-check both workspaces |
| `pnpm test` | Run API and component tests |
| `pnpm --filter @evc/api test:coverage` | Run API tests with enforced 90% line and branch coverage for domain and service modules |
| `pnpm test:e2e` | Run Chromium desktop and mobile flows; generate screenshots |
| `pnpm db:migrate` | Apply database migrations to `DATABASE_URL` |
| `pnpm db:seed:demo` | Seed local demo accounts, events, and history |
| `pnpm db:seed:admin` | Create an admin from supplied environment variables |

Before browser tests, run `pnpm --filter @evc/web exec playwright install chromium`. Browser tests use the local `DATABASE_URL`, add uniquely named records, and expect the demo accounts. Run them against a disposable development database. The CI workflow creates a fresh database for every run.

## API and behavior

The full request and response reference is in [`docs/openapi.yaml`](docs/openapi.yaml). Every event and booking endpoint requires `Authorization: Bearer <token>`. Registration creates only normal users. Admin routes check the current database role, so a changed or deleted account cannot retain admin power through an old JWT.

| Area | Endpoints |
| --- | --- |
| Authentication | `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me` |
| Events | `GET /api/events`, `GET /api/events/search`, `GET /api/events/:id`, `POST /api/events`, `PUT /api/events/:id`, `DELETE /api/events/:id`, `POST /api/events/:id/add-seats`, `POST /api/events/:id/cancel` |
| Bookings | `POST /api/events/:id/book`, `GET /api/bookings/me`, `POST /api/bookings/:id/cancel` |

Search combines name, venue, category, start range, price range, and pagination. By default only future scheduled events appear. `view=past` shows started events, and admins can use `view=cancelled`. A date range without a view spans past and future scheduled events. Prices can be JSON numbers or decimal strings with at most two fractional digits; INR 0.00 through 1,000,000.00 is valid. A booking above available inventory returns HTTP 409; invalid counts return HTTP 400.

An event can be booked repeatedly by one user. A successful booking atomically reduces seats and saves the event details and price at that moment. The booking record keeps its original details and total if an admin later changes the event. A user can cancel a confirmed booking only before the event starts. Admin cancellation of a future event cancels its confirmed bookings. An event with confirmed bookings cannot be deleted; cancel a future event first. Cancelled booking history survives event deletion. Started events with confirmed bookings remain as historical records.

Errors use `{ "error": { "code": "...", "message": "..." }, "requestId": "..." }`. The API uses 400 for invalid input, 401 for missing or invalid login, 403 for insufficient role, 404 for missing or inaccessible records, 409 for conflicts, and a generic 500 for unexpected failures. Request logs include a generated ID and basic request metadata, never tokens or passwords.

## Architecture and safety

`apps/api` contains the Express entry point, validation and authentication routes, domain helpers, repositories, database migrations, and integration tests. `apps/web` contains the SPA, auth and toast contexts, event and booking components, pages, component tests, and Playwright browser tests. [`docs/design.md`](docs/design.md) records the data model, lock order, API decisions, and test goals.

PostgreSQL constraints enforce unique codes and emails, capacity bounds, valid booking totals, and the presence of a live event for confirmed bookings. Booking is a conditional `UPDATE ... RETURNING` followed by an `INSERT` on the same transaction client. This prevents two simultaneous requests from overselling the last seat. Cancellation and event management use a consistent event-before-booking lock order. PostgreSQL runs transactions at its default `READ COMMITTED` level. Event timestamps use `TIMESTAMPTZ` and the database clock; API timestamps use ISO 8601.

Registration and login have a per-IP rate limit. Passwords use Argon2id. JWTs expire after one hour with fixed issuer, audience, and algorithm. CORS uses `CORS_ORIGIN`; `TRUST_PROXY` must match the number of trusted reverse proxies in deployment. JSON request bodies are limited to 32 KB. The API sends security headers and no stack traces to clients.

On Vercel, the frontend and API share one origin; no browser API URL or cross-origin configuration is needed. The API uses a small connection pool and Vercel's pool lifecycle helper. Its in-memory login rate limit is per function instance, so use platform-level rate controls if this becomes a public, high-traffic service. For a traditional Node host, `pnpm build && pnpm start` serves the built frontend and API from one process. [`deploy/nginx.conf.example`](deploy/nginx.conf.example) remains an alternative proxy configuration. The frontend stores its token in `localStorage`; browser logout clears local state, but an already issued token remains valid until its one-hour expiry. A later production release could use short-lived tokens with an HttpOnly refresh cookie and server-side revocation.

## Tests and report

Run `pnpm test`, `pnpm --filter @evc/api test:coverage`, `pnpm build`, and `pnpm test:e2e` before submitting. See [`docs/test-report.md`](docs/test-report.md) for the results from the verified build. API integration tests use the real `evc_test` PostgreSQL database and cover last-seat concurrency, price snapshots, authorization, cancellation, event administration, and query validation. The browser tests cover registration, booking, cancellation, admin creation, and narrow-screen layout.

CI runs type checks, build, API coverage, and web tests with PostgreSQL 15 and 18. The PostgreSQL 15 job also runs Chromium desktop and mobile browser flows.

## My AI Usage

The unedited public chat links supplied or created for this assessment are in `prompts/`.

I used OpenAI Codex (ChatGPT) to review the kata brief and successive plan reviews, choose the stack, draft the schema and API contracts, generate implementation and test code, diagnose a PostgreSQL parameter type error from a failing test run, and prepare the UI, CI workflow, OpenAPI reference, and documentation. I reviewed the generated design against the brief, ran type checks and tests, and used the observed results to fix defects. AI assistance should be disclosed in every commit that contains this work. The developer who makes the Git commits should add the required `Co-authored-by: AI Tool Name <AI@users.noreply.github.com>` trailer, use `git -c commit.cleanup=verbatim commit` if the kata requires two blank lines before the trailer, and inspect the recorded message with `git log --format=%B`.

The kata asks for visible red → green → refactor commits. Commit history must reflect the actual sequence of work; it should not be fabricated after implementation. The tests and implementation are present in the working tree, and the developer controls staging, commits, and publishing.
