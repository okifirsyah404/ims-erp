/**
 * ERP-0254 part B2: profit sharing, project-fund settlements and yearly
 * reports — calculation, journals, payouts through the payment ledger and
 * route authorization. In-memory, see `profit-sharing.harness.ts`.
 */
import 'reflect-metadata';
import { beforeEach, describe, expect, test } from 'bun:test';
import { rupiah } from '@ims-erp/common/money';
import { ExportedCashPositionService } from '../../src/app/finance/services/exported-cash-position.service';
import { ExportedProfitService } from '../../src/app/finance/services/exported-profit.service';
import { PROFIT_SHARING_ROUTE_PERMISSIONS } from '../../src/app/investor/controllers/profit-sharing.controller';
import { agreementCreateSchema, investorCreateSchema } from '../../src/app/investor/contracts/investor.contract';
import { averageDailyCapital, calculateProfitSharing } from '../../src/app/investor/utils/profit-sharing-calculation';
import { nextEffectiveFrom, periodContaining } from '../../src/app/investor/utils/profit-sharing-calendar';
import { authorizeErpPermissions } from '../../src/providers/better-auth/ac/organization-ac';
import { BANK, CODES, finance, owner, PROJECT } from './investor.harness';
import { makeProfitSharingHarness } from './profit-sharing.harness';

/* ======================================================================== *
 * Pure calculation
 * ======================================================================== */

describe('average daily capital (G7, decision 5)', () => {
	test('a deposit counts from its effective date, a withdrawal reduces from its paid date', () => {
		// 300 from day 1, −100 paid on the 16th: 15 days × 300 + 15 days × 200 over 30 days = 250.
		expect(
			averageDailyCapital(
				[
					{ date: '2026-11-01', delta: rupiah(300) },
					{ date: '2026-11-16', delta: -rupiah(100) },
				],
				'2026-11-01',
				'2026-11-30',
			),
		).toBe(rupiah(250));
		// Deposit before the period counts all along; a movement after the period is ignored.
		expect(averageDailyCapital([{ date: '2026-10-15', delta: 300 }, { date: '2026-12-01', delta: 999 }], '2026-11-01', '2026-11-30')).toBe(300);
		// 100 from the 11th (20 days) + 50 from the 26th (5 days) = 2 250 capital-days / 30 = 75.
		expect(
			averageDailyCapital(
				[
					{ date: '2026-11-11', delta: rupiah(100) },
					{ date: '2026-11-26', delta: rupiah(50) },
				],
				'2026-11-01',
				'2026-11-30',
			),
		).toBe(rupiah(75));
	});

	test('rounds half-even to the sen and is never negative', () => {
		// 1 sen for 15 of 30 days = 0.5 → 0 (even); 3 sen for 15 days = 1.5 → 2.
		expect(averageDailyCapital([{ date: '2026-11-16', delta: 1 }], '2026-11-01', '2026-11-30')).toBe(0);
		expect(averageDailyCapital([{ date: '2026-11-16', delta: 3 }], '2026-11-01', '2026-11-30')).toBe(2);
		expect(averageDailyCapital([{ date: '2026-11-01', delta: -5 }], '2026-11-01', '2026-11-30')).toBe(0);
		expect(averageDailyCapital([], '2026-11-01', '2026-11-30')).toBe(0);
	});
});

describe('calculation steps (G6–G12)', () => {
	const base = {
		profitBeforeTax: rupiah(150_000_000),
		incomeTax: rupiah(20_000_000),
		profitAfterTax: rupiah(130_000_000),
		lossCarriedIn: 0,
		projectFundShare: 0,
		reserveBps: 1_000,
		investorShareBps: 3_000,
		minCashBalance: rupiah(50_000_000),
		cashBalance: rupiah(1_000_000_000),
		investors: [
			{ investorId: 'a', agreementId: 'ca', averageCapital: rupiah(250_000_000), deferredIn: 0 },
			{ investorId: 'b', agreementId: 'cb', averageCapital: rupiah(75_000_000), deferredIn: 0 },
		],
	};

	test('reserve, pool and shares by average capital; the lines add up exactly to the pool', () => {
		const result = calculateProfitSharing(base);
		expect(result).toMatchObject({
			reserveAmount: rupiah(13_000_000),
			distributableAmount: rupiah(117_000_000),
			investorPoolAmount: rupiah(35_100_000),
			totalAverageCapital: rupiah(325_000_000),
			cashCapAmount: 0,
			payableAmount: rupiah(35_100_000),
			lossCarriedOut: 0,
		});
		expect(result.lines.map((line) => line.shareAmount)).toEqual([rupiah(27_000_000), rupiah(8_100_000)]);
		// Odd amounts still add up to the sen.
		const odd = calculateProfitSharing({
			...base,
			profitAfterTax: 1_000_003,
			investors: [1, 1, 1].map((capital, index) => ({ investorId: `i${index}`, agreementId: `c${index}`, averageCapital: capital, deferredIn: 0 })),
		});
		expect(odd.lines.reduce((sum, line) => sum + line.shareAmount, 0)).toBe(odd.investorPoolAmount);
	});

	test('a loss is carried out and nothing is shared; the next period deducts it (loss carried forward)', () => {
		const loss = calculateProfitSharing({ ...base, profitAfterTax: -rupiah(20_000_000) });
		expect(loss).toMatchObject({ lossCarriedOut: rupiah(20_000_000), reserveAmount: 0, distributableAmount: 0, investorPoolAmount: 0, payableAmount: 0 });
		expect(loss.lines.every((line) => line.payableAmount === 0)).toBe(true);
		const next = calculateProfitSharing({ ...base, profitAfterTax: rupiah(50_000_000), lossCarriedIn: rupiah(20_000_000) });
		// base 30 → reserve 3 → distributable 27 → pool 8.1
		expect(next).toMatchObject({ reserveAmount: rupiah(3_000_000), investorPoolAmount: rupiah(8_100_000), lossCarriedOut: 0 });
		// A loss bigger than the profit keeps carrying the rest.
		expect(calculateProfitSharing({ ...base, profitAfterTax: rupiah(5_000_000), lossCarriedIn: rupiah(20_000_000) }).lossCarriedOut).toBe(
			rupiah(15_000_000),
		);
	});

	test('the project-fund share is recorded but not deducted again: it is already in the profit after tax (Q29)', () => {
		const without = calculateProfitSharing(base);
		const result = calculateProfitSharing({ ...base, projectFundShare: rupiah(10_000_000) });
		expect(result.projectFundShare).toBe(rupiah(10_000_000));
		// base = 130 − 0 = 130 → reserve 13 → distributable 117 → pool 35.1, exactly as without a share.
		expect(result).toMatchObject({ reserveAmount: rupiah(13_000_000), distributableAmount: rupiah(117_000_000), investorPoolAmount: rupiah(35_100_000) });
		expect({ ...result, projectFundShare: 0 }).toEqual(without);
		// The steps add up without it: base = profit after tax − loss carried in.
		const withLoss = calculateProfitSharing({ ...base, lossCarriedIn: rupiah(30_000_000), projectFundShare: rupiah(10_000_000) });
		expect(withLoss.reserveAmount + withLoss.distributableAmount).toBe(rupiah(100_000_000));
		// A share larger than the profit does not turn the period into a loss.
		expect(calculateProfitSharing({ ...base, projectFundShare: rupiah(500_000_000) }).lossCarriedOut).toBe(0);
	});

	test('the cash cap keeps the minimum balance and defers the rest per line; deferred amounts come back next period', () => {
		const capped = calculateProfitSharing({ ...base, cashBalance: rupiah(70_000_000) });
		// owed 35.1M, spare cash 20M → cap 15.1M, payable 20M.
		expect(capped).toMatchObject({ cashCapAmount: rupiah(15_100_000), payableAmount: rupiah(20_000_000) });
		expect(capped.lines.map((line) => line.deferredOut)).toEqual([1_161_538_462, 348_461_538]);
		expect(capped.lines.reduce((sum, line) => sum + line.deferredOut, 0)).toBe(capped.cashCapAmount);
		expect(capped.lines.reduce((sum, line) => sum + line.payableAmount, 0)).toBe(capped.payableAmount);
		for (const line of capped.lines) expect(line.payableAmount).toBe(line.shareAmount + line.deferredIn - line.deferredOut);

		// Next period: a loss, enough cash — only the deferred amounts are payable, per investor.
		const next = calculateProfitSharing({
			...base,
			profitAfterTax: -rupiah(1_000_000),
			investors: capped.lines.map((line) => ({ ...line, deferredIn: line.deferredOut })),
		});
		expect(next).toMatchObject({ investorPoolAmount: 0, deferredCarriedIn: rupiah(15_100_000), cashCapAmount: 0, payableAmount: rupiah(15_100_000) });
		expect(next.lines.map((line) => line.payableAmount)).toEqual([1_161_538_462, 348_461_538]);

		// No spare cash at all: everything is deferred.
		const dry = calculateProfitSharing({ ...base, cashBalance: rupiah(10_000_000) });
		expect(dry).toMatchObject({ cashCapAmount: rupiah(35_100_000), payableAmount: 0 });
	});

	test('no capital in the period: no pool', () => {
		const result = calculateProfitSharing({ ...base, investors: [] });
		expect(result).toMatchObject({ investorPoolAmount: 0, payableAmount: 0, distributableAmount: rupiah(117_000_000) });
		expect(result.lines).toEqual([]);
	});
});

describe('calendar (G11)', () => {
	test('periods are calendar aligned', () => {
		expect(periodContaining('2026-11-15', 3)).toEqual({ start: '2026-10-01', end: '2026-12-31' });
		expect(periodContaining('2026-02-10', 1)).toEqual({ start: '2026-02-01', end: '2026-02-28' });
		expect(periodContaining('2026-08-01', 6)).toEqual({ start: '2026-07-01', end: '2026-12-31' });
	});

	test('a change takes effect at the next boundary of the larger frequency', () => {
		expect(nextEffectiveFrom('2026-11-15', 'monthly', 'monthly')).toBe('2026-12-01');
		expect(nextEffectiveFrom('2026-11-15', 'quarterly', 'monthly')).toBe('2027-01-01');
		// Quarterly → monthly waits for the end of the running quarter.
		expect(nextEffectiveFrom('2026-08-15', 'monthly', 'quarterly')).toBe('2026-10-01');
		expect(nextEffectiveFrom('2026-08-15', 'annual', 'quarterly')).toBe('2027-01-01');
		expect(nextEffectiveFrom('2026-12-02', 'semiannual', null)).toBe('2027-01-01');
	});
});

describe('finance contracts used by profit sharing', () => {
	test('cashBankLedgerBalanceAt sums the GL balances of the linked cash/bank accounts up to the date', async () => {
		const asked: string[][] = [];
		const service = new ExportedCashPositionService(
			{ linkedChartOfAccountIds: async () => ['gl-bank', 'gl-cash'] },
			{
				activity: async (_org: string, from: string, to: string) => {
					asked.push([from, to]);
					return [
						{ accountId: 'gl-bank', debit: 100, credit: 30 },
						{ accountId: 'gl-cash', debit: 5, credit: 0 },
						{ accountId: 'gl-revenue', debit: 0, credit: 1_000 },
					];
				},
			},
		);
		expect(await service.cashBankLedgerBalanceAt('org-1', '2026-11-30')).toBe(75);
		expect(asked).toEqual([['0001-01-01', '2026-11-30']]);
		const none = new ExportedCashPositionService({ linkedChartOfAccountIds: async () => [] }, { activity: async () => [] });
		expect(await none.cashBankLedgerBalanceAt('org-1', '2026-11-30')).toBe(0);
	});

	test('monthLockState reads the accounting period without computing the profit', async () => {
		const statuses: Record<string, string> = { '2026-10': 'locked', '2026-11': 'closed', '2026-12': 'open' };
		const service = new ExportedProfitService(
			{ findPeriodByMonth: async (_org: string, year: number, month: number) => {
				const status = statuses[`${year}-${String(month).padStart(2, '0')}`];
				return status ? ({ status } as never) : null;
			} },
			{ profitAndLoss: async () => { throw new Error('not expected'); } },
			{ resolveAccountId: async () => 'x' },
		);
		expect(await service.monthLockState('org-1', 2026, 10)).toBe('locked');
		expect(await service.monthLockState('org-1', 2026, 11)).toBe('closed');
		expect(await service.monthLockState('org-1', 2026, 12)).toBe('open');
		expect(await service.monthLockState('org-1', 2027, 1)).toBe('missing');
	});
});

/* ======================================================================== *
 * Services
 * ======================================================================== */

let s: ReturnType<typeof makeProfitSharingHarness>;
beforeEach(() => {
	s = makeProfitSharingHarness();
});

const register = (name: string, email: string, amount: number, effectiveDate: string) =>
	s.core.investorService.create(
		owner,
		investorCreateSchema.parse({ name, email, initialCapital: { amount, effectiveDate, cashBankAccountId: BANK } }),
	);

const pay = { paymentDate: '2026-11-30', cashBankAccountId: BANK, paymentMethod: 'bank_transfer' as const, referenceNumber: null };

/** Last element (the backend lib target has no `Array.prototype.at`). */
const last = <T>(rows: T[]): T | undefined => rows[rows.length - 1];

/** Monthly settings from November, November locked with 130M profit after tax, two capital investors. */
async function november(cashBalance = rupiah(70_000_000)) {
	await s.settingsRepo.insert({
		effectiveFrom: '2026-11-01',
		frequency: 'monthly',
		investorShareBps: 3_000,
		reserveBps: 1_000,
		minCashBalance: rupiah(50_000_000),
	});
	const a = await register('Ani', 'ani@example.com', rupiah(300_000_000), '2026-11-01');
	const b = await register('Budi', 'budi@example.com', rupiah(100_000_000), '2026-11-11');
	// A withdraws 100M, paid on the 16th; B deposits 50M on the 26th.
	const withdrawal = await s.core.fundService.createOwnerEntry(owner, { direction: 'out', investorId: a.id, amount: rupiah(100_000_000), note: null });
	await s.core.payoutService.payWithdrawal(finance, withdrawal.id, { ...pay, paymentDate: '2026-11-16' });
	await s.core.fundService.createOwnerEntry(owner, {
		direction: 'in',
		investorId: b.id,
		amount: rupiah(50_000_000),
		effectiveDate: '2026-11-26',
		cashBankAccountId: BANK,
		proofDocumentId: null,
		note: null,
	});
	s.lockedMonths.add('2026-11');
	s.monthProfits.set('2026-11', {
		revenue: rupiah(400_000_000),
		profitBeforeTax: rupiah(150_000_000),
		incomeTaxExpense: rupiah(20_000_000),
		profitAfterTax: rupiah(130_000_000),
	});
	s.cash.balance = cashBalance;
	return { a, b };
}

describe('profit-sharing settings', () => {
	test('a new version takes effect at the next boundary; saving again before it replaces it; later pending versions are dropped', async () => {
		await s.settingsRepo.insert({ effectiveFrom: '2026-11-01', frequency: 'monthly', investorShareBps: 3_000, reserveBps: 1_000, minCashBalance: 0 });
		const state = await s.settingsService.state('2026-11-15');
		expect(state.current?.effectiveFrom).toBe('2026-11-01');
		expect(state.nextEffectiveFrom).toEqual({ monthly: '2026-12-01', quarterly: '2027-01-01', semiannual: '2027-01-01', annual: '2027-01-01' });

		const quarterly = await s.settingsService.create(owner, { frequency: 'quarterly', investorShareBps: 2_500, reserveBps: 500, minCashBalance: 0, note: null }, '2026-11-15');
		expect(quarterly).toMatchObject({ effectiveFrom: '2027-01-01', frequency: 'quarterly' });
		const again = await s.settingsService.create(owner, { frequency: 'annual', investorShareBps: 2_000, reserveBps: 500, minCashBalance: 0, note: null }, '2026-11-20');
		expect(again.id).toBe(quarterly.id);
		expect(again).toMatchObject({ effectiveFrom: '2027-01-01', frequency: 'annual', investorShareBps: 2_000 });
		// Monthly from December supersedes the pending January version.
		const monthly = await s.settingsService.create(owner, { frequency: 'monthly', investorShareBps: 3_500, reserveBps: 0, minCashBalance: 0, note: null }, '2026-11-20');
		expect(monthly.effectiveFrom).toBe('2026-12-01');
		expect((await s.settingsRepo.listAll()).map((row) => row.effectiveFrom)).toEqual(['2026-12-01', '2026-11-01']);
		expect(s.core.audits.filter((entry) => entry.action === 'profit_sharing_settings.updated')).toHaveLength(3);
	});

	test('a version a calculated period uses is never replaced', async () => {
		const future = await s.settingsRepo.insert({ effectiveFrom: '2026-12-01', frequency: 'monthly', investorShareBps: 3_000, reserveBps: 0, minCashBalance: 0 });
		s.periods.set('p-used', { id: 'p-used', settingsId: future.id, status: 'draft', deletedAt: null } as never);
		await expect(
			s.settingsService.create(owner, { frequency: 'monthly', investorShareBps: 1_000, reserveBps: 0, minCashBalance: 0, note: null }, '2026-11-20'),
		).rejects.toMatchObject({ key: 'investor.profitSharing.settings.used' });
	});
});

describe('profit-sharing periods', () => {
	test('available periods list the lock state per month; only the first locked one is computable', async () => {
		await s.settingsRepo.insert({ effectiveFrom: '2026-10-01', frequency: 'monthly', investorShareBps: 3_000, reserveBps: 0, minCashBalance: 0 });
		s.lockedMonths.add('2026-10');
		const available = await s.profitSharing.available('org-1', '2026-12-02');
		expect(available.map((row) => [row.periodStart, row.periodEnd, row.months[0]!.locked, row.computable])).toEqual([
			['2026-10-01', '2026-10-31', true, true],
			['2026-11-01', '2026-11-30', false, false],
			['2026-12-01', '2026-12-31', false, false],
		]);
	});

	test('refuses a period whose months are not all locked, and out-of-order periods', async () => {
		await november();
		s.lockedMonths.delete('2026-11');
		await expect(s.profitSharing.calculate(owner, '2026-11-01')).rejects.toMatchObject({
			key: 'investor.profitSharing.period.monthsNotLocked',
			params: { months: '2026-11' },
		});
		s.lockedMonths.add('2026-11');
		await expect(s.profitSharing.calculate(owner, '2026-12-01')).rejects.toMatchObject({ key: 'investor.profitSharing.period.notNext' });
	});

	test('calculation: average daily capital with a mid-period deposit and withdrawal, cash cap, lines add up to the pool', async () => {
		const { a, b } = await november();
		const period = await s.profitSharing.calculate(owner, '2026-11-01');
		expect(period).toMatchObject({
			status: 'draft',
			frequency: 'monthly',
			periodEnd: '2026-11-30',
			profitBeforeTax: rupiah(150_000_000),
			incomeTax: rupiah(20_000_000),
			profitAfterTax: rupiah(130_000_000),
			reserveAmount: rupiah(13_000_000),
			investorPoolAmount: rupiah(35_100_000),
			totalAverageCapital: rupiah(325_000_000),
			cashBalance: rupiah(70_000_000),
			cashCapAmount: rupiah(15_100_000),
			payableAmount: rupiah(20_000_000),
		});
		const byInvestor = new Map(period.lines.map((line) => [line.investorId, line]));
		expect(byInvestor.get(a.id)).toMatchObject({ averageCapital: rupiah(250_000_000), shareAmount: rupiah(27_000_000), deferredOut: 1_161_538_462 });
		expect(byInvestor.get(b.id)).toMatchObject({ averageCapital: rupiah(75_000_000), shareAmount: rupiah(8_100_000), deferredOut: 348_461_538 });
		expect(period.lines.reduce((sum, line) => sum + line.shareAmount, 0)).toBe(period.investorPoolAmount);
		expect(period.lines.reduce((sum, line) => sum + line.payableAmount, 0)).toBe(period.payableAmount);

		// Recalculate while draft: new figures replace the old lines.
		s.cash.balance = rupiah(500_000_000);
		const recalculated = await s.profitSharing.recalculate(owner, period.id);
		expect(recalculated).toMatchObject({ cashCapAmount: 0, payableAmount: rupiah(35_100_000) });
		expect(recalculated.lines).toHaveLength(2);
		expect(s.liveLines(period.id)).toHaveLength(2);
	});

	test('approve posts the accrual and marks lines; cancel reverses it; a new draft can follow', async () => {
		await november();
		const draft = await s.profitSharing.calculate(owner, '2026-11-01');
		const approved = await s.profitSharing.approve(owner, draft.id, '2026-11-30');
		expect(approved.status).toBe('approved');
		expect(s.core.journalOf(approved.journalEntryId)).toEqual([
			{ code: CODES.profit_distribution, debit: rupiah(20_000_000), credit: 0 },
			{ code: CODES.profit_share_payable, debit: 0, credit: rupiah(20_000_000) },
		]);
		expect(approved.lines.every((line) => line.status === 'pending')).toBe(true);
		await expect(s.profitSharing.recalculate(owner, draft.id)).rejects.toMatchObject({ key: 'investor.profitSharing.period.notDraft' });
		expect(s.core.audits.find((entry) => entry.action === 'profit_sharing_period.approved')?.meta).toMatchObject({ self_approved: true });

		const cancelled = await s.profitSharing.cancel(owner, draft.id, 'Salah hitung');
		expect(cancelled).toMatchObject({ status: 'cancelled', cancelReason: 'Salah hitung' });
		const reversal = [...s.core.entries.values()].find((entry) => entry.reversesEntryId === approved.journalEntryId);
		expect(reversal).toBeDefined();
		expect(s.core.journalOf(reversal!.id)).toEqual([
			{ code: CODES.profit_distribution, debit: 0, credit: rupiah(20_000_000) },
			{ code: CODES.profit_share_payable, debit: rupiah(20_000_000), credit: 0 },
		]);
		const again = await s.profitSharing.calculate(owner, '2026-11-01');
		expect(again.status).toBe('draft');
		expect(again.id).not.toBe(draft.id);
	});

	test('lines are paid through payNow; the period is paid when no line is pending; a paid line blocks cancellation', async () => {
		const { a } = await november();
		const draft = await s.profitSharing.calculate(owner, '2026-11-01');
		const approved = await s.profitSharing.approve(owner, draft.id, '2026-11-30');
		const payables = await s.core.fundService.payables('2026-11-30');
		expect(payables.profitShares).toEqual([]); // the core harness has no B2 payables source
		expect(await s.payables.profitShares()).toHaveLength(2);

		const lineA = approved.lines.find((line) => line.investorId === a.id)!;
		const paid = await s.profitSharing.payLine(finance, lineA.id, pay);
		expect(paid).toMatchObject({ status: 'paid', paidOn: '2026-11-30', periodCode: approved.code });
		expect(last(s.core.allocations)).toMatchObject({ payableType: 'investor_profit_share', payableId: lineA.id, amount: lineA.payableAmount });
		expect(last(s.core.settlementMovements)).toEqual({
			direction: 'out',
			amount: lineA.payableAmount,
			counterpartRole: 'profit_share_payable',
			sourceType: 'payment',
		});
		await expect(s.profitSharing.payLine(finance, lineA.id, pay)).rejects.toMatchObject({ key: 'investor.profitSharing.line.notPayable' });
		await expect(s.profitSharing.cancel(owner, draft.id, 'Terlambat')).rejects.toMatchObject({ key: 'investor.profitSharing.period.paidLine' });
		expect(s.periods.get(draft.id)!.status).toBe('approved');

		const lineB = approved.lines.find((line) => line.investorId !== a.id)!;
		await s.profitSharing.payLine(finance, lineB.id, pay);
		expect(s.periods.get(draft.id)).toMatchObject({ status: 'paid' });
		expect(s.periods.get(draft.id)!.paidAt).toBeInstanceOf(Date);
		expect(s.core.audits.filter((entry) => entry.action === 'profit_sharing_line.paid')).toHaveLength(2);
	});

	test('publish only approved/paid periods; deferred amounts and a loss carry into the next period per investor', async () => {
		const { a, b } = await november();
		const draft = await s.profitSharing.calculate(owner, '2026-11-01');
		await expect(s.profitSharing.publish(owner, draft.id)).rejects.toMatchObject({ key: 'investor.profitSharing.period.notApproved' });
		// December cannot start while November is a draft.
		s.lockedMonths.add('2026-12');
		await expect(s.profitSharing.calculate(owner, '2026-12-01')).rejects.toMatchObject({ key: 'investor.profitSharing.period.previousDraft' });
		await s.profitSharing.approve(owner, draft.id, '2026-11-30');
		const published = await s.profitSharing.publish(owner, draft.id);
		expect(published.publishedAt).toBeInstanceOf(Date);

		s.monthProfits.set('2026-12', { revenue: 0, profitBeforeTax: -rupiah(20_000_000), incomeTaxExpense: 0, profitAfterTax: -rupiah(20_000_000) });
		s.cash.balance = rupiah(500_000_000);
		const december = await s.profitSharing.calculate(owner, '2026-12-01');
		expect(december).toMatchObject({
			lossCarriedOut: rupiah(20_000_000),
			investorPoolAmount: 0,
			deferredCarriedIn: rupiah(15_100_000),
			cashCapAmount: 0,
			payableAmount: rupiah(15_100_000),
		});
		const byInvestor = new Map(december.lines.map((line) => [line.investorId, line]));
		expect(byInvestor.get(a.id)).toMatchObject({ averageCapital: rupiah(200_000_000), deferredIn: 1_161_538_462, payableAmount: 1_161_538_462 });
		expect(byInvestor.get(b.id)).toMatchObject({ averageCapital: rupiah(150_000_000), deferredIn: 348_461_538, payableAmount: 348_461_538 });
		// November cannot be cancelled any more: a later period exists.
		await expect(s.profitSharing.cancel(owner, draft.id, 'Coba')).rejects.toMatchObject({ key: 'investor.profitSharing.period.laterPeriod' });
	});

	test('the investor lines endpoint lists one investor with the period', async () => {
		const { a } = await november();
		await s.profitSharing.calculate(owner, '2026-11-01');
		const page = await s.profitSharing.lines({ investorId: a.id, page: 1, limit: 20 });
		expect(page.data).toHaveLength(1);
		expect(page.data[0]).toMatchObject({ investorId: a.id, investorName: 'Ani', periodStart: '2026-11-01', periodStatus: 'draft' });
	});
});

describe('project-fund settlements', () => {
	async function projectFund(margin: { contractValue: number; projectCost: number; status?: 'active' | 'closed' }) {
		const { a } = await november(rupiah(1_000_000_000));
		const draft = await s.core.agreementService.create(
			owner,
			agreementCreateSchema.parse({
				kind: 'project_fund',
				investorId: a.id,
				signedOn: '2026-11-02',
				projectId: PROJECT,
				committedAmount: rupiah(50_000_000),
				marginShareBps: 2_000,
			}),
		);
		await s.core.agreementService.activate(owner, draft.id, { effectiveDate: '2026-11-05', cashBankAccountId: BANK, proofDocumentId: null });
		s.projectDoubles.set(PROJECT, {
			projectId: PROJECT,
			code: 'PRJ-1',
			title: 'Demo',
			status: margin.status ?? 'closed',
			contractValue: margin.contractValue,
			projectCost: margin.projectCost,
			margin: margin.contractValue - margin.projectCost,
		});
		return { a, agreementId: draft.id };
	}

	test('ready → draft → approve (share accrual) → deducted by the period → paid in full; the agreement completes', async () => {
		const { a, agreementId } = await projectFund({ contractValue: rupiah(200_000_000), projectCost: rupiah(150_000_000) });
		const ready = await s.settlementService.ready();
		expect(ready).toEqual([
			expect.objectContaining({
				agreementId,
				projectCode: 'PRJ-1',
				margin: rupiah(50_000_000),
				shareAmount: rupiah(10_000_000),
				principalAmount: rupiah(50_000_000),
				totalAmount: rupiah(60_000_000),
			}),
		]);
		const draft = await s.settlementService.create(owner, agreementId);
		expect(draft).toMatchObject({ status: 'draft', shareAmount: rupiah(10_000_000), totalAmount: rupiah(60_000_000), projectTitle: 'Demo' });
		await expect(s.settlementService.create(owner, agreementId)).rejects.toMatchObject({ key: 'investor.settlement.exists' });
		expect(await s.settlementService.ready()).toEqual([]);

		const approved = await s.settlementService.approve(owner, draft.id, '2026-11-30');
		expect(s.core.journalOf(approved.journalEntryId)).toEqual([
			{ code: CODES.project_fund_share_expense, debit: rupiah(10_000_000), credit: 0 },
			{ code: CODES.investor_project_fund, debit: 0, credit: rupiah(10_000_000) },
		]);
		s.settlements.get(draft.id)!.approvedAt = new Date('2026-11-20T10:00:00+07:00');

		const period = await s.profitSharing.calculate(owner, '2026-11-01');
		// Recorded for information; not deducted again (Q29): the 5-1600 expense is
		// already inside the month's profit after tax (130 here, from finance).
		expect(period.projectFundShare).toBe(rupiah(10_000_000));
		// base 130 → reserve 13 → distributable 117 → pool 35.1
		expect(period).toMatchObject({ reserveAmount: rupiah(13_000_000), investorPoolAmount: rupiah(35_100_000) });
		expect(period.settlements.map((row) => row.id)).toEqual([draft.id]);
		expect(s.settlements.get(draft.id)!.periodId).toBe(period.id);

		const paid = await s.settlementService.pay(finance, draft.id, pay);
		expect(paid).toMatchObject({ status: 'paid', paidOn: '2026-11-30' });
		expect(last(s.core.allocations)).toMatchObject({ payableType: 'project_fund_settlement', payableId: draft.id, amount: rupiah(60_000_000) });
		expect(last(s.core.settlementMovements)).toMatchObject({ amount: rupiah(60_000_000), counterpartRole: 'investor_project_fund' });
		expect(s.core.agreements.get(agreementId)!.status).toBe('completed');
		expect(s.core.positionOf(a.id).projectFundActive).toBe(0);
		await expect(s.settlementService.pay(finance, draft.id, pay)).rejects.toMatchObject({ key: 'investor.settlement.notApproved' });
	});

	test('a margin ≤ 0 gives no share and no journal; the principal still comes back', async () => {
		const { agreementId } = await projectFund({ contractValue: rupiah(100_000_000), projectCost: rupiah(120_000_000) });
		const draft = await s.settlementService.create(owner, agreementId);
		expect(draft).toMatchObject({ margin: -rupiah(20_000_000), shareAmount: 0, principalAmount: rupiah(50_000_000), totalAmount: rupiah(50_000_000) });
		const approved = await s.settlementService.approve(owner, draft.id, '2026-11-30');
		expect(approved.journalEntryId).toBeNull();
		await s.settlementService.pay(finance, draft.id, pay);
		expect(last(s.core.allocations)).toMatchObject({ payableType: 'project_fund_settlement', amount: rupiah(50_000_000) });
	});

	test('refuses a project that is not closed; a draft can be cancelled with a reason, then drafted again', async () => {
		const { agreementId } = await projectFund({ contractValue: rupiah(200_000_000), projectCost: 0, status: 'active' });
		expect(await s.settlementService.ready()).toEqual([]);
		await expect(s.settlementService.create(owner, agreementId)).rejects.toMatchObject({ key: 'investor.settlement.projectNotClosed' });
		s.projectDoubles.get(PROJECT)!.status = 'closed';
		const draft = await s.settlementService.create(owner, agreementId);
		const cancelled = await s.settlementService.cancel(owner, draft.id, 'Biaya belum lengkap');
		expect(cancelled).toMatchObject({ status: 'cancelled', cancelReason: 'Biaya belum lengkap' });
		await expect(s.settlementService.approve(owner, draft.id)).rejects.toMatchObject({ key: 'investor.settlement.notDraft' });
		expect((await s.settlementService.create(owner, agreementId)).status).toBe('draft');
	});
});

describe('yearly reports', () => {
	test('figures from the locked months, profit shared from approved periods; publish, withdraw, edit rules', async () => {
		await november(rupiah(1_000_000_000));
		const draft = await s.profitSharing.calculate(owner, '2026-11-01');
		await s.profitSharing.approve(owner, draft.id, '2026-11-30');
		s.lockedMonths.add('2026-10');
		s.monthProfits.set('2026-10', { revenue: rupiah(100_000_000), profitBeforeTax: 0, incomeTaxExpense: 0, profitAfterTax: rupiah(10_000_000) });

		const report = await s.reportService.create(owner, { periodYear: 2026, title: 'Laporan 2026', summary: null });
		expect(report).toMatchObject({
			status: 'draft',
			revenue: rupiah(500_000_000),
			profitAfterTax: rupiah(140_000_000),
			profitShared: rupiah(35_100_000),
		});
		expect(report.missingMonths).toHaveLength(10);
		expect(report.missingMonths).not.toContain('2026-11');

		s.lockedMonths.add('2026-09');
		s.monthProfits.set('2026-09', { revenue: rupiah(1_000), profitBeforeTax: 0, incomeTaxExpense: 0, profitAfterTax: rupiah(1_000) });
		const refreshed = await s.reportService.update(owner, report.id, { refresh: true, summary: 'Tahun yang baik' });
		expect(refreshed).toMatchObject({ revenue: rupiah(500_001_000), summary: 'Tahun yang baik' });
		expect(refreshed.missingMonths).toHaveLength(9);

		const published = await s.reportService.publish(owner, report.id);
		expect(published).toMatchObject({ status: 'published', publishedBy: owner.userId });
		await expect(s.reportService.publish(owner, report.id)).rejects.toMatchObject({ key: 'investor.report.published' });
		await expect(s.reportService.update(owner, report.id, { title: 'X' })).rejects.toMatchObject({ key: 'investor.report.notDraft' });
		expect((await s.reportService.withdraw(owner, report.id)).status).toBe('withdrawn');
		await expect(s.reportService.withdraw(owner, report.id)).rejects.toMatchObject({ key: 'investor.report.notPublished' });
		expect(s.core.audits.filter((entry) => entry.action.startsWith('investor_report.')).map((entry) => entry.action)).toEqual([
			'investor_report.created',
			'investor_report.updated',
			'investor_report.published',
			'investor_report.withdrawn',
		]);
	});
});

/* ======================================================================== *
 * Route authorization
 * ======================================================================== */

describe('route authorization', () => {
	const allowed = (role: string, requirement: string) => {
		const [resource, action] = requirement.split(':');
		return authorizeErpPermissions([role], { [resource!]: [action!] } as never);
	};
	const FINANCE_ALLOWED = new Set([
		'GET /investors/profit-sharing/settings',
		'GET /investors/profit-sharing/periods',
		'GET /investors/profit-sharing/periods/available',
		'GET /investors/profit-sharing/periods/:id',
		'GET /investors/profit-sharing/lines',
		'POST /investors/profit-sharing/lines/:id/pay',
		'GET /investors/project-settlements/ready',
		'GET /investors/project-settlements',
		'POST /investors/project-settlements/:id/pay',
		'GET /investors/reports',
	]);

	test('the owner reaches every route', () => {
		for (const permission of Object.values(PROFIT_SHARING_ROUTE_PERMISSIONS)) expect(allowed('owner', permission)).toBe(true);
	});

	test('finance reads and pays, nothing else', () => {
		for (const [route, permission] of Object.entries(PROFIT_SHARING_ROUTE_PERMISSIONS)) {
			expect([route, allowed('finance', permission)]).toEqual([route, FINANCE_ALLOWED.has(route)]);
		}
	});

	test('another role reaches none', () => {
		for (const role of ['sales', 'hr', 'technician', 'accountant']) {
			for (const permission of Object.values(PROFIT_SHARING_ROUTE_PERMISSIONS)) expect(allowed(role, permission)).toBe(false);
		}
	});
});
