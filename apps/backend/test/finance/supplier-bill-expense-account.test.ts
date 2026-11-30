/**
 * Supplier bill expense account (M09-2, ERP-0211): a bill may carry its own
 * active, postable expense account; recording debits it instead of the
 * posting-rule default, and a bill without one keeps the rule. Also covers the
 * `ids` filter of the account listing the searchable picker relies on.
 */
import { beforeEach, describe, expect, test } from 'bun:test';
import type { TChartOfAccountSelect, TSupplierBillSelect } from '@drizzle/schemas/finance.schema';
import { accountListQuerySchema } from '../../src/app/finance/contracts/ledger.contract';
import { supplierBillCreateSchema } from '../../src/app/finance/contracts/payment.contract';
import { SupplierBillService } from '../../src/app/finance/services/supplier-bill.service';

const ctx = { organizationId: 'org-1', actorUserId: 'finance-1' };
const EXPENSE = '0190a1b2-0000-7000-8000-00000000e001';
const HEADER = '0190a1b2-0000-7000-8000-00000000e002';
const INACTIVE = '0190a1b2-0000-7000-8000-00000000e003';
const ASSET = '0190a1b2-0000-7000-8000-00000000e004';
const SUPPLIER = '0190a1b2-0000-7000-8000-00000000a001';

const account = (id: string, overrides: Partial<TChartOfAccountSelect>) =>
	({ id, organizationId: 'org-1', code: id.slice(-4), name: id, accountType: 'expense', isPostable: true, isActive: true, ...overrides }) as TChartOfAccountSelect;

let bills: Map<string, TSupplierBillSelect>;
let posted: { role: string; accountId?: string | null; debit: number }[];
let service: SupplierBillService;

beforeEach(() => {
	bills = new Map();
	posted = [];
	const accounts = new Map([
		[EXPENSE, account(EXPENSE, {})],
		[HEADER, account(HEADER, { isPostable: false })],
		[INACTIVE, account(INACTIVE, { isActive: false })],
		[ASSET, account(ASSET, { accountType: 'asset' })],
	]);
	const repo = {
		async insertSupplierBill(row: Record<string, unknown>) {
			const bill = { ...row, id: crypto.randomUUID() } as TSupplierBillSelect;
			bills.set(bill.id, bill);
			return bill;
		},
		async findSupplierBillById(_org: string, id: string) {
			return bills.get(id) ?? null;
		},
		async findSupplierBillItems() {
			return [];
		},
		async updateSupplierBill(_org: string, id: string, patch: object) {
			const bill = bills.get(id);
			return bill ? Object.assign(bill, patch) : null;
		},
		async insertApOpenItem() {},
	};
	service = new SupplierBillService(
		{ transaction: async (work: (tx: never) => Promise<unknown>) => work({} as never) } as never,
		repo as never,
		repo as never,
		repo as never,
		{
			postBusinessEvent: async (_tx: unknown, entry: { lines: { role: string; accountId?: string | null; debit: number }[] }) => {
				posted.push(...entry.lines.map(({ role, accountId, debit }) => ({ role, accountId, debit })));
				return { entry: { id: 'je' }, lines: [], replayed: false };
			},
		} as never,
		{} as never,
		{ next: async () => 'SB-0001' } as never,
		{} as never,
		{ publish: async () => null } as never,
		{ assertActiveCompany: async () => null } as never,
		{ findAccountById: async (_org: string, id: string) => accounts.get(id) ?? null },
	);
});

const input = (expenseAccountId: string | null) => ({
	supplierCompanyId: SUPPLIER,
	purchaseOrderId: null,
	billDate: '2026-11-30',
	dueDate: null,
	subtotal: 1_000_000_00,
	taxTotal: 110_000_00,
	currencyCode: 'IDR',
	notes: null,
	expenseAccountId,
});

describe('bill expense account', () => {
	test('stored on create and debited on record instead of the posting rule', async () => {
		const bill = await service.create(ctx, input(EXPENSE));
		expect(bill.expenseAccountId).toBe(EXPENSE);
		await service.record(ctx, bill.id);
		expect(posted.find((line) => line.role === 'expense')).toEqual({ role: 'expense', accountId: EXPENSE, debit: 1_000_000_00 });
	});

	test('a bill without one keeps the posting-rule default', async () => {
		const bill = await service.create(ctx, input(null));
		expect(bill.expenseAccountId).toBeNull();
		await service.record(ctx, bill.id);
		expect(posted.find((line) => line.role === 'expense')?.accountId).toBeNull();
	});

	test('refuses a header, inactive, non-expense or unknown account', async () => {
		for (const id of [HEADER, INACTIVE, ASSET, '0190a1b2-0000-7000-8000-00000000ffff']) {
			await expect(service.create(ctx, input(id))).rejects.toMatchObject({ key: 'accounting.billExpenseAccountInvalid' });
		}
		expect(bills.size).toBe(0);
	});

	test('the create contract treats a missing account as null and rejects a non-uuid', () => {
		const base = { supplierCompanyId: SUPPLIER, billDate: '2026-11-30', subtotal: 100 };
		expect(supplierBillCreateSchema.parse(base).expenseAccountId).toBeNull();
		expect(supplierBillCreateSchema.safeParse({ ...base, expenseAccountId: 'kas' }).success).toBe(false);
	});
});

describe('account listing ids filter', () => {
	test('splits a comma list of uuids', () => {
		expect(accountListQuerySchema.parse({ ids: `${EXPENSE}, ${HEADER}` }).ids).toEqual([EXPENSE, HEADER]);
		expect(accountListQuerySchema.parse({}).ids).toBeUndefined();
	});

	test('rejects non-uuids and more than 100 ids', () => {
		expect(accountListQuerySchema.safeParse({ ids: 'kas' }).success).toBe(false);
		const many = Array.from({ length: 101 }, (_, i) => `0190a1b2-0000-7000-8000-${String(i).padStart(12, '0')}`).join(',');
		expect(accountListQuerySchema.safeParse({ ids: many }).success).toBe(false);
	});

	test('the page limit stays capped at 100', () => {
		expect(accountListQuerySchema.safeParse({ limit: '200' }).success).toBe(false);
		expect(accountListQuerySchema.parse({ limit: '100', search: 'kas' })).toMatchObject({ limit: 100, search: 'kas' });
	});
});
