/**
 * BE-1: the five sales lists sort on the backend through a whitelisted enum,
 * always with a stable id tie-breaker, and keep the paginated envelope.
 */
import { describe, expect, test } from 'bun:test';
import { deliveryNotes, invoices, orders, quotations, returns } from '@drizzle/schemas/sale.schema';
import { PgDialect } from 'drizzle-orm/pg-core';
import { paginationResult } from '@utils/pagination.util';
import { orderByColumns } from '@utils/sort-order.util';
import { deliveryNoteListQuerySchema } from '../../src/app/sale/contracts/delivery-note.contract';
import { invoiceListQuerySchema } from '../../src/app/sale/contracts/invoice.contract';
import { quotationListQuerySchema } from '../../src/app/sale/contracts/quotation.contract';
import { salesOrderListQuerySchema } from '../../src/app/sale/contracts/sales-order.contract';
import { salesReturnListQuerySchema } from '../../src/app/sale/contracts/sales-return.contract';

const dialect = new PgDialect();

/** A list contract as far as this test needs it. */
type TListSchema = {
	safeParse(value: unknown): { success: boolean };
	parse(value: unknown): unknown;
};

const lists: { name: string; schema: TListSchema }[] = [
	{ name: 'quotations', schema: quotationListQuerySchema },
	{ name: 'sales orders', schema: salesOrderListQuerySchema },
	{ name: 'delivery notes', schema: deliveryNoteListQuerySchema },
	{ name: 'invoices', schema: invoiceListQuerySchema },
	{ name: 'sales returns', schema: salesReturnListQuerySchema },
];

/** Renders `orderBy` clauses to SQL for assertions, no database opened. */
const render = (clauses: ReturnType<typeof orderByColumns>) =>
	clauses.map((clause) => dialect.sqlToQuery(clause).sql);

describe('sales list sort contracts (BE-1)', () => {
	for (const { name, schema } of lists) {
		test(`${name}: only whitelisted sort columns are accepted`, () => {
			expect(schema.safeParse({ sort: 'grandTotal' }).success).toBe(false);
			expect(schema.safeParse({ sort: 'outstandingTotal' }).success).toBe(false);
			expect(schema.safeParse({ sort: 'statusLabel' }).success).toBe(false);
			expect(schema.safeParse({ sort: 'createdAt' }).success).toBe(true);
		});

		test(`${name}: defaults to createdAt descending`, () => {
			const parsed = schema.parse({}) as { sort: string; order: string };
			expect(parsed.sort).toBe('createdAt');
			expect(parsed.order).toBe('desc');
		});
	}

	test('maps the sort and order to orderBy with an id tie-breaker', () => {
		expect(render(orderByColumns({ status: quotations.status }, quotations.id, 'status', 'asc'))).toEqual([
			'"sale"."quotations"."status" asc',
			'"sale"."quotations"."id" asc',
		]);
		expect(render(orderByColumns({ code: orders.code }, orders.id, 'code', 'desc'))).toEqual([
			'"sale"."orders"."code" desc',
			'"sale"."orders"."id" desc',
		]);
		expect(
			render(orderByColumns({ deliveryDate: deliveryNotes.deliveryDate }, deliveryNotes.id, 'deliveryDate', 'asc')),
		).toEqual(['"sale"."delivery_notes"."delivery_date" asc', '"sale"."delivery_notes"."id" asc']);
		expect(render(orderByColumns({ dueDate: invoices.dueDate }, invoices.id, 'dueDate', 'desc'))).toEqual([
			'"sale"."invoices"."due_date" desc',
			'"sale"."invoices"."id" desc',
		]);
		expect(render(orderByColumns({ returnDate: returns.returnDate }, returns.id, 'returnDate', 'asc'))).toEqual([
			'"sale"."returns"."return_date" asc',
			'"sale"."returns"."id" asc',
		]);
	});

	test('the pagination envelope still reports page, limit, total and totalPages', () => {
		const page = paginationResult({ page: 2, limit: 10 }, 25, [{ id: 'a' }]);
		expect(page.meta).toEqual({ page: 2, limit: 10, total: 25, totalPages: 3 });
		expect(page.data).toHaveLength(1);
	});
});
