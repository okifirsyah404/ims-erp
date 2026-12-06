import type { ErpContext } from '@authorization/elysia-auth';
import {
	roleAssignmentContext,
	unassignableInviteRoles,
} from '@authorization/role-assignment';
import { GLOBAL_ADMIN_ROLE, hasAppRole } from '@providers/better-auth/ac/admin-ac';
import { type AssertDoc, type DocFits, routeDoc } from '@http/openapi';
import { domainPlugin } from '@http/plugin';
import { fileOf, type TImportResult, xlsxResponse } from '@shared/import';
import { exportDate, exportTranslator, listWorkbook, xlsxDownload } from '@shared/export/list-export';
import { EMPLOYEE_EXPORT_COLUMNS } from '../utils/employee-export-columns';
import { created, ok, okPaginated } from '@http/response';
import { container } from 'tsyringe';
import { hrContext } from './hr-context';
import { EMPLOYEE_SERVICE_TOKEN } from '../constants/di';
import {
	createEmployeeSchema,
	employeeListQuerySchema,
	employeePickerQuerySchema,
	inviteExistingEmployeeSchema,
	idParamSchema,
	updateEmployeeSchema,
} from '../contracts/hr.contract';
import type { EmployeeService, TEmployeeContext } from '../services/employee.service';
import { RoleNotAssignableError } from '@app/user/errors/invitation.errors';
import type { TUserPersonalFields } from '@app/user/contracts/user-personal-fields.contract';
import type { TEmployeeDto, TEmployeePickerRow } from '../contracts/hr.contract';
import {
	employeeArchivedSchema,
	employeeImportResultSchema,
	employeePickerRowSchema,
	employeeRecordSchema,
} from '../contracts/employee-response.contract';

/**
 * Drift guard: the responses are the service's own types. `withPersonalFields`
 * spreads gender, birth place and marital status of the login onto the DTO
 * without declaring them on `TEmployeeDto`, so the guard adds them.
 */
export type TEmployeeDocs = [
	AssertDoc<DocFits<TEmployeeDto & Pick<TUserPersonalFields, 'gender' | 'birthPlace' | 'maritalStatus'>, typeof employeeRecordSchema>>,
	AssertDoc<DocFits<TEmployeePickerRow, typeof employeePickerRowSchema>>,
	AssertDoc<DocFits<TImportResult, typeof employeeImportResultSchema>>,
];

const NOT_FOUND = 'The employee does not exist, or belongs to another organization (`hr.employeeNotFound`)';
const COMPANY_FORBIDDEN = 'The employee is company-level (no organization) and the caller is not an application admin (`hr.companyEmployeeForbidden`)';
const PRIVATE_FIELDS =
	'`nationalId` (NIK) and `taxId` (NPWP) are shown in full only to callers who also hold `employee:read_private`; everyone else gets them masked to their last four characters.';
const IMPORT_FILE = 'The file is not an .xlsx or .csv, is larger than 2 MB, has no data rows or more than 2000 (`import.type`, `import.size`, `import.empty`, `import.tooMany`)';

/**
 * Builds the service context from the `erpGuard`-resolved context.
 *
 * @remarks
 * The platform-admin flag rides the **session's platform role**, not the
 * membership: an application admin who is a member of the org can also be
 * the one creating a company-level employee. `requireGlobalAdmin`-style
 * checks stay in the service (`CompanyEmployeeForbiddenError`) so the rule
 * ("company-level rows are admin-managed") cannot be bypassed by another
 * caller of the service.
 */
function contextFrom(erp: ErpContext): TEmployeeContext {
	return {
		actor: {
			userId: erp.session.user.id,
			email: erp.session.user.email ?? '',
			ip: erp.session.session.ipAddress ?? null,
			userAgent: erp.session.session.userAgent ?? null,
		},
		organizationId: erp.organizationId,
		isPlatformAdmin: hasAppRole(erp.session.user.role, GLOBAL_ADMIN_ROLE),
		canManage: true,
	};
}

/**
 * REST controller for employees (`/hr/employees`, ERP-0034).
 *
 * @remarks
 * **Authorization.** Every route rides `erpGuard` + the closed `employee:*`
 * vocabulary (`erpRoleGrants`: `hr` full, `admin` read, `owner` all). The
 * picker (warehouse PIC dropdown) also rides `employee:read` because no
 * organization role holds `warehouse:*` (ADR-0008). Company-level employees
 * (`organization_id IS NULL`) are visible to every `employee:read` holder
 * but writable only by platform admins — enforced in the service.
 */
export class EmployeeController {
	static plugin() {
		const service = container.resolve<EmployeeService>(EMPLOYEE_SERVICE_TOKEN);
		const id = (params: unknown) => idParamSchema.parse(params).id;
		// `employee:read_private` decides whether the NIK is shown (M08).
		const records = hrContext();
		const withPrivate = async (erp: ErpContext): Promise<TEmployeeContext> => ({
			...contextFrom(erp),
			canReadPrivate: (await records(erp)).canReadPrivate,
		});

		return domainPlugin({ name: 'hr', prefix: '/human-resources/employees', tags: ['Human Resource'], guards: 'erp' })
			.get(
				'',
				async ({ query, erp }) =>
					okPaginated(await service.list(await withPrivate(erp), employeeListQuerySchema.parse(query))),
				{
					erp: { permission: ['employee:read'] },
					detail: routeDoc({
						summary: 'List employees',
						description: `The caller's organization's employees plus the company-level ones (no organization), filtered and sorted by the query; \`scope\` narrows to the caller's own organization or to company-level rows only. Each row carries the handle and avatar of the login when it has one. ${PRIVATE_FIELDS}`,
						permission: ['employee:read'],
						query: employeeListQuerySchema,
						response: employeeRecordSchema,
						paginated: true,
					}),
				},
			)
			// Before `/:id`, so `export` is never read as an id.
			.get(
				'/export',
				async (ctx) => {
					const { query, erp, request } = ctx;
					const { page: _page, limit: _limit, ...filters } = employeeListQuerySchema.parse(query);
					const base = await withPrivate(erp);
					const rows = await service.exportEmployees(
						{
							...base,
							actor: { ...base.actor, ip: request.headers.get('x-forwarded-for'), userAgent: request.headers.get('user-agent') },
						},
						filters,
					);
					const bytes = await listWorkbook('Employees', EMPLOYEE_EXPORT_COLUMNS, rows, exportTranslator(request.headers));
					return xlsxDownload(bytes, 'employees', exportDate());
				},
				{
					erp: { permission: ['employee:export'] },
					detail: routeDoc({
						summary: 'Export the employee list as .xlsx',
						description: `M12-16-D: the employee list with the same filters as \`GET /human-resources/employees\` (\`page\` and \`limit\` are ignored) as an .xlsx file, up to 5000 rows, headers in the request language. Masked like the list: ${PRIVATE_FIELDS} Audited as \`export.performed\`; a failed audit write fails the export.`,
						permission: ['employee:export'],
						query: employeeListQuerySchema,
						response: { raw: { status: 200, description: 'The workbook `employees-<date>.xlsx`', contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' } },
					}),
				},
			)
			.get(
				'/picker',
				async ({ query }) => {
					const parsed = employeePickerQuerySchema.parse(query);
					return ok(await service.picker(parsed.organizationIds, parsed.search, parsed.limit));
				},
				{
					// `warehouse:*` is application-admin-only (ADR-0008), so the
					// warehouse form's PIC dropdown rides `employee:read`: any role
					// that can open the warehouse form already holds it (`hr` full,
					// `admin` read, `owner` all). The endpoint returns only
					// id/code/name — no PII beyond the list page.
					erp: { permission: ['employee:read'] },
					detail: routeDoc({
						summary: 'List employees for a picker',
						description:
							'Candidates for the warehouse person-in-charge dropdown: employees of the given organizations plus company-level ones, by name, with only id, code, name and organization (no personal data). Any role that can open the warehouse form holds `employee:read`. The organizations come from the query and are not checked against the caller\'s membership.',
						permission: ['employee:read'],
						query: employeePickerQuerySchema,
						response: employeePickerRowSchema,
					}),
				},
			)
			// L-12-D: before `/:id`, so `import` is never read as an id.
			.get('/import/template', async () => xlsxResponse(await service.employeeTemplate(), 'template-karyawan.xlsx'), {
				erp: { permission: ['employee:create'] },
				detail: routeDoc({
					summary: 'Download the employee import template',
					description: 'L-12-D: the .xlsx template of the employee import: the column headers and one example row.',
					permission: ['employee:create'],
					response: { raw: { status: 200, description: 'The workbook `template-karyawan.xlsx`', contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' } },
				}),
			})
			.post(
				'/import',
				async ({ body, erp }) => ok(await service.importEmployees(contextFrom(erp), fileOf(body))),
				{
					erp: { permission: ['employee:create'] },
					detail: routeDoc({
						summary: 'Import employees from a spreadsheet',
						description:
							'L-12-D: imports a filled template (.xlsx or .csv, `multipart/form-data`) into the caller\'s organization, **without a login**: each employee is invited later from `POST /human-resources/employees/{id}/invite`. All rows or none: when any row has a problem the answer is still 200 with `imported: 0` and every problem in `errors` with its row. Freelancers are not imported (add them from the form); gender, birth date and marital status are filled after the invite. Codes are reserved from the numbering when a row has none.',
						permission: ['employee:create'],
						upload: { field: 'file', description: 'The filled .xlsx or .csv template, at most 2 MB and 2000 rows' },
						response: employeeImportResultSchema,
						errors: {
							403: 'The caller acts without an organization, so there is nothing to import into (`hr.companyEmployeeForbidden`)',
							422: IMPORT_FILE,
						},
					}),
				},
			)
			.post(
				'/:id/invite',
				async ({ params, body, erp, request }) => {
					const parsed = inviteExistingEmployeeSchema.parse(body ?? {});
					// The same ladder as every invitation: HR cannot grant admin/hr/owner here.
					if (parsed.organizationRoles?.length) {
						const illegal = unassignableInviteRoles(roleAssignmentContext(erp), parsed.organizationRoles);
						if (illegal.length > 0) throw new RoleNotAssignableError(illegal);
					}
					const ctx = contextFrom(erp);
					return ok(
						await service.inviteExisting(
							{ ...ctx, actor: { ...ctx.actor, ip: request.headers.get('x-forwarded-for'), userAgent: request.headers.get('user-agent') } },
							id(params),
							parsed,
						),
					);
				},
				{
					erp: { permission: ['employee:create'] },
					detail: routeDoc({
						summary: 'Invite an employee that has no login',
						description: `L-12-D: sends the invitation of an employee without a login (for example an imported one) and links the pre-created login to the employee. The email comes from the body or from the employee record. Organization roles follow the same ladder as every invitation: the caller cannot grant a role their own role may not assign. ${PRIVATE_FIELDS}`,
						permission: ['employee:create'],
						params: idParamSchema,
						body: inviteExistingEmployeeSchema,
						bodyOptional: true,
						response: employeeRecordSchema,
						successDescription: 'The employee, now linked to its login',
						errors: {
							403: `A requested role may not be assigned by the caller (\`invitation.roleNotAssignable\`), or ${COMPANY_FORBIDDEN.charAt(0).toLowerCase()}${COMPANY_FORBIDDEN.slice(1)}`,
							404: NOT_FOUND,
							409: 'Another employee already uses this login email (`hr.employeeEmailTaken`)',
							422: 'The employee already has a login, no email is known, or the invitation pipeline refused it, with its reason as the message (`hr.employeeInvite`)',
						},
					}),
				},
			)
			.get(
				'/:id',
				async ({ params, erp }) => ok(await service.get(await withPrivate(erp), id(params))),
				{
					erp: { permission: ['employee:read'] },
					detail: routeDoc({
						summary: 'Get an employee',
						description: `One employee of the caller's organization or a company-level one, with the linked login (\`account\`, no credential data) when there is one. An application admin may open employees of any organization. ${PRIVATE_FIELDS}`,
						permission: ['employee:read'],
						params: idParamSchema,
						response: employeeRecordSchema,
						errors: { 404: NOT_FOUND },
					}),
				},
			)
			.post(
				'',
				async ({ body, erp, request, status }) => {
					const ctx = contextFrom(erp);
					const parsed = createEmployeeSchema.parse(body);
					// The invite-first form can carry organization roles, so it
					// passes the same ladder as the invitation endpoints: HR must
					// not smuggle `admin`/`hr`/`owner` in through an employee.
					if (parsed.organizationRoles?.length) {
						const illegal = unassignableInviteRoles(
							roleAssignmentContext(erp),
							parsed.organizationRoles,
						);
						if (illegal.length > 0) {
							throw new RoleNotAssignableError(illegal);
						}
					}
					return status(
						201,
						created(
							await service.create(
								{
									...ctx,
									actor: {
										...ctx.actor,
										ip: request.headers.get('x-forwarded-for'),
										userAgent: request.headers.get('user-agent'),
									},
								},
								parsed,
							),
						),
					);
				},
				{
					erp: { permission: ['employee:create'] },
					detail: routeDoc({
						summary: 'Create an employee by inviting them',
						description: `Invite-first creation: there is no employee without a login. One step reserves the employee code (when none is given), runs the invitation pipeline (which pre-creates the login and sends the invitation email), inserts the employee linked to it and opens the draft employment agreement; if a later step fails the invitation is cancelled. An email is required. \`organizationId\` defaults to the company level, which only application admins may create; other callers can only create in their own organization. The same role ladder as every invitation applies to \`organizationRoles\`. ${PRIVATE_FIELDS}`,
						permission: ['employee:create'],
						body: createEmployeeSchema,
						response: employeeRecordSchema,
						status: 201,
						successDescription: 'The new employee',
						errors: {
							403: `A requested role may not be assigned by the caller (\`invitation.roleNotAssignable\`), or the employee is company-level or in another organization and the caller is not an application admin (\`hr.companyEmployeeForbidden\`)`,
							404: 'The manager does not exist in that organization or at company level (`hr.employeeNotFound`)',
							409: 'The email belongs to another employee, or the code is already taken (`hr.employeeEmailTaken`)',
							422: 'No email was given, a freelancer paid daily has no rate (`hr.freelance.rateRequired`), or the invitation pipeline refused it, with its reason as the message (`hr.employeeInvite`)',
						},
					}),
				},
			)
			.patch(
				'/:id',
				async ({ params, body, erp }) =>
					ok(await service.update(await withPrivate(erp), id(params), updateEmployeeSchema.parse(body))),
				{
					erp: { permission: ['employee:update'] },
					detail: routeDoc({
						summary: 'Edit an employee',
						description: `Patch of the mutable fields: only the keys sent change. The organization and the login never change here. Gender, birth date, birth place and marital status are written to the linked login (ignored while there is none). \`nationalId\` and \`taxId\` are only written when the caller also holds \`employee:read_private\`; otherwise they are silently left as they are. The freelance pay fields follow the employment type after the patch. ${PRIVATE_FIELDS}`,
						permission: ['employee:update'],
						params: idParamSchema,
						body: updateEmployeeSchema,
						response: employeeRecordSchema,
						successDescription: 'The updated employee',
						errors: {
							403: COMPANY_FORBIDDEN,
							404: `${NOT_FOUND}, or the manager does not exist`,
							409: 'The employee code is already taken in that organization (`hr.employeeEmailTaken`)',
							422: 'A freelancer paid daily has no rate (`hr.freelance.rateRequired`)',
						},
					}),
				},
			)
			.delete(
				'/:id',
				async ({ params, erp }) => {
					await service.archive(contextFrom(erp), id(params));
					return ok({ archived: true });
				},
				{
					erp: { permission: ['employee:archive'] },
					detail: routeDoc({
						summary: 'Archive an employee',
						description: 'Soft-deletes the employee: the row is kept (financial and payroll records point at it) but disappears from lists. The login is not touched. Company-level employees can only be archived by application admins.',
						permission: ['employee:archive'],
						params: idParamSchema,
						response: employeeArchivedSchema,
						errors: { 403: COMPANY_FORBIDDEN, 404: NOT_FOUND },
					}),
				},
			)
			.post(
				'/:id/restore',
				async ({ params, erp }) => ok(await service.restore(await withPrivate(erp), id(params))),
				{
					// The reverse of the archive, so the same permission.
					erp: { permission: ['employee:archive'] },
					detail: routeDoc({
						summary: 'Restore an archived employee',
						description: `U-14 (RU-7): brings an archived employee back to the lists. Find archived employees with \`GET /human-resources/employees?archived=yes\`. Refused when a live employee now holds the same code in the organization or the same login. Company-level employees can only be restored by application admins. ${PRIVATE_FIELDS}`,
						permission: ['employee:archive'],
						params: idParamSchema,
						response: employeeRecordSchema,
						successDescription: 'The restored employee',
						errors: {
							403: COMPANY_FORBIDDEN,
							404: 'No archived employee has this id in the caller\'s organization or at company level (`hr.employeeNotFound`)',
							409: 'A live employee already uses this code or login (`hr.employeeRestoreConflict`)',
						},
					}),
				},
			);
	}
}
