import type { ErpContext, PermissionRequirement } from '@authorization/elysia-auth';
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
} from '../contracts/profit-sharing.contract';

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
					detail: { description: 'Profit-sharing settings versions, the one in effect, and the date a new version would take effect per frequency' },
				})
				.post(
					'/profit-sharing/settings',
					async ({ body, erp, request, status }) =>
						status(201, created(await settings.create(actorOf(erp, request), profitSharingSettingsCreateSchema.parse(body)))),
					{
						erp: CAN_CALCULATE_PROFIT,
						detail: {
							description:
								'Saves a settings version effective from the next period boundary (replaces a pending version of that date)',
						},
					},
				)
				/* --------------------------------------------------------- periods */
				.get('/profit-sharing/periods', async ({ query }) => okPaginated(await periods.list(periodListQuerySchema.parse(query))), {
					erp: CAN_READ_PROFIT,
					detail: { description: 'Profit-sharing periods, newest first (paginated)' },
				})
				.get('/profit-sharing/periods/available', async ({ erp }) => ok(await periods.available(erp.organizationId)), {
					erp: CAN_READ_PROFIT,
					detail: { description: 'Periods still to calculate up to today, with the lock state of each month' },
				})
				.post(
					'/profit-sharing/periods',
					async ({ body, erp, request, status }) =>
						status(201, created(await periods.calculate(actorOf(erp, request), periodCreateSchema.parse(body).periodStart))),
					{
						erp: CAN_CALCULATE_PROFIT,
						detail: { description: 'Calculates the next period as a draft (every month must be locked)' },
					},
				)
				.get('/profit-sharing/periods/:id', async ({ params }) => ok(await periods.detail(idOf(params))), {
					erp: CAN_READ_PROFIT,
					detail: { description: 'One period with its breakdown, lines and the settlements it deducted' },
				})
				.post(
					'/profit-sharing/periods/:id/recalculate',
					async ({ params, erp, request }) => ok(await periods.recalculate(actorOf(erp, request), idOf(params))),
					{ erp: CAN_CALCULATE_PROFIT, detail: { description: 'Recalculates a draft period' } },
				)
				.post(
					'/profit-sharing/periods/:id/approve',
					async ({ params, erp, request }) => ok(await periods.approve(actorOf(erp, request), idOf(params))),
					{
						erp: CAN_APPROVE_PROFIT,
						detail: { description: 'Approves a draft: profit-share accrual journal, lines pending or skipped' },
					},
				)
				.post(
					'/profit-sharing/periods/:id/publish',
					async ({ params, erp, request }) => ok(await periods.publish(actorOf(erp, request), idOf(params))),
					{ erp: CAN_APPROVE_PROFIT, detail: { description: 'Shows an approved or paid period in the investor portal' } },
				)
				.post(
					'/profit-sharing/periods/:id/cancel',
					async ({ params, body, erp, request }) =>
						ok(await periods.cancel(actorOf(erp, request), idOf(params), investorReasonSchema.parse(body).reason)),
					{
						erp: CAN_APPROVE_PROFIT,
						detail: { description: 'Cancels a period with no paid line and no later period; reverses the accrual' },
					},
				)
				/* ----------------------------------------------------------- lines */
				.get('/profit-sharing/lines', async ({ query }) => okPaginated(await periods.lines(lineListQuerySchema.parse(query))), {
					erp: CAN_READ_PROFIT,
					detail: { description: 'Profit-share lines with their period, newest period first (filter by investor)' },
				})
				.post(
					'/profit-sharing/lines/:id/pay',
					async ({ params, body, erp, request }) =>
						ok(await periods.payLine(actorOf(erp, request), idOf(params), investorPayoutSchema.parse(body))),
					{
						erp: CAN_PAY_PROFIT,
						detail: { description: 'Pays a pending line through the payment ledger (allocation investor_profit_share)' },
					},
				)
				/* ----------------------------------------------------- settlements */
				.get('/project-settlements/ready', async () => ok(await settlements.ready()), {
					erp: CAN_READ_SETTLEMENTS,
					detail: { description: 'Active project funds whose project is closed and not settled yet, with a margin preview' },
				})
				.get(
					'/project-settlements',
					async ({ query }) => okPaginated(await settlements.list(settlementListQuerySchema.parse(query))),
					{ erp: CAN_READ_SETTLEMENTS, detail: { description: 'Project-fund settlements (paginated)' } },
				)
				.post(
					'/project-settlements',
					async ({ body, erp, request, status }) =>
						status(201, created(await settlements.create(actorOf(erp, request), settlementCreateSchema.parse(body).agreementId))),
					{
						erp: CAN_CREATE_SETTLEMENTS,
						detail: { description: 'Drafts the settlement of a project fund (snapshot of margin and principal)' },
					},
				)
				.post(
					'/project-settlements/:id/approve',
					async ({ params, erp, request }) => ok(await settlements.approve(actorOf(erp, request), idOf(params))),
					{
						erp: CAN_APPROVE_SETTLEMENTS,
						detail: { description: 'Approves a draft settlement: project-share accrual journal (none when the share is 0)' },
					},
				)
				.post(
					'/project-settlements/:id/cancel',
					async ({ params, body, erp, request }) =>
						ok(await settlements.cancel(actorOf(erp, request), idOf(params), investorReasonSchema.parse(body).reason)),
					{ erp: CAN_APPROVE_SETTLEMENTS, detail: { description: 'Cancels a draft settlement with a reason' } },
				)
				.post(
					'/project-settlements/:id/pay',
					async ({ params, body, erp, request }) =>
						ok(await settlements.pay(actorOf(erp, request), idOf(params), investorPayoutSchema.parse(body))),
					{
						erp: CAN_PAY_PROFIT,
						detail: {
							description: 'Pays principal + share of an approved settlement (allocation project_fund_settlement); the agreement completes',
						},
					},
				)
				/* --------------------------------------------------------- reports */
				.get('/reports', async ({ query }) => okPaginated(await reports.list(reportListQuerySchema.parse(query))), {
					erp: CAN_READ_REPORTS,
					detail: { description: 'Yearly investor reports (paginated)' },
				})
				.post(
					'/reports',
					async ({ body, erp, request, status }) =>
						status(201, created(await reports.create(actorOf(erp, request), reportCreateSchema.parse(body)))),
					{
						erp: CAN_CREATE_REPORTS,
						detail: { description: 'Creates a draft yearly report from the locked months of the year (missingMonths lists the others)' },
					},
				)
				.patch(
					'/reports/:id',
					async ({ params, body, erp, request }) =>
						ok(await reports.update(actorOf(erp, request), idOf(params), reportPatchSchema.parse(body))),
					{
						erp: CAN_CREATE_REPORTS,
						detail: { description: 'Edits a draft report (title, summary); refresh recomputes the figures' },
					},
				)
				.post(
					'/reports/:id/publish',
					async ({ params, erp, request }) => ok(await reports.publish(actorOf(erp, request), idOf(params))),
					{ erp: CAN_PUBLISH_REPORTS, detail: { description: 'Publishes a report to the investor portal' } },
				)
				.post(
					'/reports/:id/withdraw',
					async ({ params, erp, request }) => ok(await reports.withdraw(actorOf(erp, request), idOf(params))),
					{ erp: CAN_PUBLISH_REPORTS, detail: { description: 'Withdraws a published report from the portal' } },
				)
		);
	}
}
