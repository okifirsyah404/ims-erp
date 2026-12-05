/**
 * BE-1: the finance, inventory, project/ticket and HR lists sort on the backend
 * through a whitelisted enum with a stable id tie-breaker.
 */
import { describe, expect, test } from 'bun:test';
import { accountingPeriods, journalEntries, supplierBills } from '@drizzle/schemas/finance.schema';
import { movements, stocks } from '@drizzle/schemas/inventory.schema';
import { projects, warranties } from '@drizzle/schemas/project.schema';
import { tickets } from '@drizzle/schemas/ticket.schema';
import { PgDialect } from 'drizzle-orm/pg-core';
import { paginationResult } from '@utils/pagination.util';
import { orderByColumns } from '@utils/sort-order.util';
import { supplierBillListQuerySchema } from '../../src/app/finance/contracts/payment.contract';
import { journalEntryListQuerySchema, periodListQuerySchema } from '../../src/app/finance/contracts/ledger.contract';
import { balanceListQuerySchema, movementListQuerySchema } from '../../src/app/inventory/contracts/stock.contract';
import { projectListQuerySchema } from '../../src/app/project/contracts/project.contract';
import { warrantyListQuerySchema } from '../../src/app/project/contracts/warranty.contract';
import { ticketListQuerySchema } from '../../src/app/ticket/contracts/ticket.contract';

const dialect = new PgDialect();

type TListSchema = {
	safeParse(value: unknown): { success: boolean };
	parse(value: unknown): unknown;
};

const lists: { name: string; schema: TListSchema }[] = [
	{ name: 'supplier bills', schema: supplierBillListQuerySchema },
	{ name: 'journal entries', schema: journalEntryListQuerySchema },
	{ name: 'accounting periods', schema: periodListQuerySchema },
	{ name: 'stock balances', schema: balanceListQuerySchema },
	{ name: 'stock movements', schema: movementListQuerySchema },
	{ name: 'projects', schema: projectListQuerySchema },
	{ name: 'warranties', schema: warrantyListQuerySchema },
	{ name: 'tickets', schema: ticketListQuerySchema },
];

const render = (clauses: ReturnType<typeof orderByColumns>) =>
	clauses.map((clause) => dialect.sqlToQuery(clause).sql);

describe('finance/inventory/project list sort contracts (BE-1)', () => {
	for (const { name, schema } of lists) {
		test(`${name}: only whitelisted sort columns are accepted`, () => {
			expect(schema.safeParse({ sort: 'notAColumn' }).success).toBe(false);
			expect(schema.safeParse({ sort: 'createdAt' }).success).toBe(true);
		});

		test(`${name}: defaults to createdAt descending`, () => {
			const parsed = schema.parse({}) as { sort: string; order: string };
			expect(parsed.sort).toBe('createdAt');
			expect(parsed.order).toBe('desc');
		});
	}

	test('maps the sort and order to orderBy with an id tie-breaker', () => {
		expect(render(orderByColumns({ code: supplierBills.code }, supplierBills.id, 'code', 'asc'))).toEqual([
			'"finance"."supplier_bills"."code" asc',
			'"finance"."supplier_bills"."id" asc',
		]);
		expect(render(orderByColumns({ entryDate: journalEntries.entryDate }, journalEntries.id, 'entryDate', 'desc'))).toEqual([
			'"finance"."journal_entries"."entry_date" desc',
			'"finance"."journal_entries"."id" desc',
		]);
		expect(
			render(orderByColumns({ periodYear: accountingPeriods.periodYear }, accountingPeriods.id, 'periodYear', 'desc')),
		).toEqual(['"finance"."accounting_periods"."period_year" desc', '"finance"."accounting_periods"."id" desc']);
		expect(render(orderByColumns({ quantityOnHand: stocks.quantityOnHand }, stocks.id, 'quantityOnHand', 'asc'))).toEqual([
			'"inventory"."stocks"."quantity_on_hand" asc',
			'"inventory"."stocks"."id" asc',
		]);
		expect(render(orderByColumns({ occurredAt: movements.occurredAt }, movements.id, 'occurredAt', 'desc'))).toEqual([
			'"inventory"."movements"."occurred_at" desc',
			'"inventory"."movements"."id" desc',
		]);
		expect(render(orderByColumns({ code: projects.code }, projects.id, 'code', 'asc'))).toEqual([
			'"project"."projects"."code" asc',
			'"project"."projects"."id" asc',
		]);
		expect(render(orderByColumns({ issueDate: warranties.issueDate }, warranties.id, 'issueDate', 'desc'))).toEqual([
			'"project"."warranties"."issue_date" desc',
			'"project"."warranties"."id" desc',
		]);
		expect(render(orderByColumns({ reportedAt: tickets.reportedAt }, tickets.id, 'reportedAt', 'desc'))).toEqual([
			'"ticket"."tickets"."reported_at" desc',
			'"ticket"."tickets"."id" desc',
		]);
	});

	test('the pagination envelope still reports page, limit, total and totalPages', () => {
		const page = paginationResult({ page: 3, limit: 25 }, 51, [{ id: 'a' }]);
		expect(page.meta).toEqual({ page: 3, limit: 25, total: 51, totalPages: 3 });
		expect(page.data).toHaveLength(1);
	});
});
