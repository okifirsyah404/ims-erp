import { domainPlugin } from '@http/plugin';
import { type AssertDoc, type DocFits, routeDoc } from '@http/openapi';
import { ok } from '@http/response';
import { container } from 'tsyringe';
import type { ErpContext } from '@authorization/elysia-auth';
import type { TCashForecastLineSelect } from '@drizzle/schemas/finance.schema';
import { businessDateOf } from '@utils/business-date.util';
import { CASH_FORECAST_SERVICE_TOKEN, COST_REPORT_SERVICE_TOKEN, MANAGEMENT_PACK_SERVICE_TOKEN, RATIO_SERVICE_TOKEN, STATEMENT_SERVICE_TOKEN } from '../constants/di';
import { forecastLineParamSchema, managementPackQuerySchema, profitabilityQuerySchema, costReportProjectParamSchema } from '../contracts/cost-report.contract';
import { forecastLineSchema } from '../contracts/cash-forecast.contract';
import { statementQuerySchema } from '../contracts/statement.contract';
import { costReportQuerySchema } from '../contracts/cost-report.contract';
import {
	cashForecastLineSchema,
	cashForecastRemovedSchema,
	cashForecastSchema,
	costCenterPlSchema,
	managementPackBaseSchema,
	managementPackSchema,
	profitabilitySchema,
	projectCostingDetailSchema,
	projectCostingSchema,
	ratiosSchema,
	statementsSchema,
} from '../contracts/cost-report-response.contract';
import type { CashForecastService } from '../services/cash-forecast.service';
import type { CostReportService } from '../services/cost-report.service';
import type { TManagementPack } from '../services/management-pack.service';
import type { RatioService } from '../services/ratio.service';
import type { StatementService } from '../services/statement.service';

/**
 * `/docs` must match what the services return. The management pack's profit
 * and loss and balance sheet are the ledger reports and stay open objects.
 */
export type TCostReportDocs = [
	AssertDoc<DocFits<Awaited<ReturnType<CostReportService['projectCosting']>>, typeof projectCostingSchema>>,
	AssertDoc<DocFits<Awaited<ReturnType<CostReportService['projectDetail']>>, typeof projectCostingDetailSchema>>,
	AssertDoc<DocFits<Awaited<ReturnType<CostReportService['costCenterPl']>>, typeof costCenterPlSchema>>,
	AssertDoc<DocFits<Awaited<ReturnType<CostReportService['profitability']>>, typeof profitabilitySchema>>,
	AssertDoc<DocFits<Awaited<ReturnType<StatementService['statements']>>, typeof statementsSchema>>,
	AssertDoc<DocFits<Awaited<ReturnType<CashForecastService['forecast']>>, typeof cashForecastSchema>>,
	AssertDoc<DocFits<TCashForecastLineSelect, typeof cashForecastLineSchema>>,
	AssertDoc<DocFits<Awaited<ReturnType<RatioService['ratios']>>, typeof ratiosSchema>>,
	AssertDoc<DocFits<Omit<TManagementPack, 'profitAndLoss' | 'balanceSheet'>, typeof managementPackBaseSchema>>,
];

const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/**
 * Cost accounting reports (`/finance/reports/*`, ERP-0147): project job
 * costing and the cost-centre P&L, `financial_report:read`.
 */
export class CostReportController {
	static plugin() {
		const service = container.resolve(COST_REPORT_SERVICE_TOKEN);
		const statements = container.resolve(STATEMENT_SERVICE_TOKEN);
		const forecasts = container.resolve(CASH_FORECAST_SERVICE_TOKEN);
		const ratios = container.resolve(RATIO_SERVICE_TOKEN);
		const packs = container.resolve(MANAGEMENT_PACK_SERVICE_TOKEN);
		const ctxOf = (erp: ErpContext) => ({ organizationId: erp.organizationId, actorUserId: erp.session.user.id });
		return domainPlugin({ name: 'finance-cost-reports', prefix: '/finance/reports', tags: ['Finance'], guards: 'erp' })
			.get(
				'/project-costing',
				async ({ query, erp }) => {
					const { from, to } = costReportQuerySchema.parse(query);
					return ok(await service.projectCosting(erp.organizationId, from, to));
				},
				{
					erp: { permission: ['financial_report:read'] },
					detail: routeDoc({
						summary: 'Project job costing',
						description:
							'Revenue, cost, margin and the total of the active budget per project, from the posted journal lines tagged with a project in the date range. Highest cost first. Read only.',
						permission: ['financial_report:read'],
						query: costReportQuerySchema,
						response: projectCostingSchema,
					}),
				},
			)
			.get(
				'/project-costing/:projectId',
				async ({ params, query, erp }) => {
					const { from, to } = costReportQuerySchema.parse(query);
					return ok(await service.projectDetail(erp.organizationId, costReportProjectParamSchema.parse(params).projectId, from, to));
				},
				{
					erp: { permission: ['financial_report:read'] },
					detail: routeDoc({
						summary: "One project's revenue and cost per account",
						description:
							'The posted revenue and cost of one project in the date range, per account. A project without postings in the range answers an empty `rows` (never 404).',
						permission: ['financial_report:read'],
						params: costReportProjectParamSchema,
						query: costReportQuerySchema,
						response: projectCostingDetailSchema,
						errors: [],
					}),
				},
			)
			.get(
				'/statements',
				async ({ query, erp }) => {
					const { from, to, compare } = statementQuerySchema.parse(query);
					return ok(await statements.statements(erp.organizationId, from, to, compare));
				},
				{
					erp: { permission: ['financial_report:read'] },
					detail: routeDoc({
						summary: 'Cash flow and changes in equity',
						description:
							'The direct cash flow (primary), the indirect reconciliation and the statement of changes in equity for the date range, from posted journals. Both cash-flow methods equal the change in cash, and the closing cash ties to the balance sheet (`tieDifference` is zero). With `compare` the same statements are also built for the previous period or year.',
						permission: ['financial_report:read'],
						query: statementQuerySchema,
						response: statementsSchema,
					}),
				},
			)
			.get('/cash-forecast', async ({ erp }) => ok(await forecasts.forecast(erp.organizationId, businessDateOf())), {
				erp: { permission: ['financial_report:read'] },
				detail: routeDoc({
					summary: '13-week cash forecast',
					description:
						"Rolls today's cash forward 13 weeks: open receivables and payables on their due dates (overdue or undated ones in week 1), payroll at the latest approved run-rate, PPh 21 and BPJS on the 10th of the next month, and the manual lines. Also lists licence contracts ending in the horizon. Starts from today's business date (Asia/Jakarta).",
					permission: ['financial_report:read'],
					response: cashForecastSchema,
				}),
			})
			.get(
				'/cash-forecast/lines',
				async ({ erp }) => {
					const today = businessDateOf();
					return ok(await forecasts.listLines(erp.organizationId, today, '9999-12-31'));
				},
				{
					erp: { permission: ['financial_report:read'] },
					detail: routeDoc({
						summary: 'List the manual forecast lines',
						description: 'The manual expected receipts and payments dated today or later (not paginated).',
						permission: ['financial_report:read'],
						response: cashForecastLineSchema.array(),
					}),
				},
			)
			.post('/cash-forecast/lines', async ({ body, erp }) => ok(await forecasts.addLine(ctxOf(erp), forecastLineSchema.parse(body))), {
				erp: { permission: ['cash_bank:create'] },
				detail: routeDoc({
					summary: 'Add a manual forecast line',
					description:
						'Adds an expected receipt (`in`) or payment (`out`) to the 13-week forecast, for example a licence renewal the forecast lists without an amount.',
					permission: ['cash_bank:create'],
					body: forecastLineSchema,
					response: cashForecastLineSchema,
					successDescription: 'The new line',
				}),
			})
			.delete(
				'/cash-forecast/lines/:id',
				async ({ params, erp }) => ok({ removed: await forecasts.removeLine(erp.organizationId, forecastLineParamSchema.parse(params).id) }),
				{
					erp: { permission: ['cash_bank:create'] },
					detail: routeDoc({
						summary: 'Remove a manual forecast line',
						description: 'Removes a manual forecast line of the organization. An unknown id answers `removed: false` rather than 404.',
						permission: ['cash_bank:create'],
						params: forecastLineParamSchema,
						response: cashForecastRemovedSchema,
						errors: [],
					}),
				},
			)
			.get(
				'/profitability',
				async ({ query, erp }) => {
					const { from, to, dimension } = profitabilityQuerySchema.parse(query);
					return ok(await service.profitability(erp.organizationId, from, to, dimension));
				},
				{
					erp: { permission: ['financial_report:read'] },
					detail: routeDoc({
						summary: 'Profitability by dimension',
						description:
							'Revenue, cost and margin by project, customer, product or business line (product category) for the date range. What carries no such dimension is reported as the unassigned row, so the rows always add up to the P&L.',
						permission: ['financial_report:read'],
						query: profitabilityQuerySchema,
						response: profitabilitySchema,
					}),
				},
			)
			.get(
				'/ratios',
				async ({ query, erp }) => {
					const { from, to } = costReportQuerySchema.parse(query);
					return ok(await ratios.ratios(erp.organizationId, from, to));
				},
				{
					erp: { permission: ['financial_report:read'] },
					detail: routeDoc({
						summary: 'Financial ratios',
						description:
							'Liquidity, profitability, leverage and efficiency ratios. Balance-sheet figures are at the end date, P&L figures over the range. A ratio whose denominator is zero is null; return on assets and equity use the closing balances.',
						permission: ['financial_report:read'],
						query: costReportQuerySchema,
						response: ratiosSchema,
					}),
				},
			)
			.get(
				'/management-pack',
				async ({ query, erp }) => {
					const { year, month } = managementPackQuerySchema.parse(query);
					return ok(await packs.build(erp.organizationId, year, month));
				},
				{
					erp: { permission: ['financial_report:read'] },
					detail: routeDoc({
						summary: 'Monthly management pack',
						description:
							'One month assembled from the existing reports: profit and loss, balance sheet, direct and indirect cash flow, changes in equity, ratios, profitability by business line and project budget against actual. Every figure equals what those reports show. Works for any period status (an open month is a draft).',
						permission: ['financial_report:read'],
						query: managementPackQuerySchema,
						response: managementPackSchema,
					}),
				},
			)
			.get(
				'/management-pack.xlsx',
				async ({ query, erp, set }) => {
					const { year, month } = managementPackQuerySchema.parse(query);
					const buffer = await packs.toXlsx(await packs.build(erp.organizationId, year, month));
					set.status = 200;
					set.headers['content-type'] = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
					set.headers['content-disposition'] = `attachment; filename="management-pack-${year}-${String(month).padStart(2, '0')}.xlsx"`;
					return buffer;
				},
				{
					erp: { permission: ['financial_report:export'] },
					detail: routeDoc({
						summary: 'Download the management pack as XLSX',
						description:
							'The monthly management pack as an Excel workbook (amounts in rupiah, kept numeric), named `management-pack-<year>-<month>.xlsx`. The PDF is the browser print of the pack page.',
						permission: ['financial_report:export'],
						query: managementPackQuerySchema,
						response: { raw: { status: 200, description: 'The workbook', contentType: XLSX_TYPE } },
					}),
				},
			)
			.get(
				'/cost-center-pl',
				async ({ query, erp }) => {
					const { from, to } = costReportQuerySchema.parse(query);
					return ok(await service.costCenterPl(erp.organizationId, from, to));
				},
				{
					erp: { permission: ['financial_report:read'] },
					detail: routeDoc({
						summary: 'Profit and loss per cost centre',
						description:
							'Revenue, cost and result per cost centre for the date range, by cost-centre code. Lines without a cost centre are reported as the unassigned row, last.',
						permission: ['financial_report:read'],
						query: costReportQuerySchema,
						response: costCenterPlSchema,
					}),
				},
			);
	}
}
