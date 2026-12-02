/**
 * In-memory harness of the investor core (ERP-0254, part B1).
 *
 * Real investor services, the real finance `InvestorLedgerService` and
 * `PostingService`, the real `PaymentService` and `ExportedInvestorPayableService`
 * over in-memory repositories (same style as `test/finance/freelance-wage.test.ts`).
 * No database, queue or mailer is touched.
 */
import { mock } from 'bun:test';
import type { BunSQLDatabase } from 'drizzle-orm/bun-sql/postgres';
import type {
	TAccountingPeriodSelect,
	TChartOfAccountSelect,
	TJournalEntrySelect,
	TJournalLineSelect,
} from '@drizzle/schemas/finance.schema';
import type {
	TAgreementSelect,
	TFundTransactionSelect,
	TInvestorSelect,
	TLoanInstallmentSelect,
} from '@drizzle/schemas/investor.schema';
import type { TPaymentAllocationSelect, TPaymentSelect } from '@drizzle/schemas/payment.schema';
import { fixturePostingRules } from '../finance/posting-rules.fixture';
import { PostingService } from '../../src/app/finance/services/posting.service';
import { cashBankJournalKey } from '../../src/app/finance/services/cash-bank.service';
import { InvestorLedgerService } from '../../src/app/finance/services/investor-ledger.service';
import { DEFAULT_POSTING_RULE_CODES } from '../../src/app/finance/constants/posting-roles';
import { PaymentService } from '../../src/app/payment/services/payment.service';
import type {
	IAgreementRepository,
	IFundTransactionRepository,
	IInvestorRepository,
	ILoanInstallmentRepository,
	TInvestorPosition,
} from '../../src/app/investor/contracts/investor.repository.interface';
import { ExportedInvestorPayableService } from '../../src/app/investor/services/exported-investor-payable.service';
import { InvestorAgreementService } from '../../src/app/investor/services/investor-agreement.service';
import { InvestorFundService } from '../../src/app/investor/services/investor-fund.service';
import { InvestorPaymentService } from '../../src/app/investor/services/investor-payment.service';
import { InvestorService } from '../../src/app/investor/services/investor.service';
import type { TInvestorActor } from '../../src/app/investor/contracts/investor-actor';

export const ORG = 'org-1';
export const OWNER = 'user-aqim';
export const FINANCE = 'user-bella';
export const BANK = '0190a1b2-0000-7000-8000-0000000000d1';
export const PROJECT = '0190a1b2-0000-7000-8000-0000000000e1';

export const owner: TInvestorActor = { userId: OWNER, email: 'aqim@example.com', organizationId: ORG };
export const finance: TInvestorActor = { userId: FINANCE, email: 'bella@example.com', organizationId: ORG };

/** Account codes per posting role (the seeded defaults). */
export const CODES: Record<string, string> = {
	investor_capital: DEFAULT_POSTING_RULE_CODES.investor_capital!,
	investor_loan_payable: DEFAULT_POSTING_RULE_CODES.investor_loan_payable!,
	investor_project_fund: DEFAULT_POSTING_RULE_CODES.investor_project_fund!,
	investor_loan_return_expense: DEFAULT_POSTING_RULE_CODES.investor_loan_return_expense!,
	// B2: profit-share and project-share accruals.
	profit_distribution: DEFAULT_POSTING_RULE_CODES.profit_distribution!,
	profit_share_payable: DEFAULT_POSTING_RULE_CODES.profit_share_payable!,
	project_fund_share_expense: DEFAULT_POSTING_RULE_CODES.project_fund_share_expense!,
};

/** B2 repositories the payment facade reads (profit-share lines, settlements); the core tests pass none. */
export type TInvestorHarnessOptions = {
	periods?: ConstructorParameters<typeof ExportedInvestorPayableService>[3];
	settlements?: ConstructorParameters<typeof ExportedInvestorPayableService>[4];
};
const CASH_CODE = '1-1120';

function account(id: string, code: string): TChartOfAccountSelect {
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
	} as TChartOfAccountSelect;
}

export function makeInvestorHarness(options: TInvestorHarnessOptions = {}) {
	let seq = 0;
	/** UUID-shaped ids, so rows pass the `z.uuid()` contracts. */
	const id = (_prefix: string) => `0190a1b2-0000-7000-8000-${String(++seq).padStart(12, '0')}`;
	const now = () => new Date();
	const stamp = { createdAt: now(), updatedAt: now(), deletedAt: null };

	/* ------------------------------------------------------------- finance */
	const accounts = new Map<string, TChartOfAccountSelect>([
		['acc-cash', account('acc-cash', CASH_CODE)],
		...Object.values(CODES).map((code) => [`acc-${code}`, account(`acc-${code}`, code)] as const),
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
		findPostedEntryByIdempotencyKey: async (_o: string, key: string) =>
			[...entries.values()].find((e) => e.idempotencyKey === key) ?? null,
		findEntryById: async (_o: string, entryId: string) => entries.get(entryId) ?? null,
		findLinesByEntryId: async (_o: string, entryId: string) => lines.filter((l) => l.journalEntryId === entryId),
		insertEntry: async (row: Record<string, unknown>) => {
			const created = { id: id('je'), reversedByEntryId: null, ...stamp, ...row } as TJournalEntrySelect;
			entries.set(created.id, created);
			return created;
		},
		insertLines: async (rows: Array<Record<string, unknown>>) =>
			rows.map((row) => {
				const created = { id: id('jl'), ...stamp, ...row } as TJournalLineSelect;
				lines.push(created);
				return created;
			}),
		markReversed: async () => {},
	};
	const numbering = { next: async (type: string) => `${type}-${String(++seq).padStart(4, '0')}` };
	const tx = {} as never;
	const dbLike = { transaction: async (fn: (t: never) => unknown) => fn(tx) } as unknown as BunSQLDatabase;
	const rules = fixturePostingRules(ledgerRepo, CODES);
	const posting = new PostingService(dbLike, ledgerRepo as never, ledgerRepo as never, ledgerRepo as never, numbering as never, undefined, rules);

	/** Cash/bank double: posts the cash journal (Dr/Cr the bank GL vs the counterpart) like `CashBankService`. */
	const cashMovements: Array<{ direction: string; amount: number; counterpartAccountId: string; sourceType?: string; sourceId?: string | null }> = [];
	const cashBank = {
		postMovement: async (
			ctx: { organizationId: string },
			input: {
				cashBankAccountId: string;
				transactionDate: string;
				direction: 'in' | 'out';
				amount: number;
				counterpartAccountId: string;
				sourceType?: string;
				sourceId?: string | null;
			},
			outer?: never,
		) => {
			const code = `CB-${++seq}`;
			const isIn = input.direction === 'in';
			await posting.post(outer ?? tx, {
				organizationId: ctx.organizationId,
				entryDate: input.transactionDate,
				sourceModule: 'finance',
				sourceType: input.sourceType,
				sourceId: input.sourceId,
				idempotencyKey: cashBankJournalKey(input.cashBankAccountId, code),
				lines: [
					{ accountId: 'acc-cash', debit: isIn ? input.amount : 0, credit: isIn ? 0 : input.amount },
					{ accountId: input.counterpartAccountId, debit: isIn ? 0 : input.amount, credit: isIn ? input.amount : 0 },
				],
			});
			cashMovements.push(input);
			return { code } as never;
		},
	};
	const ledger = new InvestorLedgerService(posting, rules, cashBank, ledgerRepo as never);

	/* ----------------------------------------------------------- investor */
	const investors = new Map<string, TInvestorSelect>();
	const agreements = new Map<string, TAgreementSelect>();
	const funds = new Map<string, TFundTransactionSelect>();
	const installments = new Map<string, TLoanInstallmentSelect>();
	const revokedDevices: string[] = [];

	const agreementOf = (agreementId: string) => agreements.get(agreementId)!;
	const positionOf = (investorId: string): TInvestorPosition => {
		let capitalBalance = 0;
		let pendingWithdrawals = 0;
		let projectFundActive = 0;
		for (const fund of funds.values()) {
			if (fund.investorId !== investorId) continue;
			const agreement = agreementOf(fund.agreementId);
			if (agreement.kind === 'capital') {
				if (fund.direction === 'in' && fund.status === 'received') capitalBalance += fund.amount;
				if (fund.direction === 'out' && fund.status === 'paid') capitalBalance -= fund.amount;
				if (fund.direction === 'out' && (fund.status === 'submitted' || fund.status === 'approved')) pendingWithdrawals += fund.amount;
			}
			if (agreement.kind === 'project_fund' && agreement.status === 'active' && fund.direction === 'in' && fund.status === 'received') {
				projectFundActive += fund.amount;
			}
		}
		let loanOutstanding = 0;
		for (const row of installments.values()) {
			const agreement = agreementOf(row.agreementId);
			if (agreement.investorId === investorId && agreement.status === 'active' && row.status === 'scheduled') {
				loanOutstanding += row.principalAmount;
			}
		}
		return { investorId, capitalBalance, pendingWithdrawals, loanOutstanding, projectFundActive };
	};
	const page = <T>(rows: T[], request: { page: number; limit: number }) => ({
		meta: { page: request.page, limit: request.limit, total: rows.length, totalPages: Math.ceil(rows.length / request.limit) },
		data: rows.slice((request.page - 1) * request.limit, request.page * request.limit),
	});

	const investorRepo = {
		insert: async (row: Partial<TInvestorSelect>) => {
			const created = { id: id('ivs'), userId: null, ...stamp, ...row } as TInvestorSelect;
			investors.set(created.id, created);
			return created;
		},
		findById: async (investorId: string) => investors.get(investorId) ?? null,
		lockById: async (investorId: string) => investors.get(investorId) ?? null,
		findByEmail: async (email: string, exceptId?: string) =>
			[...investors.values()].find((row) => row.email === email.toLowerCase() && row.id !== exceptId) ?? null,
		findByUserId: async (userId: string) => [...investors.values()].find((row) => row.userId === userId) ?? null,
		update: async (investorId: string, patch: Partial<TInvestorSelect>) => {
			const row = investors.get(investorId);
			return row ? Object.assign(row, patch) : null;
		},
		paginate: async (request: { page: number; limit: number }) => page([...investors.values()], request),
		positions: async (ids?: string[]) => (ids ?? [...investors.keys()]).map(positionOf),
		revokeTrustedDevices: async (investorId: string) => {
			revokedDevices.push(investorId);
			return 2;
		},
	} satisfies IInvestorRepository;

	const agreementRepo = {
		insert: async (row: Partial<TAgreementSelect>) => {
			const created = {
				id: id('iva'),
				signedOn: null,
				endsOn: null,
				principalAmount: null,
				returnType: null,
				returnRateBps: null,
				returnAmount: null,
				installmentCount: null,
				firstDueDate: null,
				projectId: null,
				committedAmount: null,
				marginShareBps: null,
				notes: null,
				approvedBy: null,
				approvedAt: null,
				cancelledAt: null,
				cancelReason: null,
				createdBy: null,
				...stamp,
				...row,
			} as TAgreementSelect;
			agreements.set(created.id, created);
			return created;
		},
		findById: async (agreementId: string) => agreements.get(agreementId) ?? null,
		lockById: async (agreementId: string) => agreements.get(agreementId) ?? null,
		update: async (agreementId: string, patch: Partial<TAgreementSelect>) => {
			const row = agreements.get(agreementId);
			return row ? Object.assign(row, patch) : null;
		},
		findCapital: async (investorId: string) =>
			[...agreements.values()].find((row) => row.investorId === investorId && row.kind === 'capital' && row.status !== 'cancelled') ?? null,
		countActiveNonCapital: async (investorId: string) =>
			[...agreements.values()].filter((row) => row.investorId === investorId && row.kind !== 'capital' && row.status === 'active').length,
		paginate: async (request: { page: number; limit: number; investorId?: string }) =>
			page(
				[...agreements.values()]
					.filter((row) => !request.investorId || row.investorId === request.investorId)
					.map((row) => ({ ...row, investorName: investors.get(row.investorId)!.name, investorCode: investors.get(row.investorId)!.code })),
				request,
			),
		receivedTotals: async (ids: string[]) =>
			new Map(
				ids.map((agreementId) => [
					agreementId,
					[...funds.values()]
						.filter((fund) => fund.agreementId === agreementId && fund.direction === 'in' && fund.status === 'received')
						.reduce((sum, fund) => sum + fund.amount, 0),
				]),
			),
		loanOutstanding: async (ids: string[]) =>
			new Map(
				ids.map((agreementId) => [
					agreementId,
					[...installments.values()]
						.filter((row) => row.agreementId === agreementId && row.status === 'scheduled')
						.reduce((sum, row) => sum + row.principalAmount, 0),
				]),
			),
	} satisfies IAgreementRepository;

	const fundView = (fund: TFundTransactionSelect) => ({
		...fund,
		investorName: investors.get(fund.investorId)!.name,
		investorCode: investors.get(fund.investorId)!.code,
		agreementKind: agreementOf(fund.agreementId).kind,
		agreementCode: agreementOf(fund.agreementId).code,
	});
	const fundRepo = {
		insert: async (row: Partial<TFundTransactionSelect>) => {
			const created = {
				id: id('ivf'),
				transferDate: null,
				effectiveDate: null,
				proofDocumentId: null,
				cashBankAccountId: null,
				journalEntryId: null,
				paymentId: null,
				note: null,
				requestedBy: null,
				decidedBy: null,
				decidedAt: null,
				rejectionReason: null,
				paidBy: null,
				cancelledAt: null,
				...stamp,
				...row,
			} as TFundTransactionSelect;
			funds.set(created.id, created);
			return created;
		},
		findById: async (fundId: string) => funds.get(fundId) ?? null,
		lockById: async (fundId: string) => funds.get(fundId) ?? null,
		update: async (fundId: string, patch: Partial<TFundTransactionSelect>) => {
			const row = funds.get(fundId);
			return row ? Object.assign(row, patch) : null;
		},
		findView: async (fundId: string) => {
			const fund = funds.get(fundId);
			return fund ? fundView(fund) : null;
		},
		paginate: async (request: { page: number; limit: number }) => page([...funds.values()].map(fundView), request),
		countSubmitted: async () => [...funds.values()].filter((fund) => fund.status === 'submitted').length,
		listApprovedWithdrawals: async () =>
			[...funds.values()].filter((fund) => fund.direction === 'out' && fund.status === 'approved').map(fundView),
	} satisfies IFundTransactionRepository;

	const installmentRow = (row: TLoanInstallmentSelect) => {
		const agreement = agreementOf(row.agreementId);
		const investor = investors.get(agreement.investorId)!;
		return { ...row, investorId: investor.id, investorName: investor.name, investorCode: investor.code, agreementCode: agreement.code };
	};
	const scheduledActive = () =>
		[...installments.values()].filter((row) => row.status === 'scheduled' && agreementOf(row.agreementId).status === 'active');
	const installmentRepo = {
		insertMany: async (rows: Array<Partial<TLoanInstallmentSelect>>) => {
			for (const row of rows) {
				const created = { id: id('ivi'), paidOn: null, paymentId: null, journalEntryId: null, reminderSentAt: null, ...stamp, ...row } as TLoanInstallmentSelect;
				installments.set(created.id, created);
			}
		},
		findById: async (rowId: string) => installments.get(rowId) ?? null,
		lockById: async (rowId: string) => installments.get(rowId) ?? null,
		update: async (rowId: string, patch: Partial<TLoanInstallmentSelect>) => {
			const row = installments.get(rowId);
			return row ? Object.assign(row, patch) : null;
		},
		listByAgreement: async (agreementId: string) =>
			[...installments.values()].filter((row) => row.agreementId === agreementId).sort((a, b) => a.sequence - b.sequence),
		countScheduled: async (agreementId: string) =>
			[...installments.values()].filter((row) => row.agreementId === agreementId && row.status === 'scheduled').length,
		countDue: async (from: string, to: string) => ({
			due: scheduledActive().filter((row) => row.dueDate >= from && row.dueDate <= to).length,
			overdue: scheduledActive().filter((row) => row.dueDate < from).length,
		}),
		listPayable: async (until: string) => scheduledActive().filter((row) => row.dueDate <= until).map(installmentRow),
		listScheduledBetween: async (from: string, to: string) =>
			scheduledActive()
				.filter((row) => row.dueDate >= from && row.dueDate <= to)
				.map(installmentRow),
		markReminded: async (ids: string[], at: Date) => {
			for (const rowId of ids) installments.get(rowId)!.reminderSentAt = at;
		},
	} satisfies ILoanInstallmentRepository;

	/* ------------------------------------------------------------ payment */
	const payments = new Map<string, TPaymentSelect>();
	const allocations: TPaymentAllocationSelect[] = [];
	const paymentRepo = {
		findById: async (_o: string, paymentId: string) => payments.get(paymentId) ?? null,
		insert: async (row: Record<string, unknown>) => {
			const created = { id: id('pay'), ...stamp, ...row } as TPaymentSelect;
			payments.set(created.id, created);
			return created;
		},
		update: async (_o: string, paymentId: string, patch: Record<string, unknown>) => {
			const payment = payments.get(paymentId);
			return payment ? Object.assign(payment, patch) : null;
		},
		syncAllocations: async (_o: string, paymentId: string, rows: Array<{ payableType: string; payableId: string; amount: number }>) => {
			for (const row of rows) {
				allocations.push({ id: id('alloc'), organizationId: ORG, paymentId, allocatedAt: now(), ...stamp, ...row } as TPaymentAllocationSelect);
			}
			return allocations.filter((a) => a.paymentId === paymentId);
		},
		listAllocations: async (_o: string, paymentId: string) => allocations.filter((a) => a.paymentId === paymentId),
	};
	const settlementMovements: Array<{ direction: string; amount: number; counterpartRole?: string; sourceType: string }> = [];
	const settlement = {
		postCashMovement: async (input: { direction: string; amount: number; counterpartRole?: string; sourceType: string }) => {
			settlementMovements.push({
				direction: input.direction,
				amount: input.amount,
				counterpartRole: input.counterpartRole,
				sourceType: input.sourceType,
			});
		},
	};
	const payable = new ExportedInvestorPayableService(fundRepo, installmentRepo, agreementRepo, options.periods, options.settlements);
	const paymentService = new PaymentService(
		dbLike,
		paymentRepo as never,
		settlement as never,
		numbering as never,
		undefined,
		undefined,
		undefined,
		payable,
	);

	/* --------------------------------------------------------- collaborators */
	const audits: Array<{ action: string; targetId: string; meta?: Record<string, unknown>; inTx: boolean }> = [];
	const audit = {
		record: async (entry: { action: string; targetId: string; meta?: Record<string, unknown> }) => {
			audits.push({ ...entry, inTx: false });
		},
		recordInTx: async (entry: { action: string; targetId: string; meta?: Record<string, unknown> }) => {
			audits.push({ ...entry, inTx: true });
		},
	};
	const notifications = {
		requestSubmitted: mock(async () => {}),
		fundDecision: mock(async () => {}),
	};
	const invitations = {
		send: mock(async () => ({ id: 'inv-1', status: 'pending', expiresAt: new Date(), deliveryFailed: false })),
		view: mock(async () => null),
		portalStatus: mock(async () => 'none' as const),
		cancelPendingFor: mock(async () => false),
	};
	const users = { revokeSessions: mock(async () => {}) };
	let transactionsRun = 0;
	const transactions = {
		run: async <T>(work: (t: never) => Promise<T>) => {
			transactionsRun += 1;
			return work(tx);
		},
	};
	const projects = { getProject: async (projectId: string) => (projectId === PROJECT ? ({ id: PROJECT, code: 'PRJ-1', title: 'Demo' } as never) : null) };

	const fundService = new InvestorFundService(
		fundRepo,
		investorRepo,
		agreementRepo,
		installmentRepo,
		numbering,
		ledger,
		audit as never,
		notifications,
		transactions,
	);
	const agreementService = new InvestorAgreementService(
		agreementRepo,
		installmentRepo,
		investorRepo,
		fundService,
		numbering,
		projects,
		audit as never,
		transactions,
	);
	const investorService = new InvestorService(
		investorRepo,
		agreementRepo,
		fundRepo,
		installmentRepo,
		fundService,
		invitations,
		numbering,
		audit as never,
		users,
		transactions,
	);
	const payoutService = new InvestorPaymentService(
		fundRepo,
		installmentRepo,
		agreementRepo,
		investorRepo,
		ledger,
		paymentService,
		audit as never,
		notifications,
		transactions,
	);

	/** Lines of a journal as `{ code, debit, credit }`. */
	const journalOf = (entryId: string | null) =>
		lines
			.filter((line) => line.journalEntryId === entryId)
			.map((line) => ({ code: accounts.get(line.accountId)!.code, debit: line.debit, credit: line.credit }));

	return {
		investors,
		agreements,
		funds,
		installments,
		entries,
		allocations,
		payments,
		cashMovements,
		settlementMovements,
		revokedDevices,
		audits,
		notifications,
		invitations,
		users,
		investorService,
		agreementService,
		fundService,
		payoutService,
		paymentService,
		payable,
		journalOf,
		transactionsRun: () => transactionsRun,
		positionOf,
		// B2 tests build their services on the same doubles.
		ledger,
		numbering,
		audit,
		transactions,
		agreementRepo,
	};
}
