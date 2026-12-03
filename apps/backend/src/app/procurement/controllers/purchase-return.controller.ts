import { parseRoleList } from '@ims-erp/common';
import type { ErpContext } from '@authorization/elysia-auth';
import {
	type IPermissionResolver,
	PERMISSION_RESOLVER_TOKEN,
} from '@authorization/permission-resolver';
import { container } from 'tsyringe';
import type { TPurchaseReturnSelect } from '@drizzle/schemas/procurement.schema';
import { type AssertDoc, type DocFits, routeDoc } from '@http/openapi';
import { domainPlugin } from '@http/plugin';
import { created, ok, okPaginated } from '@http/response';
import { PURCHASE_RETURN_SERVICE_TOKEN } from '../constants/di';
import {
	purchaseReturnBodySchema,
	purchaseReturnCancelSchema,
	purchaseReturnDecisionSchema,
	purchaseReturnListQuerySchema,
	purchaseReturnShipSchema,
	returnableReceiptsQuerySchema,
} from '../contracts/purchase-return.contract';
import type { TPurchaseReturnRow } from '../contracts/purchase-return.repository.interface';
import {
	purchaseReturnDetailSchema,
	purchaseReturnRowSchema,
	purchaseReturnViewSchema,
	returnableReceiptSchema,
} from '../contracts/purchase-return-response.contract';
import { idParamSchema } from '../contracts/params.schema';
import type { TPurchaseReturnDetail, TReturnableReceipt } from '../services/purchase-return.service';

/** `/docs` must match what the purchase return service returns. */
export type TPurchaseReturnDocs = [
	AssertDoc<DocFits<TPurchaseReturnSelect, typeof purchaseReturnViewSchema>>,
	AssertDoc<DocFits<TPurchaseReturnRow, typeof purchaseReturnRowSchema>>,
	AssertDoc<DocFits<TPurchaseReturnDetail, typeof purchaseReturnDetailSchema>>,
	AssertDoc<DocFits<TReturnableReceipt, typeof returnableReceiptSchema>>,
];

const NOT_FOUND = 'Purchase return not found (`procurement.purchaseReturnNotFound`)';
const SELF_APPROVAL =
	'The caller created the return; an own return must be decided by a colleague or the owner (`procurement.returnSelfApproval`)';
/** The 422s of every route that builds a return from its body. */
const BUILD_REFUSED =
	'the goods receipt is unknown or its purchase order is not received or partially received (`procurement.returnReceipt`); the receipt has no warehouse (`procurement.warehouseRequired`) or its order no supplier (`procurement.supplierUnavailable`); a line is unknown, repeated, more than is still returnable, or names wrong serials (`procurement.returnLine.unknown`, `.duplicate`, `.over`, `.serials`); or a line has no item (`procurement.itemUnavailable`)';

/** Unit cost and totals are restricted to `product:read_cost` (owner, finance, purchasing). */
function withoutCost(detail: TPurchaseReturnDetail, canSeeCost: boolean): TPurchaseReturnDetail {
	if (canSeeCost) return detail;
	return {
		...detail,
		totalAmount: 0,
		items: detail.items.map((item) => ({ ...item, unitCost: 0, lineTotal: 0 })),
	};
}

/**
 * REST controller for purchase returns (`/purchase-returns`, ERP-0068).
 * HTTP concerns only; `purchase_return:*` is enforced by the `erp` guard and
 * every holder of `purchase_return:read` sees every return (company-wide).
 */
export class PurchaseReturnController {
	static plugin() {
		const service = container.resolve(PURCHASE_RETURN_SERVICE_TOKEN);
		const permissions = container.resolve<IPermissionResolver>(PERMISSION_RESOLVER_TOKEN);
		const canSeeCost = (erp: ErpContext) =>
			permissions.hasPermission(erp.organizationId, erp.member.role.split(',').map((role) => role.trim()), {
				product: ['read_cost'],
			});
		const id = (params: unknown) => idParamSchema.parse(params).id;

		return domainPlugin({ name: 'procurement-purchase-returns', prefix: '/procurement/purchase-returns', tags: ['Procurement'], guards: 'erp' })
			.get(
				'',
				async ({ query, erp }) => {
					const page = await service.list(purchaseReturnListQuerySchema.parse(query));
					if (await canSeeCost(erp)) return okPaginated(page);
					return okPaginated({ ...page, data: page.data.map((row) => ({ ...row, totalAmount: 0 })) });
				},
				{
					erp: { permission: ['purchase_return:read'] },
					detail: routeDoc({
						summary: 'List purchase returns',
						description:
							'One page of purchase returns, newest first, each with its goods receipt number, purchase order number and supplier. Returns are company-wide. `totalAmount` is 0 unless the caller also holds `product:read_cost`.',
						permission: ['purchase_return:read'],
						query: purchaseReturnListQuerySchema,
						response: purchaseReturnRowSchema,
						paginated: true,
					}),
				},
			)
			.get(
				'/returnable-receipts',
				async ({ query }) => ok(await service.returnableReceipts(returnableReceiptsQuerySchema.parse(query).search)),
				{
					erp: { permission: ['purchase_return:create'] },
					detail: routeDoc({
						summary: 'List goods receipts with returnable goods',
						description:
							'Recent goods receipts (the newest 30 matching `search`) of a received or partially received purchase order that still have goods to return, with the quantity and the serial numbers still returnable per line. This is the picker of the return form.',
						permission: ['purchase_return:create'],
						query: returnableReceiptsQuerySchema,
						response: returnableReceiptSchema.array(),
					}),
				},
			)
			.get('/:id', async ({ params, erp }) => ok(withoutCost(await service.get(id(params)), await canSeeCost(erp))), {
				erp: { permission: ['purchase_return:read'] },
				detail: routeDoc({
					summary: 'Get a purchase return',
					description:
						'One purchase return with its lines, warehouse and storage. Total, unit costs and line totals are returned as 0 unless the caller also holds `product:read_cost`.',
					permission: ['purchase_return:read'],
					params: idParamSchema,
					response: purchaseReturnDetailSchema,
					errors: { 404: NOT_FOUND },
				}),
			})
			.post(
				'',
				async ({ body, erp, status }) =>
					status(201, created(await service.create(erp.session.user.id, purchaseReturnBodySchema.parse(body)))),
				{
					erp: { permission: ['purchase_return:create'] },
					detail: routeDoc({
						summary: 'Create a draft purchase return',
						description:
							'Creates a purchase return in status `draft` from one goods receipt; it has no number yet (numbered on approval). A line never takes more than the receipt line minus what live returns already take, and a serialized line must name serial numbers of the receipt that are still in stock. Lines are valued at the receipt unit cost; the total is their sum. Nothing leaves the warehouse until the return is shipped.',
						permission: ['purchase_return:create'],
						body: purchaseReturnBodySchema,
						status: 201,
						response: purchaseReturnViewSchema,
						successDescription: 'The draft purchase return',
						errors: { 422: `Refused when ${BUILD_REFUSED}` },
					}),
				},
			)
			.patch('/:id', async ({ params, body }) => ok(await service.update(id(params), purchaseReturnBodySchema.parse(body))), {
				erp: { permission: ['purchase_return:update'] },
				detail: routeDoc({
					summary: 'Replace a draft purchase return',
					description:
						'Replaces the header and all lines of a draft return (a rejected return is a draft again), re-checking the quantities against the receipt like a create; the return being edited does not count against itself.',
					permission: ['purchase_return:update'],
					params: idParamSchema,
					body: purchaseReturnBodySchema,
					response: purchaseReturnViewSchema,
					errors: {
						404: NOT_FOUND,
						422: `The return is not a draft (\`procurement.returnState.notDraft\`), or ${BUILD_REFUSED}`,
					},
				}),
			})
			.post('/:id/submit', async ({ params, erp }) => ok(await service.submit(erp.session.user.id, id(params))), {
				erp: { permission: ['purchase_return:submit'] },
				detail: routeDoc({
					summary: 'Submit a purchase return for approval',
					description:
						'`draft → submitted`. Records who submitted and when, clears the previous rejection reason and notifies automations (`purchase_return.updated`).',
					permission: ['purchase_return:submit'],
					params: idParamSchema,
					response: purchaseReturnViewSchema,
					errors: { 404: NOT_FOUND, 422: 'The return is not a draft (`procurement.returnState.notDraft`)' },
				}),
			})
			.post(
				'/:id/decision',
				async ({ params, body, erp }) =>
					ok(await service.decide(erp.session.user.id, id(params), purchaseReturnDecisionSchema.parse(body), parseRoleList(erp.member.role), erp.session.user.email, erp.organizationId)),
				{
					erp: { permission: ['purchase_return:approve'] },
					detail: routeDoc({
						summary: 'Approve or reject a purchase return',
						description:
							'`decision: approve` moves `submitted → approved`: the return is numbered from its return date and recorded in the document registry in one transaction. `decision: reject` moves `submitted → draft` and keeps the reason (required). Both notify automations (`purchase_return.updated`). One approval level; the creator may not decide their own return, except an owner, whose self-approval is allowed and audited.',
						permission: ['purchase_return:approve'],
						params: idParamSchema,
						body: purchaseReturnDecisionSchema,
						response: purchaseReturnViewSchema,
						errors: {
							403: SELF_APPROVAL,
							404: NOT_FOUND,
							409: 'The number allocated to the return is already used (`procurement.returnCodeTaken`)',
							422: 'The return is not submitted (`procurement.returnState.notSubmitted`)',
						},
					}),
				},
			)
			.post(
				'/:id/ship',
				async ({ params, body, erp }) =>
					ok(
						await service.ship(
							{ userId: erp.session.user.id, organizationId: erp.organizationId },
							id(params),
							purchaseReturnShipSchema.parse(body ?? {}).shipDate,
						),
					),
				{
					erp: { permission: ['purchase_return:ship'] },
					detail: routeDoc({
						summary: 'Ship a purchase return',
						description:
							'`approved → shipped`: the goods leave the warehouse. In one transaction it posts a `return_out` stock movement per stock-tracked line, marks the returned serial units `returned`, takes the quantities off the purchase order lines (a received order goes back to `partially_received`, or `sent` when nothing stays received, so the replacement is received on a normal goods receipt) and posts the journal Dr GR/IR / Cr inventory at receipt cost. No credit note or refund is created. Notifies automations (`purchase_return.updated`). The body is optional: send `{}` or nothing to ship today.',
						permission: ['purchase_return:ship'],
						params: idParamSchema,
						body: purchaseReturnShipSchema,
						bodyOptional: true,
						response: purchaseReturnViewSchema,
						errors: {
							404: NOT_FOUND,
							422: 'The return is not approved or was shipped concurrently (`procurement.returnState.notApproved`); a line is more than the receipt line holds or a serial is no longer in stock (`procurement.returnLine.over`, `.notInStock`); the purchase order can no longer take the return (`procurement.returnReceipt`); the return has no warehouse (`procurement.warehouseRequired`); or a line has no item (`procurement.itemUnavailable`)',
						},
					}),
				},
			)
			.post(
				'/:id/cancel',
				async ({ params, body, erp }) =>
					ok(await service.cancel(erp.session.user.id, id(params), purchaseReturnCancelSchema.parse(body).reason)),
				{
					erp: { permission: ['purchase_return:cancel'] },
					detail: routeDoc({
						summary: 'Cancel a purchase return',
						description:
							'`draft`, `submitted` or `approved` → `cancelled`, with a reason; its quantities become returnable again. A return that was numbered (approved) is voided in the document registry. Notifies automations (`purchase_return.updated`).',
						permission: ['purchase_return:cancel'],
						params: idParamSchema,
						body: purchaseReturnCancelSchema,
						response: purchaseReturnViewSchema,
						errors: { 404: NOT_FOUND, 422: 'The return was shipped or is already cancelled (`procurement.returnState.notCancellable`)' },
					}),
				},
			);
	}
}
