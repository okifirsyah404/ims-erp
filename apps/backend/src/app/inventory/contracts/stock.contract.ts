import { z } from 'zod';
import { MOVEMENT_TYPES } from '@drizzle/schemas/inventory.schema';
import { inventoryPaginationSchema } from './pagination.contract';
import { booleanQuerySchema } from './pagination.contract';

/**
 * Request schemas for the stock ledger, balances, and receipts/issues.
 *
 * @remarks
 * Parsed at the controller boundary. **Nothing here accepts an
 * `organizationId`**: the ledger's tenant is the caller's, resolved by
 * `erpGuard` and passed by the controller from `ctx.erp`. A body field would
 * be a client-supplied authorization claim.
 */

/**
 * A positive quantity, serialized to the column's `numeric(18,3)` scale.
 *
 * @remarks
 * `.positive()` is the important half: movements carry an unsigned quantity and
 * derive direction from their type, so a negative number here would be an
 * attempt to smuggle direction past {@link isOutbound}.
 */
export const quantitySchema = z.coerce
	.number()
	.positive()
	.transform((value) => value.toFixed(3));

/**
 * Tri-state scope filter shared by the ledger and balance lists.
 *
 * @remarks
 * A query string cannot express JSON `null`, so the literal `'global'` selects
 * the shared rows (`organization_id IS NULL`). Any other value is an exact
 * organization id, and is only honoured for an application admin — a tenant
 * caller is pinned to its own scope in the controller.
 */
const scopeQuerySchema = z
	.union([z.literal('global'), z.string().min(1)])
	.optional()
	.describe('Balance scope: `global` for the shared (global warehouse) rows, or an organization id. Only an application admin may widen or change it; a tenant caller is pinned to its own organization');

/**
 * Optional ISO-8601 timestamp bound.
 *
 * @remarks
 * `bigint` timestamps are compared as `Date`s, so the string is converted here
 * rather than in the repository.
 */
const dateQuerySchema = z.iso.datetime({ offset: true }).optional().describe('ISO 8601 timestamp with offset');

/** Query parameters of the movement list as a caller sends them (before the transform below; what `/docs` publishes). */
export const movementListQueryObject = inventoryPaginationSchema.extend({
	scope: scopeQuerySchema,
	warehouseId: z.uuid().optional().describe('Only movements of this warehouse'),
	productId: z.uuid().optional().describe('Only movements of this product'),
	movementType: z.enum(MOVEMENT_TYPES).optional().describe('Only this movement type'),
	status: z.enum(['draft', 'posted', 'reversed']).optional().describe('Only this posting state'),
	occurredFrom: dateQuerySchema.describe('Only movements that occurred at or after this time'),
	occurredTo: dateQuerySchema.describe('Only movements that occurred at or before this time'),
	referenceType: z.string().min(1).optional().describe('Only movements referring to this kind of record, e.g. `project`, `borrowing`'),
	sort: z
		.enum(['code', 'movementType', 'quantity', 'unitCost', 'status', 'occurredAt', 'createdAt'])
		.default('createdAt')
		.describe('Sort column'),
	order: z.enum(['asc', 'desc']).default('desc').describe('Sort direction'),
});

/** List filter for the movement ledger. */
export const movementListQuerySchema = movementListQueryObject
	.transform((query) => ({
		...query,
		/**
		 * Normalizes the tri-state scope for the repository.
		 *
		 * @remarks
		 * `'global'` becomes `null`, an absent value stays `undefined` (all
		 * scopes). Keeping the wire format a string means `GET` and `POST` agree
		 * on what a scope is.
		 */
		scopeOrganizationId:
			query.scope === undefined
				? undefined
				: query.scope === 'global'
					? null
					: query.scope,
		occurredFrom: query.occurredFrom
			? new Date(query.occurredFrom)
			: undefined,
		occurredTo: query.occurredTo ? new Date(query.occurredTo) : undefined,
	}));

/** Query parameters of the balance list as a caller sends them (before the transform below; what `/docs` publishes). */
export const balanceListQueryObject = inventoryPaginationSchema.extend({
	scope: scopeQuerySchema,
	warehouseId: z.uuid().optional().describe('Only balances of this warehouse'),
	materialId: z.uuid().optional().describe('Only balances of this material'),
	search: z.string().trim().max(100).optional().describe('Only balances of materials whose SKU or name matches (blank = no filter)'),
	binId: z.uuid().optional().describe('Only balances of this storage'),
	inStockOnly: booleanQuerySchema.optional().describe('`true` hides balances with nothing on hand'),
	sort: z
		.enum(['quantityOnHand', 'quantityReserved', 'quantityAvailable', 'quantityDamaged', 'averageCost', 'totalValue', 'lastMovementAt', 'createdAt', 'updatedAt'])
		.default('createdAt')
		.describe('Sort column'),
	order: z.enum(['asc', 'desc']).default('desc').describe('Sort direction'),
});

/** List filter for balances. */
export const balanceListQuerySchema = balanceListQueryObject
	.transform((query) => ({
		...query,
		scopeOrganizationId:
			query.scope === undefined
				? undefined
				: query.scope === 'global'
					? null
					: query.scope,
	}));

/**
 * Body for a receipt (stock entering a warehouse).
 *
 * @remarks
 * A receipt deliberately has **no** `organizationId` and no derived scope: the
 * warehouse decides which balance is affected (see the scope rule on
 * `StockService`), so posting into a global warehouse by any tenant updates the
 * one shared balance.
 */
export const receiptSchema = z.object({
	warehouseId: z.uuid().describe("Warehouse the stock goes into or out of; it must be linked to the caller's organization (application admins are exempt)"),
	binId: z.uuid().nullable().optional().describe('Storage inside the warehouse'),
	itemType: z.enum(['product', 'component', 'material']).describe('Catalog of `itemId` (ADR-0036, ERP-0320)'),
	itemId: z.uuid().describe('Catalog item moved (a product, component or material)'),
	quantity: quantitySchema.describe('Quantity moved, greater than 0 (a whole number for a serialized product)'),
	occurredAt: z.iso.datetime({ offset: true }).optional().describe('When it happened; defaults to now'),
	referenceType: z.string().max(64).nullable().optional().describe('Kind of record the movement refers to (replaced by `project` when `projectId` is set)'),
	referenceId: z.string().max(64).nullable().optional().describe('Id of the record the movement refers to (replaced by the project id when `projectId` is set)'),
	notes: z.string().max(2000).nullable().optional(),
	/**
	 * B-29: the project the stock is for (logical reference to
	 * project.projects.id). Recorded as `reference_type = 'project'`; a posted
	 * issue counts as the project's material cost.
	 */
	projectId: z.uuid().nullable().optional(),
	/**
	 * B-29: one serial number per unit for a serialized product (the quantity
	 * must then be a whole number equal to the count). An issue takes
	 * `in_stock` units of this warehouse out; a receipt brings `issued` units
	 * back or registers new ones.
	 */
	serialNumbers: z.array(z.string().trim().min(1).max(100)).max(500).optional(),
});

/** Body for an issue (stock leaving a warehouse). */
export const issueSchema = receiptSchema;

/** Body for the balance recompute repair operation. */
export const recomputeSchema = z.object({
	/**
	 * Which balance scope to rebuild.
	 *
	 * @remarks
	 * `'global'` rebuilds the shared scope; a uuid rebuilds one tenant's. Absent
	 * means "the caller's organization", which the controller supplies — an
	 * application admin must be explicit so a typo cannot rebuild everything.
	 */
	scope: z.union([z.literal('global'), z.uuid()]).optional(),
});

/** Request types inferred from the schemas above. */
export type TReceiptRequest = z.infer<typeof receiptSchema>;
export type TIssueRequest = z.infer<typeof issueSchema>;
export type TRecomputeRequest = z.infer<typeof recomputeSchema>;
export type TMovementListQuery = z.infer<typeof movementListQuerySchema>;
export type TBalanceListQuery = z.infer<typeof balanceListQuerySchema>;
