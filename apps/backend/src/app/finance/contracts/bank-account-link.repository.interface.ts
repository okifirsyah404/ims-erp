import type { TTx } from '@drizzle/types';
import type { TBankAccountLinkSelect } from '@drizzle/schemas/finance.schema';

export interface IBankAccountLinkRepository {
	findBankAccountLinkByCashAccount(
		organizationId: string,
		cashBankAccountId: string,
	): Promise<TBankAccountLinkSelect | null>;
	upsertBankAccountLink(
		row: {
			organizationId: string;
			cashBankAccountId: string;
			chartOfAccountId: string;
			isActive: boolean;
		},
		tx?: TTx,
	): Promise<TBankAccountLinkSelect>;
	deactivateBankAccountLink(organizationId: string, cashBankAccountId: string): Promise<void>;
	/** ERP-0254: GL account ids linked to the organization's cash/bank accounts (live links). */
	linkedChartOfAccountIds(organizationId: string): Promise<string[]>;
}
