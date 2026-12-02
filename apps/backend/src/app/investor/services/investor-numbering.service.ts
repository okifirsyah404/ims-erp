import { EXPORTED_COMPANY_SERVICE_TOKEN } from '@app/company/constants/di';
import type { ExportedCompanyService } from '@app/company/services/exported-company.service';
import type { TIssueOptions } from '@shared/numbering';
import { CodeNumberingServiceBase } from '@shared/numbering';
import { inject, injectable } from 'tsyringe';
import { INVESTOR_CODE_NUMBERING_REPOSITORY_TOKEN } from '../constants/di';
import type { InvestorCodeNumberingRepository } from '../repositories/code-numbering.repository';

/** Code types of `investor.code_numberings` (the `investor` entry of `CODE_TYPES_BY_SCHEMA`). */
export type TInvestorCodeType =
	| 'investor'
	| 'agreement'
	| 'fund_transaction'
	| 'profit_sharing_period'
	| 'project_fund_settlement'
	| 'report';

/**
 * Issues the investor module's codes from `investor.code_numberings`
 * (ADR-0033) and serves their settings. The investor tables are company-wide,
 * so no `{ORG}` source is wired.
 */
@injectable()
export class InvestorNumberingService extends CodeNumberingServiceBase {
	protected readonly schema = 'investor';

	constructor(
		@inject(INVESTOR_CODE_NUMBERING_REPOSITORY_TOKEN)
		numberings: InvestorCodeNumberingRepository,
		@inject(EXPORTED_COMPANY_SERVICE_TOKEN)
		company: Pick<ExportedCompanyService, 'requireDocumentCode'>,
	) {
		super(numberings, company);
	}

	/**
	 * Allocates the next code; pass the caller's `tx` so a failed save rolls the
	 * counter back.
	 *
	 * @throws {CompanyProfileRequiredError} Before the company profile was first saved
	 */
	async next(codeType: TInvestorCodeType, options: TIssueOptions = {}): Promise<string> {
		return this.issue(codeType, options);
	}
}
