# Backend adjustment

Backend (`apps/backend`) changes behind the web adjustments. Every item names
the persistence change it depends on in
[database-adjustment.md](database-adjustment.md), and is consumed by one or
more web specs.

```text
web-admin-adjustment.md · web-customer-portal-adjustment.md ·
web-investor-adjustment.md · web-employee-adjustment.md ·
web-landing-adjustment.md
        └── backend-adjustment.md   ← you are here
                └── database-adjustment.md
```

Read the `elysia-module`, `elysia-layered-architecture`, `elysia-tsyringe` and
`tsyringe` skills before changing a module. Controllers do HTTP only, services
own use cases, repositories own Drizzle queries; cross-module access goes
through the owning module's exported contract.

Items are grouped by the module that owns the change: a group is
`BE-<n> <Module>`, an item is `BE-<n>-<m> <Title>`. Changes no single module
owns go in `BE-1 General`.

## Index

| ID | Section | Depends on | Used by | Status |
| --- | --- | --- | --- | --- |
| **BE-1** | **[General](#be-1-general)** | | | |
| BE-1-1 | [List contracts: sort and pagination](#be-1-1-list-contracts-sort-and-pagination) | — | [web-admin UI-5/UI-6](web-admin-adjustment.md#all-user-interface) | implemented (ERP-0268–0272; indexes applied locally) |
| BE-1-2 | [Side Nav moves keep the backend as is](#be-1-2-side-nav-moves-keep-the-backend-as-is) | — | [web-admin Side Nav](web-admin-adjustment.md#side-nav), [WA-3-1](web-admin-adjustment.md#wa-3-1-project-detail) | not started |
| **BE-2** | **[Location](#be-2-location)** | | | |
| BE-2-1 | [Location address service](#be-2-1-location-address-service) | [DB-2-1](database-adjustment.md#db-2-1-polymorphic-locationaddresses) | [web-admin addresses](web-admin-adjustment.md#address-forms), [portal](web-customer-portal-adjustment.md#wcp-2-addresses-from-the-new-address-shape), [employee](web-employee-adjustment.md#we-1-employee-profile-address) | not started |
| BE-2-2 | [Map reverse lookup and geocoding](#be-2-2-map-reverse-lookup-and-geocoding) | [DB-2-2](database-adjustment.md#db-2-2-region-centroids-for-the-map) | [web-admin map picker](web-admin-adjustment.md#address-forms), [portal](web-customer-portal-adjustment.md#wcp-2-addresses-from-the-new-address-shape), [employee](web-employee-adjustment.md#we-1-employee-profile-address) | not started |
| **BE-3** | **[Project](#be-3-project)** | | | |
| BE-3-1 | [Dashboard active project summary](#be-3-1-dashboard-active-project-summary) | [DB-3-1](database-adjustment.md#db-3-1-project-cover-image) | [web-admin Dashboard](web-admin-adjustment.md#wa-1-1-dashboard) | not started |
| BE-3-2 | [CRM leads](#be-3-2-crm-leads) | [DB-1-1](database-adjustment.md#db-1-1-remove-duplicate-whatsapp-columns), [DB-3-2](database-adjustment.md#db-3-2-customer-first-leads) | [web-admin CRM Leads](web-admin-adjustment.md#wa-2-1-crm-leads), [landing RFQ](web-landing-adjustment.md#wl-1-rfq-becomes-a-customer-first-lead), [portal invite](web-customer-portal-adjustment.md#wcp-1-invitation-landing) | not started |
| BE-3-3 | [Project sites and site attendance](#be-3-3-project-sites-and-site-attendance) | [DB-2-1](database-adjustment.md#db-2-1-polymorphic-locationaddresses), [DB-3-3](database-adjustment.md#db-3-3-project-sites-and-attendance-radius) | [web-admin WA-3-1](web-admin-adjustment.md#wa-3-1-project-detail), [employee check-in](web-employee-adjustment.md#we-2-site-check-in-with-several-sites) | implemented (ERP-0330, 2026-12-08, UAT valid) |
| BE-3-4 | [Licence contracts belong to a project](#be-3-4-licence-contracts-belong-to-a-project) | [DB-3-4](database-adjustment.md#db-3-4-licence-contract-project-link) | [web-admin Side Nav](web-admin-adjustment.md#side-nav), [WA-3-1](web-admin-adjustment.md#wa-3-1-project-detail) | implemented (ERP-0330, 2026-12-08, UAT valid) |
| BE-3-5 | [Installation period from the project](#be-3-5-installation-period-from-the-project) | [DB-3-5](database-adjustment.md#db-3-5-project-installation-period), BE-9-1 | [web-admin WA-5-2](web-admin-adjustment.md#wa-5-2-product-detail), [WA-3-1](web-admin-adjustment.md#wa-3-1-project-detail) | implemented (ERP-0330, 2026-12-08, UAT valid) |
| BE-3-6 | [One project per sales order](#be-3-6-one-project-per-sales-order) | [DB-3-6](database-adjustment.md#db-3-6-project-kind-and-the-project-of-an-order) | [web-admin WA-3-2](web-admin-adjustment.md#wa-3-2-project-as-the-hub-of-its-sales-documents), [WA-10-3](web-admin-adjustment.md#wa-10-3-project-link-on-sales-documents) | implemented (ERP-0328, 2026-12-08, UAT valid) |
| **BE-4** | **[Customer](#be-4-customer)** | | | |
| BE-4-1 | [CRM customers](#be-4-1-crm-customers) | [DB-4-1](database-adjustment.md#db-4-1-customer-company-image) | [web-admin CRM Customers](web-admin-adjustment.md#wa-2-2-crm-customers), [portal invite](web-customer-portal-adjustment.md#wcp-1-invitation-landing) | not started |
| **BE-5** | **[Automation](#be-5-automation)** | | | |
| BE-5-1 | [Remove the WhatsApp and n8n integrations](#be-5-1-remove-the-whatsapp-and-n8n-integrations) | [DB-5-1](database-adjustment.md#db-5-1-remove-the-whatsapp-assistant-tables) | [web-admin Side Nav](web-admin-adjustment.md#side-nav), [WA-5-2](web-admin-adjustment.md#wa-5-2-product-detail) | implemented (ERP-0301, 2026-12-07, UAT pending) |
| BE-5-2 | [Event feed and webhooks](#be-5-2-event-feed-and-webhooks) | [DB-5-2](database-adjustment.md#db-5-2-business-events-and-webhooks), BE-5-3 | [web-admin WA-4-4](web-admin-adjustment.md#wa-4-4-webhooks) | implemented (ERP-0301, 2026-12-07, UAT pending) |
| BE-5-3 | [Personal API keys](#be-5-3-personal-api-keys) | [DB-5-3](database-adjustment.md#db-5-3-personal-api-keys-audit-and-mcp-settings) | [web-admin WA-4-1](web-admin-adjustment.md#wa-4-1-api-keys) | implemented (ERP-0301, 2026-12-07, UAT pending) |
| BE-5-4 | [Exposed endpoints and MCP server](#be-5-4-exposed-endpoints-and-mcp-server) | [DB-5-3](database-adjustment.md#db-5-3-personal-api-keys-audit-and-mcp-settings), BE-5-3 | [web-admin WA-4-2](web-admin-adjustment.md#wa-4-2-api-docs), [WA-4-3](web-admin-adjustment.md#wa-4-3-mcp) | implemented (ERP-0301, 2026-12-07, UAT pending) |
| **BE-6** | **[Notification](#be-6-notification)** | | | |
| BE-6-1 | [ERP notifications without n8n](#be-6-1-erp-notifications-without-n8n) | BE-5-2, [DB-5-3](database-adjustment.md#db-5-3-personal-api-keys-audit-and-mcp-settings) | [web-admin WA-4-4](web-admin-adjustment.md#wa-4-4-webhooks) | implemented (ERP-0301, 2026-12-07, UAT pending) |
| **BE-7** | **[Task](#be-7-task)** | | | |
| BE-7-1 | [Task module](#be-7-1-task-module) | [DB-6-1](database-adjustment.md#db-6-1-task-schema) | [web-admin WA-3-1](web-admin-adjustment.md#wa-3-1-project-detail), [WA-6-1](web-admin-adjustment.md#wa-6-1-hr-tasks), [employee WE-3](web-employee-adjustment.md#we-3-task-api-move) | implemented (ERP-0330, 2026-12-08, UAT valid) |
| **BE-8** | **[Warehouse](#be-8-warehouse)** | | | |
| BE-8-1 | [Warehouse update in one PUT](#be-8-1-warehouse-update-in-one-put) | — | [web-admin WA-7-2](web-admin-adjustment.md#wa-7-2-warehouse-detail) | not started |
| BE-8-2 | [Warehouse units and goods value](#be-8-2-warehouse-units-and-goods-value) | [DB-8-1](database-adjustment.md#db-8-1-model-and-unit-tables-per-kind), BE-9-1 | [web-admin WA-7-2](web-admin-adjustment.md#wa-7-2-warehouse-detail), [WA-8-7](web-admin-adjustment.md#wa-8-7-stock) | in progress (ERP-0322) |
| BE-8-3 | [Remove warehouse organization links](#be-8-3-remove-warehouse-organization-links) | [DB-7-1](database-adjustment.md#db-7-1-remove-warehouse-organization-links) | [web-admin WA-7-2](web-admin-adjustment.md#wa-7-2-warehouse-detail) | implemented (ERP-0311) |
| **BE-9** | **[Inventory](#be-9-inventory)** | | | |
| BE-9-1 | [Models and units per kind](#be-9-1-models-and-units-per-kind) | [DB-8-1](database-adjustment.md#db-8-1-model-and-unit-tables-per-kind) | [web-admin WA-5-2](web-admin-adjustment.md#wa-5-2-product-detail), [WA-5-4](web-admin-adjustment.md#wa-5-4-product-unit-detail), [WA-8-14](web-admin-adjustment.md#wa-8-14-component-unit-detail), [WA-5](web-admin-adjustment.md#wa-5-product), [WA-8](web-admin-adjustment.md#wa-8-inventory), [WA-9](web-admin-adjustment.md#wa-9-procurement), [WA-10](web-admin-adjustment.md#wa-10-sale), [All User Interface](web-admin-adjustment.md#all-user-interface) (item pickers) | partial (ERP-0317: per-kind catalogs `/products`, `/inventory/components`, `/inventory/materials`, units `GET/POST /:id/units` + `GET/PATCH /:unitId`, create with first unit, composition CRUD, per-catalog import; unit movements through documents and `moveProductUnit` wait for I6) |
| BE-9-2 | [Material storage warehouse](#be-9-2-material-storage-warehouse) | [DB-8-2](database-adjustment.md#db-8-2-material-storage-warehouse), BE-9-1 | [web-admin WA-8-4](web-admin-adjustment.md#wa-8-4-materials), [WA-8-6](web-admin-adjustment.md#wa-8-6-material-edit) | implemented (ERP-0318: `storageWarehouseId` on material create/update, `StockService.assertMaterialStorableIn` in every inbound `postMovement` + adjustment draft + opening import + opening quantity, `storableIn` filter, warehouse archive guard; web material warehouse picker is WA-8-4) |
| BE-9-3 | [Component and material categories](#be-9-3-component-and-material-categories) | [DB-8-3](database-adjustment.md#db-8-3-component-and-material-category-tables), BE-9-1 | [web-admin Side Nav](web-admin-adjustment.md#side-nav), [WA-8-12](web-admin-adjustment.md#wa-8-12-component-categories), [WA-8-13](web-admin-adjustment.md#wa-8-13-material-categories), [WA-8-1](web-admin-adjustment.md#wa-8-1-components), [WA-8-4](web-admin-adjustment.md#wa-8-4-materials) | implemented (ERP-0318: `/inventory/component-categories`, `/inventory/material-categories` CRUD, catalog writes validate their own table; web item form picks the category of its kind, category pages WA-8-12/8-13 not built) |
| **BE-10** | **[Product](#be-10-product)** | | | |
| BE-10-1 | [Install and remove component units](#be-10-1-install-and-remove-component-units) | [DB-9-1](database-adjustment.md#db-9-1-installed-component-history), BE-9-1 | [web-admin WA-5-2](web-admin-adjustment.md#wa-5-2-product-detail), [WA-5-4](web-admin-adjustment.md#wa-5-4-product-unit-detail), [WA-8-2](web-admin-adjustment.md#wa-8-2-component-detail), [WA-8-14](web-admin-adjustment.md#wa-8-14-component-unit-detail) | implemented (ERP-0319; UI in I11) |
| **BE-11** | **[Ticket](#be-11-ticket)** | | | |
| BE-11-1 | [Service history per unit](#be-11-1-service-history-per-unit) | [DB-10-1](database-adjustment.md#db-10-1-ticket-unit-references), BE-9-1 | [web-admin WA-5-4](web-admin-adjustment.md#wa-5-4-product-unit-detail), [WA-8-14](web-admin-adjustment.md#wa-8-14-component-unit-detail) | implemented (ERP-0319; UI in I11) |
| **BE-12** | **[Sale](#be-12-sale)** | | | |
| BE-12-1 | [Quotation item groups and net discount](#be-12-1-quotation-item-groups-and-net-discount) | [DB-11-1](database-adjustment.md#db-11-1-quotation-item-groups-line-note-and-net-discount) | [web-admin WA-10-2](web-admin-adjustment.md#wa-10-2-quotation-sph-format) | implemented (ERP-0329, 2026-12-08, UAT valid) |

Every section carries the same three parts: **What should you do**, **What
shouln't you do**, and **What is possible blocker**, and ends with a **status
check** table.

## BE-1 General

Changes that no single module owns.

### BE-1-1 List contracts: sort and pagination

Adjustment:

- Every list endpoint used by a web table sorts on the backend and returns the
  shared pagination contract.
- "No `/new` route" is a frontend change only: every backend `POST` create
  endpoint stays.

What should you do:

- **Server sort.** For each list, keep a whitelisted sort enum in the backend
  contract (`sort`/`order` or the existing `sortBy`/`sortDir`) and map it to
  `orderBy` in the repository, always with a stable id tie-breaker.
- **Pagination.** Default to the `page`/`limit` contract (`okPaginated` with
  `TPaginationMeta` from `@ims-erp/common`) and return `pagination.total` /
  `totalPages`, so the web never derives counts from rows.
- **Computed columns.** Sort by balance, totals or status labels only when the
  value is computed in SQL; otherwise leave the column out of the whitelist
  (the web marks it non-sortable).
- Keep a documented exempt list of genuinely small, fixed lists (settings,
  lookups, some detail panels) that stay unpaginated.
- Add contract and repository tests per list for the sort whitelist and the
  pagination envelope; add indexes where the new sort needs them.

What shouln't you do:

- Do not put raw `sort`/`filter` strings into SQL.
- Do not delete the backend `POST` endpoints when the web drops `/new` routes.
- Do not change permissions, ownership checks or list semantics while adding
  sort and pagination.

What is possible blocker:

- **Server sort coverage is thin.** Only customer, employee, expense and
  product listing contracts whitelist sort fields today; most repositories use
  a fixed `orderBy`. Adding sort to every table touches contracts,
  repositories, tests and possibly indexes. Split by module.
- **Unpaginated endpoints.** Moving a list to `page`/`limit` changes the
  response envelope and every caller (web-admin and the other web apps that
  read it).

**Status check (working progress)** - update as work lands:

| Item | Current state | Status |
| --- | --- | --- |
| Server-side sorting | every web-admin list sorts server-side (ERP-0268–0270) and three quarters are wired in the UI with `ServerSortHeader` (ERP-0272) | implemented |
| Paginated list envelopes | all web-table lists return `okPaginated` + `TPaginationMeta` | implemented |
| Exempt list documented | `docs/architecture/api-conventions.md` "Sorting a list (BE-1-1)" lists the sales and procurement lookups | implemented |

### BE-1-2 Side Nav moves keep the backend as is

Adjustment:

- The web-admin Side Nav changes (removed Reports page, API Keys moved to
  Integrations, admin settings grouped, HR grouping, warranty pages moved
  into the project detail, the inventory value total moved into the
  warehouse detail, the product, component and material lists moved under
  `/list` and the product categories to `/products/categories`) need no
  backend change: the catalog and `/product-categories` API routes stay.
  Only the licence move needs one
  ([BE-3-4](#be-3-4-licence-contracts-belong-to-a-project)), and the separate
  component and material categories need
  [BE-9-3](#be-9-3-component-and-material-categories); the units and value
  on the warehouse detail are [BE-8-2](#be-8-2-warehouse-units-and-goods-value).

What should you do:

- Confirm no route, guard or permission changes, and record in
  `progress.md` that `docs/database/` was reviewed and is unchanged.

What shouln't you do:

- Do not delete backend archive endpoints, `finance.report_archives` data or
  `/finance/reports`.
- Do not change the license API-key backend routes, permissions
  (`license.manage_api`) or token issuance while only the web route moves.

What is possible blocker:

- No backend route backs `/reports`; it only renders the same component as
  `/finance/reports`, so deleting it needs no API change. The archive data
  stays readable only through the API until a new page is built.

**Status check (working progress)** - update as work lands:

| Item | Current state | Status |
| --- | --- | --- |
| Backend unchanged by nav moves | to confirm when the web change lands | not started |

## BE-2 Location

Module `src/app/location`.

### BE-2-1 Location address service

Depends on [DB-2-1](database-adjustment.md#db-2-1-polymorphic-locationaddresses).

Adjustment:

- Owning modules stop owning address repositories and read/write addresses
  through one location contract over `location.addresses`.

What should you do:

- **Location contract.** Add `IAddressRepository` and an exported
  `AddressService` in the location module: `listByOwner`, `get`, `create`,
  `update`, `softDelete`, `setDefault`, `measureDistances`. Tag normalization
  (lower-case, trimmed, de-duplicated, canonical list) lives in this service.
- **Create and update rules.** On every `create`/`update`: `latitude` and
  `longitude` are both set or both null and inside their ranges; `point` is
  written from them in the same statement (`ST_SetSRID(ST_MakePoint(lng,
  lat), 4326)`); `village_id` is checked against `location.villages`; when a
  village and a point are both given and the point is far from the village
  centroid ([DB-2-2](database-adjustment.md#db-2-2-region-centroids-for-the-map)),
  return a warning in the response, not an error. `setDefault` moves the
  `default` tag inside one transaction so the partial unique index never
  fails mid-way.
- **Distance measurement.** `measureDistances(addressIds, point)` returns the
  metres from each address point to the given point (`ST_Distance` on
  `geography`, GiST-indexed). The PostGIS query that lives today in
  `project/repositories/site-attendance.repository.ts` moves here, because
  the project module must not read `location` tables
  ([BE-3-3](#be-3-3-project-sites-and-site-attendance) uses it).
- **Customer portal sites.** The portal "sites" pages have no ERP route today
  (demo data only). Add portal routes under `/customers/portal/v1` for the
  caller's company addresses tagged `site` (list, create, update, delete,
  set default), with `contact_name`/`contact_phone` as the site PIC, gated on
  company membership.
- **Owning modules keep their routes.** Customer, supplier, warehouse,
  project, human-resource and company keep their own HTTP routes and
  permission checks, validate that the owner exists and belongs to the caller,
  then call the location service. Location must not import those modules.
- **No generic public address CRUD.** If location exposes address endpoints at
  all, restrict them to internal/admin use. `owner_id` alone cannot prove
  ownership; a generic route would let one module read or attach another
  module's addresses.
- **Village path.** The address village path is resolved inside the location
  module now, so owning modules no longer need
  `ExportedLocationService.resolveVillagePath` for addresses.
- **Response shape.** Address DTOs replace `kind`/`isPrimary` with `tags` and
  a derived `isDefault`; add `latitude`/`longitude`. Every web consumer is
  updated in the same vertical (see the web specs that reference this item).
- **Company letterhead.** Print/letterhead code resolves the `company` owner's
  `default` address through the new service.
- **Preserve soft delete and authorization.** Deleting an owner soft-deletes
  its addresses through the owning module's delete flow; no hard deletes.
  Address list/detail endpoints keep the owning module's `*:read` guard.
- **Importers and seeders.** Customer company import, supplier import,
  warehouse seed, project seed and employee seed write through the location
  address service or repository.
- Update seeders and tests; run address tests in all affected modules and
  `bun run typecheck` / `bun run test` for the touched workspaces. Only then
  run step 2 of DB-2-1 (drop the old tables).

What shouln't you do:

- Do not let `location.addresses` become a generic endpoint that trusts
  `owner_type`/`owner_id` from the request without the owning module's
  authorization.
- Do not double-write the old and new tables after cutover.
- Do not hard-delete addresses.

What is possible blocker:

- **Polymorphic integrity.** Every create/update must go through the owning
  module, which checks that the owner exists and belongs to the caller.
- **Module boundaries.** Owning modules now depend on a new location contract;
  check DI registration order and tsyringe tokens.
- **API compatibility.** Keeping the module endpoints avoids a URL rewrite,
  but response shapes lose `kind`/`is_primary`. Forms, exports, print
  letterhead and portal/employee address pages change in the same vertical.

**Status check (working progress)** - update as work lands:

| Item | Current state | Status |
| --- | --- | --- |
| `AddressService` in location | no shared address contract | not started |
| Owning modules use location contract | modules still own address repositories/queries | not started |
| Letterhead via location | letterhead reads `company.addresses` | not started |
| Importers and seeders | write to module address tables | not started |
| Create/update validation + point write | each module validates its own shape | not started |
| `measureDistances` in location | PostGIS query lives in the project repository | not started |
| Portal site routes | portal sites are demo data only | not started |

### BE-2-2 Map reverse lookup and geocoding

Depends on [DB-2-2](database-adjustment.md#db-2-2-region-centroids-for-the-map).

Adjustment:

- The address form keeps three inputs in sync: the address text, the Leaflet
  map pin and the location combobox. The backend gives the web what it needs
  to move between them: region centroids, point → region, and text ↔ point
  through OpenStreetMap Nominatim.

What should you do:

- **Centroids on region responses.** Province, regency, district and village
  responses (`/locations/*`) add `centroid` (`latitude`/`longitude`, nullable)
  and, where stored, `bbox`.
- **Point → region.** `GET /locations/reverse?lat&lng` (guard `session`)
  returns the village → province chain for a point: nearest village centroid
  (KNN `<->` on the GiST index), narrowed to the district whose centroid is
  nearest when that keeps the answer stable. The response carries
  `approximate: true`, because centroids are not boundaries.
- **Text → point (geocode).** `GET /locations/geocode?q=` proxies Nominatim
  `search` (`countrycodes=id`, `format=jsonv2`, limit 5) and returns
  candidates with `latitude`, `longitude` and a display name; each candidate
  also carries the internal region chain from `/locations/reverse`, so the
  combobox never relies on Nominatim's region names.
- **Point → text (reverse geocode).** `GET /locations/geocode/reverse?lat&lng`
  proxies Nominatim `reverse` and returns a suggested address line (road,
  house number, neighbourhood) for the form.
- **Nominatim usage policy.** Call it only from the backend, never from the
  browser: a generic application `User-Agent` (no personal or company data),
  at most 1 request per second across the whole backend (shared Redis rate
  limiter), results cached in Redis (repository-cache TTL rules, milliseconds),
  and a short timeout. Base URL from an env variable (`NOMINATIM_URL`, default
  the public instance), so a self-hosted instance can replace it later.
- **Errors.** When Nominatim is down, rate-limited or slow, answer a
  translated error key; the web keeps the map and combobox usable without
  geocoding.
- Add the endpoints to OpenAPI and `role-permission.md`; tests mock the
  Nominatim adapter (an `adapters/` port in the location module).

What shouln't you do:

- Do not call Nominatim from the browser or on every keystroke.
- Do not store Nominatim region names or its place ids on addresses; the
  address keeps `village_id`, its own text and its own point.
- Do not send anything but the search text or the point to Nominatim.

What is possible blocker:

- **Public Nominatim limits.** The public instance allows about 1 request per
  second and forbids heavy autocomplete; the web must geocode on an explicit
  search or a debounced pause, and bulk imports must not geocode.
- **Data leaves the system.** Address text and points are sent to a third
  party (accepted by the owner).
- **Matching quality.** Nominatim coverage of Indonesian villages varies; the
  internal reverse lookup decides the region, Nominatim only the point and the
  street text.

**Status check (working progress)** - update as work lands:

| Item | Current state | Status |
| --- | --- | --- |
| Centroids on region responses | region responses have no coordinates | not started |
| `/locations/reverse` | no point → region lookup | not started |
| Geocode and reverse geocode proxy | no Nominatim adapter | not started |
| Rate limit + cache | not started | not started |

## BE-3 Project

Module `src/app/project` (projects, leads, licences).

### BE-3-1 Dashboard active project summary

Depends on [DB-3-1](database-adjustment.md#db-3-1-project-cover-image).

Adjustment:

- The dashboard project carousel reads active projects with customer, address,
  progress, deal, budget, cost and cover image in one paginated call.

What should you do:

- **Summary endpoint.** Add `GET /projects/active-summary?page&limit` (guard
  `project:read`) returning active projects (`status = 'active'`, every stage
  including warranty) with id, code, title, customer name, cover image URL,
  primary address, task progress, stage, `contractValue` (deal), active budget
  total and cost total. Sort stably (`target_end_date` ascending, nulls last,
  id tie-breaker). Return the `okPaginated` envelope.
- **Cross-module reads.** Batch-resolve customer names through the customer
  contract and the primary address through the location contract
  ([BE-2-1](#be-2-1-location-address-service)); no cross-schema query.
- **Budget totals.** Read budget totals through a new exported,
  repository-backed finance budget-lookup facade registered in
  `finance/index.ts` and resolved by token.
- **Permission masking.** Return base fields with `project:read`; return
  `cost` as `null` without `project.read_cost` and `budget` as `null` without
  `financial_report.read`. The server is the gate, not the client.
- **Cover image.** Add an upload/delete endpoint gated on `project:update` that
  stores through `IObjectStorage` (content sniff, size limits) and returns
  short-lived presigned URLs like `project.evidence`.
- Keep `/projects/stats`; it is not removed with the dashboard card.

What shouln't you do:

- Do not read or write `finance.project_budgets` from the project module.
- Do not expose object-storage keys; presign only.
- Do not compute money as floats; use integer minor units.
- Do not issue one query per project (N+1) for customer, address, budget or
  cost.

What is possible blocker:

- **Budget ownership and DI.** Finance already depends on the project lookup;
  adding project → finance creates a cycle. Use the facade above, or have the
  dashboard make a second call to `/finance/project-budgets/...`.
- **Permission mismatch.** `GET /finance/project-budgets/projects/:id` lets a
  `project:read` caller see the budget. Masking budget behind
  `financial_report.read` is stricter; align the two or document the
  divergence before coding.
- **Progress definition.** Tasks have no cancelled state; decide the
  denominator for projects with zero tasks (`null` vs `0%`) and whether
  progress uses tasks done/total or stage.
- **Image slice size.** Storage upload, presigned reads and tests are a slice
  of their own; until it lands the summary returns `null` cover URLs.

**Status check (working progress)** - update as work lands:

| Item | Current state | Status |
| --- | --- | --- |
| `active-summary` endpoint | no endpoint; dashboard reads `/projects/stats` | not started |
| Finance budget-lookup facade | no exported budget facade | not started |
| Carousel permission masking | no summary response to mask yet | not started |
| Cover image upload/presign | no upload endpoint | not started |

### BE-3-2 CRM leads

Depends on [DB-1-1](database-adjustment.md#db-1-1-remove-duplicate-whatsapp-columns)
and [DB-3-2](database-adjustment.md#db-3-2-customer-first-leads).

Adjustment:

- Leads reference a customer instead of storing identity; leads carry items;
  attachments are documents; leads can be imported from `.xlsx`/`.csv`.

What should you do:

- **Customer create path.** Add an "invite later" mode to the customer module:
  create the customer and its Better Auth user at capture (email is stored on
  `auth.users`), but send no credentials email. Qualification sends the invite
  on the same account. If the Better Auth gateway cannot create a user without
  mailing, add that capability first.
- **Create request.** Accept `customerId`, `needs`, `source`,
  `estimatedValue`, `nextFollowUpAt`, assignment and `items` in one request.
  Validate the customer through the customer contract and every item through
  the product contract (by code, SKU or name; check `product_kind`) before
  writing; the lead and its items land together.
- **Import.** Reuse `apps/backend/src/shared/import` (`xlsx`/`csv`, 2 MB, 2000
  rows, all-or-nothing, template workbook). Add
  `GET /projects/leads/import/template` and `POST /projects/leads/import`. One
  row per item, grouped by `leadRef`; lead and customer fields repeat on every
  row. Include reference sheets for product codes and company types. Columns:
  `leadRef`, `customerEmail`, `customerName`, `customerPhone`, `companyName`,
  `companyTaxId`, `personAddressLine`, `personVillageCode`,
  `personPostalCode`, `companyAddressLine`, `companyVillageCode`,
  `companyPostalCode`, `needs`, `source`, `estimatedValue`, `productCode`,
  `itemKind`, `quantity`, `unitPrice`.
- **Import matching.** Match customers by email; create a customer + dormant
  auth user when absent (no credentials email). Match companies by tax ID, then
  exact name; create when absent. One primary address each, written through
  [BE-2-1](#be-2-1-location-address-service). Reject rows without email. Return
  shared `TRowError` results, all-or-nothing.
- **Attachments.** Upload through the document module and store only
  `document_id`. The public website RFQ upload creates a document too; no
  direct `IObjectStorage` writes from the project module.
- **Public capture.** The website RFQ endpoint maps the submission to a
  customer (match by email, else create with a dormant account) and a lead
  with items (website product slug → `product_id`).
- **Cross-module reads.** Lead list/detail batch-resolve customer name/company
  and item product data through exported customer/product services. Search by
  customer name/email resolves matching customer IDs through the customer
  contract first, then filters leads by `customer_id`; document the pagination
  cost.
- **Events.** Remove `name`/`phone`/`whatsapp` from lead event and follow-up
  payloads; consumers resolve the customer by `customer_id`. Update
  `lead.created` consumers (automation/n8n) in the same change.
- **Conversion.** Lead conversion no longer creates a customer. It marks the
  lead won and creates the downstream project/order from the existing customer
  and the lead items.
- **Legacy migration script.** Export leads missing email first; staff fill
  them. For each lead: link an existing customer by email or create one with a
  dormant auth user; resolve `company_id` when present, otherwise create/match
  by company name. Convert existing lead attachments into `document.documents`
  + `document.files` and set `document_id`. Then run step 2 of DB-3-2.
- Run the lead and import backend tests and `bun docs/database/validate-dbml.ts`.

What shouln't you do:

- Do not join `customer`, `product` or `document` from the project repository.
- Do not create placeholder/synthetic emails or accounts.
- Do not send portal credentials at public capture; the account is dormant
  until staff qualification.
- Do not write attachments straight to object storage from the project module.
- Do not partially import: one bad row rejects the whole file.
- Do not remove `source: 'whatsapp'`, `activity_type: 'whatsapp'`, the
  automation WhatsApp tables or the webhook.

What is possible blocker:

- **Customer create cannot defer the invite today.** The customer service
  creates the Better Auth user and emails credentials as one step; the
  dormant-account mode must be checked against the Better Auth gateway.
- **Legacy no-email leads.** The migration cannot proceed until staff supply
  emails; the release is blocked on that cleanup.
- **Cross-module search and pagination.** Search by customer name/email needs
  a customer-ID resolution step; paging over that set can return empty pages
  if not composed carefully.
- **Import transaction boundary.** Customer creation, lead creation and item
  writes span modules; a single database transaction may not cover the
  customer service. All-or-nothing needs shared transaction injection or an
  idempotent rollback/cleanup strategy.
- **Attachment data migration.** Moving files to the document registry needs
  a one-off script through the document module (document type, code
  numbering, storage key rules).
- **Public capture and spam.** Dormant auth users from website/WhatsApp can
  accumulate; add rate limiting/captcha and a qualification queue. WhatsApp
  capture must ask for an email before it can create a customer/lead.
- **Conversion mapping.** Creating a project/order from lead items needs a
  defined mapping (which quotation/order lines, quantities, price source).
- **Event consumers.** Dropping name/phone from lead events changes the
  `lead.created` contract for automation and n8n.

**Status check (working progress)** - update as work lands:

| Item | Current state | Status |
| --- | --- | --- |
| Dormant account + invite later | `inviteLater` on customer create; website/WhatsApp prospects skip the credentials mail | implemented, UAT pending |
| Lead create with customer and items | `customerId` + `items` in one request; validated through customer/product contracts | implemented, UAT pending |
| XLSX/CSV import + template | `GET /projects/leads/import/template`, `POST /projects/leads/import`, per-row errors | implemented, UAT pending |
| Attachments via document module | `lead_attachments.document_id`; website RFQ files go through the document registry | implemented, UAT pending |
| Website RFQ creates customer + lead | RFQ finds/creates a dormant customer, then the lead | implemented, UAT pending |
| Lead events without identity | events carry `customerId`, no name/phone/WhatsApp | implemented, UAT pending |
| Conversion from existing customer | conversion marks won; no customer created | implemented, UAT pending |
| Legacy lead migration | migration archives identity-only rows; the staff email cleanup/backfill script is not written | partial |

### BE-3-3 Project sites and site attendance

Depends on [DB-2-1](database-adjustment.md#db-2-1-polymorphic-locationaddresses)
and [DB-3-3](database-adjustment.md#db-3-3-project-sites-and-attendance-radius);
measures distances through [BE-2-1](#be-2-1-location-address-service).

Adjustment:

- A project manages several sites; each site has an address with a point.
- Each project has its own attendance radius (default 50 m); each site may
  override it. The company-wide, seed-only 100 m setting goes away.
- Check-in and check-out are measured against every active site of the
  project instead of the single primary address.

What should you do:

- **Site routes.** `GET /projects/:projectId/sites` (guard `project:read`),
  `POST`, `PATCH /projects/:projectId/sites/:siteId`, `DELETE` (soft) and
  `POST .../:siteId/default` (guard `project:update`). A create writes the
  `location.addresses` row (`owner_type = 'project'`, tags include `site`)
  through `AddressService` and the `project.project_sites` row in one
  service transaction; the response returns the address, `radiusMeters`
  (the site override, or null), `effectiveRadiusMeters` (override or project
  radius), `isActive` and `isDefault`.
- **Project radius.** Project create and update take
  `attendanceRadiusMeters` (optional on create, 10 when omitted); project
  detail returns it. A site create/update takes an optional `radiusMeters`;
  sending null clears the override so the site follows the project again.
- **Radius validation.** Both radii are integers in metres, `> 0` and `<=`
  the agreed maximum. The API never accepts a unit; conversion is the web's
  job.
- **Project create.** The create request takes an optional first site
  (address, point, optional radius); `siteName` is removed from the contract
  ([DB-3-3](database-adjustment.md#db-3-3-project-sites-and-attendance-radius)
  drops the column). The first site gets the `default` tag.
- **Check-in/out.** Load the project's active sites with a point, call
  `AddressService.measureDistances`, and accept when any site has
  `distance <= coalesce(site radius, project radius)`; record the nearest
  accepted site as `site_id`, with its distance and effective radius as the
  snapshot. Refuse with the
  existing out-of-range error (now naming the nearest site and its radius)
  when none matches. **Decision (Dafrin, 2026-12-04, B-49):** when no active
  site has a point, accept the visit (selfie and GPS stored, `site_id`,
  distance and radius null) and mark it "no site point" for review instead
  of refusing with `projects.siteCoordinates`
  ([DB-3-3](database-adjustment.md#db-3-3-project-sites-and-attendance-radius)). Keep one visit per project per employee per day. Check-out
  measures against the check-in site.
- **Employee portal.** Replace `GET /projects/me/site-attendance/radius` with
  `GET /projects/me/:projectId/sites` (involved employees only) returning each
  active site's label, point and effective radius (`radiusMeters`), so the
  phone can show the map and the nearest site. Visit history returns the site
  label.
- **Remove the global setting.** Drop `RADIUS_SETTING_KEY` and `radius()` from
  `site-attendance.repository.ts` and its interface, and the
  `site_radius_meters` seeding in `project-demo.seeder.ts` /
  `portal-demo.seeder.ts`. No settings endpoint for the radius is added.
- Update `docs/architecture/role-permission.md` with
  `bun docs/architecture/gen-role-permission.ts`, the OpenAPI descriptions,
  seeders (demo projects with two sites, one following the project radius and
  one with its own radius) and the site-attendance tests (override wins, null
  follows the project, snapshot keeps the radius used).

What shouln't you do:

- Do not keep the PostGIS distance query in the project repository after
  `location.addresses` exists.
- Do not accept a radius in km or as a float from the API.
- Do not measure against inactive or deleted sites.
- Do not fall back to a company-wide radius; the project radius is always set.
- Do not copy the project radius into a site on create.
- Do not keep `/projects/me/site-attendance/radius` as an alias; there is one
  URL per endpoint.

What is possible blocker:

- **GPS accuracy.** A 50 m default covers typical phone GPS error, but a poor
  fix indoors can still exceed it; the out-of-range error should carry the distance so staff can
  raise the project or site radius where it is too strict.
- **Nearest vs any.** Two overlapping sites can both accept a point; record the
  nearest one so reports stay stable.
- **Freelance pay and payroll.** `freelance-pay.service.ts` and payroll read
  accepted check-in days; they keep working per project, but any report per
  site needs `site_id`.
- **Web-employee rollout.** The old radius endpoint disappears in the same
  change; [web-employee WE-2](web-employee-adjustment.md#we-2-site-check-in-with-several-sites)
  must ship with it.

**Status check (working progress)** - update as work lands:

| Item | Current state | Status |
| --- | --- | --- |
| Project site routes | no route; addresses are seed-only | not started |
| First site in project create | create takes a free-text `siteName` | not started |
| Check-in against every active site | measured against the primary address only | not started |
| Employee sites endpoint | one global radius endpoint | not started |
| Project radius (default 50 m) + optional site override | one global setting (100 m) | not started |
| Remove `site_radius_meters` setting | read by `radius()` at check-in | not started |

### BE-3-4 Licence contracts belong to a project

Depends on: [DB-3-4](database-adjustment.md#db-3-4-licence-contract-project-link).

Adjustment:

- Contracts are created and listed from the project detail; the global
  `/subscription` pages go away
  ([web-admin Side Nav](web-admin-adjustment.md#side-nav)).

What should you do:

- **Create/update.** The contract input of `POST /projects/licenses` takes a
  required `projectId`. The service checks the project exists, is not
  cancelled, and takes the customer (and the sales order when the input has
  none) from the project; a `customerId` or `orderId` that disagrees with the
  project is a validation error. `projectId` cannot change on update.
- **Renewal** copies `project_id` to the new draft contract.
- **List.** `GET /projects/licenses` accepts a `projectId` filter (next to
  `customerId`), and every contract row returns `projectId` so web-admin can
  build `/projects/$projectId/licenses/$contractId`.
- **Project detail.** The project detail response does not embed contracts;
  web-admin reads the list with `projectId`. Warranty already has
  `GET /warranties/projects/:projectId`.
- Keep `GET /warranties` (cross-project list) and the licence summary,
  events and applications endpoints unchanged; only the web pages that used
  them move or go.
- Update the OpenAPI schemas, the contract tests for create/list/renewal, and
  re-run `bun docs/architecture/gen-role-permission.ts` if a route changes.

What shouln't you do:

- Do not add new permissions; contract access stays on `license.*`.
- Do not change the machine licence API (`/projects/api/v1/licenses`).

What is possible blocker:

- **Project without a sales order.** A contract for a project that has no
  order gets no `order_id`; confirm billing for such contracts still runs
  through the sales flow (contract billing reads `order_id`).

**Status check (working progress)** - update as work lands:

| Item | Current state | Status |
| --- | --- | --- |
| `projectId` required on create, copied on renewal | contract has no project | not started |
| `projectId` filter and field on the contract list | `customerId` filter only | not started |

### BE-3-5 Installation period from the project

Depends on: [DB-3-5](database-adjustment.md#db-3-5-project-installation-period),
[BE-9-1](#be-9-1-models-and-units-per-kind) (product units).

Decision: owner, 2026-12-05 (the installation period comes from the project,
can span several days, and can be edited).

Adjustment:

- The project records the installation start and end; every product unit
  delivered for the project gets the same period. A unit's period can
  still be edited
  ([web-admin WA-5-2](web-admin-adjustment.md#wa-5-2-product-detail),
  [WA-3-1](web-admin-adjustment.md#wa-3-1-project-detail)).

What should you do:

- **Set on the project.** When an update moves an active project into the
  `installation` stage and `installationStartedAt` is empty, the project
  service sets it to now; when an update moves it from `installation` to a
  later stage and `installationFinishedAt` is empty, it sets that to now.
  The project update accepts both (datetime or null, end not before start)
  with `project:update`; the project response returns them.
- **Copy to the units.** Whenever either value is set or changed, the
  project service asks the sale module (exported contract) for the product
  units delivered on its order's delivery notes, then calls
  `ExportedProductService.setInstallationPeriod(serialIds, period,
  previousPeriod)`: it writes the new value of each field on each unit
  whose field is null or still equals the previous project value, so a value
  edited by hand is kept.
- **Late deliveries.** A delivery of an order whose project already has a
  period sets it on the delivered units; without one both stay null.
- **Edit by hand.** `PATCH /products/:id/units/:unitId` accepts
  `installationStartedAt` and `installationFinishedAt` (datetime or null,
  end not before start) with `product:update`; audited.
- Tests: entering and leaving `installation` set start and end, a project
  change updates untouched units and keeps edited ones, late delivery,
  end before start rejected, manual edit.

What shouln't you do:

- Do not let the project module write `product.product_units`; go through
  the product contract.
- Do not overwrite a unit value that was edited by hand.
- Do not set the period for a sale without a project; staff enter it.

What is possible blocker:

- **Stage moved back.** A project moved back into `installation` keeps its
  period; staff clear or change it by hand if needed.

**Status check (working progress)** - update as work lands:

| Item | Current state | Status |
| --- | --- | --- |
| Project installation start/end set by stage changes, editable | not present | not started |
| Copy to delivered product units, keeping hand edits | not present | not started |
| Unit installation period editable | not present | not started |

### BE-3-6 One project per sales order

Depends on: [DB-3-6](database-adjustment.md#db-3-6-project-kind-and-the-project-of-an-order).

Decision: owner (Dafrin), 2026-12-07: every sale is a project, goods as well
as services. Follow-up decisions the same day: two project kinds,
**with installation** ("Dengan pemasangan") and **without installation**
("Tanpa pemasangan"; renamed from goods/installation, which read as a choice
between goods and services), chosen on the SPH; the project is created
when the sales order is created; a renewal or add-on order joins its
existing project; the first PIC is the lead owner, else empty.

Adjustment:

- Creating a sales order creates its project in the same transaction; the
  project detail can show the whole deal
  ([web-admin WA-3-2](web-admin-adjustment.md#wa-3-2-project-as-the-hub-of-its-sales-documents),
  [WA-10-3](web-admin-adjustment.md#wa-10-3-project-link-on-sales-documents)).

What should you do:

- **Project kind on the SPH.** `projectKind` (`with_installation |
  without_installation`, required, default `with_installation`) on
  quotation create/update/revision and in responses; the sales order copies
  it. The project takes the kind of the order that created it. The kind says
  whether there is installation work on site; both kinds may carry goods and
  service lines.
- **Project per order.** Add `ExportedProjectService.createForOrder(order,
  actor, tx)` in the project module: code from the project numbering, order
  id/code, quotation code, lead, customer snapshot, title, contract value =
  order grand total, kind from the order, stage `preparation`, PIC = the
  lead owner when they hold `project:update`, otherwise **null** (the
  column is already nullable). The sale module calls it from the order
  create use case inside the order's transaction (`SalesOrderService`),
  through the exported contract only, and stores the returned id on the
  order (`sale.orders.project_id`).
- **Renewal and add-on orders join their project.** A quotation may name an
  existing project (`projectId`, optional; validated through
  `ExportedProjectService.assertProjectOfCustomer(projectId, customerId)`:
  live, not cancelled, same customer). Its order then **does not create a
  project**: the order gets that `project_id` and the project's contract
  value grows by the order total
  (`ExportedProjectService.attachOrder(projectId, order, tx)`). The licence
  renewal action (BE-3-4 contracts) prefills the renewal SPH with the
  contract's project. `project.projects.order_id` stays the order that
  created the project.
- **Stages and closing by kind.** `with_installation`: the stages and
  the closing evidence of today (function test, training, signed BAST).
  `without_installation`: stages `preparation` → `delivery` →
  `handover` → `warranty`; closing needs a signed BAST only
  (`REQUIRED_EVIDENCE` becomes a map per kind). Moving a project without
  installation to `installation`, `testing` or `training` is refused
  (`project.stageNotForKind`, en/id).
- **Changing the kind** (`PUT /projects/:id` with `kind`, `project:update`, audited):
  to `with_installation` at any time before the project is closed (the
  installation stages appear; extra installation work is billed through an
  add-on SPH on the same project); back to `without_installation` only
  while there is no installation, function-test or training evidence and the
  stage is `preparation`, `delivery` or `handover`
  (`project.kindChangeBlocked`, en/id). Orders keep the kind they were
  sold with; the project's kind is the one that rules stages and closing.
- `POST /projects` goes (no aliases; nothing is deployed). `PUT
  /projects/:id` keeps editing PIC, site and dates; PIC stays required for
  closing the project, not for creating it.
- **Cancelling an order** that created its project cancels the project in
  the same transaction when the project is still in `preparation` with no
  evidence, task, BAST, warranty, licence, cost, ticket or other order;
  otherwise the order cancel is refused with `sale.orderHasProjectWork`
  (en/id), replacing `SalesOrderHasProjectError`. Cancelling a renewal or
  add-on order only lowers the project's contract value by its total.
- **Sales summary.** `GET /projects/:id/sales-summary` (guard
  `project:read`; money fields `null` without `invoice:read`): lead (id,
  code), **every order of the project** (the creating order first, then
  renewals and add-ons by date), each with its quotation (id, code, revision,
  status) and order (id, code, status, total),
  invoices (id, number, date, due date, total, paid, outstanding, status),
  down payments and receipts (id, number, date, amount), delivery notes (id,
  number, date, warehouse name, status), returns (id, number, date, status),
  totals (contract value, invoiced, paid, outstanding). The project service
  reads them through the sale module's exported services
  (`ExportedOrderService`, `ExportedInvoiceService`; new read-only methods
  by order id) and the finance/payment contracts it already uses; no cross-schema
  query.
- **Ticket filter.** `GET /tickets` accepts `projectId` (the ticket module
  already stores `project_id`; add the list filter if it is missing).
- **Project on sales responses.** Quotation (won), order, invoice and
  delivery-note detail responses carry `project: { id, code, stage } |
  null`, through `ProjectLookupService`.
- Seeders: every seeded sales order gets its project (idempotent).
- Tests: order create makes exactly one project (also on retry); an order
  of a quotation that names a project joins it and creates none; a project
  of another customer is refused; cancel rules for the creating and the
  joining order; stages and closing without installation (BAST only);
  kind changes in both directions with their guards; summary
  permissions (money hidden without `invoice:read`); no project for a
  failed order. Re-run `bun docs/architecture/gen-role-permission.ts`.

What shouln't you do:

- Do not let the sale module write `project.*` tables; call the exported
  project service.
- Do not create the project after the order commits in a second request.
- Do not keep `POST /projects` "just in case".

What is possible blocker:

- **One transaction across modules.** The order insert (sale) and the project
  insert (project) share one transaction passed through the contract, the
  same pattern as other cross-module writes.

**Status check (working progress)** - update as work lands:

| Item | Current state | Status |
| --- | --- | --- |
| Project kind on SPH/order/project, stages and closing per kind, kind change rules | one kind; closing always needs test, training, BAST | not started |
| Project created with the order (same transaction) | `POST /projects` by hand | not started |
| Renewal/add-on order joins its project (`projectId` on the SPH) | one project per order only | not started |
| Order cancel rules with the project | cancel refused while a live project exists | not started |
| `GET /projects/:id/sales-summary` | not present | not started |
| `project` on quotation/order/invoice/delivery responses, ticket `projectId` filter | not present | not started |

## BE-4 Customer

Module `src/app/customer`.

### BE-4-1 CRM customers

Depends on [DB-4-1](database-adjustment.md#db-4-1-customer-company-image).

Adjustment:

- One paginated list serves personal customers and companies; one create call
  stores person, optional company and addresses; create sends a portal
  invitation instead of credentials.

What should you do:

- **Unified list endpoint.** Add one server-paginated endpoint, e.g.
  `GET /customers?kind=all|personal|company`, returning a common row DTO:
  `id`, `kind`, `name`, `contact`, `code`, `type`, `phone`, `status`,
  `createdAt`, `imageUrl`. Both `customer.customers` and
  `customer.companies` are in the same Postgres schema, so the repository can
  UNION them with a mapped shape, whitelisted sort fields (`name`, `code`,
  `status`, `createdAt`, `type`) and a stable id tie-breaker.
- **Image URL.** Company photo upload/delete gated on `customer:update`;
  return a presigned URL for a company image. Resolution order: company image,
  company owner/user image; personal rows use the account image. Batch-presign
  per page, never one request per row. Return `null` when no image exists (the
  web falls back to DiceBear).
- **Create contract.** Extend `createCustomerSchema` so the optional company
  carries full company data (legal name, type, NPWP/tax ID, email, phone,
  website) and one primary address each, written through
  [BE-2-1](#be-2-1-location-address-service). Create the Better Auth user, person,
  company, ownership and addresses in one service transaction (or a composite
  create endpoint). No partial customer when the company or address step
  fails.
- **Invitation.** Stop emailing username/password on customer create. Issue
  the portal invite token and send the existing invitation email, whose link
  is `${WEB_CUSTOMER_PORTAL_URL}/reset-password?token=...`. Require `WEB_CUSTOMER_PORTAL_URL`; surface a
  configuration error when missing. Add a resend-invite action. Keep
  credentials only for an explicit password reset.
- **Routes.** Keep `/customers/people` and `/customers/companies`; the company
  endpoint remains for edits and imports.
- Run the customer backend tests and `bun docs/database/validate-dbml.ts`.

What shouln't you do:

- Do not rename backend `/customers/people` and `/customers/companies` routes
  to match the UI label; `Personal` is a UI term.
- Do not create a person, then update the company, then add addresses in
  separate unguarded calls.
- Do not email a plaintext password when an invitation link is expected.
- Do not presign per row in a loop.
- Do not lose the existing company edit path, imports or owner handling.

What is possible blocker:

- **Unified pagination.** The UNION must map differing columns
  (`customer_type` vs `company_type`, person account email vs company email,
  owner contact) and support a common sort whitelist.
- **Filter semantics.** Personal and company rows have different `type`
  vocabularies (`individual|contact` vs `company|government|partner`); the
  type filter depends on the selected kind or exposes one combined list.
- **Contact field.** A company row has no single email/phone; decide whether
  `contact` shows the owner, the company email/phone, or both.
- **One-call atomicity.** Current `newCompany` only supports name/type;
  extending it and adding addresses needs a transaction or composite service.
  Invite-mail failure must not fail the create, as today.
- **Invitation vs credentials.** Switching to portal invitations changes the
  create response, mail templates and tests; `WEB_CUSTOMER_PORTAL_URL` becomes required.
- **DiceBear reachability.** The compose network exposes DiceBear only to the
  backend (`http://dicebear:3000`). Either the web uses a public
  `VITE_AVATAR_API_URL` or the backend proxies avatar rendering.

**Status check (working progress)** - update as work lands:

| Item | Current state | Status |
| --- | --- | --- |
| Unified customer list endpoint | two list endpoints | not started |
| Company image upload + presign | no upload or presigned read | not started |
| Atomic person + company + addresses | inline company is name/type only; addresses are separate calls | not started |
| Portal invitation on create | create emails credentials | not started |

## BE-5 Automation

Module `src/app/automation` and the `webhook` edge ([ADR-0034](../../architecture/decisions/ADR-0034-open-api-mcp-and-webhooks.md)).

### BE-5-1 Remove the WhatsApp and n8n integrations

Depends on [DB-5-1](database-adjustment.md#db-5-1-remove-the-whatsapp-assistant-tables);
decision [ADR-0034](../../architecture/decisions/ADR-0034-open-api-mcp-and-webhooks.md).

Adjustment:

- All code written for WhatsApp (WAHA) and n8n is deleted. Publishers keep
  publishing business events; [BE-5-2](#be-5-2-event-feed-and-webhooks) decides
  where they go.

What should you do:

- **WhatsApp.** Delete from `apps/backend/src/app/automation/`:
  `adapters/waha.ts`, `adapters/openai-compatible.ts`,
  `controllers/whatsapp.controller.ts`, `controllers/faq.controller.ts`,
  `services/whatsapp.service.ts`, `services/assistant.service.ts`,
  `services/faq.service.ts`, `services/exported-whatsapp-webhook.service.ts`,
  `repositories/whatsapp.repository.ts`, `repositories/faq.repository.ts`,
  `queues/whatsapp.queue.ts`, `queues/whatsapp.worker.ts`,
  `utils/assistant.ts`, the `whatsapp*` contracts and errors, and their
  tokens in `constants/di.ts`, `container.ts` and `index.ts`.
- **Webhook edge.** Remove `/webhooks/whatsapp` from
  `src/app/webhook/` (controller, contract, service); `/webhooks/xendit` and
  `/webhooks/singapay` stay.
- **n8n.** Delete `adapters/n8n-webhook.ts`; remove `n8nWebhookUrl` and
  `n8nWebhookSecret` from `config/schemas/config.schema.ts` and
  `config/loaders/config.loader.ts`, and every WAHA/AI variable name from the
  env examples. Rewrite the `license.due` cron comment (it no longer goes to
  n8n).
- **Topics.** Remove `whatsapp.handoff` from the topic list in
  `contracts/outbox.contract.ts`.
- **Notification channel.** Remove `'whatsapp'` from
  `NOTIFICATION_CHANNEL_VALUES` and every caller.
- **Docs and tests.** Remove the WhatsApp/FAQ OpenAPI tags
  (`src/http/openapi-tags.ts`, `test/unit/openapi-modules/automation.ts`),
  `test/unit/whatsapp-assistant.test.ts`, the matrix rows in
  `test/authorization/permission-matrix.test.ts`; regenerate
  `docs/architecture/role-permission.md`; remove the dead `api` locale keys.
- Remove the WhatsApp/FAQ permissions from the role grants (and the seeded
  roles) if no other route uses them.

What shouln't you do:

- Do not remove publishers' `outbox.publish(...)` calls; only the receiver
  changes.
- Do not remove the ticket channel `whatsapp` or the WhatsApp lead source.
- Do not keep the AI adapter "for later"; an unused adapter is dead code.

What is possible blocker:

- **Payment and product references.** `payment/services/gateway-checkout.service.ts`
  and `product/services/product-listing.service.ts` mention WhatsApp (a
  contact link or copy). Check each one: a `wa.me` link built from a phone is
  not the integration and may stay.
- **M04 UAT and decisions.** `docs/adjustment/1-validasi/` and
  `2-keputusan/` describe the assistant; mark them superseded by ADR-0034
  instead of editing history.

**Status check (working progress)** - update as work lands:

| Item | Current state | Status |
| --- | --- | --- |
| WhatsApp assistant, FAQ and queue removed | deleted (also `LeadService.captureFromChat`, `ProductListingService.matchProducts`) | implemented (ERP-0301, 2026-12-07, UAT pending) |
| `/webhooks/whatsapp` removed | only xendit and singapay remain | implemented (ERP-0301, 2026-12-07, UAT pending) |
| n8n adapter and config removed | adapter, delivery queue/worker, manual send and `N8N_*`/`WAHA_*`/`AI_*` gone; events are recorded only until BE-5-2 | implemented (ERP-0301, 2026-12-07, UAT pending) |
| Permissions, OpenAPI tags, tests cleaned | `whatsapp:*` removed from catalog and grants; `role-permission.md` regenerated | implemented (ERP-0301, 2026-12-07, UAT pending) |

### BE-5-2 Event feed and webhooks

Depends on [DB-5-2](database-adjustment.md#db-5-2-business-events-and-webhooks)
and [BE-5-3](#be-5-3-personal-api-keys) (keys read the feed).

Adjustment:

- Business events are readable as a feed and pushed to registered webhooks.
  Who sees an event is decided by the read permission of its topic.

What should you do:

- **Publisher.** Rename the outbox service to an event service
  (`EventService.publish(topic, aggregate, payload, { dedupeKey })`), same
  call shape; it inserts into `automation.events` and one `pending` delivery
  per active webhook subscribed to the topic whose creator may read it.
- **Topic permissions.** One constant map `topic -> permission`:
  `quotation.*` → `quotation:read`; `invoice.*`, `receipt.recorded` →
  `invoice:read`; `lead.*` → the lead read permission; `license.due` → the
  licence read permission; `supplier_bill.*` → the bill read permission;
  `sales_return.*` / `purchase_return.*` → their return read permissions;
  `service_ticket.updated` → `ticket:read`. Exact names are checked against
  the permission catalog; a topic without a mapping fails at startup.
- **New topics.** Publish `quotation.submitted`, `quotation.approved`,
  `quotation.won`, `quotation.lost` from `quotation.service.ts` at those
  transitions, with the quotation code, revision, customer and totals.
- **Feed.** `GET /events?after=<id>&limit=&topic=` (guard `erp`, accepts
  personal keys): ascending by `id`, only topics the caller can read, limit
  max 500, response carries `nextCursor`. Exposed (see
  [BE-5-4](#be-5-4-exposed-endpoints-and-mcp-server)).
- **Webhook routes** (guard `integration:manage`): under `/automation/webhooks`
  (`/webhooks/*` belongs to the inbound provider edge): `GET`, `POST`, `PATCH /:id`, `DELETE /:id` (soft), `POST /:id/rotate-secret`
  (returns the secret once), `POST /:id/test` (sends a `webhook.test` event),
  `GET /:id/deliveries`, `POST /deliveries/:id/resend`. Creating a webhook
  rejects topics its creator cannot read.
- **Delivery worker.** BullMQ queue in `automation/queues/`: POST the JSON
  body `{ id, topic, version: 1, occurredAt, aggregate: { type, id }, data }`
  with headers `X-Webhook-Id`, `X-Webhook-Timestamp`,
  `X-Webhook-Signature: sha256=<hex HMAC-SHA256(secret, timestamp + "." +
  body)>`; 10 s timeout; any 2xx is success; retry with backoff 8 times over
  about 24 h, then `failed`. Before each attempt re-check that the creator is
  active and still has the topic's permission; otherwise mark the delivery
  `failed` with the reason and deactivate the webhook.
- **Retention job.** Daily: soft-delete events older than 90 days, then purge
  them with their deliveries.
- Rename `outbox.controller.ts` routes and contracts accordingly; tests for
  signing, permission filtering, retry and deactivation.

What shouln't you do:

- Do not send to a webhook whose creator lost the permission or was
  deactivated.
- Do not include fields the topic permission does not cover (for example cost
  prices in a quotation event).
- Do not follow redirects or call private network addresses from the worker
  (SSRF); block `localhost`, private ranges and link-local addresses.

What is possible blocker:

- **Ordering.** Retries can deliver out of order; consumers dedupe on
  `X-Webhook-Id` and order by `occurredAt`. Document it on the API docs page.
- **Volume.** One delivery row per event and webhook; the 90-day purge keeps
  it bounded.

**Status check (working progress)** - update as work lands:

| Item | Current state | Status |
| --- | --- | --- |
| Event service + topic permission map | `EventService` (same call shape) + `TOPIC_PERMISSIONS`, checked at startup | implemented (ERP-0301, 2026-12-07, UAT pending) |
| Four new quotation topics | submitted, approved, lost from `QuotationService`; won after the sales order commit | implemented (ERP-0301, 2026-12-07, UAT pending) |
| `GET /events` feed | cursor feed, roles ∩ key scope, limit 500, `nextCursor`; exposed | implemented (ERP-0301, 2026-12-07, UAT pending) |
| Webhook routes + delivery worker | `/automation/webhooks/*`, BullMQ worker (HMAC, 10 s, 8 attempts ≈ 24 h, SSRF guard, creator re-check); live-checked with a local receiver | implemented (ERP-0301, 2026-12-07, UAT pending) |
| Retention job | daily purge of events older than 90 days with their deliveries | implemented (ERP-0301, 2026-12-07, UAT pending) |

### BE-5-3 Personal API keys

Depends on [DB-5-3](database-adjustment.md#db-5-3-personal-api-keys-audit-and-mcp-settings).

Adjustment:

- Every staff member can create keys that act as themselves, with their live
  permissions cut down to a scope. Machine keys (`website`, `licensing`) stay
  company-owned.

What should you do:

- **Config.** Add `personal` to `betterAuthApiKeyPlugin`
  (`references: 'user'`, prefix `epk_`, metadata on, rate limit 120 per
  minute, `enableSessionForAPIKeys` stays off).
- **Routes** (guard `erp+session`; a key can never manage keys):
  `GET /integrations/api-keys` (own keys; with `integration:manage` every
  key, personal and machine, with type, owner, context, scope, expiry,
  `lastUsedAt`, status), `POST /integrations/api-keys` (personal, for the
  caller only: `name`, `context`, `contextLabel`, `scope`, `expiresAt` or
  null for "Never"; returns the plaintext once), `POST /:id/revoke` (own key,
  or any key with `integration:manage`). Machine key create/revoke keeps its
  current logic but moves under this prefix for the single table
  ([web-admin WA-4-1](web-admin-adjustment.md#wa-4-1-api-keys)).
- **Validation.** Staff only (an internal organization role); customer and
  investor portal users get 403. `scope` must be a subset of the caller's
  current permissions; default all of the caller's `:read` permissions.
  `expiresAt` must be in the future. At most 10 active personal keys per user.
- **Guard.** Extend `src/authorization/elysia-auth.ts`: when there is no
  session and the request has `Authorization: Bearer epk_…`, verify the key,
  load the user and their member roles **live**, refuse a disabled or banned
  user, and check each route requirement against roles **and** the key scope.
  The resolved context carries `apiKeyId`. Routes that need a person mark
  `session: 'required'` and refuse keys: `/users/me*`, password and 2FA, key
  management, invitations, user/role administration.
- **Audit.** Every audit write takes `apiKeyId` from the context
  ([DB-5-3](database-adjustment.md#db-5-3-personal-api-keys-audit-and-mcp-settings)).
- **Rate limit.** Better Auth's per-key limit; a 429 uses the shared envelope.
- Tests: scope subset, live demotion, disabled user, session-only refusal,
  key cannot create a key, audit carries the key id.

What shouln't you do:

- Do not let an admin create a personal key on someone else's behalf.
- Do not cache the resolved permissions of a key longer than the existing
  role cache.
- Do not accept `website` or `licensing` keys on the `erp` guard.

What is possible blocker:

- **Better Auth API.** `verifyApiKey` with `permissions` checks Better Auth's
  own permission statements, not ERP roles; the ERP check stays in the guard,
  Better Auth only verifies the secret, expiry and rate limit.
- **Licence page move.** `subscription/api-keys` disappears in the same
  change as WA-4-1.

**Status check (working progress)** - update as work lands:

| Item | Current state | Status |
| --- | --- | --- |
| `personal` key config | `epk_`, `references: 'user'`, metadata on, 120/min, expiry bounds widened (Never or any future date) | implemented (ERP-0301, 2026-12-07, UAT pending) |
| Key routes under `/integrations/api-keys` | `user` module: list, scope options, create personal, revoke; licence keys at `/integrations/api-keys/licensing` (project module, `integration:manage`); website keys still created by `scripts/create-website-api-key.ts`, listed and revoked in the table | implemented (ERP-0301, 2026-12-07, UAT pending) |
| Guard accepts personal keys, live roles ∩ scope | `erpGuard` key path (`personal-api-key.ts`): live creator row + web-admin gate, header or first membership, roles and scope, 401/429; HTTP-checked on a throwaway backend | implemented (ERP-0301, 2026-12-07, UAT pending) |
| Session-only route marking | `session: 'required'` on invitations, user and member administration, organization update/delete, key management | implemented (ERP-0301, 2026-12-07, UAT pending) |
| Audit `apiKeyId` | request context (`src/http/request-context.ts`) filled by the guard, copied by `AuditService` | implemented (ERP-0301, 2026-12-07, UAT pending) |

### BE-5-4 Exposed endpoints and MCP server

Depends on [BE-5-3](#be-5-3-personal-api-keys) and
[DB-5-3](database-adjustment.md#db-5-3-personal-api-keys-audit-and-mcp-settings).

Adjustment:

- Only routes marked as exposed are offered to outside programs: in a
  filtered API document and as MCP tools. The full `/docs` stays internal.

What should you do:

- **Marker.** Add `exposed: true` to the route detail of the chosen routes
  (through `domainPlugin`, so it lands in the OpenAPI operation as
  `x-exposed: true`).
- **Initial exposed set.** Quotation: list, get, create revision, submit,
  approve, send, share-link/PDF. Invoice: list, get, PDF. Customer: list,
  get. Product: list, get. Events: `GET /events`. Each operation has an
  `operationId`, a business description and examples.
- **Filtered document.** `GET /integrations/api-docs/openapi.json` (guard
  `erp+session`, every staff member) returns only `x-exposed` operations, each
  with its required permission.
- **MCP server.** `POST/GET /mcp` with the official MCP TypeScript SDK
  (Streamable HTTP, stateless), authenticated with a personal key
  (`Authorization: Bearer epk_…`, the same guard as BE-5-3). One tool per
  exposed operation that is enabled in `automation.mcp_tools`; input schema
  from the route's zod schema; the tool runs the same service call as the
  route, so permission, scope, ownership and audit apply unchanged. Write
  tools carry the MCP `destructiveHint`/`readOnlyHint` annotations. When
  `mcp_enabled` is false the endpoint answers 503.
- **Server instructions.** The MCP `instructions` and every tool description
  state that the server only serves the company's business data and actions,
  and that quotations change only through revisions that need the owner's
  approval.
- **MCP settings routes** (guard `integration:manage`): `GET/PUT
  /integrations/mcp` (server switch, URL, tool list with enabled flag and
  read/write kind), `PUT /integrations/mcp/tools/:name`.
- **Quotation rules for API callers.** A revision can only be created from a
  quotation that is not `approved` or `sent`; submit requires the existing
  approval flow; `send` keeps requiring `approved`. No API-only shortcut.

What shouln't you do:

- Do not generate tools for every route; only exposed and enabled ones.
- Do not let the MCP endpoint accept a session cookie or a machine key.
- Do not expose invoice create/issue or any finance posting in the initial
  set; an invoice is final.

What is possible blocker:

- **SDK fit with Elysia/Bun.** The SDK's Streamable HTTP transport works on
  web `Request`/`Response`; verify it with the installed SDK version before
  committing to stateless mode, and record the version in
  `docs/architecture/stack-compatibility.md`. **Checked 2026-12-07
  (ERP-0301):** `@modelcontextprotocol/sdk` 1.32.2,
  `WebStandardStreamableHTTPServerTransport` stateless with JSON responses
  works on Bun 1.4; tool input schemas are the routes' OpenAPI JSON Schemas
  (references inlined), so no zod version coupling.
- **Zod versions.** Tool input schemas must come from the same zod the
  contracts use; check compatibility with the SDK's expected schema form.

**Status check (working progress)** - update as work lands:

| Item | Current state | Status |
| --- | --- | --- |
| `exposed` marker + initial set | `routeDoc({ exposed })` → `operationId`, `x-exposed`, `x-permission`; 17 operations. **Open:** request/response examples are the schemas, no hand-written examples yet | implemented (ERP-0301, 2026-12-07, UAT pending) |
| Filtered OpenAPI document | `GET /integrations/api-docs/openapi.json` from `/docs/json` in-process | implemented (ERP-0301, 2026-12-07, UAT pending) |
| `/mcp` server with per-tool switch | MCP SDK 1.32.2, Streamable HTTP stateless JSON; key only; 503 when off; calls replay the route; live-checked | implemented (ERP-0301, 2026-12-07, UAT pending) |
| MCP settings routes | `GET/PUT /integrations/mcp`, `PUT /integrations/mcp/tools/:name` | implemented (ERP-0301, 2026-12-07, UAT pending) |

## BE-6 Notification

Module `src/app/notification`.

### BE-6-1 ERP notifications without n8n

Depends on [BE-5-2](#be-5-2-event-feed-and-webhooks) and
[DB-5-3](database-adjustment.md#db-5-3-personal-api-keys-audit-and-mcp-settings)
(customer email switches).

Adjustment:

- What reached people only through n8n now has a minimum delivery from the
  ERP itself.

What should you do:

- **Staff, in-app plus email** (through `ExportedNotificationService.notify`
  and the shared mail queue) to the owner of the record: `lead.created`,
  `lead.follow_up_due`, `quotation.follow_up_due`, `license.due`,
  `supplier_bill.due`, `service_ticket.updated`, and `quotation.submitted` to
  holders of `quotation:approve`.
- **Customer, email** with React Email templates in both languages:
  `quotation.sent` (share link/PDF), `invoice.issued` (invoice link),
  `receipt.recorded` (receipt). Each is sent only when its
  `customer_email.<topic>` switch is on (default on).
- **Feed only:** `supplier_bill.recorded`, `sales_return.updated`,
  `purchase_return.updated`.
- **Switch routes** (guard `integration:manage`): `GET/PUT
  /integrations/notifications` for the customer email switches.
- Keep the cron workers (`license-due`, `lead-follow-up`,
  `supplier-bill-due`); they publish the event and trigger the notification.

What shouln't you do:

- Do not send a customer email when its switch is off; a webhook consumer may
  send WhatsApp instead.
- Do not log email bodies or links.

What is possible blocker:

- **Mail transport.** The shared mail queue logs and drops mail when no
  transport is configured (development); production needs SMTP settings.

**Status check (working progress)** - update as work lands:

| Item | Current state | Status |
| --- | --- | --- |
| Staff notifications for the listed topics | `EventNotificationService` (notification module): in-app `automation.business_event` + email to owners / permission holders | implemented (ERP-0301, 2026-12-07, UAT pending) |
| Customer emails with per-topic switch | React Email `NoticeEmail` (en/id copy) for quotation sent (share link), invoice issued, receipt recorded. **Open:** the invoice email carries no PDF link yet | implemented (ERP-0301, 2026-12-07, UAT pending) |
| Switch routes | `GET/PUT /integrations/notifications` | implemented (ERP-0301, 2026-12-07, UAT pending) |

## BE-7 Task

New module `src/app/task` ([ADR-0035](../../architecture/decisions/ADR-0035-task-module.md)).

### BE-7-1 Task module

Depends on: [DB-6-1](database-adjustment.md#db-6-1-task-schema). Decision:
[ADR-0035](../../architecture/decisions/ADR-0035-task-module.md).

Adjustment:

- A new module `apps/backend/src/app/task/` owns every task; the HR and
  project task code moves there.

What should you do:

- **Module shape** (`elysia-module`, `elysia-layered-architecture`,
  `elysia-tsyringe`, `tsyringe`): `container.ts` (`registerTask`),
  `index.ts` (`taskModule()`), `constants/di.ts`, `contracts/`,
  `repositories/task.repository.ts`, `services/task.service.ts`,
  `services/exported-task.service.ts`, `controllers/task.controller.ts`,
  `controllers/my-task.controller.ts`, `errors/task.errors.ts`,
  `queues/task-due.{queue,worker}.ts`. Register in `src/index.ts`, mount in
  `src/app/app.ts`, add the `Task` OpenAPI tag.
- **Routes** (`domainPlugin`, guard `erp`, permissions `task:*` as today):
  - `GET /tasks` (paginated; filters `projectId`, `assigneeEmployeeId`,
    `status`, `due`, `search`; BE-1-1 sort), `POST /tasks`, `GET /tasks/:id`,
    `PUT /tasks/:id`, `POST /tasks/:id/status`, `POST /tasks/:id/assign`,
    `DELETE /tasks/:id` (soft delete);
  - `GET /tasks/me`, `POST /tasks/me`, `PUT /tasks/me/:id`,
    `POST /tasks/me/:id/status`, `DELETE /tasks/me/:id` for the employee
    portal, carrying today's self-service rules (own tasks, plus the project
    tasks the portal lets a field employee add on a project they work on).
- **Rules moved, not changed:** project task create/assign checks the
  project through the project module's exported contract (exists, not
  cancelled, caller has access); the assignee through the HR contract
  (active employee with a login, B-45); `stage`/`position`/`field_start_time`
  only with a project; done sets `done_by`/`done_at`.
- **`ExportedTaskService`** (repository-only facade) for other modules:
  `seedStageTasks(projectId)`, `listByProject(projectId)`,
  `progressOf(projectIds)`, `hasActiveTask(employeeId, projectId)`,
  `hasTaskInProject(employeeId, projectId)`,
  `doneCount(employeeIds, from, to)`, `activeTaskProjects(employeeId)`,
  `fieldStartTime(employeeId, projectId, date)`.
- **Callers move to the facade:** project create (stage seeding), project
  detail and the customer portal presenter (task list, progress),
  `employee-advance.service.ts` and `expense-claim.service.ts`
  (`hasActiveTask`, `hasTaskInProject`, now by employee id),
  `work-report.service.ts` (`doneCount` replaces `doneTasks` +
  `tasksDoneBy`), `employee-portal.service.ts` (`activeTaskProjects`).
  Remove those methods from `ProjectLookupService` and the project
  repository.
- **Delete** the HR task controller, service, repository methods, contracts
  and DI tokens (`task.controller.ts`, `task.service.ts`,
  `task-response.contract.ts`, the task part of `hr-records.*` and
  `task-salary.repository.ts`), the project task endpoints in
  `project.controller.ts` and `portal-project.controller.ts`, their service
  methods, `project/queues/task-due.*`, and their tests; move the tests that
  still apply to the task module.
- **Reminders:** the moved `task-due` worker scans every live task with a due
  date that is not done or cancelled and notifies the assignee's user.
- Re-run `bun docs/architecture/gen-role-permission.ts` (routes moved).

What shouln't you do:

- Do not leave aliases for the old routes; one URL per endpoint.
- Do not let the project module inject `TaskService` or the task repository;
  only `ExportedTaskService`.
- Do not change the `task:*` permission names or grants.
- Do not change the customer portal response; progress and the task list
  keep their shape.

What is possible blocker:

- **Service cycle.** Task needs project (validation) and project needs task
  (seeding, progress). Only the repository-only facade breaks it; check the
  container registration order.
- **Assignee by employee.** Finance and HR callers now pass an employee id
  instead of a user id; each caller must resolve it first.
- **Field start time.** Lateness measured from `field_start_time` must read
  it through the facade; confirm where the site check-in computes it before
  moving.

**Status check (working progress)** - update as work lands:

| Item | Current state | Status |
| --- | --- | --- |
| `task` module with `/tasks` and `/tasks/me` | tasks split across HR and project | not started |
| `ExportedTaskService` and moved callers | `ProjectLookupService` task methods | not started |
| Old task code and routes removed | present | not started |
| `task-due` reminders for every task | project tasks only | not started |

## BE-8 Warehouse

Module `src/app/warehouse`.

### BE-8-1 Warehouse update in one PUT

Depends on: — (the address shape follows
[BE-2-1](#be-2-1-location-address-service) when it lands).

Adjustment:

- The warehouse edit dialog saves the warehouse data and its address in one
  request ([web-admin WA-7-2](web-admin-adjustment.md#wa-7-2-warehouse-detail)).

What should you do:

- Add `PUT /warehouses/:id` with one strict body: `name`, `isDefault`,
  `isActive` (required), `responsibleEmployeeId` (optional; omitted keeps the
  current value) and `address` (required key: the address object, or `null`
  to remove the address). `code` and `organizationId` stay rejected as
  unknown keys.
- The service updates the warehouse row and upserts or soft-deletes its 1:1
  address in one transaction, with today's rules: default demotion, active
  checks, PIC validation, warehouse-admin permission. One audit entry
  `warehouse.updated` carries both changes.
- Return the warehouse detail shape of `GET /warehouses/:id`.
- Remove `PATCH /warehouses/:id`, `PUT /warehouses/:id/address` and
  `DELETE /warehouses/:id/address` with no alias (nothing is deployed,
  ADR-0024 Q34); `GET /warehouses/:id` already returns the address. Update
  `lib/warehouse-api.ts` in web-admin in the same change
  (`updateWarehouse` takes the full body; `upsertWarehouseAddress` goes).
- Update the OpenAPI schemas, the controller and service tests, and re-run
  `bun docs/architecture/gen-role-permission.ts`.

What shouln't you do:

- Do not keep the old routes next to the new one.
- Do not write the warehouse and the address in two transactions.
- Do not change create (`POST /warehouses`) or the storage routes.

What is possible blocker:

- **Address shape change.** [BE-2-1](#be-2-1-location-address-service) moves
  addresses to `location.addresses`; whichever lands second adapts the
  `address` part of this body.

**Status check (working progress)** - update as work lands:

| Item | Current state | Status |
| --- | --- | --- |
| `PUT /warehouses/:id` with data and address in one transaction | `PUT /warehouses/:id` writes the row, default demotion and 1:1 address in one transaction (ERP-0310) | implemented |
| Old routes removed, web helper updated | `PATCH /warehouses/:id` and `GET`/`PUT`/`DELETE /warehouses/:id/address` removed; `lib/warehouse-api.ts` PUTs the full body | implemented |

### BE-8-2 Warehouse units and goods value

Depends on: [BE-9-1](#be-9-1-models-and-units-per-kind) (unit
tables), [DB-8-1](database-adjustment.md#db-8-1-model-and-unit-tables-per-kind).

Decision: owner, 2026-12-05: a warehouse holds **units** (product and
component units) and **material quantities**; a product or component
catalog item has no relation to a warehouse.

Adjustment:

- The warehouse detail and the Stock page list the units in a warehouse
  (one row per unit) and the material balances, each with its value
  ([web-admin WA-7-2](web-admin-adjustment.md#wa-7-2-warehouse-detail),
  [WA-8-7](web-admin-adjustment.md#wa-8-7-stock)).
- The warehouse value is the cost of its units in stock plus the value of
  its material balances.

What should you do:

- **Unit lists across catalog items:**
  - `GET /products/units` (product module) and
    `GET /inventory/component-units` (inventory module), `okPaginated`.
    Filters: `storageWarehouseId`, `status` (default `in_stock`), `productModelId` /
    `componentModelId`, `categoryId`, `binId`, `search` (serial number, item
    name, SKU); sortable by serial number, item name, `acquiredOn`.
  - Row: unit id and serial number, item id, name, SKU and cover, status,
    storage warehouse id and name, bin, `acquiredOn`, `supplierWarrantyExpiresOn`
    and `unitCost` (IDR minor units; `null` without `product:read_cost`).
    Warehouse names come from the warehouse module contract, one grouped
    call per page.
  - Guard `stock:read`, scoped to the caller's warehouses like
    `GET /stock` today (an app admin sees every warehouse, a person in
    charge only theirs).
  - Register `/products/units` before `/products/:id` (static segment
    first) and keep the per-item lists of
    [BE-9-1](#be-9-1-models-and-units-per-kind) as they are.
- **Material balances.** `GET /stock` returns material balances only
  (after [DB-8-1](database-adjustment.md#db-8-1-model-and-unit-tables-per-kind)
  `inventory.stocks` holds materials only), filterable by `warehouseId`,
  and adds `averageCost` and `totalValue` per row for callers with
  `product:read_cost` (otherwise `null`).
- **Warehouse value.** `GET /stock/valuation` computes each warehouse's
  `totalValue` as material balance values plus the sum of `unit_cost` of
  the product and component units `in_stock` in it, through
  `ExportedProductService.unitValueByWarehouse(warehouseIds)` and the
  inventory component-unit repository; split the response into
  `productUnitsValue`, `componentUnitsValue` and `materialsValue`. Money
  through `@ims-erp/common/money`. Each warehouse also carries `assets` and
  `assetsValue` (book value of the live `inventory.items` located there, any
  kind; ERP-0314, owner 2026-12-07), and the response an overall
  `assetsValue`; assets are fixed assets, so they stay out of `totalValue`
  and `grandTotal`.
- **Warehouse counts.** `GET /warehouses/:id` returns `productUnits` and
  `componentUnits` (units `in_stock`) and `materials` (materials with a
  quantity above 0), through the product and inventory exported contracts;
  the warehouse module reads neither schema.
- **No catalog per warehouse.** Drop `warehouseId` and per-warehouse
  `quantityOnHand` from `GET /products` and `GET /inventory/components`;
  their rows carry `unitsInStock` (all warehouses) only.
- Update the OpenAPI schemas, re-run
  `bun docs/architecture/gen-role-permission.ts`, and add tests (unit lists
  with and without `product:read_cost`, warehouse scope for a person in
  charge, valuation sums, counts).

What shouln't you do:

- Do not add a warehouse filter, warehouse quantity or warehouse value to a
  product or component catalog row.
- Do not compute values in the browser or from a second request per row.
- Do not return cost to a caller without `product:read_cost`.
- Do not let the warehouse module read `product` or `inventory` tables;
  use their exported contracts.

What is possible blocker:

- **Unit cost.** `unit_cost` is set at goods receipt, Add unit and
  create with a first unit; units created by the data move need a cost
  (seeders set it; nothing is deployed).
- **Valuation shape.** The Finance inventory account and
  `GET /stock/valuation` must agree after the change; compare them in the
  tests.

**Status check (working progress)** - update as work lands:

| Item | Current state | Status |
| --- | --- | --- |
| `GET /products/units`, `GET /inventory/component-units` | ERP-0322: both lists, SQL-paged, PIC-scoped through `readableWarehouseIds`/`narrowWarehouses`, `unitCost` `null` without `product:read_cost` | implemented |
| `GET /stock` material balances with value | ERP-0322: `GET /stock/balances` lists materials only (`materialId`, `search`), PIC-scoped, `averageCost`/`totalValue` `null` without `product:read_cost` | implemented |
| `GET /stock/valuation` includes unit cost | ERP-0322: rows are material balances paged in SQL (`materialId`); per warehouse and in total `productUnitsValue`, `componentUnitsValue`, `materialsValue` (units `in_stock` at their own cost). Finance inventory account comparison test still open | implemented |
| `GET /warehouses/:id` unit and material counts | ERP-0322: `productsCount`/`componentsCount` count units `in_stock`, `materialsCount` materials with quantity above 0 (field names kept) | implemented |
| No `warehouseId` on product and component catalog lists | `GET /products?warehouseId=` returns `quantityOnHand`; still read by `warehouse-item-table.tsx` until W5 retires it | not started |

### BE-8-3 Remove warehouse organization links

Depends on: [DB-7-1](database-adjustment.md#db-7-1-remove-warehouse-organization-links).

Adjustment:

- Warehouse organization links are removed; with one organization
  ([ADR-0031](../../architecture/decisions/ADR-0031-single-organization.md)),
  every live warehouse is available to it
  ([web-admin WA-7-2](web-admin-adjustment.md#wa-7-2-warehouse-detail)).

What should you do:

- Remove `GET`/`POST /warehouses/:id/organizations` and
  `DELETE /warehouses/:id/organizations/:organizationId`, their service and
  repository methods (`listOrganizations`, link/unlink), errors and audit
  actions.
- Replace the link checks with "the warehouse exists and is live":
  `ExportedWarehouseService.isLinked`, `WarehouseService.assertWarehouseReachableByOrg`,
  `StockService.assertWarehouseLinkedFor` (stock and adjustment controllers)
  and `ItemCustodyService` (`isLinked`). Keep each caller's not-found
  semantics.
- `GET /warehouses/linked` returns every live warehouse with its storages
  (the asset, adjustment and stock movement pickers in web-admin keep
  calling it). Keep the path to avoid churn; rename it only with an owner
  decision.
- PIC validation (`assertPicAssignable`): any live, non-terminated employee;
  drop the linked-organization check.
- Remove `listWarehouseOrganizations`, `linkWarehouseOrganization`,
  `unlinkWarehouseOrganization` from web-admin `lib/warehouse-api.ts` and
  the `WarehouseOrganizationsTab` with its locale keys.
- Update tests, OpenAPI, and re-run
  `bun docs/architecture/gen-role-permission.ts`.

What shouln't you do:

- Do not widen warehouse writes: they stay application-admin-only.
- Do not change the person-in-charge (manager) routes.
- Do not drop the table before every reader is gone (same change as
  [DB-7-1](database-adjustment.md#db-7-1-remove-warehouse-organization-links)).

What is possible blocker:

- **Unlink guard.** Unlink was rejected while an organization had open
  borrowings in the warehouse; that rule goes with the links. Confirm no
  other flow relies on it.

**Status check (working progress)** - update as work lands:

| Item | Current state | Status |
| --- | --- | --- |
| Link routes, services and web helpers removed | `GET`/`POST /warehouses/:id/organizations`, `DELETE .../:organizationId`, service/repository link methods, `WarehouseLinkConflictError`, the inventory unlink-guard chain, `lib/warehouse-api.ts` link helpers and `WarehouseOrganizationsTab` + locale keys removed (ERP-0311); `warehouse.linked`/`warehouse.unlinked` stay in `AUDIT_ACTIONS` as historical (no longer written) so old audit rows stay filterable | implemented |
| Reachability checks without links | `StockService.assertWarehouseLive` (stock receipt/issue, adjustment create/import), `ItemCustodyService.assertLocation` and `ExportedWarehouseService.warehouseExists` answer "exists and not soft-deleted" (not-found semantics kept); `assertWarehouseReachableByOrg`/`isLinked` removed; PIC = any live, non-terminated employee (ERP-0311) | implemented |
| `/warehouses/linked` returns every live warehouse | path kept, `erp` guard, every live warehouse with storages (ERP-0311) | implemented |

## BE-9 Inventory

Module `src/app/inventory` (with the product contract, [ADR-0036](../../architecture/decisions/ADR-0036-catalog-and-serial-tables.md)).

### BE-9-1 Models and units per kind

Depends on: [DB-8-1](database-adjustment.md#db-8-1-model-and-unit-tables-per-kind).

Decision: [ADR-0036](../../architecture/decisions/ADR-0036-catalog-and-serial-tables.md).

Adjustment:

- Products, components and materials are three catalogs with their own
  routes. A catalog row of a product or component is a **model**
  (`product.product_models`, `inventory.component_models`); a real product
  or component is a **unit** (`product.product_units`,
  `inventory.component_units`) with stock 1 while `in_stock` and 0 once it
  leaves; a returned unit goes back to 1. Materials are quantities
  ([web-admin WA-5-1](web-admin-adjustment.md#wa-5-1-products)). Table
  names decided by the owner on 2026-12-06.
- Every unit has a detail read and an update, for the unit detail pages
  ([web-admin WA-5-4](web-admin-adjustment.md#wa-5-4-product-unit-detail),
  [WA-8-14](web-admin-adjustment.md#wa-8-14-component-unit-detail)).

What should you do:

- **Naming.** Rename the Drizzle tables, repositories, services, contracts
  and DTOs with the tables: `productModels` / `productUnits`,
  `componentModels` / `componentUnits` (for example
  `ProductUnitRepository`, `ExportedProductService.resolveProductUnit`,
  `ExportedInventoryService.resolveComponentUnit`). The URL segments stay
  `/products` and `/inventory/components` for the models, and the sub-
  resource is `/units`; request and response fields use `productModelId`,
  `componentModelId`, `productUnitId`, `componentUnitId`, while the
  document-line pair stays `itemType` + `itemId`.
- **Routes.**
  - Products (product module): `/products` (model CRUD, images, website
    listing) and `/products/:id/units`: `GET` (list), `POST` (add unit),
    `GET /products/:id/units/:unitId` (unit detail) and
    `PATCH /products/:id/units/:unitId` (bin, notes, installation period).
  - Components (inventory module): `/inventory/components` (model CRUD,
    images) and `/inventory/components/:id/units` with the same `GET`,
    `POST`, `GET /:unitId` and `PATCH /:unitId` (bin, notes).
  - **Unit detail fields** (both): the list fields below plus the model
    (id, name, SKU, cover), customer warranty end (`warrantyExpiresOn`),
    project id and name (product units, through the project contract),
    purchase order and goods receipt ids and codes (through the procurement
    contract), `unitCost` (`null` without `product:read_cost`), notes,
    created at; component units add `installedIn` (product unit id, serial
    number, product model name) and the install history
    ([BE-10-1](#be-10-1-install-and-remove-component-units)). A unit id that
    does not belong to the model in the path answers `404`.
  - **Unit update.** `PATCH` takes only `binId`, `notes` and, for product
    units, `installationStartedAt` / `installationFinishedAt` (marked as
    edited, [BE-3-5](#be-3-5-installation-period-from-the-project)); the
    bin must belong to the unit's storage warehouse and is rejected while
    the unit is outside a warehouse. Serial number, status, storage
    warehouse and customer change only through receipts, movements,
    deliveries and returns. Guard `product:update`; audit
    `product.unitUpdated` / `inventory.componentUnitUpdated`.
  - Materials (inventory module): `/inventory/materials` (catalog CRUD).
  - Lists use `okPaginated`; the product and component catalog lists
    return `unitsInStock` (all warehouses, never per warehouse: a catalog
    item has no warehouse), the material list returns its quantity,
    filterable by warehouse. Units per warehouse are
    [BE-8-2](#be-8-2-warehouse-units-and-goods-value). Nothing is deployed (ADR-0024 Q34):
    the old `productKind` filter and `/products` serving components and
    materials go without aliases.
  - **Unit list fields** (both unit lists): serial number, status,
    warehouse, bin, `acquiredOn` (procurement date),
    `supplierWarrantyExpiresOn`, customer id and name (product units),
    `installationStartedAt` / `installationFinishedAt` (product units) or
    the current install with its product
    unit and date (component units, through the product contract);
    filters `status`, `storageWarehouseId`, `serialNumber`; sortable.
- **Create with a first unit.** `POST /products` and
  `POST /inventory/components` accept an optional `serialNumber`. With it,
  `storageWarehouseId` (and optional `binId`) is required, the storage
  warehouse of that unit (catalog items have no warehouse,
  [DB-8-2](database-adjustment.md#db-8-2-material-storage-warehouse)); the service creates the catalog item and
  its first unit `in_stock` with an opening receipt movement valued at
  `purchasePrice`, in one transaction. Without it, only the catalog item.
  `POST /inventory/materials` accepts an optional opening quantity and
  warehouse instead.
- **Storage warehouse of a unit** (owner decision 2026-12-06,
  [DB-8-1](database-adjustment.md#db-8-1-model-and-unit-tables-per-kind)):
  units carry `storageWarehouseId` (nullable) and no `warehouseId`. Every
  status change sets it in the same write: receipt, Add unit, create with a
  first unit, customer return, a found lost unit and a removed component
  set it (required with `in_stock`); transfer changes it; delivery, issue,
  install, loss, purchase return and warranty claim clear it and `binId`;
  `damaged` keeps it when the unit stays in a warehouse and clears it
  otherwise. The status maps reject a write that breaks this rule (the
  database checks are the backstop).
- **Goods receipt creates units.** A purchase order line names the catalog
  item and a quantity. Receiving a product or component line requires one
  serial number per unit; posting creates each unit `in_stock` in the
  receipt warehouse and bin at the PO line cost, with `acquiredOn` = the
  receipt date and `supplierWarrantyExpiresOn` from the receipt line
  (optional supplier warranty end date, applied to every unit of the
  line), and records the unit ids on the receipt line, in one transaction. A material line adds quantity.
- **Delivery picks units.** Quotations, orders and invoices name the
  catalog item; the delivery note picks units of that item `in_stock` (one
  per unit) and moves them to `sold`, setting the customer; the installation period comes from
  the project ([BE-3-5](#be-3-5-installation-period-from-the-project)). A customer return names the delivered
  units and puts the same units back `in_stock`.
- **Movements.** Issue, transfer, adjustment and purchase return of a product
  or component name units; materials name a quantity. A unit never
  exists twice: `serialExists` rejects a serial number already used in the
  same unit table.
- **Ownership.** Product unit status and location are written by the
  product module; inventory movements change them through
  `ExportedProductService` (`moveProductUnit`, `resolveProductUnit`).
  Component units, materials and stock quantities belong to inventory;
  sale and procurement call `ExportedInventoryService` and
  `ExportedProductService`, never their repositories.
- **Status transitions.** Replace `SERIAL_STATUS_TRANSITIONS` with one map per
  unit table (component units add `installed`, see
  [BE-10-1](#be-10-1-install-and-remove-component-units)); add `lost` ->
  `in_stock` for a found unit, reached only through an adjustment
  increase (owner decision 2026-12-05); drop `pre_order`
  (purchase orders no longer create provisional units; the open PO
  quantity is the order).
- **Item references.** Every endpoint that took `productId` takes `itemType`
  (`product | component | material`) and `itemId`, plus unit ids where a
  real item moves; responses return the catalog name, SKU and serial
  number.
- **Composition.** Rows are `itemType` (`component | material`) + `itemId`
  + quantity:
  - `GET /products/:id/components` is paginated (`okPaginated`) with
    `itemType`, `search` (name, SKU), `categoryId`, `brandId` and sorting,
    and returns the catalog name, SKU, category, unit and, per row, units
    in stock (component) or quantity on hand (material);
  - `POST /products/:id/components` adds one row (rejects an item already
    listed), `PATCH /products/:id/components/:rowId` changes the quantity,
    `DELETE` removes it (soft delete), all with `product:update`;
  - `PUT /products/:id/components` (whole list) stays for the create
    dialog.
- **Opening import.** One import per catalog; product and component imports
  take one row per unit, the material import one row per quantity.
- Update the OpenAPI schemas, `gen-role-permission.ts`, seeders and the
  product, inventory, sale, procurement and finance tests (create with and
  without a unit, receipt of n units, delivery picks, return to stock,
  unit reuse rejected, lost unit found again, material quantity flows).

What shouln't you do:

- Do not give a product or component a quantity, or a material a unit.
- Do not let a delivery, issue or install take a unit that is not
  `in_stock`.
- Do not create a new unit on a customer return; reuse the delivered one.
- Do not write another module's tables; go through the exported contracts.

What is possible blocker:

- **One transaction across modules.** Receipt posting (procurement), product
  unit creation (product) and component unit or material stock
  (inventory) must commit together. Pass one database transaction through
  the exported contracts, or add that pattern once for this case.
- **Size.** Sale, procurement, finance and project endpoints all change their
  item reference; land per module together with
  [DB-8-1](database-adjustment.md#db-8-1-model-and-unit-tables-per-kind).
- **Opening value.** A first unit created from the dialog uses
  `purchasePrice`; a zero price values it at 0 until a costing correction.

Owner decisions (2026-12-07, I6 open questions):

1. **Cost of products and components is specific identification.** The
   cost of a unit that leaves (delivery COGS, issue, supplier return, lost or
   damaged adjustment) is that unit's `unit_cost`: filled from the goods
   receipt / purchase order price, or typed by the user on an opening unit or
   an adjustment increase. Serialized kinds have no moving average; the
   moving average stays for materials only.
2. **Adjustments on serialized items.** A decrease picks units and marks them
   `lost` or `damaged`; an increase takes new serial numbers and creates
   `in_stock` units with a user-entered cost. The units are written to
   `inventory.stock_adjustment_item_units`. Materials keep the quantity
   adjustment.
3. **Order.** I6 (this section) is finished before I7.

**Status check (working progress)** - update as work lands:

| Item | Current state | Status |
| --- | --- | --- |
| Catalog routes per kind | `/products`, `/inventory/components`, `/inventory/materials` | implemented (ERP-0317) |
| Model and unit tables renamed in code (`productModels`, `productUnits`, `componentModels`, `componentUnits`) | renamed; `inventory.item_serials` dropped, its readers moved to the unit tables | implemented (ERP-0316/0292/0295) |
| Unit routes per kind; create with first unit | `GET/POST /:id/units` per catalog | implemented (ERP-0317; ERP-0320: a unit created by Add unit, create with a first unit or import posts a one-piece `receipt` with reference `unit_opening` and its `movement_units` row) |
| Unit detail (`GET /:unitId`) and update (`PATCH /:unitId`) per kind | per catalog | implemented (ERP-0317) |
| `storageWarehouseId` set and cleared with every status change | unit status maps (`unitWriteViolation`) on every receipt, delivery, return and manual move | implemented (ERP-0320) |
| Goods receipt creates units | one unit per serial on the catalog's unit table, supplier warranty per line, `goods_receipt_item_units` + `movement_units` | implemented (ERP-0320) |
| Delivery picks units; return reuses them | delivery sells `in_stock` units of the warehouse (picker `GET /sales/delivery-notes/serials?itemType&itemId`); customer returns take back only units sold to the return's customer; supplier returns move the same unit rows; line `_units` + `movement_units` recorded | implemented (ERP-0320) |
| `itemType` + `itemId` on document endpoints | quotation, order, invoice, delivery, return, PR, PO, receipt, purchase return; rows since ERP-0316 backfilled | implemented (ERP-0320: sale, procurement, manual receipt/issue and adjustment lines take the pair; part 5 dropped line `product_id` on sale, procurement, `stock_adjustment_items`, `movements` and `documents` (these two keep `catalog_item_*`; their `item_id` is the asset item) after a repeat backfill, migrations `20261207063147` and `20261207063203`; ERP-0321 (I7) moved `finance.journal_lines`, `finance.supplier_bill_items` and `project.lead_items` to the pair after a repeat backfill (migration `20261207065555`) and dropped their `product_id` (`20261207065600`); posting lines take `itemType`/`itemId`, the billable order line carries `itemType`, `StockService.postMovement`/`postManual` take `itemId`) |
| Unit-aware stock | `inventory.stocks` is material-only (`product_id` dropped, scope indexes on `material_id`, product/component rows removed by migration `20261207001746`); product and component stock = units on hand (`in_stock` available, `damaged` held), shown on `GET /stock/balances` (`itemType` per row) and `GET /stock/valuation` at the units' own cost; a unit movement writes the ledger row only (`balance: null`) | implemented (ERP-0320) |
| COGS by specific identification (owner 2026-12-07) | a unit leaving (delivery, manual issue) is costed at its own `unit_cost`, read before the movement; materials keep the moving average; finance posting through its existing contract | implemented (ERP-0320) |
| Adjustments on serialized items (owner 2026-12-07) | a product/component line names `removedUnits` (`in_stock` units of the warehouse, each `lost` or `damaged`) and `addedSerialNumbers`; the draft stores them in `stock_adjustment_item_units` (`serial_number`, `outcome`); posting: lost -> one `adjustment_out` at the units' own cost + journal, damaged -> stays on hand without a movement, added -> new `in_stock` units at the line cost (set at approval) through one `adjustment_in` with `movement_units`, except a serial of a `lost` unit of the same item, which is found (`lost -> in_stock`) at its own cost through its own `adjustment_in` and needs no line cost; opening import takes one row per unit (`serial` column, quantity 1, one cost per item); materials keep the quantity adjustment | implemented (ERP-0320) |
| Seeded units have an opening movement | `seedUnitOpenings`: every seeded unit on hand gets a one-piece `receipt` (`unit_opening`) + `movement_units`; installed/sold seeded units have none (no warehouse, no document) | implemented (ERP-0320) |
| Product unit writes through the product contract | `ExportedProductService.productUnitLedger()`; component units through the inventory repository | implemented (ERP-0320) |
| Cross-module writes in one transaction | unit writes run inside the document transaction (`tx` passed through the contract) | implemented (ERP-0320; unit test with a snapshotting transaction double, plus a one-off check on a throwaway database: unit writes inside a failed transaction were rolled back) |

### BE-9-2 Material storage warehouse

Depends on: [DB-8-2](database-adjustment.md#db-8-2-material-storage-warehouse),
[BE-9-1](#be-9-1-models-and-units-per-kind) (material routes).

Decision: owner, 2026-12-05: only materials carry a storage warehouse;
products and components are stored through their units.

Adjustment:

- A material created with a storage warehouse can only be stocked in that
  warehouse; "All warehouses" (null) keeps today's behaviour
  ([web-admin WA-8-4](web-admin-adjustment.md#wa-8-4-materials)).
- A product or component unit is placed in the storage warehouse given
  when it is created (create with a first unit, Add unit, goods receipt);
  its `storage_warehouse_id` changes only through transfers and is cleared
  when it leaves the warehouse ([BE-9-1](#be-9-1-models-and-units-per-kind));
  there is no catalog-level limit.

What should you do:

- `POST /inventory/materials` and `PATCH /inventory/materials/:id` accept
  `storageWarehouseId` (uuid or null; default null), validated through the
  warehouse module's exported contract (live warehouse). Every material
  response returns `storageWarehouseId`.
- **Changing it** on update is rejected while the material has quantity in
  another warehouse; the error names the warehouse that still holds stock.
- **Enforcement.** An inventory service guard `assertMaterialStorableIn
  (materialId, warehouseId)`, called from every write that puts a material
  into a warehouse: stock receive, transfer in (target warehouse),
  adjustment increase, opening stock import, opening quantity on create and
  goods receipt posting. A material limited to another warehouse fails with
  `inventory.storageWarehouseMismatch`, translated in `en` and `id`.
- Optional list filter `GET /inventory/materials?storableIn=<warehouseId>`
  (null or that warehouse), for the stock forms' material pickers.
- **Archiving a warehouse** is rejected while a live material is limited to
  it (owner decision 2026-12-05); the error lists the materials.
- Update the OpenAPI schemas and tests (create, update with and without
  stock elsewhere, each write path, archive rejected), and re-run
  `bun docs/architecture/gen-role-permission.ts` if a route changes.

What shouln't you do:

- Do not add `storageWarehouseId` to products or components.
- Do not move or block existing stock when the field is set.
- Do not let the warehouse module read `inventory.materials`; the archive
  check goes through `ExportedInventoryService`.
- Do not add a permission; the field follows the material create and update
  permissions.

What is possible blocker:

- **Write path coverage.** Every inventory and procurement path that adds
  material stock must call the guard; list the paths in the tests.

**Status check (working progress)** - update as work lands:

| Item | Current state | Status |
| --- | --- | --- |
| `storageWarehouseId` on material create/update/response | create/update accept it (live warehouse); change refused while another warehouse holds stock (`inventory.materialStockElsewhere`) | implemented (ERP-0318) |
| Guard on every material stock write | `assertMaterialStorableIn` in every inbound `postMovement` (receipt, goods receipt, adjustment in, return in, transfer in, transfer target), adjustment draft increase, opening import row, opening quantity on create (`inventory.storageWarehouseMismatch`) | implemented (ERP-0318) |
| `storableIn` material filter | `GET /inventory/materials?storableIn=` | implemented (ERP-0318) |
| Archive rejected while materials are limited to the warehouse | `warehouse.hasMaterials` via `ExportedInventoryService.materialsLimitedTo` | implemented (ERP-0318) |

### BE-9-3 Component and material categories

Depends on: [DB-8-3](database-adjustment.md#db-8-3-component-and-material-category-tables),
[BE-9-1](#be-9-1-models-and-units-per-kind) (component and material
routes).

Decision: owner, 2026-12-05: products, components and materials each have
their own category list.

Adjustment:

- Components and materials get their own category routes in the inventory
  module; `/product-categories` serves product categories only
  ([web-admin WA-8-12](web-admin-adjustment.md#wa-8-12-component-categories),
  [WA-8-13](web-admin-adjustment.md#wa-8-13-material-categories)).

What should you do:

- Add `/inventory/component-categories` and
  `/inventory/material-categories` to the inventory module, each with the
  shape of `product-category.controller.ts`: `GET` (paginated
  `okPaginated`, `page`, `limit`, `search` on name, `isActive`,
  sorting), `POST`, `PATCH /:id`, `DELETE /:id` (soft delete). Guards are
  the same as the product categories today: `product:read`,
  `product:create`, `product:update`, `product:archive`.
- Controller, service and repository per table in `app/inventory/`; zod
  contracts in `contracts/`; errors in `errors/`
  (`inventory.categoryNameTaken`, `inventory.categoryInUse`,
  `inventory.categoryNotFound`, translated in `en` and `id`).
- **Archive** is rejected while a live component (or material) uses the
  category, like product categories today.
- **Catalog writes.** `POST`/`PATCH /inventory/components` and
  `/inventory/materials` validate `categoryId` against their own category
  table (intra-module, no cross-module contract); the list `categoryId`
  filters and the composition list `categoryId` filter
  ([BE-9-1](#be-9-1-models-and-units-per-kind)) read the table of the
  row's `itemType`.
- `/product-categories` reads and writes `product.product_categories`
  only; the product catalog validates against it as today.
- Register the controllers in `index.ts`, mount them in `app/app.ts`,
  update the OpenAPI schemas, re-run
  `bun docs/architecture/gen-role-permission.ts`, and add tests (CRUD,
  duplicate name, archive in use, permission denied, catalog write with a
  category of the wrong kind).

What shouln't you do:

- Do not make the inventory module read `product.product_categories` or
  the product module read the new tables.
- Do not add a `kind` parameter to `/product-categories` or one shared
  category route for every kind.
- Do not add new permissions; categories follow the catalog grants.

What is possible blocker:

- **Website.** `/products/public/v1/catalog` categories come from
  `product.product_categories`; components and materials are not on the
  website, so nothing changes there. Verify the public category list
  after the data move.

**Status check (working progress)** - update as work lands:

| Item | Current state | Status |
| --- | --- | --- |
| `/inventory/component-categories` CRUD | paginated list, create, update, archive (in use refused) | implemented (ERP-0318) |
| `/inventory/material-categories` CRUD | same shape | implemented (ERP-0318) |
| Component and material writes validate their own categories | own table, `inventory.categoryNotFound` (422) for another kind's id | implemented (ERP-0318) |

## BE-10 Product

Module `src/app/product`.

### BE-10-1 Install and remove component units

Depends on: [DB-9-1](database-adjustment.md#db-9-1-installed-component-history),
[BE-9-1](#be-9-1-models-and-units-per-kind).

Decision: [ADR-0036](../../architecture/decisions/ADR-0036-catalog-and-serial-tables.md)
(installed components owned by the product module, with history).

Adjustment:

- A product unit lists its installed component units; installing takes a
  component unit out of stock, removing puts it back (or marks it damaged)
  ([web-admin WA-5-4](web-admin-adjustment.md#wa-5-4-product-unit-detail),
  [WA-8-2](web-admin-adjustment.md#wa-8-2-component-detail),
  [WA-8-14](web-admin-adjustment.md#wa-8-14-component-unit-detail)).

What should you do:

- `GET /products/:id/units/:unitId/installed-components` (`okPaginated`;
  current installs by default, `includeRemoved=true` adds the removed ones;
  `search` by serial number or component name; sortable by installed at,
  newest first by default), returning per row the component model (id,
  name, cover), the component unit id and serial number, installed and
  removed at and by (user names), reason and `outOfComposition`. The
  component unit list and detail return where it is installed now
  (`installedIn`); the component unit detail also returns its install
  history (product unit id, serial number, product model name, installed
  and removed at and by, reason), read from the product module's exported
  contract (`ExportedProductService.listInstallsOfComponentUnit`).
- `POST /products/:id/units/:unitId/installed-components`
  (`componentUnitId`, optional `notes`): the product service checks the
  component unit through `ExportedInventoryService` (`in_stock`, not
  installed elsewhere). **Compatibility is a warning, not a rule** (owner
  decision 2026-12-05): a component outside the product's composition is
  installed when the request carries `acknowledgeIncompatible: true`;
  without it the service answers `409` with
  `product.componentNotInComposition` (translated in `en` and `id`) so the
  UI can ask for confirmation. The install records `out_of_composition`.
  It moves the component unit to `installed`
  through the inventory contract (stock 0) and writes the install, in one
  transaction.
- `POST /products/:id/units/:unitId/installed-components/:installId/remove`
  (`reason`: `replaced | repair | damaged | other`, `storageWarehouseId`
  (required unless the reason is `damaged`), optional `binId`, `notes`):
  sets `removed_at` and moves the component unit back to `in_stock` with
  that storage warehouse, or to `damaged` when the reason is `damaged`
  (storage warehouse kept when given, empty when the part is not kept). The warehouse is chosen by the technician who removes the part,
  also for a field replacement on a sold gate (owner decision 2026-12-05). Replacing a part is a remove plus an
  install.
- A sold or issued product unit keeps its installs; its components stay
  `installed`. A returned product unit keeps them too.
- Permissions: read with `product:read`; install and remove with
  `product:update` (no new permission). Audit `product.componentInstalled`
  and `product.componentRemoved`.
- Component unit transitions: `in_stock` -> `installed`; `installed` ->
  `in_stock`, `damaged`.
- OpenAPI, tests (install, out-of-composition install needs the
  acknowledgement, double install
  rejected, remove to stock and to damaged), and
  `bun docs/architecture/gen-role-permission.ts`.

What shouln't you do:

- Do not let an installed component unit be delivered, issued or installed
  again until it is removed.
- Do not change the catalog composition from an install.
- Do not let the product module write `inventory.component_units`.

What is possible blocker:

- None. Compatibility (warning) and the removed part's warehouse (chosen by
  the technician) were decided by the owner on 2026-12-05.

**Status check (working progress)** - update as work lands:

| Item | Current state | Status |
| --- | --- | --- |
| Install and remove routes with history | `GET/POST /products/:id/units/:unitId/installed-components`, `POST …/:installId/remove`; component unit list/detail return `installedIn` and `installHistory`; audit `product.componentInstalled` / `product.componentRemoved` | implemented (ERP-0319) |
| `installed` status and transitions | written through the inventory port (`installComponentUnit`, `releaseComponentUnit`) in the install transaction; `COMPONENT_UNIT_TRANSITIONS` guard | implemented (ERP-0319) |
| Compatibility warning with acknowledgement | 409 `product.componentNotInComposition` without `acknowledgeIncompatible`; `out_of_composition` stored | implemented (ERP-0319) |

## BE-11 Ticket

Module `src/app/ticket`.

### BE-11-1 Service history per unit

Depends on: [DB-10-1](database-adjustment.md#db-10-1-ticket-unit-references),
[BE-9-1](#be-9-1-models-and-units-per-kind).

Decision: owner, 2026-12-06: the product and component unit detail pages
show the unit's service history.

Adjustment:

- A service ticket names the product unit or component unit it is about,
  and the ticket list can be filtered by unit, so the unit detail pages can
  list its service history
  ([web-admin WA-5-4](web-admin-adjustment.md#wa-5-4-product-unit-detail),
  [WA-8-14](web-admin-adjustment.md#wa-8-14-component-unit-detail)).

What should you do:

- **Resolve the unit on create and update.** When a ticket carries a
  `serialNumber` (staff form, customer portal), resolve it through
  `ExportedProductService.resolveProductUnitBySerial` and then
  `ExportedInventoryService.resolveComponentUnitBySerial`; store the match
  in `productUnitId` or `componentUnitId` (at most one). No match keeps the
  typed serial number only, as today. Replace `itemSerialId` in the
  contracts and responses with `productUnitId` and `componentUnitId`.
- **Warranty check.** The existing check (serial -> shipped delivery note ->
  project -> warranty certificate) reads the unit through the same
  contracts instead of `inventory.item_serials`.
- **List filter.** `GET /tickets` accepts `productUnitId` and
  `componentUnitId` (uuid, mutually exclusive; `422` when both), combined
  with the existing filters, sorting and `okPaginated`. Rows already carry
  code, type, reported at, complaint, in warranty, status, assignee and
  resolved at. Guard unchanged (`service_ticket:read`).
- **Data move.** Nothing is deployed (ADR-0024 Q34): seeders write the unit
  ids directly; the migration of
  [DB-10-1](database-adjustment.md#db-10-1-ticket-unit-references) maps
  existing `item_serial_id` values to the new unit ids where the serial
  moved to a unit table.
- OpenAPI, tests (serial resolves to a product unit, to a component unit, to
  none; filter by each unit id; both ids rejected), and
  `bun docs/architecture/gen-role-permission.ts` if a route changes.

What shouln't you do:

- Do not let the ticket module read `product` or `inventory` tables; go
  through the exported contracts.
- Do not require a unit on a ticket: a customer may report a device whose
  serial is not registered.
- Do not add a second history endpoint under `/products` or
  `/inventory/components`; the ticket module owns tickets.

What is possible blocker:

- **Serial number shared by a product unit and a component unit.** Serial
  numbers are unique per unit table, not across both. When both match, the
  product unit wins and the staff form offers to change it. Confirm with
  the owner if this happens in practice.

**Status check (working progress)** - update as work lands:

| Item | Current state | Status |
| --- | --- | --- |
| `productUnitId` / `componentUnitId` resolved and stored on tickets | resolved on create (staff and portal; product unit wins); `itemSerialId` and the column dropped (`20261206222021_erp0294_drop_ticket_item_serial`); tickets have no serial edit, so there is no update path | implemented (ERP-0319) |
| `GET /tickets?productUnitId=` / `?componentUnitId=` | both filters; 422 `aftersales.ticketUnitFilter` when both | implemented (ERP-0319) |
| Warranty check through the unit contracts | `resolveProductUnitBySerial`, else `resolveComponentUnitBySerial`; `serialWarranty` removed | implemented (ERP-0319) |

## BE-12 Sale

Module `src/app/sale`.

### BE-12-1 Quotation item groups and net discount

Depends on: [DB-11-1](database-adjustment.md#db-11-1-quotation-item-groups-line-note-and-net-discount).

Decision: owner (Dafrin), 2026-12-07: the SPH format of
[web-admin WA-10-2](web-admin-adjustment.md#wa-10-2-quotation-sph-format).

Adjustment:

- Quotation lines belong to titled sections; each line has a detail/note;
  the quotation has a net discount percent on the sub total.

What should you do:

- Request/response: `sections: [{ id?, title, sortOrder, items: [...] }]`
  replaces the flat `items` (a quotation without titles sends one section
  with an empty title); each item gains `note` (string ≤ 200, nullable);
  the quotation gains `netDiscountRateBps` (0-10000) and returns
  `netDiscountAmount`, `totalAfterDiscount` and per-section `total`.
- **Totals** (service, money through `@ims-erp/common/money`, half-even to
  the sen): line total = quantity × unit price − line discount; section
  total = sum of its lines; sub total = sum of sections; net discount =
  sub total × rate; total after discount = sub total − net discount; VAT =
  total after discount × VAT rate (when enabled); grand total = total after
  discount + VAT. `discount_total` keeps the sum of line discounts plus
  the net discount.
- Revisions copy sections and notes; the sales order created from a
  quotation copies each line's section title and note onto its lines.
- Render endpoint (`/sales/public/v1/render/quotations`) and the PDF use the
  same section/summary data.
- OpenAPI, tests (totals with sections, net discount rounding, revision
  copy, order copy), en/id error keys for an invalid rate.

What shouln't you do:

- Do not keep a second, flat items contract next to the sections one.
- Do not apply the net discount per line; it is one amount on the sub total.

What is possible blocker:

- Existing quotations: nothing is deployed; the migration puts every line in
  one untitled section per quotation.

**Status check (working progress)** - update as work lands:

| Item | Current state | Status |
| --- | --- | --- |
| Sections in quotation requests/responses, line note | flat items | not started |
| Net discount rate and the new totals | per-line discount only | not started |
| Order copies section title and note | not present | not started |
