# EVC test report

Verified locally on 12 December 2026 with Node.js 24.16.0, pnpm 11.17.0, PostgreSQL 18.7, and Playwright Chromium 160.

| Check | Result |
| --- | --- |
| `pnpm typecheck` | Passed for API and web |
| `pnpm build` | Passed; API compiled and Vite produced a production SPA |
| `pnpm test` | Passed: 38 API tests and 4 web component tests |
| `pnpm --filter @evc/api test:coverage` | Passed: 38 API tests, 97.26% lines, 95% branches in configured domain/service scope |
| `pnpm test:e2e` | Passed: desktop admin → registration → booking → cancellation and mobile browsing; 2 project-inapplicable cases intentionally skipped |
| `pnpm db:migrate` | Passed against the local development database |
| `pnpm db:seed:demo` | Passed against the local development database |

The integration suite uses a separate PostgreSQL test database. The enforced coverage thresholds are 90% for both lines and branches in `src/domain/**/*.ts` and `src/modules/**/*.service.ts`. Coverage is scoped to domain helpers and services; it is **not** a percentage for every API or frontend file. SQL repositories are exercised through PostgreSQL integration tests, including concurrent attempts for the last seats.

CI is defined in `.github/workflows/ci.yml` for PostgreSQL 15 and 18. Its remote run has not been observed here because no commits were made or pushed by this coding session. Browser screenshots are stored in `docs/screenshots/`.
