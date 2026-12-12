# Deployment

How the apps in `apps/` are built, configured and run on a server. The
reference for commands and verification history is
[`architecture/runbook.md`](architecture/runbook.md); this page is the path
from "empty server" to "running ERP".

> Status: there is no production server yet (owner item NM-5). Everything here
> is built from the Dockerfiles, `docker-compose.yml` and the workflows as they
> are on `main`. Steps marked **verified** were actually run; the rest is the
> intended path and must be checked on the first real deploy.

## 1. What gets deployed

| App | Image (`ghcr.io/okifirsyah404/…`) | Runs as | Port in container → host default |
|---|---|---|---|
| `apps/backend` — Elysia API, workers, scheduler | `ims-erp-backend` | One compiled binary (`bun build --compile`) on Alpine, with Chromium for PDFs, non-root user `app` | 3000 → `APP_PORT` 3001 |
| `apps/web-admin` — staff admin SPA | `ims-erp-web-admin` | Static bundle on nginx (SPA fallback to `index.html`) | 80 → `WEB_ADMIN_PORT` 8080 |
| `apps/web-employee` — employee self-service SPA | `ims-erp-web-employee` | Static bundle on nginx | 80 → `WEB_EMPLOYEE_PORT` 8081 |
| `apps/web-investor` — investor portal SPA | `ims-erp-web-investor` | Static bundle on nginx | 80 → `WEB_INVESTOR_PORT` 8082 |
| `apps/web-landing` — public website (Astro SSR) | `ims-erp-landing` | Node-standalone server on Bun, user `bun` | 4321 → `WEB_LANDING_PORT` 4321 |
| `apps/web-customer-portal` — customer portal (Astro SSR) | `ims-erp-customer-portal` | Node-standalone server on Bun, user `bun`; sessions in volume `portal-sessions` | 4322 → `WEB_CUSTOMER_PORTAL_PORT` 4322 |

Infrastructure from the same compose file: `postgres` (`postgis/postgis:18-3.6`,
PostGIS is required), `redis` (`redis:8-alpine`, append-only), `dicebear`
(avatar renderer, internal only). Not in compose, provided by you: S3-compatible
object storage, an SMTP account (or Resend), a reverse proxy with TLS.

`apps/user-guide` is not an app in git (only local build output); it is not deployed.

## 2. How images are built

- Each app has a `main-deploy-<app>.yml` workflow. It runs when a pull request
  into `main` is **merged** and touches that app (or `packages/`, `bun.lock`,
  …), and pushes two tags: `dev` (moving) and `sha-<short commit>` (fixed).
  Platform: `linux/amd64` only.
- `main-test-and-build-<app>.yml` runs the tests on every push to `main`.
- Images are private while the GHCR packages are: the server needs
  `docker login ghcr.io` with a token that has `read:packages`.
- Build locally instead: `docker compose -f docker-compose.yml -f docker-compose.local.yml build <service>`
  (adds RustFS + Mailpit for local use; do not use the local file on a server).

### Values baked in at build time

| App | Build-time values | Where CI gets them |
|---|---|---|
| web-landing | `PUBLIC_WEB_URL`, `PUBLIC_CUSTOMER_URL`, `PUBLIC_WHATSAPP_NUMBER` | GitHub repository **variables** (`vars.*`) |
| web-customer-portal | `PUBLIC_WEB_URL`, `PUBLIC_SUPPORT_WHATSAPP`, `PUBLIC_SUPPORT_PHONE` | GitHub repository variables |
| web-admin, web-employee, web-investor | `VITE_API_URL` and the cross-links (`VITE_ADMIN_URL`, `VITE_EMPLOYEE_PORTAL_URL`, `VITE_INVESTOR_PORTAL_URL`) | **Nowhere yet** — see [Known gaps](#9-known-gaps) |

A build-time value cannot be changed by the container's environment: changing
it means a new image.

## 3. Server prerequisites

- Linux host with Docker Engine and the Compose plugin; amd64.
- DNS names for the apps you publish, e.g. `erp.` (admin), `api.`,
  `employee.`, `investor.`, `www.`, `portal.` — pick your own.
- A reverse proxy terminating TLS (Caddy, nginx, Traefik). Only the proxy
  should be reachable from the internet; bind the published ports to
  localhost or firewall them.
- An S3 bucket (AWS or S3-compatible). The backend never creates it, and it
  will not start without `S3_ACCESS_KEY`, `S3_SECRET_KEY`, `S3_REGION`, `S3_BUCKET`.
- An SMTP account (or a Resend API key) for invitations and password resets.

## 4. First deploy

1. Put `docker-compose.yml` on the server and create a `.env` next to it
   (compose reads it for the `${…}` values). Never commit it.
2. Fill the required values (compose refuses to start without the first four):

   | Variable | Notes |
   |---|---|
   | `APP_NAME`, `APP_ID` | Display name and short id |
   | `APP_SECRET` | Long random string; also used as `BETTER_AUTH_SECRET`. Changing it signs everyone out |
   | `POSTGRES_PASSWORD` | URL-safe characters only (it is put into `POSTGRES_URL` unencoded) |
   | `NODE_ENV=production` | Compose defaults to `development` |
   | `INITIAL_ADMIN_EMAIL`, `INITIAL_ADMIN_USERNAME`, `INITIAL_ADMIN_PASSWORD` | The first admin. Required on the first start: the backend refuses the defaults (`admin@example.com`, `admin123456`, `change-me-in-shared-envs`). Not read once an admin exists — remove the password afterwards |
   | `APP_KEY` | Encrypts stored webhook secrets; empty = webhooks cannot be created |
   | `WEB_ADMIN_URL`, `WEB_EMPLOYEE_URL`, `WEB_INVESTOR_URL`, `WEB_CUSTOMER_PORTAL_URL` | Public URLs: email links, Better Auth trusted origins, PDF rendering (`WEB_ADMIN_URL`) |
   | `CORS_ORIGINS` | Every browser origin that calls the API, comma separated; `https://*.example.com` allows one subdomain level |
   | `S3_*`, `MAIL_*` | Storage and email, see section 3 |

   Optional: `IMAGE_TAG` (default `dev`; use a `sha-…` tag to pin), `TZ`
   (default `Asia/Jakarta`), the host ports, `SCHEDULER_ENABLED`,
   `PDF_RENDER_BASE_URL` (when the admin URL is not reachable from inside the
   backend container), `WEB_HANDOFF_SECRET` (same value for landing and portal;
   required in production), `WEB_LANDING_*` / `PORTAL_*` (landing and portal
   runtime settings, see the compose file).
3. Log in to GHCR and start:

   ```powershell
   docker login ghcr.io
   ```

   ```powershell
   docker compose pull
   ```

   ```powershell
   docker compose up -d
   ```

4. Watch the backend start (section 5) with `docker compose logs -f backend`,
   then sign in to the admin app with the first admin.
5. In the admin app, fill the **company profile** (it is not seeded) and set up
   the payment gateways if used (needs section 9, item 2).

## 5. What the backend does on every start

Before it accepts requests (`database/startup/`, **verified** 2026-12-11 with
the locally built image against throwaway PostGIS/Redis):

1. Takes a Postgres advisory lock, so two copies starting together take turns.
2. Applies pending migrations. They are embedded in the binary; there is no
   migrations folder and no separate migrate step.
3. Inserts missing reference data (first admin, Indonesian locations,
   organization, notification templates, chart of accounts, cash/bank
   accounts, tax types, PPh 21 tables, leave types, purchase term templates).
   Existing rows are never changed, so owner edits survive restarts. Demo data
   is never seeded on a server.
4. Flushes Redis only if step 3 inserted rows.
5. Starts listening, then starts the queue workers and (with
   `SCHEDULER_ENABLED=true`) the scheduled jobs.

Any failure in steps 1–3 logs the reason and exits with code 1; the restart
policy retries, so the error stays visible in the logs. A first start on an
empty database takes about 10 seconds (91 819 rows). `DB_MIGRATE_ON_START` and
`DB_SEED_ON_START` (default `true`) switch the steps off; seeding needs
migrations on.

## 6. Domains and reverse proxy

Point each public name at its container port and let the proxy add TLS:

| Public name (example) | Upstream |
|---|---|
| `api.example.com` | `backend:3000` (host `APP_PORT`) |
| `erp.example.com` | `web-admin:80` |
| `employee.example.com` | `web-employee:80` |
| `investor.example.com` | `web-investor:80` |
| `www.example.com` | `web-landing:4321` |
| `portal.example.com` | `web-customer-portal:4322` |

- The API's WebSocket endpoint `/ws` must be upgraded by the proxy; nginx
  needs explicit settings and a long `proxy_read_timeout` (runbook,
  "Realtime socket").
- Forward `X-Forwarded-For`: the sign-in rate limit (10 per 5 minutes) is
  per client IP, read from that header.
- Run **one** backend instance: the realtime hub is in-process and the
  scheduler must run once. Scaling out needs Redis pub/sub first.
- The landing site and portal call the backend over the compose network
  (`http://backend:3000`), not through the proxy.

## 7. Updating and rolling back

- Update: `docker compose pull` then `docker compose up -d`. A new backend
  image migrates the database on its first start (**verified** for one pending
  migration).
- Pin versions in production with `IMAGE_TAG=sha-<commit>` instead of `dev`,
  so a merge to `main` never changes the server by itself.
- Rollback: set `IMAGE_TAG` back to the previous `sha-…` and `up -d`.
  Migrations are append-only and are **not** reversed: an older backend on a
  newer schema is untested, so take a database backup before every update.
- Breaking env renames are flagged with `!` in the commit title (for example
  #311 renamed the payment and web-URL variables); read the PR before updating.

## 8. Operations

- Logs: `docker compose logs -f <service>` (backend logs are JSON, pino).
- Health: compose health checks cover postgres, redis and dicebear. The
  backend has **no** health endpoint; "Elysia is running at …" in its log
  means it is ready.
- Data volumes: `postgres-data`, `redis-data` (queues + cache),
  `portal-sessions` (customer portal sessions). Uploaded files live in S3.
- Backups: **not established** (runbook, "Backup/restore"). Until a procedure
  is agreed and verified, at least take a `pg_dump` before each update and
  keep the S3 bucket versioned.
- Secrets: keep `.env` readable by the deploy user only; rotate
  `INITIAL_ADMIN_PASSWORD` out of it after the first start.

## 9. Known gaps

Found while writing this page (2026-12-12), from the code on `main`; each needs
its own change before a production deploy:

1. **SPA API URL is not set in published images.** The three nginx SPAs read
   `VITE_API_URL` (and the cross-links) at build time. A local
   `bun run build` picks them up from `apps/web-*/.env`, but an image build
   does not: `.env` is gitignored (absent in CI), the root `.dockerignore`
   excludes `**/.env` (absent in a local `docker build` too), and the
   Dockerfiles declare no build args. The images therefore call
   `http://localhost:3000` for the API, which only works on the developer's
   own machine. Fix: build args in the Dockerfiles and
   repository variables in the three workflows, like the Astro apps.
2. **Payment gateway and Google sign-in cannot be configured through compose.**
   The backend service in `docker-compose.yml` does not pass
   `PAYMENT_GATEWAY_SECRET_KEY` (without it gateway credentials cannot be
   stored), the other `PAYMENT_GATEWAY_*` values, `GOOGLE_CLIENT_ID` /
   `GOOGLE_CLIENT_SECRET`, `NOTIFICATION_RETENTION_DAYS` or the
   `SCHEDULER_*_CRON` overrides. Until compose passes them, add them in a
   `docker-compose.override.yml` under `services.backend.environment`.
3. **No backup procedure and no backend health endpoint** (section 8).
4. **`docker-compose.yml` pins `postgis/postgis:18-3.6`**, while the startup
   verification used `18-3.7-alpine`; keep one version and record it.
