import type { ErpContext, PermissionRequirement } from '@authorization/elysia-auth';
import type {
	TInvestorReportSelect,
	TProfitSharingPeriodSelect,
	TProfitSharingSettingsSelect,
} from '@drizzle/schemas/investor.schema';
import { type AssertDoc, type DocFits, routeDoc } from '@http/openapi';
import { domainPlugin } from '@http/plugin';
import { created, ok, okPaginated } from '@http/response';
import { container } from 'tsyringe';
import {
	INVESTOR_PROFIT_SHARING_SERVICE_TOKEN,
	INVESTOR_PROFIT_SHARING_SETTINGS_SERVICE_TOKEN,
	INVESTOR_REPORT_SERVICE_TOKEN,
	INVESTOR_SETTLEMENT_SERVICE_TOKEN,
} from '../constants/di';
import type { TInvestorActor } from '../contracts/investor-actor';
import { investorIdParamSchema, investorPayoutSchema, investorReasonSchema } from '../contracts/investor.contract';
import {
	lineListQuerySchema,
	periodCreateSchema,
	periodListQuerySchema,
	profitSharingSettingsCreateSchema,
	reportCreateSchema,
	reportListQuerySchema,
	reportPatchSchema,
	settlementCreateSchema,
	settlementListQuerySchema,
	type TAvailablePeriod,
	type TInvestorReportView,
	type TProfitShareLineRow,
	type TProfitSharingPeriodDetail,
	type TProfitSharingSettingsState,
	type TProjectSettlementView,
	type TReadySettlement,
} from '../contracts/profit-sharing.contract';
import {
	profitShareAvailablePeriodSchema,
	profitSharePeriodDetailSchema,
	profitSharePeriodSchema,
	profitShareLineRowSchema,
	profitShareReadySettlementSchema,
	profitShareReportSchema,
	profitShareReportViewSchema,
	profitShareSettingsSchema,
	profitShareSettingsStateSchema,
	profitShareSettlementSchema,
} from '../contracts/profit-sharing-response.contract';

/** `/docs` must match what the profit-sharing services return. */
export type TProfitSharingDocs = [
	AssertDoc<DocFits<TProfitSharingSettingsSelect, typeof profitShareSettingsSchema>>,
	AssertDoc<DocFits<TProfitSharingSettingsState, typeof profitShareSettingsStateSchema>>,
	AssertDoc<DocFits<TProfitSharingPeriodSelect, typeof profitSharePeriodSchema>>,
	AssertDoc<DocFits<TProfitSharingPeriodDetail, typeof profitSharePeriodDetailSchema>>,
	AssertDoc<DocFits<TAvailablePeriod, typeof profitShareAvailablePeriodSchema>>,
	AssertDoc<DocFits<TProfitShareLineRow, typeof profitShareLineRowSchema>>,
	AssertDoc<DocFits<TProjectSettlementView, typeof profitShareSettlementSchema>>,
	AssertDoc<DocFits<TReadySettlement, typeof profitShareReadySettlementSchema>>,
	AssertDoc<DocFits<TInvestorReportSelect, typeof profitShareReportSchema>>,
	AssertDoc<DocFits<TInvestorReportView, typeof profitShareReportViewSchema>>,
];

const PERIOD_NOT_FOUND = 'Profit-sharing period not found (`investor.profitSharing.notFound.period`)';
const SETTLEMENT_NOT_FOUND = 'Project-fund settlement not found (`investor.profitSharing.notFound.settlement`)';
const REPORT_NOT_FOUND = 'Investor report not found (`investor.profitSharing.notFound.report`)';
const MONTHS_NOT_LOCKED = 'a month of the period is not locked yet (`investor.profitSharing.period.monthsNotLocked`; `values.months` lists them)';
const MONEY_LEDGERS = 'A refusal of the finance or payment ledger (cash/bank account, posting rules, locked period) passes through with its own status and translation key.';

/*
 * `erp` guard options, one per permission. Top-level constants so
 * `docs/architecture/gen-role-permission.ts` resolves them statically.
 */
const CAN_READ_PROFIT = { permission: ['profit_distribution:read'] } as const;
const CAN_CALCULATE_PROFIT = { permission: ['profit_distribution:calculate'] } as const;
const CAN_APPROVE_PROFIT = { permission: ['profit_distribution:approve'] } as const;
const CAN_PAY_PROFIT = { permission: ['profit_distribution:pay'] } as const;
const CAN_READ_SETTLEMENTS = { permission: ['fund_allocation:read'] } as const;
const CAN_CREATE_SETTLEMENTS = { permission: ['fund_allocation:create'] } as const;
const CAN_APPROVE_SETTLEMENTS = { permission: ['fund_allocation:approve'] } as const;
const CAN_READ_REPORTS = { permission: ['investor_report:read'] } as const;
const CAN_CREATE_REPORTS = { permission: ['investor_report:create'] } as const;
const CAN_PUBLISH_REPORTS = { permission: ['investor_report:publish'] } as const;

/**
 * Permission of every profit-sharing route (ERP-0254, part B2). The owner
 * holds them all; Finance reads everything and pays the lines and the
 * settlements (`profit_distribution:read|pay`, `fund_allocation:read`,
 * `investor_report:read`). The catalog has no `investor_report:update`, so
 * editing a draft report uses `investor_report:create`. Exported for the
 * route authorization tests.
 */
export const PROFIT_SHARING_ROUTE_PERMISSIONS = {
	'GET /investors/profit-sharing/settings': 'profit_distribution:read',
	'POST /investors/profit-sharing/settings': 'profit_distribution:calculate',
	'GET /investors/profit-sharing/periods': 'profit_distribution:read',
	'GET /investors/profit-sharing/periods/available': 'profit_distribution:read',
	'POST /investors/profit-sharing/periods': 'profit_distribution:calculate',
	'GET /investors/profit-sharing/periods/:id': 'profit_distribution:read',
	'POST /investors/profit-sharing/periods/:id/recalculate': 'profit_distribution:calculate',
	'POST /investors/profit-sharing/periods/:id/approve': 'profit_distribution:approve',
	'POST /investors/profit-sharing/periods/:id/publish': 'profit_distribution:approve',
	'POST /investors/profit-sharing/periods/:id/cancel': 'profit_distribution:approve',
	'GET /investors/profit-sharing/lines': 'profit_distribution:read',
	'POST /investors/profit-sharing/lines/:id/pay': 'profit_distribution:pay',
	'GET /investors/project-settlements/ready': 'fund_allocation:read',
	'GET /investors/project-settlements': 'fund_allocation:read',
	'POST /investors/project-settlements': 'fund_allocation:create',
	'POST /investors/project-settlements/:id/approve': 'fund_allocation:approve',
	'POST /investors/project-settlements/:id/cancel': 'fund_allocation:approve',
	'POST /investors/project-settlements/:id/pay': 'profit_distribution:pay',
	'GET /investors/reports': 'investor_report:read',
	'POST /investors/reports': 'investor_report:create',
	'PATCH /investors/reports/:id': 'investor_report:create',
	'POST /investors/reports/:id/publish': 'investor_report:publish',
	'POST /investors/reports/:id/withdraw': 'investor_report:publish',
} as const satisfies Record<string, PermissionRequirement>;

/** The acting staff member and the request's organization (never client input). */
function actorOf(erp: ErpContext, request: Request): TInvestorActor {
	return {
		userId: erp.session.user.id,
		email: erp.session.user.email,
		organizationId: erp.organizationId,
		ip: request.headers.get('x-forwarded-for'),
		userAgent: request.headers.get('user-agent'),
	};
}

const idOf = (params: unknown) => investorIdParamSchema.parse(params).id;

/**
 * Profit sharing, project-fund settlements and yearly reports
 * (`/investors/profit-sharing`, `/investors/project-settlements`,
 * `/investors/reports`; ERP-0254 part B2).
 *
 * @remarks
 * HTTP only: parse, envelope, status. Guard `erp+session`, one permission per
 * route ({@link PROFIT_SHARING_ROUTE_PERMISSIONS}). Mounted before the B1
 * admin controller so these static sub-paths never fall to `/investors/:id`.
 */
export class ProfitSharingController {
	static plugin() {
		const settings = container.resolve(INVESTOR_PROFIT_SHARING_SETTINGS_SERVICE_TOKEN);
		const periods = container.resolve(INVESTOR_PROFIT_SHARING_SERVICE_TOKEN);
		const settlements = container.resolve(INVESTOR_SETTLEMENT_SERVICE_TOKEN);
		const reports = container.resolve(INVESTOR_REPORT_SERVICE_TOKEN);

		return (
			domainPlugin({ name: 'investor-profit-sharing', prefix: '/investors', tags: ['Investor'], guards: 'erp+session' })
				/* -------------------------------------------------------- settings */
				.get('/profit-sharing/settings', async () => ok(await settings.state()), {
					erp: CAN_READ_PROFIT,
					detail: routeDoc({
						summary: 'Get the profit-sharing settings',
						description:
							'Every settings version (frequency, investor share, reserve, minimum cash balance; newest effective date first), the version in effect today, and the date a new version would take effect for each frequency.',
						permission: CAN_READ_PROFIT.permission,
						response: profitShareSettingsStateSchema,
					}),
				})
				.post(
					'/profit-sharing/settings',
					async ({ body, erp, request, status }) =>
						status(201, created(await settings.create(actorOf(erp, request), profitSharingSettingsCreateSchema.parse(body)))),
					{
						erp: CAN_CALCULATE_PROFIT,
						detail: routeDoc({
							summary: 'Save a new profit-sharing settings version',
							description:
								'Saves a settings version that takes effect from the next calendar boundary after today (of the larger of the current and the new frequency); a running period is never touched. Saving again before that date replaces the pending version of that date and drops any later pending version. The change is audited with the previous values.',
							permission: CAN_CALCULATE_PROFIT.permission,
							body: profitSharingSettingsCreateSchema,
							status: 201,
							response: profitShareSettingsSchema,
							successDescription: 'The saved version',
							errors: { 409: 'A calculated period already uses the version this change would replace (`investor.profitSharing.settings.used`)' },
						}),
					},
				)
				/* --------------------------------------------------------- periods */
				.get('/profit-sharing/periods', async ({ query }) => okPaginated(await periods.list(periodListQuerySchema.parse(query))), {
					erp: CAN_READ_PROFIT,
					detail: routeDoc({
						summary: 'List profit-sharing periods',
						description:
							'One page of profit-sharing periods, newest first, each with every step of its breakdown (without the lines; read one period for them).',
						permission: CAN_READ_PROFIT.permission,
						query: periodListQuerySchema,
						response: profitSharePeriodSchema,
						paginated: true,
					}),
				})
				.get('/profit-sharing/periods/available', async ({ erp }) => ok(await periods.available(erp.organizationId)), {
					erp: CAN_READ_PROFIT,
					detail: routeDoc({
						summary: 'List the periods still to calculate',
						description:
							'The periods that have not been calculated yet, in order, up to the one containing today, with the lock state of each month of the organization. Only the first one can be calculated (`computable`), once every month is locked and the previous period is not a draft.',
						permission: CAN_READ_PROFIT.permission,
						response: profitShareAvailablePeriodSchema.array(),
					}),
				})
				.post(
					'/profit-sharing/periods',
					async ({ body, erp, request, status }) =>
						status(201, created(await periods.calculate(actorOf(erp, request), periodCreateSchema.parse(body).periodStart))),
					{
						erp: CAN_CALCULATE_PROFIT,
						detail: routeDoc({
							summary: 'Calculate the next profit-sharing period',
							description: `Calculates the next period as a \`draft\` with every breakdown step and one line per capital investor, from the profit of the locked months, the settings version in effect, the average daily capital of each investor and what the previous period deferred. Periods are calculated in order, so \`periodStart\` must be the first day of the next one (see the available periods). Approved project-fund settlements up to the end of the period are attached for information. Nothing is accrued until the period is approved.`,
							permission: CAN_CALCULATE_PROFIT.permission,
							body: periodCreateSchema,
							status: 201,
							response: profitSharePeriodDetailSchema,
							successDescription: 'The calculated draft period',
							errors: {
								409: `The previous period is still a draft (\`investor.profitSharing.period.previousDraft\`), \`periodStart\` is not the next period (\`investor.profitSharing.period.notNext\`) or was already calculated (\`investor.profitSharing.period.exists\`), or ${MONTHS_NOT_LOCKED}`,
								422: 'No settings are in effect for the period (`investor.profitSharing.period.noSettings`)',
							},
						}),
					},
				)
				.get('/profit-sharing/periods/:id', async ({ params }) => ok(await periods.detail(idOf(params))), {
					erp: CAN_READ_PROFIT,
					detail: routeDoc({
						summary: 'Get a profit-sharing period',
						description:
							'One period with every step of its breakdown, its lines (one per investor) and the project-fund settlements attached to it, which are shown for information only because they are already inside the profit after tax.',
						permission: CAN_READ_PROFIT.permission,
						params: investorIdParamSchema,
						response: profitSharePeriodDetailSchema,
						errors: { 404: PERIOD_NOT_FOUND },
					}),
				})
				.post(
					'/profit-sharing/periods/:id/recalculate',
					async ({ params, erp, request }) => ok(await periods.recalculate(actorOf(erp, request), idOf(params))),
					{
						erp: CAN_CALCULATE_PROFIT,
						detail: routeDoc({
							summary: 'Recalculate a draft period',
							description:
								'Recalculates a `draft` period: the figures, the lines and the attached settlements are replaced with the current data of the locked months and capital movements. An approved period cannot be recalculated.',
							permission: CAN_CALCULATE_PROFIT.permission,
							params: investorIdParamSchema,
							response: profitSharePeriodDetailSchema,
							errors: {
								404: PERIOD_NOT_FOUND,
								409: `The period is not a draft (\`investor.profitSharing.period.notDraft\`), or ${MONTHS_NOT_LOCKED}`,
								422: 'No settings are in effect for the period (`investor.profitSharing.period.noSettings`)',
							},
						}),
					},
				)
				.post(
					'/profit-sharing/periods/:id/approve',
					async ({ params, erp, request }) => ok(await periods.approve(actorOf(erp, request), idOf(params))),
					{
						erp: CAN_APPROVE_PROFIT,
						detail: routeDoc({
							summary: 'Approve a draft period',
							description: `Freezes a \`draft\` period: when the payable amount is above 0 the accrual journal (Dr profit distribution / Cr profit share payable, dated today) is posted, and the lines become \`pending\` (to pay) or \`skipped\`. The approval of a period the caller calculated is audited as a self-approval. ${MONEY_LEDGERS}`,
							permission: CAN_APPROVE_PROFIT.permission,
							params: investorIdParamSchema,
							response: profitSharePeriodDetailSchema,
							errors: { 404: PERIOD_NOT_FOUND, 409: 'The period is not a draft (`investor.profitSharing.period.notDraft`)' },
						}),
					},
				)
				.post(
					'/profit-sharing/periods/:id/publish',
					async ({ params, erp, request }) => ok(await periods.publish(actorOf(erp, request), idOf(params))),
					{
						erp: CAN_APPROVE_PROFIT,
						detail: routeDoc({
							summary: 'Publish a period to the investor portal',
							description:
								'Makes an `approved` or `paid` period visible to the investors in their portal by setting its publication time. Idempotent: publishing a published period changes nothing.',
							permission: CAN_APPROVE_PROFIT.permission,
							params: investorIdParamSchema,
							response: profitSharePeriodDetailSchema,
							errors: { 404: PERIOD_NOT_FOUND, 409: 'The period is neither approved nor paid (`investor.profitSharing.period.notApproved`)' },
						}),
					},
				)
				.post(
					'/profit-sharing/periods/:id/cancel',
					async ({ params, body, erp, request }) =>
						ok(await periods.cancel(actorOf(erp, request), idOf(params), investorReasonSchema.parse(body).reason)),
					{
						erp: CAN_APPROVE_PROFIT,
						detail: routeDoc({
							summary: 'Cancel a profit-sharing period',
							description: `Cancels a draft or approved period, keeping the reason. The accrual journal of an approved period is reversed and the attached settlements are released for the period that will be calculated again. Refused when a line is already paid or a later period exists. ${MONEY_LEDGERS}`,
							permission: CAN_APPROVE_PROFIT.permission,
							params: investorIdParamSchema,
							body: investorReasonSchema,
							response: profitSharePeriodDetailSchema,
							errors: {
								404: PERIOD_NOT_FOUND,
								409: 'The period is already cancelled (`investor.profitSharing.period.cancelled`), a line of it is already paid (`investor.profitSharing.period.paidLine`), or a later period exists and must be cancelled first (`investor.profitSharing.period.laterPeriod`)',
							},
						}),
					},
				)
				/* ----------------------------------------------------------- lines */
				.get('/profit-sharing/lines', async ({ query }) => okPaginated(await periods.lines(lineListQuerySchema.parse(query))), {
					erp: CAN_READ_PROFIT,
					detail: routeDoc({
						summary: 'List profit-share lines',
						description:
							'One page of profit-share lines of the live periods, newest period first, each with its period. Filter by investor (the investor profit-share tab) or status.',
						permission: CAN_READ_PROFIT.permission,
						query: lineListQuerySchema,
						response: profitShareLineRowSchema,
						paginated: true,
					}),
				})
				.post(
					'/profit-sharing/lines/:id/pay',
					async ({ params, body, erp, request }) =>
						ok(await periods.payLine(actorOf(erp, request), idOf(params), investorPayoutSchema.parse(body))),
					{
						erp: CAN_PAY_PROFIT,
						detail: routeDoc({
							summary: 'Pay a profit-share line',
							description: `Finance pays one \`pending\` line of an \`approved\` period in full (its payable amount) through the payment ledger (a disbursement to the investor, allocation \`investor_profit_share\`); the line becomes \`paid\` and the period becomes \`paid\` once no line is pending. ${MONEY_LEDGERS}`,
							permission: CAN_PAY_PROFIT.permission,
							params: investorIdParamSchema,
							body: investorPayoutSchema,
							response: profitShareLineRowSchema,
							errors: {
								404: 'Profit-sharing line not found (`investor.profitSharing.notFound.line`)',
								409: 'The line is not pending or its period is not approved (`investor.profitSharing.line.notPayable`)',
							},
						}),
					},
				)
				/* ----------------------------------------------------- settlements */
				.get('/project-settlements/ready', async () => ok(await settlements.ready()), {
					erp: CAN_READ_SETTLEMENTS,
					detail: routeDoc({
						summary: 'List project funds ready to settle',
						description:
							'Active project funds whose project is closed and that have no live settlement yet, each with a preview: the project margin, the investor share of it, the principal received and the total to pay.',
						permission: CAN_READ_SETTLEMENTS.permission,
						response: profitShareReadySettlementSchema.array(),
					}),
				})
				.get(
					'/project-settlements',
					async ({ query }) => okPaginated(await settlements.list(settlementListQuerySchema.parse(query))),
					{
						erp: CAN_READ_SETTLEMENTS,
						detail: routeDoc({
							summary: 'List project-fund settlements',
							description:
								'One page of project-fund settlements with the agreement, investor and project labels. Filter by status or investor.',
							permission: CAN_READ_SETTLEMENTS.permission,
							query: settlementListQuerySchema,
							response: profitShareSettlementSchema,
							paginated: true,
						}),
					},
				)
				.post(
					'/project-settlements',
					async ({ body, erp, request, status }) =>
						status(201, created(await settlements.create(actorOf(erp, request), settlementCreateSchema.parse(body).agreementId))),
					{
						erp: CAN_CREATE_SETTLEMENTS,
						detail: routeDoc({
							summary: 'Draft a project-fund settlement',
							description:
								'Drafts the settlement of an active project fund whose project is closed: a snapshot of the contract value, project cost and margin, the investor share of the margin, and the principal received, whose sum is the total to pay. Nothing is accrued until the settlement is approved. A fund has one live settlement at a time.',
							permission: CAN_CREATE_SETTLEMENTS.permission,
							body: settlementCreateSchema,
							status: 201,
							response: profitShareSettlementSchema,
							successDescription: 'The draft settlement',
							errors: {
								404: 'Agreement not found (`investor.notFound.agreement`)',
								409: 'The agreement is not an active project fund (`investor.settlement.notActiveFund`), it already has a settlement (`investor.settlement.exists`), or its project is not closed yet (`investor.settlement.projectNotClosed`)',
								422: 'The project of the fund was not found (`investor.settlement.projectMissing`)',
							},
						}),
					},
				)
				.post(
					'/project-settlements/:id/approve',
					async ({ params, erp, request }) => ok(await settlements.approve(actorOf(erp, request), idOf(params))),
					{
						erp: CAN_APPROVE_SETTLEMENTS,
						detail: routeDoc({
							summary: 'Approve a project-fund settlement',
							description: `Approves a \`draft\` settlement: when the investor share is above 0 the accrual journal (Dr project fund share expense / Cr investor project fund, dated today) is posted. The approval of a settlement the caller drafted is audited as a self-approval. ${MONEY_LEDGERS}`,
							permission: CAN_APPROVE_SETTLEMENTS.permission,
							params: investorIdParamSchema,
							response: profitShareSettlementSchema,
							errors: {
								404: SETTLEMENT_NOT_FOUND,
								409: 'The settlement is not a draft (`investor.settlement.notDraft`), or its agreement is no longer active (`investor.settlement.notActiveFund`)',
							},
						}),
					},
				)
				.post(
					'/project-settlements/:id/cancel',
					async ({ params, body, erp, request }) =>
						ok(await settlements.cancel(actorOf(erp, request), idOf(params), investorReasonSchema.parse(body).reason)),
					{
						erp: CAN_APPROVE_SETTLEMENTS,
						detail: routeDoc({
							summary: 'Cancel a draft settlement',
							description: 'Cancels a settlement that is still a `draft`, keeping the reason. An approved settlement is paid, not cancelled.',
							permission: CAN_APPROVE_SETTLEMENTS.permission,
							params: investorIdParamSchema,
							body: investorReasonSchema,
							response: profitShareSettlementSchema,
							errors: { 404: SETTLEMENT_NOT_FOUND, 409: 'The settlement is not a draft (`investor.settlement.notDraft`)' },
						}),
					},
				)
				.post(
					'/project-settlements/:id/pay',
					async ({ params, body, erp, request }) =>
						ok(await settlements.pay(actorOf(erp, request), idOf(params), investorPayoutSchema.parse(body))),
					{
						erp: CAN_PAY_PROFIT,
						detail: routeDoc({
							summary: 'Pay a project-fund settlement',
							description: `Finance pays an \`approved\` settlement in full (principal + share) through the payment ledger (a disbursement to the investor, allocation \`project_fund_settlement\`). The settlement becomes \`paid\` and its project-fund agreement \`completed\`. ${MONEY_LEDGERS}`,
							permission: CAN_PAY_PROFIT.permission,
							params: investorIdParamSchema,
							body: investorPayoutSchema,
							response: profitShareSettlementSchema,
							errors: { 404: SETTLEMENT_NOT_FOUND, 409: 'The settlement is not approved (`investor.settlement.notApproved`)' },
						}),
					},
				)
				/* --------------------------------------------------------- reports */
				.get('/reports', async ({ query }) => okPaginated(await reports.list(reportListQuerySchema.parse(query))), {
					erp: CAN_READ_REPORTS,
					detail: routeDoc({
						summary: 'List yearly investor reports',
						description: 'One page of yearly investor reports (draft, published or withdrawn) with their figures. Filter by status.',
						permission: CAN_READ_REPORTS.permission,
						query: reportListQuerySchema,
						response: profitShareReportSchema,
						paginated: true,
					}),
				})
				.post(
					'/reports',
					async ({ body, erp, request, status }) =>
						status(201, created(await reports.create(actorOf(erp, request), reportCreateSchema.parse(body)))),
					{
						erp: CAN_CREATE_REPORTS,
						detail: routeDoc({
							summary: 'Create a yearly investor report',
							description:
								'Creates a `draft` report for a calendar year. The revenue and profit after tax are summed over the locked months of the year; `missingMonths` in the response lists the months that are not locked and were left out. `profitShared` is the payable amount of the approved or paid periods starting in the year. Nothing is visible to investors until it is published.',
							permission: CAN_CREATE_REPORTS.permission,
							body: reportCreateSchema,
							status: 201,
							response: profitShareReportViewSchema,
							successDescription: 'The draft report',
						}),
					},
				)
				.patch(
					'/reports/:id',
					async ({ params, body, erp, request }) =>
						ok(await reports.update(actorOf(erp, request), idOf(params), reportPatchSchema.parse(body))),
					{
						erp: CAN_CREATE_REPORTS,
						detail: routeDoc({
							summary: 'Edit a draft report',
							description:
								'Changes the title and/or summary of a `draft` report (at least one change is required); `refresh: true` recomputes the figures from the locked months, and `missingMonths` in the response then lists the months left out. The permission is `investor_report:create` because the catalog has no update permission.',
							permission: CAN_CREATE_REPORTS.permission,
							params: investorIdParamSchema,
							body: reportPatchSchema,
							response: profitShareReportViewSchema,
							errors: { 404: REPORT_NOT_FOUND, 409: 'The report is not a draft (`investor.report.notDraft`)' },
						}),
					},
				)
				.post(
					'/reports/:id/publish',
					async ({ params, erp, request }) => ok(await reports.publish(actorOf(erp, request), idOf(params))),
					{
						erp: CAN_PUBLISH_REPORTS,
						detail: routeDoc({
							summary: 'Publish a report to the investor portal',
							description:
								'Publishes a `draft` or `withdrawn` report: it becomes `published`, with the publisher and time recorded, and visible to investors in the portal.',
							permission: CAN_PUBLISH_REPORTS.permission,
							params: investorIdParamSchema,
							response: profitShareReportViewSchema,
							errors: { 404: REPORT_NOT_FOUND, 409: 'The report is already published (`investor.report.published`)' },
						}),
					},
				)
				.post(
					'/reports/:id/withdraw',
					async ({ params, erp, request }) => ok(await reports.withdraw(actorOf(erp, request), idOf(params))),
					{
						erp: CAN_PUBLISH_REPORTS,
						detail: routeDoc({
							summary: 'Withdraw a published report',
							description: 'Hides a `published` report from the investor portal by setting it to `withdrawn`. It can be published again.',
							permission: CAN_PUBLISH_REPORTS.permission,
							params: investorIdParamSchema,
							response: profitShareReportViewSchema,
							errors: { 404: REPORT_NOT_FOUND, 409: 'The report is not published (`investor.report.notPublished`)' },
						}),
					},
				)
		);
	}
}
