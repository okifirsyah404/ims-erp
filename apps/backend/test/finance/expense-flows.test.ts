/**
 * ERP-0013 unit tests: employee expense claims.
 *
 * Real posting service over fake repositories (same harness style as
 * `ap-flows.test.ts`). Covers the accrual journal shape (with and without
 * input tax), the server-derived total, the state machine, the employee and
 * expense-account gates, and posting idempotency.
 */
import { fixturePostingRules } from './posting-rules.fixture';
import 'reflect-metadata';
import { beforeEach, describe, expect, test } from 'bun:test';
import type { BunSQLDatabase } from 'drizzle-orm/bun-sql/postgres';
import type {
	TAccountingPeriodSelect,
	TChartOfAccountSelect,
	TExpenseClaimItemSelect,
	TExpenseClaimSelect,
	TJournalEntrySelect,
	TJournalLineSelect,
} from '@drizzle/schemas/finance.schema';
import { PostingService } from '../../src/app/finance/services/posting.service';
import { TravelSettingService } from '../../src/app/finance/services/travel-setting.service';
import {
	TravelNoProjectTaskError,
	TravelReasonRequiredError,
	TravelReceiptRequiredError,
} from '../../src/app/finance/errors/travel.errors';
import type { TravelCategory } from '@drizzle/schemas/finance.schema';
import { parseTravelForm } from '../../src/app/finance/utils/travel-form.util';
import { ownClaimSchema } from '../../src/app/finance/contracts/travel-setting.contract';
import { ArAccountResolverService } from '../../src/app/finance/services/ar-account-resolver.service';
import { ExpenseClaimService } from '../../src/app/finance/services/expense-claim.service';
import {
	ExpenseClaimAccountError,
	ExpenseClaimEmployeeError,
	ExpenseClaimEmptyError,
	ExpenseClaimNotDraftError,
	ExpenseClaimNotFoundError,
	ExpenseClaimTransitionError,
} from '../../src/app/finance/errors/expense.errors';

const ORG = 'org-1';
const ACTOR = 'user-1';
const ctx = { organizationId: ORG, actorUserId: ACTOR };

function account(
	id: string,
	code: string,
	overrides: Partial<TChartOfAccountSelect> = {},
): TChartOfAccountSelect {
	return {
		id,
		organizationId: ORG,
		code,
		name: code,
		accountType: 'asset',
		normalBalance: 'debit',
		parentAccountId: null,
		level: 1,
		isPostable: true,
		isSystem: false,
		isActive: true,
		cashFlowCategory: null,
		description: null,
		createdAt: new Date(),
		updatedAt: new Date(),
		deletedAt: null,
		...overrides,
	} as TChartOfAccountSelect;
}

type TLimit = { travelCategory: TravelCategory; unit: 'per_line' | 'per_day' | 'per_night'; limitAmount: number };

function makeHarness(
	employeeStatus = 'active',
	options: { tasks?: Array<{ userId: string; projectId: string }>; limits?: TLimit[] } = {},
) {
	const accounts = new Map<string, TChartOfAccountSelect>([
		['acc-exp', account('acc-exp', '5-1000', { name: 'Operating expense', accountType: 'expense' })],
		['acc-exp-2', account('acc-exp-2', '5-1100', { name: 'Travel expense', accountType: 'expense' })],
		['acc-claim', account('acc-claim', '2-1200', { name: 'Expense claims payable', accountType: 'liability', normalBalance: 'credit' })],
		['acc-tax-in', account('acc-tax-in', '1-1800', { name: 'Input tax' })],
		['acc-rev', account('acc-rev', '4-1000', { name: 'Revenue', accountType: 'revenue', normalBalance: 'credit' })],
		['acc-inactive', account('acc-inactive', '5-9999', { name: 'Old expense', accountType: 'expense', isActive: false })],
	]);
	const periods = new Map<string, TAccountingPeriodSelect>([
		[
			'per-2026-01',
			{
				id: 'per-2026-01',
				organizationId: ORG,
				code: '2026-01',
				periodYear: 2026,
				periodMonth: 1,
				startDate: '2026-01-01',
				endDate: '2026-01-31',
				status: 'open',
				closedBy: null,
				closedAt: null,
				reopenedBy: null,
				reopenedAt: null,
				createdAt: new Date(),
				updatedAt: new Date(),
				deletedAt: null,
			} as TAccountingPeriodSelect,
		],
	]);
	// M09-19: a portal claim is dated today (Jakarta), so the current month is open too.
	const [thisYear, thisMonth] = new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 7).split('-').map(Number);
	periods.set('per-current', { ...periods.get('per-2026-01')!, id: 'per-current', periodYear: thisYear!, periodMonth: thisMonth! });
	const entries = new Map<string, TJournalEntrySelect>();
	const journalLinesRows: TJournalLineSelect[] = [];
	const claims = new Map<string, TExpenseClaimSelect>();
	const claimItems: TExpenseClaimItemSelect[] = [];
	let seq = 0;
	const id = (p: string) => `${p}-${++seq}`;
	const now = () => new Date();

	const repo = {
		// chart of accounts
		findAccountById: async (_o: string, id: string) => accounts.get(id) ?? null,
		findAccountByCode: async (_o: string, code: string) =>
			[...accounts.values()].find((a) => a.code === code) ?? null,
		// periods
		findPeriodByMonth: async (_o: string, y: number, m: number) =>
			[...periods.values()].find((p) => p.periodYear === y && p.periodMonth === m) ?? null,
		// journal
		findPostedEntryByIdempotencyKey: async (_o: string, key: string) =>
			[...entries.values()].find((e) => e.idempotencyKey === key) ?? null,
		findEntryById: async (_o: string, id: string) => entries.get(id) ?? null,
		findEntryBySource: async (_o: string, sourceType: string, sourceId: string) =>
			[...entries.values()].find(
				(e) => e.sourceType === sourceType && e.sourceId === sourceId,
			) ?? null,
		findLinesByEntryId: async (_o: string, entryId: string) =>
			journalLinesRows.filter((l) => l.journalEntryId === entryId),
		insertEntry: async (row: Record<string, unknown>) => {
			const created = {
				id: id('je'),
				organizationId: ORG,
				reversedByEntryId: null,
				preparedBy: null,
				submittedAt: null,
				approvedBy: null,
				approvedAt: null,
				createdAt: now(),
				updatedAt: now(),
				deletedAt: null,
				...row,
			} as TJournalEntrySelect;
			entries.set(created.id, created);
			return created;
		},
		insertLines: async (rows: Array<Record<string, unknown>>) =>
			rows.map((row) => {
				const created = { id: id('jl'), createdAt: now(), updatedAt: now(), deletedAt: null, ...row } as TJournalLineSelect;
				journalLinesRows.push(created);
				return created;
			}),
		// expense claims
		insertExpenseClaim: async (row: Record<string, unknown>) => {
			const created = {
				id: id('ec'),
				submittedBy: null,
				submittedAt: null,
				approvedBy: null,
				approvedAt: null,
				paymentId: null,
				notes: null,
				createdAt: now(),
				updatedAt: now(),
				deletedAt: null,
				...row,
			} as TExpenseClaimSelect;
			claims.set(created.id, created);
			return created;
		},
		findExpenseClaimById: async (_o: string, id: string) => claims.get(id) ?? null,
		updateExpenseClaim: async (_o: string, id: string, patch: Record<string, unknown>) => {
			const row = claims.get(id);
			if (!row) return null;
			Object.assign(row, patch);
			return row;
		},
		paginate: async () => ({
			data: [...claims.values()],
			meta: { page: 1, limit: 20, total: claims.size, totalPages: 1 },
		}),
		insertExpenseClaimItems: async (rows: Array<Record<string, unknown>>) =>
			rows.map((row) => {
				const created = { id: id('eci'), createdAt: now(), updatedAt: now(), deletedAt: null, ...row } as TExpenseClaimItemSelect;
				claimItems.push(created);
				return created;
			}),
		findExpenseClaimItems: async (_o: string, claimId: string) =>
			claimItems.filter((row) => row.expenseClaimId === claimId && row.deletedAt == null),
		deleteExpenseClaimItems: async (_o: string, claimId: string) => {
			for (const row of claimItems) {
				if (row.expenseClaimId === claimId && row.deletedAt == null) row.deletedAt = now();
			}
		},
	};

	const numbering = {
		next: async (type: string) => `${type}-${String(++seq).padStart(6, '0')}`,
	} as unknown as never;

	const tx = new Proxy({} as never, {}) as never;
	const dbLike = {
		transaction: async (fn: (tx: never) => unknown) => fn(tx),
	} as unknown as BunSQLDatabase;

	const employees = {
		findEmployeeById: async (id: string) =>
			id === 'emp-1'
				? { id, organizationId: ORG, employmentStatus: employeeStatus, userId: null }
				: null,
	};

	const posting = new PostingService(dbLike, repo as never, repo as never, repo as never, numbering);
	const resolver = new ArAccountResolverService(fixturePostingRules(repo as never));

	// M09-19: the project contract, the budget check and the travel service.
	const tasks = options.tasks ?? [{ userId: 'fahri', projectId: 'prj-1' }];
	const projectCosts: Array<Record<string, any>> = [];
	const budgetChecks: Array<{ projectId: string; amount: number }> = [];
	const stored: string[] = [];
	const projects = {
		getProject: async (id: string) => (id.startsWith('prj-') ? ({ id } as never) : null),
		recordTravelCosts: async (rows: Array<Record<string, any>>) => {
			projectCosts.push(...rows);
		},
	};
	const travel = new TravelSettingService(
		{
			findSettings: async () => null,
			listLimits: async () => (options.limits ?? []).map((limit, index) => ({ id: `lim-${index}`, ...limit })) as never,
			saveSettings: async () => ({}) as never,
			insertLimit: async () => undefined,
			updateLimit: async () => undefined,
			removeLimit: async () => undefined,
		},
		{ run: <T>(work: (tx: never) => Promise<T>) => work(tx) } as never,
		{
			put: async (key: string) => {
				stored.push(key);
			},
			presignGet: (key: string) => `https://files.test/${key}`,
		},
		{ resolveAccountId: async () => 'acc-exp-2' },
		{ findAccountById: async (_o: string, id: string) => accounts.get(id) ?? null },
	);
	const service = new ExpenseClaimService(
		dbLike,
		repo as never,
		repo as never,
		repo as never,
		posting,
		resolver,
		numbering,
		employees,
		projects,
		{ check: async (input: { projectId: string; amount: number }) => void budgetChecks.push(input) } as never,
		travel,
		// ADR-0035: the task module facade, by employee (emp-1 is Fahri's login).
		{
			hasTaskInProject: async (employeeId: string, projectId: string) =>
				tasks.some((task) => task.userId === (employeeId === 'emp-1' ? 'fahri' : employeeId) && task.projectId === projectId),
		},
	);

	return { service, posting, claims, claimItems, entries, journalLinesRows, accounts, projectCosts, budgetChecks, stored };
}

const line = (categoryCode: string, amount: number, taxAmount = 0) => ({
	expenseDate: '2026-01-05',
	categoryCode,
	description: null,
	amount,
	taxAmount,
});

async function draft(h: ReturnType<typeof makeHarness>, items = [line('5-1000', 100_000)]) {
	return h.service.create(ctx, {
		employeeId: 'emp-1',
		claimDate: '2026-01-10',
		notes: null,
		items,
	});
}

describe('expense claims (ERP-0013)', () => {
	let h: ReturnType<typeof makeHarness>;
	beforeEach(() => {
		h = makeHarness();
	});

	test('create derives the total from the lines and keeps the claim a draft', async () => {
		const claim = await draft(h, [line('5-1000', 100_000), line('5-1100', 25_000, 2_750)]);
		expect(claim.status).toBe('draft');
		expect(claim.totalAmount).toBe(127_750);
		expect(claim.code).toContain('expense_claim-');
		expect(claim.items).toHaveLength(2);
		expect(h.entries.size).toBe(0);
	});

	test('approve posts DR expense / CR claims payable and is idempotent', async () => {
		const claim = await draft(h);
		await h.service.submit(ctx, claim.id);
		await h.service.approve(ctx, claim.id);

		expect(h.entries.size).toBe(1);
		const [entry] = [...h.entries.values()];
		expect(entry!.idempotencyKey).toBe(`expense_claim:${claim.id}`);
		expect(entry!.sourceType).toBe('expense_claim');
		const lines = h.journalLinesRows;
		expect(lines).toHaveLength(2);
		const expense = lines.find((l) => l.accountId === 'acc-exp')!;
		const payable = lines.find((l) => l.accountId === 'acc-claim')!;
		expect(expense.debit).toBe(100_000);
		expect(expense.credit).toBe(0);
		expect(payable.credit).toBe(100_000);
		expect(payable.debit).toBe(0);

		// Replaying the same posting payload returns the original entry.
		const replay = await h.posting.post({} as never, {
			organizationId: ORG,
			entryDate: '2026-01-10',
			sourceModule: 'finance',
			sourceType: 'expense_claim',
			sourceId: claim.id,
			idempotencyKey: `expense_claim:${claim.id}`,
			lines: [],
		});
		expect(replay.replayed).toBe(true);
		expect(h.entries.size).toBe(1);
	});

	test('input tax adds a third line and lines sharing an account are merged', async () => {
		const claim = await draft(h, [
			line('5-1000', 100_000, 11_000),
			line('5-1000', 50_000),
			line('5-1100', 20_000),
		]);
		await h.service.submit(ctx, claim.id);
		await h.service.approve(ctx, claim.id);

		const lines = h.journalLinesRows;
		expect(lines).toHaveLength(4);
		expect(lines.find((l) => l.accountId === 'acc-exp')!.debit).toBe(150_000);
		expect(lines.find((l) => l.accountId === 'acc-exp-2')!.debit).toBe(20_000);
		expect(lines.find((l) => l.accountId === 'acc-tax-in')!.debit).toBe(11_000);
		expect(lines.find((l) => l.accountId === 'acc-claim')!.credit).toBe(181_000);
		const debit = lines.reduce((s, l) => s + l.debit, 0);
		const credit = lines.reduce((s, l) => s + l.credit, 0);
		expect(debit).toBe(credit);
	});

	test('submit rejects a claim without lines', async () => {
		const claim = await draft(h);
		for (const row of h.claimItems) row.deletedAt = new Date();
		await expect(h.service.submit(ctx, claim.id)).rejects.toBeInstanceOf(ExpenseClaimEmptyError);
	});

	test('the state machine refuses illegal transitions', async () => {
		const claim = await draft(h);
		await expect(h.service.approve(ctx, claim.id)).rejects.toBeInstanceOf(ExpenseClaimTransitionError);
		await h.service.submit(ctx, claim.id);
		await h.service.approve(ctx, claim.id);
		await expect(h.service.cancel(ctx, claim.id)).rejects.toBeInstanceOf(ExpenseClaimTransitionError);
		await expect(h.service.reject(ctx, claim.id)).rejects.toBeInstanceOf(ExpenseClaimTransitionError);
	});

	test('a submitted claim can no longer be edited', async () => {
		const claim = await draft(h);
		await h.service.submit(ctx, claim.id);
		await expect(
			h.service.update(ctx, claim.id, { notes: 'late edit' }),
		).rejects.toBeInstanceOf(ExpenseClaimNotDraftError);
	});

	test('a rejected claim reopens as a draft when edited', async () => {
		const claim = await draft(h);
		await h.service.submit(ctx, claim.id);
		await h.service.reject(ctx, claim.id);
		const edited = await h.service.update(ctx, claim.id, { items: [line('5-1100', 75_000)] });
		expect(edited.status).toBe('draft');
		expect(edited.totalAmount).toBe(75_000);
		expect(edited.items).toHaveLength(1);
	});

	test('a terminated employee is refused at create time', async () => {
		const terminated = makeHarness('terminated');
		await expect(draft(terminated)).rejects.toBeInstanceOf(ExpenseClaimEmployeeError);
	});

	test('approve refuses a category that is not an active expense account', async () => {
		const claim = await draft(h, [line('4-1000', 10_000)]);
		await h.service.submit(ctx, claim.id);
		await expect(h.service.approve(ctx, claim.id)).rejects.toBeInstanceOf(ExpenseClaimAccountError);

		const inactive = await draft(h, [line('5-9999', 10_000)]);
		await h.service.submit(ctx, inactive.id);
		await expect(h.service.approve(ctx, inactive.id)).rejects.toBeInstanceOf(ExpenseClaimAccountError);
	});
});

describe('M09-19 travel claim from the employee portal (BP-1 b, BP-3, BP-4)', () => {
	const fahriCtx = { organizationId: ORG, actorUserId: 'fahri' };
	const fahri = { id: 'emp-1', userId: 'fahri' };
	const jpeg = () => new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70])], 'nota.jpg', { type: 'image/jpeg' });
	const hotel = (overrides: Record<string, unknown> = {}) => ({
		expenseDate: '2026-01-06',
		travelCategory: 'accommodation' as const,
		transportKind: null,
		nights: 1,
		description: 'Hotel Surabaya',
		amount: 50_000_000,
		overLimitReason: null,
		...overrides,
	});
	const limits: TLimit[] = [{ travelCategory: 'accommodation', unit: 'per_night', limitAmount: 40_000_000 }];

	test('the claim needs a project where the employee holds a task', async () => {
		const h = makeHarness('active', { limits });
		const input = { projectId: 'prj-2', notes: null, items: [hotel({ overLimitReason: 'Hanya hotel ini yang dekat lokasi' })] };
		await expect(h.service.requestOwn(fahriCtx, fahri, input, new Map([[0, jpeg()]]))).rejects.toBeInstanceOf(TravelNoProjectTaskError);
		expect(h.claims.size).toBe(0);
	});

	test('over the limit needs a reason; receipts are required; the claim is submitted in one step and budget-checked', async () => {
		const h = makeHarness('active', { limits });
		const input = (reason: string | null) => ({ projectId: 'prj-1', notes: null, items: [hotel({ overLimitReason: reason })] });
		await expect(h.service.requestOwn(fahriCtx, fahri, input(null), new Map([[0, jpeg()]]))).rejects.toBeInstanceOf(TravelReasonRequiredError);
		await expect(h.service.requestOwn(fahriCtx, fahri, input('Hanya hotel ini yang dekat lokasi'), new Map())).rejects.toBeInstanceOf(
			TravelReceiptRequiredError,
		);
		const claim = await h.service.requestOwn(fahriCtx, fahri, input('Hanya hotel ini yang dekat lokasi'), new Map([[0, jpeg()]]));
		expect(claim).toMatchObject({ status: 'submitted', submittedBy: 'fahri', employeeId: 'emp-1', projectId: 'prj-1', totalAmount: 50_000_000 });
		expect(claim.items[0]).toMatchObject({
			travelCategory: 'accommodation',
			categoryCode: '5-1100',
			isOverLimit: true,
			limitAmount: 40_000_000,
			overLimitReason: 'Hanya hotel ini yang dekat lokasi',
			receiptFileName: 'nota.jpg',
		});
		expect(claim.items[0]!.receiptUrl).toBe(`https://files.test/${h.stored[0]}`);
		expect(h.budgetChecks).toEqual([{ projectId: 'prj-1', amount: 50_000_000 }]);
	});

	test('approval posts the claim and records each travel line as a project cost of the employee', async () => {
		const h = makeHarness('active', { limits });
		const claim = await h.service.requestOwn(
			fahriCtx,
			fahri,
			{
				projectId: 'prj-1',
				notes: null,
				items: [
					hotel({ overLimitReason: 'Hanya hotel ini yang dekat lokasi' }),
					{ ...hotel(), travelCategory: 'meal' as const, nights: null, description: 'Konsumsi', amount: 7_500_000 },
				],
			},
			new Map([[0, jpeg()]]),
		);
		await h.service.approve(ctx, claim.id);
		const [entry] = [...h.entries.values()];
		expect(h.journalLinesRows.find((row) => row.accountId === 'acc-exp-2')).toMatchObject({ debit: 57_500_000, projectId: 'prj-1' });
		expect(h.projectCosts).toEqual([
			expect.objectContaining({
				projectId: 'prj-1',
				category: 'accommodation',
				employeeId: 'emp-1',
				amount: 50_000_000,
				paymentSource: 'employee_claim',
				sourceType: 'expense_claim',
				reference: claim.code,
				journalEntryId: entry!.id,
				actorUserId: ACTOR,
			}),
			expect.objectContaining({ category: 'meal', amount: 7_500_000, receipt: null }),
		]);
	});

	test('a plain ERP claim records no project cost', async () => {
		const h = makeHarness();
		const claim = await draft(h);
		await h.service.submit(ctx, claim.id);
		await h.service.approve(ctx, claim.id);
		expect(h.projectCosts).toHaveLength(0);
	});

	test('the employee sees and withdraws only their own claim', async () => {
		const h = makeHarness('active', { limits: [] });
		const claim = await h.service.requestOwn(
			fahriCtx,
			fahri,
			{ projectId: 'prj-1', notes: null, items: [hotel({ amount: 30_000_000 })] },
			new Map([[0, jpeg()]]),
		);
		await expect(h.service.getOwn(ORG, 'emp-9', claim.id)).rejects.toBeInstanceOf(ExpenseClaimNotFoundError);
		await expect(h.service.cancelOwn(ctx, 'emp-9', claim.id)).rejects.toBeInstanceOf(ExpenseClaimNotFoundError);
		expect((await h.service.getOwn(ORG, 'emp-1', claim.id)).items).toHaveLength(1);
		expect((await h.service.cancelOwn(fahriCtx, 'emp-1', claim.id)).status).toBe('cancelled');
		await expect(h.service.cancelOwn(fahriCtx, 'emp-1', claim.id)).rejects.toBeInstanceOf(ExpenseClaimTransitionError);
	});
});

describe('M09-19 portal travel form (multipart)', () => {
	test('payload JSON + receipt_<n> files; a broken payload is a validation error', () => {
		const receipt = new File([new Uint8Array([1])], 'nota.jpg');
		const payload = JSON.stringify({
			projectId: '0190a3b0-0000-7000-8000-000000000001',
			items: [{ expenseDate: '2026-12-01', travelCategory: 'accommodation', nights: 1, description: 'Hotel', amount: 50_000_000 }],
		});
		const parsed = parseTravelForm({ payload, receipt_0: receipt, receipt_x: receipt, receipt_1: 'not a file' }, ownClaimSchema);
		expect(parsed.input.items[0]).toMatchObject({ travelCategory: 'accommodation', nights: 1, transportKind: null, overLimitReason: null });
		expect([...parsed.receipts.keys()]).toEqual([0]);
		expect(() => parseTravelForm({ payload: '{not json' }, ownClaimSchema)).toThrow();
		// Nights are required for a hotel line and refused elsewhere; a transport detail only on transport.
		const line = (extra: Record<string, unknown>) =>
			ownClaimSchema.safeParse({
				projectId: '0190a3b0-0000-7000-8000-000000000001',
				items: [{ expenseDate: '2026-12-01', description: 'x', amount: 1, ...extra }],
			}).success;
		expect(line({ travelCategory: 'accommodation' })).toBe(false);
		expect(line({ travelCategory: 'meal', nights: 2 })).toBe(false);
		expect(line({ travelCategory: 'meal', transportKind: 'toll' })).toBe(false);
		expect(line({ travelCategory: 'transport', transportKind: 'toll' })).toBe(true);
	});
});
