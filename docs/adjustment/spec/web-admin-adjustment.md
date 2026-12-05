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
| [Side Nav](#side-nav) | Remove the Reports section and page; move API Keys to Integrations; Projects section = Projects + Tickets, warranty and licences inside the project detail, licence applications in Settings; Inventory Value removed, value shown in the warehouse detail; Integrations = API Docs, MCP, Webhooks, API Keys; move admin-only settings into Administration; group the Human Resource nav into `Schedule & Attendance` and `Payroll` | [BE-2](backend-adjustment.md#be-2-side-nav-moves-keep-the-backend-as-is) (no change), [BE-14](backend-adjustment.md#be-14-licence-contracts-belong-to-a-project) | not started |
| [All User Interface](#all-user-interface) | Create/add buttons open dialogs with a leading icon (no `/new` routes); `Card`-based sections; icon `Empty` states; shared `DataTable` with backend sorting, server-first pagination (`@ims-erp/ui` pagination, `TPagination*` contract), complete headers and icon-only row actions with tooltips; `Skeleton` loading states; list state in a `sessionStorage`-persisted zustand store; dropdown filters | [BE-1](backend-adjustment.md#be-1-list-contracts-sort-and-pagination) | implemented except `ServerSortHeader` on the remaining modules as BE-1 lands (sales + procurement wired) |
| [Address forms](#address-forms) | Address create/update writes `location.addresses` (tags, default, lat/long → point); shared Leaflet map (OSM public tiles) synced with the location combobox and the address text (geocoding); exports and letterhead read the default address | [BE-3](backend-adjustment.md#be-3-location-address-service), [BE-8](backend-adjustment.md#be-8-map-reverse-lookup-and-geocoding) | not started |
| [Page UI and Feature Adjustment](#page-ui-and-feature-adjustment) | One code per page. [WA-1 Dashboard](#wa-1-dashboard) — organization card removed, project carousel, top quick links. [WA-2 CRM Leads](#wa-2-crm-leads) — customer-first lead dialog, customer combobox, lead items, import. [WA-3 CRM Customers](#wa-3-crm-customers) — unified personal/company table and filter, one two-step customer dialog, invitation link. [WA-4 Project detail](#wa-4-project-detail) — project radius (default 50 m), sites with map and own radius, warranty and licences cards, tasks card on `/tasks`. [WA-5 API keys](#wa-5-api-keys) — one keys table, personal keys with scope and Never/date expiry. [WA-6 API docs](#wa-6-api-docs) — exposed endpoints only. [WA-7 MCP](#wa-7-mcp) — server and tool switches. [WA-8 Webhooks](#wa-8-webhooks) — webhooks, deliveries, customer email switches. [WA-9 Product detail](#wa-9-product-detail) — Website tab with the listing fields. [WA-10 HR tasks](#wa-10-hr-tasks) — page on `/tasks`, UI unchanged. [WA-11 Warehouse detail](#wa-11-warehouse-detail) — Value tab | [BE-4](backend-adjustment.md#be-4-dashboard-active-project-summary), [BE-5](backend-adjustment.md#be-5-crm-leads), [BE-6](backend-adjustment.md#be-6-crm-customers), [BE-7](backend-adjustment.md#be-7-project-sites-and-site-attendance), [BE-9](backend-adjustment.md#be-9-remove-the-whatsapp-and-n8n-integrations)..[BE-15](backend-adjustment.md#be-15-task-module) | not started |

Every section carries the same three parts: **What should you do**, **What
shouln't you do**, and **What is possible blocker**, and ends with a **status
check** table.

## Side Nav

Backend: none — see
[BE-2](backend-adjustment.md#be-2-side-nav-moves-keep-the-backend-as-is).

Adjustment:

- Remove reports section and page inside it, since each section may have own
  reporting. The route is /reports/monthly-archives.
- Move API Keys to integration section
- The Projects section holds only **Projects** and **Tickets**. Warranty and
  licences (Subscription) leave the nav and live inside the project detail;
  the licence application master moves to Settings
- Remove the Inventory Value nav item and page; the inventory value of a
  warehouse is shown in that warehouse's detail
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
  [WA-5](#wa-5-api-keys) turns the page into the single keys table open to
  every staff member.
- **Projects section = Projects + Tickets.** Remove the `item.warranty` leaf
  and the whole `item.subscription` group from the Projects block of
  `nav-config.ts`, and update the block comment (Subscription is no longer a
  leaf there).
  - **Warranty.** Delete `routes/_authed/warranties/index.tsx` (the
    cross-project list); the Warranty card is part of
    [WA-4](#wa-4-project-detail).
  - **Licences.** The Licences card is part of
    [WA-4](#wa-4-project-detail)
    ([BE-14](backend-adjustment.md#be-14-licence-contracts-belong-to-a-project)).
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
    [WA-5](#wa-5-api-keys).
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
  warehouse detail ([WA-11](#wa-11-warehouse-detail)). Remove the "inventory
  value" button in `components/inventory/stock-list.tsx`, the
  `/inventory/stock/value` crumb in `build-crumbs.ts`, and the dead
  `nav:item.inventoryValue` key in both `en` and `id`.
- **Integrations = API Docs, MCP, Webhooks, API Keys**, in that order
  ([ADR-0034](../../architecture/decisions/ADR-0034-open-api-mcp-and-webhooks.md),
  [BE-9](backend-adjustment.md#be-9-remove-the-whatsapp-and-n8n-integrations)).
  Add the API Docs ([WA-6](#wa-6-api-docs)) and MCP ([WA-7](#wa-7-mcp))
  leaves, keep Webhooks ([WA-8](#wa-8-webhooks)) and the moved API Keys
  ([WA-5](#wa-5-api-keys)), and remove the WhatsApp AI and Website Catalog
  leaves. Delete `routes/_authed/integrations/whatsapp-ai/` (index,
  `$conversationId`, `faq`) and `routes/_authed/integrations/website-catalog/`
  (its listing fields move to [WA-9](#wa-9-product-detail)); remove their API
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
- Do not keep `/inventory/stock/value`, `/integrations/whatsapp-ai*` or
  `/integrations/website-catalog` as hidden pages or redirects.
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
- Apart from the licence move and the integration removal, no route, API,
  permission, or `docs/database/` change is needed. The licence move needs
  [BE-14](backend-adjustment.md#be-14-licence-contracts-belong-to-a-project)
  on [DB-11](database-adjustment.md#db-11-licence-contract-project-link)
  first; the integration removal needs
  [BE-9](backend-adjustment.md#be-9-remove-the-whatsapp-and-n8n-integrations).
- **Company-wide renewal view.** Deleting `/subscription` removes the one
  list of every contract due for renewal; the dashboard subscriptions widget
  (contracts due within 30 days) is the remaining overview. Accepted.

**Status check (working progress)** — update as work lands:

| Item | Current state | Status |
| --- | --- | --- |
| Remove Reports section + page | `M12 — Reports` block, `/reports` and `/reports/monthly-archives` still present | not started |
| Move API Keys to Integrations | leaf still under `item.subscription`, route still `/subscription/api-keys` | not started |
| Projects section = Projects + Tickets | Warranty and Subscription (4 children) still in the section | not started |
| Warranty list and `/subscription*` pages removed, contract detail under the project | `/warranties`, `/subscription*` still present | not started |
| Licence applications in Settings | `/subscription/applications` | not started |
| Inventory Value leaf and page removed | `Inventory Value` leaf and `/inventory/stock/value` page | not started |
| Integrations nav = API Docs, MCP, Webhooks, API Keys | WhatsApp AI, Webhooks, Website Catalog | not started |
| WhatsApp AI and Website Catalog pages removed | present | not started |
| Move admin-only settings to Administration | Organizations, Code numbers, Payroll settings still under Settings | not started |
| Group Human Resource nav | 10 flat leaves; no Schedule & Attendance or Payroll groups | not started |

## All User Interface

Backend: server sort and pagination contracts are
[BE-1](backend-adjustment.md#be-1-list-contracts-sort-and-pagination). Create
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
  [BE-1](backend-adjustment.md#be-1-list-contracts-sort-and-pagination); use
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
  ([WA-1](#wa-1-dashboard)).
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
  [BE-1](backend-adjustment.md#be-1-list-contracts-sort-and-pagination);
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
| List state in one persisted store | `lib/list-state-store.ts` + `useListState`; tickets, projects and supplier bills migrated; `resetAll()` on sign-out and org switch (ERP-0273) | in-progress |

## Address forms

Backend: [BE-3](backend-adjustment.md#be-3-location-address-service) (address
create/update), [BE-8](backend-adjustment.md#be-8-map-reverse-lookup-and-geocoding)
(centroids, reverse lookup, geocoding); data in
[DB-2](database-adjustment.md#db-2-polymorphic-locationaddresses) and
[DB-7](database-adjustment.md#db-7-region-centroids-for-the-map).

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
- **One state.** The picker owns `{ addressLine, villageId, latitude,
  longitude }` and reports it through `onChange`; the form stores only these.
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
  and project sites ([WA-4](#wa-4-project-detail)).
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
  proxy ([BE-8](backend-adjustment.md#be-8-map-reverse-lookup-and-geocoding)).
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
  [DB-7](database-adjustment.md#db-7-region-centroids-for-the-map) data;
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
  [BE-3](backend-adjustment.md#be-3-location-address-service).

**Status check (working progress)** — update as work lands:

| Item | Current state | Status |
| --- | --- | --- |
| Address forms use tags + default | forms use `kind` and primary toggle | not started |
| Shared `AddressLocationPicker` | no map; combobox lives in web-admin only | not started |
| Leaflet + OSM tiles | Leaflet not installed | not started |
| Combobox ↔ map ↔ text sync | no sync; lat/long typed by hand on warehouse only | not started |
| Exports and letterhead | read module-specific primary address | not started |

## Page UI and Feature Adjustment

**One code per page.** Each WA code covers exactly one page (route); a
dialog belongs to the page that opens it. Nav entries, route moves and route
deletions stay in [Side Nav](#side-nav), never in a WA code.

Every item in this section must follow the cross-cutting
[All User Interface](#all-user-interface) rules (dialogs, `Card`, `Empty`,
`Skeleton`, `DataTable`, sorting, pagination, dropdown filters) and the
[Side Nav](#side-nav) changes. Do not land a page item that leaves links, nav
entries or table patterns inconsistent with those two sections.

### WA-1 Dashboard

Route: /

Backend: [BE-4](backend-adjustment.md#be-4-dashboard-active-project-summary),
on [DB-3](database-adjustment.md#db-3-project-cover-image).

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
  ([BE-4](backend-adjustment.md#be-4-dashboard-active-project-summary)) and
  remove the old project-stats card. Each card shows cover image (placeholder
  when null), code, title, customer, primary address, progress, stage, deal,
  budget and cost; render prev/next and link each card to
  `/projects/$projectId`. Load the next page when the carousel reaches the
  end of the current one.
- **Masked figures.** Hide budget or cost when the API returns `null`; never
  gate on the client alone. Format money with `formatIdr`.
- **Project image control.** Add the cover upload/delete control on project
  detail, shown with `project:update`, calling the BE-4 upload endpoint.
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
  rules from [BE-4](backend-adjustment.md#be-4-dashboard-active-project-summary);
  the cover image needs [DB-3](database-adjustment.md#db-3-project-cover-image).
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

### WA-2 CRM Leads

Route: /crm/leads

Backend: [BE-5](backend-adjustment.md#be-5-crm-leads), on
[DB-1](database-adjustment.md#db-1-remove-duplicate-whatsapp-columns) and
[DB-4](database-adjustment.md#db-4-customer-first-leads).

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
  dialog ([WA-3 CRM Customers](#wa-3-crm-customers)). Use a 2-column grid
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
  ([BE-5](backend-adjustment.md#be-5-crm-leads)); show per-item server errors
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

- **Backend first.** The dialog cannot submit until BE-5 accepts `customerId`
  and `items`, and the customer combobox needs the unified customer create
  from [BE-6](backend-adjustment.md#be-6-crm-customers).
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

### WA-3 CRM Customers

Route: /crm/customers

Backend: [BE-6](backend-adjustment.md#be-6-crm-customers), on
[DB-5](database-adjustment.md#db-5-customer-company-image).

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
  `kind` param ([BE-6](backend-adjustment.md#be-6-crm-customers)). Keep status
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
  and `CompanyFormDialog` into one dialog. Render a two-step tracker at the top
  using `@ims-erp/ui/components/progress` (`Progress`, `ProgressTrack`,
  `ProgressIndicator`, `ProgressValue`) plus two step labels/numbers; no new
  stepper dependency. Step 1 is customer data (identity, contact, one primary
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
  error when `PORTAL_URL` is missing.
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
  needs [DB-5](database-adjustment.md#db-5-customer-company-image), and the
  single dialog needs the atomic create and invitation from
  [BE-6](backend-adjustment.md#be-6-crm-customers).
- **No dedicated stepper.** The UI package has `Progress`, not a step/stepper
  component. Build the two-step tracker from `Progress` plus local step state,
  or add one shared `Stepper` to `packages/ui` if more wizards are coming. The
  `Progress` bar alone does not show step labels, so add those explicitly.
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

### WA-4 Project detail

Route: /projects/$projectId (the project form dialog is shared with the
create button on /projects)

Backend: [BE-7](backend-adjustment.md#be-7-project-sites-and-site-attendance)
on [DB-6](database-adjustment.md#db-6-project-sites-and-attendance-radius)
(sites, radius);
[BE-14](backend-adjustment.md#be-14-licence-contracts-belong-to-a-project)
on [DB-11](database-adjustment.md#db-11-licence-contract-project-link)
(licences); [BE-15](backend-adjustment.md#be-15-task-module) (tasks). The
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
  `lib/task-api.ts` (`/tasks?projectId=`, see [WA-10](#wa-10-hr-tasks));
  the assignee picker lists employees with a login and sends
  `assigneeEmployeeId`; delete `addTask`, `updateTask`, the task status and
  `removeTask` helpers in `lib/project-api.ts`.
- Labels (radius, units, sites, approximate region, warranty, licences,
  errors) in both `en` and `id`; remove `projects:field.site`.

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
  [BE-14](backend-adjustment.md#be-14-licence-contracts-belong-to-a-project);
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

### WA-5 API keys

Route: /integrations/api-keys

Backend: [BE-11](backend-adjustment.md#be-11-personal-api-keys), on
[DB-10](database-adjustment.md#db-10-personal-api-keys-audit-and-mcp-settings);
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
| One keys table with type filter | licence keys only, under `/subscription/api-keys` | not started |
| Create personal key dialog (scope, context, Never/date expiry) | none | not started |
| Show-once key dialog | licence keys only | not started |

### WA-6 API docs

Route: /integrations/api-docs

Backend: [BE-12](backend-adjustment.md#be-12-exposed-endpoints-and-mcp-server).

Adjustment:

- **API Docs** lists only the exposed endpoints, not the whole backend. Open
  to every staff member.

What should you do:

- Read `/integrations/api-docs/openapi.json` and render it grouped by module:
  method, path, required permission, description, request/response examples.
- An "Authentication" card (Bearer personal key, link to
  [WA-5](#wa-5-api-keys)) and a "Webhooks" card (payload envelope, signature
  check, dedupe on `X-Webhook-Id`, link to [WA-8](#wa-8-webhooks)).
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
| API Docs page (exposed endpoints only) | none | not started |

### WA-7 MCP

Route: /integrations/mcp

Backend: [BE-12](backend-adjustment.md#be-12-exposed-endpoints-and-mcp-server).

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

- Do not show or create keys on this page; link to [WA-5](#wa-5-api-keys).
- Do not link to the full `/docs`.

What is possible blocker:

- **Tool list source.** The table lists the exposed operations from
  [BE-12](backend-adjustment.md#be-12-exposed-endpoints-and-mcp-server); a
  new exposed route shows up disabled until switched on.

**Status check (working progress)** — update as work lands:

| Item | Current state | Status |
| --- | --- | --- |
| MCP settings page | none | not started |

### WA-8 Webhooks

Route: /integrations/webhooks

Backend: [BE-10](backend-adjustment.md#be-10-event-feed-and-webhooks),
[BE-13](backend-adjustment.md#be-13-erp-notifications-without-n8n).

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
| Webhooks card with create/edit/rotate/test | n8n outbox list | not started |
| Deliveries card with resend | outbox retry | not started |
| Customer email switches | none | not started |

### WA-9 Product detail

Route: /products/$productId

Backend: [BE-9](backend-adjustment.md#be-9-remove-the-whatsapp-and-n8n-integrations)
(the Website Catalog page goes; `/product-listings` stays).

Adjustment:

- The website listing fields move from the deleted Website Catalog page
  ([Side Nav](#side-nav)) into the product detail as a **Website** tab.

What should you do:

- **Website tab:** slug, published, listing specs, price mode, price caption,
  out-of-stock mode, lead-time label, applications, using the existing
  `/product-listings` endpoints; guarded by the same permission the catalog
  page used.
- Labels in `en` and `id` (reuse the catalog page keys that still apply,
  delete the rest).

What shouln't you do:

- Do not drop the listing columns; the website still reads them.
- Do not add a second listing editor elsewhere.

What is possible blocker:

- **Permission of the listing tab.** Confirm which permission guarded the
  catalog page (`catalog.read` for the leaf) and keep it on the tab.

**Status check (working progress)** — update as work lands:

| Item | Current state | Status |
| --- | --- | --- |
| Website tab in the product detail | separate `/integrations/website-catalog` page | not started |

### WA-10 HR tasks

Route: /hr/tasks

Backend: [BE-15](backend-adjustment.md#be-15-task-module); decision
[ADR-0035](../../architecture/decisions/ADR-0035-task-module.md).

Adjustment:

- The UI stays as it is for now: the "HR Tasks" leaf and page keep their
  layout and behaviour. Only the API calls move to `/tasks`.

What should you do:

- Add `lib/task-api.ts` with the list (`TPaginationResult<T>`), create,
  update, status, assign and remove helpers for `/tasks` (also used by the
  tasks card in [WA-4](#wa-4-project-detail)).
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

### WA-11 Warehouse detail

Route: /warehouses/$warehouseId

Backend: none; `GET /stock/valuation` already filters by `warehouseId`.

Adjustment:

- The inventory value of a warehouse is shown in that warehouse's detail; the
  cross-warehouse Inventory Value page goes ([Side Nav](#side-nav)).

What should you do:

- Add a **Value** tab to `routes/_authed/warehouses/$warehouseId.tsx`, shown
  only when the user holds both `stock.read` and `product.read_cost` (same
  rule as the old leaf).
- The tab: a total card (`grandTotal`) and the valuation `DataTable`
  (product, SKU, bin, quantity on hand, average cost, total value) with
  search and backend pagination, reading
  `stockValuationQueryOptions({ warehouseId })` from
  `lib/stock-valuation-api.ts` (`GET /stock/valuation?warehouseId=`).
- Move the table out of the deleted `routes/_authed/inventory/stock/value.tsx`
  into `components/inventory/warehouse-value-tab.tsx`; drop the warehouse
  filter, the warehouse column and the per-warehouse cards, which only made
  sense on the cross-warehouse page. Delete the unused `inventory:value.*`
  keys (`warehouse`, `link`, ...) in both `en` and `id`.

What shouln't you do:

- Do not show the Value tab (or any cost figure) to a warehouse person in
  charge who lacks `product.read_cost`.
- Do not change `GET /stock/valuation`.

What is possible blocker:

- **Company-wide inventory total.** No screen shows the total across all
  warehouses any more; the inventory account balance in Finance reports is
  the remaining company figure. Accepted.

**Status check (working progress)** — update as work lands:

| Item | Current state | Status |
| --- | --- | --- |
| Value tab in the warehouse detail | cross-warehouse `/inventory/stock/value` page | not started |
