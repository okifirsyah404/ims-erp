# Database adjustment

Persistence changes behind the web adjustments. This is the lowest layer of
the adjustment spec: it references nothing below it, and every item here is
consumed by [backend-adjustment.md](backend-adjustment.md).

```text
web-admin / web-customer-portal / web-investor / web-employee / web-landing
        └── backend-adjustment.md
                └── database-adjustment.md   ← you are here
```

`docs/database/docs.dbml` is canonical: edit it first, then the Drizzle schema,
then generate one append-only migration. Every item ends with
`bun docs/database/gen-logical-references.ts` and
`bun docs/database/validate-dbml.ts` (both must print OK).

Items are grouped by the Postgres schema they change: a group is
`DB-<n> <Schema>`, an item is `DB-<n>-<m> <Title>`. Changes spread over
several schemas go in `DB-1 General`, unless one schema clearly owns them.

## Index

| ID | Section | Scope | Used by | Status |
| --- | --- | --- | --- | --- |
| **DB-1** | **[General](#db-1-general)** | | | |
| DB-1-1 | [Remove duplicate WhatsApp columns](#db-1-1-remove-duplicate-whatsapp-columns) | drop `whatsapp` where `phone` exists | [BE-3-2](backend-adjustment.md#be-3-2-crm-leads) | not started |
| **DB-2** | **[Location](#db-2-location)** | | | |
| DB-2-1 | [Polymorphic `location.addresses`](#db-2-1-polymorphic-locationaddresses) | eight address tables into one, `owner_type`/`owner_id`, `tags`, lat/long, PostGIS point | [BE-2-1](backend-adjustment.md#be-2-1-location-address-service) | not started |
| DB-2-2 | [Region centroids for the map](#db-2-2-region-centroids-for-the-map) | `centroid` point on provinces, regencies, districts and villages | [BE-2-2](backend-adjustment.md#be-2-2-map-reverse-lookup-and-geocoding) | not started |
| **DB-3** | **[Project](#db-3-project)** | | | |
| DB-3-1 | [Project cover image](#db-3-1-project-cover-image) | `cover_image_*` columns on `project.projects` | [BE-3-1](backend-adjustment.md#be-3-1-dashboard-active-project-summary) | not started |
| DB-3-2 | [Customer-first leads](#db-3-2-customer-first-leads) | `project.leads` identity columns dropped, `project.lead_items`, attachment `document_id` | [BE-3-2](backend-adjustment.md#be-3-2-crm-leads) | not started |
| DB-3-3 | [Project sites and attendance radius](#db-3-3-project-sites-and-attendance-radius) | many sites per project, radius per project (default 50 m) with an optional override per site, in metres, `site_id` on site attendance | [BE-3-3](backend-adjustment.md#be-3-3-project-sites-and-site-attendance) | implemented (ERP-0330, 2026-12-08, UAT valid) |
| DB-3-4 | [Licence contract project link](#db-3-4-licence-contract-project-link) | `project_id` on `project.license_contracts`, backfilled from `order_id` | [BE-3-4](backend-adjustment.md#be-3-4-licence-contracts-belong-to-a-project) | implemented (ERP-0330, 2026-12-08, UAT valid) |
| DB-3-5 | [Project installation period](#db-3-5-project-installation-period) | `installation_started_at` / `installation_finished_at` on `project.projects` and `product.product_units` | [BE-3-5](backend-adjustment.md#be-3-5-installation-period-from-the-project) | implemented (ERP-0330, 2026-12-08, UAT valid) |
| DB-3-6 | [Project kind and the project of an order](#db-3-6-project-kind-and-the-project-of-an-order) | `project_kind` (with/without installation) on projects, quotations, orders; `project_id` on quotations and orders | [BE-3-6](backend-adjustment.md#be-3-6-one-project-per-sales-order) | implemented (ERP-0328, 2026-12-08, UAT valid) |
| **DB-4** | **[Customer](#db-4-customer)** | | | |
| DB-4-1 | [Customer company image](#db-4-1-customer-company-image) | `image_object_key` on `customer.companies` | [BE-4-1](backend-adjustment.md#be-4-1-crm-customers) | not started |
| **DB-5** | **[Automation](#db-5-automation)** | | | |
| DB-5-1 | [Remove the WhatsApp assistant tables](#db-5-1-remove-the-whatsapp-assistant-tables) | drop conversation, message and FAQ tables; drop the `whatsapp` notification channel | [BE-5-1](backend-adjustment.md#be-5-1-remove-the-whatsapp-and-n8n-integrations) | implemented (ERP-0301, 2026-12-07, UAT pending) |
| DB-5-2 | [Business events and webhooks](#db-5-2-business-events-and-webhooks) | `automation.events` (renamed outbox), `automation.webhooks`, `automation.webhook_deliveries`, 90-day retention | [BE-5-2](backend-adjustment.md#be-5-2-event-feed-and-webhooks) | implemented (ERP-0301, 2026-12-07, UAT pending) |
| DB-5-3 | [Personal API keys, audit and MCP settings](#db-5-3-personal-api-keys-audit-and-mcp-settings) | `personal` key config in `auth.apikeys`, `audit_logs.api_key_id`, `automation.mcp_tools`, `automation.settings` | [BE-5-3](backend-adjustment.md#be-5-3-personal-api-keys), [BE-5-4](backend-adjustment.md#be-5-4-exposed-endpoints-and-mcp-server), [BE-6-1](backend-adjustment.md#be-6-1-erp-notifications-without-n8n) | implemented (ERP-0301, 2026-12-07, UAT pending) |
| **DB-6** | **[Task](#db-6-task)** | | | |
| DB-6-1 | [Task schema](#db-6-1-task-schema) | new `task` schema: `task.tasks` (employee and project tasks), `task.task_dependencies`, data copied with ids kept | [BE-7-1](backend-adjustment.md#be-7-1-task-module) | implemented (ERP-0330, 2026-12-08, UAT valid) |
| **DB-7** | **[Warehouse](#db-7-warehouse)** | | | |
| DB-7-1 | [Remove warehouse organization links](#db-7-1-remove-warehouse-organization-links) | drop `warehouse.warehouse_organizations` (single organization) | [BE-8-3](backend-adjustment.md#be-8-3-remove-warehouse-organization-links) | implemented (ERP-0311) |
| **DB-8** | **[Inventory](#db-8-inventory)** | | | |
| DB-8-1 | [Model and unit tables per kind](#db-8-1-model-and-unit-tables-per-kind) | catalogs `product.product_models`, `inventory.component_models`, `inventory.materials`; units `product.product_units`, `inventory.component_units` replace `inventory.item_serials`; `item_type` + `item_id` on document lines ([ADR-0036](../../architecture/decisions/ADR-0036-catalog-and-serial-tables.md)) | [BE-9-1](backend-adjustment.md#be-9-1-models-and-units-per-kind) | partial (ERP-0315/0291: tables and document-line columns added; ERP-0317: `product.products` dropped, gallery/composition on `product_models`; `item_serials`, product-keyed stock and document `product_id` drops I6/I7) |
| DB-8-2 | [Material storage warehouse](#db-8-2-material-storage-warehouse) | nullable `storage_warehouse_id` on `inventory.materials` (null = every warehouse); products and components are stored through their units | [BE-9-2](backend-adjustment.md#be-9-2-material-storage-warehouse) | implemented (ERP-0315) |
| DB-8-3 | [Component and material category tables](#db-8-3-component-and-material-category-tables) | new `inventory.component_categories` and `inventory.material_categories`; `category_id` of the inventory catalogs becomes an intra-schema FK; `product.product_categories` holds product categories only | [BE-9-3](backend-adjustment.md#be-9-3-component-and-material-categories) | implemented (ERP-0315) |
| **DB-9** | **[Product](#db-9-product)** | | | |
| DB-9-1 | [Installed component history](#db-9-1-installed-component-history) | `product.installed_components` (component unit in product unit, with history); `installed` component unit status | [BE-10-1](backend-adjustment.md#be-10-1-install-and-remove-component-units) | implemented (ERP-0315) |
| **DB-10** | **[Ticket](#db-10-ticket)** | | | |
| DB-10-1 | [Ticket unit references](#db-10-1-ticket-unit-references) | `product_unit_id` / `component_unit_id` on `ticket.tickets` replace `item_serial_id` | [BE-11-1](backend-adjustment.md#be-11-1-service-history-per-unit) | implemented (ERP-0316: columns added; ERP-0319: `item_serial_id` dropped) |
| **DB-11** | **[Sale](#db-11-sale)** | | | |
| DB-11-1 | [Quotation item groups, line note and net discount](#db-11-1-quotation-item-groups-line-note-and-net-discount) | `sale.quotation_sections`, `section_id`/`note` on quotation items, net discount rate on quotations, section title/note on order items | [BE-12-1](backend-adjustment.md#be-12-1-quotation-item-groups-and-net-discount) | implemented (ERP-0329, 2026-12-08, UAT valid) |

Every section carries the same three parts: **What should you do**, **What
shouln't you do**, and **What is possible blocker**, and ends with a **status
check** table.

## DB-1 General

Rules that apply to tables in several schemas.

### DB-1-1 Remove duplicate WhatsApp columns

Adjustment:

- Every table that has both `phone` and `whatsapp` drops the `whatsapp` column;
  the phone carries WhatsApp.
- `project.leads` drops **both** `phone` and `whatsapp`: a lead belongs to a
  customer, so the customer's phone is the only contact number.

What should you do:

- **Audit the duplicate contact columns.** Today the only real duplicate
  column pair is `project.leads.phone` + `project.leads.whatsapp`. Both
  columns go, together with the other lead identity columns, in
  [DB-3-2](#db-3-2-customer-first-leads); the lead's contact number is read from
  the customer by `customer_id`. Do not drop only `whatsapp` and keep `phone`
  on the lead, even if this item lands first.
- `sale` snapshots keep `whatsapp` inside historical JSON, and
  `company.contacts.contact_type`, `ticket.tickets.channel`,
  `notification.*.channel` and `project.lead_activities.activity_type` keep the
  `whatsapp` value as a channel, not as a redundant phone column. Do not delete
  those vocabularies.

What shouln't you do:

- Do not remove `whatsapp` from channel/source/activity vocabularies or from
  historical JSON snapshots; only duplicate physical contact columns go.
- Do not edit historical migrations.

What is possible blocker:

- Only `project.leads` currently has a real duplicate column. If a future table
  adds both columns, enforce this rule in review; do not remove channel enums.

**Status check (working progress)** - update as work lands:

| Item | Current state | Status |
| --- | --- | --- |
| Remove lead `phone` and `whatsapp` columns | dropped with the other lead identity columns in `20261205024409_erp0274_customer_first_leads` | implemented |

## DB-2 Location

Schema `location`.

### DB-2-1 Polymorphic `location.addresses`

Adjustment:

- Every address table (`*.addresses`, `*.*_addresses`) moves into one
  `location.addresses` table with a polymorphic relation: `owner_type` +
  `owner_id`.
- `location.addresses` gains `tags text[]` for semantic labels such as
  `default`, `home`, `warehouse`, `company`, plus `latitude`, `longitude` and
  a PostGIS `point`.
- The rule applies on every address create and update: coordinates are both
  set or both null, `point` is written in the same statement, and tags are
  normalized.
- A `project` owner may have many addresses tagged `site` (a project can run
  on several locations); the `default` tag marks the main site. Attendance per
  site lives in [DB-3-3](#db-3-3-project-sites-and-attendance-radius).

What should you do:

- **Create `location.addresses`.** In `docs/database/docs.dbml` first, then the
  Drizzle schema:
  - `id uuid pk`, `owner_type text not null`, `owner_id uuid not null`,
    `tags text[] not null default '{}'`, `label varchar(100)`, `address_line
    text not null`, `village_id uuid` (intra-schema reference to
    `location.villages`), `postal_code varchar(10)`, `contact_name text`,
    `contact_phone varchar(30)`, `rt varchar(8)`, `rw varchar(8)`,
    `latitude numeric(10,7)`, `longitude numeric(10,7)`,
    `point geometry(point,4326)`, `created_at`, `updated_at`, `deleted_at`.
  - `owner_type` vocabulary: `company` (the operating company letterhead),
    `customer_person`, `customer_company`, `supplier_person`,
    `supplier_company`, `warehouse`, `project`, `employee`. Prefix by module
    so a generic `company` cannot collide with a customer company.
  - Keep no `kind` column. Store the old kinds as tags (`residence`, `office`,
    `billing`, `shipping`, `service`, `site`, `factory`, `warehouse`,
    `head_office`, ...) and normalize to lower-case, trimmed, de-duplicated
    values.
  - Replace `is_primary` with the `default` tag. Enforce at most one live
    default per owner with a partial unique index on
    `(owner_type, owner_id) WHERE 'default' = ANY(tags) AND deleted_at IS
    NULL`.
  - Indexes: `(owner_type, owner_id)`, GIN on `tags`, GiST on `point`,
    `village_id`. Checks: `owner_type` in the vocabulary,
    `latitude BETWEEN -90 AND 90`, `longitude BETWEEN -180 AND 180`, both
    coordinates null or both present, `point` has SRID 4326.
- **Write the point once.** Keep `latitude`/`longitude` as the human-readable
  mirror (forms, print) and `point` as the spatial value, as
  `project.addresses.site_point` does today. Backfill `point` from existing
  coordinates; leave it null when both coordinates are null.
- **Migrate all eight address tables.** Preserve IDs (they are referenced by
  `project.projects.address_id` and possibly by other snapshots), map each
  row's `kind`/label into `tags`, copy `is_primary` into the `default` tag,
  copy village/postal/contact/RT-RW/coordinates, and set `owner_type` +
  `owner_id`:
  - `company.addresses` → `company`
  - `customer.addresses` → `customer_person`
  - `customer.company_addresses` → `customer_company`
  - `supplier.addresses` → `supplier_person`
  - `supplier.company_addresses` → `supplier_company`
  - `warehouse.warehouse_addresses` → `warehouse`
  - `project.addresses` → `project` (copy `site_point` into `point`)
  - `human_resource.employee_addresses` → `employee`
- **Two migration steps.** Step 1 creates `location.addresses` and keeps the
  old tables. Run a verified backfill/copy (all rows, IDs preserved, counts
  reconciled). Step 2 drops the eight old tables, after the code reads and
  writes only `location.addresses` ([BE-2-1](backend-adjustment.md#be-2-1-location-address-service)
  done). Never create-and-drop in one generated migration, and never edit an
  old migration.
- **Project main site.** Step 1 keeps `project.projects.address_id`, now
  pointing at `location.addresses.id` (logical cross-schema reference, no FK).
  Step 2 drops `project.projects.address_id`: the main site is the project
  address tagged `default`, and two sources of truth are not allowed. Every
  `project.addresses` row is copied with the `site` tag (plus `billing` /
  `other` from its `kind`); a row equal to `address_id` or `is_primary`
  gets `default`. Update the table notes and logical-reference generation.
- **Update `docs/database/` in the same change.** Edit `docs.dbml`, run
  `bun docs/database/gen-logical-references.ts`, then
  `bun docs/database/validate-dbml.ts`; both must print OK. Polymorphic
  `owner_id` is not a normal logical reference, so document the exception in
  the table note rather than teaching the generator a fake relation.
- Re-run seeds and idempotency checks (seed twice, second run inserts 0 rows).

What shouln't you do:

- Do not add a foreign key on `owner_id`; it points at many tables. Ownership
  is validated in the service layer
  ([BE-2-1](backend-adjustment.md#be-2-1-location-address-service)).
- Do not keep any of the eight per-module address tables after cutover.
- Do not drop the old tables before the backfill row counts and sampled
  village/coordinate values are verified.
- Do not store district, regency or province text; keep `village_id` and
  resolve the path.
- Do not keep both `is_primary` and a `default` tag as competing sources of
  truth; the tag plus the partial unique index wins.
- Do not use floats for money or coordinates; coordinates are
  `numeric(10,7)`, the spatial value is PostGIS `point`.
- Do not hard-delete addresses or edit historical migrations.

What is possible blocker:

- **Polymorphic integrity.** `owner_type` + `owner_id` cannot be a foreign
  key. Orphan addresses need a cleanup job when an owner is hard-deleted by
  infrastructure (feature code soft-deletes).
- **Tenant scope.** The existing address tables are company-wide, but some
  owners (warehouses, projects) are organization-scoped. Decide whether
  `location.addresses` needs a nullable `organization_id` for list scoping
  and RLS-style filtering, or whether `owner_id` is sufficient. UUID owner
  ids are globally unique, but listing "all addresses of my organization"
  becomes a cross-module lookup without a tenant column.
- **Tag vocabulary.** `tags` is free-form `text[]`, so typos create silent
  variants. Add service-side normalization and a documented canonical list
  (`default`, `home`, `office`, `billing`, `shipping`, `service`, `site`,
  `warehouse`, `company`, ...), or use a validated enum. Existing rows may
  already have conflicting primaries that break the partial unique index.
- **Address kind differences.** Company and warehouse addresses have no
  `kind`; others have different vocabularies. The tag mapping must be
  documented per source table.
- **PostGIS point.** Most existing addresses have no coordinates; the point is
  null for them. The project site point already exists and must be copied, not
  recomputed differently. Check the PostGIS extension and SRID 4326.
- **Two-step migration.** The copy and the drop cannot be one generated
  migration. The backfill must preserve IDs, handle duplicate primaries, and
  be idempotent; `docs.dbml` and Drizzle parity checks fail while both shapes
  exist.

**Status check (working progress)** - update as work lands:

| Item | Current state | Status |
| --- | --- | --- |
| `location.addresses` table | no table; addresses live in eight module tables | not started |
| Polymorphic owner relation | no `owner_type`/`owner_id` address shape | not started |
| Tags and default tag | no `tags`; each table has its own `kind`/`is_primary` | not started |
| Latitude, longitude and PostGIS point | only warehouse/project have coordinates; no shared point | not started |
| Backfill eight address tables | no copy script or row-count reconciliation | not started |
| Drop old address tables | eight tables still live | not started |
| Drop `project.projects.address_id` | single address pointer still the main site | not started |
| `docs.dbml` and generators | address tables still documented per module | not started |

### DB-2-2 Region centroids for the map

Adjustment:

- The address map (Leaflet) and the location combobox stay in sync, so every
  region level needs a point: picking a region moves the map, dropping a pin
  picks the region.

What should you do:

- Add `centroid geometry(point,4326)` (nullable) to `location.provinces`,
  `location.regencies`, `location.districts` and `location.villages`, with a
  GiST index on each. Optionally add `bbox` as four `numeric(10,7)` columns
  (`min_lat`, `min_lng`, `max_lat`, `max_lng`) on provinces, regencies and
  districts for the map zoom.
- Fill the centroids from an open dataset whose licence allows
  redistribution. Store the dataset, its source and licence next to the
  existing `apps/backend/database/seeders/raw/location/*.json` and extend
  `location.seeder.ts` to set `centroid` by region `code`, idempotently.
- Village boundary polygons are **not** added now; village from a point is the
  nearest village centroid inside the resolved district.

What shouln't you do:

- Do not generate centroids with faker or by averaging child names; this is
  canonical reference data.
- Do not store region names or coordinates on `location.addresses`; the
  address keeps `village_id` and its own point.

What is possible blocker:

- **Dataset and licence.** The current seed has only `code`, parent code and
  `name`. A dataset with centroids for about 83,000 villages must be found,
  its codes matched to the Kemendagri codes in the seed, and its licence
  checked before it is committed.
- **Missing centroids.** Some villages may have no centroid; the map then falls
  back to the district, regency or province centroid.
- **Approximation.** Nearest centroid can pick a neighbouring village near a
  border; the UI shows the result as "approximate" and the user can correct
  the combobox.

**Status check (working progress)** - update as work lands:

| Item | Current state | Status |
| --- | --- | --- |
| Region centroid columns | no coordinates on any `location.*` region table | not started |
| Centroid dataset + licence | seed JSON has code, parent and name only | not started |
| Seeder fills centroids | not started | not started |

## DB-3 Project

Schema `project`.

### DB-3-1 Project cover image

Adjustment:

- Projects carry an optional cover image, shown on the dashboard project
  carousel.

What should you do:

- Add nullable `cover_image_storage_key`, `cover_image_file_name`,
  `cover_image_content_type` and `cover_image_updated_at` columns to
  `project.projects` in `docs.dbml` first, then the Drizzle schema and one
  append-only migration.

What shouln't you do:

- Do not make the cover image required or break existing projects.
- Do not add a cross-schema reference to `document`; the storage key is owned
  by the project row, like `project.evidence`.

What is possible blocker:

- The slice needs a `docs.dbml` edit first and a generated append-only
  migration before the upload endpoint
  ([BE-3-1](backend-adjustment.md#be-3-1-dashboard-active-project-summary)) can land.

**Status check (working progress)** - update as work lands:

| Item | Current state | Status |
| --- | --- | --- |
| Project cover image columns | no `cover_image_*` columns | not started |

### DB-3-2 Customer-first leads

Adjustment:

- Leads become customer-first: `project.leads` drops `name`, `company_name`,
  `company_id`, `email`, `phone` and `whatsapp`. `customer_id` is required and
  is the lead's subject customer; `converted_at` stays the won marker.
- A lead carries items: product, component or material plus quantity.
- Lead attachments become document references, not raw storage keys.

What should you do:

- **`project.leads`, `docs.dbml` first.** Remove `name`, `company_name`,
  `company_id`, `email`, `phone`, `whatsapp`. Keep `id`, `customer_id`
  (required at the service layer; plain nullable logical reference to
  `customer.customers.id`), `source`, `status`, `needs`, `estimated_value`,
  `currency_code`, `owner_user_id`, `next_follow_up_at`, `converted_at`,
  `lost_reason`, `channel`, `reference`, `submission`, `idempotency_key`, audit
  columns and `deleted_at`.
- **`project.lead_items`.** `id`, `lead_id` (intra-schema FK), `product_id`
  (logical ref `product.product_models`), `product_kind` snapshot
  (`product|component|material`), `quantity numeric(18,3)`, `unit_price`
  nullable (integer IDR minor units), `note`, `sort_order`, timestamps,
  `deleted_at`. Product, component and material are all `product.product_models`
  rows, chosen by `product_kind`.
- **`project.lead_attachments`.** Keep `id`, `lead_id`, timestamps and
  `deleted_at`; add `document_id` (logical ref `document.documents`); drop
  `file_name`, `content_type`, `storage_key` and `size_bytes`.
- **Migration order.** Step 1 adds `lead_items` and
  `lead_attachments.document_id` and keeps the old lead columns. The data
  backfill (customer linking, attachment conversion) runs through
  [BE-3-2](backend-adjustment.md#be-3-2-crm-leads). Step 2 drops the old lead
  columns and attachment storage columns only after the backfill is verified.
- Generate append-only migrations from the updated Drizzle schema. No
  cross-schema foreign keys; cross-module IDs stay plain nullable columns
  validated by services. Run `bun docs/database/validate-dbml.ts`.

What shouln't you do:

- Do not keep any lead identity snapshot (`name`, `email`, `phone`, company) on
  `project.leads`; the customer is the single source.
- Do not add a cross-schema foreign key to `customer`, `product` or `document`.
- Do not drop old columns or storage keys before customer and document backfill
  is verified.
- Do not remove `source: 'whatsapp'`, `activity_type: 'whatsapp'`, or the
  automation WhatsApp tables; only the lead `phone`/`whatsapp` contact columns go
  ([DB-1-1](#db-1-1-remove-duplicate-whatsapp-columns)).

What is possible blocker:

- **Legacy no-email leads.** The column drop cannot proceed until staff supply
  emails for legacy leads; no fallback columns are planned.
- **Attachment data migration.** Existing files keep their keys on
  `project.lead_attachments` until the document-module copy exists.

**Status check (working progress)** - update as work lands:

| Item | Current state | Status |
| --- | --- | --- |
| Customer-first lead schema | `customer_id` is the subject; identity columns dropped in `20261205024409_erp0274_customer_first_leads` | implemented |
| Lead items table | `project.lead_items` created | implemented |
| Attachment `document_id` | `lead_attachments` keeps only `document_id`; website RFQ writes document rows | implemented |
| Drop old lead columns | dropped in the same migration; identity-only legacy rows archived (staff backfill script still open) | implemented (legacy backfill partial) |

### DB-3-3 Project sites and attendance radius

Depends on [DB-2-1](#db-2-1-polymorphic-locationaddresses) (the site address is a
`location.addresses` row with `owner_type = 'project'`).

Adjustment:

- A project can have several site locations.
- The fixed, company-wide 100 m attendance radius goes away. Every project has
  its own radius (default **50 m**), and every site of a project can override
  it with its own radius. The radius is entered in a unit the user picks
  (m or km) and is always stored in **metres**.

What should you do:

- **`project.project_sites`, `docs.dbml` first.** `id uuid pk`, `project_id
  uuid` (intra-schema FK to `project.projects`), `address_id uuid` (logical
  reference to `location.addresses.id`, nullable per the cross-module rule,
  presence checked by the location contract), `label varchar(100)`,
  `attendance_radius_meters integer` (**nullable**, check `> 0` when set;
  null means "use the project radius"), `is_active boolean not null default
  true`, `created_at`, `updated_at`, `deleted_at`. Unique
  `(project_id, address_id)` among live rows; index `project_id`.
- **Project radius.** Add `attendance_radius_meters integer not null default
  50` with check `> 0` to `project.projects`. It is the radius of every site
  of that project that has no radius of its own.
- **Effective radius.** The radius used at check-in is
  `coalesce(project_sites.attendance_radius_meters,
  projects.attendance_radius_meters)`. Changing the project radius therefore
  moves every site without an override; a site with an override keeps it.
- **Only metres in the database.** The unit is presentation only (see
  [web-admin WA-3-1](web-admin-adjustment.md#wa-3-1-project-detail)); no unit
  column.
- **Site attendance.** Add `site_id uuid` (intra-schema FK to
  `project.project_sites`, nullable for rows that predate this change) to
  `project.site_attendances`. Keep `distance_meters` and `radius_meters` as
  the snapshot taken at check-in (`radius_meters` stores the effective radius,
  so a later radius change does not rewrite history). Keep the unique
  `(project_id, employee_id, business_date)` among live rows: one visit per
  project per employee per day, whichever site was used.
- **Visit without a site point (decision Dafrin, 2026-12-04, B-49).** A
  check-in on a project with no active site point is accepted and marked for
  review ([BE-3-3](backend-adjustment.md#be-3-3-project-sites-and-site-attendance));
  the mark is stored on `project.site_attendances` (column name and type
  settled at design time), with `site_id`, `distance_meters` and
  `radius_meters` null.
- **Remove the company-wide setting.** Delete the `project.settings` row
  `site_radius_meters` (key `RADIUS_SETTING_KEY` in
  `site-attendance.repository.ts`, seeded by `project-demo.seeder.ts` and read
  by `portal-demo.seeder.ts`). The default of 50 m is the column default of
  `projects.attendance_radius_meters`, not a setting.
- **Drop `project.projects.site_name`.** The first site, created in the
  project create dialog, replaces it. Backfill: a project with `site_name` and
  no address gets a site whose label is `site_name` (no coordinates, so it
  cannot be used for check-in until a point is set).
- **Backfill sites.** Every existing project gets
  `attendance_radius_meters = 50` (the column default). Every migrated project
  address tagged `site` gets one `project_sites` row with
  `attendance_radius_meters` null (it follows the project). Existing
  `site_attendances` rows get the `site_id` of the project's default site and
  keep their old `radius_meters` snapshot (100). Nothing is deployed yet
  (ADR-0024 Q34), so moving demo projects from 100 m to 50 m only affects seed
  data.
- Two migration steps as in DB-2-1: add first, drop `site_name` after the code
  and the backfill are verified.

What shouln't you do:

- Do not store the radius in kilometres, or as a float, or with a unit column.
- Do not put the radius on `location.addresses`; attendance is a project
  concept, the address stays generic.
- Do not keep a company-wide radius setting next to the project radius; there
  are exactly two levels, project and site.
- Do not copy the project radius into each site at creation; an empty site
  radius must keep following the project.
- Do not add a cross-schema FK from `project_sites.address_id`.
- Do not drop `site_name` before every project with a value has a site.

What is possible blocker:

- **Old rows without a site.** Visits recorded before the change may belong to
  a project without coordinates; leave `site_id` null and document it.
- **GPS accuracy.** Phone GPS is usually within 5–20 m, so 50 m covers most
  sites, but indoors, in basements or between tall buildings a fix can be off
  by more and an honest check-in is refused. The project or site radius is
  the fix (set it larger where needed, smaller for a tight site); the
  check-in screen should show the reported accuracy so staff can tell why
  ([web-employee WE-2](web-employee-adjustment.md#we-2-site-check-in-with-several-sites)).
- **Radius bounds.** Agree a sensible maximum (for example 50 km) so a typo
  does not make every check-in valid; enforce it in the service and, if
  wanted, a check constraint.

**Status check (working progress)** - update as work lands:

| Item | Current state | Status |
| --- | --- | --- |
| `project.project_sites` | no table; one primary address per project | not started |
| `projects.attendance_radius_meters` (default 50) | one global `site_radius_meters` (100) | not started |
| Optional radius per site in metres | no per-site radius | not started |
| Remove the `site_radius_meters` setting | seeded setting, read at check-in | not started |
| `site_id` on site attendance | attendance measured against the primary address only | not started |
| Drop `project.projects.site_name` | free-text site name on the project | not started |

### DB-3-4 Licence contract project link

Adjustment:

- A licence contract belongs to a project, so the project detail can list
  its licences
  ([web-admin Side Nav](web-admin-adjustment.md#side-nav)).

What should you do:

- Add `project_id uuid` to `project.license_contracts`, a real foreign key to
  `project.projects.id` (both tables live in the `project` schema, so this is
  an intra-module reference). It stays nullable at the database level for
  rows that cannot be backfilled; the service requires it on every new
  contract ([BE-3-4](backend-adjustment.md#be-3-4-licence-contracts-belong-to-a-project)).
  Index it (`license_contracts_project_id_idx`).
- Backfill in the same migration: set `project_id` from the live (not
  cancelled) project with the same `order_id`.
- Update the table Note in `docs.dbml` (the contract belongs to a project;
  a renewal copies the project).
- Seeders: every seeded contract gets the project of its order.

What shouln't you do:

- Do not drop `customer_id` or `order_id`; the customer history tab and
  billing still read them.
- Do not add `project_id` to `license_applications`; applications are
  company-wide master data.

What is possible blocker:

- **Contracts without a matching project.** A contract with no `order_id`, or
  whose order has no live project, stays `project_id` null and is not
  reachable from any project detail. Nothing is deployed (ADR-0024 Q34), so
  this concerns seed and test data only; list such rows after the migration
  and fix the seeder rather than adding a fallback page.

**Status check (working progress)** - update as work lands:

| Item | Current state | Status |
| --- | --- | --- |
| `license_contracts.project_id` + index | only `customer_id` and `order_id` | not started |
| Backfill from `order_id` | none | not started |

### DB-3-5 Project installation period

Decision: owner, 2026-12-05 (the installation of a product unit comes from
its project, can take more than one day, and is recorded as a start and end
datetime; editable).

Adjustment:

- A project records when its installation started and finished; the product
  units delivered for that project take the same period
  ([BE-3-5](backend-adjustment.md#be-3-5-installation-period-from-the-project)).

What should you do:

- Add to `project.projects` (`docs.dbml` first, then the Drizzle schema and
  one append-only migration), both nullable unix-millisecond timestamps
  (`unixTimestampNullable`):
  - `installation_started_at`: "When the installation started. Set when the
    project enters the `installation` stage; editable.";
  - `installation_finished_at`: "When the installation finished. Set when the
    project leaves the `installation` stage; editable. Both are copied to the
    product units delivered for the project.";
  - check `installation_finished_at IS NULL OR installation_started_at IS
    NULL OR installation_finished_at >= installation_started_at`.
- The same two columns and check on `product.product_units`
  ([DB-8-1](#db-8-1-model-and-unit-tables-per-kind)), as the unit's
  own values; no reference column to the project.
- No backfill: nothing is deployed (ADR-0024 Q34). Seeders set a period on
  demo projects past the `installation` stage and on their delivered
  units.

What shouln't you do:

- Do not store the period as a date or a text range; two timestamps in unix
  milliseconds, shown in Asia/Jakarta.
- Do not derive the period at read time from tasks or evidence; store it.
- Do not add a cross-schema reference from units to projects.

What is possible blocker:

- None.

**Status check (working progress)** - update as work lands:

| Item | Current state | Status |
| --- | --- | --- |
| `installation_started_at`, `installation_finished_at` on `project.projects` | no installation period on the project | not started |
| The same columns on `product.product_units` | added with the check (ERP-0315); filled by the backend in BE-3-5 | implemented (ERP-0315) |

### DB-3-6 Project kind and the project of an order

Decision: owner (Dafrin), 2026-12-07: every sale is a project, goods as well
as services. Follow-up decisions the same day: two project kinds,
**with installation** ("Dengan pemasangan") and **without installation**
("Tanpa pemasangan"; renamed from goods/installation, which read as a choice
between goods and services), chosen on the SPH; the project is created
when the sales order is created; a renewal or add-on order joins its
existing project; the first PIC is the lead owner, else empty.

Adjustment:

- A project is either **with installation** or **without installation**
  (both may carry goods and services); the kind is chosen on
  the SPH and carried to the order and the project. A project can have
  several orders (the one that created it, plus renewals and add-ons)
  ([backend BE-3-6](backend-adjustment.md#be-3-6-one-project-per-sales-order)).

What should you do:

- `project.projects`: add `project_kind text not null default
  'with_installation'`, check `project_kind IN ('with_installation',
  'without_installation')`.
- `sale.quotations` and `sale.orders`: add `project_kind text not null
  default 'with_installation'` with the same check, and `project_id uuid`
  (nullable) with the note "Logical reference to project.projects.id.
  Cross-module FK intentionally omitted. Validated through the Project
  module contract. On a quotation: the existing project a renewal or add-on
  joins. On an order: the project it belongs to (created with it, or
  joined)." Index `project_id` on both.
- Backfill: every existing order with a live project gets that
  `project_id`; kinds stay `with_installation`. Nothing is deployed;
  seeders set both and seed one project without installation and one
  renewal order on an existing project.
- `docs.dbml` first, Drizzle (project and sale schemas), one append-only
  migration per schema, `gen-logical-references.ts`, `validate-dbml.ts`
  (`OK`).

What shouln't you do:

- Do not drop `project.projects.order_id`: it keeps the order that created
  the project (one live project per creating order).
- Do not add a cross-schema foreign key or `NOT NULL` on `project_id`
  (ADR-0014).
- Do not store project stages per kind in a table; the vocabulary is code.

What is possible blocker:

- None.

**Status check (working progress)** - update as work lands:

| Item | Current state | Status |
| --- | --- | --- |
| `project_kind` on projects, quotations, orders | not present | not started |
| `project_id` on quotations and orders | project points at one order only | not started |

## DB-4 Customer

Schema `customer`.

### DB-4-1 Customer company image

Adjustment:

- Customer companies carry an optional image used in the unified customer
  table.

What should you do:

- Add nullable `image_object_key` to `customer.companies` in `docs.dbml`
  first, then Drizzle and an append-only migration.

What shouln't you do:

- Do not add a company image column without updating `docs.dbml` first.
- Do not store presigned URLs; store the key only.

What is possible blocker:

- Without this column the customer table ships with the owner/DiceBear
  fallback only and company logos are deferred.

**Status check (working progress)** - update as work lands:

| Item | Current state | Status |
| --- | --- | --- |
| Company image column | `customer.companies` has no image column | not started |

## DB-5 Automation

Schema `automation`, with the `auth.apikeys` config and `audit.audit_logs` column that serve it ([ADR-0034](../../architecture/decisions/ADR-0034-open-api-mcp-and-webhooks.md)).

### DB-5-1 Remove the WhatsApp assistant tables

Decision: [ADR-0034](../../architecture/decisions/ADR-0034-open-api-mcp-and-webhooks.md).

Adjustment:

- The WhatsApp integration is deleted completely. Its tables go without
  export (nothing is deployed, ADR-0024 Q34).

What should you do:

- **`docs.dbml` first.** Remove `automation.whatsapp_conversations`,
  `automation.whatsapp_messages` and `automation.faq_entries`, then the
  Drizzle tables in `drizzle/schemas/automation.schema.ts`.
- **Notification channel.** Remove `'whatsapp'` from `NOTIFICATION_CHANNELS`
  and from both `channel IN (...)` checks in
  `drizzle/schemas/notification.schema.ts`. Migrate any existing row with
  `channel = 'whatsapp'` to `in_app` before the new check is added.
- **Seeders.** Remove FAQ and conversation seeding.
- One append-only migration; inspect the SQL (`DROP TABLE`, check
  constraints).

What shouln't you do:

- Do not remove `'whatsapp'` from the ticket channel vocabulary
  (`ticket.schema.ts` `channel` and `confirmation_channel`): it records how the
  customer contacted the company.
- Do not touch contact `phone` columns; DB-1-1 owns the WhatsApp contact column.
- Do not drop the `automation` schema; [DB-5-2](#db-5-2-business-events-and-webhooks)
  keeps it.

What is possible blocker:

- **Lead source and activity type.** `whatsapp` as a lead source or activity
  type is a business fact and stays (see
  [web-admin WA-2-1](web-admin-adjustment.md#wa-2-1-crm-leads)).

**Status check (working progress)** - update as work lands:

| Item | Current state | Status |
| --- | --- | --- |
| Drop conversation, message and FAQ tables | dropped by migration `20261206210047_int_drop_whatsapp_assistant` (throwaway DB, seed twice) | implemented (ERP-0301, 2026-12-07, UAT pending) |
| Remove `whatsapp` notification channel | gone from the vocabulary and both checks; old rows moved to `in_app` | implemented (ERP-0301, 2026-12-07, UAT pending) |

### DB-5-2 Business events and webhooks

Decision: [ADR-0034](../../architecture/decisions/ADR-0034-open-api-mcp-and-webhooks.md).

Adjustment:

- The n8n outbox becomes an ordered log of business events with no delivery
  state. Webhooks registered by staff receive the events; each delivery is
  tracked per webhook.

What should you do:

- **Rename `automation.outbox_messages` to `automation.events`** (`docs.dbml`
  first). Keep `id` (uuidv7, the feed cursor and the event id), `topic`,
  `aggregate_type`, `aggregate_id`, `payload`, `dedupe_key` (unique),
  `created_at` (= occurred at), `updated_at`, `deleted_at`. Drop `status`,
  `attempts`, `last_attempt_at`, `published_at`, `response_status`,
  `error_message` and their checks/indexes. Drop `organization_id` (single
  organization, ADR-0031). Index `(topic, id)`.
- **`automation.webhooks`.** `id uuid pk`, `name varchar(100)`, `url text`
  (https only, checked in the service), `secret_ciphertext text` (encrypted at
  rest, because signing needs the plain secret; never hashed), `topics text[]`
  (non-empty), `is_active boolean not null default true`, `created_by text`
  (logical reference to `auth.users.id`, nullable per the cross-module rule),
  `last_delivery_at`, `created_at`, `updated_at`, `deleted_at`.
- **`automation.webhook_deliveries`.** `id uuid pk`, `event_id` (FK
  `automation.events`), `webhook_id` (FK `automation.webhooks`), `status`
  (`pending`, `succeeded`, `failed`), `attempts smallint`,
  `next_attempt_at`, `last_attempt_at`, `response_status smallint`,
  `error_message varchar(500)`, timestamps. Unique `(event_id, webhook_id)`;
  index `(status, next_attempt_at)`.
- **Retention.** Events older than 90 days are soft-deleted and purged with
  their deliveries by a scheduled job (the one place feature code may purge,
  documented as such).
- **Migration.** Existing outbox rows move into `automation.events` as they
  are; their delivery history is dropped (it described n8n only).
- Run `gen-logical-references.ts` and `validate-dbml.ts`.

What shouln't you do:

- Do not keep a single webhook URL in config; webhooks are rows.
- Do not store the webhook secret as a hash; HMAC signing needs it.
- Do not store per-consumer read positions; the consumer keeps its cursor.

What is possible blocker:

- **Encryption key.** `secret_ciphertext` needs a server key
  (AES-256-GCM like the payment gateway secrets, which use
  `PAYMENT_GATEWAY_SECRET_KEY`). **Decided 2026-12-07 (Dafrin):** reuse that helper
  with its own key (`WEBHOOK_SECRET_KEY` at first, `APP_KEY` since 2026-12-11).
- **Purge vs soft delete.** The 90-day purge is a hard delete; record it in
  `docs/database/integrity-and-consistency.md` as the named exception.

**Status check (working progress)** - update as work lands:

| Item | Current state | Status |
| --- | --- | --- |
| `automation.events` (renamed, no delivery columns) | migrations `20261206225727_int_events_and_webhooks` (create + copy) and `20261206225738_int_drop_outbox_messages` | implemented (ERP-0301, 2026-12-07, UAT pending) |
| `automation.webhooks` | rows with an AES-256-GCM secret (`APP_KEY`), `topics text[]` | implemented (ERP-0301, 2026-12-07, UAT pending) |
| `automation.webhook_deliveries` | one row per event and webhook, unique `(event_id, webhook_id)` | implemented (ERP-0301, 2026-12-07, UAT pending) |
| 90-day retention job | daily `automation-event-retention` job (scheduler switch); named purge exception in `integrity-and-consistency.md` | implemented (ERP-0301, 2026-12-07, UAT pending) |

### DB-5-3 Personal API keys, audit and MCP settings

Decision: [ADR-0034](../../architecture/decisions/ADR-0034-open-api-mcp-and-webhooks.md).

Adjustment:

- Staff create personal API keys that act as themselves. Writes made through
  a key are traceable to the key. MCP server and tool switches are stored.

What should you do:

- **Keys stay in Better Auth's `auth.apikeys`** (no new key table). A new
  config `personal` (prefix `epk_`, `references: 'user'`) is added in
  `api-key.auth.ts`; it needs no column change. Use the existing columns:
  `reference_id` = user id, `permissions` = the **Key Scope** (JSON
  `resource -> actions`), `metadata` = `{ context, contextLabel }` (the
  **Key Context**), `expires_at` null = "Never", `last_request` =
  `last_used_at`, `enabled` = revoked or not.
- **Audit.** Add `api_key_id text` (nullable, logical reference to
  `auth.apikeys.id`) to `audit.audit_logs`; index it.
- **MCP settings.** `automation.mcp_tools`: `tool_name varchar(120) pk`
  (the exposed operation id), `is_enabled boolean not null default false`,
  `updated_by text` (logical reference to `auth.users.id`), timestamps. The
  server switch is one row in a small `automation.settings` key/value table
  (`mcp_enabled`, default false), same shape as `project.settings`.
- **Customer email switches.** Store the per-topic customer email switch
  ([BE-6-1](backend-adjustment.md#be-6-1-erp-notifications-without-n8n)) in the
  same `automation.settings` table (`customer_email.<topic>`, default true).
- `auth.schema.ts` is edited by hand only if a column is ever needed; never
  run `auth:generate`.

What shouln't you do:

- Do not create a second API key table next to `auth.apikeys`.
- Do not store the key plaintext anywhere; Better Auth hashes it.
- Do not copy the creator's roles into the key; only the scope subset is
  stored, permissions are resolved live.

What is possible blocker:

- **`permissions` shape.** Better Auth's `permissions` column holds a JSON
  map; confirm the installed `@better-auth/api-key` version reads and returns
  it for `references: 'user'` keys. **Checked 2026-12-07 (ERP-0301):**
  `@better-auth/api-key` 1.7.29 returns it on verify; the guard parses either
  a string or an object.

**Status check (working progress)** - update as work lands:

| Item | Current state | Status |
| --- | --- | --- |
| `personal` key config (`epk_`) | added in `api-key.auth.ts` (user-owned, 120/min, Never or any future expiry); verified against Better Auth 1.7.29 on the throwaway database: scope round-trips in `permissions` | implemented (ERP-0301, 2026-12-07, UAT pending) |
| `audit_logs.api_key_id` | column + index, migration `20261206220138_int_audit_api_key_id` | implemented (ERP-0301, 2026-12-07, UAT pending) |
| `automation.mcp_tools` + `automation.settings` | migration `20261206232753_int_automation_settings_mcp_tools` | implemented (ERP-0301, 2026-12-07, UAT pending) |

## DB-6 Task

New schema `task` ([ADR-0035](../../architecture/decisions/ADR-0035-task-module.md)).

### DB-6-1 Task schema

Decision: [ADR-0035](../../architecture/decisions/ADR-0035-task-module.md).

Adjustment:

- Employee tasks and project tasks become one table in a new `task` schema,
  owned by the new `task` module.

What should you do:

- **New schema `task`** in `docs.dbml` (new `// MODULE: task` block) and
  `drizzle/schemas/task.schema.ts`, with its own `task.code_numberings` only
  if a task code is ever introduced (none today).
- **`task.tasks`**: `id uuid pk`, `project_id uuid` (nullable, logical
  reference to `project.projects.id`), `assignee_employee_id uuid`
  (nullable, logical reference to `human_resource.employees.id`),
  `title varchar(200) not null`, `description text`, `due_date date`,
  `stage text`, `position integer`, `field_start_time varchar(5)`,
  `status text not null default 'todo'`, `done_by text`, `done_at bigint`,
  `created_by`, `deleted_by` (logical references to `auth.users.id`),
  `created_at`, `updated_at`, `deleted_at`.
  - Checks: `status IN ('todo', 'in_progress', 'done', 'cancelled')`;
    `stage` in the seven project stages; `project_id IS NOT NULL OR (stage
    IS NULL AND position IS NULL AND field_start_time IS NULL)`.
  - Indexes: `(project_id, position)`, `assignee_employee_id`,
    `(status, due_date)` for the reminder scan.
- **`task.task_dependencies`**: moved from `project` unchanged (target),
  with real foreign keys to `task.tasks` now that both sit in one schema.
- **Data migration (one append-only step, ids kept):**
  - `project.tasks` -> `task.tasks`, `assignee_employee_id` from the employee
    whose `user_id` = `assignee_user_id` (none -> null), statuses kept.
  - `human_resource.employee_tasks` -> `task.tasks`, `employee_id` ->
    `assignee_employee_id`, `open` -> `todo`, `project_id` null.
  - Drop `project.tasks`, `project.task_dependencies` and
    `human_resource.employee_tasks` after the copy.
- **Referencing columns:** update the notes of `project.evidence.task_id`,
  `human_resource.work_reports.task_id` and `project.daily_reports.task_id`
  to logical references into `task.tasks`.
- Update `docs/database/module-ownership.md` (new owner, contract methods),
  run `gen-logical-references.ts` and `validate-dbml.ts` (22 schemas).
- Seeders: move the task seeds into a `task` seeder that runs after projects
  and employees.

What shouln't you do:

- Do not keep a view or copy of the old tables; one table only.
- Do not add a cross-schema foreign key from `task.tasks` to projects or
  employees, and do not make `project_id` or `assignee_employee_id`
  NOT NULL.
- Do not generate new ids in the copy; every `task_id` elsewhere relies on
  them.

What is possible blocker:

- **Unmapped assignees.** A project task assigned to a user with no employee
  row ends up unassigned; list them after the migration (seed data only,
  nothing is deployed).
- **Schema count.** AGENTS.md, ADR-0024 notes and the validator text say 21
  schemas; all must move to 22 in the same change.

**Status check (working progress)** - update as work lands:

| Item | Current state | Status |
| --- | --- | --- |
| `task` schema with `task.tasks` and `task.task_dependencies` | `project.tasks`, `project.task_dependencies`, `human_resource.employee_tasks` | not started |
| Data copy with ids kept | none | not started |
| Referencing notes and module ownership | point at `project.tasks` | not started |

## DB-7 Warehouse

Schema `warehouse`.

### DB-7-1 Remove warehouse organization links

Decision: owner, 2026-12-05 (single organization,
[ADR-0031](../../architecture/decisions/ADR-0031-single-organization.md);
[ADR-0010](../../architecture/decisions/ADR-0010-department-orgs-warehouse-links.md)
is not accepted and already planned the links to go).

Adjustment:

- Warehouse organization links are removed: with one organization, every
  live warehouse is available to it
  ([web-admin WA-7-2](web-admin-adjustment.md#wa-7-2-warehouse-detail)).

What should you do:

- Delete `Table warehouse.warehouse_organizations`, its indexes and its
  `Ref` from `docs/database/docs.dbml`; update the notes that mention it
  (`warehouse.warehouses.organization_id`, the `warehouses` table Note: no
  link grants access any more).
- Remove `warehouseOrganizations` and its types from
  `apps/backend/drizzle/schemas/warehouse.schema.ts` and generate one
  append-only migration that drops the table.
- Remove the link rows from `database/seeders/seed/warehouse.seeder.ts`.
- Update `docs/database/module-ownership.md` and
  `docs/adjustment/3-rancangan/skema-database/warehouse.md`, then run
  `gen-logical-references.ts` and `validate-dbml.ts` (the table count goes
  down by one).

What shouln't you do:

- Do not drop `warehouse.warehouses.organization_id` in this item; it stays
  frozen at null (the migration history keeps it).
- Do not edit the historical migrations; the drop is a new migration.

What is possible blocker:

- **Code first.** Drop the table only in the same change that removes every
  reader in [BE-8-3](backend-adjustment.md#be-8-3-remove-warehouse-organization-links);
  a dropped table with live readers breaks stock, adjustment and custody
  checks.

**Status check (working progress)** - update as work lands:

| Item | Current state | Status |
| --- | --- | --- |
| `warehouse.warehouse_organizations` dropped | removed from `docs.dbml`, Drizzle schema and seeder; append-only migration `20261206082724_erp0286_drop_warehouse_organizations` (ERP-0311) | implemented |
| Notes, ownership doc and validators | `docs.dbml` notes, `module-ownership.md`, `logical-references.md`, `integrity-and-consistency.md`, `skema-database/warehouse.md` updated; `validate-dbml.ts` OK at 221 tables (ERP-0311) | implemented |

## DB-8 Inventory

Schema `inventory`, with the `product` catalog changes and the item references in other schemas ([ADR-0036](../../architecture/decisions/ADR-0036-catalog-and-serial-tables.md)).

### DB-8-1 Model and unit tables per kind

Decision: [ADR-0036](../../architecture/decisions/ADR-0036-catalog-and-serial-tables.md);
owner, 2026-12-06: the catalog tables of products and components are
**models** (`product.product_models`, `inventory.component_models`) and the
real items are **units** (`product.product_units`,
`inventory.component_units`).

Adjustment:

- Products, components and materials get their own catalog tables; real
  products and real components get their own unit tables; materials are
  quantities only ([web-admin WA-5-1](web-admin-adjustment.md#wa-5-1-products)).

What should you do:

- **Catalogs** (master data, SKU, shown in lists and on the website):
  - `product.product_models` (renamed from `product.products`): products
    only. Drop `product_kind`,
    `is_serialized`, `is_stock_tracked`, `serial_number`; keep code, SKU,
    name, category, brand, description, specification, unit, prices,
    warranty months, barcode, `is_active`, images, listing columns. Every
    `product_id` that points at it inside the `product` schema becomes
    `product_model_id` (`product.product_images`,
    `product.product_components`).
  - `inventory.component_models` (new): the same catalog columns for
    components, its own code series (`CMP-`) and `code_numberings` entry,
    images (`inventory.component_model_images`, `component_model_id` FK).
  - `inventory.materials` (new): code (`MAT-`), SKU, name, category, brand,
    description, unit, prices, `min_stock_qty`, barcode, `is_active`.
  - SKU unique per catalog. Each catalog has its own category table:
    products keep `product.product_categories`; components and materials
    use `inventory.component_categories` and
    `inventory.material_categories`
    ([DB-8-3](#db-8-3-component-and-material-category-tables)), so
    `category_id` is an intra-schema foreign key in every catalog.
- **Units** (real items; one row each; replace `inventory.item_serials`):
  - `product.product_units`: `product_model_id` (FK to
    `product.product_models`),
    `serial_number` (unique among live rows), `status`,
    `storage_warehouse_id`, `bin_id` (see **Storage warehouse of a unit**
    below; no `warehouse_id`), `acquired_on` (procurement date), `warranty_expires_on`
    (customer warranty), `supplier_warranty_expires_on date` (new: the
    supplier warranty end, set at goods receipt or Add unit; check not
    before `acquired_on`), `installation_started_at` / `installation_finished_at`
    (new: the installation period at the customer, copied from the project,
    [DB-3-5](#db-3-5-project-installation-period), and editable), `purchase_order_line_id`, `customer_id`,
    `company_id`, `movement_id`, `unit_cost`, `notes`, timestamps; status
    `in_stock | sold | issued | lost | damaged | returned | applied_warranty`.
  - `inventory.component_units`: the same columns with
    `component_model_id` (FK to `inventory.component_models`), without the installation period (its install date
    lives in `product.installed_components`), and the extra status `installed`
    ([DB-9-1](#db-9-1-installed-component-history)).
  - Warehouse, bin, customer, company and purchase-line columns are logical
    references (ADR-0014).
- **Storage warehouse of a unit** (owner decision 2026-12-06): a unit has
  no `warehouse_id`; it has `storage_warehouse_id uuid` (nullable), the
  warehouse it is stored in **now**, with the note "Logical reference to
  warehouse.warehouses.id. Cross-module FK intentionally omitted. Validated
  through the Warehouse module contract. NULL = the unit is not in a
  warehouse." Same column name as on `inventory.materials`
  ([DB-8-2](#db-8-2-material-storage-warehouse)), where it means the one
  warehouse a material may be stocked in.
  - Set while `status = 'in_stock'` (required); kept or empty while
    `damaged` (kept in a warehouse, or not kept); empty for `sold`,
    `issued`, `lost`, `returned` (sent back to the supplier),
    `applied_warranty` and, on component units, `installed`.
  - `bin_id` (logical reference to `warehouse.warehouse_storages.id`) is empty whenever
    `storage_warehouse_id` is empty.
  - Checks: `status <> 'in_stock' OR storage_warehouse_id IS NOT NULL`;
    `status NOT IN ('sold','issued','lost','returned','applied_warranty'[,'installed'])
    OR storage_warehouse_id IS NULL`; `storage_warehouse_id IS NOT NULL OR
    bin_id IS NULL`. Index `storage_warehouse_id`.
- **Stock:** product and component stock is the count of their units
  `in_stock` (no `inventory.stocks` rows); `inventory.stocks` holds
  materials only (`material_id` instead of `product_id`).
- **Composition:** `product.product_components` becomes `product_model_id`
  (FK to `product.product_models`),
  `item_type` (`component | material`) and `item_id` (logical reference to
  `inventory.component_models` or `inventory.materials`), `quantity`.
- **Document lines.** Replace `product_id` with `item_type`
  (`product | component | material`) and `item_id` (logical reference to the
  catalog of that type) on: `sale.quotation_items`, `sale.order_items`,
  `sale.invoice_items`, `sale.delivery_note_items`, `sale.return_items`,
  `procurement.purchase_request_items`, `procurement.purchase_order_items`,
  `procurement.goods_receipt_items`, `procurement.purchase_return_items`,
  `finance.supplier_bill_items`, `finance.journal_lines`,
  `project.lead_items`, `inventory.movements`, `inventory.documents`,
  `inventory.stock_adjustment_items`. Where a real item is recorded
  (delivery, return, goods receipt, purchase return, movement, adjustment)
  add `product_unit_id` / `component_unit_id` (logical references), or
  a child table of unit ids per line where a line holds several.
- Drop `inventory.item_serials` and the `product_kind`-based numbering of
  components and materials in the `product` schema.
- `docs.dbml` first, then each module's Drizzle schema, one append-only
  migration per schema, `gen-logical-references.ts`, `validate-dbml.ts`;
  update `docs/database/module-ownership.md` (new tables and owners) and
  the table count.
- Seeders: rebuild product, component and material seeds into the new
  tables with units for products and components and stock quantities for
  materials (nothing is deployed, ADR-0024 Q34).

What shouln't you do:

- Do not keep a kind column or a second copy of the catalog in another
  schema.
- Do not give materials units, or products and components quantities.
- Do not add cross-schema foreign keys; every reference across `product`
  and `inventory` is a logical id.

What is possible blocker:

- **Size.** 19 tables in six schemas change their item reference; split by
  module, but every module's step must land with its backend change in
  [BE-9-1](backend-adjustment.md#be-9-1-models-and-units-per-kind).
- **Ledger rows.** `finance.journal_lines` and supplier bill items carry
  item references for costing; confirm the costing reports read
  `item_type` + `item_id` before the old column goes.

**Status check (working progress)** - update as work lands:

| Item | Current state | Status |
| --- | --- | --- |
| `product.product_models` products only | added beside `product.products`, product-kind rows copied with the same id (migration `20261206085345_erp0290_product_models_units`); the backend still reads `product.products`, which is dropped with the rename of `product_images`/`product_components` to `product_model_id` in phase I3 (ERP-0317) | partial (ERP-0315) |
| `inventory.component_models`, `inventory.materials` | added (with `component_model_images`), component/material rows of `product.products` copied with the same id (migration `20261206085403_erp0290_inventory_catalogs_units`); `product_kind` numbering of components/materials in `product` stays until I3 | implemented (ERP-0315) |
| `product.product_units`, `inventory.component_units` | added; `inventory.item_serials` stays live until the backend moves in phase I3 (ERP-0317), which drops it | partial (ERP-0315) |
| Nullable `storage_warehouse_id` (no `warehouse_id`) on both unit tables, with the status checks | three checks per table + index; `test/unit/catalog-unit-schema.test.ts` | implemented (ERP-0315) |
| Material-only `inventory.stocks` | `material_id` (FK to `inventory.materials`) added and filled for material rows; rows stay keyed by `product_id` for every kind until phase I3 moves the scope indexes to `material_id` and drops the product/component rows | partial (ERP-0315) |
| `item_type` + `item_id` (and unit ids) on document lines | added and backfilled from `product_id` on the 15 listed tables (one migration per schema, `20261206091512`-`20261206091516_erp0291_*`); `inventory.movements`/`inventory.documents` use `catalog_item_type`/`catalog_item_id` because their `item_id` is the asset item; units in six child tables (`sale.delivery_note_item_units`, `sale.return_item_units`, `procurement.goods_receipt_item_units`, `procurement.purchase_return_item_units`, `inventory.stock_adjustment_item_units`, `inventory.movement_units`). `product_id` stays until the backend moves (I6 sale/procurement/inventory, I7 finance/project); `product.product_components` and `stocks` move in I3 | partial (ERP-0316) |
| Seeders rebuilt | the per-kind catalogs, 2 product units, 4 component units, material opening stock and 2 installs are seeded (idempotent, second run 0 rows); the old `product.products` / `item_serials` seed stays until I3 | partial (ERP-0315) |

### DB-8-2 Material storage warehouse

Decision: [ADR-0036](../../architecture/decisions/ADR-0036-catalog-and-serial-tables.md);
owner, 2026-12-05: a material can be limited to one warehouse; products and
components are stored only through their units (each unit has its own
warehouse), never through the catalog item.

Adjustment:

- A material can be limited to one warehouse; null means every warehouse
  ([web-admin WA-8-4](web-admin-adjustment.md#wa-8-4-materials)).
- Products and components get no storage warehouse: where they are stored is
  `storage_warehouse_id` on `product.product_units` and
  `inventory.component_units`
  ([DB-8-1](#db-8-1-model-and-unit-tables-per-kind)).

What should you do:

- Add `storage_warehouse_id uuid` (nullable) to `inventory.materials`
  ([DB-8-1](#db-8-1-model-and-unit-tables-per-kind)), with the standard
  logical reference note: "Logical reference to warehouse.warehouses.id.
  Cross-module FK intentionally omitted. Validated through the Warehouse
  module contract. NULL = the material may be stocked in every warehouse."
  Index it.
- Same change and sync order as [DB-8-1](#db-8-1-model-and-unit-tables-per-kind).

What shouln't you do:

- Do not add a storage warehouse to `product.product_models` or
  `inventory.component_models`.
- Do not add a cross-schema foreign key or `NOT NULL` (ADR-0014).
- Do not add an item-warehouse link table: one warehouse or all is the
  owner's rule (decided 2026-12-05).

What is possible blocker:

- None.

**Status check (working progress)** - update as work lands:

| Item | Current state | Status |
| --- | --- | --- |
| `storage_warehouse_id` on `inventory.materials` | nullable, indexed, standard logical-reference note | implemented (ERP-0315) |

### DB-8-3 Component and material category tables

Decision: [ADR-0036](../../architecture/decisions/ADR-0036-catalog-and-serial-tables.md);
owner, 2026-12-05: products, components and materials each have their own
category list, in the schema that owns the catalog.

Adjustment:

- Components and materials get their own category tables in the
  `inventory` schema; `product.product_categories` keeps product
  categories only (its `slug` matches the public website)
  ([web-admin Side Nav](web-admin-adjustment.md#side-nav),
  [WA-8-12](web-admin-adjustment.md#wa-8-12-component-categories),
  [WA-8-13](web-admin-adjustment.md#wa-8-13-material-categories)).

What should you do:

- Add `inventory.component_categories` and
  `inventory.material_categories`, each with the columns of
  `product.product_categories` except `slug` (website only): `id uuid`
  (`uuidv7()`), `name varchar(120) not null`, `short_name varchar(60)`,
  `sort_order integer not null default 0`, `description text`,
  `is_active boolean not null default true`, `created_at`, `updated_at`,
  `deleted_at` (unix ms). Company-wide like the product categories (no
  `organization_id`, ADR-0011). Unique `name` among live rows (partial
  unique index `where deleted_at is null`).
- Make `category_id` on `inventory.component_models` and
  `inventory.materials` ([DB-8-1](#db-8-1-model-and-unit-tables-per-kind))
  a nullable intra-schema foreign key to its own category table, and drop
  the logical reference note that pointed at `product.product_categories`.
- **Data move**, in the same migration as
  [DB-8-1](#db-8-1-model-and-unit-tables-per-kind): copy every
  `product.product_categories` row used by a component into
  `inventory.component_categories` and every row used by a material into
  `inventory.material_categories`, keeping the same `id`, so the copied
  `category_id` values stay valid. A category used by two kinds is copied to
  each table. Rows no product uses stay in `product.product_categories`
  (archived only when the owner says so).
- Update the `product.product_categories` note ("Product category …") to
  say it holds product categories only.
- Seeders: deterministic component and material categories, idempotent on
  `name` (run twice, second run inserts 0 rows).
- Sync order: `docs.dbml` first, the Drizzle schema, the migration of
  [DB-8-1](#db-8-1-model-and-unit-tables-per-kind),
  `gen-logical-references.ts`, `validate-dbml.ts` (`OK`).

What shouln't you do:

- Do not add an `item_type` column to `product.product_categories` or a
  shared category table across schemas.
- Do not add a `slug` to the inventory category tables: only product
  categories appear on the website.
- Do not hard-delete category rows during the move; archive with
  `deleted_at`.

What is possible blocker:

- A category used by products and by components becomes two rows with the
  same `id` in two tables. Accepted: they are separate lists from now on and
  are renamed apart.
- [DB-8-1](#db-8-1-model-and-unit-tables-per-kind) has to land first or
  in the same migration; the catalog tables do not exist before it.

**Status check (working progress)** - update as work lands:

| Item | Current state | Status |
| --- | --- | --- |
| `inventory.component_categories`, `inventory.material_categories` | added, partial unique `name` among live rows | implemented (ERP-0315) |
| `category_id` FK on the inventory catalogs, data copied | intra-schema FKs; categories used by components/materials copied with the same id in the inventory migration (a duplicate live name gets its slug appended) | implemented (ERP-0315) |
| Seeders for the new tables | 3 component + 3 material categories, idempotent on name | implemented (ERP-0315) |

## DB-9 Product

Schema `product`.

### DB-9-1 Installed component history

Decision: [ADR-0036](../../architecture/decisions/ADR-0036-catalog-and-serial-tables.md)
(Q8: history table owned by the product module).

Adjustment:

- Each product unit (a parking gate with its serial number) records the
  component units installed in it, with install and removal history
  ([web-admin WA-5-2](web-admin-adjustment.md#wa-5-2-product-detail)).

What should you do:

- New table `product.installed_components`:
  - `id uuid` pk, `product_unit_id uuid not null` (FK to
    `product.product_units.id`), `component_unit_id uuid` (logical
    reference to `inventory.component_units.id`, nullable per ADR-0014,
    required by the service), `installed_at bigint not null`, `removed_at
    bigint`, `removal_reason text` (`replaced | repair | damaged | other`,
    checked), `out_of_composition boolean not null default false` (the
    component was not in the product's composition and the installer
    acknowledged the warning), `notes text`, `installed_by_user_id text`,
    `removed_by_user_id text` (logical references to `auth.users.id`),
    timestamps;
  - partial unique index on `component_unit_id`
    (`WHERE removed_at IS NULL AND deleted_at IS NULL`): a component unit
    sits in at most one product unit at a time; index
    `product_unit_id`;
  - check `removed_at IS NULL OR removed_at >= installed_at`.
- `inventory.component_units.status` includes `installed`
  ([DB-8-1](#db-8-1-model-and-unit-tables-per-kind)).
- Sync order as in [DB-8-1](#db-8-1-model-and-unit-tables-per-kind); seed a
  few installs on seeded product units.

What shouln't you do:

- Do not store installs as composition rows; `product_components` stays the
  catalog-level bill of materials.
- Do not hard-delete an install; removal sets `removed_at`.

What is possible blocker:

- None. Materials used inside a product (cable, connectors) are not
  recorded per unit; they leave stock through a stock issue (owner
  decision 2026-12-05).

**Status check (working progress)** - update as work lands:

| Item | Current state | Status |
| --- | --- | --- |
| `product.installed_components` | added (partial unique active component, removal check), 2 seeded installs | implemented (ERP-0315) |
| `installed` component unit status | in `inventory.component_units` CHECK and `COMPONENT_UNIT_STATUSES` | implemented (ERP-0315) |

## DB-10 Ticket

Schema `ticket`.

### DB-10-1 Ticket unit references

Decision: owner, 2026-12-06: unit detail pages show the service history of
the unit; units live in `product.product_units` and
`inventory.component_units` ([DB-8-1](#db-8-1-model-and-unit-tables-per-kind)).

Adjustment:

- A service ticket points at the product unit or the component unit it is
  about, instead of `inventory.item_serials`
  ([web-admin WA-5-4](web-admin-adjustment.md#wa-5-4-product-unit-detail),
  [WA-8-14](web-admin-adjustment.md#wa-8-14-component-unit-detail)).

What should you do:

- On `ticket.tickets`, replace `item_serial_id` with two nullable columns:
  - `product_unit_id uuid`: "Logical reference to product.product_units.id.
    Cross-module FK intentionally omitted. Validated through the Product
    module contract.";
  - `component_unit_id uuid`: "Logical reference to
    inventory.component_units.id. Cross-module FK intentionally omitted.
    Validated through the Inventory module contract.";
  - check: at most one of them is set;
  - indexes `tickets_product_unit_id_idx` and
    `tickets_component_unit_id_idx`.
- Keep `serial_number` (the typed serial, also for unregistered devices).
- Update the table note ("… `item_serial_id` …") to name the two unit
  columns.
- Data: in the migration of [DB-8-1](#db-8-1-model-and-unit-tables-per-kind),
  map each `item_serial_id` to the unit id its serial moved to; drop
  `item_serial_id`. Seeders set the unit ids directly.
- Sync order: `docs.dbml` first, the Drizzle schema, one append-only
  migration, `gen-logical-references.ts`, `validate-dbml.ts` (`OK`).

What shouln't you do:

- Do not add a cross-schema foreign key or `NOT NULL` (ADR-0014).
- Do not add a polymorphic `unit_type` + `unit_id` pair; two typed columns
  keep each logical reference validated by its own module.

What is possible blocker:

- Must land with or after [DB-8-1](#db-8-1-model-and-unit-tables-per-kind);
  the unit tables do not exist before it.

**Status check (working progress)** - update as work lands:

| Item | Current state | Status |
| --- | --- | --- |
| `product_unit_id`, `component_unit_id` on `ticket.tickets` | added with the at-most-one check and indexes (`20261206091517_erp0291_ticket_catalog_items`) | implemented (ERP-0316) |
| `item_serial_id` mapped and dropped | mapped in ERP-0316 where the unit kept the serial's id; dropped in ERP-0319 once the ticket backend resolved units itself (BE-11-1) | implemented (ERP-0316, ERP-0319) |

## DB-11 Sale

Schema `sale`.

### DB-11-1 Quotation item groups, line note and net discount

Decision: owner (Dafrin), 2026-12-07: the SPH format of
[web-admin WA-10-2](web-admin-adjustment.md#wa-10-2-quotation-sph-format).

Adjustment:

- Quotation lines are grouped in titled sections, each line has a note, and
  the quotation has a net discount percent
  ([backend BE-12-1](backend-adjustment.md#be-12-1-quotation-item-groups-and-net-discount)).

What should you do:

- New `sale.quotation_sections`: `id uuid` (`uuidv7()`), `quotation_id`
  (intra-schema FK to `sale.quotations`), `title varchar(200) not null
  default ''`, `sort_order integer not null default 0`, `created_at`,
  `updated_at`, `deleted_at`; index `(quotation_id, sort_order)`.
- `sale.quotation_items`: add `section_id uuid` (intra-schema FK to
  `sale.quotation_sections`, not null after the backfill) and `note
  varchar(200)`.
- `sale.quotations`: add `net_discount_rate_bps integer not null default 0`
  (check 0-10000) and `net_discount_amount bigint not null default 0` (IDR
  minor units).
- `sale.order_items`: add `section_title varchar(200)` and `note
  varchar(200)` (copied from the quotation line).
- Backfill in the same migration: one untitled section per existing
  quotation, every line pointed at it.
- `docs.dbml` first, Drizzle, one append-only migration,
  `gen-logical-references.ts`, `validate-dbml.ts` (`OK`); seeders give a
  demo SPH two titled sections.

What shouln't you do:

- Do not store section totals; they are computed.
- Do not store the percent as a float; basis points, like `vat_rate_bps`.

What is possible blocker:

- None.

**Status check (working progress)** - update as work lands:

| Item | Current state | Status |
| --- | --- | --- |
| `sale.quotation_sections`, `section_id` and `note` on items | flat items | not started |
| `net_discount_rate_bps`, `net_discount_amount` on quotations | not present | not started |
| `section_title`, `note` on order items | not present | not started |
