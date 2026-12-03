import { parseRoleList } from '@ims-erp/common';
import { container } from 'tsyringe';
import type { ErpContext } from '@authorization/elysia-auth';
import type { TPurchaseRequestSelect } from '@drizzle/schemas/procurement.schema';
import { type AssertDoc, type DocFits, routeDoc } from '@http/openapi';
import { domainPlugin } from '@http/plugin';
import { created, ok, okPaginated } from '@http/response';
import { PURCHASE_REQUEST_SERVICE_TOKEN } from '../constants/di';
import type { TOpenRequestLine } from '../contracts/procurement.repository.interface';
import {
	openLinesQuerySchema,
	purchaseRequestBodySchema,
	purchaseRequestCancelSchema,
	purchaseRequestListQuerySchema,
	requestableItemsQuerySchema,
} from '../contracts/purchase-request.contract';
import {
	openRequestLineSchema,
	purchaseRequestDetailSchema,
	purchaseRequestViewSchema,
	requestableItemSchema,
} from '../contracts/purchase-request-response.contract';
import { idParamSchema } from '../contracts/params.schema';
import type { TPurchaseRequestDetail, TRequestableItem } from '../services/purchase-request.service';

/** `/docs` must match what the purchase request service returns. */
export type TPurchaseRequestDocs = [
	AssertDoc<DocFits<TPurchaseRequestSelect, typeof purchaseRequestViewSchema>>,
	AssertDoc<DocFits<TPurchaseRequestDetail, typeof purchaseRequestDetailSchema>>,
	AssertDoc<DocFits<TRequestableItem, typeof requestableItemSchema>>,
	AssertDoc<DocFits<TOpenRequestLine, typeof openRequestLineSchema>>,
];

const NOT_FOUND = 'Purchase request not found (`procurement.purchaseRequestNotFound`)';
const NOT_OWNER = 'The caller is not the requester (`procurement.prNotOwner`)';
const SELF_APPROVAL =
	'The caller is the requester; an own request must be decided by a colleague or the owner (`procurement.prSelfApproval`)';

/**
 * REST controller for purchase requests (`/purchase-requests`, M05). HTTP
 * concerns only; `purchase_request:*` is enforced by the `erp` guard, every
 * holder of `purchase_request:read` sees every request (company-wide), and the
 * service checks the requester for edits, submits and cancels.
 */
export class PurchaseRequestController {
	static plugin() {
		const service = container.resolve(PURCHASE_REQUEST_SERVICE_TOKEN);
		const id = (params: unknown) => idParamSchema.parse(params).id;
		const actor = (erp: ErpContext) => ({
			userId: erp.session.user.id,
			name: erp.session.user.name ?? null,
			organizationId: erp.organizationId,
		});

		return domainPlugin({ name: 'procurement-purchase-requests', prefix: '/procurement/purchase-requests', tags: ['Procurement'], guards: 'erp' })
			.get(
				'',
				async ({ query, erp }) => okPaginated(await service.list(purchaseRequestListQuerySchema.parse(query), erp.session.user.id)),
				{
					erp: { permission: ['purchase_request:read'] },
					detail: routeDoc({
						summary: 'List purchase requests',
						description:
							'One page of purchase requests, newest first. Requests are company-wide: every holder of the read permission sees all of them. Filter by status or text, or pass `mine=true` for the caller’s own requests only.',
						permission: ['purchase_request:read'],
						query: purchaseRequestListQuerySchema,
						response: purchaseRequestViewSchema,
						paginated: true,
					}),
				},
			)
			.get('/items', async ({ query }) => ok(await service.searchItems(requestableItemsQuerySchema.parse(query).search)), {
				erp: { permission: ['purchase_request:create'] },
				detail: routeDoc({
					summary: 'Search items to request',
					description:
						'Active items of the product master a requester may ask for, found by SKU or name (at most 20). Requesters such as technicians hold no product permission, so the request form searches here and sees only SKU, name, unit, specification and purchase price.',
					permission: ['purchase_request:create'],
					query: requestableItemsQuerySchema,
					response: requestableItemSchema.array(),
				}),
			})
			.get('/open-lines', async ({ query }) => ok(await service.openLines(openLinesQuerySchema.parse(query))), {
				erp: { permission: ['purchase_request:read', 'purchase_order:create'] },
				detail: routeDoc({
					summary: 'List open purchase request lines',
					description:
						'Lines of approved purchase requests that no live purchase order orders yet, with their request. This is the picker of the purchase order form: pass a line’s `id` as `purchaseRequestItemId` on a purchase order line to order it.',
					permission: ['purchase_request:read', 'purchase_order:create'],
					query: openLinesQuerySchema,
					response: openRequestLineSchema.array(),
				}),
			})
			.get('/:id', async ({ params }) => ok(await service.get(id(params))), {
				erp: { permission: ['purchase_request:read'] },
				detail: routeDoc({
					summary: 'Get a purchase request',
					description:
						'One purchase request with its lines; each line shows the live purchase order that orders it, if any.',
					permission: ['purchase_request:read'],
					params: idParamSchema,
					response: purchaseRequestDetailSchema,
					errors: { 404: NOT_FOUND },
				}),
			})
			.post(
				'',
				async ({ body, erp, status }) => status(201, created(await service.create(actor(erp), purchaseRequestBodySchema.parse(body)))),
				{
					erp: { permission: ['purchase_request:create'] },
					detail: routeDoc({
						summary: 'Create a draft purchase request',
						description:
							'Creates a purchase request in status `draft` for the caller as requester; it has no number yet. A line is an item of the product master (name, unit, SKU and price are snapshotted) or free text with a name and unit, which purchasing maps to an item when ordering. The estimated total is the sum of the line estimates.',
						permission: ['purchase_request:create'],
						body: purchaseRequestBodySchema,
						status: 201,
						response: purchaseRequestViewSchema,
						successDescription: 'The draft purchase request',
						errors: { 422: 'A line names an item that does not exist or is inactive (`procurement.itemUnavailable`)' },
					}),
				},
			)
			.patch(
				'/:id',
				async ({ params, body, erp }) => ok(await service.update(erp.session.user.id, id(params), purchaseRequestBodySchema.parse(body))),
				{
					erp: { permission: ['purchase_request:create'] },
					detail: routeDoc({
						summary: 'Replace a draft purchase request',
						description:
							'Replaces the header and all lines of the requester’s own draft. Only the requester may edit, and only while the request is a `draft` (a rejected request is a draft again).',
						permission: ['purchase_request:create'],
						params: idParamSchema,
						body: purchaseRequestBodySchema,
						response: purchaseRequestViewSchema,
						errors: {
							403: NOT_OWNER,
							404: NOT_FOUND,
							422: 'The request is not a draft (`procurement.prState.notDraft`), or a line names an item that does not exist or is inactive (`procurement.itemUnavailable`)',
						},
					}),
				},
			)
			.post('/:id/submit', async ({ params, erp }) => ok(await service.submit(erp.session.user.id, id(params))), {
				erp: { permission: ['purchase_request:submit'] },
				detail: routeDoc({
					summary: 'Submit a purchase request',
					description:
						'`draft → submitted`, for approval. Only the requester may submit. The request is numbered on the first submit and keeps its number when a rejected request is submitted again; the number and the status change commit together. Clears the previous rejection reason.',
					permission: ['purchase_request:submit'],
					params: idParamSchema,
					response: purchaseRequestViewSchema,
					errors: {
						403: NOT_OWNER,
						404: NOT_FOUND,
						409: 'The number allocated to the request is already used (`procurement.prCodeTaken`)',
						422: 'The request is not a draft (`procurement.prState.notDraft`)',
					},
				}),
			})
			.post('/:id/approve', async ({ params, erp }) => ok(await service.approve(erp.session.user.id, id(params), parseRoleList(erp.member.role), erp.session.user.email, erp.organizationId)), {
				erp: { permission: ['purchase_request:approve'] },
				detail: routeDoc({
					summary: 'Approve a purchase request',
					description:
						'`submitted → approved`; its lines become available to order on a purchase order. One approval level. The requester may not approve their own request, except an owner, whose self-approval is allowed and audited in the same transaction.',
					permission: ['purchase_request:approve'],
					params: idParamSchema,
					response: purchaseRequestViewSchema,
					errors: {
						403: SELF_APPROVAL,
						404: NOT_FOUND,
						422: 'The request is not submitted (`procurement.prState.notSubmitted`)',
					},
				}),
			})
			.post(
				'/:id/reject',
				async ({ params, body, erp }) =>
					ok(await service.reject(erp.session.user.id, id(params), purchaseRequestCancelSchema.parse(body).reason, parseRoleList(erp.member.role))),
				{
					erp: { permission: ['purchase_request:reject'] },
					detail: routeDoc({
						summary: 'Reject a purchase request',
						description:
							'`submitted → draft`, keeping the reason in `rejectionReason` so the requester can revise and submit again; the number allocated on the first submit is kept. Same rule as approving: the requester may not reject their own request, except an owner.',
						permission: ['purchase_request:reject'],
						params: idParamSchema,
						body: purchaseRequestCancelSchema,
						response: purchaseRequestViewSchema,
						errors: {
							403: SELF_APPROVAL,
							404: NOT_FOUND,
							422: 'The request is not submitted (`procurement.prState.notSubmitted`)',
						},
					}),
				},
			)
			.post(
				'/:id/cancel',
				async ({ params, body, erp }) =>
					ok(await service.cancel(erp.session.user.id, id(params), purchaseRequestCancelSchema.parse(body).reason)),
				{
					erp: { permission: ['purchase_request:create'] },
					detail: routeDoc({
						summary: 'Cancel a purchase request',
						description:
							'`draft`, `submitted` or `approved` → `cancelled`, with a reason. Only the requester may cancel, and only while no line is on a live purchase order.',
						permission: ['purchase_request:create'],
						params: idParamSchema,
						body: purchaseRequestCancelSchema,
						response: purchaseRequestViewSchema,
						errors: {
							403: NOT_OWNER,
							404: NOT_FOUND,
							422: 'The request is already ordered, cancelled, or otherwise not cancellable (`procurement.prState.notCancellable`)',
						},
					}),
				},
			);
	}
}
