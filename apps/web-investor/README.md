# web-investor

Investor portal (`@ims-erp/web-investor`, ERP-0254 / M11-7). Same stack as
`apps/web-employee` (React 19 + Vite 8 + TanStack Router/Query/Form + Tailwind 4
+ `@ims-erp/ui`), mobile friendly, Indonesian by default (id/en switch, light/dark).

## Who may sign in

Investors only (decision 13). After a Better Auth sign-in (email or username +
password, no Google) the `_authed` guard calls `GET /investors/portal/v1/me/status`:

- 401/403 (no app role `investor`, or no live active `investor.investors` row)
  → the session is signed out and `/login?error=portal-denied` explains why;
- `deviceVerified: false` → `/verify-device` (IV-9): "Kirim kode" emails an
  8-digit code, the code sets a signed device cookie trusted for 30 days, then
  the investor returns to the page they asked for.

The backend `investor-portal` guard enforces the same rules on every route.

## Routes

| Path | Purpose |
| --- | --- |
| `/` | Dasbor: cards, charts, profit sharing with the calculation steps, loans and installments, funded projects and settlements, published reports, deposit/withdrawal history, PDF/Excel export per year (`?year=`) |
| `/requests` | Tambah modal (amount, transfer date, proof) and Penarikan (amount ≤ available); own requests with status, cancel while `submitted` |
| `/reports` | Published yearly reports |
| `/profile` | Contact data (read only), change password, trusted devices with revoke |
| `/login`, `/forgot-password`, `/reset-password` | Better Auth sign-in and password reset |
| `/verify-device` | Device verification code |
| `/invite/$token` | Investor invitation claim (username + password + phone); refuses non-investor tokens |

## Backend endpoints

Every call and its assumed request/response type lives in one file,
`src/lib/portal-api.ts`, so it can be reconciled with the backend contract.

```
GET    /investors/portal/v1/me/status          # device-exempt access probe
POST   /investors/portal/v1/device/challenge   # email the 8-digit code
POST   /investors/portal/v1/device/verify      # { code, label? } → device cookie
GET    /investors/portal/v1/me
GET    /investors/portal/v1/me/dashboard?year=YYYY
GET    /investors/portal/v1/me/funds?page=&limit=
POST   /investors/portal/v1/me/funds           # multipart: direction, amount, transferDate?, note?, proof?
POST   /investors/portal/v1/me/funds/:id/cancel
GET    /investors/portal/v1/me/reports
GET    /investors/portal/v1/me/devices
DELETE /investors/portal/v1/me/devices/:id
GET    /investors/portal/v1/me/export.pdf?year=
GET    /investors/portal/v1/me/export.xlsx?year=
GET    /invitations/claim/:token               # public, shared with web-admin
POST   /invitations/claim/:token               # { username, password, phone }
GET    /username-availability?username=
GET    /companies/branding                     # public login branding
```

Amounts are integer IDR minor units; every conversion and format goes through
`@ims-erp/common/money`.

## Development

```bash
cp .env.example .env          # VITE_API_URL, e.g. http://localhost:3001
bun run dev                   # http://localhost:5175 (web-admin 5173, web-employee 5174)
```

The backend must allow this origin (CORS / Better Auth `trustedOrigins` via
`INVESTOR_WEB_URL`), or sign-in and every portal call fail.

## Checks

```bash
bun run lint
bun run test
bun run typecheck             # tsc -p tsconfig.app.json --noEmit
bun run build
```

## Deploy

Docker build context is the repository root:

```bash
docker build -f apps/web-investor/Dockerfile .
docker compose up -d web-investor   # host port WEB_INVESTOR_PORT (8082)
```

`VITE_API_URL` is baked in at build time (same as web-admin and web-employee).
