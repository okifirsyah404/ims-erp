import { inject, injectable } from 'tsyringe';
import { COMPANY_SERVICE_TOKEN } from '@app/company/constants/di';
import type { CompanyService } from '@app/company/services/company.service';
import { appConfig } from '@config/providers/config';
import { TRANSACTION_RUNNER_TOKEN, type ITransactionRunner } from '@providers/database/transaction-runner';
import { type IPdfRenderer, PDF_RENDERER_TOKEN } from '@providers/pdf/pdf-renderer';
import { createRenderToken, verifyRenderToken } from '@providers/pdf/render-token';
import type { AuditWriter, TAuditActor } from '@shared/audit';
import { recordExport } from '@shared/export/record-export';
import { REPORT_SERVICE_TOKEN } from '../constants/ar-di';
import { FINANCE_AUDIT_WRITER_TOKEN } from '../constants/di';
import { ReportPdfUnavailableError } from '../errors/report.errors';
import type { ReportService } from './report.service';

/** The three statements that print with the company letterhead (KF-R6). */
export const FINANCIAL_REPORT_KINDS = ['profit-and-loss', 'balance-sheet', 'cash-flow'] as const;
export type TFinancialReportKind = (typeof FINANCIAL_REPORT_KINDS)[number];

/** A period for profit and loss / cash flow, a single date for the balance sheet. */
export type TFinancialReportParams = { startDate: string; endDate: string } | { asOfDate: string };

/** Render-token kind of the financial report print view. */
const RENDER_KIND = 'financial-report';

const renderBase = () => (appConfig.pdf.renderBaseUrl ?? '').replace(/\/+$/, '');

/** What the token signs: the report, the organization and its dates. */
function renderId(kind: TFinancialReportKind, organizationId: string, params: TFinancialReportParams): string {
	return 'asOfDate' in params
		? `${kind}|${organizationId}|${params.asOfDate}`
		: `${kind}|${organizationId}|${params.startDate}|${params.endDate}`;
}

/** Data of the financial report print view. */
export type TFinancialReportRenderData = {
	kind: TFinancialReportKind;
	params: TFinancialReportParams;
	report: unknown;
	profile: unknown;
	printedAt: string;
};

/**
 * Financial report exports (M12-16, KF-R6, OA6).
 *
 * @remarks
 * The PDF follows the payslip/quotation pattern (ERP-0067): Chromium opens
 * the web-admin print view `/print/financial-reports/:kind?org=…&token=…`,
 * which reads the report and the company profile from the public render
 * endpoint with a two-minute token that signs the report, the organization
 * and its dates. Every download (PDF or CSV) is audited as
 * `export.performed`; a failed audit write fails the download.
 */
@injectable()
export class FinancialReportExportService {
	constructor(
		@inject(REPORT_SERVICE_TOKEN)
		private readonly reports: Pick<ReportService, 'profitAndLoss' | 'balanceSheet' | 'cashFlow'>,
		@inject(COMPANY_SERVICE_TOKEN)
		private readonly company: Pick<CompanyService, 'get'>,
		@inject(PDF_RENDERER_TOKEN)
		private readonly renderer: IPdfRenderer,
		@inject(FINANCE_AUDIT_WRITER_TOKEN)
		private readonly audit?: Pick<AuditWriter, 'record' | 'recordInTx'>,
		@inject(TRANSACTION_RUNNER_TOKEN)
		private readonly transactions?: ITransactionRunner,
	) {}

	/**
	 * Prints one statement to PDF with the letterhead.
	 *
	 * @throws {ReportPdfUnavailableError} Without Chromium or a render base URL
	 */
	async pdf(
		actor: TAuditActor,
		organizationId: string,
		kind: TFinancialReportKind,
		params: TFinancialReportParams,
	): Promise<Uint8Array> {
		if (!this.renderer.configured) throw new ReportPdfUnavailableError();
		const token = createRenderToken(RENDER_KIND, renderId(kind, organizationId, params));
		const search = new URLSearchParams({ org: organizationId, ...params, token });
		const bytes = await this.renderer.render(`${renderBase()}/print/financial-reports/${kind}?${search}`);
		await this.recordDownload(actor, organizationId, kind, params, 'pdf');
		return bytes;
	}

	/** Audits a CSV download of one statement (the CSV itself is built by the caller). */
	recordCsv(
		actor: TAuditActor,
		organizationId: string,
		kind: TFinancialReportKind,
		params: TFinancialReportParams,
	): Promise<void> {
		return this.recordDownload(actor, organizationId, kind, params, 'csv');
	}

	/**
	 * The print view's data, or `null` for a token that does not match this
	 * report, organization and dates (or has expired).
	 */
	async renderData(
		kind: TFinancialReportKind,
		organizationId: string,
		params: TFinancialReportParams,
		token: string,
	): Promise<TFinancialReportRenderData | null> {
		if (!verifyRenderToken(RENDER_KIND, renderId(kind, organizationId, params), token)) return null;
		const ctx = { organizationId };
		let report: unknown;
		if ('asOfDate' in params) {
			if (kind !== 'balance-sheet') return null;
			report = await this.reports.balanceSheet(ctx, params.asOfDate);
		} else if (kind === 'profit-and-loss') {
			report = await this.reports.profitAndLoss(ctx, params.startDate, params.endDate);
		} else if (kind === 'cash-flow') {
			report = await this.reports.cashFlow(ctx, params.startDate, params.endDate);
		} else {
			return null;
		}
		return { kind, params, report, profile: await this.company.get(), printedAt: new Date().toISOString() };
	}

	private recordDownload(
		actor: TAuditActor,
		organizationId: string,
		kind: TFinancialReportKind,
		params: TFinancialReportParams,
		format: 'pdf' | 'csv',
	): Promise<void> {
		return recordExport(this.audit, this.transactions, {
			actor,
			list: `report-${kind}`,
			rows: 1,
			organizationId,
			filters: { ...params, format },
		});
	}
}
