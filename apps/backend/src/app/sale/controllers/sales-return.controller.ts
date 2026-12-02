import { parseRoleList } from '@ims-erp/common';
import type { ErpContext } from '@authorization/elysia-auth';
import {
	type IPermissionResolver,
	PERMISSION_RESOLVER_TOKEN,
} from '@authorization/permission-resolver';
import { container } from 'tsyringe';
import type { TReturnSelect } from '@drizzle/schemas/sale.schema';
import { type AssertDoc, type DocFits, routeDoc } from '@http/openapi';
import { domainPlugin } from '@http/plugin';
import { created, ok, okPaginated } from '@http/response';
import { SALES_RETURN_SERVICE_TOKEN } from '../constants/di';
import {
	returnableDeliveriesQuerySchema,
	salesReturnBodySchema,
	salesReturnCancelSchema,
	salesReturnDecisionSchema,
	salesReturnIdParamSchema,
	salesReturnListQuerySchema,
	salesReturnReceiveSchema,
} from '../contracts/sales-return.contract';
import type { TSalesReturnRow } from '../contracts/sales-return.repository.interface';
import {
	returnableDeliverySchema,
	salesReturnDetailSchema,
	salesReturnRowSchema,
	salesReturnSchema,
} from '../contracts/sales-return-response.contract';
import type { TReturnableDelivery, TSalesReturnDetail } from '../services/sales-return.service';

/** `/docs` must match what the sales return service returns. */
export type TSalesReturnDocs = [
	AssertDoc<DocFits<TReturnSelect, typeof salesReturnSchema>>,
	AssertDoc<DocFits<TSalesReturnRow, typeof salesReturnRowSchema>>,
	AssertDoc<DocFits<TSalesReturnDetail, typeof salesReturnDetailSchema>>,
	AssertDoc<DocFits<TReturnableDelivery, typeof returnableDeliverySchema>>,
];

const NOT_FOUND = 'Sales return not found (`sales.salesReturnNotFound`)';

/** Errors of a body that builds a return (create and replace-draft). */
const BUILD_ERRORS =
	'the delivery note is unknown or not shipped (`sales.returnDelivery`), there is no warehouse to receive the goods (`sales.returnWarehouseRequired`), or a line is unknown, not a stock item, repeated, over what is still returnable, or names wrong serial numbers (`sales.returnLine.*`)';

/** The delivery cost booked back into stock is restricted to `product:read_cost`. */
function withoutCost(detail: TSalesReturnDetail, canSeeCost: boolean): TSalesReturnDetail {
	if (canSeeCost) return detail;
	return { ...detail, items: detail.items.map((item) => ({ ...item, unitCost: 0 })) };
}

/**
 * REST controller for sales returns (`/sales-returns`, ERP-0065). HTTP
 * concerns only; `sales_return:*` is enforced by the `erp` guard and every
 * holder of `sales_return:read` sees every return (company-wide, like
 * delivery notes).
 */
export class SalesReturnController {
	static plugin() {
		const service = container.resolve(SALES_RETURN_SERVICE_TOKEN);
		const permissions = container.resolve<IPermissionResolver>(PERMISSION_RESOLVER_TOKEN);
		const canSeeCost = (erp: ErpContext) =>
			permissions.hasPermission(erp.organizationId, erp.member.role.split(',').map((role) => role.trim()), {
				product: ['read_cost'],
			});
		const id = (params: unknown) => salesReturnIdParamSchema.parse(params).id;

		return domainPlugin({ name: 'sales-returns', prefix: '/sales/returns', tags: ['Sales'], guards: 'erp' })
			.get('', async ({ query }) => okPaginated(await service.list(salesReturnListQuerySchema.parse(query))), {
				erp: { permission: ['sales_return:read'] },
				detail: routeDoc({
					summary: 'List sales returns',
					description:
						'One page of sales returns, each with its delivery note number, order number and customer. Returns are company-wide: every holder of `sales_return:read` sees every return.',
					permission: ['sales_return:read'],
					query: salesReturnListQuerySchema,
					response: salesReturnRowSchema,
					paginated: true,
				}),
			})
			.get(
				'/returnable-deliveries',
				async ({ query }) => ok(await service.returnableDeliveries(returnableDeliveriesQuerySchema.parse(query).search)),
				{
					erp: { permission: ['sales_return:create'] },
					detail: routeDoc({
						summary: 'List delivery notes goods can come back from',
						description:
							'Shipped or delivered delivery notes (up to 30 of each status) that still have a returnable stock-tracked line, newest delivery first. Each line shows the quantity still returnable (delivered minus what live returns already take) and, for serialized items, the serial numbers still with the customer. Feeds the return form.',
						permission: ['sales_return:create'],
						query: returnableDeliveriesQuerySchema,
						response: returnableDeliverySchema.array(),
					}),
				},
			)
			.get('/:id', async ({ params, erp }) => ok(withoutCost(await service.get(id(params)), await canSeeCost(erp))), {
				erp: { permission: ['sales_return:read'] },
				detail: routeDoc({
					summary: 'Get a sales return',
					description:
						'One sales return with its lines and the warehouse that receives the goods. The line `unitCost` (the delivery cost booked back into stock) is returned as 0 unless the caller holds `product:read_cost`.',
					permission: ['sales_return:read'],
					params: salesReturnIdParamSchema,
					response: salesReturnDetailSchema,
					errors: { 404: NOT_FOUND },
				}),
			})
			.post(
				'',
				async ({ body, erp, status }) =>
					status(201, created(await service.create(erp.session.user.id, salesReturnBodySchema.parse(body)))),
				{
					erp: { permission: ['sales_return:create'] },
					detail: routeDoc({
						summary: 'Create a draft sales return',
						description:
							'Creates a return in status `draft` from one shipped (or delivered) delivery note, for replacement: only stock-tracked lines, a line never takes more than the delivery line minus what live returns already take, and a serialized line names that line’s serial numbers. The total is computed from the lines at selling price. No number is minted until approval.',
						permission: ['sales_return:create'],
						body: salesReturnBodySchema,
						status: 201,
						response: salesReturnSchema,
						successDescription: 'The draft sales return',
						errors: { 422: `Refused by a business rule: ${BUILD_ERRORS}` },
					}),
				},
			)
			.patch('/:id', async ({ params, body }) => ok(await service.update(id(params), salesReturnBodySchema.parse(body))), {
				erp: { permission: ['sales_return:update'] },
				detail: routeDoc({
					summary: 'Replace a draft sales return',
					description:
						'Replaces the header and every line of a return that is still a `draft` (a rejected return is back in draft). The lines are checked against what live returns of the same delivery note already take, leaving this return out.',
					permission: ['sales_return:update'],
					params: salesReturnIdParamSchema,
					body: salesReturnBodySchema,
					response: salesReturnSchema,
					errors: {
						404: NOT_FOUND,
						422: `The return is not a draft (\`sales.returnState.notDraft\`), or ${BUILD_ERRORS}`,
					},
				}),
			})
			.post('/:id/submit', async ({ params, erp }) => ok(await service.submit(erp.session.user.id, id(params))), {
				erp: { permission: ['sales_return:submit'] },
				detail: routeDoc({
					summary: 'Submit a sales return for approval',
					description:
						'Moves a return `draft → submitted`, recording who submitted it and clearing any earlier rejection reason. Publishes `sales_return.updated` for the automation; a failure to publish never undoes the change.',
					permission: ['sales_return:submit'],
					params: salesReturnIdParamSchema,
					response: salesReturnSchema,
					errors: {
						404: NOT_FOUND,
						422: 'The return is not a draft (`sales.returnState.notDraft`)',
					},
				}),
			})
			.post(
				'/:id/decision',
				async ({ params, body, erp }) =>
					ok(await service.decide(erp.session.user.id, id(params), salesReturnDecisionSchema.parse(body), parseRoleList(erp.member.role), erp.session.user.email, erp.organizationId)),
				{
					erp: { permission: ['sales_return:approve'] },
					detail: routeDoc({
						summary: 'Approve or reject a sales return',
						description:
							'One-level approval of a `submitted` return. Approving numbers it (`RTJ`), moves it to `approved` and registers it as a document, all in one transaction; rejecting sends it back to `draft` with the reason. Separation of duties: the creator may not decide their own return, except the owner role, whose self-approval is audited.',
						permission: ['sales_return:approve'],
						params: salesReturnIdParamSchema,
						body: salesReturnDecisionSchema,
						response: salesReturnSchema,
						errors: {
							403: 'The caller created this return and is not the owner (`sales.returnSelfApproval`)',
							404: NOT_FOUND,
							409: 'The number minted for the approval was taken meanwhile; retry (`sales.returnCodeTaken`)',
							422: 'The return is not `submitted` (`sales.returnState.notSubmitted`)',
						},
					}),
				},
			)
			.post(
				'/:id/receive',
				async ({ params, body, erp }) =>
					ok(
						await service.receive(
							{ userId: erp.session.user.id, organizationId: erp.organizationId },
							id(params),
							salesReturnReceiveSchema.parse(body),
						),
					),
				{
					erp: { permission: ['sales_return:receive'] },
					detail: routeDoc({
						summary: 'Receive the goods of a sales return',
						description:
							'Moves an `approved` return to `received` in one unit of work. Per line the caller gives a condition (`good` or `damaged`) and optionally the storage: a `return_in` movement books the goods back at the delivery cost (damaged ones as damaged stock), serialized units come back `in_stock` or `damaged`, the delivered quantity is released on the order lines so the order re-opens for the replacement, and the cost of goods sold is credited back to the ledger. The replacement leaves on a normal delivery note; no credit memo is created.',
						permission: ['sales_return:receive'],
						params: salesReturnIdParamSchema,
						body: salesReturnReceiveSchema,
						response: salesReturnSchema,
						errors: {
							404: NOT_FOUND,
							422: 'The return is not `approved`, also when it was received meanwhile (`sales.returnState.notApproved`); `lines` is not exactly one entry per return line (`sales.returnReceive.lines`) or a storage is not the warehouse’s (`sales.returnReceive.bin`); a line is over its delivery line or a serial is no longer sold (`sales.returnLine.*`); or the return has no warehouse (`sales.returnWarehouseRequired`)',
						},
					}),
				},
			)
			.post(
				'/:id/cancel',
				async ({ params, body, erp }) =>
					ok(await service.cancel(erp.session.user.id, id(params), salesReturnCancelSchema.parse(body).reason)),
				{
					erp: { permission: ['sales_return:cancel'] },
					detail: routeDoc({
						summary: 'Cancel a sales return',
						description:
							'Cancels a return that was not received (`draft`, `submitted` or `approved`) with a reason. An approved return’s registry document is voided.',
						permission: ['sales_return:cancel'],
						params: salesReturnIdParamSchema,
						body: salesReturnCancelSchema,
						response: salesReturnSchema,
						errors: {
							404: NOT_FOUND,
							422: 'The return is already received or cancelled (`sales.returnState.notCancellable`)',
						},
					}),
				},
			);
	}
}
