import { EXPORTED_COMPANY_SERVICE_TOKEN } from '@app/company/constants/di';
import type { ExportedCompanyService } from '@app/company/services/exported-company.service';
import { formatIdr, toRupiahNumber } from '@ims-erp/common/money';
import { type ITransactionRunner, TRANSACTION_RUNNER_TOKEN } from '@providers/database/transaction-runner';
import { type IPdfRenderer, PDF_RENDERER_TOKEN } from '@providers/pdf/pdf-renderer';
import type { AuditWriter, TAuditActor } from '@shared/audit';
import { exportTranslator, type TExportTranslate } from '@shared/export/list-export';
import ExcelJS from 'exceljs';
import { inject, injectable } from 'tsyringe';
import { INVESTOR_AUDIT_WRITER_TOKEN, INVESTOR_PORTAL_SERVICE_TOKEN } from '../constants/di';
import { InvestorExportUnavailableError } from '../errors/portal.errors';
import type { InvestorPortalService, TPortalStatement } from './investor-portal.service';

/** The two export formats of the portal dashboard (decision 15). */
export type TPortalExportFormat = 'pdf' | 'xlsx';

/** A finished export: the bytes and the file name. */
export type TPortalExportFile = { bytes: Uint8Array; fileName: string; contentType: string };

const CONTENT_TYPES: Record<TPortalExportFormat, string> = {
	pdf: 'application/pdf',
	xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
};

/** `{{name}}` placeholders of a translated text. */
const fill = (text: string, values: Record<string, string | number>) =>
	text.replace(/\{\{(\w+)\}\}/g, (_, key: string) => String(values[key] ?? ''));

const escapeHtml = (value: unknown) =>
	String(value ?? '')
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;');

const percentOfBps = (bps: number) => `${(bps / 100).toLocaleString('id-ID', { maximumFractionDigits: 2 })}%`;

/** A timestamp as `YYYY-MM-DD HH:mm` in Jakarta. */
function jakartaDateTime(at: Date): string {
	return new Intl.DateTimeFormat('sv-SE', {
		timeZone: 'Asia/Jakarta',
		year: 'numeric',
		month: '2-digit',
		day: '2-digit',
		hour: '2-digit',
		minute: '2-digit',
	}).format(at);
}

/**
 * The yearly dashboard exports of the investor portal (ERP-0254, decision 15).
 *
 * @remarks
 * - Excel: one workbook (summary, funds, profit sharing, installments,
 *   projects), labels in the request language, money in whole rupiah
 *   (`toRupiahNumber`, `#,##0`).
 * - PDF: the same statement as an HTML page printed by the shared Chromium
 *   renderer (`IPdfRenderer`), headed by the company letterhead (the default
 *   letterhead image through `ExportedCompanyService`, else the company name
 *   and address). The page is handed over as a `data:` URL, so no print view
 *   in another app and no render token are needed.
 *
 * Every download is audited as `investor_export.performed` (target: the
 * investor; meta: format, year) in a transaction; a failed audit write fails
 * the download (P7-1, OA5 b).
 */
@injectable()
export class InvestorPortalExportService {
	constructor(
		@inject(INVESTOR_PORTAL_SERVICE_TOKEN) private readonly portal: Pick<InvestorPortalService, 'statement'>,
		@inject(EXPORTED_COMPANY_SERVICE_TOKEN)
		private readonly company: Pick<ExportedCompanyService, 'getLetterhead' | 'getLetterheadForPrint'>,
		@inject(PDF_RENDERER_TOKEN) private readonly renderer: IPdfRenderer,
		@inject(INVESTOR_AUDIT_WRITER_TOKEN) private readonly audit: Pick<AuditWriter, 'recordInTx'>,
		@inject(TRANSACTION_RUNNER_TOKEN) private readonly transactions: ITransactionRunner,
	) {}

	/**
	 * Builds the export of one year for the investor of the session.
	 *
	 * @throws {InvestorExportUnavailableError} PDF asked on a server without Chromium
	 */
	async export(
		actor: TAuditActor,
		investorId: string,
		format: TPortalExportFormat,
		year: number | undefined,
		headers?: Headers,
	): Promise<TPortalExportFile> {
		if (format === 'pdf' && !this.renderer.configured) throw new InvestorExportUnavailableError();
		const statement = await this.portal.statement(investorId, year);
		const t = exportTranslator(headers);
		const bytes = format === 'pdf' ? await this.pdf(statement, t) : await this.xlsx(statement, t);
		const resolvedYear = statement.dashboard.year;
		await this.transactions.run((tx) =>
			this.audit.recordInTx(
				{
					actor,
					action: 'investor_export.performed',
					targetType: 'investor',
					targetId: investorId,
					organizationId: null,
					meta: { format, year: resolvedYear, code: statement.investor.code },
				},
				tx,
			),
		);
		return {
			bytes,
			fileName: `investor-${statement.investor.code}-${resolvedYear}.${format}`,
			contentType: CONTENT_TYPES[format],
		};
	}

	/* ----------------------------------------------------------------- xlsx */

	private async xlsx(statement: TPortalStatement, t: TExportTranslate): Promise<Uint8Array> {
		const { me, dashboard } = statement;
		const workbook = new ExcelJS.Workbook();
		const money = (minor: number) => toRupiahNumber(minor);
		const sheet = (titleKey: string, headerKeys: string[], widths: number[]) => {
			const ws = workbook.addWorksheet(t(titleKey).slice(0, 31));
			ws.addRow(headerKeys.map((key) => t(key))).font = { bold: true };
			ws.views = [{ state: 'frozen', ySplit: 1 }];
			widths.forEach((width, index) => {
				ws.getColumn(index + 1).width = width;
			});
			return ws;
		};

		const summary = sheet('api:investor.export.sheet.summary', ['api:investor.export.item', 'api:investor.export.value'], [42, 24]);
		summary.addRow([t('api:investor.export.investor'), `${me.name} (${me.code})`]);
		summary.addRow([t('api:investor.export.period'), dashboard.year]);
		const cards = dashboard.cards;
		for (const [key, value] of [
			['investor:cards.totalInvested', cards.totalInvested],
			['investor:cards.capitalBalance', cards.capitalBalance],
			['investor:cards.loanOutstanding', cards.loanOutstanding],
			['investor:cards.projectFundActive', cards.projectFundActive],
			['investor:cards.profitShareTotal', cards.profitShareTotal],
		] as const) {
			summary.addRow([t(key), money(value)]).getCell(2).numFmt = '#,##0';
		}
		summary.addRow([fill(t('investor:cards.profitShareThisYear'), { year: dashboard.year }), money(cards.profitShareThisYear)]).getCell(2).numFmt =
			'#,##0';
		summary.addRow([t('investor:cards.returnPct'), cards.returnPct ?? '']);
		summary.addRow([t('investor:cards.changeVsLastYear'), cards.changeVsLastYearPct ?? '']);

		const funds = sheet(
			'api:investor.export.sheet.funds',
			['investor:fund.code', 'investor:fund.date', 'investor:fund.type', 'investor:fund.amount', 'investor:fund.state', 'investor:fund.note'],
			[20, 14, 22, 18, 16, 40],
		);
		for (const fund of dashboard.history) {
			const row = funds.addRow([
				fund.code,
				fund.effectiveDate ?? fund.transferDate ?? '',
				t(`investor:direction.${fund.direction}`),
				money(fund.amount),
				t(`investor:fundStatus.${fund.status}`),
				fund.rejectionReason ?? fund.note ?? '',
			]);
			row.getCell(4).numFmt = '#,##0';
		}

		const sharing = sheet(
			'api:investor.export.sheet.profitSharing',
			[
				'investor:fund.code',
				'api:investor.export.period',
				'investor:step.profitAfterTax',
				'investor:step.investorPool',
				'investor:step.yourAverageCapital',
				'investor:step.yourShare',
				'investor:step.payable',
				'api:investor.export.status',
			],
			[20, 26, 18, 18, 18, 18, 18, 18],
		);
		for (const entry of dashboard.profitSharing) {
			const row = sharing.addRow([
				entry.code,
				`${entry.periodStart} – ${entry.periodEnd}`,
				money(entry.breakdown.profitAfterTax),
				money(entry.breakdown.investorPoolAmount),
				money(entry.line?.averageCapital ?? 0),
				money(entry.line?.shareAmount ?? 0),
				money(entry.line?.payableAmount ?? 0),
				entry.line ? t(`investor:lineStatus.${entry.line.status}`) : t(`investor:periodStatus.${entry.status}`),
			]);
			for (const cell of [3, 4, 5, 6, 7]) row.getCell(cell).numFmt = '#,##0';
		}

		const schedule = sheet(
			'api:investor.export.sheet.installments',
			[
				'api:investor.export.agreement',
				'investor:loans.sequence',
				'investor:loans.dueDate',
				'investor:loans.principal',
				'investor:loans.return',
				'investor:loans.total',
				'api:investor.export.status',
			],
			[20, 8, 14, 18, 18, 18, 16],
		);
		for (const loan of dashboard.loans) {
			for (const installment of loan.installments) {
				const badge = installment.status === 'scheduled' ? (installment.overdue ? 'overdue' : 'due') : installment.status;
				const row = schedule.addRow([
					loan.agreement.code,
					installment.sequence,
					installment.dueDate,
					money(installment.principalAmount),
					money(installment.returnAmount),
					money(installment.totalAmount),
					t(`investor:installment.${badge}`),
				]);
				for (const cell of [4, 5, 6]) row.getCell(cell).numFmt = '#,##0';
			}
		}

		const projects = sheet(
			'api:investor.export.sheet.projects',
			[
				'api:investor.export.agreement',
				'api:investor.export.project',
				'investor:projects.committed',
				'investor:projects.margin',
				'investor:projects.share',
				'investor:projects.totalSettlement',
				'api:investor.export.status',
			],
			[20, 36, 18, 18, 18, 18, 18],
		);
		for (const project of dashboard.projects) {
			const row = projects.addRow([
				project.agreementCode,
				[project.projectCode, project.projectTitle].filter(Boolean).join(' - '),
				money(project.committedAmount),
				project.settlement ? money(project.settlement.margin) : '',
				project.settlement ? money(project.settlement.shareAmount) : '',
				project.settlement ? money(project.settlement.totalAmount) : '',
				project.settlement
					? t(`investor:settlementStatus.${project.settlement.status}`)
					: t(`investor:agreementStatus.${project.agreementStatus}`),
			]);
			for (const cell of [3, 4, 5, 6]) row.getCell(cell).numFmt = '#,##0';
		}

		return new Uint8Array(await workbook.xlsx.writeBuffer());
	}

	/* ------------------------------------------------------------------ pdf */

	private async pdf(statement: TPortalStatement, t: TExportTranslate): Promise<Uint8Array> {
		const html = await this.html(statement, t);
		return this.renderer.render(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
	}

	/** The printable statement (exported for the tests). */
	async html(statement: TPortalStatement, t: TExportTranslate): Promise<string> {
		const { me, dashboard } = statement;
		const [profile, letterhead] = await Promise.all([this.company.getLetterhead(), this.company.getLetterheadForPrint(null)]);
		const companyName = profile?.tradingName ?? profile?.legalName ?? '';
		const companyLines = [profile?.addressLine, [profile?.phone, profile?.email].filter(Boolean).join(' · ')].filter(Boolean);
		const header = letterhead?.headerUrl
			? `<img class="letterhead" src="${escapeHtml(letterhead.headerUrl)}" alt="">`
			: `<div class="company"><strong>${escapeHtml(companyName)}</strong>${companyLines
					.map((line) => `<div>${escapeHtml(line)}</div>`)
					.join('')}</div>`;
		const footer = letterhead?.footerUrl ? `<img class="letterhead footer" src="${escapeHtml(letterhead.footerUrl)}" alt="">` : '';
		const idr = (minor: number) => escapeHtml(formatIdr(minor));
		const table = (heads: string[], rows: string[][], numeric: number[] = []) =>
			rows.length === 0
				? ''
				: `<table><thead><tr>${heads.map((head, i) => `<th class="${numeric.includes(i) ? 'num' : ''}">${escapeHtml(head)}</th>`).join('')}</tr></thead><tbody>${rows
						.map((row) => `<tr>${row.map((cell, i) => `<td class="${numeric.includes(i) ? 'num' : ''}">${cell}</td>`).join('')}</tr>`)
						.join('')}</tbody></table>`;
		const section = (title: string, body: string, empty: string) =>
			`<h2>${escapeHtml(title)}</h2>${body || `<p class="muted">${escapeHtml(empty)}</p>`}`;
		const cards = dashboard.cards;
		const pct = (value: number | null) => (value === null ? '-' : `${value.toLocaleString('id-ID', { maximumFractionDigits: 2 })}%`);

		const summaryRows: string[][] = [
			[t('investor:cards.totalInvested'), idr(cards.totalInvested)],
			[t('investor:cards.capitalBalance'), idr(cards.capitalBalance)],
			[t('investor:cards.loanOutstanding'), idr(cards.loanOutstanding)],
			[t('investor:cards.projectFundActive'), idr(cards.projectFundActive)],
			[fill(t('investor:cards.profitShareThisYear'), { year: dashboard.year }), idr(cards.profitShareThisYear)],
			[t('investor:cards.profitShareTotal'), idr(cards.profitShareTotal)],
			[t('investor:cards.returnPct'), pct(cards.returnPct)],
			[t('investor:cards.changeVsLastYear'), pct(cards.changeVsLastYearPct)],
		].map(([label, value]) => [escapeHtml(label), value ?? '']);

		const fundRows = dashboard.history.map((fund) => [
			escapeHtml(fund.code),
			escapeHtml(fund.effectiveDate ?? fund.transferDate ?? ''),
			escapeHtml(t(`investor:direction.${fund.direction}`)),
			idr(fund.amount),
			escapeHtml(t(`investor:fundStatus.${fund.status}`)),
		]);
		const sharingRows = dashboard.profitSharing.map((entry) => [
			escapeHtml(entry.code),
			escapeHtml(`${entry.periodStart} – ${entry.periodEnd}`),
			idr(entry.breakdown.profitAfterTax),
			`${idr(entry.breakdown.investorPoolAmount)} (${percentOfBps(entry.breakdown.investorShareBps)})`,
			idr(entry.line?.shareAmount ?? 0),
			idr(entry.line?.payableAmount ?? 0),
			escapeHtml(entry.line ? t(`investor:lineStatus.${entry.line.status}`) : t('investor:step.noLine')),
		]);
		const loanRows = dashboard.loans.flatMap((loan) =>
			loan.installments.map((installment) => {
				const badge = installment.status === 'scheduled' ? (installment.overdue ? 'overdue' : 'due') : installment.status;
				return [
					escapeHtml(loan.agreement.code),
					String(installment.sequence),
					escapeHtml(installment.dueDate),
					idr(installment.principalAmount),
					idr(installment.returnAmount),
					idr(installment.totalAmount),
					escapeHtml(t(`investor:installment.${badge}`)),
				];
			}),
		);
		const projectRows = dashboard.projects.map((project) => [
			escapeHtml(project.agreementCode),
			escapeHtml([project.projectCode, project.projectTitle].filter(Boolean).join(' - ')),
			idr(project.committedAmount),
			project.settlement ? idr(project.settlement.shareAmount) : '-',
			escapeHtml(
				project.settlement
					? t(`investor:settlementStatus.${project.settlement.status}`)
					: t(`investor:agreementStatus.${project.agreementStatus}`),
			),
		]);

		return `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(fill(t('api:investor.export.title'), { year: dashboard.year }))}</title>
<style>
@page { size: A4; margin: 14mm 12mm; }
body { font-family: Arial, Helvetica, sans-serif; font-size: 10px; color: #111; }
.letterhead { width: 100%; display: block; margin-bottom: 8px; }
.footer { margin-top: 16px; }
.company { border-bottom: 2px solid #111; padding-bottom: 6px; margin-bottom: 8px; font-size: 11px; }
.company strong { font-size: 15px; }
h1 { font-size: 15px; margin: 8px 0 2px; }
h2 { font-size: 12px; margin: 14px 0 4px; }
.muted { color: #666; }
table { width: 100%; border-collapse: collapse; }
th, td { border: 1px solid #ccc; padding: 3px 5px; text-align: left; vertical-align: top; }
th { background: #f1f1f1; }
.num { text-align: right; white-space: nowrap; }
</style></head><body><div data-render-ready="true">
${header}
<h1>${escapeHtml(fill(t('api:investor.export.title'), { year: dashboard.year }))}</h1>
<div>${escapeHtml(t('api:investor.export.investor'))}: <strong>${escapeHtml(me.name)}</strong> (${escapeHtml(me.code)})</div>
<div class="muted">${escapeHtml(fill(t('api:investor.export.printedAt'), { date: jakartaDateTime(new Date()) }))}</div>
${section(t('api:investor.export.sheet.summary'), table([t('api:investor.export.item'), t('api:investor.export.value')], summaryRows, [1]), '')}
${section(
	t('investor:history.title'),
	table([t('investor:fund.code'), t('investor:fund.date'), t('investor:fund.type'), t('investor:fund.amount'), t('investor:fund.state')], fundRows, [3]),
	t('investor:history.empty'),
)}
${section(
	t('investor:profitSharing.title'),
	table(
		[
			t('investor:fund.code'),
			t('api:investor.export.period'),
			t('investor:step.profitAfterTax'),
			fill(t('investor:step.investorPool'), { percent: '' }).replace(/\s*\(\s*\)\s*$/, ''),
			t('investor:step.yourShare'),
			t('investor:step.payable'),
			t('api:investor.export.status'),
		],
		sharingRows,
		[2, 3, 4, 5],
	),
	t('investor:profitSharing.empty'),
)}
${section(
	t('investor:loans.title'),
	table(
		[
			t('api:investor.export.agreement'),
			t('investor:loans.sequence'),
			t('investor:loans.dueDate'),
			t('investor:loans.principal'),
			t('investor:loans.return'),
			t('investor:loans.total'),
			t('api:investor.export.status'),
		],
		loanRows,
		[3, 4, 5],
	),
	t('investor:loans.empty'),
)}
${section(
	t('investor:projects.title'),
	table(
		[
			t('api:investor.export.agreement'),
			t('api:investor.export.project'),
			t('investor:projects.committed'),
			t('investor:projects.share'),
			t('api:investor.export.status'),
		],
		projectRows,
		[2, 3],
	),
	t('investor:projects.empty'),
)}
${footer}
</div></body></html>`;
	}
}
