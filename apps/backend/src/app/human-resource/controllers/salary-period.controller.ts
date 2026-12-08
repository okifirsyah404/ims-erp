import { type AssertDoc, type DocFits, routeDoc } from '@http/openapi';
import { domainPlugin } from '@http/plugin';
import { created, ok } from '@http/response';
import { container } from 'tsyringe';
import { SALARY_PERIOD_SERVICE_TOKEN } from '../constants/di';
import { recordIdParamSchema } from '../contracts/hr-records.contract';
import { salaryPeriodCreateSchema, salaryPeriodUpdateSchema } from '../contracts/salary-period.contract';
import { salaryPeriodViewSchema } from '../contracts/salary-response.contract';
import { removedSchema } from '../contracts/removed-response.contract';
import type { TSalaryPeriodView } from '../services/salary-period.service';
import { hrContext } from './hr-context';

/** `/docs` must match what the salary period service returns. */
export type TSalaryPeriodDocs = [AssertDoc<DocFits<TSalaryPeriodView, typeof salaryPeriodViewSchema>>];

const EMPLOYEE_NOT_VISIBLE = 'The employee does not exist or is not visible to the caller (`hr.notFound.employee`)';
const PERIOD_NOT_VISIBLE = 'The salary period does not exist or its employee is not visible to the caller (`hr.notFound.salaryPeriod`)';

/**
 * Salary periods of an employee (the "Gaji" card of the employee page,
 * ERP-0119). Reading needs `payroll:read`; a new period `payroll:create`;
 * editing or deleting `payroll:update`. Only employees the caller sees
 * (ERP-0034 scope).
 */
export class SalaryPeriodController {
	static plugin() {
		const service = container.resolve(SALARY_PERIOD_SERVICE_TOKEN);
		const context = hrContext();
		const id = (params: unknown) => recordIdParamSchema.parse(params).id;

		return domainPlugin({ name: 'hr-salary-periods', prefix: '/human-resources', tags: ['Human Resource'], guards: 'erp' })
			.get('/employees/:id/salaries', async ({ params, erp }) => ok(await service.list((await context(erp)).scope, id(params))), {
				erp: { permission: ['payroll:read'] },
				detail: routeDoc({
					summary: 'List the salary periods of an employee',
					description: 'The effective-dated salary agreements of the employee (base salary and fixed allowances), newest first. The active one has no `effectiveTo`.',
					permission: ['payroll:read'],
					params: recordIdParamSchema,
					response: salaryPeriodViewSchema.array(),
					errors: { 404: EMPLOYEE_NOT_VISIBLE },
				}),
			})
			.post(
				'/employees/:id/salaries',
				async ({ params, body, erp, status }) => {
					const ctx = await context(erp);
					return status(201, created(await service.create(ctx.scope, ctx.actorUserId, id(params), salaryPeriodCreateSchema.parse(body))));
				},
				{
					erp: { permission: ['payroll:create'] },
					detail: routeDoc({
						summary: 'Start a new salary period',
						description:
							'Adds a salary period starting on `effectiveFrom`. In one transaction the current period closes the day before (`effectiveTo`, no longer active). The new period must start after the latest one.',
						permission: ['payroll:create'],
						params: recordIdParamSchema,
						body: salaryPeriodCreateSchema,
						response: salaryPeriodViewSchema,
						status: 201,
						errors: {
							404: EMPLOYEE_NOT_VISIBLE,
							422: 'The start date is not after the latest period’s start (`hr.salaryPeriod.overlap`)',
						},
					}),
				},
			)
			.put('/salaries/:id', async ({ params, body, erp }) => ok(await service.update((await context(erp)).scope, id(params), salaryPeriodUpdateSchema.parse(body))), {
				erp: { permission: ['payroll:update'] },
				detail: routeDoc({
					summary: 'Edit the amounts of the active salary period',
					description: 'Changes the base salary and fixed allowances of the active period. A different start date is a new period, not an edit.',
					permission: ['payroll:update'],
					params: recordIdParamSchema,
					body: salaryPeriodUpdateSchema,
					response: salaryPeriodViewSchema,
					errors: {
						404: PERIOD_NOT_VISIBLE,
						422: 'The period is not the active one (`hr.salaryPeriod.notActive`)',
					},
				}),
			})
			.delete('/salaries/:id', async ({ params, erp }) => ok(await service.remove((await context(erp)).scope, id(params))), {
				erp: { permission: ['payroll:update'] },
				detail: routeDoc({
					summary: 'Delete the latest salary period',
					description: 'Soft deletes the latest period and, in the same transaction, reopens the previous one (clears its `effectiveTo`, makes it active again). Earlier periods cannot be deleted.',
					permission: ['payroll:update'],
					params: recordIdParamSchema,
					response: removedSchema,
					errors: {
						404: PERIOD_NOT_VISIBLE,
						422: 'The period is not the latest one (`hr.salaryPeriod.notLatest`)',
					},
				}),
			});
	}
}
