import { inject, injectable } from 'tsyringe';
import { BANK_ACCOUNT_LINK_REPOSITORY_TOKEN, STATEMENT_REPOSITORY_TOKEN } from '../constants/di';
import type { IBankAccountLinkRepository } from '../contracts/bank-account-link.repository.interface';
import type { IStatementRepository } from '../contracts/statement.contract';

/**
 * Cash position contract (ERP-0254, G10): the cash the company holds on a
 * date, as the general ledger says it.
 *
 * @remarks
 * The balance is the sum of the debit-side balances of the GL accounts linked
 * to a cash/bank account (`finance.bank_account_links`), over every posted
 * entry dated on or before the date (reversals included, like the reports).
 * Profit sharing uses it to cap a payout at the cash above the minimum
 * balance. Exported through `EXPORTED_CASH_POSITION_SERVICE_TOKEN`; it only
 * depends on finance's own repositories, so any module can inject it.
 */
@injectable()
export class ExportedCashPositionService {
	constructor(
		@inject(BANK_ACCOUNT_LINK_REPOSITORY_TOKEN) private readonly links: Pick<IBankAccountLinkRepository, 'linkedChartOfAccountIds'>,
		@inject(STATEMENT_REPOSITORY_TOKEN) private readonly statements: Pick<IStatementRepository, 'activity'>,
	) {}

	/**
	 * Cash/bank ledger balance at the end of `date` (`YYYY-MM-DD`), IDR minor
	 * units; may be negative when the books say so.
	 */
	async cashBankLedgerBalanceAt(organizationId: string, date: string): Promise<number> {
		const accountIds = new Set(await this.links.linkedChartOfAccountIds(organizationId));
		if (accountIds.size === 0) return 0;
		const activity = await this.statements.activity(organizationId, '0001-01-01', date);
		return activity.filter((row) => accountIds.has(row.accountId)).reduce((sum, row) => sum + row.debit - row.credit, 0);
	}
}
