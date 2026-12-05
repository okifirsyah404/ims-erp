# ADR-0036 - Catalog and unit tables per item kind

- **Status:** proposed (2026-12-05; design grilled with the owner the same
  day, answers Q1-Q8 below). Moves to accepted when the plan in
  `docs/adjustment/spec/` (DB-8 (Inventory), DB-9-1, DB-10-1, BE-9 (Inventory), BE-10-1, BE-11-1, WA-5 (Product), WA-8 (Inventory),
  WA-9-1, WA-9-2, WA-10-1)
  is approved.
- **Numbering note:** number reserved at PR time; renumber if ADR-0036 is
  taken by an earlier PR.
- **Amends:** ADR-0026 (product and warehouse schemas): `product.products`
  no longer holds every item kind.
- **Builds on:** ADR-0014 (nullable cross-module references), ADR-0024 (one
  schema per module).

## Context

`product.products` holds three kinds in one table (`product_kind`:
`product`, `component`, `material`), each optionally serialized, with
physical units in `inventory.item_serials`. The business tracks them
differently:

- a **product** (a parking gate) and a **component** (a vehicle loop
  detector, a Raspberry Pi controller) are real items with a serial number,
  never a quantity; items of the same type are separate records;
- a **material** (UTP cable, RJ45) is a quantity, never a unit.

The website shows products and components as a catalog; sales, movements and
warranty work on the real serialized items.

## Decision

1. **Three catalog tables** (Q1): `product.product_models` (renamed from
   `product.products`), `inventory.component_models`,
   `inventory.materials`. Each holds the master data and the SKU of its kind
   (Q2: SKU on the catalog, serial number on the unit row). The
   `product_kind` column goes.
2. **Two unit tables** (Q3, Q4): `product.product_units` (one row per real
   product, in the `product` schema) and `inventory.component_units` (one
   row per real component, in the `inventory` schema). They replace
   `inventory.item_serials`. A material has no unit table.
3. **Stock by kind** (Q5): product and component stock is the count of their
   unit rows in stock; material stock is a quantity in `inventory.stocks`.
4. **Real items in documents** (Q6): sales, deliveries, returns, warranty and
   movements record product units and component units; quotations,
   orders, purchase orders and the website catalog name the catalog item.
   The delivery picks the units.
5. **Composition** (Q7): `product.product_components` lists the components
   and materials of a product (catalog level, many to many: one component can
   fit several products).
6. **Installed components** (Q8): `product.installed_components` records
   which component unit is installed in which product unit, with history;
   owned by the `product` module, `component_unit_id` is a logical
   reference into `inventory.component_units`.
7. **Document lines** reference a catalog item by `item_type`
   (`product | component | material`) and `item_id` instead of `product_id`,
   plus `product_unit_id` / `component_unit_id` where a real item moves.

8. **Follow-up decisions** (owner, 2026-12-05):
   - **Storage warehouse** only on materials (`inventory.materials
     .storage_warehouse_id`, one warehouse or all, no link table). Products
     and components are stored only through their units'
     `storage_warehouse_id` (owner, 2026-12-06: nullable, the warehouse the
     unit is in now, empty while it is outside a warehouse; units have no
     `warehouse_id`).
     Archiving a warehouse is rejected while a material is limited to it.
   - **Compatibility** on install is a warning: a component outside the
     product's composition is installed after an explicit acknowledgement
     and flagged `out_of_composition`.
   - **Removed part's warehouse** is chosen by the technician, also on a
     field replacement.
   - **Lost and found**: `lost` -> `in_stock` through an adjustment increase.
   - **Materials inside a product** are not recorded per unit; they leave
     stock through a stock issue.
   - **Categories per kind**: `product.product_categories` keeps product
     categories (website slugs); components and materials get
     `inventory.component_categories` and `inventory.material_categories`,
     each an intra-schema foreign key of its catalog. Each kind has its own
     nav group with a list and a categories page.

9. **Model and unit names** (owner, 2026-12-06): the catalog tables of
   products and components are called **models**
   (`product.product_models`, `inventory.component_models`) and the real
   items **units** (`product.product_units`, `inventory.component_units`;
   first proposed as `product_serials` / `component_serials`). Foreign keys
   follow: `product_model_id`, `component_model_id`, `product_unit_id`,
   `component_unit_id`. The serial number stays a column of the unit. Each
   unit has its own detail page in the web admin (info, installed
   components, materials, service history); service tickets reference the
   unit (`ticket.tickets.product_unit_id` / `component_unit_id`).

**Dependency direction.** The product module owns product unit status and
location; inventory movements change them through the product module's
exported contract. The inventory module owns component units, materials
and stock quantities; the product module installs and removes component
units through the inventory module's exported contract.

## Consequences

- 19 tables reference `product_id` today (sale, procurement, inventory,
  finance, project, product); each moves to `item_type` + `item_id` (and a
  unit id where a real item is recorded) in its own module's migration.
- `inventory.item_serials` is replaced; its history columns (status,
  warehouse, bin, warranty, customer, last movement) move to the two unit
  tables.
- `docs/database/module-ownership.md`, the table count in
  `validate-dbml.ts` notes and AGENTS.md change.
- Nothing is deployed (ADR-0024 Q34): seed and test data are rebuilt rather
  than migrated row by row.

## Considered options

- **One unit table for products and components.** Rejected by the owner:
  products and components have different uses and live in different
  modules.
- **A unit as its own product row (`model_product_id`).** Rejected: the
  catalog would hold one row per unit, and the website and lists would
  need to filter units out.
- **Keep one catalog table with a kind column.** Rejected: the kinds count
  stock differently and the catalog would carry fields that apply to one
  kind only.
