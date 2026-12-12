# GitHub and Vercel deployment

This guide is for the owner of this repository. The code is prepared for one Vercel project containing a Vite frontend and an Express API. The PostgreSQL database is hosted by Neon. Vercel Services is currently a beta feature available on all Vercel plans; select the **Services** framework preset when importing the repository. You do not need a second frontend or backend hosting platform.

All PowerShell commands below run from `E:\EVC`. Never paste database URLs, passwords, or the JWT secret into GitHub, the assessment submission, or a public chat.

## 1. Check and upload the repository

1. Open PowerShell and run:

   ```powershell
   Set-Location E:\EVC
   git status --short
   git remote -v
   git check-ignore .env
   git check-ignore .vercel
   ```

   The last two commands should print `.env` and `.vercel`. The configured remote is `https://github.com/anshuS1310/BookMyEvent.git`. If that GitHub repository does not exist yet, create an **empty** repository with that exact owner and name. Do not add a GitHub-generated README, license, or `.gitignore` because this folder already has the project files.

2. Stage and inspect the upload:

   ```powershell
   git add .
   git diff --cached --check
   git diff --cached --stat
   git diff --cached --name-only
   ```

   Confirm that `.env`, `node_modules`, `dist`, `.vercel`, and any credentials are absent. `prompts/` must be present as required by the assessment. Review any unexpected staged file before committing.

3. Make the honest initial commit and push it. The assessment requires AI assistance to be credited in each applicable commit. PowerShell can drop an empty `-m ""` native-command argument, so use a UTF-8 message file to preserve two blank lines before the trailer:

   ```powershell
   $message = "feat: ship EVC event booking application`n`n`nCo-authored-by: OpenAI Codex <AI@users.noreply.github.com>`n"
   $messageFile = Join-Path (Get-Location) '.git\evc-commit-message.txt'
   [System.IO.File]::WriteAllText($messageFile, $message, [System.Text.UTF8Encoding]::new($false))
   git -c commit.cleanup=verbatim commit -F $messageFile
   git log -1 --format=%B
   git branch -M main
   git push -u origin main
   ```

   If GitHub asks you to sign in, complete that in your own browser or Git credential manager. If the remote already has commits, inspect and reconcile them; do not force push. Confirm the repository page displays `vercel.json`, `apps/`, `docs/`, and `prompts/`, and does not display `.env`.

## 2. Create the hosted database

1. Sign in to [Neon Console](https://console.neon.tech/) and create a project such as `evc-production`. Choose **AWS Asia Pacific 1 (Singapore)** if your audience is near India. The Vercel API should run in the matching **Singapore (`sin1`)** region. If you choose another Neon region, set Vercel Functions to the nearest matching region instead.
2. In the Neon project, click **Connect**. Select the production branch, database, and role. Copy the **direct** PostgreSQL URL (connection pooling **off**) to your private local `.env` as `DIRECT_DATABASE_URL` (or use Neon's `DATABASE_URL_UNPOOLED` value supplied by the Neon CLI). Then turn connection pooling **on** and copy the **pooled** URL for Vercel's `DATABASE_URL`. The pooled host contains `-pooler`. Both URLs need TLS as supplied by Neon.
3. Keep the existing local `DATABASE_URL` and `TEST_DATABASE_URL` in `.env` unchanged if you still use the Docker databases. Do not replace the test database URL with Neon. Do not commit `.env`.
4. Add these temporary values to the same private `.env` file for the first administrator:

   ```text
   ADMIN_NAME=Your Name
   ADMIN_EMAIL=your-admin-email@example.com
   ADMIN_PASSWORD=choose-a-unique-long-password
   ```

5. From the repo root, apply the schema and create that administrator:

   ```powershell
   pnpm install --frozen-lockfile
   pnpm db:migrate
   pnpm db:seed:admin
   ```

   The scripts use `DIRECT_DATABASE_URL` or Neon's `DATABASE_URL_UNPOOLED` when present. The admin seed never changes an existing account with the same email. After it succeeds, remove `ADMIN_PASSWORD` from `.env`; keep the direct URL in a secure place for future migrations. **Never run `pnpm db:seed:demo` against the hosted production database.**

## 3. Import one Vercel project

1. Sign in to [Vercel](https://vercel.com/), choose **Add New → Project**, connect GitHub, and import `anshuS1310/BookMyEvent`.
2. Set the Vercel project **Root Directory** to the repository root (`./`), not `apps/web` or `apps/api`. Set the **Framework Preset** to **Services**. This is required for the root `vercel.json` to deploy both services. If the import screen does not offer Services, create the project, then choose **Settings → Build and Deployment → Framework Preset → Services** and redeploy after saving.
3. Select **Node.js 24.x** in **Settings → Build and Deployment → Node.js Version** if the import flow does not already select it. The repo uses pnpm 11.17.0. In **Environment Variables**, add `ENABLE_EXPERIMENTAL_COREPACK=1` so Vercel uses the pinned pnpm version.
4. Add these **Production** environment variables before the production deployment:

   | Key | Value |
   | --- | --- |
   | `DATABASE_URL` | The **pooled** Neon URL from step 2 |
   | `JWT_SECRET` | A fresh random secret of at least 32 characters |
   | `ENABLE_EXPERIMENTAL_COREPACK` | `1` |

   Generate a JWT secret locally with `node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"`, then paste it only into Vercel's private environment variable field. Do not reuse the local demonstration secret. `DIRECT_DATABASE_URL`, `ADMIN_PASSWORD`, `TEST_DATABASE_URL`, and `CORS_ORIGIN` are **not** needed in Vercel. Set the database URL and JWT secret only for **Production** unless you have created a separate Neon branch for Preview. A Preview deployment without those variables will fail to start rather than write to production data.
5. Start the deployment. The root `vercel.json` routes `/api/*` and `/health/*` to Express and all other paths to Vite. The frontend uses relative API calls, so the preview and production URLs need no frontend API setting. In **Settings → Functions → Function Regions**, choose **Singapore (`sin1`)** to match the suggested Neon region, then redeploy if the project was deployed before this change.

## 4. Verify the live app

1. Open the deployment's `https://...vercel.app/health/ready` URL. Expect JSON `{"status":"ok"}`. If it fails, inspect Vercel **Logs** and confirm the pooled `DATABASE_URL`, migration, and JWT secret.
2. Open `/login`, then refresh the page and open `/register` directly. The SPA should load on both paths. Register a normal user, sign in, view events and bookings, and sign out.
3. Sign in with the administrator created in step 2. Create a future event, then use the normal account to book and cancel a ticket. This checks the API, database transactions, and browser routing together.
4. In GitHub, open **Actions** and confirm the test workflow passes. A later push to `main` creates a new Vercel deployment. If a later release adds a database migration, run `pnpm db:migrate` against the direct URL before deploying code that requires the new schema.

## If deployment fails

| Symptom | Check |
| --- | --- |
| Both services are missing or only one appears | Root Directory is `./`, Framework Preset is **Services**, and `vercel.json` is at the repo root. |
| pnpm version or install error | `ENABLE_EXPERIMENTAL_COREPACK=1`, Node.js 24.x, and committed `pnpm-lock.yaml`. |
| `/health/ready` returns an error | Neon database is active; `DATABASE_URL` is the **pooled** URL; migration ran against its matching direct URL. |
| Login works locally but not online | Verify the Production `JWT_SECRET`, `DATABASE_URL`, and Vercel function logs. |
| Direct `/login` or `/events` is a 404 | Confirm the frontend service rewrite to `/index.html` in `vercel.json`. |

Vercel Services, Neon plan limits, and available regions can change. Check [Vercel Services](https://vercel.com/docs/services), [Vercel Express](https://vercel.com/docs/frameworks/backend/express), [Vercel function regions](https://vercel.com/docs/functions/configuring-functions/region), and [Neon connection pooling](https://neon.com/docs/connect/connection-pooling) when configuring the account.
