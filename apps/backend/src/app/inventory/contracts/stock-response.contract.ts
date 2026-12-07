import { z } from 'zod';
import { MOVEMENT_TYPES } from '@drizzle/schemas/inventory.schema';
import { docEnum, docId, docMoney, docTimestamp, docUserId } from '@http/openapi-fields';

/**
 * Response bodies of the stock ledger routes (`/stock/*`) as `/docs` publishes them.
 *
 * @remarks
 * They describe what the stock service returns (drizzle rows, JSON-encoded: dates
 * as ISO strings, `numeric` columns as decimal strings). The controller checks each
 * against the service's return type with `AssertDoc<DocFits<.>>`. Nothing here
 * validates a response. Callers without `product:read_cost` receive the cost
 * columns (`unitCost`, `averageCost`, `totalValue`) removed from the body.
 */

/** A quantity as the `numeric(18,3)` column is sent: a decimal string with three decimals. */
export const stockQuantity = (description?: string) =>
	z.string().describe(description ?? 'Decimal string with three decimals, e.g. `"10.000"`');

/** Fields of one balance (`inventory.stocks`). */
const stockBalanceShape = {
	id: docId('Balance id'),
	organizationId: z.string().nullable().describe('Organization the balance belongs to; null for a shared (global warehouse) balance'),
	materialId: docId('Material the balance counts (ERP-0295: `stocks` holds materials only)'),
	warehouseId: docId('Warehouse holding the stock').nullable(),
	binId: docId('Storage inside the warehouse; null when the stock is not assigned to one').nullable(),
	quantityOnHand: stockQuantity('Physical quantity on hand, damaged units included'),
	quantityReserved: stockQuantity('Quantity set aside for reservations'),
	quantityDamaged: stockQuantity('Damaged part of the on-hand quantity; it never counts as available'),
	quantityAvailable: stockQuantity('Sellable quantity: on hand minus reserved minus damaged'),
	averageCost: docMoney('Moving-average unit cost in IDR minor units. Removed from the body unless the caller holds `product:read_cost`'),
	totalValue: docMoney('Value of the on-hand quantity at cost, in IDR minor units. Removed from the body unless the caller holds `product:read_cost`'),
	lastMovementAt: docTimestamp('When the last movement touched this balance').nullable(),
	createdAt: docTimestamp(),
	updatedAt: docTimestamp().nullable(),
};

/** A balance row (`data` of the movement posts, `balance`). */
export const stockBalanceRecordSchema = z.object(stockBalanceShape).describe('Stock balance of one product in one warehouse and storage').meta({ id: 'StockBalanceRecord' });

/** `data` of `GET /stock/balances`: a balance with readable names. */
export const stockBalanceRowSchema = z
	.object({
		...stockBalanceShape,
		materialId: docId('Material the balance counts; null on a product or component row').nullable(),
		itemType: z.enum(['product', 'component', 'material']).describe('Catalog of the row (ERP-0295): a product or component row is counted from its units on hand (`in_stock` + `damaged`) and valued at their own cost; a material row is a `stocks` balance'),
		productId: docId('Catalog item id of `itemType` (the material id on a material row)'),
		itemName: z.string().nullable().describe('Product name; null when the product is archived or unknown'),
		warehouseName: z.string().nullable().describe('Warehouse name; null when the warehouse is archived or unknown'),
		imageUrl: z.string().nullable().describe('Product photo URL; null when the product has none'),
	})
	.describe('Stock balance with the product and warehouse names')
	.meta({ id: 'StockBalanceRow' });

/** Fields of one ledger movement (`inventory.movements`, product side). */
const stockMovementShape = {
	id: docId('Movement id'),
	organizationId: z.string().nullable().describe('Organization that posted the movement (the acting one, even for a shared warehouse)'),
	code: z.string().describe('Movement number, allocated when it is posted'),
	movementType: docEnum(MOVEMENT_TYPES, 'What the movement is; the type decides whether stock goes in or out'),
	productId: docId('Product moved'),
	catalogItemType: z.string().nullable().describe('Catalog item type (`product`, `component`, `material`; ADR-0036); null for an asset (item) row'),
	catalogItemId: z.string().nullable().describe('Catalog item id of `catalogItemType`; null for an asset (item) row'),
	itemId: docId('Always null for a stock ledger movement (item movements never reach the ledger)').nullable(),
	warehouseId: docId('Warehouse the stock moved in or out of'),
	binId: docId('Storage inside the warehouse').nullable(),
	targetWarehouseId: docId('Destination warehouse of a transfer').nullable(),
	targetBinId: docId('Destination storage of a transfer').nullable(),
	fromLocation: z.string().nullable(),
	toLocation: z.string().nullable(),
	quantity: stockQuantity('Unsigned quantity moved; the direction comes from `movementType`'),
	damagedQuantity: stockQuantity('Damaged part of `quantity`'),
	unitCost: docMoney('Unit cost the movement was valued at, in IDR minor units. Removed from the body unless the caller holds `product:read_cost`'),
	referenceType: z.string().nullable().describe('What the movement refers to, e.g. `project`, `reversal`, `borrowing`'),
	referenceId: z.string().nullable().describe('Id of the referenced record'),
	status: docEnum(['draft', 'posted', 'reversed'], '`reversed` once a reversal movement was posted against it'),
	occurredAt: docTimestamp('When the movement happened'),
	createdBy: docUserId('User who posted the movement').nullable(),
	notes: z.string().nullable(),
	createdAt: docTimestamp(),
};

/** A ledger movement row (`data` of the movement posts, `movement`). */
export const stockMovementRecordSchema = z.object(stockMovementShape).describe('A stock ledger movement').meta({ id: 'StockMovementRecord' });

/** `data` of `GET /stock/movements`: a movement with readable names. */
export const stockMovementRowSchema = z
	.object({
		...stockMovementShape,
		itemName: z.string().nullable().describe('Product name; null when the product is archived or unknown'),
		warehouseName: z.string().nullable().describe('Warehouse name; null when the warehouse is archived or unknown'),
		imageUrl: z.string().nullable().describe('Product photo URL; null when the product has none'),
	})
	.describe('Stock ledger movement with the product and warehouse names')
	.meta({ id: 'StockMovementRow' });

/** `data` of the receipt, issue and reverse routes: the movement posted and the balance it produced. */
export const postedMovementSchema = z
	.object({
		movement: stockMovementRecordSchema,
		balance: stockBalanceRecordSchema.nullable().describe('Balance after the movement; null for a product or component, whose stock is the count of in-stock units (ERP-0295)'),
		scopeOrganizationId: z.string().nullable().describe('Scope of the balance: the warehouse\'s organization, or null for a shared global warehouse'),
	})
	.describe('A posted movement and the balance after it');

/** `data` of `GET /stock/project-options`. */
export const projectOptionSchema = z
	.object({
		id: docId('Project id'),
		code: z.string().describe('Project number'),
		title: z.string(),
		customerName: z.string(),
	})
	.describe('An active project a manual stock movement can name');

/** `data` of `POST /stock/balances/recompute`. */
export const recomputeResultSchema = z
	.object({
		written: z.number().int().describe('Balance rows written, or removed because their ledger total is zero'),
		removed: z.number().int().describe('Stale balance rows removed because the ledger has no entry for them'),
	})
	.describe('How many balance rows the recompute changed');
