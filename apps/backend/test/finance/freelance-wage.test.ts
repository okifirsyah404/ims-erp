/**
 * M09-18 (KL-4): paying a freelance wage from the B-45 recap.
 *
 * Real posting service, payment service, wage ledger, recap and wage service
 * over in-memory repositories (same harness style as `expense-flows.test.ts`).
 * Covers: the accrual journal per project (Dr Upah Tenaga Lepas Proyek / Cr
 * Utang Upah Tenaga Lepas), the labor costs that make the project cost grow,
 * the executed disbursement (allocation `freelance_wage`, cash against the
 * wage payable), days never paid twice, lump sums, the void that reverses
 * everything, and the payment-side validation of the new payable type.
 */
import 'reflect-metadata';
import { beforeEach, describe, expect, test } from 'bun:test';
import type { BunSQLDatabase } from 'drizzle-orm/bun-sql/postgres';
import type {
	TAccountingPeriodSelect,
	TChartOfAccountSelect,
	TJournalEntrySelect,
	TJournalLineSelect,
} from '@drizzle/schemas/finance.schema';
import type {
	TEmployeeSelect,
	TFreelanceWageDaySelect,
	TFreelanceWageSelect,
} from '@drizzle/schemas/human-resource.schema';
import type { TPaymentAllocationSelect, TPaymentSelect } from '@drizzle/schemas/payment.schema';
import { rupiah } from '@ims-erp/common/money';
import { fixturePostingRules } from './posting-rules.fixture';
import { PostingService } from '../../src/app/finance/services/posting.service';
import { FreelanceWageLedgerService } from '../../src/app/finance/services/freelance-wage-ledger.service';
import { PaymentService } from '../../src/app/payment/services/payment.service';
import { PaymentOverAllocationError, PaymentTargetNotIssuedError } from '../../src/app/payment/errors/payment.errors';
import { FreelancePayService } from '../../src/app/human-resource/services/freelance-pay.service';
import { FreelanceWageService } from '../../src/app/human-resource/services/freelance-wage.service';
import { ExportedFreelanceWageService } from '../../src/app/human-resource/services/exported-freelance-wage.service';
import type { IFreelanceWageRepository } from '../../src/app/human-resource/contracts/freelance-wage.contract';
import { freelanceWagePaySchema } from '../../src/app/human-resource/contracts/freelance-wage.contract';
import { FreelanceWageError } from '../../src/app/human-resource/errors/hr.errors';
import { DEFAULT_POSTING_RULE_CODES } from '../../src/app/finance/constants/posting-roles';

const ORG = 'org-1';
const BELLA = 'user-bella';
const ADE = '0190a1b2-0000-7000-8000-0000000000a1';
const BUDI = '0190a1b2-0000-7000-8000-0000000000b2';
const PERMANENT = '0190a1b2-0000-7000-8000-0000000000c3';
const P1 = '0190a1b2-0000-7000-8000-0000000000e1';
const P2 = '0190a1b2-0000-7000-8000-0000000000e2';
const CASH = '0190a1b2-0000-7000-8000-0000000000d1';
const RATE = rupiah(200_000);

const ctx = { actorUserId: BELLA, scope: { organizationId: ORG, all: false }, canReadPrivate: false };

const CODES: Record<string, string> = {
	freelance_wage_expense: DEFAULT_POSTING_RULE_CODES.freelance_wage_expense!,
	freelance_wage_payable: DEFAULT_POSTING_RULE_CODES.freelance_wage_payable!,
};

function account(id: string, code: string, accountType = 'expense'): TChartOfAccountSelect {
	return {
		id,
		organizationId: ORG,
		code,
		name: code,
		accountType,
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
	} as TChartOfAccountSelect;
}

const person = (id: string, code: string, extra: Partial<TEmployeeSelect>) =>
	({ id, employeeCode: code, fullName: code, employmentStatus: 'active', employmentType: 'freelance', ...extra }) as TEmployeeSelect;

/** Five check-in days with a daily report (3 Nov has two projects) and one without a report. */
const VISITS = [
	{ employeeId: ADE, businessDate: '2026-11-02', projectId: P1, projectCode: '0001/PRJ' },
	{ employeeId: ADE, businessDate: '2026-11-03', projectId: P1, projectCode: '0001/PRJ' },
	{ employeeId: ADE, businessDate: '2026-11-03', projectId: P2, projectCode: '0002/PRJ' },
	{ employeeId: ADE, businessDate: '2026-11-04', projectId: P1, projectCode: '0001/PRJ' },
	{ employeeId: ADE, businessDate: '2026-11-05', projectId: P1, projectCode: '0001/PRJ' },
	{ employeeId: ADE, businessDate: '2026-11-06', projectId: P1, projectCode: '0001/PRJ' },
	{ employeeId: ADE, businessDate: '2026-11-07', projectId: P1, projectCode: '0001/PRJ' },
];
const REPORTS = ['2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05', '2026-11-06'].map((reportDate) => ({ employeeId: ADE, reportDate }));

function makeHarness() {
	let seq = 0;
	const id = (p: string) => `${p}-${++seq}`;
	const now = () => new Date();

	// --- finance --------------------------------------------------------------
	const accounts = new Map<string, TChartOfAccountSelect>([
		['acc-wage', account('acc-wage', CODES.freelance_wage_expense)],
		['acc-wage-payable', account('acc-wage-payable', CODES.freelance_wage_payable, 'liability')],
	]);
	const period = {
		id: 'per-2026-11',
		organizationId: ORG,
		code: '2026-11',
		periodYear: 2026,
		periodMonth: 11,
		startDate: '2026-11-01',
		endDate: '2026-11-30',
		status: 'open',
	} as TAccountingPeriodSelect;
	const entries = new Map<string, TJournalEntrySelect>();
	const lines: TJournalLineSelect[] = [];
	const ledgerRepo = {
		findAccountById: async (_o: string, accountId: string) => accounts.get(accountId) ?? null,
		findAccountByCode: async (_o: string, code: string) => [...accounts.values()].find((a) => a.code === code) ?? null,
		findPeriodByMonth: async (_o: string, y: number, m: number) => (y === 2026 && m === 11 ? period : null),
		findPostedEntryByIdempotencyKey: async (_o: string, key: string) => [...entries.values()].find((e) => e.idempotencyKey === key) ?? null,
		findEntryById: async (_o: string, entryId: string) => entries.get(entryId) ?? null,
		findLinesByEntryId: async (_o: string, entryId: string) => lines.filter((l) => l.journalEntryId === entryId),
		insertEntry: async (row: Record<string, unknown>) => {
			const created = { id: id('je'), reversedByEntryId: null, createdAt: now(), updatedAt: now(), deletedAt: null, ...row } as TJournalEntrySelect;
			entries.set(created.id, created);
			return created;
		},
		insertLines: async (rows: Array<Record<string, unknown>>) =>
			rows.map((row) => {
				const created = { id: id('jl'), createdAt: now(), updatedAt: now(), deletedAt: null, ...row } as TJournalLineSelect;
				lines.push(created);
				return created;
			}),
		markReversed: async (_o: string, entryId: string, reversalId: string) => {
			const entry = entries.get(entryId);
			if (entry) Object.assign(entry, { status: 'reversed', reversedByEntryId: reversalId });
		},
	};
	const numbering = { next: async (type: string) => `${type}-${String(++seq).padStart(4, '0')}` } as never;
	const tx = {} as never;
	const dbLike = { transaction: async (fn: (t: never) => unknown) => fn(tx) } as unknown as BunSQLDatabase;
	const posting = new PostingService(dbLike, ledgerRepo as never, ledgerRepo as never, ledgerRepo as never, numbering, undefined, fixturePostingRules(ledgerRepo, CODES));
	const ledger = new FreelanceWageLedgerService(posting);

	// --- HR wages ---------------------------------------------------------------
	const wages = new Map<string, TFreelanceWageSelect>();
	const days: TFreelanceWageDaySelect[] = [];
	const wageRepo: IFreelanceWageRepository = {
		insert: async (row) => {
			const created = { id: id('wage'), createdAt: now(), updatedAt: now(), deletedAt: null, journalEntryId: null, paymentId: null, paidAt: null, voidedBy: null, voidedAt: null, voidReason: null, ...row } as TFreelanceWageSelect;
			wages.set(created.id, created);
			return created;
		},
		insertDays: async (rows) => {
			for (const row of rows) {
				if (days.some((day) => !day.deletedAt && day.employeeId === row.employeeId && day.workDate === row.workDate)) throw new Error('unique violation');
				days.push({ id: id('day'), createdAt: now(), updatedAt: now(), deletedAt: null, ...row } as TFreelanceWageDaySelect);
			}
		},
		findById: async (o, wageId) => {
			const wage = wages.get(wageId);
			return wage && (o === null || wage.organizationId === o) ? wage : null;
		},
		lockById: async (o, wageId) => wageRepo.findById(o, wageId),
		update: async (wageId, patch) => {
			const wage = wages.get(wageId);
			return wage ? Object.assign(wage, patch) : null;
		},
		releaseDays: async (wageId) => {
			for (const day of days) if (day.freelanceWageId === wageId) day.deletedAt = now();
		},
		paidDays: async (ids, from, to) =>
			days
				.filter((day) => !day.deletedAt && ids.includes(day.employeeId) && day.workDate >= from && day.workDate <= to)
				.map((day) => ({ employeeId: day.employeeId, workDate: day.workDate, freelanceWageId: day.freelanceWageId })),
		daysOf: async (ids) => days.filter((day) => ids.includes(day.freelanceWageId)),
		listForPeriod: async (ids) => [...wages.values()].filter((wage) => ids.includes(wage.employeeId)),
		pageForEmployee: async (employeeId) => {
			const rows = [...wages.values()].filter((wage) => wage.employeeId === employeeId);
			return { rows, total: rows.length };
		},
	};
	const exported = new ExportedFreelanceWageService(wageRepo);

	// --- payment ----------------------------------------------------------------
	const payments = new Map<string, TPaymentSelect>();
	const allocations: TPaymentAllocationSelect[] = [];
	const paymentRepo = {
		findById: async (_o: string, paymentId: string) => payments.get(paymentId) ?? null,
		insert: async (row: Record<string, unknown>) => {
			const created = { id: id('pay'), createdAt: now(), updatedAt: now(), deletedAt: null, ...row } as TPaymentSelect;
			payments.set(created.id, created);
			return created;
		},
		update: async (_o: string, paymentId: string, patch: Record<string, unknown>) => {
			const payment = payments.get(paymentId);
			return payment ? Object.assign(payment, patch) : null;
		},
		syncAllocations: async (_o: string, paymentId: string, rows: Array<{ payableType: string; payableId: string; amount: number }>) => {
			for (const row of rows) allocations.push({ id: id('alloc'), organizationId: ORG, paymentId, allocatedAt: now(), createdAt: now(), updatedAt: now(), deletedAt: null, ...row } as TPaymentAllocationSelect);
			return allocations.filter((a) => a.paymentId === paymentId);
		},
		listAllocations: async (_o: string, paymentId: string) => allocations.filter((a) => a.paymentId === paymentId),
	};
	const movements: Array<{ direction: string; amount: number; counterpartRole?: string; sourceType: string }> = [];
	const settlement = {
		postCashMovement: async (input: { direction: string; amount: number; counterpartRole?: string; sourceType: string }) => {
			movements.push({ direction: input.direction, amount: input.amount, counterpartRole: input.counterpartRole, sourceType: input.sourceType });
		},
	};
	const paymentService = new PaymentService(dbLike, paymentRepo as never, settlement as never, numbering, undefined, undefined, exported);

	// --- project + recap ----------------------------------------------------------
	const costs: Array<{ projectId: string; employeeId: string; amount: number; category: string; journalEntryId: string; voidedAt: Date | null }> = [];
	const projects = {
		getProject: async (projectId: string) => ([P1, P2].includes(projectId) ? ({ id: projectId } as never) : null),
		recordLaborCosts: async (rows: Array<{ projectId: string; employeeId: string; amount: number; journalEntryId: string }>) => {
			for (const row of rows) costs.push({ ...row, category: 'labor', voidedAt: null });
		},
		voidLaborCosts: async (journalEntryId: string) => {
			const hits = costs.filter((cost) => cost.journalEntryId === journalEntryId && !cost.voidedAt);
			for (const cost of hits) cost.voidedAt = now();
			return hits.length;
		},
	};
	const people = [
		person(ADE, 'ADE', { freelanceRateType: 'daily', freelanceDailyRate: RATE }),
		person(BUDI, 'BUDI', { freelanceRateType: 'lump_sum', freelanceDailyRate: null }),
	];
	const employees = { listFreelance: async () => people };
	const recap = new FreelancePayService(
		employees,
		{ verifiedSiteDays: async () => VISITS },
		{ listBetween: async () => REPORTS as never },
		wageRepo,
	);
	const service = new FreelanceWageService(
		wageRepo,
		employees,
		recap,
		projects as never,
		ledger,
		paymentService,
		{ run: async (work) => work(tx) },
	);

	/** Σ of the live labor costs of a project: the "Biaya" of the project detail. */
	const projectCost = (projectId: string) => costs.filter((c) => c.projectId === projectId && !c.voidedAt).reduce((s, c) => s + c.amount, 0);
	return { service, recap, paymentService, wages, days, entries, lines, payments, allocations, movements, costs, projectCost, exported };
}

const payDaily = (body: Partial<Record<string, unknown>> = {}) =>
	freelanceWagePaySchema.parse({
		rateType: 'daily',
		employeeId: ADE,
		from: '2026-11-01',
		to: '2026-11-30',
		cashBankAccountId: CASH,
		paymentDate: '2026-11-30',
		...body,
	});

let h: ReturnType<typeof makeHarness>;
beforeEach(() => {
	h = makeHarness();
});

describe('freelance wage — daily (UAT 1 and 2)', () => {
	test('Bella pays Ade 5 valid days: wage paid, project cost grows by the wage, cash out against the wage payable', async () => {
		const before = await h.recap.summary(ctx.scope, '2026-11-01', '2026-11-30');
		const ade = before.rows.find((row) => row.employeeId === ADE)!;
		expect(ade).toMatchObject({ checkInDays: 6, validDays: 5, unpaidDays: 5, paidDays: 0, unpaidAmount: rupiah(1_000_000) });

		const wage = await h.service.pay(ctx, payDaily());
		expect(wage).toMatchObject({ status: 'paid', rateType: 'daily', validDays: 5, dailyRate: RATE, amount: rupiah(1_000_000) });
		expect(wage.days.map((day) => day.workDate)).toEqual(['2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05', '2026-11-06']);

		// UAT 2: the project cost grows by the wage, split over the projects of each day.
		expect(h.projectCost(P1)).toBe(rupiah(900_000));
		expect(h.projectCost(P2)).toBe(rupiah(100_000));
		expect(h.projectCost(P1) + h.projectCost(P2)).toBe(wage.amount);

		// Accrual: Dr Upah Tenaga Lepas Proyek per project / Cr Utang Upah Tenaga Lepas.
		const accrual = h.entries.get(wage.journalEntryId!)!;
		expect(accrual.eventType).toBe('payroll.freelance_wage_recorded');
		const accrualLines = h.lines.filter((line) => line.journalEntryId === accrual.id);
		expect(accrualLines.filter((line) => line.accountId === 'acc-wage').map((line) => [line.projectId, line.debit])).toEqual([
			[P1, rupiah(900_000)],
			[P2, rupiah(100_000)],
		]);
		expect(accrualLines.find((line) => line.accountId === 'acc-wage-payable')?.credit).toBe(rupiah(1_000_000));

		// Payment: executed disbursement allocated to the wage, cash against the wage payable.
		const payment = h.payments.get(wage.paymentId!)!;
		expect(payment).toMatchObject({ status: 'executed', paymentType: 'disbursement', counterpartyType: 'employee', counterpartyId: ADE, amount: rupiah(1_000_000) });
		expect(h.allocations).toEqual([expect.objectContaining({ paymentId: payment.id, payableType: 'freelance_wage', payableId: wage.id, amount: rupiah(1_000_000) })]);
		expect(h.movements).toEqual([{ direction: 'out', amount: rupiah(1_000_000), counterpartRole: 'freelance_wage_payable', sourceType: 'payment' }]);

		// The recap now shows the days as paid.
		const after = (await h.recap.summary(ctx.scope, '2026-11-01', '2026-11-30')).rows.find((row) => row.employeeId === ADE)!;
		expect(after).toMatchObject({ paidDays: 5, unpaidDays: 0, unpaidAmount: 0 });
		expect(after.wages).toEqual([expect.objectContaining({ id: wage.id, status: 'paid' })]);
	});

	test('a day is never paid twice; a check-in without a daily report is not paid', async () => {
		await h.service.pay(ctx, payDaily());
		await expect(h.service.pay(ctx, payDaily())).rejects.toBeInstanceOf(FreelanceWageError);
		expect(h.days.some((day) => day.workDate === '2026-11-07')).toBe(false);
		expect(h.payments.size).toBe(1);
	});

	test('the employee portal lists the caller’s wages with their status (UAT 3)', async () => {
		const wage = await h.service.pay(ctx, payDaily());
		const mine = await h.service.mine(ADE, 1, 20);
		expect(mine.meta.total).toBe(1);
		expect(mine.data[0]).toMatchObject({ id: wage.id, status: 'paid', amount: rupiah(1_000_000) });
		expect(mine.data[0].days).toHaveLength(5);
	});

	test('refuses a non-freelance employee and the wrong rate type', async () => {
		await expect(h.service.pay(ctx, payDaily({ employeeId: PERMANENT }))).rejects.toMatchObject({ key: 'hr.freelanceWage.notFreelance' });
		await expect(h.service.pay(ctx, payDaily({ employeeId: BUDI }))).rejects.toMatchObject({ key: 'hr.freelanceWage.rateType' });
	});
});

describe('freelance wage — lump sum', () => {
	test('one job of one project: one labor cost of the amount, paid at once', async () => {
		const wage = await h.service.pay(
			ctx,
			freelanceWagePaySchema.parse({
				rateType: 'lump_sum',
				employeeId: BUDI,
				projectId: P2,
				amount: rupiah(1_500_000),
				description: 'Tarik kabel lantai 2',
				cashBankAccountId: CASH,
				paymentDate: '2026-11-20',
				paymentMethod: 'cash',
			}),
		);
		expect(wage).toMatchObject({ status: 'paid', rateType: 'lump_sum', projectId: P2, amount: rupiah(1_500_000), validDays: 0 });
		expect(h.projectCost(P2)).toBe(rupiah(1_500_000));
		expect(h.payments.get(wage.paymentId!)?.paymentMethod).toBe('cash');
	});

	test('an unknown project is refused before anything is written', async () => {
		const body = freelanceWagePaySchema.parse({
			rateType: 'lump_sum',
			employeeId: BUDI,
			projectId: '0190a1b2-0000-7000-8000-0000000000ff',
			amount: rupiah(100_000),
			description: 'x',
			cashBankAccountId: CASH,
			paymentDate: '2026-11-20',
		});
		await expect(h.service.pay(ctx, body)).rejects.toMatchObject({ key: 'hr.freelanceWage.project' });
		expect(h.wages.size).toBe(0);
	});

	test('the pay form validates the job fields', () => {
		expect(freelanceWagePaySchema.safeParse({ rateType: 'lump_sum', employeeId: BUDI, projectId: P1, amount: 0, description: 'x', cashBankAccountId: CASH, paymentDate: '2026-11-20' }).success).toBe(false);
		expect(freelanceWagePaySchema.safeParse({ rateType: 'lump_sum', employeeId: BUDI, projectId: P1, amount: 1, description: ' ', cashBankAccountId: CASH, paymentDate: '2026-11-20' }).success).toBe(false);
		expect(freelanceWagePaySchema.safeParse({ rateType: 'daily', employeeId: ADE, from: '2026-11-10', to: '2026-11-01', cashBankAccountId: CASH, paymentDate: '2026-11-20' }).success).toBe(false);
	});
});

describe('freelance wage — void', () => {
	test('voiding a paid wage reverses cash and accrual, voids its project costs and frees its days', async () => {
		const wage = await h.service.pay(ctx, payDaily());
		const voided = await h.service.void(ctx, wage.id, 'Salah periode');
		expect(voided).toMatchObject({ status: 'void', voidReason: 'Salah periode', voidedBy: BELLA });
		expect(h.payments.get(wage.paymentId!)?.status).toBe('reversed');
		expect(h.movements[h.movements.length - 1]).toEqual({ direction: 'in', amount: rupiah(1_000_000), counterpartRole: 'freelance_wage_payable', sourceType: 'payment_void' });
		expect(h.entries.get(wage.journalEntryId!)?.status).toBe('reversed');
		expect(h.projectCost(P1) + h.projectCost(P2)).toBe(0);
		const row = (await h.recap.summary(ctx.scope, '2026-11-01', '2026-11-30')).rows.find((item) => item.employeeId === ADE)!;
		expect(row).toMatchObject({ paidDays: 0, unpaidDays: 5 });
		// The freed days can be paid again.
		await expect(h.service.pay(ctx, payDaily())).resolves.toMatchObject({ status: 'paid' });
	});

	test('only a paid wage can be voided', async () => {
		const wage = await h.service.pay(ctx, payDaily());
		await h.service.void(ctx, wage.id, 'x');
		await expect(h.service.void(ctx, wage.id, 'again')).rejects.toMatchObject({ key: 'hr.freelanceWage.notPaid' });
		await expect(h.service.void(ctx, '0190a1b2-0000-7000-8000-000000000000', 'x')).rejects.toMatchObject({ key: 'hr.notFound.freelanceWage' });
	});
});

describe('payment — freelance_wage payable', () => {
	const input = (amount: number, paymentType: 'disbursement' | 'receipt' = 'disbursement') => ({
		paymentType,
		counterpartyType: 'employee' as const,
		counterpartyId: ADE,
		amount,
		paymentMethod: 'bank_transfer' as const,
		paymentDate: '2026-11-30',
		cashBankAccountId: CASH,
		referenceNumber: null,
		notes: null,
	});

	test('a paid wage is no longer payable; a receipt cannot settle a wage; the amount must be exact', async () => {
		const wage = await h.service.pay(ctx, payDaily());
		await expect(
			h.paymentService.payNow({ organizationId: ORG, actorUserId: BELLA }, input(wage.amount), [{ payableType: 'freelance_wage', payableId: wage.id, amount: wage.amount }], {}),
		).rejects.toBeInstanceOf(PaymentTargetNotIssuedError);

		h.wages.get(wage.id)!.status = 'recorded';
		await expect(
			h.paymentService.payNow({ organizationId: ORG, actorUserId: BELLA }, input(wage.amount, 'receipt'), [{ payableType: 'freelance_wage', payableId: wage.id, amount: wage.amount }], {}),
		).rejects.toBeInstanceOf(PaymentTargetNotIssuedError);
		await expect(
			h.paymentService.payNow({ organizationId: ORG, actorUserId: BELLA }, input(100), [{ payableType: 'freelance_wage', payableId: wage.id, amount: 100 }], {}),
		).rejects.toBeInstanceOf(PaymentOverAllocationError);
	});

	test('the exported facade only offers a recorded wage, in full', async () => {
		const wage = await h.service.pay(ctx, payDaily());
		expect(await h.exported.payable(ORG, wage.id)).toBeNull();
		h.wages.get(wage.id)!.status = 'recorded';
		expect(await h.exported.payable(ORG, wage.id)).toEqual({ outstanding: wage.amount, exact: true, employeeId: ADE });
		expect(await h.exported.payable('other-org', wage.id)).toBeNull();
	});
});
