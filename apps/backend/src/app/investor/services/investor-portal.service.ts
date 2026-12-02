import { DOCUMENT_SERVICE_TOKEN } from '@app/document/constants/di';
import type { DocumentService } from '@app/document/services/document.service';
import { PROJECT_LOOKUP_SERVICE_TOKEN } from '@app/project/constants/di';
import type { ProjectLookupService } from '@app/project/services/project-lookup.service';
import type { InvestorPortalContext } from '@authorization/investor-portal-guard';
import type { TInvestorSelect } from '@drizzle/schemas/investor.schema';
import type { TPaginationResult } from '@ims-erp/common';
import { pinoLogger } from '@providers/logger/logger';
import { documentFileFrom } from '@providers/s3/document-file';
import { businessDateOf } from '@utils/business-date.util';
import { inject, injectable } from 'tsyringe';
import {
	INVESTOR_FUND_SERVICE_TOKEN,
	INVESTOR_PORTAL_REPOSITORY_TOKEN,
	INVESTOR_REPOSITORY_TOKEN,
} from '../constants/di';
import type { TFundTransactionView } from '../contracts/investor.contract';
import type { IInvestorRepository, TInvestorPosition } from '../contracts/investor.repository.interface';
import type {
	TPortalDashboard,
	TPortalFund,
	TPortalFundRequestBody,
	TPortalFundsQuery,
	TPortalMe,
	TPortalProjectEntry,
	TPortalReport,
	TPortalStatus,
} from '../contracts/portal.contract';
import type { IInvestorPortalRepository } from '../contracts/portal.repository.interface';
import { InvestorFundError, InvestorNotFoundError } from '../errors/investor.errors';
import {
	cumulativeReturns,
	historyOf,
	isVisiblePeriod,
	loanEntries,
	portalCards,
	profitSharingEntries,
	projectFundAgreements,
	settlementByAgreement,
	type TPortalFigureInput,
	toPortalFund,
	yearlyPoints,
} from '../utils/portal-figures';
import type { InvestorFundService } from './investor-fund.service';

/** Where a transfer proof uploaded from the portal is registered (document module). */
export const PORTAL_PROOF_SOURCE = { module: 'investor', sourceType: 'investor', documentType: 'investor_transfer_proof' } as const;

/** The investor and its export-ready figures for one year. */
export type TPortalStatement = { investor: TInvestorSelect; me: TPortalMe; dashboard: TPortalDashboard };

const emptyPosition = (investorId: string): TInvestorPosition => ({
	investorId,
	capitalBalance: 0,
	pendingWithdrawals: 0,
	loanOutstanding: 0,
	projectFundActive: 0,
});

/**
 * The investor portal's use cases (ERP-0254, part B3). Every method takes the
 * investor resolved by the `investor-portal` guard; nothing here accepts an
 * investor id from the client.
 *
 * @remarks
 * Requests and cancellations go through B1's `InvestorFundService`
 * (`requestFromPortal`, `cancelByInvestor`): the withdrawal limit (decision 3),
 * the owner notice and the audit live there. A deposit's transfer proof is
 * stored through the document module (`issueForSource` + the file), and the
 * new `document.documents` id rides on the request.
 */
@injectable()
export class InvestorPortalService {
	constructor(
		@inject(INVESTOR_PORTAL_REPOSITORY_TOKEN) private readonly portal: IInvestorPortalRepository,
		@inject(INVESTOR_REPOSITORY_TOKEN) private readonly investors: Pick<IInvestorRepository, 'findById' | 'positions'>,
		@inject(INVESTOR_FUND_SERVICE_TOKEN)
		private readonly funds: Pick<InvestorFundService, 'requestFromPortal' | 'cancelByInvestor'>,
		@inject(PROJECT_LOOKUP_SERVICE_TOKEN) private readonly projects: Pick<ProjectLookupService, 'getProject'>,
		@inject(DOCUMENT_SERVICE_TOKEN)
		private readonly documents: Pick<DocumentService, 'issueForSource' | 'attachGeneratedFileTo' | 'void'>,
	) {}

	/** Today and the current year, Jakarta; tests pin them. */
	today: () => string = () => businessDateOf();

	status(investor: InvestorPortalContext): TPortalStatus {
		return {
			investor: { id: investor.id, code: investor.code, name: investor.name },
			deviceVerified: investor.deviceId !== null,
		};
	}

	async me(investorId: string): Promise<TPortalMe> {
		const investor = await this.requireInvestor(investorId);
		const input = await this.figureInput(investorId);
		return this.profile(investor, input, Number(this.today().slice(0, 4)));
	}

	async dashboard(investorId: string, year?: number): Promise<TPortalDashboard> {
		await this.requireInvestor(investorId);
		const input = await this.figureInput(investorId);
		return this.dashboardOf(input, year ?? Number(this.today().slice(0, 4)));
	}

	/** The investor, its profile and the dashboard of one year (exports). */
	async statement(investorId: string, year?: number): Promise<TPortalStatement> {
		const investor = await this.requireInvestor(investorId);
		const input = await this.figureInput(investorId);
		const resolvedYear = year ?? Number(this.today().slice(0, 4));
		return {
			investor,
			me: this.profile(investor, input, resolvedYear),
			dashboard: await this.dashboardOf(input, resolvedYear),
		};
	}

	async fundList(investorId: string, query: TPortalFundsQuery): Promise<TPaginationResult<TPortalFund>> {
		const page = await this.portal.paginateFunds({ investorId, page: query.page, limit: query.limit });
		return { ...page, data: page.data.map(toPortalFund) };
	}

	/**
	 * A deposit or withdrawal request (decision 3). The deposit proof is
	 * required; it is registered as a company-wide document of the investor
	 * before the request, and voided again when the request is refused.
	 */
	async requestFund(investor: InvestorPortalContext, body: TPortalFundRequestBody): Promise<TPortalFund> {
		let proofDocumentId: string | null = null;
		if (body.direction === 'in') {
			if (!body.proof) throw new InvestorFundError('proofRequired');
			proofDocumentId = await this.storeProof(investor, body.proof);
		}
		try {
			const view = await this.funds.requestFromPortal(investor.id, investor.userId, {
				direction: body.direction,
				amount: body.amount,
				transferDate: body.direction === 'in' ? (body.transferDate ?? this.today()) : null,
				note: body.note,
				proofDocumentId,
			});
			return this.fromView(view);
		} catch (error) {
			if (proofDocumentId) {
				await this.documents.void(proofDocumentId, investor.userId).catch((cause: unknown) => {
					pinoLogger.warn({ err: cause, proofDocumentId }, '[investor-portal] could not void an unused transfer proof');
				});
			}
			throw error;
		}
	}

	/** The investor cancels its own request while it is still `submitted` (another investor's → 404). */
	async cancelFund(investor: InvestorPortalContext, fundId: string): Promise<TPortalFund> {
		return this.fromView(await this.funds.cancelByInvestor(investor.id, fundId, investor.userId));
	}

	/** Every report the owner published, newest year first. */
	async reports(): Promise<TPortalReport[]> {
		return (await this.portal.listPublishedReports()).map((row) => this.toReport(row));
	}

	/* ------------------------------------------------------------ internals */

	private async requireInvestor(investorId: string): Promise<TInvestorSelect> {
		const investor = await this.investors.findById(investorId);
		if (!investor) throw new InvestorNotFoundError();
		return investor;
	}

	private async figureInput(investorId: string): Promise<TPortalFigureInput> {
		const [funds, agreements, periods, settlements, positions] = await Promise.all([
			this.portal.listFunds(investorId),
			this.portal.listAgreements(investorId),
			this.portal.listPublishedPeriods(),
			this.portal.listSettlements(investorId),
			this.investors.positions([investorId]),
		]);
		// Belt and braces: an unpublished period never reaches an investor, whatever the query returned.
		const visible = periods.filter(isVisiblePeriod);
		const loanIds = agreements.filter((row) => row.kind === 'loan').map((row) => row.id);
		const [installments, lines] = await Promise.all([
			this.portal.listInstallments(loanIds),
			this.portal.listLines(
				investorId,
				visible.map((period) => period.id),
			),
		]);
		return {
			today: this.today(),
			funds,
			agreements,
			installments,
			periods: visible,
			lines,
			settlements,
			position: positions.find((row) => row.investorId === investorId) ?? emptyPosition(investorId),
		};
	}

	private profile(investor: TInvestorSelect, input: TPortalFigureInput, year: number): TPortalMe {
		return {
			id: investor.id,
			code: investor.code,
			name: investor.name,
			email: investor.email,
			phone: investor.phone,
			address: investor.address,
			taxId: investor.taxId,
			bankName: investor.bankName,
			bankAccountNumber: investor.bankAccountNumber,
			bankAccountHolder: investor.bankAccountHolder,
			cards: portalCards(input, year),
			withdrawable: Math.max(0, input.position.capitalBalance - input.position.pendingWithdrawals),
		};
	}

	private async dashboardOf(input: TPortalFigureInput, year: number): Promise<TPortalDashboard> {
		const [projects, reports] = await Promise.all([this.projectEntries(input), this.portal.listPublishedReports(year)]);
		return {
			year,
			cards: portalCards(input, year),
			yearly: yearlyPoints(input, year),
			cumulative: cumulativeReturns(input, year),
			composition: {
				capital: input.position.capitalBalance,
				loan: input.position.loanOutstanding,
				projectFund: input.position.projectFundActive,
			},
			profitSharing: profitSharingEntries(input, year),
			loans: loanEntries(input),
			projects,
			reports: reports.map((row) => this.toReport(row)),
			history: historyOf(input.funds, year),
		};
	}

	private async projectEntries(input: TPortalFigureInput): Promise<TPortalProjectEntry[]> {
		const settlements = settlementByAgreement(input.settlements);
		return Promise.all(
			projectFundAgreements(input.agreements).map(async (agreement) => {
				const project = agreement.projectId ? await this.projects.getProject(agreement.projectId) : null;
				return {
					agreementId: agreement.id,
					agreementCode: agreement.code,
					agreementStatus: agreement.status,
					projectCode: project?.code ?? null,
					projectTitle: project?.title ?? null,
					committedAmount: agreement.committedAmount ?? 0,
					marginShareBps: agreement.marginShareBps ?? 0,
					projectStatus: project?.status ?? null,
					settlement: settlements.get(agreement.id) ?? null,
				};
			}),
		);
	}

	private toReport(row: Awaited<ReturnType<IInvestorPortalRepository['listPublishedReports']>>[number]): TPortalReport {
		return {
			id: row.id,
			code: row.code,
			title: row.title,
			periodYear: row.periodYear,
			revenue: row.revenue,
			profitAfterTax: row.profitAfterTax,
			profitShared: row.profitShared,
			summary: row.summary,
			publishedAt: row.publishedAt ?? row.updatedAt,
		};
	}

	private fromView(view: TFundTransactionView): TPortalFund {
		return toPortalFund({ ...view, agreementKind: view.agreementKind });
	}

	/** Registers the transfer proof as an issued company-wide document and attaches the file. */
	private async storeProof(investor: InvestorPortalContext, proof: File): Promise<string> {
		const file = documentFileFrom({ file: proof });
		const document = await this.documents.issueForSource(
			{
				documentType: PORTAL_PROOF_SOURCE.documentType,
				title: `Bukti transfer ${investor.code} ${this.today()}`,
				module: PORTAL_PROOF_SOURCE.module,
				sourceType: PORTAL_PROOF_SOURCE.sourceType,
				sourceId: investor.id,
				organizationId: null,
			},
			investor.userId,
		);
		await this.documents.attachGeneratedFileTo(document.id, file, investor.userId);
		return document.id;
	}
}
