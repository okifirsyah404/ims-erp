import type { TAgingBucket } from '../contracts/payment.contract';

const DAY_MS = 86_400_000;

/**
 * Whole days a due date lies before `asOf` (both `YYYY-MM-DD`); 0 when not
 * yet due or without a due date.
 */
export function daysOverdue(dueDate: string | null, asOf: string): number {
	if (!dueDate) return 0;
	return Math.max(0, Math.floor((Date.parse(asOf) - Date.parse(dueDate)) / DAY_MS));
}

/** The aging bucket of an open item on `asOf` (current/1-30/31-60/61-90/90+). */
export function agingBucketOf(dueDate: string | null, asOf: string): TAgingBucket {
	const days = daysOverdue(dueDate, asOf);
	if (days <= 0) return 'current';
	if (days <= 30) return 'd1_30';
	if (days <= 60) return 'd31_60';
	if (days <= 90) return 'd61_90';
	return 'd90plus';
}
