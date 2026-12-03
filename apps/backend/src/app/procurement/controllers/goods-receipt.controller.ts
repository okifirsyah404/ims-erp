import type { ErpContext } from '@authorization/elysia-auth';
import {
	type IPermissionResolver,
	PERMISSION_RESOLVER_TOKEN,
} from '@authorization/permission-resolver';
import { container } from 'tsyringe';
import { type AssertDoc, type DocFits, routeDoc } from '@http/openapi';
import { domainPlugin } from '@http/plugin';
import { created, ok, okPaginated } from '@http/response';
import { GOODS_RECEIPT_SERVICE_TOKEN } from '../constants/di';
import { createGoodsReceiptSchema, goodsReceiptListQuerySchema, receivableOrdersQuerySchema } from '../contracts/goods-receipt.contract';
import type { TGoodsReceiptRow } from '../contracts/goods-receipt.repository.interface';
import {
	goodsReceiptDetailSchema,
	goodsReceiptRowSchema,
	receivableOrderSchema,
	receivingWarehouseSchema,
} from '../contracts/goods-receipt-response.contract';
import { idParamSchema } from '../contracts/params.schema';
import type { TGoodsReceiptDetail, TReceivableOrder, TReceivingWarehouse } from '../services/goods-receipt.service';

/** `/docs` must match what the goods receipt service returns. */
export type TGoodsReceiptDocs = [
	AssertDoc<DocFits<TGoodsReceiptRow, typeof goodsReceiptRowSchema>>,
	AssertDoc<DocFits<TGoodsReceiptDetail, typeof goodsReceiptDetailSchema>>,
	AssertDoc<DocFits<TReceivingWarehouse, typeof receivingWarehouseSchema>>,
	AssertDoc<DocFits<TReceivableOrder, typeof receivableOrderSchema>>,
];

/** Unit cost is restricted to `product:read_cost` (owner, finance, purchasing). */
function withoutCost(detail: TGoodsReceiptDetail, canSeeCost: boolean): TGoodsReceiptDetail {
	if (canSeeCost) return detail;
	return { ...detail, items: detail.items.map((item) => ({ ...item, unitCost: 0 })) };
}

/**
 * REST controller for goods receipts (`/goods-receipts`, ADR-0011 step 4b).
 *
 * @remarks
 * Receiving needs `stock:receive` (warehouse, owner); reading `stock:read`.
 * The receivable POs are listed here, so the warehouse needs no PO grant.
 */
export class GoodsReceiptController {
	static plugin() {
		const service = container.resolve(GOODS_RECEIPT_SERVICE_TOKEN);
		const permissions = container.resolve<IPermissionResolver>(PERMISSION_RESOLVER_TOKEN);
		const canSeeCost = (erp: ErpContext) =>
			permissions.hasPermission(erp.organizationId, erp.member.role.split(',').map((role) => role.trim()), {
				product: ['read_cost'],
			});

		return domainPlugin({ name: 'procurement-goods-receipts', prefix: '/procurement/goods-receipts', tags: ['Procurement'], guards: 'erp' })
			.get('', async ({ query }) => okPaginated(await service.list(goodsReceiptListQuerySchema.parse(query))), {
				erp: { permission: ['stock:read'] },
				detail: routeDoc({
					summary: 'List goods receipts',
					description:
						'One page of goods receipts (BPB), newest first, each with its purchase order number and supplier. Filter by purchase order or text.',
					permission: ['stock:read'],
					query: goodsReceiptListQuerySchema,
					response: goodsReceiptRowSchema,
					paginated: true,
				}),
			})
			.get('/warehouses', async () => ok(await service.receivingWarehouses()), {
				erp: { permission: ['stock:receive'] },
				detail: routeDoc({
					summary: 'List warehouses to receive into',
					description:
						'Active warehouses (up to 100) with their active storages, for the receiving form. The warehouse admin pages are application-admin only, so the warehouse team reads this list instead.',
					permission: ['stock:receive'],
					response: receivingWarehouseSchema.array(),
				}),
			})
			.get(
				'/receivable-orders',
				async ({ query }) => ok(await service.receivableOrders(receivableOrdersQuerySchema.parse(query).search)),
				{
					erp: { permission: ['stock:receive'] },
					detail: routeDoc({
						summary: 'List purchase orders that can be received',
						description:
							'Purchase orders in status `approved`, `partially_received` or the historical `sent` (up to 50 of each, found by `search`), each with what is still open per line and whether the item is serialized. The warehouse picks the order and its lines here, so it needs no purchase order permission.',
						permission: ['stock:receive'],
						query: receivableOrdersQuerySchema,
						response: receivableOrderSchema.array(),
					}),
				},
			)
			.get('/:id', async ({ params, erp }) => ok(withoutCost(await service.get(idParamSchema.parse(params).id), await canSeeCost(erp))), {
				erp: { permission: ['stock:read'] },
				detail: routeDoc({
					summary: 'Get a goods receipt',
					description:
						'One goods receipt with its lines, warehouse and storage. Line unit costs are returned as 0 unless the caller also holds `product:read_cost`.',
					permission: ['stock:read'],
					params: idParamSchema,
					response: goodsReceiptDetailSchema,
					errors: { 404: 'Goods receipt not found (`procurement.goodsReceiptNotFound`)' },
				}),
			})
			.post(
				'',
				async ({ body, erp, status }) =>
					status(
						201,
						created(
							withoutCost(
								await service.create(
									{ userId: erp.session.user.id, organizationId: erp.organizationId },
									createGoodsReceiptSchema.parse(body),
								),
								await canSeeCost(erp),
							),
						),
					),
				{
					erp: { permission: ['stock:receive'] },
					detail: routeDoc({
						summary: 'Post a goods receipt',
						description:
							'Receives goods against an approved, sent or partially received purchase order. A receipt is posted on creation and is immutable (corrections go through stock adjustments). In one transaction it: allocates the receipt number; adds the received quantities to the order lines and moves the order to `partially_received` or `received`; posts one `receipt` stock movement per stock-tracked line, valued at the ex-VAT unit price (moving-average cost); registers an `in_stock` serial unit per serial number; and posts the journal Dr inventory / Cr GR/IR. A non-stock item (a licence, a service) is received against the order but never enters a warehouse. Afterwards the receipt is recorded in the document registry. Unit costs in the answer are 0 unless the caller also holds `product:read_cost`.',
						permission: ['stock:receive'],
						body: createGoodsReceiptSchema,
						status: 201,
						response: goodsReceiptDetailSchema,
						successDescription: 'The posted goods receipt',
						errors: {
							422: 'The order is not approved, sent or partially received (`procurement.orderNotReceivable`); a line is not a line of the order, is more than is still open, or lacks its serial numbers (`procurement.receiptLine.unknown`, `.over`, `.serials`); the storage does not belong to the warehouse (`procurement.receiptBin`); or a line has no item (`procurement.itemUnavailable`)',
						},
					}),
				},
			);
	}
}
