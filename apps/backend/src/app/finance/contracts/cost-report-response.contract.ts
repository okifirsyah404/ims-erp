import { z } from 'zod';
import { docDate, docEnum, docId, docMoney, docTimestamp, docUserId } from '@http/openapi-fields';

/**
 * Response bodies of the finance report routes (`/finance/reports/*`: cost
 * accounting, statements, cash forecast, ratios, profitability, management
 * pack) as `/docs` publishes them.
 *
 * @remarks
 * They describe what the services return (JSON-encoded: dates as ISO
 * strings). The controller checks them against the service return types with
 * `AssertDoc<DocFits<.>>`. Nothing here validates a response. Money is in IDR
 * minor units; `marginBps` and ratios are plain numbers.
 */

const marginBps = () => z.number().nullable().describe('Margin in basis points of revenue (10 000 = 100%); null without revenue');

/** `data` of `GET /finance/reports/project-costing`. */
export const projectCostingSchema = z
	.object({
		from: docDate(),
		to: docDate(),
		rows: z
			.array(
				z.object({
					projectId: docId(),
					code: z.string().nullable().describe('Project code; null when the project no longer resolves'),
					title: z.string().nullable(),
					revenue: docMoney('Posted revenue tagged with the project'),
					cost: docMoney('Posted cost tagged with the project'),
					margin: docMoney('revenue - cost'),
					marginBps: marginBps(),
					budget: docMoney('Total of the active budget version; null without one').nullable(),
				}),
			)
			.describe('One row per project with postings in the range, highest cost first'),
	})
	.describe('Job costing per project for a date range');

/** `data` of `GET /finance/reports/project-costing/:projectId`. */
export const projectCostingDetailSchema = z
	.object({
		projectId: docId(),
		from: docDate(),
		to: docDate(),
		rows: z
			.array(
				z.object({
					accountId: docId(),
					code: z.string().describe('Account code'),
					name: z.string(),
					accountType: docEnum(['asset', 'liability', 'equity', 'revenue', 'expense']),
					amount: docMoney('Posted movement of the account tagged with the project'),
				}),
			)
			.describe('Revenue and cost per account'),
	})
	.describe("One project's revenue and cost per account");

/** `data` of `GET /finance/reports/cost-center-pl`. */
export const costCenterPlSchema = z
	.object({
		from: docDate(),
		to: docDate(),
		rows: z
			.array(
				z.object({
					costCenterId: docId('Cost centre; null for the row of lines without one').nullable(),
					code: z.string().nullable(),
					name: z.string().nullable(),
					revenue: docMoney(),
					cost: docMoney(),
					result: docMoney('revenue - cost'),
				}),
			)
			.describe('One row per cost centre by code; the unassigned row is last'),
		totals: z.object({ revenue: docMoney(), cost: docMoney(), result: docMoney() }),
	})
	.describe('Revenue, cost and result per cost centre');

/** `data` of `GET /finance/reports/profitability`. */
export const profitabilitySchema = z
	.object({
		from: docDate(),
		to: docDate(),
		dimension: z.enum(['project', 'customer', 'product', 'business_line']),
		rows: z
			.array(
				z.object({
					key: z.string().nullable().describe('Id of the project, customer, product or product category; null for what carries no such dimension'),
					label: z.string().nullable().describe('Readable name of the key; null for the unassigned row'),
					revenue: docMoney(),
					cost: docMoney(),
					margin: docMoney('revenue - cost'),
					marginBps: marginBps(),
				}),
			)
			.describe('Highest margin first, the unassigned row last; rows always add up to the P&L'),
		totals: z.object({ revenue: docMoney(), cost: docMoney(), margin: docMoney() }),
	})
	.describe('Revenue, cost and margin by one dimension');

/* ---------------------------- statements ---------------------------- */

const statementLine = z.object({
	accountId: docId(),
	code: z.string().describe('Account code'),
	name: z.string(),
	amount: docMoney(),
});

const section = (text: string) => z.object({ lines: statementLine.array(), total: docMoney() }).describe(text);

/** One range of the statements (direct and indirect cash flow, changes in equity). */
const statementSchema = z.object({
	from: docDate(),
	to: docDate(),
	directCashFlow: z
		.object({
			operating: section('Operating activities'),
			investing: section('Investing activities'),
			financing: section('Financing activities'),
			netChange: docMoney('Net change in cash'),
			openingCash: docMoney('Cash the day before the range'),
			closingCash: docMoney('Cash at the end date, as the balance sheet shows it'),
			tieDifference: docMoney('opening + net change - closing; zero when the statement ties to the balance sheet'),
		})
		.describe('Direct cash flow (the primary one)'),
	indirectCashFlow: z
		.object({
			netIncome: docMoney(),
			adjustments: section('Non-cash adjustments (accumulated depreciation)'),
			workingCapital: section('Working capital movements'),
			operating: docMoney('Net income + adjustments + working capital'),
			investing: section('Investing activities'),
			financing: section('Financing activities'),
			netChange: docMoney('Net change in cash; equals the direct method'),
		})
		.describe('Indirect cash flow reconciliation'),
	changesInEquity: z
		.object({
			lines: z
				.array(
					z.object({
						accountId: docId(),
						code: z.string(),
						name: z.string(),
						opening: docMoney(),
						increase: docMoney(),
						decrease: docMoney(),
						closing: docMoney(),
					}),
				)
				.describe('One line per equity account that moved or has a balance'),
			unclosedPriorResult: docMoney('Result of earlier periods not yet closed into equity'),
			periodResult: docMoney('Net income of the range'),
			opening: docMoney(),
			closing: docMoney(),
		})
		.describe('Statement of changes in equity'),
});

/** `data` of `GET /finance/reports/statements`. */
export const statementsSchema = z
	.object({
		current: statementSchema.describe('The requested range'),
		comparative: statementSchema.nullable().describe('The previous period or previous year; null with `compare=none`'),
	})
	.describe('Cash flow and changes in equity, with an optional comparative range');

/* ---------------------------- cash forecast ---------------------------- */

/** A row of `finance.cash_forecast_lines`: a manual expected receipt or payment. */
export const cashForecastLineSchema = z
	.object({
		id: docId('Forecast line id'),
		organizationId: z.string().nullable(),
		expectedDate: docDate('Date the cash is expected'),
		direction: z.enum(['in', 'out']).describe('`in` is a receipt, `out` a payment'),
		amount: docMoney('Always positive; the direction gives the sign'),
		description: z.string(),
		createdBy: docUserId().nullable(),
		createdAt: docTimestamp(),
		updatedAt: docTimestamp(),
		deletedAt: docTimestamp().nullable(),
	})
	.meta({ id: 'CostReportForecastLine' })
	.describe('A manual line of the cash forecast');

/** `data` of `DELETE /finance/reports/cash-forecast/lines/:id`. */
export const cashForecastRemovedSchema = z
	.object({ removed: z.boolean().describe('false when there was no such line to remove') })
	.describe('Whether the line was removed');

/** `data` of `GET /finance/reports/cash-forecast`. */
export const cashForecastSchema = z
	.object({
		today: docDate('Start of the forecast (business date)'),
		openingCash: docMoney('Ledger balance of the cash accounts today'),
		weeks: z
			.array(
				z.object({
					week: z.number().int().describe('1 to 13'),
					start: docDate(),
					end: docDate(),
					receivables: docMoney('Open receivables due in the week (overdue ones sit in week 1)'),
					manualIn: docMoney('Manual receipts'),
					payables: docMoney('Open payables due in the week (overdue ones sit in week 1)'),
					payroll: docMoney('Net pay on payday, at the latest approved payroll run-rate'),
					statutory: docMoney('PPh 21 and BPJS, due on the 10th of the next month'),
					manualOut: docMoney('Manual payments'),
					inflow: docMoney('receivables + manual receipts'),
					outflow: docMoney('payables + payroll + statutory + manual payments'),
					net: docMoney('inflow - outflow'),
					opening: docMoney('Cash at the start of the week'),
					closing: docMoney('Cash at the end of the week'),
				}),
			)
			.describe('The 13 weeks from today'),
		lowestWeek: z.object({ week: z.number().int(), closing: docMoney() }).describe('The week with the lowest closing cash'),
		payrollBasis: z
			.object({
				period: z.string().describe('Payroll month the run-rate comes from'),
				net: docMoney('Net pay of that month'),
				statutory: docMoney('PPh 21 and BPJS of that month'),
				payDay: z.number().nullable().describe('Day of month salaries are paid; null falls back to month end'),
			})
			.nullable()
			.describe('The payroll run-rate used; null when no payroll was approved yet'),
		renewalsDue: z
			.array(
				z.object({
					id: docId('Licence contract id'),
					code: z.string(),
					customerName: z.string(),
					endDate: docDate().nullable(),
					billingCycle: z.string(),
				}),
			)
			.describe('Licence contracts ending in the horizon; they carry no amount, so finance adds manual lines'),
	})
	.describe('13-week cash forecast from today');

/* ---------------------------- ratios ---------------------------- */

const ratio = (text: string) => z.number().nullable().describe(`${text}; null when the denominator is zero`);

/** `data` of `GET /finance/reports/ratios`. */
export const ratiosSchema = z
	.object({
		from: docDate(),
		to: docDate(),
		days: z.number().int().describe('Days in the range (inclusive)'),
		components: z
			.object({
				cash: docMoney('Cash accounts at the end date'),
				currentAssets: docMoney('1-1xxx assets'),
				totalAssets: docMoney(),
				currentLiabilities: docMoney('2-1xxx liabilities'),
				totalLiabilities: docMoney(),
				equity: docMoney('Equity including the unclosed result'),
				receivables: docMoney(),
				payables: docMoney(),
				inventory: docMoney(),
				unclosedResult: docMoney(),
				revenue: docMoney('Over the range'),
				costOfGoods: docMoney('5-xxxx expense accounts over the range'),
				grossProfit: docMoney('revenue - cost of goods'),
				netIncome: docMoney('revenue - expenses'),
			})
			.describe('The figures the ratios are computed from'),
		liquidity: z.object({
			current: ratio('Current assets / current liabilities'),
			quick: ratio('(Current assets - inventory) / current liabilities'),
			cash: ratio('Cash / current liabilities'),
		}),
		profitability: z.object({
			grossMargin: ratio('Gross profit / revenue'),
			netMargin: ratio('Net income / revenue'),
			returnOnAssets: ratio('Net income / total assets (closing balance)'),
			returnOnEquity: ratio('Net income / equity (closing balance)'),
		}),
		leverage: z.object({ debtToEquity: ratio('Total liabilities / equity') }),
		efficiency: z.object({
			dso: z.number().nullable().describe('Days sales outstanding; null without revenue'),
			dpo: z.number().nullable().describe('Days payables outstanding; null without cost of goods'),
			dio: z.number().nullable().describe('Days inventory outstanding; null without cost of goods'),
		}),
	})
	.describe('Liquidity, profitability, leverage and efficiency ratios for a range');

/* ---------------------------- management pack ---------------------------- */

/**
 * The parts of the management pack this module owns the shape of. The profit
 * and loss and the balance sheet are the ledger reports (`GET /finance/reports/...`),
 * so they are added as open objects in {@link managementPackSchema}.
 */
export const managementPackBaseSchema = z.object({
	year: z.number().int(),
	month: z.number().int().describe('1 to 12'),
	from: docDate('First day of the month'),
	to: docDate('Last day of the month'),
	periodStatus: docEnum(['open', 'closed', 'locked']).nullable().describe('Status of the accounting period; null when no period exists for the month (the pack is then a draft)'),
	cashFlow: statementSchema.shape.directCashFlow,
	indirectCashFlow: statementSchema.shape.indirectCashFlow,
	changesInEquity: statementSchema.shape.changesInEquity,
	ratios: ratiosSchema.describe('Ratios of the month'),
	profitability: profitabilitySchema.describe('Profitability by business line (product category)'),
	budgetVsActual: z
		.object({
			rows: z
				.array(
					z.object({
						projectId: docId(),
						code: z.string().nullable(),
						title: z.string().nullable(),
						budget: docMoney('Budget of the month'),
						actual: docMoney('Posted expense of the month'),
						variance: docMoney('budget - actual; negative is an overrun'),
						budgetToDate: docMoney('Budget from January to the month'),
						actualToDate: docMoney('Actual from January to the month'),
					}),
				)
				.describe('Projects with an active budget and any figure; worst variance first'),
			totals: z.object({
				budget: docMoney(),
				actual: docMoney(),
				budgetToDate: docMoney(),
				actualToDate: docMoney(),
				variance: docMoney(),
			}),
		})
		.describe('Project budget against actual'),
});

/** `data` of `GET /finance/reports/management-pack`. */
export const managementPackSchema = managementPackBaseSchema
	.extend({
		profitAndLoss: z.record(z.string(), z.unknown()).describe('The profit and loss of the month, as the ledger report returns it'),
		balanceSheet: z.record(z.string(), z.unknown()).describe('The balance sheet at the end of the month, as the ledger report returns it'),
	})
	.describe('Monthly management pack: statements, ratios, profitability and project budget against actual');
