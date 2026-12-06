import type { ErpContext } from '@authorization/elysia-auth';
import {
	type IPermissionResolver,
	PERMISSION_RESOLVER_TOKEN,
} from '@authorization/permission-resolver';
import type { ErpPermissionRequest } from '@ims-erp/common';
import { container } from 'tsyringe';
import { z } from 'zod';
import { type AssertDoc, type DocFits, routeDoc } from '@http/openapi';
import { domainPlugin } from '@http/plugin';
import { created, ok, okPaginated } from '@http/response';
import { DELIVERY_NOTE_SERVICE_TOKEN } from '../constants/di';
import {
	cancelDeliveryNoteSchema,
	createDeliveryNoteSchema,
	deliverableOrdersQuerySchema,
	deliverDeliveryNoteSchema,
	deliveryNoteIdParamSchema,
	deliveryNoteListQuerySchema,
	inStockSerialsQuerySchema,
} from '../contracts/delivery-note.contract';
import type { TDeliveryNoteRow } from '../contracts/delivery-note.repository.interface';
import {
	deliverableOrderSchema,
	deliveryNoteDetailSchema,
	deliveryNoteRowSchema,
	shippingWarehouseSchema,
} from '../contracts/delivery-note-response.contract';
import { DeliveryNoteReadForbiddenError } from '../errors/delivery-note.errors';
import type { TDeliverableOrder, TDeliveryNoteDetail, TShippingWarehouse } from '../services/delivery-note.service';

/** `/docs` must match what the delivery note service returns. */
export type TDeliveryNoteDocs = [
	AssertDoc<DocFits<TDeliveryNoteRow, typeof deliveryNoteRowSchema>>,
	AssertDoc<DocFits<TDeliveryNoteDetail, typeof deliveryNoteDetailSchema>>,
	AssertDoc<DocFits<TShippingWarehouse, typeof shippingWarehouseSchema>>,
	AssertDoc<DocFits<TDeliverableOrder, typeof deliverableOrderSchema>>,
];

/** The either-or read check made by the controller (the `erp` guard can only require all permissions). */
const READ_ACCESS = 'Needs `stock:read` or `sales_order:read`: the caller must hold at least one of them.';
const READ_FORBIDDEN = 'The caller holds neither `stock:read` nor `sales_order:read` (`sales.deliveryReadForbidden`)';
const NOT_FOUND = 'Delivery note not found (`sales.deliveryNoteNotFound`)';

/** Line cost (COGS) is restricted to `product:read_cost`. */
function withoutCost(detail: TDeliveryNoteDetail, canSeeCost: boolean): TDeliveryNoteDetail {
	if (canSeeCost) return detail;
	return { ...detail, items: detail.items.map((item) => ({ ...item, unitCost: null })) };
}

/**
 * REST controller for delivery notes (`/delivery-notes`, ADR-0011 step 5a).
 *
 * @remarks
 * Preparing, shipping, confirming delivery and cancelling need
 * `stock:issue` (warehouse, owner). Reading needs `stock:read` **or**
 * `sales_order:read`, so sales staff can follow their orders' deliveries;
 * the `erp` guard requires all listed permissions, so the either-or check
 * is done here.
 */
export class DeliveryNoteController {
	static plugin() {
		const service = container.resolve(DELIVERY_NOTE_SERVICE_TOKEN);
		const permissions = container.resolve<IPermissionResolver>(PERMISSION_RESOLVER_TOKEN);
		const can = (erp: ErpContext, request: ErpPermissionRequest) =>
			permissions.hasPermission(erp.organizationId, erp.member.role.split(',').map((role) => role.trim()), request);
		const assertReadable = async (erp: ErpContext) => {
			const [stock, orders] = await Promise.all([can(erp, { stock: ['read'] }), can(erp, { sales_order: ['read'] })]);
			if (!stock && !orders) throw new DeliveryNoteReadForbiddenError();
		};
		const present = async (erp: ErpContext, detail: TDeliveryNoteDetail) =>
			withoutCost(detail, await can(erp, { product: ['read_cost'] }));
		const id = (params: unknown) => deliveryNoteIdParamSchema.parse(params).id;
		const actor = (erp: ErpContext) => ({ userId: erp.session.user.id, organizationId: erp.organizationId });

		return domainPlugin({ name: 'sales-delivery-notes', prefix: '/sales/delivery-notes', tags: ['Sales'], guards: 'erp' })
			.get(
				'',
				async ({ query, erp }) => {
					await assertReadable(erp);
					return okPaginated(await service.list(deliveryNoteListQuerySchema.parse(query)));
				},
				{
					erp: {},
					detail: routeDoc({
						summary: 'List delivery notes',
						description: `One page of delivery notes (surat jalan), newest first, each with its order number and customer. Delivery notes are company-wide. ${READ_ACCESS}`,
						query: deliveryNoteListQuerySchema,
						response: deliveryNoteRowSchema,
						paginated: true,
						errors: { 403: READ_FORBIDDEN },
					}),
				},
			)
			.get('/warehouses', async () => ok(await service.shippingWarehouses()), {
				erp: { permission: ['stock:issue'] },
				detail: routeDoc({
					summary: 'List warehouses to ship from',
					description:
						'Active warehouses (up to 100) with their active storages, for the delivery form’s warehouse and storage pickers.',
					permission: ['stock:issue'],
					response: shippingWarehouseSchema.array(),
				}),
			})
			.get(
				'/deliverable-orders',
				async ({ query }) => ok(await service.deliverableOrders(deliverableOrdersQuerySchema.parse(query).search)),
				{
					erp: { permission: ['stock:issue'] },
					detail: routeDoc({
						summary: 'List sales orders with something left to deliver',
						description:
							'`confirmed` and `in_progress` sales orders (up to 50 of each status) that still have an open quantity on at least one line, with the open quantity per line and whether the item is serialized or stock-tracked. Feeds the delivery form.',
						permission: ['stock:issue'],
						query: deliverableOrdersQuerySchema,
						response: deliverableOrderSchema.array(),
					}),
				},
			)
			.get(
				'/serials',
				async ({ query }) => {
					const { itemType, itemId, warehouseId } = inStockSerialsQuerySchema.parse(query);
					return ok(await service.inStockSerials(itemType, itemId, warehouseId));
				},
				{
					erp: { permission: ['stock:issue'] },
					detail: routeDoc({
						summary: 'List the in-stock serial numbers of an item',
						description:
							'The serial numbers of the `in_stock` units of a product or component model in a warehouse, to pick from when filling the serial numbers of a delivery line. 422 when the item is not of `itemType`.',
						permission: ['stock:issue'],
						query: inStockSerialsQuerySchema,
						response: z.array(z.string().describe('Serial number in stock')),
					}),
				},
			)
			.get(
				'/:id',
				async ({ params, erp }) => {
					await assertReadable(erp);
					return ok(await present(erp, await service.get(id(params))));
				},
				{
					erp: {},
					detail: routeDoc({
						summary: 'Get a delivery note',
						description: `One delivery note with its lines (quantities, serial numbers, and the unit cost booked at shipment), the warehouse and the storage. The unit cost is returned as null unless the caller holds \`product:read_cost\`. ${READ_ACCESS}`,
						params: deliveryNoteIdParamSchema,
						response: deliveryNoteDetailSchema,
						errors: { 403: READ_FORBIDDEN, 404: NOT_FOUND },
					}),
				},
			)
			.post(
				'',
				async ({ body, erp, status }) =>
					status(
						201,
						created(await present(erp, await service.create(erp.session.user.id, createDeliveryNoteSchema.parse(body)))),
					),
				{
					erp: { permission: ['stock:issue'] },
					detail: routeDoc({
						summary: 'Prepare a delivery note',
						description:
							'Prepares a delivery note (status `prepared`) against a `confirmed` or `in_progress` sales order and numbers it (`SJ`) so it can be printed for the driver. In one transaction the delivered quantities are allocated against the order lines, so two notes never deliver the same quantity. Recipient fields default from the order’s customer snapshot. Stock does not move until the note is shipped.',
						permission: ['stock:issue'],
						body: createDeliveryNoteSchema,
						status: 201,
						response: deliveryNoteDetailSchema,
						successDescription: 'The prepared delivery note',
						errors: {
							422: 'The order is not `confirmed` or `in_progress` (`sales.deliveryOrderNotDeliverable`); a line is not on the order, is over the open quantity or lacks its serial numbers or they are not in stock there (`sales.deliveryLine.*`); or the storage is not one of the warehouse’s (`sales.deliveryBin`)',
						},
					}),
				},
			)
			.post('/:id/ship', async ({ params, erp }) => ok(await present(erp, await service.ship(actor(erp), id(params)))), {
				erp: { permission: ['stock:issue'] },
				detail: routeDoc({
					summary: 'Ship a delivery note',
					description:
						'Moves a note `prepared → shipped` in one unit of work: one `issue` stock movement per stock-tracked line at the moving-average cost (kept on the line), the listed serial units sold to the order’s customer with their warranty dates, the cost of goods sold posted to the ledger (project COGS when the order has a live project), the order moved to `in_progress` and the note registered as a document. If anything fails nothing is applied.',
					permission: ['stock:issue'],
					params: deliveryNoteIdParamSchema,
					response: deliveryNoteDetailSchema,
					errors: {
						404: NOT_FOUND,
						422: 'The note is not `prepared` (`sales.deliveryState.ship`), has no warehouse (`sales.deliveryWarehouseRequired`), a serial is no longer in stock (`sales.deliveryLine.notInStock`), or there is not enough stock (`inventory.insufficientStock`)',
					},
				}),
			})
			.post(
				'/:id/deliver',
				async ({ params, body, erp }) =>
					ok(await present(erp, await service.deliver(id(params), deliverDeliveryNoteSchema.parse(body)))),
				{
					erp: { permission: ['stock:issue'] },
					detail: routeDoc({
						summary: 'Record who received a delivery note',
						description:
							'Moves a note `shipped → delivered`, recording the receiver’s name and the time of receipt (now by default). No stock or ledger effect: the goods already left on shipment.',
						permission: ['stock:issue'],
						params: deliveryNoteIdParamSchema,
						body: deliverDeliveryNoteSchema,
						response: deliveryNoteDetailSchema,
						errors: {
							404: NOT_FOUND,
							422: 'The note is not `shipped` (`sales.deliveryState.deliver`)',
						},
					}),
				},
			)
			.post(
				'/:id/cancel',
				async ({ params, body, erp }) =>
					ok(
						await present(
							erp,
							await service.cancel(erp.session.user.id, id(params), cancelDeliveryNoteSchema.parse(body).reason),
						),
					),
				{
					erp: { permission: ['stock:issue'] },
					detail: routeDoc({
						summary: 'Cancel a delivery note',
						description:
							'Cancels a `prepared` note with a reason, gives its quantities back to the order lines and voids its registry document, all in one transaction. A shipped note cannot be cancelled: record a sales return instead.',
						permission: ['stock:issue'],
						params: deliveryNoteIdParamSchema,
						body: cancelDeliveryNoteSchema,
						response: deliveryNoteDetailSchema,
						errors: {
							404: NOT_FOUND,
							422: 'The note is not `prepared` (`sales.deliveryState.cancel`)',
						},
					}),
				},
			);
	}
}
