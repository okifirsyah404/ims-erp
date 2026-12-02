/**
 * The period breakdown (ERP-0254, owner decision Q29): the project-fund share
 * is shown for information only — its expense is already in the profit after
 * tax — so the base is profit after tax minus the loss carried in.
 */
import { describe, expect, test } from 'bun:test';

import { breakdownSteps } from '@/components/investor/profit-sharing-detail-page';
import type { TProfitSharingPeriodDetail } from '@/lib/investor-api';

const t = (key: string) => key;

describe('breakdownSteps', () => {
	test('the project-fund share is an informational row; the base adds up without it', () => {
		const period = {
			profitBeforeTax: 150,
			incomeTax: 20,
			profitAfterTax: 130,
			lossCarriedIn: 30,
			projectFundShare: 10,
			reserveBps: 1_000,
			reserveAmount: 10,
			distributableAmount: 90,
			investorShareBps: 3_000,
			investorPoolAmount: 27,
			deferredCarriedIn: 0,
			cashBalance: 0,
			minCashBalance: 0,
			cashCapAmount: 0,
			payableAmount: 27,
			lossCarriedOut: 0,
		} as TProfitSharingPeriodDetail;
		const steps = breakdownSteps(period, t, 'id');
		const step = (key: string) => steps.find((row) => row.key === key)!;
		expect(step('project')).toMatchObject({ amount: 10, info: true });
		expect(step('project').sign).toBeUndefined();
		expect(step('base').amount).toBe(100);
		expect(step('base').amount).toBe(step('pat').amount - step('lossIn').amount);
		expect(step('reserve').amount + step('distributable').amount).toBe(step('base').amount);
	});
});
