import { parseRoleList } from '@ims-erp/common';
import { container } from 'tsyringe';
import type { TPurchaseOrderSelect } from '@drizzle/schemas/procurement.schema';
import { type AssertDoc, type DocFits, routeDoc } from '@http/openapi';
import { domainPlugin } from '@http/plugin';
import { created, ok, okPaginated } from '@http/response';
import { PURCHASE_ORDER_SERVICE_TOKEN } from '../constants/di';
import type { TLastPurchasePrice } from '../contracts/procurement.repository.interface';
import {
	purchaseOrderBodySchema,
	purchaseOrderCancelSchema,
	purchaseOrderCloseSchema,
	purchaseOrderDecisionSchema,
	lastPurchasePricesQuerySchema,
	purchaseOrderListQuerySchema,
} from '../contracts/purchase-order.contract';
import { lastPurchasePriceSchema, purchaseOrderDetailSchema, purchaseOrderViewSchema } from '../contracts/purchase-order-response.contract';
import { idParamSchema } from '../contracts/params.schema';
import type { TPurchaseOrderDetail } from '../services/purchase-order.service';

/** `/docs` must match what the purchase order service returns. */
export type TPurchaseOrderDocs = [
	AssertDoc<DocFits<TPurchaseOrderSelect, typeof purchaseOrderViewSchema>>,
	AssertDoc<DocFits<TPurchaseOrderDetail, typeof purchaseOrderDetailSchema>>,
	AssertDoc<DocFits<TLastPurchasePrice, typeof lastPurchasePriceSchema>>,
];

const NOT_FOUND = 'Purchase order not found (`procurement.purchaseOrderNotFound`)';
const SELF_APPROVAL =
	'The caller created the order; an own order must be decided by a colleague or the owner (`procurement.selfApproval`)';
/** The 422s of every route that saves the order body. */
const SAVE_REFUSED =
	'The supplier or its contact is missing, inactive or of another supplier (`procurement.supplierUnavailable`); a line names an item that does not exist or is inactive (`procurement.itemUnavailable`); a purchase request line is not approved, unknown or already on another live order (`procurement.prLineUnavailable`); the project does not exist (`procurement.order.projectInvalid`); or terms, payment terms or notes hold an unknown `{{placeholder}}` (`procurement.termPlaceholder`)';

/**
 * REST controller for purchase orders (`/purchase-orders`, ADR-0011 step
 * 4a). HTTP concerns only; `purchase_order:*` is enforced by the `erp` guard
 * and every holder of `purchase_order:read` sees every PO (company-wide).
 */
export class PurchaseOrderController {
	static plugin() {
		const service = container.resolve(PURCHASE_ORDER_SERVICE_TOKEN);
		const id = (params: unknown) => idParamSchema.parse(params).id;

		return domainPlugin({ name: 'procurement-purchase-orders', prefix: '/procurement/purchase-orders', tags: ['Procurement'], guards: 'erp' })
			.get('', async ({ query }) => okPaginated(await service.list(purchaseOrderListQuerySchema.parse(query))), {
				erp: { permission: ['purchase_order:read'] },
				detail: routeDoc({
					summary: 'List purchase orders',
					description:
						'One page of purchase orders, newest first. Orders are company-wide: every holder of the read permission sees all of them. Filter by status, supplier company or text.',
					permission: ['purchase_order:read'],
					query: purchaseOrderListQuerySchema,
					response: purchaseOrderViewSchema,
					paginated: true,
				}),
			})
			.get(
				'/last-prices',
				async ({ query }) => ok(await service.lastPurchasePrices(lastPurchasePricesQuerySchema.parse(query).productIds)),
				{
					// The creator already sees purchase prices on every PO; no extra cost permission.
					erp: { permission: ['purchase_order:create'] },
					detail: routeDoc({
						summary: 'Get the last purchase price of items',
						description:
							'For each requested item, the unit price on its newest purchase order that was approved or went further (sent, received, closed). Items never ordered are absent from the answer. The order form pre-fills the price and warns on a large difference.',
						permission: ['purchase_order:create'],
						query: lastPurchasePricesQuerySchema,
						response: lastPurchasePriceSchema.array(),
					}),
				},
			)
			.get('/:id', async ({ params }) => ok(await service.get(id(params))), {
				erp: { permission: ['purchase_order:read'] },
				detail: routeDoc({
					summary: 'Get a purchase order',
					description:
						'One purchase order with its lines (each with the purchase request it orders, if any), the derived tax base and the letterhead it prints with.',
					permission: ['purchase_order:read'],
					params: idParamSchema,
					response: purchaseOrderDetailSchema,
					errors: { 404: NOT_FOUND },
				}),
			})
			.post(
				'',
				async ({ body, erp, status }) =>
					status(201, created(await service.create(erp.session.user.id, purchaseOrderBodySchema.parse(body)))),
				{
					erp: { permission: ['purchase_order:create'] },
					detail: routeDoc({
						summary: 'Create a draft purchase order',
						description:
							'Creates a purchase order in status `draft` for an active supplier; it has no number yet (it is numbered on approval). Supplier and item data are snapshotted onto the order; the unit price defaults to the item purchase price. Subtotal, VAT and grand total are computed from the lines and the VAT mode. Lines that carry `purchaseRequestItemId` claim that approved purchase request line, which then counts as ordered.',
						permission: ['purchase_order:create'],
						body: purchaseOrderBodySchema,
						status: 201,
						response: purchaseOrderViewSchema,
						successDescription: 'The draft purchase order',
						errors: { 422: SAVE_REFUSED },
					}),
				},
			)
			.patch(
				'/:id',
				async ({ params, body }) => ok(await service.update(id(params), purchaseOrderBodySchema.parse(body))),
				{
					erp: { permission: ['purchase_order:update'] },
					detail: routeDoc({
						summary: 'Replace a draft purchase order',
						description:
							'Replaces the header and all lines of a draft order (a rejected order is a draft again), recomputing the snapshots and totals like a create. Request lines the order claimed before and no longer lists are released.',
						permission: ['purchase_order:update'],
						params: idParamSchema,
						body: purchaseOrderBodySchema,
						response: purchaseOrderViewSchema,
						errors: {
							404: NOT_FOUND,
							422: `The order is not a draft (\`procurement.poState.notDraft\`); or ${SAVE_REFUSED.charAt(0).toLowerCase()}${SAVE_REFUSED.slice(1)}`,
						},
					}),
				},
			)
			.post('/:id/submit', async ({ params, erp }) => ok(await service.submit(erp.session.user.id, id(params))), {
				erp: { permission: ['purchase_order:submit'] },
				detail: routeDoc({
					summary: 'Submit a purchase order for approval',
					description: '`draft → submitted`. Records who submitted and when, and clears the previous rejection reason.',
					permission: ['purchase_order:submit'],
					params: idParamSchema,
					response: purchaseOrderViewSchema,
					errors: { 404: NOT_FOUND, 422: 'The order is not a draft (`procurement.poState.notDraft`)' },
				}),
			})
			.post(
				'/:id/decision',
				async ({ params, body, erp }) =>
					ok(await service.decide(erp.session.user.id, id(params), purchaseOrderDecisionSchema.parse(body), parseRoleList(erp.member.role), erp.session.user.email, erp.organizationId)),
				{
					erp: { permission: ['purchase_order:approve'] },
					detail: routeDoc({
						summary: 'Approve or reject a purchase order',
						description:
							'`decision: approve` moves `submitted → approved`: the order is numbered `PO/<COMPANY>-<SUPPLIER>/<CAT>/<MMYY>/<SEQ>` from its order date and recorded in the document registry, all in one transaction (a failure leaves no gap in the numbering); an order bought for a project first checks the project budget. `decision: reject` moves `submitted → draft` and keeps the reason (required). One approval level; the creator may not decide their own order, except an owner, whose self-approval is allowed and audited.',
						permission: ['purchase_order:approve'],
						params: idParamSchema,
						body: purchaseOrderDecisionSchema,
						response: purchaseOrderViewSchema,
						errors: {
							403: SELF_APPROVAL,
							404: NOT_FOUND,
							409: 'The number allocated to the order is already used (`procurement.poCodeTaken`)',
							422: 'The order is not submitted (`procurement.poState.notSubmitted`); or approving would exceed a blocking project budget (`accounting.budgetExceeded`)',
						},
					}),
				},
			)
			.post(
				'/:id/cancel',
				async ({ params, body, erp }) =>
					ok(await service.cancel(erp.session.user.id, id(params), purchaseOrderCancelSchema.parse(body).reason)),
				{
					erp: { permission: ['purchase_order:cancel'] },
					detail: routeDoc({
						summary: 'Cancel a purchase order',
						description:
							'`draft`, `submitted`, `approved` or `sent` → `cancelled`, with a reason. Refused once anything was received. Releases the purchase request lines the order claimed (they can be ordered again) and voids the order in the document registry.',
						permission: ['purchase_order:cancel'],
						params: idParamSchema,
						body: purchaseOrderCancelSchema,
						response: purchaseOrderViewSchema,
						errors: {
							404: NOT_FOUND,
							422: 'Goods were already received (`procurement.poState.received`), or the order is in a status that cannot be cancelled (`procurement.poState.notCancellable`)',
						},
					}),
				},
			)
			.post(
				'/:id/close',
				async ({ params, body, erp }) =>
					ok(await service.close(erp.session.user.id, id(params), purchaseOrderCloseSchema.parse(body).reason)),
				{
					// B-32: the same people who may cancel an order may close a short delivery.
					erp: { permission: ['purchase_order:cancel'] },
					detail: routeDoc({
						summary: 'Close a short-delivered purchase order',
						description:
							'`partially_received → closed`, with a reason: the rest of the order is no longer expected, so it leaves the receivable orders. What was received stays billable and is what the project budget keeps committed. The order stays a live document in the registry. Final.',
						permission: ['purchase_order:cancel'],
						params: idParamSchema,
						body: purchaseOrderCloseSchema,
						response: purchaseOrderViewSchema,
						errors: { 404: NOT_FOUND, 422: 'The order is not partially received (`procurement.poState.notClosable`)' },
					}),
				},
			);
	}
}
