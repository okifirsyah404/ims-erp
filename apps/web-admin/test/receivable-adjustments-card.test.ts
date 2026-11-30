import { describe, expect, test } from 'bun:test';
import { matchQuery } from '@tanstack/react-query';

import { ADJUSTMENT_REFRESH_KEYS } from '@/components/finance/receivable-adjustments-card';
import { arAgingQueryOptions, creditMemosQueryOptions, writeOffRequestsQueryOptions } from '@/lib/finance-api';
import { invoiceQueryOptions, invoicesQueryOptions } from '@/lib/invoice-api';

/** True when one of the card's refresh prefixes would invalidate `queryKey`. */
const refreshed = (queryKey: readonly unknown[]) =>
	ADJUSTMENT_REFRESH_KEYS.some((prefix) =>
		matchQuery({ queryKey: [...prefix] }, { queryKey, queryHash: JSON.stringify(queryKey) } as never),
	);

describe('receivable adjustments refresh (M09-8 UAT finding)', () => {
	test('a credit memo or write-off refreshes the invoice detail and list it changed', () => {
		expect(refreshed(invoiceQueryOptions('inv-1').queryKey)).toBe(true);
		expect(refreshed(invoicesQueryOptions({ page: 1, limit: 20 }).queryKey)).toBe(true);
	});

	test('it also refreshes the memo list, the write-off requests and the AR aging', () => {
		expect(refreshed(creditMemosQueryOptions({ page: 1, limit: 50, invoiceId: 'inv-1' }).queryKey)).toBe(true);
		expect(refreshed(writeOffRequestsQueryOptions().queryKey)).toBe(true);
		expect(refreshed(arAgingQueryOptions().queryKey)).toBe(true);
	});
});
