import type { EmployeePortalContext } from '@authorization/employee-portal-guard';
import { domainPlugin } from '@http/plugin';
import { created, ok, okPaginated } from '@http/response';
import { container } from 'tsyringe';
import { z } from 'zod';
import { EMPLOYEE_ADVANCE_SERVICE_TOKEN } from '../constants/di';
import { ownAdvanceListQuerySchema, ownAdvanceRequestSchema } from '../contracts/employee-advance.contract';

const idSchema = z.object({ id: z.uuid() });

/**
 * The employee portal's own finance (`/finance/me`), PH-PORTAL (RO6, OB13,
 * KL-10): an employee lists their advances, requests one (created and
 * submitted to the owner in one step) and withdraws it while it is not
 * approved. The owner approves and disburses in the ERP
 * (`/finance/advances`).
 *
 * @remarks
 * The guard proves the caller's employee record, so every route works on
 * `erp.employee.id` only; there is no organization permission on this path
 * (eligibility is KL-10, checked by the service). M09-19 adds the travel
 * settlement routes here.
 */
export class EmployeePortalFinanceController {
	static plugin() {
		const service = container.resolve(EMPLOYEE_ADVANCE_SERVICE_TOKEN);
		const ctxOf = (erp: EmployeePortalContext) => ({
			organizationId: erp.organizationId,
			actorUserId: erp.session.user.id,
			actorEmail: erp.session.user.email ?? null,
		});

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
			);
	}
}
