# Feature and UI adjustment on web-admin

Frontend (`apps/web-admin`) changes. Every item that needs a server change
references [backend-adjustment.md](backend-adjustment.md), which in turn
references [database-adjustment.md](database-adjustment.md).

```text
web-admin-adjustment.md   ← you are here
        └── backend-adjustment.md
                └── database-adjustment.md
```

## Index

| Section | Scope | Backend | Status |
| --- | --- | --- | --- |
| [Side Nav](#side-nav) | Remove the Reports section and page; move API Keys to Integrations; Projects section = Projects + Tickets, warranty and licences inside the project detail, licence applications in Settings; Inventory Value removed, value shown in the warehouse detail; Integrations = API Docs, MCP, Webhooks, API Keys; move admin-only settings into Administration; group the Human Resource nav into `Schedule & Attendance` and `Payroll` | [BE-1-2](backend-adjustment.md#be-1-2-side-nav-moves-keep-the-backend-as-is) (no change), [BE-3-4](backend-adjustment.md#be-3-4-licence-contracts-belong-to-a-project) | in progress (ERP-0301: Integrations and Human Resource grouping done, UAT pending; ERP-0330: Projects section = Projects + Tickets, licence applications in Settings, UAT valid; other Side Nav items open) |
| [All User Interface](#all-user-interface) | Create/add buttons open dialogs with a leading icon (no `/new` routes); `Card`-based sections; icon `Empty` states; shared `DataTable` with backend sorting, server-first pagination (`@ims-erp/ui` pagination, `TPagination*` contract), complete headers and icon-only row actions with tooltips; `Skeleton` loading states; list state in a `sessionStorage`-persisted zustand store; dropdown filters; one shared `StepTracker` for multi-step dialogs; item pickers list types only | [BE-1-1](backend-adjustment.md#be-1-1-list-contracts-sort-and-pagination) | implemented except `ServerSortHeader` on the remaining modules as BE-1-1 lands (sales + procurement wired) |
| [Address forms](#address-forms) | Address create/update writes `location.addresses` (tags, default, lat/long → point); shared Leaflet map (OSM public tiles) synced with the location combobox and the address text (geocoding); exports and letterhead read the default address | [BE-2-1](backend-adjustment.md#be-2-1-location-address-service), [BE-2-2](backend-adjustment.md#be-2-2-map-reverse-lookup-and-geocoding) | not started |
| [Page UI and Feature Adjustment](#page-ui-and-feature-adjustment) | One code per page, grouped by backend module (`WA-<module>` group, `WA-<module>-<n>` page); pages with no module sit in General. | see the module rows | see the module rows |
| [WA-1 General](#wa-1-general) | [WA-1-1 Dashboard](#wa-1-1-dashboard) — organization card removed, project carousel, top quick links. | [BE-3-1](backend-adjustment.md#be-3-1-dashboard-active-project-summary) | not started |
| [WA-2 Customer](#wa-2-customer) | [WA-2-1 CRM Leads](#wa-2-1-crm-leads) — customer-first lead dialog, customer combobox, lead items, import. [WA-2-2 CRM Customers](#wa-2-2-crm-customers) — unified personal/company table and filter, one two-step customer dialog, invitation link. | [BE-3-2](backend-adjustment.md#be-3-2-crm-leads), [BE-4-1](backend-adjustment.md#be-4-1-crm-customers) | in progress (WA-2-1 implemented, UAT pending) |
| [WA-3 Project](#wa-3-project) | [WA-3-2 Project as the hub of its sales documents](#wa-3-2-project-as-the-hub-of-its-sales-documents) — sales section (lead, SPH, order, deliveries, invoices, payments), tickets card, links (owner 2026-12-07). [WA-3-1 Project detail](#wa-3-1-project-detail) — project radius (default 50 m), sites with map and own radius, warranty and licences cards, tasks card on `/tasks`, installation period. | [BE-3-3](backend-adjustment.md#be-3-3-project-sites-and-site-attendance), [BE-3-4](backend-adjustment.md#be-3-4-licence-contracts-belong-to-a-project), [BE-3-5](backend-adjustment.md#be-3-5-installation-period-from-the-project), [BE-7-1](backend-adjustment.md#be-7-1-task-module) | WA-3-2 implemented (ERP-0328, 2026-12-08, UAT valid); WA-3-1 implemented (ERP-0330, 2026-12-08, UAT valid) |
| [WA-4 Automation](#wa-4-automation) | [WA-4-1 API keys](#wa-4-1-api-keys) — one keys table, personal keys with scope and Never/date expiry. [WA-4-2 API docs](#wa-4-2-api-docs) — exposed endpoints only. [WA-4-3 MCP](#wa-4-3-mcp) — server and tool switches. [WA-4-4 Webhooks](#wa-4-4-webhooks) — webhooks, deliveries, customer email switches. | [BE-5](backend-adjustment.md#be-5-automation), [BE-6-1](backend-adjustment.md#be-6-1-erp-notifications-without-n8n) | implemented (ERP-0301, 2026-12-07, UAT pending) |
| [WA-5 Product](#wa-5-product) | [WA-5-1 Products](#wa-5-1-products) — product catalog only, import template icon, three-step create dialog with an optional first unit and its warehouse ([ADR-0036](../../architecture/decisions/ADR-0036-catalog-and-serial-tables.md)). [WA-5-2 Product detail](#wa-5-2-product-detail) — sections Detail, Gallery, Components, Materials, Units (Serial) and Website Listing; add unit dialog, shared unit edit dialog. [WA-5-3 Product edit](#wa-5-3-product-edit) — product model fields only. [WA-5-4 Product unit detail](#wa-5-4-product-unit-detail) — unit page with info card, installed components, materials and service history. Tables renamed to `product.product_models` / `product.product_units`. | [BE-5-1](backend-adjustment.md#be-5-1-remove-the-whatsapp-and-n8n-integrations), [BE-9-1](backend-adjustment.md#be-9-1-models-and-units-per-kind), [BE-10-1](backend-adjustment.md#be-10-1-install-and-remove-component-units), [BE-11-1](backend-adjustment.md#be-11-1-service-history-per-unit) | not started |
| [WA-6 Task](#wa-6-task) | [WA-6-1 HR tasks](#wa-6-1-hr-tasks) — page on `/tasks`, UI unchanged. | [BE-7-1](backend-adjustment.md#be-7-1-task-module) | API moved to `/tasks` (ERP-0330, 2026-12-08, UAT valid); page stays on `/hr/tasks`, UI unchanged |
| [WA-7 Warehouse](#wa-7-warehouse) | [WA-7-1 Warehouses](#wa-7-1-warehouses) — two-step create dialog (warehouse data, address with location combobox and map), new warehouses always active. [WA-7-2 Warehouse detail](#wa-7-2-warehouse-detail) — edit dialog, goods value, address card with map, full-width icon tabs with product and component units (unit tables) and material balances, each row with its value, no Organizations tab, person in charge section. | [BE-8](backend-adjustment.md#be-8-warehouse) | WA-7-1 implemented (ERP-0312, browser UAT pending); WA-7-2 implemented (sections 2/4 ERP-0313, 1/3 ERP-0314), browser UAT pending |
| [WA-8 Inventory](#wa-8-inventory) | [WA-8-1 Components](#wa-8-1-components), [WA-8-4 Materials](#wa-8-4-materials) — own catalogs and routes under `/inventory`. [WA-8-2 Component detail](#wa-8-2-component-detail), [WA-8-5 Material detail](#wa-8-5-material-detail) — units or quantities, "Used in", "Installed in". [WA-8-3 Component edit](#wa-8-3-component-edit), [WA-8-6 Material edit](#wa-8-6-material-edit) — catalog fields only, storage warehouse on materials. [WA-8-7 Stock](#wa-8-7-stock) (`/inventory/stock/list`), [WA-8-8 Stock receive](#wa-8-8-stock-receive) and [WA-8-9 Stock issue](#wa-8-9-stock-issue) (dialogs on the stock list, no pages), [WA-8-10 Stock adjust](#wa-8-10-stock-adjust), [WA-8-11 Stock movements](#wa-8-11-stock-movements) — units for products and components, quantities for materials. [WA-8-12 Component categories](#wa-8-12-component-categories), [WA-8-13 Material categories](#wa-8-13-material-categories) — own category list per kind ([BE-9-3](backend-adjustment.md#be-9-3-component-and-material-categories)). [WA-8-14 Component unit detail](#wa-8-14-component-unit-detail) — unit page with info card, installation history and service history. | [BE-9](backend-adjustment.md#be-9-inventory), [BE-10-1](backend-adjustment.md#be-10-1-install-and-remove-component-units), [BE-11-1](backend-adjustment.md#be-11-1-service-history-per-unit) | not started |
| [WA-9 Procurement](#wa-9-procurement) | [WA-9-1 Goods receipts](#wa-9-1-goods-receipts), [WA-9-2 Goods receipt detail](#wa-9-2-goods-receipt-detail) — one unit per received serial number. | [BE-9-1](backend-adjustment.md#be-9-1-models-and-units-per-kind) | not started |
| [WA-10 Sale](#wa-10-sale) | [WA-10-2 Quotation (SPH) format](#wa-10-2-quotation-sph-format) — sections with totals, detail column, net discount percent, summary order (owner 2026-12-07). [WA-10-3 Project link on sales documents](#wa-10-3-project-link-on-sales-documents) — project created with the order, project badge on sales documents. [WA-10-1 Sales deliveries](#wa-10-1-sales-deliveries) — delivery picks the units of the line's catalog item. | [BE-9-1](backend-adjustment.md#be-9-1-models-and-units-per-kind) | WA-10-3 implemented (ERP-0328, 2026-12-08, UAT valid); WA-10-2 implemented (ERP-0329, 2026-12-08, UAT valid); WA-10-1 not started |

Every section carries the same three parts: **What should you do**, **What
shouln't you do**, and **What is possible blocker**, and ends with a **status
check** table.

## Side Nav

Backend: none — see
[BE-1-2](backend-adjustment.md#be-1-2-side-nav-moves-keep-the-backend-as-is).

Adjustment:

- Remove reports section and page inside it, since each section may have own
  reporting. The route is /reports/monthly-archives.
- Move API Keys to integration section
- The Projects section holds only **Projects** and **Tickets**. Warranty and
  licences (Subscription) leave the nav and live inside the project detail;
  the licence application master moves to Settings
- Remove the Inventory Value nav item and page; the inventory value of a
  warehouse is shown in that warehouse's detail
- The Inventory section becomes, in this order: **Warehouses**, **Products**
  (Product List, Product Categories), **Components** (Component List,
  Component Categories), **Materials** (Material List, Material
  Categories), **Stock** (Item Stock at `/inventory/stock/list`, with receive and
  issue as dialogs on it, Stock Adjustment, Item Movements), **Assets** (as today) and **Procurement** (as
  today). The Items group is gone; the product list moves from `/products`
  to `/products/list`
- The Integrations section holds API Docs, MCP, Webhooks and API Keys;
  WhatsApp AI and Website Catalog are removed
- Move all admin only settings nav items into Administration section
- On Human Resource, keep Employees and HR Tasks as independent items, then
  group the rest into `Schedule & Attendance` (schedule, attendance, site
  visits, leave, overtime, work reports) and `Payroll` (payroll, freelance
  pay) to make the section compact

What should you do:

- Remove the Reports block from `navSections` in
  `apps/web-admin/src/components/sidebar/nav-config.ts` (`M12 — Reports`),
  including `section.reports`, `item.reports`, `item.monthlyArchives`.
- Delete `apps/web-admin/src/routes/_authed/reports/index.tsx` and
  `apps/web-admin/src/routes/_authed/reports/monthly-archives/index.tsx`;
  regenerate `routeTree.gen.ts`.
- Delete the now-unused archive helpers (`reportArchivesQueryOptions`,
  `archiveMonth`, `TReportArchive`) in `apps/web-admin/src/lib/finance-api.ts`
  and the `finance:archives.*` keys in both
  `packages/locales/src/en/finance.ts` and `packages/locales/src/id/finance.ts`.
- Remove every link to `/reports` and `/reports/monthly-archives` (the
  dashboard `QUICK_LINKS` entry included; grep all of `apps/web-admin`).
- Move the API Keys nav leaf from `item.subscription` into the Integrations
  section, and move
  `routes/_authed/subscription/api-keys/index.tsx` to
  `routes/_authed/integrations/api-keys/index.tsx`; update its
  `createFileRoute` id/path. Keep `permission: 'license.manage_api'` until
  [WA-4-1](#wa-4-1-api-keys) turns the page into the single keys table open to
  every staff member.
- **Projects section = Projects + Tickets.** Remove the `item.warranty` leaf
  and the whole `item.subscription` group from the Projects block of
  `nav-config.ts`, and update the block comment (Subscription is no longer a
  leaf there).
  - **Warranty.** Delete `routes/_authed/warranties/index.tsx` (the
    cross-project list); the Warranty card is part of
    [WA-3-1](#wa-3-1-project-detail).
  - **Licences.** The Licences card is part of
    [WA-3-1](#wa-3-1-project-detail)
    ([BE-3-4](backend-adjustment.md#be-3-4-licence-contracts-belong-to-a-project)).
    Move the contract detail from `subscription/$contractId/index.tsx` to
    `projects/$projectId/licenses/$contractId/index.tsx`; per
    [All User Interface](#all-user-interface), `subscription/new.tsx` and
    `subscription/$contractId/edit.tsx` become dialogs (no `/new` or `/edit`
    route). Delete `subscription/index.tsx` (the global contract list) and
    `subscription/activations/index.tsx`: activations and the licence event
    log are shown only on the contract detail.
  - **Licence applications in Settings.** Move
    `subscription/applications/index.tsx` to
    `settings/license-applications/index.tsx` and add an
    `item.licenseApplications` leaf to the Settings section (permission
    `license.read`, icon `KeyRound`). Its application API-key panel follows
    [WA-4-1](#wa-4-1-api-keys).
  - **Links.** Point every contract link at the new detail URL
    (`components/crm/customer-history.tsx`, `components/licensing/event-table.tsx`,
    the dashboard subscriptions widget rows in `dashboard-page.tsx`); remove
    the dashboard `QUICK_LINKS` entry and the widget's "see all" link to
    `/subscription`; update `build-crumbs.ts` (drop `/warranties` and
    `/subscription*`, add the project licence crumb). Remove the now-unused
    `warrantiesQueryOptions`/`TWarrantyRow` helpers and the dead
    `nav:item.warranty`, `nav:item.subscription`, `nav:item.licenseContracts`,
    `nav:item.activations` keys (both `en` and `id`).
- **Inventory Value.** Remove the `item.inventoryValue` leaf from the
  Inventory block of `nav-config.ts` and delete
  `routes/_authed/inventory/stock/value.tsx`; the value moves to the
  warehouse detail ([WA-7-2](#wa-7-2-warehouse-detail)). Remove the "inventory
  value" button in `components/inventory/stock-list.tsx`, the
  `/inventory/stock/value` crumb in `build-crumbs.ts`, and the dead
  `nav:item.inventoryValue` key in both `en` and `id`.
- **Inventory section** (decided 2026-12-05). Rebuild the Inventory block of
  `nav-config.ts` as seven top-level entries, in this order, and remove the
  `item.items` group. The four new groups are parents with an icon, no
  `url` and no permission (`filterNav` hides a group with no visible
  child); every child keeps or takes the permission shown:

  | # | Entry | Children (key, URL, permission) |
  | --- | --- | --- |
  | 1 | Warehouses (leaf, as today) | — |
  | 2 | Products (`item.products`, `Package`) | Product List (`item.productList`, `/products/list`, `product.read`); Product Categories (`item.productCategories`, `/products/categories`, `product.read`) |
  | 3 | Components (`item.components`, `Cpu`) | Component List (`item.componentList`, `/inventory/components/list`, `product.read`); Component Categories (`item.componentCategories`, `/inventory/components/categories`, `product.read`) |
  | 4 | Materials (`item.materials`, `Layers`) | Material List (`item.materialList`, `/inventory/materials/list`, `product.read`); Material Categories (`item.materialCategories`, `/inventory/materials/categories`, `product.read`) |
  | 5 | Stock (`item.stockGroup`, `Boxes`) | Item Stock (`item.stock`, `/inventory/stock/list`, `stock.read`; receive and issue are dialogs on this page, [WA-8-8](#wa-8-8-stock-receive), [WA-8-9](#wa-8-9-stock-issue)); Stock Adjustment (`/inventory/stock/adjustments`, `stock_adjustment.read`); Item Movements (`/inventory/stock/movements`, `stock.read`) |
  | 6 | Assets (group, as today) | unchanged |
  | 7 | Procurement (group, as today) | unchanged |

  - **Product List.** Move `routes/_authed/products/index.tsx` to
    `routes/_authed/products/list/index.tsx` (`createFileRoute` id
    `'/_authed/products/list/'`); the page is [WA-5-1](#wa-5-1-products).
  - **Product Categories.** Move `routes/_authed/product-categories/index.tsx`
    to `routes/_authed/products/categories/index.tsx` (id
    `'/_authed/products/categories/'`). After
    [BE-9-3](backend-adjustment.md#be-9-3-component-and-material-categories)
    it lists product categories only; until then it still shows the shared
    list.
  - **Component List and Material List.** Move
    `routes/_authed/inventory/components/index.tsx` to
    `inventory/components/list/index.tsx` and
    `routes/_authed/inventory/materials/index.tsx` to
    `inventory/materials/list/index.tsx`; the pages are
    [WA-8-1](#wa-8-1-components) and [WA-8-4](#wa-8-4-materials).
  - **Component Categories and Material Categories** are new pages,
    [WA-8-12](#wa-8-12-component-categories) and
    [WA-8-13](#wa-8-13-material-categories).
  - **Stock.** The group takes the new `item.stockGroup` key ("Stock" /
    "Stok") and the `item.stock` page label becomes "Item Stock" / "Stok
    Barang". The stock list moves from `/inventory/stock` to
    `/inventory/stock/list`: move `routes/_authed/inventory/stock/index.tsx`
    to `routes/_authed/inventory/stock/list/index.tsx` (id
    `/_authed/inventory/stock/list/`). **Receive Stock and Issue Stock are
    no longer pages** (owner decision 2026-12-06): delete
    `routes/_authed/inventory/stock/receive.tsx` and `issue.tsx`, their two
    nav leaves and their crumbs (`item.stockReceive`, `item.stockIssue`);
    they become dialogs opened from the Item Stock page
    ([WA-8-8](#wa-8-8-stock-receive), [WA-8-9](#wa-8-9-stock-issue)).
    Stock Adjustment (`/inventory/stock/adjustments`, `/adjust`) and Item
    Movements (`/inventory/stock/movements`) keep their URLs. The
    `/inventory/stock` crumb points at `/inventory/stock/list`; the dashboard
    links (`dashboard-page.tsx`) and the nav leaf use the new URL.
  - Detail and edit pages keep their URLs (`/products/$productId`,
    `/inventory/components/$componentId`, `/inventory/materials/$materialId`
    and their `/edit`): the static `list` and `categories` segments win
    over the id parameter in TanStack Router, and ids are UUIDs.
  - **No page at `/products`, `/inventory/components` or
    `/inventory/materials`**, and no redirect. In `build-crumbs.ts`, replace
    `'/products'`, `'/product-categories'`, `'/inventory/components'` and
    `'/inventory/materials'` with the six new list and category paths, and
    make the `/products`, `/inventory/components` and
    `/inventory/materials` ancestor crumbs of the detail and edit pages
    point at their `/list` page (labels `item.products`,
    `item.components`, `item.materials`), so no crumb links to a missing
    page.
  - **Links.** `itemListLink` in `lib/item-routes.ts` returns
    `/products/list`, `/inventory/components/list` and
    `/inventory/materials/list`; change every other link or `navigate` to
    the old list URLs (detail back buttons, create and delete redirects,
    dashboard links; grep `apps/web-admin/src`). Leave API paths in
    `lib/*-api.ts` (`/products`, `/product-categories`,
    `/inventory/components`, `/inventory/materials`): they are backend
    routes.
  - **Locale keys** in both `en/nav.ts` and `id/nav.ts`: add
    `item.productList` (Product List / Daftar Produk),
    `item.productCategories` (Product Categories / Kategori Produk),
    `item.componentList` (Component List / Daftar Komponen),
    `item.componentCategories` (Component Categories / Kategori Komponen),
    `item.materialList` (Material List / Daftar Material),
    `item.materialCategories` (Material Categories / Kategori Material) and
    `item.stockGroup` (Stock / Stok); change `item.stock` to Item Stock /
    Stok Barang; delete `item.items` and `item.itemCategories` once
    nothing uses them. `item.products`, `item.components` and
    `item.materials` become the group labels.
  - Replace the block comment ("Products are the main master …") with one
    line saying each catalog is a group with its list and categories.
- **Warehouse edit page.** Delete `routes/_authed/warehouses/$warehouseId.edit.tsx`
  and regenerate `routeTree.gen.ts`; editing moves to a dialog on the
  warehouse detail ([WA-7-2](#wa-7-2-warehouse-detail)). The detail header
  button and the Edit row action in `components/inventory/warehouse-list.tsx`
  open that dialog instead of navigating; remove the
  `/warehouses/$warehouseId/edit` crumb from `build-crumbs.ts`.
- **Integrations = API Docs, MCP, Webhooks, API Keys**, in that order
  ([ADR-0034](../../architecture/decisions/ADR-0034-open-api-mcp-and-webhooks.md),
  [BE-5-1](backend-adjustment.md#be-5-1-remove-the-whatsapp-and-n8n-integrations)).
  Add the API Docs ([WA-4-2](#wa-4-2-api-docs)) and MCP ([WA-4-3](#wa-4-3-mcp))
  leaves, keep Webhooks ([WA-4-4](#wa-4-4-webhooks)) and the moved API Keys
  ([WA-4-1](#wa-4-1-api-keys)), and remove the WhatsApp AI and Website Catalog
  leaves. Delete `routes/_authed/integrations/whatsapp-ai/` (index,
  `$conversationId`, `faq`) and `routes/_authed/integrations/website-catalog/`
  (its listing fields move to [WA-5-2](#wa-5-2-product-detail)); remove their API
  helpers, breadcrumbs and locale keys. Remove the "send by WhatsApp via
  assistant" action from the shared `send-document-card.tsx` (quotation and
  invoice detail); a `wa.me` share link built from the customer phone may
  stay.
- Move the `settings/organizations` (ownerOnly), `settings/code-numbers`
  (orAppAdmin + `code_number.read`) and `settings/payroll` (orAppAdmin +
  `payroll.approve`) nav leaves into the Administration section. Their URLs
  stay under `/settings/*`; only the nav grouping changes.
- **Human Resource grouping.** In the HR section of `nav-config.ts`, keep
  `item.employees` and `item.hrTasks` as independent top-level leaves. Add a
  parent `Schedule & Attendance` (icon `CalendarCheck`) with children
  schedule, attendance, site visits, leave, overtime and work reports, and a
  parent `Payroll` (icon `Wallet`) with children payroll and freelance pay.
  Use the existing parent shape (`titleKey` + `icon` + `items`; `url` is
  optional and may be omitted so the parent only toggles), keep
  every child's permission and URL unchanged, and let `filterNav` hide a
  parent when none of its children is visible.
- Add the new group labels (`item.hrScheduleAttendance`, `item.hrPayroll`) to
  both `packages/locales/src/en/nav.ts` and `id/nav.ts`; keep the `Employees`
  and `HR Tasks` labels as they are.
- Regenerate `routeTree.gen.ts` after the moves, then run the locale
  parity/dead-key tests and `bunx tsc -p tsconfig.app.json --noEmit`.

What shouln't you do:

- Do not delete backend archive endpoints, `finance.report_archives` data,
  `/finance/reports`, or the financial-reports nav leaf.
- Do not leave redirects or aliases for `/reports*` or
  `/subscription/api-keys`; this repo allows one URL per page, no aliases.
- Do not change the license API-key backend routes, permissions, or token
  issuance while only the web route moves.
- Do not move company profile, payment gateways, document settings, or
  travel settings out of Settings.
- Do not keep `/warranties` or `/subscription*` as hidden pages or
  redirects, and do not add a second contract list outside the project
  detail and the customer history tab.
- Do not keep `/products`, `/product-categories`, `/inventory/components`
  or `/inventory/materials` as a list, a redirect or an empty page; each
  list and category page has exactly one URL.
- Do not change the backend catalog or category routes or the `product:*`
  permissions in this section; the new category routes are
  [BE-9-3](backend-adjustment.md#be-9-3-component-and-material-categories).
- Do not move or rename the Assets and Procurement groups or their
  children.
- Do not keep `/inventory/stock/value`, `/inventory/stock/receive`,
  `/inventory/stock/issue`, `/inventory/stock` (as a page),
  `/warehouses/$warehouseId/edit`,
  `/integrations/whatsapp-ai*` or `/integrations/website-catalog` as hidden
  pages or redirects.
- Do not leave orphan route files, `routeTree.gen.ts` entries, locale keys,
  or unused API helpers behind.
- Do not move Employees or HR Tasks into the new groups; they stay
  independent master-data leaves.
- Do not rename existing child routes or locale keys, and do not reuse
  `item.payroll` as the Payroll group label (it already names the payroll
  page).
- Do not put permissions or `orAppAdmin`/`ownerOnly` flags on the new parent
  groups; visibility follows the children through `filterNav`.

What is possible blocker:

- Deleting `/reports/monthly-archives` removes the only UI to archive and
  read frozen monthly statements (P&L, balance sheet, cash flow, management
  pack); the backend keeps the data. Accepted; restoring it means rebuilding
  the page.
- The locale dead-key and parity guards fail until every removed key is
  deleted from both `en` and `id` bundles and every `t('...')` reference is
  gone.
- `routeTree.gen.ts` produces type errors until regenerated; breadcrumb and
  active-nav resolution (`findNavLeaf`) follow the moved URLs.
- New parent labels need distinct keys in both `en` and `id` `nav` bundles;
  `item.payroll` is taken by the payroll page, so the group key must not
  collide.
- A parent with no `url` is a toggle only; with a `url` it also navigates.
  Pick one and verify the collapsed (icon) sidebar still reaches every child.
- Default expand/collapse state matters: a closed group makes the section
  compact but hides pages until clicked. Confirm the sidebar opens the group
  holding the current route.
- **Category split order.** Component and Material Categories need
  [BE-9-3](backend-adjustment.md#be-9-3-component-and-material-categories)
  on [DB-8-3](database-adjustment.md#db-8-3-component-and-material-category-tables);
  the nav groups and list moves can land before them, with the two new
  category leaves added when their pages exist.
- **Bookmarks.** Old `/products`, `/product-categories`,
  `/inventory/components` and `/inventory/materials` URLs give the
  not-found page. Accepted: nothing is deployed.
- Apart from the licence move, the integration removal and the category
  split, no API, permission, or `docs/database/` change is needed; the list
  moves are web routes only. The licence move needs
  [BE-3-4](backend-adjustment.md#be-3-4-licence-contracts-belong-to-a-project)
  on [DB-3-4](database-adjustment.md#db-3-4-licence-contract-project-link)
  first; the integration removal needs
  [BE-5-1](backend-adjustment.md#be-5-1-remove-the-whatsapp-and-n8n-integrations).
- **Company-wide renewal view.** Deleting `/subscription` removes the one
  list of every contract due for renewal; the dashboard subscriptions widget
  (contracts due within 30 days) is the remaining overview. Accepted.

**Status check (working progress)** — update as work lands:

| Item | Current state | Status |
| --- | --- | --- |
| Remove Reports section + page | `M12 — Reports` block, `/reports` and `/reports/monthly-archives` still present | not started |
| Move API Keys to Integrations | leaf under Integrations for every staff member (`internalRole`), `/integrations/api-keys`; `/subscription/api-keys` deleted | implemented (ERP-0301, 2026-12-07, UAT pending) |
| Projects section = Projects + Tickets | Warranty and Subscription (4 children) still in the section | not started |
| Warranty list and `/subscription*` pages removed, contract detail under the project | `/warranties`, `/subscription*` still present | not started |
| Licence applications in Settings | `/subscription/applications` | not started |
| Inventory Value leaf and page removed | `Inventory Value` leaf and `/inventory/stock/value` page | not started |
| Inventory section = Warehouses, Products, Components, Materials, Stock, Assets, Procurement | Warehouses, Inventory Value, Products leaf, Items group (8 children), Assets, Procurement | not started |
| List pages at `/products/list`, `/inventory/components/list`, `/inventory/materials/list`; product categories at `/products/categories`; crumbs and links updated | `/products`, `/inventory/components`, `/inventory/materials`, `/product-categories` | not started |
| Component and Material Categories leaves | none (one shared Item categories leaf) | not started |
| Stock group with Item Stock label at `/inventory/stock/list` | stock pages are children of Items; `item.stock` is "Stock" at `/inventory/stock` | not started |
| Receive Stock and Issue Stock pages and leaves removed (dialogs on Item Stock) | `/inventory/stock/receive` and `/inventory/stock/issue` pages with nav leaves | not started |
| Warehouse edit page removed | route file, `routeTree.gen.ts` entry and crumb deleted; edit is a dialog (ERP-0312) | implemented (browser UAT pending) |
| Integrations nav = API Docs, MCP, Webhooks, API Keys | API Docs, MCP, Webhooks, API Keys | implemented (ERP-0301, 2026-12-07, UAT pending) |
| WhatsApp AI and Website Catalog pages removed | removed with their API clients, crumbs and locale keys | implemented (ERP-0301, 2026-12-07, UAT pending) |
| Move admin-only settings to Administration | Organizations, Code numbers, Payroll settings still under Settings | not started |
| Group Human Resource nav | Employees and HR Tasks as leaves; `Schedule & Attendance` (6 children) and `Payroll` (2 children) groups; the group holding the current page opens | implemented (ERP-0301, 2026-12-07, UAT pending) |

## All User Interface

Backend: server sort and pagination contracts are
[BE-1-1](backend-adjustment.md#be-1-1-list-contracts-sort-and-pagination). Create
dialogs reuse the existing `POST` endpoints.

Adjustment:

- Every Create or Add button opens a dialog; there is no `/new` page route
  anymore.
- Every Create or Add button has a leading icon (`Plus` or a more specific
  lucide icon) before its label.
- Every table row action is an icon-only button (`Button size='icon'`) with a
  `Tooltip` label; no text-labelled action buttons in a row.
- Sections use `@ims-erp/ui/components/card` (`Card`, `CardHeader`,
  `CardContent`, `CardFooter`); no extra margin container around a section.
- Empty entries (no data loaded, no rows, no results) use
  `@ims-erp/ui/components/empty`, with an icon.
- Tables use `@ims-erp/ui/components/table` with TanStack Table; sort on the
  backend where possible, give every column a header (including `Actions`),
  and paginate them.
- List state (page, limit, sort, search, filters) lives in React state held
  by one zustand store persisted to `sessionStorage`, not in the browser
  URL.
- Data loading shows `@ims-erp/ui/components/skeleton`
  (`packages/ui/src/components/skeleton.tsx`) shaped like the content it
  replaces; no "Loading…" text or spinner as the loading state.
- Pagination renders with `@ims-erp/ui/components/pagination`
  (`packages/ui/src/components/pagination.tsx`) and is typed with
  `TPaginationRequest` / `TPaginationMeta` / `TPaginationResult` from
  `@ims-erp/common` (`packages/common/src/contracts/pagination.ts`).
- Filters use a single dropdown pattern; no free-text filter rows.
- A create dialog split into steps uses one shared step tracker.
- The import dialog's template button has a leading icon.
- Item pickers on documents list catalog items, never units.

What should you do:

- **Create dialogs.** Delete every `/new` route file and render its form in a
  dialog from the owning list/detail page:
  `tickets/new.tsx`, `sales/quotes/new.tsx`, `sales/invoices/new.tsx`,
  `sales/returns/new.tsx`, `sales/deliveries/new.tsx`, `subscription/new.tsx`,
  `projects/new.tsx`, `projects/$projectId/bast/new.tsx`,
  `assets/borrowings/new.tsx`, `procurement/purchase-requests/new.tsx`,
  `procurement/purchase-orders/new.tsx`, `procurement/receipts/new.tsx`,
  `procurement/purchase-returns/new.tsx`.
- Convert each form component to a controlled `*CreateDialog` (open state,
  close/reset on success, server error inside the dialog) and replace the
  `Link to=".../new"` call sites with that dialog. Preserve the current
  preselection inputs (`ticketId`, `salesOrderId`, `goodsReceiptId`,
  `purchaseOrderId`, `fromRequest`, `customerId`) as dialog props.
- Delete the route files, regenerate `routeTree.gen.ts`, and remove the
  matching `Link` imports, route types and locale keys that exist only for the
  old pages.
- **Create button icons.** Give every Create/Add trigger a leading icon (for
  example `<Plus data-icon='inline-start' />` inside the `Button`), including
  the dialog header actions, card-header actions and dashboard quick links.
  Keep the label text; the icon never replaces it.
- **Row actions as icon buttons.** Render table row actions with
  `Button size='icon'` + a lucide icon, wrapped in
  `@ims-erp/ui/components/tooltip` (`Tooltip` + `TooltipTrigger` +
  `TooltipContent`) whose content is the action label. Keep `aria-label` on
  the trigger, keep a destructive action tinted, and let `RowActions` render
  three or fewer as icon buttons and more as an ellipsis menu. Wrap the app
  shell once in `TooltipProvider` if it is not already there.
- **Cards.** Make each page section a `Card`; delete wrapper `div`s that add
  margins/padding around the card. Page layout keeps only the outer flex/grid
  gap; card spacing comes from `--card-spacing` and `CardHeader` /
  `CardContent` / `CardFooter`.
- **Empty states.** Replace `EmptyState`, bare "no data" text and empty table
  bodies with `Empty` + `EmptyHeader` + `EmptyMedia variant='icon'` +
  `EmptyTitle` / `EmptyDescription` / `EmptyContent`, passing a relevant lucide
  icon (and a retry/create action when useful).
- **Tables.** Move raw `<Table>` markup onto the shared
  `components/data-table/data-table.tsx` (`DataTable`, `DataTableCard`,
  `DataTableColumnHeader`, `ServerSortHeader`, `RowActions`) where the page
  does not already use it. Define every column with a `header`; the actions
  column gets a real header label, never an empty `TableHead`.
- **Server sort.** Use `ServerSortHeader` when pagination is server-side, bound
  to the whitelisted sort enum from
  [BE-1-1](backend-adjustment.md#be-1-1-list-contracts-sort-and-pagination); use
  `DataTableColumnHeader` only for fully client-side tables. Reset to page 1
  on sort change; sort is list state (see **List state** below).
- **List state.** Page, limit, sort, search and filters of every list live
  in one zustand store, `lib/list-state-store.ts` (zustand 5 is already a
  web-admin dependency, see `lib/organization-store.ts`):
  - the store maps a stable list key (`'sales.invoices'`,
    `'crm.customers'`, ...) to `{ page, limit, sort, search, filters }`;
  - a hook `useListState(listKey, defaults)` returns that state and its
    setters; changing filters, search or sort resets `page` to 1, and
    `limit` defaults to the one shared page size;
  - the store uses zustand's `persist` middleware with
    `createJSONStorage(() => sessionStorage)`, a store `name`, a
    `version` number and a `migrate` that drops state from an older
    version, so Back from a detail page and a refresh both keep the list
    where it was, while a new tab starts clean;
  - `resetAll()` clears the store and its `sessionStorage` entry; call it
    on sign-out and on an organization switch, next to the
    `organization-store` reset;
  - list `queryOptions` take the state as input and put it in the query key
    (`[..., page, limit, sort, search, filters]`).
  Remove page, limit, sort, search and filter keys from the routes'
  `validateSearch` and replace every
  `navigate({ search: (prev) => ({ ...prev, page }) })` and filter
  navigation with the store setters; move the lists that keep a local
  `useState` page onto the store too.
  **Pre-filtered navigation** from another page writes the store first, then
  navigates without a query string, for example
  `setFilters('crm.customers', { kind: 'company' })` then
  `navigate({ to: '/crm/customers' })` (replaces `?kind=company` and the
  `periodType`/`date` link into `/hr/work-reports`).
  **Not list state:** parameters that pick a record or open an action stay as
  route params or search params, for example `productId` on
  `/inventory/stock/adjust`, dialog preselection (`customerId`,
  `ticketId`, ...) and the dashboard quick-link `create` param
  ([WA-1-1](#wa-1-1-dashboard)).
- **Loading state.** Every query-driven view shows `Skeleton` from
  `@ims-erp/ui/components/skeleton` while its first load is pending:
  - tables: `DataTable`'s skeleton rows (one `Skeleton` per cell, the page
    size as row count), already in `components/data-table/data-table.tsx`;
  - detail pages and cards: `components/page-skeleton.tsx`, or `Skeleton`
    blocks sized like the title, fields and cards they stand for;
  - dialogs, selects and comboboxes that load options: a `Skeleton` line in
    place of the list;
  - keep one `sr-only` `common:state.loading` label per skeleton region for
    screen readers.
  Replace visible "Loading…" text (for example
  `components/finance/supplier-payment-dialog.tsx`, `users.loading`,
  `audit.loading`, `user.loadingAccount`) and spinners used as a page or
  section state. A refetch of data already on screen keeps the old rows
  (`placeholderData: keepPreviousData`) instead of flashing skeletons; a
  spinner inside a submitting button stays allowed.
- **Pagination contract.** Type list requests with `TPaginationRequest`
  (`page` 1-based, `limit`) and the response metadata with `TPaginationMeta`
  (`page`, `limit`, `total`, `totalPages`) from `@ims-erp/common`. The HTTP
  envelope is `TApiPaginatedResponse<T>` (`okPaginated` puts the service's
  `TPaginationResult.meta` in `pagination`); every `lib/*-api.ts` list helper
  returns it as `TPaginationResult<T>` (`{ meta, data }`) instead of the
  ad-hoc `{ rows, pagination }` shapes used today, so pages read
  `data.meta.totalPages` / `data.meta.total` everywhere.
- **Pagination UI.** Every table is paginated and renders the shared
  `components/pagination/pagination-controls.tsx` in the `CardFooter`. That
  component is built only from `@ims-erp/ui/components/pagination`
  (`Pagination`, `PaginationContent`, `PaginationItem`, `PaginationLink`,
  `PaginationPrevious`, `PaginationNext`, `PaginationEllipsis`); replace its
  local `Button` + lucide chevrons with `PaginationPrevious` /
  `PaginationNext` / `PaginationLink` (`isActive` on the current page, the
  `text` prop translated, SPA navigation through `onClick` or a router
  `Link` passed as the anchor, out-of-range buttons disabled). It takes a
  `TPaginationMeta` and shows the total row count next to the pages. Use the
  API metadata, never `rows.length`. Reset to page 1 when a filter or sort
  changes, read `page`/`limit` from the list state, and use one default
  page size across list pages. Client-side pagination is only the fallback
  for a list on the backend's documented exempt list. Delete the per-list
  copies that import the pagination primitives directly (for example
  `components/assets/asset-category-list.tsx`).
- **Filters.** Use one labelled single-select dropdown per filter, held in
  the list state, with a clear/reset action that resets the list's filters
  in the store. Keep the current filter values and API query parameters
  unchanged.
- **Multi-step dialogs.** Add one `Stepper` primitive to
  `packages/ui/src/components/stepper.tsx` (export
  `@ims-erp/ui/components/stepper`), modelled on the shadcn studio Base UI
  stepper, variant **Stepper 2** (reference:
  <https://shadcnstudio.com/preview/components/base/stepper?index=1>, the
  second preview, steps "Details / Confirm / Done"):
  - composition in the shadcn style: `Stepper` (`value`, `onValueChange`,
    `orientation`), `StepperItem` (`step`, `completed`, `disabled`),
    `StepperTrigger`, `StepperIndicator`, `StepperTitle`,
    `StepperDescription`, `StepperSeparator`;
  - look (Stepper 2): a horizontal row of small rounded-square indicators
    with the step title centred **under** each, joined by thin connector
    lines that fill the space between them. The active step is filled
    (`primary`) with a ring around it; a completed step is filled without
    the ring and its connector to the next step is filled too; a later step
    has a muted background and a muted connector. An optional one-line
    description sits under the title (Stepper 3 style), used only when a
    dialog needs it. Below the `sm` breakpoint it switches to a vertical
    layout;
  - **icons:** `StepperIndicator` shows the step number by default, or the
    step's lucide icon when one is given (`icon` on the step, for example
    `IdCard`, `Tag`, `Boxes` for the product dialog), in every state; the
    icon is decorative (`aria-hidden`) and the title stays the accessible
    name;
  - states as `data-state='active' | 'completed' | 'inactive'` styled with
    the theme tokens (`primary`, `muted`, `border`), `aria-current='step'`
    on the active item, and the list exposed as an ordered list for screen
    readers;
  - built on Base UI and `lucide-react` like the rest of `@ims-erp/ui`; no
    stepper package;
  - **rebuilt from scratch** (owner decision 2026-12-05): the reference is
    for the look and behaviour only; none of its code is copied.
  Wrap it once in web-admin as `StepTracker`
  (`components/form/step-tracker.tsx`, props `steps`: translated titles
  with an optional description and an optional icon each, and `current`). Every multi-step create dialog
  uses it
  ([WA-2-2](#wa-2-2-crm-customers) customer, [WA-7-1](#wa-7-1-warehouses)
  warehouse, [WA-5-1](#wa-5-1-products) product) with the same behaviour:
  - `Next` validates only the current step; `Back` keeps every value (steps
    stay mounted or share one form state);
  - the last step's primary button saves once, with one payload;
  - the step change animates with `tw-animate-css` utilities, respects
    `prefers-reduced-motion`, and moves focus to the step heading;
  - the indicator shows the current step and its label, not a percentage;
  - a completed step's trigger may jump back to it; a later step is reached
    only through `Next`.
- **Item pickers.** Every item picker on a document or a composition lists
  **catalog items** only, never units, grouped by kind (product,
  component, material) from the three catalog lists (`/products`,
  `/inventory/components`, `/inventory/materials`,
  [BE-9-1](backend-adjustment.md#be-9-1-models-and-units-per-kind)), and
  sends `itemType` + `itemId`: quotation and invoice lines
  (`components/sales/quotation-form.tsx`, `invoice-form.tsx`), sales order
  lines, purchase order lines
  (`components/procurement/purchase-order-form.tsx`), lead items
  (`components/crm/lead-form-dialog.tsx`) and the composition editor
  (`components/inventory/product-composition.tsx`, components and
  materials only). Units are picked only where a real item moves:
  delivery ([WA-10-1](#wa-10-1-sales-deliveries)), stock issue, receive and
  adjust ([WA-8-8](#wa-8-8-stock-receive)..[WA-8-10](#wa-8-10-stock-adjust)) and
  installing a component ([WA-5-2](#wa-5-2-product-detail)).
- **Import dialogs.** In the shared `components/import-dialog.tsx` the
  "Download the template" button gets a leading `Download` icon
  (`<Download data-icon='inline-start' />`) before its label, so every
  import (products, opening stock and the other callers) shows it.

What shouln't you do:

- Do not keep `/new` routes, redirects, or two copies of the same form; one
  dialog is the only create path.
- Do not expect backend `POST` endpoints to change; "No `/new`" is a frontend
  route change only.
- Do not add a Create/Add button without a leading icon, and do not replace the
  button label with the icon alone.
- Do not ship a row action as a text button, an icon with no tooltip, or a
  tooltip with no accessible name; do not nest a `Tooltip` trigger around a
  disabled-only control that cannot be hovered without a wrapper.
- Do not wrap `Card` in margin/padding containers or replace it with a custom
  bordered `div`.
- Do not render icon-less empty states or leave an empty table body with no
  explanation.
- Do not client-sort a server-paginated table (it reorders only the current
  page).
- Do not load a full table into the browser when the endpoint is paginated, or
  render an unbounded table; do not add a second pagination component.
- Do not compute the page count from the current rows; use the API pagination
  metadata.
- Do not declare local pagination types (`{ page, totalPages }`, `rows`,
  `pagination`) next to the shared `TPagination*` contract.
- Do not show "Loading…" text, a spinner or an empty state while data is
  still loading, and do not show skeletons on a background refetch.
- Do not build a skeleton or pagination primitive outside `@ims-erp/ui`.
- Do not keep page, limit, sort, search or filters in the URL, in a
  component's local `useState`, or in `localStorage`; one persisted list
  store only.
- Do not keep list state across a sign-out or an organization switch.
- Do not put record-picking or action parameters (`productId`, dialog
  preselection, `create`) in the list store.
- Do not leave an `Actions` column header blank or duplicate a header for the
  same column.
- Do not invent a second filter component when the shared dropdown pattern
  covers it.
- Do not build a per-dialog stepper or a stepper outside `@ims-erp/ui`, do
  not use a `Progress` bar as the step indicator, and do not copy the
  reference's code.
- Do not use tabs as steps or save before the
  last step.
- Do not change permissions, ownership checks, or list semantics while
  restyling.

What is possible blocker:

- **Dialog conversion scale.** 13 `/new` routes, several nested or
  preselection-driven (`bast/new`, `purchase-returns/new` from a receipt,
  invoices/quotes from a ticket). Each form currently reads router
  params/search; dialogs need the same inputs as props and must reset cleanly
  on close and after success.
- **Old links break.** Bookmarks or external links to `/new` will 404; this
  repo does not add aliases. Accept, or add a one-time redirect only with an
  owner decision.
- **Backend sort coverage.** A column can only use `ServerSortHeader` once its
  list whitelists the field in
  [BE-1-1](backend-adjustment.md#be-1-1-list-contracts-sort-and-pagination);
  computed columns stay non-sortable until the backend computes them in SQL.
- **TanStack Table v9.** The repo uses v9 (`useTable`, `tableFeatures`,
  `data-table-features.ts`), not the v8 `useReactTable` API. New tables must
  register needed features and use `DataTableFeatures`; mixing versions or
  headers will not type-check.
- **Table scope.** 24+ files still render raw `TableHead` rows; a full sweep is
  not one change. Split by module/vertical and keep one `DataTable` pattern.
- **Pagination state.** Filters, search and sort must reset `page` in the
  store. A list that keeps `page=5` after a filter shrinks the result shows an
  empty page; the hook also clamps `page` to `meta.totalPages` after a
  response.
- **No shareable list links.** A link, bookmark or new tab opens a list with
  its default state; a filtered view can no longer be sent to a colleague.
  Accepted (owner decision 2026-12-05).
- **Stored shape drift.** Renaming a filter leaves old values in
  `sessionStorage`; bump the store `version` with every change to a stored
  shape.
- **URL-state sweep.** About 33 routes carry `page` in `validateSearch` and
  about 21 components navigate with `search` (counted before the UI sweep
  on this branch); tests and breadcrumbs that read search params change with
  them. Split by module like the table sweep.
- **Shared control behaviour.** `PaginationControls` renders nothing when
  there is at most one page. If every table must still show the total and page
  size, extend that component once rather than adding per-page footers.
- **`PaginationLink` renders an anchor.** The `@ims-erp/ui` primitive wraps
  an `<a>` (`nativeButton={false}`); for SPA paging pass a TanStack Router
  `Link` or an `onClick` with `preventDefault`, and give disabled
  Previous/Next `aria-disabled` plus no `href`, since an anchor has no
  `disabled` attribute.
- **Client helper sweep.** 34 `lib/*-api.ts` files map the envelope to
  `{ rows, pagination }`; moving them to `TPaginationResult<T>` touches every
  list page that reads them. Split by module like the table sweep.
- **Skeleton scope.** About 50 components read `isPending` / `isLoading`
  without `Skeleton` or `DataTable`; each needs a skeleton shaped like its own
  content, so this is a per-page sweep, not a global replace.
- **Filter inconsistency.** Filters differ per page (single vs multi value,
  date ranges, free text). Decide per page whether it is a dropdown or a
  documented exception.
- **Card refactor risk.** Removing margin wrappers can change page rhythm and
  responsive gaps; verify list, detail, dashboard and print pages separately.
- **Tooltip provider.** `@ims-erp/ui/components/tooltip` is Base UI based and
  needs a `TooltipProvider`; confirm the app shell mounts exactly one, or every
  icon action mounts its own provider.
- **Icon-only discoverability.** Row actions without labels rely on tooltips,
  which do not exist on touch. Keep `aria-label` and confirm the action set is
  obvious on a phone table.
- **Icon and button conventions.** The repo's `Button` already has a
  `data-icon` convention; check it before styling icons, and audit existing
  Create/Add buttons so the icon prefix is consistent everywhere.

**Status check (working progress)** — update as work lands:

| Item | Current state | Status |
| --- | --- | --- |
| Create buttons open dialogs | all 13 `/new` routes deleted; forms are `*CreateDialog` on their list/detail page (ERP-0267) | implemented |
| Create buttons have a leading icon | create triggers across the swept verticals carry `Plus`/specific icons | implemented |
| Row actions as icon buttons with tooltip | `RowActions` icon buttons wrapped in `Tooltip`; one `TooltipProvider` in `MainLayout`; text-labelled row buttons removed in the swept verticals | implemented |
| Card-based sections | `Card` sections without margin wrappers in the swept pages; report/print pages use their own frame | implemented |
| Empty states with icon | `EmptyState`/`ErrorState` (icon `Empty`) replace bare no-data text in the swept verticals | implemented |
| Shared `DataTable` everywhere | data grids use `DataTable`; 9 report/print tables keep raw `Table` for `TableFooter` totals (documented exception) | implemented (with documented exception) |
| Server-side sorting in tables | every list sorts on the backend (ERP-0268–0270); `ServerSortHeader` wired on sales, procurement, tickets, projects, leads, warranties, stock, HR, accounts, journal and bills (ERP-0272) | implemented (finance lists still to wire) |
| Table pagination | swept lists use `PaginationControls` with `meta={data.pagination}`; page resets on filter change | implemented |
| Dropdown filters | labelled single-select dropdowns with a clear option across the swept lists | implemented |
| List state in a persisted zustand store | `lib/list-state-store.ts` exists and is wired on `/tickets`, `/projects` and the supplier-bill table; `resetAll()` on sign-out and org switch (ERP-0273). Other lists still local | in-progress |
| Skeleton loading states | `DataTable loading` / `PageSkeleton` / `SectionSkeleton`; no page-level "Loading…" text left | implemented |
| Pagination on `@ims-erp/ui` primitives | `PaginationControls` rebuilt on `PaginationLink`/`Previous`/`Next`/`Ellipsis` + `TPaginationMeta` (ERP-0267) | implemented |
| `TPagination*` contract in list helpers | all 48 helpers across 33 `lib/*-api.ts` files return `TPaginationResult<T>`; 283 call sites updated (ERP-0267) | implemented |
| Shared `Stepper` in `@ims-erp/ui` and `StepTracker` for multi-step dialogs | no stepper in `packages/ui`; customer, warehouse and product create dialogs are single forms | not started |
| Item pickers list catalog items by kind | one product picker over every kind | not started |
| Import template button with a leading icon | text-only template button in `components/import-dialog.tsx` | not started |
| List state in one persisted store | `lib/list-state-store.ts` + `useListState`; tickets, projects and supplier bills migrated; `resetAll()` on sign-out and org switch (ERP-0273) | in-progress |

## Address forms

Backend: [BE-2-1](backend-adjustment.md#be-2-1-location-address-service) (address
create/update), [BE-2-2](backend-adjustment.md#be-2-2-map-reverse-lookup-and-geocoding)
(centroids, reverse lookup, geocoding); data in
[DB-2-1](database-adjustment.md#db-2-1-polymorphic-locationaddresses) and
[DB-2-2](database-adjustment.md#db-2-2-region-centroids-for-the-map).

Adjustment:

- Every address create and update form writes the `location.addresses` shape:
  `tags` (with `default`), `village_id`, `latitude`/`longitude` (the backend
  writes the PostGIS `point`) instead of `kind`/`isPrimary`.
- The address point is set on a **Leaflet** map with OpenStreetMap public
  tiles, next to the **location combobox** (province → regency → district →
  village) and the **address text**. The three stay in sync both ways.

What should you do:

- **One shared picker.** Build `AddressLocationPicker` once in a shared
  package (`packages/ui` or a new `packages/map`) with `leaflet` and
  `react-leaflet` (React 19 compatible), and use it in web-admin,
  [web-employee](web-employee-adjustment.md#we-1-employee-profile-address)
  and [web-customer-portal](web-customer-portal-adjustment.md#wcp-2-addresses-from-the-new-address-shape).
  Move `components/inventory/location-cascade.tsx` (and its
  `searchable-select`) into that package so all three apps use one combobox.
- **Layout** (owner, 2026-12-07): the fields first, then the map at the full
  width of its container (also inside dialogs), never beside the fields.
- **One state.** The picker owns `{ addressLine, villageId, latitude,
  longitude }` and reports it through `onChange`; the form stores only these.
  Typed latitude/longitude keep their text until both are numbers; only then
  do they set the point.
  District, regency and province stay presentation state, as today.
- **Sync rules.**
  - *Combobox → map:* choosing a province, regency, district or village flies
    the map to that region's `bbox` or `centroid`. The pin is not moved when
    the user already placed it inside the chosen region.
  - *Map → combobox:* dragging the pin, clicking the map or "Use my location"
    (browser geolocation) sets the coordinates, calls `/locations/reverse` and
    fills the combobox down to the village, marked "approximate".
  - *Map → text:* the same pin change calls `/locations/geocode/reverse`; the
    suggested street text fills `addressLine` when it is empty, otherwise it is
    offered as a one-click suggestion. Typed text is never overwritten
    silently.
  - *Text → map → combobox:* a "Find on map" action (and a debounced pause of
    at least 1 s after typing stops) calls `/locations/geocode`; picking a
    candidate moves the pin and fills the combobox from the candidate's
    internal region chain.
  - *Lat/long inputs:* typing coordinates moves the pin and runs the
    map → combobox and map → text rules.
  - Guard every update with a "source" flag and debounce the network calls so
    the three inputs never update each other in a loop.
- **Leaflet setup.** Tile URL `https://tile.openstreetmap.org/{z}/{x}/{y}.png`
  from `VITE_MAP_TILE_URL` (default that URL), visible "© OpenStreetMap
  contributors" attribution, Leaflet CSS imported once per app, marker icons
  fixed for the bundler (import the icon images instead of relying on
  Leaflet's default path), map rendered client-side only.
- **Forms that use it.** `components/crm/address-form-dialog.tsx` (customer
  person and company addresses on `crm/customers/$customerId.tsx`),
  `components/procurement/supplier-form-dialog.tsx` and
  `procurement/suppliers/$supplierId.tsx`,
  `components/inventory/warehouse-form.tsx` and `warehouses/$warehouseId.tsx`,
  `components/settings/company-profile-form.tsx`, the employee address
  (`lib/hr-records-api.ts` callers), `components/form/claim-personal-fields.tsx`,
  and project sites ([WA-3-1](#wa-3-1-project-detail)).
- **Tags and default.** Replace the `kind` select with a tag picker over the
  canonical tag list and the primary toggle with a "Set as default" row
  action (`setDefault`). Lists show the `default` badge and tags.
- **Exports and print.** Exports and the print letterhead read the `default`
  address.
- Show the backend's "point is far from the village" warning next to the
  combobox without blocking save.
- Add the map, geocoding, tag and warning labels to both `en` and `id`
  bundles; remove the dead `kind`/primary keys.

What shouln't you do:

- Do not call Nominatim or any geocoder from the browser; use the backend
  proxy ([BE-2-2](backend-adjustment.md#be-2-2-map-reverse-lookup-and-geocoding)).
- Do not geocode on every keystroke.
- Do not take the region from Nominatim names; the combobox is filled from the
  internal `/locations/*` chain only.
- Do not build a second map or combobox component per app or per form.
- Do not call a generic location address endpoint; go through the owning
  module's route.
- Do not make the point required for addresses other than project sites; most
  existing addresses have none.
- Do not hide the OpenStreetMap attribution.

What is possible blocker:

- **Centroids first.** The combobox → map direction needs
  [DB-2-2](database-adjustment.md#db-2-2-region-centroids-for-the-map) data;
  until it lands the map can only follow the pin and geocoding.
- **OSM public tile policy.** The public tile server asks for a valid
  referrer, visible attribution and no heavy or bulk use; an ERP with many
  daily users may hit its limits, and a tile provider then has to replace the
  URL (the env variable keeps that a configuration change).
- **Geocoder limits.** Public Nominatim is about 1 request per second for the
  whole backend; a busy form can be told "try again". Results for Indonesian
  addresses vary.
- **Bundle and SSR.** Leaflet touches `window`; lazy-load the picker and keep
  it out of server rendering (the portal renders it as a client-only island).
- **Same vertical.** The form change lands with the backend response change in
  [BE-2-1](backend-adjustment.md#be-2-1-location-address-service).

**Status check (working progress)** — update as work lands:

| Item | Current state | Status |
| --- | --- | --- |
| Address forms use tags + default | forms use `kind` and primary toggle | not started |
| Shared `AddressLocationPicker` | no map; combobox lives in web-admin only | not started |
| Leaflet + OSM tiles | Leaflet not installed | not started |
| Combobox ↔ map ↔ text sync | no sync; lat/long typed by hand on warehouse only | not started |
| Exports and letterhead | read module-specific primary address | not started |

## Page UI and Feature Adjustment

**Grouped by module.** Pages are grouped by the backend module that owns
their data: a group is `WA-<n> <Module>`, a page is `WA-<n>-<m> <Page>`.
Pages with no module go in `WA-1 General`.

**One code per page.** Each WA code covers exactly one page (route); a
dialog belongs to the page that opens it. Nav entries, route moves and route
deletions stay in [Side Nav](#side-nav), never in a WA code.

Every item in this section must follow the cross-cutting
[All User Interface](#all-user-interface) rules (dialogs, `Card`, `Empty`,
`Skeleton`, `DataTable`, sorting, pagination, dropdown filters) and the
[Side Nav](#side-nav) changes. Do not land a page item that leaves links, nav
entries or table patterns inconsistent with those two sections.

### WA-1 General

Pages that no single backend module owns.

#### WA-1-1 Dashboard

Route: /

Backend: [BE-3-1](backend-adjustment.md#be-3-1-dashboard-active-project-summary),
on [DB-3-1](database-adjustment.md#db-3-1-project-cover-image).

Adjustment:

- Remove organization detail card.
- Show active or on-progress project using carousel, showing the detail for each project like project image, customer, addresses, progresses, deals amount, budget amount, cost amount. Remove current project card.
- Quick links should on top of dashboard page, each item should have icon and label showing vertically. It should contain: create quotation, invoices, sign documents, create projects, tickets, add employee, create chart of accounts, create cash & banks, financial reports.
- Apply [All User Interface](#all-user-interface): create quick links open dialogs (no `/new`), sections are `Card`s, empty carousel/quick-link states use icon `Empty`, any tabular detail uses the shared `DataTable` with pagination.
- Apply [Side Nav](#side-nav): drop the removed `/reports` quick link and keep every quick-link target aligned with the regrouped nav (Human Resource groups included).

What should you do:

- **Organization card.** Remove `<OrganizationCard>` and the `can.organization`
  check from `apps/web-admin/src/components/dashboard/dashboard-page.tsx`;
  delete the card component and its `organizationQueryOptions` usage. Keep
  the active-organization requirement and the `organizationId === null`
  empty state, and keep `organizationQueryOptions` if Settings still uses it.
  Remove the now-unused `dashboard:organization.*` keys from both locale
  bundles.
- **Project carousel.** Replace `ProjectsWidget` with a carousel over
  `GET /projects/active-summary?page&limit`
  ([BE-3-1](backend-adjustment.md#be-3-1-dashboard-active-project-summary)) and
  remove the old project-stats card. Each card shows cover image (placeholder
  when null), code, title, customer, primary address, progress, stage, deal,
  budget and cost; render prev/next and link each card to
  `/projects/$projectId`. Load the next page when the carousel reaches the
  end of the current one.
- **Masked figures.** Hide budget or cost when the API returns `null`; never
  gate on the client alone. Format money with `formatIdr`.
- **Project image control.** Add the cover upload/delete control on project
  detail, shown with `project:update`, calling the BE-3-1 upload endpoint.
- **Quick links.** Move the block to the top of the dashboard, full width,
  before the finance/operations sections, with icon + label stacked
  vertically. Use these targets and create permissions:
  create quotation `/sales/quotes?create=1` (`quotation.create`), invoice
  `/sales/invoices?create=1` (`invoice.create`), sign document
  `/documents/signatures/request` (`document.signature_request`), project
  `/projects?create=1` (`project.create`), ticket `/tickets?create=1`
  (`service_ticket.create`), employee `/hr/employees?create=1`
  (`employee.create`), chart of accounts `/finance/accounts?create=1`
  (`chart_of_account.create`), cash & bank `/finance/cash-bank?create=1`
  (`cash_bank.create`), financial reports `/finance/reports`
  (`financial_report.read`).
- Add `?create=1` search-param support to the quotes, invoices, projects,
  tickets, employee, chart-of-accounts and cash-bank list pages so the create
  dialog opens on arrival (the "All User Interface" rule: no `/new` routes).
  Extend `useDashboardAccess` with those create permissions and filter links
  through it. Add `dashboard:quickLinks.*` labels and icons to both `en` and
  `id`.

What shouln't you do:

- Do not use read permissions as a proxy for create actions, and do not show
  a link the caller cannot open.
- Do not fetch `GET /projects/:id` once per card (N+1) or issue per-card
  budget/cost calls from the browser.
- Do not compute money as floats or write a local formatter; use minor units
  and `formatIdr`.
- Do not hardcode quick-link labels; add both locale bundles.
- Do not remove the active-organization empty state or the organization
  settings page merely because the dashboard card went away.

What is possible blocker:

- **Backend first.** The carousel needs the summary endpoint and the masking
  rules from [BE-3-1](backend-adjustment.md#be-3-1-dashboard-active-project-summary);
  the cover image needs [DB-3-1](database-adjustment.md#db-3-1-project-cover-image).
  Until the image slice lands the carousel ships with placeholders only.
- **Quick-link deep links.** Every create target now needs a validated
  `create` search param plus dialog open state (quotes, invoices, projects,
  tickets, employees, chart of accounts, cash & bank); sign document keeps its
  request page. Confirm the create permission strings and that the intended
  roles hold them.
- **Layout.** Nine icon + label items on top must wrap or scroll on narrow
  screens without pushing the finance widgets below the fold.

**Status check (working progress)** — update as work lands:

| Item | Current state | Status |
| --- | --- | --- |
| Remove organization card | `OrganizationCard` + `can.organization` still rendered | not started |
| Replace project card with carousel | `ProjectsWidget` still renders `/projects/stats` | not started |
| Project cover upload control | no control on project detail | not started |
| Quick links on top with icons | block sits at the bottom, 6 text links gated by read permissions | not started |
| `?create=1` deep links | quotes, invoices, projects, tickets, employees, accounts and cash-bank do not read a `create` param | not started |

### WA-2 Customer

Customer module pages (`/crm/*`). Leads are stored by the project module but sit in CRM next to customers.

#### WA-2-1 CRM Leads

Route: /crm/leads

Backend: [BE-3-2](backend-adjustment.md#be-3-2-crm-leads), on
[DB-1-1](database-adjustment.md#db-1-1-remove-duplicate-whatsapp-columns) and
[DB-3-2](database-adjustment.md#db-3-2-customer-first-leads).

Adjustment:

- The lead dialog is a 2-column form with a customer combobox, needs and item
  lines. Selecting an existing customer or creating one is mandatory.
- Creating a customer inside the flow collects the person, the company (when
  any) and one primary address for each, through the customer dialog.
- The lead phone and WhatsApp fields are removed; the lead's contact number is
  the selected customer's phone (which also carries WhatsApp).
- Leads can be imported from `.xlsx` or `.csv` with a downloadable template.
- Apply [All User Interface](#all-user-interface): the Create lead trigger has a
  leading icon, the form is a dialog (no `/new`), and cards, icon `Empty`
  states and the shared `DataTable` follow that section.
- Apply [Side Nav](#side-nav): `/crm/leads` stays a leaf under CRM & Sales; its
  links must match the regrouped nav targets.

What should you do:

- **Lead dialog.** Remove the identity inputs (name, company, email, phone,
  WhatsApp) and the personal/company tabs; those fields move into the customer
  dialog ([WA-2-2 CRM Customers](#wa-2-2-crm-customers)). Use a 2-column grid
  (`sm:grid-cols-2`, one column below `sm`). Sections: customer, needs, items.
- **Customer combobox.** An async combobox over existing customers plus a
  "New customer" action that opens the unified customer dialog, including one
  primary person address and one primary company address; the created
  customer is selected on return.
- **Items UI.** Add a line editor inside the dialog: product/component/material
  search by code, SKU or name; quantity per line; optional price for display;
  add/remove rows.
- **Create request.** Send `customerId`, `needs`, `source`, `estimatedValue`,
  `nextFollowUpAt` (when used), assignment and `items` in one request
  ([BE-3-2](backend-adjustment.md#be-3-2-crm-leads)); show per-item server errors
  inside the dialog.
- **List and detail.** Show the customer name/company and item summary from
  the batch-resolved API fields; search by customer name/email.
- **Attachments.** Upload through the document flow and show the linked
  documents.
- **Import.** Add an import action with a template download
  (`GET /projects/leads/import/template`) and an upload
  (`POST /projects/leads/import`) that shows the shared `TRowError` list when
  the file is rejected.
- **Conversion.** `ConvertLeadDialog` no longer creates a customer; it marks
  the lead won and creates the downstream project/order from the existing
  customer and lead items.
- Update locale keys in both `en` and `id` (new sections, item editor, import
  errors) and remove the dead identity/WhatsApp keys.
- Run the locale parity/dead-key tests and
  `bunx tsc -p tsconfig.app.json --noEmit`.

What shouln't you do:

- Do not put person/company tabs or customer fields back into the lead dialog;
  they belong to the customer dialog.
- Do not use `/new` routes or a non-dialog create path.
- Do not send items in a second request after the lead is created.
- Do not remove the `whatsapp` lead source or activity type from the UI; only
  the lead phone/WhatsApp fields go.

What is possible blocker:

- **Backend first.** The dialog cannot submit until BE-3-2 accepts `customerId`
  and `items`, and the customer combobox needs the unified customer create
  from [BE-4-1](backend-adjustment.md#be-4-1-crm-customers).
- **Search semantics.** Search by customer name/email runs through a
  customer-ID resolution step on the backend; empty pages are possible if the
  backend pagination is not composed carefully.
- **Template complexity.** Address columns need village codes; the import
  error codes must be translated in both locales.

**Status check (working progress)** — update as work lands:

| Item | Current state | Status |
| --- | --- | --- |
| Customer combobox in lead dialog | customer combobox + quick customer dialog implemented | implemented, UAT pending |
| 2-column lead dialog | `sm:grid-cols-2`, customer/needs/items | implemented, UAT pending |
| Item line editor | product/component/material search, quantity, optional price, add/remove | implemented, UAT pending |
| Remove lead phone and WhatsApp fields | identity fields dropped from schema, contract, form and locales | implemented, UAT pending |
| Import UI + template download | import dialog + `GET /projects/leads/import/template` + `POST /projects/leads/import` | implemented, UAT pending |
| Conversion from existing customer | `ConvertLeadDialog` confirms only; conversion creates no customer | implemented, UAT pending |
| List conventions (All User Interface) | `useListState('crm.leads')` for page/limit/sort/search/filters, one Filters popover (status, source, assignee, follow-up due), `DataTable` with an `Actions` column of icon buttons + tooltips, `PaginationControls` from server meta | implemented, UAT pending |

#### WA-2-2 CRM Customers

Route: /crm/customers

Backend: [BE-4-1](backend-adjustment.md#be-4-1-crm-customers), on
[DB-4-1](database-adjustment.md#db-4-1-customer-company-image).

Adjustment:

- Rename `People` to `Personal` in the customer UI and locale keys.
- The Personal/Company tabs become a dropdown filter, following
  [All User Interface](#all-user-interface).
- One unified table shows personal customers and companies. Columns: image,
  name + contact, code, type, phone, status, created, actions.
- Image source order: customer company image, then the customer/user image,
  then a DiceBear URL seeded with the company name.
- One customer dialog creates both: personal data is required, company data is
  optional. No separate personal/company create dialogs.
- The create dialog is a 2-step progress tracker: 1. customer data, 2. customer
  company data. The dialog content changes between steps with an animation.
- Save stores the data and sends a portal invitation link that redirects to
  `web-customer-portal`
  ([portal invitation landing](web-customer-portal-adjustment.md#wcp-1-invitation-landing)).
- Apply [All User Interface](#all-user-interface): the Add button has a leading
  icon, all create is a dialog (no `/new`), the table uses the shared
  `DataTable` with server sort and pagination, row actions are icon buttons
  with tooltips, empty states use icon `Empty`, and filters are dropdowns.
- Apply [Side Nav](#side-nav): `/crm/customers` stays under CRM & Sales; links
  must match the regrouped nav targets.

What should you do:

- **Filter.** Replace the `Tab` state with a single-select `kind` dropdown
  (`All`, `Personal`, `Company`), held in the list state, mapped to the unified list's
  `kind` param ([BE-4-1](backend-adjustment.md#be-4-1-crm-customers)). Keep status
  and type filters as dropdowns; reset `page` on every filter change. Remove
  the People/Company tab buttons.
- **Table columns.** In `apps/web-admin/src/routes/_authed/crm/customers/index.tsx`
  replace the two column sets with one: image; name and contact in one cell
  (link to the row detail; second line is email/phone/owner); code; type;
  phone; status badge; created date; actions. Use `DataTable`,
  `DataTableCard`, `ServerSortHeader`, `PaginationControls` and `RowActions`.
  Give the Actions column a real header label.
- **Image cell.** Use `imageUrl` from the API; add the company photo
  upload/delete on company detail (shown with `customer:update`).
- **DiceBear URL.** When `imageUrl` is null, build the fallback in one shared
  web helper using `VITE_AVATAR_API_URL` (default `https://api.dicebear.com`,
  style `10.x/initials/svg`, seed = company or person name). Do not point the
  browser at the internal `http://dicebear:3000` host.
- **One create dialog with a progress tracker.** Merge `CustomerFormDialog`
  and `CompanyFormDialog` into one dialog. Render the shared `StepTracker`
  ([All User Interface](#all-user-interface), **Multi-step dialogs**) at the
  top with two steps. Step 1 is customer data (identity, contact, one primary
  personal address, notes). Step 2 is customer company data (optional; legal
  name, type, NPWP/tax ID, email, phone, website, one primary company address).
  Buttons: `Next` on step 1 (validates the personal fields first), `Back` and
  `Save`/`Skip company` on step 2. Submit one payload to the extended create
  contract.
- **Animated step content.** Animate the step change with the existing
  `tw-animate-css` utilities (fade/slide) and CSS transitions; do not add
  motion/framer. Keep the dialog height stable or animate it to the new
  content, move focus to the step heading, respect
  `prefers-reduced-motion`, and keep both steps mounted (or keep the TanStack
  Form values) so `Back` never loses typed data.
- **Step validation.** Validate only the current step on `Next`. If personal
  fields are invalid, stay on step 1 and show the error summary/focus there.
  Company fields are optional, but when any company field is filled, validate
  the company block on `Save`. The step indicator reflects the current step,
  not a fake percentage.
- **Invitation sent.** Replace the `CustomerCredentialsDialog` after create
  with an "invitation sent" confirmation; show the backend configuration
  error when `WEB_CUSTOMER_PORTAL_URL` is missing.
- **Actions.** Row actions: open detail, edit, copy invitation/resend invite,
  archive/deactivate (permissions permitting). Icon buttons with tooltips and
  `aria-label`; destructive actions tinted.
- **Detail pages.** Keep personal and company detail routes; the unified list
  links to the right one by `kind`. Company-only create disappears from the UI.
- Update locale keys in both `en` and `id`: replace `customers.tab.people`
  with `Personal`, add the `kind` filter labels, the new column headers
  (including Actions), invitation-sent text, and remove dead `People` keys.
- Run the locale parity/dead-key tests and
  `bunx tsc -p tsconfig.app.json --noEmit`.

What shouln't you do:

- Do not keep the People/Company tabs or merge the two paginated list responses
  client-side.
- Do not add a separate company create dialog or a person-only create dialog;
  one dialog handles both, with company optional.
- Do not use tabs for the two steps or save from step 1; the progress tracker
  is the navigation, and personal data must be valid before `Next`.
- Do not unmount step 1 on `Next` or reset its state; `Back` must preserve
  values.
- Do not add a motion library or animate height in a way that makes the dialog
  jump; use the existing animation utilities and respect reduced motion.
- Do not create a person, then update the company, then add addresses in
  separate calls from the browser.
- Do not reuse the credentials dialog for the create flow.
- Do not point image URLs at the internal DiceBear host or request one image
  URL per row from the component.
- Do not lose the existing company edit path, imports or owner handling.

What is possible blocker:

- **Backend first.** The unified table needs the UNION endpoint, the image
  needs [DB-4-1](database-adjustment.md#db-4-1-customer-company-image), and the
  single dialog needs the atomic create and invitation from
  [BE-4-1](backend-adjustment.md#be-4-1-crm-customers).
- **Stepper first.** The dialog needs the shared `Stepper` / `StepTracker`
  from [All User Interface](#all-user-interface) (**Multi-step dialogs**).
- **Step animation without a motion library.** Animate opacity/translate on the
  step content, keep the dialog height stable or transition it deliberately,
  and respect `prefers-reduced-motion`.
- **Cross-step validation.** TanStack Form must keep both steps mounted or keep
  values in the store; validate per step and jump back to the step holding the
  first error on save.
- **Filter semantics.** Personal and company rows have different `type`
  vocabularies; the type dropdown depends on the selected kind or shows one
  combined list.
- **Contact cell.** A company row has no single email/phone; follow the
  backend decision on the `contact` field and fall back cleanly when no owner
  exists.
- **Actions and permissions.** The list currently has no actions column.
  Define which of open/edit/resend-invite/archive appear per kind and gate
  them with the existing `customer:*` permissions; export stays a separate
  button.
- **Rename scope.** `People` also appears in API comments, export file names,
  imports and tests. Rename the UI and locale keys only unless the owner wants
  a wider terminology change.

**Status check (working progress)** - update as work lands:

| Item | Current state | Status |
| --- | --- | --- |
| People renamed to Personal | tabs and locale keys still say `people` | not started |
| Personal/Company dropdown filter | separate tab buttons and two list queries | not started |
| Unified customer table | two tables with different columns; no image/actions columns | not started |
| DiceBear fallback | no browser-side avatar URL helper | not started |
| One customer create dialog | separate `CustomerFormDialog` and `CompanyFormDialog` | not started |
| Two-step progress tracker | no step tracker; dialogs are separate | not started |
| Animated step content | no step transition or reduced-motion handling | not started |
| Invitation-sent confirmation | create shows the credentials dialog | not started |

### WA-3 Project

Project module pages (`/projects/*`).

#### WA-3-1 Project detail

Route: /projects/$projectId (the project form dialog is shared with the
create button on /projects)

Backend: [BE-3-3](backend-adjustment.md#be-3-3-project-sites-and-site-attendance)
on [DB-3-3](database-adjustment.md#db-3-3-project-sites-and-attendance-radius)
(sites, radius);
[BE-3-4](backend-adjustment.md#be-3-4-licence-contracts-belong-to-a-project)
on [DB-3-4](database-adjustment.md#db-3-4-licence-contract-project-link)
(licences); [BE-3-5](backend-adjustment.md#be-3-5-installation-period-from-the-project)
(installation period); [BE-7-1](backend-adjustment.md#be-7-1-task-module) (tasks). The
address and map follow [Address forms](#address-forms).

Adjustment:

- **Attendance radius.** Every project has its own attendance radius, default
  **50 m**, replacing the company-wide 100 m setting. Sites follow it unless
  they have their own radius, entered in a unit the user picks (m or km) and
  sent to the API in metres.
- **Sites.** A project can have several site locations, each with an address
  and a map point.
- **Warranty and licences** live in the project detail instead of their own
  nav entries ([Side Nav](#side-nav)).
- **Tasks card** keeps its UI; only its API moves to `/tasks`.
- Apply [All User Interface](#all-user-interface): Add buttons with a leading
  icon, create/edit in dialogs, lists as `DataTable` in a `Card`, icon row
  actions with tooltips, icon `Empty` states, `Skeleton` while loading.

What should you do:

- **Project form (create and edit dialog).**
  - "Attendance radius" field: number input plus `m`/`km` select, prefilled
    with 50 m on create; converted to metres on save.
  - Replace the free-text "Site" field with an optional first site (the same
    fields as the site dialog); it becomes the default site.
- **Info card.** Show the project radius with a hint that sites without their
  own radius follow it. After a radius change, the Sites card refreshes so
  the "follows project" rows and the map circles show the new radius.
- **Sites card.** An overview map with every site's pin and radius circle,
  then a table: label, address (village path), tags, coordinates, radius
  (effective radius, formatted, with a "follows project" badge when the site
  has no override), default badge, active, actions (edit, set default,
  deactivate/activate, delete). A hint states that overlapping circles record
  the nearest site.
- **Site dialog.** Label, `AddressLocationPicker` (address text, combobox and
  map in sync; the point is **required** for a site), and a radius choice:
  "Follow project radius (50 m)" (the default, sends null; the label shows
  the current project radius) or "Own radius" with a number input plus a unit
  select (`m`, `km`). The map draws the effective radius as an `L.circle`
  around the pin and redraws it live when the choice, the number or the unit
  changes.
- **Unit conversion.** Convert to metres before sending (`km × 1000`, rounded
  to an integer); validate `> 0` and the agreed maximum in the form. When
  opening a stored value, show km when the metres are a multiple of 1000,
  otherwise metres. The unit is never stored.
- **Warranty card.** Certificate number, issue date, expiry, a link to the
  certificate page (`projects/$projectId/warranty/`, index and print stay),
  and the create action when the project has none (same permission as
  today).
- **Licences card.** The project's contracts (code, application, status,
  period, seats) linking to `/projects/$projectId/licenses/$contractId`, and
  a create button that opens the contract dialog with the project, its
  customer and its sales order pre-filled.
- **Tasks card.** Point `components/projects/project-tasks-card.tsx` at
  `lib/task-api.ts` (`/tasks?projectId=`, see [WA-6-1](#wa-6-1-hr-tasks));
  the assignee picker lists employees with a login and sends
  `assigneeEmployeeId`; delete `addTask`, `updateTask`, the task status and
  `removeTask` helpers in `lib/project-api.ts`.
- Labels (radius, units, sites, approximate region, warranty, licences,
  errors) in both `en` and `id`; remove `projects:field.site`.

- **Installation period** on the project info card and in the project edit
  dialog: a datetime range field (start and end,
  `installationStartedAt` / `installationFinishedAt`, end not before start),
  filled automatically when the project enters and leaves the
  `installation` stage and editable with `project.update`; a hint says it is
  copied to the delivered product units
  ([BE-3-5](backend-adjustment.md#be-3-5-installation-period-from-the-project)).

What shouln't you do:

- Do not send a unit or a decimal radius to the API, and do not store a unit.
- Do not prefill "Own radius" with the project radius; an untouched site must
  keep following the project.
- Do not change sites that have their own radius when the project radius
  changes.
- Do not add a company-wide radius setting card; there is no global default
  beyond the 50 m column default.
- Do not save a site without a point; check-in cannot use it.
- Do not keep the free-text site name next to the sites.
- Do not put licence applications here; they are company-wide master data
  (Settings).
- Do not change the tasks card layout in this item.

What is possible blocker:

- **No project address UI today.** Project addresses are seed-only now; the
  Sites card is new work, not a restyle.
- **GPS accuracy.** 50 m covers typical phone GPS error, but a poor fix
  indoors can exceed it; the radius hint should say to raise it for sites
  where check-ins keep failing.
- **Licences need the project link.** The Licences card waits for
  [BE-3-4](backend-adjustment.md#be-3-4-licence-contracts-belong-to-a-project);
  without `project_id` the project cannot list its contracts.
- **Assignee picker.** The tasks card picks users today; it must list
  employees with a login and send the employee id.

**Status check (working progress)** — update as work lands:

| Item | Current state | Status |
| --- | --- | --- |
| Project radius in the form (default 50 m) and on the info card | one seed-only global setting (100 m) | not started |
| Sites card + overview map | no project address UI | not started |
| Site dialog with map, follow-project or own radius, unit | none | not started |
| First site in the project form | free-text `siteName` field | not started |
| Warranty card | warranty certificate page only, cross-project list at `/warranties` | not started |
| Licences card | contracts under `/subscription` | not started |
| Tasks card on `/tasks?projectId=` | `/projects/:id/tasks*` | not started |
| Installation period (start-end datetime) on the project (auto, editable) | not present | not started |

#### WA-3-2 Project as the hub of its sales documents

Route: /projects/$projectId

Backend: [BE-3-6](backend-adjustment.md#be-3-6-one-project-per-sales-order)
(project per sales order, sales summary of a project),
[BE-3-4](backend-adjustment.md#be-3-4-licence-contracts-belong-to-a-project)
(licences of the project).

Decision: owner (Dafrin), 2026-12-07: **every sale is a project**, goods as
well as services; a project is created for every sales order, and the
project detail is the one place that shows the deal's documents. Follow-up
decisions the same day: project kind **with installation** ("Dengan
pemasangan") or **without installation** ("Tanpa pemasangan");
renewals and add-ons join their project; first PIC = lead owner, else empty.

Adjustment:

- The project detail shows the whole deal: lead, quotation (SPH), sales
  order, delivery notes, returns, invoices with payments, down payments and
  receipts, plus warranty, licences and service tickets.
- From the project a user reaches every document with one click; today the
  SPH code is plain text and invoices, deliveries, licences and tickets are
  not listed.

What should you do:

- **Sales section** (new `components/projects/project-sales-section.tsx`,
  `PageSection` with title "Sales" / "Penjualan"), from
  `GET /projects/:id/sales-summary`
  ([BE-3-6](backend-adjustment.md#be-3-6-one-project-per-sales-order)):
  - a document chain card: lead, then **every order of the project** (the
    creating order first, then renewals and add-ons) with its SPH (code,
    revision, status) and order (code, status, total), each a link to its
    detail page;
  - a money card: contract value, invoiced, paid, outstanding (all through
    `formatIdr`; only with `invoice.read`), with a progress bar
    invoiced/contract value;
  - **Invoices** `DataTable`: number, date, due date, total, paid,
    outstanding, status badge, link to the invoice; down payments and
    receipts as a second small table (number, date, amount, link);
  - **Deliveries** `DataTable`: delivery note number, date, warehouse,
    status, link; sales returns in the same card when any.
  - Every table: icon `Empty` state, `Skeleton` while loading; rows are
    few, so no pagination.
- **Warranty and licences** cards of [WA-3-1](#wa-3-1-project-detail) sit
  right after the Sales section.
- **Tickets card**: the project's service tickets (code, type, reported at,
  status, assignee) from `GET /tickets?projectId=`, with the existing
  create-ticket dialog (`components/projects/ticket-create-dialog.tsx`).
- **Info card**: the SPH code becomes a link; add the lead link; show the
  **kind** badge ("With installation" / "Dengan pemasangan", icon `Wrench`;
  "Without installation" / "Tanpa pemasangan", icon `PackageCheck`); show
  "PIC not set yet" with an assign action when the project was created
  without a person in charge
  ([BE-3-6](backend-adjustment.md#be-3-6-one-project-per-sales-order)).
- **Stages by kind**: the stage bar and the stage select show only the
  stages of the kind (without installation: preparation, delivery,
  handover, warranty); the evidence card and the close check ask only for
  what the kind needs (without installation: signed BAST).
- **Change kind**: a "Change kind" action in the project header menu opens
  a small confirm dialog that states the effect ("Installation, function
  test and training stages will be added" / "…will be removed"); the
  backward change is disabled with a tooltip giving the reason when
  installation, test or training evidence exists or the stage is past
  hand-over ([BE-3-6](backend-adjustment.md#be-3-6-one-project-per-sales-order)).
- **UX of the page** (All User Interface): the header shows code, title,
  customer, kind badge, stage badge and PIC (avatar + name, or the warning
  badge "PIC not set yet"); a sticky stage bar under the header with done /
  current / next stages and the close button enabled only when the close
  check passes (a tooltip lists what is missing); every section is a
  `Card` with an icon in its title, its own `Skeleton` and an icon
  `Empty` state with the next action ("Create delivery note", "Create
  invoice", "Create ticket") when the user may do it; money cards and
  columns are hidden, not zeroed, without the permission; on small screens
  the cards stack in the section order and the tables scroll horizontally.
- Section order on the page: info, stages, Sales, Warranty & licences,
  Tickets, tasks, evidence, hand-over documents, costs, meal allowance.
- Labels in `en` and `id`.

What shouln't you do:

- Do not copy sales numbers into the project page by hand or compute totals
  in the browser; read the summary endpoint.
- Do not show money to a user without the permission that guards it on the
  sales pages.
- Do not add a second create flow for projects; projects come from sales
  orders ([WA-10-3](#wa-10-3-project-link-on-sales-documents)).

What is possible blocker:

- Needs [BE-3-6](backend-adjustment.md#be-3-6-one-project-per-sales-order).
- Licences on the project need [BE-3-4](backend-adjustment.md#be-3-4-licence-contracts-belong-to-a-project).

**Status check (working progress)** — update as work lands:

| Item | Current state | Status |
| --- | --- | --- |
| Sales section (chain, money, invoices, payments, deliveries, returns) | only the SO code (link) and the SPH code (text) | not started |
| Tickets card | not on the project | not started |
| SPH and lead links, "PIC not set yet" | SPH as text, PIC required on create | not started |
| Kind badge, stages and close check by kind, change-kind dialog, every order in the chain | one kind, one order | not started |

### WA-4 Automation

Integration pages backed by the automation module (`/integrations/*`, [ADR-0034](../../architecture/decisions/ADR-0034-open-api-mcp-and-webhooks.md)).

#### WA-4-1 API keys

Route: /integrations/api-keys

Backend: [BE-5-3](backend-adjustment.md#be-5-3-personal-api-keys), on
[DB-5-3](database-adjustment.md#db-5-3-personal-api-keys-audit-and-mcp-settings);
decision [ADR-0034](../../architecture/decisions/ADR-0034-open-api-mcp-and-webhooks.md).

Adjustment:

- Every staff member can create personal API keys. All keys (personal,
  website, licence) are listed in **one table**, without tabs. The
  [Side Nav](#side-nav) move of `subscription/api-keys` lands here; that page
  is deleted and its licence keys become rows of this table.

What should you do:

- **Table** (`DataTable` in a `Card`): name, type (Personal / Website /
  Licence, as a badge), owner (user for personal, application for licence),
  context, scope summary, expires ("Never" or date), last used, status,
  actions (revoke). A type filter dropdown and search. Staff see their own
  keys; holders of `integration:manage` see every key and can revoke any.
- **Create personal key dialog** (button with a leading icon): name;
  context (select: project, integration, MCP, other) with an optional label;
  scope (permission checklist grouped by module, only the caller's current
  permissions, read permissions pre-ticked); expiry as a radio
  "Never" / "On date" with a date picker (any future date, no preset
  durations).
- **Show once.** After create, a dialog shows the plaintext key with a copy
  button and a warning that it is not shown again.
- **Machine keys.** Website and licence key creation stays available to
  `integration:manage` holders from the same page (a type choice in the
  create dialog, licence keys pick their application), using the current
  licence logic.
- Labels in `en` and `id`; remove the old `subscription` api-key keys.

What shouln't you do:

- Do not add tabs; one table with a type filter.
- Do not offer permissions the caller does not have.
- Do not show the plaintext again after the dialog closes.
- Do not let an admin create a personal key for another user.

What is possible blocker:

- **Permission catalog in the UI.** The scope checklist needs the caller's
  effective permissions; reuse the source of `usePermission` rather than a
  second list.

**Status check (working progress)** — update as work lands:

| Item | Current state | Status |
| --- | --- | --- |
| One keys table with type filter | `DataTable` with type filter (managers) and search, server pagination | implemented (ERP-0301, 2026-12-07, UAT pending) |
| Create personal key dialog (scope, context, Never/date expiry) | name, context + note, scope checklist of current permissions (read ticked), Never / On date (Jakarta end of day); managers also issue licence keys. **Open:** the checklist lists permission codes alphabetically with a filter, not grouped by module (no permission labels exist yet) | implemented (ERP-0301, 2026-12-07, UAT pending) |
| Show-once key dialog | plaintext with copy button, not shown again | implemented (ERP-0301, 2026-12-07, UAT pending) |

#### WA-4-2 API docs

Route: /integrations/api-docs

Backend: [BE-5-4](backend-adjustment.md#be-5-4-exposed-endpoints-and-mcp-server).

Adjustment:

- **API Docs** lists only the exposed endpoints, not the whole backend. Open
  to every staff member.

What should you do:

- Read `/integrations/api-docs/openapi.json` and render it grouped by module:
  method, path, required permission, description, request/response examples.
- An "Authentication" card (Bearer personal key, link to
  [WA-4-1](#wa-4-1-api-keys)) and a "Webhooks" card (payload envelope, signature
  check, dedupe on `X-Webhook-Id`, link to [WA-4-4](#wa-4-4-webhooks)).
- Use an embedded OpenAPI viewer only if it can be fed the filtered document;
  otherwise a plain list with collapsible operations.
- Labels in `en` and `id`.

What shouln't you do:

- Do not link to the full `/docs` from this page.

What is possible blocker:

- **Viewer bundle size.** An OpenAPI viewer can be heavy; lazy-load the
  route.

**Status check (working progress)** — update as work lands:

| Item | Current state | Status |
| --- | --- | --- |
| API Docs page (exposed endpoints only) | grouped by module, collapsible operations, auth and webhook cards; plain list (no viewer bundle) | implemented (ERP-0301, 2026-12-07, UAT pending) |

#### WA-4-3 MCP

Route: /integrations/mcp

Backend: [BE-5-4](backend-adjustment.md#be-5-4-exposed-endpoints-and-mcp-server).

Adjustment:

- **MCP** is the settings page of the MCP server, for `integration:manage`
  holders.

What should you do:

- Server switch; server URL with a copy button and a client configuration
  snippet (Bearer personal key).
- Tool table: name, module, read/write badge, enabled switch. Write tools
  show a warning badge. Explain that tools follow the key's permissions and
  scope.
- Labels in `en` and `id`.

What shouln't you do:

- Do not show or create keys on this page; link to [WA-4-1](#wa-4-1-api-keys).
- Do not link to the full `/docs`.

What is possible blocker:

- **Tool list source.** The table lists the exposed operations from
  [BE-5-4](backend-adjustment.md#be-5-4-exposed-endpoints-and-mcp-server); a
  new exposed route shows up disabled until switched on.

**Status check (working progress)** — update as work lands:

| Item | Current state | Status |
| --- | --- | --- |
| MCP settings page | server switch, URL + snippet, tool table with read/write badge and switch | implemented (ERP-0301, 2026-12-07, UAT pending) |

#### WA-4-4 Webhooks

Route: /integrations/webhooks

Backend: [BE-5-2](backend-adjustment.md#be-5-2-event-feed-and-webhooks),
[BE-6-1](backend-adjustment.md#be-6-1-erp-notifications-without-n8n).

Adjustment:

- The page stops being the n8n outbox. It lists the registered webhooks, the
  event deliveries, and the customer email switches.

What should you do:

- **Webhooks card** (`integration:manage`): table of name, URL, topics,
  active, last delivery, owner, actions (edit, rotate secret, send test,
  deactivate, delete). Create/edit dialog: name, https URL, topic multi-select
  (only topics the caller can read, grouped by module), active. After create
  and after rotate, show the secret once.
- **Deliveries card**: table of event time, topic, aggregate (link to the
  record), webhook, status, attempts, response code, actions (resend, view
  payload). Filters: webhook, topic, status.
- **Customer emails card**: one switch per topic (`quotation.sent`,
  `invoice.issued`, `receipt.recorded`) with a hint that a webhook consumer
  may send the message instead.
- Remove `OUTBOX_*` helpers and `retryOutbox` from
  `apps/web-admin/src/lib/automation-api.ts`; labels in `en` and `id`.

What shouln't you do:

- Do not mention n8n anywhere in the UI; consumers are unknown.
- Do not show a stored secret again.

What is possible blocker:

- **Payload view.** Payloads may contain customer contact data; show them only
  to `integration:manage` holders.

**Status check (working progress)** — update as work lands:

| Item | Current state | Status |
| --- | --- | --- |
| Webhooks card with create/edit/rotate/test | table + dialog (https URL, readable topics by module), test, rotate, activate/deactivate, delete, secret once | implemented (ERP-0301, 2026-12-07, UAT pending) |
| Deliveries card with resend | filters webhook/topic/status, record link, payload dialog, resend | implemented (ERP-0301, 2026-12-07, UAT pending) |
| Customer email switches | three switches with hints | implemented (ERP-0301, 2026-12-07, UAT pending) |

### WA-5 Product

Product module pages (`/products/*`).

#### WA-5-1 Products

Route: /products/list (moved from `/products`, see [Side Nav](#side-nav))

Backend: [BE-9-1](backend-adjustment.md#be-9-1-models-and-units-per-kind) (one
catalog per kind; products and components have units, materials have
quantities). Create uses `POST /products`, the photo upload and
`PUT /products/:id/components`.

Adjustment:

- **The list holds the product catalog only.** `/products/list` shows catalog
  items (for example "Parking gate type A"), never one card per unit. The
  units of a product are reached from its detail ([WA-5-2](#wa-5-2-product-detail)).
- **Import dialog:** the "Download the template" button gets a leading icon
  ([All User Interface](#all-user-interface), **Import dialogs**).
- **Create dialog** is a 3-step progress tracker:
  1. identity, photo and specification of the product;
  2. price and stock; no "active" checkbox. A product has no quantity and
     no storage warehouse (owner decision 2026-12-05: products are stored
     only through their serials); an optional serial number, with the
     warehouse of that first unit;
  3. components and materials.

What should you do:

- **Step tracker.** Render the shared `StepTracker`
  ([All User Interface](#all-user-interface), **Multi-step dialogs**) at the
  top of `CreateItemDialog` in `components/inventory/item-kind-list.tsx`,
  with the labels `product:form.step.identity` ("Identity" / "Identitas"),
  `product:form.step.pricingStock` ("Price & stock" / "Harga & stok") and
  `product:form.step.composition` ("Components & materials" / "Komponen &
  material").
- **Step 1, identity, photo and specification:** code, SKU, name, category,
  brand, description, the photo (`ImageGalleryField`, today's media section)
  and the specification. No kind field: the page decides the catalog.
  `Next` validates name and SKU (today's submit rule) and stays on step 1
  when they are invalid.
- **Step 2, price and stock:** selling and purchase price, unit, warranty
  months, barcode, an optional **serial number** and, with it, a
  **warehouse** combobox for that unit. There is no switch, no "serialized" or "quantity-tracked"
  checkbox and no stock quantity field:
  - **serial number empty: the product only.** No stock; purchase orders
    order the product and each unit received on the goods receipt becomes
    a product unit. The warehouse combobox is hidden. Hint: "A product
    has no stock until units are received or added";
  - **serial number filled: the product plus its first unit.** In the same
    request, its first unit `in_stock` (stock 1; 0 when sold, 1 again on a
    return). The warehouse combobox appears and is **required** (the unit
    is placed there), with an optional bin. Hint: "Creates the product and its first
    unit";
  - the hint and the combobox follow the unit field as it is typed or
    cleared; the change animates like the step content and respects
    `prefers-reduced-motion`.
- **Warehouse combobox** (shown only with a serial number): every live
  warehouse, searchable, no "All warehouses" option; sends
  `storageWarehouseId` (the unit's `storage_warehouse_id`,
  [BE-9-1](backend-adjustment.md#be-9-1-models-and-units-per-kind)).
  Remove the "active" checkbox from the create dialog: a new item is always
  active (`isActive` omitted; the backend default is `true`).
- **Step 3, components and materials:** the `ProductCompositionEditor`
  (today's composition section) lists components and materials from their
  catalogs with quantities (`itemType` + `itemId`); one component can be in
  the composition of several products (compatible parts).
- **Save once on the last step.** `Create` sends `POST /products` (with
  the optional `serialNumber`, `storageWarehouseId` and `binId`), then the photo
  upload and the composition save as today; a failed photo or composition
  save keeps the new product and reports the error, as today.
- **Split the form, not the edit page.** Move the field groups of
  `components/inventory/item-form.tsx` into `ItemIdentityFields`,
  `ItemPricingStockFields` and `ItemCompositionFields` over one form state
  held by the dialog, so every step keeps its values on `Back`. The edit
  pages keep one page and their "active" switch.
- **List.** `ItemKindList` for products reads `GET /products`
  ([BE-9-1](backend-adjustment.md#be-9-1-models-and-units-per-kind)); each
  card shows the product and its number of units in stock. Search, filters
  and pagination apply to the catalog.
- **Shared by the catalog pages.** `/inventory/components/list`
  ([WA-8-1](#wa-8-1-components)) and `/inventory/materials/list`
  ([WA-8-4](#wa-8-4-materials)) render the same `ItemKindList` and dialog
  against their own endpoints, with two steps; only the material dialog has
  a storage warehouse ([WA-8-4](#wa-8-4-materials)).
- Add the step labels, the warehouse combobox label, the hints and helper
  text in both `en` and `id`; delete the
  section-title keys the tracker replaces if nothing else uses them.

What shouln't you do:

- Do not create the product on step 1 or 2; save once.
- Do not list units on `/products/list` or add a unit filter there.
- Do not show the "active" checkbox in the create dialog or create an
  inactive item; do not remove it from the edit pages.
- Do not add a storage warehouse to a product.
- Do not show a quantity input for a product.
- Do not let `Create` pass with a serial number and no warehouse.
- Do not change the import endpoints' purpose; only their columns change
  ([BE-9-1](backend-adjustment.md#be-9-1-models-and-units-per-kind)).

What is possible blocker:

- **Backend first.** The dialog needs the catalog routes of
  [BE-9-1](backend-adjustment.md#be-9-1-models-and-units-per-kind).
- **Untracked items.** Today the dialog can create an item with no stock
  kept; every catalog now has stock by its kind. Untracked items are not
  needed. Accepted (owner decision 2026-12-05).
- **Composition save is a second call.** As today, the composition is saved
  after the product exists; a failure leaves the product without its
  composition. Accepted (unchanged behaviour).

**Status check (working progress)** — update as work lands:

| Item | Current state | Status |
| --- | --- | --- |
| `/products/list` lists the product catalog, with units in stock | one card per product row of any kind | not started |
| Template button with a leading icon | text-only "Download the template" button | not started |
| Three-step create dialog | one scrolling form with six sections | not started |
| No "active" checkbox on create | create dialog shows the "active" checkbox | not started |
| Serial number only, no quantity or tracking checkboxes | two checkboxes; serial number in identity, min stock always shown | not started |
| Product only, or product plus first unit (unit + warehouse) | serial number optional; a serialized item starts with no unit row | not started |

#### WA-5-2 Product detail

Route: /products/$productId

Backend: [BE-5-1](backend-adjustment.md#be-5-1-remove-the-whatsapp-and-n8n-integrations)
(the Website Catalog page goes; `/product-listings` stays),
[BE-9-1](backend-adjustment.md#be-9-1-models-and-units-per-kind) (catalog,
composition and serials), [BE-10-1](backend-adjustment.md#be-10-1-install-and-remove-component-units)
(installed components), [BE-3-5](backend-adjustment.md#be-3-5-installation-period-from-the-project)
(installation period).

Adjustment:

- The product detail is one page of sections, top to bottom (owner decision
  2026-12-05):
  1. **Product Detail**: the product data;
  2. **Product Gallery**: the product photos;
  3. **Product Components**: table of components with Add component,
     pagination, search and filters;
  4. **Product Materials**: table of materials with Add material,
     pagination, search and filters;
  5. **Product Units (Serial)**: table of units with Add unit, pagination,
     search and filters.
- The website listing fields move from the deleted Website Catalog page
  ([Side Nav](#side-nav)) into this page as a last **Website Listing**
  section.
- **A unit has its own detail page** ([WA-5-4](#wa-5-4-product-unit-detail),
  owner decision 2026-12-06): info card, installed components, materials and
  service history. Units are **added** with a dialog from this page and
  **edited** with one dialog, opened from the units table row or from the
  unit detail page.

What should you do:

- **Layout.** Shared `components/inventory/item-detail-page.tsx` (also used
  by [WA-8-2](#wa-8-2-component-detail)): one `Card` per section, each with
  a title and a one-line description, in the order above; no tabs. The page
  header keeps the product name, code, active badge and the Edit button
  ([WA-5-3](#wa-5-3-product-edit)).
- **1. Product Detail:** code, SKU, name, category, brand, unit, selling
  and purchase price (purchase price only with `product.read_cost`),
  warranty months, barcode, specification and description, as a
  description list; units in stock as a figure. No storage warehouse
  (each unit has its own).
- **2. Product Gallery:** the product photos as a grid with the cover
  first; with `product.update`, upload, set as cover and delete (existing
  image endpoints). `Empty` state with an upload action when there is no
  photo.
- **3. Product Components:** `DataTable` from
  `GET /products/:id/components?itemType=component`
  ([BE-9-1](backend-adjustment.md#be-9-1-models-and-units-per-kind))
  with backend sorting, pagination, search (name, SKU) and dropdown filters
  (category, brand). Columns: photo and name (linking to the component
  detail), SKU, category, quantity per product, units in stock, actions
  (edit quantity, remove; icon buttons with tooltip). The header has an
  **Add component** button (`Plus` icon) opening a dialog: component
  combobox (components already listed are hidden) and quantity.
- **4. Product Materials:** the same table for `itemType=material`.
  Columns: name (linking to the material detail), SKU, category, quantity
  per product with its unit, quantity on hand, actions (edit quantity,
  remove). **Add material** opens the same dialog with a material combobox.
- **5. Product Units (Serial):** `DataTable` from `GET /products/:id/units`
  with backend sorting, pagination, search by serial number and dropdown
  filters (status, storage warehouse). Columns:
  - **Serial number**;
  - **Storage warehouse**: the warehouse and bin the unit is stored in now
    (`storageWarehouseId`); empty while it is outside a warehouse (sold,
    issued, lost, returned to the supplier, under warranty claim);
  - **Status**: the stored unit status
    ([BE-9-1](backend-adjustment.md#be-9-1-models-and-units-per-kind):
    `in_stock`, `sold`, `issued`, `lost`, `damaged`, `returned`,
    `applied_warranty`) as a translated badge;
  - **Customer**: the customer the unit was sold to, linking to the
    customer detail; empty while in stock;
  - **Procurement date**: `acquiredOn` (the goods receipt date);
  - **Warranty**: the **supplier** warranty end (`supplierWarrantyExpiresOn`),
    with an "Expired" badge when past;
  - **Installation**: the period start - end (date and time, Asia/Jakarta;
    one date when start and end fall on the same day), copied from the
    unit's project
    ([BE-3-5](backend-adjustment.md#be-3-5-installation-period-from-the-project));
    empty for a sale without a project until entered;
  - **Actions** (icon buttons with tooltip): **Detail** (`Eye`) opens the
    unit detail page
    `/products/$productId/units/$unitId`
    ([WA-5-4](#wa-5-4-product-unit-detail)); **Edit** (`Pencil`, with
    `product.update`) opens the **unit edit dialog** below.
  A click on the serial number also opens the unit detail page.
  The header has an **Add unit** button (`Plus` icon) opening the **add
  unit dialog** (serial number, storage warehouse (required), bin, supplier
  warranty end) that
  calls `POST /products/:id/units`; it replaces today's "register unit" form
  and the provisional-serial replacement in `UnitsPanel`. After saving, the
  table refreshes and the toast offers "Open unit".
- **Unit edit dialog** (`components/inventory/unit-edit-dialog.tsx`, one
  component shared by the units table, the unit detail page and the
  component pages of [WA-8-2](#wa-8-2-component-detail) and
  [WA-8-14](#wa-8-14-component-unit-detail)): bin, notes and, for a product
  unit, the installation period as a datetime range (values edited here are
  kept when the project period changes,
  [BE-3-5](backend-adjustment.md#be-3-5-installation-period-from-the-project));
  calls `PATCH /products/:id/units/:unitId`. The serial number, status,
  warehouse and customer are not edited here: they change through goods
  receipts, movements, deliveries and returns.
- **6. Website Listing:** slug, published, listing specs, price mode, price
  caption, out-of-stock mode, lead-time label, applications, using the
  existing `/product-listings` endpoints; guarded by the same permission the
  catalog page used.
- **Links to a unit.** Movements, goods receipts, the Stock page and the
  warehouse detail link straight to the unit detail page
  ([WA-5-4](#wa-5-4-product-unit-detail)); there is no `?serial=` deep link
  on this page.
- Each table keeps its own list state (`useListState('product.components')`,
  `'product.materials'`, `'product.units'`), so paging one does not reset
  another.
- Labels (section titles and descriptions, columns, statuses, dialog
  titles) in `en` and `id`; reuse the catalog page keys that still apply and
  delete the rest.

What shouln't you do:

- Do not use tabs for these sections, and do not change their order.
- Do not install or remove components from this page; that happens on the
  unit detail page ([WA-5-4](#wa-5-4-product-unit-detail)).
- Do not open the unit detail in a dialog, and do not add a separate edit
  route (`/units/$unitId/edit`); editing is the unit edit dialog.
- Do not keep a second composition editor on the edit page
  ([WA-5-3](#wa-5-3-product-edit)); components and materials are managed
  here.
- Do not drop the listing columns; the website still reads them.
- Do not show a quantity for a product or a unit.
- Do not show the customer warranty in the Warranty column; it is the
  supplier warranty.

What is possible blocker:

- **Permission of the listing section.** Confirm which permission guarded
  the catalog page (`catalog.read` for the leaf) and keep it on the section.
- **Backend first.** The paginated component and material tables need the
  composition list endpoints of
  [BE-9-1](backend-adjustment.md#be-9-1-models-and-units-per-kind);
  today the composition is one `PUT` of the whole list.

**Status check (working progress)** — update as work lands:

| Item | Current state | Status |
| --- | --- | --- |
| Sections in order: Detail, Gallery, Components, Materials, Units (Serial), Website Listing | one detail with tabs and panels | not started |
| Website Listing section (from the deleted Website Catalog page) | card at the bottom of the product detail: create, edit, publish/hide, remove | implemented (ERP-0301, 2026-12-07, UAT pending) |
| Product Gallery with upload, cover and delete | photos in the form only | not started |
| Components and Materials tables with add, edit quantity, remove, pagination, search, filters | composition edited as one list in the form | not started |
| Units (Serial) table (serial number, status, customer, procurement date, supplier warranty, installation period, actions) | serial list with register/replace provisional serial | not started |
| Add unit dialog | "register serial" form in `UnitsPanel` | not started |
| Shared unit edit dialog (table row and unit detail page) | not present | not started |
| Detail action and serial number open `/products/$productId/units/$unitId` | not present | not started |

#### WA-5-3 Product edit

Route: /products/$productId/edit

Backend: [BE-9-1](backend-adjustment.md#be-9-1-models-and-units-per-kind);
[BE-9-2](backend-adjustment.md#be-9-2-material-storage-warehouse) for the
material edit page only.

Adjustment:

- The edit page edits the product model only; units are edited with the
  unit edit dialog from the units table of the detail
  ([WA-5-2](#wa-5-2-product-detail)) or the unit detail page
  ([WA-5-4](#wa-5-4-product-unit-detail)).

What should you do:

- In `components/inventory/item-edit-page.tsx` (shared by the three catalog
  edit routes), reuse `ItemIdentityFields` and `ItemPricingStockFields` from
  [WA-5-1](#wa-5-1-products) on one page (no step tracker) and keep the
  "active" switch.
- Remove the "serialized" and "quantity-tracked" checkboxes and the serial
  number field: the catalog decides the tracking, and serial numbers live on
  units (added from the detail's "Add unit" or a goods receipt).
- **Storage warehouse** on materials only ([WA-8-6](#wa-8-6-material-edit));
  a product or component has none, its units carry their warehouse.
- **No composition and no photos** on the edit page: components,
  materials and the gallery are managed in the detail sections
  ([WA-5-2](#wa-5-2-product-detail)). The edit page keeps identity,
  pricing and the "active" switch.

What shouln't you do:

- Do not edit a serial number from the catalog edit page.
- Do not keep a composition editor or a photo field on the edit page.
- Do not show a storage warehouse field on the product edit page.

What is possible blocker:

- None beyond [BE-9-1](backend-adjustment.md#be-9-1-models-and-units-per-kind).

**Status check (working progress)** — update as work lands:

| Item | Current state | Status |
| --- | --- | --- |
| No tracking checkboxes and no unit field | serialized/quantity checkboxes, editable unit | not started |
| No composition or photo fields on the edit page | composition and media sections in the form | not started |

#### WA-5-4 Product unit detail

Route: /products/$productId/units/$unitId

Backend: [BE-9-1](backend-adjustment.md#be-9-1-models-and-units-per-kind)
(unit detail and update),
[BE-10-1](backend-adjustment.md#be-10-1-install-and-remove-component-units)
(installed components),
[BE-11-1](backend-adjustment.md#be-11-1-service-history-per-unit)
(service history),
[BE-3-5](backend-adjustment.md#be-3-5-installation-period-from-the-project)
(installation period).

Decision: owner, 2026-12-06: a product unit has its own detail page with an
info card, a components table, a materials table and a service history
table; adding a unit is a dialog, editing is one dialog opened from the
units table and from this page. The same applies to component units
([WA-8-14](#wa-8-14-component-unit-detail)).

Adjustment:

- One page per product unit (one real parking gate with its serial number),
  reached from the units table of the product detail
  ([WA-5-2](#wa-5-2-product-detail)) and from every link to a unit
  (movements, goods receipts, Stock, warehouse detail, installed-in links).
- Sections, top to bottom: **Unit Info** card, **Components** table,
  **Materials** table, **Service History** table.
- The page replaces the unit dialog: installed components are installed and
  removed here.

What should you do:

- **Route.** Add `routes/_authed/products/$productId/units/$unitId.tsx`
  rendering the shared `components/inventory/unit-detail-page.tsx` (also
  used by [WA-8-14](#wa-8-14-component-unit-detail)) with `kind="product"`.
  Crumbs: Products > product name > serial number. Update
  `routeTree.gen.ts`.
- **Header:** serial number as the title, the status badge, the product
  model name (linking back to [WA-5-2](#wa-5-2-product-detail)) and an
  **Edit** button (`Pencil`, with `product.update`) that opens the shared
  **unit edit dialog** of [WA-5-2](#wa-5-2-product-detail). No delete
  button: a unit leaves through movements, never by deletion.
- **1. Unit Info** (`Card`, description list), from
  `GET /products/:id/units/:unitId`: serial number, product model (name,
  SKU, photo), status, storage warehouse and bin (empty while the unit is
  outside a warehouse),
  customer (linking to the customer detail; empty while in stock),
  project (linking to the project detail, when sold through one),
  procurement date (`acquiredOn`), supplier warranty end (with an "Expired"
  badge), customer warranty end (`warrantyExpiresOn`), installation period
  (same format as the units table), purchase order and goods receipt
  (links), unit cost (only with `product.read_cost`), notes, created at.
- **2. Components** (`Card` with `DataTable`): the component units
  installed in this unit now, from
  `GET /products/:id/units/:unitId/installed-components`. Columns: component
  model (photo and name, linking to [WA-8-2](#wa-8-2-component-detail)),
  serial number (linking to the component unit detail
  [WA-8-14](#wa-8-14-component-unit-detail)), installed at, installed by,
  an "Out of composition" badge when flagged, actions. A **Show history**
  switch adds the removed rows (removed at, removed by, reason). Search by
  serial number or component name, backend sorting and pagination.
  - With `product.update` the header has **Install component** (`Plus`
    icon): a dialog that picks a component model (the product's composition
    first, then "Show other components") and then one of its units
    `in_stock`; a component outside the composition shows the warning "Not
    in this product's composition" and needs a confirm click, which sends
    `acknowledgeIncompatible: true`
    ([BE-10-1](backend-adjustment.md#be-10-1-install-and-remove-component-units)).
  - Row action **Remove** (`Unplug` icon, tooltip): reason replaced,
    repair, damaged or other; the storage warehouse and bin the part goes
    back to, picked by the technician (optional for damaged: empty when the
    damaged part is not kept); notes.
  - `Empty` state "No component installed" with the install action.
- **3. Materials** (`Card` with `DataTable`, read-only): the materials of
  the product model's composition with the quantity per product and the
  unit label, from `GET /products/:id/components?itemType=material`.
  Materials are not recorded per unit (owner decision 2026-12-05); the card
  description says "From the product composition".
- **4. Service History** (`Card` with `DataTable`): the service tickets of
  this unit, from `GET /tickets?productUnitId=<unitId>`
  ([BE-11-1](backend-adjustment.md#be-11-1-service-history-per-unit)),
  newest first. Columns: ticket code (linking to `/tickets/$ticketId`),
  type, reported at, complaint (truncated with tooltip), in warranty
  (badge), status, assignee, resolved at. Backend sorting, pagination and a
  status filter. Shown only with `service_ticket.read`; otherwise the card
  is hidden. `Empty` state "No service yet".
- Each table keeps its own list state (`'productUnit.components'`,
  `'productUnit.materials'`, `'productUnit.services'`).
- Loading uses `Skeleton` per card; a unit that does not belong to the
  product in the URL, or does not exist, shows the not-found state.
- Labels (section titles and descriptions, info labels, columns, dialog
  texts, empty states) in `en` and `id`.

What shouln't you do:

- Do not edit the serial number, status, warehouse or customer on this page;
  they change through goods receipts, movements, deliveries and returns.
- Do not record materials per unit or let the Materials table be edited
  here; the composition is edited on [WA-5-2](#wa-5-2-product-detail).
- Do not create a ticket from this page in this item; the service history
  is read-only.
- Do not add a separate edit route; editing is the unit edit dialog.

What is possible blocker:

- **Backend first.** The unit detail route and the unit filter on tickets
  need [BE-9-1](backend-adjustment.md#be-9-1-models-and-units-per-kind) and
  [BE-11-1](backend-adjustment.md#be-11-1-service-history-per-unit).
- **Tickets without a unit.** Older tickets carry only a typed serial
  number; they show in the history only when the backend matched them to
  the unit ([BE-11-1](backend-adjustment.md#be-11-1-service-history-per-unit)).

**Status check (working progress)** — update as work lands:

| Item | Current state | Status |
| --- | --- | --- |
| `/products/$productId/units/$unitId` route with header and Edit dialog | not present | not started |
| Unit Info card | not present | not started |
| Components table with install, remove and history | not present | not started |
| Materials table (read-only, from the composition) | not present | not started |
| Service History table | not present | not started |

### WA-6 Task

Task module pages ([ADR-0035](../../architecture/decisions/ADR-0035-task-module.md)).

#### WA-6-1 HR tasks

Route: /hr/tasks

Backend: [BE-7-1](backend-adjustment.md#be-7-1-task-module); decision
[ADR-0035](../../architecture/decisions/ADR-0035-task-module.md).

Adjustment:

- The UI stays as it is for now: the "HR Tasks" leaf and page keep their
  layout and behaviour. Only the API calls move to `/tasks`.

What should you do:

- Add `lib/task-api.ts` with the list (`TPaginationResult<T>`), create,
  update, status, assign and remove helpers for `/tasks` (also used by the
  tasks card in [WA-3-1](#wa-3-1-project-detail)).
- Point the page at `/tasks` (no `projectId` filter shows every task the
  caller may see) and delete the HR task helpers.
- Map the unified fields: the assignee picker sends `assigneeEmployeeId`,
  status `open` reads as `todo`, and `cancelled` gets a label in both `en`
  and `id`.

What shouln't you do:

- Do not merge this page with the project tasks card or move the nav leaf in
  this item.
- Do not keep the old helpers next to the new ones.

What is possible blocker:

- **Mixed list.** `/tasks` returns project tasks too; decide whether the page
  shows them or filters to tasks without a project, so the page looks the
  same as today.

**Status check (working progress)** — update as work lands:

| Item | Current state | Status |
| --- | --- | --- |
| HR tasks page on `/tasks` | `/human-resources/employee-tasks` | not started |

### WA-7 Warehouse

Warehouse module pages (`/warehouses/*`).

#### WA-7-1 Warehouses

Route: /warehouses

Backend: none for the steps themselves; `POST /warehouses` already takes
`address` (with `villageId`, `latitude`, `longitude`) in the same
transaction. The map's lookups need
[BE-2-2](backend-adjustment.md#be-2-2-map-reverse-lookup-and-geocoding), and the
address shape follows [Address forms](#address-forms) and
[BE-2-1](backend-adjustment.md#be-2-1-location-address-service).

Adjustment:

- The create warehouse dialog is a 2-step progress tracker:
  1. **Warehouse data**;
  2. **Warehouse address**, with the location combobox and the map picker.

What should you do:

- **Step tracker.** Render the shared step tracker
  ([All User Interface](#all-user-interface), **Multi-step dialogs**) at the
  top of `components/inventory/create-warehouse-dialog.tsx` with the labels
  `warehouse:warehouseForm.stepData` ("Warehouse data" / "Data gudang") and
  `warehouse:warehouseForm.stepAddress` ("Warehouse address" / "Alamat
  gudang").
- **Step 1, Warehouse data:** photo (`ImageGalleryField`), code, name and
  the "default warehouse" switch, from today's first `FormSection` in
  `components/inventory/warehouse-form.tsx`. `Next` validates code and name
  and stays on step 1 when they are invalid.
- **No "active" switch on create.** A new warehouse is always active: the
  dialog drops the switch and omits `isActive` from the payload, so the
  backend default (`isActive: true` in
  `app/warehouse/contracts/warehouse.contract.ts`) applies. Deactivating
  stays in the edit dialog ([WA-7-2](#wa-7-2-warehouse-detail)).
- **Step 2, Warehouse address:** address label, street, RT, RW, postal code,
  then `AddressLocationPicker` (location combobox + Leaflet map) from
  [Address forms](#address-forms) in place of today's bare
  `LocationCascade`. The picker's `{ addressLine, villageId, latitude,
  longitude }` fill the `address` of the create payload, so the warehouse
  point is set on the map instead of typed by hand. Buttons: `Back` and
  `Create`.
- **One create call.** `Create` on step 2 sends one `POST /warehouses` with
  the step 1 fields and `address`; the photo upload, the success toast and
  the navigation to `/warehouses/$warehouseId` stay as today.
- **Split the form into field groups.** Move the two field groups of
  `WarehouseForm` into `WarehouseDataFields` and `WarehouseAddressFields`
  that read one form state held by the dialog, so both steps stay mounted
  (or keep their values) and `Back` loses nothing. The edit dialog of
  [WA-7-2](#wa-7-2-warehouse-detail) reuses the same two groups without the
  step tracker; `WarehouseForm` then goes.
- **Edit row action.** The Edit row action of the warehouse list opens
  `WarehouseEditDialog` from [WA-7-2](#wa-7-2-warehouse-detail) on this page
  instead of navigating to the deleted edit route.
- Add the step labels in both `en` and `id` bundles and delete the section
  title keys that the tracker replaces, if nothing else uses them.

What shouln't you do:

- Do not create the warehouse on step 1 and add the address in a second
  call; one `POST /warehouses` creates both.
- Do not make the address step required to save: the address stays optional
  as today (no street means no address), and the map point stays optional
  ([Address forms](#address-forms)).
- Do not use tabs for the steps or build a warehouse-only stepper or map.
- Do not change who may create a warehouse (application admins, enforced by
  the backend).
- Do not show an "active" switch in the create dialog or create an inactive
  warehouse; do not remove the switch from the edit dialog.

What is possible blocker:

- **Map first.** Step 2 needs the shared `AddressLocationPicker`; until it
  lands, step 2 can ship with the existing `LocationCascade` and the map is
  added when [Address forms](#address-forms) is done.
- **Combobox → map.** Flying to the chosen region needs centroids
  ([DB-2-2](database-adjustment.md#db-2-2-region-centroids-for-the-map)).
- **Shared field groups.** The two field groups serve the create dialog and
  the edit dialog of [WA-7-2](#wa-7-2-warehouse-detail), which saves through
  one `PUT /warehouses/:id`
  ([BE-8-1](backend-adjustment.md#be-8-1-warehouse-update-in-one-put)); create
  keeps `POST /warehouses`.

**Status check (working progress)** — update as work lands:

| Item | Current state | Status |
| --- | --- | --- |
| Two-step create dialog | `StepTracker` (Warehouse data / Warehouse address) over one form state; `Next` validates code and name; one `POST /warehouses` (ERP-0312) | implemented (browser UAT pending) |
| Edit row action opens the edit dialog | card menu Edit and the detail header Edit (`Pencil`) open `WarehouseEditDialog` (one `PUT /warehouses/:id`); edit route deleted (ERP-0312) | implemented (browser UAT pending) |
| No "active" switch on create | create dialog has no "active" switch and omits `isActive`; the switch stays in the edit dialog (ERP-0312) | implemented (browser UAT pending) |
| Address step with location combobox and map | lazy `AddressLocationPicker` (`@ims-erp/map`) with `LocationCascade` as its combobox; lat/long sent on create; no fly-to (owner decision Q10, DB-2-2 dropped) (ERP-0312) | implemented (browser UAT pending) |

#### WA-7-2 Warehouse detail

Route: /warehouses/$warehouseId

Backend: [BE-8-1](backend-adjustment.md#be-8-1-warehouse-update-in-one-put)
(one `PUT /warehouses/:id` for data and address),
[BE-8-2](backend-adjustment.md#be-8-2-warehouse-units-and-goods-value) (units,
material balances and value), [BE-8-3](backend-adjustment.md#be-8-3-remove-warehouse-organization-links)
(organization links removed). The page also reads `GET /warehouses/:id`,
`GET /stock/valuation?warehouseId=`, the storage routes and the warehouse
manager routes. The address shape and the
map follow [Address forms](#address-forms)
([BE-2-1](backend-adjustment.md#be-2-1-location-address-service),
[BE-2-2](backend-adjustment.md#be-2-2-map-reverse-lookup-and-geocoding)).

Adjustment:

- **Edit in a dialog** like the create dialog of
  [WA-7-1](#wa-7-1-warehouses), with no step tracker; the
  `/warehouses/$warehouseId/edit` page goes ([Side Nav](#side-nav)).
- **Inventory value of this warehouse** is shown here: the warehouse total
  in the first section and the value of each unit and material balance on
  its row, with no Value tab; the cross-warehouse Inventory Value page goes
  ([Side Nav](#side-nav)).
- **Complete address with a map.**
- **Sections**, some with a section title and description, some without.
- **Tabs** are full width with an icon; the Persons in charge tab leaves
  the tabs, and the Organizations tab goes with the warehouse organization
  links (single organization).
- **A warehouse holds units, not catalog items** (owner, 2026-12-05):
  products and components appear as their **units** (one row per unit
  stored here), materials as their **balances**, each in a table with
  pagination, filters and search. No product or component catalog card or
  quantity is shown per warehouse.
- **Person in charge** becomes its own section with a table like
  `/hr/employees`.
- Section order, top to bottom:
  1. warehouse goods and warehouse goods value (no section title);
  2. warehouse address (no section title; the title sits inside the card);
  3. warehouse goods and storage (section title);
  4. person in charge (section title).

What should you do:

- **Header.** Keep the name, code and badges (global/organization, default,
  inactive). The Edit button gets a `Pencil` icon and opens
  `WarehouseEditDialog`; delete the `useMatches` / `Outlet` child-route
  switch in `routes/_authed/warehouses/$warehouseId.tsx`.
- **Edit dialog.** `components/inventory/warehouse-edit-dialog.tsx` reuses
  `WarehouseDataFields` and `WarehouseAddressFields` from
  [WA-7-1](#wa-7-1-warehouses) in one scrolling dialog (`ScrollDialogContent`,
  `sm:max-w-2xl`), with no step tracker:
  - the data part: photo, name, "default warehouse" and "active" switches
    (code is read-only: the backend rejects it on update);
  - the address part: label, street, RT, RW, postal code and
    `AddressLocationPicker`, prefilled from `warehouse.address`;
  - `Save` sends one `PUT /warehouses/:id` with the data and the address
    (`address: null` when the street is cleared,
    [BE-8-1](backend-adjustment.md#be-8-1-warehouse-update-in-one-put)); then
    the photo upload, the `warehouse:warehouseForm.updated` toast and the
    invalidation of `['warehouses']`, `['image-gallery']` and
    `warehouseQueryOptions` run as in today's edit page. A failed save
    keeps the dialog open with the server error.
- **Section 1, goods and goods value** (no section title): one grid of stat
  `Card`s:
  - counts from `GET /warehouses/:id`: product units and component units
    (units `in_stock`), materials (with a quantity), equipments, storages
    ([BE-8-2](backend-adjustment.md#be-8-2-warehouse-units-and-goods-value));
  - **goods value** (owner, 2026-12-07: one card per value, second row):
    Total value, Product value, Component value, Material value and Assets
    & equipment value, from `warehouses[0]` of
    `stockValuationQueryOptions({ warehouseId, page: 1, limit: 1 })`
    (`productUnitsValue`, `componentUnitsValue`, `materialsValue`,
    `assetsValue` = book value of the `inventory.items` located there; total
    = `totalValue` + `assetsValue`), money through `formatIdr` without
    ",00" on whole rupiah. Shown only with `stock.read` and
    `product.read_cost`; without them the value row is not rendered (no
    empty or zero card).
- **Section 2, warehouse address** (no section title): one `Card` whose
  `CardHeader` holds the title `warehouse:warehouseForm.address` and an
  edit icon action (`Pencil`, `Tooltip`) that opens the edit dialog.
  `CardContent`:
  - the complete address: label, street, RT/RW, village, district, regency,
    province and postal code; the region names come from
    `villageChainQueryOptions(address.villageId)` in `lib/location-api.ts`;
  - below the lines, a read-only map of the point at the full card width
    (owner, 2026-12-07; the read-only mode of the shared map from
    [Address forms](#address-forms)) when `latitude`/`longitude` are set,
    otherwise a small `Empty` ("no map point yet") with the edit action;
  - no address at all: today's `EmptyState` (`MapPin`) with an "Add
    address" action that opens the edit dialog.
- **Section 3, goods and storage** (section title + description, for
  example "Warehouse goods and storage" / "Barang dan penyimpanan gudang"):
  `Tabs` with `TabsList className='w-full'` and each `TabsTrigger` growing
  to fill it, each with a leading lucide icon:
  - **Product units** (`Package`) and **Component units** (`Cpu`): app
    admins only, as today. A `DataTable` of the units stored in this
    warehouse from `GET /products/units?storageWarehouseId=` and
    `GET /inventory/component-units?storageWarehouseId=`
    ([BE-8-2](backend-adjustment.md#be-8-2-warehouse-units-and-goods-value)):
    serial number, item (cover, name, SKU; links to the item detail), bin,
    status, procurement date (`acquiredOn`), supplier warranty end and, for
    users with `product.read_cost`, unit cost through `formatIdr`. A row
    click opens the unit detail page,
    [WA-5-4](#wa-5-4-product-unit-detail) or
    [WA-8-14](#wa-8-14-component-unit-detail). Status filter defaults to
    `in_stock`; category and bin filters, search, server sorting and
    `PaginationControls`; `Empty` when the warehouse holds no unit.
  - **Materials** (`Layers`): app admins only. A `DataTable` of the
    material balances in this warehouse from `GET /stock?warehouseId=`:
    material (name, SKU), bin, on hand, reserved, damaged, available, unit
    and, with `product.read_cost`, average cost and total value.
  - Build the tables once as `components/inventory/unit-stock-table.tsx`
    (`kind`: `product` | `component`, optional `warehouseId`) and
    `components/inventory/material-balance-table.tsx` (optional
    `warehouseId`), shared with [WA-8-7](#wa-8-7-stock); with a
    `warehouseId` the warehouse column and filter are hidden. List state
    keys `'warehouse.productUnits'`, `'warehouse.componentUnits'`,
    `'warehouse.materials'` ([All User Interface](#all-user-interface)).
    Retire `components/inventory/warehouse-item-table.tsx` and do not pass
    a `warehouseId` to `ItemKindList`.
  - **Storage** (`Archive`): today's storage `DataTable` and storage dialog;
    the Add storage button gets a `Plus` icon.
  - No Value tab: the unit and balance values live on the rows and the
    warehouse total in section 1.
  - Remove the Organizations tab, its trigger and
    `components/inventory/warehouse-organizations-tab.tsx`
    ([BE-8-3](backend-adjustment.md#be-8-3-remove-warehouse-organization-links)).
- **Section 4, person in charge** (section title + description, app admins
  only, as today's tab): one `Card` with the managers table in the
  `/hr/employees` style (`components/hr/employee-list.tsx`):
  - columns: person (avatar, name, email and login handle in one cell),
    assigned at, and an Actions column with the unassign icon button
    (`Tooltip`, destructive tint, confirm);
  - `CardHeader` action: Assign button with a `Plus` icon that opens
    today's candidate search;
  - `Empty` with an icon when nobody is assigned.
  Move it out of `components/inventory/warehouse-managers-tab.tsx` into
  `components/inventory/warehouse-managers-section.tsx`.
- **Section headings.** Render sections 3 and 4 with one shared
  `components/page-section.tsx` (`title`, `description`, `children`: an
  `h2` plus a muted line above the content, no extra card or margin
  wrapper), so every detail page can use the same heading.
- **Loading.** Replace today's page skeleton with one shaped like the four
  sections (stat cards, address card with a map block, tab bar with table
  rows, table rows).
- **Locale keys.** Add the section titles and descriptions, the tab labels,
  the goods value labels and the "no map point" text in both `en` and `id`.
  Delete the keys that only served the removed tabs and page
  (`warehouse:warehouses.organizationsTab`, `managersTab`, the
  organization link labels, and the `inventory:value.*` keys of the deleted
  page), after checking nothing else uses them.

What shouln't you do:

- Do not keep the edit route, a redirect to it, or a second edit form.
- Do not add a step tracker to the edit dialog.
- Do not show the goods value card, a unit cost, a balance value or any cost figure to
  a person in charge who lacks `product.read_cost`.
- Do not add a Value tab or a separate valuation table.
- Do not show the products, components, materials or person in charge parts
  to a person in charge who is not an app admin (today's rule, enforced by
  the backend too).
- Do not show product or component catalog cards, or a quantity for a
  product or component, in this warehouse: it holds units.
- Do not load every unit of the warehouse into the browser; the tables are
  server-paginated.
- Do not compute values in the browser; read them from the unit lists,
  `GET /stock` and `GET /stock/valuation`.
- Do not change the warehouse manager routes.
- Do not wrap a section in an extra margin container or add a section title
  to sections 1 and 2.

What is possible blocker:

- **Map first.** The read-only map and the picker in the edit dialog need
  the shared map from [Address forms](#address-forms); until it lands the
  address card shows the text only.
- **Backend first.** The edit dialog needs
  [BE-8-1](backend-adjustment.md#be-8-1-warehouse-update-in-one-put); the
  unit tabs, the counts and the split value need
  [BE-8-2](backend-adjustment.md#be-8-2-warehouse-units-and-goods-value) on
  the unit tables of
  [BE-9-1](backend-adjustment.md#be-9-1-models-and-units-per-kind).
- **Managers list.** `GET /warehouses/:id/managers` is not paginated; the
  table stays client-side (a short list) unless the backend paginates it.
- **Company-wide inventory total.** No screen shows the total across all
  warehouses any more; the inventory account balance in Finance reports is
  the remaining company figure. Accepted.

**Status check (working progress)** — update as work lands:

| Item | Current state | Status |
| --- | --- | --- |
| Edit dialog without step tracker | `WarehouseEditDialog` from the header Edit button and the address card actions; edit route deleted (ERP-0312) | implemented (UAT pending) |
| Section 1: unit and material counts, goods value with its lines | five count cards (products, components, materials from balances), no value | not started |
| Section 2: complete address card with map | `WarehouseAddressCard`: label, street, RT/RW, village → province (village chain), postal code; lazy read-only `AddressLocationMap`; no-point and no-address empty states open the edit dialog (ERP-0313) | implemented partially (sections 2/4; 1/3 in W5), UAT pending |
| Section 3: full-width tabs with icons | text-only tabs sized to content | not started |
| Product units and Component units tabs (unit tables), Materials tab (balances) | `WarehouseItemTable` per catalog item with a quantity, search only | not started |
| Unit cost and balance value on the rows | quantity only; value on the cross-warehouse `/inventory/stock/value` page | not started |
| Organizations tab removed | tab, its component and locale keys gone (ERP-0311); confirmed absent in ERP-0313 | implemented |
| Section 4: person in charge table | `WarehouseManagersSection` under `PageSection`: avatar initials + name + email, assigned at, unassign icon action; Assign (`Plus`) dialog; `Empty` state; login handle and avatar image not shown (the managers response has none) (ERP-0313) | implemented partially (sections 2/4; 1/3 in W5), UAT pending |

### WA-8 Inventory

Inventory module pages (`/inventory/*`).

#### WA-8-1 Components

Route: /inventory/components/list (moved from `/inventory/components`, see [Side Nav](#side-nav))

Backend: [BE-9-1](backend-adjustment.md#be-9-1-models-and-units-per-kind)
(`/inventory/components`).

Adjustment:

- Components (vehicle loop detector, Raspberry Pi controller, ...) are their
  own catalog; each real component is a **component unit**, never a
  quantity.
- **The list holds the component catalog only**, like `/products/list`
  ([WA-5-1](#wa-5-1-products)); the units are reached from the detail
  ([WA-8-2](#wa-8-2-component-detail)).

What should you do:

- **Create dialog.** The same dialog as [WA-5-1](#wa-5-1-products) against
  `POST /inventory/components`: two steps (identity, photo and
  specification; price and stock), no composition step. Step 2 shows the
  optional serial number with the same rule: empty creates the component
  only, filled creates the component **and its first unit** (warehouse of
  that unit required). A component has no storage warehouse.
- **List.** Cards show the component catalog, each with its number of
  units in stock, from `GET /inventory/components`. Search, filters and
  pagination apply to the catalog.
- **Import.** The opening import for components takes one row per unit
  (component SKU, serial number, warehouse, bin). Update the template text
  and hint keys in `en` and `id`.

What shouln't you do:

- Do not offer a quantity field for a component, in the dialog, the list or
  the import.
- Do not list units on `/inventory/components/list`.

What is possible blocker:

- **Backend first.** The component routes and the per-unit import need
  [BE-9-1](backend-adjustment.md#be-9-1-models-and-units-per-kind).

**Status check (working progress)** — update as work lands:

| Item | Current state | Status |
| --- | --- | --- |
| Component dialog: component only, or plus first unit | serialized/quantity checkboxes | not started |
| Component catalog list from `/inventory/components`, with units in stock | `/products?productKind=component` | not started |
| Per-unit opening import | quantity-based import | not started |

#### WA-8-2 Component detail

Route: /inventory/components/$componentId

Backend: [BE-9-1](backend-adjustment.md#be-9-1-models-and-units-per-kind),
[BE-10-1](backend-adjustment.md#be-10-1-install-and-remove-component-units).

Adjustment:

- A component shows its units in a **Component Units (Serial)** section,
  like the product detail ([WA-5-2](#wa-5-2-product-detail)), and the
  products it fits. Each component unit has its own detail page
  ([WA-8-14](#wa-8-14-component-unit-detail), owner decision 2026-12-06);
  units are added with a dialog and edited with the shared unit edit
  dialog, from the table row or the unit detail page.

What should you do:

- Use the shared `components/inventory/item-detail-page.tsx` of
  [WA-5-2](#wa-5-2-product-detail) against `/inventory/components/:id` and
  `/inventory/components/:id/units`, with the sections Component Detail,
  Component Gallery, Component Units (Serial) and Used in, in that order (no
  Components, Materials or Website Listing section).
- **Component Units (Serial)**: the same table as
  [WA-5-2](#wa-5-2-product-detail), with **Installed in** (product name and
  serial number of the product unit it sits in now, linking to that
  product unit's detail page [WA-5-4](#wa-5-4-product-unit-detail)) instead
  of Customer, and **Installed date** = the date of the current install. An
  installed unit shows the status "Installed". **Detail** (`Eye`) and a
  click on the serial number open the component unit detail page
  `/inventory/components/$componentId/units/$unitId`
  ([WA-8-14](#wa-8-14-component-unit-detail)); **Edit** (`Pencil`) opens
  the shared unit edit dialog of [WA-5-2](#wa-5-2-product-detail) (bin and
  notes, `PATCH /inventory/components/:id/units/:unitId`). **Add unit**
  opens the add unit dialog and calls `POST /inventory/components/:id/units`.
- **Used in** section: the products whose composition lists the component
  (compatible gates), each linking to its detail, from
  `GET /products?containsItem=component:<id>`
  ([BE-9-1](backend-adjustment.md#be-9-1-models-and-units-per-kind)).
- Rename the route parameter from `$productId` to `$componentId` (routes,
  crumbs, `routeTree.gen.ts`).

What shouln't you do:

- Do not open the component unit detail in a dialog.
- Do not let a component unit be added to a composition; compositions name
  catalog items.
- Do not install or remove from the component pages; that happens on the
  product unit detail page ([WA-5-4](#wa-5-4-product-unit-detail)).

What is possible blocker:

- **Backend first.** "Installed in" and the install history need
  [BE-10-1](backend-adjustment.md#be-10-1-install-and-remove-component-units).

**Status check (working progress)** — update as work lands:

| Item | Current state | Status |
| --- | --- | --- |
| Component Units (Serial) table with Installed in, Add unit dialog and shared edit dialog | one detail with a serial list | not started |
| Detail action and serial number open `/inventory/components/$componentId/units/$unitId` | not present | not started |
| Used in card | not present | not started |

#### WA-8-3 Component edit

Route: /inventory/components/$componentId/edit

Backend: as [WA-5-3](#wa-5-3-product-edit), against
`PATCH /inventory/components/:id`.

Adjustment and what should you do:

- The shared edit page of [WA-5-3](#wa-5-3-product-edit) for a component:
  no storage warehouse, no serial number, no composition.

What shouln't you do:

- Do not show a quantity or minimum stock field for a component.

What is possible blocker:

- None beyond [WA-5-3](#wa-5-3-product-edit).

**Status check (working progress)** — update as work lands:

| Item | Current state | Status |
| --- | --- | --- |
| Component edit follows WA-5-3 | serialized/quantity checkboxes | not started |

#### WA-8-4 Materials

Route: /inventory/materials/list (moved from `/inventory/materials`, see [Side Nav](#side-nav))

Backend: [BE-9-2](backend-adjustment.md#be-9-2-material-storage-warehouse),
[BE-9-1](backend-adjustment.md#be-9-1-models-and-units-per-kind)
(`/inventory/materials`).

Adjustment:

- Materials (UTP cable, RJ45, ...) are their own catalog, tracked by
  quantity only, with no serial number.

What should you do:

- **Create dialog.** The same dialog as [WA-5-1](#wa-5-1-products) against
  `POST /inventory/materials`: two steps; step 2 shows the minimum stock,
  an optional opening quantity and the storage warehouse ("All warehouses"
  default; a warehouse is required when an opening quantity is entered) and
  never a serial number.
- **List.** Cards from `GET /inventory/materials`; each shows the quantity
  on hand and its unit label.
- **Import.** The opening import stays quantity-based (SKU, warehouse, bin,
  quantity).

What shouln't you do:

- Do not show a serial number field or a units panel for a material.

What is possible blocker:

- None beyond the shared dialog of [WA-5-1](#wa-5-1-products).

**Status check (working progress)** — update as work lands:

| Item | Current state | Status |
| --- | --- | --- |
| Material dialog and list from `/inventory/materials`, quantity only | `/products?productKind=material` with checkboxes | not started |

#### WA-8-5 Material detail

Route: /inventory/materials/$materialId

Backend: [BE-9-1](backend-adjustment.md#be-9-1-models-and-units-per-kind)
(`/inventory/materials/:id` and the "Used in" filter).

Adjustment:

- A material detail shows quantities only and the products that use it.

What should you do:

- Read `/inventory/materials/:id`; remove the units panel and every serial
  number field; show the quantity on hand per warehouse and the minimum
  stock.
- **Used in** card: the products whose composition lists the material, with
  the quantity per product, from `GET /products?containsItem=material:<id>`.
- Rename the route parameter from `$productId` to `$materialId` (routes,
  crumbs, `routeTree.gen.ts`).

What shouln't you do:

- Do not register serial numbers on a material.

What is possible blocker:

- None.

**Status check (working progress)** — update as work lands:

| Item | Current state | Status |
| --- | --- | --- |
| Quantity-only material detail | shared detail with a unit panel when serialized | not started |
| Used in card | not present | not started |

#### WA-8-6 Material edit

Route: /inventory/materials/$materialId/edit

Backend: as [WA-5-3](#wa-5-3-product-edit), against
`PATCH /inventory/materials/:id`.

Adjustment and what should you do:

- The shared edit page of [WA-5-3](#wa-5-3-product-edit) for a material:
  minimum stock and storage warehouse (editable; a change is rejected while
  stock sits in another warehouse,
  [BE-9-2](backend-adjustment.md#be-9-2-material-storage-warehouse); show
  that error next to the field), no serial number, no composition.

What shouln't you do:

- Do not show a serial number field for a material.

What is possible blocker:

- None beyond [WA-5-3](#wa-5-3-product-edit).

**Status check (working progress)** — update as work lands:

| Item | Current state | Status |
| --- | --- | --- |
| Material edit follows WA-5-3 | serialized/quantity checkboxes | not started |

#### WA-8-7 Stock

Route: /inventory/stock/list (moved from `/inventory/stock`, see [Side Nav](#side-nav))

Backend: [BE-8-2](backend-adjustment.md#be-8-2-warehouse-units-and-goods-value)
(unit lists and material balances),
[BE-9-1](backend-adjustment.md#be-9-1-models-and-units-per-kind) (unit
tables).

Adjustment:

- What is stored is shown as stored (owner, 2026-12-05): products and
  components as their **units** (one row per unit, with its warehouse),
  materials as **balances** (quantity per warehouse). A product or component
  catalog item never has a quantity or a warehouse row.

What should you do:

- Rebuild `components/inventory/stock-list.tsx` as full-width `Tabs` with
  icons: **Product units** (`Package`), **Component units** (`Cpu`),
  **Materials** (`Layers`).
- The unit tabs render `unit-stock-table.tsx` and the Materials tab
  `material-balance-table.tsx`, the shared tables of
  [WA-7-2](#wa-7-2-warehouse-detail), without a `warehouseId`: they add a
  warehouse column and a warehouse filter (the warehouses the user may
  see). Status defaults to `in_stock` on the unit tabs; a row click opens
  the unit detail page, [WA-5-4](#wa-5-4-product-unit-detail) or
  [WA-8-14](#wa-8-14-component-unit-detail).
- List state keys `'stock.productUnits'`, `'stock.componentUnits'`,
  `'stock.materials'`, with the active tab in the store
  ([All User Interface](#all-user-interface)).
- Cost columns (unit cost, average cost, total value) only with
  `product.read_cost`.
- The "inventory value" button goes ([Side Nav](#side-nav)).
- **Receive and issue buttons.** The page header gets **Receive stock**
  (`PackagePlus` icon, with `stock.receive`) and **Issue stock**
  (`PackageMinus` icon, with `stock.issue`), opening the receive and issue
  dialogs of [WA-8-8](#wa-8-8-stock-receive) and
  [WA-8-9](#wa-8-9-stock-issue). The Stock Adjustment button stays a link
  to `/inventory/stock/adjust`. After a successful post the dialog closes
  and the active tab's query is invalidated.
- Tab labels and empty states in both `en` and `id`.

What shouln't you do:

- Do not show a quantity column for a product or component, or group units
  into one row per catalog item and warehouse.
- Do not mix units and material balances in one table.
- Do not add a cross-warehouse value total here; the value lives on the
  warehouse detail ([WA-7-2](#wa-7-2-warehouse-detail)).

What is possible blocker:

- Needs the unit lists and the material-only `GET /stock` of
  [BE-8-2](backend-adjustment.md#be-8-2-warehouse-units-and-goods-value);
  until then the page keeps today's balance list.

**Status check (working progress)** — update as work lands:

| Item | Current state | Status |
| --- | --- | --- |
| Product units and Component units tabs (one row per unit) | ERP-0322: tabs on `/inventory/stock` (route move to `/inventory/stock/list` left to the Side Nav task); a row opens the model detail until WA-5-4 / WA-8-14 exist | implemented |
| Materials tab with balances | ERP-0322: `material-balance-table.tsx`, materials only | implemented |
| Shared tables with the warehouse detail | ERP-0322: `unit-stock-table.tsx` (`kind`, `warehouseId?`, `listKey`) and `material-balance-table.tsx` (`warehouseId?`, `listKey`); the warehouse detail adopts them in W5 | implemented |

#### WA-8-8 Stock receive

Route: none; a dialog on /inventory/stock/list ([WA-8-7](#wa-8-7-stock)).
The `/inventory/stock/receive` page is deleted (owner decision 2026-12-06).

Backend: [BE-9-1](backend-adjustment.md#be-9-1-models-and-units-per-kind)
(`POST /stock/receipts`, unchanged URL).

Adjustment:

- Receiving is a dialog opened from the Item Stock page, not a page.
- Receiving adds quantity to materials; for products and components it only
  brings back units that left (issued), never creates new ones.

What should you do:

- Turn `components/inventory/stock-movement-form.tsx` into
  `components/inventory/stock-movement-dialog.tsx` (`mode`: `receive` |
  `issue`), a `Dialog` with a leading icon in the title, rendered by the
  Item Stock page; delete the route file and its page wrapper. The dialog
  keeps the current fields (warehouse, date, reference, notes, lines) and
  posts once on Save. Unsaved lines ask for confirmation before closing.
- Receive mode: a material takes a quantity. For a product or component, pick the catalog
  item, then its units with status `issued`; remove the free-text unit
  lines, because a new unit comes only from a goods receipt or the
  detail's "Add unit".
- Empty state when the item has no issued units.
- Title, button and field labels in `en` and `id`; reuse the existing
  receive page keys and delete the page-only ones (page title, crumb).

What shouln't you do:

- Do not type new serial numbers here, and do not receive a quantity for a
  product or component.

What is possible blocker:

- None beyond [BE-9-1](backend-adjustment.md#be-9-1-models-and-units-per-kind).

**Status check (working progress)** — update as work lands:

| Item | Current state | Status |
| --- | --- | --- |
| Receive dialog on Item Stock; `/inventory/stock/receive` deleted | ERP-0322: `stock-movement-dialog.tsx` (`mode` receive), route, nav leaf and crumb removed | implemented |
| Units picked from issued units; no new units | ERP-0322: tick list of `issued` units, no free-text serials | implemented |

#### WA-8-9 Stock issue

Route: none; a dialog on /inventory/stock/list ([WA-8-7](#wa-8-7-stock)).
The `/inventory/stock/issue` page is deleted (owner decision 2026-12-06).

Backend: [BE-9-1](backend-adjustment.md#be-9-1-models-and-units-per-kind)
(`POST /stock/issues`, unchanged URL).

Adjustment:

- Issuing is a dialog opened from the Item Stock page, not a page.
- Issuing takes a quantity of a material, or specific units of a product
  or component.

What should you do:

- The `stock-movement-dialog.tsx` of [WA-8-8](#wa-8-8-stock-receive) in
  `issue` mode; delete `routes/_authed/inventory/stock/issue.tsx`.
- Issue mode: a material takes a quantity.
  For a product or component, pick the catalog item, then one or more of its
  units `in_stock` in the chosen warehouse (by serial number); each issued
  unit goes to stock 0.

What shouln't you do:

- Do not issue a quantity of a product or component.

What is possible blocker:

- None beyond [BE-9-1](backend-adjustment.md#be-9-1-models-and-units-per-kind).

**Status check (working progress)** — update as work lands:

| Item | Current state | Status |
| --- | --- | --- |
| Issue dialog on Item Stock; `/inventory/stock/issue` deleted | ERP-0322: `stock-movement-dialog.tsx` (`mode` issue), route, nav leaf and crumb removed | implemented |
| Units picked by catalog item and serial number | ERP-0322: tick list of `in_stock` units of the chosen warehouse | implemented |

#### WA-8-10 Stock adjust

Route: /inventory/stock/adjust

Backend: [BE-9-1](backend-adjustment.md#be-9-1-models-and-units-per-kind).

Adjustment:

- An adjustment changes the quantity of a material; for a unit it only
  marks it lost or damaged, or brings a lost unit back.

What should you do:

- In `components/inventory/adjustment-form.tsx`: a material line keeps
  increase/decrease with a quantity. A product or component line picks the
  catalog item, then a unit: **decrease** marks an in-stock unit lost or
  damaged (stock 0); **increase** is offered only for a lost unit (back to
  in stock, stock 1) and never creates a unit.

What shouln't you do:

- Do not offer a quantity, or an increase that would create a unit, for a
  product or component.

What is possible blocker:

- None. A found unit returns through an adjustment increase (`lost` ->
  `in_stock`, owner decision 2026-12-05,
  [BE-9-1](backend-adjustment.md#be-9-1-models-and-units-per-kind)).

**Status check (working progress)** — update as work lands:

| Item | Current state | Status |
| --- | --- | --- |
| Unit lines: lost/damaged or found, never a new unit | quantity lines for every item | not started |

#### WA-8-11 Stock movements

Route: /inventory/stock/movements

Backend: [BE-9-1](backend-adjustment.md#be-9-1-models-and-units-per-kind)
(`itemType`, `itemId` and unit ids on movement rows).

Adjustment:

- Movements of units show the catalog item and the serial number.

What should you do:

- `components/inventory/movement-list.tsx`: the item cell of a unit
  movement shows the catalog name and the serial number (linking to the
  unit detail page, [WA-5-4](#wa-5-4-product-unit-detail) or
  [WA-8-14](#wa-8-14-component-unit-detail), by `itemType`); the quantity of a unit movement is always 1. Filtering by a
  catalog item includes its units' movements; the item filter groups
  products, components and materials.

What shouln't you do:

- Do not show a unit movement as a bare quantity without its unit.

What is possible blocker:

- None.

**Status check (working progress)** — update as work lands:

| Item | Current state | Status |
| --- | --- | --- |
| Catalog item and unit on unit movements | item name and quantity | not started |

#### WA-8-12 Component categories

Route: /inventory/components/categories

Backend: [BE-9-3](backend-adjustment.md#be-9-3-component-and-material-categories)
(`/inventory/component-categories`).

Decision: owner, 2026-12-05: products, components and materials each have
their own category list ([Side Nav](#side-nav)).

Adjustment:

- A new page that lists the component categories only, with the same table,
  create/edit dialog and archive action as Product Categories.
- The component pickers and filters use this list instead of the shared one.

What should you do:

- Add `routes/_authed/inventory/components/categories/index.tsx` rendering the
  shared category list. Generalise `components/inventory/item-category-list.tsx`
  with a `kind` prop (`product` | `component` | `material`) that picks the
  endpoint (`/product-categories`, `/inventory/component-categories`,
  `/inventory/material-categories`) and the query keys; add the list,
  create, update and archive helpers for the new endpoint in
  `lib/item-category-api.ts`.
- Columns: sort order, name, short name, actions (edit, archive). No
  `slug` column: only product categories have one.
- Server-side search, sorting and pagination per
  [All User Interface](#all-user-interface), list state key
  `'component.categories'`; an `Empty` state with an Add category button.
- The archive error `inventory.categoryInUse` shows as a toast.
- Point the category combobox and the category filter of
  [WA-8-1](#wa-8-1-components) and the component dialogs (create dialog, [WA-8-3](#wa-8-3-component-edit)) at this list.
- Add the page title, description and empty-state strings in both `en` and
  `id`; reuse the Product Categories dialog strings where the wording is
  the same.

What shouln't you do:

- Do not show product categories here, or component categories on Product
  Categories.
- Do not add a slug or a website flag.
- Do not copy the category list component; one component with a `kind`
  prop.

What is possible blocker:

- Needs [BE-9-3](backend-adjustment.md#be-9-3-component-and-material-categories)
  and its data move; until then the leaf stays out of the nav
  ([Side Nav](#side-nav)).

**Status check (working progress)** — update as work lands:

| Item | Current state | Status |
| --- | --- | --- |
| `/inventory/components/categories` page | not present; one shared `/product-categories` page | not started |
| Component combobox and filter read the component categories | shared category list | not started |

#### WA-8-13 Material categories

Route: /inventory/materials/categories

Backend: [BE-9-3](backend-adjustment.md#be-9-3-component-and-material-categories)
(`/inventory/material-categories`).

Decision: owner, 2026-12-05: products, components and materials each have
their own category list ([Side Nav](#side-nav)).

Adjustment:

- A new page that lists the material categories only, with the same table,
  create/edit dialog and archive action as Product Categories.
- The material pickers and filters use this list instead of the shared one.

What should you do:

- Add `routes/_authed/inventory/materials/categories/index.tsx` rendering the
  shared category list. Generalise `components/inventory/item-category-list.tsx`
  with a `kind` prop (`product` | `component` | `material`) that picks the
  endpoint (`/product-categories`, `/inventory/component-categories`,
  `/inventory/material-categories`) and the query keys; add the list,
  create, update and archive helpers for the new endpoint in
  `lib/item-category-api.ts`.
- Columns: sort order, name, short name, actions (edit, archive). No
  `slug` column: only product categories have one.
- Server-side search, sorting and pagination per
  [All User Interface](#all-user-interface), list state key
  `'material.categories'`; an `Empty` state with an Add category button.
- The archive error `inventory.categoryInUse` shows as a toast.
- Point the category combobox and the category filter of
  [WA-8-4](#wa-8-4-materials) and the material dialogs (create dialog, [WA-8-6](#wa-8-6-material-edit)) at this list.
- Add the page title, description and empty-state strings in both `en` and
  `id`; reuse the Product Categories dialog strings where the wording is
  the same.

What shouln't you do:

- Do not show product categories here, or material categories on Product
  Categories.
- Do not add a slug or a website flag.
- Do not copy the category list component; one component with a `kind`
  prop.

What is possible blocker:

- Needs [BE-9-3](backend-adjustment.md#be-9-3-component-and-material-categories)
  and its data move; until then the leaf stays out of the nav
  ([Side Nav](#side-nav)).

**Status check (working progress)** — update as work lands:

| Item | Current state | Status |
| --- | --- | --- |
| `/inventory/materials/categories` page | not present; one shared `/product-categories` page | not started |
| Material combobox and filter read the material categories | shared category list | not started |

#### WA-8-14 Component unit detail

Route: /inventory/components/$componentId/units/$unitId

Backend: [BE-9-1](backend-adjustment.md#be-9-1-models-and-units-per-kind)
(unit detail and update),
[BE-10-1](backend-adjustment.md#be-10-1-install-and-remove-component-units)
(install history),
[BE-11-1](backend-adjustment.md#be-11-1-service-history-per-unit)
(service history).

Decision: owner, 2026-12-06: the unit detail page of
[WA-5-4](#wa-5-4-product-unit-detail) also applies to component units.

Adjustment:

- One page per component unit (one real loop detector or controller with
  its serial number), reached from the units table of the component detail
  ([WA-8-2](#wa-8-2-component-detail)), the Components table of a product
  unit ([WA-5-4](#wa-5-4-product-unit-detail)) and every link to a
  component unit.
- Same page and layout as [WA-5-4](#wa-5-4-product-unit-detail): **Unit
  Info** card, **Installation History** table (the product units it was
  installed in, the component-side view of the product unit's Components
  table) and **Service History** table. A component model has no
  composition ([ADR-0036](../../architecture/decisions/ADR-0036-catalog-and-serial-tables.md)
  Q7), so there is no Components or Materials table.

What should you do:

- **Route.** Add
  `routes/_authed/inventory/components/$componentId/units/$unitId.tsx`
  rendering `components/inventory/unit-detail-page.tsx` with
  `kind="component"`. Crumbs: Components > component name > serial number.
  Update `routeTree.gen.ts`.
- **Header:** serial number, status badge (including "Installed"), the
  component model name (linking to [WA-8-2](#wa-8-2-component-detail)) and
  **Edit** (`Pencil`, with `product.update`) opening the shared unit edit
  dialog of [WA-5-2](#wa-5-2-product-detail) (bin and notes,
  `PATCH /inventory/components/:id/units/:unitId`).
- **1. Unit Info**, from `GET /inventory/components/:id/units/:unitId`:
  serial number, component model (name, SKU, photo), status, storage warehouse
  and bin (empty while installed or outside a warehouse),
  **Installed in** (product
  model name and serial number of the product unit it sits in now, linking
  to [WA-5-4](#wa-5-4-product-unit-detail); empty when not installed),
  customer (when sold on its own), procurement date, supplier warranty end
  (with an "Expired" badge), customer warranty end, purchase order and goods
  receipt (links), unit cost (only with `product.read_cost`), notes,
  created at.
- **2. Installation History** (`Card` with `DataTable`, read-only): every
  install of this unit, newest first, from the component unit detail's
  install history
  ([BE-10-1](backend-adjustment.md#be-10-1-install-and-remove-component-units)).
  Columns: product unit (product model name and serial number, linking to
  [WA-5-4](#wa-5-4-product-unit-detail)), installed at, installed by,
  removed at, removed by, removal reason, "Out of composition" badge.
  `Empty` state "Never installed".
- **3. Service History**: the same table as
  [WA-5-4](#wa-5-4-product-unit-detail), from
  `GET /tickets?componentUnitId=<unitId>`, shown only with
  `service_ticket.read`.
- List state keys `'componentUnit.installs'` and
  `'componentUnit.services'`; `Skeleton` per card; not-found state as in
  [WA-5-4](#wa-5-4-product-unit-detail).
- Labels in `en` and `id`; reuse the [WA-5-4](#wa-5-4-product-unit-detail)
  keys where the wording is the same.

What shouln't you do:

- Do not install or remove from this page; installs are made on the product
  unit detail page ([WA-5-4](#wa-5-4-product-unit-detail)).
- Do not copy the page component; one `unit-detail-page.tsx` with a `kind`
  prop.
- Do not edit the serial number, status, warehouse or customer here.

What is possible blocker:

- Same as [WA-5-4](#wa-5-4-product-unit-detail).

**Status check (working progress)** — update as work lands:

| Item | Current state | Status |
| --- | --- | --- |
| `/inventory/components/$componentId/units/$unitId` route with header and Edit dialog | not present | not started |
| Unit Info card with Installed in | not present | not started |
| Installation History table | not present | not started |
| Service History table | not present | not started |

### WA-9 Procurement

Procurement module pages (`/procurement/*`).

#### WA-9-1 Goods receipts

Route: /procurement/receipts

Backend: [BE-9-1](backend-adjustment.md#be-9-1-models-and-units-per-kind)
(the receipt creates one unit per serial number). This page sits in the
Procurement nav but is the entry point of every new unit.

Adjustment:

- Receiving a product or component creates one unit per serial number;
  materials are received by quantity.

What should you do:

- In `components/procurement/goods-receipt-create-dialog.tsx`: a product or
  component line keeps the required unit list (one distinct serial number per
  received unit, as today) with the hint "Each serial number becomes a
  unit in stock", plus an optional **supplier warranty end** date for the
  line's units; a material line takes a quantity only.
- After posting, the success toast says how many units were created.

What shouln't you do:

- Do not accept a quantity without units for a product or component, or
  units for a material.

What is possible blocker:

- **Cross-module transaction** in
  [BE-9-1](backend-adjustment.md#be-9-1-models-and-units-per-kind).

**Status check (working progress)** — update as work lands:

| Item | Current state | Status |
| --- | --- | --- |
| Product and component lines create one unit per serial number | units added to the ordered product | not started |

#### WA-9-2 Goods receipt detail

Route: /procurement/receipts/$receiptId

Backend: [BE-9-1](backend-adjustment.md#be-9-1-models-and-units-per-kind)
(the created unit ids on each receipt line).

Adjustment:

- The serial numbers of a receipt line link to the units they created.

What should you do:

- The `serialNumbers` column of the receipt lines renders each serial number as a
  link to the unit it created, the unit detail page
  [WA-5-4](#wa-5-4-product-unit-detail) or
  [WA-8-14](#wa-8-14-component-unit-detail) by `itemType` (the receipt line
  returns the created unit ids,
  [BE-9-1](backend-adjustment.md#be-9-1-models-and-units-per-kind)).

What shouln't you do:

- Do not change the print page layout beyond showing the units.

What is possible blocker:

- None.

**Status check (working progress)** — update as work lands:

| Item | Current state | Status |
| --- | --- | --- |
| Serial numbers link to the unit detail page | serials as plain text | not started |

### WA-10 Sale

Sale module pages (`/sales/*`).

#### WA-10-1 Sales deliveries

Route: /sales/deliveries

Backend: [BE-9-1](backend-adjustment.md#be-9-1-models-and-units-per-kind)
(delivery picks units of the line's catalog item).

Adjustment:

- Sales lines name the product or component; the delivery picks the units
  (owner decision 2026-12-05).

What should you do:

- In `components/sales/delivery-note-create-dialog.tsx`, the `SerialPicker`
  of a product or component line lists the **units of the line's catalog
  item** that are `in_stock` in the chosen warehouse (serial number, bin,
  warranty end), and the user ticks exactly as many as the delivered
  quantity; the line shows "n of m picked".
- A material line keeps a quantity input.
- Empty state when the item has no unit in stock in that warehouse, with
  the warehouse name.

What shouln't you do:

- Do not offer units of another item, or let a line be saved with fewer or
  more units than its delivered quantity.

What is possible blocker:

- **Backend first.** The unit pool per catalog item needs
  [BE-9-1](backend-adjustment.md#be-9-1-models-and-units-per-kind).
- **Sales returns.** The return form already picks the units of the
  delivered lines; it keeps working because the returned units are the
  same rows.

**Status check (working progress)** — update as work lands:

| Item | Current state | Status |
| --- | --- | --- |
| Delivery picks units of the line's catalog item | picks units of the line's product | not started |

#### WA-10-2 Quotation (SPH) format

Route: /sales/quotes/$quotationId (detail, edit), /sales/quotes/$quotationId/print

Backend: [BE-12-1](backend-adjustment.md#be-12-1-quotation-item-groups-and-net-discount)
on [DB-11-1](database-adjustment.md#db-11-1-quotation-item-groups-line-note-and-net-discount).

Decision: owner (Dafrin), 2026-12-07: the SPH follows the sample workbook
`.agents/samples-private/sph_template.xlsx` (private, never committed). The
sample is a format reference only; its figures and hidden rows are not part
of the decision.

Adjustment:

- The SPH groups its items in **sections** with a title (for example "POS
  MASUK MOBIL & MOTOR", "SOFTWARE PARKING SYSTEM", "INSTALASI PARKING
  SYSTEM"), each closed by "Total ‹section›".
- Every line has a **detail/note** column besides the specification (for
  example "optional", "Civil material", "setup, termination, configuration").
- The summary lists every section total, then **Sub total**, **Net discount
  (percent of the sub total)**, **Total after discount**, **VAT** (when on),
  **Grand total**, and the amount in words (terbilang) of the grand total.

What should you do:

- **Edit form** (`components/sales/quotation-form.tsx` and its items editor):
  - sections as collapsible `Card`s with a title input, the item rows
    inside, "Add item" per section and "Add section" (`Plus` icon) below;
    rows can move between sections (drag or "Move to section" row action);
    a quotation without sections keeps working as one untitled section;
  - per line: catalog item or custom text, specification, **detail/note**
    (new, optional, up to 200 characters), quantity, unit, unit price,
    photo (as today); keep the per-line discount input;
  - **Net discount (%)** input in the summary card (0-100 with two decimals,
    default 0), showing the amount it takes; VAT switch and rate as today;
  - totals update live from the server rules (sub total = sum of line
    totals, net discount on the sub total, VAT on the total after discount).
- **Print** (`components/sales/quotation-document.tsx`): letterhead,
  heading bar "QUOTATION ‹heading›", Kepada/Up/Telp/Hal and
  Date/Ref/Payment/Guaranty as today; then per section a title bar, the table
  NO / DESCRIPTION / DETAIL / PRICE / QTY / UNIT / SUBTOTAL (photo beside the
  description) and a "Total ‹section›" row; then the summary rows in the
  order above with terbilang; terms as a list; "Hormat kami" with the
  signature, name and position from the company profile. A4 portrait; a
  section never splits its title from its first row.
  - **Fixed print labels, as in the sample** (the SPH goes to Indonesian
    customers, whatever language the user's screen is in): column headers
    NO, DESCRIPTION, DETAIL, PRICE, QTY, SATUAN, SUBTOTAL; summary labels
    "Total ‹section›", SUB JUMLAH, "Diskon net ‹rate›%", Total setelah
    diskon, "PPN ‹rate›%", TOTAL JUMLAH; "Terbilang: …"; "Term of
    Condition"; "Hormat kami". The rates are printed in the labels (for
    example "Diskon net 5%", "PPN 11%"); the net discount row is left out
    when the rate is 0, the PPN row when VAT is off.
  - **Terbilang** sits on the left, beside the summary rows (as in the
    sample), and always spells the grand total.
  - Money cells through `formatIdr`/`formatAmount`; a line priced 0 prints
    an empty price and subtotal instead of "Rp 0".
- **Detail page**: the same sections and summary, read-only.
- Labels in `en` and `id`.

What shouln't you do:

- Do not compute totals in the browser for saving; the backend owns them.
- Do not drop the per-line discount; it stays for single-line deals.
- Do not hard-code the parking sections; titles are free text per quotation.

What is possible blocker:

- Needs [BE-12-1](backend-adjustment.md#be-12-1-quotation-item-groups-and-net-discount).
- Sales orders and invoices copy the quotation lines; they keep the section
  title per line so their prints can group the same way later (not part of
  this item).

**Status check (working progress)** — update as work lands:

| Item | Current state | Status |
| --- | --- | --- |
| Sections with titles and section totals (form, detail, print) | one flat item list | not started |
| Detail/note column per line | specification only | not started |
| Net discount percent and summary order | per-line discounts summed into one discount row | not started |
| Fixed print labels with rates, terbilang beside the summary | labels follow the screen language | not started |

#### WA-10-3 Project link on sales documents

Route: /sales/quotes/$quotationId, /sales/orders/$orderId, /sales/invoices/$invoiceId, /sales/deliveries/$deliveryNoteId

Backend: [BE-3-6](backend-adjustment.md#be-3-6-one-project-per-sales-order).

Decision: owner (Dafrin), 2026-12-07: every sales order has its project
([WA-3-2](#wa-3-2-project-as-the-hub-of-its-sales-documents)).

Adjustment:

- The SPH says whether the deal is **with installation** or **without
  installation**, and may
  name an existing project of the customer (a renewal or an add-on).
- Creating a sales order creates its project, or joins the named project;
  nobody has to remember it.
- Every sales document shows the project it belongs to.

What should you do:

- **SPH form**: a required "Project kind" choice as two selectable cards
  (radio group) at the top of the form, each with an icon, a title and one
  line: "With installation / Dengan pemasangan — goods are delivered and
  installed on site: installation, function test, training and hand-over"
  and "Without installation / Tanpa pemasangan — goods are delivered only:
  delivery and hand-over"; default "With installation". Both kinds accept
  goods and service lines. An optional "Existing project" combobox (the
  customer's live projects, code, title and kind; placeholder "New project
  for this deal"); when a project is picked a note says "This SPH is a
  renewal or add-on of ‹code›; its order joins that project" and the kind
  is prefilled from the project (still editable). The licence renewal
  action opens the SPH with the contract's project filled. The SPH detail
  shows the kind and the project; the print does not show either.
- **Sales order create** (from an SPH): after the order is created, the
  success toast says "Order and project ‹code› created" (or "Order added to
  project ‹code›" when it joined one) and offers "Open project".
- **Project badge** on the SPH (when won), order, invoice and delivery note
  detail headers: project code and stage, linking to
  `/projects/$projectId`.
- **Projects list** (`routes/_authed/projects/index.tsx`): the create
  button and `components/projects/project-create-dialog.tsx` go; a hint in
  the empty state says projects come from sales orders.
- Labels in `en` and `id`.

What shouln't you do:

- Do not create a project from the browser after the order; the backend does
  it in the order's transaction.

What is possible blocker:

- Needs [BE-3-6](backend-adjustment.md#be-3-6-one-project-per-sales-order).

**Status check (working progress)** — update as work lands:

| Item | Current state | Status |
| --- | --- | --- |
| Project kind and optional existing project on the SPH form | not present | not started |
| Project created with the order (or joined); create-project button removed | project created by hand from the order | not started |
| Project badge on SPH, order, invoice, delivery note | order shows its project only by search | not started |
