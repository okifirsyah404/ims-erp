# IMS / Entragate ERP

ERP for an Indonesian access-control business. This glossary covers the terms
settled while removing the WhatsApp and n8n integrations in favour of an open
API and MCP.

The Indonesian screen glossary (menu names, page titles, terms to avoid) is
[`docs/adjustment/3-rancangan/daftar-istilah.md`](docs/adjustment/3-rancangan/daftar-istilah.md)
(draft, U-9, decision RU-4).

## Integration access

**Personal API Key**:
A key a staff **User** creates for a program to act as that user, holding at
most the user's own current permissions.
_Avoid_: Token, user key, integration key

**Machine API Key**:
A key owned by the company, not by a person, that identifies one fixed
consumer: the public website or a licensed application.
_Avoid_: Website key, system key

**Key Context**:
The stated purpose of an **API Key** (for example a project, an integration or
MCP), used for display and audit only; it never limits which data the key can
reach.
_Avoid_: Scope, tenant

**Key Scope**:
The subset of its creator's permissions a **Personal API Key** may use; read
permissions only unless the creator picks more.
_Avoid_: Context, role

## Events

**Business Event**:
A recorded fact that something happened in the ERP (a quotation was sent, a
licence is due), kept in order so consumers can read what changed.
_Avoid_: Webhook, outbox message, notification

**Event Feed**:
The ordered list of **Business Events** a consumer reads from a position it
remembers.
_Avoid_: Webhook, stream, outbox

**Webhook**:
A staff-registered address the ERP pushes chosen **Business Events** to; the
ERP does not know or care what program sits behind it.
_Avoid_: n8n hook, integration, callback

## Exposure

**Exposed Endpoint**:
An API operation deliberately offered to outside programs and listed in the
API documentation; every other operation is internal to the ERP's own apps.
_Avoid_: Public endpoint, open API

## Work

- **Task**: one unit of work assigned to an employee, owned by the `task`
  module (`task.tasks`). An **employee task** has no project; a **project
  task** has a project and may carry a stage, a checklist position and a
  field start time. Status is `todo | in_progress | done | cancelled`.
  Decision: [ADR-0035](docs/architecture/decisions/ADR-0035-task-module.md).

## Inventory

- **Catalog item**: the master data of a product, a component or a material,
  with its SKU; what lists, compositions, quotations, orders, purchase
  orders and the website show. Each kind has its own catalog table
  (`product.product_models`, `inventory.component_models`, `inventory.materials`).
  A catalog item of a product or component is a **model**.
  Decision: [ADR-0036](docs/architecture/decisions/ADR-0036-catalog-and-serial-tables.md).
  _Avoid_: product type, product template, master SKU
- **Product model / component model**: the catalog row of a product
  ("Parking gate type A") or a component, in `product.product_models` or
  `inventory.component_models`; it has no stock and no warehouse of its
  own. In UI copy it is still called the product or the component.
  _Avoid_: serialized product, product master
- **Product unit**: one real product (for example a parking gate) with its
  serial number, in `product.product_units`; its stock is 1 (in stock) or
  0 (sold, issued) and it returns to 1 on a customer return. Products are
  never counted by quantity. It has its own detail page (info, installed
  components, materials, service history). Spec:
  [BE-9-1](docs/adjustment/spec/backend-adjustment.md#be-9-1-models-and-units-per-kind).
  _Avoid_: product serial, serialized stock line
- **Component unit**: one real component (a vehicle loop detector, a
  Raspberry Pi controller) with its serial number, in
  `inventory.component_units`; same stock rule as a product unit, plus
  the status `installed`.
  _Avoid_: component serial
- **Material**: an item counted by quantity only, never by serial (UTP
  cable, RJ45), in `inventory.materials` with its stock in
  `inventory.stocks`.
- **Installed component**: a component unit fitted inside a product unit
  (a loop detector with its serial in a gate with its serial), with install
  and removal history in `product.installed_components`; while installed it
  is not stock. Spec:
  [BE-10-1](docs/adjustment/spec/backend-adjustment.md#be-10-1-install-and-remove-component-units).
  _Avoid_: assembled part, BOM line
- **Storage warehouse**: the one warehouse a material may be stocked in, or
  every warehouse when empty. Product and component models have none: each unit
  records the warehouse it is in now (`storage_warehouse_id`, empty while
  the unit is outside a warehouse). Spec:
  [BE-9-2](docs/adjustment/spec/backend-adjustment.md#be-9-2-material-storage-warehouse).
