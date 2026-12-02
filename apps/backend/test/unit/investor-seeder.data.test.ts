/**
 * Guard tests for the investor demo data (M11-4, A-10).
 *
 * @remarks
 * The seeder runs against a live database, so its data is asserted here
 * against the CHECKs of `investor.schema.ts`: a seed row that would violate a
 * constraint fails in CI instead of on someone's `drizzle:seed`.
 */
import { describe, expect, test } from 'bun:test';
import { rupiah } from '@ims-erp/common/money';
import {
	FUND_DIRECTIONS,
	FUND_SOURCES,
	FUND_TRANSACTION_STATUSES,
	PROFIT_SHARING_FREQUENCIES,
} from '@drizzle/schemas/investor.schema';
import { INVESTOR_DEMO, type TDemoFund } from '../../database/seeders/seed/investor-demo.data';
import { buildFlatLoanSchedule } from '../../src/app/investor/utils/loan-schedule';

const ALIGNED_MONTHS: Record<string, readonly number[]> = {
	monthly: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
	quarterly: [1, 4, 7, 10],
	semiannual: [1, 7],
	annual: [1],
};

const allFunds = (): TDemoFund[] =>
	INVESTOR_DEMO.investors.flatMap((investor) => [
		...investor.capital.funds,
		...(investor.loan ? [investor.loan.disbursement] : []),
		...(investor.projectFund ? [investor.projectFund.deposit] : []),
	]);

describe('investor demo data matches the schema CHECKs', () => {
	test('settings: aligned calendar start, basis points in range', () => {
		const { settings } = INVESTOR_DEMO;
		expect(PROFIT_SHARING_FREQUENCIES).toContain(settings.frequency);
		const [, month, day] = settings.effectiveFrom.split('-').map(Number);
		expect(day).toBe(1);
		expect(ALIGNED_MONTHS[settings.frequency]).toContain(month!);
		for (const bps of [settings.investorShareBps, settings.reserveBps]) {
			expect(Number.isInteger(bps) && bps >= 0 && bps <= 10_000).toBe(true);
		}
		expect(settings.minCashBalance).toBe(rupiah(50_000_000));
	});

	test('fund rows: vocabularies, flow, positive integer sen, received rows dated in November 2026', () => {
		for (const fund of allFunds()) {
			expect(FUND_DIRECTIONS).toContain(fund.direction);
			expect(FUND_SOURCES).toContain(fund.source);
			expect(FUND_TRANSACTION_STATUSES).toContain(fund.status);
			expect(Number.isSafeInteger(fund.amount) && fund.amount > 0).toBe(true);
			if (fund.direction === 'in') expect(['submitted', 'received', 'rejected', 'cancelled']).toContain(fund.status);
			if (fund.source === 'initial') expect([fund.direction, fund.status]).toEqual(['in', 'received']);
			if (fund.status === 'received') expect(fund.effectiveDate).toMatch(/^2026-11-\d{2}$/);
		}
	});

	test('codes are unique and use the SEED series', () => {
		const codes = [
			...INVESTOR_DEMO.investors.map((investor) => investor.code),
			...INVESTOR_DEMO.investors.flatMap((investor) => [
				investor.capital.agreementCode,
				...(investor.loan ? [investor.loan.agreementCode] : []),
				...(investor.projectFund ? [investor.projectFund.agreementCode] : []),
			]),
			...allFunds().map((fund) => fund.code),
		];
		expect(new Set(codes).size).toBe(codes.length);
		for (const code of codes) expect(code).toMatch(/^IV[SAF]-SEED-\d{3}$/);
	});

	test('the capital pool starts with Budi Rp 500 jt and Sari Rp 250 jt', () => {
		const received = INVESTOR_DEMO.investors.map((investor) =>
			investor.capital.funds.filter((fund) => fund.status === 'received').reduce((total, fund) => total + fund.amount, 0),
		);
		expect(received).toEqual([rupiah(500_000_000), rupiah(250_000_000)]);
		expect(INVESTOR_DEMO.investors[0]!.name).toBe('Bapak Budi Santoso');
	});

	test('the loan disbursement equals its principal and the schedule pays it back', () => {
		const loan = INVESTOR_DEMO.investors[0]!.loan!;
		expect(loan.disbursement.amount).toBe(loan.principalAmount);
		const schedule = buildFlatLoanSchedule(loan);
		expect(schedule.reduce((total, row) => total + row.principalAmount, 0)).toBe(loan.principalAmount);
		expect(schedule.reduce((total, row) => total + row.returnAmount, 0)).toBe(rupiah(10_000_000));
	});

	test('the project fund share is within 1..10000 bps and its deposit equals the commitment', () => {
		const fund = INVESTOR_DEMO.investors[0]!.projectFund!;
		expect(fund.marginShareBps).toBeGreaterThanOrEqual(1);
		expect(fund.marginShareBps).toBeLessThanOrEqual(10_000);
		expect(fund.deposit.amount).toBe(fund.committedAmount);
	});
});
