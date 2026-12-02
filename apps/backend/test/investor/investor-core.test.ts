/**
 * ERP-0254 part B1: the investor core over the in-memory harness.
 *
 * Covers registration (one transaction, Dr cash / Cr investor capital),
 * deposit approval (received + journal), rejection (reason), the withdrawal
 * limit of decision 3, deactivation (decision 4), loan activation (installments,
 * Dr cash / Cr investor loan payable), the payouts through the payment ledger
 * (allocation, counterpart, markPaid, the last installment completing the
 * loan) and the route permissions (owner vs finance vs another role).
 */
import 'reflect-metadata';
import { beforeEach, describe, expect, test } from 'bun:test';
import { rupiah } from '@ims-erp/common/money';
import { authorizeErpPermissions } from '../../src/providers/better-auth/ac/organization-ac';
import { PaymentOverAllocationError, PaymentTargetNotIssuedError } from '../../src/app/payment/errors/payment.errors';
import { INVESTOR_ADMIN_ROUTE_PERMISSIONS } from '../../src/app/investor/controllers/investor-admin.controller';
import {
	agreementCreateSchema,
	investorCreateSchema,
	investorReasonSchema,
} from '../../src/app/investor/contracts/investor.contract';
import {
	InvestorAgreementError,
	InvestorFundError,
	InvestorStateError,
	InvestorWithdrawalLimitError,
} from '../../src/app/investor/errors/investor.errors';
import { BANK, CODES, finance, makeInvestorHarness, owner } from './investor.harness';

let h: ReturnType<typeof makeInvestorHarness>;
beforeEach(() => {
	h = makeInvestorHarness();
});

const register = (overrides: Record<string, unknown> = {}) =>
	h.investorService.create(
		owner,
		investorCreateSchema.parse({
			name: 'Budi Santoso',
			email: 'Budi@Example.com',
			phone: '+6281200000101',
			initialCapital: { amount: rupiah(500_000_000), effectiveDate: '2026-11-04', cashBankAccountId: BANK },
			...overrides,
		}),
	);

describe('investor registration', () => {
	test('one transaction: investor, active capital agreement, initial capital received with its journal', async () => {
		const detail = await register();
		expect(h.transactionsRun()).toBe(1);
		expect(detail.email).toBe('budi@example.com');
		expect(detail.capitalBalance).toBe(rupiah(500_000_000));
		expect(detail.availableCapital).toBe(rupiah(500_000_000));
		const capital = h.agreements.get(detail.capitalAgreementId!)!;
		expect(capital).toMatchObject({ kind: 'capital', status: 'active', startsOn: '2026-11-04' });
		const [fund] = [...h.funds.values()];
		expect(fund).toMatchObject({ source: 'initial', direction: 'in', status: 'received', effectiveDate: '2026-11-04', cashBankAccountId: BANK });
		expect(h.journalOf(fund!.journalEntryId)).toEqual([
			{ code: '1-1120', debit: rupiah(500_000_000), credit: 0 },
			{ code: CODES.investor_capital, debit: 0, credit: rupiah(500_000_000) },
		]);
		expect(h.cashMovements[0]).toMatchObject({ sourceType: 'investor_fund_transaction', sourceId: fund!.id, direction: 'in' });
		expect(h.audits.find((entry) => entry.action === 'investor.created')?.inTx).toBe(true);
		expect(h.invitations.send).not.toHaveBeenCalled();
	});

	test('sends the portal invitation after the commit when asked', async () => {
		await register({ sendInvitation: true });
		expect(h.invitations.send).toHaveBeenCalledTimes(1);
	});

	test('a second investor with the same email is refused', async () => {
		await register();
		await expect(register()).rejects.toMatchObject({ key: 'investor.emailTaken' });
	});
});

describe('fund requests and decisions', () => {
	test('a portal deposit needs its proof; approval records it received with its journal and emails the investor', async () => {
		const investor = await register();
		await expect(
			h.fundService.requestFromPortal(investor.id, 'user-budi', { direction: 'in', amount: rupiah(100_000_000) }),
		).rejects.toBeInstanceOf(InvestorFundError);
		const request = await h.fundService.requestFromPortal(investor.id, 'user-budi', {
			direction: 'in',
			amount: rupiah(100_000_000),
			transferDate: '2026-11-20',
			proofDocumentId: '0190a1b2-0000-7000-8000-00000000f001',
		});
		expect(request).toMatchObject({ status: 'submitted', source: 'portal_request', requestedBy: 'user-budi' });
		expect(h.notifications.requestSubmitted).toHaveBeenCalledTimes(1);

		await expect(h.fundService.approve(owner, request.id, {})).rejects.toMatchObject({ key: 'investor.fund.receiptRequired' });
		const received = await h.fundService.approve(owner, request.id, { effectiveDate: '2026-11-21', cashBankAccountId: BANK });
		expect(received).toMatchObject({ status: 'received', effectiveDate: '2026-11-21', decidedBy: owner.userId });
		expect(h.journalOf(received.journalEntryId)).toEqual([
			{ code: '1-1120', debit: rupiah(100_000_000), credit: 0 },
			{ code: CODES.investor_capital, debit: 0, credit: rupiah(100_000_000) },
		]);
		expect(h.positionOf(investor.id).capitalBalance).toBe(rupiah(600_000_000));
		expect(h.notifications.fundDecision).toHaveBeenLastCalledWith(expect.anything(), expect.anything(), 'received');
		await expect(h.fundService.approve(owner, request.id, {})).rejects.toMatchObject({ key: 'investor.fund.state' });
	});

	test('a rejection needs a reason of at least 3 characters and emails the investor', async () => {
		expect(investorReasonSchema.safeParse({ reason: 'no' }).success).toBe(false);
		expect(investorReasonSchema.safeParse({ reason: '   ' }).success).toBe(false);
		const investor = await register();
		const request = await h.fundService.requestFromPortal(investor.id, 'user-budi', { direction: 'out', amount: rupiah(25_000_000) });
		const rejected = await h.fundService.reject(owner, request.id, 'Belum waktunya');
		expect(rejected).toMatchObject({ status: 'rejected', rejectionReason: 'Belum waktunya' });
		expect(h.notifications.fundDecision).toHaveBeenLastCalledWith(expect.anything(), expect.anything(), 'rejected', 'Belum waktunya');
		expect(h.positionOf(investor.id).pendingWithdrawals).toBe(0);
	});

	test('decision 3: a withdrawal never exceeds balance − pending withdrawals', async () => {
		const investor = await register({ initialCapital: { amount: rupiah(500), effectiveDate: '2026-11-04', cashBankAccountId: BANK } });
		await h.fundService.requestFromPortal(investor.id, 'user-budi', { direction: 'out', amount: rupiah(400) });
		await expect(
			h.fundService.requestFromPortal(investor.id, 'user-budi', { direction: 'out', amount: rupiah(200) }),
		).rejects.toBeInstanceOf(InvestorWithdrawalLimitError);
		await expect(
			h.fundService.createOwnerEntry(owner, { direction: 'out', investorId: investor.id, amount: rupiah(101), note: null }),
		).rejects.toMatchObject({ key: 'investor.fund.exceedsAvailable', params: { available: rupiah(100) } });
		const entry = await h.fundService.createOwnerEntry(owner, { direction: 'out', investorId: investor.id, amount: rupiah(100), note: null });
		expect(entry).toMatchObject({ status: 'approved', source: 'owner_entry' });
	});

	test('the investor cancels only its own submitted request', async () => {
		const investor = await register();
		const other = await register({ email: 'sari@example.com', name: 'Sari' });
		const request = await h.fundService.requestFromPortal(investor.id, 'user-budi', { direction: 'out', amount: rupiah(1_000) });
		await expect(h.fundService.cancelByInvestor(other.id, request.id)).rejects.toMatchObject({ key: 'investor.fund.notOwnRequest' });
		const cancelled = await h.fundService.cancelByInvestor(investor.id, request.id, 'user-budi');
		expect(cancelled.status).toBe('cancelled');
		await expect(h.fundService.cancelByInvestor(investor.id, request.id)).rejects.toMatchObject({ key: 'investor.fund.state' });
	});
});

describe('deactivation (decision 4)', () => {
	test('refused while capital is left, then while a loan is active; revokes sessions and devices when allowed', async () => {
		const investor = await register({ initialCapital: { amount: rupiah(1_000), effectiveDate: '2026-11-04', cashBankAccountId: BANK } });
		await expect(h.investorService.deactivate(owner, investor.id, 'Selesai')).rejects.toMatchObject({ key: 'investor.state.capitalBalance' });

		const withdrawal = await h.fundService.createOwnerEntry(owner, { direction: 'out', investorId: investor.id, amount: rupiah(1_000), note: null });
		await h.payoutService.payWithdrawal(finance, withdrawal.id, { paymentDate: '2026-11-25', cashBankAccountId: BANK, paymentMethod: 'bank_transfer', referenceNumber: null });
		const loan = await h.agreementService.create(
			owner,
			agreementCreateSchema.parse({
				kind: 'loan',
				investorId: investor.id,
				signedOn: '2026-11-05',
				principalAmount: rupiah(1_200),
				returnType: 'fixed_amount',
				returnAmount: 0,
				installmentCount: 2,
				firstDueDate: '2026-12-15',
			}),
		);
		await h.agreementService.activate(owner, loan.id, { effectiveDate: '2026-11-06', cashBankAccountId: BANK, proofDocumentId: null });
		await expect(h.investorService.deactivate(owner, investor.id, 'Selesai')).rejects.toBeInstanceOf(InvestorStateError);

		h.agreements.get(loan.id)!.status = 'completed';
		h.investors.get(investor.id)!.userId = 'user-budi';
		const deactivated = await h.investorService.deactivate(owner, investor.id, 'Selesai');
		expect(deactivated.status).toBe('inactive');
		expect(h.revokedDevices).toEqual([investor.id]);
		expect(h.users.revokeSessions).toHaveBeenCalledWith('user-budi');
		await expect(h.fundService.requestFromPortal(investor.id, 'user-budi', { direction: 'out', amount: 1 })).rejects.toMatchObject({
			key: 'investor.state.inactive',
		});
		const reactivated = await h.investorService.activate(owner, investor.id);
		expect(reactivated.status).toBe('active');
	});
});

describe('agreements', () => {
	test('activating a loan receives the money (Cr investor loan payable) and generates its installments', async () => {
		const investor = await register();
		const draft = await h.agreementService.create(
			owner,
			agreementCreateSchema.parse({
				kind: 'loan',
				investorId: investor.id,
				signedOn: '2026-11-05',
				principalAmount: rupiah(100_000_000),
				returnType: 'percent_per_year',
				returnRateBps: 1_000,
				installmentCount: 12,
				firstDueDate: '2026-12-15',
			}),
		);
		expect(draft).toMatchObject({ status: 'draft', endsOn: '2027-11-15', outstanding: 0, receivedAmount: 0 });
		const active = await h.agreementService.activate(owner, draft.id, { effectiveDate: '2026-11-05', cashBankAccountId: BANK, proofDocumentId: null });
		expect(active).toMatchObject({ status: 'active', receivedAmount: rupiah(100_000_000), outstanding: rupiah(100_000_000) });
		const fund = [...h.funds.values()].find((row) => row.agreementId === draft.id)!;
		expect(h.journalOf(fund.journalEntryId)).toEqual([
			{ code: '1-1120', debit: rupiah(100_000_000), credit: 0 },
			{ code: CODES.investor_loan_payable, debit: 0, credit: rupiah(100_000_000) },
		]);
		const schedule = await h.agreementService.installmentsOf(draft.id, '2026-12-20');
		expect(schedule).toHaveLength(12);
		expect(schedule.reduce((sum, row) => sum + row.principalAmount, 0)).toBe(rupiah(100_000_000));
		expect(schedule.reduce((sum, row) => sum + row.returnAmount, 0)).toBe(rupiah(10_000_000));
		expect(schedule[0]).toMatchObject({ sequence: 1, dueDate: '2026-12-15', overdue: true });
		expect(schedule[1]!.overdue).toBe(false);
		await expect(h.agreementService.activate(owner, draft.id, { effectiveDate: '2026-11-05', cashBankAccountId: BANK, proofDocumentId: null })).rejects.toBeInstanceOf(
			InvestorAgreementError,
		);
		await expect(h.agreementService.cancel(owner, draft.id, 'Batal')).rejects.toMatchObject({ key: 'investor.agreement.notDraft' });
	});

	test('a project fund needs a known project; a draft can be cancelled', async () => {
		const investor = await register();
		await expect(
			h.agreementService.create(
				owner,
				agreementCreateSchema.parse({
					kind: 'project_fund',
					investorId: investor.id,
					signedOn: '2026-11-06',
					projectId: '0190a1b2-0000-7000-8000-0000000000e9',
					committedAmount: rupiah(50_000_000),
					marginShareBps: 1_500,
				}),
			),
		).rejects.toMatchObject({ key: 'investor.agreement.project' });
		const draft = await h.agreementService.create(
			owner,
			agreementCreateSchema.parse({
				kind: 'project_fund',
				investorId: investor.id,
				signedOn: '2026-11-06',
				projectId: '0190a1b2-0000-7000-8000-0000000000e1',
				committedAmount: rupiah(50_000_000),
				marginShareBps: 1_500,
			}),
		);
		expect(draft).toMatchObject({ projectCode: 'PRJ-1', projectTitle: 'Demo', outstanding: null });
		const cancelled = await h.agreementService.cancel(owner, draft.id, 'Proyek batal');
		expect(cancelled).toMatchObject({ status: 'cancelled', cancelReason: 'Proyek batal' });
	});

	test('loan terms need the rate or the fixed return of their type', () => {
		const base = { kind: 'loan', investorId: '0190a1b2-0000-7000-8000-0000000000a1', signedOn: '2026-11-05', principalAmount: 1, installmentCount: 1, firstDueDate: '2026-12-01' };
		expect(agreementCreateSchema.safeParse({ ...base, returnType: 'percent_per_year' }).success).toBe(false);
		expect(agreementCreateSchema.safeParse({ ...base, returnType: 'fixed_amount', returnAmount: 0 }).success).toBe(true);
	});
});

describe('payouts through the payment ledger', () => {
	test('a withdrawal is paid in full: allocation investor_withdrawal, cash against investor capital, fund paid on the payment date', async () => {
		const investor = await register();
		const withdrawal = await h.fundService.createOwnerEntry(owner, { direction: 'out', investorId: investor.id, amount: rupiah(25_000_000), note: null });
		const paid = await h.payoutService.payWithdrawal(finance, withdrawal.id, {
			paymentDate: '2026-11-28',
			cashBankAccountId: BANK,
			paymentMethod: 'bank_transfer',
			referenceNumber: 'TRF-1',
		});
		const [payment] = [...h.payments.values()];
		expect(payment).toMatchObject({ status: 'executed', counterpartyType: 'investor', counterpartyId: investor.id, amount: rupiah(25_000_000) });
		expect(h.allocations).toEqual([expect.objectContaining({ payableType: 'investor_withdrawal', payableId: withdrawal.id, amount: rupiah(25_000_000) })]);
		expect(h.settlementMovements).toEqual([{ direction: 'out', amount: rupiah(25_000_000), counterpartRole: 'investor_capital', sourceType: 'payment' }]);
		expect(paid).toMatchObject({ status: 'paid', paymentId: payment!.id, effectiveDate: '2026-11-28', paidBy: finance.userId });
		expect(h.positionOf(investor.id).capitalBalance).toBe(rupiah(475_000_000));
		expect(h.notifications.fundDecision).toHaveBeenLastCalledWith(expect.anything(), expect.anything(), 'paid');
		await expect(
			h.payoutService.payWithdrawal(finance, withdrawal.id, { paymentDate: '2026-11-28', cashBankAccountId: BANK, paymentMethod: 'bank_transfer', referenceNumber: null }),
		).rejects.toMatchObject({ key: 'investor.fund.notWithdrawal' });
	});

	test('an installment posts its return accrual, is paid in full against the loan payable, and the last one completes the loan', async () => {
		const investor = await register();
		const draft = await h.agreementService.create(
			owner,
			agreementCreateSchema.parse({
				kind: 'loan',
				investorId: investor.id,
				signedOn: '2026-11-05',
				principalAmount: rupiah(1_000_000),
				returnType: 'fixed_amount',
				returnAmount: rupiah(100_000),
				installmentCount: 2,
				firstDueDate: '2026-12-15',
			}),
		);
		await h.agreementService.activate(owner, draft.id, { effectiveDate: '2026-11-05', cashBankAccountId: BANK, proofDocumentId: null });
		const [first, second] = await h.agreementService.installmentsOf(draft.id);
		const body = { paymentDate: '2026-11-30', cashBankAccountId: BANK, paymentMethod: 'bank_transfer' as const, referenceNumber: null };

		const paid = await h.payoutService.payInstallment(finance, first!.id, body);
		expect(paid).toMatchObject({ status: 'paid', paidOn: '2026-11-30' });
		expect(h.journalOf(paid.journalEntryId)).toEqual([
			{ code: CODES.investor_loan_return_expense, debit: rupiah(50_000), credit: 0 },
			{ code: CODES.investor_loan_payable, debit: 0, credit: rupiah(50_000) },
		]);
		expect(h.allocations[0]).toMatchObject({ payableType: 'investor_installment', payableId: first!.id, amount: rupiah(550_000) });
		expect(h.settlementMovements[0]).toEqual({ direction: 'out', amount: rupiah(550_000), counterpartRole: 'investor_loan_payable', sourceType: 'payment' });
		expect(h.agreements.get(draft.id)!.status).toBe('active');
		await expect(h.payoutService.payInstallment(finance, first!.id, body)).rejects.toMatchObject({ key: 'investor.installment.notPayable' });

		await h.payoutService.payInstallment(finance, second!.id, body);
		expect(h.agreements.get(draft.id)!.status).toBe('completed');
		expect(h.positionOf(investor.id).loanOutstanding).toBe(0);
	});

	test('the payment refuses a payout that is not open, a partial amount, a receipt, and the B2 types until implemented', async () => {
		const investor = await register();
		const withdrawal = await h.fundService.createOwnerEntry(owner, { direction: 'out', investorId: investor.id, amount: rupiah(1_000), note: null });
		const input = (amount: number, paymentType: 'disbursement' | 'receipt' = 'disbursement') => ({
			paymentType,
			counterpartyType: 'investor' as const,
			counterpartyId: investor.id,
			amount,
			paymentMethod: 'bank_transfer' as const,
			paymentDate: '2026-11-30',
			cashBankAccountId: BANK,
			referenceNumber: null,
			notes: null,
		});
		const ctx = { organizationId: 'org-1', actorUserId: finance.userId };
		await expect(
			h.paymentService.payNow(ctx, input(100), [{ payableType: 'investor_withdrawal', payableId: withdrawal.id, amount: 100 }], {}),
		).rejects.toBeInstanceOf(PaymentOverAllocationError);
		await expect(
			h.paymentService.payNow(ctx, input(rupiah(1_000), 'receipt'), [{ payableType: 'investor_withdrawal', payableId: withdrawal.id, amount: rupiah(1_000) }], {}),
		).rejects.toBeInstanceOf(PaymentTargetNotIssuedError);
		await expect(
			h.paymentService.payNow(ctx, input(1), [{ payableType: 'investor_profit_share', payableId: withdrawal.id, amount: 1 }], {}),
		).rejects.toBeInstanceOf(PaymentTargetNotIssuedError);
		expect(await h.payable.payable('investor_withdrawal', withdrawal.id)).toEqual({ outstanding: rupiah(1_000), counterpartyId: investor.id });
		expect(await h.payable.payable('project_fund_settlement', withdrawal.id)).toBeNull();
	});

	test('payables list approved withdrawals and installments due within 30 days or overdue', async () => {
		const investor = await register();
		await h.fundService.createOwnerEntry(owner, { direction: 'out', investorId: investor.id, amount: rupiah(1_000), note: null });
		const draft = await h.agreementService.create(
			owner,
			agreementCreateSchema.parse({
				kind: 'loan',
				investorId: investor.id,
				signedOn: '2026-11-05',
				principalAmount: rupiah(3_000),
				returnType: 'fixed_amount',
				returnAmount: 0,
				installmentCount: 3,
				firstDueDate: '2026-12-15',
			}),
		);
		await h.agreementService.activate(owner, draft.id, { effectiveDate: '2026-11-05', cashBankAccountId: BANK, proofDocumentId: null });
		const payables = await h.fundService.payables('2026-12-20');
		expect(payables.withdrawals).toHaveLength(1);
		expect(payables.installments.map((row) => [row.sequence, row.overdue])).toEqual([
			[1, true],
			[2, false],
		]);
		expect(payables.profitShares).toEqual([]);
		expect(payables.settlements).toEqual([]);
		const summary = await h.investorService.summary('2026-12-10');
		expect(summary).toMatchObject({ installmentsDue7d: 1, installmentsOverdue: 0, loanOutstanding: rupiah(3_000) });
	});
});

describe('route authorization', () => {
	const allowed = (role: string, requirement: string) => {
		const [resource, action] = requirement.split(':');
		return authorizeErpPermissions([role], { [resource!]: [action!] } as never);
	};
	const FINANCE_ALLOWED = new Set([
		'GET /investors',
		'GET /investors/summary',
		'GET /investors/:id',
		'GET /investors/payables',
		'GET /investors/agreements',
		'GET /investors/agreements/:id/installments',
		'GET /investors/funds',
		'POST /investors/funds/:id/pay',
		'POST /investors/installments/:id/pay',
	]);

	test('the owner reaches every route', () => {
		for (const permission of Object.values(INVESTOR_ADMIN_ROUTE_PERMISSIONS)) expect(allowed('owner', permission)).toBe(true);
	});

	test('finance reads and pays, nothing else', () => {
		for (const [route, permission] of Object.entries(INVESTOR_ADMIN_ROUTE_PERMISSIONS)) {
			expect([route, allowed('finance', permission)]).toEqual([route, FINANCE_ALLOWED.has(route)]);
		}
	});

	test('another role reaches none', () => {
		for (const role of ['sales', 'hr', 'technician']) {
			for (const permission of Object.values(INVESTOR_ADMIN_ROUTE_PERMISSIONS)) expect(allowed(role, permission)).toBe(false);
		}
	});
});
