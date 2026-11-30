import type { TChartOfAccountSelect } from '@drizzle/schemas/finance.schema';

export type TCashFlowCategory = 'operating' | 'investing' | 'financing';

type TClassifiable = Pick<TChartOfAccountSelect, 'accountType' | 'normalBalance' | 'cashFlowCategory'>;

/** Revenue and expense accounts. */
export const isPl = (account: Pick<TChartOfAccountSelect, 'accountType'>) =>
	account.accountType === 'revenue' || account.accountType === 'expense';

/** Contra assets (accumulated depreciation) carry a credit normal balance. */
export const isContraAsset = (account: Pick<TChartOfAccountSelect, 'accountType' | 'normalBalance'>) =>
	account.accountType === 'asset' && account.normalBalance === 'credit';

/**
 * Cash-flow section of the counterpart of a cash movement (ERP-0148): P&L
 * accounts and contra assets are operating, otherwise the account's
 * `cash_flow_category`, and uncategorised accounts fall back to financing for
 * equity and operating for everything else.
 */
export function cashFlowCategoryOf(account: TClassifiable): TCashFlowCategory {
	if (isPl(account) || isContraAsset(account)) return 'operating';
	if (account.cashFlowCategory) return account.cashFlowCategory as TCashFlowCategory;
	return account.accountType === 'equity' ? 'financing' : 'operating';
}
