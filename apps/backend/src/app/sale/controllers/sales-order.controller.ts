import type { ErpContext } from '@authorization/elysia-auth';
import {
	type IPermissionResolver,
	PERMISSION_RESOLVER_TOKEN,
} from '@authorization/permission-resolver';
import type { ErpPermissionRequest } from '@ims-erp/common';
import { container } from 'tsyringe';
import type { TOrderSelect } from '@drizzle/schemas/sale.schema';
import { type AssertDoc, type DocFits, routeDoc } from '@http/openapi';
import { domainPlugin } from '@http/plugin';
import { created, ok, okPaginated } from '@http/response';
import { SALES_ORDER_SERVICE_TOKEN } from '../constants/di';
import {
	cancelSalesOrderSchema,
	createSalesOrderSchema,
	salesOrderIdParamSchema,
	salesOrderListQuerySchema,
} from '../contracts/sales-order.contract';
import { salesOrderCreatedSchema, salesOrderDetailSchema, salesOrderSchema } from '../contracts/sales-order-response.contract';
import type { TSalesOrderContext, TSalesOrderCreated, TSalesOrderDetail } from '../services/sales-order.service';

/** `/docs` must match what the sales order service returns. */
export type TSalesOrderDocs = [
	AssertDoc<DocFits<TOrderSelect, typeof salesOrderSchema>>,
	AssertDoc<DocFits<TSalesOrderDetail, typeof salesOrderDetailSchema>>,
	AssertDoc<DocFits<TSalesOrderCreated, typeof salesOrderCreatedSchema>>,
];

/** An order the caller cannot see answers 404, like one that does not exist. */
const NOT_FOUND = 'Sales order not found, or not visible to the caller (`sales.orderNotFound`)';

/**
 * REST controller for sales orders (`/sales/orders`, ADR-0011 step 3d).
 *
 * @remarks
 * HTTP concerns only. Visibility flags come from the same dynamic
 * permission resolver the `erp` guard uses.
 */
export class SalesOrderController {
	static plugin() {
		const service = container.resolve(SALES_ORDER_SERVICE_TOKEN);
		const permissions = container.resolve<IPermissionResolver>(PERMISSION_RESOLVER_TOKEN);

		const context = async (erp: ErpContext): Promise<TSalesOrderContext> => {
			const roles = erp.member.role.split(',').map((role) => role.trim());
			const can = (request: ErpPermissionRequest) => permissions.hasPermission(erp.organizationId, roles, request);
			const [approve, exportAll, invoices, quotationApprove, quotationExport] = await Promise.all([
				can({ sales_order: ['approve'] }),
				can({ sales_order: ['export'] }),
				can({ invoice: ['read'] }),
				can({ quotation: ['approve'] }),
				can({ quotation: ['export'] }),
			]);
			return {
				actorUserId: erp.session.user.id,
				canViewAll: approve || exportAll || invoices,
				canUseAnyQuotation: quotationApprove || quotationExport,
				organizationId: erp.organizationId,
			};
		};
		const id = (params: unknown) => salesOrderIdParamSchema.parse(params).id;

		return domainPlugin({ name: 'sales-orders', prefix: '/sales/orders', tags: ['Sales'], guards: 'erp' })
			.get(
				'',
				async ({ query, erp }) =>
					okPaginated(await service.list(await context(erp), salesOrderListQuerySchema.parse(query))),
				{
					erp: { permission: ['sales_order:read'] },
					detail: routeDoc({
						summary: 'List sales orders',
						description:
							'One page of sales orders, newest first. Holders of `sales_order:approve`, `sales_order:export` or `invoice:read` (sales manager, owner, auditor, billing staff) see every order; everyone else sees only the orders of their own quotations.',
						permission: ['sales_order:read'],
						query: salesOrderListQuerySchema,
						response: salesOrderSchema,
						paginated: true,
					}),
				},
			)
			.get('/:id', async ({ params, erp }) => ok(await service.get(await context(erp), id(params))), {
				erp: { permission: ['sales_order:read'] },
				detail: routeDoc({
					summary: 'Get a sales order',
					description:
						'One sales order with its lines (including the quantity already allocated to delivery notes and each line’s fulfilment status), its status history, the salesperson and the project it belongs to (`project`: id, code, stage, kind). Visibility follows the list rules; an order the caller may not see answers 404.',
					permission: ['sales_order:read'],
					params: salesOrderIdParamSchema,
					response: salesOrderDetailSchema,
					errors: { 404: NOT_FOUND },
				}),
			})
			.post(
				'',
				async ({ body, erp, status }) =>
					status(201, created(await service.create(await context(erp), createSalesOrderSchema.parse(body)))),
				{
					erp: { permission: ['sales_order:create'] },
					detail: routeDoc({
						summary: 'Create a sales order from a quotation',
						description:
							'Turns an `approved` or `sent` quotation into a `confirmed` sales order: it copies the customer snapshot, lines, amounts and project kind, and the quotation becomes "Deal" (`won`) in the same transaction. BE-3-6: in the same transaction the order creates its project (numbered, stage `preparation`, the kind of the SPH, the order total as contract value, the lead owner as person in charge when they may lead projects, else none), or, when the SPH names an existing project (`projectId`), joins it and adds its total to the contract value. A failed order leaves no project. The response carries `project` and `projectCreated`. The order number and its registry entry commit together. The caller must own the quotation unless they hold `quotation:approve` or `quotation:export`. No journals are posted here.',
						permission: ['sales_order:create'],
						body: createSalesOrderSchema,
						status: 201,
						response: salesOrderCreatedSchema,
						successDescription: 'The confirmed sales order with the project it created or joined',
						errors: {
							404: 'The quotation does not exist or is not the caller’s (`sales.quotationNotFound`)',
							409: 'The quotation already has a live sales order (`sales.orderExists`), also when two requests race',
							422: 'The quotation is not `approved` or `sent` (`sales.orderQuotationNotReady`), or the project it names was cancelled meanwhile (`projects.notJoinable`)',
						},
					}),
				},
			)
			.post(
				'/:id/cancel',
				async ({ params, body, erp }) =>
					ok(await service.cancel(await context(erp), id(params), cancelSalesOrderSchema.parse(body).reason)),
				{
					erp: { permission: ['sales_order:cancel'] },
					detail: routeDoc({
						summary: 'Cancel a sales order',
						description:
							'Cancels a `confirmed` order with a reason, reopens its quotation and voids the order’s entry in the document registry. An order that was billed or has delivery notes stays: void the invoices or cancel the delivery notes first. BE-3-6: the order that created its project cancels that project in the same transaction while it is still at `preparation` with no evidence, worked task, BAST, warranty, licence, cost, site visit, ticket or other order; otherwise the cancel is refused. A renewal or add-on order that joined a project only lowers its contract value.',
						permission: ['sales_order:cancel'],
						params: salesOrderIdParamSchema,
						body: cancelSalesOrderSchema,
						response: salesOrderSchema,
						errors: {
							404: NOT_FOUND,
							422: 'The order has live invoices (`sales.orderBilled`), delivery notes (`sales.orderDelivered`) or a project with work (`sales.orderHasProjectWork`), or is not `confirmed` (`sales.orderNotCancellable`)',
						},
					}),
				},
			);
	}
}
