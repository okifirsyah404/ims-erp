/**
 * F7 unit tests: month-end close checklist (computed on demand, D7) and the
 * void-executed-payment reversal deferred from F4 decision 4a — mirrored
 * cash movement + AP/AR open-item rollback, all through the real posting
 * path (D4 append-only corrections).
 */
import { fixturePostingRules } from './posting-rules.fixture';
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
	TCashBankAccountSelect,
	TCashBankTransactionSelect,
	TSupplierBillSelect,
} from '@drizzle/schemas/finance.schema';
import { PostingService } from '../../src/app/finance/services/posting.service';
import { ArAccountResolverService } from '../../src/app/finance/services/ar-account-resolver.service';
import { CashBankService } from '../../src/app/finance/services/cash-bank.service';
import { PaymentService } from '../../src/app/payment/services/payment.service';
import { SupplierBillService } from '../../src/app/finance/services/supplier-bill.service';
import { MonthEndCloseService } from '../../src/app/finance/services/month-end-close.service';
import { PeriodService } from '../../src/app/finance/services/period.service';
import { PeriodReopenReasonRequiredError } from '../../src/app/finance/errors/ledger.errors';
import {
	PaymentInvalidTransitionError,
	PaymentNotFoundError,
} from '../../src/app/payment/errors/payment.errors';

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

function makeHarness() {
	const accounts = new Map<string, TChartOfAccountSelect>([
		['acc-ap', account('acc-ap', '2-1100', { name: 'Trade payables', accountType: 'liability', normalBalance: 'credit' })],
		['acc-exp', account('acc-exp', '5-1000', { name: 'Operating expense', accountType: 'expense', normalBalance: 'debit' })],
		['acc-tax-in', account('acc-tax-in', '1-1800', { name: 'Input tax', accountType: 'asset', normalBalance: 'debit' })],
		['acc-cash-gl', account('acc-cash-gl', '1-1100', { name: 'Cash GL' })],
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
	const entries = new Map<string, TJournalEntrySelect>();
	const journalLinesRows: TJournalLineSelect[] = [];
	const cashAccounts = new Map<string, TCashBankAccountSelect>();
	const cashTxRows: TCashBankTransactionSelect[] = [];
	const links = new Map<string, { cashBankAccountId: string; chartOfAccountId: string }>();
	const bills = new Map<string, TSupplierBillSelect>();
	const apItems: Array<{
		id: string;
		supplierBillId: string;
		originalAmount: number;
		paidAmount: number;
		outstandingAmount: number;
		status: string;
	}> = [];
	const paymentsRows = new Map<string, { id: string; [k: string]: unknown }>();
	const allocations: Array<{
		id: string;
		paymentId: string;
		payableType: string;
		payableId: string;
		amount: number;
	}> = [];
	let seq = 0;
	const now = () => new Date();
	const id = (p: string) => `${p}-${++seq}`;

	// Ensure a period for the current month exists (the void reversal posts
	// on today's date, which lands in the live period).
	{
		const today = new Date();
		const y = today.getFullYear();
		const m = today.getMonth() + 1;
		const key = `per-cur-${y}-${m}`;
		periods.set(key, {
			id: key,
			organizationId: ORG,
			code: `${y}-${String(m).padStart(2, '0')}`,
			periodYear: y,
			periodMonth: m,
			startDate: `${y}-${String(m).padStart(2, '0')}-01`,
			endDate: new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10),
			status: 'open',
			closedBy: null,
			closedAt: null,
			reopenedBy: null,
			reopenedAt: null,
			createdAt: now(),
			updatedAt: now(),
			deletedAt: null,
		} as TAccountingPeriodSelect);
	}

	const repo = {
		findAccountById: async (_o: string, id: string) => accounts.get(id) ?? null,
		findAccountByCode: async (_o: string, code: string) =>
			[...accounts.values()].find((a) => a.code === code) ?? null,
		findPeriodByMonth: async (_o: string, y: number, m: number) =>
			[...periods.values()].find((p) => p.periodYear === y && p.periodMonth === m) ?? null,
		findPostedEntryByIdempotencyKey: async (_o: string, key: string) =>
			[...entries.values()].find((e) => e.idempotencyKey === key) ?? null,
		findEntryBySource: async (
			_o: string,
			sourceType: string,
			sourceId: string,
		) =>
			[...entries.values()]
				.filter((e) => e.sourceType === sourceType && e.sourceId === sourceId)
				.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))[0] ?? null,
		findEntryById: async (_o: string, id: string) => entries.get(id) ?? null,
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
		markReversed: async () => {},
		findCashBankAccountByCode: async () => null,
		findCashBankAccountById: async (_o: string, id: string) => cashAccounts.get(id) ?? null,
		listCashBankAccounts: async () => [...cashAccounts.values()],
		insertCashBankAccount: async (row: Record<string, unknown>) => {
			const created = {
				id: id('cba'),
				isActive: true,
				currencyCode: 'IDR',
				createdAt: now(),
				updatedAt: now(),
				deletedAt: null,
				...row,
			} as TCashBankAccountSelect;
			cashAccounts.set(created.id, created);
			return created;
		},
		updateCashBankAccount: async (_o: string, id: string, patch: Record<string, unknown>) => {
			const row = cashAccounts.get(id);
			if (!row) return null;
			Object.assign(row, patch);
			return row;
		},
		insertCashBankTransaction: async (row: Record<string, unknown>) => {
			const created = {
				id: id('cbt'),
				currencyCode: 'IDR',
				sourceType: null,
				sourceId: null,
				createdAt: now(),
				updatedAt: now(),
				deletedAt: null,
				...row,
			} as TCashBankTransactionSelect;
			cashTxRows.push(created);
			return created;
		},
		paginateTransactions: async () => ({
			data: [...cashTxRows],
			meta: { page: 1, limit: 20, total: cashTxRows.length, totalPages: 1 },
		}),
		findBankAccountLinkByCashAccount: async (_o: string, cbId: string) =>
			links.get(cbId) ?? null,
		upsertBankAccountLink: async (row: Record<string, unknown>) => {
			links.set(row.cashBankAccountId as string, row as never);
			return row;
		},
		deactivateBankAccountLink: async () => {},
		insertSupplierBill: async (row: Record<string, unknown>) => {
			const created = {
				id: id('sb'),
				createdAt: now(),
				updatedAt: now(),
				deletedAt: null,
				paidTotal: 0,
				outstandingTotal: 0,
				...row,
			} as TSupplierBillSelect;
			bills.set(created.id, created);
			return created;
		},
		findSupplierBillItems: async () => [],
		findSupplierBillById: async (_o: string, id: string) => bills.get(id) ?? null,
		updateSupplierBill: async (_o: string, id: string, patch: Record<string, unknown>) => {
			const row = bills.get(id);
			if (!row) return null;
			Object.assign(row, patch);
			return row;
		},
		paginate: async () => ({
			data: [...bills.values()],
			meta: { page: 1, limit: 20, total: bills.size, totalPages: 1 },
		}),
		insertApOpenItem: async (row: Record<string, unknown>) => {
			const created = { id: id('ap'), ...row } as never;
			apItems.push(created);
			return created;
		},
		findApOpenItemByBill: async (_o: string, billId: string) =>
			apItems.find((r) => r.supplierBillId === billId) ?? null,
		updateApOpenItem: async (_o: string, billId: string, patch: Record<string, unknown>) => {
			const row = apItems.find((r) => r.supplierBillId === billId);
			if (!row) return null;
			Object.assign(row, patch);
			return row;
		},
		listApOpenItemsForAging: async () =>
			apItems.filter((r) => r.status !== 'paid' && r.status !== 'void'),
		findSalesInvoiceById: async () => null,
		findArOpenItemByInvoice: async () => null,
		updateArOpenItem: async () => null,
		updateSalesInvoiceTotals: async () => null,
		insertPayment: async (row: Record<string, unknown>) => {
			const created = {
				id: id('pay'),
				createdAt: now(),
				updatedAt: now(),
				deletedAt: null,
				voidedAt: null,
				voidReason: null,
				...row,
			};
			paymentsRows.set(created.id as string, created);
			return created;
		},
		updatePayment: async (_o: string, id: string, patch: Record<string, unknown>) => {
			const row = paymentsRows.get(id);
			if (!row) return null;
			Object.assign(row, patch);
			return row;
		},
		findPaymentById: async (_o: string, id: string) => paymentsRows.get(id) ?? null,
		listPayments: async () => ({
			data: [...paymentsRows.values()],
			meta: { page: 1, limit: 20, total: paymentsRows.size, totalPages: 1 },
		}),
		syncAllocations: async (_o: string, paymentId: string, rows: Array<{ payableType: string; payableId: string; amount: number }>) => {
			const live = allocations.filter((a) => a.paymentId === paymentId);
			for (const row of rows) {
				const found = live.find((a) => a.payableType === row.payableType && a.payableId === row.payableId);
				if (found) found.amount = row.amount;
				else allocations.push({ id: id('alloc'), paymentId, ...row });
			}
			return allocations.filter((a) => a.paymentId === paymentId) as never;
		},
		listPaymentAllocations: async (_o: string, paymentId: string) =>
			allocations.filter((a) => a.paymentId === paymentId),
		listExecutedAllocations: async (_o: string, paymentId: string) =>
			allocations.filter((a) => a.paymentId === paymentId),
		markAllocationExecuted: async (_o: string, allocId: string) => {
			const row = allocations.find((a) => a.id === allocId);
			if (row) (row as { updatedAt?: Date }).updatedAt = now();
		},
		closeChecklistCounts: async () => ({
			postedInPeriod: entries.size,
			draftPayments: [...paymentsRows.values()].filter((p) =>
				['draft', 'submitted', 'approved'].includes(p.status as string),
			).length,
			draftBills: [...bills.values()].filter((b) => b.status === 'draft').length,
			unreconciledReconciliations: unreconciledCount,
		}),
	};

	let draftInvoiceCount = 0;
	let unreconciledCount = 0;

	const numbering = {
		next: async (type: string) => `${type}-${String(++seq).padStart(6, '0')}`,
	} as unknown as never;

	const tx = new Proxy({} as never, {}) as never;
	const dbLike = {
		transaction: async (fn: (tx: never) => unknown) => fn(tx),
	} as unknown as BunSQLDatabase;

	const posting = new PostingService(
		{} as unknown as BunSQLDatabase,
		repo as never,
		repo as never,
		repo as never,
		numbering,
		undefined,
		fixturePostingRules(repo as never),
	);
	const arResolver = new ArAccountResolverService(fixturePostingRules(repo as never));
	const cashBank = new CashBankService(dbLike, repo as never, repo as never, posting, numbering);

	// ADR-0024: the ledger moved to the payment module. Two fakes keep this
	// harness honest — the payment module's own repository and operations, and
	// Accounting's settlement port — both backed by the same in-memory rows.
	const paymentLedger = {
		countOpen: async () =>
			[...paymentsRows.values()].filter((p) =>
				['draft', 'submitted', 'approved'].includes(p.status as string),
			).length,
		listAllocations: async (_o: string, paymentId: string) =>
			allocations.filter((a) => a.paymentId === paymentId),
		requireExecuted: async (_o: string, id: string) => {
			const row = paymentsRows.get(id);
			if (!row) throw new PaymentNotFoundError();
			if (row.status !== 'executed') throw new PaymentInvalidTransitionError();
			return row;
		},
		markVoided: async (_o: string, id: string, reason: string) => {
			const row = paymentsRows.get(id)!;
			Object.assign(row, { status: 'void', voidedAt: now(), voidReason: reason });
			return row;
		},
		update: async (_o: string, id: string, patch: Record<string, unknown>) => {
			const row = paymentsRows.get(id);
			if (!row) return null;
			Object.assign(row, patch);
			return row;
		},
		findById: async (_o: string, id: string) => paymentsRows.get(id) ?? null,
		list: async () => ({
			data: [...paymentsRows.values()],
			meta: { page: 1, limit: 20, total: paymentsRows.size, totalPages: 1 },
		}),
		insert: async (row: Record<string, unknown>) => {
			const created = {
				id: id('pay'),
				createdAt: now(),
				updatedAt: now(),
				deletedAt: null,
				voidedAt: null,
				voidReason: null,
				...row,
			};
			paymentsRows.set(created.id as string, created);
			return created;
		},
		syncAllocations: async (_o: string, paymentId: string, rows: Array<{ payableType: string; payableId: string; amount: number }>) => {
			const live = allocations.filter((a) => a.paymentId === paymentId);
			for (const row of rows) {
				const found = live.find((a) => a.payableType === row.payableType && a.payableId === row.payableId);
				if (found) found.amount = row.amount;
				else allocations.push({ id: id('alloc'), paymentId, ...row });
			}
			return allocations.filter((a) => a.paymentId === paymentId);
		},
	};

	const settlement = {
		findSalesInvoice: repo.findSalesInvoiceById,
		findArOpenItem: repo.findArOpenItemByInvoice,
		applyArSettlement: async (
			org: string,
			invoiceId: string,
			patch: { paidAmount: number; outstandingAmount: number; status: string },
			_txIn: never,
		) => {
			void org;
			void invoiceId;
			void patch;
			await repo.updateArOpenItem();
			await repo.updateSalesInvoiceTotals();
		},
		findSupplierBill: repo.findSupplierBillById,
		findApOpenItem: repo.findApOpenItemByBill,
		applyApSettlement: async (
			org: string,
			billId: string,
			patch: { paidAmount: number; outstandingAmount: number; status: string },
			_txIn: never,
		) => {
			await repo.updateApOpenItem(org, billId, patch);
			await repo.updateSupplierBill(
				org,
				billId,
				{
					paidTotal: patch.paidAmount,
					outstandingTotal: patch.outstandingAmount,
					status: patch.status,
				},
			);
		},
		postCashMovement: async (input: Record<string, unknown>, txIn: never) => {
			const counterpartAccountId = await arResolver.resolve(
				input.organizationId as string,
				input.side === 'payable' ? 'ap' : 'ar',
			);
			await cashBank.postMovement(
				{
					organizationId: input.organizationId as string,
					actorUserId: input.actorUserId as string,
				},
				{
					cashBankAccountId: input.cashBankAccountId as string,
					transactionDate: input.businessDate as string,
					direction: input.direction as 'in' | 'out',
					amount: input.amount as number,
					description: input.description as string,
					referenceNumber: input.referenceNumber as string,
					counterpartAccountId,
					sourceType: input.sourceType as string,
					sourceId: input.sourceId as string,
				},
				txIn,
			);
		},
	};

	const paymentService = new PaymentService(
		dbLike,
		paymentLedger as never,
		settlement as never,
		numbering,
	);
	const billService = new SupplierBillService(
		dbLike,
		repo as never,
		repo as never,
		repo as never,
		posting,
		arResolver,
		numbering,
		{} as never,
		{ publish: async () => null } as never,
		{ assertActiveCompany: async () => null } as never,
	);
	// Sales facade (EXPORTED_INVOICE_SERVICE_TOKEN): the invoice reads/writes and
	// the draft count come from Sales, not from an Accounting repository.
	const invoiceFacade = {
		findById: repo.findSalesInvoiceById,
		updateTotals: repo.updateSalesInvoiceTotals,
		countDraftsInWindow: async () => draftInvoiceCount,
	};
	const closeService = new MonthEndCloseService(
		dbLike,
		repo as never,
		repo as never,
		repo as never,
		repo as never,
		repo as never,
		repo as never,
		invoiceFacade as never,
		cashBank,
		paymentLedger as never,
	);

	return {
		billService,
		paymentService,
		cashBank,
		closeService,
		entries,
		journalLinesRows,
		bills,
		apItems,
		paymentsRows,
		cashAccounts,
		cashTxRows,
		links,
		setDraftInvoices: (n: number) => (draftInvoiceCount = n),
		setUnreconciled: (n: number) => (unreconciledCount = n),
	};
}

async function seedExecutedSupplierPayment(
	h: ReturnType<typeof makeHarness>,
	amount = 1_000_000,
) {
	const bill = (await h.billService.create(ctx, {
		supplierCompanyId: 'sup-1',
		purchaseOrderId: null,
		billDate: '2026-01-05',
		dueDate: '2026-02-04',
		subtotal: amount,
		taxTotal: 0,
		currencyCode: 'IDR',
		notes: null,
	})) as TSupplierBillSelect;
	await h.billService.record(ctx, bill.id);

	await h.cashAccounts.set(
		'cba-1',
		{
			id: 'cba-1',
			isActive: true,
			currentBalance: 5_000_000,
			currencyCode: 'IDR',
		} as unknown as TCashBankAccountSelect,
	);
	h.links.set('cba-1', { cashBankAccountId: 'cba-1', chartOfAccountId: 'acc-cash-gl' });

	const payment = (await h.paymentService.create(
		ctx,
		{
			paymentType: 'disbursement',
			counterpartyType: 'supplier',
			counterpartyId: 'sup-1',
			amount,
			paymentMethod: 'bank_transfer',
			paymentDate: '2026-01-20',
			cashBankAccountId: 'cba-1',
			referenceNumber: null,
			notes: null,
		},
		[{ payableType: 'supplier_bill', payableId: bill.id, amount }],
	)) as { id: string };
	await h.paymentService.setAllocations(ctx, payment.id, [
		{ payableType: 'supplier_bill', payableId: bill.id, amount },
	]);
	await h.paymentService.submit(ctx, payment.id);
	await h.paymentService.approve(ctx, payment.id);
	const executed = (await h.paymentService.execute(ctx, payment.id)) as {
		id: string;
		status: string;
	};
	return { bill, payment: executed };
}

describe('MonthEndCloseService checklist (F7)', () => {
	let h: ReturnType<typeof makeHarness>;
	beforeEach(() => {
		h = makeHarness();
	});

	test('all clear when there is nothing pending', async () => {
		const report = await h.closeService.checklist(ORG, 2026, 1);
		expect(report.allClear).toBe(true);
		expect(report.items.find((i) => i.key === 'pending_payments')?.pass).toBe(
			true,
		);
	});

	test('flags pending payments, drafts, and open reconciliations', async () => {
		await seedExecutedSupplierPayment(h); // executed → not pending
		const payment = (await h.paymentService.create(
			ctx,
			{
				paymentType: 'disbursement',
				counterpartyType: 'supplier',
				counterpartyId: 'sup-1',
				amount: 1,
				paymentMethod: 'cash',
				paymentDate: '2026-01-21',
				cashBankAccountId: 'cba-1',
				referenceNumber: null,
				notes: null,
			},
			[{ payableType: 'supplier_bill', payableId: 'sb-none', amount: 1 }],
		)) as { id: string };
		h.setDraftInvoices(2);
		h.setUnreconciled(1);

		const report = await h.closeService.checklist(ORG, 2026, 1);
		expect(report.allClear).toBe(false);
		expect(
			report.items.find((i) => i.key === 'pending_payments')?.count,
		).toBe(1); // the draft payment only; the executed one does not block
		expect(report.items.find((i) => i.key === 'draft_invoices')?.count).toBe(2);
		expect(
			report.items.find((i) => i.key === 'open_reconciliations')?.pass,
		).toBe(false);
		void payment;
	});
});

describe('voidExecutedPayment (F7, deferred from F4 4a)', () => {
	let h: ReturnType<typeof makeHarness>;
	beforeEach(() => {
		h = makeHarness();
	});

	test('reverses mirrors and cash, marks void, appends a mirrored JE', async () => {
		const { bill, payment } = await seedExecutedSupplierPayment(h);
		const cashBefore = 5_000_000 - 1_000_000;
		expect(
			(h.cashAccounts.get('cba-1') as { currentBalance: number })
				.currentBalance,
		).toBe(cashBefore);
		const entryCountBefore = h.entries.size;

		const voided = (await h.closeService.voidExecutedPayment(ctx, payment.id, {
			reason: 'wrong counterparty',
		})) as { status: string; voidReason: string };

		expect(voided.status).toBe('void');
		expect(voided.voidReason).toBe('wrong counterparty');

		// cash returned
		expect(
			(h.cashAccounts.get('cba-1') as { currentBalance: number })
				.currentBalance,
		).toBe(5_000_000);
		// new cash transaction row, opposite direction
		const lastTx = h.cashTxRows[h.cashTxRows.length - 1];
		expect(lastTx.direction).toBe('in');
		expect(lastTx.amount).toBe(1_000_000);
		// the mirrored JE carries payment_void provenance (cash tx rows do not)
		const voidEntry = [...h.entries.values()].find(
			(e) => e.sourceType === 'payment_void',
		);
		expect(voidEntry?.sourceId).toBe(payment.id);
		// AP mirror rolled back
		expect(bill.paidTotal).toBe(0);
		expect(bill.outstandingTotal).toBe(1_000_000);
		expect(bill.status).toBe('approved');
		expect(h.apItems[0].paidAmount).toBe(0);
		expect(h.apItems[0].outstandingAmount).toBe(1_000_000);
		expect(h.apItems[0].status).toBe('approved');
		// a new (mirrored) journal entry was appended, never an edit
		expect(h.entries.size).toBe(entryCountBefore + 1);
	});

	test('refuses voiding a payment that is not executed', async () => {
		await seedExecutedSupplierPayment(h);
		const draft = (await h.paymentService.create(
			ctx,
			{
				paymentType: 'disbursement',
				counterpartyType: 'supplier',
				counterpartyId: 'sup-1',
				amount: 1,
				paymentMethod: 'cash',
				paymentDate: '2026-01-21',
				cashBankAccountId: 'cba-1',
				referenceNumber: null,
				notes: null,
			},
			[{ payableType: 'supplier_bill', payableId: 'sb-none', amount: 1 }],
		)) as { id: string };
		await expect(
			h.closeService.voidExecutedPayment(ctx, draft.id, { reason: 'x' }),
		).rejects.toThrow(PaymentInvalidTransitionError);
	});
});

/**
 * M09-4: preparing a period (owner + finance, RO1) and the owner-only
 * reopen (RO4). The route guard owns the role check; the service owns the
 * mandatory reason and writes the status change and its audit row in one
 * transaction, so a failed audit write leaves the period as it was.
 */
function makePeriodHarness(options: { failAudit?: boolean; noAudit?: boolean } = {}) {
	const periods = new Map<string, TAccountingPeriodSelect>();
	const audits: Array<{ action: string; targetId: string; meta?: Record<string, unknown>; inTx: boolean }> = [];
	let seq = 0;
	const repo = {
		findPeriodByMonth: async (_o: string, y: number, m: number) =>
			[...periods.values()].find((p) => p.periodYear === y && p.periodMonth === m) ?? null,
		findPeriodById: async (_o: string, id: string) => periods.get(id) ?? null,
		insertPeriod: async (row: Partial<TAccountingPeriodSelect>) => {
			const created = {
				id: `per-${++seq}`,
				closedBy: null,
				closedAt: null,
				reopenedBy: null,
				reopenedAt: null,
				createdAt: new Date(),
				updatedAt: new Date(),
				deletedAt: null,
				...row,
			} as TAccountingPeriodSelect;
			periods.set(created.id, created);
			return created;
		},
		updatePeriodStatus: async (_o: string, id: string, patch: Partial<TAccountingPeriodSelect>) => {
			const row = periods.get(id);
			if (!row) return null;
			Object.assign(row, patch);
			return row;
		},
	};
	// The fake transaction restores the period rows when the callback throws,
	// the way Postgres rolls the update back.
	const database = {
		transaction: async <T>(fn: (tx: never) => Promise<T>) => {
			const snapshot = new Map([...periods].map(([key, row]) => [key, { ...row }]));
			try {
				return await fn({ tx: true } as never);
			} catch (error) {
				periods.clear();
				for (const [key, row] of snapshot) periods.set(key, row);
				throw error;
			}
		},
	};
	const audit = {
		record: async (input: { action: string; targetId: string; meta?: Record<string, unknown> }) => {
			audits.push({ ...input, inTx: false });
		},
		recordInTx: async (input: { action: string; targetId: string; meta?: Record<string, unknown> }, tx: unknown) => {
			if (options.failAudit) throw new Error('audit insert failed');
			audits.push({ ...input, inTx: Boolean(tx) });
		},
	};
	const service = new PeriodService(
		database as never,
		repo as never,
		{ countUnpostedInPeriod: async () => 0, accountTotalsForPeriod: async () => [] } as never,
		{ upsertAccountBalance: async () => {} } as never,
		(options.noAudit ? undefined : audit) as never,
	);
	return { service, periods, audits };
}

describe('prepare and reopen a period (M09-4)', () => {
	const owner = { organizationId: ORG, actorUserId: 'owner-aqim' };

	test('preparing a month creates it open, and preparing it again returns the same row', async () => {
		const h = makePeriodHarness();
		const december = await h.service.ensurePeriod(ORG, 2026, 12);
		expect(december.status).toBe('open');
		expect(december.code).toBe('2026-12');
		expect(december.endDate).toBe('2026-12-31');
		const again = await h.service.ensurePeriod(ORG, 2026, 12);
		expect(again.id).toBe(december.id);
		expect(h.periods.size).toBe(1);
	});

	test('reopening a locked period stamps the row and audits it in the same transaction', async () => {
		const h = makePeriodHarness();
		const period = await h.service.ensurePeriod(ORG, 2026, 10);
		h.periods.get(period.id)!.status = 'locked';

		const reopened = await h.service.transition(ORG, period.id, 'open', {
			...owner,
			reason: '  Koreksi faktur pemasok  ',
		});

		expect(reopened.status).toBe('open');
		expect(reopened.reopenedBy).toBe('owner-aqim');
		expect(reopened.reopenedAt).toBeInstanceOf(Date);
		const entry = h.audits[h.audits.length - 1];
		expect(entry?.action).toBe('accounting_period.reopened');
		expect(entry?.inTx).toBe(true);
		expect(entry?.meta).toEqual({ code: '2026-10', from: 'locked', to: 'open', reason: 'Koreksi faktur pemasok' });
	});

	test('a reopen without a reason of 5+ characters is refused and changes nothing', async () => {
		const h = makePeriodHarness();
		const period = await h.service.ensurePeriod(ORG, 2026, 10);
		h.periods.get(period.id)!.status = 'locked';

		for (const reason of [undefined, null, '', '   ', 'abcd']) {
			await expect(
				h.service.transition(ORG, period.id, 'open', { ...owner, reason }),
			).rejects.toThrow(PeriodReopenReasonRequiredError);
		}
		expect(h.periods.get(period.id)?.status).toBe('locked');
		expect(h.audits).toHaveLength(0);
	});

	test('a failed audit write rolls the reopen back', async () => {
		const h = makePeriodHarness({ failAudit: true });
		const period = await h.service.ensurePeriod(ORG, 2026, 10);
		h.periods.get(period.id)!.status = 'locked';

		await expect(
			h.service.transition(ORG, period.id, 'open', { ...owner, reason: 'Koreksi faktur pemasok' }),
		).rejects.toThrow('audit insert failed');
		expect(h.periods.get(period.id)?.status).toBe('locked');
		expect(h.periods.get(period.id)?.reopenedBy).toBeNull();
	});

	test('a reopen is refused when no audit writer is wired', async () => {
		const h = makePeriodHarness({ noAudit: true });
		const period = await h.service.ensurePeriod(ORG, 2026, 10);
		h.periods.get(period.id)!.status = 'locked';

		await expect(
			h.service.transition(ORG, period.id, 'open', { ...owner, reason: 'Koreksi faktur pemasok' }),
		).rejects.toThrow('Finance audit writer is not registered');
		expect(h.periods.get(period.id)?.status).toBe('locked');
	});

	test('closing and locking still need no reason and keep their audit actions', async () => {
		const h = makePeriodHarness();
		const period = await h.service.ensurePeriod(ORG, 2026, 11);
		await h.service.transition(ORG, period.id, 'closed', { organizationId: ORG, actorUserId: 'finance-bella' });
		await h.service.transition(ORG, period.id, 'locked', { organizationId: ORG, actorUserId: 'finance-bella' });
		expect(h.periods.get(period.id)?.status).toBe('locked');
		expect(h.audits.map((entry) => entry.action)).toEqual(['accounting_period.closed', 'accounting_period.locked']);
	});
});
