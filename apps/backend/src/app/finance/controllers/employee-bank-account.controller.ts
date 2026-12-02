import type { ErpContext } from '@authorization/elysia-auth';
import { type IPermissionResolver, PERMISSION_RESOLVER_TOKEN } from '@authorization/permission-resolver';
import { type AssertDoc, type DocFits, routeDoc } from '@http/openapi';
import { domainPlugin } from '@http/plugin';
import { created, ok } from '@http/response';
import { parseRoleList } from '@ims-erp/common';
import { GLOBAL_ADMIN_ROLE, hasAppRole } from '@providers/better-auth/ac/admin-ac';
import { container } from 'tsyringe';
import { EMPLOYEE_BANK_ACCOUNT_SERVICE_TOKEN } from '../constants/di';
import {
	employeeBankAccountBodySchema,
	employeeBankAccountCreateSchema,
	employeeBankAccountIdParamSchema,
	employeeBankAccountListQuerySchema,
	type TEmployeeBankAccountContext,
	type TEmployeeBankAccountView,
} from '../contracts/employee-bank-account.contract';
import { employeeBankAccountRemovedSchema, employeeBankAccountViewSchema } from '../contracts/employee-bank-account-response.contract';

/** `/docs` must match what the service returns. */
export type TEmployeeBankAccountDocs = [
	AssertDoc<DocFits<TEmployeeBankAccountView, typeof employeeBankAccountViewSchema>>,
	AssertDoc<DocFits<{ removed: true }, typeof employeeBankAccountRemovedSchema>>,
];

const EMPLOYEE_NOT_FOUND = "The employee does not exist or is outside the caller's scope (`accounting.employeeNotFound`)";
const ACCOUNT_NOT_FOUND =
	"The payee account does not exist, is not an employee account or its employee is outside the caller's scope (`accounting.employeeBankAccountNotFound`)";

/**
 * Employees' salary payee accounts (`/finance/employee-bank-accounts`,
 * ERP-0119). Reading needs `payroll:read`; writing `payroll:update`. The
 * account number is masked without `employee:read_private`; employees are
 * limited to the ERP-0034 scope (company-level + the caller's organization,
 * all for an application admin).
 */
export class EmployeeBankAccountController {
	static plugin() {
		const service = container.resolve(EMPLOYEE_BANK_ACCOUNT_SERVICE_TOKEN);
		const permissions = container.resolve<IPermissionResolver>(PERMISSION_RESOLVER_TOKEN);
		const context = async (erp: ErpContext): Promise<TEmployeeBankAccountContext> => ({
			organizationId: erp.organizationId,
			actorUserId: erp.session.user.id,
			// `user.role` is comma-joined (ADR-0018): compare with `hasAppRole`.
			allOrganizations: hasAppRole(erp.session.user.role, GLOBAL_ADMIN_ROLE),
			canReadPrivate: await permissions.hasPermission(erp.organizationId, parseRoleList(erp.member.role), { employee: ['read_private'] }),
		});
		const id = (params: unknown) => employeeBankAccountIdParamSchema.parse(params).id;

		return domainPlugin({ name: 'finance-employee-bank-accounts', prefix: '/finance/employee-bank-accounts', tags: ['Accounting'], guards: 'erp' })
			.get('', async ({ query, erp }) => ok(await service.list(await context(erp), employeeBankAccountListQuerySchema.parse(query).employeeId)), {
				erp: { permission: ['payroll:read'] },
				detail: routeDoc({
					summary: "List an employee's payee accounts",
					description:
						"The live salary payee accounts of one employee, primary first (not paginated). Without `employee:read_private` the account number is masked to its last four digits and `masked` is true. The employee must be company-level or of the caller's organization (all for an application admin).",
					permission: ['payroll:read'],
					query: employeeBankAccountListQuerySchema,
					response: employeeBankAccountViewSchema.array(),
					errors: { 404: EMPLOYEE_NOT_FOUND },
				}),
			})
			.post(
				'',
				async ({ body, erp, status }) => status(201, created(await service.create(await context(erp), employeeBankAccountCreateSchema.parse(body)))),
				{
					erp: { permission: ['payroll:update'] },
					detail: routeDoc({
						summary: 'Add a payee account',
						description:
							"Adds a salary payee account to an employee with a generated code. The employee's first account becomes primary whatever `isPrimary` says; making a later one primary clears the previous primary in the same transaction. Never holds a balance and is never printed on invoices.",
						permission: ['payroll:update'],
						body: employeeBankAccountCreateSchema,
						status: 201,
						response: employeeBankAccountViewSchema,
						successDescription: 'The new payee account',
						errors: { 404: EMPLOYEE_NOT_FOUND },
					}),
				},
			)
			.put('/:id', async ({ params, body, erp }) => ok(await service.update(await context(erp), id(params), employeeBankAccountBodySchema.parse(body))), {
				erp: { permission: ['payroll:update'] },
				detail: routeDoc({
					summary: 'Edit a payee account',
					description:
						'Replaces the details of a payee account. Making it primary clears the previous primary; unticking `isPrimary` on the primary account keeps it primary (an employee with accounts always has one).',
					permission: ['payroll:update'],
					params: employeeBankAccountIdParamSchema,
					body: employeeBankAccountBodySchema,
					response: employeeBankAccountViewSchema,
					errors: { 404: ACCOUNT_NOT_FOUND },
				}),
			})
			.delete('/:id', async ({ params, erp }) => ok(await service.remove(await context(erp), id(params))), {
				erp: { permission: ['payroll:update'] },
				detail: routeDoc({
					summary: 'Delete a payee account',
					description: 'Soft-deletes a payee account. When it was the primary one, the newest remaining account of the employee becomes primary.',
					permission: ['payroll:update'],
					params: employeeBankAccountIdParamSchema,
					response: employeeBankAccountRemovedSchema,
					errors: { 404: ACCOUNT_NOT_FOUND },
				}),
			});
	}
}