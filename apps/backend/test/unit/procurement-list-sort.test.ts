/**
 * BE-1: the four procurement lists sort on the backend through a whitelisted
 * enum, always with a stable id tie-breaker, and keep the paginated envelope.
 */
import { describe, expect, test } from 'bun:test';
import {
	goodsReceipts,
	purchaseOrders,
	purchaseRequests,
	purchaseReturns,
} from '@drizzle/schemas/procurement.schema';
import { PgDialect } from 'drizzle-orm/pg-core';
import { paginationResult } from '@utils/pagination.util';
import { orderByColumns } from '@utils/sort-order.util';
import { goodsReceiptListQuerySchema } from '../../src/app/procurement/contracts/goods-receipt.contract';
import { purchaseOrderListQuerySchema } from '../../src/app/procurement/contracts/purchase-order.contract';
import { purchaseRequestListQuerySchema } from '../../src/app/procurement/contracts/purchase-request.contract';
import { purchaseReturnListQuerySchema } from '../../src/app/procurement/contracts/purchase-return.contract';

const dialect = new PgDialect();

/** A list contract as far as this test needs it. */
type TListSchema = {
	safeParse(value: unknown): { success: boolean };
	parse(value: unknown): unknown;
};

const lists: { name: string; schema: TListSchema }[] = [
	{ name: 'purchase requests', schema: purchaseRequestListQuerySchema },
	{ name: 'purchase orders', schema: purchaseOrderListQuerySchema },
	{ name: 'goods receipts', schema: goodsReceiptListQuerySchema },
	{ name: 'purchase returns', schema: purchaseReturnListQuerySchema },
];

/** Renders `orderBy` clauses to SQL for assertions, no database opened. */
const render = (clauses: ReturnType<typeof orderByColumns>) =>
	clauses.map((clause) => dialect.sqlToQuery(clause).sql);

describe('procurement list sort contracts (BE-1)', () => {
	for (const { name, schema } of lists) {
		test(`${name}: only whitelisted sort columns are accepted`, () => {
			expect(schema.safeParse({ sort: 'total' }).success).toBe(false);
			expect(schema.safeParse({ sort: 'customerName' }).success).toBe(false);
			expect(schema.safeParse({ sort: 'createdAt' }).success).toBe(true);
		});

		test(`${name}: defaults to createdAt descending`, () => {
			const parsed = schema.parse({}) as { sort: string; order: string };
			expect(parsed.sort).toBe('createdAt');
			expect(parsed.order).toBe('desc');
		});
	}

	test('maps the sort and order to orderBy with an id tie-breaker', () => {
		expect(render(orderByColumns({ status: purchaseRequests.status }, purchaseRequests.id, 'status', 'asc'))).toEqual([
			'"procurement"."purchase_requests"."status" asc',
			'"procurement"."purchase_requests"."id" asc',
		]);
		expect(render(orderByColumns({ code: purchaseOrders.code }, purchaseOrders.id, 'code', 'desc'))).toEqual([
			'"procurement"."purchase_orders"."code" desc',
			'"procurement"."purchase_orders"."id" desc',
		]);
		expect(
			render(orderByColumns({ receiptDate: goodsReceipts.receiptDate }, goodsReceipts.id, 'receiptDate', 'asc')),
		).toEqual(['"procurement"."goods_receipts"."receipt_date" asc', '"procurement"."goods_receipts"."id" asc']);
		expect(render(orderByColumns({ returnDate: purchaseReturns.returnDate }, purchaseReturns.id, 'returnDate', 'desc'))).toEqual([
			'"procurement"."purchase_returns"."return_date" desc',
			'"procurement"."purchase_returns"."id" desc',
		]);
	});

	test('the pagination envelope still reports page, limit, total and totalPages', () => {
		const page = paginationResult({ page: 2, limit: 10 }, 25, [{ id: 'a' }]);
		expect(page.meta).toEqual({ page: 2, limit: 10, total: 25, totalPages: 3 });
		expect(page.data).toHaveLength(1);
	});
});
