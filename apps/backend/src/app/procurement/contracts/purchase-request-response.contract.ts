import { z } from 'zod';
import { PURCHASE_ORDER_STATUSES, PURCHASE_REQUEST_STATUSES } from '@drizzle/schemas/procurement.schema';
import { docDate, docId, docMoney, docTimestamp, docUserId } from '@http/openapi-fields';

/**
 * Response bodies of the purchase request routes as `/docs` publishes them.
 *
 * @remarks
 * They describe what the service returns (a drizzle row, JSON-encoded: dates
 * as ISO strings). The controller checks each against the service's return
 * type with `AssertDoc<DocFits<…>>`. Nothing here validates a response.
 */

/** A `numeric(18,3)` quantity: a decimal string with three decimals, e.g. `2.000`. */
export const docQuantity = (description?: string) =>
	z.string().describe(description ?? 'Quantity as a decimal string with three decimals, e.g. `2.000`');

/** `data` of the list, create, update and workflow routes: a purchase request header row. */
export const purchaseRequestViewSchema = z
	.object({
		id: docId('Purchase request id'),
		code: z.string().nullable().describe('Number (`0001/PR/IMS/XI/26`), allocated on the first submit; null while it was never submitted'),
		organizationId: z.string().nullable().describe('Organization the requester was acting in (information only; requests are company-wide)'),
		requestedBy: docUserId('The requester').nullable(),
		requestedByName: z.string().nullable().describe('Requester name kept on the request for display'),
		subject: z.string().describe('What is being requested'),
		justification: z.string().nullable().describe('Why it is needed'),
		projectName: z.string().nullable().describe('Free-text project the goods are for'),
		requestDate: docDate('Date of the request'),
		neededBy: docDate('Date the goods are needed by').nullable(),
		status: z
			.enum(PURCHASE_REQUEST_STATUSES)
			.describe('`draft → submitted → approved → ordered` (derived from purchase orders claiming its lines); `cancelled` is final'),
		estimatedTotal: docMoney('Sum of the line estimates, in minor units'),
		currencyCode: z.string().describe('Always `IDR`'),
		rejectionReason: z.string().nullable().describe('Why the last submission was rejected; the request is back in `draft`'),
		submittedAt: docTimestamp().nullable(),
		approvedBy: docUserId('Approver').nullable(),
		approvedAt: docTimestamp().nullable(),
		cancelledBy: docUserId().nullable(),
		cancelledAt: docTimestamp().nullable(),
		cancelledReason: z.string().nullable(),
		createdAt: docTimestamp(),
		updatedAt: docTimestamp(),
		deletedAt: docTimestamp('Set when the request is soft-deleted').nullable(),
	})
	.describe('A purchase request')
	.meta({ id: 'ProcurementPurchaseRequest' });

/** One line of a purchase request (a row of `procurement.purchase_request_items`). */
const purchaseRequestItemShape = {
	id: docId('Line id'),
	purchaseRequestId: docId('Owning purchase request'),
	productId: docId('Item of the product master; null for a free-text line').nullable(),
	itemType: z.string().nullable().describe('Catalog item type (`product`, `component`, `material`; ADR-0036, backfilled from `productId`); null for a line without a catalog item'),
	itemId: z.string().nullable().describe('Catalog item id of `itemType` (same id as `productId` until the cut-over); null for a line without a catalog item'),
	sku: z.string().nullable().describe('SKU snapshot; null for a free-text line'),
	name: z.string().describe('Item name (snapshot) or the typed free text'),
	specification: z.string().nullable(),
	unit: z.string().describe('Unit label'),
	quantity: docQuantity(),
	estimatedUnitPrice: docMoney('Estimated unit price in minor units'),
	estimatedTotal: docMoney('Estimated line total in minor units'),
	notes: z.string().nullable(),
	sortOrder: z.number().int().describe('Position of the line'),
	createdAt: docTimestamp(),
	updatedAt: docTimestamp(),
	deletedAt: docTimestamp().nullable(),
};

/** `data` of `GET /procurement/purchase-requests/:id`: the request with its lines. */
export const purchaseRequestDetailSchema = purchaseRequestViewSchema
	.extend({
		lines: z
			.array(
				z
					.object({
						...purchaseRequestItemShape,
						purchaseOrderId: docId('The live purchase order ordering this line').nullable(),
						purchaseOrderCode: z.string().nullable().describe('Number of that purchase order'),
						purchaseOrderStatus: z.enum(PURCHASE_ORDER_STATUSES).nullable().describe('Status of that purchase order'),
					})
					.meta({ id: 'ProcurementPurchaseRequestDetailLine' }),
			)
			.describe('Lines in order, each with the purchase order that orders it, if any'),
	})
	.describe('A purchase request with its lines')
	.meta({ id: 'ProcurementPurchaseRequestDetail' });

/** `data` of `GET /procurement/purchase-requests/items`: an item a requester may ask for. */
export const requestableItemSchema = z
	.object({
		id: docId('Catalog item id'),
		itemType: z.enum(['product', 'component', 'material']).describe('Catalog of the item (send it back as the line `itemType`)'),
		sku: z.string(),
		name: z.string(),
		unitLabel: z.string().describe('Unit label'),
		specification: z.string().nullable(),
		purchasePrice: docMoney('Current purchase price in minor units'),
	})
	.describe('An active product, component or material, reduced to what the request form needs');

/** `data` of `GET /procurement/purchase-requests/open-lines`: an approved line not yet on a live PO. */
export const openRequestLineSchema = z
	.object({
		...purchaseRequestItemShape,
		purchaseRequestCode: z.string().nullable().describe('Number of the request'),
		purchaseRequestSubject: z.string().describe('Subject of the request'),
		projectName: z.string().nullable(),
		neededBy: docDate('Date the goods are needed by').nullable(),
		requestedByName: z.string().nullable(),
	})
	.describe('An approved purchase request line that no live purchase order orders yet, with its request')
	.meta({ id: 'ProcurementOpenRequestLine' });
