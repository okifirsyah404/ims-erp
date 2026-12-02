import type { EmployeePortalContext } from '@authorization/employee-portal-guard';
import { type AssertDoc, type DocFits, routeDoc } from '@http/openapi';
import { domainPlugin } from '@http/plugin';
import { created, ok, okPaginated } from '@http/response';
import { container } from 'tsyringe';
import { z } from 'zod';
import { EMPLOYEE_ADVANCE_SERVICE_TOKEN, EXPENSE_CLAIM_SERVICE_TOKEN, TRAVEL_SETTING_SERVICE_TOKEN } from '../constants/di';
import { ownAdvanceListQuerySchema, ownAdvanceRequestSchema } from '../contracts/employee-advance.contract';
import {
	advanceRecordSchema,
	advanceSettlementDetailSchema,
	advanceSettlementSchema,
} from '../contracts/employee-advance-response.contract';
import { travelLimitsViewSchema } from '../contracts/employee-portal-finance-response.contract';
import { expenseClaimDetailSchema, expenseClaimSchema } from '../contracts/expense-response.contract';
import { ownClaimSchema, ownDocumentListQuerySchema, ownSettlementSchema, type TTravelSettingsView } from '../contracts/travel-setting.contract';
import { parseTravelForm } from '../utils/travel-form.util';

/** Drift guard: the one response no other controller guards. */
export type TEmployeePortalFinanceDocs = [AssertDoc<DocFits<TTravelSettingsView, typeof travelLimitsViewSchema>>];

const idSchema = z.object({ id: z.uuid().describe('Record id') });

const WHO = 'Any employee of the organization may call it (the guard needs their employee record); admin, investor and customer accounts are refused.';
const ADVANCE_NOT_FOUND = 'The advance does not exist or is not the caller’s (`accounting.advanceNotFound`)';
const SETTLEMENT_NOT_FOUND = 'The settlement does not exist or is not the caller’s (`accounting.settlementNotFound`)';
const CLAIM_NOT_FOUND = 'The claim does not exist or is not the caller’s (`accounting.expenseClaimNotFound`)';
/** What `TravelSettingService.prepareLines` refuses on a portal travel form. */
const TRAVEL_LINE_RULES =
	'a line over its travel limit has no reason of at least 10 characters (`accounting.travelReasonRequired`), a line other than a meal has no receipt (`accounting.travelReceiptRequired`), a receipt is empty, over 10 MB or not a JPEG, PNG, WebP or PDF (`accounting.travelReceipt.<reason>`), or the expense account of a category is not an active postable expense account (`accounting.expenseClaimAccountInvalid`)';
const RECEIPTS_HELP =
	'Receipt of line `n` (0-based), sent as the field `receipt_0`, `receipt_1`, …: a JPEG, PNG, WebP or PDF of at most 10 MB. Required for every line except a meal.';

/**
 * The employee portal's own finance (`/finance/me`), PH-PORTAL (RO6, OB13,
 * KL-10) and M09-19 (BP-1 to BP-4): an employee lists their advances,
 * requests one (created and submitted to the owner in one step) and
 * withdraws it while it is not approved; settles a disbursed advance with
 * travel lines and receipt photos; files a travel reimbursement they paid
 * themself; and reads the travel limits to see a warning while filling in.
 * The owner approves in the ERP; finance pays.
 *
 * @remarks
 * The guard proves the caller's employee record, so every route works on
 * `erp.employee.id` only; there is no organization permission on this path
 * (eligibility is KL-10 / a task in the project, checked by the services).
 */
export class EmployeePortalFinanceController {
	static plugin() {
		const service = container.resolve(EMPLOYEE_ADVANCE_SERVICE_TOKEN);
		const claims = container.resolve(EXPENSE_CLAIM_SERVICE_TOKEN);
		const travel = container.resolve(TRAVEL_SETTING_SERVICE_TOKEN);
		const ctxOf = (erp: EmployeePortalContext) => ({
			organizationId: erp.organizationId,
			actorUserId: erp.session.user.id,
			actorEmail: erp.session.user.email ?? null,
		});
		const employeeOf = (erp: EmployeePortalContext) => ({ id: erp.employee.id, userId: erp.session.user.id });

		return domainPlugin({
			name: 'finance-employee-portal',
			prefix: '/finance/me',
			tags: ['Finance'],
			guards: 'employee-portal',
		})
			.get(
				'/advances',
				async ({ query, erp }) =>
					okPaginated(await service.listOwnAdvances(erp.organizationId, erp.employee.id, ownAdvanceListQuerySchema.parse(query))),
				{
					employeePortal: { enabled: true },
					detail: routeDoc({
						summary: 'List my advances',
						description: `The caller's own employee advances, newest first. ${WHO}`,
						query: ownAdvanceListQuerySchema,
						response: advanceRecordSchema,
						paginated: true,
					}),
				},
			)
			.post(
				'/advances',
				async ({ body, erp, status }) =>
					status(201, created(await service.requestOwnAdvance(ctxOf(erp), erp.employee.id, ownAdvanceRequestSchema.parse(body)))),
				{
					employeePortal: { enabled: true },
					detail: routeDoc({
						summary: 'Request an advance for myself',
						description: `Requests an advance for the caller: created and submitted to the owner in one step (\`submitted\`), dated today in Jakarta. KL-10: the caller needs an open task in an active project (in the given project when there is one); FU12: no other advance of theirs may be disbursed and unsettled. The owner approves in the ERP and finance pays. ${WHO}`,
						body: ownAdvanceRequestSchema,
						response: advanceRecordSchema,
						status: 201,
						successDescription: 'The submitted advance',
						errors: {
							422: 'The caller has no open task in an active project (`accounting.advanceNoActiveTask`), still holds a disbursed, unsettled advance (`accounting.advanceUnsettled`), or is not an active employee of the organization (`accounting.expenseClaimEmployeeInvalid`)',
						},
					}),
				},
			)
			.post(
				'/advances/:id/cancel',
				async ({ params, erp }) =>
					ok(await service.cancelOwnAdvance(ctxOf(erp), erp.employee.id, idSchema.parse(params).id)),
				{
					employeePortal: { enabled: true },
					detail: routeDoc({
						summary: 'Withdraw my advance',
						description: `Withdraws the caller's own advance while it is \`draft\` or \`submitted\`; once the owner approved it only the owner cancels. Someone else's advance is reported as not found. ${WHO}`,
						params: idSchema,
						response: advanceRecordSchema,
						successDescription: 'The cancelled advance',
						errors: {
							404: ADVANCE_NOT_FOUND,
							409: 'The advance is already approved, disbursed, settled or cancelled (`accounting.advanceTransition`)',
						},
					}),
				},
			)
			.post(
				'/advances/:id/settlement',
				async ({ params, body, erp, status }) => {
					const { input, receipts } = parseTravelForm(body, ownSettlementSchema);
					return status(
						201,
						created(await service.settleOwnAdvance(ctxOf(erp), employeeOf(erp), idSchema.parse(params).id, input, receipts)),
					);
				},
				{
					employeePortal: { enabled: true },
					detail: routeDoc({
							summary: 'Settle my advance with travel expenses',
							description: `M09-19: settles the caller's \`disbursed\` advance with travel lines and receipt photos, as \`multipart/form-data\`: the fields as JSON in \`payload\` and the receipt of line n as \`receipt_<n>\`. Created already \`submitted\` to the owner, dated today in Jakarta. The costs go to the project of the advance, or to \`projectId\` when the advance has none (the caller needs a task there). A line over its travel limit is flagged and needs a reason. Nothing is posted until the owner approves. ${WHO}`,
							params: idSchema,
							body: ownSettlementSchema,
							multipart: { filesField: 'receipt_<n>', filesDescription: RECEIPTS_HELP, only: true },
							response: advanceSettlementDetailSchema,
							status: 201,
							successDescription: 'The submitted settlement with its lines',
							errors: {
								404: ADVANCE_NOT_FOUND,
								422: `The advance is not disbursed or has another open settlement (\`accounting.settlementAdvanceInvalid\`), no project is given (\`accounting.travelProjectRequired\`), the caller has no task in the project (\`accounting.travelNoProjectTask\`), ${TRAVEL_LINE_RULES}, or a posting rule is missing (\`accounting.postingRuleNotFound\`)`,
							},
						}),
				},
			)
			.get(
				'/settlements',
				async ({ query, erp }) =>
					okPaginated(await service.listOwnSettlements(erp.organizationId, erp.employee.id, ownDocumentListQuerySchema.parse(query))),
				{
					employeePortal: { enabled: true },
					detail: routeDoc({
						summary: 'List my advance settlements',
						description: `M09-19: the caller's own advance settlements (headers without lines), newest first. ${WHO}`,
						query: ownDocumentListQuerySchema,
						response: advanceSettlementSchema,
						paginated: true,
					}),
				},
			)
			.get(
				'/settlements/:id',
				async ({ params, erp }) => ok(await service.getOwnSettlement(erp.organizationId, erp.employee.id, idSchema.parse(params).id)),
				{
					employeePortal: { enabled: true },
					detail: routeDoc({
						summary: 'Get one of my settlements',
						description: `M09-19: one of the caller's settlements with its lines and short-lived receipt links. Someone else's settlement is reported as not found. ${WHO}`,
						params: idSchema,
						response: advanceSettlementDetailSchema,
						errors: { 404: SETTLEMENT_NOT_FOUND },
					}),
				},
			)
			.post(
				'/settlements/:id/cancel',
				async ({ params, erp }) => ok(await service.cancelOwnSettlement(ctxOf(erp), erp.employee.id, idSchema.parse(params).id)),
				{
					employeePortal: { enabled: true },
					detail: routeDoc({
						summary: 'Withdraw my settlement',
						description: `M09-19: withdraws the caller's settlement (\`draft\` or \`submitted\` → \`cancelled\`) while the owner has not decided it. ${WHO}`,
						params: idSchema,
						response: advanceSettlementSchema,
						successDescription: 'The cancelled settlement',
						errors: {
							404: SETTLEMENT_NOT_FOUND,
							409: 'The owner already approved or rejected it, or it is cancelled or paid (`accounting.advanceTransition`)',
						},
					}),
				},
			)
			.get(
				'/claims',
				async ({ query, erp }) => okPaginated(await claims.listOwn(erp.organizationId, erp.employee.id, ownDocumentListQuerySchema.parse(query))),
				{
					employeePortal: { enabled: true },
					detail: routeDoc({
						summary: 'List my expense claims',
						description: `M09-19: the caller's own expense claims (headers without lines), newest first. ${WHO}`,
						query: ownDocumentListQuerySchema,
						response: expenseClaimSchema,
						paginated: true,
					}),
				},
			)
			.get(
				'/claims/:id',
				async ({ params, erp }) => ok(await claims.getOwn(erp.organizationId, erp.employee.id, idSchema.parse(params).id)),
				{
					employeePortal: { enabled: true },
					detail: routeDoc({
						summary: 'Get one of my claims',
						description: `M09-19: one of the caller's claims with its lines, short-lived receipt links and, once approved, its journal. Someone else's claim is reported as not found. ${WHO}`,
						params: idSchema,
						response: expenseClaimDetailSchema,
						errors: { 404: CLAIM_NOT_FOUND },
					}),
				},
			)
			.post(
				'/claims',
				async ({ body, erp, status }) => {
					const { input, receipts } = parseTravelForm(body, ownClaimSchema);
					return status(201, created(await claims.requestOwn(ctxOf(erp), employeeOf(erp), input, receipts)));
				},
				{
					employeePortal: { enabled: true },
					detail: routeDoc({
							summary: 'File a travel reimbursement',
							description: `M09-19 (BP-1 b): files a travel reimbursement the caller paid themself, as \`multipart/form-data\`: the fields as JSON in \`payload\` and the receipt of line n as \`receipt_<n>\`. The project is required and the caller needs a task in it. Created already \`submitted\` to the owner, dated today in Jakarta; the project budget is checked as on any project claim. A line over its travel limit is flagged and needs a reason. Nothing is posted until the owner approves. ${WHO}`,
							body: ownClaimSchema,
							multipart: { filesField: 'receipt_<n>', filesDescription: RECEIPTS_HELP, only: true },
							response: expenseClaimDetailSchema,
							status: 201,
							successDescription: 'The submitted claim with its lines',
							errors: {
								404: 'The project does not exist (`accounting.budgetProjectNotFound`)',
								422: `The caller is not an active employee of the organization (\`accounting.expenseClaimEmployeeInvalid\`), has no task in the project (\`accounting.travelNoProjectTask\`), ${TRAVEL_LINE_RULES}, a posting rule is missing (\`accounting.postingRuleNotFound\`), or the claim would exceed the budget of its project, which blocks overruns (\`accounting.budgetExceeded\`)`,
							},
						}),
				},
			)
			.post(
				'/claims/:id/cancel',
				async ({ params, erp }) => ok(await claims.cancelOwn(ctxOf(erp), erp.employee.id, idSchema.parse(params).id)),
				{
					employeePortal: { enabled: true },
					detail: routeDoc({
						summary: 'Withdraw my claim',
						description: `M09-19: withdraws the caller's claim (\`draft\` or \`submitted\` → \`cancelled\`) while the owner has not decided it. Nothing was posted. ${WHO}`,
						params: idSchema,
						response: expenseClaimSchema,
						successDescription: 'The cancelled claim',
						errors: {
							404: CLAIM_NOT_FOUND,
							409: 'The owner already approved or rejected it, or it is cancelled (`accounting.expenseClaimInvalidTransition`)',
						},
					}),
				},
			)
			.get(
				'/travel-limits',
				async ({ erp }) => ok(await travel.get(erp.organizationId)),
				{
					employeePortal: { enabled: true },
					detail: routeDoc({
						summary: 'Get the travel limits',
						description: `M09-19: the organization's travel limits and meal allowances, so the form can warn before submitting. ${WHO}`,
						response: travelLimitsViewSchema,
					}),
				},
			);
	}
}
