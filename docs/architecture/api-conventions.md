# API Conventions

Conventions for backend HTTP endpoints (`apps/backend`). Envelope
conventions carry over from the prior backend implementation.

## Routing / route shape

- Elysia routes per domain (`src/app/<domain>/routes|controllers`), Bun runtime.
- Resource-style paths per domain; keep existing verbs stable so tests/e2e
  don't churn.
- Auth: Better Auth session context is resolved in the route handler; the
  Better Auth instance lives in `src/providers/better-auth/` (options,
  plugins, openapi extractor).

## Validation

- Request bodies/params validated with zod at the boundary (Elysia route
  schemas or explicit zod parse). Parse → typed input → service.
- Never trust raw JSON: parse at the boundary; then the service refines.
- Pagination requests: `page` (1-based) + `limit` plus the filters the
  repository actually supports. Document supported filters/sorts per endpoint;
  do not claim unsupported capabilities.

## Response envelope

- List endpoints return `TPaginationResult<T>` from `@ims-erp/common`:

```jsonc
{
  "meta": { "page": 1, "limit": 20, "total": 57, "totalPages": 3 },
  "data": [ /* T */ ]
}
```

- `total` counts matching alive rows before the page is cut — the envelope is
  self-consistent with `data`.
- **Repository convention (one page, one method, one helper).** A repository
  method that answers one filtered page is named `paginate`, or
  `paginate<Thing>` when one repository serves several lists
  (`paginateMembers`, `paginateReceipts`, `paginateIncoming`,
  `paginateTaxTypes`). It takes **one request object** — `TPaginationRequest &
  { ...filters }` with the tenant inside it — never `(organizationId, filters,
  pagination)` positionally, and it returns `TPaginationResult<T>` built by
  `paginationResult(request, total, data)` from
  `apps/backend/src/utils/pagination.util.ts`. `totalPages` is
  `Math.ceil(total / limit)`, so an empty result set reports **0** pages;
  callers clamp (`useClampPage` in web-admin). A `paginate` that returns bare
  rows plus a separate `count()` is the defect this convention removes: the
  service would have to hand-build `meta` and the two could disagree.
- Single-resource endpoints return the row object; `204`/`200` semantics per
  mutation kind.
- Public (unauthenticated-session) catalog lists follow the same contract: the
  `@ims-erp/common` `TPaginationMeta` (`{ page, limit, total, totalPages }`)
  with the query parameter `limit` (not `pageSize`).
  `GET /inventory/public/v1/catalog/products` answers `okPaginated(...)`
  (rows in `data`, meta in `pagination`).

### Sorting a list (BE-1-1)

- A list used by a web table sorts on the server through a **whitelisted sort
  enum** in its query contract (`sort` + `order`, or the existing
  `sortBy`/`sortDir`), mapped to an `orderBy` column in the repository. Never
  interpolate the raw string into SQL.
- Always add a stable id tie-breaker (`asc(id)`/`desc(id)`) after the chosen
  column, so equal values keep one stable order across pages. The shared
  helper is `apps/backend/src/utils/sort-order.util.ts`.
- Only columns that exist in SQL can be whitelisted. Totals, balances, status
  labels and other computed values stay out until they are computed in SQL;
  the web marks such columns non-sortable.
- Implemented module by module.
  - **Sales:** `GET /sales/{quotations,orders,delivery-notes,invoices,returns}`
    accept `sort` (`code`, `status`, the document date, `createdAt`) and
    `order` (`asc`/`desc`, default `desc`).
  - **Procurement:** `GET /procurement/purchase-requests` and
    `/purchase-orders` accept `code`, `status`, their dates
    (`requestDate`/`neededBy`, `orderDate`/`expectedDeliveryDate`) and
    `createdAt`; `/receipts` accepts `code`, `receiptDate`, `createdAt`;
    `/purchase-returns` accepts `code`, `status`, `returnDate`, `createdAt`.
  - **Finance:** supplier bills, bank reconciliations, report archives,
    chart of accounts, accounting periods, journal entries, cost centres,
    cash & bank movements and fixed-asset depreciation each accept their own
    whitelisted keys (`code`, `status`, the document date, money columns that
    are real SQL columns, `createdAt`).
  - **Inventory:** stock balances (`quantityOnHand`, `averageCost`,
    `totalValue`, `lastMovementAt`, …), stock movements and serial units.
  - **Project / ticket / HR:** projects, BASTs, warranties, licence
    contracts, licence events, leads, tickets, attendance, leave, overtime,
    HR tasks and employee advances/settlements.
- **Documented exempt lists** (small, fixed lookups; they stay unpaginated and
  unsorted on purpose): `GET /sales/delivery-notes/deliverable-orders`,
  `GET /sales/delivery-notes/serials`,
  `GET /sales/returns/returnable-deliveries`,
  `GET /procurement/receipts/receivable-orders`,
  `GET /procurement/purchase-returns/returnable-receipts`,
  `GET /procurement/purchase-requests/open-lines`, and
  `GET /procurement/purchase-requests/items`. Extend this list only when a
  lookup is genuinely bounded.

## OpenAPI documentation (`/docs`, L-18)

The backend serves one OpenAPI document at `/docs` (UI) and `/docs/json`,
built from the route declarations; there is no hand-written spec (the old
`docs/architecture/api/licensing.yaml` was removed).

- **One call per route.** `detail: routeDoc({ summary, description, permission,
  params, query, body, response, paginated, status, errors })` from
  `src/http/openapi.ts`. `params`, `query` and `body` are the SAME zod schemas
  the handler `parse`s (hoist an inline `z.object` into a named const), so the
  document cannot drift from the validation; `.describe()` on a field is
  published and changes nothing else. `upload: { field, fields }` documents a
  multipart file upload; `response: { raw: {...} }` a file or redirect.
  `summary` is one imperative line; `description` says what the route does
  beyond that: status transitions, side effects, the rules that make it fail.
- **Errors.** 400 and 500 are automatic. `errors` is a map of status to what it
  means for THIS route (`{ 409: 'Not a draft (`accounting.paymentInvalidTransition`)' }`),
  taken from the service and its `AppError` subclasses, never guessed. A route
  with path params also answers 404 unless `errors` says otherwise. Every error
  body is a `$ref` to `components.schemas.ErrorEnvelope`.
- **Guard-derived parts are not repeated.** The `erp`, `erpSession` and
  `adminOrErp` macros (`src/authorization/elysia-auth.ts`) add the
  `sessionCookie` credential, the `Accept-Language` and `x-organization-id`
  headers, the 401/403 responses and `x-required-permissions`, and so do the
  `warehouse` and `employeePortal` macros (`staffAccessDoc({ forbidden })`
  carries a guard's own 403 meaning). `routeDoc` prints the same permissions in
  the description (pass `permission`, mirror `erp.permission`); the coverage
  test fails when they differ. A route's own 403 wins over the guard's and gets
  "Otherwise: ..." appended. The `portal` and `investor-portal` guards do not
  contribute yet: their modules do it in their own phase.
- **Shared schemas.** Give every entity schema several routes return a unique
  `.meta({ id: 'ModulePrefixEntity' })`: it is published once in
  `components.schemas` and referenced by `$ref` (nested ones too). One id may
  name one shape only (a second shape throws at startup), so each module keeps
  its own prefix. Do not give an id to one-off wrappers.
- **Status columns typed with `$type<...>`** are unions in TypeScript, so the
  drift guard needs `z.enum([...])`; `docEnum` (typed `string`) is only for a
  plain `text` column and fails the guard in both directions on a union.
- **Form bodies.** `upload: { field, optional: true }` when the file may be
  left out. `multipart: { filesField, filesDescription, only }`: the JSON
  as text in `payload` (with `contentSchema`) plus the files; `only: true` when
  the route accepts the form and not plain JSON; a field name with `<n>`
  (`receipt_<n>`) is one file field per row. `upload` is for a file with no
  JSON payload.
- **Parameters live in `x-parameters`.** `@elysia/openapi` REPLACES
  `detail.parameters` with the ones it derives from Elysia schemas whenever a
  route has a `:param`, so hand-written parameters (`paramsDoc`, `queryDoc`,
  the guard headers) are written to `x-parameters` and merged when the document
  is served (`src/http/openapi-plugin.ts`). Never write `detail.parameters`.
- **Response body.** `responseDoc(dataSchema, options)` still wraps the schema
  of `data` in the envelope of `src/http/response.ts` for the external routes
  (`alsoStatus` for a 200 replay, `sameBody`). Files and redirects:
  `rawResponseDoc`. Print-view data for the PDF renderer: `renderDoc`.
  Field builders for response schemas: `src/http/openapi-fields.ts`
  (`docTimestamp`, `docDate`, `docMoney`, `docEnum`, `docId`). A `text` column
  with a vocabulary is `docEnum([...])`, which stays typed `string` so the
  drift guard below still holds.
- **Credentials.** Staff: `sessionCookie` (from the macro). External:
  `securityDoc('websiteApiKey' | 'licenseApiKey' | 'portalSession' |
  'renderToken')`; every scheme is registered once in `app.ts` through
  `SHARED_COMPONENTS`.
- **No drift.** The response schema lives in the module's `contracts/` and
  the controller asserts it against what the service or presenter returns:
  `export type TXDocs = AssertDoc<DocFits<TServiceResult, typeof xSchema>>`.
  `DocFits` compares both directions on the JSON form (dates as ISO
  strings), so a missing, extra or retyped field fails the type check.
- **Scope.** Every controller of the backend is documented (ERP-0260). A
  controller is mounted by a module of `test/unit/openapi-modules/`, and
  `test/unit/openapi-coverage.test.ts` holds every one of its routes to the
  rules (summary, description, credential and headers, documented path params,
  request body on POST/PUT/PATCH, success and error responses, a described tag).
  A new route without its `routeDoc` fails that test; a new controller that no
  module mounts fails `test/unit/openapi-completeness.test.ts`. The external
  entry points are also checked by `test/unit/openapi-docs.test.ts`.
  `OPENAPI_MODULES=tax,sale bun test test/unit/openapi-coverage.test.ts`
  limits a run to the named modules. A new module: add `<module>.ts` to
  `test/unit/openapi-modules/` and to its `index.ts`, and a tag with its text
  to `src/http/openapi-tags.ts`.
- **Tags.** One tag per module (`Sales`, `Finance`, `Projects`, `Users`, ...) plus
  the external entry points, all described in `src/http/openapi-tags.ts` with
  their sidebar group; do not invent a second spelling.
- **Numbers.** `.int()` bounds of `+-2^53` are not published (they showed up as
  example values); use `docMoney` for money.
## URL layout (ADR-0024)

Each module mounts under its own prefix; there are **no URL aliases** (removed
2026-11-20). Prefixes that are easy to get wrong:

| Surface | Path |
|---|---|
| Inbound provider webhooks (`webhook` module) | `/webhooks/{xendit,singapay,whatsapp}`: 200 for `accepted\|duplicate\|ignored`, 401 `rejected`, 404 unknown provider |
| Machine license API | `/projects/api/v1/licenses/*` |
| Website forms (API key `Authorization: Bearer ewk_...`) | `/projects/public/v1/*` |
| Public catalog | `/inventory/public/v1/catalog/*` |
| Public quotation render | `/sales/public/v1/render/quotations` |
| Public document shares | `/documents/public/v1/shares/:token` |
| Customer portal | `/customers/portal/v1/*` |
| Payments, gateway checkouts, gateway admin | `/payments`, `/payments/checkouts/*`, `/admin/payments/gateways` |
| Other modules | `/inventory`, `/sales`, `/customers`, `/suppliers`, `/procurement`, `/finance`, `/taxes`, `/projects`, `/tickets`, `/human-resources`, `/documents`, `/companies`, `/notifications` |

Known inconsistency: a webhook reply with outcome `rejected` or `unknown` sets
the HTTP status (401/404) but its body envelope still says `status: 200`
(observed in the 2026-11-20 live smoke test, not yet fixed).

## Error contract

- Transport/known errors: plain HTTP status mapping (400 validation,
  401 unauthenticated, 403 unauthorized, 404 absent-or-soft-deleted,
  409 unique-conflict race (`23505`), 422 for state-rule violations when 409
  is wrong).
- **Validation errors list every problem** (P7-6, TF-1): a 400 carries one
  `errors[]` entry per issue, each `{ field, key, params?, message }`.
  `field` is the dot path (`name`, `lines.0.quantity`; `null` for the whole
  body), `key` is a shared key from `@ims-erp/common` `forms/form-error.ts`
  (`required`, `invalidFormat`, `min`, `max`, `minLength`, `maxLength`,
  `notNegative`, `notPast`, `dateOrder`, `taken`, `exceedsRemaining`,
  `emptyTable`, `contactRequired`, `unknownField`), and `message` is the
  `api:validation.<key>` text in the request language (never Zod's English).
  Zod routes are re-parsed to get every issue; TypeBox routes use
  `ValidationError.all`; a `ZodError` thrown by a handler is mapped the same
  way. Custom rules report a key with `formRule(key, path)`. Web forms re-word
  the key with their own field label (`common:formError.<key>`).
- Internal failures surface as 500 without leaking internals; no
  connection strings, no stack traces, no raw driver messages to clients.
  The 500 message carries a reference (RF-27): `errorRef(requestId)` (first
  eight hex digits of the envelope `requestId`, upper-case); the server logs
  the full `requestId` and `ref` with the error. Field errors carry no
  reference.
- Unique-violation races are translated once, at the service layer, not in
  repositories or controllers.

## Permissions and ownership

- Every endpoint authorizes server-side: role permission
  (`<resource>.<action>` from the backend permission source — must stay in
  sync with `apps/web-admin/src/lib/permissions.ts`) and record ownership
  where a portal identity applies.
- Ownership examples pinned for tests: customer users read only their own
  records, investor users read only their own capital/distributions, internal
  roles per the role-permission matrix in `security-and-access.md`.
- Exports (CSV/PDF) go through the same checks as JSON endpoints.
- Mutations of sensitive resources write audit-log rows
  (actor id/role, action, resource, metadata) — credentials and unnecessary
  personal data redacted.

## Cache-aware reads

- id-targeted reads may serve from cache; list endpoints must not (established
  rule from the prior backend). Keys: `<resource>:<id>` under the domain
  namespace; organization/scoping prefix when the authorization boundary
  applies.
- Writers evict after commit — even when the write matched nothing.

## Notification endpoints

Notification is app-scope (`ADR-0016`): the list is per user, **not** per
organization. These routes ride the session guard only — no `erp` macro, no
`x-organization-id`, because a notification must be readable from every
organization the user belongs to.

| Method | Path | Notes |
|---|---|---|
| GET | `/notifications` | paginated, newest first, filters on `user_id` only |
| GET | `/notifications/unread-count` | `{ count }`, cheap enough for the badge |
| PATCH | `/notifications/:id/read` | 404 when the row belongs to another user |
| POST | `/notifications/read-all` | marks every unread row of the caller |

A notification id belonging to another user returns **404**, never 403: probing
must not reveal existence. Read state is the only mutable field.

## Realtime socket

One WebSocket for the whole application: `GET /ws` (upgrade). Authentication is
the Better Auth session cookie presented with the upgrade request; without a
session the upgrade is rejected with the standard 401 envelope and no message
handling runs. Implementation: `apps/backend/src/providers/realtime/`.

Every frame is the same envelope, whatever the feature:

```jsonc
{ "type": "notification.created", "status": "success", "sentAt": 1735689600000, "data": { /* event payload */ } }
```

- `type` names the event; the prefix is the feature (`notification.`,
  `chat.`). A new realtime feature adds a type, never a second socket.
- `status` is the delivery result of the frame (`success` | `error`).
- `sentAt` is unix milliseconds, matching the database convention.
- `data.status` carries the domain status (`sent`, `read`), which is a
  different thing from the frame's `status`.
- REST remains the source of truth: the socket only accelerates. A client that
  was offline catches up from `GET /notifications` on reconnect.
