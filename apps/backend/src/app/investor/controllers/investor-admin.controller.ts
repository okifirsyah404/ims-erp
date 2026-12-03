import type { ErpContext, PermissionRequirement } from '@authorization/elysia-auth';
import { type AssertDoc, type DocFits, routeDoc } from '@http/openapi';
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
	type TAgreementView,
	type TFundTransactionView,
	type TInstallmentPayable,
	type TInstallmentView,
	type TInvestorDetail,
	type TInvestorInvitationView,
	type TInvestorListItem,
	type TInvestorPayables,
	type TInvestorSummary,
} from '../contracts/investor.contract';
import {
	investorAgreementSchema,
	investorDetailSchema,
	investorFundSchema,
	investorInstallmentPayableSchema,
	investorInstallmentSchema,
	investorInvitationSchema,
	investorLoanScheduleRowSchema,
	investorPayablesSchema,
	investorRecordSchema,
	investorSummarySchema,
} from '../contracts/investor-admin-response.contract';
import type { TLoanScheduleRow } from '../utils/loan-schedule';
import { z } from 'zod';

/** `/docs` must match what the investor services return. */
export type TInvestorAdminDocs = [
	AssertDoc<DocFits<TInvestorListItem, typeof investorRecordSchema>>,
	AssertDoc<DocFits<TInvestorDetail, typeof investorDetailSchema>>,
	AssertDoc<DocFits<TInvestorInvitationView, typeof investorInvitationSchema>>,
	AssertDoc<DocFits<TInvestorSummary, typeof investorSummarySchema>>,
	AssertDoc<DocFits<TAgreementView, typeof investorAgreementSchema>>,
	AssertDoc<DocFits<TLoanScheduleRow, typeof investorLoanScheduleRowSchema>>,
	AssertDoc<DocFits<TInstallmentView, typeof investorInstallmentSchema>>,
	AssertDoc<DocFits<TInstallmentPayable, typeof investorInstallmentPayableSchema>>,
	AssertDoc<DocFits<TFundTransactionView, typeof investorFundSchema>>,
	AssertDoc<DocFits<TInvestorPayables, typeof investorPayablesSchema>>,
];

const INVESTOR_NOT_FOUND = 'Investor not found (`investor.notFound.investor`)';
const AGREEMENT_NOT_FOUND = 'Agreement not found (`investor.notFound.agreement`)';
const FUND_NOT_FOUND = 'Fund transaction not found (`investor.notFound.fund`)';
const INVESTOR_INACTIVE = 'The investor is inactive; reactivate it first (`investor.state.inactive`)';
const MONEY_LEDGERS = 'A refusal of the finance or payment ledger (cash/bank account, posting rules, locked period) passes through with its own status and translation key.';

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
					detail: routeDoc({
						summary: 'List investors',
						description:
							'One page of investors, newest first, each with its portal status (`none`, `invited`, `active`) and money positions: capital balance, loan outstanding and active project funds. Investors are company-wide.',
						permission: CAN_READ_INVESTOR.permission,
						query: investorListQuerySchema,
						response: investorRecordSchema,
						paginated: true,
					}),
				})
				.get('/summary', async () => ok(await investors.summary()), {
					erp: CAN_READ_INVESTOR,
					detail: routeDoc({
						summary: 'Get the investor dashboard totals',
						description:
							'Owner dashboard totals: capital of every investor, loan principal outstanding, active project funds, requests waiting for the owner, and installments due in the next 7 days or already overdue.',
						permission: CAN_READ_INVESTOR.permission,
						response: investorSummarySchema,
					}),
				})
				.post(
					'',
					async ({ body, erp, request, status }) =>
						status(201, created(await investors.create(actorOf(erp, request), investorCreateSchema.parse(body)))),
					{
						erp: CAN_CREATE_INVESTOR,
						detail: routeDoc({
							summary: 'Register an investor',
							description: `Registers an investor together with its active capital agreement and the initial capital, in one transaction: the capital is recorded as a received deposit (\`initial\`) with its cash/bank movement and journal. With \`sendInvitation\` the portal invitation is sent afterwards; if the invitation cannot be sent the investor is still registered and the invitation can be sent again from the investor. ${MONEY_LEDGERS}`,
							permission: CAN_CREATE_INVESTOR.permission,
							body: investorCreateSchema,
							status: 201,
							response: investorDetailSchema,
							successDescription: 'The registered investor',
							errors: { 409: 'Another investor already uses this email (`investor.emailTaken`)' },
						}),
					},
				)
				/* -------------------------------------------------------- payables */
				.get('/payables', async () => ok(await funds.payables()), {
					erp: CAN_READ_FUNDS,
					detail: routeDoc({
						summary: 'List what Finance has to pay investors',
						description:
							'Four lists for Finance: approved capital withdrawals waiting for payment (oldest first), scheduled loan installments due within 30 days or already overdue, pending lines of approved profit-sharing periods, and approved project-fund settlements. Pay each with its own pay route.',
						permission: CAN_READ_FUNDS.permission,
						response: investorPayablesSchema,
					}),
				})
				/* ------------------------------------------------------ agreements */
				.get('/agreements', async ({ query }) => okPaginated(await agreements.list(agreementListQuerySchema.parse(query))), {
					erp: CAN_READ_AGREEMENTS,
					detail: routeDoc({
						summary: 'List investor agreements',
						description:
							'One page of agreements (capital, loans, project funds), each with the investor and project labels, the amount received so far and, for loans, the principal still outstanding.',
						permission: CAN_READ_AGREEMENTS.permission,
						query: agreementListQuerySchema,
						response: investorAgreementSchema,
						paginated: true,
					}),
				})
				.post(
					'/agreements/preview-schedule',
					async ({ body }) => ok(agreements.previewSchedule(loanSchedulePreviewSchema.parse(body))),
					{
						erp: CAN_CREATE_AGREEMENTS,
						detail: routeDoc({
							summary: 'Preview the installments of a loan',
							description:
								'Computes the flat monthly installment schedule of loan terms without saving anything: the principal is split evenly, the return follows the return type (yearly rate or fixed amount), and due dates fall monthly on the same day of month from the first due date. Use it before drafting a loan agreement.',
							permission: CAN_CREATE_AGREEMENTS.permission,
							body: loanSchedulePreviewSchema,
							response: investorLoanScheduleRowSchema.array(),
							errors: { 422: 'The terms cannot form an installment schedule (`investor.agreement.schedule`)' },
						}),
					},
				)
				.post(
					'/agreements',
					async ({ body, erp, request, status }) =>
						status(201, created(await agreements.create(actorOf(erp, request), agreementCreateSchema.parse(body)))),
					{
						erp: CAN_CREATE_AGREEMENTS,
						detail: routeDoc({
							summary: 'Draft a loan or project fund agreement',
							description:
								'Creates an agreement in status `draft` for an active investor, either a `loan` (flat installment terms, validated by building the schedule) or a `project_fund` (an existing project, the committed amount and the investor share of the project margin). No money moves yet: activate the agreement when the money is received. A capital agreement cannot be created here; it is created with the investor.',
							permission: CAN_CREATE_AGREEMENTS.permission,
							body: agreementCreateSchema,
							status: 201,
							response: investorAgreementSchema,
							successDescription: 'The draft agreement',
							errors: {
								404: INVESTOR_NOT_FOUND,
								409: INVESTOR_INACTIVE,
								422: 'The loan terms cannot form an installment schedule (`investor.agreement.schedule`), or the project of a project fund was not found (`investor.agreement.project`)',
							},
						}),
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
						detail: routeDoc({
							summary: 'Activate a draft agreement on receipt of the money',
							description: `Records the money received for a draft loan (its principal) or project fund (its committed amount) in one transaction: a received fund transaction, the cash/bank movement with its journal, the agreement becomes \`active\`, and a loan also gets its installments. The audit entry marks it as a self-approval. A capital agreement cannot be activated. ${MONEY_LEDGERS}`,
							permission: CAN_APPROVE_AGREEMENTS.permission,
							params: investorIdParamSchema,
							body: agreementActivateSchema,
							response: investorAgreementSchema,
							errors: {
								404: `${AGREEMENT_NOT_FOUND}, or its investor was not found (\`investor.notFound.investor\`)`,
								409: 'The agreement is not a draft (`investor.agreement.notDraft`), or the investor is inactive (`investor.state.inactive`)',
								422: 'The agreement is a capital agreement (`investor.agreement.kind`)',
							},
						}),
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
						detail: routeDoc({
							summary: 'Cancel a draft agreement',
							description:
								'Cancels an agreement that is still a `draft` (no money moved yet), keeping the reason. An active agreement cannot be cancelled here.',
							permission: CAN_APPROVE_AGREEMENTS.permission,
							params: investorIdParamSchema,
							body: investorReasonSchema,
							response: investorAgreementSchema,
							errors: { 404: AGREEMENT_NOT_FOUND, 409: 'The agreement is not a draft (`investor.agreement.notDraft`)' },
						}),
					},
				)
				.get(
					'/agreements/:id/installments',
					async ({ params }) => ok(await agreements.installmentsOf(investorIdParamSchema.parse(params).id)),
					{
						erp: CAN_READ_AGREEMENTS,
						detail: routeDoc({
							summary: 'List the installments of an agreement',
							description:
								'The installments of a loan agreement, each with the derived `overdue` flag (scheduled and past its due date; never stored). An agreement without installments (a draft loan, a capital or a project fund) returns an empty list.',
							permission: CAN_READ_AGREEMENTS.permission,
							params: investorIdParamSchema,
							response: investorInstallmentSchema.array(),
							errors: { 404: AGREEMENT_NOT_FOUND },
						}),
					},
				)
				/* ----------------------------------------------------------- funds */
				.get('/funds', async ({ query }) => okPaginated(await funds.list(fundListQuerySchema.parse(query))), {
					erp: CAN_READ_FUNDS,
					detail: routeDoc({
						summary: 'List investor deposits and withdrawals',
						description:
							'One page of fund transactions (capital, loan and project fund deposits, and capital withdrawals), each with the investor and agreement labels. Filter by investor, status, direction or source.',
						permission: CAN_READ_FUNDS.permission,
						query: fundListQuerySchema,
						response: investorFundSchema,
						paginated: true,
					}),
				})
				.post(
					'/funds',
					async ({ body, erp, request, status }) =>
						status(201, created(await funds.createOwnerEntry(actorOf(erp, request), fundCreateSchema.parse(body)))),
					{
						erp: CAN_ENTER_FUNDS,
						detail: routeDoc({
							summary: 'Record a capital deposit or withdrawal',
							description: `Owner entry on the capital agreement of an active investor. \`direction: in\` is a deposit received at once: fund transaction \`received\`, cash/bank movement and journal. \`direction: out\` is a withdrawal approved at once (\`approved\`); it waits for Finance to pay it, and it may not exceed the capital still available (capital balance minus pending withdrawals). The investor is notified of the decision. ${MONEY_LEDGERS}`,
							permission: CAN_ENTER_FUNDS.permission,
							body: fundCreateSchema,
							status: 201,
							response: investorFundSchema,
							successDescription: 'The recorded fund transaction',
							errors: {
								404: INVESTOR_NOT_FOUND,
								409: 'The investor is inactive (`investor.state.inactive`), or has no active capital agreement (`investor.state.capitalMissing`)',
								422: 'A withdrawal is larger than the capital available (`investor.fund.exceedsAvailable`; `values.available` is the limit)',
							},
						}),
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
						detail: routeDoc({
							summary: 'Approve a deposit or withdrawal request',
							description: `Decides a \`submitted\` request. A deposit becomes \`received\`: the body must give the date the money arrived and the cash/bank account it landed in, and the cash movement with its journal is posted. A withdrawal becomes \`approved\` after the available capital is checked again (the body may be left out). The investor is notified. Approving a request the caller entered is allowed and audited as a self-approval. ${MONEY_LEDGERS}`,
							permission: CAN_DECIDE_FUNDS.permission,
							params: investorIdParamSchema,
							body: fundApproveSchema,
							bodyOptional: true,
							response: investorFundSchema,
							errors: {
								404: `${FUND_NOT_FOUND}, or its investor or agreement was not found`,
								409: 'The request is no longer waiting for approval (`investor.fund.state`), or the investor is inactive (`investor.state.inactive`)',
								422: 'A deposit lacks the date or the cash/bank account (`investor.fund.receiptRequired`), or a withdrawal is larger than the capital available (`investor.fund.exceedsAvailable`)',
							},
						}),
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
						detail: routeDoc({
							summary: 'Reject a deposit or withdrawal request',
							description:
								'Rejects a `submitted` request, or a withdrawal that is `approved` and not paid yet, keeping the reason (at least 3 characters). The investor is notified with the reason.',
							permission: CAN_DECIDE_FUNDS.permission,
							params: investorIdParamSchema,
							body: investorReasonSchema,
							response: investorFundSchema,
							errors: {
								404: `${FUND_NOT_FOUND}, or its investor was not found`,
								409: 'The request is neither submitted nor an approved withdrawal (`investor.fund.state`)',
							},
						}),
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
						detail: routeDoc({
							summary: 'Pay an approved withdrawal',
							description: `Finance pays an approved capital withdrawal in full through the payment ledger (a disbursement to the investor, allocation \`investor_withdrawal\`), recording who paid it. The withdrawal becomes \`paid\` and counts as left from the payment date (the effective date); the investor is notified. ${MONEY_LEDGERS}`,
							permission: CAN_PAY_FUNDS.permission,
							params: investorIdParamSchema,
							body: investorPayoutSchema,
							response: investorFundSchema,
							errors: {
								404: FUND_NOT_FOUND,
								409: 'The transaction is not an approved withdrawal (`investor.fund.notWithdrawal`)',
							},
						}),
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
						detail: routeDoc({
							summary: 'Pay a loan installment',
							description: `Pays one scheduled installment of an active loan in full (principal + return). When the installment has a return part, its accrual journal is posted first; then the payment is made through the payment ledger (allocation \`investor_installment\`); the installment becomes \`paid\` and paying the last one completes the loan. ${MONEY_LEDGERS}`,
							permission: CAN_PAY_FUNDS.permission,
							params: investorIdParamSchema,
							body: investorPayoutSchema,
							response: investorInstallmentSchema,
							errors: {
								404: 'Loan installment not found (`investor.notFound.installment`)',
								409: 'The installment is not waiting to be paid (`investor.installment.notPayable`), or its agreement is not an active loan (`investor.agreement.notActiveLoan`)',
							},
						}),
					},
				)
				/* --------------------------------------------------- one investor */
				.get('/:id', async ({ params }) => ok(await investors.detail(investorIdParamSchema.parse(params).id)), {
					erp: CAN_READ_INVESTOR,
					detail: routeDoc({
						summary: 'Get an investor',
						description:
							'One investor with the full profile (tax id, address, bank details, notes), money positions, the capital still available to withdraw, the id of its capital agreement and its portal invitation.',
						permission: CAN_READ_INVESTOR.permission,
						params: investorIdParamSchema,
						response: investorDetailSchema,
						errors: { 404: INVESTOR_NOT_FOUND },
					}),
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
						detail: routeDoc({
							summary: 'Edit an investor',
							description:
								'Changes the profile fields that are sent (at least one is required). The email can change only while the investor has no portal login; a pending invitation, which went to the old address, is cancelled. The change is audited with the before and after values.',
							permission: CAN_UPDATE_INVESTOR.permission,
							params: investorIdParamSchema,
							body: investorUpdateSchema,
							response: investorDetailSchema,
							errors: {
								404: INVESTOR_NOT_FOUND,
								409: 'The new email already belongs to another investor (`investor.emailTaken`), or the investor already has a portal login so the email is locked (`investor.state.emailLocked`)',
							},
						}),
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
						detail: routeDoc({
							summary: 'Deactivate an investor',
							description:
								'Sets the investor `inactive`, keeping the reason in the audit log. Refused while the investor still has capital or an active loan or project fund. Afterwards the investor sessions in the portal are revoked and a pending invitation is cancelled.',
							permission: CAN_ARCHIVE_INVESTOR.permission,
							params: investorIdParamSchema,
							body: investorReasonSchema,
							response: investorDetailSchema,
							errors: {
								404: INVESTOR_NOT_FOUND,
								409: 'The investor is already inactive (`investor.state.alreadyInactive`), still has capital (`investor.state.capitalBalance`), or still has an active loan or project fund (`investor.state.activeAgreements`)',
							},
						}),
					},
				)
				.post(
					'/:id/activate',
					async ({ params, erp, request }) =>
						ok(await investors.activate(actorOf(erp, request), investorIdParamSchema.parse(params).id)),
					{
						erp: CAN_ARCHIVE_INVESTOR,
						detail: routeDoc({
							summary: 'Reactivate an investor',
							description:
								'Sets an `inactive` investor `active` again and records the change in the audit log. Deactivation had cancelled a pending invitation; send a new one if the investor needs it.',
							permission: CAN_ARCHIVE_INVESTOR.permission,
							params: investorIdParamSchema,
							response: investorDetailSchema,
							errors: { 404: INVESTOR_NOT_FOUND, 409: 'The investor is already active (`investor.state.alreadyActive`)' },
						}),
					},
				)
				.post(
					'/:id/invitation',
					async ({ params, erp, request }) =>
						ok(await invitations.send(actorOf(erp, request), investorIdParamSchema.parse(params).id)),
					{
						erp: CAN_UPDATE_INVESTOR,
						detail: routeDoc({
							summary: 'Send the portal invitation',
							description:
								'Sends the investor portal invitation (a link to the investor web app) to the investor email, or renews the pending one. Only an active investor without a portal login can be invited. The send is audited.',
							permission: CAN_UPDATE_INVESTOR.permission,
							params: investorIdParamSchema,
							response: investorInvitationSchema,
							errors: {
								404: INVESTOR_NOT_FOUND,
								409: 'The investor is inactive (`investor.state.inactive`), or already has a portal login (`investor.invitation.claimed`)',
							},
						}),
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
						detail: routeDoc({
							summary: 'Cancel the portal invitation',
							description: 'Cancels the pending portal invitation of the investor; the invitation link stops working. `data` is `null`.',
							permission: CAN_UPDATE_INVESTOR.permission,
							params: investorIdParamSchema,
							response: z.null(),
							errors: {
								404: `${INVESTOR_NOT_FOUND}; or the investor has no pending invitation (\`investor.invitation.none\`)`,
							},
						}),
					},
				)
		);
	}
}
