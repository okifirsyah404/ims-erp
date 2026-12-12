# Runbook

Everyday commands. **Verified** = actually executed and passed in this repo.
Everything else is proposed until run.

> 2026-10-28: the NestJS backend (`apps/backend-nest`, package `backend`) was
> deleted; `apps/backend` is the backend. All previously verified
> commands were tied to backend-nest and are superseded — re-verify and record
> outcomes here as you run them.

## Setup

```powershell
bun install          # restore workspace installs
```

Environment is loaded per-workspace from `.env` (the backend uses
`dotenv` + `dotenv-expand`). Variable **names** (never commit values):
`APP_*`, `POSTGRES_*`, `REDIS_*`, `S3_*`, `MAIL_*` (`MAIL_SMTP_*`, not
`SMTP_*`), `PDF_*`, `SCHEDULER_*`; frontend `VITE_API_URL`. Inspect
`apps/backend/src` for the authoritative list when touching config.

## Build / run

| Command | Where | Status |
|---|---|---|
| `bun run dev` | repo root | ✅ verified 2026-10-29 — `turbo run dev`; live HTTP bring-up |
| `bun dev` | `apps/backend` | ✅ verified 2026-10-29/30 — `bun run --watch src/index.ts` |
| `bun run build` | repo root / `apps/web-admin` | ✅ verified 2026-10-29/30 (web-admin tsc + vite) |
| `bun run dev:website` / `bun run dev:portal` | repo root | proposed — the public website (`@ims-erp/web-landing`, :4321) and the customer portal (`@ims-erp/web-customer-portal`, :4322) in `apps/`, moved in 2026-11-15; their `astro check` (0 errors) and `astro build` were verified the same day, dev servers not started here |
| `bun run dev:employee` | repo root | ✅ verified 2026-11-25 (build only) — the employee portal (`@ims-erp/web-employee`, :5174; web-admin keeps :5173). `vite build` and `tsc -p tsconfig.app.json --noEmit` clean; the dev server was not started |
| ~~`bun run dev:guide`~~ | repo root | removed 2026-12-04 (ERP-0263): `apps/user-guide` was deleted and the script with it; `bun run dev` no longer starts a site on :4323 |
| `bun run typecheck` | repo root | ✅ verified 2026-11-15 — 6/6 turbo tasks, including `astro check` of `@ims-erp/web-landing` (167 files) and `@ims-erp/web-customer-portal` (147 files), 0 errors each |

## Checks

| Command | Where | Status |
|---|---|---|
| `bun run lint` | repo root | ✅ verified 2026-10-28→30 — pass; remaining warnings pre-existing |
| `bun run typecheck` | repo root | ✅ verified 2026-10-28→30 — backend clean |
| `bun run test` | repo root | ✅ verified 2026-11-25 — 8/8 turbo tasks (backend 1608 incl. 8 new employee-portal, web-admin 211, locales 110, employee-portal 5, web-customer-portal 68, web-landing 25, react-email 6) |
| `bunx tsc -p tsconfig.app.json --noEmit` | `apps/web-admin` | ✅ verified 2026-11-20 — 0 errors. The root `typecheck` does not cover web-admin (no `typecheck` script); this is the real check (also part of `build`) |
| `bunx tsc -p tsconfig.app.json --noEmit` | `apps/web-employee` | ✅ verified 2026-11-25 — 0 errors (same reason: the app has no `typecheck` script) |
| `bun docs/architecture/gen-role-permission.ts` | repo root | ✅ verified 2026-11-23 — rewrites the generated block of `docs/architecture/role-permission.md` (628 routes, 0 unresolved). Run after any route, guard option or role-grant change |

### Live smoke tests (need a running backend on :3001)

These hit real HTTP against seeded data; they are **not** part of `bun run
test` and must be run deliberately. Run them from `apps/backend` (config is
loaded per-workspace from `.env`).

| Command | Proves | Status |
|---|---|---|
| `bun run scripts/smoke-admin-api.ts` | 18 checks over `/admin/users`, `/admin/roles`, `/admin/roles/permissions`, `/admin/audit`, `/admin/invitations`, the escalation guard, and every member denial (403) | ✅ verified 2026-11-02 — 18 passed / 0 failed |
| `bun run scripts/smoke-cache-invalidation.ts` | the shared `auth.users` cache: an admin deactivate/restore/soft-delete is visible on the self-service read path **immediately** (no 5-minute staleness) | ✅ verified 2026-11-02 — 9 passed / 0 failed, idempotent |
| `bun run scripts/smoke-avatar-worker.ts` | the avatar BullMQ worker was **started through the worker registry** and is subscribed to the queue: dispatches a job and waits for the worker to consume it (state leaves `waiting`) | ✅ verified 2026-11-02 — consumed, idempotent |
| `bun run scripts/smoke-login-gate.ts` | the web-admin login gate on the real Better Auth instance (ADR-0017 §8, ADR-0018): app admin without membership signs in, portal role alone is refused with 403, portal role plus an internal membership signs in. Creates and removes its own users | ✅ verified 2026-11-14 — 8/8 cases on a throwaway local database. Needs `POSTGRES_URL` pointed at that database, never the dev one |

Both scripts sign in as the seeded admin (`admin@local.com`) and/or member
(`member.seed@entragate.local`) and reference the seeded organization id.
`smoke-cache-invalidation.ts` restores its fixture, so it is safe to re-run;
`smoke-admin-api.ts` creates and deletes its own throwaway role.

`smoke-avatar-worker.ts` asserts **consumption only**, not a rendered avatar.
Avatar rendering calls DiceBear, which the Compose stack exposes only as an
internal service (`http://dicebear:3000`, no published port), so a bare local
`bun run dev` cannot complete a render — the job is consumed and then fails on
`ECONNREFUSED` to DiceBear. That failure proves the worker is wired; it is not
a regression. To assert the rendered image outside Compose, point
`AVATAR_API_URL` at `https://api.dicebear.com`.


> The backend dev log prints full session cookies. Do not paste it into
> issues, chats or commits.

## Realtime socket (`/ws`) and reverse proxies

The API exposes one WebSocket endpoint, `GET /ws` (ADR-0016), authenticated by
the Better Auth session cookie presented with the upgrade request. A proxy in
front of `apps/backend` must forward the upgrade or the browser sees a 401/hang
instead of a socket:

| Proxy | Requirement |
|---|---|
| nginx | `location /ws { proxy_pass http://backend:3001; proxy_http_version 1.1; proxy_set_header Upgrade $http_upgrade; proxy_set_header Connection "upgrade"; proxy_set_header Host $host; proxy_read_timeout 3600s; }`. The default `proxy_read_timeout 60s` silently drops an idle socket. |
| Caddy | nothing to add — `reverse_proxy` forwards `Upgrade` by default. |
| Traefik | nothing to add for a standard HTTP router; do not enable a per-route `passHostHeader: false` unless the cookie domain allows it, or the session cookie will not be sent on upgrade. |
| Cloudflare / any CDN | must not buffer the endpoint; keep `/ws` out of the cache rules. |

Verified locally (2026-11-13): a raw upgrade without a session returns
`401 {"message":"Authentication required"}`; with a session the socket opens
and `hub.publish` reaches the client. Unit coverage lives in
`apps/backend/test/unit/realtime.hub.test.ts` and `realtime.gateway.test.ts`.

The hub is **in-process** (`Map<userId, sockets>`). Running more than one API
instance requires Redis pub/sub fanout first — until then each instance only
knows its own connections.

## Database (apps/backend)

Use the package scripts — all run drizzle-kit under the Bun runtime
(`bunx --bun drizzle-kit ...`); the `--bun` flag is required because the DB
driver is `drizzle-orm/bun-sql`:

```powershell
bun run drizzle:generate   # from schema diff (config: apps/backend/drizzle.config.ts) — verified 2026-11-19 (baseline below: "No schema changes")
bun run drizzle:migrate    # apply migrations — verified 2026-11-19 on a local database (baseline below)
bun run drizzle:push       # only against a local database you can drop and recreate
bun run drizzle:studio     # inspect
bun run drizzle:seed       # seed runners (database/seeders) — verified idempotent (run twice)
```

**On server start (2026-12-11).** `src/index.ts` calls `prepareDatabase()`
(`database/startup/`) before it listens, in `bun run dev` and in the compiled
image alike:

1. Under a Postgres advisory lock (one instance at a time), apply pending
   migrations. The SQL is embedded in the binary through
   `database/startup/migrations.generated.ts` and run by drizzle's own
   migrator, so `drizzle-kit migrate` and the server agree on what is applied.
   `drizzle:generate` regenerates the manifest; `test/unit/migration-manifest.test.ts`
   fails when it is stale (`bun scripts/gen-migration-manifest.ts`).
2. Insert the missing reference rows: first admin, locations (JSON embedded),
   organization, notification templates, chart of accounts, cash/bank
   accounts, tax types, PPh 21 tables, leave types, purchase term templates.
   Existing rows are never changed. The company profile, products,
   warehouses, inventory and demo data are not seeded here (`drizzle:seed` only).
3. Flush Redis only when step 2 inserted rows.

Any failure logs and exits 1. The first admin comes from `INITIAL_ADMIN_*`
and only while no admin exists; the defaults are refused. Switches:
`DB_MIGRATE_ON_START`, `DB_SEED_ON_START` (default `true`; seeding needs
migrations). Verified 2026-12-11 with the compiled binary against a throwaway
PostGIS 18 container: defaults refused (exit 1, 105 migrations applied, 0
rows seeded); explicit admin → 91 819 rows, Redis flushed, listening; two
copies restarted together → both `inserted: 0`, Redis kept, an edited
province name kept; `drizzle-kit migrate` afterwards applied nothing; the
full `drizzle:seed` still ran clean on top.

`auth:generate` is intentionally not listed: the `@better-auth/cli` 1.4.x
generator regresses `drizzle/schemas/auth.schema.ts` and its script path is
stale — hand-write auth-schema deltas instead (root `AGENTS.md` hard rule).

**Migration baseline (ADR-0024 + ADR-0019, per-schema since 2026-11-21,
re-squashed 2026-11-24).** History, kept honest:

- 2026-11-12 → 2026-11-19: `generate` / `migrate` were **blocked on main**
  ("Conflicting migrations detected", a branching snapshot chain), and
  migrations were hand-written and verified with `database/migrate-reset.ts`.
- 2026-11-19: the v1 chain (31 steps) was moved to
  `apps/backend/database/migrations-archive/v1` (history only, never applied)
  and replaced by a single baseline migration, `20261120061847_last_daredevil`
  (18 schemas, 164 `CREATE TABLE` statements, 0 cross-schema `REFERENCES`).
- 2026-11-21: that single baseline was re-split into **one migration per
  Postgres schema** — 20 folders, `20261120214111_create_auth_schema` through
  `20261120214130_create_warehouse_schema` — restoring the ADR-0019 property
  that a reader can see which migration introduced which table. That single
  baseline folder is no longer in the tree (git history only; the 2026-11-24
  re-squash replaced the chain). The chain is **1 `base` + 19 chained `diff`
  snapshots** in dependency order (`auth` first, then alphabetical), produced by
  `drizzle-kit generate` against a cumulative `--schema` list — generated, not
  hand-assembled, so `check`/`generate` agree by construction.
- Verified 2026-11-19 (single baseline) and 2026-11-21 (per-schema chain) on
  throwaway local databases (dropped afterwards): `drizzle:migrate` applied it
  cleanly; `drizzle:seed` ran twice and the second run inserted nothing; a
  second `drizzle-kit generate` printed "No schema changes"; `drizzle-kit check`
  printed "Everything's fine". On 2026-11-20 a fresh local database
  (`ims_smoke`) was migrated and seeded again for the live API smoke test. The
  2026-11-21 run additionally proved the split is **equivalent** to the
  single baseline: the 20 folders concatenate to the same 728 statements, and
  `pg_dump --schema-only` of a database built from the chain is identical to one
  built from the single baseline (9669 lines, 169 tables, 22 schemas, 20 journal
  rows, 0 cross-schema FKs).
- So `generate` and `migrate` work again. New schema changes: edit
  `docs/database/docs.dbml` first, then the Drizzle schema, run
  `bun run drizzle:generate`, inspect the SQL, and apply it to a local database
  you can drop and recreate.
- 2026-11-24: the 33-folder chain (20 per-schema baseline folders + 13
  incremental ones added between 2026-11-21 and 2026-11-24) was **squashed back
  to 20 per-schema folders** — `20261123204301_create_auth_schema` through
  `20261123204332_create_warehouse_schema` — so `database/migrations` again
  matches `drizzle/schemas` one folder per Postgres schema. The 33 old folders
  are gone from the tree and remain in git history only (no
  `migrations-archive/v4`: the archive folders `v2`/`v3` were already dropped
  from the tree on 2026-11-21 for the same reason). Regenerated, not
  hand-assembled: same cumulative `--schema` order (`auth` first, then
  alphabetical), 1 `base` + 19 chained `diff` snapshots. Equivalence checked
  without a database: the 20 folders concatenate to the **same 758 statements**
  as a single `generate` from `drizzle/schemas/*.schema.ts` (0 missing, 0 extra),
  both create **176 tables**, every statement touches only its own schema, and
  `check` → "Everything's fine" plus `generate --explain` → `no_changes`. Two
  things were intentionally **not** carried over because a baseline starts from
  an empty database: the ERP-0094 portal-role `UPDATE` backfill and the
  `add_gallery_images` `INSERT … SELECT` backfill (both were data-only, both
  remain in git history). A database migrated by the 33-folder chain cannot be
  upgraded in place; rebuild it with `bun run drizzle:migrate-reset`.
- 2026-11-26 (ERP-0166): `20261126101626_erp0166_stocks_nulls_not_distinct` is
  **hand-written** (`drizzle-kit generate --custom`): it rebuilds the two
  `inventory.stocks` scope indexes `NULLS NOT DISTINCT`, which drizzle-orm
  cannot declare on a partial unique index. A schema-only regeneration or a
  future squash would silently drop it — carry its SQL into the inventory
  baseline, and check `pg_indexes` afterwards. Verified on a throwaway
  database: full chain applied, both indexes `NULLS NOT DISTINCT`.

Local reset recipe (also used for the reset tooling):

```powershell
docker exec ims-erp-postgres-1 sh -c 'createdb -U "$POSTGRES_USER" ims_erp_scratch'
# point POSTGRES_URL / POSTGRES_DB at ims_erp_scratch for these commands only
bun run database/migrate-reset.ts          # drops every schema, migrates, seeds
bun run database/seeders/index.ts          # second seed run: must insert nothing new
bunx --bun drizzle-kit push --explain      # prints the diff, executes nothing
```

- Never use `drizzle-kit generate --fix-conflicts`.
- Payment gateway secrets are sealed with `PAYMENT_SECRET_KEY`; without it,
  creating a gateway answers 409 "secret not available" (verified 2026-11-20).

Local infra: `docker-compose.yml` publishes no Postgres/Redis ports; the dev
`.env` expects 15432/16379. Use an override file kept outside the repo:
```yaml
services:
  postgres: { ports: ["15432:5432"] }
  redis: { ports: ["16379:6379"] }
```

Rules:
- **PostGIS is required** for the project module's field attendance
  (`ST_Distance` / `ST_DWithin` on `project.addresses.site_point`, a
  `geometry(point, 4326)` column with a GiST index — the Drizzle PostGIS guide
  pattern). `docker-compose.yml` runs `postgis/postgis:18-3.6`; the local
  FlyEnv Postgres 18.7 has PostGIS 3.7.0 installed from the OSGeo
  `postgis-bundle-pg18` build (its `bin\postgisgui\` brotli DLLs and a
  `libnghttp2-14.dll` must sit next to `postgres.exe`, or the extension fails
  to load). The backend calls `ensurePostgisExtension` at boot and **warns**
  (does not crash) when the extension is missing — only site check-in fails
  then, every other route works.
- The radius is the `project.settings` row `attendance/site_radius_meters`
  (default **100 m** when absent), snapshotted onto each `project.site_attendances`
  row at check-in.
- **The employee portal's dev origin must be allowed twice** (verified
  2026-11-26 by browser walk-through): `CORS_ORIGINS` in
  `apps/backend/.env` (comma separated; `cors.json` before 2026-12-11) needs
  `http://localhost:5174` for credentialed XHR, **and**
  `betterAuthTrustedOrigins` needs it too (dev 5174 is built in; a deployed portal sets `WEB_EMPLOYEE_URL` in `apps/backend/.env`) — without the second entry every
  portal sign-in answers "Invalid origin" even though CORS passes. The
  committed `.env.example` already carries the three dev origins.
- Never run `drizzle-kit push` or migrations against a database you cannot
  recreate. Push only ever runs against such a database.
- Before a `generate` run, confirm `drizzle-kit check` is clean; if the chain
  looks inconsistent, create a fresh local database, apply the full set from
  scratch, and record the outcome before proceeding.
- `auth:generate` script pins nothing (`auth@latest`) — pin before running.
- Seeds must be idempotent (safe to run twice).

## Docker

The server-side deploy path (first deploy, env per app, proxy, updates, known
gaps) is in [`../DEPLOYMENT.md`](../DEPLOYMENT.md); this section is the reference.

Compose provides `postgres` + `redis` (local infra) plus `backend`, `web-admin`,
`web-landing` (:4321) and `web-customer-portal` (:4322) services pulling
published GHCR images (`ghcr.io/okifirsyah404/*`, `docker-compose.yml`); build images from source
with `docker-compose.local.yml`. A source-build backend Dockerfile for local dev
iteration is open backlog work.

The two Astro services are Node standalone servers (`apps/<app>/Dockerfile`:
`astro build`, then a production `node_modules` next to `dist/`). Their
`PUBLIC_*` values are inlined into the client bundle at build time, so they are
Docker build args, not runtime env; server-context values (`ERP_API_BASE_URL`,
`WEB_HANDOFF_SECRET`, …) are runtime env. The portal keeps server-side sessions
on disk (`/app/.astro/session`), mounted as the `portal-sessions` volume.

Published images (ERP-0107): all four apps are pushed to GitHub Container
Registry as `ghcr.io/okifirsyah404/ims-erp-{backend,web-admin,landing,customer-portal}`
by the `main-deploy-*.yml` workflows when a PR touching the app merges into
`main` (tags `sha-<sha>` and `dev`). They log in with the workflow's
`GITHUB_TOKEN` (`packages: write`); no registry secrets. New packages are
private: a server pulls after `docker login ghcr.io` with a PAT that has
`read:packages`, or the packages are made public in their GitHub settings. The
build args come from GitHub repository variables `PUBLIC_WEB_URL`,
`PUBLIC_CUSTOMER_URL`, `PUBLIC_WHATSAPP_NUMBER` (landing) and
`PUBLIC_WEB_URL`, `PUBLIC_SUPPORT_WHATSAPP`, `PUBLIC_SUPPORT_PHONE` (portal);
unset = the app's production defaults. The `main-test-and-build-*` workflows
run `astro check` (with `bun --bun`), `bun test` and an unpushed Docker build
on PRs. Both images run on Bun only (build and `bun dist/server/entry.mjs`);
the portal build relies on the PWA patches in `patches/`, so every Dockerfile
that runs `bun install --frozen-lockfile` copies `patches/` first.

```powershell
docker compose -f docker-compose.yml -f docker-compose.local.yml up postgres redis    # infra for local backend dev
docker compose -f docker-compose.yml -f docker-compose.local.yml up rustfs s3-init mailpit   # S3 + email for local backend dev
docker compose -f docker-compose.yml -f docker-compose.local.yml up --build web-landing web-customer-portal
```

### Server ready for use (P7-7, ERP-0221)

What a deployed backend needs, and how each part is checked. Values live in
the server's `.env`; only the names are listed here.

| Part | Variables | Notes |
|---|---|---|
| PDF (SPH, payslip, agreement) | `PDF_CHROMIUM_PATH` (set by the image: `/usr/bin/chromium-browser`), `PDF_RENDER_BASE_URL` (empty = `WEB_ADMIN_URL`) | The backend image installs Alpine `chromium` and fonts. Chromium opens the admin print page, so the render URL must be reachable **from the backend container**. |
| File storage | `S3_ACCESS_KEY`, `S3_SECRET_KEY`, `S3_REGION`, `S3_BUCKET`, `S3_ENDPOINT` (empty = AWS), `S3_USE_PATH_STYLE` (compose default `true`) | The bucket must exist; the backend never creates it. |
| Email | `MAIL_PROVIDER`, `MAIL_FROM`, `MAIL_SMTP_HOST`, `MAIL_SMTP_PORT` (compose default 587), `MAIL_SMTP_USER`, `MAIL_SMTP_PASSWORD`, `MAIL_SMTP_SECURE`, or `MAIL_RESEND_API_KEY` | Before P7-7 the compose file passed `SMTP_*`, which the config loader never read, so no email left a Docker deploy. |
| Scheduled reminders | `SCHEDULER_ENABLED` (compose default `true`), `SCHEDULER_*_CRON` | Exactly one backend instance should run the scheduler. |
| Sign-in limit | none | Better Auth allows 10 sign-in requests per 5 minutes per client IP (`src/providers/better-auth/options/rate-limit.auth.ts`), counted in Redis. Over the limit: HTTP 429 with `X-Retry-After`; the login forms say "too many attempts". The IP is read from `x-forwarded-for`: the reverse proxy must set it, or every client shares one bucket. |

`docker-compose.local.yml` adds RustFS (S3 :9000, console :9001, keys
`rustfsadmin`/`rustfsadmin`, bucket `ims-erp-local` made by the one-shot
`s3-init`) and Mailpit (SMTP :1025, inbox http://localhost:8025), and points
the locally built backend at them. The compose files are checked with
`docker compose -f docker-compose.yml -f docker-compose.local.yml config --quiet`.

Verification (2026-11-30, local):

- the backend image's Chromium prints a PDF: checked by the CI smoke test
  in `main-test-and-build-backend.yml` (a local build stalled on the Alpine
  mirror here);
- a product image upload lands in RustFS and is served back (presigned URL);
- a resent invitation arrives in Mailpit with the claim link;
- with `SCHEDULER_ENABLED=true` the daily-report reminder fires on its own
  and writes `hr.work_report_missing` notifications;
- (2026-12-01, B-35) with `SCHEDULER_ENABLED=true` and
  `SCHEDULER_PROJECT_TASK_DUE_CRON="* * * * *"` the project task reminder
  (`project-task-due` queue, default 07:00 WIB) writes `project.task_due` for a
  task due tomorrow. Run `bun run --watch src/index.ts` directly: `turbo run dev`
  does not pass these variables through;
- the eleventh sign-in attempt within the window gets 429 and the form shows
  the message.

Production still needs the server and SMTP account from the owner (NM-5),
and the daily backup below.

## Troubleshooting notes

| Symptom | First check |
|---|---|
| Redis connect failures | `REDIS_*` env names |
| Cache entries "stale" for 30 s–5 min diffs | TTL is ms in Keyv, s in Better Auth secondaryStorage |
| A user update is not visible on the read path | Every writer of `auth.users` must evict the shared `user:*` keys (`src/app/user/constants/cache.ts`) — a new write path that forgets this reintroduces 5-minute staleness |
| Backend crashes at startup resolving a controller | A module `container.ts` is missing a token registration (the HR numbering gap, fixed 2026-11-20); the live smoke test booted every controller cleanly afterwards |
| Strange migration warnings | rc-channel drizzle; see `stack-compatibility.md` unresolved issues |
| Auth route body not parsed | Elysia body parsing config; better-auth needs raw bodies for webhooks/sign-up |
| Two modules "share" a route and the wrong handler answers | Check the actual registered paths (`prefix` + sub-path) before assuming mount order; with prefix-wrapped plugins the FIRST registration wins, but a prefix + `.get('/')` registers `/prefix/` (a *different* route) |

## Backup/restore

Not established. Postgres dump/restore commands must be agreed before phase 7;
record the verified approach here once proven. Do not improvise against DBs
you can't recreate.

## Hygiene

- After schema changes: generated migration inspected by a human.
- After touches: run lint + tests in the affected workspace and update
  `progress.md` with the exact commands and outcomes.
