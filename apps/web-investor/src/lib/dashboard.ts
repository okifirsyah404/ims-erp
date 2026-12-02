import type { TLoanInstallment, TProfitSharingEntry } from '@/lib/portal-api';

/** paid / due / overdue (plus cancelled): the badge an installment shows. */
export type TInstallmentBadge = 'paid' | 'due' | 'overdue' | 'cancelled';

export function installmentBadge(installment: Pick<TLoanInstallment, 'status' | 'overdue'>): TInstallmentBadge {
	if (installment.status === 'paid') return 'paid';
	if (installment.status === 'cancelled') return 'cancelled';
	return installment.overdue ? 'overdue' : 'due';
}

/**
 * `base = profitAfterTax − lossCarriedIn` (spec G6–G12), shown as its own
 * step. The project-fund share is not subtracted: its expense is already in
 * the profit after tax (owner decision Q29), so the breakdown shows it for
 * information only. Integer minor units, so the difference is exact.
 */
export function profitSharingBase(entry: {
	breakdown: Pick<TProfitSharingEntry['breakdown'], 'profitAfterTax' | 'lossCarriedIn'>;
}): number {
	const { profitAfterTax, lossCarriedIn } = entry.breakdown;
	return profitAfterTax - lossCarriedIn;
}

/** Years offered by the filter: from the first year with data to this year, newest first. */
export function dashboardYears(dataYears: readonly number[], thisYear: number): number[] {
	const first = Math.min(thisYear, ...dataYears);
	return Array.from({ length: thisYear - first + 1 }, (_, index) => thisYear - index);
}
