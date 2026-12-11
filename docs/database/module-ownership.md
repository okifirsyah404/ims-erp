# Module Ownership

Companion to `docs.dbml` (canonical). Explains who owns which Postgres
schema, what a module is allowed to touch, and where the boundaries are.

Facts in this document are derived from `docs.dbml` and were checked by
parsing it (`@dbml/core` 11.0.0, transient, outside the repo).

## The rule

- Each **module** owns exactly one Postgres **schema**. The historical
  two-schema exception is **gone** and stayed gone: ADR-0026 split the product
  master and the physical estate out of `inventory` into the `product` and
  `warehouse` schemas, because reference/configuration data does not belong to
  the stock ledger (ADR-0008 ruled the opposite; ADR-0026 supersedes it). The
  Identity module owns the single `auth` schema, shared by Better Auth's 9 core
  tables and the 6 ERP extension tables.
- A **foreign key may only connect two tables of the same module**.
  `docs.dbml` contains 187 `Ref:` declarations and **0 cross-module refs**
  (`validate-dbml.ts` checks all of them, counted 2026-12-02; before 2026-11-05 it read
  `db.refs`, which `@dbml/core` v11 leaves empty, so the check passed vacuously).
- A **cross-module link** is a plain id column plus a column note that **starts
  with** the sentence below — `gen-logical-references.ts` anchors its regex at
  the start of the note, so a note that buries these words mid-sentence is
  silently not counted:
  `Logical reference to <target>.id. Cross-module FK intentionally omitted.
  Validated through the <Module> module contract.`
- 254 such logical reference columns exist across 32 targets (re-derived on each run of `gen-logical-references.ts` and checked by `validate-dbml.ts`; counted 2026-12-08, ERP-0330).
- Every one of them is a **nullable** plain id column (ADR-0014); presence is
  a service-layer fact, enforced by the owning module's contract method, not
  by the database.
  Full list in `logical-references.md`.
- Cross-module reads and writes go through the owning module's exported
  service contract. Another module's repository is never imported.

## The 22 modules

Counts re-derived from `docs.dbml` on 2026-12-08 (ERP-0330, DB-6-1: the new
`task` schema; `Table` and `Ref:` lines per schema); `validate-dbml.ts` printed
`parsed: 236 tables, 197 refs` (its ref count also includes inline refs).

| # | Module | Schema | Tables | Refs |
|---|---|---|---|---|
| 1 | Identity | `auth` | 11 | 9 |
| 2 | Location | `location` | 5 | 3 |
| 3 | Company | `company` | 4 | 0 |
| 4 | Customer | `customer` | 4 | 2 |
| 5 | Supplier | `supplier` | 4 | 1 |
| 6 | Product | `product` | 8 | 5 |
| 7 | Warehouse | `warehouse` | 7 | 4 |
| 8 | Inventory | `inventory` | 28 | 26 |
| 9 | Sale | `sale` | 20 | 22 |
| 10 | Procurement | `procurement` | 12 | 13 |
| 11 | Finance | `finance` | 37 | 37 |
| 12 | Tax | `tax` | 9 | 4 |
| 13 | Payment | `payment` | 5 | 2 |
| 14 | Project | `project` | 28 | 23 |
| 15 | Ticket | `ticket` | 6 | 4 |
| 16 | Human Resource | `human_resource` | 16 | 16 |
| 17 | Document | `document` | 12 | 10 |
| 18 | Notification | `notification` | 2 | 1 |
| 19 | Audit | `audit` | 1 | 0 |
| 20 | Automation | `automation` | 5 | 2 |
| 21 | Investor | `investor` | 10 | 11 |
| 22 | Task | `task` | 2 | 2 |
| | **Total** | **22 schemas** | **236** | **197** |

The `webhook` module (ADR-0024 Q38) has **no schema and no tables**: it owns
the inbound provider HTTP edge and hands every call to `payment` through its
exported webhook service (the WhatsApp provider was removed by ADR-0034).

Table and `Ref:` counts are re-derived from `docs.dbml` on every validation run
(`validate-dbml.ts`), and the cross-module references are in
`logical-references.md` (254 logical reference columns, 32 targets, 0
cross-module `Ref:`, 2026-12-08).
## Module profiles

Source of truth for every table is `docs.dbml`; this section states who owns
what and which contract each module offers. Ownership follows ADR-0024.
Every business schema also owns a `code_numberings` table and a
`<Module>NumberingService` (ADR-0024 Q32): numbering is per module, there is
no central code-number module.

### 1. Identity - `auth`

- **Owns** the 9 Better Auth core tables (`users`, `sessions`, `accounts`,
  `verifications`, `organizations`, `members`, `invitations`, `passkeys`,
  `apikeys`) plus `user_invitations` and `organization_settings`.
- The core tables are hand-maintained (`auth:generate` is never run).
- **Does not own** roles and permissions: the ERP role vocabulary is code
  (`packages/common/src/authorization/erp-permissions.ts`); `auth.members.role`
  carries the comma-joined role keys. The portal login moved to
  `customer.customers`; profile/preferences are no longer separate tables.
- **Contract**: `ExportedUserService` (`findById`, `findByEmail`,
  `issuePasswordToken`), `ExportedOrganizationService`
  (`requireOrganizationCode`: the `{ORG}` numbering token, the upper-cased
  organization slug) and the organization/membership guards.

### 2. Location - `location`

- **Owns** `provinces`, `regencies`, `districts`, `villages`: global reference
  data, not tenant scoped, seeded idempotently from
  `database/seeders/raw/location/*.json`.
- **Owns** `addresses`: one polymorphic table (`owner_type` + `owner_id`) for
  every module's addresses. No `owner_id` foreign key (ADR-0014); the owning
  module's route validates the owner and calls the location address contract.
  Tags carry `default` (partial unique per owner), the point is PostGIS.
- Address tables elsewhere store only `village_id`; the rest of the path is
  derived (ADR-0024 Q10).
- **Contract**: `ExportedLocationService.assertVillage`, `resolveVillagePath`.

### 3. Company - `company`

- **Owns** the one legal company (ADR-0011): `profiles`, `addresses`,
  `contacts`, `settings`, and the uploaded letterhead (kop surat) templates
  `letterheads` (ERP-0165). Company-wide, no `organization_id`.
- `profiles.document_code` feeds the `{COMPANY}` numbering token.
- Bank accounts are **not** here any more: `finance.cash_bank_accounts`.
- **Contract**: `ExportedCompanyService` (`getLetterhead`, `getDocumentCode`,
  `requireDocumentCode`, `getDisplayName`, `assertLetterhead` before a
  document references a letterhead, `getLetterheadForPrint` for the images a
  print uses - the picked one even when deleted since, else the default).

### 4. Customer - `customer` (was `crm`)

- **Owns** `companies` (the B2B entity), `customers` (the people, including
  the portal login), `addresses`, `company_addresses`, `settings`.
- Leads moved to `project`; contacts merged into `customers`; the portal
  identity folded into `customers` (Q5, Q12, Q16).
- **Contract**: `ExportedCustomerService` (`assertCustomer`,
  `getActiveCustomer`, `getActiveCompany`, `resolvePortalIdentity`,
  `getSnapshot`, `findCustomerByCode` - finance's opening AR import, ERP-0142;
  `activeCustomerOptions` - the invoice-without-order picker, B-42).

### 5. Supplier - `supplier` (new, split from procurement)

- **Owns** `companies`, `suppliers` (the people/PIC), `addresses`,
  `company_addresses`, `settings`. Bank details are restricted.
- **Contract**: `ExportedSupplierService` (`assertActiveCompany`,
  `findCompanyByCode`, `findPerson`, `getPurchaseSnapshot`, `getBankDetails`,
  `findLongestCompanyCode` - procurement's PO numbering preview renders
  `{SUPPLIER}` with it, P7-5).

### 6. Product - `product` (new, split out of inventory, ADR-0026)

- **Owns** the product model catalog `product_models` (ADR-0036) — including
  the website listing columns that were `catalog.web_listings` (ADR-0024
  Q14) — `product_units` (one row per real product: status,
  `storage_warehouse_id`, warranty and installation period),
  `installed_components` (which component unit is in which product unit,
  with history; `component_unit_id` is a logical reference into
  `inventory.component_units`), `product_images` and `product_components`
  (both FK to `product_models`; a composition line is `item_type` +
  `item_id` into the inventory catalogs), `product_categories`, `settings`
  and `code_numberings` (`item_product`; pattern `{TYPE}-{COMPANY}-{SEQ:5}`).
- **ERP-0317 (phase I3)** dropped `products` and moved the backend to the
  models: `/products` serves product models, `/products/:id/units` the
  product units (`GET/POST`, `GET/PATCH /:unitId`), `/products/:id/components`
  the paginated composition. The `item_component` / `item_material` code
  series moved to `inventory.code_numberings`. Since ERP-0320 (I6) the
  document flows write `product_units` and `component_units`;
  `inventory.item_serials` was dropped (ERP-0320).
- Component models and materials are **not** here: they are `inventory`
  catalogs, read through the inventory port `PRODUCT_INVENTORY_PORT_TOKEN`
  (`catalogItemsByIds`, `catalogItemBySku`, `searchCatalogIds`), registered by
  `registerInventory` over `ExportedInventoryService` so the two facades do not
  close a constructor cycle.
- Rows may carry a null `organization_id` (global scope, ADR-0008).
- **Contract**: `ExportedProductService` (`assertProduct` / `getProduct`,
  `isProductActive`, `productsById`, `productsBySku`, `getNameMap`,
  `productKinds`, `categoryExists`, `findBySearch`, `resolveProductUnit`;
  BE-11-1 `resolveProductUnitBySerial` (ticket unit, warranty check); BE-10-1
  `listInstallsOfComponentUnit` / `currentInstallsOfComponentUnits` (read by
  the component unit list and detail: `installedIn`, install history); the
  item reads span the three catalogs, so a legacy `product_id` of any kind
  resolves; the snapshot carries `organizationId`, `productKind`,
  `isSerialized` and `warrantyMonths`, B-30), plus `ProductService`,
  `ProductCategoryService`, `ProductImageService` and
  `ProductListingService` through their DI tokens. **ERP-0320 (I6)**:
  `productUnitLedger()` returns the product unit writes of receipts,
  deliveries, returns and manual moves (`serialsIn`, `serialsTaken`,
  `createUnits`, `moveBySerials`, each taking the caller's `tx`); inventory's
  `SerialUnitService` is its only caller, so `product.product_units` keeps
  one writing module.

### 7. Warehouse - `warehouse` (new, split out of inventory, ADR-0026)

- **Owns** the physical estate: `warehouses` (address in
  `location.addresses`, owner_type `warehouse`), `warehouse_storages` (bins, one level, ADR-0008), `warehouse_managers`
  (PIC grants, ADR-0017),
  `warehouse_settings` (per warehouse), plus the module-wide `settings` and
  `code_numberings` (`warehouse`; pattern `{TYPE}-{COMPANY}-{SEQ:4}`).
- Warehouses are global: `organization_id` stays frozen at NULL and
  every live warehouse is available to the single organization (ADR-0031;
  DB-7-1 dropped `warehouse_organizations`). Writes are
  application-admin-only.
- What is physically in a warehouse (units, materials, equipment, open
  borrowings) is read through `ExportedInventoryService`.
- **Contract**: `ExportedWarehouseService` (`warehouseExists`,
  `warehouseIsActive`, `storageInWarehouse`, `getNameMap`, `organizationScope`,
  `hasAddress`, `warehousesById`, `idsInScope`), plus
  `WarehouseService` and `WarehouseManagerService` through their DI tokens.

### 8. Inventory - `inventory` (absorbs `assets`; product and warehouse split out)

- **Owns** physical units (`items`,
  `item_categories`, `documents`), the stock ledger (`movements`) and balances
  (`stocks`), adjustments, borrowing (`borrowing_requests`, `borrowings`,
  `borrowing_items`, both event tables), `maintenances`, `condition_checks`,
  `disposals`, tool sets, `settings` and `code_numberings` (`asset`,
  `stock_movement`, `stock_adjustment`, `borrowing`, `maintenance`, `disposal`,
  `tool_set`).
- **ADR-0036 (ERP-0315, phase I1)** adds `component_categories` and
  `material_categories` (DB-8-3, company-wide, copied from
  `product.product_categories` with the same id), `component_models` +
  `component_model_images` (component catalog, `CMP-`), `component_units`
  (one row per real component, plus the `installed` status), `materials`
  (quantity catalog, `MAT-`, optional `storage_warehouse_id`, DB-8-2) and
  `stocks.material_id`. Catalog rows were copied from `product.products` by
  kind with the same id.
- **ERP-0317 (phase I3)** serves the catalogs: `/inventory/components` (model
  CRUD, gallery, import, units `GET/POST /:id/units`, `GET/PATCH
  /:id/units/:unitId`) and `/inventory/materials` (CRUD, import, opening
  quantity posted as a receipt with `material_id`); `code_numberings` gains
  `item_component` and `item_material`. `item_serials` and the product-keyed
  stock rows stay live until phase I6 (sale, procurement and adjustments still
  post through `SerialUnitService` and product-keyed balances).
- **ERP-0320 (phase I6, part 3)**: `stocks` is material-only (`product_id`
  dropped, scope indexes on `material_id`). Product and component stock is
  counted from their units on hand (`ExportedProductService.productUnitBalances`
  for product units, the component unit repository for component units) and
  valued at each unit's own `unit_cost` (specific identification); materials
  keep the moving average. Adjustment lines of products and components
  store their units in `stock_adjustment_item_units` (`serial_number`,
  `outcome` lost/damaged; an added serial gets its unit id when the adjustment
  posts; a serial of a `lost` unit of the item is found, `lost -> in_stock`).
- **ERP-0322 (phase I8, BE-8-2)**: no table change. `GET /stock/balances`
  lists the material `stocks` rows only; product and component stock is read
  per unit through `GET /products/units` (product module) and
  `GET /inventory/component-units` (inventory module), both narrowed to the
  caller's warehouses through `IWarehousePicResolver`. The stock value adds,
  per warehouse, the `in_stock` units at their own cost through
  `ExportedProductService.unitValueByWarehouse` and the component unit
  repository's `unitValueByWarehouse`; the warehouse counts read
  `in_stock` units only (`countProductUnitsByWarehouses`,
  `IComponentUnitRepository.countByWarehouses`). The ERP-0320
  `ExportedProductService.productUnitBalances` and the repositories'
  `unitBalances` are removed (nothing reads them any more).
- **ERP-0320 (phase I6, part 5)**: line `product_id` is dropped from
  `stock_adjustment_items`, `movements` and `documents` (and from the sale and
  procurement lines); the movement ledger index and the owner checks key on
  `catalog_item_id` (exactly one of `catalog_item_id` / asset `item_id`).
- **ERP-0316 (phase I2)** adds the catalog item pair to `stock_adjustment_items`
  (`item_type`/`item_id`), `movements` and `documents` (`catalog_item_type`/
  `catalog_item_id`, because their `item_id` already names an asset item),
  backfilled from `product_id`; and the unit child tables
  `stock_adjustment_item_units` and `movement_units` (one row per product or
  component unit; `component_unit_id` is an intra-schema FK, `product_unit_id`
  a logical reference). `product_id` was dropped in I6 part 5.
- **ERP-0320 (phase I6, partial)**: `SerialUnitService` is the unit ledger of
  documents. Goods receipt creates one unit per serial on the catalog's unit
  table (product units through `ExportedProductService.productUnitLedger()`,
  component units through `COMPONENT_UNIT_REPOSITORY_TOKEN`); delivery,
  customer return, purchase return and manual issue/receipt move the same unit
  rows with guarded bulk updates in the document transaction, and record
  `movement_units`; the document modules record their `<line>_units`.
  Sale and procurement lines and their contracts now take `itemType` +
  `itemId`. Part 2 dropped `inventory.item_serials` (warehouse unit counts
  and the archive guard read the unit tables; product units through
  `ExportedProductService.countUnitsInWarehouse` /
  `countUnitsByWarehouses`), and a unit created outside a document posts
  its opening receipt through `UNIT_OPENING_PORT_TOKEN` (product module
  token, wired to `StockService.postUnitOpening` by `registerInventory`).
  Part 3 made `stocks` material-only and part 5 dropped the sale,
  procurement and inventory line `product_id`.
- **Cross-module catalog item pair (ERP-0316, ADR-0036).** Sale, procurement,
  finance and project document lines carry `item_type` (`product | component |
  material`) + `item_id`, a polymorphic logical reference validated through
  `ExportedProductService` (product models) or `ExportedInventoryService`
  (component models, materials); delivery, sale return, goods receipt and
  purchase return lines record their units in `<line>_units` child tables in
  their own schema. `ticket.tickets.product_unit_id` / `component_unit_id`
  (DB-10-1) point at the units, resolved from the typed serial (BE-11-1);
  `item_serial_id` was dropped in ERP-0319. ERP-0320 (I6) dropped the old
  `product_id` of the sale and procurement lines; ERP-0321 (I7) dropped it
  from `finance.journal_lines`, `finance.supplier_bill_items` and
  `project.lead_items`, which now write the pair (journal lines through the
  posting line `itemType`/`itemId`, bill items from the procurement billable
  order line, lead items from the product facade snapshot).
- The product master and the warehouse estate moved out (ADR-0026); every id
  pointing at them is a plain nullable column validated by the owning module's
  contract.
- Rows may carry a null `organization_id` (global scope, ADR-0008).
- **Contract**: `ExportedInventoryService` (`catalogItemsByIds`,
  `catalogItemBySku`, `searchCatalogIds` - the product module's inventory
  port, ERP-0317; BE-10-1 port `componentUnitsByIds`,
  `searchComponentUnitIds`, `installComponentUnit`, `releaseComponentUnit` -
  the product module installs and removes component units only through these,
  in its own transaction, and never writes `inventory.component_units`;
  `resolveComponentUnit`; `availableByProducts`,
  `productIdsInWarehouse`, `countSerials`, `serialExists`, `countLiveUnits`,
  `countOpenBorrowingsByOriginWarehouse`, `countMaterialStocks`,
  `countSerialKindsByWarehouse`, `countItemsByWarehouse`, `isItemOwnedBy`,
  `projectMaterialMovements` - manual stock issues/receipts for a project,
  read by `project` as material cost, B-29;
  `resolveComponentUnitBySerial` - BE-11-1: the component unit of a serial
  with its model and own warranty end (replaced `serialWarranty`, ERP-0319);
  `materialsLimitedTo` - BE-9-2: live materials whose storage warehouse is
  the given one, read by `warehouse` to refuse archiving it)
  plus the stock, item and serial-unit services other modules call through DI
  tokens (`StockService`, `ItemService`, `SerialUnitService`).
  `StockService.postMovement` takes `condition: 'damaged'` for an inbound
  movement of damaged goods (B-13: sale's customer returns); damaged stock is
  on hand but never available, and only a `return_out` consumes it.
  BE-9-2 (ERP-0318): every inbound `postMovement` (and the target of a
  transfer) calls `StockService.assertMaterialStorableIn`, so a material
  limited by `materials.storage_warehouse_id` enters no other warehouse
  whatever module posts it (goods receipt, sales return, adjustment, manual
  receipt). Component and material categories (BE-9-3) are intra-module:
  `component_models.category_id` / `materials.category_id` are validated
  against `inventory.component_categories` / `inventory.material_categories`.

### 9. Sale - `sale` (was `sales`)

- **Owns** quotations and items/status history, orders and items/status
  history, delivery notes, returns, invoices, receipts, discount requests,
  contracts, targets, settings. Company-wide (ADR-0011).
- The legacy `sales.payments` scaffold is gone; money movement is `payment`.
- **Contract**: `ExportedOrderService.findOrder`,
  `ExportedInvoiceService.findById`. An invoice without an order (B-42)
  checks and snapshots its customer through `ExportedCustomerService`
  (`getActiveCustomer`, `getSnapshot`, `activeCustomerOptions`).
- DB-11-1 / BE-12-1 (ERP-0329): `quotation_sections` (titled groups of
  quotation lines, intra-module FK, soft delete; totals computed, never
  stored), `quotation_items.section_id` / `note`,
  `quotations.net_discount_rate_bps` / `net_discount_amount`, and
  `order_items.section_title` / `note` copied from the SPH line. No
  cross-module reference added.
- DB-3-6 / BE-3-6 (ERP-0328): `quotations.project_kind` / `orders.project_kind`
  (`with_installation | without_installation`) and the logical references
  `quotations.project_id` (the existing project a renewal or add-on joins,
  checked with `ExportedProjectService.assertProjectOfCustomer`) and
  `orders.project_id` (written in the order's transaction from
  `ExportedProjectService.createForOrder` or `attachOrder`; cancelling calls
  `releaseOrder`). Read side for the project module (all repository-only):
  `ExportedOrderService.projectOrders` (orders of a project with SPH,
  delivery notes, returns), `ExportedInvoiceService.invoicesOfOrders`
  (invoices with receipts) and `SalesFulfilmentService.orderIdsOfProject`.
- B-41: the SPH and invoice PDF links (`POST .../share-link`) file the PDF on
  the registry row through `DocumentService.attachGeneratedFile` /
  `createShare` and reuse an open link through `findLiveShare`; the public
  invoice print view reads the printed bank accounts through
  `ExportedFinanceService.invoiceBankAccounts`.
- B-33: a receipt records the PPh 23 the customer withheld
  (`withholding_amount`, `withholding_slip_number`) and stamps
  `withholding_tax_id` with the `PPH23` rate in force through
  `ExportedTaxService.taxInForce`; the receipt journal debits the
  `wht_prepaid` posting role (1-1820 PPh 23 Dibayar Dimuka).
- M09-17/M10-13 (ERP-0258): inside the same receipt transaction,
  `ReceiptLedgerService` records the customer's bukti potong through
  `ExportedTaxService.recordCustomerWithholding` (a `withheld_from_us` row,
  `source_module = sale`, `source_id = receipts.id`); voiding the receipt
  reverses it through `reverseWithholdingBySource(..., 'sale', receiptId)`.
- M10-1: `ExportedInvoiceService.countReceiptsByWithholdingTaxIds(organizationId,
  taxIds)` counts live (not soft-deleted) receipts per `withholding_tax_id`,
  any status, so `tax` can lock or refuse to remove a rate row a receipt
  copied.

### 10. Procurement - `procurement`

- **Owns** purchase requests, purchase orders, goods receipts, purchase
  returns, each with items, and the purchase term templates
  (`purchase_term_templates`, ERP-0165). The supplier master is `supplier`.
- **Contract**: consumes `ExportedSupplierService` and, for
  `purchase_orders.letterhead_id`, `ExportedCompanyService.assertLetterhead` /
  `getLetterheadForPrint`; offers PO/receipt reads to `finance` (supplier
  bills) through its services.

### 11. Finance - `finance` (absorbs `accounting`)

- **Owns** the chart of accounts, periods, journals and templates, opening and
  account balances, cash/bank accounts and transactions, reconciliations,
  supplier bills, AR/AP open items, credit memos, expense claims, advances and
  settlements, asset depreciation, report archives, payment terms, settings,
  and the travel settings and limits (M09-19: `travel_settings`,
  `travel_limits`; the travel columns of claim and settlement lines).
- Journal `source_module` vocabulary: `finance|sale|payment|tax|...`.
- Salary stays in `human_resource` (Q39); the employees' salary payee accounts
  are `cash_bank_accounts` rows with `employee_id` (ERP-0119), served at
  `/finance/employee-bank-accounts` and invisible to every treasury query.
- **Contract**: finance services for posting; `ExportedFinanceService`
  (repository-only, ERP-0122: `findPrimaryEmployeeBankAccount` for the
  payslip; B-41: `invoiceBankAccounts(organizationId)`, the primary VAT /
  non-VAT account fields an invoice prints, no balances; M09-19:
  `travelMealAllowance(organizationId)`, the in-town / out-of-town daily meal
  allowance from `travel_settings` for B-48); `ExportedProfitService.closedPeriodProfit(organizationId, year,
  month)` (ERP-0153, `EXPORTED_PROFIT_SERVICE_TOKEN`): profit before and
  after income tax of a `locked` period only, for the M11 profit-sharing
  module (finance keeps no investor data), plus `monthLockState` (ERP-0254)
  for the period picker; `ExportedCashPositionService.cashBankLedgerBalanceAt(organizationId, date)`
  (ERP-0254): GL balance of the accounts linked to cash/bank accounts at a
  date, for the profit-sharing cash minimum (G10); `InvestorLedgerService`
  (ERP-0254, `INVESTOR_LEDGER_SERVICE_TOKEN`): investor receipts through the
  cash/bank service and the investor accruals (loan return, profit share,
  project-fund share) plus their reversals; `ExportedJournalService` (tax
  recap) is not built yet.

### 12. Tax - `tax` (new, split from accounting)

- **Owns** `taxes`, period `records`, signed `corrections`,
  `withholding_tax_records`, `tax_payments` (ERP-0259). HTTP lives under
  `/taxes`.
- **Contract**: `ExportedTaxService` (`findTax`, `taxInForce`,
  `recordWithholding`, `recordCustomerWithholding`,
  `reverseWithholdingBySource`, `recordPayment`, `attachPaymentMovement`,
  `reversePayment`, PPh 21 tables).
- ERP-0259 (M10-11, KF-T1): a tax deposit is a `tax_payments` row against one
  period recap. Finance's `TaxLedgerService.payTax` calls `recordPayment`
  (locks the recap, verified/filed only, amount 1..remaining) inside its cash
  transaction, posts the cash/bank movement (`source_type = 'tax_payment'`,
  `source_id` = the deposit) and links it (`cash_bank_transaction_id`, a
  logical reference to `finance.cash_bank_transactions`). Settling the period
  moves our withholdings of that code and period to `paid`; `reversePayment`
  (with `CashBankService.reverseInTx`) owes the period again and moves them
  back to `verified`. The recap reads paid / remaining from these rows.
- ERP-0258 (M09-17/M10-13): `withholding_tax_records.direction` separates
  our bupot (`withheld_by_us`, Coretax export, may be `paid`) from the PPh 23
  a customer withheld on a receipt (`withheld_from_us`: our tax credit,
  counterparty `customer` + customer id, never exported, never `paid`, amount
  locked to the receipt journal). The list reads customer names through
  `ExportedCustomerService.getSnapshot`.
- M10-1: a rate row's `tax_type` (`ppn|pph|ppn_input|ppn_output|other`),
  `code` and `effective_from` are its identity and never change. Its `rate`,
  `base_type` and `is_inclusive` are locked once the row is in force
  (`effective_from` <= today, Asia/Jakarta) or referenced by a live tax
  record, withholding row, `sale.receipts.withholding_tax_id` or
  `payment.payments.withholding_tax_id` (counted through the sale and
  payment contracts); a changed rate is then a new row. Removal is refused
  only while referenced.

### 13. Payment - `payment`

- **Owns** the single payment ledger (`payments`, channel `manual|gateway`),
  polymorphic `payment_allocations`, provider `gateways` (write-only secrets
  sealed with AES-256-GCM, `PAYMENT_GATEWAY_SECRET_KEY`), settings.
- **Contract**: `ExportedPaymentService` (`listAllocations`,
  `requireExecuted`; M10-1: `countByWithholdingTaxIds(organizationId, taxIds)`,
  live payments per `withholding_tax_id` for the tax rate lock),
  `ExportedPaymentWebhookService` for the `webhook` module.
- ERP-0254: allocation types `investor_withdrawal`, `investor_installment`,
  `investor_profit_share` and `project_fund_settlement` are validated and
  marked paid through the investor module's repository-only
  `ExportedInvestorPayableService` (no payment → investor service cycle).

### 14. Project - `project` (was `projects`; absorbs leads, licensing, warranty)

- **Owns** projects and their phases, milestones, costs, evidence,
  handover, daily reports, site assignments, site attendance (field check-ins
  with PostGIS radius verification), KPIs, changes, work plans, leads
  and lead activities/attachments, warranties, and the license tables
  (applications, contracts, keys, activations, events, API keys).
- **Contract**: project/lead/warranty reads through its services;
  `ProjectLookupService` (repository-only: `getProject`, `liveProjectOfOrder`,
  `hasLiveProject`, `projectMargin` - contract value, non-voided cost total
  and margin of a project for the investor project-fund settlement, ERP-0254
  (provisional rule R-3, reviewed by Dafrin), `activeProjectOptions` - the inventory stock screens'
  project picker, B-29; `verifiedSiteDays` - accepted site check-ins for
  HR's freelance pay recap, B-45; `activeProjectsOf` - which of the given
  projects are live and `active` (HR's employee portal and finance's advance
  rule keep the employee's task projects from the task module with it,
  ADR-0035); M09-18:
  `recordLaborCosts` / `voidLaborCosts` - the `costs` rows of category
  `labor` a freelance wage writes and voids inside HR's transaction, carrying
  HR's accrual journal; `ProjectService.voidCost` refuses a `labor` row and the
  cost form cannot pick that category; M09-19: `recordTravelCosts` - one `costs`
  row per travel line of an approved settlement or claim, written inside
  finance's approval transaction with finance's journal, `source_type`
  `expense_settlement` / `expense_claim` and payment source
  `employee_advance` / `employee_claim`; `ProjectService.voidCost` refuses a
  row with `source_type`).
  ADR-0035: tasks moved to the `task` module. The project reads its
  checklist (detail, customer portal), seeds the stage tasks of a new project
  (inside the order transaction) and asks for worked tasks (order cancel)
  only through `ExportedTaskService`; visibility "PIC or a live task" goes
  through `ProjectInvolvementService` (caller login -> employee through
  `ExportedEmployeeService.findEmployeeByUserId`, then
  `ExportedTaskService.taskProjectIds`). `evidence.task_id` is a logical
  reference into `task.tasks`, checked with `ExportedTaskService.findTask`.
  For the task module `ExportedProjectService` adds `taskProject` (code,
  status, kind, PIC and the kind's stages of a project) and
  `projectIdsLedBy`.
  The
  service-ticket warranty check (`WarrantyService.check`, B-30) reads the
  project certificate, then the unit's own warranty end
  (`ExportedProductService.resolveProductUnitBySerial`, else
  `ExportedInventoryService.resolveComponentUnitBySerial`, BE-11-1), then
  delivery date + `ExportedProductService.productsById().warrantyMonths` for a
  sale without a project.
  DB-3-6 / BE-3-6 (ERP-0328): every sales order belongs to a project.
  `ExportedProjectService` (depends only on project repositories, the project
  numbering, organization/permission lookups and
  `ExportedTicketService.hasProjectTickets`; never on Sale) is Sale's contract:
  `createForOrder` (inside the order transaction; kind from the order, first
  PIC = the lead owner when they hold `project:update`, else null),
  `assertProjectOfCustomer`, `attachOrder` (contract value + order total),
  `releaseOrder` (order cancel: an empty `preparation` project of the
  creating order is cancelled with it, a project with work is `blocked`, a
  joining order lowers the contract value) and `badge` / `badges` (project
  code, stage and kind on sales documents). `projects.project_kind` decides
  the stages and the closing evidence (code vocabulary
  `PROJECT_KIND_STAGES` / `REQUIRED_EVIDENCE`). `ProjectLookupService.liveProjectOfOrder`
  also finds the project a joining order belongs to (through
  `SalesFulfilmentService.getOrder`). There is no manual project create.

### 15. Ticket - `ticket` (absorbs `aftersales` tickets)

- **Owns** `tickets`, `ticket_messages`, `ticket_templates`,
  `sub_ticket_templates`, settings. Templates and sub-tickets (Q29) are
  target-only in the dbml.
- **Contract**: `ExportedTicketService.resolveBillableTicket` (B-31,
  repository-only): a done, paid ticket out of warranty that `sale` may bill.
  The billing link lives on `sale.quotations.ticket_id` /
  `sale.invoices.ticket_id`; `sale` decides whether a ticket is already billed.

### 16. Human Resource - `human_resource` (was `hr`)

- **Owns** employees and addresses, attendance, leave types/requests,
  overtime, salaries and salary records, schedules, settings, and the
  employee work reports (B-44: `work_reports`, `work_report_photos`,
  `work_report_reviews`; `work_reports.project_id` is a logical reference to
  `project`, checked with `ProjectLookupService.getProject`; `task_id` one to
  `task.tasks`, ADR-0035). Tasks done in a period come from
  `ExportedTaskService.doneCount`; the employee portal's active task projects
  from `ExportedTaskService.activeTaskProjects` + `ProjectLookupService.activeProjectsOf`.
- **Contract**: `ExportedEmployeeService` (`findEmployeeById`,
  `findEmployeeByUserId`, `activeWorkers` - B-45 task assignee picker).
  B-45: `employees.placement` (office/field), `employment_type` `freelance`
  with `freelance_rate_type` / `freelance_daily_rate`; freelance employees
  have no leave, overtime or monthly salary; `FreelancePayService` reads
  accepted check-ins through `ProjectLookupService.verifiedSiteDays`. Finance calls `findEmployeeById` before writing an
  employee payee account (`finance.cash_bank_accounts.employee_id`, ERP-0119).
  M09-18 (KL-4): `freelance_wages` / `freelance_wage_days` - a freelance wage
  paid from the recap. `FreelanceWageService` records the wage, posts the
  accrual through `FreelanceWageLedgerService.postAccrual` (finance), writes
  the labor costs through `ProjectLookupService.recordLaborCosts` and executes
  the disbursement through `PaymentService.payNow`, all in one transaction;
  the void goes back through `reverseFreelanceWagePayment`, `reverseAccrual`
  and `voidLaborCosts`. `ExportedFreelanceWageService` (repository-only:
  `payable`, `markPaid`) is what `payment` validates and settles the
  `freelance_wage` allocation through, so the two services do not form a DI
  cycle. `freelance_wages.project_id` / `journal_entry_id` / `payment_id` are
  logical references checked through those contracts.

### 17. Document - `document`

- **Owns** templates, issued documents and files, signatures and requests,
  user signatures, access logs, shares, tags and links, settings.
  `organization_id` is nullable (NULL = company-wide).
- `document.issue` takes the owning module's `code`.
- `DocumentService.createDraft` (ERP-0121) is the exception: it codes the draft
  from this module's own `document` series, for an owning module that has no
  code of its own (the employee documents of `human_resource`: `module =
  human_resource`, `source_type = employee`, `source_id = employees.id`).
  `listBySource` and `attachGeneratedFileTo` serve the same callers;
  `issueForSource` registers an already-final row the same way (the payslip,
  `source_type = employee_salary_record`, ERP-0122) and `readFile` returns a
  file's bytes for a ZIP bundle.
- `findLiveShare(source, minRemainingMs)` (B-41) returns the open public link
  of a source's registry row (unrevoked, enough time left, a live file), so
  `sale` reuses one PDF link instead of rendering and sharing again.

### 18. Notification - `notification`

- **Owns** `push_notifications` and `push_notification_templates`. App-scope:
  no `organization_id`; the organization travels as a tag (ADR-0016).
- **Contract**: `ExportedNotificationService`.

### 19. Audit - `audit`

- **Owns** `audit_logs`, append-only: no updates, no soft delete. The actor is
  a logical reference.

### 20. Automation - `automation`

- **Owns** `events` (the business event log, was `outbox_messages`),
  `webhooks` and `webhook_deliveries` (ADR-0034, DB-5-2), `settings` (customer
  email and MCP switches) and `mcp_tools` (DB-5-3). Company-wide
  (ADR-0012). The WhatsApp assistant tables and its webhook contract were
  removed by DB-5-1 and BE-5-1.
- **Contract**: `EventService.publish(topic, aggregate, payload, { dedupeKey })`
  for every publishing module; who may read a topic is `TOPIC_PERMISSIONS`.
  `webhooks.created_by` is a logical reference to `auth.users.id`, checked
  through the authorization layer before every delivery.

### 21. Investor - `investor` (new, ADR-0033, M11-4)

- **Owns** `investors`, `agreements` (kind `capital|loan|project_fund`),
  `fund_transactions` (deposits and capital withdrawals), `loan_installments`
  (flat schedule), `profit_sharing_settings` (versioned global frequency, pool
  share, reserve, minimum cash), `profit_sharing_periods` and
  `profit_sharing_lines`, `project_fund_settlements`, `reports` (summary
  published to the investor portal) and `code_numberings` (`trusted_devices`,
  the IV-9 device check, was dropped by ERP-0256).
- **Company-wide**: no `organization_id` (single organization, ADR-0031,
  grill G16). Finance keeps no investor data.
- **Cross-module ids** (all nullable, ADR-0014): `investors.user_id` (portal
  login, `auth.users`), `agreements.project_id` / `project_fund_settlements.project_id`
  (`project.projects`), `fund_transactions.proof_document_id`
  (`document.documents`), `cash_bank_account_id` and every `journal_entry_id`
  (`finance`), every `payment_id` (`payment.payments`).
- **Consumes** (M11-5 to M11-7): the finance cash/bank and posting services
  for every journal (roles `investor_capital`, `investor_loan_payable`,
  `investor_project_fund`, `investor_loan_return_expense`,
  `project_fund_share_expense`, `profit_distribution`,
  `profit_share_payable`), `ExportedProfitService.closedPeriodProfit` for the
  profit base (locked months only), a project margin contract from `project`
  (M11-6, to be built by its owner), the payment contract for payouts, and the
  invitation pipeline (`auth.user_invitations.type = 'investor'`, M11-7), and
  `ExportedUserService` (`revokeSessions`, `accountDetail`, `setAvatar`,
  `clearAvatar`) for the portal login and its profile photo (ERP-0256).
- **Contract** (ERP-0254): `ExportedInvestorPayableService` (repository-only,
  for payment: payable amount and mark-paid of the four investor allocation
  types) and `ExportedInvestorAccountService` (repository-only, for the user
  module: link the portal login on an investor-invitation claim). HTTP:
  `/investors` (admin, `erp+session`) and
  `/investors/portal/v1` (guard `investor-portal`: app role `investor`, active
  investor row).

### 22. Task - `task` (new, ADR-0035, DB-6-1 / BE-7-1)

- **Owns** `tasks` (employee tasks with `project_id` null and project
  checklist tasks with `stage`, `position`, `field_start_time`; statuses
  `todo | in_progress | done | cancelled`) and the target-only
  `task_dependencies` (moved from `project`). Was
  `human_resource.employee_tasks` and `project.tasks`; the data copy
  (`20261207233410_erp0330_task_module`) kept every id. Company-wide: no
  `organization_id`.
- **Cross-module ids** (nullable, ADR-0014): `tasks.project_id` (checked
  through `ExportedProjectService.taskProject`: exists, visible, active, the
  stage is one of its kind) and `tasks.assignee_employee_id` (checked through
  `ExportedEmployeeService.findEmployeeById`: active; with a login for a
  project task, B-45); `done_by`, `created_by`, `deleted_by` are `auth.users`
  ids.
- **Contract**: `ExportedTaskService` (repository-only, so project, finance
  and HR read tasks without a service cycle): `seedStageTasks`,
  `listByProject`, `findTask`, `progressOf`, `hasActiveTask`,
  `hasTaskInProject`, `doneCount`, `activeTaskProjects`, `taskProjectIds`,
  `fieldStartTime`, `hasWorkedTask`. HTTP: `/tasks` (guard `erp`,
  `task:read|create|update|assign`) and `/tasks/me` (guard
  `employee-portal`). The `task-due` queue reminds the assignee of every open
  task due tomorrow (`project.task_due` / `task.due`).

### Not a schema: `webhook`

The `webhook` module (ADR-0024 Q38) owns the inbound provider edge
(`/webhooks/*` only: the old URLs were removed, Q34 revised 2026-11-20). It
delegates to `ExportedPaymentWebhookService` and
`ExportedWhatsappWebhookService`: 200 for `accepted|duplicate|ignored`, 401
for `rejected`, 404 for an unknown provider.

## Why there is no `erp` schema

Early drafts of `architecture.md` mentioned an `erp` schema. It never existed:
`audit.audit_logs` replaced `erp.audit_logs`, `customer.customers` replaced
`erp.customers`.

## Cross-module contract obligations

Every logical reference implies a promise by the owning module:

1. **Existence** - the id resolves to a row of the target module.
2. **Tenant** - the row belongs to the same `organization_id` as the
   referring row, enforced in the owning module's read and assert methods, not
   by a foreign key.
   - **Nullable-org carve-out (ADR-0008).** Inventory rows may have a *null*
     `organization_id`, meaning global/company-wide, so "same
     `organization_id`" becomes "same scope": `referrow.organization_id IS
     NULL OR referrow.organization_id = owner.organization_id`. Callers must
     never interpret `NULL` as "any organization".
3. **Lifecycle** - the target is soft deleted, not hard deleted, so a
   reference stays resolvable for history.
4. **Nullability** - every cross-module reference is nullable (ADR-0014); the
   referring module's service decides whether the link is required and
   enforces it before the write.

The service layer must call the owning module's assert method before writing a
row that carries a logical reference. This replaces the integrity a foreign
key would have given.
