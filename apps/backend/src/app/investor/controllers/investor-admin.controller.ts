import type { ErpContext, PermissionRequirement } from '@authorization/elysia-auth';
import { domainPlugin } from '@http/plugin';
import { created, ok, okPaginated } from '@http/response';
import { container } from 'tsyringe';
import {
	INVESTOR_AGREEMENT_SERVICE_TOKEN,
	INVESTOR_FUND_SERVICE_TOKEN,
	INVESTOR_INVITATION_SERVICE_TOKEN,
	INVESTOR_PAYMENT_SERVICE_TOKEN,
	INVESTOR_SERVICE_TOKEN,
} from '../constants/di';
import type { TInvestorActor } from '../contracts/investor-actor';
import {
	agreementActivateSchema,
	agreementCreateSchema,
	agreementListQuerySchema,
	fundApproveSchema,
	fundCreateSchema,
	fundListQuerySchema,
	investorCreateSchema,
	investorIdParamSchema,
	investorListQuerySchema,
	investorPayoutSchema,
	investorReasonSchema,
	investorUpdateSchema,
	loanSchedulePreviewSchema,
} from '../contracts/investor.contract';

/*
 * `erp` guard options, one per permission. Top-level constants so
 * `docs/architecture/gen-role-permission.ts` resolves them statically.
 */
const CAN_READ_INVESTOR = { permission: ['investor:read'] } as const;
const CAN_CREATE_INVESTOR = { permission: ['investor:create'] } as const;
const CAN_UPDATE_INVESTOR = { permission: ['investor:update'] } as const;
const CAN_ARCHIVE_INVESTOR = { permission: ['investor:archive'] } as const;
const CAN_READ_AGREEMENTS = { permission: ['capital_commitment:read'] } as const;
const CAN_CREATE_AGREEMENTS = { permission: ['capital_commitment:create'] } as const;
const CAN_APPROVE_AGREEMENTS = { permission: ['capital_commitment:approve'] } as const;
const CAN_READ_FUNDS = { permission: ['capital_deposit:read'] } as const;
const CAN_ENTER_FUNDS = { permission: ['capital_deposit:create'] } as const;
const CAN_DECIDE_FUNDS = { permission: ['capital_deposit:verify'] } as const;
const CAN_PAY_FUNDS = { permission: ['capital_deposit:post'] } as const;

/**
 * Permission of every admin investor route (ERP-0254, part B1), as the
 * routes below declare them. The owner holds them all; Finance reads and pays
 * (`investor:read`, `capital_deposit:read|post`, `capital_commitment:read`).
 * Exported for the route authorization tests.
 */
export const INVESTOR_ADMIN_ROUTE_PERMISSIONS = {
	'GET /investors': 'investor:read',
	'GET /investors/summary': 'investor:read',
	'POST /investors': 'investor:create',
	'GET /investors/payables': 'capital_deposit:read',
	'GET /investors/agreements': 'capital_commitment:read',
	'POST /investors/agreements/preview-schedule': 'capital_commitment:create',
	'POST /investors/agreements': 'capital_commitment:create',
	'POST /investors/agreements/:id/activate': 'capital_commitment:approve',
	'POST /investors/agreements/:id/cancel': 'capital_commitment:approve',
	'GET /investors/agreements/:id/installments': 'capital_commitment:read',
	'GET /investors/funds': 'capital_deposit:read',
	'POST /investors/funds': 'capital_deposit:create',
	'POST /investors/funds/:id/approve': 'capital_deposit:verify',
	'POST /investors/funds/:id/reject': 'capital_deposit:verify',
	'POST /investors/funds/:id/pay': 'capital_deposit:post',
	'POST /investors/installments/:id/pay': 'capital_deposit:post',
	'GET /investors/:id': 'investor:read',
	'PATCH /investors/:id': 'investor:update',
	'POST /investors/:id/deactivate': 'investor:archive',
	'POST /investors/:id/activate': 'investor:archive',
	'POST /investors/:id/invitation': 'investor:update',
	'DELETE /investors/:id/invitation': 'investor:update',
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

/**
 * Admin investor surface (`/investors`, ERP-0254 part B1): investors,
 * agreements, fund transactions and Finance's payouts.
 *
 * @remarks
 * HTTP only: parse, envelope, status. Guard `erp+session`, one permission per
 * route ({@link INVESTOR_ADMIN_ROUTE_PERMISSIONS}). Static paths are declared
 * before `/:id`. Profit sharing (`/investors/profit-sharing`, B2) and the
 * portal (`/investors/portal/v1`, B3) are separate controllers.
 */
export class InvestorAdminController {
	static plugin() {
		const investors = container.resolve(INVESTOR_SERVICE_TOKEN);
		const agreements = container.resolve(INVESTOR_AGREEMENT_SERVICE_TOKEN);
		const funds = container.resolve(INVESTOR_FUND_SERVICE_TOKEN);
		const payouts = container.resolve(INVESTOR_PAYMENT_SERVICE_TOKEN);
		const invitations = container.resolve(INVESTOR_INVITATION_SERVICE_TOKEN);

		return (
			domainPlugin({ name: 'investor-admin', prefix: '/investors', tags: ['Investor'], guards: 'erp+session' })
				/* ------------------------------------------------------ investors */
				.get('', async ({ query }) => okPaginated(await investors.list(investorListQuerySchema.parse(query))), {
					erp: CAN_READ_INVESTOR,
					detail: { description: 'Investors with portal status and money positions (paginated)' },
				})
				.get('/summary', async () => ok(await investors.summary()), {
					erp: CAN_READ_INVESTOR,
					detail: { description: 'Owner dashboard totals: capital, loans, project funds, pending requests, installments due' },
				})
				.post(
					'',
					async ({ body, erp, request, status }) =>
						status(201, created(await investors.create(actorOf(erp, request), investorCreateSchema.parse(body)))),
					{
						erp: CAN_CREATE_INVESTOR,
						detail: {
							description:
								'Registers an investor with its capital agreement and initial capital (cash movement + journal) in one transaction; optionally sends the portal invitation',
						},
					},
				)
				/* -------------------------------------------------------- payables */
				.get('/payables', async () => ok(await funds.payables()), {
					erp: CAN_READ_FUNDS,
					detail: { description: 'What Finance has to pay: approved withdrawals and installments due within 30 days or overdue' },
				})
				/* ------------------------------------------------------ agreements */
				.get('/agreements', async ({ query }) => okPaginated(await agreements.list(agreementListQuerySchema.parse(query))), {
					erp: CAN_READ_AGREEMENTS,
					detail: { description: 'Investor agreements (capital, loans, project funds) with received and outstanding amounts' },
				})
				.post(
					'/agreements/preview-schedule',
					async ({ body }) => ok(agreements.previewSchedule(loanSchedulePreviewSchema.parse(body))),
					{
						erp: CAN_CREATE_AGREEMENTS,
						detail: { description: 'Flat installment schedule of loan terms (nothing is saved)' },
					},
				)
				.post(
					'/agreements',
					async ({ body, erp, request, status }) =>
						status(201, created(await agreements.create(actorOf(erp, request), agreementCreateSchema.parse(body)))),
					{
						erp: CAN_CREATE_AGREEMENTS,
						detail: { description: 'Drafts a loan or a project fund agreement' },
					},
				)
				.post(
					'/agreements/:id/activate',
					async ({ params, body, erp, request }) =>
						ok(
							await agreements.activate(
								actorOf(erp, request),
								investorIdParamSchema.parse(params).id,
								agreementActivateSchema.parse(body),
							),
						),
					{
						erp: CAN_APPROVE_AGREEMENTS,
						detail: {
							description:
								'Money received for a draft loan or project fund: fund row, cash movement and journal; a loan also gets its installments',
						},
					},
				)
				.post(
					'/agreements/:id/cancel',
					async ({ params, body, erp, request }) =>
						ok(
							await agreements.cancel(
								actorOf(erp, request),
								investorIdParamSchema.parse(params).id,
								investorReasonSchema.parse(body).reason,
							),
						),
					{
						erp: CAN_APPROVE_AGREEMENTS,
						detail: { description: 'Cancels a draft agreement with a reason' },
					},
				)
				.get(
					'/agreements/:id/installments',
					async ({ params }) => ok(await agreements.installmentsOf(investorIdParamSchema.parse(params).id)),
					{
						erp: CAN_READ_AGREEMENTS,
						detail: { description: 'Installments of a loan with the derived overdue flag' },
					},
				)
				/* ----------------------------------------------------------- funds */
				.get('/funds', async ({ query }) => okPaginated(await funds.list(fundListQuerySchema.parse(query))), {
					erp: CAN_READ_FUNDS,
					detail: { description: 'Investor deposits and withdrawals (paginated)' },
				})
				.post(
					'/funds',
					async ({ body, erp, request, status }) =>
						status(201, created(await funds.createOwnerEntry(actorOf(erp, request), fundCreateSchema.parse(body)))),
					{
						erp: CAN_ENTER_FUNDS,
						detail: {
							description:
								'Owner entry: a capital deposit received at once (with its journal) or a withdrawal approved at once (waits for Finance)',
						},
					},
				)
				.post(
					'/funds/:id/approve',
					async ({ params, body, erp, request }) =>
						ok(
							await funds.approve(actorOf(erp, request), investorIdParamSchema.parse(params).id, fundApproveSchema.parse(body ?? {})),
						),
					{
						erp: CAN_DECIDE_FUNDS,
						detail: { description: 'Approves a request: a deposit is received with its journal; a withdrawal is approved' },
					},
				)
				.post(
					'/funds/:id/reject',
					async ({ params, body, erp, request }) =>
						ok(
							await funds.reject(
								actorOf(erp, request),
								investorIdParamSchema.parse(params).id,
								investorReasonSchema.parse(body).reason,
							),
						),
					{
						erp: CAN_DECIDE_FUNDS,
						detail: { description: 'Rejects a request with a reason (at least 3 characters)' },
					},
				)
				.post(
					'/funds/:id/pay',
					async ({ params, body, erp, request }) =>
						ok(
							await payouts.payWithdrawal(
								actorOf(erp, request),
								investorIdParamSchema.parse(params).id,
								investorPayoutSchema.parse(body),
							),
						),
					{
						erp: CAN_PAY_FUNDS,
						detail: { description: 'Pays an approved withdrawal through the payment ledger (allocation investor_withdrawal)' },
					},
				)
				/* ---------------------------------------------------- installments */
				.post(
					'/installments/:id/pay',
					async ({ params, body, erp, request }) =>
						ok(
							await payouts.payInstallment(
								actorOf(erp, request),
								investorIdParamSchema.parse(params).id,
								investorPayoutSchema.parse(body),
							),
						),
					{
						erp: CAN_PAY_FUNDS,
						detail: {
							description:
								'Pays a loan installment: return accrual journal, then the payment of the whole installment (allocation investor_installment)',
						},
					},
				)
				/* --------------------------------------------------- one investor */
				.get('/:id', async ({ params }) => ok(await investors.detail(investorIdParamSchema.parse(params).id)), {
					erp: CAN_READ_INVESTOR,
					detail: { description: 'One investor with money positions, capital agreement and portal invitation' },
				})
				.patch(
					'/:id',
					async ({ params, body, erp, request }) =>
						ok(
							await investors.update(
								actorOf(erp, request),
								investorIdParamSchema.parse(params).id,
								investorUpdateSchema.parse(body),
							),
						),
					{
						erp: CAN_UPDATE_INVESTOR,
						detail: { description: 'Edits the investor profile (the email only while there is no portal login)' },
					},
				)
				.post(
					'/:id/deactivate',
					async ({ params, body, erp, request }) =>
						ok(
							await investors.deactivate(
								actorOf(erp, request),
								investorIdParamSchema.parse(params).id,
								investorReasonSchema.parse(body).reason,
							),
						),
					{
						erp: CAN_ARCHIVE_INVESTOR,
						detail: {
							description:
								'Deactivates an investor without capital or active loans/project funds; revokes portal sessions and trusted devices',
						},
					},
				)
				.post(
					'/:id/activate',
					async ({ params, erp, request }) =>
						ok(await investors.activate(actorOf(erp, request), investorIdParamSchema.parse(params).id)),
					{
						erp: CAN_ARCHIVE_INVESTOR,
						detail: { description: 'Reactivates an inactive investor' },
					},
				)
				.post(
					'/:id/invitation',
					async ({ params, erp, request }) =>
						ok(await invitations.send(actorOf(erp, request), investorIdParamSchema.parse(params).id)),
					{
						erp: CAN_UPDATE_INVESTOR,
						detail: { description: 'Sends or renews the investor portal invitation (link to the investor web app)' },
					},
				)
				.delete(
					'/:id/invitation',
					async ({ params, erp, request }) => {
						await invitations.cancel(actorOf(erp, request), investorIdParamSchema.parse(params).id);
						return ok(null);
					},
					{
						erp: CAN_UPDATE_INVESTOR,
						detail: { description: 'Cancels the pending investor portal invitation' },
					},
				)
		);
	}
}
