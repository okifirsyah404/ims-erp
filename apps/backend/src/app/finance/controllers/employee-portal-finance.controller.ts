import type { EmployeePortalContext } from '@authorization/employee-portal-guard';
import { domainPlugin } from '@http/plugin';
import { created, ok, okPaginated } from '@http/response';
import { container } from 'tsyringe';
import { z } from 'zod';
import { EMPLOYEE_ADVANCE_SERVICE_TOKEN, EXPENSE_CLAIM_SERVICE_TOKEN, TRAVEL_SETTING_SERVICE_TOKEN } from '../constants/di';
import { ownAdvanceListQuerySchema, ownAdvanceRequestSchema } from '../contracts/employee-advance.contract';
import { ownClaimSchema, ownDocumentListQuerySchema, ownSettlementSchema } from '../contracts/travel-setting.contract';
import { parseTravelForm } from '../utils/travel-form.util';

const idSchema = z.object({ id: z.uuid() });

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
				{ employeePortal: { enabled: true }, detail: { description: "The caller's own advances, newest first" } },
			)
			.post(
				'/advances',
				async ({ body, erp, status }) =>
					status(201, created(await service.requestOwnAdvance(ctxOf(erp), erp.employee.id, ownAdvanceRequestSchema.parse(body)))),
				{
					employeePortal: { enabled: true },
					detail: {
						description:
							'Requests an advance for the caller: created and submitted to the owner in one step (KL-10: needs an open task in an active project)',
					},
				},
			)
			.post(
				'/advances/:id/cancel',
				async ({ params, erp }) =>
					ok(await service.cancelOwnAdvance(ctxOf(erp), erp.employee.id, idSchema.parse(params).id)),
				{
					employeePortal: { enabled: true },
					detail: { description: "Withdraws the caller's own advance while it is not approved yet" },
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
					detail: {
						description:
							"M09-19: settles the caller's disbursed advance with travel lines and receipt photos (multipart: payload JSON + receipt_<n>); submitted to the owner in one step",
					},
				},
			)
			.get(
				'/settlements',
				async ({ query, erp }) =>
					okPaginated(await service.listOwnSettlements(erp.organizationId, erp.employee.id, ownDocumentListQuerySchema.parse(query))),
				{ employeePortal: { enabled: true }, detail: { description: "M09-19: the caller's own advance settlements, newest first" } },
			)
			.get(
				'/settlements/:id',
				async ({ params, erp }) => ok(await service.getOwnSettlement(erp.organizationId, erp.employee.id, idSchema.parse(params).id)),
				{ employeePortal: { enabled: true }, detail: { description: "M09-19: one of the caller's settlements with its lines" } },
			)
			.post(
				'/settlements/:id/cancel',
				async ({ params, erp }) => ok(await service.cancelOwnSettlement(ctxOf(erp), erp.employee.id, idSchema.parse(params).id)),
				{
					employeePortal: { enabled: true },
					detail: { description: "M09-19: withdraws the caller's settlement while the owner has not decided it" },
				},
			)
			.get(
				'/claims',
				async ({ query, erp }) => okPaginated(await claims.listOwn(erp.organizationId, erp.employee.id, ownDocumentListQuerySchema.parse(query))),
				{ employeePortal: { enabled: true }, detail: { description: "M09-19: the caller's own expense claims, newest first" } },
			)
			.get(
				'/claims/:id',
				async ({ params, erp }) => ok(await claims.getOwn(erp.organizationId, erp.employee.id, idSchema.parse(params).id)),
				{ employeePortal: { enabled: true }, detail: { description: "M09-19: one of the caller's claims with its lines" } },
			)
			.post(
				'/claims',
				async ({ body, erp, status }) => {
					const { input, receipts } = parseTravelForm(body, ownClaimSchema);
					return status(201, created(await claims.requestOwn(ctxOf(erp), employeeOf(erp), input, receipts)));
				},
				{
					employeePortal: { enabled: true },
					detail: {
						description:
							'M09-19 (BP-1 b): files a travel reimbursement the caller paid themself (multipart: payload JSON + receipt_<n>); project required, submitted to the owner in one step',
					},
				},
			)
			.post(
				'/claims/:id/cancel',
				async ({ params, erp }) => ok(await claims.cancelOwn(ctxOf(erp), erp.employee.id, idSchema.parse(params).id)),
				{
					employeePortal: { enabled: true },
					detail: { description: "M09-19: withdraws the caller's claim while the owner has not decided it" },
				},
			)
			.get(
				'/travel-limits',
				async ({ erp }) => ok(await travel.get(erp.organizationId)),
				{
					employeePortal: { enabled: true },
					detail: { description: 'M09-19: the travel limits and meal allowances, so the form can warn before submitting' },
				},
			);
	}
}
