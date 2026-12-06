import { inject, injectable } from 'tsyringe';
import { EXPORTED_CUSTOMER_SERVICE_TOKEN } from '@app/customer/constants/di';
import type { ExportedCustomerService } from '@app/customer/services/exported-customer.service';
import { AR_OPEN_ITEM_REPOSITORY_TOKEN } from '../constants/di';
import type { IArOpenItemRepository } from '../contracts/ar-open-item.repository.interface';
import { AGING_BUCKETS, type TAgingBucket } from '../contracts/payment.contract';
import { agingBucketOf } from '../utils/aging';

/** One customer row of the receivables aging. */
export type TArAgingRow = {
	customerId: string | null;
	/** The customer's code; `null` without a customer or when it is gone. */
	customerCode: string | null;
	/** The customer's name; `null` without a customer or when it is gone. */
	customerName: string | null;
	buckets: Record<TAgingBucket, number>;
	total: number;
};

/** The receivables aging as of a date. */
export type TArAging = {
	asOfDate: string;
	/** The bucket names, in order. */
	buckets: string[];
	rows: TArAgingRow[];
	grandTotal: number;
};

/**
 * Receivables aging (F4): open AR items summed per customer into the aging
 * buckets as of a date.
 *
 * @remarks
 * The customer code and name come from the customer module's exported
 * service (U-3), so the screen shows a name instead of an id; a deleted or
 * unknown customer keeps `null` labels rather than failing the report.
 */
@injectable()
export class ReceivableAgingService {
	constructor(
		@inject(AR_OPEN_ITEM_REPOSITORY_TOKEN)
		private readonly openItems: Pick<IArOpenItemRepository, 'listArOpenItemsForAging'>,
		@inject(EXPORTED_CUSTOMER_SERVICE_TOKEN)
		private readonly customers: Pick<ExportedCustomerService, 'labelsByIds'>,
	) {}

	/**
	 * @param organizationId - The caller's organization
	 * @param filters - `asOfDate` (YYYY-MM-DD) and an optional `customerId`
	 */
	async aging(organizationId: string, filters: { asOfDate: string; customerId?: string }): Promise<TArAging> {
		const items = await this.openItems.listArOpenItemsForAging(organizationId, filters.customerId);
		const byCustomer = new Map<string, Omit<TArAgingRow, 'customerCode' | 'customerName'>>();
		for (const item of items) {
			const key = item.customerId ?? 'none';
			const entry = byCustomer.get(key) ?? {
				customerId: item.customerId,
				buckets: { current: 0, d1_30: 0, d31_60: 0, d61_90: 0, d90plus: 0 },
				total: 0,
			};
			const bucket = agingBucketOf(item.dueDate, filters.asOfDate);
			entry.buckets[bucket] += item.outstandingAmount;
			entry.total += item.outstandingAmount;
			byCustomer.set(key, entry);
		}
		const entries = [...byCustomer.values()];
		const labels = await this.customers.labelsByIds(
			entries.flatMap((entry) => (entry.customerId ? [entry.customerId] : [])),
		);
		const rows: TArAgingRow[] = entries.map((entry) => {
			const label = entry.customerId ? labels.get(entry.customerId) : undefined;
			return { ...entry, customerCode: label?.code ?? null, customerName: label?.name ?? null };
		});
		return {
			asOfDate: filters.asOfDate,
			buckets: [...AGING_BUCKETS],
			rows,
			grandTotal: rows.reduce((sum, row) => sum + row.total, 0),
		};
	}
}
