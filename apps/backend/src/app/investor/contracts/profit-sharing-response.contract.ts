import {
	INVESTOR_REPORT_STATUSES,
	PROFIT_SHARING_FREQUENCIES,
	PROFIT_SHARING_LINE_STATUSES,
	PROFIT_SHARING_PERIOD_STATUSES,
	PROJECT_FUND_SETTLEMENT_STATUSES,
} from '@drizzle/schemas/investor.schema';
import { docDate, docId, docMoney, docTimestamp, docUserId } from '@http/openapi-fields';
import { z } from 'zod';

/**
 * Response bodies of the profit-sharing, project-fund settlement and yearly
 * report routes (`/investors/profit-sharing`, `/investors/project-settlements`,
 * `/investors/reports`) as `/docs` publishes them.
 *
 * @remarks
 * They describe what the services return (drizzle rows, JSON-encoded: dates
 * as ISO strings, money as integer IDR minor units). The controller checks
 * each against the service's return type with `AssertDoc<DocFits<…>>`.
 * Nothing here validates a response.
 */

const frequency = z.enum(PROFIT_SHARING_FREQUENCIES).describe('How often a period is calculated: `monthly`, `quarterly`, `semiannual` or `annual` (calendar periods)');

/** `data` of the settings routes: one version of the profit-sharing settings. */
export const profitShareSettingsSchema = z
	.object({
		id: docId('Settings version id'),
		effectiveFrom: docDate('First day of the first period that uses this version (aligned to the frequency)'),
		frequency,
		investorShareBps: z.number().int().describe('Share of the distributable profit that goes to investors, in basis points (10000 = 100%)'),
		reserveBps: z.number().int().describe('Share of the profit to share (profit after tax − loss carried in) kept as reserve, in basis points'),
		minCashBalance: docMoney('Cash the company keeps: the part of a payout that would take the cash below it is deferred to the next period'),
		note: z.string().nullable(),
		createdBy: docUserId('Staff user who saved the version').nullable(),
		createdAt: docTimestamp(),
		updatedAt: docTimestamp(),
		deletedAt: docTimestamp().nullable(),
	})
	.describe('One version of the profit-sharing settings')
	.meta({ id: 'ProfitShareSettings' });

/** `data` of `GET /investors/profit-sharing/settings`. */
export const profitShareSettingsStateSchema = z
	.object({
		versions: z.array(profitShareSettingsSchema).describe('Every version, newest effective date first'),
		current: profitShareSettingsSchema.nullable().describe('The version in effect today; null before the first one takes effect'),
		nextEffectiveFrom: z
			.object({
				monthly: docDate(),
				quarterly: docDate(),
				semiannual: docDate(),
				annual: docDate(),
			})
			.describe('The effective date a new version would get, per frequency'),
	})
	.describe('The settings versions and the dates a new version would take effect');

const periodBase = z.object({
	id: docId('Period id'),
	code: z.string().describe('Period number'),
	settingsId: docId('Settings version the period was calculated with'),
	frequency,
	periodStart: docDate('First day of the period'),
	periodEnd: docDate('Last day of the period'),
	investorShareBps: z.number().int().describe('Investor share used (basis points), copied from the settings at calculation'),
	reserveBps: z.number().int().describe('Reserve share used (basis points), copied from the settings at calculation'),
	minCashBalance: docMoney('Minimum cash balance used, copied from the settings at calculation'),
	profitBeforeTax: docMoney('Profit before tax of the locked months of the period (negative for a loss)'),
	incomeTax: docMoney('Income tax expense of those months'),
	profitAfterTax: docMoney('Profit after tax of those months (negative for a loss)'),
	lossCarriedIn: docMoney('Loss carried in from the previous period; subtracted from the profit after tax'),
	projectFundShare: docMoney('Margin share of the project-fund settlements attached to this period. Information only: already inside the profit after tax, never deducted again'),
	reserveAmount: docMoney('Reserve kept: the profit to share × the reserve share'),
	distributableAmount: docMoney('Profit to share minus the reserve'),
	investorPoolAmount: docMoney('Distributable amount × the investor share; split over the investors by average capital (0 when nobody held capital)'),
	totalAverageCapital: docMoney('Sum of the average capital of every line'),
	cashBalance: docMoney('Company cash balance considered by the cash cap'),
	deferredCarriedIn: docMoney('Amount deferred from the previous period and owed again in this one'),
	cashCapAmount: docMoney('Amount held back and deferred to the next period so the cash keeps the minimum balance'),
	payableAmount: docMoney('Amount to pay investors: investor pool + deferred carried in − cash cap'),
	lossCarriedOut: docMoney('Loss carried to the next period (when profit after tax is lower than the loss carried in)'),
	status: z.enum(PROFIT_SHARING_PERIOD_STATUSES).describe('`draft → approved → paid`; `cancelled` until a line is paid'),
	calculatedAt: docTimestamp('When the figures were last calculated').nullable(),
	approvedBy: docUserId().nullable(),
	approvedAt: docTimestamp().nullable(),
	journalEntryId: docId('Accrual journal posted on approval; null when nothing was payable or before approval').nullable(),
	publishedAt: docTimestamp('When the period became visible in the investor portal; null while hidden').nullable(),
	paidAt: docTimestamp().nullable(),
	cancelledAt: docTimestamp().nullable(),
	cancelReason: z.string().nullable(),
	createdBy: docUserId().nullable(),
	createdAt: docTimestamp(),
	updatedAt: docTimestamp(),
	deletedAt: docTimestamp().nullable(),
});

/** `data` of the period list: one profit-sharing period with every breakdown step. */
export const profitSharePeriodSchema = periodBase
	.describe('A profit-sharing period with every step of its breakdown')
	.meta({ id: 'ProfitSharePeriod' });

const lineBase = z.object({
	id: docId('Line id'),
	periodId: docId('Period the line belongs to'),
	investorId: docId('Investor of the line'),
	agreementId: docId('Capital agreement of the investor'),
	averageCapital: docMoney('Average daily capital of the investor over the period'),
	shareAmount: docMoney('Share of the investor pool for this investor'),
	deferredIn: docMoney('Amount deferred from the previous period'),
	deferredOut: docMoney('Amount deferred to the next period'),
	payableAmount: docMoney('Amount to pay: share + deferred in − deferred out'),
	status: z.enum(PROFIT_SHARING_LINE_STATUSES).describe('`pending` (waiting for payment), `paid`, or `skipped` (nothing to pay), set on approval'),
	paidOn: docDate('Payment date').nullable(),
	paymentId: docId('Payment in the payment ledger').nullable(),
	journalEntryId: docId().nullable(),
	createdAt: docTimestamp(),
	updatedAt: docTimestamp(),
	deletedAt: docTimestamp().nullable(),
	investorName: z.string(),
	investorCode: z.string(),
});

/** One investor's part of a period. */
export const profitShareLineSchema = lineBase
	.describe("One investor's part of a profit-sharing period")
	.meta({ id: 'ProfitShareLine' });

/** `data` of the payable-lines list and of the line payment: a line with its period. */
export const profitShareLineRowSchema = lineBase
	.extend({
		periodCode: z.string(),
		periodStart: docDate(),
		periodEnd: docDate(),
		periodStatus: z.enum(PROFIT_SHARING_PERIOD_STATUSES),
		publishedAt: docTimestamp('When the period became visible in the investor portal').nullable(),
	})
	.describe('A profit-share line with its period')
	.meta({ id: 'ProfitShareLineRow' });

/** A project-fund settlement with its agreement, investor and project labels. */
export const profitShareSettlementSchema = z
	.object({
		id: docId('Settlement id'),
		code: z.string().describe('Settlement number'),
		agreementId: docId('Project-fund agreement being settled'),
		investorId: docId(),
		projectId: docId('Project of the fund').nullable(),
		contractValue: docMoney('Contract value of the project, snapshot at creation'),
		projectCost: docMoney('Cost of the project, snapshot at creation'),
		margin: docMoney('Project margin, snapshot at creation'),
		marginShareBps: z.number().int().describe("Investor's share of the margin in basis points"),
		shareAmount: docMoney("Investor's share of the margin"),
		principalAmount: docMoney('Principal received for the fund, returned to the investor'),
		totalAmount: docMoney('Amount to pay: principal + share'),
		status: z.enum(PROJECT_FUND_SETTLEMENT_STATUSES).describe('`draft → approved → paid`; a draft can be `cancelled`'),
		periodId: docId('Profit-sharing period the settlement is attached to (information only)').nullable(),
		approvedBy: docUserId().nullable(),
		approvedAt: docTimestamp().nullable(),
		journalEntryId: docId('Share accrual journal posted on approval; null when the share is 0 or before approval').nullable(),
		paymentId: docId('Payment in the payment ledger').nullable(),
		paidOn: docDate().nullable(),
		cancelledAt: docTimestamp().nullable(),
		cancelReason: z.string().nullable(),
		createdBy: docUserId().nullable(),
		createdAt: docTimestamp(),
		updatedAt: docTimestamp(),
		deletedAt: docTimestamp().nullable(),
		agreementCode: z.string(),
		investorName: z.string(),
		investorCode: z.string(),
		projectCode: z.string().nullable(),
		projectTitle: z.string().nullable(),
	})
	.describe('The settlement of a project fund: principal back plus the investor share of the project margin')
	.meta({ id: 'ProfitShareSettlement' });

/** `data` of the period routes that return one period: the period with lines and settlements. */
export const profitSharePeriodDetailSchema = periodBase
	.extend({
		lines: z.array(profitShareLineSchema).describe('One line per investor'),
		settlements: z.array(profitShareSettlementSchema).describe('Project-fund settlements attached to the period (information only: already in the profit after tax)'),
	})
	.describe('A profit-sharing period with its lines and the settlements it deducted')
	.meta({ id: 'ProfitSharePeriodDetail' });

/** `data` of `GET /investors/profit-sharing/periods/available`. */
export const profitShareAvailablePeriodSchema = z
	.object({
		periodStart: docDate(),
		periodEnd: docDate(),
		frequency,
		months: z
			.array(z.object({ month: z.string().describe('`YYYY-MM`'), locked: z.boolean().describe('Whether the accounting month is locked') }))
			.describe('Every month of the period with its closing lock'),
		computable: z.boolean().describe('True for the next period to calculate when every month is locked and the previous period is not a draft'),
	})
	.describe('A period that still has to be calculated');

/** `data` of `GET /investors/project-settlements/ready`. */
export const profitShareReadySettlementSchema = z
	.object({
		agreementId: docId(),
		agreementCode: z.string(),
		investorId: docId(),
		investorName: z.string(),
		projectId: docId(),
		projectCode: z.string(),
		projectTitle: z.string(),
		committedAmount: docMoney('Amount the investor committed'),
		receivedAmount: docMoney('Amount received so far'),
		marginShareBps: z.number().int(),
		contractValue: docMoney(),
		projectCost: docMoney(),
		margin: docMoney(),
		shareAmount: docMoney("Investor's share of the margin"),
		principalAmount: docMoney('Principal to return (the received amount)'),
		totalAmount: docMoney('Principal + share'),
	})
	.describe('An active project fund whose project is closed, with a preview of its settlement');

const reportBase = z.object({
	id: docId('Report id'),
	code: z.string().describe('Report number'),
	title: z.string(),
	periodYear: z.number().int().describe('Calendar year the report covers'),
	revenue: docMoney('Revenue of the locked months of the year'),
	profitAfterTax: docMoney('Profit after tax of the locked months of the year'),
	profitShared: docMoney('Payable amount of the approved or paid profit-sharing periods starting in the year'),
	summary: z.string().nullable().describe('Free-text summary for the investors'),
	status: z.enum(INVESTOR_REPORT_STATUSES).describe('`draft`, `published` (visible in the portal) or `withdrawn`'),
	publishedBy: docUserId().nullable(),
	publishedAt: docTimestamp().nullable(),
	createdBy: docUserId().nullable(),
	createdAt: docTimestamp(),
	updatedAt: docTimestamp(),
	deletedAt: docTimestamp().nullable(),
});

/** `data` of the report list. */
export const profitShareReportSchema = reportBase.describe('A yearly investor report').meta({ id: 'ProfitShareReport' });

/** `data` of the report routes that write: a report, with `missingMonths` after a create or refresh. */
export const profitShareReportViewSchema = reportBase
	.extend({
		missingMonths: z.array(z.string()).optional().describe('Months (`YYYY-MM`) of the year that are not locked and were left out; present after create and refresh only'),
	})
	.describe('A yearly investor report; `missingMonths` comes with create and refresh')
	.meta({ id: 'ProfitShareReportView' });
