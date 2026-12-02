import { container } from 'tsyringe';
import { z } from 'zod';
import { renderDoc } from '@http/openapi';
import { domainPlugin } from '@http/plugin';
import { ok } from '@http/response';
import { FINANCIAL_REPORT_EXPORT_SERVICE_TOKEN } from '../constants/di';
import { isoDate } from '../contracts/ledger.contract';
import { ReportRenderNotFoundError } from '../errors/report.errors';
import { FINANCIAL_REPORT_KINDS, type TFinancialReportParams } from '../services/financial-report-export.service';

const renderQuerySchema = z.object({
	org: z.string().min(1).max(100),
	token: z.string().min(1).max(200),
	startDate: isoDate.optional(),
	endDate: isoDate.optional(),
	asOfDate: isoDate.optional(),
});

/**
 * Data for the public financial report print view the PDF renderer opens
 * (`/finance/public/v1/render/reports/:kind?org=…&token=…`, M12-16).
 *
 * @remarks
 * No session: the short-lived render token (two minutes, one report, one
 * organization, its dates, signed with the app secret) is the only
 * credential. A missing, wrong or expired token answers 404.
 */
export class FinancialReportRenderController {
	static plugin(prefix = '/finance/public/v1/render/reports') {
		const service = container.resolve(FINANCIAL_REPORT_EXPORT_SERVICE_TOKEN);
		return domainPlugin({ name: `financial-report-render:${prefix}`, prefix, tags: ['Accounting'] }).get(
			'/:kind',
			async ({ params, query }) => {
				const { kind } = z.object({ kind: z.enum(FINANCIAL_REPORT_KINDS) }).parse(params);
				const { org, token, startDate, endDate, asOfDate } = renderQuerySchema.parse(query);
				let dates: TFinancialReportParams | null = null;
				if (asOfDate) dates = { asOfDate };
				else if (startDate && endDate) dates = { startDate, endDate };
				const data = dates ? await service.renderData(kind, org, dates, token) : null;
				if (!data) throw new ReportRenderNotFoundError();
				return ok(data);
			},
			{
				detail: renderDoc('Financial statement and company profile for the report print view (render token, no session); 404 for a missing, wrong or expired token', {
					kind: 'profit-and-loss, balance-sheet or cash-flow',
					params: 'The period (startDate, endDate) or the balance sheet date (asOfDate)',
					report: 'The statement, as GET /finance/reports/<kind> returns it',
					profile: 'Company profile: name, address, contacts, logo, tax id',
					printedAt: 'ISO time the data was read',
				}, renderQuerySchema.omit({ token: true }), 'Read the data of a financial report print view'),
			},
		);
	}
}
