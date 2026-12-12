# Feature Status

Living status of every feature in `docs/plan/` (v5.1 module plans M01–M12 +
`backlog.md` ERP IDs), plus shipped features outside that scope.

Rules:

- Statuses: `planned` / `in-progress` / `implemented` / `verified` /
  `accepted` / `blocked`. `accepted` needs real reviewer sign-off; green tests
  never qualify.
- **`backlog.md` is the source of truth.** This file rolls those statuses up
  by module; on conflict, fix `backlog.md` first, then this file.
- Update this file in the same change that moves a `backlog.md` status
  (AGENTS.md Definition of Done item 5).
- Evidence = module path + test file or `progress.md` date.

Last synced: 2026-11-15 (ERP-0111 account pages added 2026-11-21). The schema
numbers quoted in the ERP-0070 entry below (18 schemas / 188 tables) are the
ADR-0024 figures as of 2026-11-19; ADR-0026 (2026-11-23) split `product` and
`warehouse` out of `inventory`, so the current contract is **20 schemas /
196 tables** (`docs/database/docs.dbml`). Full inventory of what has no code yet:
`plans/2026-11-15_0538_todo_undone.md` (revision 2 — it corrects five
"missing feature" claims that actually ship, e.g. the report API and the
assets operations surface). §7 item 3 (statement exports + monthly archive +
`/reports` UI) landed the same day; see progress 2026-11-15 "M12 T30".

> **Sidebar shell note (2026-11-05):** the web-admin sidebar now renders the
> full M01–M12 nav map (see `progress.md`, "UI — full ERP sidebar shell").
> Routes marked below as `dbml only` / `Evidence: none` may already have a
> `ComingSoonPage` stub route (e.g. `/finance/tax/*`, `/procurement/*`,
> `/crm/*`); a stub is UI scaffolding, **not** feature status. Status here
> still means real, working functionality.

---

## Cross-cutting: OpenAPI documentation of the staff API (ERP-0260)

Source: owner request 2026-12-02; `docs/architecture/api-conventions.md`.
Evidence: `apps/backend/test/unit/openapi-coverage.test.ts`,
`openapi-completeness.test.ts`, `progress.md` 2026-12-03 "OpenAPI documentation
phases 16-23".

### verified

- Every controller of the backend (30 modules, 927 operations) publishes
  summary, description, credential and headers, path/query/body, success and
  error responses in `/docs`; response schemas are drift-guarded against the
  services (`AssertDoc<DocFits<...>>`) and published once in
  `components.schemas` (280 shared schemas). 4.07 MB, 355 KB gzip.
- Guards `erp`, `erpSession`, `adminOrErp`, `warehouse`, `employeePortal`,
  `investorPortal` contribute credential, headers, 401/403 and
  `x-required-permissions`; 29 described tags in 6 sidebar groups.
- A controller that is not mounted by a coverage module fails the completeness
  test, so new routes cannot ship undocumented.
- The reference was opened in the in-app browser (Scalar). Automated tests plus
  that check; no reviewer acceptance.

### planned

- Handler findings from the documentation work, each its own task (see
  `progress.md` 2026-12-03): tenant isolation of organization members, the
  document registry and the audit list; ownership check on the employee
  document download; `SignatureService.documentSection` returning `{}` for
  requests; invitation `tokenHash`; presigned URLs instead of raw storage keys
  in six modules; cross-tenant stock reversal; product-unit patch.
- `.describe()` on the shared contracts (`createCustomerSchema`, `hr-records`,
  `lead`, `warehouse`, `ledger`, `pagination`).
## Cross-cutting: database schema and table normalization (ERP-0070..ERP-0089)

Plan: `docs/plan/database-refactor/`. Decision: ADR-0024 (`proposed`).

### implemented
- ERP-0092 code number settings (2026-11-21): `/settings/code-numbers` (Settings -> Code Number) shows one card per `<schema>.code_numberings` (14 schemas) served by each owning module at `{prefix}/code-numberings` through the shared `codeNumberingController` + `CodeNumberingServiceBase`; app admin always, else `code_number:read`/`update`, warehouse card app-admin only. New `{ORG}` token (upper-cased org slug, every code type); customer/supplier codes generated when left empty. Evidence: `test/unit/code-numbering.test.ts`, `test/authorization/code-numbering-authorization.test.ts`, web-admin `test/unit/code-numbering-api.test.ts`; `progress.md` 2026-11-21. No live/browser check yet.

### in-progress
- ERP-0076 inventory: **backend done** (steps 1, 2a-2c); web-admin, web-landing and seeders open (P8). Item operations under /inventory/items/:id, /inventory/disposals, /inventory/tool-sets. **ADR-0026 split the product master and the warehouse estate out (2026-11-23):** `src/app/product/` (schema `product`, `/products`, `/product-categories`, `/product-listings`, website catalog at `/products/public/v1/catalog`) and `src/app/warehouse/` (schema `warehouse`, `/warehouses`); each owns its `settings`, `code_numberings` and `{COMPANY}`-token series; unit routes stay `/products/:id/units` but are served by `inventory`'s `SerialUnitService`. Frontend slice and the unit-test port are the open items.
- ERP-0078 procurement: **backend done** (supplier master gone, own numbering, products, `/procurement/*`); web-admin, seeder and `ExportedPurchaseOrderService` (P5) open.
- ERP-0077 sale: **backend done** (folder `sale`, `/sales/*`, own numbering, quotation person + company, legacy payments removed); web-admin, customer portal and seeder open; invoice-billing test blocked on P5.
- ERP-0079/0080/0081 finance, tax, payment: **backend done** (`finance` replaces `accounting` with depreciation; `tax` split out at `/taxes`; payment reworked to one ledger with polymorphic allocations, encrypted gateway config and `ExportedPaymentWebhookService`). `code-number` deleted. Web-admin, portal, webhook module (P7) and seeders open.
- ERP-0082/0083/0084 project, ticket, human-resource: **backend done** (project absorbs licensing + warranty; ticket replaces aftersales at `/tickets`; `human-resource` with salary records and `ExportedEmployeeService`). Web-admin, portal, landing and seeders open.
- ERP-0159 employee portal: **Phases A–C done** — `apps/web-employee` (auth, employee-only gate with session revoke, shell, i18n) with attendance, schedule, leave, overtime, tasks, notifications and profile via `/human-resources/me/*` (A); assigned projects, project tasks, PIC management and field attendance with PostGIS radius verification via `/projects/me/*` (B); documents, signature requests and payslip history via `/documents/me/*` + `/users/me/payslips` (C). UI parity with web-admin (org switcher, sidebar sections, task CRUD dialog) in ERP-0161. All 13 requested areas are implemented.
- ERP-0085/0086/0087/0089 document, notification, audit/automation, webhook: **backend done** (document owns its numbering, notification tables renamed to `push_notifications`, the `webhook` module owns `/webhooks/<provider>` with the legacy aliases and no schema). Web-admin wrappers, provider dashboards and seeders open.
  categories, item serials, stocks, movements, adjustments, valuation and the
  warehouse family run on the new schema (`/inventory/products`,
  `/inventory/product-categories`), numbering through
  `InventoryNumberingService`; 106 unit tests pass, `src/app/inventory`
  typechecks. Open: absorb `assets` (items, borrowing, maintenance, disposal,
  tool sets) and `catalog`, `ExportedInventoryService`, web-admin/web-landing.
- ERP-0075 supplier **backend done, consumers pending**: `src/app/supplier/`
  (2 repositories, service, `ExportedSupplierService`, `/suppliers` controller,
  container, entry), registered in `src/index.ts` and mounted in
  `src/app/app.ts` after `companyModule()`. 8 unit tests pass
  (`test/unit/supplier.service.test.ts`). Remaining: delete the old
  `procurement/controllers/supplier.controller.ts` + `supplier.service.ts`
  (P4, they compile against the removed `procurement.suppliers`), re-point
  `finance.supplier_bills` / `ap_open_items` (P5), web-admin `supplier-api.ts`
  + PO form pickers (step 6).
- ERP-0074 customer **backend done, consumers pending**: `src/app/customer/`
  (companies/people/addresses repositories, `CustomerService`,
  `ExportedCustomerService`, and the portal absorbed from the deleted `portal`
  module: `PortalAccountService`, `PortalAuthService`, `PortalService`,
  `/customers/portal/v1`, `/admin/customers/portal-accounts`; the login is the
  person's `customer.customers` row). `crm` deleted; its leads and website
  inquiries moved early into the new `src/app/project/` (`/projects/leads`,
  `/public/v1` URL kept until the Q34 cut-over). Unit tests: portal accounts and
  sign-in (18), customer (9), lead + website inquiry (12). Open: portal data
  reads (projects, tickets, devices) wait for the P6 ticket/project exported
  services (8 type errors, `test/unit/portal-data.test.ts` blocked); web-admin
  and web-customer-portal URL/shape changes.
- ERP-0073 company **backend done, consumers pending**: four repositories (one
  per table), `ExportedCompanyService`, `/companies`, invoice bank accounts
  removed (they live in finance, P5). 19 unit tests pass.
- ERP-0072 user: `ExportedUserService` added, portal accounts removed from the
  module, `role.schema` imports fixed; compiles clean.
- ERP-0070 P0 **code done, not accepted**: `docs/database/docs.dbml` rewritten
  to the ADR-0024 target (18 schemas, 188 tables; note normalization and the
  ADR-0014 nullable flip landed 2026-11-19), the Drizzle schema layer
  rewritten (18 files: 7 new — `customer`, `supplier`, `sale`, `tax`, `project`,
  `ticket`, `human-resource`; 11 rewritten; 13 deleted — `accounting`,
  `aftersales`, `asset`, `catalog`, `code-number`, `crm`, `hr`, `licensing`,
  `organization`, `portal`, `projects`, `role`, `sales`), and
  `src/shared/numbering/` added (`domain`, `table`, `repository-base`).
  `drizzle/db.ts` no longer registers relation parts (no repository used
  `db.query.*`). Evidence: `progress.md` 2026-11-19 "P0 schema contract".
- ERP-0071 location **partially done**: `findVillagePaths` batched join,
  `ExportedLocationService` (`assertVillage`, `resolveVillagePath`), token and
  container registration. Consumers not wired yet.
- ERP-0072 organization: the cross-module import in
  `organization/repositories/organization.repository.ts` (inventory schema) is
  removed; `warehousesCount` is 0 until `ExportedInventoryService` (P3) is
  injected into the service.

### planned
- ERP-0071..0087 remaining per-module refactor (auth, company, customer,
  supplier, inventory, sale, procurement, finance, tax, payment, project,
  ticket, human-resource, document, notification, audit + automation);
  ERP-0089 `webhook` module (no schema); ERP-0088 cutover (baseline
  migrations, seeders, URL aliases).
  Evidence: plan only (`progress.md` 2026-11-19, revised same day).

---

## Cross-cutting: role-based nav, login gate, warehouse PIC (ERP-0051)

Plan: `docs/plan/plans/side-nav-role-based.md`. Decision: ADR-0017 (`accepted` 2026-11-14).

### verified
- Role-based sidebar in web-admin (`permission` / `open` / `internalRole` /
  `appAdminOnly`), switcher limited to internal-role organizations, logo fallback,
  route guard in `_authed` (redirect + toast), organization switch re-checks the
  current route, `/organizations/new` app-admin only, Settings needs an active
  organization. Evidence: `progress.md` 2026-11-14 "Phase 4 complete" (browser
  checks, 97 tests).
- Login gate and app roles (ADR-0018), branch `refactor/app-roles-investor-customer`:
  investor/customer moved to Better Auth app roles, `hasRole` multi-role checks,
  gate in `session.create.before` + `sessionGuard`, `create-user`/`set-role`
  restricted to `globalRoles`, migration
  `20261114120000_erp0048_investor_customer_app_roles` (mixed rows keep internal
  roles, portal-only rows deleted, portal `org_role` cleared on pending
  invitations, second run a no-op), `scripts/smoke-login-gate.ts` 8/8 against the
  real Better Auth instance. Evidence: `progress.md` 2026-11-14 "ERP-0051: investor
  and customer move to app roles".
- Warehouse person-in-charge Phase 1: `inventory.warehouse_managers` schema,
  hand-written migration `20261114150000_erp0051_warehouse_managers`, deterministic
  seeder. Evidence: `progress.md` 2026-11-14 "warehouse PIC Phase 1", `docs.dbml`
  Inventory table + intra-module Ref, throwaway-DB replay (57 journal rows / 116
  tables) and 3 idempotent seeder runs.
- Warehouse person-in-charge Phase 2: `warehouseGuard` (401/403/404 split,
  app-admin bypass), Drizzle-free `IWarehousePicResolver` port,
  `WarehouseManagerRepository` + `WarehouseManagerService` (assign 409/404,
  idempotent unassign, audit `warehouse.manager_assigned`/`_removed`), PIC routes on
  read/update/archive/address/storages, `GET /warehouses/mine` (warehouses +
  storages). Evidence: `progress.md` 2026-11-14 "warehouse PIC Phase 2", backend
  979 pass / 0 fail (service unit tests + denial tests), `validate-dbml.ts` OK
  (`docs/database/` unchanged).
- Warehouse person-in-charge Phase 4 item 8 (`11085e1`): `warehousePic` nav flag +
  `isPic` on `NavContext`, `useWarehouseAccess()` as the single gate,
  `AdminWarehouseList`/`PicWarehouseList`, `WarehouseAccessGate`, PIC detail tab
  split (items tabs are org-permission gated, so a PIC sees `storage` only),
  `/inventory/warehouses/new` short-circuited in `canOpenPath` as app-admin only,
  manager read surface `GET /warehouses/:id/managers` +
  `GET /warehouses/manager-candidates?search=` (picker cannot use `GET /admin/users`,
  which needs `member:read` plus an organization), persons-in-charge assign/unassign
  tab. Evidence: `progress.md` 2026-11-14 "Phase 4 item 8".
- Warehouse person-in-charge Phase 5: `apps/backend/scripts/smoke-warehouse-pic.ts`
  47 pass / 0 fail over real HTTP against a freshly seeded disposable database
  (login gate, 401s, app admin without membership, PIC rights and denials,
  internal member without grant, investor+internal and multi-org, direct admin-route
  denial, assign/unassign round trip, PIC of a warehouse with no
  `inventory.warehouse_organizations` row) plus a real-browser pass (Edge, Vite 5173
  + backend 3001) covering the PIC nav item, the PIC-only warehouse list, the
  `/new` redirect, the multi-org switcher hiding the item, investor-only and
  customer-only logins rejected, direct-URL denial, and assign/unassign. Evidence:
  `progress.md` 2026-11-14 "ERP-0051: warehouse PIC Phase 5"; gates backend 999
  pass, web-admin 100 pass, locales 90 pass, react-email 5 pass, typecheck and lint
  clean; `docs/database/` unchanged. Plan `side-nav-role-based.md` complete.
  Not covered: the PIC `import`/`export` rights, because no warehouse route uses
  those actions yet — covered indirectly on 2026-11-14 by 6 action-matrix tests in
  `warehouse-authorization.test.ts` (the guard is action-agnostic and the controller
  declares only `read`/`update`/`archive`), and Phase 5 was re-run 47/47 against a
  freshly reset `ims_erp_local`.

### implemented
- Sidebar section order + Subscription inside Projects (ERP-0156, 2026-11-25):
  sections follow the product order (Dashboard, CRM & Sales, Finance, Projects,
  Inventory, HR, Documents, Reports, Integrations, Administration, Settings);
  Subscription & Licensing became a Projects leaf after Warranty;
  `section.reports` shortened to "Reports"/"Laporan" and `section.subscription`
  deleted. Evidence: web-admin tsc clean, 317 web-admin + 106 locale tests pass,
  root lint 0 errors, browser walk-through (11 sections in order, Subscription
  expansion, `/subscription/*` still guarded by the leaf); no schema change.
- Sidebar nav audit (ERP-0154, 2026-11-25): the dangling Notifications leaf
  (`open: true` with no route, a guaranteed 404) removed; Assets group gained
  Categories/Tool sets/Disposals and Depreciation was un-hidden (all
  `asset.read`); WhatsApp AI became a parent with Conversations + FAQ
  (`automation.read`); Down payments (`invoice.read`), Templates
  (`document.read`) and Opening balances (`journal.read`) un-hidden with the
  grant each page already calls; en/id keys added and the dead
  `item.notifications` key removed. Evidence: web-admin tsc clean, 315 tests
  pass (locale parity + dead keys), root lint 0 errors, browser walk-through
  (sidebar leaves, click-through, direct visits to all nine affected URLs);
  no backend, route or schema change.

### planned
- Nothing open for ERP-0051 itself. Delivery follow-ups are tracked separately in
  `docs/plan/plans/erp-0051-follow-ups.md` (ERP-0053 … ERP-0058): one route-guard
  behaviour bug, four documentation drifts, and one schema-helper gap.
- Sidebar regression fixed by ERP-0062 (2026-11-16): the deny-by-default
  `leafVisible()` had silently dropped Components, Materials and the three
  signature pages. Restored with `product.read` and the new
  `document.signature_read` / `signature_request` / `signature_sign` actions
  (catalog + grants in `packages/common`, nav gates, 3 grant tests). Evidence:
  `progress.md` 2026-11-16; browser-verified (menu, `has-permission` true, both
  inventory pages listing rows). Reminder: `packages/common` ships from `dist`,
  so a catalog change needs `bun run build` there plus a backend restart.

---

## Cross-cutting: migration history (ERP-0052)

Decision: ADR-0019 (`accepted` 2026-11-14).

### verified
- Migration history squashed to **19 migrations, one per Postgres schema**,
  generated from `drizzle/schemas` (1 `base` + 18 chained `diff` snapshots), so
  `bunx --bun drizzle-kit check` reports `Everything's fine` and
  `drizzle-kit generate` reports `No schema changes` against the repo's own
  `drizzle.config.ts` for the first time since the ERP-0011 merge. Root causes:
  11 migrations without `snapshot.json`, the unrecorded
  `DROP SCHEMA "finance" CASCADE` in `20261106170000`, and `generate` emitting a
  base snapshot when the out folder is empty. DDL the builder cannot express
  (`NULLS NOT DISTINCT` on both `stock_balances` scope indexes, the
  `deleted_at IS NULL` predicate on the two `items` code indexes, the
  intra-module `sales.receipts` -> `sales.invoices` FK) is kept as a documented
  tail in the owning migration. The cross-schema FK
  `receipts_payment_id_payments_id_fkey` (sales -> finance) was dropped - it
  violated `elysia-module` rule 3.2 / ADR-0014 - so the database now has zero
  cross-schema foreign keys. Evidence: `progress.md` 2026-11-14 "ERP-0052";
  `drizzle:migrate-reset` on `ims_erp_local` -> 19 journal rows, 116 tables;
  `drizzle:migrate` afterwards a no-op; probe column produced a real `ALTER TABLE`
  diff; schema fingerprint equal to the old chain except two auto-named
  constraints; `smoke-warehouse-pic.ts` 47/47; backend 1005 pass, web-admin 100,
  locales 90, react-email 5; typecheck, lint, `validate-dbml.ts` green.

### planned
- Teach `inventory.schema.ts`'s `scopedUnique()` helper the `deleted_at IS NULL`
  predicate so the snapshot matches the `items` code indexes the database carries.
  Cosmetic today - `generate` diffs against the snapshot, so it does not try to
  drop them (probed 2026-11-14) - but the two should not drift. Recorded in
  ADR-0019 consequences; not a regression of the squash.

---

## Cross-cutting: `docs.dbml` vs Drizzle parity (ERP-0054)

### verified
- Every table and column shipped in `apps/backend/drizzle/schemas/*.schema.ts`
  now exists in `docs/database/docs.dbml`, and
  `bun docs/database/validate-dbml.ts` enforces that one-way direction in
  section 5 (`drizzle parity drift: 0`, exit 1 on any drift). The reverse
  direction is deliberately not enforced: `docs.dbml` describes the target and
  legitimately carries 150 unbuilt tables plus planned columns.
- 11 shipped tables drifted (column sets, not names). The shipped shape won
  and each deviation is annotated `DEVIATION (shipped)` in `docs.dbml` because
  migrations are append-only: `assets.assets` / `inventory.warehouses`
  `image_url`; `auth.users` `claimed_at` + `phone`; `auth.user_invitations`
  dropped the stale `role_id`; `finance.payment_allocations` is `amount` (not
  `allocated_amount`) with no `currency_code` / `allocated_at` /
  `deleted_at`; `finance.ap_open_items` / `ar_open_items` / `sales.payments`
  have no `deleted_at`; `hr.employees` `hire_date` / `termination_date` are
  bigint unix-ms with the shipped `active|inactive|terminated` and
  `permanent|contract|probation|internship|outsourced` vocabularies.
- `auth.roles` and `auth.user_role_assignments` **removed** from `docs.dbml`:
  ERP-0041 made organization roles a closed `erpRoleNames` enum read directly
  from `@ims-erp/common` (`static-permissions.ts`, `role.schema.ts`), so the
  dynamic-role target tables contradicted the shipped authorization model. The
  same stale claim was fixed in `data-model.md`, `module-ownership.md`,
  `integrity-and-consistency.md`, `security-and-access.md` and
  `modules/organization.md`.
- Stale counts corrected to 270 tables / 27 modules / 233 refs in `AGENTS.md`,
  `implementation-phases.md`, `integrity-and-consistency.md`;
  `logical-references.md` regenerated (525 logical refs, 233 intra-module).
  Evidence: `progress.md` 2026-11-15 "ERP-0054".

---

## M01 Dashboard

### in-progress
- Income/outcome summary and role-aware dashboard — ERP-0113 (2026-11-23,
  implemented): `GET /finance/cash-bank-transactions/summary` (`cash_bank:read`,
  cash basis, opening balances excluded); Income / Outcome / Net KPI cards and
  an income-vs-outcome chart; sections and cards shown per role grant; no-role
  explanation on `/`; `docs/architecture/role-permission.md` generated by
  `docs/architecture/gen-role-permission.ts`. Evidence: `progress.md` 2026-11-23,
  `test/unit/cash-flow-summary.test.ts`,
  `test/authorization/dashboard-aggregates.test.ts`,
  `test/unit/dashboard-api.test.ts`. Open: non-zero cash screenshot, review.
- Dashboard on real data — ERP-0060 (2026-11-15, plan
  `plans/dashboard-real-data.md`): `/` is a client composition of existing
  module endpoints (no backend `dashboard` module). Two read-only aggregates
  added inside `sales` (`GET /invoices/summary`) and `projects`
  (`GET /projects/stats`). Every widget is permission-gated; the mock is gone.
  Slices 1-4 done 2026-11-15/16 (store and switcher, endpoints, real dashboard,
  docs close-out). Browser-verified: organization switch across two
  organizations and single-card degradation. Open before `verified`: permission
  denial in the browser (no working non-admin account) and a screenshot.
  Renumbered from ERP-0055 on 2026-11-16 (`plans/erp-0051-follow-ups.md` already
  owns ERP-0055/ERP-0056).
  Evidence: `progress.md` 2026-11-15/16, `test/unit/organization-store.test.ts`,
  `test/unit/invoice-summary.test.ts`, `test/unit/dashboard-api.test.ts`,
  `test/authorization/dashboard-aggregates.test.ts`.

### planned
- Stage 1 widgets: sales, cash, profit, inventory, projects, subscriptions — T14.
  Delivered on real data by ERP-0060 (slice 3, 2026-11-15) except open
  quotations, which stay on `/sales/quotations`. Client composition, not a
  backend `dashboard` module (plan D3); the M01 server-side gating requirement
  is met per source endpoint. The invoiced-sales chart leads the page at full
  width with 14 d / 1 m / 3 m / 6 m / 1 y / 5 y presets and a custom range
  picker, and every query refetches each minute (both 2026-11-16). Evidence:
  `progress.md` 2026-11-15/16.
- Stage 2 widgets: gateway, payroll, verified subscriptions — T31. Evidence: none.
- Audit as a business activity feed — ERP-0061: `GET /admin/audit` only knows
  identity targets, so the dashboard reads invoices and receipts for the
  activity widget. Evidence: none.
- Organization info dashboard, dummy data — ERP-0040 (2026-11-12): tab `info`
  of the organization detail page renders users-by-role, projects, sales,
  inventory, activity, profit & loss, cash & bank cards with two BarCharts
  (existing `@ims-erp/ui/components/chart`, Recharts v3). Hardcoded dummy
  data (`apps/web-admin/src/lib/org-dashboard-data.ts`), en/id keys complete;
  **not feature status** — real wiring blocked on the owning modules.
- Org CRUD robustness — ERP-0041 (2026-11-12, **verified**): backend + web-admin
  UI (org-create nested users, image-profile icon dropzone with drag & drop on
  the create and edit pages, member/invite multi-role checkbox grid, bulk paste
  with `|` role separator) + backend unit tests (12 org-create-nested, 5
  employee-invite); migration verified on a
  disposable DB. Live browser walk-through done: WebP upload → MinIO
  presigned read, multi-role bulk invite stored `technician,sales`, retried
  invite reuses a leftover employee row. Logo picking is a drag & drop
  dropzone on both form pages; object key `organizations/<id>/logo.webp`
  (plural, like `users/<id>/avatar.webp`) re-verified with the real seed asset.
  The create page is now org details only (nested users removed by user
  decision; `POST /organizations` still accepts `users` for API callers) and
  the image input downscales to 512px client-side, caps the source at 20MB and
  falls back to the generated key `logo-generated.webp` behind a conditional
  `logo IS NULL` write. The organization list presigns each card logo on the
  server (a raw object key rendered as a broken image) with an initials fallback
  on load error. The list grid is `1 / sm:2 / lg:3 / 2xl:4` (a 4-up grid at
  `lg` produced 180px cards) and its header stacks below `sm`. The optional
  organization `description` (new nullable `text` column, 2000-char zod cap)
  is created/edited in a textarea and shown on the info dashboard, which also
  exposed and fixed a stale-`findById` cache bug on PATCH. **Server-side image
  normalisation** (same slice, 2026-11-13): the user never converts to WebP by
  hand — `apps/backend/src/utils/image.util.ts` (`Bun.Image`, no new dependency)
  sniffs PNG/JPG/WebP/GIF/BMP/TIFF/HEIC/AVIF and re-encodes every stored image
  (org logo, DiceBear-generated org logo and avatar, user avatar, document
  images) to WebP, downscaled to 512px (avatar 144px). The web admin keeps a
  canvas fast path (`encodeImage`, WebP with a PNG fallback) and can no longer
  fail with "WebP encoding failed"; the 2 MB upload cap is unchanged because the
  client downscales first. Evidence: progress 2026-11-12 and 2026-11-13.

## M02 CRM and Sales

### implemented (SPH format)
- ERP-0329 SPH format (2026-12-08, **implemented, UAT valid**, branch `feat/erp-0329-sph-format`): SPH lines grouped in titled sections with their totals, a detail column per line, a net discount percent on the sub total, the summary order of the owner's sample, and a print with the sample's fixed labels and terbilang beside the summary; revisions and sales orders keep sections and details.

### implemented (follow-ups)
- ERP-0277 U-18 searchable employee picker (2026-12-06, **done**, branch `feat/erp-0277-u18-pemilih-karyawan`): every employee field and filter on the HR pages is a type-to-search box (name or code) instead of a long dropdown. Browser UAT valid.
- ERP-0278 U-14 employee page (2026-12-06, **done**, PR #292): roles as checkboxes without a default, personal data in the edit form and on `/accounts`, Detail action, archived filter with Restore, the employee export works again, tidier edit form and wider bank dialog.
- ERP-0279 U-15 HR tasks (2026-12-06, **done**, PR #293): roomy two-column task dialog, a Tasks section with an add button on each employee page, demo tasks in the seeder. Browser UAT valid.
- ERP-0280 U-16 work schedule (2026-12-06, **done**, branch `feat/erp-0280-u16-jadwal-kerja`): search the grid, tick employees and delete their schedules over a date range in one step (with a count and confirmation, audited), fill several chosen employees from a pattern, clearer shift label, wider dialogs. Browser UAT valid.
- ERP-0281..ERP-0300 remaining UI/UX plan (2026-12-07, **done**, branch `feat/erp-0281-uiux-sisa`): HR pages (attendance, site visits, leave with doctor letters, overtime times and pay estimate, work reports, itemised payroll, freelance pay detail), confirmations, names and labels instead of ids and codes, one date/money format, glossary and titles, files and signatures, login pages, Indonesian seed labels, standard forms in every module, page layouts (report tabs, service records, key columns). Browser UAT valid. Seeder run-twice check (ERP-0296) still open.

- ERP-0274 WA-2 customer-first leads (2026-12-05, **implemented**, UAT pending): lead dialog picks an existing customer or creates one (person, optional company, one address each), needs and product/component/material item lines; lead identity/phone/WhatsApp fields removed (contact comes from the customer); list/detail show customer and item labels; `.xlsx`/`.csv` import with template and per-row errors; conversion marks the existing customer's lead won and creates no customer. Evidence: `project/services/lead.service.ts`, `test/unit/lead.service.test.ts`, `/crm/leads` pages, migration `20261205024409_erp0274_customer_first_leads`; `progress.md` 2026-12-05.
- ERP-0114 `/crm/customers` robustness (2026-11-23, **implemented**): one Better Auth account per customer person (username `{name}_{6 ms digits}`, default password `{username}12345678`, credentials shown once + emailed, verified email locked), one owner per customer company (`owner_customer_id`) + N staff, sectioned create/edit forms (identity, company incl. inline new company, contact, management) with photo upload, TanStack tables with server sort, filters and page size; global "(Optional)" labels, E.164 phone field, hidden number spinners. Evidence: `test/unit/customer.service.test.ts`, `test/unit/portal-account.test.ts`; `progress.md` 2026-11-23. Portal side is ERP-0115 (planned).
- Before-sales follow-up reminders to WhatsApp through n8n: a lead whose
  follow-up date arrived goes to its owner (overdue > 3 days also to the
  sales manager); a sent quotation without an answer after 3 and 7 days, and
  2 days before it expires, goes to its creator. Weekdays 08:00, internal
  only — ERP-0066. Evidence: `crm/services/lead.service.ts`
  (`publishFollowUpNotices`), `sales/services/quotation.service.ts`,
  `test/unit/lead.service.test.ts`, `test/unit/quotation.service.test.ts`,
  `progress.md` 2026-11-16 (live ERP → n8n run). Gaps: after-sales
  follow-ups (survey, maintenance, warranty) are next.

### implemented (document PDFs)
- Quotation (SPH) PDF on sending: rendered server-side from the print page
  (headless Chromium), kept on the registry document with a 30-day revocable
  link, carried by `quotation.sent` so n8n can send it to the customer
  (customer messages off by default) — ERP-0067. Evidence:
  `sales/services/quotation-delivery.service.ts`,
  `test/unit/quotation-delivery.service.test.ts`,
  `test/unit/document.service.test.ts`, `progress.md` 2026-11-17 (live
  Chromium render). Gaps: other documents (SO, invoice, delivery note),
  Chromium in the Docker image.

### planned
- ERP-0115 customer portal follow-up of ERP-0114: forced password change at first sign-in, username sign-in, owner/staff member UI. Plan: `docs/plan/plans/customer-portal-owner-and-first-login.md`.
- One template per document — T05. Evidence: dbml `documents` only.
- Checkout / online orders — T21, ERP-0020. Evidence: dbml `commerce` only.
- Gateway reconciliation (fees, gross / net settlement) — T22, ERP-0020.
  Evidence: none (payment ledger is `finance.payments`, M09; `sales.payments`
  is scheduled for removal at step S7 in
  `docs/database/implementation-phases.md`).
- Document renderer + template editor — T05. Evidence: `GET/POST
  /documents/templates` exist, no render step, `documents/templates.tsx` is a
  stub. Print stays browser-print (no PDF library); `pdfmake` is the candidate
  only if an automatic PDF file is ever needed.
- External signers on the signature flow (customer/partner via a public token
  link) — `document.signatures.signer_type` and the `document.shares` token
  pattern are the upgrade path. Evidence: internal-only V1 ships (below).
- Drawing the signature on a canvas at signing time (slice 3 of the image
  question): today the signer uploads an image and reuses it.
- Generating a PDF from the app's own HTML layouts: the signed-PDF slice stamps
  an *uploaded* PDF only; print browser stays the default.

### in-progress
- Online payment of invoices (payment gateway) — T21/T22, ERP-0020, ADR-0021.
  Evidence: `apps/backend/src/app/payment` (`GatewayPaymentService`,
  `adapters/` Xendit / SingaPay / fake), `payment.gateway_payments`
  (ADR-0023; migration `20261117172959_erp0020_payment_gateway`),
  `test/unit/payment-gateway.test.ts`, invoice page card, `progress.md`
  2026-11-14 (API e2e 24/24, browser). Gaps: no provider sandbox yet,
  reconciliation, portal pay button.

### implemented
- Document signature requests (ask internal users to sign, sign/decline,
  cancel, immutable evidence), the per-user signature image, and placing that
  signature on a PDF uploaded to the document — T05, ERP-0048 / ERP-0049.
  Evidence: `apps/backend/src/app/document` (`signature.service.ts`,
  `signature.controller.ts`, `repositories/signature.repository.ts`),
  `document.signature_requests` + `document.user_signatures` + the three
  placement columns on `document.signatures` (migrations
  `20261116112133_erp0048_signature_requests`,
  `20261116173810_erp0048_signed_pdf`),
  `test/unit/signature.service.test.ts` (33 tests) + 15 route-guard tests,
  `/documents/signatures/{documents,request,mine}` pages, the placement page
  `…/mine/$requestId/place` and the Signatures card on
  `/documents/files/$documentId`, `progress.md` 2026-11-16 and 2026-11-17.
  Gaps: no committed e2e, external signers, canvas-drawn signatures.
- Customers + contacts — T05, ERP-0004/0005. Evidence: `apps/backend/src/app/crm`,
  `test/unit/customer.service.test.ts`, `/crm/customers` pages, `progress.md`
  2026-11-05 (ADR-0011 step 3a). Gaps: real-PG integration tests, e2e.
- Leads, follow-ups/surveys, website RFQ/contact/demo intake — T05.
  Evidence: `apps/backend/src/app/crm` (leads, public website API),
  `test/unit/lead.service.test.ts`, `/crm/leads` pages, `progress.md`
  2026-11-05 (ADR-0011 step 3b). Gaps: real-PG integration tests, e2e.
- SPH (quotation) + approval (no self-approval, no amount limit), revisions,
  lost ("Batal"), planned billing, print in the company's exact SPH layout
  (logo, signature, item photos) — T05, ERP-0011 (backlog
  `in-progress`: orders/invoices open). Evidence: `apps/backend/src/app/sales`
  (quotations), `test/unit/quotation.service.test.ts`,
  `test/authorization/authorization.test.ts`, `/sales/quotes` pages,
  `progress.md` 2026-11-06 (ADR-0011 step 3c). Gaps: real-PG integration
  tests, e2e.
- Sales orders from an approved or sent SPH (SPH becomes Deal; cancelling
  reopens it) — T05, ERP-0011. Evidence: `apps/backend/src/app/sales`
  (sales orders), `test/unit/sales-order.service.test.ts`, `/sales/orders`
  pages, `progress.md` 2026-11-06 (ADR-0011 step 3d-1). Gaps: real-PG
  integration tests, e2e.
- Delivery notes (surat jalan): prepared against an order (partial
  deliveries), shipped out of stock at average cost with serial units sold,
  delivered with the receiver; print in the company's exact layout — T05/T07,
  ERP-0011 / ERP-0037. Evidence: `apps/backend/src/app/sales` (delivery
  notes), `test/unit/delivery-note.service.test.ts`, `/sales/deliveries`
  pages, `progress.md` 2026-11-06 (ADR-0011 step 5a). Gaps: programmer A's
  review of the serial-unit contract, real-PG integration tests, returns.
- Invoices with free billing terms, DP, receipts (kwitansi), invoice print
  in the company's exact layout — T05, ERP-0011. Evidence:
  `apps/backend/src/app/sales` (`InvoiceService` with the journal +
  `InvoiceBillingService` for terms, restored 2026-11-14 after the PR #68
  merge had dropped them), `test/unit/invoice-billing.service.test.ts`,
  `/sales/invoices`, `/sales/down-payments`, `/sales/receipts`,
  `progress.md` 2026-11-06 (ADR-0011 step 3d-2) and 2026-11-14 (fix, API
  e2e 19/19, browser check). Gaps: kwitansi print (no sample),
  `finance.payments` ledger (S7).

## M03 Subscription and Licensing

### done
- Contract + license key register, dates, status, due list — T09, ERP-0019.
  Evidence: `progress.md` 2026-11-06 (M03 stage 1): `/licenses` API,
  `/subscription` pages, dashboard widget; 10 unit tests, browser e2e.
  Not yet accepted by the owner.
- API keys + validate/activate/renew, grace/suspend — T23, ERP-0019.
  Evidence: `progress.md` 2026-11-06 (M03 stage 2): `/licensing/v1`,
  `/subscription/api-keys`, `/subscription/activations`; 12 + 11 unit tests,
  e2e. Not yet accepted by the owner.

- License API docs for own applications (gym, e-ticketing, visitor, …) —
  T24 groundwork, ERP-0019. Evidence: `docs/architecture/modules/licensing-integration.md`
  + `docs/architecture/api/licensing.yaml` (moved into `docs/architecture/` from a separate docs site
  site), `progress.md` 2026-11-14.

- License API keys issued as the acting member — ERP-0019, PR #104. Evidence:
  `progress.md` 2026-11-15; keys stay organization-owned but Better Auth is
  called as the signing member (`issuedBy` in metadata, "Issued by" /
  "Revoked by" on `/subscription/api-keys`), Better Auth `/api-key/*` HTTP
  routes closed, refusals map to `403 licensing.apiKey.notPermitted`. Not yet
  accepted by the owner.

### blocked
- Pilot application licensing integration — T24. Needs pilot app source access.

## M04 n8n, WhatsApp, Website

### in progress
- ERP-0301 INT integrations (2026-12-07, **implemented, UAT pending**, branch `feat/erp-0301-integrations-api-webhook-mcp`, ADR-0034): the WhatsApp assistant and the n8n receiver are removed; staff get personal API keys, business events become a feed pushed to registered webhooks, the ERP sends its own staff notifications and customer emails, and a filtered API Docs page plus an MCP server expose a chosen set of endpoints. Website Catalog page moves into the product detail.

### done
- Public catalog API for the website (`CatalogSource`) and the website
  listing screen — T15, M04 stage 1. Evidence: `progress.md` 2026-11-07
  (M04 4a): `src/app/catalog`, `catalog.service.test.ts`, e2e. Profile page
  stays static on the website. Not yet accepted by the owner.
- One ERP event → n8n webhook (outbox, log, manual retry) — T14, M04 stage 1.
  Evidence: `progress.md` 2026-11-07 (M04 4b): `src/app/automation`,
  `outbox.service.test.ts`, e2e with a fake receiver (signature, retry,
  manual send). Not yet accepted by the owner.
- Stage 2 notifications as n8n events (invoice issued, payment received,
  ticket updated, license ending — daily, once per threshold) — T28,
  ERP-0021. Evidence: `progress.md` 2026-11-07 (M04 4c), event contract in
  `docs/architecture/modules/notification.md`. Not yet accepted by the owner.
- WA/n8n setup guide (T32 handover deliverable): WAHA webhook, n8n flow per
  event with signature check and dedupe, AI provider, go-live checklist.
  Evidence: `docs/integrations/whatsapp/waha-n8n-setup.en.md` / `.id.md`
  (2026-11-12); not yet tried against a real WAHA/n8n.
- WhatsApp AI on FAQ + catalog through WAHA, handoff queue, WhatsApp logs,
  admin replies, FAQ base, lead capture from a chat — T27/T28, ERP-0021,
  M04 stage 2. Evidence:
  `progress.md` 2026-11-07 (M04 4d): `whatsapp-assistant.test.ts`, e2e with
  fake WAHA and a fake OpenAI-compatible model. Not yet accepted by the
  owner; live use is blocked until WAHA, a dedicated number and an AI
  provider exist (sandbox first).
- Requirements form → lead — T15. Built in M02 (`/public/v1`, ADR-0011
  step 3b); the WA button is website-side.
- Merged into `main` on 2026-11-15 (`merge: main into feat/m04-on-main`):
  the branch now sits on the current mainline, the module doc moved to
  `docs/architecture/modules/automation.md` (the old `notification.md` name
  belonged to ERP-0047), the ADR was renumbered to ADR-0020, and the five
  snapshot-less hand-written migrations became one generated migration on
  main's squashed baseline. Billing events come from the sales module.

### planned
- Live WhatsApp/n8n go-live: WAHA instance and sandbox number, n8n flows
  for the events, AI provider choice — owner/infra, outside the code.

## Cross-cutting: container images for the Astro apps (ERP-0107)

### implemented
- GHCR images `ghcr.io/okifirsyah404/ims-erp-landing` and
  `ghcr.io/okifirsyah404/ims-erp-customer-portal` (backend and web-admin
  moved to GHCR too): test-and-build + deploy workflows
  per app, root compose pulls them; build and server run on Bun only
  (PWA packages patched via `bun patch`). Evidence: `progress.md` 2026-11-22
  (local image builds + HTTP smoke). Not yet run on GitHub Actions.

## Notification + realtime (ERP-0047)

### verified
- In-app notification module (schema `notification`, app-scope, organization as
  tag) + single realtime socket `/ws` + header bell with unread badge.
  Plan: `docs/plan/plans/ws-notification.md` (Phase 0-9). Evidence: Phase 0 done
  2026-11-13 — `docs/database/docs.dbml` module 27, `module-ownership.md`,
  `implementation-phases.md`, `data-dictionary.md`,
  `docs/architecture/modules/notification.md`, ADR-0016,
  `api-conventions.md`; `validate-dbml.ts` OK (268 tables, 231 refs, 0
  cross-module), `gen-logical-references.ts` 524 refs. Phase 1 done
  2026-11-13: `drizzle/schemas/notification.schema.ts` +
  `database/migrations/20261113150000_erp0047_notification_schema/` applied
  through `drizzle:migrate-reset` (2 tables, 9 indexes, 3 checks, 1 intra-module
  FK), `tsc -b --noEmit` clean. Phase 2 done 2026-11-13: `src/providers/
  realtime/` (`realtime.message.ts`, `realtime.hub.ts`, `realtime.gateway.ts`),
  `/ws` mounted in `createApp()`, hub in `registerProvider`; session-less
  upgrade 401, authenticated socket opens, `publish` delivers
  `{ type, status, sentAt, data }`. Phase 3 done 2026-11-13: `src/app/
  notification/` (repository, `NotificationService`, `ExportedNotificationService`,
  queue `send`/`prune` + worker), retention config keys, worker started in
  `src/index.ts`; live send/list/markRead/prune verified. Phase 4 done
  2026-11-14: `notification.controller.ts` (`GET /notifications`,
  `GET /notifications/unread-count`, `PATCH /notifications/:id/read`,
  `POST /notifications/read-all`) mounted via `notificationModule()` under the
  session guard only; `sessionGuard()` maps its own `ErpAuthError`, and the
  shared `domainPlugin` `VALIDATION` branch was fixed (it 500-ed every
  validation failure on a listening server). Phase 5 done 2026-11-14: adding a
  member (`OrganizationService.addMember`), creating an organization (creator +
  nested active users) and a successful invitation claim all produce
  `org.member_added`/`org.org_created` through `ExportedNotificationService`;
  a `NOTIFICATION_DISPATCHER_TOKEN` was added because the defaulted constructor
  parameter made tsyringe fail at boot. Phase 6 done 2026-11-14: the four
  templates are seeded in every environment and three demo rows for the seed
  admin in dev, both idempotent (4+3 then 0+0 inserted), guarded by a drift test
  that keeps the code vocabulary, the seed list and the declared variables in
  sync. Phase 7 done 2026-11-14: header bell with unread badge and popover,
  one `/ws` socket client with backoff reconnect and a `type` → handler
  registry, `NavUser` moved into the header, `notifications` locale namespace
  in en+id. Verified live (badge updates without reload, reconnect after a
  backend restart, Indonesian copy). Phase 8 done 2026-11-14: automated gates
  green, WS smoke test committed, live HTTP inbox and browser live badge verified;
  second-user live arrival verified in two runs (see `progress.md`). Verified.

## M02 sales returns (ERP-0065)

### implemented
- Sales returns (retur penjualan) from a shipped delivery note, replacement
  only: one-level approval, condition per line on receiving (`good` back to
  stock, `damaged` serial units flagged), `return_in` at the delivery cost,
  the order re-opened for the replacement delivery — ERP-0065. Evidence:
  `sales/services/sales-return.service.ts`,
  `test/unit/sales-return.service.test.ts`, `/sales/returns`, `progress.md`
  2026-11-16 (API e2e 28/28, browser walk-through). Gaps: reviewer sign-off,
  a printed return document, real-PG integration tests.

## M05 Inventory and Purchasing

### in progress
- ERP-0331 Stock page quantities and units out of a warehouse (2026-12-09,
  **implemented, UAT pending**, branch `fix/erp-0331-stock-units-and-quantities`):
  material quantities, movement quantities and minimum stock in the UI number
  format ("100", not "100.000"); unit statuses other than ready/damaged drop the
  warehouse and bin filters with a hint; the warehouse detail offers only those
  two statuses.

### planned
- Inventory movement boundaries / valuation + GL reconciliation — ERP-0014
  (re-scoped into S1–S4; valuation deferred, OPEN-3).
- Stock value in the GL (journals) — T07, ERP-0014. Evidence: none (the
  value view exists, see implemented).

### implemented
- ERP-0275 Shared Stepper + web-admin StepTracker (2026-12-06): `packages/ui/components/stepper`
  (ordered list, `data-state` active/completed/inactive, `aria-current`, icon-or-number
  indicator, horizontal above `sm`, vertical below) and `components/form/step-tracker.tsx`
  for multi-step create dialogs. UI only; UAT deferred until WA-7-1 uses it.
- ERP-0276 Address point picker (2026-12-06): new `@ims-erp/map` package with
  `AddressLocationPicker` (address text, region slot, lat/long, click/drag Leaflet pin,
  OSM tiles via `VITE_MAP_TILE_URL`, explicit marker icons, no geocoding/fly-to).
  Leaflet CSS imported once in web-admin. UI only; no form uses it yet.
- ERP-0302 Shared address table (2026-12-06): `location.addresses` polymorphic
  (owner_type + owner_id, tags with a default partial unique, PostGIS point,
  coordinate/owner checks, GIN/GiST indexes); docs.dbml, module ownership and
  AGENTS table count updated; migration applied; no service or form yet.
- ERP-0303 Shared `AddressService` (2026-12-06): owner/tag/coordinate
  validation, one default per owner in a transaction, village path,
  `measureDistances`; repository writes the point with lat/long; 10 tests.
  Owning modules still keep their own address tables until their cutover.
- ERP-0304 Warehouse address cutover (2026-12-06): warehouse create/read/upsert/
  remove now go through `AddressService` in the warehouse transaction; the
  response carries tags/isDefault/villagePath and no `warehouseId`; legacy
  address repository/table unused pending their drop.
- ERP-0305 Company address/letterhead cutover (2026-12-06): company profile save
  and letterhead reads go through `AddressService` (profile + default address
  in one transaction); legacy company address repository removed.
- ERP-0306 Customer address cutover (2026-12-06): person and company addresses
  read/write through `AddressService`; legacy address repositories removed;
  response keeps `kind`/`isPrimary` until the web DTO switch in G10.
- ERP-0307 Supplier address cutover (2026-12-06): person and company addresses
  read/write through `AddressService`; PO snapshot reads the default shared
  address; legacy address repositories removed.
- ERP-0308 Project sites and employee addresses (2026-12-06): check-in distance
  measured through `AddressService` (PostGIS only in `location`); HR portal,
  agreement PDF and claim adapter use `upsertDefault`/`listByOwner`; company,
  warehouse and demo-project seeders write `location.addresses`.
- ERP-0309 Shared address shape + legacy tables dropped (2026-12-06): eight
  per-module address tables and `project.projects.address_id` removed
  (migration `…erp0284_drop_address_tables`); customer and supplier address API
  carries tags/isDefault/coordinates/villagePath; web-admin forms and lists
  follow. 222 tables in the contract. Browser UAT of the forms still pending.
- ERP-0310 Warehouse update and address in one `PUT` (2026-12-06): the edit
  body carries the row and its 1:1 address in one transaction and one audit
  entry; `PATCH /:id` and the address routes are gone; web-admin sends the full
  body and rebuilds it for the list's active toggle.
- ERP-0311 Warehouse organization links removed (2026-12-06): one organization,
  so `warehouse_organizations` and its three routes are gone; stock, adjustment
  and custody writes only require a live warehouse; the detail page loses the
  Organizations tab. 221 tables in the contract.
- ERP-0312 Warehouse create and edit dialogs (2026-12-06): two-step create
  (data, then address with the map pin picker) and an edit dialog that saves
  with one `PUT`; the edit page is gone. Browser UAT pending.
- ERP-0315 Catalog and unit tables per kind (2026-12-06): product models and
  units, component models and units, materials, categories per kind and
  installed components exist beside the old tables (data copied with the same
  ids); the backend still reads the old tables until I3.
- ERP-0313 Warehouse detail address and persons in charge (2026-12-06): the
  detail page shows the address with a read-only map and an admin section to
  assign or unassign persons in charge. Browser UAT pending.
- ERP-0316 Documents reference catalog items and units (2026-12-06): sale,
  procurement, finance, project and inventory lines carry the catalog item
  pair, quantity lines get unit child tables and tickets get unit ids, all
  backfilled; the backend switches over in I5–I7.
- ERP-0317 Per-kind catalogs and unit endpoints (2026-12-07): products,
  components and materials are separate catalogs; products and components get
  serial units with storage-warehouse rules; composition and import follow
  per catalog; `product.products` is gone. Document flows move to units in I6.
- ERP-0318 Material storage warehouse and catalog categories (2026-12-07): a
  material limited to one warehouse can only be received there; component and
  material categories have their own routes and the web forms pick them.
- ERP-0319 Component install and service history per unit (2026-12-07):
  component units are installed into or removed from product units with a
  kept history; tickets link to the unit and can be listed per unit. UI in I11.
- ERP-0320 Sale, procurement and inventory on units (2026-12-07): document
  lines carry the catalog item; goods receipts create units per serial,
  deliveries and returns move those same units. Stock balances, adjustments and
  the old serial table moved over too (stocks material-only, COGS by unit cost,
  per-unit adjustments, line `product_id` dropped). Browser UAT pending.
- ERP-0321 Finance and project on catalog items (2026-12-07): journal lines,
  supplier bill items and lead items reference the catalog item; journal lines
  now really carry the item from every posting.
- ERP-0322 Unit stock, material balances and valuation split (2026-12-07): the
  Stock page lists product units, component units and material balances in
  tabs, receive/issue pick units in a dialog, and the valuation shows the value
  per kind. Browser UAT pending.
- ERP-0314 Warehouse detail goods and value (2026-12-07): the detail page
  counts units, materials, equipment and bins, shows the warehouse goods value
  to users who may see cost, and lists the product units, component units and
  material balances stored there in icon tabs beside the storage tab. Product
  and component catalog lists no longer filter by warehouse. The value row
  shows total, product, component, material and assets & equipment value (book
  value). Checked in the browser on a throwaway database (5 of 8 UAT steps valid,
  1 partial, 2 not run).
- ERP-0165 Purchase order document templates (2026-11-26): uploaded letterhead (kop surat) library on `/settings/documents` (`company.letterheads`, header + optional footer image, one default, soft delete keeps old prints), purchase term templates on `/procurement/term-templates` (`procurement.purchase_term_templates`, one default prefilled on new POs), `purchase_orders.letterhead_id`, and `{{placeholders}}` (`@ims-erp/common` `po-placeholders`) validated on save and resolved on the browser print. Verified with unit tests, a live API walk-through on a throwaway database and a browser check (letterhead images swapped for local SVGs, no S3 upload).
- ERP-0168 Goods receipt of a non-stock product (2026-11-26): a licence or service line is received against the PO but posts no movement, no balance and no inventory journal line; its purchase return moves no stock either. Verified live (licence line: no stock row, GR/IR covers only the stock lines).
- ERP-0166 Stock balance scope indexes `NULLS NOT DISTINCT` (2026-11-26): every bin-less movement used to insert two duplicate `inventory.stocks` rows and apply the delta to all of them; a hand-written append-only migration rebuilds both indexes. Verified live: one balance row per product after two receipts (door 2, cable 100).
- ERP-0109 Multi-image galleries (2026-11-23) for products/components/materials (M05), assets (M06) and warehouses: backend implemented (3 gallery tables + backfill migration, `/images` CRUD, cover mirrored into `image_object_key`); web-admin gallery UI and migration apply on a disposable DB still open.
- ERP-0110 Components and materials of a product (2026-11-23): informational composition per product (`product.product_components`, `GET|PUT /products/:id/components`), table on the detail page and editor in the create/edit form; not browser-verified.
- ERP-0116 Robust supplier master (2026-11-23): server-side sort + URL-backed filters on `/procurement/suppliers` (admin/users pattern), grouped form with an inline location cascade (create posts the address right after the company, edit PATCHes the primary one), company/PIC phone through the shared `CountryPhoneField` (E.164), company/person address CRUD behind `ExportedLocationService.assertVillage`, and the `whatsapp` / `payment_terms_days` / `payment_term_note` columns dropped (payment terms are written per purchase order). Migration generated, not applied; no browser walk-through.
- Payables from goods receipts: finance bills a purchase order for what was
  received and not billed yet (order price and VAT, supplier invoice number),
  recording debits Persediaan for stock lines — T07, ERP-0012 / ERP-0035.
  Evidence: `accounting/services/supplier-bill.service.ts`,
  `procurement/services/purchase-billing.service.ts`,
  `test/accounting/bill-from-order.test.ts`, `/finance/payables`,
  `progress.md` 2026-11-16 (API e2e 16/16). Gaps: the Persediaan account
  code `1-1400` is provisional (finance gate); no credit note when goods are
  returned after billing; reviewer sign-off.
- Suppliers (bank details restricted) and purchase orders with one-level
  approval and the company's PO print — T07, ERP-0035. Evidence:
  `apps/backend/src/app/procurement`, `test/unit/procurement.service.test.ts`,
  `/procurement/suppliers`, `/procurement/purchase-orders`, `progress.md`
  2026-11-06 (ADR-0011 step 4a). Gaps: real-PG integration tests, e2e.
- Goods receipts (BPB) against sent POs with serials, and moving-average
  HPP per stock balance — T07, ERP-0035 / ERP-0014. Evidence:
  `procurement/services/goods-receipt.service.ts`,
  `inventory/utils/moving-average.ts`, `test/unit/goods-receipt.service.test.ts`,
  `test/unit/moving-average.test.ts`, `/procurement/receipts`, `progress.md`
  2026-11-06 (step 4b). Gaps: programmer A's review of the stock-service
  change, real-PG integration tests.
- Opening stock / adjustments with unit cost, and the inventory value view
  (stock at average cost per item and warehouse, totals) — T07, ERP-0014 /
  ERP-0037. Evidence: `inventory/services/adjustment.service.ts`,
  `inventory/services/stock-valuation.service.ts`,
  `test/unit/adjustment.service.test.ts`, `test/unit/stock-valuation.service.test.ts`,
  `/inventory/stock/value`, `progress.md` 2026-11-06 (step 5b). Gaps:
  programmer A's review; the adjustment form's warehouse list is admin-only.
- Purchase returns (retur pembelian) from a BPB, replacement only: one-level
  approval, `return_out` stock movement and serial units `returned` on
  shipping, the PO re-opened for the replacement — ERP-0068. Evidence:
  `procurement/services/purchase-return.service.ts`,
  `test/unit/purchase-return.service.test.ts`, `/procurement/purchase-returns`,
  `progress.md` 2026-11-15 (API e2e 34/34, browser walk-through). Gaps:
  reviewer sign-off, a printed return document, real-PG integration tests.
- Stock ledger S3 — ERP-0028. Evidence:
  `apps/backend/src/app/inventory/services/stock.service.ts`,
  `test/unit/stock.service.test.ts` (22 tests), UI
  `/inventory/stock`, `/stock/movements`, `/stock/adjust`, `/stock/adjustments`.
  GL reconciliation portion of the original ERP-0014 criterion still open
  (OPEN-3 in `plans/inventory.md`).
- Items + serialized units S1 (SN statuses `pre_order` … `applied_warranty`)
  — T07, ERP-0014 S1. Evidence: `inventory/services/item.service.ts`,
  `test/unit/item.service.test.ts`, `item-status-matrix.test.ts`; UI
  `/inventory/items`, `/products`, `/materials`, `/components`, `/tools`.
- Warehouses S2 + addresses + storages + hardening (guards, counts,
  per-warehouse quantity, card grid, detail tabs, i18n) — ERP-0027. Evidence:
  `inventory/services/warehouse.service.ts`,
  `test/unit/warehouse.service.test.ts` (23 tests),
  `plans/warehouse-hardening.md` phases 1/2/2b done, UI
  `/inventory/warehouses/*`. Note: multi-warehouse rebaselined by ADR-0010
  (proposed 2026-11-04, owner sign-off pending).
- Inventory & asset list UX — ERP-0063 (2026-11-16). Products/Components/
  Materials and the asset register are card grids with the entity photo
  (`components/item-thumb.tsx`, initials fallback); create moved into a dialog on
  each list page (`ItemForm.compact` + `defaultItemKind`, `AssetForm`
  `onSuccess`/`onCancel`), and both `/new` routes were deleted along with
  `nav:item.newItem`; `page` is a URL search param on all six lists with the
  page size fixed at 24 in the client, so `limit` never appears in the address
  bar, and `useClampPage` rewrites a stale `page` back into range. Stock balances/movements and borrowings show the item/asset photo, which
  the backend now projects (`findNamesByIds` returns `imageObjectKey`,
  `ItemImageService.urlFor`, `IBorrowingRepository.listFirstAssetImages`).
  Evidence: `progress.md` 2026-11-16. Gaps: the pager is unverified beyond one
  page (seeded lists fit a single page).

### proposed (ADR-0010)
- Warehouse↔organization links + scoped access — ERP-0031. Code landed
  2026-11-06 (migration `20261106062510_erp0031_warehouse_org_links`, link
  endpoints, 536 backend tests), but downgraded 2026-11-08: ADR-0010 is still
  `proposed`, so the design basis is not accepted. Evidence in `progress.md`
  (2026-11-06). Remaining: browser walk-through, reviewer sign-off.
- Stock transfers (warehouse→warehouse, storage→storage) — ERP-0032.
- Tracking views (per-storage balances, movement filters, unit location) —
  ERP-0033.
- ~~Minimal HR employees + warehouse PIC (display-only) — ERP-0034~~ moved
  to implemented 2026-11-10 (see above).

### implemented
- Purchase requests (PR → PO by lines, free-text lines mapped on the PO,
  one-level approval, company-wide) — T07, ERP-0063 (2026-11-15). Evidence:
  `procurement/services/purchase-request.service.ts`,
  `repositories/request-ordering.ts`, `test/unit/purchase-request.service.test.ts`,
  `/procurement/purchase-requests`, `progress.md` 2026-11-15 (API e2e 32/32,
  browser). Not yet accepted by the owner.
- Minimal HR employees + warehouse PIC — ERP-0034 (2026-11-10). Invite-first
  employee CRUD (`/hr/employees`: list/detail/create/patch/archive + picker),
  `hr.employees` with nullable organization (company-level rows) and
  `user_id` from the invitation pipeline, EMP numbering, warehouse PIC
  validation (422 `inventory.warehousePicInvalid`), web-admin
  `/hr/employees` pages, seeder. Evidence: `apps/backend/src/app/hr`,
  `apps/web-admin/src/components/hr`, `progress.md` 2026-11-10. Deferred:
  manager picker UI, export. Follow-up 2026-11-12: invite-creates-employee
  on both scopes (`EmployeeInviteService` behind `IInvitationEmployeePort`),
  rollback on insert failure, personal fields on `auth.users` via
  `IUserPersonalFieldsPort` (migration pending disposable-DB run), `hr`
  invite rights. Bulk invite via CSV/XLSX file upload added 2026-11-12
  (shared parser in `packages/common`, client-side parse + template
  download endpoints, `organizationSlug` resolution; evidence in
  `progress.md`).

### blocked
- Supplier payables and the M09 payable handoff of receipts — ERP-0035.
  Suppliers, PO and receipts are implemented (see "implemented"); needs M09 payables.

## M06 Assets and Equipment

### planned

- Asset register: value, PIC, condition, service notes — T07, ERP-0015.
  Evidence: dbml `assets` only.
- Depreciation as manual journal — T07, ERP-0015. Evidence: none.
- ERP-0226 M06-15 every money calculation through `@ims-erp/common/money`,
  half-even to the sen with named exceptions (ADR-0032). Cross-cutting
  (sale, procurement, inventory, finance, payment, tax, HR, product,
  project); depends on ERP-0225.

### in progress

- ERP-0225 M06-3 sen in storage, rupiah on screen, widened to the whole app
  (2026-12-01, **implemented**, merged in PR #234; browser UAT all Valid 2026-12-01):
  one money module `@ims-erp/common/money` on dinero.js 2.0.2; asset values,
  disposal proceeds and manual depreciation now stored as sen and shown as
  `Rp 2.500.000,00`; every web money formatter/parser uses the module;
  seeders write `rupiah(...)` and correct old seed rows. Evidence: unit tests
  (money 16, seeder 20, web-admin 15), typecheck, lint, throwaway DB seed 3×;
  browser UAT 5/5 Valid on 2026-12-01 (`uat/M06-3.md`).

### implemented
- Asset categories create/edit dialog (ERP-0155, 2026-11-25): `/assets/categories`
  lost its two bare inline inputs in favour of `AssetCategoryFormDialog`
  (code create-only, name, kind, default depreciation method, useful life) plus
  an `Edit` row action; `asset.create`/`asset.update` gate the button and the
  action. Evidence: web-admin tsc clean, 209 web-admin + 106 locale tests pass,
  root lint 0 errors, browser create/edit/validation/persistence walk-through;
  no schema change.
- Location tracking + borrowing ownership — ERP-0036. Evidence: contract
  shipped 2026-11-05 (`docs/database/docs.dbml`: assets 14 tables incl.
  `asset_types` + borrowing trio, inventory 13 tables, `validate-dbml.ts`
  prints `OK`; plan `plans/assets-equipment-location-and-borrowing.md` Slice 1
  done); Slice 2 shipped 2026-11-05 (asset schema rewritten, cleanup script
  applied, migration `20261105123204_faulty_ikaris`, reset + migrate + seed
  twice, 530 tests, DB CHECKs verified — see `progress.md`); Slice 3 shipped
  2026-11-06 (borrowing engine moved to `assets`,
  `inventory/services/borrowing.service.ts` and `assets.asset_assignments`
  gone, migration `20261105221923_erp0036_slice3_borrowing_engine`, migrate +
  seed twice, 526 tests); Slice 4 shipped 2026-11-06 (`borrowing` →
  `asset_borrowing` in all 10 roles, data-only migration
  `20261105223616_erp0036_slice4_permission_rename`, global asset-code
  sequence, `seed/assets.seeder.ts`, migrate + seed twice, 526 tests); Slice 5
  shipped 2026-11-06 (borrowing screens moved to `/assets/borrowings`,
  `GET /assets/types` added for the register filter + forms, asset detail gained
  place/transfer with warehouse→storage picker, inventory tools page + warehouse
  tools tab + `asset_assignments` UI gone, locale keys re-homed to
  `assets:borrowing*`; locale parity/dead-key guards green, web-admin build,
  root lint/typecheck/test, `validate-dbml.ts` all green). All five slices
  landed; browser walk-through pending.
  Stage 0 execution review resolved all blocking defects (global assets with
  stubbed warehouse reachability, global unique asset code, no
  `document_sequences` change, jsonb permission migration).
- Tool borrowing/return (S4) — T07, ERP-0029 (backlog `implemented`). Engine **moved to `assets`** by ERP-0036 Slice 3
  (2026-11-06): `assets/services/borrowing.service.ts`, 526 backend tests
  green; late-return + guest-PII retention sweeps on BullMQ. UI moved to
  `/assets/borrowings/*` by ERP-0036 Slice 5 (2026-11-06). Pending: browser
  walk-through; worker still in API process. Note: covers the M06 loan
  register (ADR-0010, proposed).

## M07 Projects and After-Sales

### in progress
- ERP-0330 Project detail (2026-12-08, **implemented, UAT valid**,
  branch `feat/erp-0330-project-detail`): project sites with a map and an
  own or project-wide attendance radius, the installation period filled by
  the stages, warranty and licence cards on the project, contract detail
  under the project, and all tasks in the new task module.
- ERP-0328 One project per sales order (2026-12-08, **implemented, UAT
  valid**, branch `feat/erp-0328-project-per-sales-order`): every SO
  creates its project or joins the one its SPH names (renewals, add-ons);
  projects are "with installation" or "without installation" (stages and
  closing per kind); the project detail shows the deal's SPH, orders,
  deliveries, returns, invoices, payments and tickets.

### implemented
- ERP-0108 M07 sidebar restructure (2026-11-22): section renamed to Projects;
  Tickets (/tickets) and Warranty (/warranties) are top-level items with the
  warranty certificate list behind GET /warranties (pagination + project
  visibility); /projects/tickets/* routes moved to /_authed/tickets/*; the
  standalone BAST list page is removed (BAST lives in the project detail).
  Evidence: components/sidebar/nav-config.ts, 
outes/_authed/tickets/,
  
outes/_authed/warranties/, src/app/project/controllers/warranty.controller.ts,
  progress.md 2026-11-22.
- ERP-0094 portal session cookie + customer-only portal (2026-11-21, port of
  branch ERP-0069, ADR-0027): `/customers/portal/v1` sign-in and sign-up
  verification answer `Set-Cookie` with Better Auth's session cookie (no
  token in the body), logout clears it, the guard reads only `Cookie` (bearer
  401) and requires an active portal login, returning the global roles; the
  portal app admits only the `customer` role (moved from the ERP 2026-11-21);
  the role is granted on invitation and verified sign-up and backfilled by
  migration `20261121064831_erp0094_portal_customer_role`; new passwords
  12-128; OpenAPI summaries + request bodies. web-customer-portal and
  web-landing keep the cookie server-side. Evidence: `src/app/customer`,
  `src/authorization/portal-auth.ts`, `test/unit/portal-account.test.ts`,
  `apps/web-customer-portal/src/services/portal/erp-source.test.ts`,
  `progress.md` 2026-11-21 (live check on a disposable DB). Open: browser
  walk-through; ERP-0106 (2-step, devices, delete login) follows in P1.
- ERP-0106 portal security settings (2026-11-21, port of branch ERP-0081,
  P1): signed-in devices (Better Auth sessions by id, no tokens; sign out one
  or all others) and delete own login after the password (customer data
  kept, only company owner refused). Portal: `/settings/devices`,
  `/settings/delete-account`, settings page trimmed to working controls. The
  emailed two-step code and the stored settings (push, two-step, language;
  D3 columns + migration) were removed the same day by owner decision: the
  language is the portal's cookie sent as `Accept-Language`, push comes over
  the backend websocket, a second factor will be Better Auth's (not built).
  Evidence: `src/app/customer`, `test/unit/portal-account.test.ts`,
  `erp-source.test.ts`, `progress.md` 2026-11-21. Open: browser walk-through;
  Better Auth 2FA; account pages are P2 (ERP-0100).
- Customer portal stage 1 — T26 + the account part of T25, ERP-0022
  (ADR-0022): one login per customer contact with a role, staff invitations,
  owners manage colleagues, individuals sign up with an emailed code, the web
  admin refuses customer logins; `/portal/v1` sign-in (lockout), projects
  with milestones/BASTs/files (no costs), service tickets opened, discussed
  and confirmed by the customer (staff thread with internal notes), devices
  and warranties. Evidence: `src/app/portal`,
  `test/unit/customer-portal.test.ts`, `progress.md` 2026-11-14 (e2e 50/50).
  Gaps: the website adapter routes not wired; stage 2 (orders, quotations,
  invoices, documents, attachments) planned.
- Customer-facing UI in the monorepo: the public website and the customer
  portal (Astro) moved from the separate `entragate-platform` repository into
  `apps/` as root workspaces — `@ims-erp/web-landing` (:4321),
  `@ims-erp/web-customer-portal` (:4322), `@ims-erp/design-tokens`; one
  `bun.lock`, `astro check`/`astro build` wired into turbo. The ERP contract
  clients live in each app (`src/api/`), not in a shared package. Evidence: `progress.md` 2026-11-15 (astro check 0 errors, astro
  build passes) and 2026-11-18 (rename to `@ims-erp/*`, merge onto main).
- Projects from a deal: PIC, targets, stage, default checklist with
  assignees, testing / training / BAST evidence (closing rule), direct costs
  with receipts, shipped material value and margin (cost-restricted) — T08,
  ERP-0015 / ERP-0037. Evidence: `apps/backend/src/app/projects`,
  `test/unit/project.service.test.ts`, `/projects` pages, `progress.md`
  2026-11-06 (ADR-0011 step 6a). Gaps: real-PG integration tests.
- BAST documents (several per project) and the warranty certificate (one per
  project, from a BAST date, serials of shipped devices, profile texts),
  printed in the company's exact layouts — T08, ERP-0015 / ERP-0037.
  Evidence: `projects/services/handover.service.ts`,
  `apps/backend/src/app/aftersales`, `test/unit/handover-warranty.test.ts`,
  `/projects/$projectId/bast/*`, `/projects/$projectId/warranty*`,
  `/projects/bast`, `progress.md` 2026-11-06 (step 6b). Gaps: real-PG
  integration tests.
- Service tickets with the warranty check by serial number (shipped device →
  project → certificate), technician assignment, resolution with cost, and
  closing with the customer's confirmation — T08, ERP-0037. Evidence:
  `aftersales/services/service-ticket.service.ts`,
  `test/unit/service-ticket.service.test.ts`, `/projects/tickets` pages,
  `progress.md` 2026-11-06 (step 6c). Gaps: real-PG integration tests; SLA
  and escalation not decided.

## M08 Employees and Attendance (sidenav: Human Resource)

### implemented
- ERP-0117 robust HR slice 1 (2026-11-23): flat "Human Resource" sidenav,
  employee edit page + archive confirmation, task edit/soft delete,
  leave/overtime edit while submitted, attendance list with single-row CRUD.
  Evidence: `progress.md` 2026-11-23 (backend 1406 pass). No browser
  walk-through yet.
- ERP-0118 work schedule (2026-11-23): `/hr/schedule` week grid with cell
  CRUD and a weekly-pattern fill, `schedule` permission, seeder. Evidence:
  `progress.md` 2026-11-23 (migration on a throwaway database, backend 1412
  pass). No browser walk-through yet.
- ERP-0119 salary (2026-11-23): salary periods on the employee page, salary
  payee accounts in `finance.cash_bank_accounts` (`/finance/employee-bank-accounts`),
  payroll drafts from the period in force. Evidence: `progress.md` 2026-11-23
  (backend 1419 pass). No browser walk-through yet.
- ERP-0120 payday run (2026-11-23): `/settings/payroll` (application admins
  only), daily `payroll-pay-day` job creating draft payroll on payday and
  notifying `payroll:approve` holders. Evidence: `progress.md` 2026-11-23
  (backend 1425 pass). Scheduler not run against a live Redis yet.
- ERP-0121 invite documents (2026-11-23): draft employment agreement on every
  invite, personal data on the claim form, agreement PDF after the claim,
  employee Documents card. Evidence: `progress.md` 2026-11-23 (backend 1434
  pass). PDF render and browser walk-through not verified.
- ERP-0122 payslips (2026-11-23): payslip PDF per approved salary record,
  downloads one / all (ZIP) on the Payroll page, "Slip gaji saya" on
  `/accounts`. Evidence: `progress.md` 2026-11-23 (backend 1440 pass).
  Chromium render and browser walk-through not verified.

### done
- Employees (invite-first, organization or company level) — ERP-0034.
  Evidence: `progress.md` 2026-11-10.
- Attendance (manual + import), leave (12-day quota, no self-approval),
  overtime, employee tasks, salary summary approved and locked by the owner,
  salary bank account — T10, ERP-0059. Evidence: `progress.md` 2026-11-12
  (`hr-records.service.test.ts`, e2e); rebased on `main` @ `2b28fc46`
  2026-11-15 (squashed migration baseline, `hasAppRole`, `CodeNumberService`),
  see `progress.md` 2026-11-15. Not yet accepted by the owner.

### planned
- Payroll journals — T20, ERP-0018. Evidence: none.

### blocked
- Automated payroll calculation — T19, ERP-0018. Needs component rules from
  the business.

## M09 Finance

- ERP-0171..0176 UI pass (2026-11-27): `/finance/reports` no longer uses Tabs —
  one labelled filter card (From/To/As-of), three statement cards with named CSV
  exports, and all 12 report sections stacked as cards. Finance/tax create forms
  moved into dialogs (journal, reconciliation, period, bill, tax type), bare
  border blocks became Cards, create buttons moved into table header actions,
  and pagination + filters became React state (12 route `validateSearch` blocks
  removed; filters no longer survive reload). Tax recap uses a live year/month
  filter. Verified: tsc 0, web-admin 217 tests, locales 110, root lint 0 errors,
  browser walkthrough of 7 pages with 0 console errors.
- ERP-0177 tax record create dialog (2026-11-28): the inline "Catatan baru" form
  on `/finance/tax/records` moved to `tax-record-create-dialog.tsx` with its own
  preview and mutation; the button sits in the table card header. Verified:
  tsc 0, web-admin 217 tests, locales 110, browser dialog render, 0 errors.
- ERP-0178 bills empty-state actions (2026-11-28): `BillsTable` now renders one
  `DataTableCard` for every state, so an empty bill list still shows "Bill from
  a purchase order" and "New bill". Added `test/bills-table.test.tsx`, which
  fails when the old branching is restored. Verified: web-admin 218 tests,
  tsc 0, browser empty payables + New bill dialog.
- ERP-0181 P7-6 form foundation (2026-11-28): the API returns every validation
  error with `field` + shared key in the request language and a reference on a
  500; web-admin gained `readApiError`, `FormField`, `FormErrorSummary`, the
  required `*`, and the lead form (FU1) runs on TanStack Form with the shared
  `@ims-erp/common` lead schema. Verified: backend 1660, web-admin 228,
  locales 110, tsc + lint clean, UAT `uat/P7-6.md` all Valid.
- ERP-0182 P7-5 gap-free numbering (2026-11-28): every document number is
  taken in the transaction that saves the document (24 call sites), the default
  supplier code is `SUP-00001` so PO numbers fit 32 characters, a longer PO
  number is refused with the FU6 message, and the Code Number page renders the
  PO example with the longest real supplier code. Verified: backend 1664,
  web-admin 230, locales 110, UAT `uat/P7-5.md` all Valid.
- ERP-0183 B-21 receive approved POs directly (2026-11-28): the "Mark as sent"
  step and `POST /procurement/purchase-orders/:id/send` are gone; an approved PO
  appears in Goods receipts at once (historical `sent` rows stay receivable)
  and the approval toast says it is ready for the warehouse (FU6). Verified:
  backend 1666, web-admin 230, locales 110, UAT `uat/B-21.md` all Valid.
- ERP-0184 B-32 close a short-delivered PO (2026-11-28): a partially received
  order can be closed with a reason (new status `closed` and `closed_*`
  columns); it leaves Goods receipts, stays billable for what arrived, and the
  project budget keeps only the received value. Verified: backend 1667,
  web-admin 230, locales 110, migration applied, UAT `uat/B-32.md` all Valid.
- ERP-0207 M12-16-D list exports (2026-11-29, verified): customers, invoices
  and employees download as Excel with the filters on screen, for holders of
  the export permission only; each export is in the audit log. UAT
  `uat/M12-16-D.md` 5/5 Valid.
- ERP-0206 M12-14-D employee form and roles (2026-11-30, superseded): covered
  by ERP-0180 on `main` (the employee form edits roles in the multi-role
  dialog and keeps extra roles); PR #206 only records it.
- ERP-0205 PH-PO purchase order page (2026-11-29, verified, on main via #205): a
  new order line starts at the price the item was last bought at (with the
  order and date shown), a price more than 20% away shows a yellow warning,
  and submitting or approving an order asks for confirmation. UAT
  `uat/PH-PO.md` 4/4 Valid.
- ERP-0204 PH-SPH quotation page (2026-11-29, verified, on main via #203): a new
  quotation is valid for 14 days by default and the valid-until date is
  required; a line discount can be typed in rupiah or as a percent; the VAT
  rate comes from the tax master and a different rate needs a reason kept on
  the quotation; submitting and approving ask for confirmation; expired
  quotations show on the dashboard. UAT `uat/PH-SPH.md` 6/6 Valid.
- ERP-0203 PH-ADJ stock adjustment page (2026-11-29, verified, on main via #202):
  the warehouse enters only the counted quantities; when the owner approves,
  each line that adds stock takes the item's average cost (or the price the
  owner types), and an item without any cost cannot be approved until a price
  is entered; posting asks for confirmation; a rejection needs a reason that
  the requester sees. UAT `uat/PH-ADJ.md` 5/5 Valid.
- ERP-0202 L-18 API documentation (2026-11-29, verified, on main via #201): the
  `/docs` page of the backend now shows, for every external endpoint (provider
  webhooks, the license API, the website API and catalog, print data, document
  share links, the customer portal), what to send and what comes back, success
  and error, with the credential each one needs. The documented answers are
  locked to the code by a type check. UAT `uat/L-18.md` 4/4 Valid.
- ERP-0200 P7-3 approval rule K1 (2026-11-29): nobody approves their own
  document except the owner, who confirms a dialog and is recorded in the
  audit log ("approved by its creator"); applies to purchase requests,
  purchase orders, purchase returns, quotations, sales returns, leave and
  overtime, and stock adjustments. Verified: target tests 152, UAT
  `uat/P7-3.md` all Valid.
- ERP-0197 B-14 license renewals by calendar (2026-11-29): renewing 1 Mar
  2027 – 29 Feb 2028 gives 1 Mar 2028 – 28 Feb 2029; a renewal paid or
  activated early keeps the customer (and the keys) on the current contract
  until the new period starts, and the contract page says when the keys move;
  an application that has a contract or an API key keeps its code and source.
  Verified: licensing tests 34, UAT `uat/B-14.md` all Valid.
- ERP-0199 B-33 PPh 23 withheld by the customer (2026-11-29): Record payment
  takes the PPh 23 the customer withheld (and its slip number); payment plus
  PPh 23 settles the invoice, which becomes Paid, and the receipt shows the
  PPh 23. The journal books it as prepaid PPh 23 (1-1820). Verified: target
  tests 32, UAT `uat/B-33.md` all Valid.
- ERP-0194 P7-1 audit write paths (2026-11-29): a mandatory audit entry can
  be written on the business transaction and aborts it when it fails
  (`recordInTx`, for self-approvals and exports); member role changes record
  old and new roles and member removals are recorded (fire-and-forget by the
  OA5/OA6 revision); sale, procurement, HR and payment each get an audit
  writer; the audit log page shows readable actions, `old → new` roles and a
  how-to panel. Verified: backend 1729, web-admin 234, locales 110, UAT
  `uat/P7-1.md` all Valid (over HTTP).
- ERP-0196 P7-2 ADR-0006 item 6 amended (2026-11-29, implemented, docs only):
  the creator of a document may not approve it, except the owner, whose
  self-approval is audited in the same transaction (`meta.self_approved`);
  manual journals always need a second person; payments, payroll and expense
  claims are single-step. Waiting for Dafrin's read (`uat/P7-2.md`).
- ERP-0209 B-48 project travel costs (2026-11-30, in progress, stage 1 on main via #211): project
  costs take meals and travel tickets, a transport detail (fuel, toll,
  parking) and the person they belong to; the cost card shows totals per
  category and per person. UAT `uat/B-48.md`.
- ERP-0261 B-48 stage 2 daily meal allowance (2026-12-03, verified, browser
  UAT Valid): the technician picks in town or out of
  town at each site check-in; the project detail shows the daily meal
  allowance per person (verified days × the Settings -> Travel rate, display
  only), and the owner or a project manager corrects a day's zone.
- ERP-0208 B-39 payroll from attendance (2026-11-29, verified): the owner
  switches on deductions for absence, unpaid leave, late arrivals and joining
  or leaving mid-month, and overtime pay; salary drafts take them from the
  schedule, attendance and approved overtime, field days are never late, HR
  corrects each line before approval and the payslip lists them. UAT
  `uat/B-39.md` 6/6 Valid.
- ERP-0201 B-44 employee work reports (2026-11-29, verified, on main via #199):
  every employee files a daily report in the employee portal (work done,
  project, hours, photos, obstacles, plan for tomorrow); a missed day can be
  caught up within 2 days, older days stay missing; an evening reminder goes
  to who has not filed; the weekly/monthly report adds up the days, the
  employee adds a summary, the owner scores four aspects 1-5 with a comment,
  and HR prints the report per employee. UAT `uat/B-44.md` 5/5 Valid.
- ERP-0198 B-45 office/field placement and freelance employees (2026-11-29,
  verified, on main via #199): employees get a placement (office/field) and the
  Freelance type with a daily or per-job rate; freelancers have no leave,
  overtime or monthly salary; a new Freelance pay page lists valid working
  days (accepted check-in and a daily report) and the amount due; project
  task assignees include every active employee with a login, labelled, with
  an optional field start time. UAT `uat/B-45.md` 5/5 Valid.
- ERP-0195 B-41 send quotations and invoices without n8n (2026-11-29): the
  quotation and invoice pages have a Send to the customer card: prepare the
  PDF once, then Download PDF, Copy link, WhatsApp (wa.me with a message and
  the link) and Email (mailto). Invoices get a PDF too (with the bank
  accounts and, for invoices without an order, their own lines). Verified:
  backend 1724, web-admin 241, UAT `uat/B-41.md` all Valid.
- ERP-0193 B-36 ticket confirmation in the customer portal (2026-11-29): a
  ticket the team resolved shows "Confirm fixed" on the portal ticket page
  (mobile and desktop, English or Indonesian by the portal language); the
  customer confirms and the ticket is closed in the ERP, recorded as
  confirmed through the portal. Verified: portal 70, backend 1717, UAT
  `uat/B-36.md` all Valid.
- ERP-0192 B-40 customer history and balance (2026-11-29): the customer page
  shows a History and balance card: outstanding, overdue and open invoice
  count, and tabs for quotations, sales orders, invoices, projects, licenses
  and service tickets (latest 20, each code links its document), each tab
  only for users who may read that module. Verified: backend 1717, web-admin
  234, locales 110, UAT `uat/B-40.md` all Valid.
- ERP-0191 B-31 paid tickets can be billed (2026-11-29): a done ticket out of
  warranty with a service cost shows a Billing card with Create invoice /
  Create quotation (forms prefilled from the ticket); once billed it links the
  document and cannot be billed twice. Verified: backend 1715, web-admin 234,
  locales 110, migration applied, UAT `uat/B-31.md` all Valid.
- ERP-0190 B-13 damaged returns are not sellable (2026-11-29): a customer
  return in damaged condition is kept as damaged stock (on hand and valued,
  never available), also for items without serials; only a return to the
  supplier consumes it. The Stock list shows a Damaged column and, for tenant
  users, the shared global-warehouse balances. Verified: backend 1705,
  web-admin 234, locales 110, migration applied, UAT `uat/B-13.md` all Valid.
- ERP-0189 B-42 invoice without a sales order (2026-11-29): Invoices → New
  invoice bills an active customer directly (catalogue or free lines, 11% VAT
  computed by the server, due date required); the draft is issued and paid
  like a term invoice, and can be prefilled from a paid ticket. Every invoice
  now needs a due date to be issued (FU9). Verified: backend 1705, web-admin
  234, locales 110, UAT `uat/B-42.md` all Valid.
- ERP-0188 B-30 warranty without a project (2026-11-28): products carry a
  standard warranty in months; shipping a serial on an order without a project
  freezes its warranty end on the unit, and the new-ticket check falls back from
  the project certificate to the unit date and then delivery date + months. No
  warranty never blocks a ticket: a yellow notice says it counts as paid.
  Verified: backend 1671, web-admin 230, locales 110, migration applied, UAT
  `uat/B-30.md` all Valid.
- ERP-0187 P7-4 new role grants (2026-11-28): 13 organization roles; `sales`
  holds the former sales manager grants, `finance` the former accountant
  grants; the organization `admin`, `sales_manager`, `accountant` and
  `auditor` roles are removed (stored role lists migrated); every member
  carries the base `member` role, added by the backend; only the owner
  invites, reads the audit log and reopens a period; freelancer gets assigned
  projects, tool borrowing and advances; warehouse reads PO/SO; the invite
  form picks several roles. Verified: backend 1686, web-admin 234, locales
  110, UAT `uat/P7-4.md` all Valid (over HTTP).
- ERP-0186 `@ims-erp/common` resolves to source (2026-11-28): the package
  exports `src/index.ts` like `@ims-erp/locales`, so a pull no longer needs a
  `dist/` rebuild (a stale `dist/` broke `drizzle:migrate-reset` on another
  machine). Verified with `dist/` deleted: backend tests 1686, builds and
  `migrate-reset` OK.

- ERP-0185 B-29 manual stock receipt/issue (2026-11-28): new Receive stock and
  Issue stock screens with an optional project and serial numbers; issued
  serials get the new status `issued`, and manual issues to a project count as
  project material cost. Verified: backend 1677, web-admin 230, locales 110,
  migration applied, UAT `uat/B-29.md` all Valid. GL posting still open (Oki).

- ERP-0211 M09-2 searchable account picker (2026-11-30, implemented, merged in
  PR #212; browser UAT all Valid 2026-12-03, M09-2-F5 labels claim and
  settlement lines `code — name`): every
  chart-of-accounts picker in Finance searches the server (code or name, 20
  rows, type/active/postable filters kept) instead of loading 100-300 accounts;
  tables label accounts through the new `ids` filter; supplier bills take an
  optional expense account (`supplier_bills.expense_account_id`) that the
  record journal debits instead of the posting rule. Verified: backend 1846,
  web-admin 248 (DOM test for the picker), locales 110, lint 0 errors, tsc,
  `validate-dbml` OK. Browser UAT 2026-11-30: migration + seed twice OK on a
  throwaway database, steps 1, 2, 6, 7 Valid; steps 3-5 Valid in the browser
  on 2026-12-03.

- ERP-0212 owner invites (2026-11-30, **in progress**, PH-UNDANG-F2..F5): the
  organization owner opens Users and invites, resends, cancels and deletes
  invitations of its own organization (`invitation:create`/`invitation:cancel`
  instead of the platform admin role); HR still cannot. Deactivating a user no
  longer fails with 500; bulk rows the dialog rejects are reported instead of
  silently dropped; the invitee name is marked required. Verified: backend
  1855, web-admin 249, locales 110, lint 0 errors, tsc; browser UAT
  `uat/PH-UNDANG.md` round 2. Same branch: the organization name in the
  sidebar updates on save; the owner sees and manages only its organization's
  users and never an application admin account; period status, posting roles,
  finance and admin errors, bulk row errors and guard refusals follow the UI
  language. Open: invitation claim, file upload, `en` view.

- ERP-0220 M09-7 advances and one-step settlements (2026-11-30, implemented,
  merged in PR #226; browser UAT all Valid 2026-12-01): the owner approves an
  advance settlement in one step (no separate verification, RO5); the owner
  may approve an advance or settlement they created, after a confirmation, and
  the audit log records it as approved by its creator (K1, OB9); an advance is
  only for an employee with an open task in an active project (KL-10) and not
  while an earlier advance of theirs is disbursed and unsettled (FU12). The
  advances panel explains statuses, next steps and the rules. Verified:
  backend 1907, web-admin 256, locales 110, lint 0 errors, tsc, seed twice on
  a throwaway database; browser UAT 4/4 Valid on 2026-12-01, where the
  advances card was mounted again on Finance → Expenses (M09-7-F1; it had
  been dropped by the 2026-11-28 finance UI rework).

- ERP-0219 M10-1 tax types use the server vocabulary (2026-11-30,
  implemented, merged in PR #225; browser UAT all Valid 2026-12-01): the tax type form
  offers VAT, income tax, input VAT, output VAT and other (no more `vat`, which
  the server rejected) with every contract field, and rows can be edited. A
  rate, base or inclusive flag changes only while the row is not yet in force
  and not used by a tax record, withholding, receipt or payment; otherwise a
  new rate is a new row. Code, kind and start date are fixed. Removal is
  refused while any module references the row. Help text on the menu, columns
  and fields. Verified: backend 1917, web-admin 267, locales 110, lint 0
  errors, tsc, seed twice; browser UAT 6/6 Valid on 2026-12-01, where tax
  errors were made to follow the UI language (M10-1-F1). PR #225.

- ERP-0218 M06-2 borrowing self-approval follows K1 (2026-11-30,
  implemented, merged in PR #224; browser UAT all Valid 2026-12-01): a requester can
  no longer approve, or issue before approval, their own borrowing request
  unless they are the owner; every approval is written to the Audit Log, the
  owner's own one marked "approved by its creator". Cancelling someone else's
  request now says only the requester or the owner may cancel, and the owner
  can. Verified: backend 1901, web-admin 256, locales 110, lint 0 errors, tsc,
  seed twice; browser UAT 5/5 Valid on 2026-12-01. PR #224.
- ERP-0222 PH-UNDANG round 3 (2026-11-30, **in progress**, branch
  `fix/ph-undang-claim-accepted`): a claimed invitation now leaves the
  pending list (it stayed "pending" with Resend/Cancel since ERP-0041), and an
  invited user shows its real created date instead of 7 hours ahead. Claim
  from the emailed link and the English view verified; the Upload file click
  in the browser is still to be tried by hand.

- ERP-0217 M06-1 borrowable unit list (2026-11-30, implemented, merged in PR
  #222; browser UAT all Valid 2026-12-01): the borrowing form picks units from a
  searchable list of units ready to borrow (ready, in a warehouse, not on an
  approved request), with warehouse and shelf but no asset value, so
  technicians, project managers, freelancers and now the warehouse role can
  raise requests without access to the asset register. The warehouse cannot
  issue a request it raised itself before someone else approves it.
  Verified: backend 1896, locales 110, lint 0 errors, tsc, seed twice;
  browser UAT 6/6 Valid on 2026-12-01, where borrowing errors were made to
  follow the UI language (M06-1-F1). PR #222.

- ERP-0263 user guide site removed (2026-12-04, implemented): the
  `apps/user-guide` documentation site and its books (NM-8a..8f) are
  deleted by Dafrin's decision; the content remains in the git history and
  the format of the handover guides is open again.

- ERP-0266 B-37 print pages (2026-12-04, **in progress**, branch
  `feat/erp-0266-b37-cetak-dokumen`): receipts (kuitansi), sales orders,
  goods receipts, purchase returns and sales returns can be printed or saved
  as PDF with the letterhead. Code done, manual browser UAT pending.

- ERP-0265 B-51 menu clean-up per role (2026-12-04, **done**,
  branch `feat/erp-0265-b51-rapikan-menu`): each role sees only the menu of
  its job (no "coming soon" Templates, project budgets only with project
  costs, owner-only document settings and API keys, no SO/PO menu for the
  warehouse); technicians and employed freelancers are sent to the employee
  portal. PR #282; manual browser UAT Valid.

- ERP-0333 dynamic website products (2026-12-12, **implemented, UAT
  pending**, branch `feat/erp-0333-website-products`): the ERP's Website
  Listing card holds the product page content (introduction, features,
  specification table, datasheet PDF) and the "Unggulan" flag; product
  categories get an icon and an image; the landing product page, related
  products, home featured products and categories, catalog chips/filters,
  cart, checkout and RFQ read the ERP. Ratings are gone; compare and tiered
  pricing say "coming soon". Web-admin marks every field shown on the website.

- ERP-0332 seeder with per-person accounts only (2026-12-09, **implemented,
  UAT pending**, branch `fix/erp-0331-stock-units-and-quantities`): the
  per-role `<role>.seed@entragate.local` accounts are gone; Agus MD is dropped
  (an investor, not a member); Jamil is added as project and operations
  manager; Bilal also holds purchasing (K2c revised 2026-12-11). The
  warehouse PIC demo and the audit demo point at Bilal; base HR
  employees are Aqim and Jamil.

- ERP-0264 Aqim as application admin in the seeder (2026-12-04, **done**,
  branch `chore/erp-0264-aqim-app-admin`): the seeded owner account
  `aqim_seed` also gets the application role `admin`, as the seeder design
  already said, so it can open the user, session and warehouse admin screens.

- ERP-0254 B-50 project task due date (2026-12-02, **done**, branch
  `feat/erp-0254-b50-tenggat-tugas`): project managers set a due date on
  project tasks, and the assignee gets the "due tomorrow" reminder.

- ERP-0253 NM-8f user guide book "Proyek & Teknisi" (2026-12-02, **done**,
  branch `feat/user-guide-proyek`): how a project runs from deal to
  tasks, evidence, costs, BAST, warranty and technician check-in.

- ERP-0252 NM-8e user guide book "Penjualan & Admin kantor" (2026-12-02,
  **done**, branch `feat/user-guide-penjualan`): from lead and quotation to
  sales order, delivery, invoice and payment (with PPh 23 withholding),
  returns and service tickets.

- ERP-0251 NM-8d user guide book "SDM" (2026-12-02, **done**, branch
  `feat/user-guide-sdm`): how HR runs employees, schedules, attendance,
  leave and overtime, work reports, payroll with owner approval, and
  freelance wages.

- ERP-0250 PH-PINJAM follow-up (2026-12-02, **done**, branch
  `fix/erp-0250-pinjam-tindak-lanjut`): the borrowing list shows the
  hand-over button only to the owner, the new-borrowing form picks the
  employee or customer by name, guest ID documents and the extend note are
  in the user's language.

- ERP-0249 NM-8c user guide book "Pengadaan & Gudang" (2026-12-02,
  **done**, branch `feat/user-guide-pengadaan-gudang`): how to buy from
  suppliers (PR, PO, receipt, return), keep stock right (movements,
  adjustments) and lend equipment, with who approves what.

- ERP-0248 NM-8b user guide book "Portal karyawan" (2026-12-02, **done**,
  branch `feat/user-guide-portal-karyawan`): how to use every employee
  portal menu, for office staff, field technicians and freelancers, with
  screenshots.

- ERP-0247 NM-8a user guide site (2026-12-02, **done**, branch
  `feat/user-guide-starlight`): a searchable Indonesian guide site
  (`apps/user-guide`) with one book per role; book 0 "Mulai di sini"
  is written, the other books list their planned chapters.

- ERP-0246 M09-19 travel costs (2026-12-02, implemented, merged in PR #255;
  browser UAT all Valid 2026-12-03): the owner sets the daily meal
  allowance in and out of town and a cost limit per travel category in
  Settings → Travel. In the employee portal a technician settles a paid-out
  advance, or claims travel costs paid out of pocket, line by line with a
  receipt photo; a line over its limit needs a reason and is flagged for the
  owner. Approval turns every line into a project cost of that person.
  Verified by tests and real services on a throwaway database; settings,
  portal travel claim with receipt and reason, owner approval and the
  project cost per person checked in the browser on 2026-12-03.

- ERP-0257 M10-9 Coretax bukti potong per bill (2026-12-02, **in progress**,
  merged in PR #268; browser UAT 2026-12-03 Valid except Bella's gates): the bukti potong XML follows
  the DJP BPPU template; a supplier payment with PPh 23 creates one bukti
  potong per bill with the DPP without VAT, the supplier NPWP and the bill as
  reference document; withholdings entered by hand can carry a reference
  document; Coretax amounts are whole rupiah. Verified by tests; still open:
  Bella's test import in Coretax and the recap columns (D12). Migrate + seed
  twice and the browser look were done 2026-12-03 (fixes M10-9-F3, F4).

- ERP-0258 M09-17 + M10-13 PPh 23 withheld by customers (2026-12-03,
  implemented, merged via PR #270 into #268; browser UAT all Valid
  2026-12-03): when a customer withholds PPh 23 from our service invoice
  (tax on our income, not employee PPh 21), the receipt now also records the
  customer's bukti potong in Tax as our tax credit (PPh 23 Dibayar Dimuka
  1-1820). Withholding gets a direction filter ("We withheld" / "Withheld by
  customers") and a customer column; customer rows never go to Coretax, are
  never marked paid and keep the receipt's amount. Verified by tests, migrate
  + seed twice on the local dev database and a browser look on 2026-12-03.

- ERP-0259 M10-11 owed / paid / remaining per tax period (2026-12-03,
  implemented, merged via PR #271 into #268; browser UAT all Valid
  2026-12-03): the tax recap shows owed, paid and remaining for every tax of a
  month with a payment badge. Paying tax now means choosing the month and the
  verified tax record; the right liability account follows from the tax. When
  a month is fully paid, our withholdings of that tax and month become Paid.
  A deposit can be cancelled with a reason, which reverses its cash movement.
  Verified by tests, migrate + seed twice on the local dev database and a
  browser look on 2026-12-03.

- ERP-0245 M10-2 draft tax record recomputed (2026-12-01, implemented, merged
  in PR #253; browser UAT all Valid 2026-12-03): changing the taxable base of a
  draft tax record recalculates the tax as base × the rate in force on the
  first day of the period (Rp 12.000.000 at PPN 11% → Rp 1.320.000); a typed
  tax amount is no longer accepted, also when creating a record. The edit
  dialog shows the calculated tax. Verified by tests and a throwaway
  database; the dialog and its help texts (id/en) checked in the browser on
  2026-12-03.

- ERP-0244 M10-3 automatic bupot period (2026-12-01, implemented, merged in PR
  #254; browser UAT all Valid 2026-12-03): a withholding entered on screen gets
  its reporting month from the transaction date (Asia/Jakarta), so it lands in
  that month's Coretax export; finance can correct the month by hand. Tests,
  seed twice and the export filter verified; the form, edit dialog, bupot XML
  per month and help texts (id/en) checked in the browser on 2026-12-03.

- ERP-0243 B-35 project task notifications (2026-12-01, **done**, branch
  `feat/erp-0243-b35-notifikasi-tugas`): the assignee of a project task gets
  "Tugas baru" in the bell and the employee portal, and a "Tenggat besok"
  reminder the morning before the due date.

- ERP-0242 PH-PINJAM asset borrowing page (2026-12-01, **done**, branch
  `feat/erp-0242-ph-pinjam`): units are handed over only after approval
  (the owner may hand over directly), people, units and warehouses show by
  name, returns record condition and note, all-lost closes the borrowing,
  and late borrowings carry a badge.


- ERP-0241 fixed assets after disposal (2026-12-01, **done**, branch
  `fix/erp-0241-fixed-asset-disposed-history`): a disposed book stays in
  Finance → Fixed assets as history (Disposed badge) instead of making the
  whole list and fiscal report 404; the fiscal report counts it up to its
  disposal year (decision OD10).

- ERP-0240 PH-IMPOR asset import (2026-12-01, **done**, branch
  `feat/erp-0240-ph-impor-assets`): the asset register is imported from an
  Excel template, all rows or none, with each wrong row named; assets with a
  cost are capitalized by the monthly depreciation run.

- ERP-0239 PH-IMPOR finance opening imports (2026-12-01, **done**, branch
  `feat/erp-0239-ph-impor-finance`): the chart of accounts and the opening
  balance per account are imported from an Excel template, all rows or none,
  with each wrong row named; the AR/AP opening template is Excel too. Asset
  import follows in a second PR.

- ERP-0238 PH-LAPHARIAN daily report card (2026-12-01, **done**, branch
  `feat/erp-0238-ph-lapharian`): the portal home shows whether today's
  daily report is filed (and when), with a button to fill it, and the missed
  days that can still be caught up.

- ERP-0237 PK-10 portal menu per employee (2026-12-01, **done**, branch
  `feat/erp-0237-pk-10-portal-menu`): freelancers see no leave, overtime,
  schedule or payslips but their wage recap; the advance menu appears only
  with project work or an open advance; the home "Today" card shows leave,
  the field project with its site check-in, or the office check-in.

- ERP-0236 PK-9 site visits (2026-12-01, **done**, branch
  `feat/erp-0236-pk-9-site-visits`): the owner and HR open HR → Site
  visits to see every check-in at a project site (today by default, or a
  date range, per project or person) with the selfie, the distance against
  the radius and a map link. An embedded map (Leaflet) is planned next.

- ERP-0235 PH-PORTAL employee portal (2026-12-01, **done**, branch
  `feat/erp-0235-ph-portal`): employees ask for a cash advance in the
  portal and can withdraw it until the owner approves; project workers see
  their own site visits; the portal has a forgot-password page; checking in
  or out away from the site is refused with the distance and the limit.

- ERP-0234 PH-UNDANG closed (2026-12-01, **done**, branch
  `fix/erp-0234-ph-undang-sheet-errors`): uploading an invitation sheet
  works in the browser and each refused row is explained in Indonesian.

- ERP-0233 M12-14 closed (2026-12-01, **done**, branch
  `fix/erp-0233-m12-14-uat-close`): pages no longer tell an owner "no
  permission" after a few quick page loads (the permission checks were
  caught by the sign-in protection limit); the audit log shows role changes
  with role names; changing roles from the Users page is fully tested.

- ERP-0232 M12-SISA remaining M12 fixes (2026-12-01, **done**, branch
  `feat/erp-0232-m12-sisa`): the Audit Log covers every module (all 115
  actions labelled and searchable, target types and details readable) and
  its dates are Jakarta days; a wrong username at sign-in is answered in
  Indonesian; the invitation claim page no longer suggests hyphens in a
  username.

- ERP-0231 M09-18 freelance wage payment (2026-12-01, implemented, merged
  in PR #238; browser UAT 2026-12-01): Finance pays a freelancer
  from the freelance pay recap in one click. A daily freelancer is paid for
  every valid day not paid yet (a day with two projects is split evenly), a
  lump-sum freelancer per job of one project. The wage is booked as a
  project cost (category "Freelance wages"), the payment is executed from the
  chosen cash/bank account, and the recap marks the days paid so none is
  paid twice. A wrong wage is voided with a reason: the money, the journal
  and the project cost are reversed. The freelancer sees the wage and its
  status in the employee portal (Rekap upah). Verified: backend 1972,
  web-admin 269, locales 110, lint 0 errors, tsc, `validate-dbml` OK, seed
  twice and the UAT scenario on a throwaway database; browser UAT on
  2026-12-01 for every step except the employee portal view; accounts 5-1500/2-1610 to be confirmed by Bella.
- ERP-0230 M09-16 cancel a cash/bank movement (2026-12-01, implemented,
  merged in PR #237; browser UAT all Valid 2026-12-01): Finance and the owner
  cancel a wrong manual cash/bank movement with a reason of 10-500
  characters. The movement shows Cancelled, its journal is mirrored, the
  account balance returns, and the audit log records it. A wrong fund
  transfer is cancelled as one pair (both legs, both balances, one journal
  reversal). Movements created by
  a payment, receipt, gateway settlement, bank reconciliation or tax/payroll
  payment are refused and pointed to that document; reconciled movements,
  inactive accounts and cancellations that would make the balance negative
  are refused too; the journal screen can no longer reverse a cash/bank
  journal on its own. Cash/bank API routes moved to `/finance/cash-banks/*`.
  Verified: backend 1970, web-admin 269, locales 110, lint 0 errors, tsc,
  `validate-dbml` OK, migrate + seed twice on a throwaway database; browser
  UAT 8/8 Valid on 2026-12-01, where the movement table's Code column was
  fixed to show the movement code (M09-16-F1). PR #237.

- ERP-0229 M09-15 fund transfer between cash/bank accounts (2026-12-01,
  implemented, merged in PR #236; browser UAT all Valid 2026-12-01): Finance →
  Cash & Bank → Transfer funds moves money between two cash/bank accounts
  (cash deposit, cash withdrawal, petty-cash top-up). One journal entry and a
  movement on each account are posted together. Both movements carry the same
  description and a Transfer badge, and the movement table now shows the
  account. Same account, accounts on the same GL account, or an amount above
  the source balance are refused. Verified: `finance-flows.test.ts` 17,
  backend 1971, web-admin 269, locales 110, lint 0 errors, tsc,
  `validate-dbml` OK, seed twice on a throwaway database; browser UAT 4/4
  Valid on 2026-12-01. PR #236.

- ERP-0228 M06-14 one depreciation path (2026-12-01, implemented, merged in
  PR #235; browser UAT all Valid 2026-12-01): depreciation is
  recorded only by Finance → Fixed assets → Run depreciation, which posts the
  journal. The manual entry and the Assets → Depreciation page and menu are
  gone. The run covers every asset in the register, capitalizes assets that
  are not on the books yet, takes old entries without a journal into its
  journal, and lists every asset it could not depreciate with the reason. The
  asset detail shows the history read only, with a link to Finance. Verified:
  backend 1960, web-admin 269, locales 110, lint 0 errors, tsc,
  `validate-dbml` OK, seed twice and a November run on a throwaway database;
  browser UAT 5/5 Valid on 2026-12-01.

- ERP-0227 M06-6 borrowed assets cannot be deactivated or disposed of
  (2026-12-01, implemented, merged in PR #233; browser UAT all Valid
  2026-12-01): deactivating or requesting the
  disposal of an asset that is out on a borrowing is refused with "the asset
  is currently borrowed"; if the asset is borrowed after a disposal was
  requested, approving or executing it cancels the disposal automatically,
  says so, and records it in the audit log. The deactivate and disposal
  dialogs state the rule up front. Verified: backend 1955, web-admin 264,
  locales 110, lint 0 errors, tsc, `validate-dbml` OK; browser UAT 4/4
  Valid on 2026-12-01, where asset errors were made to follow the UI language
  (M06-6-F1).

- ERP-0224 M12-16 exports and letterhead PDFs (2026-12-01, **done**, branch
  `feat/erp-0224-m12-16-exports`): the CSV buttons on Financial Reports
  work again (they called a path that did not exist); each statement can be
  downloaded as a PDF with the company letterhead; the owner exports the
  audit log and finance exports open receivables per invoice as Excel; every
  export and report download is written to the audit log.

- ERP-0223 PH-MASUK sign-in without Google (2026-12-01, **done**, branch
  `feat/erp-0223-ph-masuk`): the sign-in pages of the ERP and the employee
  portal offer email/username and password only. A deactivated account is
  told to contact the owner; someone whose invitation is not claimed yet is
  told to finish it from the invitation email (shown as soon as the email is
  typed, since such an account has no password yet). Customer portal Google
  sign-in is unchanged.

- ERP-0221 P7-7 server ready for use and sign-in limit (2026-11-30, **done
  for dev**, branch `feat/p7-7-server-siap-pakai`): the backend image prints
  PDFs with its own Chromium; Docker deploys finally pass the email settings
  the backend reads (`MAIL_SMTP_*`), S3-compatible storage and the scheduler;
  the local compose runs RustFS and Mailpit; sign-in is limited to 10 tries
  per 5 minutes per IP with a translated message. Daily report reminders no
  longer fail on a colon in the notification job id. Production server, SMTP
  and backup wait for the owner.
- ERP-0216 L-12-D opening data imports (2026-11-30, verified): customer
  companies, suppliers, products, opening stock (as a draft adjustment for
  approval) and employees (without a login, invited later) are imported from
  Excel templates, all rows or none with errors per row; NPWP is unique per
  customer and supplier company. UAT `uat/L-12-D.md` 7/7 Valid.
- ERP-0215 M09-8 write-off straight to expense (2026-11-30, implemented,
  merged in PR #216; UAT all Valid): an approved receivable write-off
  now debits Bad-debt expense (6-2600) through the new posting role
  `bad_debt_expense` instead of the allowance (1-1390), so the loss shows in
  the profit and loss of the write-off period (OB10). The seeder adds the
  default rule; the posting-rule form explains the role. Verified: backend
  1871, web-admin 250, locales 110, lint 0 errors, tsc; seed twice; browser
  UAT `uat/M09-8.md` all Valid. Not merged.

- ERP-0214 M09-4 prepare and reopen a period (2026-11-30, implemented,
  merged in PR #215; UAT all Valid): Owner and Finance prepare a month on
  Period Closing; only the owner reopens a closed or locked period, through a
  dialog that requires a reason (5–500 characters). The reopen and its
  `accounting_period.reopened` audit row (with the reason) are written in one
  transaction. The owner now opens the Audit Log (OA8, M09-4-F1); the pre-close
checklist labels follow the UI language (M09-4-F2). Help texts on
  the page, status legend and tooltips, and both dialogs; seeder adds October
  2026 locked and November 2026 open. Verified: backend 1870, web-admin 250,
  locales 110, lint 0 errors, tsc, `validate-dbml` OK; browser UAT
  `uat/M09-4.md` all Valid. Not merged.

- ERP-0213 M09-3 supplier payment screen (2026-11-30, implemented, merged in
  PR #214; UAT all Valid): from Payables, "Pay supplier" drafts one
  payment that settles several recorded bills of one supplier (amount per bill,
  at most the open balance), from a cash/bank account, with optional PPh
  withheld (suggested rate x DPP allocated, editable); the supplier payments
  table shows supplier, PPh and net paid. Every payment transition is audited
  (`payment.created/submitted/approved/executed/voided`, self-approval marked).
  Verified: backend 1863, web-admin 250, locales 110, lint 0 errors, tsc,
  `validate-dbml` OK; browser UAT `uat/M09-3.md` all Valid on a throwaway
  database (two bills paid, journals AP D 3,052,500 / bank C 2,997,500 / PPh 23
  C 55,000). Not merged.

- ERP-0170 opening-balance row dialog (2026-11-27): the inline add-row form on
  `/finance/opening-balances` moved to `opening-balance-row-dialog.tsx`; the
  button sits in the rows card header via the new `action` slot on
  `DataTableCard`. Account list limited to active + postable accounts; Save needs
  an account and a non-zero debit or credit. `OpeningSubledgerCard` now owns its
  own as-of date picker. Verified in the browser (row added then deleted).

- ERP-0167 `accounting_period:create` (2026-11-26) granted to `owner` and `accountant`: the statement lacked the action, so `POST /finance/periods` answered 403 to every role and a fresh environment could never open a month, which blocks every goods receipt ("Accounting period not found"). The closing page hides "Create period" without the grant. Verified live (owner opens 2026-11 through the API).
- ERP-0169 cash/bank movement dialog (2026-11-27): the inline movement form moved to `cash-bank-movement-dialog.tsx`; "New movement" now lives in its own `Card` titled "Movements" with
`CardAction` for the button and `CardContent` for the table / empty / error
state. The accounts table is its own card: "New cash/bank account" in the
header action, its own pagination inside the card, and Pay tax / Pay salaries /
Record gateway settlement as an icon CTA bar (wider buttons, horizontal gap,
no wrapper border/padding) outside the card. Movements pagination uses a
component `useState` page (router `validateSearch` removed), not the URL.
Validation, toast and cache invalidation unchanged. Implemented; browser: dialog renders with all six fields and Save gating. Known pre-existing gap: the `finance` role can create movements but cannot read the COA (`GET /finance/ledger/accounts` 403), so the counterpart picker is empty for that role; no end-to-end post verified.

### in-progress (Stage 1 - F1..F9, commits 7a44dbd..<f9>; backlog mismatch, see note)
- Ledger core: `accounting` pg-schema (COA, journal entries/lines, periods,
  opening balances), posting engine with single tx-aware `post` gateway,
  append-only reversals, document-sequence codes, idempotency keys,
  open-period gate, close/lock/reopen (audited, owner-only). Evidence:
  backend tests (686 pass), migration applied to dev.
- Cash & bank: finance.cash_bank_accounts/transactions with GL links
  (required at first movement) and per-movement JE posting.
- Receivables/payables: sales invoices post AR through the finance mirror
  sub-ledger (`accounting.ar_open_items` / `ap_open_items`), finance.payments
  workflow draft→submitted→approved→executed with allocations, void +
  void-executed append-only reversal, finance.supplier_bills
  draft→approved→partially_paid→paid. AR/AP aging computed on demand.
- Reports: P&L, balance sheet, cash flow computed on demand from posted
  journal lines (never stored snapshots); bank reconciliation workflow
  draft→in_progress→reconciled→closed with exact statement=book gate.
- Month-end close: advisory pre-close checklist; period transitions.
- Web-admin UI: 9 finance routes + finance-api typed client (F8).
- Expense claims (ERP-0013, 2026-11-23, branch
  `feat/erp0013-expense-claims`): `finance.expense_claims(+items)` built,
  `/finance/expenses*` backend + web-admin (list, create/edit dialog, detail
  page), approval posts the accrual journal (idempotent `expense_claim:<id>`,
  DR expense per `category_code` / DR input tax / CR claims payable `2-1200`),
  new `expense_claim:*` permission. Evidence: 9 unit tests, migration
  `20261123150453_erp0013_expense_claims`, `validate-dbml.ts` OK, `progress.md`
  2026-11-23. Open: disposable-DB apply (Docker down) + browser check.
- Backlog mismatch resolved 2026-11-25: ERP-0010 moved to `implemented`
  (grill Q19); ERP-0011/0012 were already `implemented`.
- COA and cash/bank UX + default seed (ERP-0123..ERP-0125, 2026-11-25):
  `/finance/accounts` rebuilt on the `/procurement/suppliers` pattern (URL-backed
  search/type/status/postable filters, create/edit dialog, row actions, count)
  with a backend `search` (ilike code/name) + `isPostable` list filter;
  `/finance/cash-bank` gained a create/edit dialog carrying the invoice bank
  details (number, holder, usage, primary — one primary per usage enforced in
  the service) and the list now returns `glAccountId` (left join
  `bank_account_links`), so invoice printing finally sees form-entered accounts;
  `chart-of-accounts.seeder.ts` seeds 22 Indonesian accounts (every
  `constants/ar-posting.ts` code marked `isSystem`) and `finance.seeder.ts`
  links the seeded cash/bank accounts to `1-1000`/`1-1100`/`1-1200`. Evidence:
  backend 1453 pass, web-admin 209, locales 106, lint 0 errors,
  `validate-dbml.ts` OK; no schema change. Open: the seeder was not run against
  a database in this environment (no `POSTGRES_URL`), and there is no browser
  walk-through.

- GL foundation, Phase A of ADR-0030 (ERP-0126..0130, ERP-0132..0134,
  2026-11-25): `finance.posting_rules` + `PostingService.postBusinessEvent`
  (most specific rule wins; the hard-coded posting codes became 25 seeded `*`
  rules), `finance.cost_centers` (validated on journal lines),
  `journal_lines.product_id`, manual journals draft -> submitted ->
  approved/posted with maker-checker, reversal with mandatory reason that lands
  in the next open period when the original is closed, soft close (adjusting
  entries only) vs hard lock behind a no-pending-journal gate, CoA locking,
  IDR checks, trial balance + general ledger, audit trail; full 94-account
  `X-XXXX` CoA seed. Fixed: reports summed `posted` only, so a reversal negated
  the original instead of cancelling it. Evidence: migration
  `20261124201506_erp0127_finance_gl_foundation` applied to a local scratch DB,
  seed twice (second run 0 inserts), DB smoke 15/15, 19 new unit tests,
  backend 1472 / web-admin 209 / locales 106 pass, lint 0 errors,
  `validate-dbml.ts` OK. Open: browser walk-through; ADR-0030 owner approval.

- AR postings, Phase B (ERP-0135, 2026-11-25): invoices post through posting
  rules (DP to customer advances, revenue per product category, settlement
  releases the DP, service-period lines to deferred revenue with a monthly
  amortisation run and a lock gate), credit memos (apply/void) and
  maker-checker write-offs on the invoice page, `written_off` statuses.
  Evidence: migration `20261124212044_erp0135_ar_postings` on a local scratch
  DB, DB smoke 11/11, 9 unit tests, backend 1481 pass. Open: line-item invoice
  editor (service periods are API-only), credit allocation/refund.

- GR/IR and COGS, Phase B (ERP-0136/0137, 2026-11-25): goods receipts post
  Dr inventory / Cr GR/IR, bills clear GR/IR with purchase price variance,
  purchase returns reverse it, delivery notes post COGS (project COGS for a
  project order), sales returns reverse COGS, stock adjustments post against
  inventory variance. Evidence: migration `20261124214438_erp0136_grir_cogs`,
  DB smoke 7/7, PPV unit test. Open: PO-to-bill not run end to end on a
  database, supplier credit note, GR/IR aging warning.

- Receipts and gateway settlement, Phase B (ERP-0139, 2026-11-25): kuitansi
  (manual and online) now post to the GL and the AR open item (they did not
  before), credit memos survive later receipts, and gateway payouts are
  recorded as net to bank + fee against gateway clearing. Evidence: migration
  `20261125001655_erp0139_receipts_gateway`, DB smoke 8/8, 7 unit tests.
  Open: settlement-report import, refunds.

- Project postings, Phase B (ERP-0141, 2026-11-25): invoices carry the
  order's project and tag their revenue lines; manual project costs post to
  project COGS against claims payable or cash (by payment source) and their
  void reverses the journal; the cost form asks who paid and warns about a
  duplicate reference. Evidence: migration
  `20261125002439_erp0141_project_postings`, unit tests, DB smoke 3/3.

- Tax postings, Phase B (ERP-0140, 2026-11-25): PPh withheld at supplier
  payment (AP settled in full, bank pays the net, Utang PPh by tax code);
  monthly PPN settlement to Utang PPN / PPN lebih bayar; tax payments from
  cash/bank; Coretax e-Faktur and bukti-potong XML downloads (format
  unverified until a test import). Evidence: migration
  `20261125011648_erp0140_tax_postings`, unit tests, DB smoke 7/7.

- Opening receivables and payables, Phase B (ERP-0142, 2026-11-25): the open
  customer invoices and supplier bills at cutover are imported as CSV on the
  opening-balance page; the batch posts only when each ledger equals its
  control account, and posting creates the open items (supplier bills ready
  to pay). Stock and fixed-asset opening detail are not covered yet.
  Evidence: migration `20261125021519_erp0142_opening_subledger`, unit tests,
  DB smoke 12/12.

- Bank statement import, Phase C (ERP-0143, 2026-11-25): each bank account
  keeps its CSV layout; a statement imports into the reconciliation, lines
  match book movements automatically (amount, direction, +-3 days,
  reference), leftover lines such as bank fees are booked from the line, and
  reconciling checks the statement balance against the book balance on the
  statement date. Evidence: migration `20261125051738_erp0143_bank_statement`,
  unit tests, DB smoke 8/8.

- Employee advances and settlements, Phase C (ERP-0144, 2026-11-25): staff
  request advances, a manager approves, finance disburses through a payment;
  the employee accounts for it with expense lines that finance verifies and a
  manager approves; any excess is paid out and unused cash is received back.
  Approved expense claims are paid the same way. All on the expenses page.
  Evidence: migration `20261125053043_erp0144_employee_advances`, unit tests,
  DB smoke 8/8.

- Fixed assets in the ledger, Phase C (ERP-0145, 2026-11-25): finance
  capitalizes inventory assets, runs monthly depreciation into the ledger,
  disposals post their gain or loss, and a fiscal report compares tax
  depreciation per group with the books. Evidence: migrations
  `20261125054928_erp0145_fixed_asset_books`,
  `20261125055729_erp0145_item_kind_discriminator`, unit tests, DB smoke.

- Project budgets, Phase C (ERP-0146, 2026-11-25): a versioned budget per
  project, account and month; actual costs and open purchase orders count
  against it; purchase-order approval, project claims and project costs are
  checked (warn by default, block when set); budget vs actual on its own
  page. Evidence: migration `20261125060448_erp0146_project_budgets`, unit
  tests, DB smoke 7/7.

- Cost accounting reports, Phase C (ERP-0147, 2026-11-25): project job
  costing with margin and budget, and a P&L per cost centre, on the reports
  page. The P&L and balance sheet now subtract contra accounts (sales
  returns, accumulated depreciation) instead of adding them.

- Statements, Phase D (ERP-0148, 2026-11-25): cash flow by the direct method
  tied to the cash balance, the indirect reconciliation and the statement of
  changes in equity, each with a comparative column.

- Cash forecast, Phase D (ERP-0149, 2026-11-25): 13 weeks ahead from today's
  cash with receivables and payables by due date, payroll and its taxes,
  and manual lines; licence renewals due are listed. Evidence: migration
  `20261125130528_erp0149_cash_forecast`, unit tests, DB smoke 6/6.

- Profitability, Phase D (ERP-0150, 2026-11-25): revenue, cost and margin by
  business line, project, customer or product; what cannot be attributed is
  shown separately so the total always equals the P&L.

- Financial ratios, Phase D (ERP-0151, 2026-11-25): liquidity,
  profitability, leverage and efficiency ratios for a range on the reports
  page.

- Management pack, Phase D (ERP-0152, 2026-11-25): one monthly pack with
  the statements, ratios, profitability and project budget vs actual; Excel
  download, print to PDF, archived with the month-end close.

- Closed-period profit for profit sharing, Phase D (ERP-0153, 2026-11-25):
  finance gives a final profit before and after tax for locked months only,
  ready for a future profit-sharing module.

### planned (ADR-0030 Phases B-D, accepted by the owner 2026-11-25)
- ERP-0131 year-end close to retained earnings (still planned). Phases B, C
  and D (ERP-0148..0153) are implemented; open gaps: stock/asset opening
  detail and capitalization from goods receipts.

### planned (Stage 2)
- Payroll + gateway postings (Stage 2) - T20, T22 (now ERP-0138 / ERP-0139). Evidence: none.
- Final COA list confirmed by finance/owner. The default seed is the 94-account
  `X-XXXX` hierarchy (ERP-0127); accounts are remapped through posting rules,
  not code changes, so the confirmation no longer needs a deploy.

## M10 Tax

### in-progress
- PPh 21 tables, ERP-0138 part 1 (2026-11-25): PTKP and Pasal 17 seeded,
  the TER table imported by finance as CSV at `/finance/tax/pph21` (never
  seeded), the PPh 21 engine, optional employee NPWP / PTKP / BPJS numbers,
  and company-wide PPh 21 / BPJS switches in the payroll settings. Evidence:
  migration `20261125014130_erp0138_pph21_tables`, unit tests, DB smoke 10/10.
- Payroll PPh 21 and BPJS, ERP-0138 part 2 (2026-11-25): salary records
  calculate PPh 21 (TER monthly, annual Pasal 17 in the last tax month) and
  BPJS when switched on; approval posts the payroll journal; salaries and
  BPJS are paid from the cash/bank page; BP21 XML from an approved month
  (format unverified, no annual slip). Evidence: migration
  `20261125015720_erp0138_payroll_statutory`, unit tests, DB smoke 9/9.
- ERP-0016 Phases 1–3: backend (tax rate master, period working papers
  draft → verified → filed, corrections, withholding, recap), web-admin UI
  at `/finance/tax/*` (recap with CSV/XLSX export, types, records, corrections,
  withholding), `GET /tax/export.csv`, and `GET /tax/export.xlsx` via
  `exceljs` 4.4.0 (write-only; advisory note in the plan doc). Evidence:
  migration `20261106173111_erp0016_tax_slice1` applied to dev; backend tests
  632/632 (incl. 11 service + 80 authorization + 3 xlsx); web-admin build
  green; locales en + id parity/dead-key green. Not yet: real rates
  (placeholders only, D18).
- ERP-0257 M10-9 gate before filing (2026-12-02): Coretax Bupot XML after
  the DJP BPPU template, one bukti potong per supplier bill (DPP without VAT,
  supplier NPWP, reference document), whole-rupiah XML amounts (D14). Open:
  test import in Coretax by Bella, D12 recap columns.

### done
- ERP-0258 M09-17 + M10-13 PPh 23 withheld by customers (2026-12-03): the
  customer's bukti potong from a receipt is a `withheld_from_us` withholding
  row (our tax credit, 1-1820), filterable by direction, out of the Coretax
  export. Merged (#270 via #268); browser UAT and seed twice Valid 2026-12-03.
- ERP-0259 M10-11 owed / paid / remaining (2026-12-03): the tax recap shows
  per period and tax what is owed, paid and remaining; finance pays one
  verified period recap from Cash & Bank or the recap (deposits in
  `tax.tax_payments`, liability from the tax kind), a settled period marks our
  withholdings Paid, and a deposit can be cancelled with its cash movement.
  Merged (#271 via #268); browser UAT and seed twice Valid 2026-12-03.

### blocked
- Final tax rates and rounding rule — finance gate (D14, D18). Placeholders
  seeded until confirmed. Decided 2026-11-27 (T-5): finance enters the rates
  in the tax master, tax rounds to whole rupiah per document (applied to the
  Coretax XML by ERP-0257). Still blocked: D12 recap columns (Bella).

## M11 Bonuses and Investors

### done
- ERP-0256 investor portal without device verification (2026-12-02,
  **verified**): investors sign in with a password only (IV-9's device code,
  the `trusted_devices` table and the device list are gone); Profil is opened
  from the header menu, not the side nav, on a page laid out like web-admin's
  profile (photo, account, contact data, password); fixes from the M11
  browser UAT (refused sign-in message, next-step hint, invitation status,
  login image, document settings entry). Evidence: progress 2026-12-02
  (ERP-0256), `uat/ERP-0256.md` 7/7 Valid.

### in-progress
- ERP-0248 M11-4 investor schema (2026-12-02, **in progress**, branch
  `feat/erp-0248-m11-4-investor-schema`): ADR-0033 brings back an `investor`
  schema (10 tables, company-wide): investors, capital / loan / project-fund
  agreements, deposits and withdrawals that investors request from the portal
  and the owner approves, flat loan schedules, the global profit-sharing
  settings (monthly to yearly, one pool split by average daily capital, reserve
  and a minimum cash balance with the excess deferred), sharing periods and
  lines, project-fund settlements and published reports. Four proposed
  accounts (2-2200, 2-2300, 5-1600, 8-4000) and seven posting roles; demo
  investors Budi and Sari with real journals. Schema, seed and tests only:
  no screen or route yet (M11-5 to M11-7). Verified on a throwaway database
  (migrate, seed twice, CHECKs refuse bad rows).
- ERP-0254 M11-5/M11-6/M11-7 (2026-12-02, **in progress**, branch
  `feat/erp-0254-m11-investor-portal`, stacked on M11-4): investor register
  with initial capital and portal invitation, loans and project funds,
  deposit/withdrawal requests approved by the owner and paid by finance
  through the payment module, installment reminders; profit sharing per
  calendar period (settings, loss carried, reserve, pool by average daily
  capital, cash minimum with deferral, approve/publish/pay), project-fund
  settlements (provisional margin rule), minimal yearly reports; web-admin
  Keuangan → Investor pages and owner card; `apps/web-investor` portal on
  `@ims-erp/ui` with login like web-employee, emailed device code (IV-9),
  one-page dashboard, requests, reports, profile, PDF/Excel export, deploy
  files. Evidence: progress 2026-12-02 (ERP-0254) — tests 9/9 green, throwaway
  DB migrate + seed twice; browser UAT not run. Merged in PR #265; M11-5
  browser UAT all Valid 2026-12-03 (register, loan schedule, requests,
  installment payment, roles; the finance dashboard card no longer links the
  owner's request queue); M11-7 browser UAT all Valid 2026-12-03 (portal
  dashboard, profit-share breakdown, Excel and letterhead PDF); M11-6 browser
  steps 1 and 3 Valid (calculate, approve with journal, publish, pay), cash
  deferral and project-fund settlement screens still open.

### planned
- Data permissions beyond the investor portal — T30, ERP-0023. Evidence: none.

### blocked
- Project-fund margin rule confirmation (R-3) — the provisional rule
  (contract value − non-voided costs of a closed project) is built; needs the
  owner (IV-16) and Dafrin's review of `projectMargin`.

## M12 Reports and Access Rights

### implemented
- Authorization core — ERP-0002. Evidence:
  `packages/common/src/authorization/erp-permissions.ts`,
  `test/authorization/permission-matrix.test.ts`, `authorization.test.ts`;
  progress 2026-10-29 / 2026-11-01.
- Auth module + runtime verification — ERP-0003. Evidence: Better Auth in
  Elysia chain, `sessionGuard`/`erpGuard`; progress 2026-10-29 live HTTP
  verified.
- Report API: `GET /reports/profit-and-loss`, `/balance-sheet`, `/cash-flow` in
  `accounting/controllers/payment.controller.ts` over `report.service.ts`.
- Statement CSV exports — T30 (partial). `GET /reports/{profit-and-loss,
  balance-sheet,cash-flow}.csv` gated `financial_report:export`;
  `accounting/utils/report-csv.ts`, `test/unit/report-csv.test.ts`.
- Monthly report archive — T30 (partial). `accounting.report_archives`
  (migration `20261115090001_same_guardsmen`), `ReportArchiveService`,
  `GET|POST /reports/archives`, `/reports/monthly-archives` page,
  `test/unit/report-archive.service.test.ts`,
  `scripts/smoke-report-archives.ts` 11/11 live. Evidence: progress 2026-11-15
  "M12 T30".
- Reports UI: `/reports` renders `ReportsPage` (was a stub). Evidence: progress
  2026-11-15 "M12 T30".
- Single organization — ERP-0179, M12-2 (K12, 2026-11-28, implemented; UAT all Valid 2026-12-01):
  organization creation is closed (`OrganizationAlreadyExistsError` 409,
  `organization.singleOrganization`; plugin `allowUserToCreateOrganization`
  returns false), the web-admin sidebar and employee portal show a static
  identity card instead of a switcher, and the create button/dialog are gone.
  Profile, members and roles stay editable; schema, invitations and
  `organization_id` unchanged (ADR-0031). Evidence:
  `test/unit/organization-single.test.ts`; browser UAT
  `docs/adjustment/5-pengerjaan/uat/M12-2.md` open.
- Roles from the Users page — ERP-0180, M12-14 (KF-R1, 2026-11-28,
  implemented): `/admin/users` row action "Change roles" opens a multi-role
  dialog and calls `PATCH /admin/users/:userId/roles`, which writes through
  the `IOrganizationMemberRolePort` (role ladder + last-owner guard stay in
  `OrganizationService`) and audits `member.roleChanged`. The `/organizations*`
  pages were deleted: the profile lives at `/settings/organizations` (owner or
  app admin) and the dashboard gained a read-only organization identity card.
  Evidence: `test/unit/user-admin.service.test.ts`,
  `web-admin/test/unit/filter-nav.test.ts`, `test/build-crumbs.test.ts`;
  browser UAT `docs/adjustment/5-pengerjaan/uat/M12-14.md` open. KF-R2
  (2026-11-29, implemented): the HR employee edit form no longer overwrites
  extra roles — the single-role dropdown is gone; the roles show read-only
  and "Change roles" opens the same multi-role dialog (saved through
  `PATCH /organizations/:id/members/:memberId`), so above-tier roles are kept.
  The member is looked up by `GET /organizations/:id/members?userId=` (no
  100-member cap). Evidence: `test/unit/organization-member-roles.test.ts`
  (4 new tests); browser UAT steps 7-11 open.
- Invite without an organization, confirmations — ERP-0210, PH-UNDANG (OA12,
  OA13, K12, 2026-11-30, implemented, not merged): the invite dialog has no
  organization picker (every invitee joins the single organization and needs
  a role; bulk rows read `email, name, role`; a sheet's `organizationSlug` is
  ignored), the backend fills the single live organization when a request
  omits it (refused when there is not exactly one), and cancelling or
  deleting an invitation and deactivating a user each ask for confirmation.
  Evidence: `test/unit/invitation.service.test.ts` (18, 4 new); browser UAT
  `docs/adjustment/5-pengerjaan/uat/PH-UNDANG.md` round 1 found that only a
  platform admin could invite; ERP-0212 (2026-11-30, implemented, not merged)
  lets the organization owner open Users and manage invitations, fixes the
  500 on deactivate, keeps rejected bulk rows in the report and marks the
  name required. Round 2 Valid except the claim, file upload and `en` view.

### planned
- XLSX/PDF exports for statements (CSV only today) — T30.
- Browser walk-through of `/reports` and `/reports/monthly-archives`; no
  real-PG test exists for any module.
- Customer accounts + protected docs — T25, ERP-0022. Evidence: dbml
  `auth.portal_identities` only.
- Cross-account security UAT — T31. Evidence: none.

### implemented
- User domain: CRUD, status, soft delete, cache invariants — T02, ERP-0007.
  Evidence: `apps/backend/src/app/user`, `test/unit/user.service.test.ts`,
  `user-admin.service.test.ts`; progress 2026-10-30. Pending: e2e admin-session.
- Organizations + members + seeders (multi-org) — ERP-0026. Evidence:
  `apps/backend/src/app/organization`, UI `/organizations/*`; progress
  2026-10-31, 2026-11-02 live smoke. Pending: browser acceptance. Note:
  organizations = internal departments, consistent with v5.1 (ADR-0010).
- Organization-scoped invitations + one shared invite dialog — ERP-0039
  (2026-11-12). Org admins list/resend/cancel/delete their own pending
  invitations (`/organizations/:organizationId/invitations`, path org
  authoritative, out-of-scope → 404) without the app-admin-only
  `/admin/invitations`; `components/invite/invite-dialog.tsx` serves both
  `/admin/users` (org picker incl. explicit “no organization”; picker removed
  by ERP-0210, PH-UNDANG) and the organization Members tab; claim phone is E.164 (`libphonenumber-js`).
  Evidence: `apps/backend/src/app/organization/controllers/
  organization-invitation.controller.ts`,
  `test/unit/invitation.service.test.ts` (12),
  `apps/web-admin/test/unit/invite-parse.test.ts` (10), browser run in
  `progress.md` 2026-11-12. Pending: reviewer sign-off, PR.

## Backlog-only (no module)

### planned
- ERP-0001 Repo housekeeping.
- ERP-0008 Remaining master data (suppliers, catalog, COA, cash/bank,
  packages, investors) — company profile part implemented, see below.
- ERP-0025 Release preparation.
- ERP-0037 Nullable cross-module references (ADR-0014 schema flip).
- ERP-0045b Organization settings KV CRUD (`organization.settings`) — split out of
  ERP-0045, not built.

### in-progress
- ERP-0024 UAT, reconciliation, backup drill: UAT scripts for M02, M03, M04,
  M05, M07, M08 written (`docs/plan/uat/`, 2026-11-12), not yet run;
  reconciliation and backup drill not started.

### implemented
- ERP-0038 Port M02/M05/M07 onto main (ADR-0011): all six steps; on main
  through PR #58 → `merge/main-sync` → PR #68 (2026-11-09). Evidence:
  `progress.md` 2026-11-05/06, per-module entries above.
- ERP-0006 Address reference model + lookup API: `src/app/location`
  (`/locations/*`, cached), `location.seeder.ts`,
  `test/unit/location.service.test.ts`; built by programmer A.
- ERP-0009 Document numbering (company-wide series, settings page).
  Evidence: `apps/backend/src/app/organization`, `test/unit/numbering.service.test.ts`,
  `progress.md` 2026-11-05.
- ERP-0008 (part) Company profile + invoice bank accounts. Evidence:
  `test/unit/company-profile.service.test.ts`, `progress.md` 2026-11-05.
- ERP-0046 Dependabot bun config moved to the workspace root (`directory: "/"`)
  so the single root `bun.lock` is updated with the manifests. Evidence:
  `.github/dependabot.yml`, `progress.md` 2026-11-13. Not verified until a
  dependabot PR lands with `bun.lock` in its diff and green CI.
- ERP-0037 Port M02/M05/M07 onto main (ADR-0011): steps 1-2 implemented

### implemented
- ERP-0064 Dynamic company branding + login onboarding image (2026-11-17).
  `company.profiles.onboarding_object_key` (WebP via `storeDocumentImage`,
  S3/MinIO); `PUT/DELETE /company/profile/onboarding`; public
  `GET /company/branding` -> `{ name, onboardingUrl }` (no guard);
  `ICompanyService.getDisplayName()`; emails and the tax XLSX creator take
  `tradingName ?? legalName` over `APP_NAME` env (fallback `'ERP'`); the
  login page subtitle and hero image come from branding
  (`/hero.png` fallback). Upload fields live on an "Images" card on
  `/settings/company` (user request; supersedes the ERP-0045c logo
  placement on `/settings/documents`, which now holds the document settings
  only and gains an `open: true` nav leaf). Evidence: `progress.md`
  2026-11-17; backend 1133 tests, web-admin 119, locales 98; live HTTP +
  browser verified.
- ERP-0045c Settings section (2026-11-13). Sidebar `Settings` after
  Administration: Company, Code numbering, Document. `/settings/company`,
  `/settings/code-numbers`, `/settings/documents`; `/admin/company` and
  `/admin/code-numbers` redirect. Company form cut to identity + contact;
  `documentCode` relabelled "Company code"; Signatory, Bank accounts, Default
  terms, Warranty certificate and Logo/signature removed from the page; the logo
  moved to `/settings/documents` (the company signature image was dropped from
  that page the same day — signatures get their own module). `PUT
  /company/profile` is now a patch (`companyProfilePatchSchema`) so the removed
  fields keep their stored value.
  Evidence: `progress.md` 2026-11-13 ERP-0045c and the `/settings/documents`
  entry after it; backend 872 tests, web-admin 70, locales 86, build + lint
  clean. Verified in the browser: the form shows only identity + contact,
  "Company code" label, a tagline-only save keeps `signatoryName` and the bank
  account, both old `/admin/*` URLs redirect, `/settings/documents` has one logo
  field and no signature field, and the `document` settings card is empty until
  ERP-0048 writes its key.
- ERP-0045 Company settings KV CRUD (2026-11-13, `company.settings` only;
  `organization.settings` split into ERP-0045b). `GET /company/settings`,
  `PUT /company/settings/:group/:key`, permissions `company:read` /
  `company:update`, no delete route; service-side value check per `value_type`
  (string/number/boolean/json/date) plus the DB CHECK; single-statement upsert
  on the live `(setting_group, setting_key)` partial unique index.
  `is_secret` stays reserved (`false`): the API neither accepts nor returns it.
  UI `CompanySettingsCard` on `/admin/company`. Evidence: `progress.md`
  2026-11-13 ERP-0045; `test/unit/company.service.test.ts` 15 pass.
- ERP-0158 Document files named after the document (2026-11-25). Uploaded and
  generated files are stored as `<slug(title)>_<dd_mm_yyyy>_<HHmmss>.<ext>` in
  Jakarta time (`_2` on a same-second match, 80-char word-boundary slug, the
  uploader's own name discarded); the S3 key stays `<prefix>/<uuid>.<ext>` so a
  re-upload never overwrites. `attachGeneratedFile{,To}` return
  `{ id, fileName }`, the signed-PDF artifact is `<slug>_signed_<stamp>.pdf`, and
  the payslip ZIP is `slip_gaji_<periode>_<dd_mm_yyyy>.zip`. Every registry
  registration now carries a human title so the name means something
  (`Penawaran`, `Pesanan Penjualan`, `Surat Jalan`, `Faktur`, `Kuitansi`,
  `Retur Penjualan`, `Pesanan Pembelian`, `Penerimaan Barang`,
  `Retur Pembelian`, `BAST`, `Garansi`, `Kontrak Lisensi`, `Tiket Servis` + the
  counterparty / project code). Evidence: `progress.md` 2026-11-25 ERP-0158
  (browser-checked upload name + download `content-disposition`); backend 1464
  pass. Gaps: existing rows are not backfilled, the payslip ZIP header and the
  three Chromium render paths are unit-tested only.
- ERP-0157 Document registry as a card grid + full-page viewer (2026-11-25).
  `/documents/files` lists registry rows as cards whose image is the first page
  of the newest live file (client-rendered by `pdfjs-dist`, viewport-lazy,
  session-cached) or a document icon; `GET /documents` rows carry
  `preview {fileId,fileName,mimeType,url}` from one file query per page and the
  preview writes no access-trail row. `/documents/files/$documentId` is the
  viewer: continuous lazily drawn page stack at fit-width, file switcher,
  download/print/void/details toolbar, and a Details sheet holding the overview,
  files, share links, signatures and access trail. Print draws every page before
  `window.print()`; void asks for confirmation. The card's corner is a forced
  dropdown — Detail, Void, Print (`?print=1` on the viewer, auto-print then the
  flag is dropped), Download — with Print/Download disabled for a row without a
  file, so the list exposes the same actions as the viewer without opening it.
  Evidence: `progress.md`
  2026-11-25 ERP-0157 (browser-verified: thumbnail, lazy pages, print, file
  switcher, details sheet); backend 1455, web-admin 211, locales 106.
  Gaps: no e2e, no zoom, signed-PDF artifacts stay out of the viewer.
- ERP-0044 Document registry wiring + files + public share links (2026-11-13).
  11 outward-facing types register through `DocumentService.register` and void
  with `voidBySource`; `document.files` upload/list/soft-delete/presigned download
  with `access_logs`; `document.shares` with its own `token` uuid, mandatory
  expiry, revocable, anonymous `GET /public/v1/documents/:token`; detail page
  `/documents/$documentId`. Migration `20261113140000_erp0044_document_share_token`.
  Evidence: `progress.md` 2026-11-13 ERP-0044. Not `verified`: no live HTTP or
  browser pass on the share and download routes.
- ERP-0043 Item codes per kind (2026-11-13). `item_product`/`item_material`/
  `item_component` code types (`PRD-00001`/`MAT-00001`/`CMP-00001`,
  `{TYPE}-{SEQ:5}`, reset never, module `inventory`); `inventory.items.code`
  generated by the numbering authority and immutable, `inventory.items.serial_number`
  nullable, `sku` stays manual and required. Migration
  `20261113130000_erp0043_item_codes` (deterministic per-kind backfill, ADR-0008
  unique index pair, 3 series rows). Asset needed no change - `AST-` was already
  allocated and no `sku` column was added. Evidence: `progress.md` 2026-11-13.
- Sidebar (2026-11-13): Documents section below CRM & Sales, with Files
  (`/documents/files`), Signatures (Document Signature, Request Signature, My Signature,
  placeholders until ERP-0048/0049), Templates (placeholder until ERP-0050).
  The same day ERP-0045c moved Company and Code numbering out of Administration
  into a new `Settings` section, so Administration now holds the organization
  pages and the audit log only. Evidence: `progress.md` 2026-11-13 "sidebar"
  (top entry), commit `7b1f699` for the first arrangement, ERP-0045c for the move.
- ERP-0042 Decoupled `organization` into `company` + `document` +
  `code_number` (2026-11-13). Three Postgres schemas, one append-only migration
  each; `company.profiles/head_office_addresses/contacts/bank_accounts/settings`,
  `code_number.series` (verbatim rename of `organization.document_sequences`,
  `document_type`→`code_type`, 32 code types incl. `warehouse` and the three
  item kinds),
  `document.templates/documents/files/signatures/access_logs/shares/tags/tag_links`;
  `organization.company_settings` split into `company.settings` +
  `organization.settings`. Contracts `CompanyService.getProfile(tx?)`,
  `CodeNumberService.next(codeType, {date, context, tx})`,
  `DocumentService.issue(...)`. Permissions `company:*` / `code_number:*` /
  `document:*` replace `company_setting:*`. API `/company/profile` +
  `/code-numbers`; UI `/documents`, `/settings/company`,
  `/settings/code-numbers` (the `/admin/*` pages and `/admin/settings` were
  replaced by ERP-0045c). Docs: `architecture/modules/{company,code-number,document}.md`
  and ADR-0015. Evidence: `apps/backend/src/app/{company,code-number,document}`,
  `test/unit/{company,code-number}.service.test.ts`, migrations
  `2026111312*_erp0042_*` verified on a disposable DB, `progress.md` 2026-11-13.
- ERP-0009 Code numbering (company-wide series, settings page). Moved to
  `code_number` by ERP-0042.
  Evidence: `apps/backend/src/app/code-number`, `test/unit/code-number.service.test.ts`,
  `progress.md` 2026-11-05 and 2026-11-13.
- ERP-0008 (part) Company profile + invoice bank accounts. Moved to `company`
  by ERP-0042. Evidence:
  `test/unit/company.service.test.ts`, `progress.md` 2026-11-05 and 2026-11-13.
- ERP-0030 Faker seeders + `faker` skill. Evidence: `apps/backend/database/
  seeders`, `test/unit/inventory-seeder.data.test.ts`,
  `member-seed-config.test.ts`; run-twice verified 2026-11-03.

---

## Outside the plan

Shipped, but in neither the v5.1 module plans nor a `backlog.md` ERP ID.
Status wording from `progress.md`; none is `accepted`.

### implemented
- Invitations + public claim flow (`/admin/invitations`,
  `/invitations/claim/:token`) — `apps/backend/src/app/user`
  (`invitation.service.ts`); progress 2026-11-01 live claim + auto-login.
- Dynamic role management + `hasPermission` resolver (`/admin/roles`) —
  `user/services/role-management.service.ts`;
  `test/unit/role-management.service.test.ts`, `permission-resolver.test.ts`.
- Audit log (`/admin/audit`) — `apps/backend/src/app/audit`; progress W6.
- Admin users list (`/admin/users`), deactivate/restore with session revoke —
  `user/services/user-admin.service.ts`; `test/unit/user-admin.service.test.ts`.
- Username login + `/username-availability` —
  `providers/better-auth/plugins/username.auth.ts`; probe 200 in progress.
  Username login tab (phase 5) has no closing entry.
- Account pages — since ERP-0111 (2026-11-21, **implemented**) one
  `/accounts` page of cards (username with live availability, email with
  verification + change-email, connected Google account, password or
  password-setup link, sessions) and `/profiles` as the profile editor
  itself (dropzone photo saved on Save, bio textarea); `/account/*` and
  `/profiles/edit` removed. Backend: Better Auth `user.changeEmail.enabled`
  (the email form never worked before), verification policy, and a
  `user.update.after` hook evicting the `GET /users/me` cache. Evidence:
  backend `test/unit/email-change-verification.auth.test.ts`, web-admin
  `test/unit/account-search.test.ts`, in-process E2E 11/11 and browser check
  in `progress.md` 2026-11-21 "ERP-0111". Google link round trip not run
  (needs a real Google account). Same day, ADR-0029: invitation-only sign-in
  — Google never signs up (`disableSignUp`), only `active` accounts get a
  session on any method (pending invitees and deactivated users refused with
  `ACCOUNT_NOT_ACTIVE`), no social link on inactive owners, `/login` shows
  mapped Google errors. Evidence: `login-gate.test.ts`,
  `google-login-hardening.auth.test.ts`, web-admin `login-error.test.ts`,
  in-process E2E 14/14.
- ERP-0112 last used login method (2026-11-23, **implemented**): Better
  Auth's `lastLoginMethod` plugin (cookie only, no schema) records the
  previous sign-in method; `/login` badges it with a pill overlaid on the
  Login button (`email`/`username`) or the Google button, `/sign-in/username`
  is mapped explicitly, and disconnecting Google clears it. Evidence: backend
  `last-login-method.auth.test.ts`, web-admin `last-login.test.ts`, live HTTP
  3/3 in `progress.md` 2026-11-23. Badge not checked in a browser.
- Forgot/reset password — `apps/web-admin/src/routes/{forgot,reset}-password`.
  No progress entry.
- Avatar pipeline (DiceBear → WebP → S3 via BullMQ) — user module queues;
  `test/unit/avatar.worker.test.ts`; progress 2026-11-03 verified end to end.
- Redis secondary-storage sessions —
  `providers/better-auth/options/secondary-storage.auth.ts`;
  `test/unit/secondary-storage.auth.test.ts`; progress 2026-10-29 live.
- Location lookup API (province → village) — `apps/backend/src/app/location`;
  `location.service.test.ts`, `province.repository.test.ts`.
- Backend i18n (Accept-Language) — `providers/i18n`;
  `test/unit/request-language.test.ts`.
- Web-admin i18n (`@ims-erp/locales`, en + id) — `packages/locales`;
  `locale-parity.test.ts`, `locale-dead-keys.test.ts`.
- Sales payments approve/execute with SoD — `apps/backend/src/app/sales`;
  progress 2026-10-29 live HTTP. Overlaps M09 `finance.payments`; needs mapping.
- Stock adjustments with approval — `inventory/services/adjustment.service.ts`;
  UI `/inventory/stock/adjustments`.
- Worker registry — `providers/queue/worker-registry.ts`;
  `test/unit/worker-registry.test.ts`.
- Shared HTTP envelope + `/admin/*` URL layout — `src/http/{response,errors,
  plugin}.ts`; `test/unit/http-response.test.ts`.
- Toast bus — `apps/web-admin/src/components/toast.tsx`.



## Cross-cutting: web-admin All User Interface (ERP-0267)
Source: docs/adjustment spec web-admin-adjustment.md; evidence:
apps/web-admin/src/components/form/form-dialog.tsx,
components/pagination/pagination-controls.tsx, components/data-table/row-actions.tsx,
progress.md 2026-12-05. Status: implemented (first vertical) — create
dialogs for 13 former /new routes, shared pagination on @ims-erp/ui,
row-action tooltips, create-button icons. Second pass (same date): data grids
in the finance/tax/investor/documents/admin/settings/integrations,
inventory/procurement/assets/sales/crm/projects/tickets/hr/products and
licensing/account verticals moved onto DataTable with complete headers,
EmptyState/ErrorState, skeletons, meta pagination and labelled dropdown
filters; report/print tables keep raw Table for footer totals. TPaginationResult
rollout complete: 48 helpers across 33 lib/*-api.ts files plus 283 call sites.
Remaining: ServerSortHeader wiring per list as BE-1 lands (ERP-0268 sales and
ERP-0269 procurement are the first two backend slices; those lists are wired).
BE-1 backend is otherwise complete (ERP-0270), the sort indexes are applied
(ERP-0271) and the main web-admin lists are wired (ERP-0272); only the
remaining finance lists are left to wire. UAT pending browser run.
